"""tools/triforce_alias.py on an invented Defeat_Ganon flow (made here with the evfl library: no game file): the frozen
seed maker's triforce_win_flow cuts the ending out of it, the check takes exactly that event, and the patch is written
strict on the base flow, storing only our own event's name. The library and the seed maker are tools/rando's
(make_fixes' --rando): set WAY2_RANDO to that folder, or the tests that need them are skipped.

    WAY2_RANDO=<tools/rando> python -I -B mod/tools/test_triforce_alias.py -v
"""
import io
import os
from pathlib import Path
import sys
import unittest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import flow_append as FA
import lspatch
import strict_patch as SP
import strict_wire as W
import triforce_alias as TA
import test_flow_append as T

R = None
if T.EV is not None:
    sys.path.insert(0, os.environ["WAY2_RANDO"])
    import rando_seed as R


def ganon_flow(name="Defeat_Ganon", twice=False, credits_next=True):
    """a fight (Ganon's actor, a sage's), then the four steps the ending copies: table -> ending -> credits -> map change"""
    EV, U, E = T.EV, T.U, T.E
    flow = EV.EventFlow()
    flow.version = E.Version.V4
    flow.name = name
    fc = T.Flowchart()
    fc.name = name
    flow.flowchart = fc
    fc.actors = [T.actor("EventSystemActor", ["EventTransition", "EventWait"]),
                 T.actor("UISystemActor", ["EventTriggerRequestLoadStaffRollTable"]),
                 T.actor("GameSystemActor", ["EventReserveBancChange"]),
                 T.actor("Enemy_Ganon", ["EventDie"]), T.actor("Npc_Sage", ["EventTalk"])]
    change = T.action(fc, "Change", "GameSystemActor", "EventReserveBancChange", None, NextBancName="Credits2",
                      BootEventName="Credits2_Boot")
    credits = T.action(fc, "Credits", "EventSystemActor", "EventTransition", change if credits_next else None,
                       EventName="Dm_StaffCredit_0000", IsWaitEnd=True)
    ending = T.action(fc, "Ending", "EventSystemActor", "EventTransition", credits, EventName="Dm_Ending_0000", IsWaitEnd=True)
    table = T.action(fc, "Table", "UISystemActor", "EventTriggerRequestLoadStaffRollTable", ending)
    talk = T.action(fc, "Talk", "Npc_Sage", "EventTalk", table, Text="Farewell")
    die = T.action(fc, "Die", "Enemy_Ganon", "EventDie", talk)
    wait = T.action(fc, "Wait", "EventSystemActor", "EventWait", die, Frames=30, IsWaitEnd=True)
    fc.events = [wait, die, talk, table, ending, credits, change]
    if twice:
        fc.events.append(T.action(fc, "Ending2", "EventSystemActor", "EventTransition", None, EventName="Dm_Ending_0000"))
    p = T.EntryPoint("InsideGanonCastle_Dungeon_BossDie_2")
    p.main_event = T.U.make_index(wait)
    fc.entry_points.append(p)
    return T.write(flow)


class Names(unittest.TestCase):
    def test_release_build_passes_the_triforce_alias(self):
        import release_build
        self.assertEqual(release_build.TRIFORCE_ALIAS, (TA.TARGET, TA.SOURCE))
        src = (HERE / "release_build.py").read_text(encoding="utf-8")
        self.assertIn('fixes.get("triforceAlias") is True', src)

    def test_the_ending_is_written_whole(self):
        self.assertIn(TA.EVENT, FA.WHOLE_READY)
        self.assertEqual(TA.TARGET, "Event/EventFlow/%s.bfevfl.zs" % TA.EVENT)

    def test_make_fixes_needs_it_strict(self):
        src = (HERE / "make_fixes.py").read_text(encoding="utf-8")
        self.assertIn("tri[0] not in served_now", src)
        self.assertIn('made["triforceAlias"] = True', src)

    def test_content_declares_the_alias_it_makes(self):
        src = (HERE.parent / "src" / "triforce.ts").read_text(encoding="utf-8")
        self.assertIn('WIN_FLOW = "%s"' % TA.TARGET, src)
        self.assertIn('WIN_BASE = "%s"' % TA.SOURCE, src)
        self.assertIn('WIN_EVENT = "%s"' % TA.EVENT, src)


@unittest.skipIf(R is None, "WAY2_RANDO (tools/rando, with its evfl library and rando_seed.py) not set")
class Ending(unittest.TestCase):
    def test_the_seed_maker_names_the_same(self):
        TA.check_source(R)

    def test_the_ending_from_the_flow(self):
        base = ganon_flow()
        rel, original, own, owners = TA.item(R, base)
        self.assertEqual((rel, original, owners), (TA.TARGET, base, [TA.FIX]))
        g = T.EV.EventFlow()
        g.read(own)
        self.assertEqual([e.name for e in g.flowchart.events], ["Table", "Ending", "Credits", "Change"])
        self.assertEqual(sorted(a.identifier.name for a in g.flowchart.actors),
                         ["EventSystemActor", "GameSystemActor", "UISystemActor"])

    def test_the_patch_is_strict_and_stores_only_our_name(self):
        base = ganon_flow()
        _, _, own, _ = TA.item(R, base)
        made, changed, appended = W.append_only(TA.TARGET, base, own, T.EV, lambda m: None)
        self.assertEqual(FA.same(T.EV, made, own), [])
        self.assertEqual(FA.unchanged_outside(base, made, changed), [])
        _, _, _, rep = FA.build_whole(T.EV, base, own)
        self.assertEqual(rep["strings"], [TA.EVENT])
        patch, ledger, report = SP.write(base, made, TA.TARGET, changed, appended)
        self.assertEqual(SP.apply(base, patch), made)
        self.assertEqual(lspatch.apply(base, patch), made)
        self.assertTrue(all(v is not False for v in report["scanner"].values()), report["scanner"])
        self.assertEqual(W.whole_structures(ledger, len(base)), [])
        stored = lspatch.parse(patch)[2]
        self.assertLess(len(stored), 600)
        for text in (b"Dm_Ending_0000", b"Dm_StaffCredit_0000", b"Credits2_Boot", b"EventTransition"):
            self.assertNotIn(text, stored)   # (the game's texts are pointed at, never stored)
        with self.assertRaises(ValueError):
            lspatch.apply(ganon_flow(name="Defeat_Other"), patch)

    def test_refusals(self):
        with self.assertRaises(ValueError):   # (not the game's Defeat_Ganon)
            TA.item(R, ganon_flow(name="Defeat_Other"))
        with self.assertRaises(ValueError):   # (the ending twice)
            TA.item(R, ganon_flow(twice=True))
        with self.assertRaises(ValueError):   # (the credits not followed by the map change)
            TA.item(R, ganon_flow(credits_next=False))

    def test_the_check_is_strict(self):
        _, _, own, _ = TA.item(R, ganon_flow())
        self.assertEqual(TA.check_flow(T.EV, own), [])
        self.assertTrue(TA.check_flow(T.EV, ganon_flow()))   # (the whole flow is not the event)
        g = T.EV.EventFlow()
        g.read(own)
        g.flowchart.events[1].data.params.data["EventName"] = "Dm_Other"
        self.assertTrue(any("transitions" in w for w in TA.check_flow(T.EV, T.write(g))))
        g = T.EV.EventFlow()
        g.read(own)
        g.flowchart.events[2].data.nxt = T.U.make_index(None)
        self.assertTrue(any("does not go on" in w for w in TA.check_flow(T.EV, T.write(g))))
        self.assertTrue(TA.check_flow(T.EV, b"BFEVFL\0\0junk"))


if __name__ == "__main__":
    unittest.main()
