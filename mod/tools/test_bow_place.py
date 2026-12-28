"""src/bowplace.ts (bug 1055) against THIS PC's game files, read only: the one patch of the child's list of held things.

  - the file is in one pack of the game's, the child's, and in no folder of its own: Longshot puts it into no other;
  - with the patch the list has one line more, Weapon_Range_Bow, which is the adult's own line, every value and its type;
    all else of it is as it was, and the adult's list and the one both share are not named;
  - no prepared patch (mod/romfs, made on this PC) is of that file or of a pack that has it;
  - the Bow and the magic arrows stay marked for an adult alone in the pouch's table (test_wheel_ages.py asks that of the
    table as served), and the child's shots stay Deku Seeds: with them a Fire Arrow stopped the game once (bug 90), so the
    line must not make him able to shoot one. That it does not, only the game shows.

    WAY2_ROMFS=<the game's romfs> WAY2_RANDO=<tools/rando> python -I -B mod/tools/test_bow_place.py -v

Without both, or without node, every test is skipped (said in the run's last line: skipped=N). Needs the zstandard module.
"""
import copy
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import unittest

HERE = Path(__file__).resolve().parent
ROMFS, RANDO, NODE = os.environ.get("WAY2_ROMFS"), os.environ.get("WAY2_RANDO"), shutil.which("node")
SOURCE = HERE.parent / "src" / "bowplace.ts"
LIST = "Component/ActorHolderParam/%s.game__component__ActorHolderParam.bgyml"
CHILD, ADULT, BOTH = (LIST % who for who in ("Player_Child", "Player_Adult", "Player"))
LINES, BOW = "ActorHoldSettings", "Weapon_Range_Bow"
SHOTS = "Component/EquipmentUserParam/Player_Child.game__component__EquipmentUserParam.bgyml"


@unittest.skipIf(not (ROMFS and RANDO and NODE), "WAY2_ROMFS and WAY2_RANDO (the game's romfs and the seed maker's readers on this PC) or node not there")
class BowPlace(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sys.path[:0] = [os.path.abspath(RANDO)]
        import rando_locations as loc
        import rando_seed as seed
        import zstandard as zs
        cls.seed = seed
        dicts = loc.dictionaries(ROMFS, zs)
        cls.pack = staticmethod(lambda path: seed.sarc_read(loc.unpack(path.read_bytes(), zs, dicts)))
        cls.packs = sorted(Path(ROMFS, "Pack").rglob("*.pack.zs"))
        cls.child, cls.adult = (cls.pack(Path(ROMFS, "Pack/Actor/%s.pack.zs" % who)) for who in ("Player_Child", "Player_Adult"))

    def tree(self, data):
        """the file's nodes, each (type, value)"""
        return self.seed.byml_parse(data)[0]

    def patches(self):
        """what src/bowplace.ts declares"""
        self.assertTrue(SOURCE.is_file(), "the child's list of held things gets no line for the Bow (src/bowplace.ts)")
        code = "const m = await import(%s); const out = []; m.declareBowPlace((d) => out.push(d)); console.log(JSON.stringify(out));" % json.dumps(SOURCE.as_uri())
        r = subprocess.run([NODE, "--no-warnings", "--experimental-transform-types", "--input-type=module", "-e", code],
                           capture_output=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr.decode("utf-8", "replace")[-1500:])
        return json.loads(r.stdout)

    def test_the_bug_the_child_has_no_line_for_the_bow(self):
        lines = {who: self.tree(files[name])[1][LINES][1] for who, files, name in (("child", self.child, CHILD), ("adult", self.adult, ADULT), ("both", self.child, BOTH))}
        self.assertEqual({who: BOW in found for who, found in lines.items()}, {"child": False, "adult": True, "both": False})

    def test_with_the_patch_it_is_the_adults_line_and_nothing_else_changes(self):
        patch, = self.patches()
        self.assertEqual(patch["target"], CHILD)
        op, = patch["ops"]
        self.assertEqual(op["op"], "add")
        was = self.tree(self.child[CHILD])
        now = copy.deepcopy(was)
        (top, key), (from_top, donor) = op["path"].split("/"), op["from"].split("/")
        self.assertEqual((top, from_top), (LINES, LINES))
        rows = now[1][LINES][1]
        self.assertNotIn(key, rows)
        rows[key] = copy.deepcopy(rows[donor])
        for field, value in op.get("set", {}).items():
            self.assertEqual(rows[key][1][field][0], "string", field)   # (a set keeps a node's type)
            rows[key][1][field] = ("string", value)
        self.assertEqual(rows.pop(BOW), self.tree(self.adult[ADULT])[1][LINES][1][BOW])
        self.assertEqual(now, was)

    def test_the_file_is_the_childs_pack_alone(self):
        self.assertFalse(Path(ROMFS, CHILD).exists())
        self.assertGreater(len(self.packs), 1000)
        self.assertEqual([p.name for p in self.packs if CHILD in self.pack(p)], ["Player_Child.pack.zs"])

    def test_no_prepared_patch_is_of_it(self):
        made = [p.relative_to(HERE.parent / "romfs").as_posix() for p in (HERE.parent / "romfs").rglob("*.lspatch")]
        if not made:
            self.skipTest("mod/romfs (made on this PC) not there")
        self.assertEqual([p for p in made if "ActorHolderParam" in p or p.startswith("Pack/Actor/Player_")], [])

    def test_the_childs_shots_are_deku_seeds(self):
        self.assertEqual(self.tree(self.child[SHOTS])[1]["ArrowActorName"], ("string", "Work/Actor/Shootable_DekuSeed.engine__actor__ActorParam.gyml"))


if __name__ == "__main__":
    unittest.main()
