"""Copy the port's sources (rng, logic, streams, place, hints, pipeline: their src only) into mod/src/port/, keeping
their folders, so the mod's worker can import pipeline's makeSeed (a mod imports only files of its own folder).
src/port/ is generated and git-ignored: run this after a merge that changes the port.

Rule tables made before the split (data/rules65.json holding every overworld variant) are split here
as tools/split_rules.ts splits them: the dungeon table and the variants' names stay, each variant goes to
data/rules<p>/<name>.json (src/rulefiles.ts), of which a worker reads only the one its seed asks for.

    python -I mod/tools/sync_port.py [--need-data]

The seed data (data/tables.json, rules65.json, version.json) is made before this by pipeline/tools/export_seed.py and
tools/make_local.ts (README.md, "Build the data on a new PC"). Without it this writes `null` in its place, so the mod's
tests run on a PC that has none, and says so in a warning: that mod loads and can make no seed. --need-data: stop
with an error then (for a build that is to be played).
"""
import json
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(os.path.dirname(HERE), "src", "port")
PARTS = ["mod/src/placement.ts", "mod/src/families.ts", "mod/src/earliermap.ts", "rng/random.ts", "logic/src", "streams", "place/src", "hints/src", "pipeline/src"]


def variant_path(data, placement, key):
    """src/rulefiles.ts variantPath: data/rules65/open_zelda_s.json for the variant open,zelda,s"""
    return os.path.join(data, "rules%d" % placement, key.replace(",", "_") + ".json")


def split_rules(data):
    """Each placement's rules held whole split into the dungeon table and the variants' names, and a file a variant."""
    for placement in (65,):
        path = os.path.join(data, "rules%d.json" % placement)
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as f:
            rules = json.load(f)
        over = (rules or {}).get("overworld") or {}
        if "variants" not in over:
            continue
        variants = over.pop("variants")
        over["keys"] = list(variants)
        sub = os.path.join(data, "rules%d" % placement)
        shutil.rmtree(sub, ignore_errors=True)
        os.makedirs(sub)
        dump = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        for key, value in variants.items():
            with open(variant_path(data, placement, key), "w", encoding="utf-8", newline="\n") as f:
                f.write(dump(value))
        if len(os.listdir(sub)) != len(variants):
            raise SystemExit("sync_port: rules%d: two variants in one file" % placement)
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(dump({"dungeon": rules["dungeon"], "overworld": over}))
        print("sync_port: split %s: %d overworld variants into %s" % (path, len(variants), sub))


WORLD_KEYS = ("MARKS", "HEART_ACTORS", "KEEP_IF", "SKULLTULA", "CONTAINER", "SUN_ACTOR", "RUTO_ACTOR", "HINT_STONE_ACTOR",
              "HOLE_ANCHOR", "HINT_TEXT", "HINT_PREFIX", "HINT_NOT")


def world_keys(data):
    """data/worldkeys.json: the seed maker's constants the entry reads the game's map files with (src/worldread.ts
    WorldKeys: names of actors, parameters and files from data/tables.json's consts, none of the game's ids), as
    tools/make_local.ts writes it. `null` where this PC has no tables."""
    path = os.path.join(data, "tables.json")
    keys = None
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            tables = json.load(f)
        consts = (tables or {}).get("consts")
        if consts:
            keys = {k: consts[k] for k in WORLD_KEYS}
            named = dict(consts["LESSON_NAMED"]["m"])
            items = list(consts["LESSON_ITEMS"]) + list(named) + list(consts["LESSON_FAMILIES"])
            keys["LESSON_FLAGS"] = sorted({named.get(i, i) for i in items})
            keys["LESSON_WORDS"] = [w for w in consts["SONG_WORDS"] if w]
    with open(os.path.join(data, "worldkeys.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(keys, ensure_ascii=False, separators=(",", ":")) + "\n")
    print("sync_port: data/worldkeys.json: %s" % ("%d constants" % len(keys) if keys else "null (no tables on this PC)"))


# ---- lean: a script without its whole-line comments and blank lines (release_build.py's package, tools/way2.py lean)

_REGEX_AFTER = set("(,=:[!&|?{};+-*%<>~^") | {"=>", "return", "typeof", "case", "do", "else", "in", "of", "new", "delete",
                                              "void", "throw", "yield", "await", "instanceof"}
_JSX_AFTER = set("(,=:[!&|?{") | {"=>", "return", "yield", "default"}
_WORD = re.compile(r"[\w$]+")
_TAG = re.compile(r"<(?=[A-Za-z_$>])[\w$.:-]*")
_KEPT = re.compile(r"///|//\s*@ts-|/\*!|/\*[\s\S]*@(license|preserve|jsx)")
# a licence, a copyright, or the word that a taken work was changed: they go with every copy (GPL 3, section 5)
_NOTICE = re.compile(r"copyright|\(c\) ?\d{4}|\u00a9|licen[cs]e|\bGPL|SPDX-|\bchanged for\b", re.I)


def _notice(lines):
    """whether the comment of these lines holds a notice (its words may run on from one line to the next)"""
    return bool(_NOTICE.search(" ".join(x.strip().strip("/*").strip() for x in lines)))


# (a block, or a run of `//` lines, by their marks alone)
_COMMENTS = re.compile(r"^[ \t]*//.*(?:\n[ \t]*//.*)*|/\*[\s\S]*?\*/", re.M)


def notices(text):
    """the lines of a script that name a licence, a copyright or a change, for lean's proof (release_build.py): read by
    their words alone, wherever they stand, and not by the reading `lean` goes by; and each two lines of a comment that
    name one only together, its words broken over the line's end"""
    found = [x.strip() for x in text.split("\n") if _NOTICE.search(x)]
    for comment in _COMMENTS.findall(text):
        lines = [x.strip() for x in comment.split("\n")]
        for two in zip(lines, lines[1:]):
            bare = [x.strip("/*").strip() for x in two]
            if len(_NOTICE.findall(" ".join(bare))) > sum(len(_NOTICE.findall(x)) for x in bare):
                found.append(" / ".join(two))
    return found


class _Reader:
    """Where a script's text stands from one line to the next. `stack`, from the file outwards: a number is code and
    the braces open in it (the file's own, a template's `${ }`, a JSX `{ }`); "`" a template literal's text; "<" a JSX
    tag being opened (its attributes); "T" a JSX element's children (text). `block`: inside a /* */ comment."""

    def __init__(self, jsx):
        self.jsx, self.stack, self.block, self.last = jsx, [0], False, ""   # last: the last word or mark of code read

    def code(self):
        """whether a comment may start here: in code or between a tag's attributes, not in a text or a comment"""
        return not self.block and self.stack[-1] not in ("`", "T")

    def whole(self):
        return len(self.stack) == 1 and not self.block

    def read(self, line):
        """read one line of the text (without its line end)"""
        i, n, stack = 0, len(line), self.stack
        while i < n:
            c, top = line[i], stack[-1]
            if self.block:
                j = line.find("*/", i)
                if j < 0:
                    return
                self.block, i = False, j + 2
            elif top == "`":
                if c == "`":
                    stack.pop()
                    self.last = ")"
                elif line.startswith("${", i):
                    stack.append(0)
                    self.last, i = "{", i + 1
                elif c == "\\":
                    i += 1
                i += 1
            elif top == "T":
                if c == "{":
                    stack.append(0)
                    self.last = "{"
                elif line.startswith("</", i):
                    j = line.find(">", i)
                    if j < 0:
                        return   # (a closing tag over two lines: not followed, so the text ends unfinished and is left alone)
                    stack.pop()
                    self.last, i = ")", j
                elif _TAG.match(line, i):
                    stack.append("<")
                    i = _TAG.match(line, i).end() - 1
                i += 1
            elif c.isspace():
                i += 1
            elif line.startswith("//", i):
                return
            elif line.startswith("/*", i):
                self.block, i = True, i + 2
            elif c in "\"'":
                i += 1
                while i < n and line[i] != c:
                    i += 2 if line[i] == "\\" and top != "<" else 1
                self.last, i = ")", i + 1
            elif top == "<":
                if c == "{":
                    stack.append(0)
                    self.last = "{"
                elif line.startswith("/>", i):
                    stack.pop()
                    self.last, i = ")", i + 1
                elif c == ">":
                    stack[-1] = "T"
                i += 1
            elif c == "`":
                stack.append("`")
                i += 1
            elif self.jsx and c == "<" and (self.last in _JSX_AFTER or not self.last) and _TAG.match(line, i):
                stack.append("<")
                i = _TAG.match(line, i).end()
            elif c == "/" and (self.last in _REGEX_AFTER or not self.last):
                i, cls = i + 1, False   # a regular expression, to its closing / and flags
                while i < n and (cls or line[i] != "/"):
                    if line[i] == "\\":
                        i += 1
                    elif line[i] == "[":
                        cls = True
                    elif line[i] == "]":
                        cls = False
                    i += 1
                m = _WORD.match(line, i + 1)
                self.last, i = ")", (m.end() if m else i + 1)
            else:
                m = _WORD.match(line, i)
                if m:
                    self.last, i = m.group(), m.end()
                    continue
                i += 1
                if c == "{":
                    stack[-1] += 1
                elif c == "}":
                    if len(stack) > 1 and top == 0:
                        stack.pop()   # the end of a `${ }` or a JSX `{ }`: the text around it again
                        self.last = ")"
                        continue
                    stack[-1] -= 1
                self.last = "=>" if c == ">" and self.last == "=" else c


def lean(text, jsx=False):
    """A script without its whole-line comments and blank lines: this copy is read by the game, not by people (the
    sources keep every word), and a mod's scripts are 2 MiB at most (Longshot's budget.size). The leaned text is the
    same program. Only its line numbers differ: the line an error names is the leaned copy's, not the repository's.

    Only a line that is nothing but a comment goes: `// ...`, or a `/* ... */` block that starts its line (code after
    its end, if any, stays, as a line of its own). What stays: a comment after code; every line of a template literal
    and, with `jsx` (a .tsx file), of a JSX element's text, where `// so` is words on the screen (told by reading the
    text: strings, comments, regular expressions, `${ }` and tags each as what they are); a comment begun after code,
    whole; `/// <reference`, `// @ts-...`, `/*!` and @license comments, which tools read; and a comment that names a
    licence, a copyright or a change notice, with the whole run of `//` lines, or the block, it stands in. A text this
    reading cannot follow to its end (a template, a tag or a comment left open) is returned as it is: no smaller, and no
    different. Leaning twice changes nothing. Used for the scripts of the release package (release_build.py, when its
    switch is on) and of tools/way2.py lean's copy; src/port/ is written whole here."""
    lines, out, r, i = text.split("\n"), [], _Reader(jsx), 0
    while i < len(lines):
        line = lines[i]
        i += 1
        t = line.strip()
        if r.code():
            if not t:
                continue
            if t.startswith("//"):
                j = i
                while j < len(lines) and lines[j].strip().startswith("//"):   # (the run of `//` lines it begins)
                    j += 1
                run, i = lines[i - 1:j], j
                out += run if _notice(run) else [x for x in run if _KEPT.match(x.strip())]
                continue
            if t.startswith("/*"):
                j, end = i - 1, t.find("*/", 2)
                while end < 0 and j + 1 < len(lines):   # (to the block's last line)
                    j += 1
                    end = lines[j].find("*/")
                if end < 0:
                    return text
                rest = (t if j == i - 1 else lines[j])[end + 2:].strip()
                kept = _KEPT.match("\n".join(x.strip() for x in lines[i - 1:j + 1])) or _notice(lines[i - 1:j + 1])
                if not kept and not (j == i - 1 and rest):   # (`/* c */ code` on one line stays as it is)
                    i = j + 1
                    if rest:   # (code after the comment's end: read again, as a line of its own)
                        lines.insert(i, rest + ("\r" if lines[j].endswith("\r") else ""))
                    continue
        out.append(line)
        r.read(line[:-1] if line.endswith("\r") else line)
    if not r.whole():
        return text
    return "\n".join(out) + "\n" if out else ""


SEED_DATA = ("tables.json", "rules65.json", "version.json")


def seed_data_missing(data):
    """The seed data's files that are not there or hold `null` (an earlier run's stand-in): never built on this PC."""
    missing = []
    for name in SEED_DATA:
        path = os.path.join(data, name)
        try:
            with open(path, encoding="utf-8") as f:
                if json.load(f) is None:
                    missing.append(name)
        except FileNotFoundError:
            missing.append(name)
    return missing


def warn_seed_data(missing, need):
    """Said last, so it is not lost above the other lines; with `need`, an error."""
    if not missing:
        return
    print("sync_port: WARNING: no seed data on this PC (%s): `null` stands in its place.\n"
          "sync_port: WARNING: a mod built from this folder loads, and can make no seed.\n"
          "sync_port: WARNING: build the data first, from the repository's root (README.md, \"Build the data on a new PC\"):\n"
          "sync_port: WARNING:   1. python -I -B pipeline/tools/export_seed.py --placement 65 --rando <tools/rando> --romfs <an empty folder> --consts <temp>/consts.json\n"
          "sync_port: WARNING:   2. node --experimental-transform-types mod/tools/make_local.ts <temp>/consts.json <tools/rando>\n"
          "sync_port: WARNING:   3. python -I -B mod/tools/sync_port.py --need-data" % ", ".join(missing))
    if need:
        raise SystemExit("sync_port: --need-data: no seed data (%s)" % ", ".join(missing))


def main(need=False):
    shutil.rmtree(OUT, ignore_errors=True)
    n = 0
    for part in PARTS:
        src = os.path.join(ROOT, part)
        if os.path.isfile(src):
            files = [src]
        else:
            files = [os.path.join(d, f) for d, _, fs in os.walk(src) if "test" not in os.path.relpath(d, src).split(os.sep)
                     for f in fs if f.endswith(".ts")]
        for f in files:
            dst = os.path.join(OUT, os.path.relpath(f, ROOT))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(f, dst)
            n += 1
    print("sync_port: %d files into %s" % (n, OUT))
    for name in ("tables.json", "rules65.json", "version.json", "fixes_typed.json", "fixes.json"):   # (none on this PC: `null`, the worker says so; tools/make_local.ts makes them)
        path = os.path.join(os.path.dirname(HERE), "data", name)
        if not os.path.exists(path):
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w", encoding="utf-8", newline="\n") as f:
                f.write("null\n")
            print("sync_port: no local data: wrote null into", path)
    split_rules(os.path.join(os.path.dirname(HERE), "data"))
    world_keys(os.path.join(os.path.dirname(HERE), "data"))
    # (the tests' reference world, test/local/world.json: export_seed.py --world's, slimmed by tools/make_local.ts; made
    #  from the game, for this PC's tests and tools/diff_world.ts alone, never shipped: `null` where there is none)
    ref = os.path.join(os.path.dirname(HERE), "test", "local", "world.json")
    if not os.path.exists(ref):
        os.makedirs(os.path.dirname(ref), exist_ok=True)
        with open(ref, "w", encoding="utf-8", newline="\n") as f:
            f.write("null\n")
        print("sync_port: no reference world: wrote null into", ref)
    stale = os.path.join(os.path.dirname(HERE), "local", "data.ts")   # (the old form, in the scripts: over their 2 MB)
    if os.path.exists(stale):
        os.remove(stale)
        print("sync_port: removed the old", stale)
    warn_seed_data(seed_data_missing(os.path.join(os.path.dirname(HERE), "data")), need)


if __name__ == "__main__":
    main(need="--need-data" in sys.argv[1:])
