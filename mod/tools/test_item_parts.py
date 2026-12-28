"""tools/check_item_parts.py on invented packs (no game file): the good ones pass, each planted fault is found."""
import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.resolve()))
import check_item_parts as C

PARAM = "Actor/%s.engine__actor__ActorParam.bgyml"


def actor(name, refs, more=None):
    return {PARAM % name: {"$parent": "Work/Actor/Elsewhere.gyml", "Components": {r: "?Component/%s.bgyml" % f for r, f in refs.items()}},
            **{"Component/%s.bgyml" % f: {"$parent": "Work/Component/Default.gyml"} for f in refs.values() if f != "Shared"}, **(more or {})}


PACKS = {"Shield": actor("Shield", {"ASRef": "Shared"}),
         "Glove": actor("Glove", {"ASRef": "Shared", "AnimationRef": "GloveAnim", "PouchContentRef": "GlovePouch", "ModelInfoRef": "GloveModel"},
                        {"Component/GlovePouch.bgyml": {"$parent": "Work/Component/Default.gyml", "Held": {"Y": 0.5}}})}
ROWS = {"Tunic": {"InstanceHeapSize": 100, "PreActorRenderInfoHeapSize": 10}, "Glove": {"InstanceHeapSize": 120, "PreActorRenderInfoHeapSize": 12, "Min": {"X": 0.5},
                  "FmdbName": "Hand", "ModelVariationFmabFrame": 2.0}}
PARTS = {"borrow": [["shelf", "Shield", "Glove", "AnimationRef", "Glove", []], ["shelf", "Shield", "Glove", "PouchContentRef", "Glove", ["Held/Y"]]],
         "set": [["pick-up", "Glove", "PouchContentRef", ["Held/Y"]]], "rows": [["shelf", "Glove", ["Min/X"]]],
         "graph": [["shelf", "Shield", "Glove"]],
         "looks": [["Mitten", "Glove", {"FmdbName": "Hand", "ModelVariationFmabFrame": 2}]], "plain": ["Glove"], "heaps": ["Tunic", 32, ["Glove"]]}


class ItemParts(unittest.TestCase):
    def faults(self, change=lambda parts, packs, rows: None):
        parts, packs, rows = copy.deepcopy((PARTS, PACKS, ROWS))
        change(parts, packs, rows)
        return C.faults(parts, packs.get, rows)

    def test_the_good_ones_pass(self):
        self.assertEqual(self.faults(), [])

    def test_each_planted_fault_is_found(self):
        for change, says in [
            (lambda parts, packs, rows: packs["Glove"].pop("Component/GloveAnim.bgyml"), "is not in its pack"),
            (lambda parts, packs, rows: packs["Glove"][PARAM % "Glove"]["Components"].pop("AnimationRef"), "it has no AnimationRef"),
            (lambda parts, packs, rows: packs.pop("Glove"), "it has no pack"),
            (lambda parts, packs, rows: packs["Glove"]["Component/GlovePouch.bgyml"].pop("Held"), "has no number at Held/Y"),
            (lambda parts, packs, rows: rows["Glove"].pop("Min"), "row has no number at Min/X"),
            (lambda parts, packs, rows: packs["Shield"][PARAM % "Shield"]["Components"].pop("ASRef"), "plays None"),
            (lambda parts, packs, rows: rows["Glove"].update(ModelVariationFmabFrame=1.0), "pick-up of Mitten: its row"),
            (lambda parts, packs, rows: packs["Glove"]["Component/GloveModel.bgyml"].update(ModelVariationAnims=[{"Fmab": "A", "Frame": 1.0}]), "shows frame 0 of A, not 1"),
            (lambda parts, packs, rows: rows["Glove"].update(InstanceHeapSize=133), "is less than Glove's own"),
        ]:
            got = self.faults(change)
            self.assertTrue(any(says in g for g in got), (says, got))


if __name__ == "__main__":
    unittest.main()
