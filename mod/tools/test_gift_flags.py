"""tools/check_gift_flags.py's walk on invented flows (no game file): each planted fault is found.

    python -I -B mod/tools/test_gift_flags.py -v
"""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace as N

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_gift_flags as C

KINDS = {k: type(k, (N,), {}) for k in ("ActionEvent", "SwitchEvent", "SubFlowEvent", "ForkEvent")}
C.ev = N(**KINDS)
FLAG, HEART = "Test_Given", {"Obj_Heart_Piece"}
to = lambda x: N(v=x)


def flow(entries, **steps):
    """`steps`: name=(kind, what, next...); a next is a step's name or None"""
    made = {name: N(name=name, data=None) for name in steps}
    at = lambda name: to(made[name] if name else None)
    for name, (kind, *a) in steps.items():
        if kind == "set":
            d = KINDS["ActionEvent"](actor_action=to(C.SET), params=N(data={"GameDataName": FLAG, "Value": True}), nxt=at(a[0]))
        elif kind == "do":
            d = KINDS["ActionEvent"](actor_action=to("EventWait"), params=None, nxt=at(a[0]))
        elif kind == "ask":
            d = KINDS["SwitchEvent"](actor_query=to("EventQueryIsAdult"), params=None, cases={i: at(x) for i, x in enumerate(a)})
        elif kind == "call":
            d = KINDS["SubFlowEvent"](res_flowchart_name="", entry_point_name=a[0], params=None, nxt=at(a[1]))
        elif kind == "give":
            d = KINDS["SubFlowEvent"](res_flowchart_name="NpcCommon", entry_point_name="NpcCommon_HandOver_" + a[0],
                                      params=N(data=a[1]), nxt=at(a[2]))
        made[name].data = d
    return N(events=list(made.values()), entry_points=[N(name=n, main_event=at(x)) for n, x in entries.items()])


HANDED = "NpcToPlayer_NoDisplay"


class Walk(unittest.TestCase):
    def faults(self, fc, *more, **kw):
        return sorted(x.split(" ")[0] for x in C.early(fc, FLAG, *more, **kw))

    def test_a_flag_past_its_hand_over(self):
        fc = flow({"Talk": "a"}, a=("give", HANDED, {"ReveiveItem": "Obj_Heart_Piece"}, "b"), b=("set", None))
        self.assertEqual(self.faults(fc), [])
        self.assertEqual(self.faults(fc, HEART, sure=True), [])

    def test_something_taken_from_link_is_no_hand_over(self):
        fc = flow({"Talk": "a"}, a=("give", "PlayerToNpc", {"PaidRupee": -10}, "b"), b=("set", None))
        self.assertEqual(self.faults(fc), ["Talk"])

    def test_flows_that_call_each_other(self):
        """(Round and Again end by one another: asked in the wrong order, Again seemed never to end)"""
        fc = flow({"Talk": "a", "Round": "r", "Again": "g"},
                  a=("call", "Round", "b"), b=("call", "Again", "c"), c=("set", None),
                  r=("ask", None, "r2"), r2=("call", "Again", None), g=("call", "Round", "g2"), g2=("do", None))
        self.assertIn("Talk", self.faults(fc))

    def test_an_entry_its_own_flow_calls_is_asked_alone_too(self):
        fc = flow({"Talk": "a", "Open": "o"},
                  a=("give", HANDED, {"ReveiveItem": "Obj_Heart_Piece"}, "b"), b=("call", "Open", None), o=("set", None))
        self.assertEqual(self.faults(fc), ["Open"])

    def test_another_item_is_not_the_gift(self):
        for item in ("Obj_Rupee_Red", "Item_FishingRod"):
            fc = flow({"Talk": "a"}, a=("give", HANDED, {"ReceiveItem": item}, "b"), b=("set", None))
            self.assertEqual(self.faults(fc, HEART), ["Talk"], item)

    def test_a_hand_over_that_names_no_item_is_not_sure(self):
        fc = flow({"Talk": "a"}, a=("give", HANDED, {"ActorName": "TakenRewardActor"}, "b"), b=("set", None))
        self.assertEqual(self.faults(fc, HEART), [])
        self.assertEqual(self.faults(fc, HEART, sure=True), ["Talk"])


if __name__ == "__main__":
    unittest.main()
