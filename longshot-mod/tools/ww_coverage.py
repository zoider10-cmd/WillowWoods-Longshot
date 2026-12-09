"""Checks longshot-mod/ww_coverage.toml, the table of what of Willow Woods's game side the Longshot port has: every item
of Willow Woods's game code in some row, and each "ported" row's files there and naming what they port.

  python -I tools/ww_coverage.py [--ww <a Willow Woods checkout>] [--table <ww_coverage.toml>] [--repo <this repository>]

  --ww     where Willow Woods's game code is read: default C:\\Users\\beerc\\Hookshot (its working files, as built), else
           this repository itself (the port's branch still carries host/, nx2/ and gpu/)
  --table  default longshot-mod/ww_coverage.toml beside this tool's folder
  --repo   the top that a row's `where` paths start from: default this repository

The items (what the table must cover), from Willow Woods's sources:
  - each oot_* / hos_oot_* function defined in host/hos_main.c;
  - each patch_* function of nx2/oot_patches.py;
  - each setting of gpu/vk/oot_rando.h, by its ini key (rando_chests);
  - each bug number that code cites ("bug 87", "bugs 106 and 185"), written "bug 87".

Exit 1 when an item has no row (or a row has an unknown status). Warnings (exit 0): a ported row whose file is missing, or
whose files name none of its items; an item in two rows; a row's item Willow Woods no longer has. The summary counts rows'
items by status and lists the todo rows.
"""
import argparse
import collections
import os
import re
import sys
import tomllib

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
TABLE = os.path.join(os.path.dirname(HERE), "ww_coverage.toml")
WW = r"C:\Users\beerc\Hookshot"
STATUSES = ("ported", "longshot-has", "not-needed", "cant", "todo")
PLURAL = {"patch": "patches"}
SOURCES = ("host/hos_main.c", "nx2/oot_patches.py", "gpu/vk/oot_rando.h")

# A C function's definition: its name at the start of a line's declaration, then its parameters, then "{" (a prototype
# ends in ";" and is not one).
FUNC = re.compile(r"^(?:static\s+|inline\s+|extern\s+)*[A-Za-z_][\w\s\*]*?\b((?:hos_oot_|oot_)\w*)\s*\([^;{]*?\)\s*\{",
                  re.M | re.S)
PATCH = re.compile(r"^def (patch_\w+)\(", re.M)
SETTING = re.compile(r'X\(\s*[A-Z_0-9]+\s*,\s*"[^"]*"\s*,\s*"(rando_\w+)"')
# "bug 87", "bugs 106 and 185", "bugs 54, 55, 56"; not "bugs.md 52" (the list's own line, not a bug of this code), and
# not a year that follows a bug's number ("bug 136, 2026-11-25")
BUG = re.compile(r"\b[Bb]ugs? (\d+)((?:(?:,| and) \d+)*)")


def items_of(texts):
    """{item: kind} from Willow Woods's sources ({rel path: text})"""
    out = {}
    c = texts.get("host/hos_main.c", "")
    for m in FUNC.finditer(c):
        out.setdefault(m.group(1), "function")
    for m in PATCH.finditer(texts.get("nx2/oot_patches.py", "")):
        out.setdefault(m.group(1), "patch")
    for m in SETTING.finditer(texts.get("gpu/vk/oot_rando.h", "")):
        out.setdefault(m.group(1), "setting")
    for text in texts.values():
        for m in BUG.finditer(text):
            for n in [m.group(1)] + re.findall(r"\d+", m.group(2) or ""):
                if int(n) < 1000:   # (a year after the number is a date)
                    out.setdefault("bug %d" % int(n), "bug")
    return out


def names_it(text, item):
    """whether a file's text names an item: a function, patch or setting by its whole name; a bug by "bug N" or in a
    list of bugs ("bugs 106 and 185", "bugs.md 22, 42, 187")"""
    if item.startswith("bug "):
        n = item[4:]
        for m in re.finditer(r"\b[Bb]ugs?(?:\.md)? (\d+)((?:(?:,| and) \d+)*)", text):
            if n in [m.group(1)] + re.findall(r"\d+", m.group(2) or ""):
                return True
        return False
    return re.search(r"\b%s\b" % re.escape(item), text) is not None


def check(table, items, repo):
    """(errors, warnings, summary lines) for a table ({"row": [...]}) against the items ({item: kind})"""
    errors, warnings = [], []
    rows = table.get("row", [])
    seen = collections.defaultdict(list)
    for k, row in enumerate(rows):
        what = row.get("items") or []
        status = row.get("status")
        label = "row %d (%s)" % (k + 1, ", ".join(what[:3]) + (" ..." if len(what) > 3 else ""))
        if status not in STATUSES:
            errors.append("%s: status %r is none of %s" % (label, status, ", ".join(STATUSES)))
        for it in what:
            seen[it].append(k)
            if it not in items:
                warnings.append("%s: %s is not in Willow Woods's code any more" % (label, it))
        if status == "ported":
            where = row.get("where") or []
            if not where:
                warnings.append("%s: ported, but where is empty" % label)
            texts = []
            for rel in where:
                path = os.path.join(repo, *rel.split("/"))
                if not os.path.isfile(path):
                    warnings.append("%s: %s does not exist" % (label, rel))
                    continue
                with open(path, encoding="utf-8", errors="replace") as f:
                    texts.append(f.read())
            if texts and not any(names_it(t, it) for t in texts for it in what):
                warnings.append("%s: ported, but %s names none of its items" % (label, ", ".join(where)))
    for it, ks in sorted(seen.items()):
        if len(ks) > 1:
            warnings.append("%s is in %d rows (%s)" % (it, len(ks), ", ".join(str(k + 1) for k in ks)))
    missing = sorted(set(items) - set(seen), key=lambda x: (items[x], x))
    for it in missing:
        errors.append("no row: %s (%s)" % (it, items[it]))
    counts = collections.Counter()
    for row in rows:
        for it in row.get("items") or []:
            if it in items:
                counts[row.get("status")] += 1
    summary = ["%d items of Willow Woods's game code (%s); %d rows" % (
        len(items), ", ".join("%d %s" % (n, PLURAL.get(kind, kind + "s"))
                              for kind, n in sorted(collections.Counter(items.values()).items())),
        len(rows))]
    summary.append("by status: " + ", ".join("%s %d" % (s, counts[s]) for s in STATUSES) +
                   ("; no row %d" % len(missing) if missing else ""))
    todo = [row for row in rows if row.get("status") == "todo"]
    if todo:
        summary.append("todo:")
        summary += ["  %s: %s" % (", ".join(row.get("items") or []), row.get("note", "")) for row in todo]
    return errors, warnings, summary


def read_sources(ww):
    texts = {}
    for rel in SOURCES:
        path = os.path.join(ww, *rel.split("/"))
        if not os.path.isfile(path):
            raise SystemExit("no %s in %s: give --ww <a Willow Woods checkout>" % (rel, ww))
        with open(path, encoding="utf-8", errors="replace") as f:
            texts[rel] = f.read()
    return texts


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--ww", default=WW if os.path.isdir(WW) else REPO)
    p.add_argument("--table", default=TABLE)
    p.add_argument("--repo", default=REPO)
    a = p.parse_args(argv)
    with open(a.table, "rb") as f:
        table = tomllib.load(f)
    errors, warnings, summary = check(table, items_of(read_sources(a.ww)), a.repo)
    print("Willow Woods's game code read from %s" % a.ww)
    for line in summary:
        print(line)
    for w in warnings:
        print("warning: " + w)
    for e in errors:
        print("ERROR: " + e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
