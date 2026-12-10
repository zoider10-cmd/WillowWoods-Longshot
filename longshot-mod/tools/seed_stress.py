"""Seeds made with one setting changed at a time, to find a setting that stops the seed maker (2026-12-09, the owner:
"look for more bugs ... scenarios that players could run into"). No game: the test profile's settings are the base, each
variant is made the way the scenario runner makes a scenario's seed (scenario_run.make_seed: in <test copy>/scenario-seeds,
never the test profile or the owner's), and a variant that is not made is listed with the seed maker's last words.

  py -I tools/seed_stress.py [--test-copy F:/Games/longshot-ww-test] [--only rando_x=1 ...] [--keep]
  py -I tools/seed_stress.py --pairs rando_a,rando_b,...      every two of those changed together (each to its first
                                                              other value)
  py -I tools/seed_stress.py --seeds 20                       the base settings with 20 random seed numbers

Made seeds are deleted again unless --keep (each is about 1 GB)."""
import argparse
import hashlib
import os
import shutil
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import scenario_run as R  # noqa: E402

# (a setting: the values tried beside the base's own)
VALUES = {
    "rando_chests": (1, 2, 3), "rando_skulltulas": (0, 1, 2, 3), "rando_songs": (0, 1, 2, 3), "rando_shops": (0, 1, 2, 3),
    "rando_keys": (0, 1, 2), "rando_maps": (0, 1, 2), "rando_boss_keys": (0, 1), "rando_open_door": (0, 1, 2),
    "rando_entrances": (0, 1, 2, 3), "rando_fairy_prices": (0, 1, 2), "rando_triforce_hunt": (0, 5),
}
SKIP = ("rando_seed", "rando_on", "rando_start_items", "rando_triforce_need")


def variants(base):
    out = []
    for key, value in sorted(base.items()):
        if key in SKIP or not key.startswith("rando_"):
            continue
        tries = VALUES.get(key, ("0", "1") if value in ("0", "1") else ())
        out += [(key, str(v)) for v in tries if str(v) != value]
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--test-copy", default="F:/Games/longshot-ww-test")
    p.add_argument("--only", nargs="*", default=[])
    p.add_argument("--keep", action="store_true")
    p.add_argument("--pairs", default="", help="settings, by commas: every two of them changed together")
    p.add_argument("--seeds", type=int, default=0, help="the base settings with this many random seed numbers")
    a = p.parse_args()
    with open(os.path.join(a.test_copy, "profile", R.SEED_INI), encoding="utf-8-sig", errors="replace") as f:
        base = dict(line.strip().split("=", 1) for line in f if "=" in line)
    todo = [(tuple(x.split("=", 1)),) for x in a.only]
    if a.pairs:
        keys = [k.strip() for k in a.pairs.split(",") if k.strip()]
        other = {}
        for k in keys:
            alts = [v for kk, v in variants(base) if kk == k]
            if alts:
                other[k] = alts[0]
            else:
                print("%s: no other value to try (not in the base, or one value): left out" % k)
        names = [k for k in keys if k in other]
        todo += [((x, other[x]), (y, other[y])) for i, x in enumerate(names) for y in names[i + 1:]]
    if a.seeds:
        import random
        rng = random.Random(20261209)
        todo += [(("rando_seed", str(rng.randrange(1, 2 ** 31 - 1))),) for _ in range(a.seeds)]
    if not todo:
        todo = [((k, v),) for k, v in variants(base)]
    bad = []
    for n, needs in enumerate(todo, 1):
        words = " ".join("%s=%s" % kv for kv in needs)
        key, value = words, ""
        # (the key: hex, as the runner's own, the seed's number is taken from it)
        group = {"key": hashlib.sha256(("stress %s" % words).encode()).hexdigest()[:12], "needs": list(needs), "pins": [],
                 "names": ["stress %s" % words]}
        home = os.path.join(a.test_copy, R.SEEDS, group["key"])
        shutil.rmtree(home, ignore_errors=True)
        t = time.time()
        try:
            R.make_seed(a.test_copy, group)
            said = "made"
        except SystemExit as e:
            words = str(e).strip().splitlines()
            said = "NOT MADE: " + " / ".join(w.strip() for w in words[-3:])[:400]
            bad.append((words, said))
        print("%2d/%d %s: %s (%d s)" % (n, len(todo), words, said, time.time() - t), flush=True)
        if not a.keep:
            shutil.rmtree(home, ignore_errors=True)
    print("%d of %d variants not made" % (len(bad), len(todo)))
    for words, said in bad:
        print("  %s: %s" % (words, said))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
