"""tools/flow_append.py on invented flows (made here with the evfl library: no game file). The library is tools/rando's
(make_fixes' --rando): set WAY2_RANDO to that folder, or the tests are skipped.

    WAY2_RANDO=<tools/rando> python -I -B mod/tools/test_flow_append.py -v
"""
import copy
import io
import os
from pathlib import Path
import struct
import sys
import unittest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import flow_append as FA
import lspatch
import strict_patch as SP
import strict_wire as W

RANDO = os.environ.get("WAY2_RANDO", "")
if RANDO and os.path.isdir(os.path.join(RANDO, "evfl")):
    sys.path.insert(0, RANDO)
    import evfl as EV
    import evfl.common as C
    import evfl.util as U
    import evfl.enums as E
    from evfl.actor import Actor
    from evfl.flowchart import Flowchart
    from evfl.entry_point import EntryPoint
else:
    EV = None

TARGET = "Event/EventFlow/Test.bfevfl.zs"


def actor(name, actions=(), queries=(), **params):
    a = Actor()
    a.identifier = C.ActorIdentifier(name)
    a.actions = [C.StringHolder(x) for x in actions]
    a.queries = [C.StringHolder(x) for x in queries]
    a.params = EV.Container()
    a.params.data.update(params or {"IsWorld": False})
    a.concurrent_clips = 1
    return a


def event(name, data):
    e = EV.Event()
    e.name, e.data = name, data
    return e


def action(fc, name, who, do, nxt=None, **params):
    d = EV.ActionEvent()
    a = next(x for x in fc.actors if x.identifier.name == who)
    d.actor = U.make_rindex(a)
    d.actor_action = U.make_rindex(a.find_action(do))
    d.nxt = U.make_index(nxt)
    if params:
        d.params = EV.Container()
        d.params.data.update(params)
    return event(name, d)


def switch(fc, name, who, query, cases, **params):
    d = EV.SwitchEvent()
    a = next(x for x in fc.actors if x.identifier.name == who)
    d.actor = U.make_rindex(a)
    d.actor_query = U.make_rindex(a.find_query(query))
    d.params = EV.Container()
    d.params.data.update(params)
    d.cases = {k: U.make_rindex(v) for k, v in cases.items()}
    return event(name, d)


def write(flow):
    out = io.BytesIO()
    flow.write(out)
    return out.getvalue()


def game_flow():
    """Start -> Ask (a flag) -> Talk -> Fork(Wait, Look) -> Join -> End; Ask's case 1 -> End; Side -> Sub -> Talk"""
    flow = EV.EventFlow()
    flow.version = E.Version.V4
    flow.name = "Test"
    fc = Flowchart()
    fc.name = "Test"
    flow.flowchart = fc
    fc.actors = [actor("EventSystemActor", ["EventWait", "EventEnd"]),
                 actor("GameDataActor", ["EventSetFlag"], ["EventQueryIsGameDataBool"]),
                 actor("Npc_Someone", ["EventTalk", "EventLook"])]
    end = action(fc, "End", "EventSystemActor", "EventEnd")
    join = event("Join", EV.JoinEvent())
    join.data.nxt = U.make_index(end)
    wait = action(fc, "Wait", "EventSystemActor", "EventWait", join, Frames=30, IsWaitEnd=True)
    look = action(fc, "Look", "Npc_Someone", "EventLook", join, Target="Player", Angle=1.5)
    fork = event("Fork", EV.ForkEvent())
    fork.data.forks = [U.make_rindex(wait), U.make_rindex(look)]
    fork.data.join = U.make_rindex(join)
    talk = action(fc, "Talk", "Npc_Someone", "EventTalk", fork, Text="Hello", Positions=[1.0, 2.0, 3.0])
    ask = switch(fc, "Ask", "GameDataActor", "EventQueryIsGameDataBool", {0: talk, 1: end},
                 GameDataName="Story.Seen", Index=-1)
    start = action(fc, "Start", "EventSystemActor", "EventWait", ask, Frames=75, IsWaitEnd=True)
    sub = event("Sub", EV.SubFlowEvent())
    sub.data.nxt = U.make_index(talk)
    sub.data.res_flowchart_name = "Other"
    sub.data.entry_point_name = "Story.Seen"
    side = action(fc, "Side", "GameDataActor", "EventSetFlag", sub, GameDataName="Story.Seen", Value=True)
    fc.events = [start, ask, talk, fork, wait, look, join, end, side, sub]
    for name, first in (("Main", start), ("Side", side)):
        p = EntryPoint(name)
        p.main_event = U.make_index(first)
        fc.entry_points.append(p)
    return flow


def by_name(fc, name):
    return next(e for e in fc.events if e.name == name)


@unittest.skipIf(EV is None, "WAY2_RANDO (tools/rando, with its evfl library) not set")
class Build(unittest.TestCase):
    def setUp(self):
        self.o = write(game_flow())

    def fix(self, change):
        """the game's flow read with the library, changed, written again whole (as the fix functions do)"""
        flow = EV.EventFlow()
        flow.read(self.o)
        change(flow.flowchart)
        return write(flow)

    def check(self, f):
        """the append-only result of f, every proof the build gives: reads back as f; the game's bytes unchanged but
        the named links, pointers and counts; the strict writer and scan_shipped's patch rules take it; the patch
        makes it; Longshot's apply step (strict_patch.apply) too"""
        r, ch, ap, rep = FA.build(EV, self.o, f)
        self.assertEqual(FA.same(EV, r, f), [])
        self.assertEqual(FA.unchanged_outside(self.o, r, ch), [])
        self.assertEqual(r[:len(self.o)][:0x18], self.o[:0x18])
        patch, ledger, report = SP.write(self.o, r, TARGET, ch, ap)
        self.assertEqual(SP.apply(self.o, patch), r)
        self.assertEqual(lspatch.apply(self.o, patch), r)
        self.assertTrue(all(v is not False for v in report["scanner"].values()), report["scanner"])
        self.assertEqual(W.whole_structures(ledger, len(self.o)), [])
        return r, ch, ap, rep, report

    def test_no_change_is_one_moved_array_and_a_table(self):
        r, ch, ap, rep, report = self.check(self.fix(lambda fc: None))
        self.assertEqual(rep["new_events"], [])
        self.assertEqual(rep["rewritten_events"], [])
        self.assertEqual([a["name"] for a in ap], ["events", "relocation_table"])

    def test_a_new_check_before_an_event(self):
        def change(fc):
            talk, ask = by_name(fc, "Talk"), by_name(fc, "Ask")
            gate = switch(fc, "WWDoor1", "GameDataActor", "EventQueryIsGameDataBool",
                          {0: talk, 1: by_name(fc, "End")}, GameDataName="Story.Other", Index=-1)
            fc.events.append(gate)
            ask.data.cases[0] = U.make_rindex(gate)
        r, ch, ap, rep, _ = self.check(self.fix(change))
        self.assertEqual(rep["new_events"], ["WWDoor1"])
        # (Ask's case 0 moved in place: its cases array keeps its count; a link, named)
        self.assertIn("cases.Ask.0", [c["name"] for c in ch])
        self.assertIn("Story.Other", rep["strings"])
        # the game's name dictionary (GameDataName, Index) is the new params' (pointed at, not made again)
        self.assertNotIn("dic.WWDoor1", [a["name"] for a in ap])
        self.assertIn("params.WWDoor1", [a["name"] for a in ap])

    def test_a_text_the_flow_has_is_pointed_at(self):
        def change(fc):
            gate = switch(fc, "WWDoor1", "GameDataActor", "EventQueryIsGameDataBool",
                          {0: by_name(fc, "Talk"), 1: by_name(fc, "End")}, GameDataName="Story.Seen", Index=-1)
            fc.events.append(gate)
            by_name(fc, "Start").data.nxt = U.make_index(gate)
        r, ch, ap, rep, _ = self.check(self.fix(change))
        self.assertEqual(rep["strings"], ["WWDoor1"])
        # (the same params as Ask's: Ask's container itself)
        self.assertNotIn("params.WWDoor1", [a["name"] for a in ap])
        self.assertIn("Start", rep["rewritten_events"])

    def test_new_actor_and_action_and_kinds(self):
        def change(fc):
            fc.actors.append(actor("ChallengeSystemActor", ["EventExecuteProgressChallengeStep"], IsWorld=True))
            npc = next(a for a in fc.actors if a.identifier.name == "Npc_Someone")
            npc.actions.append(C.StringHolder("EventNod"))
            end = by_name(fc, "End")
            nod = action(fc, "WWNod", "Npc_Someone", "EventNod", end, Count=2, Big=True, Name="Nod")
            step = action(fc, "WWStep", "ChallengeSystemActor", "EventExecuteProgressChallengeStep", nod,
                          ChallengeName="Test", StepName="Complete", Values=[3, 4])
            ret = event("WWRet", EV.ReturnEvent(7))
            fc.events += [nod, step, ret]
            by_name(fc, "Wait").data.nxt = U.make_index(step)
        r, ch, ap, rep, _ = self.check(self.fix(change))
        names = [a["name"] for a in ap]
        self.assertIn("actors", names)
        self.assertIn("actions.2.Npc_Someone", names)
        self.assertEqual(rep["new_actors"], ["ChallengeSystemActor"])
        self.assertIn("flowchart.actor_count", [c["name"] for c in ch])
        self.assertIn("flowchart.action_count", [c["name"] for c in ch])

    def test_a_fork_loses_its_join_and_a_branch(self):
        def change(fc):
            fork = by_name(fc, "Fork")
            fork.data.forks = fork.data.forks[:1]
            fork.data.join = U.RequiredIndex()   # (no join: quiet_scene's)
            fork.data.join.v = None
        flow = EV.EventFlow()
        flow.read(self.o)
        change(flow.flowchart)
        f = write_nojoin(flow)
        r, ch, ap, rep, _ = self.check(f)
        self.assertIn("Fork", rep["rewritten_events"])
        self.assertIn("forks.Fork", [a["name"] for a in ap])

    def test_a_subflow_and_an_entry_points_first_event(self):
        def change(fc):
            sub = event("WWCall", EV.SubFlowEvent())
            sub.data.nxt = U.make_index(by_name(fc, "End"))
            sub.data.res_flowchart_name = "Gift"
            sub.data.entry_point_name = "Give"
            fc.events.append(sub)
            fc.entry_points[1].main_event = U.make_index(sub)
        r, ch, ap, rep, _ = self.check(self.fix(change))
        self.assertIn("entry.Side.first", [c["name"] for c in ch])
        self.assertEqual(sorted(rep["strings"]), ["Gift", "Give", "WWCall"])

    def test_params_changed_keep_the_games_items(self):
        def change(fc):
            by_name(fc, "Talk").data.params.data["Text"] = "Bye"
        r, ch, ap, rep, _ = self.check(self.fix(change))
        self.assertEqual(rep["rewritten_events"], ["Talk"])
        # (the game's dictionary; only the text's item is new)
        self.assertEqual(sorted(a["name"] for a in ap), ["events", "item.Talk.Text", "params.Talk", "relocation_table",
                                                         "strings"])

    def test_a_bool_is_not_an_int(self):
        def change(fc):
            by_name(fc, "Side").data.params.data["Value"] = 1
        r, *_ = self.check(self.fix(change))
        self.assertEqual(FA.canon(EV, r)["events"]["Side"]["params"][1], ("Value", ("int", 1)))

    def test_duplicate_fixed_actor_is_refused(self):
        f = self.fix(lambda fc: fc.actors.append(copy.deepcopy(fc.actors[0])))
        with self.assertRaisesRegex(FA.NotAppendable, "actor twice"):
            FA.build(EV, self.o, f)

    def test_a_new_entry_point_is_refused(self):
        def change(fc):
            p = EntryPoint("New")
            p.main_event = U.make_index(by_name(fc, "End"))
            fc.entry_points.append(p)
        with self.assertRaises(FA.NotAppendable):
            FA.build(EV, self.o, self.fix(change))

    def test_the_check_is_not_blind(self):
        """a result changed by one link, one param, one case or one entry no longer reads as the fix"""
        f = self.fix(lambda fc: None)
        r, ch, ap, rep = FA.build(EV, self.o, f)
        flow = EV.EventFlow()
        flow.read(r)
        fc = flow.flowchart
        muts = [lambda fc: setattr(by_name(fc, "Start").data, "nxt", U.make_index(by_name(fc, "End"))),
                lambda fc: by_name(fc, "Wait").data.params.data.update(Frames=31),
                lambda fc: by_name(fc, "Wait").data.params.data.update(IsWaitEnd=1),
                lambda fc: by_name(fc, "Ask").data.cases.update({1: U.make_rindex(by_name(fc, "Talk"))}),
                lambda fc: setattr(fc.entry_points[0], "main_event", U.make_index(by_name(fc, "Talk")))]
        for m in muts:
            g = EV.EventFlow()
            g.read(r)
            m(g.flowchart)
            self.assertNotEqual(FA.same(EV, write(g), f), [])

    def test_every_flow_quest_steps_changes_goes_through_the_ready_list(self):
        import quest_steps
        self.assertEqual({quest_steps.SAGES, *quest_steps.FORWARD} - FA.READY, set())

    def test_strict_wire_writes_only_ready_flows_append_only(self):
        def change(fc):
            by_name(fc, "Talk").data.params.data["Text"] = "Bye"
        f = self.fix(change)
        logs = []
        self.assertIsNone(W.append_only(TARGET, self.o, f, EV, logs.append))      # (Test is not READY)
        self.assertIsNone(W.append_only(TARGET, self.o, f, None, logs.append))    # (no library: today's patch)
        old = FA.READY
        FA.READY = frozenset({"Test"})
        try:
            made, ch, ap = W.append_only(TARGET, self.o, f, EV, logs.append)
        finally:
            FA.READY = old
        self.assertEqual(FA.same(EV, made, f), [])


def write_nojoin(flow):
    """the library writes a fork with no join as 0xffff only when told: its index set by hand"""
    fc = flow.flowchart
    was = Flowchart._set_indexes_from_values

    def set_indexes(self):
        for e in self.events:
            if isinstance(e.data, EV.ForkEvent) and e.data.join.v is None:
                e.data.join.v = self.events[0]
                was(self)
                e.data.join.v = None
                e.data.join._idx = 0xFFFF
                return
        was(self)

    Flowchart._set_indexes_from_values = set_indexes
    try:
        return write(flow)
    finally:
        Flowchart._set_indexes_from_values = was


def own_flow(name="Own"):
    """a flow of its own (the shape of Epona's own event): new actors (one made by the event), four new events, one
    entry point of its own name; every text but the names in the game's flow above"""
    flow = EV.EventFlow()
    flow.version = E.Version.V4
    flow.name = name
    fc = Flowchart()
    fc.name = name
    flow.flowchart = fc
    made = actor("Npc_Someone", ["EventTalk", "EventLook"], EventMemberCreateMethod=1, IsWorld=False)
    fc.actors = [made, actor("GameDataActor", ["EventSetFlag"])]
    flag = action(fc, name + "3", "GameDataActor", "EventSetFlag", None, GameDataName="Story.Seen", Value=True)
    look = action(fc, name + "2", "Npc_Someone", "EventLook", flag, Target="Player", Angle=1.5)
    talk = action(fc, name + "1", "Npc_Someone", "EventTalk", look, Text="Hello")
    fc.events = [talk, look, flag]
    p = EntryPoint(name)
    p.main_event = U.make_index(talk)
    fc.entry_points = [p]
    return flow


@unittest.skipIf(EV is None, "WAY2_RANDO (tools/rando, with its evfl library) not set")
class Whole(unittest.TestCase):
    """build_whole: a flow of the fix's own written on another game flow (the one its alias copies)"""

    def setUp(self):
        self.o = write(game_flow())

    def test_a_flow_of_its_own_on_the_game_flow(self):
        f = write(own_flow())
        self.assertLess(len(f), len(self.o))   # (shorter than the base: the strict writer alone refuses it)
        with self.assertRaises(W.NotStrict):
            W.plan(TARGET, self.o, f, ["test"])
        r, ch, ap, rep = FA.build_whole(EV, self.o, f)
        self.assertEqual(FA.same(EV, r, f), [])
        self.assertEqual(FA.unchanged_outside(self.o, r, ch), [])
        g = EV.EventFlow()
        g.read(r)
        self.assertEqual((g.name, g.flowchart.name), ("Own", "Own"))
        self.assertEqual([e.name for e in g.flowchart.events], ["Own1", "Own2", "Own3"])
        # (only texts the game flow lacks are new: our names, and here one param name its actors do not have)
        self.assertEqual(sorted(rep["strings"]), ["EventMemberCreateMethod", "Own", "Own1", "Own2", "Own3"])
        patch, ledger, report = SP.write(self.o, r, TARGET, ch, ap)
        self.assertEqual(SP.apply(self.o, patch), r)
        self.assertEqual(lspatch.apply(self.o, patch), r)
        self.assertTrue(all(v is not False for v in report["scanner"].values()), report["scanner"])
        self.assertLess(report["stored"], len(lspatch.parse(lspatch.make(self.o, f))[2]))

    def test_two_events_of_one_name_are_refused(self):
        flow = own_flow()
        flow.flowchart.events[1].name = flow.flowchart.events[0].name
        with self.assertRaises(FA.NotAppendable):
            FA.build_whole(EV, self.o, write(flow))

    def test_strict_wire_writes_the_listed_alias_whole(self):
        f = write(own_flow("WillowEponaOwn"))
        logs = []
        rel = "Event/EventFlow/WillowEponaOwn.bfevfl.zs"
        self.assertIn("WillowEponaOwn", FA.WHOLE_READY)
        made, ch, ap = W.append_only(rel, self.o, f, EV, logs.append)
        self.assertEqual(FA.same(EV, made, f), [])
        self.assertIsNone(W.append_only("Event/EventFlow/Other.bfevfl.zs", self.o, write(own_flow("Other")), EV,
                                        logs.append))


if __name__ == "__main__":
    unittest.main()
