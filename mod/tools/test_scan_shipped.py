"""scan_shipped.py on a made-up game: every file here is random bytes or invented text, made by the test.
Run python -I -B mod/tools/test_scan_shipped.py -v"""
import contextlib
import hashlib
import io
import json
import random
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch
import os
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lspatch
import scan_shipped as S
import zstandard

PHRASE = "the old keeper waits beside the silver gate until the bells of morning ring"
PHRASE_WORDS = PHRASE.split()


def rnd(seed, n):
    return random.Random(seed).randbytes(n)


def sarc(members):
    names = bytearray()
    nodes = []
    data = bytearray()
    for name, b in members:
        off = len(names)
        names += name.encode() + b"\0"
        names += b"\0" * ((-len(names)) % 4)
        data += b"\0" * ((-len(data)) % 8)
        nodes.append((off, len(data), len(data) + len(b)))
        data += b
    head = 0x14
    fat = b"SFAT" + struct.pack("<HHI", 0x0C, len(nodes), 0x65) + b"".join(
        struct.pack("<IIII", i, (1 << 24) | (o // 4), s, e) for i, (o, s, e) in enumerate(nodes))
    fnt = b"SFNT" + struct.pack("<HH", 8, 0) + bytes(names)
    data_off = head + len(fat) + len(fnt)
    data_off += (-data_off) % 8
    pad = data_off - (head + len(fat) + len(fnt))
    total = data_off + len(data)
    return (b"SARC" + struct.pack("<HHIIHH", head, 0xFEFF, total, data_off, 0x100, 0) + fat + fnt + b"\0" * pad
            + bytes(data))


def msbt_utf16(strings):
    body = bytearray()
    offs = []
    base = 4 + 4 * len(strings)
    for s in strings:
        offs.append(base + len(body))
        words = s.split(" ")
        half = len(words) // 2   # (a control tag in the middle: the reader takes it out)
        body += " ".join(words[:half]).encode("utf-16-le")
        body += struct.pack("<HHHH", 0x0E, 0, 3, 2) + b"\x01\x00"
        body += (" " + " ".join(words[half:])).encode("utf-16-le") + b"\0\0"
    txt = struct.pack("<I", len(strings)) + b"".join(struct.pack("<I", o) for o in offs) + bytes(body)
    sec = b"TXT2" + struct.pack("<I", len(txt)) + b"\0" * 8 + txt
    sec += b"\0" * ((-len(sec)) % 16)
    head = b"MsgStdBn" + b"\xff\xfe" + b"\0\0" + bytes([1, 3]) + struct.pack("<H", 1) + b"\0\0" + struct.pack(
        "<I", 0x20 + len(sec)) + b"\0" * 10
    return head + sec


def relt(at, sections=1, entries=2):
    t = b"RELT" + struct.pack("<III", at, sections, 0)
    for k in range(sections):
        t += struct.pack("<QIIII", 0, 0, 0, 0, entries)
    t += b"".join(struct.pack("<II", 8 * i, 1) for i in range(entries))
    return t


def flow(seed, body_len=3000):
    """a made-up event flow: header, random body, relocation table last"""
    body = bytearray(rnd(seed, body_len))
    at = 0x40 + len(body)
    at += (-at) % 8
    head = bytearray(EVFL_HEAD)
    t = relt(at)
    b = head + body + b"\0" * (at - 0x40 - len(body))
    struct.pack_into("<I", b, 0x18, at)
    struct.pack_into("<I", b, 0x1C, at + len(t))
    return bytes(b + t)


EVFL_HEAD = b"BFEVFL\0\0" + b"\0\x04\0\0" + b"\0" * (0x40 - 12)


def append_only(orig, new_struct):
    """the flow written the plan's way: every original byte kept, a structure and a new table appended"""
    olen = len(orig)
    out = bytearray(orig)
    s_at = olen + (-olen) % 8
    out += b"\0" * (s_at - olen)
    out += new_struct
    pad = (-len(out)) % 8
    out += b"\0" * pad
    t_at = len(out)
    out += relt(t_at, entries=3)
    struct.pack_into("<I", out, 0x18, t_at)
    struct.pack_into("<I", out, 0x1C, len(out))
    ledger = {"format": "way2-lspatch-ledger", "version": 1, "target": "Event/EventFlow/Test.bfevfl.zs",
              "source": {"length": olen, "sha256": hashlib.sha256(orig).hexdigest()},
              "changed": [{"name": "header.relocation_table", "offset": 0x18, "size": 4,
                           "old": orig[0x18:0x1C].hex(), "new": out[0x18:0x1C].hex()},
                          {"name": "header.file_size", "offset": 0x1C, "size": 4,
                           "old": orig[0x1C:0x20].hex(), "new": out[0x1C:0x20].hex()}],
              "appended": [{"name": "events", "offset": s_at, "size": len(new_struct), "align": 8},
                           {"name": "relocation_table", "offset": t_at, "size": len(out) - t_at, "align": 8}]}
    return bytes(out), ledger


class Game:
    """a made-up romfs and a staging folder that passes, which each test then spoils one way"""

    def __init__(self, root):
        self.root = root
        self.romfs = root / "romfs"
        self.ship = root / "ship"
        self.ledgers = root / "ledgers"
        self.blob = rnd(1, 6000)
        self.packed = rnd(2, 5000)
        self.flow = flow(3)
        self.msbt = msbt_utf16([PHRASE, "a short line"])
        self.put(self.romfs / "Actor/Blob.bin", self.blob)
        self.put(self.romfs / "Pack/Thing.pack.zs", zstandard.ZstdCompressor().compress(sarc([("inner.bin", self.packed)])))
        self.put(self.romfs / "Event/EventFlow/Test.bfevfl.zs", zstandard.ZstdCompressor().compress(self.flow))
        self.put(self.romfs / "Mals/USen.Product.100.sarc.zs",
                 zstandard.ZstdCompressor().compress(sarc([("Story/Keeper.msbt", self.msbt)])))
        self.new_struct = rnd(4, 400)
        self.result, self.ledger = append_only(self.flow, self.new_struct)
        self.patch = lspatch.make(self.flow, self.result)
        self.put(self.ship / "mod.toml", b'id = "made/up"\n')
        self.put(self.ship / "src/main.ts", b"// the entry: nothing of the game here\nexport const x = 'hello there';\n")
        self.put(self.ship / "data/fixes.json", json.dumps({"fixes": ["one", "two"], "bytes": 3}).encode())
        self.put(self.ship / "romfs/Event/EventFlow/Test.bfevfl.zs.lspatch", self.patch)
        self.put_ledger(self.ledger)

    def put(self, path, data):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def put_ledger(self, ledger):
        self.put(self.ledgers / "Event/EventFlow/Test.bfevfl.zs.ledger.json", json.dumps(ledger).encode())

    def run(self, *extra):
        out = self.root / "report.json"
        with contextlib.redirect_stdout(io.StringIO()):
            code = S.main(["--shipped", str(self.ship), "--romfs", str(self.romfs), "--ledgers", str(self.ledgers),
                           "--json", str(out), "--workers", "1", *extra])
        return code, json.loads(out.read_text(encoding="utf-8"))


def patch_rules(rep, group="story"):
    s = rep["patches"][group]
    return s["failing"][0] if s["failing"] else None


class ScanTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.g = Game(Path(tmp.name))

    def test_clean_staging_passes(self):
        code, rep = self.g.run()
        self.assertEqual(code, 0, rep)
        self.assertTrue(rep["passed"])
        self.assertEqual(rep["patches"]["story"]["rules"]["relocation"]["pass"], 1)
        self.assertEqual(rep["text"]["game_strings"], 2)
        self.assertGreater(rep["game_bytes_decoded"], len(self.g.flow))
        self.assertEqual(rep["coverage_problems"], [])

    # ---- a scan that saw none of the game's text is no pass (a review of release-build 3241083, finding 1)

    def _no_text_fails(self, why):
        code, rep = self.g.run()
        self.assertEqual(code, 1, rep)
        self.assertFalse(rep["passed"])
        self.assertTrue(any(why in p for p in rep["coverage_problems"]), rep["coverage_problems"])

    def test_missing_message_archives_fail(self):
        (self.g.romfs / "Mals/USen.Product.100.sarc.zs").unlink()
        (self.g.romfs / "Mals").rmdir()
        self._no_text_fails("no game message files")

    def test_unreadable_message_archive_fails(self):
        self.g.put(self.g.romfs / "Mals/USen.Product.100.sarc.zs", b"not zstd at all")
        self._no_text_fails("unreadable")

    def test_message_archive_without_strings_fails(self):
        self.g.put(self.g.romfs / "Mals/USen.Product.100.sarc.zs",
                   zstandard.ZstdCompressor().compress(sarc([("Story/Keeper.msbt", msbt_utf16(["  "]))])))
        self._no_text_fails("no game strings")

    def test_one_unreadable_archive_beside_good_ones_fails(self):
        self.g.put(self.g.romfs / "Mals/JPja.Product.100.sarc.zs", b"broken")
        self._no_text_fails("unreadable")

    def test_two_workers_find_the_same(self):
        self.g.put(self.g.ship / "data/extra.bin", b"ours" + self.g.packed[100:140] + b"ours")
        out = self.g.root / "r2.json"
        with contextlib.redirect_stdout(io.StringIO()):
            code = S.main(["--shipped", str(self.g.ship), "--romfs", str(self.g.romfs), "--ledgers",
                           str(self.g.ledgers), "--json", str(out), "--workers", "2", "--no-text"])
        rep = json.loads(out.read_text(encoding="utf-8"))
        self.assertEqual(code, 1)
        self.assertEqual([(f["shipped"], f["longest"]) for f in rep["byte_runs"]], [("data/extra.bin", 40)])

    # ---- the negative controls the plan asks for: each must fail, saying why

    def test_planted_16_byte_game_run_fails(self):
        self.g.put(self.g.ship / "data/tables.bin", rnd(9, 300) + self.g.blob[1000:1016] + rnd(10, 300))
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        f = rep["byte_runs"][0]
        self.assertEqual((f["shipped"], f["longest"], f["first"][0]["game"], f["first"][0]["game_offset"],
                          f["first"][0]["shipped_offset"]), ("data/tables.bin", 16, "Actor/Blob.bin", 1000, 300))

    def test_15_bytes_pass_and_are_counted_for_review(self):
        self.g.put(self.g.ship / "data/tables.bin", rnd(9, 300) + self.g.blob[1000:1015] + rnd(10, 300))
        code, rep = self.g.run()
        self.assertEqual(code, 0, rep["byte_runs"])
        self.assertEqual(rep["short_runs_total"], 1)

    def test_run_inside_a_compressed_archive_member_fails(self):
        self.g.put(self.g.ship / "data/x.bin", self.g.packed[4000:4020])
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertEqual(rep["byte_runs"][0]["first"][0]["game"], "Pack/Thing.pack.zs")

    def test_json_escape_hides_nothing(self):
        game = b"Kokiri keeper path"
        self.g.put(self.g.romfs / "Actor/Names.bin", rnd(20, 50) + game + rnd(21, 50))
        raw = '{"n": "%s"}' % "".join("\\u%04x" % c for c in game)
        self.g.put(self.g.ship / "data/names.json", raw.encode())
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        f = rep["byte_runs"][0]
        self.assertEqual((f["shipped"], f["longest"], f["kinds"]), ("data/names.json [json strings]", 18, {"text": 1}))

    def test_planted_utf16_game_phrase_fails(self):
        phrase = " ".join(PHRASE_WORDS[:5]).encode("utf-16-le")   # (bytes as the game stores them)
        self.g.put(self.g.ship / "data/strings.bin", rnd(11, 64) + phrase + rnd(12, 64))
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        f = rep["byte_runs"][0]
        self.assertEqual(f["shipped"], "data/strings.bin")
        self.assertEqual(f["first"][0]["game"], "Mals/USen.Product.100.sarc.zs")
        self.assertIn("utf16-text", f["kinds"])

    def test_game_phrase_as_utf8_text_fails_the_word_pass(self):
        line = " ".join(PHRASE_WORDS[2:11])   # 9 words of the game's string, in a TS comment
        self.g.put(self.g.ship / "src/hint.ts", ("// %s\nexport const h = 1;\n" % line.upper()).encode())
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertEqual(rep["byte_runs"], [])   # (UTF-8 never matches the game's UTF-16 bytes: the word pass does)
        self.assertEqual([(r["shipped"], r["words"]) for r in rep["text"]["runs_failing"]], [("src/hint.ts", 9)])

    def test_six_words_are_review_only(self):
        self.g.put(self.g.ship / "src/hint.ts", ("// %s\n" % " ".join(PHRASE_WORDS[:6])).encode())
        code, rep = self.g.run()
        self.assertEqual(code, 0)
        self.assertEqual(rep["text"]["runs_info"], {"src/hint.ts | 6 words": 1})

    def test_undeclared_stored_byte_fails(self):
        led = json.loads(json.dumps(self.g.ledger))
        led["appended"] = [a for a in led["appended"] if a["name"] != "events"]
        self.g.put_ledger(led)
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        f = patch_rules(rep)
        self.assertIn("ledger", f["rules"])
        self.assertIn("stored bytes in no named place", f["why"]["ledger"])

    def test_undeclared_prefix_change_fails(self):
        result = bytearray(self.g.result)
        result[1500] ^= 0xFF
        self.g.put(self.g.ship / "romfs/Event/EventFlow/Test.bfevfl.zs.lspatch", lspatch.make(self.g.flow, bytes(result)))
        led = json.loads(json.dumps(self.g.ledger))
        self.g.put_ledger(led)
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        f = patch_rules(rep)
        self.assertEqual(f["rules"], ["prefix", "ledger"])
        self.assertIn("1 bytes of the original's", f["why"]["prefix"])
        self.assertIn("first at offset 1500", f["why"]["prefix"])

    def test_wrong_source_hash_fails(self):
        other = flow(30)
        self.g.put(self.g.ship / "romfs/Event/EventFlow/Test.bfevfl.zs.lspatch", lspatch.make(other, other + b"x" * 8))
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        f = patch_rules(rep)
        self.assertIn("source", f["rules"])
        self.assertIn("made from another file", f["why"]["source"])

    def test_truncated_patch_fails(self):
        self.g.put(self.g.ship / "romfs/Event/EventFlow/Test.bfevfl.zs.lspatch", self.g.patch[:-7])
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        f = patch_rules(rep)
        self.assertEqual(set(f["rules"]), {"source", "prefix", "ledger", "relocation", "budget", "scan"})
        self.assertIn("cannot be read", f["why"]["source"])
        self.assertTrue(any("not a readable patch" in p for p in rep["problems"]))

    def test_whole_rewrite_fails_the_prefix_rule(self):
        """B1: the game's structures moved (every pointer changed), so no 16-byte window matches, yet it is the game's"""
        f0 = self.g.flow
        moved = bytearray(f0[:0x40]) + bytearray((c + 1) & 0xFF if i % 8 == 0 else c for i, c in enumerate(f0[0x40:]))
        patch = lspatch.make(f0, bytes(moved))
        self.g.put(self.g.ship / "romfs/Event/EventFlow/Test.bfevfl.zs.lspatch", patch)
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertEqual(rep["byte_runs"], [])   # (the old 16-byte rule alone would pass it)
        f = patch_rules(rep)
        self.assertIn("prefix", f["rules"])
        self.assertGreater(f["stored"], len(f0) // 2)

    def test_relocation_table_overwritten_fails(self):
        o = self.g.flow
        t0 = struct.unpack_from("<I", o, 0x18)[0]
        out = bytearray(o[:t0]) + self.g.new_struct
        out += b"\0" * ((-len(out)) % 8)
        t1 = len(out)
        out += relt(t1, entries=3)
        struct.pack_into("<I", out, 0x18, t1)
        struct.pack_into("<I", out, 0x1C, len(out))
        self.g.put(self.g.ship / "romfs/Event/EventFlow/Test.bfevfl.zs.lspatch", lspatch.make(o, bytes(out)))
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        f = patch_rules(rep)
        self.assertIn("relocation", f["rules"])
        self.assertIn("not kept in place", f["why"]["relocation"])

    def test_whole_game_file_shipped_fails_by_hash(self):
        self.g.put(self.g.ship / "romfs/Actor/Blob.bin", self.g.blob)
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertIn("Actor/Blob.bin", rep["sha_matches"])

    def test_decoded_whole_file_fails_by_hash(self):
        self.g.put(self.g.ship / "romfs/Event/EventFlow/Copy.bfevfl.zs", zstandard.ZstdCompressor(level=3).compress(self.g.flow))
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertIn("Event/EventFlow/Test.bfevfl.zs (decoded)", rep["sha_matches"])

    def test_budget_over_a_lower_max_stored_fails(self):
        led = json.loads(json.dumps(self.g.ledger))
        led["appended"][0]["max_stored"] = 100
        self.g.put_ledger(led)
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        f = patch_rules(rep)
        self.assertEqual(f["rules"], ["budget"])
        self.assertIn("events stores", f["why"]["budget"])

    def test_no_ledger_fails_with_diagnostics(self):
        (self.g.ledgers / "Event/EventFlow/Test.bfevfl.zs.ledger.json").unlink()
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        f = patch_rules(rep)
        self.assertEqual(f["rules"], ["prefix", "ledger", "budget"])
        self.assertEqual(f["prefix_diff_bytes"], 4)   # (the header's two fields, 0x18 and 0x1C, minus equal bytes)
        self.assertEqual(f["stored_unchanged_far"], 0)

    def test_escaped_json_and_ts_text_fails_the_word_pass(self):
        """review claude-prep-scanner 2: \\u0020 for the spaces hid a game sentence from the word pass"""
        esc = PHRASE.replace(" ", "\\u0020")
        self.g.put(self.g.ship / "data/demo.json", ('{"line": "%s"}' % esc).encode())
        self.g.put(self.g.ship / "src/demo.ts", ('export const a = "%s";\n' % esc).encode())
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        got = sorted((r["shipped"], r["words"]) for r in rep["text"]["runs_failing"])
        self.assertEqual(got, [("data/demo.json [json strings]", 14), ("data/demo.json [unescaped]", 14),
                               ("src/demo.ts [string literals]", 14), ("src/demo.ts [unescaped]", 14)])

    def test_quote_in_comment_and_duplicate_key_fail_the_word_pass(self):
        """review claude-prep-scanner round 2: the whole scan, not only streams_of"""
        esc = PHRASE.replace(" ", "\\u0020")
        self.g.put(self.g.ship / "data/demo.json", ('{"line": "%s", "line": "other"}' % esc).encode())
        self.g.put(self.g.ship / "src/demo.ts", ('/* " */ const q = /"/; export const a = "%s";\n' % esc).encode())
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        files = {r["shipped"].split(" [")[0] for r in rep["text"]["runs_failing"] if r["words"] >= 14}
        self.assertEqual(files, {"data/demo.json", "src/demo.ts"})

    def test_separate_escaped_values_are_not_joined(self):
        """two decoded values of 5 words each are two runs of 5, not one sentence of 10"""
        a = " ".join(PHRASE_WORDS[:5]).replace(" ", "\\u0020")
        b = " ".join(PHRASE_WORDS[5:10]).replace(" ", "\\u0020")
        self.g.put(self.g.ship / "data/demo.json", ('{"a": "%s", "b": "%s"}' % (a, b)).encode())
        self.g.put(self.g.ship / "src/demo.ts", ('const a = "%s";\nconst b = "%s";\n' % (a, b)).encode())
        code, rep = self.g.run()
        self.assertEqual(code, 0, rep["text"])
        self.assertEqual(rep["text"]["runs_failing"], [])

    def test_ledger_schema_is_strict(self):
        """review claude-prep-scanner 4: a ledger without its format, version, target, source or names was taken"""
        def spoil(f):
            led = json.loads(json.dumps(self.g.ledger))
            f(led)
            return led
        cases = {
            "format": lambda l: l.pop("format"),
            "version": lambda l: l.pop("version"),
            "version 2": lambda l: l.__setitem__("version", 2),
            "target": lambda l: l.pop("target"),
            "another target": lambda l: l.__setitem__("target", "Event/EventFlow/Other.bfevfl.zs"),
            "source": lambda l: l.pop("source"),
            "source sha256": lambda l: l["source"].pop("sha256"),
            "a struct's name": lambda l: l["appended"][0].pop("name"),
            "an empty name": lambda l: l["changed"][0].__setitem__("name", ""),
            "a twice-used name": lambda l: l["appended"][1].__setitem__("name", "events"),
            "a struct's size": lambda l: l["appended"][0].pop("size"),
            "a field's old": lambda l: l["changed"][0].pop("old"),
            "max_stored text": lambda l: l["appended"][0].__setitem__("max_stored", "lots"),
        }
        for label, f in cases.items():
            with self.subTest(label):
                self.g.put_ledger(spoil(f))
                code, rep = self.g.run("--no-text")
                self.assertEqual(code, 1)
                r = patch_rules(rep)
                self.assertIsNotNone(r)
                self.assertIn("ledger", r["rules"])
                self.assertIn("budget", r["rules"])
                self.assertIn("the ledger is not valid", r["why"]["ledger"])

    # ---- the 4.2 patch head's fixed bytes (owner 12-20): only they are left out of the byte scan

    PATCH = "romfs/Event/EventFlow/Test.bfevfl.zs.lspatch"

    def _plant(self, b):
        self.g.put(self.g.romfs / "Actor/Model.bin", rnd(50, 300) + b + rnd(51, 300))

    def _runs(self, rep):
        return [(f["shipped"], f["longest"], f["first"][0]["shipped_offset"]) for f in rep["byte_runs"]]

    def test_patch_head_alone_is_not_reported(self):
        """the 52 of the strict-wire gate: bytes 9-29 (version's zero bytes, two lengths) found in a model file"""
        self._plant(self.g.patch[9:29])
        code, rep = self.g.run()
        self.assertEqual(self._runs(rep), [])
        self.assertEqual(code, 0, rep["byte_runs"])

    def test_patch_bytes_from_30_are_reported(self):
        self._plant(self.g.patch[30:50])
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertEqual(self._runs(rep), [(self.PATCH, 20, 30)])

    def test_run_across_the_head_end_counts_for_the_part_past_it(self):
        self._plant(self.g.patch[9:50])
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertEqual(self._runs(rep), [(self.PATCH, 22, 28)])

    def test_a_short_part_past_the_head_passes(self):
        """the part past byte 28 alone is judged: 15 bytes there pass as any 15 bytes do"""
        self._plant(self.g.patch[9:43])
        code, rep = self.g.run()
        self.assertEqual(self._runs(rep), [])
        self.assertEqual(code, 0, rep["byte_runs"])

    def test_magic_with_another_head_is_scanned_whole(self):
        p = self.g.patch
        cases = {"version 2": p[:8] + struct.pack("<I", 2) + p[12:],
                 "a length's top half": p[:16] + b"\x01" + p[17:],
                 "another magic byte": b"K" + p[1:]}
        for label, bad in cases.items():
            with self.subTest(label):
                self.g.put(self.g.ship / self.PATCH, bad)
                self._plant(bad[9:29])
                code, rep = self.g.run("--no-text")
                self.assertEqual(code, 1)
                self.assertIn((self.PATCH, 20, 9), self._runs(rep))

    def test_same_head_bytes_in_another_file_are_reported(self):
        self.g.put(self.g.ship / "data/head.bin", self.g.patch[:100])
        self._plant(self.g.patch[9:29])
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertEqual(self._runs(rep), [("data/head.bin", 20, 9)])

    def test_head_skip_needs_the_patch_name(self):
        self.g.put(self.g.ship / "data/Test.bin", self.g.patch)
        self._plant(self.g.patch[9:29])
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertEqual(self._runs(rep), [("data/Test.bin", 20, 9)])

    def test_nothing_of_the_game_in_the_report(self):
        self.g.put(self.g.ship / "data/tables.bin", self.g.blob[1000:1100])
        self.g.put(self.g.ship / "src/hint.ts", ("// %s\n" % PHRASE).encode())
        _, rep = self.g.run()
        text = json.dumps(rep).encode()
        for i in range(0, 100 - 8):
            self.assertNotIn(self.g.blob[1000 + i:1008 + i].hex().encode(), text)
        self.assertNotIn(b"keeper", text)


NAME = b"Npc_MadeUp_Keeper_Child_01"   # (an invented actor-style name, 26 bytes)
JUNK_L, JUNK_R = b"\x9a\xc3\x81\xf0", b"\xf7\x8e\x93\xb2"   # (binary neighbours: no delimiter, no length byte)


class NameTests(unittest.TestCase):
    """the name allow-list: a name run passes only when it is an identifier (<= 64 bytes) in our text, every shipped
    place of it is allowed (our code, or the --names list), and the game holds it as a bounded string"""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.g = Game(Path(tmp.name))
        self.game_names(b"\0" + NAME + b"\0")

    def game_names(self, middle):
        self.g.put(self.g.romfs / "Actor/Names.bin", rnd(40, 200) + middle + rnd(41, 200))

    def ts(self, body):
        self.g.put(self.g.ship / "src/names.ts", body)

    def names_file(self, text):
        p = self.g.root / "names.txt"
        p.write_text(text, encoding="utf-8")
        return str(p)

    def test_identifier_in_our_code_is_allowed(self):
        self.ts(b'export const keeper = "' + NAME + b'";\n')
        code, rep = self.g.run()
        self.assertEqual(code, 0, rep["byte_runs"])
        self.assertEqual(rep["byte_runs"], [])
        self.assertEqual(rep["names_allowed"], {"our code": 1})

    def test_identifier_in_our_python_is_allowed(self):
        self.g.put(self.g.ship / "tools/names.py", b'KEEPER = "' + NAME + b'"\n')
        code, rep = self.g.run()
        self.assertEqual(code, 0, rep["byte_runs"])
        self.assertEqual(rep["names_allowed"], {"our code": 1})

    def test_length_prefixed_game_string_is_bounded(self):
        self.game_names(JUNK_L + bytes([len(NAME)]) + NAME + b"\x01\x02" + JUNK_R)
        self.ts(b'export const keeper = "' + NAME + b'";\n')
        code, rep = self.g.run()
        self.assertEqual(code, 0, rep["byte_runs"])
        self.assertEqual(rep["names_allowed"], {"our code": 1})

    def test_sentence_still_fails(self):
        line = b"the keeper waits by the old gate"
        self.game_names(b"\0" + line + b"\0")
        self.ts(b"// " + line + b"\nexport const k = '" + NAME + b"';\n")
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertEqual([(f["shipped"], f["kinds"]) for f in rep["byte_runs"]], [("src/names.ts", {"text": 1})])

    def test_32_byte_binary_run_still_fails(self):
        self.g.put(self.g.ship / "data/x.bin", self.g.blob[2000:2032])
        code, rep = self.g.run("--names", self.names_file("%s\n" % NAME.decode()))
        self.assertEqual(code, 1)
        self.assertEqual([(f["shipped"], f["longest"], f["kinds"]) for f in rep["byte_runs"]],
                         [("data/x.bin", 32, {"binary": 1})])

    def test_identifier_inside_game_binary_data_fails(self):
        self.game_names(JUNK_L + NAME + JUNK_R)
        self.ts(b'export const keeper = "' + NAME + b'";\n')
        code, rep = self.g.run("--names", self.names_file("%s\n" % NAME.decode()))
        self.assertEqual(code, 1)
        self.assertEqual([(f["shipped"], f["kinds"]) for f in rep["byte_runs"]], [("src/names.ts", {"name": 1})])
        self.assertEqual(rep["names_allowed"], {})
        self.assertEqual(rep["names_failing"], {"inside the game's binary data": 1})

    def test_token_over_64_bytes_fails(self):
        long = b"Ours_" * 9 + NAME   # (71 bytes: no name, even in our code)
        self.ts(b'export const keeper = "' + long + b'";\n')
        code, rep = self.g.run("--names", self.names_file("%s\n" % NAME.decode()))
        self.assertEqual(code, 1)
        self.assertEqual([f["kinds"] for f in rep["byte_runs"]], [{"name": 1}])
        self.assertEqual(rep["names_failing"], {"token over 64 bytes": 1})
        code, rep = self.g.run("--name-max", "80")   # (a longer cap, the release config's choice: our code's)
        self.assertEqual(code, 0, rep["byte_runs"])
        self.assertEqual(rep["names_allowed"], {"our code": 1})

    def test_name_in_a_binary_shipped_file_fails_even_when_in_our_code(self):
        self.ts(b'export const keeper = "' + NAME + b'";\n')
        self.g.put(self.g.ship / "data/x.bin", JUNK_L + NAME + JUNK_R + rnd(42, 40))
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertEqual([(f["shipped"], f["kinds"]) for f in rep["byte_runs"]], [("data/x.bin", {"name": 1})])
        self.assertEqual(rep["names_failing"], {"not in our text": 1})

    def test_allow_list_is_honoured(self):
        self.g.put(self.g.ship / "data/fixes.json", json.dumps({"actor": NAME.decode()}).encode())
        code, rep = self.g.run()
        self.assertEqual(code, 1)   # (data, not our code: the list must name it)
        self.assertEqual([f["kinds"] for f in rep["byte_runs"]], [{"name": 1}])
        cand = self.g.root / "cand.txt"
        code, rep = self.g.run("--names", self.names_file("# reviewed\n%s  # the keeper's actor\n" % NAME.decode()),
                               "--names-candidates", str(cand))
        self.assertEqual(code, 0, rep["byte_runs"])
        self.assertEqual(rep["names_allowed"], {"allow-list": 1})   # (one game place; two shipped ones, both listed)
        self.assertEqual(rep["names_candidates"], 0)

    def test_unlisted_names_are_written_as_candidates(self):
        self.g.put(self.g.ship / "data/fixes.json", json.dumps({"actor": NAME.decode()}).encode())
        cand = self.g.root / "cand.txt"
        code, rep = self.g.run("--names-candidates", str(cand))
        self.assertEqual(code, 1)
        self.assertEqual(rep["names_candidates"], 1)
        self.assertEqual(cand.read_text(encoding="utf-8").split(), [NAME.decode()])
        self.assertNotIn(NAME, json.dumps(rep).encode())   # (the report: counts only)

    def test_empty_or_comment_only_list(self):
        self.ts(b'export const keeper = "' + NAME + b'";\n')
        for text in ("", "# nothing yet\n\n"):
            with self.subTest(repr(text)):
                code, rep = self.g.run("--names", self.names_file(text))
                self.assertEqual(code, 0, rep["byte_runs"])
                self.assertEqual(rep["names_allowed"], {"our code": 1})
                self.assertEqual(rep["problems"], [])

    def test_a_list_line_that_is_no_identifier_fails(self):
        code, rep = self.g.run("--names", self.names_file("%s\nthe keeper: waits\n" % NAME.decode()))
        self.assertEqual(code, 1)
        self.assertTrue(any("line 2" in p for p in rep["problems"]), rep["problems"])


INVENTED = "acorn basket canoe dragon ember fern garden horn island jester kettle".split()


PNAME = b"EventKeeperOpensTheSilverGateNow"   # (an invented game identifier, 32 bytes)
FLOW_REL = "Event/EventFlow/Test.bfevfl.zs"


class PatchNameTests(unittest.TestCase):
    """owner 12-20, names: a game name a fix adds to a flow that lacks it is stored whole by the patch; it passes only when a
    `NAME @ PATH  # why` line of the --names list names it for that patch, only as that flow's text (a pascal string:
    length, name, NUL), and only where the game holds it as a string"""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.g = Game(Path(tmp.name))
        self.g.put(self.g.romfs / "Event/EventFlow/Other.bin", rnd(60, 300) + S.pascal(PNAME) + rnd(61, 300))
        self.ship_struct(rnd(62, 40) + S.pascal(PNAME) + rnd(63, 40))

    def ship_struct(self, data):
        result, ledger = append_only(self.g.flow, data)
        self.g.put(self.g.ship / ("romfs/" + FLOW_REL + ".lspatch"), lspatch.make(self.g.flow, result))
        self.g.put_ledger(ledger)

    def names_file(self, text):
        p = self.g.root / "names.txt"
        p.write_text(text, encoding="utf-8")
        return str(p)

    def listed(self, line):
        return self.g.run("--names", self.names_file(line + "\n"))

    def test_name_spans_take_only_the_zeros_beside_a_text(self):
        a, b = S.pascal(PNAME), S.pascal(b"OtherListedName_01")
        blob = b"XY\0\0\0" + a + b"\0" + b + b"\0\0Z" + a + b"W"
        spans = S.name_spans(blob, 0, len(blob), [PNAME, b"OtherListedName_01"])
        first = (3, 5 + len(a) + 1 + len(b) + 1)   # (two zeros before, the pad between, one zero after)
        self.assertEqual(spans, [first, (first[1] + 2, first[1] + 2 + len(a))])
        self.assertEqual(S.name_spans(blob, 0, len(blob), [b"NotThere_Name_0001"]), [])

    def test_unlisted_fails(self):
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertEqual({f["shipped"].split(" [")[0] for f in rep["byte_runs"]}, {"romfs/%s.lspatch" % FLOW_REL})

    def test_listed_for_the_patch_passes(self):
        code, rep = self.listed("%s @ %s  # the keeper's action" % (PNAME.decode(), FLOW_REL))
        self.assertEqual(code, 0, (rep["byte_runs"], rep["problems"]))
        self.assertEqual(set(rep["names_allowed"]), {"patch allow-list"})
        self.assertEqual(rep["names_listed_patches"], {FLOW_REL: 1})
        self.assertEqual(rep["names_listed"], 0)   # (a name for a patch is not a name for our text)

    def test_listed_for_another_patch_fails(self):
        code, rep = self.listed("%s @ Event/EventFlow/Elsewhere.bfevfl.zs  # another flow's" % PNAME.decode())
        self.assertEqual(code, 1)
        self.assertTrue(rep["byte_runs"])

    def test_listed_for_our_text_only_fails(self):
        code, rep = self.listed("%s  # our text only" % PNAME.decode())
        self.assertEqual(code, 1)
        self.assertTrue(rep["byte_runs"])

    def test_a_name_without_a_reason_or_with_a_wildcard_is_a_problem(self):
        for line in ("%s @ %s" % (PNAME.decode(), FLOW_REL), "%s @ %s  #   " % (PNAME.decode(), FLOW_REL),
                     "%s @ Event/EventFlow/*.bfevfl.zs  # any flow" % PNAME.decode(),
                     "EventKeeper* @ %s  # any keeper" % FLOW_REL, "%s @  # nowhere" % PNAME.decode()):
            with self.subTest(line=line):
                code, rep = self.listed(line)
                self.assertEqual(code, 1)
                self.assertEqual(len(rep["problems"]), 1, rep["problems"])

    def test_the_name_inside_more_game_bytes_fails(self):
        """the stored run goes on past the name's string into 16 more of the game's bytes: not the name alone"""
        more = rnd(64, 16)
        self.g.put(self.g.romfs / "Event/EventFlow/Other.bin", rnd(60, 300) + S.pascal(PNAME) + more + rnd(61, 300))
        self.ship_struct(rnd(62, 40) + S.pascal(PNAME) + more + rnd(63, 40))
        code, rep = self.listed("%s @ %s  # the keeper's action" % (PNAME.decode(), FLOW_REL))
        self.assertEqual(code, 1)
        self.assertEqual(rep["names_allowed"], {})

    def test_the_name_not_stored_as_a_text_fails(self):
        """the name stored bare, without its length before it: not a text of the flow's"""
        self.ship_struct(rnd(62, 40) + PNAME + rnd(63, 40))
        code, rep = self.listed("%s @ %s  # the keeper's action" % (PNAME.decode(), FLOW_REL))
        self.assertEqual(code, 1)

    def test_the_name_in_the_games_binary_data_fails(self):
        """the game holds the name only inside a longer token in binary data, not as a string of its own"""
        self.g.put(self.g.romfs / "Event/EventFlow/Other.bin", rnd(60, 300) + b"\x81\x81Q" + PNAME + b"Z\x82"
                   + rnd(61, 300))
        code, rep = self.listed("%s @ %s  # the keeper's action" % (PNAME.decode(), FLOW_REL))
        self.assertEqual(code, 1)
        self.assertEqual(rep["names_allowed"], {})


PIECE = PNAME[:19]   # (EventKeeperOpensThe: a piece of the listed name, as our source may name a flag's prefix)


class SourceBesidePatchTests(unittest.TestCase):
    """owner 12-20 ~10:50, option (a): a patch's stored run is judged only by its places IN PATCHES; a place of the same
    bytes in our own shipped source no longer counts against the patch, and is judged by the rule for our text, exactly
    as before"""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.g = Game(Path(tmp.name))
        self.g.put(self.g.romfs / "Event/EventFlow/Other.bin", rnd(60, 300) + S.pascal(PNAME) + rnd(61, 300))
        result, ledger = append_only(self.g.flow, rnd(62, 40) + S.pascal(PNAME) + rnd(63, 40))
        self.g.put(self.g.ship / ("romfs/" + FLOW_REL + ".lspatch"), lspatch.make(self.g.flow, result))
        self.g.put_ledger(ledger)

    def names(self, *lines):
        p = self.g.root / "names.txt"
        p.write_text("".join(l + "\n" for l in lines), encoding="utf-8")
        return "--names", str(p)

    LISTED = "%s @ %s  # the keeper's action" % (PNAME.decode(), FLOW_REL)

    def test_a_listed_name_in_a_patch_passes_beside_its_piece_in_our_code(self):
        self.g.put(self.g.ship / "src/flags.ts", b'export const prefix = "' + PIECE + b'";\n')
        code, rep = self.g.run(*self.names(self.LISTED))
        self.assertEqual(code, 0, (rep["byte_runs"], rep["names_failing"]))
        self.assertEqual(rep["names_allowed"], {"patch allow-list": 1})
        self.assertIsNone(patch_rules(rep))

    def test_beside_its_piece_in_listed_data(self):
        self.g.put(self.g.ship / "data/tables.json", json.dumps({"prefix": PIECE.decode()}).encode())
        code, rep = self.g.run(*self.names(self.LISTED, "%s  # a flag prefix our tables name" % PIECE.decode()))
        self.assertEqual(code, 0, (rep["byte_runs"], rep["names_failing"]))

    def test_the_piece_in_our_source_still_fails_our_texts_rule_when_not_an_allowed_name(self):
        """data, not code, and not on the list: our text's rule fails it, as before; the patch itself passes"""
        self.g.put(self.g.ship / "data/tables.json", json.dumps({"prefix": PIECE.decode()}).encode())
        code, rep = self.g.run(*self.names(self.LISTED))
        self.assertEqual(code, 1)
        self.assertEqual([(f["shipped"].split(" [")[0], f["kinds"], f["longest"]) for f in rep["byte_runs"]],
                         [("data/tables.json", {"name": 1}, len(PIECE))])
        self.assertEqual(rep["names_failing"], {"not listed": 1})
        self.assertIsNone(patch_rules(rep))   # (the patch's own rules all pass: the source is judged apart)

    def test_a_game_string_in_our_source_alone_still_fails(self):
        """no patch involved at all: a game string our source holds that no rule allows fails, as before"""
        other = b"KeeperGateLanternHook_000017"
        self.g.put(self.g.romfs / "Actor/Strings.bin", rnd(64, 200) + b"\0" + other + b"\0" + rnd(65, 200))
        self.g.put(self.g.ship / "data/tables.json", json.dumps({"x": other.decode()}).encode())
        code, rep = self.g.run(*self.names(self.LISTED))
        self.assertEqual(code, 1)
        self.assertEqual([f["shipped"].split(" [")[0] for f in rep["byte_runs"]], ["data/tables.json"])
        self.assertEqual(rep["names_failing"], {"not listed": 1})

    def test_a_piece_in_our_source_that_is_no_name_fails(self):
        """the name's whole text (length, name, NUL) in a JSON string of ours: binary in our source, still a failure"""
        js = json.dumps({"x": S.pascal(PNAME).decode("latin-1")}).encode()
        self.g.put(self.g.ship / "data/tables.json", js)
        code, rep = self.g.run(*self.names(self.LISTED))
        self.assertEqual(code, 1)
        self.assertEqual([(f["shipped"], set(f["kinds"])) for f in rep["byte_runs"]],
                         [("data/tables.json [json strings]", {"binary"})])   # (the decoded string holds the bytes)
        self.assertIsNone(patch_rules(rep))

    def test_an_unlisted_run_in_a_patch_still_fails_with_the_name_in_our_code(self):
        self.g.put(self.g.ship / "src/flags.ts", b'export const flag = "' + PNAME + b'";\n')
        patch = "romfs/%s.lspatch" % FLOW_REL
        for extra in ((), self.names("%s @ Event/EventFlow/Elsewhere.bfevfl.zs  # another flow's" % PNAME.decode())):
            with self.subTest(extra=extra):
                code, rep = self.g.run(*extra)
                self.assertEqual(code, 1)
                self.assertIn(patch, {f["shipped"].split(" [")[0] for f in rep["byte_runs"]})
                self.assertNotIn("patch allow-list", rep["names_allowed"])


VFLAG = b"HavePlayedEvent.Dm_KeeperSilverGate_0025"   # (invented: its piece Dm_KeeperSilverGate_002 is 23 bytes)
VOICE_NAME = b"USen_EventFlowMsg-_Dm_KeeperSilverGate_0020--Dm_KeeperSilverGate_0020_Text_012_b"
VOICE_REL = "Voice/Resource/USen_EventFlowMsg-_Dm_KeeperSilverGate_0020.bars.zs"


def voice_archive(body):
    """a made-up voice archive's decoded bytes: BARS, binary, then `body` (a name whose binary bytes before it end in
    `/`, an identifier byte: no string of its own to game_bounded), then the next track's header"""
    return b"BARS" + rnd(70, 200) + b"\x0b\xa8/" + body + b"\0\0\0\0AMTA" + rnd(71, 200)


class VoiceNameTests(unittest.TestCase):
    """owner 12-20 ~09:20: ONE listed name (its line ends `also-in: voice-filenames`) may also match where the game holds
    its bytes inside a voice file name (a NUL-ended `<region><lang>_EventFlowMsg-_...--...` string of a decoded
    `Voice/*.bars.zs` BARS file); every other listed name keeps the game-string condition"""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.g = Game(Path(tmp.name))
        self.put_game(VOICE_REL, voice_archive(VOICE_NAME))
        self.ship_struct(rnd(62, 40) + S.pascal(VFLAG) + rnd(63, 40))

    def put_game(self, rel, data):
        self.g.put(self.g.romfs / rel, zstandard.ZstdCompressor().compress(data))

    def ship_struct(self, data):
        result, ledger = append_only(self.g.flow, data)
        self.g.put(self.g.ship / ("romfs/" + FLOW_REL + ".lspatch"), lspatch.make(self.g.flow, result))
        self.g.put_ledger(ledger)

    def listed(self, *lines):
        p = self.g.root / "names.txt"
        p.write_text("".join(l + "\n" for l in lines), encoding="utf-8")
        return self.g.run("--names", str(p))

    def flagged(self, name=VFLAG):
        return "%s @ %s also-in: voice-filenames  # the keeper's scene seen" % (name.decode(), FLOW_REL)

    def plain(self, name=VFLAG):
        return "%s @ %s  # the keeper's scene seen" % (name.decode(), FLOW_REL)

    def test_the_game_holds_the_piece_only_inside_the_voice_name(self):
        """the setup is the case: the game's bytes are not a string of their own there"""
        g = voice_archive(VOICE_NAME)
        at = g.index(b"Dm_KeeperSilverGate_002")
        self.assertFalse(S.game_bounded(g, at, 23))
        self.assertTrue(S.in_voice_file_name(VOICE_REL, g, at, 23))

    def test_the_flagged_name_passes_inside_a_voice_file_name(self):
        code, rep = self.listed(self.flagged())
        self.assertEqual(code, 0, (rep["byte_runs"], rep["problems"]))
        self.assertEqual(set(rep["names_allowed"]), {"patch allow-list"})
        self.assertEqual(rep["names_also_in"], {FLOW_REL: {VFLAG.decode(): ["voice-filenames"]}})

    def test_an_unflagged_name_in_the_same_place_fails(self):
        code, rep = self.listed(self.plain())
        self.assertEqual(code, 1)
        self.assertEqual(rep["names_allowed"], {})
        self.assertEqual(rep["names_also_in"], {})

    def test_the_flag_on_another_name_is_no_help(self):
        """the stored run lies in an unflagged listed name; a flagged name the patch also lists does not lend its flag"""
        other = b"HavePlayedEvent.Dm_KeeperSilverGate_0030"
        self.ship_struct(rnd(62, 40) + S.pascal(VFLAG) + rnd(64, 40) + S.pascal(other) + rnd(63, 40))
        self.put_game(VOICE_REL, voice_archive(b"USen_EventFlowMsg-_Dm_KeeperSilverGate_0030--Dm_KeeperSilverGate_0030_b"))
        code, rep = self.listed(self.flagged(), self.plain(other))
        self.assertEqual(code, 1)

    def test_the_flagged_name_outside_a_voice_file_fails(self):
        """the same bytes (binary, then the name) in a file that is no voice archive"""
        for rel in ("Sound/Resource/USen_EventFlowMsg-_Dm_KeeperSilverGate_0020.bars.zs",
                    "Voice/Resource/Pack.sarc.zs/Inner.bars.zs"):   # (a pack's member: no voice file itself)
            with self.subTest(rel=rel):
                self.g.romfs.joinpath(*VOICE_REL.split("/")).unlink(missing_ok=True)
                for p in self.g.romfs.rglob("*.bars.zs"):
                    p.unlink()
                if "sarc.zs/" in rel:
                    pack, member = rel.split(".sarc.zs/")
                    self.g.put(self.g.romfs / (pack + ".sarc.zs"), zstandard.ZstdCompressor().compress(
                        sarc([(member, zstandard.ZstdCompressor().compress(voice_archive(VOICE_NAME)))])))
                else:
                    self.put_game(rel, voice_archive(VOICE_NAME))
                code, rep = self.listed(self.flagged())
                self.assertEqual(code, 1)
                self.assertEqual(rep["names_allowed"], {})

    def test_the_flagged_name_outside_a_voice_name_fails(self):
        """in a voice archive, but in binary data or in a string of another shape: not a voice file name"""
        for body in (b"Dm_KeeperSilverGate_0020_Text_012_b",                 # (no `<region><lang>_EventFlowMsg-_` head)
                     b"USen_EventFlowMsg-_Dm_KeeperSilverGate_0020",          # (no `--` line part)
                     VOICE_NAME + b"\x81"):                                    # (not ended by a NUL)
            with self.subTest(body=body):
                self.put_game(VOICE_REL, voice_archive(body))
                code, rep = self.listed(self.flagged())
                self.assertEqual(code, 1)
                self.assertEqual(rep["names_allowed"], {})
        g = b"XXXX" + rnd(70, 200) + b"\x0b\xa8/" + VOICE_NAME + b"\0"        # (no BARS head)
        self.assertFalse(S.in_voice_file_name(VOICE_REL, g, g.index(b"Dm_Keeper"), 23))

    def test_a_bad_also_in_is_a_problem(self):
        for tail in ("also-in: everywhere", "also-in:", "also-in: voice-filenames voice-filenames",
                     "also-in: voice-filenames also-in: voice-filenames", "also-in: *"):
            line = "%s @ %s %s  # the keeper's scene seen" % (VFLAG.decode(), FLOW_REL, tail)
            with self.subTest(line=line):
                code, rep = self.listed(line)
                self.assertEqual(code, 1)
                self.assertEqual(len(rep["problems"]), 1, rep["problems"])
        line = "%s @ also-in: voice-filenames %s  # before the path" % (VFLAG.decode(), FLOW_REL)
        code, rep = self.listed(line)
        self.assertEqual(len(rep["problems"]), 1, rep["problems"])

    def test_the_reviewed_list_as_committed(self):
        """tools/patch_names.txt: the opening's 9th name (owner 12-20 ~08:35) is listed for its flow, and the one name
        with an also-in flag is HavePlayedEvent.Dm_DeathMtTrail_0025 (owner 12-20 ~09:20 voice, ~10:40 sound), for voice
        file names and sound archives' track names only"""
        scoped, bad = S.read_patch_names([str(Path(__file__).resolve().parent / "patch_names.txt")])
        self.assertEqual(bad, [])
        boot = "Event/EventFlow/DefaultBootEvent.bfevfl.zs"
        self.assertIn(b"Get_StoneOfFire_IsCompleted_Exp", scoped[boot])
        self.assertEqual(len(scoped[boot]), 8)
        flagged = {(rel, n, kinds) for rel, v in scoped.items() for n, kinds in v.items() if kinds}
        self.assertEqual(flagged, {(boot, b"HavePlayedEvent.Dm_DeathMtTrail_0025",
                                    frozenset({"voice-filenames", "sound-filenames"}))})


SOUND_NAME = b"SE_Npc_Keeper_Adult_Dm_KeeperSilverGate_0040_00"
SOUND_REL = "Sound/Resource/Npc_Keeper.bars.zs"


def sound_archive(name, point=True, pre=b"\xc1A"):
    """a made-up sound archive's decoded bytes, as the game's are laid out: BARS, its entry count (1) at 12, one hash,
    one (AMTA offset, BWAV offset) pair; the AMTA chunk (its size at +8) points to its track name with the u32 at +0x24
    (relative to that field); the name follows binary bytes ending in `pre` (`A`: an identifier byte, so no string
    of its own to game_bounded). point=False: the table points to another track name before it in the chunk, so this
    name-shaped string is one the table does not name"""
    a = 64
    head = b"BARS" + struct.pack("<I", 0) + b"\xff\xfe\x02\x01" + struct.pack("<I", 1) + rnd(72, 4) + struct.pack("<II", a, 0)
    head += rnd(73, a - len(head))
    tail = b"SE_Other\0" + rnd(75, 31) + pre + name + b"\0\0\0\0"
    at = a + 0x28 + 40 + len(pre)
    rel = at - (a + 0x24) if point else 4   # (4: the chunk's tail, `SE_Other`)
    amta = (b"AMTA\xff\xfe\x00\x05" + struct.pack("<I", 0x28 + len(tail)) + rnd(74, 0x24 - 12) + struct.pack("<I", rel)
            + tail)
    return head + amta + b"BWAV" + rnd(76, 200)


class SoundNameTests(unittest.TestCase):
    """owner 12-20 ~10:40: the one flagged name may also match inside a sound archive's track name (`also-in:
    sound-filenames`: the name an AMTA entry of a decoded `Sound/Resource/*.bars.zs` BARS file's own table points
    to); a name without that flag, and every other place, keep the game-string condition"""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.g = Game(Path(tmp.name))
        self.put_game(SOUND_REL, sound_archive(SOUND_NAME))
        self.ship_struct(rnd(62, 40) + S.pascal(VFLAG) + rnd(63, 40))

    put_game = VoiceNameTests.put_game
    ship_struct = VoiceNameTests.ship_struct
    listed = VoiceNameTests.listed

    def line(self, kinds, name=VFLAG):
        return "%s @ %s%s  # the keeper's scene seen" % (name.decode(), FLOW_REL, " also-in: " + kinds if kinds else "")

    def test_the_game_holds_the_piece_only_inside_the_track_name(self):
        """the setup is the case: the game's bytes are not a string of their own there, and the table names them"""
        g = sound_archive(SOUND_NAME)
        at = g.index(b"Dm_KeeperSilverGate_00")
        self.assertFalse(S.game_bounded(g, at, 22))
        self.assertEqual([g[s:e] for s, e in S.sound_track_names(g)], [SOUND_NAME])
        self.assertTrue(S.in_sound_file_name(SOUND_REL, g, at, 22))
        self.assertFalse(S.in_voice_file_name(SOUND_REL, g, at, 22))

    def test_the_flagged_name_passes_inside_a_sound_track_name(self):
        for kinds in ("sound-filenames", "voice-filenames sound-filenames", "sound-filenames voice-filenames"):
            with self.subTest(kinds=kinds):
                code, rep = self.listed(self.line(kinds))
                self.assertEqual(code, 0, (rep["byte_runs"], rep["problems"]))
                self.assertEqual(set(rep["names_allowed"]), {"patch allow-list"})
                self.assertEqual(rep["names_also_in"], {FLOW_REL: {VFLAG.decode(): sorted(kinds.split())}})

    def test_an_unflagged_name_in_the_same_place_fails(self):
        code, rep = self.listed(self.line(""))
        self.assertEqual(code, 1)
        self.assertEqual(rep["names_allowed"], {})

    def test_the_voice_flag_alone_is_no_help_in_a_sound_archive(self):
        code, rep = self.listed(self.line("voice-filenames"))
        self.assertEqual(code, 1)
        self.assertEqual(rep["names_allowed"], {})

    def test_the_sound_flag_alone_is_no_help_in_a_voice_archive(self):
        self.g.romfs.joinpath(*SOUND_REL.split("/")).unlink()
        self.put_game(VOICE_REL, voice_archive(VOICE_NAME))
        code, rep = self.listed(self.line("sound-filenames"))
        self.assertEqual(code, 1)
        self.assertEqual(rep["names_allowed"], {})

    def test_the_flag_on_another_name_is_no_help(self):
        other = b"HavePlayedEvent.Dm_KeeperSilverGate_0030"
        self.ship_struct(rnd(62, 40) + S.pascal(VFLAG) + rnd(64, 40) + S.pascal(other) + rnd(63, 40))
        self.put_game(SOUND_REL, sound_archive(b"SE_Npc_Keeper_Adult_Dm_KeeperSilverGate_0030_00"))
        code, rep = self.listed(self.line("voice-filenames sound-filenames"), self.line("", other))
        self.assertEqual(code, 1)

    def test_the_flagged_name_outside_a_sound_track_name_fails(self):
        """the same bytes where the archive's own table does not name them, with no BARS head, in a file that is no
        sound archive (another folder, a pack's member)"""
        flagged = self.line("voice-filenames sound-filenames")
        cases = [(SOUND_REL, sound_archive(SOUND_NAME, point=False)),
                 (SOUND_REL, b"XXXX" + sound_archive(SOUND_NAME)[4:]),
                 ("Voice/Resource/Npc_Keeper.bars.zs", sound_archive(SOUND_NAME)),
                 ("Sound/Other/Npc_Keeper.bars.zs", sound_archive(SOUND_NAME)),
                 ("Sound/Resource/Pack.sarc.zs/Npc_Keeper.bars.zs", sound_archive(SOUND_NAME))]
        for rel, data in cases:
            with self.subTest(rel=rel, head=data[:4]):
                for p in self.g.romfs.rglob("*.zs"):
                    if "EventFlow" not in str(p):
                        p.unlink()
                if "sarc.zs/" in rel:
                    pack, member = rel.split(".sarc.zs/")
                    self.g.put(self.g.romfs / (pack + ".sarc.zs"), zstandard.ZstdCompressor().compress(
                        sarc([(member, zstandard.ZstdCompressor().compress(data))])))
                else:
                    self.put_game(rel, data)
                code, rep = self.listed(flagged)
                self.assertEqual(code, 1)
                self.assertEqual(rep["names_allowed"], {})
        g = sound_archive(SOUND_NAME, point=False)
        self.assertEqual([g[s:e] for s, e in S.sound_track_names(g)], [b"SE_Other"])
        self.assertFalse(S.in_sound_file_name(SOUND_REL, g, g.index(b"Dm_Keeper"), 22))
        self.assertEqual(S.sound_track_names(b"BARS" + struct.pack("<I", 0) + b"\0\0\0\0" + struct.pack("<I", 10 ** 6)), [])

    def test_a_bad_also_in_is_a_problem(self):
        for tail in ("also-in: sound-filenames sound-filenames", "also-in: sound-filenames everywhere",
                     "also-in: sound-filenames also-in: voice-filenames", "also-in: sound-*"):
            line = "%s @ %s %s  # the keeper's scene seen" % (VFLAG.decode(), FLOW_REL, tail)
            with self.subTest(line=line):
                code, rep = self.listed(line)
                self.assertEqual(code, 1)
                self.assertEqual(len(rep["problems"]), 1, rep["problems"])



MOVED_REL = "Actor/Moved.bin"


class MovedRangeTests(unittest.TestCase):
    """owner 12-20, moved ranges: a patch may say "copy the player's own bytes X..Y to Z" (the ledger's named moved range) and store none
    of them; any other moved or copied game data still fails"""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.g = Game(Path(tmp.name))
        import strict_patch as SP
        self.SP = SP
        self.o = rnd(70, 4000)
        self.g.put(self.g.romfs / MOVED_REL, self.o)
        self.ours = rnd(71, 24)
        # our 24 bytes put in at 1000: the game's bytes from 1000 on move down by 24
        self.r = self.o[:1000] + self.ours + self.o[1000:]
        self.field = {"name": "ours", "offset": 1000, "size": 24, "why": "our bytes"}
        self.moved = {"name": "rest", "offset": 1024, "size": 3000, "from": 1000, "why": "the game's, moved by 24"}

    def ship(self, patch, ledger):
        self.g.put(self.g.ship / ("romfs/" + MOVED_REL + ".lspatch"), patch)
        self.g.put(self.g.ledgers / (MOVED_REL + ".ledger.json"), json.dumps(ledger).encode())
        code, rep = self.g.run()
        s = rep["patches"]["small"]
        return code, (s["failing"][0] if s["failing"] else None), rep

    def test_a_declared_range_passes_and_stores_none_of_it(self):
        patch, ledger, wrep = self.SP.write(self.o, self.r, MOVED_REL, [self.field], [], moved=[self.moved])
        self.assertEqual(ledger["moved"], [self.moved])
        self.assertLessEqual(wrep["stored"], 24)
        self.assertEqual(self.SP.apply(self.o, patch), self.r)
        code, failing, rep = self.ship(patch, ledger)
        self.assertEqual(code, 0, failing)
        self.assertEqual(rep["byte_runs"], [])

    def test_an_undeclared_copy_fails(self):
        patch, ledger, _ = self.SP.write(self.o, self.r, MOVED_REL, [self.field], [], moved=[self.moved])
        del ledger["moved"]
        code, failing, _ = self.ship(patch, ledger)
        self.assertEqual(code, 1)
        self.assertIn("prefix", failing["rules"])
        with self.assertRaisesRegex(self.SP.Refused, "differ outside a named field"):
            self.SP.write(self.o, self.r, MOVED_REL, [self.field], [])

    def test_other_game_bytes_moved_beside_a_declared_range_fail(self):
        """the declared range covers part of what moved: the rest is game data moved undeclared"""
        part = dict(self.moved, size=2000, name="part")
        patch, ledger, _ = self.SP.write(self.o, self.r, MOVED_REL, [self.field], [], moved=[self.moved])
        ledger["moved"] = [part]
        code, failing, _ = self.ship(patch, ledger)
        self.assertEqual(code, 1)
        self.assertIn("prefix", failing["rules"])
        with self.assertRaisesRegex(self.SP.Refused, "outside a named field|no appended structure"):
            self.SP.write(self.o, self.r, MOVED_REL, [self.field], [], moved=[part])

    def test_a_range_that_would_embed_bytes_fails(self):
        """the same result and ledger, but a patch that stores the moved bytes instead of copying them"""
        _, ledger, _ = self.SP.write(self.o, self.r, MOVED_REL, [self.field], [], moved=[self.moved])
        patch = self.SP.encode(self.o, self.r, [(0, 1000, 0), (3024, 0, None)])
        self.assertEqual(self.SP.apply(self.o, patch), self.r)
        code, failing, rep = self.ship(patch, ledger)
        self.assertEqual(code, 1)
        self.assertIn("ledger", failing["rules"])
        self.assertIn("inside moved ranges, which store none", failing["why"]["ledger"])
        self.assertIn("budget", failing["rules"])
        self.assertTrue(rep["byte_runs"])   # (and the whole-game scan finds the stored game bytes)

    def test_a_range_whose_bytes_are_not_the_originals_fails(self):
        r = bytearray(self.r)
        r[2000] ^= 0xFF
        r = bytes(r)
        with self.assertRaisesRegex(self.SP.Refused, "is not the original's bytes"):
            self.SP.write(self.o, r, MOVED_REL, [self.field], [], moved=[self.moved])
        patch, ledger, _ = self.SP.write(self.o, self.r, MOVED_REL, [self.field], [], moved=[self.moved])
        ledger["moved"][0]["from"] = 1001
        code, failing, _ = self.ship(patch, ledger)
        self.assertEqual(code, 1)
        self.assertIn("does not hold the original's bytes from 1001", failing["why"]["prefix"])

    def test_a_range_must_move_and_lie_inside_both_files(self):
        for bad in (dict(self.moved, offset=1000, size=24, **{"from": 1000}), dict(self.moved, size=3001),
                    dict(self.moved, **{"from": 1990})):
            with self.subTest(bad=bad):
                with self.assertRaises(self.SP.Refused):
                    self.SP.write(self.o, self.r, MOVED_REL, [self.field], [], moved=[bad])

    def test_a_moved_range_in_the_ledger_schema(self):
        _, ledger, _ = self.SP.write(self.o, self.r, MOVED_REL, [self.field], [], moved=[self.moved])
        sha = hashlib.sha256(self.o).hexdigest()
        self.assertEqual(S.ledger_problems(ledger, MOVED_REL, len(self.o), sha), [])
        for spoil in ({"from": -1}, {"from": None}, {"max_stored": 5}, {"name": ""}):
            led = json.loads(json.dumps(ledger))
            led["moved"][0].update(spoil)
            with self.subTest(spoil=spoil):
                self.assertTrue(S.ledger_problems(led, MOVED_REL, len(self.o), sha))
        led = json.loads(json.dumps(ledger))
        led["moved"] = "all of it"
        self.assertTrue(S.ledger_problems(led, MOVED_REL, len(self.o), sha))


class TextScanTests(unittest.TestCase):
    """review claude-prep-scanner 1 and 3: an invented 11-word sentence, thresholds 8 (fail) and 5 (review)"""
    game = [" ".join(INVENTED)]

    def fails(self, texts):
        return S.text_scan(texts, self.game, 8, 5)[0]   # [(game string, game word, length, shipped word, file)]

    def test_partial_overlap_does_not_hide_an_eight_word_run(self):
        texts = [("short", " ".join(INVENTED[:5])), ("long", " ".join(INVENTED[3:]))]
        self.assertEqual(self.fails(texts), [(0, 3, 8, 0, 1)])

    def test_the_failing_file_is_the_one_that_matches(self):
        texts = [("short", " ".join(INVENTED[:5])), ("long", "ours " + " ".join(INVENTED))]
        self.assertEqual(self.fails(texts), [(0, 0, 11, 1, 1)])

    def test_every_offending_file_is_listed(self):
        texts = [("a", " ".join(INVENTED[:9])), ("b", "x " + " ".join(INVENTED[2:])), ("c", " ".join(INVENTED[:4]))]
        self.assertEqual(sorted(self.fails(texts)), [(0, 0, 9, 0, 0), (0, 2, 9, 1, 1)])

    def test_two_runs_in_one_file(self):
        texts = [("a", " ".join(INVENTED[:8]) + " . stop here . " + " ".join(INVENTED[:8]))]
        self.assertEqual(self.fails(texts), [(0, 0, 8, 0, 0), (0, 0, 8, 10, 0)])

    def test_pieces_from_two_files_are_not_one_run(self):
        texts = [("a", " ".join(INVENTED[:6])), ("b", " ".join(INVENTED[5:]))]
        fail, info, _ = S.text_scan(texts, self.game, 8, 5)
        self.assertEqual(fail, [])
        self.assertTrue(info)

    def test_escaped_literals_are_decoded_one_by_one(self):
        esc = " ".join(INVENTED).replace(" ", "\\u0020")
        broken = json.dumps({"abc": " ".join(INVENTED)}).replace(" ", "\\u0020")   # (review35's: not valid JSON)
        for name, raw in [("demo.json", '{"a": "%s", "b": "plain"}' % esc), ("demo.ts", 'const a = "%s";' % esc),
                          ("broken.json", broken)]:
            with self.subTest(name):
                _, text, _, _, pieces = S.streams_of(name, raw.encode(), {})
                self.assertEqual(self.fails([(name, text)]), [])   # (the raw source alone hides it)
                lits = [t for n, t in pieces if not n.endswith("[unescaped]")]
                self.assertIn(" ".join(INVENTED), lits)   # (the literal itself, decoded on its own)
                self.assertFalse([t for t in lits if t != " ".join(INVENTED) and "acorn" in t])
                got = self.fails([(name, text)] + pieces)
                self.assertTrue(got)
                self.assertTrue(all(g[:3] == (0, 0, 11) and g[4] >= 1 for g in got), got)

    def _sentence_found(self, name, raw):
        _, text, _, _, pieces = S.streams_of(name, raw.encode(), {})
        self.assertEqual(self.fails([(name, text)]), [])   # (the raw source alone hides it)
        got = self.fails([(name, text)] + pieces)
        self.assertTrue(any(g[:3] == (0, 0, 11) for g in got), (raw, [t for _, t in pieces]))

    def test_quote_in_a_comment_or_regex_does_not_hide_a_literal(self):
        """review claude-prep-scanner round 2, 1: a quote before the string desynced the literal reader"""
        esc = " ".join(INVENTED).replace(" ", "\\u0020")
        for label, raw in [("block comment", '/* " */ const a="%s";' % esc),
                           ("line comment", "// don't\nconst a = '%s';" % esc),
                           ("regex", 'const q=/"/; const a="%s";' % esc),
                           ("regex, single", "const q=/'/; const a='%s';" % esc),
                           ("backtick in comment", '// `\nconst a = "%s"; // `' % esc)]:
            with self.subTest(label):
                self._sentence_found("demo.ts", raw)

    def test_escaped_text_in_a_comment_or_regex_is_word_scanned(self):
        esc = " ".join(INVENTED).replace(" ", "\\u0020")
        for label, raw in [("line comment", "// %s\nconst a = 1;" % esc),
                           ("block comment", "/* %s */ const a = 1;" % esc),
                           ("regex", "const q = /%s/;" % esc)]:
            with self.subTest(label):
                self._sentence_found("demo.ts", raw)

    def test_duplicate_json_key_keeps_every_value(self):
        """review claude-prep-scanner round 2, 2: a later value hid an earlier one when the JSON was loaded"""
        esc = " ".join(INVENTED).replace(" ", "\\u0020")
        raw = '{"key": "%s", "key": "other"}' % esc
        self._sentence_found("demo.json", raw)
        st, _, _, _, _ = S.streams_of("demo.json", raw.encode(), {})
        joined = dict(st)["demo.json [json strings]"].decode()
        self.assertIn(" ".join(INVENTED), joined)


class PartsTests(unittest.TestCase):
    def test_msbt_tags_removed(self):
        self.assertEqual(S.msbt_strings(msbt_utf16(["one two three four"])), ["one two  three four"])

    def test_sarc_round_trip(self):
        self.assertEqual(S.sarc_members(sarc([("a/b.bin", b"12345"), ("c", b"xyz")])), [("a/b.bin", b"12345"), ("c", b"xyz")])

    def test_kinds(self):
        self.assertEqual(S.kind_of(b"\0" * 16), "low-diversity")
        self.assertEqual(S.kind_of(b"Npc_Kokiri_Boy_01"), "name")
        self.assertEqual(S.kind_of("a keeper".encode("utf-16-le")), "utf16-text")
        self.assertEqual(S.kind_of(b"a gate, a keeper"), "text")

    def test_a_library_scan_without_names_finds_name_runs(self):
        """scan_game_file used without the names (strict_patch's whole-game check): a name run is a match"""
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, "Names.bin").write_bytes(rnd(43, 100) + b"\0" + NAME + b"\0" + rnd(44, 100))
            sh = S.Shipped([("x.lspatch [stored]", JUNK_L + NAME + JUNK_R)])
            S._init(sh.blob, sh.starts, sh.ends, None, 16, 12, frozenset())
            r = S.scan_game_file((tmp, "Names.bin"))
        self.assertEqual([(m[2], m[4], m[5]) for m in r["matches"]], [(len(NAME), len(JUNK_L), "name")])
        self.assertEqual(r["names"], [])

    def test_every_run_of_12_holds_a_sampled_word(self):
        """the scan reads 8-byte words at every 4th offset: a run of 12 or more always holds one whole"""
        for start in range(64):
            self.assertTrue(any(w % 4 == 0 and start <= w and w + 8 <= start + 12 for w in range(start, start + 12)))


PROSE = b"made up words that sit between two spaces here"   # (English in a game file's bytes, not a message)


class ProseTests(unittest.TestCase):
    """--prose-policy review (opt-in): English in a hand-written doc or comment goes to review when the
    word pass read the whole game and found nothing in that file; everything else fails as before"""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.g = Game(Path(tmp.name))
        self.listed = []
        self.g.put(self.g.romfs / "Actor/Notes.bin", rnd(50, 200) + b"\0" + PROSE + b"\0" + rnd(51, 200))

    def ship(self, rel, data, listed=True):
        self.g.put(self.g.ship / rel, data)
        if listed:
            self.listed.append(rel)

    def review(self, *extra):
        hw = self.g.root / "handwritten.txt"
        hw.write_text("# tracked in git\n" + "".join(r + "\n" for r in self.listed), encoding="utf-8")
        return self.g.run("--prose-policy", "review", "--handwritten", str(hw), *extra)

    def failing(self, rep):
        return [(f["shipped"], f["kinds"]) for f in rep["byte_runs"]]

    def test_doc_prose_goes_to_review_with_the_mode_and_fails_without(self):
        self.ship("docs/GUIDE.md", b"# Guide\n\nSome intro, then " + PROSE + b", and more.\n")
        code, rep = self.g.run()
        self.assertEqual(code, 1)
        self.assertEqual(self.failing(rep), [("docs/GUIDE.md", {"text": 1})])
        self.assertEqual(rep["prose_policy"], "strict")
        self.assertNotIn("prose_review", rep)
        code, rep = self.review()
        self.assertEqual(code, 0, rep["byte_runs"])
        self.assertEqual(rep["prose_review"], {"runs": 1, "word_pass_whole": True, "files": {"docs/GUIDE.md": 1}})
        self.assertEqual(rep["prose_files"]["eligible"], 1)

    def test_comment_in_code_goes_to_review_but_a_string_literal_fails(self):
        self.ship("src/a.ts", b"// " + PROSE + b"\nexport const a = 1;\n")
        code, rep = self.review()
        self.assertEqual(code, 0, rep["byte_runs"])
        self.assertEqual(rep["prose_review"]["files"], {"src/a.ts": 1})
        self.ship("src/b.ts", b"export const b = '" + PROSE + b"';\n")   # (one place in a literal fails the run)
        code, rep = self.review()
        self.assertEqual(code, 1)
        self.assertEqual((rep["byte_runs_total"], rep["prose_review"]["runs"]), (1, 0))
        (self.g.ship / "src/a.ts").unlink()
        code, rep = self.review()
        self.assertEqual(self.failing(rep), [("src/b.ts", {"text": 1})])

    def test_python_docstring_counts_as_a_string(self):
        self.ship("tools/c.py", b'def c():\n    """\n    ' + PROSE + b'\n    """\n')
        code, rep = self.review()
        self.assertEqual(code, 1)
        self.assertEqual(self.failing(rep), [("tools/c.py", {"text": 1})])

    def test_shipped_text_in_ts_and_tsx_stays_failing(self):
        """(A review of 6a59977): a string continued over CRLF, a CRLF file's string, a template, and a
        TSX text node are all text the code may show: each keeps failing; only a comment goes to review"""
        for rel, data in (("src/crlf.ts", b'export const a = "start \\\r\n' + PROSE + b'";\r\n'),
                          ("src/crlf2.ts", b"// a comment\r\nexport const a = '" + PROSE + b"';\r\n"),
                          ("src/tmpl.ts", b"export const a = `x ${1 + `y`} \n" + PROSE + b"`;\n"),
                          ("src/node.tsx", b"export const A = () => <p>\n  " + PROSE + b"\n</p>;\n"),
                          ("src/node2.tsx", b"// see\nexport const A = () => <p>" + PROSE + b"</p>;\n"),
                          ("src/re.ts", b"const r = /\\/\\//; const s = '" + PROSE + b"';\n"),
                          ("src/page.html", b"<p>" + PROSE + b"</p>\n")):
            with self.subTest(rel):
                self.setUp()
                self.ship(rel, data)
                code, rep = self.review()
                self.assertEqual(code, 1, rep.get("prose_review"))
                self.assertEqual(self.failing(rep), [(rel, {"text": 1})])
                self.assertEqual(rep["prose_review"]["runs"], 0)

    def test_comments_in_crlf_ts_and_python_go_to_review(self):
        for rel, data in (("src/c.ts", b"export const a = 1;\r\n// " + PROSE + b"\r\nexport const b = 'x';\r\n"),
                          ("src/d.ts", b"/* " + PROSE + b" */\r\nexport const b = \"x\";\r\n"),
                          ("tools/e.py", b"x = '''a'''  # " + PROSE + b"\r\ny = 1\r\n")):
            with self.subTest(rel):
                self.setUp()
                self.ship(rel, data)
                code, rep = self.review()
                self.assertEqual(code, 0, rep["byte_runs"])
                self.assertEqual(rep["prose_review"]["files"], {rel: 1})

    def test_triple_quotes_scan_in_linear_time_and_an_unpaired_one_fails_closed(self):
        """A TS comment holding an unpaired \"\"\" before blank lines took exponential time (a two-way
        regex alternative per newline); a large file with many triple quotes now scans in under 2 s (in a child
        process, so a slow scanner fails the test rather than hanging it)"""
        import subprocess
        code = (
            "import sys, time; sys.path.insert(0, sys.argv[1]); import scan_shipped as S\n"
            "ts = (b'// \"\"\"' + b'\\n' * 36 + b'export const a = 1;\\n') * 2001\n"
            "py = (b'x = \"\"\"a\"\"\"\\ny = \\'\\'\\'b\\'\\'\\'  # c\\n' * 20000) + b'z = \"\"\"' + b'\\n' * 5000\n"
            "t = time.monotonic(); S.string_spans('a.ts', ts); S.string_spans('b.py', py)\n"
            "print(time.monotonic() - t)\n")
        try:
            out = subprocess.run([sys.executable, "-I", "-B", "-c", code, str(Path(S.__file__).parent)],
                                 capture_output=True, text=True, timeout=20, check=True).stdout
        except subprocess.TimeoutExpired:
            self.fail("string_spans took over 20 s on triple quotes")
        self.assertLess(float(out), 2.0)
        py = b'x = """a"""  # c\nz = """\n\n# ' + PROSE + b"\n"
        spans = S.string_spans("b.py", py)   # (the unpaired """ runs to the end: protected, so its text fails)
        self.assertEqual(spans[-1][1], len(py))
        self.assertTrue(S._touches(spans, len(py) - len(PROSE) - 1, len(py) - 1))
        self.assertFalse(S._touches(spans, py.index(b"# c"), py.index(b"# c") + 3))

    def test_same_prose_in_data_generated_or_unlisted_files_fails(self):
        for rel, data, listed in (("data/notes.md", PROSE + b"\n", True),
                                  ("docs/gen.md", b"<!-- generated by make_docs.py -->\n" + PROSE + b"\n", True),
                                  ("docs/other.md", PROSE + b"\n", False)):
            with self.subTest(rel):
                self.setUp()
                self.ship(rel, data, listed)
                code, rep = self.review()
                self.assertEqual(code, 1)
                self.assertEqual(self.failing(rep), [(rel, {"text": 1})])
                self.assertEqual(rep["prose_review"]["runs"], 0)

    def test_a_doc_and_a_data_file_holding_the_same_prose_both_fail(self):
        self.ship("docs/GUIDE.md", PROSE + b"\n")
        self.ship("data/notes.md", PROSE + b"\n")
        code, rep = self.review()
        self.assertEqual(code, 1)
        self.assertEqual(rep["prose_review"]["runs"], 0)
        self.assertEqual(rep["byte_runs_total"], 1)

    def test_binary_bytes_in_a_listed_doc_fail(self):
        self.ship("docs/raw.md", b"see: " + self.g.blob[3000:3040].hex().encode() + b"\n")   # (as UTF-8: no copy)
        self.ship("docs/blob.md", self.g.blob[3000:3040])
        code, rep = self.review()
        self.assertEqual(code, 1)
        self.assertEqual([f["shipped"] for f in rep["byte_runs"]], ["docs/blob.md"])
        self.assertEqual(rep["byte_runs"][0]["kinds"], {"binary": 1})

    def test_an_eight_word_game_sentence_in_the_doc_keeps_its_prose_failing(self):
        line = " ".join(PHRASE_WORDS[1:10]).encode()   # (9 words of the game's message)
        self.ship("docs/GUIDE.md", PROSE + b"\n\n" + line + b"\n")
        code, rep = self.review()
        self.assertEqual(code, 1)
        self.assertEqual([r["shipped"] for r in rep["text"]["runs_failing"]], ["docs/GUIDE.md"])
        self.assertEqual(self.failing(rep), [("docs/GUIDE.md", {"text": 1})])
        self.assertEqual(rep["prose_review"]["runs"], 0)

    def test_skipped_coverage_keeps_prose_failing(self):
        self.ship("docs/GUIDE.md", PROSE + b"\n")
        for extra in (("--no-text",), ("--limit", "50")):
            with self.subTest(extra):
                code, rep = self.review(*extra)
                self.assertEqual(code, 1)
                self.assertEqual(self.failing(rep), [("docs/GUIDE.md", {"text": 1})])
                self.assertFalse(rep["prose_review"]["word_pass_whole"])
        (self.g.romfs / "Mals/USen.Product.100.sarc.zs").write_bytes(b"broken")
        code, rep = self.review()
        self.assertEqual(code, 1)
        self.assertEqual(self.failing(rep), [("docs/GUIDE.md", {"text": 1})])

    def test_review_needs_a_handwritten_list(self):
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as e:
            S.main(["--shipped", str(self.g.ship), "--romfs", str(self.g.romfs), "--prose-policy", "review"])
        self.assertEqual(e.exception.code, 2)


class CoverageGuards(unittest.TestCase):
    def test_whole_token_limit(self):
        self.assertTrue(S.game_bounded(b"x"*255, 0, 255))
        self.assertFalse(S.game_bounded(b"x"*256, 0, 256))
        self.assertIsNone(S._token(b"x"*65, 0, 65, 0, 65, 64))

    def test_inaccessible_subtree_aborts(self):
        with tempfile.TemporaryDirectory() as tmp:
            blocked = Path(tmp, "blocked")
            blocked.mkdir()
            (blocked/"hit.bin").write_bytes(b"x"*20)
            Path(tmp, "visible.bin").touch()
            self.assertEqual(S.game_files(tmp), ["visible.bin", "blocked/hit.bin"])
            scan = os.scandir

            def denied(path):
                if Path(path) == blocked:
                    raise PermissionError("unreadable subtree")
                return scan(path)

            with patch.object(os, "scandir", denied), self.assertRaisesRegex(OSError, "unreadable subtree"):
                S.game_files(tmp)


if __name__ == "__main__":
    unittest.main()
