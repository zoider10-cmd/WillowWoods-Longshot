"""strict_patch.py on made-up files: every byte here is random or invented by the test, nothing of the game's.
Run python -I -B mod/tools/test_strict_patch.py -v"""
import hashlib
import json
import os
import random
import struct
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lspatch
import scan_shipped as S
import strict_patch as SP

TARGET = "Event/EventFlow/Test.bfevfl.zs"
SMALL = "Pack/Test.bin.zs"


def rnd(seed, n):
    return random.Random(seed).randbytes(n)


def windows_in(stream, blob, n=16):
    return [i for i in range(len(stream) - n + 1) if blob.find(stream[i:i + n]) >= 0]


def rules_of(target, patch, original, ledger):
    rules, _ = S.check_patch(target, patch, original, ledger)
    return {k: v[0] for k, v in rules.items()}


# ---- a made-up event flow, its relocation table written here (not by strict_patch), one entry a pointer

HEAD_PTRS = (0x28, 0x30, 0x40)


def relt_of(at, ptrs):
    t = b"RELT" + struct.pack("<III", at, 1, 0) + struct.pack("<QIIII", 0, 0, at, 0, len(ptrs))
    return t + b"".join(struct.pack("<II", p, 1) for p in sorted(ptrs))


def flow(seed, body_len=3000, nptrs=20):
    """header (0x48 bytes), a random body with pointer slots pointing inside it, a name, the table last"""
    r = random.Random(seed)
    data_end = 0x48 + body_len
    b = bytearray(0x48) + bytearray(r.randbytes(body_len))
    b[0:8] = b"BFEVFL\0\0"
    struct.pack_into("<I", b, 0x08, 0x400)
    b[0x0C:0x10] = b"\xff\xfe\x03\x00"
    struct.pack_into("<I", b, 0x10, data_end - 40)   # (the name, near the end of the data)
    struct.pack_into("<H", b, 0x20, 1)
    slots = sorted(r.sample(range(0x50 // 8, (data_end - 8) // 8), nptrs))
    ptrs = list(HEAD_PTRS) + [8 * s for s in slots]
    struct.pack_into("<Q", b, 0x28, 0x48)
    struct.pack_into("<Q", b, 0x30, 0x50)
    struct.pack_into("<Q", b, 0x38, 0)
    struct.pack_into("<Q", b, 0x40, 0x78)
    for p in ptrs[3:]:
        struct.pack_into("<Q", b, p, r.randrange(0x48, data_end))
    t = relt_of(data_end, ptrs)
    struct.pack_into("<I", b, 0x18, data_end)
    struct.pack_into("<I", b, 0x1C, data_end + len(t))
    return bytes(b + t), ptrs


def pointers_of(b):
    """the slots a made-up table names (decoded here, independently of strict_patch.relt_pointers)"""
    t = struct.unpack_from("<I", b, 0x18)[0]
    ns = struct.unpack_from("<I", b, t + 8)[0]
    out = []
    entries = t + 16 + 24 * ns
    for k in range(ns):
        base, _, first, count = struct.unpack_from("<IIII", b, t + 16 + 24 * k + 8)
        for e in range(count):
            at, bits = struct.unpack_from("<II", b, entries + 8 * (first + e))
            out += [base + at + 8 * i for i in range(32) if bits >> i & 1]
    return sorted(out)


class FormatTests(unittest.TestCase):
    def test_the_specs_worked_example(self):
        """docs/modding/lspatch.md "A worked example": Longshot's own 125-byte patch of hello -> jello applies"""
        patch = bytes.fromhex(
            "4C5350415443480001000000050000000000000005000000000000002CF24DBA5FB0A30E26E83B2AC5B9E29E"
            "1B161E5C1FA7425E73043362938B9824187C9BCEEB919E1B3E6D20FA50ECABF7D9D50B5343E8F9A3D912ABB1"
            "3929102E190000000000000028B52FFD04386500008C000002050"
            "06A656C6C6F00B3E14AD0")
        self.assertEqual(len(patch), 125)
        self.assertEqual(SP.apply(b"hello", patch), b"jello")
        with self.assertRaisesRegex(ValueError, "another version"):
            SP.apply(b"hullo", patch)

    def test_longshots_vectors_when_at_hand(self):
        """game/crates/content/vectors/lspatch.json of 4.2 (read from a Longshot checkout when one is named)"""
        path = os.environ.get("LONGSHOT_LSPATCH_VECTORS")
        if not path or not os.path.exists(path):
            self.skipTest("LONGSHOT_LSPATCH_VECTORS not set")
        with open(path, encoding="utf-8") as f:
            v = json.load(f)
        for c in v["apply"]:
            self.assertEqual(SP.apply(bytes.fromhex(c["original"]), bytes.fromhex(c["patch"])),
                             bytes.fromhex(c["result"]), c["name"])
        for c in v["refuse"]:
            with self.assertRaises(ValueError, msg=c.get("name")):
                SP.apply(bytes.fromhex(c["original"]), bytes.fromhex(c["patch"]))

    def test_refusals_of_the_apply_step(self):
        o = rnd(1, 4000)
        r, ch, ap = SP.from_edits(o, [{"op": "set", "name": "f", "offset": 100, "data": b"\1\2\3\4", "why": "t"},
                                      {"op": "append", "name": "s", "data": rnd(2, 64), "why": "t"}])
        patch, _, _ = SP.write(o, r, SMALL, ch, ap)
        self.assertEqual(SP.apply(o, patch), r)
        self.assertEqual(lspatch.apply(o, patch), r)   # (the scanner's reader takes it too)
        for broken, why in ((b"XSPATCH\0" + patch[8:], "not a patch"), (patch[:-3], "length its head"),
                            (patch[:8] + b"\2\0\0\0" + patch[12:], "version"),
                            (patch[:60] + bytes(32) + patch[92:], "not the file its head names")):
            with self.assertRaisesRegex(ValueError, why):
                SP.apply(o, broken)


class WriterTests(unittest.TestCase):
    def setUp(self):
        self.o = rnd(10, 20000)
        new = rnd(11, 50)
        self.copied = self.o[5000:5040]   # (40 bytes the structure reuses from the original: copied, not stored)
        self.edits = [
            {"op": "set", "name": "count", "offset": 64, "data": b"\x09\x00\x00\x00", "why": "one more"},
            {"op": "set", "name": "ptr", "offset": 1000, "data": struct.pack("<Q", 20008), "why": "to the new one"},
            {"op": "set", "name": "flag", "offset": 1012, "data": b"\x01\x02", "why": "4 bytes after ptr"},
            {"op": "append", "name": "new_struct", "data": new[:20] + self.copied + new[20:35] + self.o[7000:7012]
             + new[35:], "why": "ours"},
            {"op": "append", "name": "tail", "data": rnd(12, 30), "why": "ours"},
        ]
        self.r, self.ch, self.ap = SP.from_edits(self.o, self.edits)

    def test_round_trip(self):
        patch, ledger, rep = SP.write(self.o, self.r, SMALL, self.ch, self.ap)
        self.assertEqual(SP.apply(self.o, patch), self.r)
        self.assertEqual(lspatch.apply(self.o, patch), self.r)

    def test_minimal_storage(self):
        patch, ledger, rep = SP.write(self.o, self.r, SMALL, self.ch, self.ap)
        diff = sum(1 for i in range(len(self.o)) if self.o[i] != self.r[i])
        _, _, stored = lspatch.parse(patch)
        # every differing prefix byte, the 50 + 30 new bytes, the alignment zeros; never the 40 + 12 copied ones
        pad = sum(a["offset"] - (p["offset"] + p["size"]) for p, a in zip(self.ap, self.ap[1:]))
        self.assertEqual(len(stored), diff + 50 + 30 + pad)
        self.assertEqual(rep["stored"], len(stored))
        self.assertNotIn(self.copied[:16], stored)
        self.assertEqual(windows_in(stored, self.o), [])
        # today's writer (lspatch.make) stores the 4 unchanged bytes between two edits and the 12-byte reused run
        _, _, old = lspatch.parse(lspatch.make(self.o, self.r))
        self.assertGreater(len(old), len(stored))

    def test_the_ledger_passes_scan_shipped(self):
        patch, ledger, rep = SP.write(self.o, self.r, SMALL, self.ch, self.ap)
        self.assertEqual(S.ledger_problems(json.loads(json.dumps(ledger)), SMALL, len(self.o),
                                           hashlib.sha256(self.o).hexdigest()), [])
        rules = rules_of(SMALL, patch, self.o, ledger)
        self.assertEqual({k: v for k, v in rules.items() if v is not None},
                         {"source": True, "prefix": True, "ledger": True, "budget": True})
        self.assertEqual({c["name"]: (c["old"], c["new"]) for c in ledger["changed"]}["count"],
                         (self.o[64:68].hex(), "09000000"))

    def test_wrong_original_refused_by_the_source_hash(self):
        patch, ledger, _ = SP.write(self.o, self.r, SMALL, self.ch, self.ap)
        other = bytearray(self.o)
        other[7] ^= 1
        with self.assertRaisesRegex(ValueError, "another version"):
            SP.apply(bytes(other), patch)
        self.assertFalse(rules_of(SMALL, patch, bytes(other), ledger)["source"])

    def test_budget_refusal(self):
        ap = [dict(a) for a in self.ap]
        ap[0]["max_stored"] = 20
        with self.assertRaisesRegex(SP.Refused, r"new_struct stores 5\d bytes, over its budget of 20"):
            SP.write(self.o, self.r, SMALL, self.ch, ap)
        with self.assertRaisesRegex(SP.Refused, "over the patch.s budget of 60"):
            SP.write(self.o, self.r, SMALL, self.ch, self.ap, max_stored_total=60)

    def test_a_planted_game_run_refused(self):
        """24 bytes of another game file (the corpus) in a structure: not in the original, so not copyable: refused"""
        game = rnd(20, 8000)
        o = self.o
        r, ch, ap = SP.from_edits(o, [{"op": "append", "name": "s", "data": rnd(21, 10) + game[3000:3024] + rnd(22, 9),
                                       "why": "t"}])
        with self.assertRaisesRegex(SP.Refused, r"a stored run of (2[4-9]|3\d) bytes .* is in the game: Other.bin"):
            SP.write(o, r, SMALL, ch, ap, corpus=[("Other.bin", game)])
        SP.write(o, r, SMALL, ch, ap)   # (without the corpus it is not known to be the game's)
        ap[0]["game_run_ok"] = "a test of the exemption"
        patch, ledger, rep = SP.write(o, r, SMALL, ch, ap, corpus=[("Other.bin", game)])
        self.assertIn("scan_shipped will still fail it", rep["warnings"][0])

    def test_a_planted_original_run_is_copied_not_stored(self):
        r, ch, ap = SP.from_edits(self.o, [{"op": "append", "name": "s", "data": self.o[100:300], "why": "t"}])
        patch, _, rep = SP.write(self.o, r, SMALL, ch, ap)
        self.assertEqual(rep["stored"], 0)

    def test_text_in_the_other_encoding_refused(self):
        """our UTF-8 text the game holds as UTF-16LE (16 bytes or more that way): refused"""
        line = "The bells of morning ring"
        game = rnd(30, 500) + line.encode("utf-16-le") + rnd(31, 500)
        r, ch, ap = SP.from_edits(self.o, [{"op": "append", "name": "text", "data": b"\0\0" + line.encode() + b"\0",
                                            "why": "t"}])
        with self.assertRaisesRegex(SP.Refused, "other encoding"):
            SP.write(self.o, r, SMALL, ch, ap, corpus=[("Msg.msbt", game)])
        # and the other way: UTF-16LE text stored that the game holds as ASCII
        line2 = "A rather longer line of plain words"
        r, ch, ap = SP.from_edits(self.o, [{"op": "append", "name": "text", "data": line2.encode("utf-16-le"),
                                            "why": "t"}])
        with self.assertRaisesRegex(SP.Refused, "other encoding"):
            SP.write(self.o, r, SMALL, ch, ap, corpus=[("Names.txt", rnd(32, 99) + line2.encode() + rnd(33, 9))])

    def test_a_join_that_would_make_a_game_run_is_moved(self):
        """two stored stretches that, end to end, would hold 16 bytes of the original: one more byte is stored"""
        o = self.o
        q = o[9000:9016]
        mid = o[15000:15040]
        r, ch, ap = SP.from_edits(o, [{"op": "append", "name": "s", "data": rnd(40, 5) + q[:8] + mid + q[8:]
                                       + rnd(41, 5), "why": "t"}])
        patch, _, rep = SP.write(o, r, SMALL, ch, ap, min_copy=16)
        _, _, stored = lspatch.parse(patch)
        self.assertEqual(windows_in(stored, o), [])
        self.assertEqual(rep["stored"], 5 + 16 + 5 + 1)
        self.assertEqual(SP.apply(o, patch), r)

    def test_a_run_the_whole_game_scan_found_is_broken_on_a_rewrite(self):
        """a run across a join, in a game file the writer was not given: scan_shipped's offsets fed back (avoid)"""
        o, q = self.o, rnd(42, 16)
        r, ch, ap = SP.from_edits(o, [{"op": "append", "name": "s", "data": rnd(43, 5) + q[:8] + o[15000:15040]
                                       + q[8:] + rnd(44, 5), "why": "t"}])
        patch, _, _ = SP.write(o, r, SMALL, ch, ap)
        _, _, stored = lspatch.parse(patch)
        at = stored.find(q)
        self.assertEqual(at, 5)   # (the writer alone does not know q is the game's)
        patch2, _, rep = SP.write(o, r, SMALL, ch, ap, avoid=SP.avoid_of(patch, [(at, 16)]))
        _, _, stored2 = lspatch.parse(patch2)
        self.assertEqual(windows_in(stored2, q), [])
        self.assertEqual(SP.apply(o, patch2), r)
        self.assertEqual(rep["stored"], len(stored) + 1)

    def test_undeclared_changes_and_loose_tails_refused(self):
        r = bytearray(self.r)
        r[3000] ^= 0xFF
        with self.assertRaisesRegex(SP.Refused, "1 bytes of the original's 20000 differ outside a named field"):
            SP.write(self.o, bytes(r), SMALL, self.ch, self.ap)
        with self.assertRaisesRegex(SP.Refused, "past the original in no appended structure"):
            SP.write(self.o, self.r, SMALL, self.ch, self.ap[:1])
        with self.assertRaisesRegex(SP.Refused, "shorter than the original"):
            SP.write(self.o, self.o[:-1], SMALL)
        with self.assertRaisesRegex(SP.Refused, "used twice"):
            SP.write(self.o, self.r, SMALL, self.ch + [dict(self.ch[0], offset=200)], self.ap)
        with self.assertRaisesRegex(SP.Refused, "overlap"):
            SP.write(self.o, self.r, SMALL, self.ch + [dict(self.ch[0], name="x", offset=66)], self.ap)

    def test_two_structures_with_the_same_bytes_refused(self):
        d = rnd(50, 40)
        r, ch, ap = SP.from_edits(self.o, [{"op": "append", "name": "a", "data": d, "why": "t"},
                                           {"op": "append", "name": "b", "data": d, "why": "t"}])
        with self.assertRaisesRegex(SP.Refused, "same bytes"):
            SP.write(self.o, r, SMALL, ch, ap)

    def test_the_command_line(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            (d / "o").write_bytes(self.o)
            (d / "r").write_bytes(self.r)
            (d / "p.json").write_text(json.dumps({"changed": self.ch, "appended": self.ap}))
            out = subprocess.run([sys.executable, "-I", "-B", str(Path(SP.__file__)), "--original", str(d / "o"),
                                  "--result", str(d / "r"), "--places", str(d / "p.json"), "--target", SMALL,
                                  "--out", str(d / "x.lspatch"), "--ledger", str(d / "x.ledger.json")],
                                 capture_output=True, text=True)
            self.assertEqual(out.returncode, 0, out.stdout + out.stderr)
            self.assertEqual(SP.apply(self.o, (d / "x.lspatch").read_bytes()), self.r)


class FlowTests(unittest.TestCase):
    def setUp(self):
        self.o, self.ptrs = flow(60)

    def test_relt_pointers_reads_the_table(self):
        self.assertEqual(SP.relt_pointers(self.o), sorted(self.ptrs))

    def test_append_only_flow_passes_every_rule(self):
        fa = SP.FlowAppend(self.o)
        at = fa.next_offset()
        ev = bytearray(rnd(61, 96))
        struct.pack_into("<Q", ev, 16, at + 40)               # (a pointer of the new structure, into itself)
        struct.pack_into("<Q", ev, 48, 0x200)                 # (and one into the original's data)
        self.assertEqual(fa.append("events", bytes(ev), "the new events", pointers=[16, 48]), at)
        fa.set_pointer("flowchart.events", self.ptrs[5], at, "to the new events")
        fa.set("flowchart.count", 0x20, b"\x02\x00", "two flowcharts? (a made-up count)")
        r, ch, ap = fa.finish()
        self.assertEqual(r[:len(self.o)][self.o.index(b"RELT"):], self.o[self.o.index(b"RELT"):])
        self.assertEqual(pointers_of(r), sorted(set(self.ptrs) | {at + 16, at + 48}))
        patch, ledger, rep = SP.write(self.o, r, TARGET, ch, ap)
        self.assertEqual(SP.apply(self.o, patch), r)
        rules = rules_of(TARGET, patch, self.o, ledger)
        self.assertEqual({k: v for k, v in rules.items() if v is not None},
                         {"source": True, "prefix": True, "ledger": True, "budget": True, "relocation": True})
        # stored: the changed bytes, the new structure, the table's bytes it could not copy
        self.assertLessEqual(rep["stored"], 2 + 8 + 4 + 4 + 96 + len(r) - ap[-1]["offset"])

    def test_a_moved_table_is_refused(self):
        r = bytearray(self.o) + rnd(62, 64)
        t0 = struct.unpack_from("<I", self.o, 0x18)[0]
        r[t0:t0 + 4] = b"XXXX"   # (written over the old table, as 4.2's own flow writer does)
        with self.assertRaisesRegex(SP.Refused, "relocation table is not kept in place"):
            SP.write(self.o, bytes(r), TARGET, [{"name": "t", "offset": t0, "size": 4, "why": "x"}],
                     [{"name": "s", "offset": len(self.o), "size": 64, "why": "x"}])

    def test_the_relocation_table_as_42_writes_it(self):
        t = SP.relt_bytes(0x1000, 0x1000, [0x28, 0x30, 0x40, 0x48 + 8 * 40, 0x300])
        b = bytearray(0x1000) + t
        b[:8] = b"BFEVFL\0\0"
        struct.pack_into("<I", b, 0x18, 0x1000)
        self.assertEqual(pointers_of(bytes(b)), [0x28, 0x30, 0x40, 0x48 + 8 * 40, 0x300])
        self.assertEqual(struct.unpack_from("<I", t, 16 + 20)[0], 3)   # (0x28-0x40 one entry; 0x188, 0x300 one each)

    def test_a_rewritten_flow_rebased_and_appended(self):
        """a flow rewritten whole (another layout, a structure grown) re-expressed: the original kept, the rewrite
        appended with its pointers moved, only the moved pointers and the real change stored"""
        r_body, rp = flow(60, body_len=3000)   # (the same seed: the same body, then changed below)
        rw = bytearray(r_body[:0x48 + 3000])
        rw[2000:2010] = b"OURCHANGE!"          # (the real change)
        rw += rnd(63, 8 * 6)                   # (a grown part)
        t = relt_of(len(rw), rp)
        struct.pack_into("<I", rw, 0x18, len(rw))
        struct.pack_into("<I", rw, 0x1C, len(rw) + len(t))
        struct.pack_into("<I", rw, 0x10, 0x48 + 3000 + 8)   # (the name moved)
        rw = bytes(rw + t)
        n, ch, ap = SP.evfl_rebase_append(self.o, rw)
        base = len(self.o) - 0x48
        for p in rp:
            v = struct.unpack_from("<Q", rw, p)[0]
            at = p + base if p >= 0x48 else p
            self.assertEqual(struct.unpack_from("<Q", n, at)[0], v + base if v else 0, hex(p))
        self.assertEqual(struct.unpack_from("<I", n, 0x10)[0], 0x48 + 3000 + 8 + base)
        self.assertEqual(n[len(self.o) + 2000 - 0x48:len(self.o) + 2010 - 0x48], b"OURCHANGE!")
        patch, ledger, rep = SP.write(self.o, n, TARGET, ch, ap)
        rules = rules_of(TARGET, patch, self.o, ledger)
        self.assertTrue(all(v is not False for v in rules.values()), rules)
        # stored: about 3 bytes of each moved pointer, the change, the grown part, the table: never the body
        self.assertLess(rep["stored"], 40 * 8 + 10 + 48 + 400)
        _, _, stored = lspatch.parse(patch)
        self.assertEqual(windows_in(stored, self.o), [])


class WholeGameTests(unittest.TestCase):
    """write_checked: the stored bytes checked against every file of a made-up romfs, not a sample (the 12-19 real
    try: Goron's join runs were in model files the 40-flow sample never held)"""

    def setUp(self):
        import tempfile
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.romfs = Path(tmp.name) / "romfs"
        self.o = rnd(10, 20000)
        self.q = rnd(42, 16)   # (16 bytes a model file of the game holds, which the original does not)
        self.put("Model/Thing.bfres", rnd(70, 3000) + self.q + rnd(71, 3000))
        self.put("Event/EventFlow/Other.bfevfl", rnd(72, 4000))

    def put(self, rel, data):
        p = self.romfs / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)

    def job(self, data):
        r, ch, ap = SP.from_edits(self.o, [{"op": "append", "name": "s", "data": data, "why": "t"}])
        return (self.o, r, SMALL, ch, ap, [])

    def test_a_join_run_in_any_game_file_is_broken(self):
        o, q = self.o, self.q
        job = self.job(rnd(43, 5) + q[:8] + o[15000:15040] + q[8:] + rnd(44, 5))
        patch, _, _ = SP.write(*job[:5])
        self.assertEqual(lspatch.parse(patch)[2].find(q), 5)   # (write alone, with no corpus, stores the game's run)
        [(patch2, ledger, rep)] = SP.write_checked([job], str(self.romfs), workers=1)
        stored = lspatch.parse(patch2)[2]
        self.assertEqual(windows_in(stored, q), [])
        self.assertEqual(SP.apply(o, patch2), job[1])
        self.assertEqual(rep["whole_game"]["passes"], 2)
        self.assertEqual(SP.game_runs([stored], str(self.romfs), workers=1), {0: []})
        rules = rules_of(SMALL, patch2, o, ledger)
        self.assertTrue(all(v is not False for v in rules.values()), rules)

    def test_game_runs_finds_every_hit(self):
        stream = rnd(80, 40) + self.q + rnd(81, 40) + self.q[:12] + rnd(82, 3)
        hits = SP.game_runs([b"short", stream], str(self.romfs), workers=1)
        self.assertEqual(hits[0], [])
        self.assertEqual([(s, n, rel, g) for s, n, _, rel, g in hits[1]], [(40, 16, "Model/Thing.bfres", 3000)])

    def test_our_own_bytes_equal_to_the_games_are_refused(self):
        """a run inside one stored stretch: no join to move, so the writer cannot vary it: refused, never shipped"""
        job = self.job(rnd(45, 5) + self.q + rnd(46, 5))
        with self.assertRaisesRegex(SP.Refused, r"a stored run of (1[6-9]|2\d) bytes .* is in the game: Model/Thing"):
            SP.write_checked([job], str(self.romfs), workers=1)

    def test_no_game_is_refused(self):
        with self.assertRaisesRegex(SP.Refused, "saw nothing"):
            SP.write_checked([self.job(rnd(47, 30))], str(Path(self.romfs).parent / "empty"), workers=1)


class NamesAndMovesTests(unittest.TestCase):
    """owner 12-20, names: a reviewed name stored whole, never stitched; owner 12-20, moved ranges: a moved range copied whole, never stored"""

    def setUp(self):
        import tempfile
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.romfs = Path(tmp.name) / "romfs"
        self.name = b"KeeperOpensTheVeryOldAndHeavySilverGate"   # (its middle, 23 bytes, in no part of the original)
        self.o = rnd(10, 20000) + b"\x06\0Keeper\0" + b"\x0a\0SilverGate\0" + rnd(11, 2002)
        p = self.romfs / "Event/EventFlow/Other.bin"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(rnd(12, 500) + S.pascal(self.name) + rnd(13, 500))
        self.r, self.ch, self.ap = SP.from_edits(self.o, [
            {"op": "append", "name": "strings", "data": rnd(14, 9) + S.pascal(self.name) + rnd(15, 9), "why": "t"}])

    def test_without_the_name_it_is_stitched_and_the_whole_game_finds_it(self):
        with self.assertRaisesRegex(SP.Refused, "in the game"):
            SP.write_checked([(self.o, self.r, TARGET, self.ch, self.ap, ())], str(self.romfs), workers=1, rounds=2)

    def test_a_listed_name_is_stored_whole_and_passes_the_whole_game(self):
        job = (self.o, self.r, TARGET, self.ch, self.ap, (), {"names": frozenset({self.name})})
        [(patch, ledger, rep)] = SP.write_checked([job], str(self.romfs), workers=1)
        self.assertIn(S.pascal(self.name), lspatch.parse(patch)[2])
        self.assertEqual(rep["names_whole"], 1)
        self.assertEqual(rep["whole_game"]["passes"], 1)
        self.assertEqual(SP.apply(self.o, patch), self.r)
        # the same name listed for another stream is no help to this one
        hits = SP.game_runs([lspatch.parse(patch)[2]], str(self.romfs), workers=1, names=[None])
        self.assertTrue(hits[0])

    def test_a_name_flagged_for_voice_file_names_passes_only_flagged(self):
        """owner 12-20 ~09:20: the game holds the name's piece only inside a voice file name (binary bytes ending in `/`
        before it); the whole-game check passes it only for a name whose line says `also-in: voice-filenames`"""
        import zstandard
        name = b"HavePlayedEvent.Dm_KeeperSilverGate_0025"
        voice = (b"BARS" + rnd(16, 200) + b"\x0b\xa8/USen_EventFlowMsg-_Dm_KeeperSilverGate_0020--"
                 b"Dm_KeeperSilverGate_0020_Text_012_b\0\0\0\0AMTA" + rnd(17, 200))
        p = self.romfs / "Voice/Resource/USen_EventFlowMsg-_Dm_KeeperSilverGate_0020.bars.zs"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(zstandard.ZstdCompressor().compress(voice))
        r, ch, ap = SP.from_edits(self.o, [
            {"op": "append", "name": "strings", "data": rnd(14, 9) + S.pascal(name) + rnd(15, 9), "why": "t"}])
        patch, _, rep = SP.write(self.o, r, TARGET, ch, ap, names={name: frozenset()})
        stored = [lspatch.parse(patch)[2]]
        self.assertIn(S.pascal(name), stored[0])
        self.assertTrue(SP.game_runs(stored, str(self.romfs), workers=1, names=[{name: frozenset()}])[0])
        self.assertTrue(SP.game_runs(stored, str(self.romfs), workers=1, names=[frozenset({name})])[0])
        self.assertEqual(SP.game_runs(stored, str(self.romfs), workers=1,
                                      names=[{name: frozenset({"voice-filenames"})}])[0], [])

    def test_a_name_flagged_for_sound_file_names_passes_only_flagged(self):
        """owner 12-20 ~10:40: the game holds the name's piece only inside a sound archive's track name (the name its
        BARS table points to, binary bytes ending in `A` before it); the whole-game check passes it only for a name
        whose line says `also-in: sound-filenames` (the voice flag alone is no help there)"""
        import zstandard
        import test_scan_shipped as TS
        name = b"HavePlayedEvent.Dm_KeeperSilverGate_0025"
        p = self.romfs / TS.SOUND_REL
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(zstandard.ZstdCompressor().compress(TS.sound_archive(TS.SOUND_NAME)))
        r, ch, ap = SP.from_edits(self.o, [
            {"op": "append", "name": "strings", "data": rnd(14, 9) + S.pascal(name) + rnd(15, 9), "why": "t"}])
        patch, _, rep = SP.write(self.o, r, TARGET, ch, ap, names={name: frozenset()})
        stored = [lspatch.parse(patch)[2]]
        self.assertIn(S.pascal(name), stored[0])
        for kinds in (frozenset(), frozenset({"voice-filenames"})):
            self.assertTrue(SP.game_runs(stored, str(self.romfs), workers=1, names=[{name: kinds}])[0])
        self.assertEqual(SP.game_runs(stored, str(self.romfs), workers=1,
                                      names=[{name: frozenset({"voice-filenames", "sound-filenames"})}])[0], [])

    def test_the_whole_game_check_sees_our_source_as_the_gate_does(self):
        """owner 12-20 ~10:50, (a): the writer's whole-game check scans our shipped source beside the stored bytes and
        judges them as the release gate does, so a source/patch mismatch fails at build time, not at the gate"""
        import json
        names = [{self.name: frozenset()}]
        patch, _, _ = SP.write(self.o, self.r, TARGET, self.ch, self.ap, names=frozenset({self.name}))
        stored = [lspatch.parse(patch)[2]]
        romfs = str(self.romfs)
        runs = lambda source, names=names, listed=frozenset(): SP.game_runs(stored, romfs, workers=1, names=names,
                                                                            source=source, listed=listed)
        piece = self.name[:21]   # (KeeperOpensTheVeryOld: a piece our source names, as a flag's prefix)
        self.assertEqual(runs(None), {0: []})
        # a piece in our code (or listed for our text): the patch's run passes, as the gate now passes it
        self.assertEqual(runs([("src/flags.ts", b'export const p = "' + piece + b'";\n')]), {0: []})
        js = [("data/tables.json", json.dumps({"p": piece.decode()}).encode())]
        self.assertEqual(runs(js, listed=frozenset({piece})), {0: []})
        # unlisted data: our source's own name run, which the gate counts for review (not the writer's to refuse)
        self.assertEqual(runs(js), {0: []})
        # the name's whole text (length, name, NUL) in a JSON string of ours: binary in our source, which the gate
        # fails: refused here, at build time
        binary = [("data/tables.json", json.dumps({"p": S.pascal(self.name).decode("latin-1")}).encode())]
        with self.assertRaisesRegex(SP.Refused, "fail our source's own rule"):
            runs(binary)
        with self.assertRaisesRegex(SP.Refused, "fail our source's own rule"):
            SP.write_checked([(self.o, self.r, TARGET, self.ch, self.ap, (), {"names": frozenset({self.name})})],
                             romfs, workers=1, source=binary)
        # an unlisted name stays the patch's failure, wherever the run was first found
        self.assertTrue(runs(binary, names=[None])[0])
        self.assertTrue(runs([("src/flags.ts", b'export const p = "' + self.name + b'";\n')], names=[None])[0])
        with self.assertRaises(ValueError):
            runs([("romfs/x.lspatch", patch)])

    def test_a_name_the_original_holds_is_copied_not_stored(self):
        o = self.o + S.pascal(self.name) + bytes(6)
        r, ch, ap = SP.from_edits(o, [{"op": "append", "name": "s", "data": rnd(14, 9) + S.pascal(self.name), "why": "t"}])
        _, _, rep = SP.write(o, r, TARGET, ch, ap, names=frozenset({self.name}))
        self.assertEqual(rep["names_whole"], 0)

    def test_a_moved_range_is_one_copy(self):
        o = self.o
        r = o[:3000] + rnd(16, 40) + o[3000:]
        ch = [{"name": "ours", "offset": 3000, "size": 40, "why": "ours"}]
        mv = [{"name": "rest", "offset": 3040, "size": len(o) - 3000, "from": 3000, "why": "moved"}]
        patch, ledger, rep = SP.write(o, r, SMALL, ch, [], moved=mv)
        self.assertEqual(rep["moved"], len(o) - 3000)
        self.assertLessEqual(rep["stored"], 40)
        ops, _ = SP.parse_ops(patch)
        self.assertIn((len(o) - 3000), [c for _, c, f in ops if f == 3000])
        self.assertEqual(SP.apply(o, patch), r)
        self.assertEqual(ledger["moved"], mv)
        self.assertTrue(all(v is not False for v in rules_of(SMALL, patch, o, ledger).values()))

    def test_a_change_inside_moved_bytes_names_what_it_replaces(self):
        o = self.o
        r = bytearray(o[:3000] + rnd(16, 40) + o[3000:])
        r[3040 + 500:3040 + 504] = b"\xAA\xBB\xCC\xDD"
        r = bytes(r)
        ch = [{"name": "ours", "offset": 3000, "size": 40, "why": "ours"},
              {"name": "inside", "offset": 3540, "size": 4, "from": 3500, "why": "a member changed in place"}]
        mv = [{"name": "a", "offset": 3040, "size": 500, "from": 3000, "why": "moved"},
              {"name": "b", "offset": 3544, "size": len(o) - 3504, "from": 3504, "why": "moved"}]
        patch, ledger, rep = SP.write(o, r, SMALL, ch, [], moved=mv)
        self.assertEqual(ledger["changed"][1]["old"], o[3500:3504].hex())
        self.assertEqual(ledger["changed"][1]["from"], 3500)
        self.assertTrue(all(v is not False for v in rules_of(SMALL, patch, o, ledger).values()))
        bad = json.loads(json.dumps(ledger))
        bad["changed"][1]["from"] = 3501
        self.assertFalse(rules_of(SMALL, patch, o, bad)["prefix"])


if __name__ == "__main__":
    unittest.main()
