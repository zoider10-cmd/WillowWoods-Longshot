"""Checks of tools/pr_ready.py on a made-up Longshot repository, with no game: python -I -B tools/test_pr_ready.py

A tiny git repository stands in for a Longshot worktree: a main with a scripts/check_pr_description.py naming its
GAME_PATHS (as Longshot's does, a tuple plus MOD_CODE) and a few authors, then a fix branch on it. Each case changes
the branch and reads what pr_ready says: the authors, the game files, the in-game note, the checks' JSON from
longshot_checks_compare.py, and the draft.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pr_ready as pr  # noqa: E402

FAILS = []


def need(ok, what):
    if not ok:
        FAILS.append(what)
        print("FAIL: " + what)


def git(repo, *args, who=("Claude", "noreply@anthropic.com"), committer=None):
    committer = committer or who
    env = dict(os.environ, GIT_AUTHOR_NAME=who[0], GIT_AUTHOR_EMAIL=who[1], GIT_COMMITTER_NAME=committer[0],
               GIT_COMMITTER_EMAIL=committer[1], GIT_CONFIG_NOSYSTEM="1", HOME=repo, XDG_CONFIG_HOME=repo)
    p = subprocess.run(["git", "-C", repo, "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false"] + list(args),
                       capture_output=True, text=True, env=env)
    if p.returncode:
        raise RuntimeError("git %s: %s" % (args, p.stderr))
    return p.stdout


def write(repo, path, data):
    full = os.path.join(repo, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "wb") as f:
        f.write(data if isinstance(data, bytes) else data.encode("utf-8"))


def commit(repo, msg, files, who=("Claude", "noreply@anthropic.com"), committer=None):
    for path, data in files.items():
        write(repo, path, data)
        git(repo, "add", "-f", path)
    git(repo, "commit", "-q", "-m", msg, who=who, committer=committer)


CHECKER = '''"""a stand-in for Longshot's"""
import sys
MOD_CODE = ("docs/modding/examples/",)
GAME_PATHS = ("game/", "host/") + MOD_CODE
print("::notice::Work in progress (stand-in)")
'''


def make_repo(root):
    repo = os.path.join(root, "longshot")
    os.makedirs(repo)
    git(repo, "init", "-q", "-b", "main")
    commit(repo, "chore: the checker", {"scripts/check_pr_description.py": CHECKER}, who=("llun", "llun@x"))
    commit(repo, "feat(game): sound", {"game/sound.rs": "fn a() {}\n"}, who=("llun", "llun@x"))
    commit(repo, "fix(game): sound again", {"game/sound.rs": "fn a() { b() }\n"}, who=("erlo68", "erlo@x"))
    commit(repo, "docs: readme", {"docs/readme.md": "hi\n"}, who=("HumanBean", "hb@x"))
    git(repo, "checkout", "-q", "-b", "fix/sound")
    return repo


def run(repo, *args):
    out = os.path.join(os.path.dirname(repo), "draft.md")
    import io
    import contextlib
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = pr.main([repo, "--checks", "skip", "--out", out] + list(args))
    with open(out, encoding="utf-8") as f:
        return code, buf.getvalue(), f.read()


def test_clean_fix(root):
    repo = make_repo(root)
    commit(repo, "test(game): the sound gate (#3716)", {"game/tests/sound_test.rs": "#[test] fn t() {}\n"})
    commit(repo, "fix(game): the sound gate holds (#3716)", {"game/sound.rs": "fn a() { c() }\n"})
    code, text, body = run(repo, "--tested-in-game", "Windows 11, RX 9070 XT: held Fast-forward, sound kept up")
    need(code == 0, "a clean branch with its note passes (got %d):\n%s" % (code, text))
    need("every commit is Claude's" in text, "authors all Claude's")
    need("Game files: none found" in text, "no game files")
    need("given, for 2 file(s)" in text, "the note covers the game files")
    need("Title: fix(game): the sound gate holds (#3716)" in text, "the title is the fix's, not the test's")
    need("Fixes #3716" in body, "the draft names the issue")
    need("erlo68 and llun" in body, "credits the authors of the file it changes (not the docs' author): " +
         body[body.find("This builds"):][:120])
    need("HumanBean" not in body, "no credit for a file it doesn't touch")
    need(body.rstrip().endswith(pr.CLAUDE_LINE), "the draft ends with the Claude Code line")
    need("- [x] A fix: a game-free test" in body, "the fix's test box ticked")
    need("Nothing was pushed or posted." in text, "says it sent nothing")


def test_not_claude(root):
    repo = make_repo(root)
    commit(repo, "fix(game): x", {"game/x.rs": "1\n"}, who=("Owner Name", "owner@example.com"))
    commit(repo, "fix(game): y", {"game/y.rs": "1\n"}, committer=("Owner Name", "owner@example.com"))
    code, text, _ = run(repo, "--tested-in-game", "yes")
    need(code == 1, "commits not Claude's fail")
    need("author is Owner Name" in text and "committer is Owner Name" in text,
         "both the author and the committer are named:\n" + text)


def test_game_files(root):
    repo = make_repo(root)
    commit(repo, "fix: oops", {
        "romfs/Actor/link.bfres": b"\0\1\2",            # a game folder
        "user/slot_00/progress.sav": b"\0",              # a player's save
        "docs/user/guide.md": "fine\n",                  # docs/user/ is source
        "assets/saves/kokiri/slot_00/progress.sav": b"\0",   # the allowed place: a warning
        "notes/big.txt": "x" * (pr.BIG + 10),            # too big
        "prod.keys": "k\n",                               # keys
    })
    code, text, body = run(repo)
    need(code == 1, "game files fail")
    for p in ("romfs/Actor/link.bfres", "user/slot_00/progress.sav", "notes/big.txt", "prod.keys"):
        need("   - " + p in text, "names " + p + ":\n" + text)
    need("   - docs/user/guide.md" not in text, "docs/user/ is not a game folder")
    need("(look) assets/saves/kokiri/slot_00/progress.sav" in text, "a save in assets/saves is a warning")
    need("- [ ] No game files" in body, "the game files box left unticked")


def test_in_game_note(root):
    repo = make_repo(root)
    commit(repo, "fix(mods): example", {"docs/modding/examples/a.lua": "x\n"})
    code, text, _ = run(repo)
    need(code == 1 and "--tested-in-game" in text, "a mod example (MOD_CODE) wants the note:\n" + text)
    repo2 = make_repo(os.path.join(root, "b"))
    commit(repo2, "docs: words", {"docs/more.md": "x\n"})
    code, text, _ = run(repo2)
    need(code == 0 and "not needed" in text, "a docs change needs no note:\n" + text)
    need(pr.game_paths(repo)[0] == ("game/", "host/", "docs/modding/examples/"), "GAME_PATHS read from the repo")


def test_main_moved(root):
    repo = make_repo(root)
    commit(repo, "docs: words", {"docs/more.md": "x\n"})
    git(repo, "checkout", "-q", "main")
    commit(repo, "feat: later", {"docs/later.md": "x\n"}, who=("llun", "llun@x"))
    git(repo, "checkout", "-q", "fix/sound")
    code, text, _ = run(repo, "--base", "main")
    need(code == 1 and "rebase" in text, "main moved on: rebase:\n" + text)


def test_compare_json():
    clean = {"version": 1, "verdict": "clean", "branch": {"passed": 900, "failed": 90},
             "main": {"commit": "abcdef123456", "failed": 90, "cached": True}, "caused": [], "flaky": [],
             "also_on_main": [{"name": "tests/test_a.py"}] * 90, "fixed": ["tests/test_b.py"], "main_is_base": True,
             "error": None}
    ok, lines = pr.read_compare(json.dumps(clean))
    need(ok and any("90 fail on main too" in ln for ln in lines) and any("test_b" in ln for ln in lines),
         "a clean compare passes and says what main fails: %s" % lines)
    caused = dict(clean, verdict="caused", caused=[{"name": "tests/test_c.py", "status": "FAIL", "detail": "boom",
                                                     "reruns": ["FAIL"] * 3}], main_is_base=False)
    ok, lines = pr.read_compare(json.dumps(caused))
    need(not ok and any("tests/test_c.py" in ln and "boom" in ln for ln in lines)
         and any("rebase" in ln for ln in lines), "a caused failure fails and is named: %s" % lines)
    ok, lines = pr.read_compare(json.dumps(dict(clean, verdict="broken", error="mise missing")))
    need(not ok and "mise missing" in lines[0], "a broken run fails")
    ok, _ = pr.read_compare("not json")
    need(not ok, "output that isn't JSON fails")


def test_reasons():
    need(pr.game_file_reason("builder/crates/longshot-builder/src/a.rs") is None, "the builder crate is source")
    need(pr.game_file_reason("tests/fsr4_tune/layer.spv") is None, "a hand-made .spv is only a warning")
    need(pr.game_file_reason("work/gen/x.ll") is not None, "work/ is the builder's")
    need(pr.game_file_reason("a/b/longshot_vk_pipelines.bin") is not None, "a pipeline cache")
    need(pr.game_file_reason("x/exefs/main") is not None, "exefs")


def main():
    if not shutil.which("git"):
        print("SKIP: no git")
        return 0
    root = tempfile.mkdtemp(prefix="pr_ready_test_")
    try:
        for i, t in enumerate((test_clean_fix, test_not_claude, test_game_files, test_in_game_note, test_main_moved)):
            t(os.path.join(root, str(i)))
        test_compare_json()
        test_reasons()
    finally:
        shutil.rmtree(root, ignore_errors=True)
    print("%d failed" % len(FAILS) if FAILS else "ok: pr_ready")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
