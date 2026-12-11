"""Is a Longshot fix branch ready for its pull request? The mechanical part of share/longshot-pr-checklist.md.

Run it on a Longshot worktree (one of the folders under Tools/longshot-main-src). It reads the branch's commits since
it left main and says, in plain words:

  1. authors    every commit's author and committer is Claude (Claude <noreply@anthropic.com>);
  2. game files nothing made from the game is in the change: Longshot's own list (CONTRIBUTING.md, "The rule with no
                exceptions"), plus any file over 1 MiB, any binary file, and saves outside assets/saves;
  3. in-game    a branch touching the files the game runs (GAME_PATHS in the worktree's
                scripts/check_pr_description.py) needs the --tested-in-game note forge.py pr create wants;
  4. checks     Longshot's game-free checks: --checks auto (the default) through longshot_checks_compare.py beside
                this script (every check on the branch and on main: only failures main doesn't have count; long),
                else tests/run_all.py --changed; changed: run_all.py --changed (only the checks the change reaches);
                full: run_all.py, every check; skip: none;
  5. draft      a PR description on Longshot's template, crediting the Longshot authors whose files it builds on and
                ending with the Claude Code line, then checked with the worktree's check_pr_description.py as WIP.

It never pushes, posts, commits or changes the worktree: the draft goes to --out (default: a file in the system's temp
folder, printed at the end).

    python -I tools/pr_ready.py WORKTREE   (from longshot-mod/) [--base REF] [--checks auto|changed|full|skip]
                                [--tested-in-game "where, what you did, what you saw"] [--title T] [--out FILE]

Exit status 0 when everything it can check holds, 1 when something needs doing, 2 when it could not run.
"""
import argparse
import ast
import json
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CLAUDE = ("Claude", "noreply@anthropic.com")
CLAUDE_LINE = "🤖 Generated with [Claude Code](https://claude.com/claude-code)"
BIG = 1 << 20   # a file this size or larger is looked at by a person before it goes out

# Longshot's CONTRIBUTING.md, "The rule with no exceptions": the game's files and what is made from them
BANNED_EXT = (".nup", ".nso", ".nca", ".nsp", ".xci", ".nsz", ".xcz", ".keys", ".tik", ".sav", ".exe", ".dll", ".pdb",
              ".so", ".bin", ".idx", ".o", ".obj", ".rdc", ".tracy", ".perf")
LOOK_EXT = (".spv",)   # (Longshot keeps a few made by hand under tests/: a person looks)
BANNED_NAMES = ("prod.keys", "title.keys", "image.bin", "longshot_romfs.idx", "longshot-game.exe", "longshot_vk.dll",
                "longshot_programs.bin", "longshot_pipelines.bin", "longshot_vk_pipelines.bin", "longshot_options.ini",
                "longshot_env.txt", "language.txt", "account.sav", "option.sav")
BANNED_DIRS = ("romfs", "exefs", ".cache")          # (anywhere in the path)
BANNED_TOP = ("work/", "user/", "gen/", "cache/")   # (at the top: docs/user/ and the longshot-builder crate are source)
SAVES_OK = "assets/saves/"   # the one place saves may be (scrubbed, two maintainers approve)
SAVES_OK_NAMES = ("progress.sav", "caption.sav")
# forge.py's fallback when the worktree's check_pr_description.py can't be read
GAME_PATHS_FALLBACK = ("gpu/", "host/", "game/", "longshot-rs/", "builder/", "assets/", "third_party/",
                       "docs/modding/examples/", "docs/modding/template/")


# --- git --------------------------------------------------------------------------------------------------------

def git(repo, *args, check=True):
    p = subprocess.run(["git", "-C", repo] + list(args), capture_output=True, text=True, encoding="utf-8",
                       errors="replace")
    if check and p.returncode:
        raise RuntimeError("git %s: %s" % (" ".join(args), p.stderr.strip()))
    return p.stdout


def find_base(repo, wanted=None):
    """(the ref, the commit the branch left it at)"""
    for ref in ([wanted] if wanted else ["origin/main", "upstream/main", "main"]):
        if git(repo, "rev-parse", "--verify", "--quiet", ref + "^{commit}", check=False).strip():
            return ref, git(repo, "merge-base", ref, "HEAD").strip()
    raise RuntimeError("no main to compare with (tried %s): pass --base" % (wanted or "origin/main, upstream/main, main"))


def commits(repo, base):
    """[{sha, an, ae, cn, ce, subject, body}] oldest first"""
    out = git(repo, "log", "--reverse", "--format=%H%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%s%x1f%b%x1e", base + "..HEAD")
    keys = ("sha", "an", "ae", "cn", "ce", "subject", "body")
    return [dict(zip(keys, rec.strip("\n").split("\x1f"))) for rec in out.split("\x1e") if rec.strip()]


def changed(repo, base):
    """[(status, path)] of the change against base (a rename: its new path)"""
    out = []
    for line in git(repo, "diff", "--name-status", "-M", base, "HEAD").splitlines():
        f = line.split("\t")
        if f and f[0]:
            out.append((f[0][0], f[-1]))
    return out


# --- 1. authors -------------------------------------------------------------------------------------------------

def check_authors(cs):
    bad = []
    for c in cs:
        for who, name, mail in (("author", c["an"], c["ae"]), ("committer", c["cn"], c["ce"])):
            if (name, mail.lower()) != CLAUDE:
                bad.append("%s %s: %s is %s <%s>, not Claude" % (c["sha"][:8], c["subject"][:50], who, name, mail))
    return bad


# --- 2. game files ----------------------------------------------------------------------------------------------

def game_file_reason(path):
    """Why path looks like the game's or made from it, None when it doesn't"""
    low = path.replace("\\", "/").lower()
    name = low.rsplit("/", 1)[-1]
    if low.startswith(SAVES_OK) and name in SAVES_OK_NAMES:
        return None   # (checked below, as a warning: it needs check-repo-saves and two maintainers)
    if name in BANNED_NAMES:
        return "a file Longshot's rules name (%s)" % name
    parts = low.split("/")[:-1]
    for d in BANNED_DIRS:
        if d in parts:
            return "inside a %s/ folder" % d
    for d in BANNED_TOP:
        if low.startswith(d):
            return "inside the top %s folder" % d
    for ext in BANNED_EXT:
        if name.endswith(ext):
            return "a %s file" % ext
    return None


def check_game_files(repo, base, files):
    """(problems, warnings)"""
    problems, warnings = [], []
    present = [(s, p) for s, p in files if s != "D"]
    for _, p in present:
        why = game_file_reason(p)
        if why:
            problems.append("%s: %s" % (p, why))
        elif p.lower().endswith(LOOK_EXT):
            warnings.append("%s: compiled shader code: be sure it was made by hand, not taken from the game" % p)
        elif p.lower().startswith(SAVES_OK):
            warnings.append("%s: a save in assets/saves: run `longshot_saves.py check-repo-saves`; two maintainers "
                            "approve it" % p)
    # binary files and big files
    for line in git(repo, "diff", "--numstat", "-M", base, "HEAD").splitlines():
        f = line.split("\t")
        if len(f) >= 3 and f[0] == "-" and f[1] == "-":
            p = f[-1].split(" => ")[-1].rstrip("}")
            if not any(p in x for x in problems):
                warnings.append("%s: a binary file: be sure nothing in it comes from the game" % p)
    for _, p in present:
        size = git(repo, "cat-file", "-s", "HEAD:" + p, check=False).strip()
        if size.isdigit() and int(size) >= BIG:
            problems.append("%s: %.1f MiB: too big to send without a person looking at it" % (p, int(size) / BIG))
    # anything not committed is not in the change, but is the next thing to slip in
    for line in git(repo, "status", "--porcelain").splitlines():
        p = line[3:]
        why = game_file_reason(p)
        if why:
            warnings.append("not committed, keep it that way: %s (%s)" % (p, why))
    return problems, warnings


# --- 3. the in-game note ----------------------------------------------------------------------------------------

def game_paths(repo):
    """GAME_PATHS from the worktree's scripts/check_pr_description.py, read without running it"""
    path = os.path.join(repo, "scripts", "check_pr_description.py")
    try:
        tree = ast.parse(open(path, encoding="utf-8").read())
    except (OSError, SyntaxError):
        return GAME_PATHS_FALLBACK, False
    found = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            name = node.targets[0].id
            try:
                found[name] = ast.literal_eval(node.value)
            except ValueError:
                if isinstance(node.value, ast.BinOp) and isinstance(node.value.op, ast.Add):   # ("a/", ...) + MOD_CODE
                    try:
                        sides = [ast.literal_eval(s) if not isinstance(s, ast.Name) else found[s.id]
                                 for s in (node.value.left, node.value.right)]
                        found[name] = tuple(sides[0]) + tuple(sides[1])
                    except (ValueError, KeyError):
                        pass
    gp = found.get("GAME_PATHS")
    return (tuple(gp), True) if gp else (GAME_PATHS_FALLBACK, False)


def check_in_game(files, paths, note):
    """(the game files touched, problem or None)"""
    touched = sorted(p for _, p in files if p.startswith(paths))
    if touched and not (note or "").strip():
        return touched, ("it changes files the game runs (%s%s): forge.py pr create wants --tested-in-game "
                         "\"where, what you did, what you saw\"" % (", ".join(touched[:3]),
                                                                    ", ..." if len(touched) > 3 else ""))
    return touched, None


# --- 4. the checks ----------------------------------------------------------------------------------------------

def compare_script():
    p = os.path.join(HERE, "longshot_checks_compare.py")
    return p if os.path.isfile(p) else None


def read_compare(out):
    """(ok, the lines to show) from longshot_checks_compare.py --json's object (its version 1)"""
    try:
        r = json.loads(out)
    except ValueError:
        return False, ["its output was not JSON: " + out.strip()[-200:]]
    if r.get("verdict") == "broken" or r.get("error"):
        return False, ["a run broke: %s" % (r.get("error") or "see its log")]
    b, m = r.get("branch") or {}, r.get("main") or {}
    lines = ["branch: %s passed, %s failed; main %s: %s failed%s" % (
        b.get("passed"), b.get("failed"), (m.get("commit") or "")[:8], m.get("failed"),
        " (cached)" if m.get("cached") else "")]
    for x in r.get("caused") or []:
        lines.append("caused by the change: %s (%s) %s" % (x["name"], x["status"], x.get("detail") or ""))
    for x in r.get("flaky") or []:
        lines.append("flaky (passed once alone): %s" % x["name"])
    if r.get("also_on_main"):
        lines.append("%d fail on main too (not the change's)" % len(r["also_on_main"]))
    if r.get("fixed"):
        lines.append("fixed by the change: %s" % ", ".join(r["fixed"]))
    if r.get("main_is_base") is False:
        lines.append("main has moved on since the branch's base: rebase")
    return r.get("verdict") == "clean", lines


def run_checks(repo, base, mode):
    """(ok or None when skipped, what ran, lines to show)"""
    if mode == "skip":
        return None, "skipped (--checks skip)", []
    script = compare_script() if mode == "auto" else None
    if script:
        p = subprocess.run([sys.executable, "-I", script, repo, "--json"], capture_output=True, text=True,
                           encoding="utf-8", errors="replace")
        ok, lines = read_compare(p.stdout)
        return ok, "longshot_checks_compare.py (every check, here and on main; only failures main lacks count)", lines
    cmd = [sys.executable, "-I", "-B", "tests/run_all.py"]
    if mode in ("auto", "changed"):
        cmd += ["--changed", base]
        what = "tests/run_all.py --changed (only the checks this change reaches)"
    else:
        what = "tests/run_all.py (every check)"
    p = subprocess.run(cmd, cwd=repo, capture_output=True, text=True, encoding="utf-8", errors="replace")
    return p.returncode == 0, what, (p.stdout + p.stderr).strip().splitlines()[-15:]


# --- 5. the draft -----------------------------------------------------------------------------------------------

def credits(repo, base, files, limit=6):
    """The Longshot authors (not Claude) who wrote most of the files the change touches, as they stood on base"""
    count = {}
    for s, p in files:
        if s == "A":
            continue
        for name in git(repo, "log", "--format=%an", base, "--", p, check=False).splitlines():
            if name and name != CLAUDE[0]:
                count[name] = count.get(name, 0) + 1
    return [n for n, _ in sorted(count.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]]


def issues(cs, branch):
    found = []
    for text in [branch] + [c["subject"] + " " + c["body"] for c in cs]:
        for n in re.findall(r"#(\d{3,5})\b", text) + re.findall(r"\bfix-(\d{3,5})\b", text):
            if n not in found:
                found.append(n)
    return found


def tick(ok):
    return "x" if ok else " "


def pick_title(cs):
    """The PR's title: the first fix/feat/perf commit's subject (a fix's test commit comes first), else the first"""
    lead = ("fix", "feat", "perf", "refactor")
    return next((c["subject"] for c in cs if c["subject"].startswith(lead)), cs[0]["subject"])


def draft(title, cs, files, authors, issue_numbers, note, checks_ok, checks_what, game_ok, touched):
    is_fix = (title or "").startswith("fix")
    has_test = any(c["subject"].startswith("test") for c in cs) or any(
        p.startswith("tests/") or "/tests/" in p or "_test." in p or "test_" in p for _, p in files)
    summary = ["<what was wrong or missing, what this changes, the result>", "",
               "The commits:"] + ["- %s" % c["subject"] for c in cs]
    if issue_numbers:
        summary += ["", "Fixes #%s" % issue_numbers[0]] + ["See #%s" % n for n in issue_numbers[1:]]
    if authors:
        summary += ["", "This builds on the work of %s, who wrote the code it changes: thank you."
                    % (", ".join(authors[:-1]) + " and " + authors[-1] if len(authors) > 1 else authors[0])]
    checks_line = ("`mise run test`'s checks: %s, %s." % (checks_what, "passing" if checks_ok else "NOT passing")
                   if checks_ok is not None else "`mise run test`: <result>.")
    tested = (note.strip() + " " if note else "<where (Windows 11, RX 9070 XT), what you did, what you saw> ") + checks_line
    body = """## Summary

{summary}

## Testing

**Tested:** {tested}

**Still to test:**
- <where>: <what to do>, expecting <the result> (<@Beanstalk ..., or by hand>)

## Measurements

<!-- Nothing to measure (a fix with no cost): replace this section with one line saying why. -->

**Verdict:** <did it help, by how much>

Setup: <OS, GPU, driver; the scene and settings; what was measured, how>

| | Before: main @ {base} | After: this PR @ {head} |
|---|---|---|
| <what was measured> | | |

## Risks

<what could break, how to turn it off, what changes after updating>

## Checklist

### Ready for review

- [ ] One topic, on current `main`; the title is a Conventional Commit.
- [{t_game}] Tested on my own PC, in the game for a change the game runs, as Testing says.
- [{t_checks}] `mise run test` passes (any failure that also fails on `main` is named).
- [ ] Measured against `main`, or Measurements says why there is nothing to measure.
- [{t_files}] No game files, build output or hand-edited generated files; `third_party/` untouched; nothing GPL-incompatible.

### When it applies

{applies}- [x] AI assistance recorded with `Assisted-by:` / `Co-Authored-By:` trailers.

### Ready to merge

- [ ] Everything in Still to test has run, its results in Tested.
- [ ] Tier 1 hardware it can affect is tested (docs/dev/standards.md, "Hardware tiers").
- [ ] Approved in review, every comment answered.
- [ ] CI passes on the head; on current `main`, measured again or a comment says why the numbers still hold.

{claude}
""".format(base="<commit>", head=cs[-1]["sha"][:8], summary="\n".join(summary), tested=tested,
           t_game=tick(bool(note) or not touched), t_checks=tick(checks_ok is True),
           t_files=tick(game_ok and not any(p.startswith("third_party/") for _, p in files)),
           applies=("- [%s] A fix: a game-free test that fails on `main` and passes here.\n" % tick(has_test)
                    if is_fix else ""),
           claude=CLAUDE_LINE)
    return body


def check_draft(repo, body, title):
    """What the worktree's check_pr_description.py says of the draft, as work in progress"""
    script = os.path.join(repo, "scripts", "check_pr_description.py")
    if not os.path.isfile(script):
        return "no scripts/check_pr_description.py in the worktree"
    fd, path = tempfile.mkstemp(suffix=".md")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(body)
    try:
        p = subprocess.run([sys.executable, "-I", script, "--file", path, "--title", title or "", "--wip"],
                           cwd=repo, capture_output=True, text=True, encoding="utf-8", errors="replace")
        return (p.stdout + p.stderr).strip()
    finally:
        os.unlink(path)


# --- the report -------------------------------------------------------------------------------------------------

def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("worktree")
    ap.add_argument("--base", help="the main to compare with (default: origin/main, upstream/main or main)")
    ap.add_argument("--checks", choices=("auto", "changed", "full", "skip"), default="auto")
    ap.add_argument("--tested-in-game", default="", help="the note for forge.py pr create --tested-in-game")
    ap.add_argument("--title", help="the PR's title (default: the first commit's subject)")
    ap.add_argument("--out", help="where to write the draft description")
    a = ap.parse_args(argv)
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass

    repo = os.path.abspath(a.worktree)
    try:
        branch = git(repo, "rev-parse", "--abbrev-ref", "HEAD").strip()
        ref, base = find_base(repo, a.base)
        cs = commits(repo, base)
        files = changed(repo, base)
    except (RuntimeError, OSError) as e:
        print("Could not read the branch: %s" % e)
        return 2
    if not cs:
        print("%s has no commits since %s: nothing to check." % (branch, ref))
        return 2
    title = a.title or pick_title(cs)
    print("Branch %s: %d commit(s), %d file(s) changed since %s (%s)." % (branch, len(cs), len(files), ref, base[:8]))
    todo = []
    moved = int(git(repo, "rev-list", "--count", base + ".." + ref).strip() or 0)
    if moved:
        print("   %s has %d commit(s) the branch hasn't: rebase before asking for review." % (ref, moved))
        todo.append("rebase on %s" % ref)
    print("   (it compares with %s as this worktree last fetched it: nothing is fetched here)" % ref)

    bad = check_authors(cs)
    print("\n1. Authors: " + ("every commit is Claude's." if not bad else "%d not Claude's:" % len(bad)))
    for b in bad:
        print("   - " + b)
    todo += bad and ["make every commit Claude's (author and committer)"]

    problems, warnings = check_game_files(repo, base, files)
    print("\n2. Game files: " + ("none found." if not problems else "%d that must not go out:" % len(problems)))
    for p in problems:
        print("   - " + p)
    for w in warnings:
        print("   (look) " + w)
    todo += problems and ["take the game's files out of the change"]

    paths, from_repo = game_paths(repo)
    touched, need = check_in_game(files, paths, a.tested_in_game)
    print("\n3. In-game test note: ", end="")
    if not touched:
        print("not needed: it changes none of the files the game runs.")
    elif need:
        print(need)
        todo.append("test it in the game and pass --tested-in-game")
    else:
        print("given, for %d file(s) the game runs." % len(touched))
    if not from_repo:
        print("   (GAME_PATHS read from this script's copy: the worktree's check_pr_description.py had none)")

    ok, what, lines = run_checks(repo, base, a.checks)
    print("\n4. Checks: %s: %s" % (what, {None: "not run", True: "passing", False: "FAILING"}[ok]))
    for line in lines:
        print("   | " + line)
    if ok is False:
        todo.append("make the checks pass (or name the failures main has too)")

    authors = credits(repo, base, files)
    body = draft(title, cs, files, authors, issues(cs, branch), a.tested_in_game, ok, what, not problems, touched)
    out = a.out or os.path.join(tempfile.gettempdir(), "pr_ready_%s.md" % re.sub(r"[^\w.-]+", "_", branch))
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write(body)
    print("\n5. Draft description: %s" % out)
    print("   Title: %s" % title)
    print("   Credits: %s" % (", ".join(authors) if authors else "none (only new files, or only Claude's)"))
    left = check_draft(repo, body, title)
    if left:
        print("   Longshot's description check (as WIP) says:")
        for line in left.splitlines():
            print("   | " + line)

    print("\n" + ("Ready, as far as a script can tell: the rest is the <...> parts of the draft and your yes." if not todo
                  else "Not ready yet:\n" + "\n".join("  - " + t for t in todo)))
    print("Nothing was pushed or posted.")
    return 1 if todo else 0


if __name__ == "__main__":
    sys.exit(main())
