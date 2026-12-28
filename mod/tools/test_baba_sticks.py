"""src/babasticks.ts (bug 1276) against THIS PC's game files, read only: a withered Deku Baba always leaves a Deku Stick, and the
ordinary kind is as the game has it.

  - what decides, in the file both kinds die by: a hit on the head (and fire, a hammer, a body's blow, two elements more)
    leaves the plant's own drop; any other way makes that drop invalid and frees the stem, an actor of its own;
  - the plant's own drop is the one item of the one table both kinds name; the stem's is of the same form with the stick: no
    chance in either;
  - the change, laid on the withered kind's pack as Longshot's pack maker lays it (`laid`, a model of crates/content/src/pack.rs
    patch_doc at nightly-1992, not that code itself): the withered kind's one drop is the stem's item to the letter; every file
    its pack had is there and unchanged but its own DropParam, which no other pack has; every file named is in the pack;
  - so no file the ordinary kind's pack holds is another than it was;
  - no placement of the withered kind names a drop of its own: every one takes the table's.

    WAY2_ROMFS=<the game's romfs> WAY2_RANDO=<tools/rando> python -I -B mod/tools/test_baba_sticks.py -v

Without both, or without node, every test is skipped (said in the run's last line: skipped=N). Needs the zstandard module.
"""
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import unittest

HERE = Path(__file__).resolve().parent
ROMFS, RANDO, NODE = os.environ.get("WAY2_ROMFS"), os.environ.get("WAY2_RANDO"), shutil.which("node")
SOURCE = HERE.parent / "src" / "babasticks.ts"
PLANT, WITHERED = "Enemy_Dekubaba", "Enemy_Dekubaba_Withered"
PLACED = 9
DIE = "AI/Dekubaba.action.interruptdie.module.ainb"
NUT_PARAM = "Component/DropParam/Enemy_Dekubaba.game__component__DropParam.bgyml"
OWN_PARAM = "Component/DropParam/Enemy_Dekubaba_Withered.game__component__DropParam.bgyml"
NUTS = "Drop/DropSubTable/DropTable_Dekubaba_DekuNut.game__drop__DropSubTable.bgyml"
STICKS = "Drop/DropSubTable/Enemy_Dekubaba_DekuStickDrop.game__drop__DropSubTable.bgyml"
SENSORS = "Phive/ControllerSetParam/Enemy_Dekubaba_Withered.phive__ControllerSetParam.bgyml"
HIT_ON = "QueryGetIsOnDamageAliasSensorFromLastExternalDamageData"
HEAD, STEM = 4, 5   # (the game's own list of these sensors: Arm_L, Arm_R, Leg_L, Leg_R, WeakPoint_01, WeakPoint_02)

NUMBERS = {0xD0: "<?3x", 0xD1: "<i", 0xD2: "<f", 0xD3: "<I"}   # (a BYML node's kinds of number)


@unittest.skipIf(not (ROMFS and RANDO and NODE), "WAY2_ROMFS and WAY2_RANDO (the game's romfs and the seed maker's readers on this PC) or node not there")
class BabaSticks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sys.path[:0] = [os.path.abspath(RANDO), str(HERE)]
        import ainb_read
        import rando_locations as loc
        import rando_seed as seed
        import zstandard as zs
        cls.seed, cls.ainb = seed, ainb_read
        dicts = loc.dictionaries(ROMFS, zs)
        cls.read = staticmethod(lambda rel: loc.unpack(Path(ROMFS, rel).read_bytes(), zs, dicts))
        cls.packs = {n: seed.sarc_read(cls.read("Pack/Actor/%s.pack.zs" % n)) for n in (PLANT, WITHERED, PLANT + "_DekuStickDrop", WITHERED + "_DekuStickDrop")}

    def tree(self, data):
        """the file's nodes as plain values"""
        def plain(v):
            if v[0] == "dict":
                return {k: plain(x) for k, x in v[1].items()}
            if v[0] == "array":
                return [plain(x) for x in v[1]]
            return struct.unpack(NUMBERS[v[0]], v[1])[0] if v[0] in NUMBERS else v[1]
        return plain(self.seed.byml_parse(data)[0])

    def change(self):
        """what src/babasticks.ts declares"""
        self.assertTrue(SOURCE.is_file(), "a withered plant hit on its head keeps the game's own drop, a Deku Nut (no src/babasticks.ts)")
        code = ("const m = await import(%s); const out = []; m.declareBabaSticks((d) => out.push(d)); console.log(JSON.stringify(out));"
                % json.dumps(SOURCE.as_uri()))
        r = subprocess.run([NODE, "--no-warnings", "--experimental-transform-types", "--input-type=module", "-e", code],
                           capture_output=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr.decode("utf-8", "replace")[-1500:])
        one, = json.loads(r.stdout)
        return one

    def laid(self):
        """(the withered kind's files after the change, those that were changed or put in), all as plain values"""
        change, pack = self.change(), {}
        self.assertEqual((change["actor"], list(change["components"]), sorted(change)), (WITHERED, ["Drop"], ["actor", "components"]))
        member = lambda work: work[len("Work/"):-len(".gyml")] + ".bgyml"
        is_file = lambda v: isinstance(v, str) and v.startswith("Work/") and v.endswith(".gyml")
        doc = lambda name: pack[name] if name in pack else self.tree(self.packs[WITHERED][name])

        def step(node, part):
            if isinstance(node, list):
                return node[int(part)] if int(part) < len(node) else None
            return node.get(part) if isinstance(node, dict) else None

        def lay(name, target, parts, value):
            """one op on the file `name`, written as `target`"""
            tree = json.loads(json.dumps(doc(target) if target in pack else doc(name)))
            holder = tree
            for at, part in enumerate(parts[:-1]):
                below = step(holder, part)
                self.assertIsNotNone(below, "Longshot refuses a path through what only the parent's file has: %s" % parts)
                if is_file(below):
                    source = member(below)
                    folder, _, rest = source.rpartition("/")
                    copy = "%s/%s.%s" % (folder, WITHERED, rest.split(".", 1)[1])
                    self.assertTrue(source == copy or copy not in self.packs[WITHERED], "the copy's name is free")
                    lay(source, copy, parts[at + 1:], value)
                    holder[int(part) if isinstance(holder, list) else part] = "Work/" + copy[:-len(".bgyml")] + ".gyml"
                    break
                holder = below
            else:
                holder[int(parts[-1]) if isinstance(holder, list) else parts[-1]] = value
            pack[target] = tree

        for path, value in change["components"]["Drop"].items():
            lay(OWN_PARAM, OWN_PARAM, path.split("/"), value)
        return {**{n: None for n in self.packs[WITHERED]}, **pack}, pack

    def test_the_cause_the_head_leaves_the_plants_own_drop_and_the_stem_does_not(self):
        nodes = self.ainb.graph(self.packs[WITHERED][DIE])
        asks = {n["in"]["Alias"]["value"]: i for i, n in enumerate(nodes) if n["kind"] == HIT_ON}
        self.assertEqual(sorted(asks), [HEAD, STEM])
        way = lambda i: dict((name, to) for to, name in nodes[i]["links"])
        by = {alias: next(i for i, n in enumerate(nodes) if (ask, "Input") in n["links"]) for alias, ask in asks.items()}
        head, stem = way(by[HEAD]), way(by[STEM])
        sets = lambda i: (nodes[i]["kind"], nodes[i]["in"].get("Bool", {}).get("value"))
        self.assertEqual(sets(head["True"]), ("ExecuteBlackboardSetBool", 1), "the head: its own drop")
        self.assertEqual(head["False"], by[STEM], "the head is asked first")
        self.assertIn(("ExecuteBlackboardSetBool", 0), [sets(to) for to, _ in nodes[stem["True"]]["links"]], "the stem: not")
        # (the way without its own drop: the drop made invalid, then the stem let go, one after the other)
        order, = [[nodes[to]["kind"] for to, _ in n["links"]] for n in nodes
                  if any(nodes[to]["kind"] == "OneShotDropSetDropValid" for to, _ in n["links"])]
        self.assertLess(order.index("OneShotDropSetDropValid"), order.index("OneShotActorHolderTryCancelSleepActor"))
        off, = [n for n in nodes if n["kind"] == "OneShotDropSetDropValid"]
        self.assertEqual(off["in"]["IsValid"]["value"], 0)
        # (nothing of what Link holds, and no chance, is asked)
        self.assertEqual([n["kind"] for n in nodes if "Pouch" in n["kind"] or "Random" in n["kind"]], [])

    def test_the_sensors_are_the_head_and_the_stem(self):
        found = {(s["AliasSensor"], s["RigidBodyName"]) for s in self.tree(self.packs[WITHERED][SENSORS])["AliasSensorList"]}
        self.assertEqual(found, {("WeakPoint_01", "TgtHead"), ("WeakPoint_02", "TgtStem")})

    def items(self, pack, table):
        return self.tree(self.packs[pack][table])["Items"]

    def test_each_drop_is_one_and_always(self):
        for kind in (PLANT, WITHERED):
            for pack, table, what in ((kind, NUTS, "Obj_DekuNut"), (kind + "_DekuStickDrop", STICKS, "Obj_DekuStick")):
                item, = self.items(pack, table)
                self.assertEqual((item["DropActorName"], item["DropCreateCount"], item["DropProbability"]),
                                 ("Work/Actor/%s.engine__actor__ActorParam.gyml" % what, 1, 100))

    def test_what_decides_is_one_for_both_kinds(self):
        for name in (DIE, NUTS, NUT_PARAM):
            self.assertEqual(self.packs[PLANT][name], self.packs[WITHERED][name], name)
        # (the withered kind's own list has nothing but its parent, the ordinary kind's)
        own = self.tree(self.packs[WITHERED][NUT_PARAM.replace(PLANT, WITHERED)])
        self.assertEqual(own, {"$parent": "Work/" + NUT_PARAM.replace(".bgyml", ".gyml")})
        self.assertEqual(self.tree(self.packs[PLANT][NUT_PARAM])["DropTableResourceList"],
                         ["Work/Drop/DropTable/DropTable_Dekubaba_DekuNut.game__drop__DropTable.gyml"])

    def test_a_withered_plants_own_drop_is_what_the_stem_gives(self):
        whole, made = self.laid()
        param = made[OWN_PARAM]
        self.assertEqual({k: v for k, v in param.items() if k != "DropTableResourceList"}, self.tree(self.packs[WITHERED][OWN_PARAM]), "its parent as it was")
        file = lambda work: work[len("Work/"):-len(".gyml")] + ".bgyml"
        table, = param["DropTableResourceList"]
        self.assertIn(file(table), whole)
        sub, = made[file(table)]["SubTableList"]
        self.assertIn(file(sub), whole)
        stem, = self.items(WITHERED + "_DekuStickDrop", STICKS)
        self.assertEqual(made[file(sub)]["Items"], [stem], "one stick, always")
        # (the two tables else as the shared ones: the same reason, the same bone)
        shared = NUTS.replace("DropSubTable", "DropTable")
        self.assertEqual({**made[file(table)], "SubTableList": None}, {**self.tree(self.packs[WITHERED][shared]), "SubTableList": None})
        self.assertEqual({**made[file(sub)], "Items": None}, {**self.tree(self.packs[WITHERED][NUTS]), "Items": None})

    def test_the_ordinary_kinds_files_are_the_games(self):
        whole, made = self.laid()
        self.assertEqual(len(made), 3, "its DropParam and two tables")
        # (what is changed is in no other pack, and what is put in is nowhere: no file is served in two forms)
        packs = sorted(Path(ROMFS, "Pack").rglob("*.pack.zs"))
        self.assertGreater(len(packs), 1000)
        having = {}
        for path in packs:
            for name in self.seed.sarc_read(self.read(path.relative_to(ROMFS).as_posix())):
                if name in made:
                    having.setdefault(name, []).append(path.name)
        self.assertEqual(having, {OWN_PARAM: [WITHERED + ".pack.zs"]})
        self.assertEqual([n for n in made if n in self.packs[PLANT]], [])

    def test_every_withered_plant_takes_the_tables_drop(self):
        placed = 0
        for path in sorted(Path(ROMFS, "Banc").rglob("*.bcett.byml.zs")):
            data = self.read(path.relative_to(ROMFS).as_posix())
            if WITHERED.encode() not in data:
                continue
            for at, a in enumerate(self.tree(data)["Actors"]):
                if a["Gyaml"] == WITHERED:
                    placed += 1
                    self.assertEqual([k for k in a.get("Dynamic") or {} if k.startswith("Drop__")], [], (path.name, at))
        self.assertEqual(placed, PLACED)

    def test_no_prepared_file_is_of_them(self):
        made = [p.relative_to(HERE.parent / "romfs").as_posix() for p in (HERE.parent / "romfs").rglob("*") if p.is_file()]
        if not made:
            self.skipTest("mod/romfs (made on this PC) not there")
        self.assertEqual([p for p in made if "ekubaba" in p], [])


if __name__ == "__main__":
    unittest.main()
