"""make_fixes' patches through the strict writer (strict_wire.py), game-free: every data byte made up here.

    python -I -B mod/tools/test_strict_wire.py -v
"""
import contextlib
import io
import json
import os
import random
import struct
import sys
import tempfile
import unittest
import unittest.mock
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import lspatch
import make_fixes
import scan_shipped as S
import strict_patch as SP
import strict_wire as W
import test_strict_patch as T

SMALL = "Logic/Test.logic.module.ainb"
FLOW = "Event/EventFlow/Test.bfevfl.zs"


def rnd(seed, n):
    return random.Random(seed).randbytes(n)


def edit(o, seed, spots=6, width=3):
    """o with a few short runs changed in place (a fix that edits the game's file)"""
    r = random.Random(seed)
    b = bytearray(o)
    for _ in range(spots):
        at = r.randrange(64, len(o) - 64)
        b[at:at + width] = bytes((x ^ 0x5A) for x in b[at:at + width])
    return bytes(b)


class Romfs:
    """a made-up game: the files the patches are made of, and others the stored bytes must not be found in"""

    def __init__(self, test):
        tmp = tempfile.TemporaryDirectory()
        test.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "romfs"
        self.put("Model/Thing.bfres", rnd(70, 3000))
        self.put("Event/EventFlow/Other.bfevfl", rnd(72, 4000))

    def put(self, rel, data):
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)


class PlanTests(unittest.TestCase):
    def test_an_in_place_edit_names_every_changed_byte(self):
        o = rnd(1, 5000)
        r = edit(o, 2)
        changed, appended = W.plan(SMALL, o, r, ["fix_a"])
        self.assertEqual(appended, [])
        covered = {i for c in changed for i in range(c["offset"], c["offset"] + c["size"])}
        self.assertTrue({i for i in range(len(o)) if o[i] != r[i]} <= covered)
        self.assertTrue(all(c["name"].startswith("fix_a.field@0x") for c in changed))

    def test_bytes_added_past_the_file_are_one_structure(self):
        o = rnd(3, 3000)
        r = edit(o, 4, spots=2) + rnd(5, 34)
        _, appended = W.plan(SMALL, o, r, ["b", "a"])
        self.assertEqual([(a["name"], a["offset"], a["size"]) for a in appended], [("a+b.appended", 3000, 34)])

    def test_rewrites_are_not_strict(self):
        o = rnd(6, 4000)
        with self.assertRaisesRegex(W.NotStrict, "shorter"):
            W.plan(SMALL, o, o[:-8], ["x"])
        with self.assertRaisesRegex(W.NotStrict, "written anew"):
            W.plan(SMALL, o, o[:1000] + rnd(7, 3000), ["x"])   # (a structure moved: every byte after it differs)

    def test_a_flow_re_serialized_whole_is_not_strict(self):
        o, _ = T.flow(60)
        r = bytearray(o) + rnd(8, 64)
        t0 = struct.unpack_from("<I", o, 0x18)[0]
        r[t0:t0 + 4] = b"XXXX"   # (its table written over: the evfl library's re-serialization does this)
        with self.assertRaisesRegex(W.NotStrict, "re-serialized whole"):
            W.plan(FLOW, o, bytes(r), ["x"])

    def test_no_whole_flow_append(self):
        """the fallback (evfl_rebase_append: the whole rewritten flow appended again) is refused, never wired"""
        o, _ = T.flow(60)
        rw, rp = T.flow(60)
        rw = bytearray(rw[:0x48 + 3000])
        rw[2000:2010] = b"OURCHANGE!"
        t = T.relt_of(len(rw), rp)
        struct.pack_into("<I", rw, 0x18, len(rw))
        struct.pack_into("<I", rw, 0x1C, len(rw) + len(t))
        n, _, ap = SP.evfl_rebase_append(o, bytes(rw + t))
        self.assertTrue(W.whole_structures({"appended": ap}, len(o)))
        with self.assertRaisesRegex(W.NotStrict, "as big as a whole file"):
            W.plan(FLOW, o, n, ["x"])
        for f in ("strict_wire.py", "make_fixes.py"):
            self.assertNotIn("evfl_rebase_append(", (HERE / f).read_text(encoding="utf-8").replace(
                "evfl_rebase_append is not used", ""), f)


class WriteAllTests(unittest.TestCase):
    def setUp(self):
        self.g = Romfs(self)
        self.flow_o, _ = T.flow(60)
        fa = SP.FlowAppend(self.flow_o)
        at = fa.next_offset()
        ev = bytearray(rnd(61, 96))
        struct.pack_into("<Q", ev, 16, at + 40)
        fa.append("events", bytes(ev), "new events", pointers=[16])
        fa.set("count", 0x20, b"\x02\x00", "a count")
        self.flow_r = fa.finish()[0]
        self.small_o = rnd(11, 6000)
        self.small_r = edit(self.small_o, 12) + rnd(13, 20)
        self.same_o = rnd(14, 8000)
        self.same_r = edit(self.same_o, 15, spots=12)
        self.re_o = rnd(16, 4000)
        self.re_r = self.re_o[:500] + rnd(17, 3600)
        self.items = [(SMALL, self.small_o, self.small_r, ["grow"]), ("Pack/Same.pack.zs", self.same_o, self.same_r, ["same"]),
                      (FLOW, self.flow_o, self.flow_r, ["story"]), ("RSDB/Re.byml.zs", self.re_o, self.re_r, ["re"])]

    def run_all(self):
        with contextlib.redirect_stdout(io.StringIO()):
            return W.write_all(self.items, str(self.g.root), log=lambda m: None, workers=1)

    def test_every_strict_patch_has_a_ledger_and_makes_todays_result(self):
        strict, legacy, _ = self.run_all()
        self.assertEqual(sorted(strict), sorted([SMALL, "Pack/Same.pack.zs", FLOW]))
        self.assertEqual(sorted(legacy), ["RSDB/Re.byml.zs"])
        for rel, o, r, _ in self.items:
            if rel not in strict:
                continue
            patch, ledger, rep = strict[rel]
            self.assertEqual(SP.apply(o, patch), r, rel)   # (byte for byte: what today's writer's patch makes)
            self.assertEqual(lspatch.apply(o, patch), lspatch.apply(o, lspatch.make(o, r)), rel)
            self.assertEqual(S.ledger_problems(ledger, rel, len(o), SP.hashlib.sha256(o).hexdigest()), [])
            rules = T.rules_of(rel, patch, o, ledger)
            self.assertTrue(all(v is not False for v in rules.values()), (rel, rules))
            self.assertEqual(W.whole_structures(ledger, len(o)), [])
            self.assertLessEqual(rep["stored"], len(lspatch.parse(lspatch.make(o, r))[2]))
            self.assertEqual(rep["whole_game"]["runs"], 0)

    def test_without_the_scan_the_same_bytes_and_no_game_file_read(self):
        """the fast making: the whole-game scan judges what may ship, it makes nothing while it finds nothing"""
        scanned, legacy, flows = self.run_all()
        with unittest.mock.patch.object(SP, "game_runs", side_effect=AssertionError("the game was scanned")):
            fast = W.write_all(self.items, None, log=lambda m: None, workers=1, scan=False)
        self.assertEqual({k: v[:2] for k, v in fast[0].items()}, {k: v[:2] for k, v in scanned.items()})
        self.assertEqual(fast[1:], (legacy, flows))
        for rel, (_, _, rep) in fast[0].items():
            self.assertNotIn("whole_game", rep, rel + ": says it was scanned")

    def test_a_rewrite_keeps_todays_patch_and_says_why(self):
        _, legacy, _ = self.run_all()
        patch, why = legacy["RSDB/Re.byml.zs"]
        self.assertEqual(lspatch.apply(self.re_o, patch), self.re_r)
        self.assertIn("written anew", why)

class MakeFixesTests(unittest.TestCase):
    """make_fixes' wiring: patches and ledgers written, the Epona file an alias and a patch, never whole"""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.mod = Path(tmp.name) / "mod"
        (self.mod / "romfs").mkdir(parents=True)
        self.g = Romfs(self)
        self.enterContext(unittest.mock.patch.object(make_fixes, "MOD", str(self.mod)))
        self.o = SimpleNamespace(check_romfs=str(self.g.root), profile="")

    def test_patches_and_ledgers(self):
        o1 = rnd(21, 4000)
        r1 = edit(o1, 22)
        o2 = rnd(23, 3000)
        r2 = o2[:300] + rnd(24, 2800)
        items = [(SMALL, o1, r1, ["a"]), ("RSDB/Re.byml.zs", o2, r2, ["b"])]
        fulls = {rel: str(self.mod / "romfs" / (rel + ".lspatch")) for rel, *_ in items}
        patches = {}
        with contextlib.redirect_stdout(io.StringIO()):
            out = make_fixes.strict_patches(self.o, items, fulls, patches)
        self.assertEqual((out["patches"], out["strict"], out["legacy"]), (2, 1, ["RSDB/Re.byml.zs"]))
        for rel, o, r, _ in items:
            self.assertEqual(lspatch.apply(o, Path(fulls[rel]).read_bytes()), r)
        led = self.mod / "ledgers" / (SMALL + ".ledger.json")
        self.assertTrue(led.is_file())
        self.assertFalse((self.mod / "ledgers" / "RSDB/Re.byml.zs.ledger.json").exists())
        rep = json.loads((self.mod / "ledgers" / "strict-report.json").read_text(encoding="utf-8"))
        self.assertIn("written anew", rep["rows"]["RSDB/Re.byml.zs"]["why"])
        self.assertLessEqual(out["stored"], out["stored_today"])
        self.assertIn("ledgers/", (HERE.parent / ".gitignore").read_text(encoding="utf-8").split())

    def test_epona_is_an_alias_and_a_patch_never_whole(self):
        import epona_alias
        R = SimpleNamespace(EPONA_OWN_FLOW=epona_alias.TARGET, EPONA_SONG_FLOW=epona_alias.SOURCE)
        song = rnd(31, 5000)
        own = edit(song, 32) + rnd(33, 40)
        whole = self.mod / "romfs" / epona_alias.TARGET
        whole.parent.mkdir(parents=True, exist_ok=True)
        whole.write_bytes(b"the whole made file")
        item = make_fixes.epona_alias_item(R, {make_fixes.plain(epona_alias.SOURCE): song},
                                           {epona_alias.TARGET: own}, str(self.mod / "romfs"))
        self.assertFalse(whole.exists())
        self.assertEqual(item[:3], (epona_alias.TARGET, song, own))
        fulls = {item[0]: str(self.mod / "romfs" / (item[0] + ".lspatch"))}
        with contextlib.redirect_stdout(io.StringIO()):
            make_fixes.strict_patches(self.o, [item], fulls, {})
        made = [p.relative_to(self.mod / "romfs").as_posix() for p in (self.mod / "romfs").rglob("*") if p.is_file()]
        self.assertEqual(made, [epona_alias.TARGET + ".lspatch"])
        self.assertEqual(lspatch.apply(song, Path(fulls[item[0]]).read_bytes()), own)
        self.assertIsNone(make_fixes.epona_alias_item(R, {}, {}, str(self.mod / "romfs")))

    def test_the_whole_game_check_needs_a_romfs(self):
        with self.assertRaisesRegex(SystemExit, "--check-romfs"):
            make_fixes.check_romfs(SimpleNamespace(check_romfs="", profile=str(self.mod)))
        (self.mod / "profile.json").write_text(json.dumps({"game": str(self.g.root.parent)}), encoding="utf-8")
        self.assertEqual(make_fixes.check_romfs(SimpleNamespace(check_romfs="", profile=str(self.mod))),
                         os.path.join(str(self.g.root.parent), "romfs"))


class AliasScanTests(unittest.TestCase):
    """scan_shipped --alias: an alias's patch is checked against the file it aliases; release_build passes it"""

    def test_the_scanner_reads_the_aliased_file(self):
        import test_scan_shipped as TS
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        g = TS.Game(Path(tmp.name))
        own = "Event/EventFlow/Own.bfevfl.zs"
        os.replace(g.ship / "romfs/Event/EventFlow/Test.bfevfl.zs.lspatch", g.ship / "romfs" / (own + ".lspatch"))
        g.put_ledger(dict(g.ledger, target=own))
        os.replace(g.ledgers / "Event/EventFlow/Test.bfevfl.zs.ledger.json", g.ledgers / (own + ".ledger.json"))
        code, rep = g.run("--patches-only")
        self.assertIsNotNone(TS.patch_rules(rep))   # (no game file at Own: every rule fails)
        code, rep = g.run("--patches-only", "--alias", "%s=%s" % (own, "Event/EventFlow/Test.bfevfl.zs"))
        self.assertIsNone(TS.patch_rules(rep), rep["patches"])
        g.put(g.romfs / own, (g.romfs / "Event/EventFlow/Test.bfevfl.zs").read_bytes())   # (the game has it after all)
        code, rep = g.run("--patches-only", "--alias", "%s=%s" % (own, "Event/EventFlow/Test.bfevfl.zs"))
        self.assertEqual(code, 1)
        self.assertTrue(any("an alias may name only a file the game lacks" in p for p in rep["problems"]))

    def test_release_build_passes_the_epona_alias(self):
        import epona_alias
        import release_build
        self.assertEqual(release_build.EPONA_ALIAS, (epona_alias.TARGET, epona_alias.SOURCE))
        src = (HERE / "release_build.py").read_text(encoding="utf-8")
        self.assertIn('fixes.get("eponaAlias") is True', src)


if __name__ == "__main__":
    unittest.main()
