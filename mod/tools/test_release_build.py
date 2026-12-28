"""release_build.py on made-up repositories, a made-up prepared folder and a stand-in scanner: no game, no network.
Run python -I -B mod/tools/test_release_build.py -v"""
import contextlib
import hashlib
import io
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import textwrap
import types
import unittest
from unittest import mock
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lspatch
import release_build as RB

PY = sys.executable
WHO = ["-c", "user.name=Test", "-c", "user.email=test@" "example.invalid", "-c", "core.autocrlf=false"]

# a stand-in for scan_shipped.py: writes the report the test asks for (via SCAN_RESULT) and exits as the scanner does.
# What the test leaves out is a whole game's scan (the 12-18 counts); with SCAN_RAW set, the report is written as given.
FAKE_SCANNER = textwrap.dedent('''
    import json, os, sys
    a = sys.argv[1:]
    if os.environ.get("SCAN_ARGS"):
        open(os.environ["SCAN_ARGS"], "a").write(json.dumps(a) + chr(10))
    out = a[a.index("--json") + 1]
    rep = json.loads(os.environ.get("SCAN_RESULT") or '{"passed": true}')
    if not os.environ.get("SCAN_RAW"):
        full = {"files": 1, "problems": [], "sha_matches": [], "byte_runs": [], "patches": {}, "coverage_problems": [],
                "game_files": 186583, "game_bytes_decoded": 35200000000}
        for k, v in full.items():
            rep.setdefault(k, v)
        t = rep.setdefault("text", {})
        for k, v in {"game_message_files": 8640, "game_strings": 329762, "runs_failing": [], "runs_info": {}}.items():
            t.setdefault(k, v)
    open(out, "w").write(json.dumps(rep))
    sys.exit(0 if rep.get("passed") else 1)
''')


def run(cmd, cwd=None, **kw):
    return subprocess.run(cmd, cwd=cwd, check=True, capture_output=True, text=True, **kw).stdout.strip()


def commit_all(repo, msg="c"):
    run(["git", *WHO, "-C", repo, "add", "-A"])
    run(["git", *WHO, "-C", repo, "commit", "-q", "-m", msg])


def write(root, files):
    for p, b in files.items():
        f = Path(root, *p.split("/"))
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(b if isinstance(b, bytes) else b.encode())


@contextlib.contextmanager
def quiet():
    with contextlib.redirect_stdout(io.StringIO()) as out, contextlib.redirect_stderr(io.StringIO()):
        yield out


@contextlib.contextmanager
def fixture_env(values):
    """Restore only the fixture keys. Clearing all of os.environ loses empty Git config values on Windows."""
    before = {key: os.environ.get(key) for key in values}
    try:
        os.environ.update(values)
        yield
    finally:
        for key, old in before.items():
            if old is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = old


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="rbtest-")
        self.addCleanup(lambda: subprocess.run(["cmd", "/c", "rmdir", "/s", "/q", self.tmp] if os.name == "nt"
                                               else ["rm", "-rf", self.tmp], capture_output=True))
        self.scanner = os.path.join(self.tmp, "fake_scanner.py")
        Path(self.scanner).write_text(FAKE_SCANNER)
        for k in ("SCAN_RESULT", "SCAN_RAW", "SCAN_ARGS"):
            os.environ.pop(k, None)
            self.addCleanup(os.environ.pop, k, None)

    def cfg(self, **kw):
        c = {"source_repo": self.src, "work_root": os.path.join(self.tmp, "work"), "romfs": self.tmp,
             "scanner_cmd": [PY, self.scanner], "gitleaks": None, "longshot_min": "4.3.0", "min_nightly": 1820,
             "mod_checks": [[PY, "-c", "pass", "mod check", "--types"], [PY, "-c", "pass", "mod test"]],
             "private_patterns": [{"label": "secret name", "regex": r"\bzanzibar\b", "fail": True},
                                  {"label": "the owner", "regex": "the owner", "fail": False}]}
        c.update(kw)
        path = os.path.join(self.tmp, "config.json")
        Path(path).write_text(json.dumps(c))
        return path

    def main(self, *argv):
        with quiet() as out:
            code = RB.main(list(argv))
        self.out = out.getvalue()
        return code


class PlayerRepo(Base):
    def setUp(self):
        super().setUp()
        self.src = os.path.join(self.tmp, "src")
        os.makedirs(self.src)
        run(["git", "init", "-q", "-b", "main", self.src])
        write(self.src, {"README.md": "hello\n", "mod/src/a.ts": "export const a = 1;\n", "STATUS.md": "private\n",
                         "AGENTS.md": "notes\n", "beta/x.md": "beta\n", "tools/t.py": "print(1)\n",
                         "logic/test/bad_arrangements.json": "{}\n", "logic/test/bad_arrangements.ts": "// a judge's\n",
                         "mod/tools/test_agents_md.py": "pass\n", "mod/tools/test_pots_back.py": "pass\n", "mod/tools/test_pot_pairs.py": "pass\n",
                         "check.py": "import sys; sys.exit(0)\n"})
        commit_all(self.src)
        origin = os.path.join(self.tmp, "origin.git")
        run(["git", "init", "-q", "--bare", "-b", "main", origin])
        self.pub = os.path.join(self.tmp, "pub")
        run(["git", "clone", "-q", origin, self.pub])
        run(["git", "-C", self.pub, "config", "core.autocrlf", "false"])
        write(self.pub, {"README.md": "old\r\n"})
        commit_all(self.pub, "first")
        run(["git", "-C", self.pub, "push", "-q", "origin", "main"])
        self.head = run(["git", "-C", self.pub, "rev-parse", "HEAD"])

    def config(self, checks=None, **kw):
        return self.cfg(player_repo=self.pub, checks=checks or [{"cmd": ["python", "check.py"]}], **kw)

    def head_now(self):
        return run(["git", "-C", self.pub, "rev-parse", "HEAD"])

    def test_exclusions_applied_and_commit_made_as_claude(self):
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main"), 0, self.out)
        new = self.head_now()
        self.assertNotEqual(new, self.head)
        files = run(["git", "-C", self.pub, "ls-tree", "-r", "--name-only", "HEAD"]).split("\n")
        self.assertEqual(sorted(files), ["README.md", "check.py", "mod/src/a.ts"])
        who = run(["git", "-C", self.pub, "log", "-1", "--format=%an <%ae> | %cn <%ce>"])
        self.assertEqual(who, "Claude <noreply@" "anthropic.com> | Claude <noreply@" "anthropic.com>")
        self.assertIn(RB.CO_AUTHOR, run(["git", "-C", self.pub, "log", "-1", "--format=%B"]))
        self.assertEqual(run(["git", "-C", self.pub, "rev-parse", "HEAD~1"]), self.head)
        # CRLF as every snapshot
        raw = subprocess.run(["git", "-C", self.pub, "cat-file", "-p", "HEAD:README.md"], capture_output=True).stdout
        self.assertEqual(raw, b"hello\r\n")
        self.assertEqual(run(["git", "-C", self.pub, "status", "--porcelain"]), "")
        # main is now ahead of origin/main: a second run is refused until it is pushed
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main", "--base", "HEAD"), 2)

    def test_the_line_end_rule_for_checkouts_changes_no_snapshot(self):
        # (.gitattributes keeps the scripts LF in every checkout, for Longshot's count; git archive obeys it too)
        rule = {".gitattributes": "*.ts text eol=lf\n*.tsx text eol=lf\n"}
        write(self.src, rule)
        commit_all(self.src)
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main"), 0, self.out)
        files = run(["git", "-C", self.pub, "ls-tree", "-r", "--name-only", "HEAD"]).split("\n")
        self.assertEqual(sorted(files), ["README.md", "check.py", "mod/src/a.ts"])
        raw = subprocess.run(["git", "-C", self.pub, "cat-file", "-p", "HEAD:mod/src/a.ts"], capture_output=True).stdout
        self.assertEqual(raw, b"export const a = 1;\r\n")

    def test_a_rule_below_the_top_folder_is_refused(self):
        write(self.src, {"mod/.gitattributes": "*.ts text eol=lf\n"})
        commit_all(self.src)
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main"), 1)
        self.assertIn("FAIL   no .gitattributes that changes checked-out files: mod/.gitattributes", self.out)

    def test_refuses_to_commit_when_a_check_fails(self):
        write(self.src, {"check.py": "import sys; sys.exit(3)\n"})
        commit_all(self.src)
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main"), 1)
        self.assertIn("FAIL   check check.py", self.out)
        self.assertIn("not made", self.out)
        self.assertEqual(self.head_now(), self.head)
        self.assertEqual(run(["git", "-C", self.pub, "status", "--porcelain"]), "")

    def test_a_check_that_writes_fails(self):
        write(self.src, {"check.py": "open('mod/src/a.ts', 'a').write('x')\n"})
        commit_all(self.src)
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main"), 1)
        self.assertIn("FAIL   checks wrote nothing", self.out)
        self.assertEqual(self.head_now(), self.head)

    def test_scanner_failure_propagated(self):
        os.environ["SCAN_RESULT"] = json.dumps({"passed": False, "text": {"runs_failing": [
            {"shipped": "README.md", "words": 9}], "runs_info": {}}})
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main"), 1)
        self.assertIn("FAIL   scan_shipped", self.out)
        self.assertEqual(self.head_now(), self.head)

    def test_scan_that_read_no_game_text_refused(self):
        # (a review of 3241083, finding 1: the snapshot's scan is --patches-only, its text pass still counts)
        os.environ["SCAN_RESULT"] = json.dumps({"passed": True, "text": {"game_strings": 0, "game_message_files": 0}})
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main"), 1)
        self.assertIn("game strings", self.out)
        self.assertEqual(self.head_now(), self.head)

    def test_planted_secret_and_private_detail_refused(self):
        write(self.src, {"mod/src/b.ts": "const k = 'ghp_" + "a1B2c3D4e5F6g7H8i9J0k1L2';\n"})
        commit_all(self.src)
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main"), 1)
        self.assertIn("FAIL   secrets: key shapes: mod/src/b.ts", self.out)
        write(self.src, {"mod/src/b.ts": "// made by Zanzibar\n"})
        commit_all(self.src)
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main"), 1)
        self.assertIn("secret name 1 in 1 files", self.out)
        self.assertEqual(self.head_now(), self.head)

    def test_planted_game_file_refused(self):
        write(self.src, {"mod/romfs/Event/x.bfevfl.zs": b"\x28\xb5\x2f\xfd" + bytes(range(50))})
        commit_all(self.src)
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main"), 1)
        self.assertIn("FAIL   no private or game-made paths", self.out)
        self.assertIn("starts like a", self.out)
        self.assertEqual(self.head_now(), self.head)

    def test_other_base_leaves_main(self):
        code = self.main("--config", self.config(), "player-repo", "--commit", "main", "--base", self.head, "--no-update")
        self.assertEqual(code, 0, self.out)
        self.assertEqual(self.head_now(), self.head)
        tried = run(["git", "-C", self.pub, "rev-parse", "refs/release-build/try"])
        self.assertEqual(run(["git", "-C", self.pub, "rev-parse", tried + "~1"]), self.head)

    def test_unclean_player_repo_is_bad_input(self):
        write(self.pub, {"stray.txt": "x"})
        self.assertEqual(self.main("--config", self.config(), "player-repo", "--commit", "main"), 2)


PIN = {"rando_open_door": 2, "rando_gerudo_guards": 1}
FLOWS = {"opening_skip": "SkipOpening", "qol_fish": "AnyFish"}
MAKE_FIXES = "COMFORT_FLOWS = %r\nCUT_KEYS = %r\ndef cut_settings():\n    return dict(%r, rando_hints=1)\n" % (FLOWS, tuple(PIN), PIN)
# (make_fixes.py's own count of the night maps and their ops, as night_variant writes it: here 3 maps, 4 ops)
MAKE_FIXES += textwrap.dedent('''\
    def night_variant(R, files, output):
        maps = []
        if len(maps) != 3 or sum(len(t["ops"]) for t in maps) != 4:
            raise ValueError("unexpected night Skulltula groups")
''')
# the seed maker's constants check_fixes reads (rando_seed.py at the pinned rando commit): six push curves
PUSH = ("Obj_A_01", "Obj_A_04", "Obj_A_05", "Obj_B_01", "Obj_C_01", "Obj_D_01")
PART = "GameParameter/Grab/%s.bgyml"
RANDO_SEED = 'FAST_PUSH_PARAMS = %r\nFAST_PUSH_PART = %r\nSKULLTULA_PACK = "Pack/n.pack.zs"\n' \
             'NIGHT_SKULLTULA_LOGIC = "Logic/n.ainb"\nraise SystemExit("never run: read only")\n' % (PUSH, PART)


def set_op(path, value):
    return {"op": "set", "path": path, "value": value}


def good_fixes():
    return {"cut": dict(PIN), "questFlow": True, "shopFlow": True, "guardFlow": True, "gerudoFlow": True, "swordFlow": True,
            "comfort": {"push": [{"target": PART % p, "description": "Willow Woods: faster block pushing",
                                  "ops": [set_op("MoveSpeed/MaxX", 2.0), set_op("MoveSpeed/Data/0", 1.5)]}
                                 for p in PUSH], "bowling": "E1"},
            "night": {"pack": "Pack/n.pack.zs", "ai": "AI/WWNight.ainb", "from": "Logic/n.ainb", "to": "Logic/WW.ainb",
                      "select": {"target": "Component/BSAParam/s.bgyml", "description": "night",
                                 "ops": [set_op("UtilityAinPath", "AI/WWNight")]},
                      "maps": [{"target": "Banc/M/m%d_Static.bcett.byml.zs" % i, "description": "night",
                                "ops": [set_op("AiGroups/%d/Logic" % j, "Logic/WW") for j in range(n)]}
                               for i, n in enumerate((1, 1, 2))],
                      "utilityHash": 123, "logicHash": 456},
            "fixes": sorted(FLOWS) + ["epona_song", "lake_ring", "lake_tree", "quest_steps", "skulltulas_day", "triforce_win"],
            "eponaAlias": True, "triforceAlias": True, "left_out": [], "bytes": 10, "typed": 4, "ops": 7,
            "ring": {"pack": RING_PACK, "target": RING_SHAPE},
            "vine": {"actor": CATCH, "from": "FldObj_AirWall_Hookshot", "plates": dict(PLATES)},
            "assets": {"Pack/n.pack.zs": [1, 1], "Logic/n.ainb": [1, 1]}}


# Lake Hylia's two Hookshot fixes (tools/make_fixes.py ring_patch, vine_plate): without the ring's the Water Temple is
# shut in every seed, so a release whose prepared files lack either is refused
RING_PACK = "Pack/Actor/Obj_LakeHrl_SwitchHit_A_01.pack.zs"
RING_SHAPE = "Phive/ShapeParam/Obj_LakeHrl_SwitchHit_A_01__Tgt.phive__ShapeParam.bgyml"
CATCH = "FldObj_M8065adcf_VineCatch"   # (the word of MOD_TOML's id, wollie/willow-woods)
PLATES = (("Banc/HyruleField/HyruleField_Adult_Dynamic.bcett.byml.zs", "0x00000000000000a1"),
          ("Banc/HyruleField/HyruleField_Child_Dynamic.bcett.byml.zs", "0x00000000000000c1"))


def plate_ops(hash_):
    return [{"op": "set", "hash": hash_, "path": "Gyaml", "value": CATCH, "type": "string"},
            {"op": "set", "hash": hash_, "path": "Presence/FlagName", "value": "Always_Exp", "type": "string"},
            {"op": "set", "hash": hash_, "path": "Presence/IsNegation", "value": False, "type": "bool"}]


def good_typed():
    return [{"target": "RSDB/Event.rstbl.byml.zs", "rows": [{"op": "add", "key": "E1"}]},
            {"target": RING_SHAPE, "ops": [{"op": "set", "path": "Cylinder/1/CenterA/Y", "value": -0.7, "type": "float"},
                                           {"op": "set", "path": "Cylinder/1/CenterB/Y", "value": 0.7, "type": "float"}]}] + \
           [{"target": rel, "placements": plate_ops(h)} for rel, h in PLATES]


TYPED = good_typed()
MOD_TOML = textwrap.dedent('''\
    id = "wollie/willow-woods"
    name = "Willow Woods"
    version = "0.2.0"
    license = "GPL-3.0-or-later"
    description = "A randomizer."
    sourceCode = "https://example.invalid/ww"
    dependencies = ["longshot >= 4.3.0"]
    minNightly = 1820
    [game]
    builds = ["*"]
''')


# the tables' values the commit names (tools/target.json), and the version.json a right making writes
DATA_VERSION = {"tables": "7a", "rules65": "6b"}


FIXED_TS = 'export const MOD_ID = "wollie/willow-woods";\nexport const BUILD_VERSION = "0.2.0";\n'


# (stands in for tools/check_sub_flows.py: says what it was given, and fails on staged files that hold a "short" row)
SUB_FLOWS = """import sys
from pathlib import Path
rando, romfs, mod = map(Path, sys.argv[1:])
assert (rando / "rando_seed.py").is_file() and romfs.is_dir() and list(mod.glob("romfs/**/*.lspatch"))
short = '"key": "short"' in (mod / "data/fixes_typed.json").read_text()
print("  row short lacks X" if short else "PASS")
sys.exit(short)
"""


class Release(Base):
    def setUp(self):
        super().setUp()
        self.src = os.path.join(self.tmp, "src")
        os.makedirs(self.src)
        run(["git", "init", "-q", "-b", "main", self.src])
        write(self.src, {"mod/mod.toml": MOD_TOML, "mod/LICENSE": "GPL\n", "mod/README.md": "read me\n",
                         "mod/src/main.ts": "export const x = 1;\n",
                         "mod/src/fixed.ts": FIXED_TS,
                         "mod/tools/make_fixes.py": MAKE_FIXES, "mod/test/a.test.ts": "test\n",
                         "mod/tools/patch_names.txt": "# none\n", "mod/tools/check_sub_flows.py": SUB_FLOWS,
                         "mod/tsconfig.json": "{}\n", "mod/.gitignore": "data/\n", "README.md": "top\n",
                         "tools/target.json": json.dumps({"rando_commit": "main", "data_version": DATA_VERSION})})
        commit_all(self.src)
        self.rando = os.path.join(self.tmp, "rando")
        os.makedirs(self.rando)
        run(["git", "init", "-q", "-b", "main", self.rando])
        write(self.rando, {"tools/rando/" + f: "x\n" for f in RB.RANDO_FILES if f != "evfl"})
        write(self.rando, {"tools/rando/rando_seed.py": RANDO_SEED, "tools/rando/evfl/x.py": "x\n"})
        commit_all(self.rando)
        self.prep = os.path.join(self.tmp, "prepared")
        rng = random.Random(7)
        self.original = rng.randbytes(4000)
        result = self.original[:2000] + b"OUR CHANGE" + self.original[2000:]
        self.patch = lspatch.make(self.original, result)
        write(self.prep, {"data/fixes.json": json.dumps(good_fixes()), "data/fixes_typed.json": json.dumps(TYPED),
                          "src/lessonEvents.ts": "export const L = [];\n",
                          "romfs/Pack/n.pack.zs.lspatch": self.patch, "romfs/Logic/n.ainb.lspatch": self.patch})
        self.gen = self.tables(DATA_VERSION)
        self.runs, self.listed, self.seed_maker, self.evfl = 0, True, RANDO_SEED, "x\n"

    def tables(self, version):
        return [[PY, "-c", "import os; os.makedirs('mod/data', exist_ok=True); "
                           "open('mod/data/tables.json', 'w').write('{\"t\": 1}'); "
                           "open('mod/data/version.json', 'w').write(%r)" % json.dumps(version)]]

    def list_prepared(self):
        """commits tools/prepared.json for the prepared folder as it stands, as prepared.py writes it after a making"""
        mod = Path(self.src, "mod")
        names = {p: b for p, b in RB.walk(self.prep).items() if not p.startswith("ledgers/")}
        text = lambda b: b"".join(l + b"\n" for l in b.splitlines() if not l.startswith(b"//"))
        doc = {"about": "made up", "seed_maker": {"rando_commit": "main", "rando_seed.py": RB.sha(self.seed_maker.encode()),
                                                       "evfl/x.py": RB.sha(self.evfl.encode())},
               "settings": {"mod_id": re.search(r'id = "(.*?)"', (mod / "mod.toml").read_text())[1], "made_for": {}}, "zstandard": "any",
               "made_with": {n: RB.sha((mod / "tools" / n).read_bytes()) for n in ("make_fixes.py", "patch_names.txt")
                             if (mod / "tools" / n).is_file()},
               "files": {p: RB.sha(text(b) if p == "src/lessonEvents.ts" else b) for p, b in names.items()}}
        path = Path(self.src, "tools", "prepared.json")
        if not path.is_file() or json.loads(path.read_text()) != doc:
            write(self.src, {"tools/prepared.json": json.dumps(doc)})
            commit_all(self.src)

    def release(self, *extra, gen=None, **cfg_kw):
        cfg = self.cfg(generate_cmds=gen or self.gen, rando_repo=self.rando, rando_commit="main", **cfg_kw)
        if self.listed:
            self.list_prepared()
        self.runs += 1
        staging = os.path.join(self.tmp, "staging" if self.runs == 1 else "staging%d" % self.runs)
        code = self.main("--config", cfg, "release", "--commit", "main", "--prepared", self.prep, "--staging", staging,
                         "--game-version", "1.0.1", "--game-build-id", "0123456789abcdef", *extra)
        return code, staging

    def test_manifest_and_package_correct(self):
        code, staging = self.release()
        self.assertEqual(code, 0, self.out)
        man = json.loads(Path(staging, "out", "manifest.json").read_text())
        shipped = {f["path"]: f for f in man["files"]}
        self.assertEqual(sorted(shipped), sorted([
            "mod.toml", "LICENSE", "README.md", "src/main.ts", "src/fixed.ts", "data/tables.json", "data/version.json", "data/fixes.json",
            "data/fixes_typed.json", "src/lessonEvents.ts", "romfs/Pack/n.pack.zs.lspatch",
            "romfs/Logic/n.ainb.lspatch"]))
        for p, f in shipped.items():
            b = Path(staging, "mod", *p.split("/")).read_bytes()
            self.assertEqual((f["size"], f["sha256"]), (len(b), RB.sha(b)))
        self.assertEqual(man["content_hash"], RB.content_hash(RB.walk(os.path.join(staging, "mod"))))
        self.assertEqual(man["game_build_id"], "0123456789abcdef")
        stored = {r["path"]: r for r in man["stored_sizes"]}
        self.assertEqual(stored["romfs/Pack/n.pack.zs.lspatch"]["stored"], len(lspatch.parse(self.patch)[2]))
        pkg = Path(staging, "out", "wollie.willow-woods_0.2.0.lsmod")
        with zipfile.ZipFile(pkg) as z:
            self.assertEqual(sorted(z.namelist()), sorted(shipped))
        self.assertIn("stored-sizes.md", os.listdir(os.path.join(staging, "out")))

    def test_the_page_for_a_testers_agent_ships_and_no_other_page_does(self):
        write(self.src, {"mod/AGENTS.md": "for an agent\n"})
        commit_all(self.src)
        code, staging = self.release()
        self.assertEqual(code, 0, self.out)
        self.assertEqual(Path(staging, "mod", "AGENTS.md").read_bytes().replace(b"\r\n", b"\n"), b"for an agent\n")
        write(self.src, {"mod/NOTES.md": "ours\n"})
        commit_all(self.src)
        self.assertNotEqual(self.release()[0], 0)

    def test_release_scan_overlaps_split_checks_and_keeps_both_failures(self):
        import threading
        test_started, scanning = threading.Event(), threading.Event()
        seen, snapshot, signals = [], [], []

        def checks(cfg, report, co, prepared, *a, **kw):
            signals.append(kw.get("scan_done"))
            test_started.set()
            seen.append(scanning.wait(2))
            report.fail("test command failed")

        def scan(cfg, report, step, shipped, work, extra, gate):
            scanning.set()
            self.assertTrue(test_started.wait(3))
            self.assertTrue(Path(shipped, "mod.toml").is_file())
            names = Path(extra[extra.index("--names") + 1])
            self.assertEqual(names.read_text(), "# none\n")
            snapshot.append(not names.is_relative_to(Path(work, "checkout-a")))
            report.fail("fixture scanner failed")

        with mock.patch.object(RB, "mod_checks", checks), mock.patch.object(RB, "run_scanner", scan):
            code, staging = self.release("--dry-run", parallel_scan=True, mod_test_parts=[1])
        self.assertEqual(seen, [True], "mod checks finished before the scanner started")
        self.assertNotEqual(code, 0)
        self.assertEqual(snapshot, [True])
        self.assertEqual(Path(signals[0]).read_text(), "finished")
        self.assertIn("test command failed", self.out)
        self.assertIn("fixture scanner failed", self.out)
        self.assertFalse(list(Path(staging).rglob("*.lsmod")))

    def test_the_scanner_gets_the_pinned_commits_names_list(self):
        """owner 12-20, names: the names reviewed for a patch's stored bytes are the pinned commit's own, as make_fixes.py used"""
        args = os.path.join(self.tmp, "scan-args.jsonl")
        os.environ["SCAN_ARGS"] = args
        code, staging = self.release("--dry-run")
        self.assertEqual(code, 0, self.out)
        calls = [json.loads(x) for x in Path(args).read_text().splitlines()]
        whole = [c for c in calls if "--patches-only" not in c]
        self.assertEqual(len(whole), 1)
        at = whole[0].index("--names")
        self.assertEqual(Path(whole[0][at + 1]).read_text(), "# none\n")
        self.assertTrue(Path(whole[0][at + 1]).is_relative_to(Path(self.tmp)))
        self.assertNotIn("patch_names", "".join(os.listdir(os.path.join(staging, "mod"))))
        run(["git", "-C", self.src, "rm", "-q", "mod/tools/patch_names.txt"])
        commit_all(self.src)
        code, _ = self.release("--dry-run")
        self.assertEqual(code, 1)
        self.assertIn("FAIL   the reviewed names list (mod/tools/patch_names.txt): not in the pinned commit", self.out)

    def test_a_test_build_says_so_wherever_a_report_names_the_build(self):
        """Longshot takes three plain numbers: 0.0.N, below every release, and the mark in the name; the source stays"""
        code, staging = self.release("--test-build", "3")
        self.assertEqual(code, 0, self.out)
        with zipfile.ZipFile(Path(staging, "out", "wollie.willow-woods_0.0.3.lsmod")) as z:
            toml, fixed = z.read("mod.toml").decode(), z.read("src/fixed.ts").decode()
        was, now = RB.tomllib.loads(MOD_TOML), RB.tomllib.loads(toml)
        self.assertEqual((now["version"], now["name"]), ("0.0.3", was["name"] + " (test build 3)"))
        self.assertEqual({k: v for k, v in now.items() if k not in ("name", "version")},
                         {k: v for k, v in was.items() if k not in ("name", "version")})
        self.assertEqual(fixed, FIXED_TS.replace("0.2.0", "0.0.3"))
        self.assertIn("test build: 3: ", self.out)
        man = json.loads(Path(staging, "out", "manifest.json").read_text())
        self.assertEqual((man["version"], man["test_build"]), ("0.0.3", 3))

    def test_a_test_build_that_cannot_be_marked_is_refused(self):
        for n in ("0", "65536"):
            self.assertEqual(self.release("--dry-run", "--test-build", n)[0], 2)
        write(self.src, {"mod/src/fixed.ts": FIXED_TS.replace("export const BUILD_VERSION", "const BUILD")})
        commit_all(self.src)
        self.assertEqual(self.release("--dry-run", "--test-build", "3")[0], 2)

    def test_a_test_build_never_takes_a_version_already_used(self):
        """mod.toml at 0.0.3: a test build 3 would be a second 0.0.3, and one below it older than what players have"""
        write(self.src, {"mod/mod.toml": MOD_TOML.replace('version = "0.2.0"', 'version = "0.0.3"'), "mod/src/fixed.ts": FIXED_TS.replace("0.2.0", "0.0.3")})
        commit_all(self.src)
        for n in ("1", "3"):
            self.assertEqual(self.release("--dry-run", "--test-build", n)[0], 2, self.out)
            ship = {q: Path(self.src, "mod", q).read_bytes() for q in ("mod.toml", "src/fixed.ts")}
            with self.assertRaisesRegex(RB.Bad, "mod.toml's version is 0.0.3 already: give 4 or more"):
                RB.stamp_test_build(ship, int(n))
        self.assertEqual(self.release("--dry-run", "--test-build", "4")[0], 0, self.out)

    def test_a_tracker_that_shows_another_version_is_refused(self):
        write(self.src, {"mod/src/fixed.ts": FIXED_TS.replace("0.2.0", "0.1.9")})
        commit_all(self.src)
        code, _ = self.release("--dry-run")
        self.assertEqual(code, 1)
        self.assertIn("FAIL   the tracker and the log show mod.toml's version: fixed.ts BUILD_VERSION 0.1.9, mod.toml 0.2.0", self.out)

    def test_the_real_sources_take_the_mark(self):
        root = Path(__file__).resolve().parents[1]
        ship = {p: (root / p).read_bytes() for p in ("mod.toml", "src/fixed.ts")}
        was = RB.tomllib.loads(ship["mod.toml"].decode())
        RB.stamp_test_build(ship, 7)
        now = RB.tomllib.loads(ship["mod.toml"].decode())
        self.assertEqual((now["name"], now["version"]), (was["name"] + " (test build 7)", "0.0.7"))
        self.assertEqual(now["settings"], was["settings"])
        self.assertIn(b'export const BUILD_VERSION = "0.0.7";', ship["src/fixed.ts"])

    def test_dry_run_does_not_pack(self):
        code, staging = self.release("--dry-run")
        self.assertEqual(code, 0, self.out)
        self.assertFalse([f for f in os.listdir(os.path.join(staging, "out")) if f.endswith(".lsmod")])

    def test_whole_game_file_refused(self):
        write(self.prep, {"romfs/Event/EventFlow/WillowEponaOwn.bfevfl.zs": b"\x28\xb5\x2f\xfd" + bytes(64)})
        code, staging = self.release()
        self.assertEqual(code, 1)
        self.assertIn("FAIL   no whole game files: romfs/Event/EventFlow/WillowEponaOwn.bfevfl.zs", self.out)
        self.assertFalse(os.path.exists(os.path.join(staging, "out", "wollie.willow-woods_0.2.0.lsmod")))

    def test_disguised_game_file_refused(self):
        write(self.prep, {"src/lessonEvents.ts": b"SARC" + bytes(64)})
        code, _ = self.release()
        self.assertEqual(code, 1)
        self.assertIn("starts like a", self.out)

    def test_allowlist_enforced(self):
        write(self.src, {"mod/notes.txt": "private notes\n"})
        commit_all(self.src)
        write(self.prep, {"data/extra.json": "{}"})
        code, staging = self.release()
        self.assertEqual(code, 1)
        self.assertIn("FAIL   allowlist: the source's files: unknown: notes.txt", self.out)
        self.assertIn("FAIL   allowlist: the prepared files: refused: data/extra.json", self.out)
        self.assertFalse(os.path.exists(os.path.join(staging, "mod", "notes.txt")))

    def test_pictures_of_our_own_only(self):
        shutil.copytree(Path(__file__).resolve().parent.parent / "images", os.path.join(self.src, "mod", "images"))
        commit_all(self.src)
        code, _ = self.release()
        self.assertEqual(code, 0, self.out)
        # (the same name with other bytes, and any other picture)
        with open(os.path.join(self.src, "mod", "images", "randomizer.png"), "ab") as f:
            f.write(b"x")
        write(self.src, {"mod/images/other.png": "x"})
        commit_all(self.src)
        code, _ = self.release()
        self.assertEqual(code, 1)
        self.assertIn("unknown: images/other.png", self.out)
        self.assertIn("images/randomizer.png starts like", self.out)

    def test_secret_refused(self):
        write(self.prep, {"src/lessonEvents.ts": "const t = 'AKIA" + "ABCDEFGHIJKLMNOP';\n"})
        code, _ = self.release()
        self.assertEqual(code, 1)
        self.assertIn("FAIL   secrets: key shapes: src/lessonEvents.ts", self.out)

    def test_scanner_failure_propagated(self):
        os.environ["SCAN_RESULT"] = json.dumps({"passed": False, "byte_runs": [
            {"shipped": "romfs/Pack/n.pack.zs.lspatch [stored]", "runs": 1, "longest": 20, "kinds": {"binary": 1}}]})
        code, _ = self.release()
        self.assertEqual(code, 1)
        self.assertIn("FAIL   scan_shipped", self.out)

    def test_name_runs_in_our_source_are_review_not_failure(self):
        os.environ["SCAN_RESULT"] = json.dumps({"passed": False, "byte_runs": [
            {"shipped": "src/main.ts", "runs": 3, "longest": 18, "kinds": {"name": 3}}]})
        code, _ = self.release()
        self.assertEqual(code, 0, self.out)
        self.assertIn("REVIEW byte runs in our own source", self.out)

    def test_any_byte_run_in_a_patch_fails_but_names_in_fixes_are_review(self):
        os.environ["SCAN_RESULT"] = json.dumps({"passed": False, "byte_runs": [
            {"shipped": "data/fixes.json", "runs": 4, "longest": 30, "kinds": {"name": 4}},
            {"shipped": "romfs/Logic/n.ainb.lspatch [stored]", "runs": 1, "longest": 16, "kinds": {"name": 1}}]})
        code, _ = self.release()
        self.assertEqual(code, 1)
        self.assertIn("romfs/Logic/n.ainb.lspatch [stored]: 1 byte runs", self.out)
        self.assertNotIn("data/fixes.json: 4 byte runs", self.out)

    def test_unpinned_build_refused(self):
        fixes = json.loads(Path(self.prep, "data", "fixes.json").read_text())
        fixes["cut"]["rando_gerudo_guards"] = 0
        write(self.prep, {"data/fixes.json": json.dumps(fixes)})
        code, _ = self.release("--dry-run")
        self.assertEqual(code, 1)
        self.assertIn("rando_gerudo_guards is 0, pinned 1", self.out)

    def test_missing_comfort_pieces_refused(self):
        fixes = json.loads(Path(self.prep, "data", "fixes.json").read_text())
        fixes.update(comfort=None, night=None, fixes=["qol_fish"])
        write(self.prep, {"data/fixes.json": json.dumps(fixes)})
        code, _ = self.release("--dry-run")
        self.assertEqual(code, 1)
        for piece in ("comfort.push (push_ops", "night (night_variant", "fix opening_skip (comfort_flow)",
                      "fix skulltulas_day"):
            self.assertIn(piece, self.out)

    # ---- a review of 3241083, finding 1: a scan that saw no game text, or a report that does not say why it
    #      failed, is no pass

    def scan(self, rep, raw=False, **cfg_kw):
        os.environ["SCAN_RESULT"] = json.dumps(rep)
        if raw:
            os.environ["SCAN_RAW"] = "1"
        else:
            os.environ.pop("SCAN_RAW", None)
        code, _ = self.release("--dry-run", **cfg_kw)
        return code

    def test_a_failed_verdict_alone_refused(self):
        self.assertEqual(self.scan({"passed": False}), 1, self.out)
        self.assertIn("does not say why", self.out)

    def test_scan_without_game_text_refused(self):
        self.assertEqual(self.scan({"passed": True, "text": {"game_strings": 0, "game_message_files": 0}}), 1)
        self.assertIn("game strings 0", self.out)
        self.assertIn("game message files 0", self.out)

    def test_scan_without_game_files_refused(self):
        self.assertEqual(self.scan({"passed": True, "game_files": 0, "game_bytes_decoded": 0}), 1)
        self.assertIn("game files 0", self.out)

    def test_scanner_coverage_problems_refused(self):
        self.assertEqual(self.scan({"passed": False, "coverage_problems": ["no game strings in 3 message files"]}), 1)
        self.assertIn("coverage: no game strings", self.out)

    def test_truncated_report_refused(self):
        self.assertEqual(self.scan({"passed": True}, raw=True), 1)
        self.assertIn("the scan report is incomplete", self.out)
        full = {"passed": True, "files": 3, "problems": [], "sha_matches": [], "byte_runs": [], "patches": {},
                "coverage_problems": [], "game_files": 186583, "game_bytes_decoded": 35200000000,
                "text": {"game_message_files": 8640, "game_strings": 329762, "runs_failing": [], "runs_info": {}}}
        self.assertEqual(self.scan(full, raw=True), 0, self.out)
        for key in ("passed", "game_files", "coverage_problems", "byte_runs"):
            part = dict(full)
            del part[key]
            self.assertEqual(self.scan(part, raw=True), 1, key)
            self.assertIn("the scan report is incomplete", self.out)
        part = json.loads(json.dumps(full))
        del part["text"]["game_strings"]
        self.assertEqual(self.scan(part, raw=True), 1)
        self.assertIn("text.game_strings", self.out)

    def test_scan_under_the_floors_refused_and_floors_from_the_config(self):
        self.assertEqual(self.scan({"passed": True, "text": {"game_strings": 900}}), 1)
        self.assertIn("game strings 900, under", self.out)
        self.assertEqual(self.scan({"passed": True, "text": {"game_strings": 900}},
                                   scan_minimums={"game_strings": 500}), 0, self.out)
        # (a floor of 0 in the config is still one: an empty scan never passes)
        self.assertEqual(self.scan({"passed": True, "text": {"game_strings": 0}}, scan_minimums={"game_strings": 0}), 1)

    # ---- finding 2: the prepared fixes.json covers every target, each well formed

    def bad_fixes(self, spoil, typed=TYPED):
        fixes = good_fixes()
        spoil(fixes)
        write(self.prep, {"data/fixes.json": json.dumps(fixes), "data/fixes_typed.json": json.dumps(typed)})
        code, _ = self.release("--dry-run")
        return code

    def test_good_fixes_pass(self):
        self.assertEqual(self.bad_fixes(lambda f: None), 0, self.out)

    def test_a_set_made_without_the_files_the_game_lacks_is_refused(self):
        """make_fixes.py --without-whole-files: Triforce Hunt has no ending and Epona's Song no Epona, and nothing said so"""
        cases = {"fix triforce_win": lambda f: f["fixes"].remove("triforce_win"),
                 "fix epona_song": lambda f: f["fixes"].remove("epona_song"),
                 "eponaAlias": lambda f: f.pop("eponaAlias"), "triforceAlias": lambda f: f.update(triforceAlias=False)}
        for why, spoil in cases.items():
            with self.subTest(why):
                self.assertEqual(self.bad_fixes(spoil), 1, why + "\n" + self.out)
                self.assertRegex(self.out, "FAIL   pinned comfort pieces in fixes.json: .*" + why)

    # ---- hunt 17 (2026-12-24): what was made from the game, and the tables, are the ones the commit names

    def test_an_older_builds_prepared_files_are_refused(self):
        """a whole set of an older build agrees with itself: only the commit's own list tells it from the right one"""
        self.assertEqual(self.release("--dry-run")[0], 0, self.out)
        self.listed = False   # (the list stays the right set's)
        write(self.prep, {"romfs/Logic/n.ainb.lspatch": lspatch.make(self.original, self.original[:2000] + b"AN OLDER CHANGE" + self.original[2000:])})
        self.assertEqual(self.release("--dry-run")[0], 1, "an older set passed\n" + self.out)
        self.assertRegex(self.out, "FAIL   the prepared files are the ones the commit names: .*romfs/Logic/n.ainb.lspatch.*prepared.py make")

    def test_prepared_files_an_older_tool_made_are_refused(self):
        self.assertEqual(self.release("--dry-run")[0], 0, self.out)
        self.listed = False
        write(self.src, {"mod/tools/make_fixes.py": MAKE_FIXES + "# a cure\n"})
        commit_all(self.src)
        self.assertEqual(self.release("--dry-run")[0], 1, "files an older tool made passed\n" + self.out)
        self.assertRegex(self.out, "FAIL   the prepared files are the ones the commit names: .*make_fixes.py")

    def test_prepared_files_of_another_seed_maker_are_refused(self):
        """listed under the right commit, made with another rando_seed.py: only the exported one tells"""
        self.seed_maker = RANDO_SEED + "# an older one\n"
        self.assertEqual(self.release("--dry-run")[0], 1, "another seed maker's files passed\n" + self.out)
        self.assertRegex(self.out, "FAIL   the prepared files are the ones the commit names: .*rando_seed.py")

    def test_prepared_files_of_another_flow_library_are_refused(self):
        self.evfl = "y\n"
        self.assertEqual(self.release("--dry-run")[0], 1, "files another evfl/ wrote passed\n" + self.out)
        self.assertRegex(self.out, "FAIL   the prepared files are the ones the commit names: .*evfl/x.py")

    def test_a_commit_that_names_no_prepared_files_is_refused(self):
        self.listed = False
        self.assertEqual(self.release("--dry-run")[0], 1, self.out)
        self.assertRegex(self.out, "FAIL   the prepared files are the ones the commit names: .*tools/prepared.json")

    def test_other_tables_than_the_commit_names_are_refused(self):
        """both clean builds make the same mistake: compared with each other alone, they pass"""
        wrong = dict(DATA_VERSION, tables="1b")
        self.assertEqual(self.release("--dry-run", gen=self.tables(wrong))[0], 1, "other tables passed\n" + self.out)
        self.assertIn("PASS   two clean builds the same", self.out)
        self.assertRegex(self.out, "FAIL   the tables are the ones tools/target.json names: .*1b.*7a")

    def test_no_release_without_the_scan(self):
        """the set may be made without the whole-game scan (prepared.py make): the release still runs it, or fails"""
        self.assertEqual(self.release("--dry-run", romfs=None)[0], 1)
        self.assertIn("FAIL   scan_shipped (bytes, text, patch rules): no romfs in the config: the scanner cannot run", self.out)

    def test_fixes_without_an_original_event_are_refused(self):
        """each flag src/fixcheck.ts fixesMadeFor asks for when its setting is Off: files without one tell that
        setting's player to install the mod again"""
        for flag in ("questFlow", "shopFlow", "guardFlow", "gerudoFlow", "swordFlow"):
            with self.subTest(flag):
                self.assertEqual(self.bad_fixes(lambda f: f.pop(flag, None)), 1, flag + "\n" + self.out)
                self.assertIn(flag, self.out)

    def test_fixes_each_spoiled_one_way_refused(self):
        def drop_map(f):
            f["night"]["maps"].pop(0)
        def one_op_more(f):
            f["night"]["maps"][0]["ops"].append(set_op("AiGroups/9/Logic", "Logic/WW"))
        cases = {
            "one push curve": (lambda f: f["comfort"].update(push=f["comfort"]["push"][:1]), "push curves"),
            "one push curve lost": (lambda f: f["comfort"]["push"].pop(3), PART % PUSH[3]),
            "an empty push entry": (lambda f: f["comfort"].update(push=[{}]), "push curves"),
            "a push entry with no ops": (lambda f: f["comfort"]["push"][0].update(ops=[]), "no ops"),
            "a push op with no path": (lambda f: f["comfort"]["push"][2]["ops"].append({"op": "set", "value": 1}),
                                       "malformed op"),
            "a push op with no value": (lambda f: f["comfort"]["push"][2]["ops"].append({"op": "set", "path": "x"}),
                                        "malformed op"),
            "a push curve twice": (lambda f: f["comfort"]["push"].append(f["comfort"]["push"][0]), "twice"),
            "an unknown push target": (lambda f: f["comfort"]["push"].append(
                {"target": "GameParameter/x.bgyml", "ops": [set_op("a", 1)]}), "GameParameter/x.bgyml"),
            "an empty comfort object": (lambda f: f.update(comfort={}), "comfort.push"),
            "no bowling": (lambda f: f["comfort"].update(bowling=""), "bowling"),
            "a bowling row not in the typed file": (lambda f: f["comfort"].update(bowling="E2"), "bowling"),
            "empty night maps": (lambda f: f["night"].update(maps=[]), "night maps"),
            "one night map lost": (drop_map, "night maps"),
            "one night op more": (one_op_more, "night ops"),
            "a night map twice": (lambda f: f["night"]["maps"].__setitem__(1, f["night"]["maps"][0]), "night maps"),
            "a night map with no ops": (lambda f: f["night"]["maps"][2].update(ops=[]), "no ops"),
            "a night map off Banc": (lambda f: f["night"]["maps"][0].update(target="Logic/x.ainb"), "Banc/"),
            "no night select": (lambda f: f["night"].pop("select"), "night select"),
            "a night select of two ops": (lambda f: f["night"]["select"]["ops"].append(set_op("x", 1)),
                                          "night select"),
            "no night hash": (lambda f: f["night"].pop("utilityHash"), "utilityHash"),
            "a night pack not the seed maker's": (lambda f: f["night"].update(pack="Pack/m.pack.zs"), "night pack"),
            "night from is to": (lambda f: f["night"].update(to="Logic/n.ainb"), "night to"),
            "files made before the quests' steps only went forward": (lambda f: f["fixes"].remove("quest_steps"), "fix quest_steps"),
            "typed ops metadata off": (lambda f: f.update(ops=5), "ops"),
            "typed count metadata off": (lambda f: f.update(typed=2), "typed"),
        }
        for name, (spoil, why) in cases.items():
            with self.subTest(name):
                self.assertEqual(self.bad_fixes(spoil), 1, name + "\n" + self.out)
                self.assertIn(why, self.out)

    def test_rows_that_do_not_list_what_their_flows_call_are_refused(self):
        """tools/check_sub_flows.py is run on the staged files: on Longshot before nightly 1900 such a talk never opens"""
        self.assertEqual(self.bad_fixes(lambda f: None), 0, self.out)
        typed = good_typed()
        typed[0]["rows"].append({"op": "set", "key": "short", "path": "SubFlowList", "value": []})
        self.assertEqual(self.bad_fixes(lambda f: f.update(ops=8), typed), 1, self.out)
        self.assertIn("row short lacks X", self.out)
        os.remove(os.path.join(self.src, "mod", "tools", "check_sub_flows.py"))
        commit_all(self.src)
        self.assertEqual(self.bad_fixes(lambda f: None), 1, self.out)

    def test_fixes_without_the_lakes_hookshot_fixes_refused(self):
        """files made before the two fixes, or with half of one: the Water Temple's gate would stay shut"""
        def typed_with(change):
            typed = good_typed()
            change(typed)
            return typed
        def meta(f, typed):
            f.update(typed=len(typed), ops=sum(len(t.get("placements", ())) + len(t.get("rows", ())) for t in typed))
        no_ring = typed_with(lambda t: t.pop(1))
        one_end = typed_with(lambda t: t[1]["ops"].pop())
        shallow = typed_with(lambda t: t[1]["ops"][1].update(value=0.2113))
        out = typed_with(lambda t: t[2].update(placements=[{"op": "remove", "hash": PLATES[0][1]}]))
        waits = typed_with(lambda t: t[3]["placements"].pop())
        cases = {
            "no ring in fixes.json": (lambda f: f.pop("ring"), TYPED, "ring"),
            "the ring's fix not named": (lambda f: f["fixes"].remove("lake_ring"), TYPED, "lake_ring"),
            "another pack's ring": (lambda f: f["ring"].update(pack="Pack/Actor/x.pack.zs"), TYPED, "ring"),
            "no ring patch": (lambda f: meta(f, no_ring), no_ring, "ring"),
            "one end of the ring's zone": (lambda f: None, one_end, "ring"),
            "the game's own depth": (lambda f: None, shallow, "ring"),
            "no vine catch in fixes.json": (lambda f: f.pop("vine"), TYPED, "vine"),
            "a catch of another mod's word": (lambda f: f["vine"].update(actor="FldObj_M00000000_VineCatch"), TYPED, "vine"),
            "one plate": (lambda f: f["vine"]["plates"].pop(PLATES[1][0]), TYPED, "vine"),
            "a plate taken out as before the fix": (lambda f: meta(f, out), out, "vine"),
            "a plate that waits for the Water Temple": (lambda f: meta(f, waits), waits, "vine"),
        }
        for name, (spoil, typed, why) in cases.items():
            with self.subTest(name):
                self.assertEqual(self.bad_fixes(spoil, typed), 1, name + "\n" + self.out)
                self.assertIn("Lake Hylia's Hookshot fixes", self.out)
                self.assertIn(why, self.out)

    def test_two_builds_differ_refused(self):
        gen = [[PY, "-c", "import os, random; os.makedirs('mod/data', exist_ok=True); "
                          "open('mod/data/tables.json', 'w').write(str(random.random()))"]]
        code, _ = self.release("--dry-run", gen=gen)
        self.assertEqual(code, 1)
        self.assertIn("FAIL   two clean builds the same", self.out)

    def test_version_pin_and_mod_id(self):
        write(self.src, {"mod/mod.toml": MOD_TOML.replace('dependencies = ["longshot >= 4.3.0"]\n', "")
                         .replace("wollie/willow-woods", "local/willow-woods-way2")})
        commit_all(self.src)
        code, _ = self.release("--dry-run")
        self.assertEqual(code, 1)
        self.assertIn("FAIL   mod id", self.out)
        self.assertIn("FAIL   version pin longshot >= 4.2.0", self.out)

    def refused(self, line, toml=MOD_TOML, **cfg_kw):
        write(self.src, {"mod/mod.toml": toml})
        if run(["git", "-C", self.src, "status", "--porcelain"]):
            commit_all(self.src)
        code, _ = self.release("--dry-run", **cfg_kw)
        self.assertEqual(code, 1, self.out)
        self.assertIn(line, self.out)

    def test_a_longshot_without_what_the_mod_needs_is_turned_away(self):
        self.refused("FAIL   releases before 4.3.0 turned away", MOD_TOML.replace("4.3.0", "4.2.0"))
        self.refused("FAIL   nightlies before 1820 turned away", MOD_TOML.replace("minNightly = 1820\n", ""))
        self.refused("FAIL   nightlies before 1820 turned away", MOD_TOML.replace("1820", "1819"))

    def test_no_nightly_chosen_yet_is_refused(self):
        self.refused("FAIL   the oldest Longshot it runs on", min_nightly=None)

    def test_the_source_link_is_needed(self):
        self.refused("FAIL   sourceCode", MOD_TOML.replace('sourceCode = "https://example.invalid/ww"\n', ""))

    def test_longshots_own_checks_run_and_must_pass(self):
        ok = [PY, "-c", "pass", "mod check", "--types"]
        self.refused("FAIL   Longshot's own checks", mod_checks=[ok])
        self.refused("FAIL   Longshot's -c", mod_checks=[ok, [PY, "-c", "raise SystemExit(1)", "mod test"]])
        said = "print('mod check: --types: the type checker is not installed: everything else was checked')"
        self.refused("FAIL   Longshot's -c", mod_checks=[[PY, "-c", said, "mod check", "--types"], [PY, "-c", "pass", "mod test"]])
        self.refused("FAIL   Longshot's own checks", mod_checks=[ok, [PY, "-c", "pass", "mod test", "--filter", "x"]])
        self.refused("FAIL   Longshot's own checks", mod_checks=[ok, [PY, "-c", "pass", "mod test", "--filter=x"]])
        self.refused("FAIL   Longshot's mod test", mod_checks=[ok, [os.path.join(self.tmp, "no-such-builder"), "mod test"]])
        slow = [PY, "-c", "import time; time.sleep(30)", "mod test"]
        self.refused("timed out", mod_checks=[ok, slow], mod_check_timeout=1)
        # (the prepared files are in place, as the player has them)
        there = "import os; raise SystemExit(0 if os.path.isfile('data/fixes.json') else 1)"
        code, _ = self.release("--dry-run", mod_checks=[ok, [PY, "-c", there, "mod test"]])
        self.assertEqual(code, 0, self.out)

    def test_more_test_files_than_longshot_reads_are_refused(self):
        # (mod test reads 128 of them and says nothing of the others: its "passed" would leave files out)
        checks = [[PY, "-c", "pass", "mod check", "--types"], [PY, "-c", "pass", "mod test"]]
        write(self.src, {"mod/test/n%03d.test.ts" % n: "test\n" for n in range(126)})   # (with a.test.ts: 127)
        write(self.src, {"mod/src/deep/b.test.tsx": "test\n", "mod/test/.hidden.test.ts": "test\n",
                         "mod/test/helper.ts": "x\n", "mod/test/node_modules/c.test.ts": "test\n"})
        commit_all(self.src)
        code, _ = self.release("--dry-run", mod_checks=checks)
        self.assertEqual(code, 0, self.out)
        write(self.src, {"mod/tests/last.test.mjs": "test\n"})
        commit_all(self.src)
        self.refused("129 test files", mod_checks=checks)
        self.assertIn("reads 128", self.out)
        # in parts that prove every file by name, for this very commit: built (class TestParts has the refusals)
        script = os.path.join(self.tmp, "parts.py")
        Path(script).write_text(TestParts.PARTS.replace('os.walk("test")', '(w for t in ("test", "tests", "src") '
                                                        'for w in os.walk(t) if "node_modules" not in w[0])')
                                .replace('f.endswith(".test.ts")', '".test." in f and f[0] != "."')
                                .replace("None, real)", "None)"))
        checks[1] = [PY, "-I", script, "builder", "mod", "test", "."]
        with fixture_env({"PARTS_REAL": "null"}):
            code, _ = self.release("--dry-run", mod_checks=checks, mod_test_parts=[1])
        self.assertEqual(code, 0, self.out)
        self.assertIn("129 test files in 2 parts, each proven by name", self.out)

    # ---- the package's scripts without their whole-line comments and blank lines (sync_port.py's lean)

    SCRIPT = ("// a note for us\n\nexport const x = 1;   // after code\n/* more\n   notes */\nexport const t = `\n\n// text\n`;\n")
    LEANED = "export const x = 1;   // after code\nexport const t = `\n\n// text\n`;\n"

    def test_the_packages_scripts_ship_leaned_with_nothing_said(self):
        # (a leaned package was seen in the game 2026-12-24: SHIP_LEANED is on, which the gate reads too)
        self.assertIs(RB.SHIP_LEANED, True)
        write(self.src, {"mod/src/main.ts": self.SCRIPT})
        commit_all(self.src)
        reads = lambda text: "import sys; sys.exit(0 if open('src/main.ts', newline='').read() == %r else 1)" % text
        checks = lambda text: [[PY, "-c", reads(text), "mod check", "--types"], [PY, "-c", reads(text), "mod test"]]
        code, staging = self.release(mod_checks=checks(self.LEANED))
        self.assertEqual(code, 0, self.out)
        self.assertIn("leaned", self.out)
        with zipfile.ZipFile(Path(staging, "out", "wollie.willow-woods_0.2.0.lsmod")) as z:
            self.assertEqual(z.read("src/main.ts").decode(), self.LEANED)
        # the switch off: whole, as before it
        with mock.patch.object(RB, "SHIP_LEANED", False):
            code, staging = self.release(mod_checks=checks(self.SCRIPT))
        self.assertEqual(code, 0, self.out)
        self.assertNotIn("leaned", self.out)
        self.assertEqual(Path(staging, "mod", "src", "main.ts").read_bytes().decode(), self.SCRIPT)

    def test_the_packages_scripts_are_leaned_when_asked(self):
        view = "<Text>\n  // shown\n</Text>;\n"
        write(self.src, {"mod/src/main.ts": self.SCRIPT, "mod/src/view.tsx": "// ours\n\nexport const v = " + view,
                         "mod/README.md": "read me\n\n// not a script\n", "mod/test/a.test.ts": "// a test\n\ntest\n"})
        commit_all(self.src)
        write(self.prep, {"src/lessonEvents.ts": "// made here\n\nexport const L = [];\n"})
        # (Longshot's own checks read the scripts as the package has them; the tests beside them stay whole)
        seen = ("import sys; a = open('src/main.ts', newline='').read(); b = open('src/lessonEvents.ts', newline='').read(); "
                "c = open('test/a.test.ts', newline='').read(); "
                "sys.exit(0 if (a, b, c) == (%r, 'export const L = [];\\n', '// a test\\n\\ntest\\n') else 1)" % self.LEANED)
        code, staging = self.release("--lean", mod_checks=[[PY, "-c", seen, "mod check", "--types"], [PY, "-c", seen, "mod test"]])
        self.assertEqual(code, 0, self.out)
        got = {p: b.decode() for p, b in RB.walk(os.path.join(staging, "mod")).items() if not p.startswith("romfs/")}
        self.assertEqual(got["src/main.ts"], self.LEANED)
        self.assertEqual(got["src/view.tsx"], "export const v = " + view)
        self.assertEqual(got["src/lessonEvents.ts"], "export const L = [];\n")
        self.assertEqual(got["README.md"], "read me\n\n// not a script\n")
        self.assertIn("PASS   the package's scripts leaned, their code the same: 4 scripts", self.out)
        with zipfile.ZipFile(Path(staging, "out", "wollie.willow-woods_0.2.0.lsmod")) as z:
            self.assertEqual(z.read("src/main.ts").decode(), self.LEANED)

    def test_a_leaning_that_changes_the_code_is_refused(self):
        write(self.src, {"mod/src/main.ts": self.SCRIPT})
        commit_all(self.src)
        real = RB.lean
        self.addCleanup(setattr, RB, "lean", real)
        RB.lean = lambda text, jsx=False: real(text, jsx).replace("// text\n", "")
        code, staging = self.release("--lean")
        self.assertEqual(code, 1, self.out)
        self.assertIn("FAIL   the package's scripts leaned, their code the same: src/main.ts", self.out)
        self.assertFalse(os.path.exists(os.path.join(staging, "out", "wollie.willow-woods_0.2.0.lsmod")))

    def test_a_leaning_that_loses_a_notice_or_a_regex_is_refused(self):
        notice = "// Copyright (C) 2026 someone, GNU General Public License\n"
        real = RB.lean
        over = "// the table was changed\n// for Way 2\n"   # (a notice whose words run on over a line's end)
        block = "/* the table was changed\n   for Way 2 */\n"
        for text, lost in ((notice + "f();\n", notice), ("// a\nconst r = /[/]x/;\n", "x"), (over + "f();\n", over),
                           (over + "f();\n", "// for Way 2\n"), (block + "f();\n", block)):
            ship = {"src/a.ts": text.encode(), "src/b.ts": b"// b\ng();\n"}
            with mock.patch.object(RB, "lean", lambda t, jsx=False: real(t, jsx).replace(lost, "")):
                self.assertEqual(RB.lean_scripts(ship)[3], ["src/a.ts"])
            self.assertEqual(ship, {"src/a.ts": text.encode(), "src/b.ts": b"g();\n"}, "left whole")

    # ---- the seven test drivers (player_beta.py's list): left out of the package, refused while shipped code imports one

    def shipped(self, staging):
        return {f["path"] for f in json.loads(Path(staging, "out", "manifest.json").read_text())["files"]}

    def test_planted_drivers_are_left_out(self):
        write(self.src, {"mod/src/drive.ts": "export const drive = 1;\n",
                         "mod/src/jabudrive.ts": 'import { drive } from "./drive.ts";\nexport const j = drive;\n',
                         "mod/src/shopentry.ts": 'import type { DriveTarget } from "./drive.ts";\nexport const s = 1;\n'})
        commit_all(self.src)
        code, staging = self.release()
        self.assertEqual(code, 0, self.out)
        self.assertIn("PASS   test drivers left out: 2: src/drive.ts, src/jabudrive.ts", self.out)
        self.assertIn("PASS   no shipped file imports a test driver", self.out)
        shipped = self.shipped(staging)
        self.assertNotIn("src/drive.ts", shipped)
        self.assertNotIn("src/jabudrive.ts", shipped)
        self.assertIn("src/shopentry.ts", shipped)
        self.assertFalse(os.path.exists(os.path.join(staging, "mod", "src", "drive.ts")))
        with zipfile.ZipFile(Path(staging, "out", "wollie.willow-woods_0.2.0.lsmod")) as z:
            self.assertFalse([n for n in z.namelist() if n.endswith("drive.ts")])

    def test_shipped_import_of_a_driver_refused(self):
        drivers = {"mod/src/" + d: "export const d = 1;\n" for d in RB.DRIVERS}
        for name, text in [
                ("main.ts", 'import { drive, driveTargets } from "./drive.ts";\nexport const x = drive;\n'),
                ("main.ts", 'import {\n  cwDrive,\n} from "./cwdrive.ts";\nexport const x = 1;\n'),
                ("tracker.tsx", 'import { goAllDrive } from "./goalldrive";\nexport const t = 1;\n'),
                ("main.ts", 'const m = await import("./dropsdrive.ts");\n'),
                ("main.ts", 'export * from "./doordrive.ts";\n'),
                ("main.ts", 'export { buyDrive } from "./buydrive.js";\n'),
                ("main.ts", 'import "./jabudrive.ts";\n'),
                ("main.ts", "import { type A, b } from './drive.ts';\n"),
                ("main.ts", 'import { drive } from "../src/drive.ts";\n')]:
            with self.subTest(name=name, text=text):
                write(self.src, drivers)
                write(self.src, {"mod/src/main.ts": "export const x = 1;\n", "mod/src/tracker.tsx": "export const t = 1;\n",
                                 "mod/src/" + name: text})
                commit_all(self.src, "t")
                code, staging = self.release()
                self.assertEqual(code, 1, self.out)
                self.assertRegex(self.out, r"FAIL   no shipped file imports a test driver: src/%s -> src/\w*drive\.ts"
                                 % name.replace(".", r"\."))
                self.assertFalse(os.path.exists(os.path.join(staging, "out", "wollie.willow-woods_0.2.0.lsmod")))

    def test_drivers_from_the_config(self):
        write(self.src, {"mod/src/newdrive.ts": "export const n = 1;\n",
                         "mod/src/main.ts": 'import { n } from "./newdrive.ts";\nexport const x = n;\n'})
        commit_all(self.src)
        code, _ = self.release("--dry-run", drivers=["newdrive.ts"])
        self.assertEqual(code, 1)
        self.assertIn("FAIL   no shipped file imports a test driver: src/main.ts -> src/newdrive.ts", self.out)

    def test_staging_inside_a_repository_refused(self):
        cfg = self.cfg(generate_cmds=self.gen)
        code = self.main("--config", cfg, "release", "--commit", "main", "--prepared", self.prep,
                         "--staging", os.path.join(self.src, "stage"))
        self.assertEqual(code, 2)



class TestParts(unittest.TestCase):
    """More test files than one mod test reads: a command marked in the config ("mod_test_parts") runs them in parts and
    writes down what ran; the builder compares the names itself. Nothing here starts Longshot."""

    COMMIT = "c" * 40
    REAL = {"file": "test/a.test.ts", "name": "real game: a", "status": "skipped", "error": "real game only", "ms": 0}
    # the stand-in for the run in parts: a right answer, then what the case changes in it (`doc`, `parts`, `said`)
    PARTS = textwrap.dedent('''
        import json, os, sys, time
        a = sys.argv[1:]
        proof, commit = a[a.index("--proof") + 1], a[a.index("--commit") + 1]
        real = json.loads(os.environ["PARTS_REAL"])
        names = sorted(os.path.relpath(os.path.join(t, f), ".").replace(os.sep, "/")
                       for t, _, fs in os.walk("test") for f in fs if f.endswith(".test.ts"))
        def said(files, *more):
            tests = [{"file": f, "name": "works", "status": "passed", "error": None, "ms": 1} for f in files] + list(more)
            n = lambda s: sum(1 for t in tests if t["status"] == s)
            return json.dumps({"ok": True, "result": {"passed": n("passed"), "failed": n("failed"),
                                                      "skipped": n("skipped"), "tests": tests}})
        def part(files, claims=None, *more):
            return {"files": files, "claims": claims or files, "exit": 0, "output": said(files, *more)}
        now = time.time()
        half = len(names) // 2
        # (the first file is loaded by the second part's too: it runs there as well and counts for the first alone)
        parts = [part(names[:half], None, real), part(names[:1] + names[half:], names[half:])]
        doc = {"schema": 1, "commit": commit, "folder": os.getcwd(), "began": now, "ended": now, "parts": parts}
        exit = 0
        exec(os.environ.get("PARTS_CASE", ""))
        if doc is not None:
            open(proof, "w", encoding="utf-8").write(doc if isinstance(doc, str) else json.dumps(doc))
        print("all fine, every file was run")
        sys.exit(exit)
    ''')

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="rbparts-")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.co = os.path.join(self.tmp, "co")
        write(self.co, {"mod/test/%s.test.ts" % n: "test\n" for n in ["a"] + ["n%03d" % i for i in range(139)]})
        self.baseline({"test/a.test.ts: real game: a": "skipped", "test/n000.test.ts: works": "passed"})
        self.script = os.path.join(self.tmp, "parts.py")
        Path(self.script).write_text(self.PARTS)
        self.whole = [PY, "-I", self.script, "builder", "mod", "test", "."]

    def baseline(self, tests):
        write(self.co, {"tools/test-baseline.json": json.dumps({"schema": 1, "tests": tests})})

    def checks(self, case="", scan_done=None, **cfg):
        c = {"mod_checks": [[PY, "-c", "pass", "mod check", "--types"], self.whole], "mod_test_parts": [1], **cfg}
        self.R = RB.Report("test")
        env = {"PARTS_CASE": textwrap.dedent(case), "PARTS_REAL": json.dumps(self.REAL)}
        with fixture_env(env), quiet() as out:
            RB.mod_checks(c, self.R, self.co, {}, commit=self.COMMIT, scan_done=scan_done)
        self.out = out.getvalue()
        return self.R.failed

    def refused(self, line, case="", **cfg):
        self.assertTrue(self.checks(case, **cfg), self.out)
        self.assertIn(line, self.out)

    def test_only_split_commands_get_the_scan_signal(self):
        signal = os.path.join(self.tmp, "scan.done")
        self.assertFalse(self.checks("assert a[-2:] == ['--scan-done', %r]" % signal, scan_done=signal), self.out)
        self.assertFalse(self.checks("assert '--scan-done' not in a"), self.out)

    def test_every_file_proven_by_name_passes(self):
        self.assertFalse(self.checks(), self.out)
        self.assertIn("140 test files in 2 parts, each proven by name", self.out)
        self.assertIn("test/a.test.ts: real game: a", self.out)   # (a skipped test is named)

    def test_the_files_whose_tests_may_leave_early_are_counted(self):
        # (a test that only logs it and returns counts as passed: here nothing says it ran)
        self.assertFalse(self.checks(), self.out)
        self.assertIn("0 test files hold a way out for missing data", self.out)
        way = 'if (!world) { log.info("[skip] no %s on this PC"); return; }\n'
        write(self.co, {"mod/test/n001.test.ts": way % "local data" + way % "reference world",
                        "mod/test/n002.test.ts": way % "prepared data",
                        "mod/test/n003.test.ts": 'log.info("[skip] this Longshot fills no preset in itself");\n'})
        self.assertFalse(self.checks(), self.out)
        self.assertIn('2 test files hold a way out for missing data ("[skip] no ...", 3 places): their tests may pass here '
                      'without having run, and only a run with the data proves them: test/n001.test.ts, test/n002.test.ts',
                      self.out)

    def test_an_unmarked_command_over_the_limit_stays_refused(self):
        self.refused("140 test files, and mod test reads 128 without a word of the others", mod_test_parts=[])
        self.refused("140 test files, and mod test reads 128 without a word of the others", mod_test_parts=None)
        # (a mark on another command marks nothing here, and a mark that names no whole mod test is no mark)
        self.refused("140 test files, and mod test reads 128 without a word of the others", mod_test_parts=[0])
        self.refused("mod_test_parts", mod_test_parts=[0])
        for wrong in ([2], [True], ["1"], 1, True):
            self.refused("mod_test_parts", mod_test_parts=wrong)

    def test_a_marked_command_is_read_under_the_limit_too(self):
        for i in range(60, 139):
            os.unlink(os.path.join(self.co, "mod", "test", "n%03d.test.ts" % i))
        self.assertFalse(self.checks(), self.out)
        self.refused("no result file", "doc = None")

    def test_the_names_are_compared_not_a_count(self):
        # one file's tests never ran, another name stands in its place: the count is right
        self.refused("not proven run: test/n138.test.ts", """
            gone = lambda f: "test/zz.test.ts" if f == "test/n138.test.ts" else f
            f = [gone(x) for x in parts[1]["files"]]
            parts[1] = part(f, f[1:])""")
        self.assertIn("unknown: test/zz.test.ts", self.out)
        # left out altogether, though the command says all is fine
        self.refused("not proven run: test/n138.test.ts",
                     "f = parts[1]['files'][:-1]; parts[1] = part(f, f[1:])")
        # named, and no test of it in the tool's own answer
        self.refused("not proven run: test/n138.test.ts", "parts[1]['output'] = said(parts[1]['files'][:-1])")
        # run, and no part answers for it
        self.refused("not proven run: test/n138.test.ts", "parts[1]['claims'] = parts[1]['claims'][:-1]")

    def test_a_file_counts_once(self):
        self.refused("counted twice: test/a.test.ts", "parts[1]['claims'] = parts[1]['files']")
        self.refused("counted twice: test/n000.test.ts", "parts[0]['claims'] = names[:half] + ['test/n000.test.ts']")
        self.refused("twice in part 2: test/n138.test.ts: works",
                     "parts[1]['output'] = said(parts[1]['files'] + ['test/n138.test.ts'])")

    def test_an_unknown_file_is_refused(self):
        self.refused("unknown: test/zz.test.ts", "parts[1]['output'] = said(parts[1]['files'] + ['test/zz.test.ts'])")
        self.refused("unknown: test/zz.test.ts", "parts[1]['files'].append('test/zz.test.ts')")
        self.refused("unknown: test/zz.test.ts", "parts[1]['claims'] = parts[1]['claims'] + ['test/zz.test.ts']")
        # a file of the mod that this part did not hold
        self.refused("part 2 did not hold test/n000.test.ts",
                     "parts[1]['output'] = said(parts[1]['files'] + ['test/n000.test.ts'])")

    def test_a_part_over_the_limit_is_refused(self):
        self.refused("part 1 holds 140 test files", "parts[:] = [part(names, None, real)]")
        self.refused("part 1 holds 129 test files",
                     "parts[:] = [part(names[:129], None, real), part(names[129:])]")
        self.assertFalse(self.checks("parts[:] = [part(names[:128], None, real), part(names[128:])]"), self.out)

    def test_a_part_that_did_not_end_by_itself_is_refused(self):
        self.refused("part 2 exited 1", "parts[1]['exit'] = 1")
        self.refused("part 2 exited None", "parts[1]['exit'] = None")
        self.refused("part 2 exited False", "parts[1]['exit'] = False")
        self.refused("part 2 has no result of its own", "parts[1]['output'] = parts[1]['output'][:-20]")
        self.refused("part 2 has no result of its own", "parts[1]['output'] = ''")
        self.refused("part 2 has no result of its own", "del parts[1]['output']")
        # the tool's own totals are missing, or say another number than its list
        self.refused("part 2 has no result of its own",
                     "o = json.loads(parts[1]['output']); del o['result']['passed']; parts[1]['output'] = json.dumps(o)")
        self.refused("part 2's totals", "o = json.loads(parts[1]['output']); o['result']['passed'] += 1; "
                                        "parts[1]['output'] = json.dumps(o)")

    def test_a_failed_test_is_refused(self):
        bad = "{'file': 'test/a.test.ts', 'name': 'b', 'status': 'failed', 'error': 'x', 'ms': 1}"
        self.refused("failed: test/a.test.ts: b", "parts[0] = part(names[:half], None, real, %s)" % bad)
        # in the copy that another part answers for, too
        self.refused("failed: test/a.test.ts: b", "parts[1] = part(names[:1] + names[half:], names[half:], %s)" % bad)
        # a state nobody knows is no pass, nor is one the tool calls passed and not ok
        odd = bad.replace("'failed'", "'cut short'")
        self.refused("failed: test/a.test.ts: b", "parts[0] = part(names[:half], None, real, %s)" % odd)
        self.refused("failed: test/a.test.ts: b", "parts[0] = part(names[:half], None, real, %s)"
                     % bad.replace("'failed'", "'passed', 'ok': False"))

    def test_only_the_known_real_game_tests_may_be_skipped(self):
        skip = lambda f, n, why: ("parts[0] = part(names[:half], None, real, {'file': %r, 'name': %r, 'status': 'skipped', "
                                  "'error': %r, 'ms': 0})" % (f, n, why))
        self.refused("skipped: test/n001.test.ts: b (no data)", skip("test/n001.test.ts", "b", "no data"))
        # the reason alone is not enough, nor is a known name with another reason
        self.refused("skipped: test/n001.test.ts: b (real game only)", skip("test/n001.test.ts", "b", "real game only"))
        self.refused("skipped: test/a.test.ts: real game: a (no data)", "real['error'] = 'no data'; "
                                                                       "parts[0] = part(names[:half], None, real)")
        # known as passed: skipped now
        self.refused("skipped: test/n000.test.ts: works (real game only)",
                     skip("test/n000.test.ts", "works", "real game only"))
        os.unlink(os.path.join(self.co, "tools", "test-baseline.json"))
        self.refused("skipped: test/a.test.ts: real game: a")

    def test_a_test_named_in_the_config_may_be_skipped_for_its_own_reason_alone(self):
        case = lambda why: ("parts[0] = part(names[:half], None, real, {'file': 'test/n001.test.ts', 'name': 'b', "
                            "'status': 'skipped', 'error': %r, 'ms': 0})" % why)
        named = [["test/n001.test.ts", "b", "no data here"], ["test/n002.test.ts", "works", "no data here"]]
        # (the second one named did run: nothing wrong with that)
        self.assertFalse(self.checks(case("no data here"), mod_test_skips=named), self.out)
        self.assertIn("2 skipped (1 real game only, 1 named in the config)", self.out)
        self.assertIn("mod tests skipped: 2", self.out)
        self.assertIn("test/n001.test.ts: b (no data here)", self.out)
        self.refused("skipped: test/n001.test.ts: b (no data)", case("no data"), mod_test_skips=named)
        self.refused("skipped: test/n001.test.ts: b (real game only)", case("real game only"), mod_test_skips=named)
        self.refused("skipped: test/n001.test.ts: b (no data here)", case("no data here"),
                     mod_test_skips=[["test/n001.test.ts", "c", "no data here"], ["test/n003.test.ts", "b", "no data here"]])
        for wrong in ({"test/n001.test.ts": "b"}, [["test/n001.test.ts", "b"]], ["abc"], [["test/n001.test.ts", "b", ""]]):
            self.refused("mod_test_skips", case("no data here"), mod_test_skips=wrong)

    def test_a_result_file_that_is_missing_cut_or_old_is_refused(self):
        self.refused("no result file", "doc = None")
        self.refused("cannot be read", "doc = json.dumps(doc)[:-30]")
        self.refused("cannot be read", "doc = ''")
        self.refused("cannot be read", "doc = '[]'")
        self.refused("cannot be read", "doc = '{}'")
        self.refused("cannot be read", "doc['parts'] = 'two'")
        self.refused("cannot be read", "doc['parts'] = [1, 2]")
        self.refused("no part", "doc['parts'] = []")
        self.refused("made before this build", "doc['began'] -= 3600")
        self.refused("made before this build", "doc['began'] = None")
        self.refused("ended before it began", "doc['ended'] -= 3600")
        self.refused("another commit", "doc['commit'] = 'd' * 40")
        self.refused("another commit", "del doc['commit']")
        self.refused("another folder", "doc['folder'] = os.path.dirname(os.getcwd())")
        self.refused("another folder", "doc['folder'] = None")

    def test_the_commands_own_end_still_counts(self):
        self.refused("FAIL   Longshot's", "exit = 1")
        self.refused("timed out", "time.sleep(30)", mod_check_timeout=2)


class KeyShapes(unittest.TestCase):
    def test_scanner_sources_and_token_prefixes(self):
        sources = {p.name: p.read_bytes() for p in (Path(RB.__file__), Path(__file__))}
        self.assertEqual(RB.scan_keys(sources), [])
        for prefix in (b"github" + b"_pat_", b"gl" + b"pat-"):
            self.assertEqual(RB.scan_keys({"file": prefix + b"example"}), ["file"])


class GitleaksReviewed(unittest.TestCase):
    """a find is let past only as the one reviewed text, whole, in its own file: anything else stays a leak"""
    PATH, NAME = next(iter(RB.GITLEAKS_REVIEWED))
    LINE = '{"op": "set", "key": "%s", "path": "SubFlowList"}'

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = tmp.name

    def report(self, path, line, value, wide=0, n=1, rule="generic-api-key"):
        """the find as gitleaks 8 writes it: from the k of key to the quote after the text; one higher after line 1"""
        write(self.root, {path: "{}\n" * (n - 1) + line + "\n"})
        k = line.index(value) - len('key": "') + 1 + (n > 1)
        return {"RuleID": rule, "File": os.path.join(self.root, *path.split("/")), "StartLine": n,
                "StartColumn": k, "EndColumn": k + len('key": "') + len(value) + wide}

    # (made up, and in two pieces: this file is public too, and gitleaks reads it)
    SECRET = "zq81LmX0vT" + "bn37KpWd55"

    def find(self, *a, **kw):
        return RB.gitleaks_reviewed(self.report(*a, **kw), self.root)

    def test_the_reviewed_name_and_nothing_else(self):
        line = self.LINE % self.NAME
        self.assertEqual(self.find(self.PATH, line, self.NAME), self.NAME)
        self.assertEqual(self.find(self.PATH, line, self.NAME, n=3), self.NAME)
        other = "Npc_Goron_DaruniaJr_Adult_C1C2C3C4C5_TTTT0"
        self.assertIsNone(self.find(self.PATH, self.LINE % other, other), "another text")
        self.assertIsNone(self.find("src/a.ts", line, self.NAME), "another file")
        self.assertIsNone(self.find(self.PATH, line, self.NAME, rule="private-key"), "another rule")
        self.assertEqual(self.find(self.PATH, line, self.NAME, wide=7), self.NAME)
        self.assertIsNone(self.find(self.PATH, line, self.NAME, wide=9), "more than the name was found")
        secret = self.SECRET
        self.assertIsNone(self.find(self.PATH, '{"key": "%s", "token": "%s"}' % (secret, self.NAME), secret), "a secret beside the name")
        self.assertIsNone(self.find(self.PATH, self.LINE % (self.NAME + secret), self.NAME + secret), "a secret that begins with the name")
        self.assertIsNone(self.find(self.PATH, self.LINE % (self.NAME + "9x"), self.NAME + "9x"), "the name and two letters more")
        self.assertIsNone(RB.gitleaks_reviewed({"RuleID": "generic-api-key", "File": "nowhere"}, "."), "a find that can't be read")

    def said(self, finds, args=None, code=3):
        """what the step says of a report"""
        def run(cmd, **kw):
            Path(cmd[cmd.index("--report-path") + 1]).write_text(json.dumps(finds))
            return subprocess.CompletedProcess(cmd, code, "", "")
        R = types.SimpleNamespace(rows=[], said=[])
        for word in ("ok", "review", "fail"):
            setattr(R, word, lambda step, detail="", word=word: R.said.append(word))
        with mock.patch.object(RB.subprocess, "run", run):
            RB.gitleaks({"gitleaks": __file__}, R, "gitleaks", args or ["dir", self.root], self.root)
        self.assertEqual(len(R.said), 1)
        return R.said[0]

    def test_the_step(self):
        name = self.report(self.PATH, self.LINE % self.NAME, self.NAME)
        secret = self.report("src/a.ts", 'const a = {"key": "%s"}' % self.SECRET, self.SECRET)
        self.assertEqual(self.said([], code=0), "ok")
        self.assertEqual(self.said([name]), "review")
        self.assertEqual(self.said([name, name]), "review")
        self.assertEqual(self.said([name, secret]), "fail", "one of two is a leak")
        self.assertEqual(self.said([secret, name]), "fail")
        self.assertEqual(self.said([]), "fail", "leaks told, none in the report")
        self.assertEqual(self.said(None), "fail", "a report that is no list")
        self.assertEqual(self.said([name], args=["git", self.root]), "fail", "a commit's scan has no reviewed names")
        self.assertEqual(self.said([], code=1), "fail", "gitleaks did not run")


class PlayerSources(unittest.TestCase):
    def stage(self):
        root = Path(__file__).resolve().parents[1]
        return {p.relative_to(root).as_posix(): p.read_bytes()
                for p in [root / "mod.toml", *(root / "src").glob("*.ts*")] if p.name not in RB.DRIVERS}

    def test_player_controls(self):
        ship = self.stage()
        original = RB.tomllib.loads(ship["mod.toml"].decode())
        tests = {r["id"] for r in original["settings"] if "(tests)" in r["label"]}
        self.assertEqual(len(tests), 20)   # (seedPickTest: the Seed number's Random draws, 12-20; saveFolderTest: the save folder played in, 12-23)
        original["settings"] = [r for r in original["settings"] if r["id"] not in tests]
        RB.player_sources(ship)
        manifest = RB.tomllib.loads(ship["mod.toml"].decode())
        self.assertEqual(tests.intersection(r["id"] for r in manifest["settings"]), set())
        self.assertEqual(original, manifest)
        for key in tests:
            self.assertEqual([p for p, data in ship.items() if f'get("{key}")'.encode() in data], [], key)

    def test_missing_all_main_markers(self):
        ship = self.stage()
        ship["src/main.ts"] = b"".join(line for line in ship["src/main.ts"].splitlines(True) if b"@driver-" not in line)
        with self.assertRaises(RB.Bad):
            RB.player_sources(ship)

    def test_changed_test_controls(self):
        ship = self.stage()
        ship["mod.toml"] = ship["mod.toml"].replace(b'Maps read for chests (tests)', b'Maps')
        with self.assertRaises(RB.Bad):
            RB.player_sources(ship)

    def test_real_driver_free_export(self):
        root = Path(__file__).resolve().parents[1]
        dev = {p.relative_to(root).as_posix(): p.read_bytes() for p in (root / "src").glob("*.ts*")}
        self.assertEqual({Path(x).name for _, x in RB.driver_imports(dev, RB.DRIVERS)}, set(RB.DRIVERS))
        ship = {p: b for p, b in dev.items() if Path(p).name not in RB.DRIVERS}
        RB.player_sources(ship)
        self.assertEqual(RB.driver_imports(ship, RB.DRIVERS), [])
        self.assertNotIn(b"./drive.ts", ship["src/shopentry.ts"], "test type refers to removed driver")
        main = ship["src/main.ts"]
        tracker = ship["src/tracker.tsx"]
        for token in (b"buying()", b"playDrive", b"dropsDrive", b"fixDrive", b"doorDrive", b"cwDrive", b"buyDrive"):
            self.assertNotIn(token, main, token)
        for token in (b"trackerShots", b"shotPick", b"shotZone", b"shotsDrive", b"perfDrive"):
            self.assertNotIn(token, tracker, token)
        # (the seed's own start is left whole: the plan's shelves, and its number, which the sales are kept by)
        for token in (b"startBossDoors(plan.dr)", b"startWarp(plan.dr)", b"shopsInForce(plan.sh, String(plan.seed))",
                      b"startSwaps(plan)", b"startPedestalOf(plan)", b"await dropsHeld(plan, once)"):
            self.assertIn(token, main, token)
        self.assertIn(b"const chosen = zone ?? link ?? list[0].name", b" ".join(tracker.split()))
        self.assertIn(b"c.id === ( pick)", b" ".join(tracker.split()))
        self.assertIn(b"retakeInput()", tracker)
        self.assertIn(b"void playDrive(plan)", dev["src/main.ts"])
        self.assertIn(b"goAllDrive()", dev["src/tracker.tsx"])


    def test_the_markers_are_read_before_the_scripts_are_leaned(self):
        # (a marker is a whole-line comment: leaned first, the test sections would ship)
        ship = {p: b for p, b in self.stage().items() if p != "mod.toml"}
        size = lambda files: sum(len(b) for p, b in files.items() if p.endswith(RB.SCRIPT_EXT))
        first = {p: (RB.lean(b.decode(), p.endswith(".tsx")).encode() if p.endswith(RB.SCRIPT_EXT) else b)
                 for p, b in ship.items()}
        self.assertFalse([p for p, b in first.items() if b"@driver-" in b])
        with self.assertRaisesRegex(RB.Bad, "missing or unexpected driver sections"):
            RB.player_sources(first)
        RB.player_sources(ship)
        before = size(ship)
        self.assertEqual(RB.lean_scripts(ship), (len([p for p in ship if p.endswith(RB.SCRIPT_EXT)]), before, size(ship), []))
        self.assertLess(size(ship), before * 0.8)
        self.assertFalse([p for p, b in ship.items() if b"@driver-" in b])
        self.assertEqual(RB.driver_imports(ship, RB.DRIVERS), [])
        self.assertIn(b"await dropsHeld(plan, once)", ship["src/main.ts"])

    def test_damaged_sections_refused(self):
        key = "src/main.ts"
        original = (Path(__file__).resolve().parents[1] / key).read_bytes()
        for replacement in (b"", b"// @driver-end other", b"// @driver-begin nested"):
            with self.subTest(replacement=replacement), self.assertRaises(RB.Bad):
                RB.player_sources({key: original.replace(b"// @driver-end play-import", replacement)})


class DriverImports(unittest.TestCase):
    def test_what_counts_as_an_import(self):
        files = {"src/drive.ts": b"", "src/overdrive.ts": b"", "src/a.ts": b'import { x } from "./overdrive.ts";\n',
                 "src/b.ts": b'import type { T } from "./drive.ts";\nexport type { U } from "./drive";\n',
                 "src/c.tsx": b"const q = 'see ./drive.ts';\n",
                 "src/d.ts": b'export { y } from "./drive";\n', "src/sub/e.ts": b'import("../drive.ts");\n',
                 "src/f.ts": b'import { z } from "longshot/drive.ts";\n'}
        self.assertEqual(RB.driver_imports(files, ["drive.ts"]), [("src/d.ts", "src/drive.ts"), ("src/sub/e.ts", "src/drive.ts")])


    def test_every_form_that_loads_a_driver_counts(self):
        # (a review's finding) a default import named `type`, a comment inside, and a dynamic import with options were missed
        for text in ['import type from "./drive";\n', 'import /*foo*/ "./drive";\n', 'import("./drive", {});\n',
                     'import type, { A } from "./drive";\n', 'import /* a */ { x } /* b */ from /* c */ "./drive";\n',
                     'import // a\n  { x } from "./drive";\n', 'export * from "./drive";\n',
                     'export * as d from "./drive";\n', 'export {x} from "./drive";\n',
                     'const d = require("./drive");\n', 'const d = require ( "./drive" , ) ;\n',
                     'import d = require("./drive");\n', 'const d = await import(`./drive`);\n',
                     'const d = await import(`./drive.ts`, { with: {} });\n', 'const m = `./drive${".ts"}`;\n',
                     'const p = "./drive"; import(p);\n', 'const r = /x/; import { x } from "./drive";\n',
                     'const s = "a\\"b"; import "./drive";\n']:
            with self.subTest(text=text):
                files = {"src/drive.ts": b"", "src/a.ts": text.encode()}
                self.assertEqual(RB.driver_imports(files, ["drive.ts"]), [("src/a.ts", "src/drive.ts")])

    def test_only_a_whole_type_only_import_or_comment_is_passed_over(self):
        for text in ['import type { A } from "./drive";\n', 'import type {\n  A,\n  B,\n} from "./drive.ts";\n',
                     'export type { A } from "./drive";\n', 'import type /* c */ { A } /* d */ from "./drive";\n',
                     '// import { x } from "./drive";\n', '/* import "./drive"; */\n', 'const q = "see ./drive.ts";\n',
                     'const t = `see ${"x"} ./drive`;\n', 'import { x } from "longshot/drive";\n']:
            with self.subTest(text=text):
                files = {"src/drive.ts": b"", "src/a.ts": text.encode()}
                self.assertEqual(RB.driver_imports(files, ["drive.ts"]), [])


class ShippedText(unittest.TestCase):
    """This repository's own files as player-repo mode ships them (tracked, less EXCLUDE): no key shape (the scan once
    failed on KEY_SHAPES's own definition here) and no private pointer of the kinds the private config fails on. Each
    pattern below is written in pieces, so this file passes its own check."""
    PRIVATE = {
        "share/ pointers": r"hookshot[/\\]share|\bshare/[\w.-]+\.(md|txt|json)|share/" "research|share/" "way2",
        "source folder": "way2" "-port",
        "Way 1 folder": "hookshot" "-longshot-mod",
        "agent folders": r"\.co" "dex|" r"\.cl" "aude",
        "agent name": r"\bco" r"dex\b",
        "private notes": "HAND" "OFF|MORN" "ING-|BOARD" r"\.md|TEST-" "SHEET",
        "unpublished note": "local" " only|never" " pushed",
        "email shape": r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}",
        "board rows": r"\bB-0[0-9]{3}\b",
        "home folder": "[~]/",
    }

    def shipped(self):
        root = Path(__file__).resolve().parents[2]
        r = subprocess.run(["git", "-C", str(root), "ls-files", "-z"], capture_output=True)
        if r.returncode:
            self.skipTest("not in a git checkout")
        paths = [p for p in r.stdout.decode("utf-8").split("\0") if p and not RB.matches(p, RB.EXCLUDE)]
        self.assertIn("mod/tools/release_build.py", paths)
        return {p: (root / p).read_bytes() for p in paths if (root / p).is_file()}

    def test_tests_of_unpublished_files_alone_stay_out(self):
        # (each is in this repository under the name EXCLUDE has, so a file moved or renamed is seen here)
        root, shipped = Path(__file__).resolve().parents[2], self.shipped()
        alone = [p for p in RB.EXCLUDE if "/" in p and not p.endswith("/")]
        self.assertEqual(alone, ["logic/test/bad_arrangements.json", "logic/test/bad_arrangements.ts",
                                 "mod/tools/test_agents_md.py", "mod/tools/test_pots_back.py", "mod/tools/test_pot_pairs.py"])
        for p in alone:
            self.assertTrue((root / p).is_file(), p)
            self.assertNotIn(p, shipped)
        self.assertIn("logic/test/unit.ts", shipped)

    def test_key_shapes_still_caught(self):
        for planted in ("github" "_pat_11ABCDEFG", "glp" "at-abcdefghij", "gh" "p_" + "a1B2" * 5, "xo" "xb-123"):
            self.assertTrue(RB.KEY_SHAPES.search(planted.encode()), planted)

    def test_our_pictures_hold_pixels_only(self):
        # (the pictures the scans let past by their hash: no text, no metadata, nothing but a picture's own chunks)
        pics = {p: b for p, b in self.shipped().items() if hashlib.sha256(b).hexdigest() in RB.PICTURES}
        self.assertEqual(len(pics), len(RB.PICTURES))
        for p, b in pics.items():
            self.assertEqual(b[:8], b"\x89PNG\r\n\x1a\n", p)
            at, kinds = 8, set()
            while at < len(b):
                n = int.from_bytes(b[at:at + 4], "big")
                kinds.add(b[at + 4:at + 8])
                at += 12 + n
            self.assertEqual(at, len(b), p)
            self.assertLessEqual(kinds, {b"IHDR", b"sRGB", b"gAMA", b"pHYs", b"IDAT", b"IEND"}, p)

    def test_no_key_shape_ships(self):
        self.assertEqual(RB.scan_keys(self.shipped()), [])

    def test_no_private_pointer_ships(self):
        pats = [{"label": k, "regex": v, "fail": True} for k, v in self.PRIVATE.items()]
        files = self.shipped()
        # (our reviewed models and images hold numbers and pixels alone, tools/test_models.py: left out, as the gate does)
        ours = RB.reviewed_models(files)
        self.assertGreater(len(ours), 0)
        files = {p: b for p, b in files.items() if p not in ours}
        hits = {lab: n for lab, n, _, _ in RB.scan_private(files, pats) if n}
        where = sorted({p for p, b in files.items() if os.path.basename(p) != "LICENSE"
                        and hashlib.sha256(b).hexdigest() not in RB.PICTURES
                        for v in self.PRIVATE.values() if re.search(v, b.decode("utf-8", "replace"), re.I)})
        self.assertEqual(hits, {}, where[:10])

    def test_refused_names_still_refused(self):
        for p in ("HAND" "OFF-x.md", "notes/TEST-" "SHEET-a.md", ".co" "dex/x", "a/.cl" "aude/b", "x/BOA" "RD.md"):
            self.assertTrue(RB.matches(p, RB.REFUSE), p)


class ShippedManifest(unittest.TestCase):
    """the mod's own mod.toml passes the release's version-pin row (the mod id is another branch's change)"""

    def test_mod_toml_pins_longshot(self):
        toml = (Path(__file__).resolve().parents[1] / "mod.toml").read_bytes()
        R = RB.Report("t")
        with quiet():
            RB.check_manifest(R, toml, "", "any/id")
        pin = [r for r in R.rows if r[1].startswith("version pin")]
        self.assertEqual([r[0] for r in pin], ["PASS"], pin)


class PrivateInBinaries(unittest.TestCase):
    """The private-detail scan reads a binary (a patch) as its printable runs of 4+ bytes: two printable bytes among
    compressed ones are no pointer (the 12-20 release run failed on a tilde and a slash inside two patches), a path written into a
    binary still is. The literals are in pieces so this file passes the scan itself."""
    PATS = [{"label": "home", "regex": "[~]/", "fail": True},
            {"label": "users", "regex": r"c:[/\\]+users", "fail": True},
            {"label": "name", "regex": r"\bzanzibar\b", "fail": True}]

    def uses(self, data):
        return {lab: n for lab, n, _, _ in RB.scan_private({"romfs/a.lspatch": data}, self.PATS)}

    def test_short_printable_bytes_in_a_patch_pass(self):
        self.assertEqual(self.uses(b"\x00\x98~" b"/\x93\xb4\xa0~" b"/p\xde"), {"home": 0, "users": 0, "name": 0})

    def test_a_path_or_name_in_a_patch_fails(self):
        self.assertEqual(self.uses(b"\x00\x01C:" b"/Us" b"ers/zanzibar/x\x00\x98"), {"home": 0, "users": 1, "name": 1})
        self.assertEqual(self.uses(b"\xff\xfe" b"~" b"/notes \xff"), {"home": 1, "users": 0, "name": 0})

    def test_compressed_private_paths(self):
        for encoding, lead in [("utf-8", b""), ("utf-16le", b""), ("utf-16le", b"x")]:
            with self.subTest(encoding=encoding, lead=lead):
                marker = "NarrowExamplePath" + "zz" * 35
                data = lead + (marker + "/folder").encode(encoding) * 10
                path = "romfs/a.lspatch"
                patch = lspatch.make(b"base", data)
                additions = {}
                sizes = RB.stored_sizes({path: patch}, additions)
                self.assertEqual(sizes[0]["stored"], len(data))
                self.assertNotIn(marker, str(sizes))
                patterns = [{"label": "example", "regex": marker, "fail": True}]
                self.assertGreater(RB.scan_private(additions, patterns)[0][1], 0)

    def test_utf8_path_in_binary(self):
        data = b"\xff" + ("~" "/\u00e9tudes").encode() + b"\x00"
        self.assertEqual(self.uses(data)["home"], 1)

    def test_text_read_whole(self):
        self.assertEqual(self.uses(b"see ~" b"/x"), {"home": 1, "users": 0, "name": 0})
        self.assertEqual(self.uses("caf\u00e9 by Zanzibar".encode()), {"home": 0, "users": 0, "name": 1})


class OwnModels(unittest.TestCase):
    """Our own models and images ship by the reviewed file's hash alone; any other binary file is refused as before."""
    def shapes(self, **files):
        return RB.scan_shapes({p.replace("__", "/"): b for p, b in files.items()})[0]

    def test_only_the_reviewed_files(self):
        mod = Path(RB.__file__).resolve().parents[1]
        ours = {p: (mod / p).read_bytes() for p in ("models/ring_forest.lsmesh", "skins/ring_forest_ao.png")}
        self.assertEqual(RB.scan_shapes(ours)[0], [])
        self.assertEqual(RB.scan_shapes({"mod/" + p: b for p, b in ours.items()})[0], [])
        for p, b in ours.items():
            self.assertTrue(RB.full_match(p, RB.ALLOW), p)
            self.assertIn("not the reviewed", RB.scan_shapes({p: b + b"x"})[0][0])
            self.assertIn("not the reviewed", RB.scan_shapes({"skins/other.png": b})[0][0])
            self.assertEqual(len(RB.scan_shapes({"src/x.ts": b})[0]), 1)
        # (the private-detail scan leaves out these alone)
        self.assertEqual(RB.reviewed_models(ours), set(ours))
        self.assertEqual(RB.reviewed_models({p: b + b"x" for p, b in ours.items()} | {"src/x.png": b""}), set())
        self.assertFalse(RB.full_match("skins/a/b.png", RB.ALLOW))
        self.assertFalse(RB.full_match("models/x.bfres", RB.ALLOW))

    def test_the_byte_scan_leaves_out_the_reviewed_files_alone(self):
        # (one mesh and one image of ours met the game's files 6.7 million times by chance in 2% of them: runs of 16
        #  bytes of floats and pixels. The byte scan cannot judge them, nor finish; their review is the hash)
        mod = Path(RB.__file__).resolve().parents[1]
        ours = {p: (mod / p).read_bytes() for p in ("models/ring_forest.lsmesh", "skins/ring_forest_ao.png")}
        files = {**ours, "skins/other.png": b"x", "models/ring_fire.lsmesh": b"changed", "src/a.ts": b""}
        self.assertEqual(RB.scan_excludes(files),
                         ["--exclude", "models/ring_forest.lsmesh", "--exclude", "skins/ring_forest_ao.png"])
        self.assertEqual(RB.scan_excludes({"src/a.ts": b""}), [])


class Limits(unittest.TestCase):
    def test_script_limit_and_names(self):
        R = RB.Report("t")
        with quiet():
            RB.index_limits(R, {"src/big.ts": b"x" * (2 << 20), "src/AUX.ts": b"", "src/a.TS": b"", "src/A.ts": b"",
                                "data/x.zip": b""})
        bad = [r for r in R.rows if r[0] == "FAIL"]
        self.assertEqual(len(bad), 2)
        self.assertIn("AUX.ts", bad[1][2])
        self.assertIn("differ by case only", bad[1][2])
        self.assertIn("archive", bad[1][2])

    def test_script_headroom_review(self):
        R = RB.Report("t")
        with quiet():
            RB.index_limits(R, {"src/big.ts": b"x" * int(1.95 * (1 << 20))})
        self.assertFalse(R.failed)
        self.assertTrue(any(r[0] == "REVIEW" and "90%" in r[1] for r in R.rows))


if __name__ == "__main__":
    unittest.main()
