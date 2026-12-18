"""Make a set of seeds' after-place dumps with the Python seed maker (export_hints.py, several at once, each in a private
folder under --work), then check the TypeScript port against each in Longshot's QuickJS (test/run_quickjs.py). The dumps
hold the game's ids and item names: they are deleted at the end unless --keep.

  python -I hints/tools/run_diff.py --rando <frozen tools/rando> --romfs <romfs> --base <hookshot_options.ini>
                                    --work <%TEMP% folder> [--jobs 4] [--only name,...] [--keep] [--no-check]

--files: the small text files instead (export_files.py: a whole seed written in the private folder, about 100 s).
The variants: logic/tools/run_diff.py's (VARIANTS and RULES_MORE, 27 seeds) and MORE below.
"""
import argparse
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
HINTS = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HINTS), "logic", "tools"))
import run_diff as L  # noqa: E402

MORE = [
    ("test-profile-more", {}, (12, 13)),
    ("no-hints-keys-anywhere", dict(L.EVERYTHING, rando_hints=0, rando_keys=2, rando_keyrings=0), (701,)),
    ("heart-pieces-off", dict(L.STANDARD, rando_heart_pieces=0, rando_magic=1), (702,)),
    ("not-progressive-everything", dict(L.EVERYTHING, rando_progressive=0, rando_boss_shuffle=1), (703,)),
    # (for the text files: Chests Overworld (made All at 64), Major items and Songs off (Major made on), No logic)
    ("chests-overworld", dict(L.STANDARD, rando_chests=1, rando_gerudo_card=1), (704,)),
    ("major-songs-off", dict(L.BEGINNER, rando_major=0, rando_songs=0), (705,)),
    ("no-logic", dict(L.STANDARD, rando_no_logic=1), (706,)),
]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--base", required=True)
    p.add_argument("--work", required=True)
    p.add_argument("--jobs", type=int, default=4)
    p.add_argument("--only", default="")
    p.add_argument("--keep", action="store_true")
    p.add_argument("--no-check", action="store_true")
    p.add_argument("--files", action="store_true", help="the text files instead (export_files.py, test/files.test.ts)")
    a = p.parse_args()
    only = set(filter(None, a.only.split(",")))
    with open(a.base, encoding="utf-8-sig") as f:
        base = f.read()
    os.makedirs(a.work, exist_ok=True)
    consts = os.path.join(a.work, "consts.json")
    jobs = []
    for name, changes, seeds in L.VARIANTS + L.RULES_MORE + MORE:
        if only and name not in only:
            continue
        ini = os.path.join(a.work, name + ".ini")
        with open(ini, "w", encoding="utf-8", newline="\n") as f:
            f.write(L.ini_with(base, changes))
        for seed in seeds:
            jobs.append((name, seed, ini, os.path.join(a.work, "%s-%d.json" % (name, seed))))

    def run(job, first=False):
        name, seed, ini, out = job
        if os.path.isfile(out):
            return job, True, "(dump kept from before)"
        r = subprocess.run([sys.executable, "-I", os.path.join(HERE, "export_files.py" if a.files else "export_hints.py"), "--rando", a.rando, "--romfs", a.romfs,
                            "--ini", ini, "--seed", str(seed), "--out", out, "--label", name] + (["--consts", consts] if first else []),
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
        last = [ln for ln in (r.stdout + r.stderr).splitlines() if ln.strip()]
        return job, r.returncode == 0 and os.path.isfile(out), last[-1] if last else "(nothing said)"
    dumps, refused = [], []
    try:
        results = []
        if jobs and not os.path.isfile(consts):
            results.append(run(jobs[0], True))
            jobs = jobs[1:]
        with ThreadPoolExecutor(a.jobs) as pool:
            for res in pool.map(run, jobs):
                results.append(res)
                print("%s %d: %s" % (res[0][0], res[0][1], res[2]), flush=True)
        for (name, seed, _, out), ok, _ in results:
            (dumps if ok else refused).append(out if ok else "%s %d" % (name, seed))
        if refused:
            print("not made by the seed maker (no dump): " + ", ".join(refused))
        if a.no_check or not dumps:
            return 0 if dumps else 1
        r = subprocess.run([sys.executable, "-I", os.path.join(HINTS, "test", "run_quickjs.py")] + (["--files"] if a.files else []) + [consts] + dumps)
        return r.returncode or (1 if refused else 0)
    finally:
        if not a.keep:
            for d in dumps + ([consts] if os.path.isfile(consts) else []):
                if os.path.isfile(d):
                    os.remove(d)


if __name__ == "__main__":
    sys.exit(main())
