"""src/tierwords.ts (bug 1249) against THIS PC's game files, read only: the words the mod adds are over none of the game's.

  - none of the fourteen labels (families.ts UNSAID, each "_GetMessage" and "_GetCaption") is in any language's texts;
  - the Bow, the Slingshot, the Bracelet and the gauntlets have both under their second spelling in every language, and the
    game calls the first spelling by the second (ActorInfo's ActorName), so its own words are shown for them: the mod's rule
    for that name says "keep" (families.ts keepsWords). The two first bags have no second spelling;
  - the game's own chests of the Bow, the Slingshot and the gauntlets hold the first spelling, whose labels are the missing
    ones: their windows can only be made by the ActorName.

    WAY2_ROMFS=<the game's romfs> WAY2_RANDO=<tools/rando> python -I -B mod/tools/test_tier_words.py -v

Without both every test is skipped (said in the run's last line: skipped=N).
"""
import os
from pathlib import Path
import re
import sys
import unittest

HERE = Path(__file__).resolve().parent
ROMFS, RANDO = os.environ.get("WAY2_ROMFS"), os.environ.get("WAY2_RANDO")
FAMILIES = (HERE.parent / "src" / "families.ts").read_text(encoding="utf-8")
LINES = ("_GetMessage", "_GetCaption")
LANGUAGES = 16
CHESTS = (("ForestTemple/ForestTemple_Static", "Item_Range_Bow"), ("InsideTheDekuTree/InsideTheDekuTree_Static", "Item_Range_SlingShot"),
          ("DesertColossus/DesertColossus_Child_Static", "Item_Gauntlet_Silver"), ("InsideGanonCastle/InsideGanonCastle_Static", "Item_Gauntlet_Gold"))


def unsaid():
    return re.findall(r'"(\w+)"', re.search(r"const UNSAID\b[^=]*= \[(.*?)\];", FAMILIES, re.S).group(1))


def second(item):
    """A tier's second spelling, or None."""
    m = re.search(r'\["%s", "(\w+)"\]' % item, FAMILIES)
    return m.group(1) if m else None


@unittest.skipIf(not (ROMFS and RANDO), "WAY2_ROMFS and WAY2_RANDO (the game's romfs and the seed maker's readers on this PC) not set")
class TierWords(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, RANDO)
        sys.dont_write_bytecode = True
        import rando_seed
        import zstandard
        cls.maker, cls.zstd = rando_seed, zstandard
        cls.dicts = rando_seed.dictionaries(ROMFS, zstandard)
        cls.labels = {}
        for path in sorted(Path(ROMFS, "Mals").iterdir()):
            files = dict(rando_seed.sarc_read(cls.open(path)))
            cls.labels[path.name] = set(rando_seed.msbt_labels(files["ActorMsg/PouchContent.msbt"]))

    @classmethod
    def open(cls, path):
        return cls.maker.unpack(Path(path).read_bytes(), cls.zstd, cls.dicts)

    def test_none_of_the_games_words_is_replaced(self):
        self.assertEqual(len(unsaid()), 7)
        self.assertEqual(len(self.labels), LANGUAGES)
        for language, labels in self.labels.items():
            self.assertIn("Item_StickBag_Medium_GetMessage", labels, language)   # (the labels are read: else this shows nothing)
            self.assertEqual([i + line for i in unsaid() for line in LINES if i + line in labels], [], language)

    def test_the_second_spelling_has_the_words_and_the_game_goes_by_it(self):
        info = next(Path(ROMFS, "RSDB").glob("ActorInfo.*"))
        rows = self.maker.byml_parse(self.open(info))[0][1]
        name = {r[1]["__RowId"][1]: r[1]["ActorName"][1] for r in rows if "ActorName" in r[1]}
        self.assertEqual([i for i in unsaid() if second(i) is None], ["Item_StickBag_Small", "Item_NutBag_Small"])
        for item in unsaid():
            self.assertEqual(name[item], second(item) or item)
            for language, labels in self.labels.items() if second(item) else ():
                for line in LINES:
                    self.assertIn(second(item) + line, labels, language)

    def test_the_games_own_chests_hold_the_first_spelling(self):
        for file, item in CHESTS:
            self.assertIn(item.encode() + b"\0", self.open(Path(ROMFS, "Banc", file + ".bcett.byml.zs")), file)


if __name__ == "__main__":
    unittest.main()
