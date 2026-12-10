"""A review of one commit of the Longshot port, run after each commit (the owner, 2026-12-09: "a bot that will check our
work when we do something", as Longshot's BeanBot reviews a pull request). It changes nothing in the checkout:

1. the quick checks of the parts the commit changed: the mod's check and tests (willow-woods/), the tools' tests
   (longshot-mod/tools/), the coverage table's, and the repository's game-free checks (tests/run_all.py) for the seed
   maker and the tests;
2. a fresh review by Claude Code (the desktop app's own `claude`), read-only, against longshot-mod/REVIEW-RULES.md;
3. the report in <the main checkout>/share/reviews/<date>-<commit>.md, and a line in share/reviews/INDEX.md.

  py -I longshot-mod/tools/review_commit.py [COMMIT]          review it now (HEAD when left out)
  py -I longshot-mod/tools/review_commit.py --spawn COMMIT    the same in the background (the git hook's)
  options: --no-ai, --no-tests

No game run: the scenarios are the test copy's and need the game. A review a minute or two after the commit, one at a
time (a lock in share/reviews). REVIEW_SKIP=1 in the environment skips it (the hook's), for a burst of commits."""
import argparse
import datetime
import glob
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
MOD_REPO = os.path.dirname(HERE)            # (longshot-mod)
CHECKOUT = os.path.dirname(MOD_REPO)        # (the worktree)
RULES = os.path.join(MOD_REPO, "REVIEW-RULES.md")
LLVM = "C:/Users/beerc/Hookshot/llvm-mingw/bin"
DIFF_MOST = 150_000                          # (characters of the diff handed to the review)
AI_TIMEOUT = 20 * 60
# (checks of tests/run_all.py that fail on this PC whatever the commit: an engine helper llvm-mingw does not build here,
#  2026-12-09; listed as known, not as the commit's)
KNOWN_FAILING = {"tests/test_fastfp_fma.py", "tests/test_fpx_sticky.py", "tests/test_spawn_emit.py", "tests/test_hookshot_ctl.py"}


def git(*args):
    return subprocess.run(["git", "-C", CHECKOUT] + list(args), capture_output=True, text=True, encoding="utf-8",
                          errors="replace").stdout


def out_dir():
    common = git("rev-parse", "--path-format=absolute", "--git-common-dir").strip()
    return os.path.join(os.path.dirname(common), "share", "reviews")


def newest(pattern):
    found = sorted(glob.glob(pattern), key=os.path.getmtime)
    return found[-1] if found else None


def run(name, cmd, cwd, timeout=900, env=None):
    """(name, passed, the last lines it printed)"""
    t = time.time()
    try:
        p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace",
                           timeout=timeout, env=env)
        text, ok = (p.stdout or "") + (p.stderr or ""), p.returncode == 0
    except subprocess.TimeoutExpired:
        text, ok = "timed out after %d s" % timeout, False
    except OSError as e:
        text, ok = "could not start: %s" % e, False
    lines = [l for l in text.splitlines() if l.strip()]
    return name, ok, lines, time.time() - t


def checks(files):
    done = []
    mod = os.path.join(MOD_REPO, "willow-woods")
    if any(f.startswith("longshot-mod/willow-woods/") for f in files):
        longshot = newest(os.path.join(os.environ.get("LOCALAPPDATA", ""), "Longshot", "data", "versions", "*", "Longshot.exe"))
        if longshot:
            done.append(run("the mod's check", [longshot, "mod", "check"], mod, 300))
            done.append(run("the mod's tests", [longshot, "mod", "test"], mod, 600))
        else:
            done.append(("the mod's check", False, ["Longshot.exe not found"], 0))
    py = [sys.executable, "-I"]
    if any(f.startswith("longshot-mod/tools/") or f.startswith("longshot-mod/scenarios/scn_lib") for f in files):
        done.append(run("the runner's tests", py + ["tools/test_run_tools.py"], MOD_REPO))
        done.append(run("the seed tools' tests", py + ["tools/test_seed_tools.py"], MOD_REPO))
    if any(f.endswith("ww_coverage.toml") or f.startswith("longshot-mod/tools/ww_coverage") for f in files):
        done.append(run("the coverage table's test", py + ["tools/test_ww_coverage.py"], MOD_REPO))
    if any(f.startswith("tools/rando/") or f.startswith("tests/") for f in files):
        env = dict(os.environ)
        env["PATH"] = LLVM + os.pathsep + env.get("PATH", "")
        name, ok, lines, secs = run("the repository's checks (tests/run_all.py)", py + ["-B", "tests/run_all.py"], CHECKOUT, 1800, env)
        failed = sorted({l.split()[2] for l in lines if l.startswith("FAIL") and len(l.split()) > 2})
        new = [f for f in failed if f not in KNOWN_FAILING]
        summary = [l for l in lines if " passed, " in l][-1:]
        done.append((name, not new, summary + (["failing, not known before: " + ", ".join(new)] if new else [])
                     + (["known to fail on this PC: " + ", ".join(sorted(set(failed) & KNOWN_FAILING))] if set(failed) & KNOWN_FAILING else []), secs))
    return done


def claude_exe():
    base = os.path.join(os.environ.get("APPDATA", ""), "Claude", "claude-code")
    return newest(os.path.join(base, "*", "*", "claude.exe"))


def ai_review(sha):
    exe = claude_exe()
    if not exe:
        return None, "the desktop app's Claude Code was not found (%APPDATA%/Claude/claude-code)"
    rules = open(RULES, encoding="utf-8").read()
    show = git("show", "--stat", "--patch", "--format=commit %H%nauthor %an <%ae>%n%n%B", sha)
    if len(show) > DIFF_MOST:
        show = show[:DIFF_MOST] + "\n\n[the diff goes on: %d characters left out; read the files for the rest]\n" % (len(show) - DIFF_MOST)
    prompt = ("You review one commit of the Willow Woods randomizer's Longshot port, in this checkout, as a careful second "
              "reader who did not write it. Read the rules below, then the commit. Read any file of the checkout you need "
              "(the code around the change, the tests); change nothing. Report only real problems with the change, each "
              "checked against the code, in the rules' format. Keep it short.\n\n=== RULES ===\n" + rules +
              "\n\n=== THE COMMIT ===\n" + show)
    cmd = [exe, "-p", "--output-format", "text", "--permission-mode", "default",
           "--allowedTools", "Read", "Grep", "Glob", "Bash(git show:*)", "Bash(git log:*)", "Bash(git diff:*)",
           "--disallowedTools", "Edit", "Write", "NotebookEdit"]
    try:
        p = subprocess.run(cmd, input=prompt, cwd=CHECKOUT, capture_output=True, text=True, encoding="utf-8",
                           errors="replace", timeout=AI_TIMEOUT)
    except subprocess.TimeoutExpired:
        return None, "the review took over %d minutes: stopped" % (AI_TIMEOUT // 60)
    text = (p.stdout or "").strip()
    if p.returncode != 0 or not text:
        return None, "the review failed (%d): %s" % (p.returncode, ((p.stderr or "") + text)[-600:])
    return text, None


def verdict(text):
    for line in reversed((text or "").splitlines()):
        if "verdict" in line.lower():
            for v in ("Needs changes", "Look at it", "OK"):
                if v.lower() in line.lower():
                    return v
    return "?"


def review(sha, ai=True, tests=True):
    out = out_dir()
    os.makedirs(out, exist_ok=True)
    lock = os.path.join(out, ".lock")
    for _ in range(3600):   # (one review at a time: wait up to an hour for the one before)
        try:
            os.close(os.open(lock, os.O_CREAT | os.O_EXCL))
            break
        except FileExistsError:
            if time.time() - os.path.getmtime(lock) > 3 * 3600:
                os.remove(lock)   # (a review that died)
            time.sleep(1)
    try:
        full = git("rev-parse", sha).strip()
        subject = git("log", "-1", "--format=%s", full).strip()
        files = [f for f in git("show", "--name-only", "--format=", full).splitlines() if f.strip()]
        done = checks(files) if tests else []
        text, err = ai_review(full) if ai else (None, "left out (--no-ai)")
        stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
        name = "%s-%s.md" % (datetime.datetime.now().strftime("%Y%m%d-%H%M"), full[:8])
        lines = ["# Review of %s: %s" % (full[:8], subject), "", "%s, %d files changed." % (stamp, len(files)), "",
                 "## Checks", ""]
        if not done:
            lines.append("None for these files (or left out).")
        for cname, ok, out_lines, secs in done:
            lines.append("- **%s**: %s (%d s)" % (cname, "passed" if ok else "FAILED", secs))
            lines += ["  - " + l[:300] for l in out_lines[-6:]] if (not ok or len(out_lines) <= 3) else ["  - " + out_lines[-1][:300]]
        lines += ["", "## Claude's review", "", text if text else "(none: %s)" % err, ""]
        open(os.path.join(out, name), "w", encoding="utf-8", newline="\n").write("\n".join(lines))
        failed = [c for c, ok, _, _ in done if not ok]
        row = "| %s | %s | %s | %s | %s | [%s](%s) |\n" % (stamp, full[:8], subject[:80].replace("|", "/"), verdict(text) if text else "-",
                                                         "FAILED: " + ", ".join(failed) if failed else "passed", name, name)
        index = os.path.join(out, "INDEX.md")
        if not os.path.exists(index):
            open(index, "w", encoding="utf-8", newline="\n").write("# Commit reviews\n\n| When | Commit | What | Verdict | Checks | Report |\n|---|---|---|---|---|---|\n")
        open(index, "a", encoding="utf-8", newline="\n").write(row)
        print("review written: %s (%s; checks %s)" % (os.path.join(out, name), verdict(text) if text else "no review",
                                                     "failed: " + ", ".join(failed) if failed else "passed"))
    finally:
        try:
            os.remove(lock)
        except OSError:
            pass


def main():
    p = argparse.ArgumentParser()
    p.add_argument("commit", nargs="?", default="HEAD")
    p.add_argument("--spawn", action="store_true", help="run in the background and return at once (the git hook's)")
    p.add_argument("--no-ai", action="store_true")
    p.add_argument("--no-tests", action="store_true")
    a = p.parse_args()
    if os.environ.get("REVIEW_SKIP") == "1":
        return 0
    sha = git("rev-parse", a.commit).strip()
    if not sha:
        sys.exit("no such commit: %s" % a.commit)
    if a.spawn:
        out = out_dir()
        os.makedirs(out, exist_ok=True)
        log = open(os.path.join(out, "last-run.log"), "a", encoding="utf-8")
        flags = 0x00000008 | 0x00000200 if os.name == "nt" else 0   # (DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
        subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), sha] + (["--no-ai"] if a.no_ai else []) +
                         (["--no-tests"] if a.no_tests else []), cwd=CHECKOUT, stdout=log, stderr=log,
                         stdin=subprocess.DEVNULL, creationflags=flags, close_fds=True)
        return 0
    review(sha, ai=not a.no_ai, tests=not a.no_tests)
    return 0


if __name__ == "__main__":
    sys.exit(main())
