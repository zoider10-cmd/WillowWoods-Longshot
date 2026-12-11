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
time (a lock in share/reviews). REVIEW_SKIP=1 in the environment skips it (the hook's), for a burst of commits.

A check that fails is reported with its exit code, stdout and stderr; one that fails in under 2 s with nothing printed
(ended from outside rather than failed) is run once more, and the report says so. A failed review by Claude is tried
once more, and the report and INDEX say why there is none. Its tests: python -I tools/test_review_commit.py"""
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
                          errors="replace", creationflags=CHILD_FLAGS).stdout


def out_dir():
    common = git("rev-parse", "--path-format=absolute", "--git-common-dir").strip()
    return os.path.join(os.path.dirname(common), "share", "reviews")


def newest(pattern):
    found = sorted(glob.glob(pattern), key=os.path.getmtime)
    return found[-1] if found else None


# (on Windows each check and the review run in the review's own hidden console. Spawned DETACHED, as before 2026-12-10,
#  the review had no console, so each python.exe or claude.exe it started got a new console of its own, a window that
#  could be closed or handed to Windows Terminal, and a check ended that way came back FAILED in 0 s with no output, or
#  the review with exit code 3221225786 = 0xC000013A)
CREATE_NO_WINDOW = 0x08000000
CREATE_NEW_PROCESS_GROUP = 0x00000200
CHILD_FLAGS = CREATE_NO_WINDOW if os.name == "nt" else 0
SPAWN_FLAGS = CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
QUICK = 2.0                                  # (a check failing faster than this with no output is run once more)
KEEP_LINES = 80                              # (of a failing check's stdout and of its stderr, in the report)
AI_RETRY_WAIT = 5

KNOWN_CODES = {0xC000013A: "the process was ended from outside: Ctrl+C or its console window closed",
               0xC0000005: "the process crashed (access violation)",
               0xC0000409: "the process crashed (stack buffer overrun)"}


def code_words(rc):
    """An exit code in words: 3221225786 -> '3221225786 (0xC000013A: the process was ended from outside: ...)'"""
    if rc is None:
        return "none (it did not finish)"
    u = rc & 0xFFFFFFFF
    if u > 0xFFFF:
        words = KNOWN_CODES.get(u)
        return "%d (0x%08X%s)" % (rc, u, ": " + words if words else "")
    return "%d" % rc


class Check:
    """One check's run: what a report needs of it, a failure's whole output kept."""

    def __init__(self, name, ok, lines, secs, rc=0, stdout="", stderr="", notes=None):
        self.name, self.ok, self.lines, self.secs = name, ok, lines, secs
        self.rc, self.stdout, self.stderr = rc, stdout, stderr
        self.notes = list(notes or [])
        self.first = None                    # (the first try, when the check was run twice)


def _text(b):
    return b.decode("utf-8", "replace") if isinstance(b, bytes) else (b or "")


def run(name, cmd, cwd, timeout=900, env=None):
    t = time.time()
    env = dict(os.environ if env is None else env)
    env["PYTHONUNBUFFERED"] = "1"            # (a python check ended from outside still leaves what it printed)
    try:
        p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace",
                           timeout=timeout, env=env, stdin=subprocess.DEVNULL, creationflags=CHILD_FLAGS)
        out, err, rc = p.stdout or "", p.stderr or "", p.returncode
    except subprocess.TimeoutExpired as e:
        out, err, rc = _text(e.stdout), _text(e.stderr) + "\n[timed out after %d s]" % timeout, None
    except OSError as e:
        out, err, rc = "", "could not start: %s" % e, None
    lines = [l for l in (out + "\n" + err).splitlines() if l.strip()]
    return Check(name, rc == 0, lines, time.time() - t, rc, out, err)


def run_check(name, cmd, cwd, timeout=900, env=None, runner=None):
    """run(), and once more when it failed at once with nothing printed: a check ended from outside, not one that failed.
    The report says so, with the first try's exit code."""
    runner = runner or run
    c = runner(name, cmd, cwd, timeout, env)
    if c.ok or c.secs >= QUICK or c.stdout.strip() or c.stderr.strip():
        return c
    again = runner(name, cmd, cwd, timeout, env)
    again.first = c
    again.notes.append("run twice: the first try failed in %.1f s with no output, exit code %s; the second %s"
                       % (c.secs, code_words(c.rc), "passed" if again.ok else "failed too"))
    return again


def checks(files):
    done = []
    mod = os.path.join(MOD_REPO, "willow-woods")
    if any(f.startswith("longshot-mod/willow-woods/") for f in files):
        longshot = newest(os.path.join(os.environ.get("LOCALAPPDATA", ""), "Longshot", "data", "versions", "*", "Longshot.exe"))
        if longshot:
            done.append(run_check("the mod's check", [longshot, "mod", "check"], mod, 300))
            done.append(run_check("the mod's tests", [longshot, "mod", "test"], mod, 600))
        else:
            done.append(Check("the mod's check", False, [], 0, None, "", "Longshot.exe not found"))
    py = [sys.executable, "-I"]
    if any(f.startswith("longshot-mod/tools/") or f.startswith("longshot-mod/scenarios/scn_lib") for f in files):
        done.append(run_check("the runner's tests", py + ["tools/test_run_tools.py"], MOD_REPO))
        done.append(run_check("the seed tools' tests", py + ["tools/test_seed_tools.py"], MOD_REPO))
    if any(f in ("longshot-mod/tools/review_commit.py", "longshot-mod/tools/test_review_commit.py") for f in files):
        done.append(run_check("the review bot's tests", py + ["tools/test_review_commit.py"], MOD_REPO))
    if any(f.endswith("ww_coverage.toml") or f.startswith("longshot-mod/tools/ww_coverage") for f in files):
        done.append(run_check("the coverage table's test", py + ["tools/test_ww_coverage.py"], MOD_REPO))
    if any(f.startswith("tools/rando/") or f.startswith("tests/") for f in files):
        env = dict(os.environ)
        env["PATH"] = LLVM + os.pathsep + env.get("PATH", "")
        c = run_check("the repository's checks (tests/run_all.py)", py + ["-B", "tests/run_all.py"], CHECKOUT, 1800, env)
        failed = sorted({l.split()[2] for l in c.lines if l.startswith("FAIL") and len(l.split()) > 2})
        new = [f for f in failed if f not in KNOWN_FAILING]
        summary = [l for l in c.lines if " passed, " in l][-1:]
        # (passed when no check failed that is not known to, and the run came to its summary: one ended from outside
        #  has none, and fails)
        c.ok = not new and (c.rc == 0 or bool(summary))
        c.lines = (summary + (["failing, not known before: " + ", ".join(new)] if new else [])
                   + (["known to fail on this PC: " + ", ".join(sorted(set(failed) & KNOWN_FAILING))] if set(failed) & KNOWN_FAILING else []))
        done.append(c)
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
    return ai_tries(lambda: call_claude(cmd, prompt))


def call_claude(cmd, prompt):
    """(the review's text, None, _) or (None, why there is none, whether a second try is worth it)"""
    try:
        p = subprocess.run(cmd, input=prompt, cwd=CHECKOUT, capture_output=True, text=True, encoding="utf-8",
                           errors="replace", timeout=AI_TIMEOUT, creationflags=CHILD_FLAGS)
    except subprocess.TimeoutExpired:
        return None, "it took over %d minutes: stopped" % (AI_TIMEOUT // 60), False
    except OSError as e:
        return None, "Claude Code could not start: %s" % e, False
    text = (p.stdout or "").strip()
    if p.returncode != 0 or not text:
        said = " ".join(((p.stderr or "") + " " + text).split())[-400:]
        return None, "it failed, exit code %s%s" % (code_words(p.returncode), ": " + said if said else ", nothing printed"), True
    return text, None, False


def ai_tries(call, wait=None):
    """The review, tried once more when it failed (not when it timed out or could not start): (text, why there is none)"""
    text, why, again = call()
    if text or not again:
        return text, why
    time.sleep(AI_RETRY_WAIT if wait is None else wait)
    text, why2, _ = call()
    if text:
        return text + "\n\n(the review was tried twice: the first try failed: %s)" % why, None
    return None, "tried twice: %s; then %s" % (why, why2)


def verdict(text):
    for line in reversed((text or "").splitlines()):
        if "verdict" in line.lower():
            for v in ("Needs changes", "Look at it", "OK"):
                if v.lower() in line.lower():
                    return v
    return "?"


def fenced(label, text):
    lines = text.rstrip("\n").splitlines()
    if not any(l.strip() for l in lines):
        return ["  - %s: (empty)" % label]
    cut = len(lines) - KEEP_LINES
    head = ["  - %s%s:" % (label, " (its last %d lines of %d)" % (KEEP_LINES, len(lines)) if cut > 0 else ""), "", "    ```text"]
    return head + ["    " + l.replace("```", "` ` `") for l in lines[-KEEP_LINES:]] + ["    ```", ""]


def check_lines(c):
    """A check in the report: a line or two when it passed; its exit code, stdout and stderr when it failed."""
    lines = ["- **%s**: %s (%.1f s)" % (c.name, "passed" if c.ok else "FAILED", c.secs)]
    lines += ["  - " + n for n in c.notes]
    if c.ok:
        return lines + (["  - " + l[:300] for l in c.lines] if len(c.lines) <= 3 else ["  - " + c.lines[-1][:300]])
    lines += ["  - " + l[:300] for l in c.lines[:6] if l not in c.stdout and l not in c.stderr]   # (a summary of its own)
    lines.append("  - exit code: %s" % code_words(c.rc))
    lines += fenced("stdout", c.stdout) + fenced("stderr", c.stderr)
    if c.first is not None:
        lines.append("  - the first try: exit code %s, %.1f s, stdout %s, stderr %s" % (
            code_words(c.first.rc), c.first.secs, repr(c.first.stdout[-200:]) if c.first.stdout else "empty",
            repr(c.first.stderr[-200:]) if c.first.stderr else "empty"))
    return lines


def write_report(out, full, subject, files, done, text, err):
    """The report file and its INDEX row; the file's name."""
    now = datetime.datetime.now()
    stamp = now.strftime("%Y-%m-%d %H:%M")
    name = "%s-%s.md" % (now.strftime("%Y%m%d-%H%M"), full[:8])
    lines = ["# Review of %s: %s" % (full[:8], subject), "", "%s, %d files changed." % (stamp, len(files)), "",
             "## Checks", ""]
    if not done:
        lines.append("None for these files (or left out).")
    for c in done:
        lines += check_lines(c)
    lines += ["", "## Claude's review", "", text if text else "(none: %s)" % err, ""]
    open(os.path.join(out, name), "w", encoding="utf-8", newline="\n").write("\n".join(lines))
    failed = [c.name + (" (run twice)" if c.first is not None else "") for c in done if not c.ok]
    reran = [c.name for c in done if c.ok and c.first is not None]
    checks_cell = ("FAILED: " + ", ".join(failed) if failed else "passed") + ("; run twice: " + ", ".join(reran) if reran else "")
    why = " ".join((err or "?").replace("|", "/").split())
    row = "| %s | %s | %s | %s | %s | [%s](%s) |\n" % (stamp, full[:8], subject[:80].replace("|", "/"),
                                                     verdict(text) if text else "none: " + why[:160], checks_cell, name, name)
    index = os.path.join(out, "INDEX.md")
    if not os.path.exists(index):
        open(index, "w", encoding="utf-8", newline="\n").write("# Commit reviews\n\n| When | Commit | What | Verdict | Checks | Report |\n|---|---|---|---|---|---|\n")
    open(index, "a", encoding="utf-8", newline="\n").write(row)
    return name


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
        name = write_report(out, full, subject, files, done, text, err)
        failed = [c.name for c in done if not c.ok]
        print("review written: %s (%s; checks %s)" % (os.path.join(out, name), verdict(text) if text else "no review: " + err,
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
        # (its own hidden console, which the checks and claude.exe share: no window anyone can close, and no Ctrl+C from
        #  the terminal that made the commit)
        subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), sha] + (["--no-ai"] if a.no_ai else []) +
                         (["--no-tests"] if a.no_tests else []), cwd=CHECKOUT, stdout=log, stderr=log,
                         stdin=subprocess.DEVNULL, creationflags=SPAWN_FLAGS, close_fds=True)
        return 0
    review(sha, ai=not a.no_ai, tests=not a.no_tests)
    return 0


if __name__ == "__main__":
    sys.exit(main())
