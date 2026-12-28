"""sarc_append.py on made-up packs: every byte here is random or invented by the test, nothing of the game's.
Run python -I -B mod/tools/test_sarc_append.py -v"""
import random
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lspatch
import sarc_append as SA
import scan_shipped as S
import strict_patch as SP
import strict_wire as W

KEY = 0x65
PACK = "Pack/Actor/Made_Up.pack.zs"


def rnd(seed, n):
    return random.Random(seed).randbytes(n)


def h(name):
    v = 0
    for c in name.encode():
        v = (v * KEY + c) & 0xFFFFFFFF
    return v


def sarc_write(files, align=8):
    """a pack laid out as the game's are (rando_seed.sarc_write's layout): nodes, names and data in hash order"""
    names, nodes, blob = bytearray(), [], bytearray()
    for name, data in sorted(files.items(), key=lambda kv: h(kv[0])):
        blob += b"\0" * (-len(blob) % align)
        nodes.append((h(name), 0x01000000 | len(names) // 4, len(blob), len(blob) + len(data)))
        blob += data
        names += name.encode() + b"\0"
        names += b"\0" * (-len(names) % 4)
    head = 0x14 + 12 + 16 * len(nodes) + 8 + len(names)
    data_at = head + (-head % align)
    out = bytearray(b"SARC" + struct.pack("<HHIIHH", 0x14, 0xFEFF, data_at + len(blob), data_at, 0x0100, 0))
    out += b"SFAT" + struct.pack("<HHI", 12, len(nodes), KEY)
    for node in nodes:
        out += struct.pack("<IIII", *node)
    out += b"SFNT" + struct.pack("<HH", 8, 0) + names
    out += b"\0" * (data_at - len(out)) + blob
    return bytes(out)


def ok(rules):
    return all(v[0] is not False for v in rules.values())


class SarcTests(unittest.TestCase):
    def setUp(self):
        self.files = {"AI/Day_%02d.ainb" % i: rnd(i, 200 + 37 * i) for i in range(12)}
        self.o = sarc_write(self.files)
        f = dict(self.files)
        f["AI/Night.ainb"] = self.files["AI/Day_03.ainb"]   # (a copy of a game member, as the night's AI is)
        day = bytearray(f["AI/Day_05.ainb"])
        day[40:56] = rnd(99, 16)   # (a member changed in place, its size kept)
        f["AI/Day_05.ainb"] = bytes(day)
        self.f = sarc_write(f)
        self.want = f

    def test_the_fixs_members_and_the_games_order(self):
        r, ch, ap, mv, rep = SA.build(self.o, self.f)
        self.assertEqual(SA.members(r), self.want)
        hashes = [struct.unpack_from("<I", r, 0x20 + 16 * i)[0] for i in range(13)]
        self.assertEqual(hashes, sorted(hashes))
        self.assertEqual(rep["new"], ["AI/Night.ainb"])
        self.assertEqual(rep["changed_members"], ["AI/Day_05.ainb"])
        self.assertEqual(rep["shift"] % 8, 0)
        for name, data in SA.members(self.o).items():   # (each game member it keeps keeps its alignment)
            if name != "AI/Day_05.ainb":
                self.assertEqual(r.find(data) % 8, self.o.find(data) % 8)

    def test_strict_with_moved_ranges_and_nothing_of_the_games_stored(self):
        r, ch, ap, mv, rep = SA.build(self.o, self.f)
        patch, ledger, wrep = SP.write(self.o, r, PACK, ch, ap, moved=mv)
        self.assertTrue(mv)
        self.assertEqual(SP.apply(self.o, patch), r)
        self.assertEqual(lspatch.apply(self.o, patch), r)
        self.assertTrue(ok(S.check_patch(PACK, patch, self.o, ledger)[0]))
        stored = lspatch.parse(patch)[2]
        # the new node and name, the header's numbers, the changed 16 bytes: never a member's bytes or a moved range
        self.assertLess(len(stored), 16 + 16 + 16 + 16)
        self.assertEqual([i for i in range(len(stored) - 15) if self.o.find(stored[i:i + 16]) >= 0], [])
        self.assertEqual(sum(m["size"] for m in mv), rep["moved"])
        inside = [c for c in ch if "from" in c]
        self.assertEqual(len(inside), 1)
        self.assertEqual(ledger["changed"][[c["name"] for c in ledger["changed"]].index(inside[0]["name"])]["old"],
                         self.o[inside[0]["from"]:inside[0]["from"] + inside[0]["size"]].hex())

    def test_without_its_moved_ranges_the_ledger_fails(self):
        r, ch, ap, mv, _ = SA.build(self.o, self.f)
        patch, ledger, _ = SP.write(self.o, r, PACK, ch, ap, moved=mv)
        del ledger["moved"]
        rules, _ = S.check_patch(PACK, patch, self.o, ledger)
        self.assertFalse(rules["prefix"][0])

    def test_refusals(self):
        less = dict(self.files)
        del less["AI/Day_02.ainb"]
        grown = dict(self.files)
        grown["AI/Day_02.ainb"] += b"x"
        for fixed, why in ((sarc_write(less), "removes"), (sarc_write(grown), "resizes"),
                           (self.o, "adds no member"), (b"YB" + self.o[2:], "not a little-endian SARC")):
            with self.subTest(why=why), self.assertRaisesRegex(SA.NotAppendable, why):
                SA.build(self.o, fixed) if why != "not a little-endian SARC" else SA.build(fixed, self.f)

    def test_strict_wire_takes_only_listed_packs(self):
        logs = []
        self.assertIsNone(W.sarc_only(PACK, self.o, self.f, logs.append))
        old = SA.READY
        SA.READY = (PACK,)
        try:
            made, ch, ap, mv = W.sarc_only(PACK, self.o, self.f, logs.append)
        finally:
            SA.READY = old
        self.assertEqual(SA.members(made), self.want)
        self.assertTrue(mv)
        self.assertIn("moved ranges", logs[-1])


if __name__ == "__main__":
    unittest.main()
