"""tools/quest_steps.py on an invented logic file and invented flows (no game file). The flows need the evfl library,
tools/rando's: set WAY2_RANDO to that folder, or those tests are skipped.

    WAY2_RANDO=<tools/rando> python -I -B mod/tools/test_quest_steps.py -v
"""
import copy
import io
from pathlib import Path
import struct
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ainb_read as A
import test_flow_append as F

LESSON = "HavePlayedEvent.Dm_Test"
# (each node: its class, its one input as (name, type, [(node, output)...]), its text inputs, its true/false outputs)
NODES = [
    ("ActorLogicEventRequestActor", ("EventRequestTrigger", [(2, 0)]), {}, ["EventBool", "EventFinish"], [2], 0),
    ("ActorLogicAreaActor", ("Logic_Create", [(4, 1)]), {}, ["Logic_Alive"], [4], 0),
    ("HoldActorObserverBySensorHitInfo", None, {"ActorName": "Player"}, ["IsHit", "IsNotHit"], [], 0),
    ("HoldGameDataGetBoolSimple", None, {"GameDataNameBool": LESSON}, ["Bool"], [], 0),
    ("OperateAND", ("BoolMulti", [(7, 0), (6, 1)]), {}, ["False", "True"], [7, 6], 2),
    ("TriggerChallengeSetStep", ("IsDrive", [(0, 1)]), {"ChallengeName": "Test", "StepName": "Enter"}, [], [0], 0),
    ("HoldChallengeCurrentStepCheckOrder", None, {"ChallengeName": "Test", "ChallengeStepName": "Enter"},
     ["IsAfter", "IsBefore", "IsEqual"], [], 0),
    ("InvBool.module", ("BoolMulti", [(3, 0)]), {}, ["InvBool"], [3], 0),
]


def logic(nodes=NODES):
    """an AI file of version 0x408 with these nodes (the parts tools/ainb_read.py reads, laid out as the game's are)"""
    texts, pool = {}, bytearray()

    def text(s):
        if s not in texts:
            texts[s] = len(pool)
            pool.extend(s.encode() + b"\0")
        return texts[s]
    bools, strs, outs, many, first, heads, bodies = [], [], [], [], [], [], []
    for kind, take, said, gives, before, count in nodes:
        links = b""
        table = [[0, 0, 0, 0] for _ in A.KINDS]
        table[1][0], table[3][0], table[1][2] = len(bools), len(strs), len(outs)
        if take:
            name, come = take
            if count:
                bools.append(struct.pack("<IhhII", text(name), -100 - len(many), len(come), 0, 0))
                many += [struct.pack("<HHI", s, o, 0) for s, o in come]
            else:
                bools.append(struct.pack("<IhhII", text(name), come[0][0], come[0][1], 0, 0))
            table[1][1] = 1
            links = struct.pack("<II", come[0][0], text(name))
        for name, value in said.items():
            strs.append(struct.pack("<IhhII", text(name), -1, 0, 0x01800000, text(value)))
            table[3][1] += 1
        outs += [struct.pack("<I", text(g)) for g in gives]
        table[1][3] = len(gives)
        heads.append((text(kind), len(first), len(before), count))
        first += [struct.pack("<HH", b, 0) for b in before]
        bodies.append((table, links))
    at = A.NODES + A.NODE * len(nodes)
    out = bytearray(at)
    places = []
    for table, links in bodies:
        places.append(len(out))
        body = bytearray(0x30) + b"".join(struct.pack("<4I", *row) for row in table)
        body += bytes([1 if links else 0]) + bytes(19)
        if links:
            body += struct.pack("<I", len(out) + len(body) + 4) + links
        out += body
    io_at = len(out)
    out += bytes(48)
    parts = []
    for t in range(6):
        parts.append(len(out))
        out += b"".join({1: bools, 3: strs}.get(t, []))
        parts.append(len(out))
        out += b"".join(outs if t == 1 else [])
    struct.pack_into("<12I", out, io_at, *parts)
    many_at = len(out)
    out += b"".join(many)
    first_at = len(out)
    out += b"".join(first)
    struct.pack_into("<4sI", out, 0, b"AIB ", 0x408)
    for where, value in ((0x10, len(nodes)), (0x24, len(out)), (0x30, first_at), (0x34, io_at), (0x38, many_at),
                         (0x50, first_at), (0x5C, len(out))):
        struct.pack_into("<I", out, where, value)
    for i, (kind, start, n, count) in enumerate(heads):
        node = A.NODES + A.NODE * i
        struct.pack_into("<HHI", out, node, i, 0, 1)
        struct.pack_into("<I", out, node + 8, kind)
        struct.pack_into("<I", out, node + 0x14, places[i])
        struct.pack_into("<HHHH", out, node + 0x1C, count, 0, 0, 0)
        struct.pack_into("<HH", out, node + 0x24, start, n)
    return bytes(out + pool)


def changed(at, **more):
    """the invented nodes with one changed"""
    nodes = copy.deepcopy(NODES)
    row = list(nodes[at])
    for k, v in more.items():
        row[int(k[1:])] = v
    nodes[at] = tuple(row)
    return nodes


class Lesson(unittest.TestCase):
    def fix(self, data):
        import quest_steps
        return quest_steps.lesson_first(data, LESSON, "Enter")

    def test_the_invented_file_reads_as_it_was_written(self):
        nodes = A.graph(logic())
        self.assertEqual([n["kind"] for n in nodes], [n[0] for n in NODES])
        self.assertEqual(nodes[4]["in"]["BoolMulti"]["from"], [(7, "InvBool"), (6, "IsBefore")])
        self.assertEqual(A.wired(nodes), [])

    def test_the_area_waits_for_the_scene_alone_and_the_step_for_the_quest(self):
        was, now = A.graph(logic()), A.graph(self.fix(logic()))
        self.assertEqual(now[1]["in"]["Logic_Create"]["from"], [(7, "InvBool")])
        self.assertEqual(sorted(now[4]["in"]["BoolMulti"]["from"]), [(0, "EventFinish"), (6, "IsBefore")])
        self.assertEqual(now[5]["in"]["IsDrive"]["from"], [(4, "True")])
        self.assertEqual(A.wired(now), [])
        for i in (0, 2, 3, 6, 7):
            self.assertEqual(now[i], was[i])

    def test_another_shape_is_refused(self):
        for why, nodes in (("the scene's flag", changed(3, _2={"GameDataNameBool": "HavePlayedEvent.Other"})),
                           ("the step", changed(6, _2={"ChallengeName": "Test", "ChallengeStepName": "Other"})),
                           ("the area's wire", changed(1, _1=("Logic_Create", [(4, 0)]))),
                           ("a second area", NODES + [NODES[1]])):
            with self.subTest(why), self.assertRaises(ValueError):
                self.fix(logic(nodes))

    def test_a_file_already_changed_is_refused(self):
        with self.assertRaises(ValueError):
            self.fix(self.fix(logic()))


@unittest.skipIf(F.EV is None, "WAY2_RANDO (tools/rando, with its evfl library) not set")
class Steps(unittest.TestCase):
    ASK = {"Event1": ("SageOfTest", "Step05")}

    def flow(self, then=True):
        """Start -> Pick -> (0: Event1, 1: Side) ; Side -> Event1 ; Event1 (a step) -> End or nothing"""
        flow = F.EV.EventFlow()
        flow.version, flow.name = F.E.Version.V4, "Test"
        fc = flow.flowchart = F.Flowchart()
        fc.name = "Test"
        fc.actors = [F.actor("EventSystemActor", ["EventWait"]), F.actor("ChallengeSystemActor", ["EventExecuteProgressChallengeStep"]),
                     F.actor("GameDataActor", [], ["EventQueryIsGameDataBoolExp"])]
        end = F.action(fc, "End", "EventSystemActor", "EventWait", Frames=1)
        step = F.action(fc, "Event1", "ChallengeSystemActor", "EventExecuteProgressChallengeStep", end if then else None,
                        ChallengeName="SageOfTest", StepName="Step05")
        side = F.action(fc, "Side", "EventSystemActor", "EventWait", step, Frames=2)
        pick = F.switch(fc, "Pick", "GameDataActor", "EventQueryIsGameDataBoolExp", {0: step, 1: side}, GameDataName="Other_Exp")
        start = F.action(fc, "Start", "EventSystemActor", "EventWait", pick, Frames=3)
        fc.events = [start, pick, side, step, end]
        p = F.EntryPoint("Main")
        p.main_event = F.U.make_index(start)
        fc.entry_points.append(p)
        return F.write(flow)

    def fix(self, raw, ask=None):
        import quest_steps
        f = F.EV.EventFlow()
        f.read(quest_steps.only_forward(F.EV, "Test", raw, ask or self.ASK))
        return {e.name: e.data for e in f.flowchart.events}

    def test_every_way_to_the_request_asks_first_and_a_past_quest_goes_on(self):
        for then in (True, False):
            now = self.fix(self.flow(then))
            guard, = set(now) - {"Start", "Pick", "Side", "Event1", "End"}
            d = now[guard]
            self.assertEqual(d.params.data, {"GameDataName": "SageOfTest_IsAfter_Step05_Exp"})
            self.assertEqual({k: v.v.name for k, v in d.cases.items()}, {0: "End", 1: "Event1"} if then else {1: "Event1"})
            self.assertEqual([now["Pick"].cases[0].v.name, now["Side"].nxt.v.name], [guard, guard])
            self.assertEqual(now["Pick"].cases[1].v.name, "Side")

    def test_a_flow_not_as_expected_is_refused(self):
        for ask in ({"Event1": ("SageOfTest", "Step04")}, {"Event9": ("SageOfTest", "Step05")}, {"Side": ("SageOfTest", "Step05")}):
            with self.assertRaises(ValueError):
                self.fix(self.flow(), ask)

    BACK = {"Event2": ("AllTest", "Step01_01")}
    SEEN = ("HavePlayedEvent.One", "HavePlayedEvent.Two")

    def rollback(self):
        """Start -> Pick -> (0: Event2, 1: Side) ; Side -> Event2 ; Event2 (the quest set back) -> End"""
        flow = F.EV.EventFlow()
        flow.version, flow.name = F.E.Version.V4, "Test"
        fc = flow.flowchart = F.Flowchart()
        fc.name = "Test"
        fc.actors = [F.actor("EventSystemActor", ["EventWait"]), F.actor("ChallengeSystemActor", ["EventExecuteRollbackChallengeStep"]),
                     F.actor("GameDataActor", [], ["EventQueryIsGameDataBool"])]
        end = F.action(fc, "End", "EventSystemActor", "EventWait", Frames=1)
        back = F.action(fc, "Event2", "ChallengeSystemActor", "EventExecuteRollbackChallengeStep", end, ChallengeName="AllTest", ChallengeStep="Step01_01")
        side = F.action(fc, "Side", "EventSystemActor", "EventWait", back, Frames=2)
        pick = F.switch(fc, "Pick", "GameDataActor", "EventQueryIsGameDataBool", {0: back, 1: side}, GameDataName="Other", Index=-1)
        start = F.action(fc, "Start", "EventSystemActor", "EventWait", pick, Frames=3)
        fc.events = [start, pick, side, back, end]
        p = F.EntryPoint("Main")
        p.main_event = F.U.make_index(start)
        fc.entry_points.append(p)
        return F.write(flow)

    def test_a_quest_is_set_back_only_while_a_scene_is_not_seen(self):
        import quest_steps
        made = quest_steps.asked_first(F.EV, "Test", self.rollback(), {}, self.BACK, self.SEEN)
        f = F.EV.EventFlow()
        f.read(made)
        now = {e.name: e.data for e in f.flowchart.events}
        first, second = now["Pick"].cases[0].v.name, None
        self.assertEqual(now["Side"].nxt.v.name, first)
        second = now[first].cases[0].v.name
        self.assertEqual(set(now), {"Start", "Pick", "Side", "Event2", "End", first, second})
        self.assertEqual([now[n].params.data for n in (first, second)], [{"GameDataName": n, "Index": -1} for n in self.SEEN])
        self.assertEqual([{k: v.v.name for k, v in now[n].cases.items()} for n in (first, second)],
                         [{0: second, 1: "Event2"}, {0: "End", 1: "Event2"}])
        self.assertEqual(now["Event2"].nxt.v.name, "End")

    def test_the_first_pulls_two_steps_ask_each_their_own_question(self):
        """Lead -> Event3 (the quest's first step) -> Event4 (another quest's) -> nothing; and the step back beside them"""
        import quest_steps
        flow = F.EV.EventFlow()
        flow.version, flow.name = F.E.Version.V4, "Test"
        fc = flow.flowchart = F.Flowchart()
        fc.name = "Test"
        fc.actors = [F.actor("EventSystemActor", ["EventWait"]),
                     F.actor("ChallengeSystemActor", ["EventExecuteRollbackChallengeStep", "EventExecuteProgressChallengeStep"]),
                     F.actor("GameDataActor", [], ["EventQueryIsGameDataBool", "EventQueryIsGameDataBoolExp"])]
        other = F.action(fc, "Event4", "ChallengeSystemActor", "EventExecuteProgressChallengeStep", None, ChallengeName="Woods", StepName="Step01")
        first = F.action(fc, "Event3", "ChallengeSystemActor", "EventExecuteProgressChallengeStep", other, ChallengeName="AllTest", StepName="Step01")
        lead = F.action(fc, "Lead", "EventSystemActor", "EventWait", first, Frames=1)
        fc.events = [lead, first, other]
        p = F.EntryPoint("Main")
        p.main_event = F.U.make_index(lead)
        fc.entry_points.append(p)
        f = F.EV.EventFlow()
        f.read(quest_steps.asked_first(F.EV, "Test", F.write(flow), {"Event4": ("Woods", "Step01")}, {"Event3": ("AllTest", "Step01")}, self.SEEN))
        now = {e.name: e.data for e in f.flowchart.events}
        cases = lambda n: {k: v.v.name for k, v in now[n].cases.items()}
        one = now["Lead"].nxt.v.name
        two, woods = cases(one)[0], now["Event3"].nxt.v.name
        self.assertEqual((cases(one), cases(two), cases(woods)), ({0: two, 1: "Event3"}, {0: woods, 1: "Event3"}, {1: "Event4"}))
        self.assertEqual([now[n].params.data["GameDataName"] for n in (one, two, woods)], [*self.SEEN, "Woods_IsAfter_Step01_Exp"])
        self.assertIsNone(now["Event4"].nxt.v)

    def test_a_flow_with_no_such_step_back_is_refused(self):
        import quest_steps
        for back in ({"Event2": ("AllTest", "Step02")}, {"Event2": ("Other", "Step01_01")}, {"Side": ("AllTest", "Step01_01")}, {"Event9": ("AllTest", "Step01_01")}):
            with self.assertRaises(ValueError):
                quest_steps.asked_first(F.EV, "Test", self.rollback(), {}, back, self.SEEN)


if __name__ == "__main__":
    unittest.main()
