"""Make seeds' place() dumps with the Python seed maker (export_place.py), each in a private folder under --work, and
check the TypeScript fill against them (test/place_diff.ts, in Node). The cases are the harness's regression set
(way2-port-harness/harness/regression.txt; Chests Off makes no place() call), and MORE below: other seed numbers of the
presets, an arrangement after the seed's own (--try), and test pins. The dumps hold the game's ids and item names:
they are deleted at the end unless --keep.

  python -I place/tools/run_diff.py --rando <frozen tools/rando> --romfs <romfs> --harness <harness folder>
                                    --work <%TEMP% folder> --node <node.exe> [--only name,...] [--jobs 4] [--keep]
                                    [--no-export: check the dumps already in --work]
"""
import argparse
import concurrent.futures
import glob
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# (name, the regression case its lines come from, the lines changed, seed, arrangement, test pins' lines)
MORE = [
    ("standard-301", "standard-11", {}, 301, 0, None),
    ("standard-302", "standard-11", {}, 302, 0, None),
    ("everything-301", "everything-11", {}, 301, 0, None),
    ("everything-302", "everything-11", {}, 302, 0, None),
    ("beginner-301", "beginner-11", {}, 301, 0, None),
    ("standard-11-try1", "standard-11", {}, 11, 1, None),
    ("everything-11-try2", "everything-11", {}, 11, 2, None),
]


def lines_with(lines, changes):
    out = [l for l in lines if l.split("=", 1)[0].strip() not in changes]
    return out + ["%s=%s" % kv for kv in changes.items()]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--harness", required=True)
    p.add_argument("--work", required=True)
    p.add_argument("--node", default="node")
    p.add_argument("--only", default="")
    p.add_argument("--jobs", type=int, default=4)
    p.add_argument("--keep", action="store_true")
    p.add_argument("--no-export", action="store_true")
    p.add_argument("--more", default="", help="a file of more cases: name|case|key=value,...|seed|try|pins file")
    a = p.parse_args()
    sys.path.insert(0, a.harness)
    from common import load_cases   # (the harness's reader of regression.txt)
    cases = load_cases(os.path.join(a.harness, "regression.txt"))
    only = set(filter(None, a.only.split(",")))
    os.makedirs(a.work, exist_ok=True)
    consts = os.path.join(a.work, "consts.json")
    jobs = []
    for name, (lines, _) in cases.items():
        if name.startswith("chests-off"):   # (main() returns before place())
            continue
        seed = int(next(l.split("=", 1)[1] for l in lines if l.startswith("rando_seed=")))
        jobs.append((name, lines, seed, 0, None))
    more = list(MORE)
    if a.more:
        with open(a.more, encoding="utf-8") as f:
            for line in f:
                if line.strip() and not line.startswith("#"):
                    n, c, ch, s, t, pins = [x.strip() for x in line.split("|")]
                    more.append((n, c, dict(kv.split("=", 1) for kv in ch.split(",") if kv), int(s), int(t), pins or None))
    for name, case, changes, seed, k, pins in more:
        jobs.append((name, lines_with(cases[case][0], dict(changes, rando_seed=seed)), seed, k, pins))
    jobs = [j for j in jobs if not only or j[0] in only]
    dumps, refused = [], []

    def one(job):
        name, lines, seed, k, pins = job
        ini = os.path.join(a.work, name + ".ini")
        with open(ini, "w", encoding="utf-8", newline="\n") as f:
            f.write("\n".join(lines) + "\n")
        out = os.path.join(a.work, name + ".json")
        cmd = [sys.executable, "-I", os.path.join(HERE, "export_place.py"), "--rando", a.rando, "--romfs", a.romfs,
               "--ini", ini, "--seed", str(seed), "--out", out, "--label", name, "--try", str(k)]
        if pins:
            cmd += ["--pins", pins]
        if not os.path.isfile(consts):   # (the module's constants, once: the first job's run, before the pool)
            cmd += ["--consts", consts]
        r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
        last = [ln for ln in (r.stdout + r.stderr).splitlines() if ln.strip()]
        return name, out if r.returncode == 0 and os.path.isfile(out) else None, last[-1] if last else "(nothing said)"
    try:
        if not a.no_export:
            first = one(jobs[0])
            with concurrent.futures.ThreadPoolExecutor(a.jobs) as ex:
                for name, out, said in [first] + list(ex.map(one, jobs[1:])):
                    print("%s: %s" % (name, said), flush=True)
                    (dumps.append(out) if out else refused.append(name))
        else:
            dumps = [os.path.join(a.work, j[0] + ".json") for j in jobs if os.path.isfile(os.path.join(a.work, j[0] + ".json"))]
        code = 1
        if dumps:
            r = subprocess.run([a.node, os.path.join(ROOT, "test", "place_diff.ts"), consts, a.rando] + dumps)
            code = r.returncode
        if refused:
            print("not made by the seed maker (no dump): " + ", ".join(refused))
        return code
    finally:
        if not a.keep:
            for d in glob.glob(os.path.join(a.work, "*.json")) + glob.glob(os.path.join(a.work, "*.ini")):
                os.remove(d)


if __name__ == "__main__":
    sys.exit(main())
