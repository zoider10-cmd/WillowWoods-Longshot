"""The prepared files (made on this PC from the player's own game, git-ignored): make the whole set anew, or say
whether the set here is the one this commit names.

    python -I mod/tools/prepared.py make --rando <Hookshot at 34d1f89f>/tools/rando --romfs <the game's romfs> [--scan]
    python -I mod/tools/prepared.py check [--mod <a mod folder>]

**The set** is data/fixes.json, data/fixes_typed.json, src/lessonEvents.ts and every romfs/**.lspatch. Its parts agree
with each other in an older build's set too, so nothing in it tells that it is old. The committed list
tools/prepared.json does: the SHA-256 of each file, of the tools that made them and of the seed maker's own (its
rando_seed.py and evfl/: all of it that the making loads), with its commit, the mod's id and the settings the fixes are made for. Hashes and our own values, nothing of the game. Only `make` writes it: never by hand, or it calls an old set right.

**make** (about a minute and a half) runs make_song_events.py and make_fixes.py over the game's files (read only, no
builder, no profile), whole, then writes the list. Commit the list with the change that asked for it. It leaves out the
whole-game scan of the patches' stored bytes ("may these bytes ship?", about two hours): that scan makes nothing while
it finds nothing. It is a step of its own, which a release cannot do without: `release_build.py ... release --dry-run`
runs scan_shipped.py over the package and fails on any run of the game's bytes. Should it find one, `make --scan`
makes the patches around what it finds: other bytes, the same results, a new list.

**check** ends with one line and an exit status: `PREPARED right` (0), `PREPARED wrong` (1: which files, and the command
that makes them anew) or `PREPARED not checked` (3: no prepared files here, as on a PC without the game, or no list). Without
prepared files it still compares what needs none, the tools and the settings, and says wrong when the list is older.
tools/way2.py's gate and release_build.py ask the same.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
LIST = "tools/prepared.json"
COMMAND = "python -I mod/tools/prepared.py make --rando <Hookshot at 34d1f89f>/tools/rando --romfs <the game's romfs>"
LESSONS = "src/lessonEvents.ts"
SINGLE = ("data/fixes.json", "data/fixes_typed.json", LESSONS)
# what decides the set's bytes, in mod/tools/ (test_prepared.py: every module of this folder that these load is here)
MAKERS = ("make_song_events.py", "make_fixes.py", "qol_fixes.py", "bridge_view.py", "door_story.py", "quest_steps.py", "ainb_read.py",
          "epona_alias.py", "triforce_alias.py", "typed_flows.py", "flow_append.py", "byml_append.py", "sarc_append.py",
          "strict_wire.py", "strict_patch.py", "lspatch.py", "patch_names.txt")
RIGHT, WRONG, NOT_CHECKED = "right", "wrong", "not checked"
ABOUT = ("SHA-256 of the prepared files (made from the game on this PC, never committed), of the tools that made them and "
         "of the seed maker. Written by mod/tools/prepared.py make alone. A merge that clashes here: take either side, "
         "then make the set anew.")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def text_sha(data):
    """a text's hash whatever this checkout's line ends"""
    return sha(data.replace(b"\r\n", b"\n"))


def file_sha(name, data):
    if name != LESSONS:
        return sha(data)
    # (its first line is a comment, which a leaned package has not)
    return sha(b"".join(l + b"\n" for l in data.splitlines() if not l.startswith(b"//")))


def files_of(mod):
    """{name: SHA-256} of the prepared files in the mod folder; sync_port.py's `null` stand-ins are no files"""
    mod = Path(mod)
    paths = [mod / n for n in SINGLE] + [p for p in (mod / "romfs").rglob("*")]
    out = {}
    for p in paths:
        if p.is_file():
            data = p.read_bytes()
            if data.strip() != b"null":
                name = p.relative_to(mod).as_posix()
                out[name] = file_sha(name, data)
    return out


def makers_of(tools):
    return {n: text_sha((Path(tools) / n).read_bytes()) for n in MAKERS if (Path(tools) / n).is_file()}


def settings_of(mod):
    """what of the mod's own sources decides the set's bytes: its id (mod.toml: Longshot's names for the mod's flags and
    actors) and the settings the fixes are made for (src/fixed.ts PINNED and BUILT; make_fixes.py holds its cut to them)"""
    def text(name):
        path = Path(mod) / name
        return path.read_text(encoding="utf-8-sig") if path.is_file() else ""
    mod_id = re.search(r'^id\s*=\s*"([^"]+)"', text("mod.toml"), re.M)
    made_for = {}
    for part in re.findall(r"^export const (?:PINNED|BUILT):.*?\};", text("src/fixed.ts"), re.M | re.S):
        made_for.update({k: int(v) for k, v in re.findall(r"(rando_\w+): (-?\d+)\b", part)})
    return {"mod_id": mod_id and mod_id.group(1), "made_for": dict(sorted(made_for.items()))}


def zstandard_here():
    try:
        import zstandard
    except ImportError:
        return "none"
    return "%s (zstd %s)" % (zstandard.__version__, ".".join(map(str, zstandard.ZSTD_VERSION)))


def seed_files_of(rando):
    """{name: hash} of what the making loads of the seed maker's folder: rando_seed.py and the evfl library, which writes
    the flows' bytes (seen 12-24 by recording every file the two making tools open there; no data file is among them)"""
    rando = Path(rando)
    paths = [rando / "rando_seed.py", *(rando / "evfl").rglob("*.py")]
    return {p.relative_to(rando).as_posix(): text_sha(p.read_bytes()) for p in sorted(paths) if p.is_file()}


def listed_seed_files(seed_maker):
    return {k: v for k, v in seed_maker.items() if k.endswith(".py")}


def _unlike(a, b):
    return sorted(k for k in set(a) | set(b) if a.get(k) != b.get(k))


def document(files, makers, seed_maker, settings):
    return {"about": ABOUT, "seed_maker": seed_maker, "settings": settings, "zstandard": zstandard_here(),
            "made_with": makers, "files": files}


def text_of(doc):
    return json.dumps({**doc, "made_with": dict(sorted(doc["made_with"].items())), "files": dict(sorted(doc["files"].items()))},
                      indent=1) + "\n"


def _named(names, most=5):
    names = ["mod/" + n for n in sorted(names)]
    return ", ".join(names[:most]) + (" and %d more" % (len(names) - most) if len(names) > most else "")


def problem(files, doc, makers, settings, rando_commit, seed_files=None):
    """One sentence naming what is not as the list says and the command that puts it right, or None. `files`, `makers`
    and `settings`: files_of, makers_of, settings_of (`files` None: none here to compare); `rando_commit`:
    tools/target.json's; `seed_files`: seed_files_of that commit's own folder, where it is at hand (the release exports
    it; the gate has it not)."""
    try:
        want, made_with, seed = dict(doc["files"]), dict(doc["made_with"]), doc["seed_maker"]["rando_commit"]
        listed_seed, mod_id, made_for = listed_seed_files(doc["seed_maker"]), doc["settings"]["mod_id"], dict(doc["settings"]["made_for"])
    except (KeyError, TypeError, ValueError):
        return "%s is not a list of the prepared files. Make the set anew: %s" % (LIST, COMMAND)
    out, files = [], want if files is None else files
    other = [n for n in want if n in files and files[n] != want[n]]
    if other:
        out.append("%d of %d prepared files are not the ones %s names, so of an older or another build: %s"
                   % (len(other), len(want), LIST, _named(other)))
        if doc.get("zstandard") != zstandard_here():
            out.append("the patches are compressed, and the list's were with zstandard %s, this PC has %s: that alone can "
                       "make other bytes of the same patch" % (doc.get("zstandard"), zstandard_here()))
    lost, extra = set(want) - set(files), set(files) - set(want)
    if lost:
        out.append("%d missing: %s" % (len(lost), _named(lost)))
    if extra:
        out.append("%d not in the list: %s" % (len(extra), _named(extra)))
    changed = {n for n in set(made_with) | set(makers) if made_with.get(n) != makers.get(n)}
    if changed:
        out.append("changed since the set was made: %s" % _named("tools/" + n for n in changed))
    if mod_id != settings["mod_id"]:
        out.append("made for the mod id %s, mod.toml says %s" % (mod_id, settings["mod_id"]))
    moved = sorted(k for k in set(made_for) | set(settings["made_for"]) if made_for.get(k) != settings["made_for"].get(k))
    if moved:
        out.append("made for other settings than src/fixed.ts PINNED and BUILT: %s"
                   % ", ".join("%s %s, now %s" % (k, made_for.get(k), settings["made_for"].get(k)) for k in moved[:5]))
    if seed_files is not None and listed_seed != seed_files:
        out.append("made with another seed maker than the one at %s: %s" % (rando_commit, ", ".join(_unlike(listed_seed, seed_files)[:5])))
    if seed != rando_commit:
        out.append("made with the seed maker at %s, tools/target.json names %s" % (seed, rando_commit))
    return "%s. Make the set anew: %s" % ("; ".join(out), COMMAND) if out else None


def load(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8-sig"))
    except ValueError:
        return None


def check(root, mod=None):
    """(RIGHT, WRONG or NOT_CHECKED, one sentence) of the set in `mod` (default: root's) against root's list"""
    root = Path(root)
    files = files_of(mod or root / "mod")
    if not (root / LIST).is_file():
        return NOT_CHECKED, "NOT CHECKED: there is no %s here to compare the prepared files with" % LIST
    said = problem(files or None, load(root / LIST), makers_of(root / "mod" / "tools"), settings_of(root / "mod"),
                   (load(root / "tools" / "target.json") or {}).get("rando_commit"))
    if not files and said:
        return WRONG, "no prepared files here to compare, but the list is not of these sources: " + said
    if not files:
        return NOT_CHECKED, ("NOT CHECKED: no prepared files here (they are made from the game: %s), so nothing says "
                             "whether they would fit" % COMMAND)
    return (WRONG, said) if said else (RIGHT, "%d files, each the one %s names" % (len(files), LIST))


def make(root, rando, romfs, scan=False, map_list=None, same_seed_maker=False, replace=None):
    root, mod, listed, began = Path(root), Path(root) / "mod", Path(root) / LIST, time.monotonic()
    target = root / "tools" / "target.json"
    commit = load(target).get("rando_commit") if target.is_file() else None
    old = (load(listed) if listed.is_file() else None) or {}
    if not (Path(rando) / "rando_seed.py").is_file():
        print("prepared: nothing made: no rando_seed.py in %s" % rando)
        return 1
    if replace is not None and len(replace.split()) < 3:
        print("prepared: nothing made: --replace-seed-maker wants its reason in a few words: it is written into the list")
        return 1
    seed, was = seed_files_of(rando), old.get("seed_maker") or {}
    unlike, reason = _unlike(seed, listed_seed_files(was)), None
    if was and was.get("rando_commit") == commit:
        reason = replace if unlike else was.get("replaced")
        if unlike and not replace:
            print("prepared: nothing made: the seed maker in %s is not the one the list has for %s, which tools/target.json names: "
                  "%s differ. Give that commit's folder. If this is that commit's folder and the LIST is wrong, say "
                  "--replace-seed-maker \"why the listed one was wrong\"" % (rando, commit, ", ".join(unlike[:5])))
            return 1
    elif was and not unlike and not same_seed_maker:
        print("prepared: nothing made: tools/target.json names the seed maker at %s now, and the one in %s is still that of %s "
              "(rando_seed.py and evfl/). Give the new commit's folder; if that commit left both as they were, say "
              "--same-seed-maker" % (commit, rando, was.get("rando_commit")))
        return 1
    seed = {"rando_commit": commit, **({"replaced": reason} if reason else {}), **seed}
    py = [sys.executable, "-I", "-B"]
    with tempfile.TemporaryDirectory(prefix="prepared-") as tmp:
        lessons = Path(tmp) / "lessonEvents.ts"   # (into place only when all is made: no half new set)
        steps = [[*py, mod / "tools" / "make_song_events.py", "--rando", rando, "--romfs", romfs, "--out", lessons],
                 [*py, mod / "tools" / "make_fixes.py", "--rando", rando, "--romfs", romfs,
                  *(["--map-list", map_list] if map_list else []), *([] if scan else ["--no-scan"])]]
        for cmd in steps:
            if subprocess.run([str(c) for c in cmd], cwd=root).returncode:
                print("prepared: %s failed: %s is as it was, and the files here may be a mix: run it again"
                      % (cmd[3].name, LIST), flush=True)
                return 1
        (mod / LESSONS).write_bytes(lessons.read_bytes())
    files = files_of(mod)
    if target.is_file():
        before = old.get("files") or {}
        with open(listed, "w", encoding="utf-8", newline="\n") as f:
            f.write(text_of(document(files, makers_of(mod / "tools"), seed, settings_of(mod))))
        changed = {n for n in set(files) | set(before) if files.get(n) != before.get(n)}
        print("prepared: %s written; %s" % (LIST, "there was none before" if not before else
                                            "%d files are other ones than before: %s" % (len(changed), _named(changed, 20))
                                            if changed else "every file is the one it named before"))
    else:
        print("prepared: no list written: this copy of the sources has no tools/target.json")
    if not scan:
        print("prepared: NOT SCANNED for the game's bytes: for use on this PC. Before any of it leaves this PC, "
              "release_build.py release (with --dry-run) must pass its scan")
    print("prepared: %d files made in %.0f s" % (len(files), time.monotonic() - began))
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="what", required=True)
    m = sub.add_parser("make", help="the whole set anew, and the list")
    m.add_argument("--rando", required=True, help="tools/rando of the Hookshot commit tools/target.json names")
    m.add_argument("--romfs", required=True, help="the game's romfs (read only)")
    m.add_argument("--map-list", help="make_fixes.py's, on a PC without test/local/world.json")
    m.add_argument("--scan", action="store_true", help="make the patches around the game's bytes the scan finds (about two hours)")
    m.add_argument("--same-seed-maker", action="store_true", help="tools/target.json's commit moved and left rando_seed.py and evfl/ as they were")
    m.add_argument("--replace-seed-maker", metavar="WHY", help="the list has a wrong seed maker for tools/target.json's commit, and "
                   "--rando is the right one: make with it; the reason is written into the list")
    c = sub.add_parser("check", help="is the set here the one the commit names?")
    c.add_argument("--mod", help="another folder that holds the set (default: this checkout's mod/)")
    for q in (m, c):
        q.add_argument("--root", default=ROOT, help=argparse.SUPPRESS)
    a = p.parse_args(argv)
    if a.what == "make":
        full = lambda x: os.path.abspath(x) if x else None   # (the tools run from the repository's root)
        return make(a.root, full(a.rando), full(a.romfs), a.scan, full(a.map_list), a.same_seed_maker,
                    a.replace_seed_maker)
    state, said = check(a.root, a.mod)
    print("PREPARED %s: %s" % (state, said))
    return {RIGHT: 0, WRONG: 1, NOT_CHECKED: 3}[state]


if __name__ == "__main__":
    sys.exit(main())
