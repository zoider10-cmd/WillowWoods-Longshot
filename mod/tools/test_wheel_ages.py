"""src/wheel.ts's AGE_ONLY (bug 1054) against THIS PC's game files, read only: which of the wheel's items only one age can use.

  - every name of WHEEL_ITEMS that the game's pouch table lists has one pair of age marks there, and AGE_ONLY names exactly
    those marked for one age, under that age;
  - the names the table does not list are the known ones (a new one has no age anybody read);
  - the other way round (bug 1192): every item of the table's Items page an age can use is in WHEEL_ITEMS, but for the
    known others (NOT_OURS);
  - the table as this mod serves it (mod/romfs, made on this PC; skipped without) marks the wheel's items the same.

    WAY2_ROMFS=<the game's romfs> WAY2_RANDO=<tools/rando> python -I -B mod/tools/test_wheel_ages.py -v

Without both every test is skipped (said in the run's last line: skipped=N).
"""
import os
from pathlib import Path
import re
import sys
import unittest

HERE = Path(__file__).resolve().parent
ROMFS, RANDO = os.environ.get("WAY2_ROMFS"), os.environ.get("WAY2_RANDO")
WHEEL = (HERE.parent / "src" / "wheel.ts").read_text(encoding="utf-8")
TABLE = "UI/Pouch/PouchTable/PouchTable.game__ui__PouchTable.bgyml"
SERVED = HERE.parent / "romfs" / (TABLE + ".lspatch")
UNLISTED = {"Item_GlassTruth"}   # (the Lens is Armor_GlassTruth there, for both ages)
# The Items page's usable names that are not in WHEEL_ITEMS, each with why (one that is not so any more fails too)
NOT_OURS = {
    "Item_Arrow_Normal": "the Bow's own arrows: the game answers for the Bow by Weapon_Range_Bow",
    "Pouch_Range_BowAndArrow_Fire": "the page's picture of the Bow with Item_Arrow_Fire, which is in the list",
    "Pouch_Range_BowAndArrow_Ice": "the same of Item_Arrow_Ice",
    "Pouch_Range_BowAndArrow_Light": "the same of Item_Arrow_Light",
    "Pouch_Amiibo": "the amiibo place, no item a seed holds",
}


def names(text):
    return re.findall(r'"(\w+)"', text)


def wheel_items():
    return names(re.search(r"const WHEEL_ITEMS\b[^=]*= \[\n(.*?)\n\];", WHEEL, re.S).group(1))


def age_only():
    body = re.search(r"const AGE_ONLY\b[^=]*= \{\n(.*?)\n\};", WHEEL, re.S).group(1)
    return {m.group(1): names(m.group(2)) for m in re.finditer(r"(adult|child): \[(.*?)\]", body, re.S)}


@unittest.skipIf(not (ROMFS and RANDO), "WAY2_ROMFS and WAY2_RANDO (the game's romfs and the seed maker's readers on this PC) not set")
class WheelAges(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sys.path[:0] = [os.path.abspath(RANDO), str(HERE)]
        import rando_locations
        cls.loc = rando_locations
        cls.raw = Path(ROMFS, TABLE).read_bytes()

    def marks(self, raw):
        """{actor: {(adult, child), ...}} of every row"""
        found = {}

        def walk(node):
            if isinstance(node, dict):
                if "ActorShort" in node:
                    found.setdefault(node["ActorShort"], set()).add((bool(node.get("IsUsableAdult")), bool(node.get("IsUsableChild"))))
                for value in node.values():
                    walk(value)
            elif isinstance(node, list):
                for value in node:
                    walk(value)
        walk(self.loc.Byml(raw).root)
        return found

    def check(self, raw):
        marks, items = self.marks(raw), wheel_items()
        self.assertGreater(len(items), 40)
        self.assertEqual({n for n in items if n not in marks}, UNLISTED)
        for name in items:
            self.assertEqual(len(marks.get(name, {0})), 1, name)
        for age, pair in (("adult", (True, False)), ("child", (False, True))):
            listed = age_only()[age]
            self.assertEqual(len(listed), len(set(listed)), age)
            self.assertEqual(set(listed), {n for n in items if marks.get(n) == {pair}}, age)

    def check_page(self, raw):
        rows = [a for place in self.loc.Byml(raw).root["ItemArray"] for a in place["Actor"]]
        usable = {a["ActorShort"] for a in rows if a.get("IsUsableAdult") or a.get("IsUsableChild")}
        self.assertGreater(len(usable), 40)
        self.assertEqual(usable - set(wheel_items()), set(NOT_OURS))

    def test_the_games_table(self):
        self.check(self.raw)

    def test_every_usable_item_of_the_games_page_is_ours(self):
        self.check_page(self.raw)

    @unittest.skipIf(not SERVED.is_file(), "mod/romfs (made on this PC) not there")
    def test_the_table_as_served(self):
        import lspatch
        served = lspatch.apply(self.raw, SERVED.read_bytes())
        self.check(served)
        self.check_page(served)


if __name__ == "__main__":
    unittest.main()
