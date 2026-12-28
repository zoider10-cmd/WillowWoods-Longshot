"""Synthetic map inputs. Run python -I -B mod/tools/test_make_fixes.py -v"""
import json
import os
import re
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_fixes


class MapTests(unittest.TestCase):
    market = "Banc/Market/Test_1_Static.bcett.byml"
    forest = "Banc/ForestTemple/Test_Dynamic.bcett.byml.zs"
    other = "Banc/Extra/Layer/Test_Static.bcett.byml.zs"

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.source = self.root / "maps.txt"
        self.enterContext(patch.object(make_fixes, "MOD", str(self.root)))

    def test_matches_reference_without_requiring_it(self):
        names = [self.market, self.forest, self.other]
        self.source.write_bytes(("\r\n".join(names + [self.market + ".zs", ""])).encode("utf-8-sig"))
        result = make_fixes.map_paths(self.source)
        self.assertEqual(result, sorted([self.market + ".zs", self.forest, self.other]))
        reference = self.root / "test/local/world.json"
        reference.parent.mkdir(parents=True)
        reference.write_text(json.dumps({"files": [{"rel": name} for name in names]}), encoding="utf-8")
        self.assertEqual(result, make_fixes.map_paths(None))

    def test_invalid_paths_never_reach_extraction(self):
        for bad in ("../", "Banc/../Test_Static.bcett.byml", "Banc/C:/Test_Dynamic.bcett.byml",
                    self.market + ".zip", self.forest.replace("/", "\\"), self.other.replace("_Static", "")):
            with self.subTest(bad=bad):
                self.source.write_text("\n".join([self.market, self.forest, bad]), encoding="utf-8")
                with self.assertRaisesRegex(SystemExit, ":3: expected"):
                    make_fixes.map_paths(self.source)

    def test_stock_catalogue_rejects_unverified_maps(self):
        for extra in ("", "\nBanc/Extra", "../outside"):
            row = {"files": [self.market, self.forest, extra]}
            self.source.write_text(json.dumps({"lists": {"actors": [], "maps": [row]}}), encoding="utf8")
            with self.assertRaisesRegex(SystemExit, "unrecognized stock maps"):
                make_fixes.stock_paths(self.source)

    def test_incomplete_lists_do_not_fall_back(self):
        for paths in ("", self.market, self.forest):
            with self.subTest(paths=paths):
                self.source.write_text(paths, encoding="utf-8")
                with self.assertRaisesRegex(SystemExit, "missing Banc/"):
                    make_fixes.map_paths(self.source)


class ShopFlowTests(unittest.TestCase):
    """The shops' flow is one fix: the bottles, and (bug 787) the first version's cure of its bug 213, which was left
    behind when the fixes were carried over: a tunic on a shelf of the Goron or Zora shop refused to young Link."""

    def made(self):
        from unittest.mock import MagicMock
        R = MagicMock()
        R.SHOP_FLOW = "Event/EventFlow/DisplayShop.bfevfl.zs"
        R.shop_tunic_flow.side_effect = lambda raw: raw + b"|tunics"
        with (patch.object(make_fixes, "shop_bottles", lambda _, raw: raw + b"|bottles"),
              patch.object(make_fixes, "shop_next_tiers", lambda _, raw: raw + b"|tiers"),
              patch.object(make_fixes, "shop_shields", lambda _, raw: raw + b"|shields"),
              patch.object(make_fixes, "shop_supplies", lambda _, raw: raw + b"|supplies")):
            (paths, fn), = [(p, f) for n, p, f in make_fixes.fixes(R, [], [], make_fixes.cut_settings(), push_packs=[])
                            if n == "shop_bottles"]
            self.assertEqual(paths, [R.SHOP_FLOW])
            return fn({R.SHOP_FLOW: b"flow"})[R.SHOP_FLOW]

    def test_tunics_are_sold_at_either_age(self):
        self.assertIn(b"|bottles", self.made())
        self.assertIn(b"|tunics", self.made(), "the shops' flow still refuses young Link a tunic")

    def test_the_next_tier_is_sold(self):
        self.assertIn(b"|tiers", self.made(), "a shelf's Hookshot, Bow or Slingshot is refused once Link holds one")

    def test_supplies_are_sold_early(self):
        self.assertIn(b"|supplies", self.made(), "a check's shelf of bombs is refused before the Goron's Ruby quest (bug 802)")

    def test_a_second_shield_is_sold(self):
        self.assertIn(b"|shields", self.made(), "a check's shelf of a shield is refused while Link has one (bug 855)")


class AdultDoorTests(unittest.TestCase):
    """The Deku Tree's mouth and the Well's bottom door are made for every seed (their collision is an asset patch,
    served whenever the mod is on), whatever rando_adult_doors says; the well's fix as the seed maker's main() makes it."""

    def stub(self):
        from unittest.mock import MagicMock
        R = MagicMock()
        R.WELL_DOOR_MODEL = "Model/Well.bfres.zs"
        R.WELL_DOOR_WALLS = (("Phive/Dry_X3_Z4.bphsc.zs", b"dry", ((7, 0), (10, 0)), 1),
                             ("Phive/Rainy_X3_Z4.bphsc.zs", b"rain", ((7, 0), (10, 0)), 1))
        R.WELL_DOOR_SHAPE, R.WELL_PLUG_SHAPE, R.WELL_PLUG_FACES = "door", "plug", ((1, 2), (3, 4))
        R.DEKU_MOUTH_FILES, R.DEKU_MOUTH_CELL = ("Banc/Adult_Dynamic.bcett.byml.zs", "Banc/Child_Dynamic.bcett.byml.zs"), "Phive/Deku.bphsc.zs"
        R.well_door_hidden.side_effect = lambda data, shape: data + b"|hidden:" + shape.encode()
        R.model_tris_hidden.side_effect = lambda data, shape, boxes, expect: data + b"|tris:%s:%d" % (shape.encode(), expect)
        R.well_wall_off.side_effect = lambda data, piece, kinds, places: data + b"|off:" + piece + b":%r" % (places,)
        return R

    def test_both_doors_open_whatever_the_setting(self):
        R = self.stub()
        for value in (0, 1, 2, 3):
            cut = dict(make_fixes.cut_settings(), rando_adult_doors=value)
            names = [n for n, _, _ in make_fixes.fixes(R, [], [], cut, push_packs=[])]
            self.assertIn("deku_mouth", names, value)
            self.assertIn("well_door", names, value)
            self.assertLess(names.index("lake_tree"), names.index("deku_mouth"))
            self.assertLess(names.index("deku_mouth"), names.index("well_door"))
            self.assertLess(names.index("well_door"), names.index("sign_grotto"))   # (main()'s order: 16142, 16179, 16194)
        self.assertNotIn("rando_adult_doors", make_fixes.CUT_KEYS)

    def test_well_door_as_the_seed_maker_makes_it(self):
        R = self.stub()
        cut = make_fixes.cut_settings()
        (paths, fn), = [(p, f) for n, p, f in make_fixes.fixes(R, [], [], cut, push_packs=[]) if n == "well_door"]
        self.assertEqual(paths, ["Model/Well.bfres.zs", "Phive/Dry_X3_Z4.bphsc.zs", "Phive/Rainy_X3_Z4.bphsc.zs"])
        out = fn({p: p.encode() for p in paths})
        self.assertEqual(out, {"Model/Well.bfres.zs": b"Model/Well.bfres.zs|hidden:door|tris:plug:4",
                               "Phive/Dry_X3_Z4.bphsc.zs": b"Phive/Dry_X3_Z4.bphsc.zs|off:dry:[1]",
                               "Phive/Rainy_X3_Z4.bphsc.zs": b"Phive/Rainy_X3_Z4.bphsc.zs|off:rain:[1]"})


def _f(x):
    import struct
    return (0xD2, struct.pack("<f", x))


def _d(**k):
    import collections
    return ("dict", collections.OrderedDict(k))


def _cylinder(half, radius, x=0.0, lower=None):
    """a shape's cylinder as the seed maker's reader gives it: its two ends along Y, its radius"""
    return _d(CenterA=_d(X=_f(x), Y=_f(-half if lower is None else lower), Z=_f(0.0)),
              CenterB=_d(X=_f(x), Y=_f(half), Z=_f(0.0)), Radius=_f(radius))


def _reader():
    """the seed maker's readers over made-up data: a pack is a dict of its files, a file is its tree"""
    from unittest.mock import MagicMock
    R = MagicMock()
    R.sarc_read.side_effect = lambda pack: pack
    R.byml_parse.side_effect = lambda tree: (tree, 7)
    return R


class LakeRingTests(unittest.TestCase):
    """The ring over the Water Temple's gate (the research note of 2026-12-06, seen in the game): its hit
    zone stands 0.10 m in front of its body, so the Hookshot's tip bounces before its hit counts; the zone's front
    cylinder 0.7 long each way, the same radius, and one shot opens the gate. A typed patch of the two numbers."""
    SHAPE = "Phive/ShapeParam/Obj_LakeHrl_SwitchHit_A_01__Tgt.phive__ShapeParam.bgyml"
    PACK = "Pack/Actor/Obj_LakeHrl_SwitchHit_A_01.pack.zs"

    def ring(self, *cylinders):
        return {self.SHAPE: _d(Cylinder=("array", list(cylinders))), "Other/File.bgyml": _d(Radius=_f(1.0))}

    def patch(self, pack):
        fn = getattr(make_fixes, "ring_patch", None)
        self.assertIsNotNone(fn, "make_fixes makes no fix of the ring's hit zone: every Hookshot shot at it bounces")
        return fn(_reader(), pack)

    def test_the_ring_is_one_of_the_fixes_made_for_every_seed(self):
        from unittest.mock import MagicMock
        made = make_fixes.fixes(MagicMock(), [], [], make_fixes.cut_settings(), push_packs=[])
        names = [n for n, _, _ in made]
        self.assertIn("lake_ring", names, "no fix deepens the ring's hit zone")
        self.assertEqual(names.index("lake_ring"), names.index("lake_tree") + 1)
        self.assertEqual([p for n, p, _ in made if n == "lake_ring"], [[self.PACK]])

    def test_the_front_cylinder_alone_is_made_deeper_and_no_wider(self):
        import copy
        pack = self.ring(_cylinder(0.25, 0.38), _cylinder(0.2113, 0.52))
        before = copy.deepcopy(pack)
        patch = self.patch(pack)
        self.assertEqual(pack, before, "the pack is read, never written")
        self.assertEqual(patch["target"], self.SHAPE)
        self.assertEqual(patch["ops"], [{"op": "set", "path": "Cylinder/1/CenterA/Y", "value": -0.7, "type": "float"},
                                        {"op": "set", "path": "Cylinder/1/CenterB/Y", "value": 0.7, "type": "float"}])
        # (the widest cylinder is the front one wherever it stands in the list)
        swapped = self.patch(self.ring(_cylinder(0.2113, 0.52), _cylinder(0.25, 0.38)))
        self.assertEqual([op["path"] for op in swapped["ops"]], ["Cylinder/0/CenterA/Y", "Cylinder/0/CenterB/Y"])

    def test_the_patched_shape_differs_from_the_games_in_the_two_ends_only(self):
        pack = self.ring(_cylinder(0.25, 0.38), _cylinder(0.2113, 0.52))
        patch = self.patch(pack)
        changed = make_fixes.key_ops_changes(pack[self.SHAPE], patch["ops"])
        self.assertEqual(sorted(changed), ["Cylinder/1/CenterA/Y", "Cylinder/1/CenterB/Y"])
        for path, (was, now) in changed.items():
            self.assertAlmostEqual(abs(was), 0.2113, places=6, msg=path)
            self.assertAlmostEqual(abs(now), 0.7, places=6, msg=path)
        with self.assertRaisesRegex(ValueError, "Cylinder/2"):
            make_fixes.key_ops_changes(pack[self.SHAPE], [{"op": "set", "path": "Cylinder/2/CenterA/Y", "value": 1.0, "type": "float"}])

    def test_a_shape_that_is_not_the_rings_is_refused(self):
        for why, pack in (
                ("one cylinder", self.ring(_cylinder(0.2113, 0.52))),
                ("deep already", self.ring(_cylinder(0.25, 0.38), _cylinder(0.7, 0.52))),
                ("its ends not about its middle", self.ring(_cylinder(0.25, 0.38), _cylinder(0.2113, 0.52, lower=-0.3))),
                ("off its axis", self.ring(_cylinder(0.25, 0.38), _cylinder(0.2113, 0.52, x=0.2))),
                ("no such file", {"Other/File.bgyml": _d()})):
            with self.subTest(why=why):
                self.assertIsNotNone(getattr(make_fixes, "ring_patch", None), "make_fixes makes no fix of the ring's hit zone")
                with self.assertRaises(ValueError):
                    make_fixes.ring_patch(_reader(), pack)


class VineCatchTests(unittest.TestCase):
    """The vines of Lake Hylia's dead tree (the research note of 2026-12-06, seen in the game): they never hold the
    Hookshot's tip; the game's own plate over them does once it is solid for Link and of Grass/Vine. The plate at the
    tree is made an actor of this mod's own, there always, by typed placement ops; the plate's other placements and
    the game's pack stay what they are; the baked climbing boxes' tag (bug 119) stays too."""
    WALL, FLAG, ALWAYS = "FldObj_AirWall_Hookshot", "WaterTemple_Room07_00", "Always_Exp"
    MAPS = ("Banc/HyruleField/HyruleField_Adult_Dynamic.bcett.byml.zs", "Banc/HyruleField/HyruleField_Child_Dynamic.bcett.byml.zs")
    BAKED = ("Phive/Adult.bphsc.zs", "Phive/Child.bphsc.zs")
    PACK = "Pack/Actor/FldObj_AirWall_Hookshot.pack.zs"

    def reader(self):
        R = _reader()
        R.byml_build.side_effect = lambda tree, version: tree
        R.TREE_WALL, R.TREE_WALL_FILES, R.BAKED_TREE_FILES, R.ALWAYS_EXP = (self.WALL, self.FLAG), self.MAPS, self.BAKED, self.ALWAYS
        R.baked_climb_hook.side_effect = lambda data: data + b"|tagged"
        return R

    @staticmethod
    def placement(gyaml, number, flag=None, negated=True):
        import struct
        node = _d(Gyaml=("string", gyaml), Hash=(0xD5, struct.pack("<Q", number)),
                  Translate=("array", [_f(-196.3), _f(144.8), _f(515.4)]), Scale=("array", [_f(0.87), _f(1.21), _f(0.29)]))
        if flag:
            node[1]["Presence"] = _d(FlagName=("string", flag), IsCheckLazy=(0xD0, struct.pack("<I", 0)),
                                     IsNegation=(0xD0, struct.pack("<I", int(negated))))
        return node

    def map(self, *more):
        return _d(Actors=("array", [self.placement("Obj_Other", 1), self.placement(self.WALL, 2, self.FLAG),
                                    self.placement(self.WALL, 3, "AnotherFlag"), self.placement(self.WALL, 4)] + list(more)))

    def pack(self, hits="HitOnlyHookshot", boxes=1):
        work = lambda path: ("string", "Work/" + path.replace(".bgyml", ".gyml"))
        return {
            "Actor/FldObj_AirWall_Hookshot.engine__actor__ActorParam.bgyml": _d(Components=_d(PhysicsRef=("string", "?Component/Physics/P.bgyml"))),
            "Component/Physics/P.bgyml": _d(ControllerSetPath=work("Phive/ControllerSetParam/S.bgyml")),
            "Phive/ControllerSetParam/S.bgyml": _d(RigidBodyEntityNamePathAry=("array", [_d(FilePath=work("Phive/RigidBodyEntityParam/B.bgyml"))]),
                                                   ShapeNamePathAry=("array", [_d(FilePath=work("Phive/ShapeParam/Shared.bgyml"))])),
            "Phive/RigidBodyEntityParam/B.bgyml": _d(EnableSubLayerHitMask=("string", hits), SubLayerEntity=("string", "AirWall")),
            "Phive/ShapeParam/Shared.bgyml": _d(Box=("array", [_d(MaterialPresets=("array", [("string", "Material_AirWall_All")]))] * boxes)),
        }

    def tree_fix(self, R):
        (paths, fn), = [(p, f) for n, p, f in make_fixes.fixes(R, [], [], make_fixes.cut_settings(), push_packs=[]) if n == "lake_tree"]
        return paths, fn

    def test_the_plate_at_the_tree_is_made_the_catch_and_stays(self):
        import copy
        import struct
        R = self.reader()
        paths, fn = self.tree_fix(R)
        self.assertEqual(paths, list(self.MAPS) + list(self.BAKED) + [self.PACK], "the plate's pack is read too, to see it is the one known")
        was = self.map()
        files = {self.MAPS[0]: copy.deepcopy(was), self.MAPS[1]: copy.deepcopy(was), self.BAKED[0]: b"a", self.BAKED[1]: b"c", self.PACK: self.pack()}
        out = fn(files)
        self.assertEqual(sorted(out), sorted(self.MAPS + self.BAKED), "the plate's own pack is never written: its other placements keep it")
        self.assertEqual((out[self.BAKED[0]], out[self.BAKED[1]]), (b"a|tagged", b"c|tagged"), "the climbing boxes' tag stays")
        name = getattr(make_fixes, "vine_name", lambda R: None)(R)
        self.assertRegex(name or "", r"^FldObj_M[0-9a-f]{8}_VineCatch$", "the plate is taken out of the map, not made a catch of this mod's own")
        for rel in self.MAPS:
            self.assertEqual(out[rel][0], "dict", "the plate is taken out of the map, not made a catch of this mod's own")
            actors = out[rel][1]["Actors"][1]
            self.assertEqual(len(actors), 4, "no placement taken out or put in")
            plate = actors[1][1]
            self.assertEqual(plate["Gyaml"], ("string", name))
            self.assertEqual(plate["Presence"][1]["FlagName"], ("string", self.ALWAYS), "there always: before and after the Water Temple's room 7")
            self.assertEqual(struct.unpack("<I", plate["Presence"][1]["IsNegation"][1])[0], 0, "an always-true formula, negated, would hide it")
            for kept in ("Hash", "Translate", "Scale"):
                self.assertEqual(plate[kept], was[1]["Actors"][1][1][1][kept], kept)
            for k in (0, 2, 3):
                self.assertEqual(actors[k], was[1]["Actors"][1][k], "the plate's other placements, and every other actor, as the game has them")

    def test_the_typed_ops_are_three_sets_of_the_one_plate(self):
        import copy
        R = self.reader()
        fn = getattr(make_fixes, "vine_plate", None)
        self.assertIsNotNone(fn, "make_fixes makes no catch over the vines: the Hookshot's tip comes back from them")
        was = self.map()
        now = fn(R, copy.deepcopy(was), "FldObj_M00000000_VineCatch")
        ops = make_fixes.placement_ops(R, was, now)
        self.assertEqual(sorted((op["op"], op["hash"], op["path"], op["value"]) for op in ops), [
            ("set", "0x0000000000000002", "Gyaml", "FldObj_M00000000_VineCatch"),
            ("set", "0x0000000000000002", "Presence/FlagName", self.ALWAYS),
            ("set", "0x0000000000000002", "Presence/IsNegation", False)])
        make_fixes.ops_check(R, was, now, ops)
        for lost in range(3):   # (the check of the ops against the made file still tells an op gone)
            with self.assertRaises(ValueError):
                make_fixes.ops_check(R, was, now, ops[:lost] + ops[lost + 1:])
        made = make_fixes.vine_made(R, [{"target": rel, "placements": ops} for rel in self.MAPS], "FldObj_M00000000_VineCatch")
        self.assertEqual(made, {"actor": "FldObj_M00000000_VineCatch", "from": self.WALL,
                                "plates": {rel: "0x0000000000000002" for rel in self.MAPS}})
        with self.assertRaises(ValueError):
            make_fixes.vine_made(R, [{"target": self.MAPS[0], "placements": ops}], "FldObj_M00000000_VineCatch")
        with self.assertRaises(ValueError):
            make_fixes.vine_made(R, [{"target": rel, "placements": ops[:2]} for rel in self.MAPS], "FldObj_M00000000_VineCatch")

    def test_a_map_or_a_pack_that_is_not_the_one_known_is_refused(self):
        R = self.reader()
        plate = getattr(make_fixes, "vine_plate", None)
        self.assertIsNotNone(plate, "make_fixes makes no catch over the vines")
        for why, tree in (("no plate by the flag", _d(Actors=("array", [self.placement(self.WALL, 3, "AnotherFlag")]))),
                          ("two of them", self.map(self.placement(self.WALL, 5, self.FLAG))),
                          ("a plate there once the flag is set", _d(Actors=("array", [self.placement(self.WALL, 2, self.FLAG, negated=False)])))):
            with self.subTest(why=why), self.assertRaises(ValueError):
                plate(R, tree, "FldObj_M00000000_VineCatch")
        make_fixes.vine_known(R, self.pack())
        for why, pack in (("hit by more than the Hookshot", self.pack(hits="Default")), ("two boxes", self.pack(boxes=2)),
                          ("no body", {k: v for k, v in self.pack().items() if "RigidBody" not in k})):
            with self.subTest(why=why), self.assertRaises(ValueError):
                make_fixes.vine_known(R, pack)

    def test_the_content_modules_actor_is_the_one_this_tool_checked(self):
        text = open(os.path.join(make_fixes.MOD, "src", "fixcheck.ts"), encoding="utf-8").read()
        self.assertIsNotNone(getattr(make_fixes, "VINE_ID", None), "make_fixes makes no catch over the vines")
        for part in ('id: "%s"' % make_fixes.VINE_ID, 'from: "%s"' % self.WALL,
                     '"%s": "%s"' % (make_fixes.VINE_BODY_PATH, make_fixes.VINE_HITS[1]),
                     '"%s": [%s]' % (make_fixes.VINE_BOX_PATH, ", ".join('"%s"' % p for p in make_fixes.VINE_PRESETS))):
            self.assertIn(part, text, "src/fixcheck.ts VINE and tools/make_fixes.py disagree")
        self.assertEqual(make_fixes.VINE_PACK, self.PACK)

    def test_the_entry_and_the_content_module_count_the_catch_through_one_function(self):
        """at Longshot's limit of declarations the two must agree, or the content module alone drops the hints' texts"""
        src = os.path.join(make_fixes.MOD, "src")
        check = open(os.path.join(src, "fixcheck.ts"), encoding="utf-8").read()
        self.assertIn("export function fixDeclarations(", check, "no one count of the fixes' declarations")
        self.assertIn("vineCatch(made, typed, modId)", check[check.index("export function fixDeclarations("):][:900])
        # each place that counts what the seed declares, by the head of the statement: in main.ts the make's (whether a new
        # seed fits: fixDecls, which its fit check adds) and the held-at-the-start's (pastLimit: a seed in force made on a
        # Longshot that takes more), in content.ts its own budget for the hints' texts
        call = r"fixDeclarations\(FIXES_MADE, "
        places = {
            "main.ts": [r"function tooMany\(plan: Plan\): number \{\s*const n = seedDeclarations\(declarations\(plan\), textDeclarations\(plan\), " + call,
                        r"const fixDecls = " + call],
            "content.ts": [r"const fixCount = " + call],
        }
        for name, heads in places.items():
            text = Path(src, name).read_text(encoding="utf-8")
            # (the comments out: a line's end from " // ", and a block that starts a line)
            code = re.sub(r"(?m)(^|\s)//.*$", "", re.sub(r"(?ms)^[ \t]*/\*.*?\*/", "", text))
            self.assertEqual(len(re.findall(r"\bfixDeclarations\(", code)), len(heads), name + ": a count of the fixes' declarations more or fewer than the places named here")
            if name == "main.ts":
                # Both entry decisions must use the very same count as a fresh seed.
                self.assertRegex(code, r"const pastLimit = [^;]*;\s*return tooMany\(applied!\);")
                self.assertRegex(code, r"let comfortStart = [^;]*&& !tooMany\(applied\) &&")
                self.assertRegex(code, r"return n > DECLARATIONS_MOST \? n : 0;")
            for head in heads:
                self.assertEqual(len(re.findall(head, code)), 1, name + ": not counted by fixDeclarations at " + head)
            # no other way: the seed's declarations are never added up without that count, and what only that count
            # adds together is not added here
            for line in re.findall(r"\bseedDeclarations\(.*", code):
                self.assertRegex(line, r"fixDecls\)|fixCount\)|" + call, name + ": the seed's declarations added up with another count of the fixes'")
            self.assertNotRegex(code, r"Number\(!!(vine|night|swords)\b|Number\(!!(vineCatch|nightFiles|swordPatch)\(", name + " adds up the fixes' declarations its own way")
            self.assertNotRegex(code, r"(\+\s*FIXES_TYPED\.length|FIXES_TYPED\.length\s*\+|\+\s*patrol\w*(\([^)]*\))?\.length|patrol\w*(\([^)]*\))?\.length\s*\+)", name + " adds up the fixes' declarations its own way")


class LateGiftTests(unittest.TestCase):
    """The late gifts' talks (quest_order) call the quest's own flow file: the rows that start them name what that can
    reach, in the game's order, and the rolling Goron's balloon ("near") stays the game's, with no gift in it."""
    GORON, KING = "Npc_Goron_DaruniaJr_Adult", "Npc_Zora_KingZora_adult"
    NEAR = "Npc_Goron_DaruniaJr_Step3_on"

    def made(self, rows, entries=("Talk", NEAR, "SageOfFire_IsCompleted_Exp_Talk")):
        R = _reader()
        R.GIFT_FLOWS, R.EVENT_TABLES = "Flow", ("RSDB/Settings", "RSDB/Analyzed")
        R.QUEST_LATE = late = ((self.GORON, entries, None, "had", ("SageOfFire", "Gift"), "A"),
                               (self.KING, ("Talk",), "over", "given", ("SageOfWater", "Gift"), "B"))
        R.QUEST_ORDER, R.QUEST_MAKE = ("SageOfFire",), ("Go",)
        R.quest_order_flow.side_effect = lambda raw, name: {l[0]: l[1] for l in R.QUEST_LATE}.get(name, raw)
        R.byml_build.side_effect = lambda tree, version: tree
        (paths, fn), = [(p, f) for n, p, f in make_fixes.fixes(R, [], [], make_fixes.cut_settings(), push_packs=[]) if n == "quest_order"]
        files = {p: p for p in paths}
        files["RSDB/Analyzed"] = ("array", [("dict", {"__RowId": ("string", k), **({} if v is None else {"SubFlowList": ("array", [("string", x) for x in v])})})
                                            for k, v in rows.items()])
        out = fn(files)
        self.assertIs(R.QUEST_LATE, late)   # (the seed maker's list is as it was)
        table = out.get("RSDB/Analyzed", ("array", []))[1]
        return out, {r[1]["__RowId"][1]: [x[1] for x in r[1]["SubFlowList"][1]] if "SubFlowList" in r[1] else None for r in table}

    ROWS = {GORON + "_DC0_TT": ["Common_Camera_Pln", "InitTalk", "NaviEventCommon", "NpcCommon"],
            GORON + "_C1C2C3C4C5_TTTTT": ["Common_Camera_Pln", "InitTalk", "NaviChat", "NaviEventCommon", "NpcCommon"],
            GORON + "_D_N": None,
            KING + "_D_T": ["Get_StoneOfWater", "GetPouchContent", "InitTalk", "SubEvent_GetSwordBigGoron"]}

    def test_the_rows_name_what_the_gifts_talks_reach(self):
        _, rows = self.made(self.ROWS)
        gift = ["ActionGuide", "Common_Camera_Pln", "Dm_SY_Get", "Dm_SY_GetInEvent", "GetPouchContent", "InitTalk"]
        self.assertEqual(rows, {self.GORON + "_DC0_TT": gift + ["NaviEventCommon", "NpcCommon", "SageOfFire"],
                                self.GORON + "_C1C2C3C4C5_TTTTT": gift + ["NaviChat", "NaviEventCommon", "NpcCommon", "SageOfFire"],
                                self.GORON + "_D_N": None,
                                # (Get_ before GetP: the game's lists are sorted with no regard to case)
                                self.KING + "_D_T": ["Get_StoneOfWater", "GetPouchContent", "InitTalk", "SageOfWater", "SubEvent_GetSwordBigGoron"]})

    def test_walking_up_to_the_goron_starts_no_gift(self):
        out, _ = self.made(self.ROWS)
        self.assertEqual(out["Flow/%s.bfevfl.zs" % self.GORON], ("Talk", "SageOfFire_IsCompleted_Exp_Talk"))
        self.assertEqual(out["Flow/%s.bfevfl.zs" % self.KING], ("Talk",))

    def test_the_mod_refuses_files_without_the_same_rows(self):
        text = Path(make_fixes.MOD, "src", "fixcheck.ts").read_text(encoding="utf-8")
        named = re.search(r"LATE_ROWS[^=]*= \[(.*?)\]", text, re.S)
        self.assertIsNotNone(named, "src/fixcheck.ts takes files made before the rows")
        self.assertEqual(set(re.findall(r'"(\w+)"', named.group(1))), set(make_fixes.LATE_ROWS))

    def test_other_files_are_refused(self):
        for rows in ({k: v for k, v in self.ROWS.items() if not k.endswith("DC0_TT")}, {**self.ROWS, self.KING + "_D_T": None}):
            with self.assertRaisesRegex(ValueError, "the row of"):
                self.made(rows)
        with self.assertRaisesRegex(ValueError, self.NEAR):
            self.made(self.ROWS, entries=("Talk",))


class WholeSetTests(unittest.TestCase):
    """the files the game lacks (Epona's own flow, Triforce Hunt's ending) are made unless they are left out by name,
    and leaving them out is said"""

    def run_main(self, *argv, left=()):
        import contextlib
        import io
        from unittest.mock import MagicMock
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        (root / "rando").mkdir()
        (root / "rando/rando_seed.py").write_text("X = 1\n", encoding="utf-8")
        (root / "mod").mkdir()
        (root / "mod/mod.toml").write_text('id = "noLogic"\n', encoding="utf-8")
        self.mod = root / "mod"
        for name in left:
            (self.mod / name).parent.mkdir(parents=True, exist_ok=True)
            (self.mod / name).write_bytes(b"left")
        qol, out, ran = MagicMock(), io.StringIO(), []
        qol.merge.side_effect = lambda a, b: a
        self.addCleanup(sys.modules.pop, "rando_seed", None)
        self.addCleanup(sys.path.__setitem__, slice(None), list(sys.path))
        with (patch.object(make_fixes, "MOD", str(root / "mod")), patch.object(make_fixes, "map_paths", lambda _: []),
              patch.object(make_fixes, "push_packs", lambda R, romfs: []),
              patch.object(make_fixes, "fixes", lambda *a: []), patch.object(make_fixes, "qol", lambda: qol),
              patch.object(make_fixes, "cut_settings", lambda: dict.fromkeys(make_fixes.CUT_KEYS, 1)),
              patch.object(make_fixes, "run", lambda o, *a: ran.append(o)),
              patch.object(sys, "argv", ["make_fixes.py", "--rando", str(root / "rando"), *argv]),
              contextlib.redirect_stdout(out), contextlib.redirect_stderr(out)):
            make_fixes.main()
        return ran[0], qol.entries.call_args.args[3], out.getvalue()

    BUILDER = ("--builder", "b", "--profile", "p")

    def test_the_whole_set_is_made_with_nothing_said(self):
        for more in ((), ("--whole-files",)):   # (the switch the older callers give still means what it says)
            o, whole, said = self.run_main(*self.BUILDER, *more)
            self.assertTrue(whole and o.whole_files, "a set without Triforce Hunt's ending, and not a word")
            self.assertNotIn("NOT A WHOLE SET", said)

    def test_leaving_them_out_is_asked_for_and_said_loudly(self):
        o, whole, said = self.run_main(*self.BUILDER, "--without-whole-files")
        self.assertFalse(whole or o.whole_files)
        self.assertRegex(said.strip().splitlines()[-1], "NOT A WHOLE SET.*Triforce Hunt.*Epona.*release")


    def test_what_a_stopped_run_extracted_is_gone_before_the_next(self):
        """a flow the game lacks, left in extracted-assets/, ended every later run at the diff: "not in" the game"""
        flow, other = "extracted-assets/Event/EventFlow/WillowTriforceWin.bfevfl", "elsewhere/kept.txt"
        self.run_main("--romfs", "game", left=(flow, other))
        self.assertFalse((self.mod / flow).exists(), "a stopped run's files are read as this run's")
        self.assertTrue((self.mod / other).is_file())
        self.run_main(*self.BUILDER, left=(flow,))   # (with a builder the folder is the builder's)
        self.assertTrue((self.mod / flow).is_file())


class OwnReaderTests(unittest.TestCase):
    """without --builder the tool reads the game's files itself: `mod asset extract` and `diff` played over --romfs"""

    def setUp(self):
        import zstandard
        from types import SimpleNamespace
        self.assertIsNotNone(getattr(make_fixes, "own_builder", None), "the making needs a builder and a built profile")
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.enterContext(patch.object(make_fixes, "MOD", str(self.root / "mod")))
        self.a, self.b = bytes(range(256)) * 8, b"plain file " * 50
        (self.root / "game/Pack").mkdir(parents=True)
        (self.root / "game/Pack/A.pack.zs").write_bytes(zstandard.ZstdCompressor().compress(self.a))
        (self.root / "game/Pack/B.bin").write_bytes(self.b)
        R = SimpleNamespace(dictionaries=lambda romfs, zs: [],
                            unpack=lambda data, zs, dicts: zs.ZstdDecompressor().decompress(data))
        self.ask = make_fixes.own_builder(R, str(self.root / "game"))

    def test_extract_and_diff(self):
        import lspatch
        r = self.ask("extract", "--force", "Pack/A.pack", "Pack/B.bin")
        self.assertEqual(r.returncode, 0, r.stderr)
        made = self.root / "mod/extracted-assets"
        self.assertEqual(((made / "Pack/A.pack").read_bytes(), (made / "Pack/B.bin").read_bytes()), (self.a, self.b))
        changed = self.a[:100] + b"ours" + self.a[104:]
        (made / "Pack/A.pack").write_bytes(changed)
        self.assertEqual(self.ask("diff").returncode, 0)
        patches = [p.relative_to(self.root / "mod/romfs").as_posix() for p in (self.root / "mod/romfs").rglob("*") if p.is_file()]
        self.assertEqual(patches, ["Pack/A.pack.zs.lspatch"], "the changed file alone, by the name the game has it under")
        self.assertEqual(lspatch.apply(self.a, (self.root / "mod/romfs/Pack/A.pack.zs.lspatch").read_bytes()), changed)

    def test_a_file_the_game_has_not_is_an_error(self):
        r = self.ask("extract", "--force", "Pack/None.pack")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("Pack/None.pack", r.stderr)


class PlainWriterTests(unittest.TestCase):
    """lspatch.py: a copy between two stored stretches which no longer first stretch keeps clear of the game's bytes"""

    def test_a_join_that_no_step_of_its_edge_mends_is_parted_by_a_byte_within_the_copy(self):
        import random
        import lspatch
        some = random.Random(975)
        new = lambda n: bytes(some.randrange(256) for _ in range(n))
        head, tail, copied, before, after = new(8), new(8), new(16), new(20), new(20)
        # (every length of the copy's start, stored between the two, is 16 bytes the game has)
        parts = [head + copied[:k] + tail[:8 - k] for k in range(8)] + [copied[max(0, k - 15):k] + tail[:max(1, 16 - k)] for k in range(8, 16)]
        game = new(16) + copied + new(16) + b"".join(p + new(16) for p in parts)
        made = before + head + copied + tail + after
        patch = lspatch.make(game, made)
        self.assertEqual(lspatch.apply(game, patch), made)
        stored = lspatch.parse(patch)[2]
        self.assertFalse([i for i in range(len(stored) - 15) if stored[i:i + 16] in game])
        self.assertLess(len(stored), len(made))


class MissingTableTests(unittest.TestCase):
    """make_local.ts: a seed maker's file that is not there makes other tables, so it stops, naming it"""

    def test_each_file_it_could_do_without_stops_it(self):
        import shutil
        import subprocess
        node = shutil.which("node")
        if not node:
            self.skipTest("no node on this PC's path")
        top = Path(__file__).resolve().parents[2]
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)   # (a copy: a run that does not stop writes the tables beside itself)
        for part in ("logic/src", "hints/src", "place/src", "pipeline/src", "pipeline/test", "rng", "streams", "mod/src", "mod/tools"):
            shutil.copytree(top / part, root / part, ignore=shutil.ignore_patterns("*.py", "__pycache__", "*.json"))
        rando = root / "rando"
        rando.mkdir()
        optional = ("overworld_rules.json", "dungeon_rules.json", "atlas_ways.json", "check_rules.txt")
        for name in (*optional, "dungeon_rules_65.json", "overworld_rules_65.json", "dungeon_rules_25.json", "dungeon_keyless.json"):
            (rando / name).write_text("{}", encoding="utf-8")
        (root / "consts.json").write_text("{}", encoding="utf-8")
        for name in optional:
            os.rename(rando / name, rando / "away")
            r = subprocess.run([node, "--experimental-transform-types", "mod/tools/make_local.ts", "consts.json", "rando"], cwd=root,
                               capture_output=True, text=True, encoding="utf-8", errors="replace")
            os.rename(rando / "away", rando / name)
            self.assertNotEqual(r.returncode, 0)
            self.assertRegex(r.stderr, "make_local: .*" + name.replace(".", r"\."), "went on without " + name)
        self.assertFalse((root / "mod/data").exists())


if __name__ == "__main__":
    unittest.main()
