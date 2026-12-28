"""tools/typed_flows.py on invented flows (models: no game file). Run python -I -B mod/tools/test_typed_flows.py -v"""
import copy
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import typed_flows as T

W = "M12345678"


def act(do, nxt=None, actor="EventSystemActor", **params):
    row = {"t": "Action", "actor": [actor, ""], "do": do, "next": nxt}
    if params:
        row["params"] = params
    return row


def sw(do, cases, actor="GameDataActor", **params):
    return {"t": "Switch", "actor": [actor, ""], "do": do, "params": params, "cases": dict(cases)}


def gate(flag, then, before):
    return sw("EventQueryIsGameDataBool", {0: then, 1: before}, GameDataName=flag, Index=-1)


def flow(events, entries, actors=(("EventSystemActor", ""), ("GameDataActor", ""))):
    return {"events": events, "entries": entries, "actors": [list(a) for a in actors]}


def game():
    """Start -> Ask (a flag) -> Wait -> Talk -> End; Ask's case 1 -> End; Other -> Talk"""
    return flow({
        "Start": act("EventWait", "Ask", Frames=30),
        "Ask": sw("EventQueryIsGameDataBool", {0: "Wait", 1: "End"}, GameDataName="Story.Seen", Index=-1),
        "Wait": act("EventWait", "Talk", Frames=75, IsWaitEnd=True),
        "Talk": act("EventTalk", "End", actor="Npc_Someone", Text="Hello"),
        "End": act("EventEnd"),
        "Other": act("EventWait", "Talk", Frames=5),
    }, {"Main": "Start", "Side": "Other"}, actors=(("EventSystemActor", ""), ("GameDataActor", ""), ("Npc_Someone", "")))


def roundtrip(test, o, f, always=True):
    ops = T.compile_ops(o, f, W, {"Comfort", T.ALWAYS})
    a, left = T.apply_ops(o, ops, "mod", W)
    test.assertEqual(left, [])
    ok, why = T.equivalent(a, f, {W + "." + T.ALWAYS} if always else ())
    test.assertTrue(ok, why)
    return ops


class Compile(unittest.TestCase):
    def test_unchanged_flow_needs_no_op(self):
        self.assertEqual(roundtrip(self, game(), game()), [])

    def test_comfort_change_of_an_action_is_a_new_action_behind_a_branch(self):
        # (make_fixes.comfort_flow: Wait changed to skip Talk, the game's kept as WWAltWait behind a check of the mod's flag)
        o, f = game(), game()
        f["events"]["WWAltWait"] = copy.deepcopy(o["events"]["Wait"])
        f["events"]["Wait"]["next"] = "End"
        f["events"]["Wait"]["params"]["Frames"] = 1
        f["events"]["WWChoice9"] = gate(W + ".Comfort", "Wait", "WWAltWait")
        f["events"]["Ask"]["cases"][0] = "WWChoice9"
        ops = roundtrip(self, o, f)
        self.assertEqual([x["op"] for x in ops], ["action", "branch"])
        self.assertEqual(ops[1], {"op": "branch", "id": "WWChoice9", "before": "Wait", "flag": ":Comfort", "then": ops[0]["id"]})
        self.assertEqual((ops[0]["next"], ops[0]["params"]["Frames"]), ("End", 1))

    def test_a_check_of_the_flag_off_plays_the_games_flow(self):
        o, f = game(), game()
        f["events"]["WWAltWait"] = copy.deepcopy(o["events"]["Wait"])
        f["events"]["Wait"]["next"] = "End"
        f["events"]["WWChoice9"] = gate(W + ".Comfort", "Wait", "WWAltWait")
        f["events"]["Ask"]["cases"][0] = "WWChoice9"
        ops = T.compile_ops(o, f, W, {"Comfort"})
        a, _ = T.apply_ops(o, ops, "mod", W)
        # (the flag clear: the game's own way, as the off side of the fix's own check)
        g = "mod.WWChoice9"
        self.assertEqual(a["events"][g]["cases"][1], "Wait")
        self.assertEqual(a["events"]["Wait"], o["events"]["Wait"])

    def test_params_alone_are_a_params_op(self):
        o, f = game(), game()
        f["events"]["Talk"]["params"]["Text"] = "Bye"
        self.assertEqual(roundtrip(self, o, f), [{"op": "params", "event": "Talk", "set": {"Text": "Bye"}}])

    def test_a_switch_sent_every_way_to_one_event_is_that_event(self):
        # (flow_switch_yes: Ask answers yes whatever the flag; every way into it goes on to Wait: a RaceOn check)
        o, f = game(), game()
        f["events"]["Ask"]["cases"] = {0: "Wait", 1: "Wait"}
        ops = roundtrip(self, o, f)
        self.assertEqual(ops, [{"op": "branch", "id": "AAsk", "before": "Ask", "flag": ":" + T.ALWAYS, "then": "Wait"}])
        a, _ = T.apply_ops(o, ops, "mod", W)
        self.assertFalse(T.equivalent(a, f)[0], "without RaceOn read as always set, the check is a real one")

    def test_a_link_moved_from_an_event_every_way_into_it_moved_is_a_raceon_branch(self):
        o, f = game(), game()
        f["events"]["Start"]["next"] = "Wait"          # (Ask's only way in: Ask is passed over)
        ops = roundtrip(self, o, f)
        self.assertEqual(ops, [{"op": "branch", "id": "AAsk", "before": "Ask", "flag": ":RaceOn", "then": "Wait"}])

    def test_a_new_action_on_a_new_entry_check_of_a_game_flag(self):
        # (the check's clear side, a new action, goes back to the entry's old first event: Dm_SY_BancChangeGo's shape.
        #  A branch puts the check before the event its clear side goes to, so the entry alone cannot be moved)
        o, f = game(), game()
        f["events"]["Mark"] = act("EventSetFlag", "Start", actor="GameDataActor", GameDataName="Story.Mark", Value=True)
        f["events"]["Check"] = gate("Story.Child", "Start", "Mark")
        f["entries"]["Main"] = "Check"
        with self.assertRaisesRegex(T.NotExpressible, "loop"):
            T.compile_ops(o, f, W, {T.ALWAYS})
        # (its set side the new action: a branch before Start says it)
        f["events"]["Check"] = gate("Story.Child", "Mark", "Start")
        f["events"]["Mark"]["next"] = "Ask"
        ops = roundtrip(self, o, f)
        self.assertIn({"op": "branch", "id": "Check", "before": "Start", "flag": "Story.Child", "then": "Mark"}, ops)

    def test_an_action_that_goes_past_a_check_is_made_after_it(self):
        # (Mark goes straight to Talk although every other way into Talk now passes a check first)
        o, f = game(), game()
        f["events"]["Check"] = gate(W + ".Comfort", "End", "Talk")
        f["events"]["Wait"]["next"] = "Check"
        f["events"]["Other"]["next"] = "Check"
        f["events"]["Mark"] = act("EventSetFlag", "Talk", actor="GameDataActor", Value=True)
        f["events"]["Start"]["next"] = "Mark"
        ops = roundtrip(self, o, f)
        self.assertLess(ops.index(next(x for x in ops if x.get("id") == "Check")), ops.index(next(x for x in ops if x.get("id") == "Mark")))

    def test_ids_are_letters_and_digits(self):
        o, f = game(), game()
        f["events"]["Willow_Thing_With_A_Very_Long_Name_2"] = act("EventWait", "End", Frames=1)
        f["events"]["Start"]["next"] = "Willow_Thing_With_A_Very_Long_Name_2"
        ops = roundtrip(self, o, f)
        for op in ops:
            self.assertRegex(op["id"], r"^[A-Za-z][A-Za-z0-9]{0,23}$")


class NotExpressible(unittest.TestCase):
    def refused(self, f, text, o=None):
        with self.assertRaises(T.NotExpressible) as e:
            T.compile_ops(o or game(), f, W, {"Comfort", T.ALWAYS})
        self.assertIn(text, str(e.exception))

    def test_a_new_switch_of_another_query(self):
        f = game()
        f["events"]["Order"] = sw("EventQueryIsGameDataBoolExp", {0: "Talk", 1: "End"}, GameDataName="Story_IsAfter_Exp")
        f["events"]["Wait"]["next"] = "Order"
        self.refused(f, "a new switch of EventQueryIsGameDataBoolExp")

    def test_a_new_subflow(self):
        f = game()
        f["events"]["Give"] = {"t": "SubFlow", "params": {"Item": "X"}, "next": "End", "sub": ["Common", "Give"]}
        f["events"]["Wait"]["next"] = "Give"
        self.refused(f, "a new SubFlow")

    def test_an_array_param(self):
        f = game()
        f["events"]["Go"] = act("EventReserveBancChange", "End", NextPosition=[0.0, 0.0, 0.0])
        f["events"]["Wait"]["next"] = "Go"
        self.refused(f, "its param NextPosition is list")

    def test_a_game_switch_with_one_case_moved_while_another_way_in_stays(self):
        f = game()
        f["events"]["Ask"]["cases"][1] = "Talk"     # (Talk's other ways in, Wait and Other, stay)
        self.refused(f, "no op moves one link")

    def test_a_comfort_switch_changed(self):
        o, f = game(), game()
        f["events"]["WWAltAsk"] = copy.deepcopy(o["events"]["Ask"])
        f["events"]["Ask"]["cases"] = {0: "Talk", 1: "End"}
        f["events"]["WWChoice1"] = gate(W + ".Comfort", "Ask", "WWAltAsk")
        f["events"]["Start"]["next"] = "WWChoice1"
        self.refused(f, "a game switch changed")

    def test_a_flag_of_the_mod_it_does_not_declare(self):
        o, f = game(), game()
        f["events"]["WWAltWait"] = copy.deepcopy(o["events"]["Wait"])
        f["events"]["Wait"]["next"] = "End"
        f["events"]["WWChoice9"] = gate(W + ".Undeclared", "Wait", "WWAltWait")
        f["events"]["Ask"]["cases"][0] = "WWChoice9"
        self.refused(f, "not one it declares")

    def test_links_swapped_in_a_ring(self):
        # (three ways in moved round: each check would take the next one's way in; no order of branches does it)
        o = flow({"S": act("EventWait", "A"), "A": sw("EventQueryIsGameDataInt", {0: "X", 1: "Y", 2: "Z"}, GameDataName="N"),
                  "X": act("EventWait", None, Frames=1), "Y": act("EventWait", None, Frames=2), "Z": act("EventWait", None, Frames=3)},
                 {"Main": "S"})
        f = copy.deepcopy(o)
        f["events"]["A"]["cases"] = {0: "Y", 1: "Z", 2: "X"}
        self.refused(f, "loop", o)


class Apply(unittest.TestCase):
    def test_a_branch_takes_every_way_in_and_the_entry(self):
        o = game()
        a, left = T.apply_ops(o, [{"op": "branch", "id": "C", "before": "Talk", "flag": ":Comfort", "then": "End"}], "mod", W)
        self.assertEqual(left, [])
        self.assertEqual(a["events"]["Wait"]["next"], "mod.C")
        self.assertEqual(a["events"]["Other"]["next"], "mod.C")
        self.assertEqual(a["events"]["mod.C"]["cases"], {0: "End", 1: "Talk"})
        self.assertEqual(a["events"]["mod.C"]["params"], {"GameDataName": W + ".Comfort", "Index": -1})
        b, _ = T.apply_ops(o, [{"op": "branch", "id": "C", "before": "Start", "flag": "X.Y", "then": "End"}], "mod", W)
        self.assertEqual(b["entries"]["Main"], "mod.C")

    def test_an_action_made_before_a_branch_follows_its_redirect_one_after_does_not(self):
        o = game()
        ops = [{"op": "action", "id": "Early", "actor": "EventSystemActor", "action": "EventWait", "next": "Talk"},
               {"op": "branch", "id": "C", "before": "Talk", "flag": ":Comfort", "then": "End"},
               {"op": "action", "id": "Late", "actor": "EventSystemActor", "action": "EventWait", "next": "Talk"}]
        a, _ = T.apply_ops(o, ops, "mod", W)
        self.assertEqual((a["events"]["mod.Early"]["next"], a["events"]["mod.Late"]["next"]), ("mod.C", "Talk"))

    def test_a_branch_that_routes_to_itself_is_left_out(self):
        o = game()
        a, left = T.apply_ops(o, [{"op": "branch", "id": "C", "before": "Talk", "flag": ":Comfort", "then": "Wait"}], "mod", W)
        self.assertEqual([n for n, _ in left], [0])
        self.assertNotIn("mod.C", a["events"])

    def test_ops_that_do_not_apply_are_left_out(self):
        o = game()
        _, left = T.apply_ops(o, [{"op": "params", "event": "Nope", "set": {"A": 1}},
                                  {"op": "params", "event": "Talk", "set": {"Text": 3}},
                                  {"op": "action", "id": "A", "actor": "X", "action": "Y", "next": "Nope"},
                                  {"op": "action", "id": "B", "actor": "X", "action": "Y", "params": {"P": [1, 2]}}], "mod", W)
        self.assertEqual([n for n, _ in left], [0, 1, 2, 3])


class Equivalent(unittest.TestCase):
    def test_partial_switch_is_not_an_unconditional_action(self):
        o, f = game(), game()
        o["events"]["Start"]["next"] = "Wait"
        for query, cases in (("EventQueryIsGameDataBool", {0: "Wait"}),
                             ("EventQueryIsGameDataInt", {0: "Wait", 1: "Wait"})):
            with self.subTest(query=query):
                f["events"]["Ask"].update(do=query, cases=cases)
                self.assertFalse(T.equivalent(o, f)[0])

    def test_gallery_switch_needs_all_ten_targets_and_zero(self):
        row = sw("EventQueryGameDataIntBranch", dict.fromkeys(range(11), "Win"), GameDataName="MiniGame_Score")
        gallery = {"name": "MiniGame_HitTarget"}
        self.assertTrue(T._one_destination(gallery, row))
        self.assertFalse(T._one_destination({"name": "Other"}, row))
        del row["cases"][0]
        self.assertFalse(T._one_destination(gallery, row))

    def test_param_types_matter(self):
        for a, b in ((True, 1), (1, 1.0), ([False], [0])):
            with self.subTest(a=a, b=b):
                o, f = game(), game()
                o["events"]["Wait"]["params"]["Value"] = a
                f["events"]["Wait"]["params"]["Value"] = b
                self.assertFalse(T.equivalent(o, f)[0])


    def test_names_differ_play_alike(self):
        o, f = game(), game()
        f["events"]["Wait2"] = f["events"].pop("Wait")
        f["events"]["Ask"]["cases"][0] = "Wait2"
        self.assertTrue(T.equivalent(o, f)[0])

    def test_a_param_an_entry_or_a_case_differs(self):
        o = game()
        for change in (lambda f: f["events"]["Wait"]["params"].update(Frames=1),
                       lambda f: f["events"]["Ask"]["cases"].update({1: "Talk"}),
                       lambda f: f["entries"].update(Side="Talk"),
                       lambda f: f["events"]["Talk"].update(actor=["Npc_Other", ""])):
            f = game()
            change(f)
            with self.subTest(f=f):
                self.assertFalse(T.equivalent(o, f)[0])

    def test_unreached_events_do_not_count(self):
        o, f = game(), game()
        f["events"]["Spare"] = act("EventWait", None, Frames=999)
        self.assertTrue(T.equivalent(o, f)[0])


class MakeFixes(unittest.TestCase):
    """make_fixes.typed_flow_items: which items become typed flows, and what is left of the rest"""

    def test_converted_kept_and_left(self):
        import make_fixes
        import strict_wire
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        (root / "mod.toml").write_text('id = "local/test"\n', encoding="utf-8")
        fulls = {}
        for n in ("A", "B", "C", "D"):
            fulls["Event/EventFlow/%s.bfevfl.zs" % n] = str(root / ("%s.lspatch" % n))
            Path(fulls["Event/EventFlow/%s.bfevfl.zs" % n]).write_bytes(b"patch")
        flow_bytes = b"BFEVFL\0\0" + b"\0" * 24
        items = [("Event/EventFlow/A.bfevfl.zs", flow_bytes, flow_bytes + b"x", ["fix_a"]),     # (a rewrite: typed)
                 ("Event/EventFlow/B.bfevfl.zs", flow_bytes, flow_bytes + b"y", ["fix_b"]),     # (a rewrite: kept)
                 ("Event/EventFlow/C.bfevfl.zs", flow_bytes, flow_bytes, ["fix_c"]),            # (strict: kept)
                 ("Event/EventFlow/D.bfevfl.zs", flow_bytes, flow_bytes + b"z", ["epona"]),     # (an alias: skipped)
                 ("Logic/X.ainb", b"AIB ", b"AIB!", ["fix_x"])]                                  # (not a flow)

        def plan(rel, o, r, owners):
            if o != r:
                raise strict_wire.NotStrict("rewrite")
            return [], []

        def convert(evfl, o, r, word, own, mod_id):
            self.assertEqual((word, mod_id), (make_fixes.race_won_flag().split(".")[0], "local/test"))
            self.assertIn("RaceOn", own)
            return ([{"op": "branch", "id": "C1", "before": "E", "flag": ":RaceOn", "then": "F"}], "") if r.endswith(b"x") else (None, "a new subflow")

        class R:
            evfl_module = staticmethod(lambda: None)

        with patch.object(make_fixes, "MOD", str(root)), patch.object(strict_wire, "plan", plan), \
                patch.object(T, "convert", convert):
            flows, left, kept = make_fixes.typed_flow_items(R, items, fulls, skip={"Event/EventFlow/D.bfevfl.zs"})
        self.assertEqual([t["target"] for t in flows], ["Event/EventFlow/A.bfevfl.zs"])
        self.assertEqual(flows[0]["description"], make_fixes.FLOW_DESCRIPTION)
        self.assertEqual([i[0] for i in left], [i[0] for i in items[1:]])
        self.assertEqual(kept, {"Event/EventFlow/B.bfevfl.zs": "a new subflow"})
        self.assertFalse(os.path.exists(fulls["Event/EventFlow/A.bfevfl.zs"]), "the converted flow's asset patch is gone")
        self.assertTrue(all(os.path.exists(fulls[r]) for r in fulls if not r.endswith("/A.bfevfl.zs")))


if __name__ == "__main__":
    unittest.main()
