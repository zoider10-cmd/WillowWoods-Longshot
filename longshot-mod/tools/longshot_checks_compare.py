"""Longshot's full checks run on a pull request's checkout and on main, and the failures sorted (2026-12-10).

  python -I tools/longshot_checks_compare.py BRANCH [--main MAIN] [--json] [--markdown] [--reruns 3] [--no-cache]

BRANCH and MAIN are Longshot checkouts: a path, or a folder name under C:/Users/beerc/Tools/longshot-main-src
(MAIN defaults to upstream-main). Each gets `mise run test -- --junit FILE` (every game-free check, --strict), with
this PC's environment for the checks (memory note longshot-contributing-steps): Rust 1.99.1 gnullvm, Longshot's own
llvm-mingw and WinLibs GCC first on PATH, CC=clang, LLVM_NM. The checkouts are only read and run: nothing in them is
changed by this script (the checks themselves write their usual build folders).

Each failure (FAIL or TIMEOUT) on the branch is put in one of three lists:
  caused        fails on the branch, passes on main (or main has no such check), and failed again every time it was
                run alone (--reruns times, default 3): the change caused it
  also_on_main  fails on main too: not the change's (on Windows about 90 checks need Linux tools)
  flaky         fails on the branch, passes on main, but passed at least once run alone (test_image_reaper_threads
                was one)
and `fixed` lists the checks that fail on main and pass on the branch. Main's own failures are run alone too (up to
--reruns times) before main's result is used or cached: one that passes alone is `main_flaky` and counts as a pass
(test_control.py timed out on main once while a game ran), so it cannot hide the same check broken by a branch.

Main's result is cached by main's commit (%LOCALAPPDATA%/hookshot-checks-compare/main-<commit>.json), unless its
checkout has uncommitted changes (mise.lock aside, which `mise install` rewrites) or --no-cache is given.

Output: a plain summary (default), --markdown a block for a pull request's description, --json one JSON object on
stdout (the logs and summary then go to stderr). The exit code: 0 nothing caused, 1 something caused, 2 a run broke
(no results: see the log it names).

The JSON (version 1), for tools/pr_ready.py:
  {"version": 1,
   "verdict": "clean" | "caused" | "broken",
   "branch": {"path", "commit", "passed", "failed", "skipped", "log"},
   "main":   {"path", "commit", "passed", "failed", "skipped", "log", "cached": bool},
   "merge_base": commit or null, "main_is_base": bool or null (false: main moved on since the branch's base),
   "caused":       [{"name", "status", "detail", "reruns": ["FAIL", ...]}],
   "flaky":        [{"name", "status", "detail", "reruns": [...]}],
   "also_on_main": [{"name", "status", "detail"}],
   "fixed":        [name, ...],
   "main_flaky":   [{"name", "status", "detail", "reruns"}],
   "error": text or null}
A name is the check's path as run_all.py gives it (tests/test_x.py); status is FAIL or TIMEOUT; detail is the first
telling line of its output (at most 200 characters); reruns are the statuses of the runs alone, in order (the reruns
stop at the first pass).
"""
import argparse
import datetime
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET

SRC = "C:/Users/beerc/Tools/longshot-main-src"
LOCAL = os.environ.get("LOCALAPPDATA", os.path.expanduser("~/AppData/Local"))
CACHE = os.path.join(LOCAL, "hookshot-checks-compare")
RUST = "1.99.1-x86_64-pc-windows-gnullvm"
WINLIBS = os.path.join(LOCAL, "Microsoft/WinGet/Packages/"
                       "BrechtSanders.WinLibs.POSIX.UCRT_Microsoft.Winget.Source_8wekyb3d8bbwe/mingw64/bin")
LLVM_NM = "C:/Users/beerc/Hookshot/llvm-mingw/bin/llvm-nm.exe"
MISE = os.path.join(LOCAL, "Microsoft/WinGet/Packages/jdx.mise_Microsoft.Winget.Source_8wekyb3d8bbwe/mise/bin/mise.exe")
BAD = ("FAIL", "TIMEOUT")


# ---- the sorting (no processes: tested with fake results) ----

def compare(branch, main, rerun, reruns=3):
    """branch, main: {name: (status, detail)}, status pass/FAIL/TIMEOUT/skip. rerun(name) -> status of one run alone.
    The result's lists, as the JSON gives them (without the runs' heads)"""
    caused, flaky, also, fixed = [], [], [], []
    for name in sorted(branch):
        status, detail = branch[name]
        if status not in BAD:
            continue
        if main.get(name, ("missing", ""))[0] in BAD:
            also.append({"name": name, "status": status, "detail": detail})
            continue
        runs = []
        for _ in range(max(0, reruns)):
            runs.append(rerun(name))
            if runs[-1] == "pass":
                break
        entry = {"name": name, "status": status, "detail": detail, "reruns": runs}
        (flaky if "pass" in runs else caused).append(entry)
    for name in sorted(main):
        if main[name][0] in BAD and branch.get(name, ("missing", ""))[0] == "pass":
            fixed.append(name)
    return {"caused": caused, "flaky": flaky, "also_on_main": also, "fixed": fixed}


def settle_main(main, rerun, reruns=3):
    """Main's failures run alone: one that passes is flaky on main and counts as a pass. (results, flaky list)"""
    settled, flaky = dict(main), []
    for name in sorted(main):
        status, detail = main[name]
        if status not in BAD:
            continue
        runs = []
        for _ in range(max(0, reruns)):
            runs.append(rerun(name))
            if runs[-1] == "pass":
                break
        if "pass" in runs:
            settled[name] = ("pass", "")
            flaky.append({"name": name, "status": status, "detail": detail, "reruns": runs})
    return settled, flaky


def first_detail(text):
    """The first telling line of a check's output"""
    lines = [ln.strip() for ln in (text or "").splitlines() if ln.strip()]
    for ln in lines:
        if ln.startswith(("Traceback", "File ", "raise ")):   # (a Python traceback's frames: its last line says why)
            continue
        if re.search(r"error|assert|fail|panicked|not found|missing|timed out|expired", ln, re.I):
            return ln[:200]
    return (lines[-1] if lines else "")[:200]


def read_junit(path):
    """run_all.py's --junit file: {name: (status, detail)}"""
    out = {}
    for case in ET.parse(path).getroot().iter("testcase"):
        name = case.get("name")
        if case.find("skipped") is not None:
            out[name] = ("skip", case.find("skipped").get("message", ""))
        elif case.find("failure") is not None:
            f = case.find("failure")
            out[name] = (f.get("message") or "FAIL", first_detail(f.text))
        else:
            out[name] = ("pass", "")
    return out


def counts(results):
    st = [s for s, _ in results.values()]
    return {"passed": st.count("pass"), "failed": sum(s in BAD for s in st), "skipped": st.count("skip")}


def verdict(report):
    if report.get("error"):
        return "broken"
    return "caused" if report["caused"] else "clean"


# ---- the output ----

def _short(c):
    return (c or "?")[:9]


def summary(r):
    """Plain words"""
    b, m = r["branch"], r["main"]
    out = ["Longshot's checks: %s (%s) against main %s (%s)" % (b["path"], _short(b.get("commit")), m["path"],
                                                               _short(m.get("commit")))]
    if r.get("error"):
        return "\n".join(out + ["Could not compare: " + r["error"]])
    out.append("  branch: %(passed)d passed, %(failed)d failed, %(skipped)d skipped" % b)
    out.append("  main:   %(passed)d passed, %(failed)d failed, %(skipped)d skipped" % m
               + ("  (from the cache)" if m.get("cached") else ""))
    if r.get("main_is_base") is False:
        out.append("  Note: main has moved on since the branch's base (%s): a difference may be main's newer "
                   "commits, not the change." % _short(r.get("merge_base")))
    if r["caused"]:
        out.append("The change caused %d failure(s) (failed every time run alone):" % len(r["caused"]))
        out += ["  %s %s: %s" % (e["status"], e["name"], e["detail"]) for e in r["caused"]]
    else:
        out.append("The change caused no failures.")
    if r["flaky"]:
        out.append("Flaky (failed in the full run, passed run alone): "
                   + ", ".join("%s (%s)" % (e["name"], " ".join(e["reruns"])) for e in r["flaky"]))
    out.append("Failing on main too (not the change's): %d" % len(r["also_on_main"]))
    if r.get("main_flaky"):
        out.append("Flaky on main (failed in main's full run, passed alone): "
                   + ", ".join(e["name"] for e in r["main_flaky"]))
    if r["fixed"]:
        out.append("Failing on main, passing here: " + ", ".join(r["fixed"]))
    return "\n".join(out)


def markdown(r):
    """A block for a pull request's description"""
    b, m = r["branch"], r["main"]
    if r.get("error"):
        return "**Checks (`mise run test`):** could not compare: %s" % r["error"]
    out = ["**Checks (`mise run test`, Windows):** %s, compared with main `%s`." % (
        "nothing this change caused" if not r["caused"] else "**%d failure(s) this change caused**" % len(r["caused"]),
        _short(m.get("commit")))]
    out.append("")
    out.append("| | passed | failed | skipped |")
    out.append("|---|---|---|---|")
    out.append("| this branch `%s` | %d | %d | %d |" % (_short(b.get("commit")), b["passed"], b["failed"], b["skipped"]))
    out.append("| main `%s` | %d | %d | %d |" % (_short(m.get("commit")), m["passed"], m["failed"], m["skipped"]))
    if r["caused"]:
        out.append("")
        out.append("Caused by the change (failed each time run alone):")
        out += ["- `%s` %s: %s" % (e["name"], e["status"], e["detail"].replace("|", "\\|")) for e in r["caused"]]
    if r["flaky"]:
        out.append("")
        out.append("Flaky here (failed in the full run, passed alone): "
                   + ", ".join("`%s`" % e["name"] for e in r["flaky"]) + ".")
    if r["also_on_main"]:
        out.append("")
        out.append("<details><summary>%d failing on main too</summary>\n"
                   % len(r["also_on_main"]))
        out += ["- `%s`" % e["name"] for e in r["also_on_main"]]
        out.append("\n</details>")
    return "\n".join(out)


# ---- running the checks ----

def checkout(arg):
    p = arg if (os.path.isabs(arg) or os.sep in arg or "/" in arg) else os.path.join(SRC, arg)
    p = os.path.abspath(p)
    if not os.path.isfile(os.path.join(p, "tests", "run_all.py")):
        sys.exit("longshot_checks_compare: %s is not a Longshot checkout (no tests/run_all.py)" % p)
    return p


def git(where, *args):
    r = subprocess.run(["git", "-C", where] + list(args), capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else None


def dirty(where):
    out = git(where, "status", "--porcelain", "--untracked-files=no") or ""
    return [ln for ln in out.splitlines() if ln and not ln.endswith("mise.lock")]


def check_env(where):
    """This PC's environment for the checks (memory note longshot-contributing-steps)"""
    env = dict(os.environ)
    if sys.platform != "win32":
        return env
    first = []
    own = os.path.join(where, "tools", "llvm-mingw", "bin")
    store = sorted(glob.glob(os.path.join(LOCAL, "longshot-dev", "tools-store", "*", "tools", "llvm-mingw", "bin")),
                   key=os.path.getmtime)
    first.append(own if os.path.isdir(own) else (store[-1] if store else None))
    first.append(WINLIBS if os.path.isdir(WINLIBS) else None)
    env["PATH"] = os.pathsep.join([p for p in first if p] + [env.get("PATH", "")])
    env["RUSTUP_TOOLCHAIN"] = RUST
    env["CC"] = "clang"
    if os.path.isfile(LLVM_NM):
        env["LLVM_NM"] = LLVM_NM
    env["PYTHONUTF8"] = "1"
    return env


def mise():
    return shutil.which("mise") or MISE


def run_checks(where, junit, log, extra=(), say=print):
    """`mise run test -- --junit FILE [extra]` in a checkout: its results, or None (the log says why)"""
    if os.path.exists(junit):
        os.remove(junit)
    cmd = [mise(), "run", "test", "--", "--junit", junit] + list(extra)
    say("  running in %s: %s  (log %s)" % (where, " ".join(cmd[1:]), log))
    with open(log, "w", encoding="utf-8", errors="replace") as f:
        # (below normal priority, inherited by every compiler it starts: a game being played or tested keeps the CPU)
        low = {"creationflags": subprocess.BELOW_NORMAL_PRIORITY_CLASS} if sys.platform == "win32" else {}
        subprocess.run(cmd, cwd=where, env=check_env(where), stdout=f, stderr=subprocess.STDOUT,
                       stdin=subprocess.DEVNULL, **low)
    return read_junit(junit) if os.path.isfile(junit) else None


class Lock:
    """One full run in a checkout at a time (pr_ready.py and a person may both start one)"""

    def __init__(self, where):
        self.path = os.path.join(CACHE, "lock-" + re.sub(r"[^\w.-]", "_", where.strip("/\\")[-60:]))

    def __enter__(self):
        os.makedirs(CACHE, exist_ok=True)
        try:
            fd = os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        except FileExistsError:
            with open(self.path, encoding="utf-8", errors="replace") as f:
                held = f.read().strip()
            raise RuntimeError("another run holds %s (%s); delete it if that run is gone" % (self.path, held))
        os.write(fd, ("pid %d, %s" % (os.getpid(), datetime.datetime.now().isoformat(timespec="seconds"))).encode())
        os.close(fd)
        return self

    def __exit__(self, *exc):
        try:
            os.remove(self.path)
        except OSError:
            pass


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("branch", help="the pull request's checkout (a path or a folder under %s)" % SRC)
    p.add_argument("--main", default="upstream-main", help="main's checkout (default upstream-main)")
    p.add_argument("--reruns", type=int, default=3, help="runs alone of each branch-only failure (default 3)")
    p.add_argument("--no-cache", action="store_true", help="run main's checks even when its commit is cached")
    p.add_argument("--json", action="store_true", help="one JSON object on stdout")
    p.add_argument("--markdown", action="store_true", help="a block for a pull request's description")
    p.add_argument("--out", help="the folder for the logs and JUnit files (default: a new one in the cache folder)")
    a = p.parse_args(argv)
    say = (lambda s: print(s, file=sys.stderr, flush=True)) if a.json else (lambda s: print(s, flush=True))

    bpath, mpath = checkout(a.branch), checkout(a.main)
    bcommit, mcommit = git(bpath, "rev-parse", "HEAD"), git(mpath, "rev-parse", "HEAD")
    base = git(bpath, "merge-base", "HEAD", mcommit) if mcommit else None
    out = a.out or os.path.join(CACHE, "runs", datetime.datetime.now().strftime("%Y%m%d-%H%M%S"))
    os.makedirs(out, exist_ok=True)
    report = {"version": 1, "verdict": None,
              "branch": {"path": bpath, "commit": bcommit, "log": os.path.join(out, "branch.log")},
              "main": {"path": mpath, "commit": mcommit, "log": os.path.join(out, "main.log"), "cached": False},
              "merge_base": base, "main_is_base": (base == mcommit) if base else None,
              "caused": [], "flaky": [], "also_on_main": [], "fixed": [], "main_flaky": [], "error": None}
    for side in ("branch", "main"):
        report[side].update({"passed": 0, "failed": 0, "skipped": 0})
    if dirty(bpath):
        say("  note: the branch's checkout has uncommitted changes; they are part of what is checked")

    try:
        # main first: from the cache when its commit was run before
        n = [0]

        def rerunner(where, tag):
            def rerun(name):
                n[0] += 1
                stem = os.path.join(out, "rerun-%s-%d" % (tag, n[0]))
                res = run_checks(where, stem + ".xml", stem + ".log", ["--exact", name], say=say)
                status = (res or {}).get(name, ("FAIL", ""))[0]
                say("    alone on %s %s: %s" % (tag, name, status))
                return status
            return rerun

        cache_file = os.path.join(CACHE, "main-%s.json" % mcommit) if mcommit else None
        main_res, cached = None, {}
        if cache_file and not a.no_cache and not dirty(mpath) and os.path.isfile(cache_file):
            with open(cache_file, encoding="utf-8") as f:
                cached = json.load(f)
            main_res = {k: tuple(v) for k, v in cached["results"].items()}
            report["main"]["cached"] = True
            report["main"]["log"] = cache_file
            say("  main %s: from the cache (%s)" % (_short(mcommit), cache_file))
        if main_res is None:
            with Lock(mpath):
                main_res = run_checks(mpath, os.path.join(out, "main.xml"), report["main"]["log"], say=say)
            if main_res is None:
                raise RuntimeError("main's run gave no results: see %s" % report["main"]["log"])
        if cached.get("settled"):
            report["main_flaky"] = cached.get("flaky", [])
        else:
            # (main's own failures run alone before they are kept: a timeout on a busy PC must not be cached as
            # main's, where it would hide the same check broken by a later branch)
            with Lock(mpath):
                main_res, report["main_flaky"] = settle_main(main_res, rerunner(mpath, "main"), a.reruns)
            if cache_file and not dirty(mpath):
                with open(cache_file, "w", encoding="utf-8") as f:
                    json.dump({"commit": mcommit, "settled": True, "results": main_res,
                               "flaky": report["main_flaky"], "log": report["main"]["log"]}, f, indent=0)

        with Lock(bpath):
            branch_res = run_checks(bpath, os.path.join(out, "branch.xml"), report["branch"]["log"], say=say)
            if branch_res is None:
                raise RuntimeError("the branch's run gave no results: see %s" % report["branch"]["log"])
            report.update(compare(branch_res, main_res, rerunner(bpath, "branch"), a.reruns))
        report["branch"].update(counts(branch_res))
        report["main"].update(counts(main_res))
    except RuntimeError as e:
        report["error"] = str(e)
    report["verdict"] = verdict(report)
    with open(os.path.join(out, "report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, indent=1)

    if a.json:
        say(summary(report))
        print(json.dumps(report, indent=1))
    else:
        print(summary(report))
        if a.markdown:
            print("\n" + markdown(report))
    return {"clean": 0, "caused": 1}.get(report["verdict"], 2)


if __name__ == "__main__":
    sys.exit(main())
