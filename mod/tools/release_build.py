"""One pipeline for what leaves this PC: the public player repository's source snapshot, and the release package.

    python -I mod/tools/release_build.py --config <private config.json> player-repo --commit <rev> [--base <rev>]
    python -I mod/tools/release_build.py --config <private config.json> release --commit <rev> --prepared <folder>
        --staging <new folder outside every repository> [--game-version X --game-build-id HEX] [--test-build N] [--dry-run]

Nothing is ever pushed, posted or uploaded. Exit status 0 when every check passed, 1 when one failed, 2 on bad input.
One summary is printed at the end: PASS, FAIL and REVIEW lines (REVIEW: counted for a person to read, not a failure).

**The config** is a JSON file kept on this PC, outside every repository: the paths (the source repository, the local
player repository, Node, gitleaks, the game's romfs, the job queue), the private-detail patterns and the files the
real ids are read from. This script holds none of them, so it may be public; the config never may.

**player-repo** (preparation plan 1219, process idea 3): `git archive` of the source commit (CRLF, as every snapshot
so far), the exclusions (EXCLUDE: `STATUS.md`, `AGENTS.md`, `beta/`, `tools/` and the tests of those alone), a refusal of private or game-made paths, the
kept list against the base, the game-free checks on a copy (which must write nothing), the scans (file shapes, private
details, real ids, gitleaks, scan_shipped.py's patch and text rules), and only then a normal commit as Claude on top of
the base, made with plumbing (a temporary index; the player repository's own index and files are untouched until
`main` moves). The commit's tree is checked against a separate bare export and a fresh archive of it against the
export, and gitleaks reads the commit, before `main` moves. With `--base` other than `origin/main` the commit is left
at `refs/release-build/try` and `main` is not moved. An export equal to the base's tree commits nothing.

**release** (plan step 1): a clean archive of the pinned commit, twice; the seed tables, rules, version, world keys and
TS port generated in each with the repository's own tools (`export_seed.py`, `make_local.ts`, `sync_port.py`) and the
two compared; the prepared files (`data/fixes.json`, `data/fixes_typed.json`, `src/lessonEvents.ts`, `romfs/**.lspatch`,
and `ledgers/` for the scanner, never shipped) taken from `--prepared`; an allowlist of what may ship (anything else
fails); whole game files refused; the tables held to the values the commit's tools/target.json names and the prepared
files to its tools/prepared.json (tools/prepared.py: an older build's set agrees with itself, only the list tells); the pinned settings and comfort pieces checked in fixes.json, whole (every push
curve of the seed maker's FAST_PUSH_PARAMS, the night maps and ops make_fixes.py counts, each patch well formed, its
metadata its fixes_typed.json's), and every patch one it lists; the mod id and version pins; the index limits; secrets
and private details; scan_shipped.py over the staging folder, its report whole and its coverage over SCAN_MINIMUMS
(or the config's "scan_minimums"), a failed verdict passing only when review-only runs explain it; then a `.lsmod` packed
in `<staging>/out`, read back and compared with the manifest (every shipped file's SHA-256 and size, the content hash,
and the stored-size list for the release notes). `--dry-run` stops before packing, and so does any failure.
The package's scripts ship leaned (SHIP_LEANED below, on since a leaned package was seen in the game, 2026-12-24; `--lean`
says the same): without their whole-line comments and blank lines (`lean_scripts`, after the test sections are cut by their
markers; the code read the same before and after, and every licence notice kept), and Longshot's own checks run on the
scripts leaned so. The line an error names in play is then the package's, kept in `<staging>/mod/src`, not the
repository's: look its text up in the source commit. The player repository is the sources themselves, every comment kept.

`--test-build N` makes a build for a named tester, never a release: the staged copy (never the source) is version 0.0.N,
refused where mod.toml is at 0.0.N or a later 0.0.x itself, and is called "<name> (test build N)". Longshot takes three
plain numbers and no "-beta" (docs/modding/manifest.md, Versions). mod.toml's version is what the launcher and Longshot's
log show, src/fixed.ts BUILD_VERSION what the tracker's title and the mod's own log lines show: the two are set together,
and every build is held to having the same in both, so that a report names its build.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import ast
import fnmatch
import hashlib
import importlib.util
import io
import json
import os
import posixpath
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import tomllib
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
try:
    from sync_port import lean, notices
    import prepared as prepared_files
finally:
    sys.path.remove(HERE)

# ---------------------------------------------------------------- defaults (nothing private here)

EXCLUDE = ["STATUS.md", "AGENTS.md", "beta/", "tools/",
           # (tests of what is in tools/ or of mod/AGENTS.md and of nothing else: they cannot run without it)
           "logic/test/bad_arrangements.json", "logic/test/bad_arrangements.ts", "mod/tools/test_agents_md.py",
           "mod/tools/test_pots_back.py", "mod/tools/test_pot_pairs.py"]
# never in the player repository: private notes, the game's or the build's files. Some names are written with a
# one-letter [class], the same match to fnmatch, so this file's own text passes the private-detail scan it runs.
REFUSE = ["*HAND[O]FF*", "*MORNING*", "*BOARD*.md", "*TEST[-]SHEET*", "*.dmp", ".[c]laude/*", ".[c]odex/*",
          ".agents/*", "*/.[c]laude/*", "*/.[c]odex/*", "mod/data/*", "mod/romfs/*", "mod/src/port/*",
          "mod/src/lessonEvents.ts", "mod/test/local/*", "*/extracted-assets/*", "mod/local/*", "*.lsmod", "*.zs",
          "*.sarc", "*.bfevfl", "*.lspatch", "*.byml", "*.bgyml", "*.ainb", "*.msbt", "*.pack", "*.nca", "*.nsp",
          "*.xci", "*.keys", "prod.keys", "title.keys", "*.sav", "*.bin", "*.exe", "*.dll", "*.so", "*.pyc"]
CHECKS = [
    {"cmd": ["node", "--experimental-strip-types", "streams/test/node.ts"], "expect": "all the same"},
    {"cmd": ["node", "--experimental-transform-types", "place/test/fuzz.ts"], "expect": "the same"},
    {"cmd": ["node", "--experimental-transform-types", "rng/test/node.ts"], "expect": "all the same"},
    {"cmd": ["node", "--experimental-transform-types", "logic/test/unit.ts"]},
    {"cmd": ["node", "--experimental-transform-types", "logic/test/meter79.ts"]},
    {"cmd": ["node", "--experimental-transform-types", "logic/test/guard_settings.ts"]},
    {"cmd": ["node", "--experimental-transform-types", "logic/test/pedestal66.ts"]},
    {"cmd": ["node", "--experimental-transform-types", "logic/test/dodongo66.ts"]},
    {"cmd": ["node", "--experimental-transform-types", "logic/test/waits65.ts"]},
    {"cmd": ["node", "--experimental-transform-types", "hints/test/wording304.ts"]},
    {"cmd": ["node", "--experimental-transform-types", "hints/test/tracker68.ts"]},
    {"cmd": ["node", "--experimental-transform-types", "pipeline/test/text.test.ts"]},
    {"cmd": ["python", "mod/tools/test_make_fixes.py"]},
    {"cmd": ["python", "mod/tools/test_models.py"]},
    {"cmd": ["python", "mod/tools/test_pot_skin.py"]},
]
# what may ship in the release package (paths in the mod's folder); anything else fails
ALLOW = [r"mod\.toml", r"LICENSE", r"CREDITS\.md", r"README\.md", r"AGENTS\.md",
         r"src/(?!.*\.test\.tsx?$)[A-Za-z0-9_]+\.tsx?",
         r"src/port/[A-Za-z0-9_./-]+\.ts",
         r"data/(tables|version|worldkeys|rules64|rules65|fixes|fixes_typed)\.json",
         r"data/rules6[45]/[A-Za-z0-9_,.-]+\.json",
         r"images/randomizer(-large)?\.png",
         r"romfs/[A-Za-z0-9_./-]+\.lspatch",
         r"models/[a-z_]+\.lsmesh", r"skins/[a-z_]+\.png", r"look/pot_blue\.png"]
# the pictures drawn for the mod (CREDITS.md), by their SHA-256: the only binary files let past the shape scan. A changed
# or new picture is refused until it has been looked at and named here
PICTURES = {"d237a40b2f2055b16382eae72467d4a64970582864041560729536fe414fab0a",   # (look/pot_blue.png, tools/pot_skin.py)
            "fedf8e369919282873179d164e30efab08ade1be953b92c7d97943a11959f37c",
            "808fcc856b2c17b27e6e58705f26d664b7772b25ca0b107deff9766020853cdb"}
# our own models and images, the only binary files of the source: each by the SHA-256 of the file reviewed
MODELS = "models.json"   # (in mod/tools/, beside this script)
MODEL_PATH = re.compile(r"(?:mod/)?((?:models|skins)/[^/]+)")
# what the release takes from the prepared folder (made from the game on this PC)
PREPARED = [r"data/fixes\.json", r"data/fixes_typed\.json", r"src/lessonEvents\.ts", r"romfs/[A-Za-z0-9_./-]+\.lspatch"]
# Epona's own flow (fixes.json eponaAlias): src/content.ts serves it as an alias of Get_Epona's flow, its patch made of
# that flow's original (tools/epona_alias.py's TARGET, SOURCE)
EPONA_ALIAS = ("Event/EventFlow/WillowEponaOwn.bfevfl.zs", "Event/EventFlow/Get_Epona.bfevfl.zs")
# Triforce Hunt's ending (fixes.json triforceAlias): src/content.ts serves it as an alias of Defeat_Ganon's flow, its patch
# made of that flow's original (tools/triforce_alias.py's TARGET, SOURCE)
TRIFORCE_ALIAS = ("Event/EventFlow/WillowTriforceWin.bfevfl.zs", "Event/EventFlow/Defeat_Ganon.bfevfl.zs")
# the names reviewed for a patch's stored bytes (scan_shipped's `NAME @ PATH` lines, owner 12-20, names), in mod/tools/
PATCH_NAMES = "patch_names.txt"
# what `mod pack` leaves out anyway, and the folders the source holds that never ship: not shipped, not "unknown"
LEFT_OUT = [r"test/.*", r"tests/.*", r".*\.test\.tsx?", r"types/.*", r"node_modules/.*", r"(.*/)?\..*",
            r"tools/.*", r"tsconfig(\..*)?\.json", r"package(-lock)?\.json"]
DRIVERS = ["buydrive.ts", "cwdrive.ts", "doordrive.ts", "drive.ts", "dropsdrive.ts", "goalldrive.ts", "jabudrive.ts"]
RANDO_FILES = ["rando_seed.py", "evfl", "atlas_ways.json", "check_rules.txt", "dungeon_keyless.json",
               "overworld_rules.json", "dungeon_rules.json", "dungeon_rules_25.json", "dungeon_rules_61.json",
               "dungeon_rules_65.json", "overworld_rules_61.json", "overworld_rules_65.json"]
GENERATED = [r"data/(tables|version|worldkeys|rules64|rules65)\.json", r"data/rules6[45]/.*\.json", r"src/port/.*\.ts"]
MAGIC = [b"Yaz0", b"\x28\xb5\x2f\xfd", b"SARC", b"BY\x00", b"YB\x00", b"BY\x07", b"YB\x07", b"MsgStdBn", b"BNTX",
         b"FRES", b"BARS", b"BWAV", b"\x89PNG", b"\xff\xd8\xff", b"RIFF", b"NCA3", b"PFS0", b"BFEVFL", b"AIB ", b"RSTB",
         b"MDMP", b"PK\x03\x04", b"7z\xbc\xaf", b"Rar!", b"MZ"]
# Keep the bare prefixes split so scanning this source applies the same rules as any other file.
KEY_SHAPES = re.compile(rb"ghp_[A-Za-z0-9]{20}|github" rb"_pat_|gl" rb"pat-|xox[bap]-|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20}|"
                        rb"AIza[0-9A-Za-z_-]{30}|-----BEGIN [A-Z ]*PRIVATE KEY|"
                        rb"(?i:(password|api_key|secret_key|access_token|auth_token)\s*[:=]\s*['\"][^'\"]{6,})")
SCRIPT_EXT = (".ts", ".tsx", ".js", ".mjs", ".cjs", ".mts", ".cts", ".jsx")
SCRIPT_LIMIT = 2 << 20
SHIP_LEANED = True   # whether a release's scripts are leaned with no --lean said; tools/way2.py's gate judges what ships
LONGSHOT_MIN = (4, 2, 0)
# (the address in two literals, so this file's text passes the private-detail scan's email shape)
NOREPLY = "noreply" "@anthropic.com"
CO_AUTHOR = "Co-Authored-By: Claude Opus 5.6 <%s>" % NOREPLY
WHO = {"GIT_AUTHOR_NAME": "Claude", "GIT_AUTHOR_EMAIL": NOREPLY,
       "GIT_COMMITTER_NAME": "Claude", "GIT_COMMITTER_EMAIL": NOREPLY}


class Bad(Exception):
    """bad input: exit status 2"""


# ---------------------------------------------------------------- the report

class Report:
    def __init__(self, mode):
        self.mode, self.rows, self.facts = mode, [], {}

    def add(self, status, step, detail=""):
        self.rows.append((status, step, detail))
        print("%-6s %s%s" % (status, step, (": " + detail) if detail else ""), flush=True)

    def ok(self, step, detail=""):
        self.add("PASS", step, detail)

    def fail(self, step, detail=""):
        self.add("FAIL", step, detail)

    def review(self, step, detail=""):
        self.add("REVIEW", step, detail)

    def check(self, passed, step, detail=""):
        (self.ok if passed else self.fail)(step, detail)
        return passed

    @property
    def failed(self):
        return any(s == "FAIL" for s, _, _ in self.rows)

    def summary(self):
        n = {k: sum(1 for s, _, _ in self.rows if s == k) for k in ("PASS", "FAIL", "REVIEW")}
        print("\n==== %s summary: %d passed, %d failed, %d to review ====" % (self.mode, n["PASS"], n["FAIL"], n["REVIEW"]))
        for s, step, detail in self.rows:
            if s != "PASS":
                print("  %-6s %s%s" % (s, step, (": " + detail) if detail else ""))
        for k, v in self.facts.items():
            print("  %s: %s" % (k, v))
        print("RESULT: %s" % ("FAILED" if self.failed else "PASSED"))
        return 1 if self.failed else 0


# ---------------------------------------------------------------- small helpers

def git(repo, *args, env=None, input=None, check=True, text=True, autocrlf="false"):
    e = dict(os.environ, **(env or {}))
    r = subprocess.run(["git", "-C", repo, "-c", "core.autocrlf=" + autocrlf, *args], capture_output=True,
                       input=input, text=text, env=e)
    if check and r.returncode != 0:
        raise Bad("git %s: %s" % (" ".join(args[:3]), (r.stderr or "").strip()[-400:]))
    return r.stdout.strip() if text else r.stdout


def sha(data):
    return hashlib.sha256(data).hexdigest()


def walk(root):
    """{posix relative path: bytes} of every file under root"""
    out = {}
    for top, dirs, names in os.walk(root):
        dirs.sort()
        for n in sorted(names):
            full = os.path.join(top, n)
            with open(full, "rb") as f:
                out[os.path.relpath(full, root).replace(os.sep, "/")] = f.read()
    return out


def tree_hash(root):
    return {p: sha(b) for p, b in walk(root).items()}


def matches(path, globs):
    for g in globs:
        if g.endswith("/"):
            if path.startswith(g):
                return g
        elif fnmatch.fnmatchcase(path, g) or fnmatch.fnmatchcase(os.path.basename(path), g):
            return g
    return None


def full_match(path, regexes):
    return any(re.fullmatch(r, path) for r in regexes)


# a module's references to another of the mod's files, by its tokens: comments are dropped and every string literal
# (quotes, or a template's literal parts) is a candidate specifier, so `import ... from`, `export * from`, a bare
# `import "x"`, `import("x", {...})`, `require("x")` and a path kept in a constant all count (refused rather than missed).
# Only a proven type-only import is passed over: `import type {...} from "x"` / `export type {...} from "x"`, which
# TypeScript erases; `import type from "x"` (a default import named type) and `import { type A, b }` still load the file.
_WORD = re.compile(r"[\w$]+")
_REGEX_AFTER = set("(,=:[!&|?{};+-*%<>~^") | {"return", "typeof", "case", "do", "else", "in", "of", "new", "delete",
                                               "void", "throw", "yield", "await", "instanceof"}


def _js_tokens(text):
    """[(kind, value)]: kind w (word), p (one punctuation char), s (a string, or one literal part of a template),
    r (the inside of a regular expression, as written)"""
    out, i, n, tpl = [], 0, len(text), []  # tpl: brace depth inside each open template's ${ }

    def template(i):  # read a template's literal part from i; returns where to go on
        buf = []
        while i < n:
            c = text[i]
            if c == "\\":
                buf.append(text[i + 1:i + 2])
                i += 2
            elif c == "`":
                out.append(("s", "".join(buf)))
                return i + 1
            elif text.startswith("${", i):
                out.append(("s", "".join(buf)))
                tpl.append(0)
                return i + 2
            else:
                buf.append(c)
                i += 1
        out.append(("s", "".join(buf)))
        return n

    while i < n:
        c = text[i]
        if c.isspace():
            i += 1
        elif text.startswith("//", i):
            j = text.find("\n", i)
            i = n if j < 0 else j
        elif text.startswith("/*", i):
            j = text.find("*/", i + 2)
            i = n if j < 0 else j + 2
        elif c in "\"'":
            buf, i = [], i + 1
            while i < n and text[i] != c and text[i] != "\n":
                if text[i] == "\\":
                    buf.append(text[i + 1:i + 2])
                    i += 2
                else:
                    buf.append(text[i])
                    i += 1
            out.append(("s", "".join(buf)))
            i += 1
        elif c == "`":
            i = template(i + 1)
        elif c == "}" and tpl and tpl[-1] == 0:
            tpl.pop()
            i = template(i + 1)
        elif c == "/" and (not out or out[-1][1] in _REGEX_AFTER):
            i, cls, start = i + 1, False, i + 1  # a regular expression literal: read to its closing / and flags
            while i < n and text[i] != "\n" and (cls or text[i] != "/"):
                if text[i] == "\\":
                    i += 1
                elif text[i] == "[":
                    cls = True
                elif text[i] == "]":
                    cls = False
                i += 1
            m = _WORD.match(text, i + 1)
            end, i = i, m.end() if m else i + 1
            out.append(("r", text[start:end] + "/" + (m.group() if m else "")))
            out.append(("p", ")"))  # stands for a value: a / after it divides
        else:
            m = _WORD.match(text, i)
            if m:
                out.append(("w", m.group()))
                i = m.end()
            else:
                if tpl and c == "{":
                    tpl[-1] += 1
                elif tpl and c == "}":
                    tpl[-1] -= 1
                out.append(("p", c))
                i += 1
    return out


def _type_only(toks, k):
    """whether the string toks[k] is the specifier of `import type {...} from` / `export type {...} from`"""
    if k < 2 or toks[k - 1] != ("w", "from") or toks[k - 2] != ("p", "}"):
        return False
    j, depth = k - 2, 0
    while j >= 0:
        kind, v = toks[j]
        if kind == "s":
            return False
        if (kind, v) == ("p", "}"):
            depth += 1
        elif (kind, v) == ("p", "{"):
            depth -= 1
            if depth == 0:
                break
        j -= 1
    return j >= 2 and toks[j - 1] == ("w", "type") and toks[j - 2] in (("w", "import"), ("w", "export"))



# Keep test entry points in the private checkout. Only these named, balanced
# sections may be omitted from the staged copies. The import guard runs afterwards.
_DRIVER_BLOCKS = {
    "src/health.ts": "health-log",
    "src/shopentry.ts": "target-import shop-targets",
    "src/main.ts": "play-import drops-import cw-import door-imports buy-import save-folder-import save-folder-test play-log buy-mode play-start extra-start trust-bypass drops drives",
    "src/tracker.tsx": "go-import zone zone-value pick pick-value shots shot-drives",
}


_TEST_SETTINGS = set(("maps pins giftsHere standIn trust noShops noDoors makeFault failTries seedPickTest saveFolderTest play buyDrive "
                      "cwDrive cwClockSeconds dropsDrive fixDrive healthDrive doorDrive trackerShots").split())


def player_manifest(raw):
    # Keep comments and spelling intact, then compare the entire parsed result.
    try:
        doc = tomllib.loads(raw.decode())
        rows = doc["settings"]
        parts = re.split(rb"(?m)(?=^\[\[settings\]\][ \t]*\r?$)", raw)
        removed = [row["id"] for row in rows if "(tests)" in row["label"]]
        if sorted(removed) != sorted(_TEST_SETTINGS) or len(parts) != len(rows) + 1:
            raise Bad("mod.toml: unexpected test settings or table layout")
        keep = [row["id"] not in _TEST_SETTINGS for row in rows]
        result = parts[0] + b"".join(part for part, take in zip(parts[1:], keep) if take)
        doc["settings"] = [row for row, take in zip(rows, keep) if take]
        if tomllib.loads(result.decode()) != doc:
            raise Bad("mod.toml: player settings changed")
        return result
    except (ValueError, KeyError, TypeError) as exc:
        raise Bad("mod.toml: invalid player manifest") from exc


def player_sources(ship):
    if not (all(path in ship for path in _DRIVER_BLOCKS) or b"(tests)" in ship.get("mod.toml", b"")
            or any(b"@driver-" in ship.get(path, b"") for path in _DRIVER_BLOCKS)):
        return  # minimal, driver-free inputs

    for path, sequence in _DRIVER_BLOCKS.items():
        data = ship.get(path, b"")
        seen, kept, active = [], [], None
        for line in data.splitlines(keepends=True):
            if b"@driver-" not in line:
                if active is None:
                    kept.append(line)
                continue
            marker = re.fullmatch(rb"// @driver-(begin|end) ([a-z-]+)", line.strip())
            if not marker:
                raise Bad(f"{path}: invalid driver marker")
            action, label = marker[1], marker[2].decode("ascii")
            if action == b"begin" and active is None:
                active = label
                seen.append(label)
            elif action == b"end" and active == label:
                active = None
            else:
                raise Bad(f"{path}: mismatched driver marker {label}")
        if active or seen != sequence.split():
            raise Bad(f"{path}: missing or unexpected driver sections")
        ship[path] = b"".join(kept)

    # Freeze test overrides at their safe defaults without reading absent settings.
    main = ship["src/main.ts"]
    for key in ("maps", "pins", "giftsHere", "makeFault", "failTries", "seedPickTest", "trust", "standIn", "noShops", "noDoors"):
        boolean = key in ("trust", "standIn", "noShops", "noDoors")
        expr = f'settings.get("{key}")'.encode() + (b" === true" if boolean else b' ?? ""')
        if main.count(expr) != (2 if key in ("pins", "trust") else 1):
            raise Bad(f"src/main.ts: changed test override {key}")
        main = main.replace(expr, b"false" if boolean else b'""')
    ship["src/main.ts"] = main
    if "mod.toml" in ship:
        ship["mod.toml"] = player_manifest(ship["mod.toml"])


def lean_scripts(ship):
    """The scripts of the package ({mod path: bytes}, changed in place) without their whole-line comments and blank
    lines (sync_port.py's `lean`, which says what goes and what stays): a mod's scripts are 2 MiB at most, and about a
    quarter of ours is words for us. The repository and the player repository keep every word. So the line an error names
    in play is the package's line, not the repository's: `release` leaves the leaned scripts in <staging>/mod/src to look
    it up in. Only after player_sources: its markers are whole-line comments. A script whose code reads differently
    leaned (_js_tokens: every word, mark, text and regular expression outside comments, in order), or that lost a line
    naming a licence, a copyright or a change (`notices`), is left whole and named. One thing this proof cannot see:
    _js_tokens knows no JSX, so on-screen text of a .tsx that looks like a comment (`// so` between two tags) is a comment
    to it. That `lean` keeps such text rests on its own reading of the tags, and on test_lean.py's test of it.
    Returns (scripts, bytes before, bytes after, [the scripts named])."""
    count = before = after = 0
    bad = []
    for p in sorted(ship):
        if not (p.startswith("src/") and p.endswith((".ts", ".tsx"))):
            continue
        count, before = count + 1, before + len(ship[p])
        try:
            text = ship[p].decode("utf-8")
            out = lean(text, jsx=p.endswith(".tsx"))
            if _js_tokens(out) == _js_tokens(text) and notices(out) == notices(text) and lean(out, jsx=p.endswith(".tsx")) == out:
                ship[p] = out.encode("utf-8")
            else:
                bad.append(p)
        except UnicodeDecodeError:
            bad.append(p)
        after += len(ship[p])
    return count, before, after, bad


MOD_LINE = {k: re.compile(rb'(?m)^(%s = ")([^"\r\n]*)(")(?=[ \t]*\r?$)' % k.encode()) for k in ("name", "version")}
BUILD_LINE = re.compile(rb'(?m)^(export const BUILD_VERSION = ")([^"\r\n]*)(")')


def stamp_test_build(ship, n):
    """the staged mod.toml's name and version and fixed.ts's BUILD_VERSION made test build n's (see the head)"""
    if type(n) is not int or not 1 <= n <= 65535:
        raise Bad("--test-build: a whole number from 1 to 65535")
    # (the manifest's own name and version stand before its first table: a setting may have a name line too)
    toml = ship.get("mod.toml", b"")
    first = re.search(rb"(?m)^[ \t]*\[", toml)
    cut = first.start() if first else len(toml)
    head, rest = toml[:cut], toml[cut:]
    fixed = ship.get("src/fixed.ts", b"")
    for where, rx, text in (("mod.toml: name", MOD_LINE["name"], head), ("mod.toml: version", MOD_LINE["version"], head),
                            ("src/fixed.ts: BUILD_VERSION", BUILD_LINE, fixed)):
        if len(rx.findall(text)) != 1:
            raise Bad("%s: %d lines, one wanted" % (where, len(rx.findall(text))))
    used = re.fullmatch(rb"0\.0\.(\d+)", MOD_LINE["version"].search(head)[2])   # (a release's own: its number is taken)
    if used and n <= int(used[1]):
        raise Bad("--test-build %d: mod.toml's version is 0.0.%d already: give %d or more" % (n, int(used[1]), int(used[1]) + 1))
    version = b"0.0.%d" % n
    head = MOD_LINE["name"].sub(lambda m: m[1] + m[2] + b" (test build %d)" % n + m[3], head)
    head = MOD_LINE["version"].sub(lambda m: m[1] + version + m[3], head)
    ship["mod.toml"] = head + rest
    ship["src/fixed.ts"] = BUILD_LINE.sub(lambda m: m[1] + version + m[3], fixed)


def driver_imports(files, drivers):
    """[(shipped file, driver)] for each file of `files` ({mod path: bytes}; drivers themselves passed over) that names
    a test driver in code (see above): a file named in `drivers` in the mod's src/, by a relative path with .ts, .tsx,
    .js or none"""
    out = set()
    for p, b in files.items():
        if not p.endswith(SCRIPT_EXT) or (p.startswith("src/") and os.path.basename(p) in drivers):
            continue
        toks = _js_tokens(b.decode("utf-8", "replace"))
        for s in [v for k, (kind, v) in enumerate(toks) if kind == "s" and not _type_only(toks, k)]:
            if not s.startswith("."):
                continue
            t = posixpath.normpath(posixpath.join(posixpath.dirname(p), s))
            stem = re.sub(r"\.(tsx?|m?js|jsx)$", "", t)
            for cand in (t, stem + ".ts", stem + ".tsx"):
                if posixpath.dirname(cand) == "src" and posixpath.basename(cand) in drivers:
                    out.add((p, cand))
                    break
    return sorted(out)


def inside_repo(path):
    """the git repository a path lies in (its nearest existing folder), or None"""
    p = os.path.abspath(path)
    while not os.path.isdir(p):
        p = os.path.dirname(p)
    r = subprocess.run(["git", "-C", p, "rev-parse", "--show-toplevel"], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else None


def archive(repo, rev, dest, eol="crlf", paths=()):
    """git archive of rev into dest (a new folder): text files' line ends as eol says (crlf: core.autocrlf=true; the
    scripts, which .gitattributes holds LF in a checkout and so in git's archive too, are turned here)"""
    raw = git(repo, "archive", "--format=tar", rev, "--", *paths, text=False,
              autocrlf="true" if eol == "crlf" else "false")
    os.makedirs(dest)
    with tarfile.open(fileobj=io.BytesIO(raw)) as t:
        for m in t.getmembers():
            if m.issym() or m.islnk() or not (m.isfile() or m.isdir()):
                if m.name == "pax_global_header":
                    continue
                raise Bad("%s: %s is a link or a special file" % (rev, m.name))
            parts = m.name.split("/")
            if m.name.startswith("/") or ".." in parts:
                raise Bad("%s: unsafe path %s" % (rev, m.name))
            if m.isfile():
                full = os.path.join(dest, *parts)
                os.makedirs(os.path.dirname(full), exist_ok=True)
                b = t.extractfile(m).read()
                if eol == "crlf" and m.name.endswith((".ts", ".tsx")) and b"\r\n" not in b:
                    b = b.replace(b"\n", b"\r\n")
                with open(full, "wb") as f:
                    f.write(b)


def load_module(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    folder = os.path.dirname(path)
    sys.path.insert(0, folder)
    try:
        spec.loader.exec_module(mod)
    finally:
        sys.path.remove(folder)
    return mod


# ---------------------------------------------------------------- scans shared by both modes

def own_models():
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), MODELS), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def reviewed_models(files):
    """the files that are, byte for byte, one of our own reviewed models or images"""
    ours = own_models()
    return {p for p, b in files.items() if (m := MODEL_PATH.fullmatch(p)) and ours.get(m[1]) == sha(b)}


def scan_excludes(files):
    """the scanner's --exclude for each reviewed model and image, by its exact path: their review is the hash (any other
    file there fails scan_shapes). Its byte rule cannot judge them: runs of 16 bytes of floats and pixels meet the
    game's files by chance, 6.7 million times for one mesh and one image in 2% of them"""
    return [x for p in sorted(reviewed_models(files)) for x in ("--exclude", p)]


def scan_shapes(files, binary_ok=()):
    """NUL bytes, not UTF-8, game-format magic (at the start: fails; inside: review), base64 and 64-hex blobs"""
    fail, review, ours = [], [], reviewed_models(files)
    b64 = re.compile(rb"[A-Za-z0-9+/]{120,}={0,2}")
    hex64 = re.compile(rb"(?<![0-9A-Fa-f])[0-9A-Fa-f]{64,}(?![0-9A-Fa-f])")
    for p, b in sorted(files.items()):
        if matches(p, binary_ok) or hashlib.sha256(b).hexdigest() in PICTURES:
            continue
        if MODEL_PATH.fullmatch(p):
            if p not in ours:
                fail.append("%s is not the reviewed model or image (tools/%s)" % (p, MODELS))
            continue
        for m in MAGIC:
            if b.startswith(m):
                fail.append("%s starts like a %r file" % (p, m))
                break
        else:
            if b"\0" in b:
                fail.append("%s holds NUL bytes" % p)
            else:
                try:
                    b.decode("utf-8")
                except UnicodeDecodeError:
                    fail.append("%s is not UTF-8" % p)
        inner = [m for m in MAGIC if len(m) >= 4 and m not in (b"RIFF", b"PK\x03\x04", b"MZ") and m in b[1:]]
        if inner:
            review.append("%s %s" % (p, inner))
        if b64.search(b) or hex64.search(b):
            review.append("%s has a long base64 or hex run" % p)
    return fail, review


PRINTABLE_RUN = re.compile(r"[^\n]{4,}")


def private_text(b):
    """the text the private-detail scan reads: a text file whole; a binary one (a NUL, or not UTF-8: a patch's
    compressed bytes) as printable runs of 4+ characters, each on its own line. A pointer
    written into a binary is such a run; two printable bytes among compressed ones (a tilde and a slash in a patch) are not"""
    if b"\0" not in b:
        try:
            return b.decode("utf-8")
        except UnicodeDecodeError:
            pass
    # Invalid bytes separate runs. A valid non-ASCII letter can be part of a path.
    text = b.decode("utf-8", "surrogateescape")
    lines = "".join(c if c.isprintable() else "\n" for c in text)
    return "\n".join(m.group() for m in PRINTABLE_RUN.finditer(lines))


def scan_private(files, patterns):
    """[(label, uses, files, fail?)] of each private-detail pattern (config); LICENSE files and our own pictures
    (PICTURES: their bytes are compressed pixels, a chance run of them no pointer; test_release_build checks they hold
    no text) are left out"""
    out = []
    texts = {p: private_text(b) for p, b in files.items()
             if os.path.basename(p) != "LICENSE" and hashlib.sha256(b).hexdigest() not in PICTURES}
    for pat in patterns:
        rx = re.compile(pat["regex"], re.I)
        uses = nfiles = 0
        for p, text in texts.items():
            n = len(rx.findall(text))
            uses += n
            nfiles += bool(n)
        out.append((pat["label"], uses, nfiles, bool(pat.get("fail", True))))
    return out


HEX_ID = re.compile(r"(?<![0-9A-Fa-fx])(?:0x)?([0-9A-Fa-f]{16})(?![0-9A-Fa-f])")
DEC_ID = re.compile(r"(?<!\d)(\d{17,20})(?!\d)")


def ids_in(text):
    return [int(m.group(1), 16) for m in HEX_ID.finditer(text)] + \
           [int(m.group(1)) for m in DEC_ID.finditer(text) if int(m.group(1)) < 2 ** 64]


def scan_ids(files, refs):
    """(uses, files) of the game's real ids (read from the config's reference files, never printed)"""
    real = set()
    for r in refs:
        with open(r, encoding="utf-8", errors="replace") as f:
            real.update(v for v in ids_in(f.read()) if v > 2 ** 40)
    uses, hit = 0, 0
    for p, b in files.items():
        n = sum(1 for v in ids_in(b.decode("utf-8", "replace")) if v in real)
        uses += n
        hit += bool(n)
    return uses, hit, len(real)


def scan_keys(files):
    return sorted(p for p, b in files.items() if KEY_SHAPES.search(b))


# What gitleaks takes for a key and is none, each read by hand and let past by its exact text in its exact file only.
GITLEAKS_REVIEWED = {
    ("data/fixes_typed.json", "Npc_Goron_DaruniaJr_Adult_C1C2C3C4C5_TTTTT"):
        "the name of a row of the game's, in the list of the flows a row can reach (2026-12-25)",
}


def gitleaks_reviewed(find, root):
    """the reviewed text a find of gitleaks is, whole, or None: the report hides the text, so it is read at its place"""
    try:
        if find["RuleID"] != "generic-api-key":
            return None
        path = os.path.relpath(find["File"], root).replace(os.sep, "/")
        with open(find["File"], encoding="utf-8") as f:
            line = f.read().split("\n")[find["StartLine"] - 1]
        a, z = find["StartColumn"], find["EndColumn"]
        # (its columns count from 1 on a file's first line and one higher on the others: a letter more on both sides is read)
        text = line[max(0, a - 2):z + 1]
        return next((v for p, v in GITLEAKS_REVIEWED if p == path and '"%s"' % v in text and len(v) + 16 > z - a), None)
    except (KeyError, IndexError, TypeError, ValueError, OSError):
        return None


def gitleaks(cfg, R, step, args, work):
    exe = cfg.get("gitleaks")
    if not exe or not os.path.isfile(exe):
        R.review(step, "gitleaks not installed: the key-shape scan stands alone")
        return
    out = os.path.join(work, "gitleaks-%d.json" % len(R.rows))
    r = subprocess.run([exe, *args, "--no-banner", "--redact", "--report-format", "json", "--report-path", out,
                        "--exit-code", "3"], capture_output=True, text=True)
    if r.returncode == 3:
        try:
            with open(out, encoding="utf-8") as f:
                finds = json.load(f)
            known = [gitleaks_reviewed(x, args[1]) for x in finds] if args[0] == "dir" else [None] * len(finds)
            if finds and all(known):
                R.review(step, "%d reviewed: %s" % (len(finds), "; ".join(sorted(set(known)))))
                return
            n = known.count(None)
        except (OSError, TypeError, ValueError):
            n = "?"
        R.fail(step, "gitleaks found %s leaks (report %s)" % (n, out))
    elif r.returncode != 0:
        R.fail(step, "gitleaks could not run: %s" % (r.stderr or r.stdout).strip()[-300:])
    else:
        R.ok(step, "no leaks")


def queued(cfg, name, cmd):
    """the command through the PC's job queue in light mode (config "queue"), or as it is"""
    q = cfg.get("queue")
    return [*q, "run", name, "--mode", "light", "--", *cmd] if q else cmd


# The 12-18 whole-game scan saw 186583 game files, 35.2 GB decoded, 8640 message files and 329762 strings. A scan under
# about half of any of them saw less of the game than a whole one (a romfs cut short, --limit, no Mals folder): it
# fails. The private config's "scan_minimums" may set others; a floor is never under 1 (a review of 3241083).
SCAN_MINIMUMS = {"game_files": 90000, "game_bytes_decoded": 17_000_000_000, "game_message_files": 4000,
                 "game_strings": 150000}
REPORT_FIELDS = {"passed": bool, "files": int, "problems": list, "sha_matches": list, "byte_runs": list,
                 "patches": dict, "coverage_problems": list, "text": dict}
GAME_FIELDS = {"game_files": int, "game_bytes_decoded": int}
TEXT_FIELDS = {"game_message_files": int, "game_strings": int, "runs_failing": list}


def scan_minimums(cfg):
    m = dict(SCAN_MINIMUMS)
    m.update(cfg.get("scan_minimums") or {})
    return {k: max(1, int(v)) for k, v in m.items()}


def _is(v, t):
    return isinstance(v, t) and (t is not int or not isinstance(v, bool))


def scan_coverage(rep, mins, game=True):
    """[failure lines] of a scan report that is not whole, or that saw less of the game than mins (game: the byte
    scan ran, not --patches-only; the text pass always runs)"""
    lost = [k for k, t in dict(REPORT_FIELDS, **(GAME_FIELDS if game else {})).items() if not _is(rep.get(k), t)]
    t = rep.get("text") if isinstance(rep.get("text"), dict) else {}
    lost += ["text." + k for k, ty in TEXT_FIELDS.items() if not _is(t.get(k), ty)]
    if lost:
        return ["the scan report is incomplete: no %s" % ", ".join(lost)]
    bad = ["coverage: %s" % c for c in rep["coverage_problems"][:4]]
    counts = [("game strings", t["game_strings"], "game_strings"),
              ("game message files", t["game_message_files"], "game_message_files")]
    if game:
        counts = [("game files", rep["game_files"], "game_files"),
                  ("game bytes decoded", rep["game_bytes_decoded"], "game_bytes_decoded")] + counts
    bad += ["%s %d, under %d" % (label, n, mins[k]) for label, n, k in counts if n < mins[k]]
    return bad


def release_gate(rep, mins):
    """([failure lines], {kind: review count}) of the release's scan: a whole report that saw the whole game; any run
    of the game's in a patch, any run but a name, text or low-diversity one in our own files, a problem, a whole file,
    a failing patch rule or a text run fails. A failed verdict passes only when those review runs alone explain it."""
    bad = scan_coverage(rep, mins)
    if bad and bad[0].startswith("the scan report is incomplete"):
        return bad, {}
    bad += ["problem: %s" % p for p in rep["problems"][:3]]
    bad += ["whole file: %s" % s for s in rep["sha_matches"][:3]]
    review = {}
    for f in rep["byte_runs"]:
        f = f if isinstance(f, dict) else {}
        shipped = str(f.get("shipped", "?"))
        kinds = f.get("kinds") if isinstance(f.get("kinds"), dict) else {}
        if shipped.startswith("romfs/") or not kinds or set(kinds) - {"name", "text", "low-diversity"}:
            bad.append("%s: %s byte runs of the game, longest %s, %s" % (shipped, f.get("runs"), f.get("longest"), kinds))
        else:
            for k, v in kinds.items():
                review[k] = review.get(k, 0) + v
    for g, s in rep["patches"].items():
        for x in (s.get("failing") or []) if isinstance(s, dict) else ["?"]:
            x = x if isinstance(x, dict) else {}
            bad.append("%s patch %s: %s" % (g, x.get("patch", "?"), ",".join(x.get("rules") or ["?"])))
    bad += ["text: %s %s words" % (r.get("shipped"), r.get("words")) if isinstance(r, dict) else "text: %s" % r
            for r in rep["text"]["runs_failing"]]
    if not rep["passed"] and not bad and not review:
        bad.append("the scanner failed and its report does not say why")
    return bad, review


def run_scanner(cfg, R, step, shipped, work, extra=(), gate=None):
    """scan_shipped.py over a folder; gate(report) -> [failure lines] (default: the scanner's own verdict, on a whole
    report whose text pass read the game's text)"""
    if not cfg.get("romfs"):
        R.fail(step, "no romfs in the config: the scanner cannot run")
        return None
    out = os.path.join(work, "scan-%d.json" % len(R.rows))
    cmd = cfg.get("scanner_cmd") or [sys.executable, "-I", os.path.join(HERE, "scan_shipped.py")]
    cmd = queued(cfg, "release-build-scan", [*cmd, "--shipped", shipped, "--romfs", cfg["romfs"], "--json", out,
                                             "--workers", str(cfg.get("scanner_workers", 2)), *extra])
    t0 = time.time()
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    with open(os.path.join(work, "scan-%d.log" % len(R.rows)), "w", encoding="utf-8") as f:
        f.write(r.stdout + r.stderr)
    try:
        with open(out, encoding="utf-8") as f:
            rep = json.load(f)
    except (OSError, ValueError):
        R.fail(step, "the scanner gave no report (exit %d): %s" % (r.returncode, (r.stdout + r.stderr).strip()[-300:]))
        return None
    if not isinstance(rep, dict):
        R.fail(step, "the scanner's report is not an object (exit %d)" % r.returncode)
        return None
    if gate is None:
        bad = [] if rep.get("passed") is True and r.returncode == 0 else ["the scanner failed (exit %d)" % r.returncode]
        bad += scan_coverage(rep, scan_minimums(cfg), game="--patches-only" not in extra)
    else:
        bad = gate(rep)
        if r.returncode not in (0, 1):
            bad.append("the scanner stopped (exit %d)" % r.returncode)
        elif rep.get("passed") is True and r.returncode:
            bad.append("the scanner passed and exited %d" % r.returncode)
    t = rep.get("text") if isinstance(rep.get("text"), dict) else {}
    ri = t.get("runs_info") if isinstance(t.get("runs_info"), dict) else {}
    info = "%s files, %d text runs of 8+ words, %d of 5-7 for review, %.0f s" % (
        rep.get("files", 0), len(t["runs_failing"]) if isinstance(t.get("runs_failing"), list) else 0,
        sum(v for v in ri.values() if _is(v, int)), time.time() - t0)
    R.check(not bad, step, "; ".join(bad[:6]) + ("; " if bad else "") + info)
    return rep


def sub_flows(cfg, R, step, checkout, rando, shipped):
    """the pinned commit's tools/check_sub_flows.py on the staged mod: every row that starts a flow we change lists every
    flow file it can reach (before nightly 1900 the game never opens a talk whose row is short)"""
    tool = os.path.join(checkout, "mod", "tools", "check_sub_flows.py")
    if not cfg.get("romfs") or not os.path.isfile(tool):
        R.fail(step, "no romfs in the config" if os.path.isfile(tool) else "mod/tools/check_sub_flows.py is not in the pinned commit")
        return
    r = subprocess.run([sys.executable, "-I", "-B", tool, rando, cfg["romfs"], shipped], capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    lines = [x.strip() for x in (r.stdout + r.stderr).splitlines() if x.strip()]
    R.check(r.returncode == 0 and lines[-1:] == ["PASS"], step, "; ".join(lines[-6:]))


def run_checks(cfg, R, root):
    """the game-free checks in a copy (root); they must pass and write nothing"""
    before = tree_hash(root)
    node = cfg.get("node") or "node"
    for c in cfg.get("checks", CHECKS):
        cmd = [node if x == "node" else (sys.executable if x == "python" else x) for x in c["cmd"]]
        name = " ".join(c["cmd"][-1:])
        if not os.path.exists(os.path.join(root, c["cmd"][-1])) and not c.get("inline"):
            R.fail("check " + name, "not in the export")
            continue
        try:
            r = subprocess.run(cmd, cwd=root, capture_output=True, text=True, encoding="utf-8", errors="replace",
                               timeout=c.get("timeout", 600))
        except subprocess.TimeoutExpired:
            R.fail("check " + name, "timed out")
            continue
        except OSError as e:
            R.fail("check " + name, str(e))
            continue
        text = r.stdout + r.stderr
        lines = [ln for ln in (r.stdout.strip() or r.stderr.strip()).splitlines() if ln.strip()]
        last = [ln for ln in lines if c.get("expect") and c["expect"] in ln][-1:] or lines[-1:] or [""]
        ok = r.returncode == 0 and (not c.get("expect") or c["expect"] in text)
        R.check(ok, "check " + name, ("exit %d; " % r.returncode) + last[0][:160])
    after = tree_hash(root)
    changed = sorted(p for p in set(before) | set(after) if before.get(p) != after.get(p))
    R.check(not changed, "checks wrote nothing", ", ".join(changed[:5]))


def check_private(cfg, R, files, title):
    pats = cfg.get("private_patterns")
    if pats:
        res = scan_private(files, pats)
        bad = ["%s %d in %d files" % (lab, u, n) for lab, u, n, f in res if f and u]
        R.check(not bad, title + " (%d patterns)" % len(res), "; ".join(bad))
        counts = ["%s %d/%d" % (lab, u, n) for lab, u, n, f in res if not f and u]
        if counts:
            R.review("private-detail counts" if title == "private details" else title + " counts", "; ".join(counts))
    else:
        R.fail("private details", "no private_patterns in the config")


def common_scans(cfg, R, files, work, binary_ok=()):
    fail, review = scan_shapes(files, binary_ok)
    R.check(not fail, "shape: no game-format, binary or non-UTF-8 files", "; ".join(fail[:5]))
    if review:
        R.review("shape", "%d items (magic inside a file, long base64/hex): %s" % (len(review), "; ".join(review[:4])))
    keys = scan_keys(files)
    R.check(not keys, "secrets: key shapes", ", ".join(keys[:5]))
    # (a reviewed model or image holds numbers and pixels alone, as tools/test_models.py checks: 10 MB of them hold any
    #  two letters by chance, a home folder's sign 25 times)
    ours = reviewed_models(files)
    if ours:
        R.ok("our models and images", "%d, each the reviewed file (tools/%s)" % (len(ours), MODELS))
    check_private(cfg, R, {p: b for p, b in files.items() if p not in ours}, "private details")
    refs = [r for r in cfg.get("id_refs", []) if os.path.isfile(r)]
    if refs:
        uses, nf, nreal = scan_ids(files, refs)
        base = cfg.get("id_baseline") or {}
        same = base.get("uses") == uses and base.get("files") == nf
        R.review("real ids", "%d uses in %d files (%d reference ids from %d files)%s" % (
            uses, nf, nreal, len(refs), "; as the baseline" if same else "; baseline %s" % base))
    else:
        R.review("real ids", "no reference files on this PC: not counted")


# ---------------------------------------------------------------- player-repo mode

def player_repo(cfg, a):
    R = Report("player-repo")
    src, pub = cfg["source_repo"], cfg["player_repo"]
    full = git(src, "rev-parse", "--verify", a.commit + "^{commit}")
    R.facts["source"] = full
    branch = cfg.get("player_branch", "main")
    if git(pub, "status", "--porcelain", "--untracked-files=all"):
        raise Bad("the player repository has changes: %s" % pub)
    if git(pub, "symbolic-ref", "HEAD") != "refs/heads/" + branch:
        raise Bad("the player repository is not on %s" % branch)
    head = git(pub, "rev-parse", "HEAD")
    upstream = git(pub, "rev-parse", "origin/" + branch)
    if head != upstream:
        raise Bad("%s is not origin/%s (unpushed or behind): %s vs %s" % (branch, branch, head[:10], upstream[:10]))
    base = git(pub, "rev-parse", "--verify", (a.base or "origin/" + branch) + "^{commit}")
    R.facts["base"] = base
    work = new_work(cfg)
    R.facts["work"] = work
    export = os.path.join(work, "export")
    archive(src, full, export, cfg.get("eol", "crlf"))

    # exclusions and refusals
    files = walk(export)
    excl = cfg.get("exclude", EXCLUDE)
    gone = [p for p in files if matches(p, excl) or p == ".gitattributes"]   # (the source's rule for its own checkouts)
    for p in gone:
        os.remove(os.path.join(export, *p.split("/")))
    prune_empty(export)
    files = {p: b for p, b in files.items() if p not in gone}
    R.ok("exclusions", "%d files left out (%s), %d kept" % (len(gone), ", ".join(excl), len(files)))
    refused = ["%s (%s)" % (p, matches(p, cfg.get("refuse", REFUSE))) for p in files if matches(p, cfg.get("refuse", REFUSE))]
    R.check(not refused, "no private or game-made paths", "; ".join(refused[:8]))
    ga = [p for p in files if os.path.basename(p) == ".gitattributes" and
          re.search(rb"(^|\s)(-?text|eol|ident|filter|working-tree-encoding)\b", files[p])]
    R.check(not ga, "no .gitattributes that changes checked-out files", ", ".join(ga))
    eol = cfg.get("eol", "crlf")
    lf = [p for p, b in files.items() if b"\n" in b and b"\0" not in b and
          (eol == "crlf") != (b.count(b"\r\n") == b.count(b"\n"))]
    R.check(not lf, "line ends %s throughout" % eol.upper(), lf and "%d files differ: %s" % (len(lf), ", ".join(lf[:5])) or "")
    old = set(git(pub, "ls-tree", "-r", "--name-only", base).splitlines())
    added, removed = sorted(set(files) - old), sorted(old - set(files))
    if added or removed:
        R.review("kept list vs base", "%d added (%s), %d removed (%s)" % (
            len(added), ", ".join(added[:6]), len(removed), ", ".join(removed[:6])))
    else:
        R.ok("kept list vs base", "the same %d paths" % len(files))

    # checks on a copy, then the scans
    copy = os.path.join(work, "checks")
    shutil.copytree(export, copy)
    run_checks(cfg, R, copy)
    common_scans(cfg, R, files, work)
    gitleaks(cfg, R, "gitleaks (export folder)", ["dir", export], work)
    view = os.path.join(work, "scanview")
    text_view(export, view)
    run_scanner(cfg, R, "scan_shipped (patch and text rules)", view, work, ["--patches-only", *scan_excludes(files)])
    shutil.rmtree(view, ignore_errors=True)
    shutil.rmtree(copy, ignore_errors=True)
    if R.failed:
        R.fail("commit", "not made: a check or a scan failed")
        return R.summary()

    # the commit, by plumbing (a temporary index), checked before main moves
    tree = index_tree(pub, export, os.path.join(work, "index"))
    bare = os.path.join(work, "bare")
    subprocess.run(["git", "init", "-q", "--bare", bare], check=True)
    tree2 = index_tree(bare, export, os.path.join(work, "index2"), bare=True)
    if not R.check(tree == tree2, "tree equals a separate bare export", tree[:12]):
        return R.summary()
    base_tree = git(pub, "rev-parse", base + "^{tree}")
    if tree == base_tree:
        R.ok("no change", "the export is the base's tree %s: nothing to commit" % tree[:12])
        R.facts["tree"] = tree
        shutil.rmtree(export, ignore_errors=True)
        shutil.rmtree(bare, ignore_errors=True)
        return R.summary()
    msg = a.message or ("Source snapshot: %s %s\n\nSource: %s. Left out as before: %s." % (
        cfg.get("source_name", "source"), full[:7], full, ", ".join(excl)))
    if CO_AUTHOR not in msg:
        msg = msg.rstrip() + "\n\n" + CO_AUTHOR + "\n"
    commit = git(pub, "commit-tree", tree, "-p", base, "-F", "-", input=msg, env=WHO)
    R.facts["commit"] = commit
    fresh = os.path.join(work, "fresh")
    archive(pub, commit, fresh, eol="lf")
    R.check(tree_hash(fresh) == tree_hash(export), "a fresh archive of the commit equals the export")
    shutil.rmtree(fresh, ignore_errors=True)
    who = git(pub, "log", "-1", "--format=%an <%ae> | %cn <%ce>", commit)
    R.check(who == "Claude <{0}> | Claude <{0}>".format(NOREPLY), "commit author and committer", who)
    gitleaks(cfg, R, "gitleaks (the new commit)", ["git", pub, "--log-opts", "%s..%s" % (base, commit)], work)
    if R.failed:
        R.fail("main", "not moved: the commit %s is left unreferenced" % commit[:10])
        return R.summary()
    if base == head and not a.no_update:
        git(pub, "update-ref", "refs/heads/" + branch, commit, head)
        git(pub, "reset", "-q", "--hard", "HEAD")
        R.check(not git(pub, "status", "--porcelain"), "%s moved to %s, working tree clean" % (branch, commit[:10]))
        R.facts["push (needs the owner's yes)"] = "git -C %s push origin %s" % (pub, branch)
    else:
        git(pub, "update-ref", "refs/release-build/try", commit)
        R.review("commit left at refs/release-build/try", "%s on %s; %s not moved" % (commit[:10], base[:10], branch))
    shutil.rmtree(export, ignore_errors=True)
    shutil.rmtree(bare, ignore_errors=True)
    return R.summary()


def index_tree(repo, worktree, index, bare=False):
    env = {"GIT_INDEX_FILE": os.path.abspath(index)}
    pre = ["--git-dir", repo] if bare else ["-C", repo]
    def g(*args):
        r = subprocess.run(["git", *pre, "-c", "core.autocrlf=false", "-c", "core.safecrlf=false", *args],
                           capture_output=True, text=True, env=dict(os.environ, **env))
        if r.returncode:
            raise Bad("git %s: %s" % (args[0], r.stderr.strip()[-300:]))
        return r.stdout.strip()
    g("--work-tree", worktree, "add", "-A", "-f", ".")
    return g("write-tree")


def text_view(src, dst):
    """a copy for the scanner's word pass: a text file whose extension it does not read gets .txt added"""
    sys.path.insert(0, HERE)
    try:
        from scan_shipped import TEXT_EXT
    except ImportError:
        TEXT_EXT = (".ts", ".tsx", ".js", ".json", ".md", ".toml", ".txt")
    finally:
        sys.path.remove(HERE)
    for p, b in walk(src).items():
        name = p if p.lower().endswith(TEXT_EXT) or b"\0" in b else p + ".txt"
        full = os.path.join(dst, *name.split("/"))
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "wb") as f:
            f.write(b)


def prune_empty(root):
    for top, dirs, names in sorted(os.walk(root, topdown=False)):
        if top != root and not os.listdir(top):
            os.rmdir(top)


def new_work(cfg):
    root = cfg.get("work_root") or tempfile.gettempdir()
    os.makedirs(root, exist_ok=True)
    if inside_repo(root):
        raise Bad("work_root %s is inside a git repository" % root)
    return tempfile.mkdtemp(prefix="release-build-", dir=root)


# ---------------------------------------------------------------- release mode

def version_tuple(s):
    m = re.fullmatch(r"(\d+)(?:\.(\d+))?(?:\.(\d+))?", s.strip())
    return tuple(int(x or 0) for x in m.groups()) if m else None


def check_builds(R, m, cfg):
    """mod.toml turns away every Longshot without the changes the mod needs. A nightly counts as newer than every release
    for "longshot >=", so both are asked for: the config's "longshot_min", the first release with them, and "min_nightly",
    the first nightly. Neither in the config: not chosen yet, and nothing is released."""
    want, night = version_tuple(str(cfg.get("longshot_min", ""))), cfg.get("min_nightly")
    if want is None or type(night) is not int:
        R.fail("the oldest Longshot it runs on", "the config's longshot_min and min_nightly are not both set")
        return
    pins = [version_tuple(x.group(1)) for x in (re.fullmatch(r"\s*longshot\s*>=\s*([\d.]+)\s*", d)
                                                for d in m.get("dependencies", [])) if x]
    pins = [x for x in pins if x]
    R.check(bool(pins) and max(pins) >= want, "releases before %s turned away" % cfg["longshot_min"],
            "dependencies: %s" % (m.get("dependencies") or "none"))
    mine = m.get("minNightly")
    R.check(type(mine) is int and mine >= night, "nightlies before %d turned away" % night, "minNightly: %s" % mine)


TEST_FILES = 128   # Longshot's mod test reads this many test files and says nothing of the others


def mod_test_files(folder):
    """The test files in a mod's folder as Longshot looks for them (tools/way2.py test_files says the same)."""
    found = []
    for top in ("test", "tests", "src"):
        for at, dirs, files in os.walk(os.path.join(folder, top)):
            dirs[:] = [d for d in dirs if not d.startswith(".") and d != "node_modules"]
            found += [os.path.relpath(os.path.join(at, f), folder).replace(os.sep, "/") for f in files
                      if not f.startswith(".") and re.search(r"\.test\.(tsx?|mts|m?js)$", f)]
    return sorted(found)


def count_test_files(folder):
    return len(mod_test_files(folder))


WAY_OUT = re.compile(r"\[skip\] no ")   # a test logs this and returns: it counts as passed and has not run


def early_ways_out(folder, files):
    """One line: the test files whose tests may pass without having run, counted in the files themselves."""
    found = {}
    for f in files:
        with open(os.path.join(folder, *f.split("/")), encoding="utf-8", errors="replace") as t:
            n = len(WAY_OUT.findall(t.read()))
        if n:
            found[f] = n
    if not found:
        return "0 test files hold a way out for missing data"
    return ('%d test files hold a way out for missing data ("[skip] no ...", %d places): their tests may pass here '
            "without having run, and only a run with the data proves them: %s" % (len(found), sum(found.values()), ", ".join(found)))


REAL_GAME = "real game only"   # Longshot's word for a test it skips outside the game


def real_game_tests(co):
    """The tests the commit's own baseline has as skipped, "file: name": there they were skipped with all the data."""
    try:
        with open(os.path.join(co, "tools", "test-baseline.json"), encoding="utf-8") as f:
            return {k for k, v in json.load(f)["tests"].items() if v == "skipped"}
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return set()


def part_answer(text):
    """(the tests, the totals) of a part's own output (mod test --output json), or None: no whole answer."""
    try:
        doc = json.loads(text.lstrip("\ufeff"))
        body = doc.get("result", doc)
        tests, totals = body["tests"], [body[k] for k in ("passed", "failed", "skipped")]
        if not all(type(n) is int for n in totals) or not all(isinstance(t["file"], str) and isinstance(t["name"], str)
                                                              for t in tests):
            return None
    except (AttributeError, KeyError, TypeError, ValueError):
        return None
    return tests, totals


def parts_proof(path, files, commit, folder, start, known, skips=()):
    """What a mod test run in parts proves, read here and not taken from what the command says of itself:
    (what is wrong, [] when every one of `files` ran and nothing failed; one line of what ran; the skipped tests).
    The file at `path`: {"commit", "folder" (the mod folder), "began", "ended" (time.time()), "parts": [{"files": the
    test files in that part's copy, "claims": those it answers for (a file that another one loads runs in more parts than
    one, and counts in one), "exit": the tool's, "output": what the tool wrote, unchanged}]}. `known`: the real-game
    tests; `skips`: other tests that may be skipped, each (file, name, reason): the config's "mod_test_skips"."""
    if not os.path.isfile(path):
        return ["the run in parts left no result file"], "", []
    try:
        with open(path, encoding="utf-8") as f:
            doc = json.load(f)
        parts = doc["parts"]
        if not isinstance(parts, list) or not all(isinstance(p, dict) and all(
                isinstance(p.get(k), list) and all(isinstance(x, str) for x in p[k]) for k in ("files", "claims"))
                for p in parts):
            raise ValueError("its parts are not a list of parts")
    except (OSError, ValueError, KeyError, TypeError) as e:
        return ["the result file of the run in parts cannot be read: %s: %s" % (type(e).__name__, e)], "", []
    wrong = []
    where = lambda p: os.path.normcase(os.path.realpath(p))
    number = lambda n: type(n) in (int, float)
    if not number(doc.get("began")) or not doc["began"] >= start:
        wrong.append("its result was made before this build began the check")
    elif not number(doc.get("ended")) or not doc["ended"] >= doc["began"]:
        wrong.append("its result ended before it began")
    if not commit or doc.get("commit") != commit:
        wrong.append("its result is of another commit: %s" % doc.get("commit"))
    if not isinstance(doc.get("folder"), str) or where(doc["folder"]) != where(folder):
        wrong.append("its result is of another folder: %s" % doc.get("folder"))
    if not parts:
        wrong.append("no part in its result")
    want, unknown, proven, claimed, twice = set(files), set(), set(), set(), set()
    failed, skipped, odd, ran_once = set(), {}, set(), set()
    for i, part in enumerate(parts, 1):
        held = set(part["files"])
        unknown |= (held | set(part["claims"])) - want
        if len(part["files"]) > TEST_FILES:
            wrong.append("part %d holds %d test files, and mod test reads %d" % (i, len(part["files"]), TEST_FILES))
        if type(part.get("exit")) is not int or part["exit"] != 0:
            wrong.append("part %d exited %s" % (i, part.get("exit")))
        answer = part_answer(part.get("output"))
        tests, totals = answer or ([], [0, 0, 0])
        if answer is None:
            wrong.append("part %d has no result of its own" % i)
        seen, saw, count = set(), set(), {"passed": 0, "failed": 0, "skipped": 0}
        for t in tests:
            key = "%s: %s" % (t["file"], t["name"])
            if t["file"] not in want:
                unknown.add(t["file"])
            elif t["file"] not in held:
                wrong.append("part %d did not hold %s" % (i, t["file"]))
            if key in seen:
                wrong.append("a test twice in part %d: %s" % (i, key))
            seen.add(key)
            saw.add(t["file"])
            state = t.get("status")
            if state == "skipped" and t.get("ok", True):
                why = str(t.get("error"))
                skipped[key] = why
                if not (key in known and why == REAL_GAME) and (t["file"], t["name"], why) not in skips:
                    odd.add("%s (%s)" % (key, why))
            elif state == "passed" and t.get("ok", True):
                ran_once.add(key)
            else:
                state = "failed"
                failed.add(key)
            count[state] += 1
        if totals != [count[k] for k in ("passed", "failed", "skipped")]:
            wrong.append("part %d's totals %s are not its tests'" % (i, totals))
        for f in part["claims"]:
            (twice if f in claimed else claimed).add(f)
            if f in saw and f in held:   # (claimed with no test of it in this part's own answer: nothing is proven)
                proven.add(f)
    for word, names in (("not proven run", want - proven), ("unknown", unknown), ("counted twice", twice),
                        ("failed", failed), ("skipped", odd)):
        if names:
            wrong.append("%s: %s%s" % (word, ", ".join(sorted(names)[:8]),
                                       ", ... (%d in all)" % len(names) if len(names) > 8 else ""))
    named = sum(1 for k, why in skipped.items() if not (k in known and why == REAL_GAME))
    said = "%d test files in %d parts, each proven by name; %d tests passed, %d skipped (%d real game only, %d named in " \
           "the config)" % (len(want), len(parts), len(ran_once), len(skipped), len(skipped) - named, named)
    return wrong, said, ["%s (%s)" % x for x in sorted(skipped.items())]


def mod_checks(cfg, R, co, prep, leaned=False, commit=None, scan_done=None):
    """Longshot's own checks of the mod, as its submitting guide asks (config "mod_checks": the commands, run in the
    checkout's mod folder with the prepared files in place: mod check --types, mod test). `leaned`: the folder's scripts
    (src/, the test drivers too; not test/) are leaned first as the package's are, so what is checked is what ships.
    More test files than one mod test reads: refused, unless the config marks the command ("mod_test_parts": its place in
    mod_checks, from 0) as one that runs them in parts. It is given --proof <file> --commit <commit> and writes there
    what each part ran; parts_proof compares that with the files of the checkout."""
    cmds = cfg.get("mod_checks")
    words = [" ".join(c) for c in cmds or []]
    if not any("mod check" in w and "--types" in w for w in words) or not any("mod test" in w for w in words) or \
            any("--filter" in w for w in words):
        R.fail("Longshot's own checks", "the config's mod_checks must run mod check --types and the whole mod test")
        return
    folder = os.path.join(co, "mod")
    for p, b in prep.items():
        full = os.path.join(folder, *p.split("/"))
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "wb") as f:
            f.write(b)
    if leaned:
        scripts = walk(os.path.join(folder, "src")) if os.path.isdir(os.path.join(folder, "src")) else {}
        scripts = {"src/" + p: b for p, b in scripts.items()}
        whole = dict(scripts)
        lean_scripts(scripts)
        for p, b in scripts.items():
            if b != whole[p]:
                with open(os.path.join(folder, *p.split("/")), "wb") as f:
                    f.write(b)
    files = mod_test_files(folder)
    tests = len(files)
    marks, skips = cfg.get("mod_test_parts") or [], cfg.get("mod_test_skips") or []
    if not isinstance(marks, list) or not all(type(i) is int and 0 <= i < len(cmds) and "mod test" in words[i]
                                              for i in marks):
        R.fail("the config's mod_test_parts", "not a list of places of mod test in mod_checks: %s" % marks)
        marks = []
    if not isinstance(skips, list) or not all(isinstance(x, list) and len(x) == 3 and all(isinstance(y, str) and y for y in x)
                                              for x in skips):
        R.fail("the config's mod_test_skips", "not a list of [file, test name, reason]")
        skips = []
    for at, c in enumerate(cmds):
        name = "Longshot's %s" % " ".join(c[1:])
        proof = None
        if at in marks:
            proof = os.path.join(tempfile.mkdtemp(prefix="mod-test-parts-", dir=os.path.dirname(os.path.abspath(co))),
                                 "result.json")
            c = [*c, "--proof", proof, "--commit", str(commit)]
            if scan_done is not None:
                c += ["--scan-done", scan_done]
        elif tests > TEST_FILES and "mod test" in " ".join(c):   # (its "passed" would leave files out)
            R.fail(name, "%d test files, and mod test reads %d without a word of the others" % (tests, TEST_FILES))
            continue
        start = time.time()
        try:
            r = subprocess.run(queued(cfg, "release-mod-check", c), cwd=folder, capture_output=True, text=True,
                               encoding="utf-8", errors="replace", timeout=cfg.get("mod_check_timeout", 3600))
        except subprocess.TimeoutExpired:
            R.fail(name, "timed out")
            continue
        except OSError as e:
            R.fail(name, str(e))
            continue
        said = [x for x in (r.stdout + r.stderr).splitlines() if x.strip()]
        # (mod check says so and passes when the type checker is missing)
        missing = next((x for x in said if "--types:" in x and "not installed" in x), None)
        R.check(r.returncode == 0 and not missing, name, missing or " / ".join(said[-2:])[:300])
        if proof:
            wrong, ran, skipped = parts_proof(proof, files, commit, folder, start, real_game_tests(co),
                                              {tuple(x) for x in skips})
            R.check(not wrong, "every test file of the checkout run, by name", "; ".join(wrong) or ran)
            print("mod tests that may leave early: %s" % early_ways_out(folder, files), flush=True)
            print("mod tests skipped: %d%s" % (len(skipped), "".join("\n    " + x for x in skipped)), flush=True)


def check_manifest(R, toml_bytes, fixed_ts, mod_id):
    try:
        m = tomllib.loads(toml_bytes.decode("utf-8"))
    except (UnicodeDecodeError, tomllib.TOMLDecodeError) as e:
        R.fail("mod.toml", "unreadable: %s" % e)
        return None
    R.check(m.get("id") == mod_id, "mod id", "%s (want %s)" % (m.get("id"), mod_id))
    ids = re.findall(r'export const MOD_ID\s*=\s*"([^"]+)"', fixed_ts or "")
    R.check(ids == [mod_id], "fixed.ts MOD_ID", ", ".join(ids) or "none")
    v = m.get("version", "")
    R.check(bool(re.fullmatch(r"(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})", v)), "version", v)
    R.check(bool(m.get("license")), "licence", m.get("license", "none"))
    pin = None
    for d in m.get("dependencies", []):
        mm = re.fullmatch(r"\s*longshot\s*>=\s*([\d.]+)\s*", d)
        if mm:
            pin = version_tuple(mm.group(1))
    R.check(pin is not None and pin >= LONGSHOT_MIN, "version pin longshot >= %s" % ".".join(map(str, LONGSHOT_MIN)),
            "dependencies: %s" % (m.get("dependencies") or "none"))
    builds = (m.get("game") or {}).get("builds", ["*"])
    R.check(builds == ["*"], "game builds", "%s (the stable API: [\"*\"])" % builds)
    R.check(bool(m.get("description")), "description", "" if m.get("description") else "none")
    code = m.get("sourceCode")
    R.check(isinstance(code, str) and bool(re.fullmatch(r"https://\S{1,1016}", code)), "sourceCode", str(code or "none"))
    return m


SEED_CONSTANTS = ("FAST_PUSH_PARAMS", "FAST_PUSH_PART", "SKULLTULA_PACK", "NIGHT_SKULLTULA_LOGIC")
NIGHT_COUNTS = re.compile(r'len\(maps\)\s*!=\s*(\d+)\s+or\s+sum\(len\(t\["ops"\]\)\s+for\s+t\s+in\s+maps\)\s*!=\s*(\d+)')


def source_constants(path, names):
    """the module-level literal assignments of a Python file, read with ast (never run)"""
    with open(path, encoding="utf-8") as f:
        tree = ast.parse(f.read(), path)
    out = {}
    for node in tree.body:
        if (isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name)
                and node.targets[0].id in names):
            try:
                out[node.targets[0].id] = ast.literal_eval(node.value)
            except ValueError:
                pass
    return out


def fixes_expected(rando_seed, make_fixes):
    """what a whole fixes.json holds, from the sources that make it: the push curves' targets and the night pack and
    logic (the seed maker's constants, which make_fixes.py's push_ops and night_variant use), and the night maps' and
    their ops' counts night_variant holds them to. Raises ValueError naming what could not be read."""
    c = source_constants(rando_seed, SEED_CONSTANTS)
    lost = [n for n in SEED_CONSTANTS if n not in c]
    if lost:
        raise ValueError("%s has no %s" % (os.path.basename(rando_seed), ", ".join(lost)))
    with open(make_fixes, encoding="utf-8") as f:
        counts = NIGHT_COUNTS.findall(f.read())
    if len(counts) != 1:
        raise ValueError("make_fixes.py's night_variant count of maps and ops: %d found" % len(counts))
    return {"push": {c["FAST_PUSH_PART"] % p for p in c["FAST_PUSH_PARAMS"]}, "pack": c["SKULLTULA_PACK"],
            "from": c["NIGHT_SKULLTULA_LOGIC"], "night_maps": int(counts[0][0]), "night_ops": int(counts[0][1])}


def _op_ok(op):
    return (isinstance(op, dict) and op.get("op") == "set" and isinstance(op.get("path"), str) and bool(op["path"])
            and op.get("value") is not None)


def _patch_problems(label, t):
    """a typed patch ({target, ops}) as src/fixcheck.ts reads it: a target and set ops, each with a path and a value"""
    if not isinstance(t, dict) or not isinstance(t.get("target"), str) or not t["target"]:
        return ["%s: no target" % label]
    ops = t.get("ops")
    if not isinstance(ops, list) or not ops:
        return ["%s %s: no ops" % (label, t["target"])]
    bad = [i for i, op in enumerate(ops) if not _op_ok(op)]
    return ["%s %s: malformed op %s" % (label, t["target"], bad[:3])] if bad else []


def _targets(label, ts, want):
    """[problems] of a list of typed patches against the set of targets it must cover, each once"""
    got = [t["target"] for t in ts if isinstance(t, dict) and isinstance(t.get("target"), str)]
    twice = sorted({x for x in got if got.count(x) > 1})
    lost, unknown = sorted(want - set(got)), sorted(set(got) - want)
    out = ["%s twice: %s" % (label, ", ".join(twice[:4]))] if twice else []
    if lost or unknown:
        out.append("%s %d of %d%s%s" % (label, len(set(got) & want), len(want),
                                        "; lost %s" % ", ".join(lost[:6]) if lost else "",
                                        "; unknown %s" % ", ".join(unknown[:6]) if unknown else ""))
    return out


# Lake Hylia's two Hookshot fixes (tools/make_fixes.py ring_patch and vine_plate; src/fixcheck.ts RING and VINE): the
# ring over the Water Temple's gate takes no Hookshot hit without its deeper hit zone, so the temple is shut in every
# seed; the dead tree's vines hold no Hookshot without the catch. Prepared files made before them are not a release's.
LAKE_RING = {"pack": "Pack/Actor/Obj_LakeHrl_SwitchHit_A_01.pack.zs",
             "target": "Phive/ShapeParam/Obj_LakeHrl_SwitchHit_A_01__Tgt.phive__ShapeParam.bgyml"}
LAKE_RING_HALF = 0.7
LAKE_VINE = ("VineCatch", "FldObj_AirWall_Hookshot")
LAKE_MAPS = tuple("Banc/HyruleField/HyruleField_%s_Dynamic.bcett.byml.zs" % age for age in ("Adult", "Child"))


def lake_problems(fixes, typed, mod_id):
    """[problems] of the prepared files' two lake fixes, as src/fixcheck.ts reads them: fixes.json names the ring's
    pack and the typed file has its one patch (one cylinder's two ends LAKE_RING_HALF from its middle, nothing else);
    fixes.json names the catch as Longshot will name this mod's actor and its plate in both ages' Hyrule Field, each
    made the catch by its three ops and not taken out."""
    out = []
    names = set(fixes.get("fixes") or ())
    for name in ("lake_ring", "lake_tree"):
        if name not in names:
            out.append("fix %s is not among fixes.json's" % name)
    patches = [t for t in typed if isinstance(t, dict) and t.get("target") == LAKE_RING["target"]]
    ops = patches[0].get("ops") if len(patches) == 1 else None
    whole = (isinstance(ops, list) and len(ops) == 2 and all(isinstance(op, dict) and op.get("op") == "set" for op in ops)
             and re.fullmatch(r"Cylinder/\d+/CenterA/Y", str(ops[0].get("path"))) is not None
             and ops[1].get("path") == str(ops[0].get("path")).replace("CenterA", "CenterB")
             and ops[0].get("value") == -LAKE_RING_HALF and ops[1].get("value") == LAKE_RING_HALF)
    if fixes.get("ring") != LAKE_RING:
        out.append("ring: fixes.json does not name the Water Temple gate's ring's pack and shape")
    if not whole:
        out.append("ring: fixes_typed.json has not the one patch of its hit zone's two ends (%d patches of its shape)" % len(patches))
    h = 0x811C9DC5
    for ch in mod_id.encode("utf-8"):
        h = ((h ^ ch) * 0x01000193) & 0xFFFFFFFF
    catch = "%s_M%08x_%s" % (LAKE_VINE[1].split("_")[0], h, LAKE_VINE[0])
    vine = fixes.get("vine")
    if not isinstance(vine, dict) or vine.get("actor") != catch or vine.get("from") != LAKE_VINE[1]:
        out.append("vine: fixes.json does not name the catch %s, a copy of %s" % (catch, LAKE_VINE[1]))
        return out
    plates = vine.get("plates")
    if not isinstance(plates, dict) or sorted(plates) != sorted(LAKE_MAPS):
        out.append("vine: its plates are not one in each age's Hyrule Field")
        return out
    for rel, plate in sorted(plates.items()):
        mine = [op for t in typed if isinstance(t, dict) and t.get("target") == rel for op in (t.get("placements") or ())
                if isinstance(op, dict) and op.get("hash") == plate]
        by = {op.get("path"): op.get("value") for op in mine}
        if (len(mine) != 3 or any(op.get("op") != "set" for op in mine) or by.get("Gyaml") != catch
                or by.get("Presence/IsNegation") is not False or not isinstance(by.get("Presence/FlagName"), str) or not by["Presence/FlagName"]):
            out.append("vine: %s's plate %s is not made the catch, there always, by its three ops" % (rel, plate))
    return out


def check_fixes(R, fixes, cut_want, comfort_flows, patches, typed, expect):
    """the prepared fixes.json: made for the pinned settings, with every pinned comfort piece in it, whole: every push
    curve, the night maps and their ops as many as make_fixes.py makes, each patch well formed, its metadata its
    fixes_typed.json's (expect: fixes_expected; typed: fixes_typed.json)"""
    cut = fixes.get("cut") or {}
    diff = {k: (cut.get(k), v) for k, v in cut_want.items() if cut.get(k) != v}
    extra = sorted(set(cut) - set(cut_want))
    R.check(not diff and not extra, "fixes.json made for the pinned settings",
            "; ".join("%s is %s, pinned %s" % (k, x, y) for k, (x, y) in sorted(diff.items())) +
            (" unknown keys %s" % extra if extra else ""))
    missing = []
    comfort = fixes.get("comfort")
    if not isinstance(comfort, dict) or not comfort.get("push"):
        missing.append("comfort.push (push_ops: the faster block pushing)")
    elif not isinstance(comfort["push"], list):
        missing.append("comfort.push is not a list")
    else:
        for t in comfort["push"]:
            missing += _patch_problems("push curve", t)
        missing += _targets("push curves", comfort["push"], expect["push"])
    if isinstance(comfort, dict):
        rows = {op.get("key") for t in typed if isinstance(t, dict) for op in (t.get("rows") or ())
                if isinstance(op, dict)}
        if not comfort.get("bowling"):
            missing.append("comfort.bowling")
        elif comfort["bowling"] not in rows:
            missing.append("comfort.bowling %s: no row of fixes_typed.json adds it" % comfort["bowling"])
    night = fixes.get("night")
    if not isinstance(night, dict) or not all(night.get(k) for k in ("pack", "from", "to")):
        missing.append("night (night_variant: day Skulltulas)")
    else:
        for k in ("pack", "from"):
            if "romfs/%s.lspatch" % night[k] not in patches:
                missing.append("night %s's patch" % k)
            if night[k] != expect[k]:
                missing.append("night %s %s is not the seed maker's %s" % (k, night[k], expect[k]))
        if night["to"] == night["from"]:
            missing.append("night to is its from")
        if not night.get("ai"):
            missing.append("night ai")
        for h in ("utilityHash", "logicHash"):
            if not isinstance(night.get(h), int) or isinstance(night.get(h), bool):
                missing.append("night %s" % h)
        sel = night.get("select")
        if not isinstance(sel, dict) or not isinstance(sel.get("ops"), list) or len(sel["ops"]) != 1:
            missing.append("night select (one op)")
        else:
            missing += _patch_problems("night select", sel)
        maps = night.get("maps") if isinstance(night.get("maps"), list) else []
        for t in maps:
            missing += _patch_problems("night map", t)
            if isinstance(t, dict) and isinstance(t.get("target"), str) and not t["target"].startswith("Banc/"):
                missing.append("night map %s: not a Banc/ map" % t["target"])
        names = {t["target"] for t in maps if isinstance(t, dict) and isinstance(t.get("target"), str)}
        if len(maps) != expect["night_maps"] or len(names) != len(maps):
            missing.append("night maps %d (%d different) of %d" % (len(maps), len(names), expect["night_maps"]))
        nops = sum(len(t["ops"]) for t in maps if isinstance(t, dict) and isinstance(t.get("ops"), list))
        if nops != expect["night_ops"]:
            missing.append("night ops %d of %d" % (nops, expect["night_ops"]))
    # (each original event src/fixcheck.ts fixesMadeFor asks for when its setting is Off)
    for flag in ("questFlow", "shopFlow", "guardFlow", "gerudoFlow", "swordFlow"):
        if fixes.get(flag) is not True:
            missing.append(flag)
    names = set(fixes.get("fixes") or ())
    for name in sorted(set(comfort_flows) | {"skulltulas_day"}):
        if name not in names:
            missing.append("fix %s (comfort_flow)" % name)
    for name, flag in (("epona_song", "eponaAlias"), ("triforce_win", "triforceAlias")):   # (make_fixes.py --without-whole-files)
        if name not in names:
            missing.append("fix %s" % name)
        if fixes.get(flag) is not True:
            missing.append(flag)
    if "quest_steps" not in names:   # (files made before it: the Bolero's lesson can be lost, with nothing said)
        missing.append("fix quest_steps")
    if fixes.get("left_out"):
        missing.append("left out: %s" % fixes["left_out"])
    R.check(not missing, "pinned comfort pieces in fixes.json", "; ".join(missing))
    # (src/fixcheck.ts refuses a fixes.json whose ops are not its typed file's: the two are one build's)
    nops = sum(len(t.get("placements") or ()) + len(t.get("rows") or ()) for t in typed if isinstance(t, dict))
    meta = []
    if fixes.get("typed") != len(typed):
        meta.append("typed %s, fixes_typed.json has %d" % (fixes.get("typed"), len(typed)))
    if fixes.get("ops") != nops:
        meta.append("ops %s, fixes_typed.json has %d" % (fixes.get("ops"), nops))
    if not isinstance(fixes.get("bytes"), int) or isinstance(fixes.get("bytes"), bool) or fixes["bytes"] <= 0:
        meta.append("bytes %s" % fixes.get("bytes"))
    R.check(not meta, "fixes.json's metadata is its fixes_typed.json's", "; ".join(meta))
    served = sorted((fixes.get("assets") or {}))
    nopatch = [s for s in served if "romfs/%s.lspatch" % s not in patches]
    R.check(not nopatch, "every served file of fixes.json has its patch", ", ".join(nopatch[:6]))
    unlisted = sorted(p[len("romfs/"):-len(".lspatch")] for p in patches if p[len("romfs/"):-len(".lspatch")] not in served)
    # (a patch fixes.json does not list is never read back at run time, and may be a stale one from an older build:
    #  the six of 12-19 were, a fresh preparation has none (a review of 3241083). Refused, not listed for review)
    R.check(not unlisted, "every patch is a served file of fixes.json",
            unlisted and "%d not listed: %s" % (len(unlisted), ", ".join(unlisted[:6])) or "")


BAD_PARTS = re.compile(r'[<>"|?*:\\\x00-\x1f\x7f-\x9f]')
DEVICES = re.compile(r"(con|prn|aux|nul|com\d|lpt\d|conin\$|conout\$)(\..*)?", re.I)


def index_limits(R, files):
    script = sum(len(b) for p, b in files.items() if p.lower().endswith(SCRIPT_EXT))
    R.facts["script bytes"] = "%d of %d (%.1f%%, headroom %d)" % (script, SCRIPT_LIMIT, 100.0 * script / SCRIPT_LIMIT,
                                                                   SCRIPT_LIMIT - script)
    R.check(script < SCRIPT_LIMIT, "script under 2 MiB", R.facts["script bytes"])
    if SCRIPT_LIMIT * 0.9 <= script < SCRIPT_LIMIT:
        R.review("script over 90% of 2 MiB", R.facts["script bytes"])
    bad, seen = [], {}
    for p in files:
        parts = p.split("/")
        if (len(p.encode()) > 1024 or any(len(x.encode()) > 255 or not x or x in (".", "..") or BAD_PARTS.search(x)
                                          or x.endswith((".", " ")) or DEVICES.fullmatch(x)
                                          or re.search(r"~\d+(\.[^.]*)?$", x) for x in parts)):
            bad.append(p)
        low = p.lower()
        if low in seen:
            bad.append("%s and %s differ by case only" % (seen[low], p))
        seen[low] = p
        if re.search(r"\.(zip|lsmod|7z|rar|tar|tgz|jar|cab)$|\.tar\.(gz|xz|zst|bz2)$", low):
            bad.append("%s is an archive" % p)
    dirs = {"/".join(p.split("/")[:i]).lower() for p in files for i in range(1, p.count("/") + 1)}
    bad += ["%s is also a folder" % p for p in files if p.lower() in dirs]
    R.check(not bad and len(files) < 50000, "package names and counts (%d files)" % len(files), "; ".join(bad[:6]))
    big = ["%s %d bytes" % (p, len(b)) for p, b in files.items() if p.endswith(".json") and len(b) > 4_000_000]
    R.check(not big, "no data file over 4 MB", "; ".join(big))


def patch_text(added):
    """Read only the bytes shipped by the patch. A wide string may start at either byte alignment."""
    parts = [private_text(added)]
    for start in (0, 1):
        wide = added[start:].decode("utf-16le", "replace")
        lines = "".join(c if c.isprintable() and c != "\ufffd" else "\n" for c in wide)
        parts.extend(PRINTABLE_RUN.findall(lines))
    return "\n".join(parts).encode("utf-8")


def stored_sizes(files, additions=None):
    sys.path.insert(0, HERE)
    try:
        import lspatch
    finally:
        sys.path.remove(HERE)
    rows = []
    for p, b in sorted(files.items()):
        if p.endswith(".lspatch"):
            try:
                head, _, added = lspatch.parse(b)
                if additions is not None:
                    additions[p] = patch_text(added)
                rows.append({"path": p, "patch": len(b), "stored": len(added), "result": head["result_len"],
                             "original": head["original_len"]})
            except Exception as e:   # noqa: BLE001  (a damaged patch is named, not raised)
                rows.append({"path": p, "patch": len(b), "error": str(e)})
    return rows


def content_hash(files):
    h = hashlib.sha256()
    for p in sorted(files, key=lambda x: x.encode("utf-8")):
        h.update(("%s\n%s\n" % (p, sha(files[p]))).encode("utf-8"))
    return h.hexdigest()


def generate(cfg, checkout, rando, consts):
    py = [sys.executable, "-I", "-B"]
    node = cfg.get("node") or "node"
    os.makedirs(os.path.join(os.path.dirname(consts), "unused"), exist_ok=True)
    steps = [[*py, "pipeline/tools/export_seed.py", "--placement", "65", "--rando", rando,
              "--romfs", os.path.join(os.path.dirname(consts), "unused"), "--consts", consts],
             [node, "--experimental-transform-types", "mod/tools/make_local.ts", consts, rando],
             [*py, "mod/tools/sync_port.py"]]
    for cmd in cfg.get("generate_cmds") or steps:
        r = subprocess.run([x.replace("{rando}", rando).replace("{consts}", consts) for x in cmd], cwd=checkout,
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
        if r.returncode:
            return "%s: exit %d: %s" % (os.path.basename(cmd[1] if len(cmd) > 1 else cmd[0]), r.returncode,
                                       (r.stdout + r.stderr).strip()[-300:])
    return None


def generated_of(checkout):
    mod = os.path.join(checkout, "mod")
    return {p: b for p, b in walk(mod).items() if full_match(p, GENERATED)}


def release(cfg, a):
    R = Report("release")
    staging = os.path.abspath(a.staging)
    if os.path.exists(staging) and os.listdir(staging):
        raise Bad("--staging %s is not empty" % staging)
    repo = inside_repo(staging)
    if repo:
        raise Bad("--staging %s is inside the git repository %s" % (staging, repo))
    prepared = os.path.abspath(a.prepared)
    if not os.path.isdir(prepared):
        raise Bad("--prepared: no folder at %s" % prepared)
    src = cfg["source_repo"]
    full = git(src, "rev-parse", "--verify", a.commit + "^{commit}")
    R.facts["source"] = full
    mod_id = cfg.get("mod_id", "wollie/willow-woods")
    work, stage, out = (os.path.join(staging, x) for x in ("work", "mod", "out"))
    os.makedirs(work)

    # two clean builds of the pinned commit
    rando = os.path.join(work, "rando")
    rc = cfg.get("rando_commit")
    if cfg.get("rando_repo") and rc:
        archive(cfg["rando_repo"], rc, rando, eol="lf", paths=["tools/rando/" + f for f in RANDO_FILES])
        rando = os.path.join(rando, "tools", "rando")
        R.facts["rando"] = rc
    gens = []
    for side in ("a", "b"):
        co = os.path.join(work, "checkout-" + side)
        archive(src, full, co, eol="lf")
        err = generate(cfg, co, rando, os.path.join(work, "consts-%s.json" % side))
        R.check(err is None, "generate tables, rules, version, world keys, port (%s)" % side, err or "")
        gens.append({p: sha(b) for p, b in generated_of(co).items()})
    co = os.path.join(work, "checkout-a")
    R.check(gens[0] == gens[1] and bool(gens[0]), "two clean builds the same", "%d generated files" % len(gens[0]))
    shutil.rmtree(os.path.join(work, "checkout-b"), ignore_errors=True)
    named = [prepared_files.load(p) if os.path.isfile(p) else None
             for p in (os.path.join(co, *x.split("/")) for x in ("tools/target.json", "mod/data/version.json", prepared_files.LIST))]
    target, version, listed = named[0] if isinstance(named[0], dict) else {}, named[1], named[2]
    R.check(bool(version) and version == target.get("data_version"), "the tables are the ones tools/target.json names",
            "made %s, named %s" % (json.dumps(version), json.dumps(target.get("data_version"))))

    # stage: the checkout's mod folder through the allowlist, then the prepared files
    src_mod = walk(os.path.join(co, "mod"))
    left = [p for p in src_mod if full_match(p, LEFT_OUT)]
    unknown = [p for p in src_mod if p not in left and not full_match(p, ALLOW)]
    R.check(not unknown, "allowlist: the source's files", unknown and "unknown: " + ", ".join(sorted(unknown)[:8]) or "")
    ship = {p: b for p, b in src_mod.items() if p not in left and p not in unknown}
    for p in ("data/fixes.json", "data/fixes_typed.json"):   # (sync_port's "null" stand-ins: the prepared ones go in)
        ship.pop(p, None)
    prep = walk(prepared)
    ledgers = os.path.join(prepared, "ledgers")
    prep = {p: b for p, b in prep.items() if not p.startswith("ledgers/")}
    pbad = [p for p in prep if not full_match(p, PREPARED)]
    R.check(not pbad, "allowlist: the prepared files", pbad and "refused: " + ", ".join(sorted(pbad)[:8]) or "")
    whole = [p for p in prep if p.startswith("romfs/") and not p.endswith(".lspatch")]
    R.check(not whole, "no whole game files", ", ".join(whole[:6]))
    clash = [p for p in prep if p in ship and p not in ("src/lessonEvents.ts",)]
    R.check(not clash, "prepared files do not replace the source's", ", ".join(clash[:6]))
    ship.update({p: b for p, b in prep.items() if p not in pbad})
    for need in ("data/fixes.json", "data/fixes_typed.json", "src/lessonEvents.ts"):
        R.check(need in ship, "prepared %s present" % need)
    said = prepared_files.problem({p: prepared_files.file_sha(p, b) for p, b in prep.items()}, listed,
                                  prepared_files.makers_of(os.path.join(co, "mod", "tools")),
                                  prepared_files.settings_of(os.path.join(co, "mod")), target.get("rando_commit"),
                                  prepared_files.seed_files_of(rando))   # (exported above from the pinned commit)
    R.check(said is None, "the prepared files are the ones the commit names", said or "%d files" % len(prep))
    # the test drivers (player_beta.py's list) never ship: left out here, and refused while shipped code imports one
    named = cfg.get("drivers", DRIVERS)
    drivers = sorted(p for p in ship if p.startswith("src/") and os.path.basename(p) in named)
    for p in drivers:
        del ship[p]
    R.ok("test drivers left out", "%d: %s" % (len(drivers), ", ".join(drivers)) if drivers else "none in the source")
    player_sources(ship)
    if a.test_build is not None:
        stamp_test_build(ship, a.test_build)
    using = driver_imports(ship, named)
    R.check(not using, "no shipped file imports a test driver", using and "; ".join("%s -> %s" % u for u in using) +
            " (the mod's own code must stop importing it first)" or "")
    if a.lean:   # (after the markers are read and the imports checked on the whole text: see lean_scripts)
        n, before, after, unlike = lean_scripts(ship)
        R.facts["scripts leaned"] = "%d scripts, %d bytes to %d (whole-line comments and blank lines out)" % (n, before, after)
        R.check(not unlike, "the package's scripts leaned, their code the same",
                ", ".join(unlike[:8]) or "%d scripts, %d bytes to %d" % (n, before, after))
    for p, b in ship.items():
        full_p = os.path.join(stage, *p.split("/"))
        os.makedirs(os.path.dirname(full_p), exist_ok=True)
        with open(full_p, "wb") as f:
            f.write(b)

    # what the build was made for
    fixed_ts = src_mod.get("src/fixed.ts", b"").decode("utf-8", "replace")
    mani = check_manifest(R, ship.get("mod.toml", b""), fixed_ts, mod_id)
    if mani is not None:
        check_builds(R, mani, cfg)
        shown = [m[1].decode("utf-8", "replace") for m in BUILD_LINE.findall(ship.get("src/fixed.ts", b""))]
        R.check(shown == [mani.get("version")], "the tracker and the log show mod.toml's version",
                "fixed.ts BUILD_VERSION %s, mod.toml %s" % (", ".join(shown) or "none", mani.get("version")))
        if a.test_build is not None:
            R.facts["test build"] = "%d: %s, version %s" % (a.test_build, mani.get("name"), mani.get("version"))
    try:
        mf = load_module(os.path.join(co, "mod", "tools", "make_fixes.py"), "release_make_fixes")
        cut_want = {k: v for k, v in mf.cut_settings().items() if k in mf.CUT_KEYS}   # (fixes.json "cut" holds CUT_KEYS)
        flows = dict(mf.COMFORT_FLOWS)
    except SystemExit as e:
        R.fail("pinned settings (fixed.ts)", str(e))
        cut_want, flows = None, {}
    except Exception as e:   # noqa: BLE001
        R.fail("pinned settings (fixed.ts)", "make_fixes.py could not be read: %s" % e)
        cut_want, flows = None, {}
    try:
        fixes = json.loads(ship.get("data/fixes.json", b"null"))
    except ValueError:
        fixes = None
    try:
        typed = json.loads(ship.get("data/fixes_typed.json", b"null"))
    except ValueError:
        typed = None
    try:   # (the whole sets fixes.json must cover: the seed maker's and make_fixes.py's own, at the pinned commits)
        expect = fixes_expected(os.path.join(rando, "rando_seed.py"), os.path.join(co, "mod", "tools", "make_fixes.py"))
    except (OSError, SyntaxError, ValueError, TypeError) as e:
        R.fail("fixes.json's expected targets (rando_seed.py, make_fixes.py)", str(e))
        expect = None
    if not isinstance(typed, list):
        R.fail("fixes_typed.json", "not a prepared typed fixes file")
    elif not isinstance(fixes, dict):
        R.fail("fixes.json", "not a prepared fixes file")
    elif cut_want is not None and expect is not None:
        check_fixes(R, fixes, cut_want, flows, {p for p in ship if p.startswith("romfs/")}, typed, expect)
        lake = lake_problems(fixes, typed, mod_id)
        R.check(not lake, "Lake Hylia's Hookshot fixes in fixes.json", "; ".join(lake))
    sub_flows(cfg, R, "every row lists the flows it can reach (check_sub_flows.py)", co, rando, stage)
    gv, gb = a.game_version, a.game_build_id
    R.check(bool(gv), "game version recorded", gv or "give --game-version")
    R.check(bool(gb and re.fullmatch(r"[0-9a-f]{8,64}", gb)), "game build id recorded", gb or "give --game-build-id")

    checked_files = {p: b for p, b in prep.items() if p not in pbad}
    # Opt in only with a split runner that accepts --scan-done and waits for
    # this file before starting its clock-sensitive tests. Older runners stay serial.
    overlap = cfg.get("parallel_scan") is True and bool(cfg.get("mod_test_parts"))
    if not overlap:
        mod_checks(cfg, R, co, checked_files, a.lean, full)

    # scans and limits
    files = walk(stage)
    common_scans(cfg, R, files, work, binary_ok=["romfs/*.lspatch", "romfs/*"])
    gitleaks(cfg, R, "gitleaks (staging)", ["dir", stage], work)
    index_limits(R, files)
    # (a patch holds bytes for the game's files: any run of the game's fails. fixes.json and our source name the
    #  game's files, flows and parameters by design: their name and phrase runs are counted for review)
    mins = scan_minimums(cfg)
    def gate(rep):
        bad, review = release_gate(rep, mins)
        if review:
            R.review("byte runs in our own source (names and phrases, owner's 12-18 rule)", str(review))
        return bad
    extra = ["--ledgers", ledgers] if os.path.isdir(ledgers) else []
    extra += scan_excludes(files)
    # (the names reviewed for a patch's stored bytes, owner 12-20, names: the pinned commit's own list, as make_fixes.py wrote with)
    names = os.path.join(co, "mod", "tools", PATCH_NAMES)
    if overlap and os.path.isfile(names):
        # The tests lean and prepare the checkout. Keep the scan on immutable inputs.
        names = shutil.copyfile(names, os.path.join(work, PATCH_NAMES))
    if os.path.isfile(names):
        extra += ["--names", names]
    R.check(os.path.isfile(names), "the reviewed names list (mod/tools/%s)" % PATCH_NAMES,
            "" if os.path.isfile(names) else "not in the pinned commit")
    if isinstance(fixes, dict) and fixes.get("eponaAlias") is True:   # (src/content.ts declares this alias then)
        extra += ["--alias", "%s=%s" % EPONA_ALIAS]
    if isinstance(fixes, dict) and fixes.get("triforceAlias") is True:   # (src/content.ts declares this alias then)
        extra += ["--alias", "%s=%s" % TRIFORCE_ALIAS]
    def scan_export():
        return run_scanner(cfg, R, "scan_shipped (bytes, text, patch rules)", stage, work, extra, gate=gate)

    if overlap:
        # Each command still uses its own queue slot. Never share a mutable
        # report with the scanner (its output filenames use the row count).
        checks = Report(R.mode)
        done = os.path.join(work, "scan.done")
        with ThreadPoolExecutor(max_workers=1) as pool:
            job = pool.submit(mod_checks, cfg, checks, co, checked_files, a.lean, full, scan_done=done)
            try:
                scan = scan_export()
            finally:
                with open(done, "x", encoding="ascii") as signal:
                    signal.write("finished")
            job.result()
        R.rows.extend(checks.rows)
        R.facts.update(checks.facts)
    else:
        scan = scan_export()
    if scan:
        for g, s in sorted((scan["patches"] if isinstance(scan.get("patches"), dict) else {}).items()):
            s = s if isinstance(s, dict) else {}
            R.facts["%s patches" % g] = "%s, %d failing, %s bytes stored" % (s.get("patches"), len(s.get("failing") or []),
                                                                               s.get("stored", 0))

    # the manifest and the stored sizes (private: the staging folder)
    os.makedirs(out)
    additions = {}
    stored = stored_sizes(files, additions)
    if additions:
        check_private(cfg, R, additions, "private details in patch additions")
    broken = [r["path"] for r in stored if "error" in r]
    R.check(not broken, "every patch reads as an asset patch (%d)" % len(stored), ", ".join(broken[:6]))
    manifest = {"mod_id": mod_id, "version": (mani or {}).get("version"), "test_build": a.test_build, "source": full, "rando": rc,
                "game_version": gv, "game_build_id": gb, "content_hash": content_hash(files),
                "files": [{"path": p, "size": len(b), "sha256": sha(b)} for p, b in sorted(files.items())],
                "stored_sizes": stored, "results": [list(r) for r in R.rows]}
    with open(os.path.join(out, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=1)
    with open(os.path.join(out, "stored-sizes.md"), "w", encoding="utf-8", newline="\n") as f:
        f.write("| Patch | Stored bytes | Patch bytes | Result bytes |\n|---|---:|---:|---:|\n")
        for r in stored:
            f.write("| `%s` | %s | %d | %s |\n" % (r["path"][len("romfs/"):], r.get("stored", "?"), r["patch"],
                                                  r.get("result", r.get("error"))))
        f.write("| all %d | %d | %d | |\n" % (len(stored), sum(r.get("stored", 0) for r in stored),
                                            sum(r["patch"] for r in stored)))
    R.facts["content hash"] = manifest["content_hash"]
    R.facts["manifest"] = os.path.join(out, "manifest.json")
    R.facts["would ship"] = "%d files, %d bytes (%d patches, %d stored bytes)" % (
        len(files), sum(len(b) for b in files.values()), len(stored), sum(r.get("stored", 0) for r in stored))

    if a.dry_run or R.failed:
        R.review("pack", "not packed: %s" % ("--dry-run" if a.dry_run else "a check failed"))
        return R.summary()
    name = "%s_%s.lsmod" % (mod_id.replace("/", "."), manifest["version"])
    pkg = os.path.join(out, name)
    with zipfile.ZipFile(pkg, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(files):
            z.writestr(zipfile.ZipInfo(p, (2020, 1, 1, 0, 0, 0)), files[p], zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(pkg) as z:
        back = {i.filename: z.read(i) for i in z.infolist() if not i.is_dir()}
    R.check({p: sha(b) for p, b in back.items()} == {r["path"]: r["sha256"] for r in manifest["files"]},
            "the package unpacked equals the manifest", name)
    R.facts["package"] = pkg
    return R.summary()


# ---------------------------------------------------------------- command line

def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--config", required=True, help="the private config (JSON, outside every repository)")
    sub = p.add_subparsers(dest="mode", required=True)
    pr = sub.add_parser("player-repo")
    pr.add_argument("--commit", required=True)
    pr.add_argument("--base", help="the commit to build on (default origin/main); not main: left at refs/release-build/try")
    pr.add_argument("--message")
    pr.add_argument("--no-update", action="store_true", help="leave main where it is (the commit at refs/release-build/try)")
    rl = sub.add_parser("release")
    rl.add_argument("--commit", required=True)
    rl.add_argument("--prepared", required=True)
    rl.add_argument("--staging", required=True)
    rl.add_argument("--game-version")
    rl.add_argument("--game-build-id")
    rl.add_argument("--test-build", type=int, metavar="N", help="a build for a named tester: version 0.0.N, the name marked")
    rl.add_argument("--dry-run", action="store_true")
    rl.add_argument("--lean", action="store_true", default=SHIP_LEANED, help="the scripts without their whole-line comments")
    a = p.parse_args(argv)
    try:
        with open(a.config, encoding="utf-8") as f:
            cfg = json.load(f)
        if inside_repo(a.config):
            raise Bad("the config %s is inside a git repository: it holds private details" % a.config)
        return player_repo(cfg, a) if a.mode == "player-repo" else release(cfg, a)
    except (Bad, OSError, ValueError, KeyError) as e:
        print("release_build: %s" % e, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
