"""A BYML fix written append-only (byml_append.py), game-free: every file made up here, by the little writer below.

    python -I -B mod/tools/test_byml_append.py -v
"""
import struct
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import byml_append as BA
import lspatch
import strict_patch as SP
import strict_wire as W
import test_strict_patch as T

ROWS = "RSDB/Test.Product.111.rstbl.byml.zs"
SCHED = "Component/AIScheduleParam/Test.game__component__AIScheduleParam.bgyml"


def i32(v):
    return (0xD1, struct.pack("<i", v))


def b32(v):
    return (0xD0, struct.pack("<I", 1 if v else 0))


def write(root, extra_keys=(), extra_strings=(), share=False):
    """a BYML v7 of a tree: ("d", [(key, node)]) a dictionary, ("a", [node]) an array, a str a string, (type, 4 bytes)
    else. Tables sorted, containers written as met (with `share`, equal containers written once, as the game's are)."""
    keys, strs = set(extra_keys), set(extra_strings)

    def gather(n):
        if isinstance(n, str):
            strs.add(n)
        elif n[0] == "d":
            for k, v in n[1]:
                keys.add(k)
                gather(v)
        elif n[0] == "a":
            for v in n[1]:
                gather(v)
    gather(root)
    keys, strs = sorted(keys), sorted(strs)

    def table(words):
        enc = [w.encode() + b"\0" for w in words]
        head = 4 + 4 * (len(enc) + 1)
        offs, at = [], head
        for e in enc:
            offs.append(at)
            at += len(e)
        out = bytes((0xC2,)) + len(enc).to_bytes(3, "little") + b"".join(struct.pack("<I", o) for o in offs + [at])
        out += b"".join(enc)
        return out + bytes(-len(out) % 4)
    out = bytearray(16)
    key_at = len(out)
    out += table(keys)
    str_at = len(out)
    out += table(strs)
    seen = {}

    def node(n):
        if share and repr(n) in seen:
            return seen[repr(n)]
        items = n[1]
        kind = 0xC1 if n[0] == "d" else 0xC0
        vals = [v for _, v in items] if kind == 0xC1 else list(items)
        types = [0xA0 if isinstance(v, str) else 0xC1 if v[0] == "d" else 0xC0 if v[0] == "a" else v[0] for v in vals]
        raws = []
        for v in vals:
            if isinstance(v, str):
                raws.append(struct.pack("<I", strs.index(v)))
            elif v[0] in ("d", "a"):
                raws.append(None)
            else:
                raws.append(v[1])
        for k, v in enumerate(vals):
            if raws[k] is None:
                raws[k] = struct.pack("<I", node(v))
        at = len(out)
        out.extend(bytes((kind,)) + len(vals).to_bytes(3, "little"))
        if kind == 0xC1:
            for (key, _), t, raw in zip(items, types, raws):
                out.extend(keys.index(key).to_bytes(3, "little") + bytes((t,)) + raw)
        else:
            out.extend(bytes(types) + bytes(-len(types) % 4))
            for raw in raws:
                out.extend(raw)
        seen[repr(n)] = at
        return at
    root_at = node(root)
    out[0:16] = b"YB" + struct.pack("<HIII", 7, key_at, str_at, root_at)
    return bytes(out)


def row(name, **fields):
    return ("d", sorted([("__RowId", name)] + list(fields.items())))


def table_tree(chu):
    return ("a", [row("Item_Arrow", MaxNum=i32(30), Kind="Arrow"), chu,
                  row("Item_Seed", FixedMaxNum=i32(40), Kind="Seed")])


def condition(flag, rev, name):
    return ("d", [("ConditionFlag", flag), ("IsReverseCondition", b32(rev)), ("ScheduleName", name)])


CONDS = [condition("Flag_A", False, "S_A"), condition("Flag_Egg", True, "S_Egg"), condition("Flag_B", False, "S_B"),
         condition("Flag_C", True, "S_C")]


class BuildTests(unittest.TestCase):
    def strict(self, rel, o, r):
        changed, appended = W.plan(rel, o, r, ["test"])
        patch, ledger, rep = SP.write(o, r, rel, changed, appended)
        self.assertEqual(SP.apply(o, patch), r)
        self.assertEqual(lspatch.apply(o, patch), r)
        rules = T.rules_of(rel, patch, o, ledger)
        self.assertTrue(all(v is not False for v in rules.values()), rules)
        return rep

    def test_a_moved_condition_is_its_array_permuted_in_place(self):
        o = write(("d", [("ConditionalSchedule", ("a", CONDS)), ("Default", "S_A")]))
        moved = CONDS[:1] + CONDS[2:] + CONDS[1:2]
        f = write(("d", [("ConditionalSchedule", ("a", moved)), ("Default", "S_A")]))
        self.assertNotEqual(o, f)
        r, rep = BA.build(o, f)
        self.assertTrue(BA.same(r, f))
        self.assertFalse(BA.same(o, f))
        self.assertEqual(len(r), len(o))   # (the file keeps its size: no container added)
        self.assertEqual(len(rep["permuted"]), 1)
        self.assertEqual(rep["appended"], [])
        self.assertEqual(rep["permuted"][0]["order"], [0, 2, 3, 1])
        diff = [i for i in range(len(o)) if o[i] != r[i]]
        slots = rep["in_place"]
        self.assertTrue(diff and all(any(s["slot"] <= i < s["slot"] + 4 for s in slots) for i in diff))
        self.assertLessEqual(self.strict(SCHED, o, r)["stored"], 4)

    def test_a_changed_row_is_a_new_dictionary_after_the_game_bytes(self):
        chu = row("Item_Chu", MaxNumGameData="Bomb", SmallBagActor="Item_Bag", Kind="Chu", Price=i32(5))
        new = row("Item_Chu", FixedMaxNum=i32(50), Kind="Chu", Price=i32(5))
        o, f = write(table_tree(chu)), write(table_tree(new))
        self.assertLess(len(f), len(o))   # (the fix's writer drops the unused key and string: shorter)
        r, rep = BA.build(o, f)
        self.assertTrue(BA.same(r, f))
        self.assertGreater(len(r), len(o))
        self.assertEqual(len(rep["appended"]), 1)
        self.assertEqual(rep["appended"][0]["what"], "a dictionary")
        self.assertEqual([s["what"] for s in rep["in_place"]], ["a value changed"])   # (the table's slot of the row)
        self.assertEqual(r[:len(o)][:rep["in_place"][0]["slot"]], o[:rep["in_place"][0]["slot"]])
        rep2 = self.strict(ROWS, o, r)
        self.assertLessEqual(rep2["stored"], 8 + 4)   # (at most the new entry and the header: the rest copied)

    def test_a_key_the_game_lacks_is_refused(self):
        chu = row("Item_Chu", Kind="Chu")
        o = write(table_tree(chu))
        f = write(table_tree(row("Item_Chu", Kind="Chu", NewKey=i32(1))))
        with self.assertRaises(BA.NotAppendable) as e:
            BA.build(o, f)
        self.assertIn("key", str(e.exception))

    def test_a_string_the_game_lacks_is_refused(self):
        o = write(table_tree(row("Item_Chu", Kind="Chu")))
        f = write(table_tree(row("Item_Chu", Kind="Bombchu")))
        with self.assertRaises(BA.NotAppendable) as e:
            BA.build(o, f)
        self.assertIn("string", str(e.exception))

    def test_a_string_the_game_has_is_changed_in_place(self):
        o = write(table_tree(row("Item_Chu", Kind="Chu")))
        f = write(table_tree(row("Item_Chu", Kind="Seed")))
        r, rep = BA.build(o, f)
        self.assertTrue(BA.same(r, f))
        self.assertEqual(len(r), len(o))
        self.assertEqual(rep["appended"], [])

    def test_a_shared_container_is_never_changed_in_place(self):
        same = ("d", [("V", i32(1))])
        o = write(("d", [("A", same), ("B", same)]), extra_keys=["W"], share=True)
        self.assertEqual(BA.Doc(o).refs[BA._u32(o, BA._u32(o, 12) + 8)], 2)
        f = write(("d", [("A", ("d", [("V", i32(2))])), ("B", same)]), extra_keys=["W"])
        r, rep = BA.build(o, f)
        self.assertTrue(BA.same(r, f))
        self.assertEqual(len(rep["appended"]), 1)
        self.assertTrue(BA.Doc(r).root_canon[1][1][1] == BA.Doc(o).root_canon[1][1][1])   # (B still the game's)

    def test_nothing_changed_is_refused(self):
        o = write(table_tree(row("Item_Chu", Kind="Chu")))
        with self.assertRaises(BA.NotAppendable):
            BA.build(o, o)

    def test_not_byml_is_refused(self):
        with self.assertRaises(BA.NotAppendable):
            BA.build(b"SARC" + bytes(60), b"SARC" + bytes(60))

    def test_same_sees_types_and_float_bits(self):
        a = write(("d", [("V", (0xD2, struct.pack("<f", 0.0)))]))
        b = write(("d", [("V", (0xD2, struct.pack("<f", -0.0)))]))
        c = write(("d", [("V", (0xD1, struct.pack("<i", 0)))]))
        self.assertFalse(BA.same(a, b))
        self.assertFalse(BA.same(a, c))
        self.assertTrue(BA.same(a, write(("d", [("V", (0xD2, struct.pack("<f", 0.0)))]), extra_strings=["x"])))


class WireTests(unittest.TestCase):
    """strict_wire: a listed BYML that is rewritten (not strict) is written append-only; an unlisted one keeps
    today's patch"""

    def test_only_ready_files(self):
        o = write(("d", [("ConditionalSchedule", ("a", CONDS))]))
        f = write(("d", [("ConditionalSchedule", ("a", CONDS[1:] + CONDS[:1]))]))
        logs = []
        self.assertIsNone(W.append_only(SCHED, o, f, None, logs.append))
        old = BA.READY
        BA.READY = (SCHED,)
        try:
            made, changed, appended = W.append_only(SCHED, o, f, None, logs.append)
        finally:
            BA.READY = old
        self.assertTrue(BA.same(made, f))
        self.assertEqual(appended, [])
        self.assertTrue(changed)
        self.assertIn("written append-only", logs[-1])

    def test_the_game_files_listed(self):
        self.assertEqual(BA.READY, ("RSDB/PouchActorInfo.Product.111.rstbl.byml.zs",
                                    "Component/AIScheduleParam/Npc_Hylia_Malon_Child.game__component__AIScheduleParam.bgyml"))


if __name__ == "__main__":
    unittest.main()
