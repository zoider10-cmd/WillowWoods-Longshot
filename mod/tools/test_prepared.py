"""The fingerprint of the prepared files (prepared.py, tools/prepared.json), on made-up files: no game, no network.
Run python -I -B mod/tools/test_prepared.py -v"""
import ast
import contextlib
import hashlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
try:
    import prepared as P
except ModuleNotFoundError:
    P = None

FIXED = """export const OWNER = { rando_hints: 1 };
export const PINNED: Readonly<Record<string, number>> = {
  rando_open_door: 2,   // a note
};
export const BUILT: Readonly<Record<string, number>> = { rando_gerudo_guards: 1, rando_shops: 1 };
"""
LESSONS = "// Local data. Never commit.\nexport const LESSONS = [] as const;\n"


def sha(data):
    return hashlib.sha256(data).hexdigest()


class Base(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(P, "nothing writes or compares a fingerprint of the prepared files: an older build's whole "
                                "set is taken with newer code, and nobody is told")
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.mod = self.root / "mod"
        self.write("tools/target.json", json.dumps({"rando_commit": "c1"}))
        for name in P.MAKERS:
            self.write("mod/tools/" + name, "one\ntwo\n")
        self.write("mod/mod.toml", 'id = "a/b"\nname = "n"\n')
        self.write("mod/src/fixed.ts", FIXED)
        self.write("mod/data/fixes.json", '{"a": 1}')
        self.write("mod/data/fixes_typed.json", "[1]")
        self.write("mod/src/lessonEvents.ts", LESSONS)
        self.write("mod/romfs/Event/A.bfevfl.zs.lspatch", b"patch a")
        self.write("mod/romfs/Pack/B.pack.zs.lspatch", b"patch b")
        self.write_list()

    def write(self, name, data):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data if isinstance(data, bytes) else data.encode("utf-8"))

    def write_list(self):
        settings = [P.settings_of(self.mod)] if hasattr(P, "settings_of") else []
        doc = P.document(P.files_of(self.mod), P.makers_of(self.mod / "tools"),
                         {"rando_commit": "c1", "rando_seed.py": "00"}, *settings)
        self.write("tools/prepared.json", P.text_of(doc))

    def wrong(self, *parts):
        state, said = P.check(self.root)
        self.assertEqual(state, P.WRONG, said)
        for part in (*parts, P.COMMAND):
            self.assertIn(part, said)
        return said


class Check(Base):
    def test_the_set_the_list_names_is_right(self):
        state, said = P.check(self.root)
        self.assertEqual(state, P.RIGHT, said)
        self.assertIn("5 files", said)

    def test_an_old_file_is_named_with_the_one_command(self):
        for name in ("romfs/Event/A.bfevfl.zs.lspatch", "data/fixes.json", "data/fixes_typed.json", "src/lessonEvents.ts"):
            with self.subTest(name):
                was = (self.mod / name).read_bytes()
                self.write("mod/" + name, was.replace(b"a", b"b").replace(b"1", b"2"))
                said = self.wrong("mod/" + name, "1 of 5")
                self.assertNotIn("Pack/B", said)
                self.write("mod/" + name, was)
        self.assertEqual(P.check(self.root)[0], P.RIGHT)

    def test_a_whole_older_set_is_wrong_although_it_agrees_with_itself(self):
        self.write("mod/romfs/Event/A.bfevfl.zs.lspatch", b"older a")
        self.write("mod/data/fixes.json", '{"a": 0}')
        self.wrong("2 of 5", "mod/data/fixes.json", "mod/romfs/Event/A.bfevfl.zs.lspatch")

    def test_a_missing_and_an_unlisted_file(self):
        os.remove(self.mod / "romfs/Pack/B.pack.zs.lspatch")
        self.write("mod/romfs/Pack/Old.pack.zs.lspatch", b"old")
        self.wrong("missing: mod/romfs/Pack/B.pack.zs.lspatch", "not in the list: mod/romfs/Pack/Old.pack.zs.lspatch")

    def test_many_are_counted_and_not_all_written_out(self):
        for n in range(40):
            self.write("mod/romfs/N%02d.lspatch" % n, b"x")
        said = self.wrong("40 ")
        self.assertLess(len(said), 1200)

    def test_a_tool_that_makes_the_set_changed_and_the_set_not_made_again(self):
        """the files and the list are both the old tool's: they agree, and the cure is in neither"""
        self.write("mod/tools/qol_fixes.py", "one\nthree\n")
        self.wrong("mod/tools/qol_fixes.py")

    def test_line_ends_and_the_comment_line_are_no_difference(self):
        self.write("mod/tools/qol_fixes.py", "one\r\ntwo\r\n")
        self.write("mod/src/lessonEvents.ts", LESSONS.replace("\n", "\r\n"))
        self.assertEqual(P.check(self.root)[0], P.RIGHT)
        self.write("mod/src/lessonEvents.ts", LESSONS.split("\n", 1)[1])   # (leaned, as a package ships it)
        self.assertEqual(P.check(self.root)[0], P.RIGHT)

    def test_another_seed_maker_in_the_target_wants_a_new_set(self):
        self.write("tools/target.json", json.dumps({"rando_commit": "c2"}))
        self.wrong("c2")

    def test_the_mods_id_and_the_settings_the_fixes_are_made_for_decide_bytes_too(self):
        self.write("mod/mod.toml", 'id = "a/c"\nname = "n"\n')
        self.wrong("mod id", "a/c")
        self.write("mod/mod.toml", 'id = "a/b"\nname = "another name"\n')   # (nothing of the set hangs on the rest)
        self.write("mod/src/fixed.ts", FIXED.replace("rando_hints: 1", "rando_hints: 2").replace("\n", "\r\n"))
        self.assertEqual(P.check(self.root)[0], P.RIGHT)
        self.write("mod/src/fixed.ts", FIXED.replace("rando_gerudo_guards: 1", "rando_gerudo_guards: 0"))
        self.wrong("rando_gerudo_guards")

    def test_another_zstandard_is_named_when_the_bytes_differ_and_only_then(self):
        """the patches are compressed: another library may write other bytes that make the same files"""
        doc = json.loads((self.root / "tools/prepared.json").read_text(encoding="utf-8"))
        doc["zstandard"] = "0.1 (zstd 1.0.0)"
        self.write("tools/prepared.json", json.dumps(doc))
        self.assertEqual(P.check(self.root)[0], P.RIGHT)
        self.write("mod/romfs/Event/A.bfevfl.zs.lspatch", b"other")
        self.wrong("0.1 (zstd 1.0.0)", "zstandard")

    def test_a_pc_without_the_game_is_told_not_checked_never_right(self):
        shutil.rmtree(self.mod / "romfs")
        os.remove(self.mod / "src/lessonEvents.ts")
        for text in (None, "null\n"):   # (sync_port.py's stand-ins where nothing was made)
            for name in ("data/fixes.json", "data/fixes_typed.json"):
                (self.mod / name).unlink(missing_ok=True)
                if text:
                    self.write("mod/" + name, text)
            state, said = P.check(self.root)
            self.assertEqual(state, P.NOT_CHECKED, said)
            self.assertIn("NOT CHECKED", said)
            self.assertNotIn("right", said)
        # (what needs no game file is compared even so: the list is older than the sources, whoever finds it)
        self.write("mod/tools/qol_fixes.py", "one\nthree\n")
        self.wrong("no prepared files here", "mod/tools/qol_fixes.py")
        self.write("mod/tools/qol_fixes.py", "one\ntwo\n")
        self.write("mod/src/fixed.ts", FIXED.replace("rando_shops: 1", "rando_shops: 0"))
        self.wrong("no prepared files here", "rando_shops")
        self.write("mod/src/fixed.ts", FIXED)
        self.write("mod/data/fixes.json", "{}")   # (a part of a set is a wrong set, not an absent one)
        self.assertEqual(P.check(self.root)[0], P.WRONG)

    def test_no_list_is_not_checked_and_a_broken_one_is_wrong(self):
        self.write("tools/prepared.json", "{")
        self.assertEqual(P.check(self.root)[0], P.WRONG)
        os.remove(self.root / "tools/prepared.json")
        state, said = P.check(self.root)
        self.assertEqual(state, P.NOT_CHECKED, said)
        self.assertIn("tools/prepared.json", said)

    def test_the_command_line_tells_the_three_apart_by_its_exit(self):
        def run(*argv):
            with contextlib.redirect_stdout(io.StringIO()) as out:
                code = P.main(["check", "--root", str(self.root), *argv])
            return code, out.getvalue().strip().splitlines()[-1]
        code, last = run()
        self.assertEqual((code, last.split(":")[0]), (0, "PREPARED right"))
        other = self.root / "elsewhere"
        shutil.copytree(self.mod, other)
        (other / "data/fixes.json").write_text("{}", encoding="utf-8")
        code, last = run("--mod", str(other))
        self.assertEqual((code, last.split(":")[0]), (1, "PREPARED wrong"))
        os.remove(self.root / "tools/prepared.json")
        code, last = run()
        self.assertEqual((code, last.split(":")[0]), (3, "PREPARED not checked"))


class Make(Base):
    """`make` runs the two making tools and writes the list; the tools played by stand-ins"""

    def setUp(self):
        super().setUp()
        self.rando = self.root / "rando"
        self.write("rando/rando_seed.py", "X = 1\n")
        self.write("rando/evfl/__init__.py", "E = 1\n")
        self.write("rando/README.md", "no part of the making\n")
        self.romfs = self.root / "game"
        self.romfs.mkdir()
        doc = json.loads((self.root / "tools/prepared.json").read_text(encoding="utf-8"))
        doc["seed_maker"].update({"rando_seed.py": sha(b"X = 1\n"), "evfl/__init__.py": sha(b"E = 1\n")})
        self.write("tools/prepared.json", P.text_of(doc))
        self.before = (self.root / "tools/prepared.json").read_bytes()
        self.calls, self.breaks = [], None

    def play(self, cmd, **kw):
        cmd = [str(c) for c in cmd]
        tool = next(Path(c).name for c in cmd if c.endswith(".py"))
        self.calls.append((tool, cmd))
        if tool == self.breaks:
            return subprocess.CompletedProcess(cmd, 1)
        if tool == "make_song_events.py":
            Path(cmd[cmd.index("--out") + 1]).write_text("export const LESSONS = [2];\n", encoding="utf-8")
        else:
            self.write("mod/romfs/Pack/B.pack.zs.lspatch", b"new patch b")
        return subprocess.CompletedProcess(cmd, 0)

    def make(self, *more):
        with mock.patch.object(P.subprocess, "run", self.play), contextlib.redirect_stdout(io.StringIO()) as out:
            code = P.main(["make", "--root", str(self.root), "--rando", str(self.rando), "--romfs", str(self.romfs), *more])
        return code, out.getvalue()

    def test_it_makes_all_writes_the_list_and_says_what_changed(self):
        code, said = self.make()
        self.assertEqual(code, 0, said)
        self.assertEqual([t for t, _ in self.calls], ["make_song_events.py", "make_fixes.py"])
        self.assertIn("[2]", (self.mod / "src/lessonEvents.ts").read_text(encoding="utf-8"))
        self.assertNotEqual((self.root / "tools/prepared.json").read_bytes(), self.before)
        self.assertEqual(P.check(self.root)[0], P.RIGHT)
        self.assertIn("mod/romfs/Pack/B.pack.zs.lspatch", said)
        self.assertNotIn("Event/A", said)

    def test_the_fast_road_leaves_the_scan_out_and_says_so(self):
        _, said = self.make()
        fixes = self.calls[1][1]
        self.assertIn("--no-scan", fixes)
        self.assertNotIn("--without-whole-files", fixes)
        self.assertIn("NOT SCANNED", said)
        self.assertIn("release_build.py", said)
        self.calls.clear()
        _, said = self.make("--scan")
        self.assertNotIn("--no-scan", self.calls[1][1])
        self.assertNotIn("NOT SCANNED", said)

    def test_a_making_that_fails_writes_no_list_and_leaves_the_lessons(self):
        for self.breaks in ("make_song_events.py", "make_fixes.py"):
            code, said = self.make()
            self.assertEqual(code, 1, said)
            self.assertEqual((self.root / "tools/prepared.json").read_bytes(), self.before)
            self.assertEqual((self.mod / "src/lessonEvents.ts").read_text(encoding="utf-8"), LESSONS)

    def test_another_seed_maker_than_the_targets_makes_nothing(self):
        self.write("rando/rando_seed.py", "X = 2\n")
        code, said = self.make()
        self.assertEqual((code, self.calls), (1, []), said)
        self.assertIn("c1", said)
        self.write("tools/target.json", json.dumps({"rando_commit": "c2"}))   # (the target moved: a new one is wanted)
        self.assertEqual(self.make()[0], 0)
        self.assertEqual(P.check(self.root)[0], P.RIGHT)

    def test_the_old_seed_maker_is_not_stamped_with_the_new_commit(self):
        """the target moved and --rando still names the old folder"""
        self.write("tools/target.json", json.dumps({"rando_commit": "c2"}))
        code, said = self.make()
        self.assertEqual((code, self.calls), (1, []), "the old seed maker's set is listed as c2's\n" + said)
        for part in ("c1", "c2", "--same-seed-maker"):
            self.assertIn(part, said)
        self.assertEqual((self.root / "tools/prepared.json").read_bytes(), self.before)
        self.write("rando/README.md", "changed\n")
        self.assertEqual(self.make()[0], 1)
        self.assertEqual(self.make("--same-seed-maker")[0], 0)   # (a commit that left rando_seed.py as it was)
        self.assertEqual(P.check(self.root)[0], P.RIGHT)

    def seed_maker(self):
        return json.loads((self.root / "tools/prepared.json").read_text(encoding="utf-8"))["seed_maker"]

    def test_the_flow_library_is_part_of_the_seed_maker(self):
        """evfl/ writes the flows' bytes: another one under the same commit is another seed maker"""
        self.assertEqual(self.make()[0], 0)
        self.assertEqual(self.seed_maker(), {"rando_commit": "c1", "rando_seed.py": sha(b"X = 1\n"), "evfl/__init__.py": sha(b"E = 1\n")})
        for name, text in (("rando/evfl/__init__.py", "E = 0\n"), ("rando/evfl/more.py", "M = 1\n")):
            with self.subTest(name):
                self.calls.clear()
                was = (self.root / name).read_bytes() if (self.root / name).is_file() else None
                self.write(name, text)
                code, said = self.make()
                self.assertEqual((code, self.calls), (1, []), "another evfl/ is listed as c1's\n" + said)
                self.assertIn(name[len("rando/"):], said)
                self.write(name, was) if was else os.remove(self.root / name)

    def test_a_wrong_seed_maker_in_the_list_is_replaced_by_name_with_a_reason(self):
        self.write("rando/rando_seed.py", "X = 2\n")   # (the right one; the list holds a wrong one under the same commit)
        code, said = self.make()
        self.assertEqual((code, self.calls), (1, []), said)
        self.assertIn("--replace-seed-maker", said, "nothing but a hand edit puts the list right")
        for empty in ("", "   ", "because"):
            code, said = self.make("--replace-seed-maker", empty)
            self.assertEqual((code, self.calls), (1, []), said)
        why = "the listed one was made from an old folder"
        self.assertEqual(self.make("--replace-seed-maker", why)[0], 0)
        self.assertEqual((self.seed_maker()["rando_seed.py"], self.seed_maker()["replaced"]), (sha(b"X = 2\n"), why))
        self.assertEqual(P.check(self.root)[0], P.RIGHT)
        self.assertEqual(self.make()[0], 0)
        self.assertEqual(self.seed_maker()["replaced"], why, "the next making forgets the reason")
        self.write("tools/target.json", json.dumps({"rando_commit": "c2"}))
        self.write("rando/rando_seed.py", "X = 3\n")
        self.assertEqual(self.make()[0], 0)
        self.assertNotIn("replaced", self.seed_maker())   # (another commit's seed maker: it replaced nothing)

    def test_a_copy_without_our_tools_folder_gets_no_list(self):
        shutil.rmtree(self.root / "tools")
        code, said = self.make()
        self.assertEqual(code, 0, said)
        self.assertFalse((self.root / "tools").exists())
        self.assertIn("no list", said)


class ThisCheckout(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(P, "no prepared.py")

    def test_every_tool_the_making_loads_is_in_the_makers(self):
        """a module the makers import, in this folder, that is not in MAKERS: a change in it would not ask for a new set"""
        # (release_build.py and scan_shipped.py judge what may ship, not what is made)
        judges = {"release_build.py", "scan_shipped.py"}
        for name in [n for n in P.MAKERS if n.endswith(".py")]:
            tree = ast.parse((HERE / name).read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                names = ([a.name for a in node.names] if isinstance(node, ast.Import)
                         else [node.module] if isinstance(node, ast.ImportFrom) and node.module else [])
                for m in names:
                    file = m.split(".")[0] + ".py"
                    if (HERE / file).is_file() and file not in judges:
                        self.assertIn(file, P.MAKERS, "%s loads %s" % (name, file))

    def test_the_committed_list_is_whole_and_holds_hashes_alone(self):
        path = HERE.parents[1] / "tools" / "prepared.json"
        if not path.is_file():
            self.skipTest("this copy has no tools/prepared.json")
        doc = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(sorted(doc), ["about", "files", "made_with", "seed_maker", "settings", "zstandard"])
        self.assertLessEqual({"data/fixes.json", "data/fixes_typed.json", "src/lessonEvents.ts"}, set(doc["files"]))
        self.assertGreater(len([n for n in doc["files"] if n.endswith(".lspatch")]), 100)
        self.assertEqual(sorted(doc["made_with"]), sorted(P.MAKERS))
        self.assertLessEqual({"rando_seed.py", "evfl/__init__.py", "evfl/evfl.py", "evfl/container.py"}, set(doc["seed_maker"]))
        for value in [*doc["files"].values(), *doc["made_with"].values(),
                      *[v for k, v in doc["seed_maker"].items() if k.endswith(".py")]]:
            self.assertRegex(value, r"^[0-9a-f]{64}$")


if __name__ == "__main__":
    unittest.main()
