"""Willow Woods for Longshot, a release in one command: every step of the recipe, with the checks that were once
forgotten done every time (no --release, no --wheel, this PC's name in a file, a zip with the wrong top folder).

  py -I longshot-mod/tools/release.py <tag> --notes <notes.md> [--work <folder>]            build and check, no upload
  py -I longshot-mod/tools/release.py <tag> --notes <notes.md> --draft                      and a draft release, checked
  py -I longshot-mod/tools/release.py <tag> --publish                                       the checked draft made public

Each stage that changes something on GitHub is its own flag: a draft and a publish each want the owner's yes.

Build and check (no flag): the checkout clean and its HEAD the release repository's main (pushed), the tag not used
yet, the notes there; the tests (test_run_tools.py, test_seed_tools.py); the package (make_package.py with --release and
--wheel: texture2ddecoder's wheel, downloaded once from PyPI and checked against its sha256); the package checked (its
VERSION.txt's release line, texture2ddecoder, no seed, no map pictures, no code patch files, no __pycache__, no word of
this PC's: its user's name and home folder, and --private words); the zip, its one top folder WillowWoodsForLongshot.
--draft: the draft release on GitHub at HEAD, its zip downloaded again and its sha256 compared.
--publish: the draft made public, then the update check of the release before it asked what it offers: this one.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
MOD_REPO = os.path.dirname(HERE)            # (longshot-mod)
CHECKOUT = os.path.dirname(MOD_REPO)        # (the worktree)
sys.path.insert(0, HERE)
import update_check  # noqa: E402

REPO = update_check.REPO
REMOTE = "https://github.com/%s.git" % REPO
TOP = update_check.TOP
PYTHON = "C:/Users/beerc/rc14/lw/HookshotBuilder/tools/python"   # (Willow Woods's builder's Python: zstandard in it)
WORK = "C:/WillowWoods-visit3-test"                              # (where each release's folder goes: longshot-<pre11>)
LLVM = os.path.join(os.path.dirname(CHECKOUT), "Hookshot", "llvm-mingw", "bin")   # (test_seed_tools.py's clang)
WHEEL = "texture2ddecoder-1.0.6-cp311-abi3-win_amd64.whl"
WHEEL_SHA256 = "1bad8209d9dfbfc7daf13ea2e545236ea2bbc1e423b2992b6e7563909975a47b"
WHEEL_JSON = "https://pypi.org/pypi/texture2ddecoder/1.0.6/json"
TAG = re.compile(r"^v\d+\.\d+\.\d+(-pre\d+)?$")
# (folders a package never has: the seed's data written, the map pictures (made of the game), the code patches' files)
NEVER = ("maps", "exefs", "patches", "__pycache__", "node_modules", "types", "test")


def say(text):
    print(text, flush=True)


def run(cmd, cwd=None, env=None, quiet=False):
    """a command run; its output (stdout) when it worked, a stop with its words when not"""
    r = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise SystemExit("FAILED: %s\n%s%s" % (" ".join(cmd), r.stdout[-3000:], r.stderr[-3000:]))
    if not quiet and r.stdout.strip():
        say(r.stdout.strip()[-1500:])
    return r.stdout


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def private_words(extra=()):
    """the words of this PC a package must not hold: its user's name and home folder (both slashes), and extra"""
    words = set(w for w in extra if w)
    user = os.environ.get("USERNAME") or os.environ.get("USER")
    home = os.path.expanduser("~")
    if user and len(user) >= 3:
        words.add(user)
    if home and home != "~":
        words.update({home, home.replace("\\", "/")})
    return sorted(words, key=len, reverse=True)


def scan_private(folder, words):
    """[(file, word)] for each file of folder holding a word (case left aside, as bytes: text and binaries alike)"""
    needles = [(w, w.lower().encode("utf-8")) for w in words]
    found = []
    for root, _dirs, names in os.walk(folder):
        for name in names:
            path = os.path.join(root, name)
            rel = os.path.relpath(path, folder)
            for w, n in needles:
                if n in rel.lower().encode("utf-8"):
                    found.append((rel, w))
                    break
            else:
                with open(path, "rb") as f:
                    data = f.read().lower()
                for w, n in needles:
                    if n in data:
                        found.append((rel, w))
                        break
    return found


def package_problems(folder, tag):
    """what is wrong with a made package (words for each), [] when nothing"""
    bad = []
    try:
        with open(os.path.join(folder, "VERSION.txt"), encoding="utf-8") as f:
            version = f.read()
    except OSError:
        version = ""
    if "release: %s\n" % tag not in version:
        bad.append("VERSION.txt has no line 'release: %s' (the Update button reads it)" % tag)
    site = os.path.join(folder, "python", "Lib", "site-packages")
    have = os.listdir(site) if os.path.isdir(site) else []
    for pkg in ("texture2ddecoder", "zstandard"):
        if not any(n.lower().startswith(pkg) and not n.endswith(".dist-info") for n in have):
            bad.append("the package's Python has no %s" % pkg)
    for need in ("Seed builder.bat", "Play Willow Woods.bat", "README.txt", "LICENSE", os.path.join("tools", "seed_builder.py")):
        if not os.path.isfile(os.path.join(folder, need)):
            bad.append("%s is missing" % need)
    seed = os.path.join(folder, "mods", "willow-woods", "data", "seed.json")
    try:
        with open(seed, encoding="utf-8") as f:
            if json.load(f).get("seed") != "none":
                bad.append("mods/willow-woods/data/seed.json holds a seed (a package carries none)")
    except (OSError, ValueError):
        bad.append("mods/willow-woods/data/seed.json is missing or not JSON")
    data = os.path.join(folder, "mods", "willow-woods", "data")
    extra = [n for n in os.listdir(data)] if os.path.isdir(data) else []
    if extra != ["seed.json"] and os.path.isdir(data):
        bad.append("mods/willow-woods/data holds more than the empty seed.json: %s" % ", ".join(sorted(extra)))
    for root, dirs, names in os.walk(os.path.join(folder, "mods")):
        for d in dirs:
            if d in NEVER:
                bad.append("%s: a folder a package never has" % os.path.relpath(os.path.join(root, d), folder))
    for root, dirs, names in os.walk(folder):
        if "__pycache__" in dirs and not root.startswith(os.path.join(folder, "mods")):
            bad.append("%s: __pycache__ (this PC's paths)" % os.path.relpath(os.path.join(root, "__pycache__"), folder))
        for n in names:
            if n.endswith((".zs", ".sarc", ".bfres", ".bntx", ".nso", ".ips", ".pchtxt", ".dmp", ".sav")):
                bad.append("%s: a file of the game's kind" % os.path.relpath(os.path.join(root, n), folder))
    return bad


def zip_package(folder, out):
    """the package zipped under its one top folder TOP; the zip's names"""
    names = []
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for root, dirs, files in os.walk(folder):
            dirs.sort()
            for n in sorted(files):
                path = os.path.join(root, n)
                arc = TOP + "/" + os.path.relpath(path, folder).replace("\\", "/")
                z.write(path, arc)
                names.append(arc)
    return names


def zip_problems(path, tag):
    bad = []
    if not update_check.ASSET.match(os.path.basename(path)) or not os.path.basename(path).endswith("-%s.zip" % tag):
        bad.append("the zip's name is not WillowWoodsForLongshot-%s.zip" % tag)
    with zipfile.ZipFile(path) as z:
        tops = {n.split("/", 1)[0] for n in z.namelist()}
        if tops != {TOP}:
            bad.append("the zip's top folders are %s, not %s alone" % (sorted(tops), TOP))
        if z.testzip() is not None:
            bad.append("the zip has a broken file")
    return bad


def get_wheel(cache):
    """texture2ddecoder's wheel: the cached copy, else downloaded from PyPI; checked against WHEEL_SHA256"""
    path = os.path.join(cache, WHEEL)
    if not (os.path.isfile(path) and sha256(path) == WHEEL_SHA256):
        os.makedirs(cache, exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(WHEEL_JSON, headers={"User-Agent": update_check.AGENT}), timeout=30) as r:
            files = json.load(r)["urls"]
        url = next(f["url"] for f in files if f["filename"] == WHEEL)
        say("downloading %s from PyPI" % WHEEL)
        with urllib.request.urlopen(url, timeout=60) as r, open(path + ".part", "wb") as f:
            shutil.copyfileobj(r, f)
        os.replace(path + ".part", path)
    if sha256(path) != WHEEL_SHA256:
        os.remove(path)
        raise SystemExit("the wheel's sha256 is not the one checked before: not used")
    return path


def git(*args):
    return run(["git", "-C", CHECKOUT] + list(args), quiet=True).strip()


def preflight(tag, notes):
    bad = []
    if not TAG.match(tag):
        bad.append("%s is not a tag like v0.1.0-pre12 or v0.1.0" % tag)
    dirty = git("status", "--porcelain", "--", "longshot-mod", "tools/rando")
    if dirty:
        bad.append("the checkout has changes not committed (a package takes committed files):\n" + dirty)
    head = git("rev-parse", "HEAD")
    main = run(["git", "ls-remote", REMOTE, "refs/heads/main"], quiet=True).split()
    if not main or main[0] != head:
        bad.append("HEAD %s is not the release repository's main (%s): push it first (with the owner's yes)" % (head[:8], main[0][:8] if main else "none"))
    used = subprocess.run(["gh", "release", "view", tag, "--repo", REPO], capture_output=True)
    if used.returncode == 0:
        bad.append("the release %s is there already" % tag)
    if not notes or not os.path.isfile(notes):
        bad.append("no notes file: --notes <share/release-notes-longshot-%s.md>" % tag)
    return head, bad


def tests():
    env = dict(os.environ)
    if os.path.isdir(LLVM):
        env["PATH"] = LLVM + os.pathsep + env.get("PATH", "")
    for t in ("test_run_tools.py", "test_seed_tools.py"):
        say("test: %s" % t)
        run([sys.executable, "-I", "-B", os.path.join(HERE, t)], cwd=MOD_REPO, env=env, quiet=True)


def build(a):
    head, bad = preflight(a.tag, a.notes)
    if bad:
        raise SystemExit("not ready:\n- " + "\n- ".join(bad))
    say("HEAD %s is the release repository's main; %s is free" % (head[:8], a.tag))
    if not a.no_tests:
        tests()
    work = os.path.join(a.work or WORK, "longshot-%s" % a.tag.split("-")[-1])
    pkg = os.path.join(work, "pkg")
    out = os.path.join(work, "WillowWoodsForLongshot-%s.zip" % a.tag)
    made = os.path.join(work, "made-from.txt")   # (the commit the folder's package was made from)
    if os.path.exists(work):
        try:
            with open(made, encoding="utf-8") as f:
                same = f.read().strip() == head
        except OSError:
            same = False
        if not (same and os.path.isfile(out)):
            raise SystemExit("%s is there already, not a finished package of HEAD: delete it or give --work" % work)
        say("the package of %s made before is checked again: %s" % (head[:8], work))
        os.remove(out)
    else:
        wheel = get_wheel(os.path.join(a.work or WORK, "wheels"))
        run([sys.executable, "-I", os.path.join(HERE, "make_package.py"), "--out", pkg, "--python", a.python,
             "--release", a.tag, "--wheel", wheel])
    bad = package_problems(pkg, a.tag)
    found = scan_private(pkg, private_words(a.private))
    bad += ["%s holds this PC's word %r" % (f, w) for f, w in found]
    if bad:
        raise SystemExit("the package is not right (%s):\n- %s" % (pkg, "\n- ".join(bad)))
    names = zip_package(pkg, out)
    bad = zip_problems(out, a.tag)
    if bad:
        raise SystemExit("the zip is not right:\n- " + "\n- ".join(bad))
    with open(made, "w", encoding="utf-8") as f:
        f.write(head + "\n")
    say("checked: %s, %d files, %.0f MB, sha256 %s" % (out, len(names), os.path.getsize(out) / 1e6, sha256(out)))
    return head, out


def draft(a, head, out):
    pre = ["--prerelease"] if "-pre" in a.tag else []
    run(["gh", "release", "create", a.tag, out, "--repo", REPO, "--target", head, "--draft",
         "--title", "Willow Woods for Longshot %s" % a.tag, "--notes-file", a.notes] + pre)
    with tempfile.TemporaryDirectory() as d:
        run(["gh", "release", "download", a.tag, "--repo", REPO, "--pattern", os.path.basename(out), "--dir", d], quiet=True)
        got = sha256(os.path.join(d, os.path.basename(out)))
    if got != sha256(out):
        raise SystemExit("the draft's zip is not the one made (sha256 %s): left a draft, delete it by hand" % got)
    say("draft %s on GitHub, its zip downloaded again and the same: sha256 %s" % (a.tag, got))


def publish(a):
    info = json.loads(run(["gh", "release", "view", a.tag, "--repo", REPO, "--json", "isDraft,assets"], quiet=True))
    if not info["isDraft"]:
        raise SystemExit("%s is not a draft (published already?)" % a.tag)
    if not any(update_check.ASSET.match(x["name"]) for x in info["assets"]):
        raise SystemExit("%s has no package zip" % a.tag)
    run(["gh", "release", "edit", a.tag, "--repo", REPO, "--draft=false"])
    say("published %s; asking the update check what it offers the release before it" % a.tag)
    for wait in (0, 15, 30, 60):   # (GitHub's public list took about 30 s to show a new release, pre6)
        time.sleep(wait)
        releases = update_check.fetch_releases()
        tags = sorted((r["tag_name"] for r in releases if not r.get("draft") and update_check.version_key(r["tag_name"])),
                      key=update_check.version_key)
        if a.tag not in tags:
            continue
        before = tags[tags.index(a.tag) - 1] if tags.index(a.tag) else None
        offered = update_check.newest(releases, before)
        if offered and offered["tag_name"] == a.tag:
            say("the update check of %s offers %s" % (before, a.tag))
            return
    raise SystemExit("the update check does not offer %s yet: look again in a minute" % a.tag)


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("tag")
    p.add_argument("--notes", help="the release notes (markdown)")
    p.add_argument("--work", help="the folder for the release's own folder (default %s)" % WORK)
    p.add_argument("--python", default=PYTHON)
    p.add_argument("--private", action="append", default=[], help="another word no file of the package may hold")
    p.add_argument("--no-tests", action="store_true", help="the tests left out (run them yourself)")
    p.add_argument("--draft", action="store_true", help="and make the draft release on GitHub (the owner's yes first)")
    p.add_argument("--publish", action="store_true", help="publish the tag's checked draft (the owner's yes first)")
    a = p.parse_args()
    if a.publish:
        publish(a)
        return
    head, out = build(a)
    if a.draft:
        draft(a, head, out)
    else:
        say("not uploaded: run again with --draft to make the draft release")


if __name__ == "__main__":
    main()
