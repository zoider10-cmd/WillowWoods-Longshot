"""Stage C's differential check: the hint texts the mod makes, against the frozen Python seed maker's, seed by seed.

    python -I mod/tools/texts_diff.py --rando <frozen tools/rando> --romfs <romfs> --work <a folder under %TEMP%>
        --node <node.exe> [--jobs 4] [--only NAME,...] [--keep]

For each case (CASES: the cut's settings, the owner's, Progressive items off, Quest rewards off, the stones' hints off, the house's off): an options file in
--work, then tools/export_texts.py (Python's texts as written into each Mals archive), then tools/texts_diff.ts in Node:
makeSeed (the mod's port, the mod's test/local/world.json (this PC's reference world) and data/tables.json, no gifts kept out: Python has none) ->
words.ts -> the entry's packing of each language's lines (read.text emulated by test/tagcodec.ts from the game's own
bytes) -> the plan's ASCII form -> the content module's texts -> bytes as Longshot writes a text with tags, compared with
Python's bytes for every stone and house label of every language. --work holds the game's lines: it is deleted unless
--keep.
"""
import argparse
import concurrent.futures
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MOD = os.path.dirname(HERE)

# name: (base settings, changes, seeds)
CASES = {
    "cut": ("cut", {}, list(range(101, 113))),
    "owner": ("owner", {}, [201, 202, 203, 204]),
    "not-progressive": ("cut", {"rando_progressive": 0}, [301, 302, 303]),
    "no-quests": ("cut", {"rando_quests": 0}, [401, 402, 403]),
    "no-stones": ("cut", {"rando_hints": 0}, [501, 502]),
    "no-house": ("cut", {"rando_house_hints": 0}, [601, 602]),
}


def bases(node):
    """the cut's and the owner's options files, as src/fixed.ts has them"""
    code = 'import("./src/fixed.ts").then(({ cutSettings, OWNER }) => console.log(JSON.stringify({ cut: cutSettings(), owner: OWNER })));'
    r = subprocess.run([node, "--experimental-transform-types", "--no-warnings", "-e", code], cwd=MOD, capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--work", required=True)
    p.add_argument("--node", required=True)
    p.add_argument("--jobs", type=int, default=4)
    p.add_argument("--only", default="")
    p.add_argument("--keep", action="store_true")
    o = p.parse_args()
    os.makedirs(o.work, exist_ok=True)
    base = bases(o.node)
    only = set(filter(None, o.only.split(",")))
    runs = []
    for name, (b, change, seeds) in CASES.items():
        if only and name not in only:
            continue
        s = dict(base[b])
        s.update(change)
        ini = os.path.join(o.work, "%s.ini" % name)
        with open(ini, "w", encoding="utf-8", newline="\n") as f:
            f.write("".join("%s=%s\n" % (k, s[k]) for k in sorted(s)))
        runs += [(name, ini, seed, os.path.join(o.work, "%s-%d.json" % (name, seed))) for seed in seeds]

    def export(run):
        name, ini, seed, out = run
        if os.path.isfile(out):
            return run, 0, "kept"
        r = subprocess.run([sys.executable, "-I", os.path.join(HERE, "export_texts.py"), "--rando", o.rando, "--romfs", o.romfs,
                            "--ini", ini, "--seed", str(seed), "--out", out], capture_output=True, text=True, encoding="utf-8", errors="replace")
        return run, r.returncode, (r.stdout.strip().splitlines() or r.stderr.strip().splitlines() or ["?"])[-1]
    try:
        with concurrent.futures.ThreadPoolExecutor(o.jobs) as pool:
            for (name, _, seed, _), code, said in pool.map(export, runs):
                print("%s %d: %s" % (name, seed, said), flush=True)
        recs = [r[3] for r in runs if os.path.isfile(r[3])]
        r = subprocess.run([o.node, "--experimental-transform-types", "--no-warnings", os.path.join(MOD, "tools", "texts_diff.ts"),
                            *[x for run in runs if os.path.isfile(run[3]) for x in (run[1], run[3])]], cwd=MOD)
        print("texts_diff: %d records" % len(recs))
        return r.returncode
    finally:
        if not o.keep:
            shutil.rmtree(o.work, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
