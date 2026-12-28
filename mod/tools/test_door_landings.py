"""src/warp.ts's DOOR_OUTSIDE (bug 624) against THIS PC's game files, read only: what test/warp.test.ts rests on.

The mod's test has each door's entry area and the walls that keep the player off a place written out by hand
(ENTRY, KEPT_OFF). Here the game's own map files are asked, and nothing is written:
  - each door's point is the start point the dungeon's way out names (its FieldAndDungeonEntranceEventRequestActor's
    NextStartPosName, in the outside's map of each age the place is for);
  - ENTRY's numbers are the Area beside the door's own FieldAndDungeonEntranceEventRequestActor in its group of
    Common_FieldDungeonEntranceSet (the one that sends the player in: TriggerSceneChange);
  - a child's own point is the start point CHILD_START names, in the child's map;
  - KEPT_OFF is every unseen wall that keeps the player off with a side within 8 m of a door's point, by age: every
    FldObj_AirWall_Player (_Unridable, _GenerateNavMesh, _Cylinder) and the two that stop everything,
    FldObj_AirWall_All and FldObj_AirWall_Common_Cube, each at its real size (wall_size). Every wall counts as always
    there: what switches one off (a rock broken, a scene had) is not read, so a wall named here may be gone in play.
    Not here: walls for others than the player (a horse, a rolling rock, enemies, sight) and four rare kinds (_Base,
    _ExcludeNpc, _ExcludeNpcAndAnimal, _ClimbPlayer), none of which was within 2.5 m of a point on 2026-12-24;
  - and no other point the mod puts Link at by itself (the adult start's, the sword's, Return home's) lies in such a wall;
  - what else Return home (src/goto.ts) rests on: the child's home is the game's own point before Link's house, inside the
    wall at the forest's exit; in each of the twelve dungeons he is taken to the start point that dungeon's front door
    leads to from outside, in no unseen wall, its way out within 25 m; the fights in the middle of a dungeon are the game's
    own boxes that nobody warps out of, at steps the game marks as no time to save; the Well has no door that takes the game's lock on saving, its Dead Hand's door is shut
    until the flag goto.ts asks, and his rooms are the two boxes nobody warps out of; the royal tomb is all in its box;
    and the steps of a quest it takes for a minigame are ones the game marks so;
  - and what src/waysout.ts (bug 291) rests on: every way out of the game, for each age, but the ten of WAYS_NOT_WALKED,
    names a start point the map it leads to has (in the game's table, ours in it), and a starter there has that name (a
    door of the game's, or one of ours); the flow for leaving asks for the arrival scene with that starter; the mouth's
    door is there under his mouth's flag, ours until he is fed; which doors are not always there (HIDDEN_DOORS), and that
    whoever comes to one came by a door under the same flag; and a bare starter is what the game itself has at the last
    battle and in two boss dreams. NOT SHOWN HERE: that the game's code takes ours as the starter, nor that one of this kind
    may hang on a Presence (none of the game's does): a run in the game shows those;
It prints one line a door and age: how far the point is from the area (Scale read as half a side, and as a whole
side), the way the start point faces, and the walls it is in.

    WAY2_ROMFS=<the game's romfs> WAY2_RANDO=<tools/rando> python -I -B mod/tools/test_door_landings.py -v

Without both every test is skipped (said in the run's last line: skipped=N). Needs the zstandard module.
"""
import math
import os
from pathlib import Path
import re
import sys
import unittest

HERE = Path(__file__).resolve().parent
ROMFS, RANDO = os.environ.get("WAY2_ROMFS"), os.environ.get("WAY2_RANDO")
WARP = (HERE.parent / "src" / "warp.ts").read_text(encoding="utf-8")
TEST = (HERE.parent / "test" / "warp.test.ts").read_text(encoding="utf-8")
NUM = r"-?\d+(?:\.\d+)?"
V3 = r"\[\s*(%s),\s*(%s),\s*(%s)\s*\]" % (NUM, NUM, NUM)


# Known: the place is for this age, and its map has no such start point (the point is the other age's).
# Jabu-Jabu's for an adult: bug 291. The Ice Cavern's for a child: the cavern's mouth is the adult's map's alone.
NO_START = {("InsideJabuJabuBelly", "A"), ("IceCavern", "C")}


# The start point a child's own point is, by its name in the child's map; None: measured in the game (warp.ts tells how).
CHILD_START = {"ForestTemple": None, "FireTemple": "FireBolero", "IceCavern": "ZoraFountain_FromZoraDomain"}


# Ways out whose arrival point and starter the map for that age lacks and that nobody of that age walks: each stands in a map the game
# loads for the other age (the fortress has one map, which makes Link an adult; the castle's grounds are the child's).
# The arrival doors that are not always there, and the flag each hangs on (made or not by the map's logic): as the files have it.
HIDDEN_DOORS = {("ZoraFountain_Child", "ZoraFountain_FromInsideJabuJabuBelly"): "JabJabOpenedMouth",
                **{(f"{place}_{age}", f"{name}_{half}"): "GoronCity_LostWood_WallCrack_Broke" for age in ("Child", "Adult") for half in ("before", "after")
                   for place, name in (("LostWood", "LostWood_GoronCitySide"), ("GoronCity", "GoronCity_LostWoodSide"))}}
WAYS_NOT_WALKED = {
    ("GerudoFortress_Adult", "GerudoFortress_FromGerudoValley", "Child"), ("GerudoFortress_Adult", "GerudoFortress_FromHountedWasteland", "Child"),
    ("GerudoValley_Adult", "GerudoValley_FromGerudoFortress", "Child"), ("Graveyard_Adult", "GraveYard_KakarikoWindmillSide", "Child"),
    ("HountedWasteland_Adult", "HountedWasteland_FromGerudoFortress", "Child"), ("HyruleCastle", "HyruleCastle_Entrance", "Adult"),
    ("KakarikoVillage_Adult", "KakarikoWindmill_GraveYardSide", "Child"), ("KakarikoVillage_Adult_Alternative", "KakarikoWindmill_GraveYardSide", "Child"),
    ("Market_Adult", "Market_Entrance_FromCastle", "Child"), ("Market_Child", "Market_FrontOfHyruleCastle", "Adult"),
}


def v3(m, k):
    return [float(m.group(k + i)) for i in range(3)]


def door_outside():
    body = re.search(r"export const DOOR_OUTSIDE\b.*?=\s*\{(.*?)\n\};", WARP, re.S).group(1)
    out = {}
    for m in re.finditer(r'(\w+): \{ folder: "(\w+)", name: "[^"]*", ages: "(\w+)", at: %s(?:, child: %s)? \}' % (V3, V3), body):
        out[m.group(1)] = {"folder": m.group(2), "ages": m.group(3), "at": v3(m, 4), "child": v3(m, 7) if m.group(7) else None}
    return out


def local(box_at, rotate, p):
    v = [p[i] - box_at[i] for i in range(3)]
    rx, ry, rz = (-a for a in rotate)
    c, s = math.cos, math.sin
    v = [c(rz) * v[0] - s(rz) * v[1], s(rz) * v[0] + c(rz) * v[1], v[2]]
    v = [c(ry) * v[0] + s(ry) * v[2], v[1], -s(ry) * v[0] + c(ry) * v[2]]
    return [v[0], c(rx) * v[1] - s(rx) * v[2], s(rx) * v[1] + c(rx) * v[2]]


def flat_gap(box_at, scale, rotate, p, part):
    d = [max(0.0, abs(x) - k * part) for x, k in zip(local(box_at, rotate, p), scale)]
    return math.hypot(d[0], d[2])


def is_cube(a):
    return a.get("Gyaml") in ("FldObj_AirWall_All", "FldObj_AirWall_Common_Cube")


def wall_size(a):
    """a wall's reach to each side and up from its foot, times its Scale (measured in the collision of all of the
    overworld's)"""
    return (0.5, 1) if is_cube(a) else (2, 4)


def wall_gap(a, p):
    """how far `p` is from the unseen wall `a`, at its real size (0: inside)"""
    x, y, z = local(a["Translate"], a.get("Rotate") or [0, 0, 0], p)
    w, h, l = a.get("Scale") or [1, 1, 1]
    side, up = wall_size(a)
    return math.hypot(max(0.0, abs(x) - side * w), max(0.0, y - up * h, -y), max(0.0, abs(z) - side * l))


def is_wall(a):
    return str(a.get("Gyaml", "")).startswith("FldObj_AirWall_Player") or is_cube(a)


@unittest.skipIf(not (ROMFS and RANDO), "WAY2_ROMFS and WAY2_RANDO (the game's romfs and the seed maker's readers on this PC) not set")
class DoorLandings(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, os.path.abspath(RANDO))
        import zstandard as zs
        import rando_locations as loc
        cls.zs, cls.loc, cls.dicts, cls.maps = zs, loc, loc.dictionaries(ROMFS, zs), {}

    def actors(self, folder, stem, part):
        key = (folder, stem, part)
        if key not in self.maps:
            path = os.path.join(ROMFS, "Banc", folder, "%s_%s.bcett.byml.zs" % (stem, part))
            root = {}
            if os.path.exists(path):
                with open(path, "rb") as f:
                    root = self.loc.Byml(self.loc.unpack(f.read(), self.zs, self.dicts)).root
            self.maps[key] = root or {}
        return self.maps[key]

    def test_the_tables(self):
        doors = door_outside()
        self.assertEqual(len(doors), 11)
        entry = {m.group(1) for m in re.finditer(r"^  (\w+): \{ at:", TEST, re.M)}
        rows = {}
        for m in re.finditer(r'^  (\w+): \{ at: %s, scale: %s, rotate: %s, ages: "(\w+)" \}' % (V3, V3, V3), TEST, re.M):
            rows[m.group(1)] = (v3(m, 2), v3(m, 5), v3(m, 8), m.group(11))
        self.assertEqual(set(rows), set(entry))
        kept = [(m.group(1), m.group(2), v3(m, 3), v3(m, 6), v3(m, 9), bool(m.group(12))) for m in
                re.finditer(r'\{ door: "(\w+)", ages: "(\w+)", at: %s, scale: %s, rotate: %s(, cube: true)?' % (V3, V3, V3), TEST)]
        self.assertEqual({d for d, out in doors.items() if out["child"]}, set(CHILD_START), "a child's own points")
        seen_walls = []
        for door, out in doors.items():
            exits = [a for a in self.actors(door, door, "Static").get("Actors", [])
                     if a.get("Gyaml") == "FieldAndDungeonEntranceEventRequestActor"
                     and str((a.get("Dynamic") or {}).get("NextBancParamNameAdult", "")).startswith(out["folder"])]
            for letter, age in (("C", "Child"), ("A", "Adult")):
                if letter not in out["ages"]:
                    continue
                stem = "%s_%s" % (out["folder"], age)
                static, dynamic = self.actors(out["folder"], stem, "Static"), self.actors(out["folder"], stem, "Dynamic")
                acts = static.get("Actors", []) + dynamic.get("Actors", [])
                by = {a.get("Hash"): a for a in acts}
                starts = [a for a in acts if a.get("Gyaml") == "StartPos" and math.dist(a["Translate"], out["at"]) < 0.02]
                named = {(e.get("Dynamic") or {}).get("NextStartPosName") for e in exits}
                at_start = any(a.get("Name") in named for a in starts)
                area = None
                for g in static.get("AiGroups", []):
                    refs = [by.get(r.get("Reference")) for r in g.get("References", [])]
                    mine = [r for r in refs if r and r.get("Gyaml") == "FieldAndDungeonEntranceEventRequestActor"
                            and (r.get("Dynamic") or {}).get("NextBancParamNameAdult") == door
                            and r.get("Name") in {a.get("Name") for a in starts}]   # (the door this point is before)
                    if mine and "Common_FieldDungeonEntranceSet" in g.get("Logic", ""):
                        area = next(r for r in refs if r and r.get("Gyaml") == "Area")
                p = out["child"] if letter == "C" and out["child"] else out["at"]
                walls = [a for a in acts if is_wall(a) and min(wall_gap(a, out["at"]), wall_gap(a, p)) < 8]
                inside = [a["Gyaml"] for a in walls if wall_gap(a, p) == 0]
                seen_walls += [(door, letter, a) for a in walls]
                line = "%-22s %-5s %-28s start point %-3s" % (door, age, " ".join("%g" % x for x in p), "yes" if at_start else "NO")
                if area is not None:
                    t, s, r = area["Translate"], area.get("Scale") or [1, 1, 1], area.get("Rotate") or [0, 0, 0]
                    line += "  area %5.2f m (half a side) %5.2f m (a side)" % (flat_gap(t, s, r, p, 1), flat_gap(t, s, r, p, 0.5))
                    self.assertIn(door, rows, "%s has an entry area the test does not know" % door)
                    want = rows[door]
                    self.assertIn(letter, want[3], "%s: the test's area is not for %s" % (door, age))
                    for got, exp in ((t, want[0]), (s, want[1]), (r, want[2])):
                        for a, b in zip(got, exp):
                            self.assertAlmostEqual(a, b, delta=0.001, msg="%s %s: the test's area is not the files'" % (door, age))
                else:
                    line += "  no entry area of the common kind"
                    self.assertFalse(door in rows and letter in rows[door][3], "%s %s: the test has an area the files have not" % (door, age))
                if starts:
                    r = starts[0].get("Rotate") or [0, 0, 0]
                    yaw = math.pi - r[1] if abs(abs(r[0]) - math.pi) < 0.2 else r[1]
                    line += "  faces %4.0f deg" % ((math.degrees(yaw) + 180) % 360 - 180)
                line += "  walls here: %d of %d near" % (len(inside), len(walls))
                print(line)
                self.assertEqual(inside, [], "%s %s: %s is inside a wall that keeps the player off" % (door, age, p))
                if not (letter == "C" and out["child"]):
                    self.assertEqual(at_start, (door, letter) not in NO_START, "%s %s: is the point the start point its way out names?" % (door, age))
                elif CHILD_START[door]:
                    there = [a for a in acts if a.get("Gyaml") == "StartPos" and a.get("Name") == CHILD_START[door]]
                    self.assertTrue(any(math.dist(a["Translate"], p) < 0.02 for a in there), "%s: a child's point is not the start point %s" % (door, CHILD_START[door]))
        def four(v):
            return [round(x, 4) + 0.0 for x in v]
        self.assertEqual(sorted((d, l, four(a["Translate"]), four(a["Scale"]), four(a.get("Rotate") or [0, 0, 0]), is_cube(a)) for d, l, a in seen_walls),
                         sorted((d, l, at, sc, ro, cube) for d, ages, at, sc, ro, cube in kept for l in ages), "KEPT_OFF is not the files' walls")

    def test_the_other_points(self):
        for name, src in (("FRONT_ROOM", "adultstart.ts"), ("PULL_SPOT", "swordpull.ts")):
            text = (HERE.parent / "src" / src).read_text(encoding="utf-8")
            p = v3(re.search(r"export const %s = \{ x: (%s), y: (%s), z: (%s) \}" % (name, NUM, NUM, NUM), text), 1)
            for age in ("Child", "Adult"):
                acts = [a for part in ("Static", "Dynamic") for a in self.actors("Market", "Market_%s" % age, part).get("Actors", [])]
                self.assertTrue(acts, "no Market_%s" % age)
                self.assertEqual([a["Gyaml"] for a in acts if is_wall(a) and wall_gap(a, p) == 0], [], "%s, %s" % (name, age))

    def test_return_home(self):
        text = (HERE.parent / "src" / "goto.ts").read_text(encoding="utf-8")
        child = v3(re.search(r"const CHILD_HOME: V3 = %s;" % V3, text), 1)
        adult = v3(re.search(r"const BEFORE_ZELDA: V3 = %s;" % V3, text), 1)

        def placed(folder, stem):
            return [a for part in ("Static", "Dynamic") for a in self.actors(folder, stem, part).get("Actors", []) if a.get("Translate")]
        for p, folder, age in ((child, "KokiriForest", "Child"), (adult, "Market", "Adult")):
            self.assertEqual([a["Gyaml"] for a in placed(folder, "%s_%s" % (folder, age)) if is_wall(a) and wall_gap(a, p) < 0.5], [], folder)
        forest = placed("KokiriForest", "KokiriForest_Child")
        self.assertTrue(any((a.get("Name") or "").endswith("MeetSaria_PlayerWarpPosition") and math.dist(a["Translate"], child) < 0.02 for a in forest))
        bridge = [a["Translate"] for a in forest if a["Gyaml"] == "StartPos" and a.get("Name") == "LostWoodBridge_FrontOfHyruleField"]
        self.assertEqual(len(bridge), 1)
        between = [a for a in forest if a["Gyaml"] == "FldObj_AirWall_Player_GenerateNavMesh" and bridge[0][0] < a["Translate"][0] < child[0]]
        self.assertEqual(len(between), 1, "the wall at the exit stands between the travel's end and his house")

        # the rooms, by their boxes: middle and size
        def boxes(name):
            row = re.search(r"const %s\b[^=]*= (\[.*?\]);\n" % name, text, re.S).group(1)
            return [[float(x) for x in re.findall(NUM, b)] for b in re.findall(r"\[([^\[\]]+)\]", row)]

        def inside(p, box):
            return all(abs(p[i] - box[i]) <= box[i + 3] / 2 for i in range(3))
        well = placed("BottomOfTheWell", "BottomOfTheWell")
        self.assertEqual([a["Gyaml"] for a in well if "IsDisableSaveAndWarp" in (a.get("Dynamic") or {})], [], "a door that takes the game's lock")
        real = sorted(a["Translate"] + a["Scale"] for a in well if a["Gyaml"] == "NoEscapeRangeAreaBox")
        mine = sorted(boxes("DEAD_HAND_ROOMS"))
        self.assertEqual((len(real), len(mine)), (2, 2))
        for a, b in zip(real, mine):
            for x, y in zip(a, b):
                self.assertAlmostEqual(x, y, delta=0.01)
        self.assertTrue(any(inside(a["Translate"], b) for a in well if a["Gyaml"] == "Enemy_DeadHand" for b in mine))
        for pit in ([-16.2, 87.0, -21.6], [23.8, 87.9, -12.4]):
            self.assertFalse(any(inside(pit, b) for b in mine))
        sys.path.insert(0, str(HERE))
        import ainb_read
        files = list(Path(ROMFS, "Logic").glob("BottomOfTheWell_Level_Room_06_Prefab_def5.logic.module.ainb*"))
        self.assertEqual(len(files), 1)
        nodes = ainb_read.graph(self.loc.unpack(files[0].read_bytes(), self.zs, self.dicts))

        def flags_of(k):
            out = set()
            for name, v in nodes[k]["in"].items():
                if name == "GameDataNameBool":
                    out.add(v["value"])
                for src, _ in v["from"]:
                    out |= flags_of(src)
            return out
        doors = [k for k, n in enumerate(nodes) if "DungeonSwitchShutterWithLockSet" in n["kind"]]
        self.assertEqual(len(doors), 1)
        self.assertEqual(flags_of(doors[0]), {re.search(r'const DEAD_HAND_BEATEN = "(\w+)"', text).group(1)})

        tomb, = boxes("ROYAL_TOMB")
        for age in ("Child", "Adult"):
            found = 0
            for a in placed("Graveyard", "Graveyard_%s" % age):
                kind, name = a["Gyaml"], a.get("Name") or ""
                if re.search(r"RoyalFamilyTomb_(Room|Gate|Monument)|UnderTheGrave_SwitchShutter", kind) and a["Translate"][1] < 101:
                    found += 1
                    self.assertTrue(inside(a["Translate"], tomb), (age, kind, a["Translate"]))
                if kind == "StartPos" or re.search(r"HidingHole_|Tombstone_A|Anchor_Soil", kind + " " + name):
                    self.assertFalse(inside(a["Translate"], tomb), (age, kind, name))
            self.assertGreater(found, 10)

        path, = Path(ROMFS, "RSDB").glob("Challenge.Product.*.byml.zs")
        marked = {}
        for quest in self.loc.Byml(self.loc.unpack(path.read_bytes(), self.zs, self.dicts)).root:
            name = re.search(r"/(\w+)\.game", quest["__RowId"]).group(1)
            marked["Step_" + name] = {s["Name"] for s in quest["Steps"] if s["IsMiniGame"]}
        table = re.search(r"const MINIGAMES\b.*?= \{(.*?)\n\};", text, re.S).group(1)
        rows = {m.group(1): re.findall(r'"(\w+)"', m.group(2)) for m in re.finditer(r"(Step_\w+): \[\[(.*?)\]", table)}
        self.assertEqual(len(rows), 13)
        for name, steps in list(rows.items()) + [("Step_DoorOfTime", ["Step04"]), ("Step_SubEvent_GetStormSong", ["BeforeBossRoom", "step04"])]:
            self.assertLessEqual(set(steps), marked.get(name, set()), name)

        # the fights in the middle of a dungeon: each box is one of the map's own, each step one the game marks
        fights = re.findall(r'dungeon: "(\w+)", box: \[([^\]]+)\](?:, quest: "(\w+)", step: "(\w+)")?', text)
        for dungeon, box, quest, step in fights:
            box = [float(x) for x in box.split(",")]
            areas = [a["Translate"] + a["Scale"] for a in placed(dungeon, dungeon) if a["Gyaml"] == "NoEscapeRangeAreaBox"]
            self.assertTrue(any(max(abs(x - y) for x, y in zip(a, box)) < 0.06 for a in areas), (dungeon, step, areas))
            if quest:
                self.assertIn(step, marked.get(quest, set()), quest)

        # and each step the game marks in a dungeon's quests is one of those, or one of the boss's own fight or after it,
        # where he himself or his blue light is in the room, which shutroom.ts sees (Gohma stands in her map from the start;
        # by the quests' order for the others, not each stood in). One before the boss is there needs its row (bug 983)
        by_the_boss = {
            "Step_Get_StoneOfForest": {"GoToBossRoom", "DefeatBoss", "GoToWarpPoint"}, "Step_Get_StoneOfFire": {"BossBattle", "EscapeDungeon"},
            "Step_Get_StoneOfWater": {"Step13_01", "Step14"}, "Step_SageOfForest": {"Step08", "Step09"}, "Step_SageOfFire": {"GoToWarpPoint"},
            "Step_SageOfWater": {"Step07_2", "Step08"}, "Step_SageOfShadow": {"DefeatBoss", "GoToWarpPoint"}, "Step_SageOfSpirit": {"Step09_01", "Step10"},
        }
        for quest, seen in by_the_boss.items():
            self.assertEqual({s for _, _, q, s in fights if q == quest} | seen, marked[quest], quest)
        self.assertEqual(len(fights), 11)

        # the boat's far bank: the game's own area that ends the step as Link comes ashore (an Area's Scale is half a side)
        logic, = Path(ROMFS, "Logic").glob("ShadowTemple_Level_Room_B3FB4F_J_Prefab_c7bd.logic.module.ainb*")
        self.assertIn(b"NoSaveAndWarp_OffTrigger", self.loc.unpack(logic.read_bytes(), self.zs, self.dicts))
        bank, = re.findall(r"ashore: \[([^\]]+)\]", text)
        bank = [float(x) for x in bank.split(",")]
        static = self.actors("ShadowTemple", "ShadowTemple", "Static")
        by = {a["Hash"]: a for a in static["Actors"]}
        ref, = [g for g in static["AiGroups"] if "B3FB4F_J_Prefab_c7bd" in g["Logic"]]
        areas = [by[x["Reference"]] for x in ref["References"] if by.get(x["Reference"], {}).get("Gyaml") == "Area"]
        # (the box is that area's own two sides towards the river, x and z, and the boat's box's own other two, no more:
        #  the bank goes on to them)
        boat, = [[float(x) for x in b.split(",")] for d, b, q, st in fights if st == "BattleOnShip"]
        shore, = [a for a in areas if a["Scale"][0] > 20]
        at, half = shore["Translate"], shore["Scale"]
        real = [boat[0] - boat[3] / 2, at[0] + half[0], at[2] - half[2], boat[2] + boat[5] / 2]
        ours = [bank[0] - bank[3] / 2, bank[0] + bank[3] / 2, bank[2] - bank[5] / 2, bank[2] + bank[5] / 2]
        self.assertLess(max(abs(x - y) for x, y in zip(real, ours)), 0.06, (real, ours))
        self.assertLess(abs(bank[1] - at[1]), 0.06)
        self.assertEqual(bank[4], 4)

        # each minigame's maps hold it (by a name of the game's own in them), and no other folder does (or, for a row that
        # names maps and no folder, no other map)
        token = {"Step_MiniGame_BombchuBowling": "BombchuBowlingStartPos", "Step_MiniGame_SequentialChoiceTreasure": "MiniGameChoiceTreasureRestartPos",
                 "Step_MiniGame_DampeRace": "MiniGame_DampeRace", "Step_MiniGame_DiggingHole": "Obj_Graveyard_DiggingHoleSoil_A_01", "Step_MiniGame_Diving": "MiniGame_Diving_PlayerStart", "Step_MiniGame_Fishing": "MiniGame_Fishing_PlayerStart",
                 "Step_MiniGame_HitTarget": "HitTargetStartPos", "Step_Minigame_HorsebackArchery": "HorsebackArcheryPlayerPos", "Step_Minigame_FindOutCucco": "Animal_Cucco_FindOutCucco",
                 "Step_MiniGame_HorseRace": "HorseRacePlayerStartPos", "Step_MiniGame_GambleRace": "GambleRacePlayerStartPos", "Step_Get_Epona": "GambleRacePlayerStartPos",
                 "Step_Market_Item_Bottle_TutorialEvent": "StartPos_Market_Item_Bottle_TutorialEvent"}
        self.assertEqual(set(token), set(rows))
        held, exact = {t: set() for t in token.values()}, {t: set() for t in token.values()}
        for path in Path(ROMFS, "Banc").glob("*/*.bcett.byml.zs"):
            raw = self.loc.unpack(path.read_bytes(), self.zs, self.dicts)
            for t in held:
                if t.encode() + b"\0" in raw:
                    held[t].add(path.parent.name)
                    exact[t].add(re.sub(r"_(Static|Dynamic)$", "", path.name.split(".")[0]))
        for quest, t in token.items():
            maps = set(re.findall(r'"(\w+)"', re.search(r"%s: \[\[[^\]]*\], \[([^\]]*)\]" % quest, table).group(1)))
            self.assertIn(maps, (held[t], exact[t]), quest)

        # a game's mark beside its step: every flow of the game's that sets the step names the mark too, and the logic that
        # ends the game by day
        marks = re.findall(r'(Step_\w+): \[\[[^\]]*\], \[[^\]]*\], "(\w+)"\]', table)
        self.assertEqual([q for q, _ in marks], ["Step_MiniGame_DiggingHole"])
        for quest, mark in marks:
            name, found = quest[len("Step_"):].encode(), {}
            for path in list(Path(ROMFS, "Event", "EventFlow").glob("*.bfevfl.zs")) + list(Path(ROMFS, "Logic").glob("Graveyard_*.ainb*")):
                raw = self.loc.unpack(path.read_bytes(), self.zs, self.dicts)
                if name + b"\0" in raw or b"Work/Challenge/" + name + b".game" in raw:
                    found[path.name.split(".")[0]] = mark.encode() + b"\0" in raw
            self.assertEqual(found, {k: True for k in ("Npc_Hylia_Dampe_001", "WarpEvent", "Dm_SY_Ocarina", "Dm_SY_Ocarina_SunSong", "Graveyard_Child_DanmpeSetPrefab_b605")}, quest)

        # the mark goes at a map change and a load, the step at a load alone (that the list's number is a sum of the
        # resets' types: flag_list.py)
        import flag_list
        data = self.loc.unpack(next(Path(ROMFS, "GameData").glob("GameDataList.Product.*.byml.zs")).read_bytes(), self.zs, self.dicts)

        def types(name):
            nodes = ainb_read.graph(Path(ROMFS, "Sequence", name + ".module.ainb").read_bytes())
            return {n["in"]["ResetType"]["value"] for n in nodes if n["kind"] == "SeqExecuteResetGameData"}
        for quest, mark in marks:
            for kind, name, want in (("Bool", mark, (True, True)), ("Enum", quest, (False, True))):
                row = flag_list.row(data, kind, name)
                self.assertEqual(tuple(any(flag_list.resets(row, t) for t in types(s)) for s in ("ChangeBanc", "OnLoadGameSaveData")), want, name)

    def test_dungeon_entrances(self):
        text = (HERE.parent / "src" / "goto.ts").read_text(encoding="utf-8")
        table = re.search(r"const DUNGEON_ENTRANCES\b.*?= \{(.*?)\n\};", text, re.S).group(1)
        rows = {m.group(1): v3(m, 2) for m in re.finditer(r"(\w+): \{ at: %s" % V3, table)}
        outside = {"InsideTheDekuTree": "KokiriForest_Child", "DodongoCavern": "DeathMountainTrail_Child", "InsideJabuJabuBelly": "ZoraFountain_Child",
                   "BottomOfTheWell": "KakarikoVillage_Child", "ForestTemple": "SacredForestMeadow_Adult", "FireTemple": "DeathMountainCrater_Adult",
                   "IceCavern": "ZoraFountain_Adult", "WaterTemple": "HyruleField_Adult", "ShadowTemple": "Graveyard_Adult",
                   "SpiritTemple": "DesertColossus_Adult", "GerudoTrainingGround": "GerudoFortress_Adult", "InsideGanonCastle": "GanonCastle"}
        self.assertEqual(set(rows), set(outside))

        def placed(folder, stem):
            return [a for part in ("Static", "Dynamic") for a in self.actors(folder, stem, part).get("Actors", []) if a.get("Translate")]
        for dungeon, stem in outside.items():
            at, door = rows[dungeon], "FieldAndDungeonEntranceEventRequestActor"
            named = {a["Dynamic"]["NextStartPosName"] for a in placed(stem.split("_")[0], stem)
                     if a["Gyaml"] == door and (a.get("Dynamic") or {}).get("NextBancParamNameAdult") == dungeon}
            # (the Ice Cavern's back door and the Spirit Temple's two hands are other ways in)
            front = {n for n in named if not re.search("Backdoor|RightHand|LeftHand", n)}
            self.assertEqual(len(front), 1, (dungeon, named))
            inside = placed(dungeon, dungeon)
            starts = [a["Translate"] for a in inside if a["Gyaml"] == "StartPos" and a.get("Name") in front]
            self.assertEqual(len(starts), 1, dungeon)
            self.assertLess(math.dist(starts[0], at), 0.02, dungeon)
            self.assertEqual([a["Gyaml"] for a in inside if is_wall(a) and wall_gap(a, at) == 0], [], dungeon)
            out = [a for a in inside if a["Gyaml"] == door and math.hypot(a["Translate"][0] - at[0], a["Translate"][2] - at[2]) < 25]
            self.assertEqual(len(out), 1, (dungeon, "its way out beside it"))

    def logic(self, name):
        sys.path.insert(0, str(HERE))
        import ainb_read
        with open(os.path.join(ROMFS, "Logic", name + ".logic.module.ainb"), "rb") as f:
            data = f.read()
        return ainb_read.graph(data if data[:4] == b"AIB " else self.loc.unpack(data, self.zs, self.dicts))

    def flow(self, name):
        sys.path.insert(0, str(HERE))
        import evfl
        import typed_flows
        with open(os.path.join(ROMFS, "Event", "EventFlow", name + ".bfevfl.zs"), "rb") as f:
            return typed_flows.model(typed_flows.read(evfl, self.loc.unpack(f.read(), self.zs, self.dicts)))

    def flags_of_doors(self, name):
        """the game's flags that the door groups of a logic file hang on (what makes them, traced back)"""
        nodes, flags = self.logic(name), set()
        for group in (n for n in nodes if n["kind"].startswith("Common_FieldDungeonEntranceSet")):
            todo, seen = [src for src, _ in group["in"]["PrefabAllCreate"]["from"]], set()
            self.assertTrue(todo, (name, "a door set made by nothing"))
            while todo:
                i = todo.pop()
                if i in seen:
                    continue
                seen.add(i)
                if "GameDataNameBool" in nodes[i]["in"]:
                    flags.add(nodes[i]["in"]["GameDataNameBool"]["value"])
                todo += [src for row in nodes[i]["in"].values() for src, _ in row["from"]]
        return flags

    def test_every_way_out_has_its_arrival_point_and_its_starter(self):
        text = (HERE.parent / "src" / "waysout.ts").read_text(encoding="utf-8")
        with open(os.path.join(ROMFS, *re.search(r'STARTS = "([^"]+)"', text).group(1).split("/")), "rb") as f:
            table = self.loc.Byml(self.loc.unpack(f.read(), self.zs, self.dicts)).root
        domain = re.search(r'DOMAIN = "(\w+)"', text).group(1)
        lacks = {m.group(1): re.findall(r'"(\w+)"', m.group(2))
                 for m in re.finditer(r'\["(\w+)", \[([^\]]+)\]\]', text[text.index("const LACKS"):text.index("const STARTER ")])}
        self.assertEqual({k: len(v) for k, v in lacks.items()}, {"ZoraFountain_Adult": 1, "ZoraFountain_Child": 3})
        ours = {(stem, name) for stem, names in lacks.items() for name in names}
        for stem, name in ours:
            self.assertIn(domain, table[stem], "what is copied")
            self.assertNotIn(name, table[stem], "the game's own point is never in the way")
        self.assertEqual([round(x, 3) for x in table["ZoraFountain_Adult"][domain]["Trans"]],
                         [round(x, 3) for x in table["ZoraFountain_Child"][domain]["Trans"]], "one door, one place for both ages")
        # our starters: {(map, name): (hash, place, the flag that must not be set)}
        kind = re.search(r'STARTER = "(\w+)"', text).group(1)
        places = {m.group(1): v3(m, 2) for m in re.finditer(r"\b(BY_\w+)(?:: At)? = %s" % V3, text)}
        starters = {}
        for stem, block in re.findall(r'\["(\w+)", \[(\["0x.*?\])\]\]', text[text.index("const STARTERS"):], re.S):
            for m in re.finditer(r'\["(0x\w+)", "(\w+)", (BY_\w+)(?:, "(\w+)")?\]', block):
                starters[(stem, m.group(2))] = (int(m.group(1), 16), places[m.group(3)], m.group(4))
        self.assertEqual(len(starters), 4)
        stems = {}
        for folder in sorted(os.listdir(os.path.join(ROMFS, "Banc"))):
            path = os.path.join(ROMFS, "Banc", folder)
            for file in sorted(os.listdir(path)) if os.path.isdir(path) else ():
                m = re.fullmatch(r"(\w+)_(Static|Dynamic)\.bcett\.byml\.zs", file)
                if m:
                    stems[m.group(1)] = folder
        roots = {(stem, part): self.actors(folder, stem, part) for stem, folder in stems.items() for part in ("Static", "Dynamic")}
        placed = {stem: [a for part in ("Static", "Dynamic") for a in roots[stem, part].get("Actors", [])] for stem in stems}
        doors = {stem: {a.get("Name") for a in actors if a["Gyaml"] == kind} for stem, actors in placed.items()}
        # which doors are not always there. A Presence: none of the game's has one, so ours is the first of its kind.
        self.assertEqual([(stem, a.get("Name")) for stem, actors in placed.items() for a in actors if a["Gyaml"] == kind and "Presence" in a], [])
        # A logic: the plain door set makes its door at once; in any other logic the set hangs on a flag.
        plain = [n for n in self.logic("Common_FieldDungeonEntranceSet_bad1") if n["kind"] == "ActorLogicEventRequestActor"]
        self.assertEqual([(n["in"]["Logic_Create"]["value"], n["in"]["Logic_Create"]["from"]) for n in plain], [(1, [])])
        landed = {(d["NextBancParamName" + age], d["NextStartPosName"]) for actors in placed.values() for d in (a.get("Dynamic") or {} for a in actors)
                  if "NextStartPosName" in d for age in ("Child", "Adult")}
        hidden, whose = {}, {}
        for (stem, _part), root in roots.items():
            names = {a["Hash"]: a.get("Name") for a in root.get("Actors", []) if a["Gyaml"] == kind and (stem, a.get("Name")) in landed}
            for g in root.get("AiGroups") or []:
                logic = g["Logic"].split("/")[-1].split(".")[0]
                for r in g.get("References") or []:
                    if r.get("Reference") in names and logic != "Common_FieldDungeonEntranceSet_bad1":
                        if logic not in whose:
                            whose[logic], = self.flags_of_doors(logic)
                        hidden[(stem, names[r["Reference"]])] = whose[logic]
        self.assertEqual(hidden, HIDDEN_DOORS)
        ways, missing, dark, used, by_hidden = 0, set(), set(), set(), {}
        for stem, actors in placed.items():
            for a in actors:
                d = a.get("Dynamic") or {}
                if "NextStartPosName" not in d:
                    continue
                start = d["NextStartPosName"]
                points = [start] + ([start + "_Air"] if d.get("IsChangableAirPos") and stem == "IceCavern" else [])
                for age in ("Child", "Adult"):
                    ways += 1
                    to = d["NextBancParamName" + age]
                    for point in points:
                        if (to, point) in ours:
                            used.add((to, point))
                        elif point not in table.get(to, {}):
                            missing.add((stem, a.get("Name"), age))
                    if start not in doors.get(to, ()) and (to, start) not in starters:
                        dark.add((stem, a.get("Name"), age))
                    if (to, start) in hidden:
                        by_hidden[(stem, a.get("Name"), to, start)] = hidden.get((stem, a.get("Name")))
                    # (an adult's Kakariko and Zora's Domain have a second map each, by a flag)
                    if age == "Adult" and "IsAlternativeGameDataBool" in d:
                        self.assertIn(start, table[to + "_Alternative"], (stem, start))
                        self.assertIn(start, doors[to + "_Alternative"], (stem, start))
        self.assertEqual(ways, 322)
        self.assertEqual(missing, WAYS_NOT_WALKED)
        self.assertEqual(dark, WAYS_NOT_WALKED, "no starter for the arrival scene: a black screen")
        self.assertEqual(used, ours, "every point of ours is a way out's")
        # who comes to a door that may be hidden: by a door under the same flag, of the same name's half (before, after the
        # wall is broken); or out of the mouth, where ours stands in
        mouth = ("InsideJabuJabuBelly", "InsideJabuJabuBelly_FromZoraFountain", "ZoraFountain_Child", "ZoraFountain_FromInsideJabuJabuBelly")
        self.assertIsNone(by_hidden.pop(mouth))
        self.assertEqual(len(by_hidden), 16)
        for (stem, name, to, start), flag in by_hidden.items():
            self.assertEqual((flag, name.split("_")[-1]), (hidden[(to, start)], start.split("_")[-1]), (stem, name))
        # each of ours: a hash no file of its map has, a name no door of its map has, but the mouth's under its flag
        for (stem, name), (hash_, at, flag) in starters.items():
            self.assertNotIn(hash_, {a.get("Hash") for a in placed[stem]})
            self.assertEqual(name in doors[stem], flag is not None, (stem, name))
            stands = table[stem][name if flag else domain]["Trans"]
            self.assertLess(math.dist(at, [stands[0], stands[1] + 5, stands[2]]), 0.2, (stem, name))
        # the game's own bare ones in no logic: in the _Dynamic part, as ours are, and asked for as the starter: the last
        # battle's by the door that leads there, the two boss dreams' by their flow (below)
        grouped = {r.get("Reference") for root in roots.values() for g in root.get("AiGroups") or [] for r in g.get("References") or []}
        self.assertEqual({(stem, a["Name"]) for (stem, part), root in roots.items() for a in root.get("Actors", []) if part == "Dynamic"
                          and a["Gyaml"] == kind and "NextStartPosName" not in (a.get("Dynamic") or {}) and "Links" not in a and a["Hash"] not in grouped},
                         {("FinalBattleField", "FinalBattleField_Entrance"), ("DodongoStage", "DreamRematch"), ("MorphaStage", "DreamRematch")})
        # the last battle's, whose shape ours have
        bare = [a for a in placed["FinalBattleField"] if a["Gyaml"] == kind]
        self.assertEqual([(a["Name"], a["Dynamic"], "Links" in a) for a in bare], [("FinalBattleField_Entrance", {"IsNoDisplayMapIcon": True}, False)])
        stands = table["FinalBattleField"]["FinalBattleField_Entrance"]["Trans"]
        self.assertLess(math.dist(bare[0]["Translate"], [stands[0], stands[1] + 5, stands[2]]), 0.01, "5 m over where he stands")

    def test_the_mouths_door_is_there_under_its_flag(self):
        logic = "ZoraFountain_Child_Prefab_41c4.logic.module"
        root = self.actors("ZoraFountain", "ZoraFountain_Child", "Static")
        door, = [a["Hash"] for a in root["Actors"] if a.get("Name") == "ZoraFountain_FromInsideJabuJabuBelly" and "Dynamic" in a]
        self.assertEqual([g["Logic"].split("/")[-1] for g in root["AiGroups"] if any(r.get("Reference") == door for r in g["References"])], [logic + ".ain"])
        nodes = self.logic(logic.split(".")[0])
        group, = [n for n in nodes if n["kind"].startswith("Common_FieldDungeonEntranceSet")]
        made, = group["in"]["PrefabAllCreate"]["from"]
        gone, = group["in"]["PrefabAllDelete"]["from"]
        self.assertEqual(nodes[made[0]]["in"]["GameDataNameBool"]["value"], "JabJabOpenedMouth")
        self.assertEqual((gone[1], [tuple(x) for x in nodes[gone[0]]["in"]["BoolMulti"]["from"]]), ("InvBool", [tuple(made)]), "taken away without it")
        text = (HERE.parent / "src" / "waysout.ts").read_text(encoding="utf-8")
        # ours hangs on the other flag, the fish's, set with the swallow: the mouth's own comes on only as Link stands before
        # him again (his AI: the one thing that sets it), and an actor kept by it would go in the middle of the scene
        self.assertEqual(re.findall(r'BY_\w+, "(\w+)"\]', text), ["GaveFishToJabJab"])
        swallow = self.flow("Get_StoneOfWater")["events"]
        fed, = [e for e in swallow.values() if (e.get("params") or {}).get("GameDataName") == "GaveFishToJabJab"]
        self.assertEqual((fed["do"], fed["params"]["Value"], swallow[fed["next"]]["do"], swallow[fed["next"]]["params"]["NextBanc"]),
                         ("EventTriggerSetGameDataBool", True, "EventReserveBancChange", "InsideJabuJabuBelly"), "set as he is swallowed")
        self.assertNotIn("JabJabOpenedMouth", repr(swallow))

    def test_the_flow_for_leaving_names_the_point_as_starter(self):
        flow = self.flow("Dm_SY_BancChangeGo")
        asks = [e["params"] for e in flow["events"].values() if e.get("do") == "EventReserveBancChange" and e["params"]["NextBanc"] == "NextBanc"]
        self.assertGreater(len(asks), 5)
        self.assertEqual({(p["BootEventName"], p["EventStarterName"]) for p in asks}, {("BootEventName", "NextStartPos")})
        # and a boss dream asks by name for an actor that is bare in the Dodongo's and Morpha's maps (above)
        dream = {e["params"]["EventStarterName"] for e in self.flow("SubEvent_AllBossBattle")["events"].values() if e.get("do") == "EventReserveBancChange"}
        self.assertEqual(dream - {""}, {"DreamRematch"})

    def test_every_journey_a_flow_names_has_its_point(self):
        """the other ways out: no door's, a flow's own (a blue warp, a sage's scene): the map and the point by name, for either age"""
        with open(os.path.join(ROMFS, "Banc", "BancBasedResource", "StartPos.byml.zs"), "rb") as f:
            table = self.loc.Byml(self.loc.unpack(f.read(), self.zs, self.dicts)).root
        named, fountain = 0, set()
        for file in sorted(os.listdir(os.path.join(ROMFS, "Event", "EventFlow"))):
            if not file.endswith(".bfevfl.zs"):
                continue
            with open(os.path.join(ROMFS, "Event", "EventFlow", file), "rb") as f:
                if b"EventReserveBancChange\0" not in self.loc.unpack(f.read(), self.zs, self.dicts):
                    continue
            flow = file[:-len(".bfevfl.zs")]
            for e in self.flow(flow)["events"].values():
                p = e.get("params") or {}
                if e.get("do") != "EventReserveBancChange" or p["NextBanc"] in ("NextBanc", "ChildBanc", "AdultBanc"):   # (told by who asks)
                    continue
                named += 1
                self.assertIn(p["NextStartPos"], table[p["NextBanc"]], (flow, p["NextBanc"]))
                if p["NextBanc"].startswith("ZoraFountain"):
                    fountain.add((flow, p["NextBanc"], p["NextStartPos"], p["BootEventName"], p["EventStarterName"]))
        self.assertGreater(named, 70)
        # out of Barinade's room: always the child's map, whatever age rides, and scenes that ask for no starter
        self.assertEqual(fountain, {("Dm_InsideJabu_Jabu_0050", "ZoraFountain_Child", "ClearJabuJabu", "Get_StoneOfWater_Complete", ""),
                                    ("Dm_SY_BancChange_EscapeDungeon", "ZoraFountain_Child", "EntrancePos", "Dm_ZoraFountain_0040", "")})

    def test_no_flow_and_no_logic_sets_the_mouths_flag(self):
        """what the child's starter rests on: his AI alone sets it. Of that file only the names are read (tools/ainb_read.py
        cannot follow it), and the game's code and the other actors' packs are not looked at here."""
        flag, held = b"JabJabOpenedMouth\0", []
        for folder in ("Event/EventFlow", "Logic"):
            for file in sorted(os.listdir(os.path.join(ROMFS, *folder.split("/")))):
                path = os.path.join(ROMFS, *folder.split("/"), file)
                if not file.endswith((".bfevfl.zs", ".ainb", ".ainb.zs")):
                    continue
                with open(path, "rb") as f:
                    data = f.read()
                if flag in (self.loc.unpack(data, self.zs, self.dicts) if file.endswith(".zs") else data):
                    held.append(file)
        self.assertEqual(held, ["ZoraFountain_Child_Prefab_41c4.logic.module.ainb"])
        kinds = [n["kind"] for n in self.logic("ZoraFountain_Child_Prefab_41c4") if (n["in"].get("GameDataNameBool") or {}).get("value") == "JabJabOpenedMouth"]
        self.assertEqual(kinds, ["HoldGameDataGetBoolSimple"], "read there, never set")
        with open(os.path.join(ROMFS, "Pack", "Actor", "Npc_JabuJabu_DefaultActor.pack.zs"), "rb") as f:
            ai = self.loc.unpack(f.read(), self.zs, self.dicts)
        for name in (flag, b"OneShotSetNonStructGameDataBool\0", b"IsInOpenMouthArea\0", b"GameDataGaveFishCache\0"):
            self.assertIn(name, ai)


if __name__ == "__main__":
    unittest.main()
