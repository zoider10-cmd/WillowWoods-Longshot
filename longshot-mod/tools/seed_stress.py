"""Seeds made with one setting changed at a time, to find a setting that stops the seed maker (2026-12-09, the owner:
"look for more bugs ... scenarios that players could run into"). No game: the test profile's settings are the base, each
variant is made the way the scenario runner makes a scenario's seed (scenario_run.make_seed: in <test copy>/scenario-seeds,
never the test profile or the owner's), and a variant that is not made is listed with the seed maker's last words.

  py -I tools/seed_stress.py [--test-copy F:/Games/longshot-ww-test] [--only rando_x=1 ...] [--keep]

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
    a = p.parse_args()
    with open(os.path.join(a.test_copy, "profile", R.SEED_INI), encoding="utf-8-sig", errors="replace") as f:
        base = dict(line.strip().split("=", 1) for line in f if "=" in line)
    todo = [tuple(x.split("=", 1)) for x in a.only] or variants(base)
    bad = []
    for n, (key, value) in enumerate(todo, 1):
        # (the key: hex, as the runner's own, the seed's number is taken from it)
        group = {"key": hashlib.sha256(("stress %s=%s" % (key, value)).encode()).hexdigest()[:12], "needs": [(key, value)], "pins": [],
                 "names": ["stress %s=%s" % (key, value)]}
        home = os.path.join(a.test_copy, R.SEEDS, group["key"])
        shutil.rmtree(home, ignore_errors=True)
        t = time.time()
        try:
            R.make_seed(a.test_copy, group)
            said = "made"
        except SystemExit as e:
            words = str(e).strip().splitlines()
            said = "NOT MADE: " + " / ".join(w.strip() for w in words[-3:])[:400]
            bad.append((key, value, said))
        print("%2d/%d %s=%s (base %s): %s (%d s)" % (n, len(todo), key, value, base.get(key), said, time.time() - t), flush=True)
        if not a.keep:
            shutil.rmtree(home, ignore_errors=True)
    print("%d of %d variants not made" % (len(bad), len(todo)))
    for key, value, said in bad:
        print("  %s=%s: %s" % (key, value, said))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
