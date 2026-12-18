"""Export one seed's sweep from the Python seed maker, for the TypeScript port's differential check (logic/test/diff.ts).

Runs the frozen seed maker's main() (tools/rando/rando_seed.py) with --dry-run on a private game folder (only its
hookshot_options.ini; nothing of the game is written), and records what place() hands the logic:
  - every rule (need) a check asks for, once each (interned), as words: a plain rule is one way, an Either its ways;
  - every collect() call place() makes (the accept sweep is the last one) with its output, and a per-round trace made
    by the same steps with the seed maker's own met/counted_as/token_marks, checked against collect()'s own spheres;
  - a sample of the reach() calls of the fill, with their outputs;
  - the globals the sweep reads: PROGRESSION, TOKEN, TOKEN_COUNTS, COUNTS_AS, the Ruto bottle and KING_ZORA.
Then main() is stopped right after place() returns (no files are built).

The output holds game ids (placement hashes) and item names read from the player's game: keep it under %TEMP%, never
commit it. Usage:

  python -I export_sweep.py --rando <frozen tools/rando> --romfs <romfs> --ini <hookshot_options.ini> --seed N --out f.json
"""
import argparse
import json
import os
import shutil
import sys
import tempfile
import time


class Stop(Exception):
    """place() has returned: the rest of main() (the files) is not needed"""


REACH_SAMPLE = 40   # (the first reach() calls recorded, and then every REACH_EVERY-th up to twice as many)
REACH_EVERY = 37
COLLECT_KEEP = 8    # (collect() calls kept; the last, the accepted one, always)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--ini", required=True)
    p.add_argument("--seed", type=int, required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--label", default="")
    a = p.parse_args()

    sys.path.insert(0, os.path.abspath(a.rando))
    import rando_seed as R   # noqa: E402

    needs_index, needs_list = {}, []

    def need_id(need):
        key = (type(need).__name__, need)
        k = needs_index.get(key)
        if k is None:
            k = needs_index[key] = len(needs_list)
            if isinstance(need, R.Either):
                needs_list.append({"any": [sorted(w) for w in need]})
            elif isinstance(need, frozenset):
                needs_list.append({"all": sorted(need)})
            else:
                raise TypeError("a rule of a kind the export does not know: %r" % (need,))
        return k

    def enc_placed(placed):
        return [[need_id(n), i] for n, i in placed]

    def snapshot():
        kz = R.KING_ZORA[0]
        return {"progression": sorted(R.PROGRESSION), "token": R.TOKEN, "tokenCounts": list(R.TOKEN_COUNTS),
                "tokenWord": R.TOKEN_WORD, "countsAs": dict(sorted(R.COUNTS_AS.items())), "ruto": R.RUTO,
                "bottle": "Item_Bottle", "kingZora": None if kz is None else need_id(kz)}

    def trace(placed):
        """collect()'s steps, with the seed maker's own pieces, round by round: (spheres, rounds, reachable)"""
        have, spheres, rounds, opened = set(), [], [], [False] * len(placed)
        while True:
            seen = R.counted_as(have)
            now = [k for k, (need, _) in enumerate(placed) if not opened[k] and R.met(need, seen)]
            new = sorted({item for need, item in placed if item in R.PROGRESSION and item not in have and R.met(need, seen)})
            marks = R.token_marks(sum(1 for need, item in placed if item == R.TOKEN and R.met(need, seen))) - have
            for k in now:
                opened[k] = True
            if not new and not marks:
                return spheres, rounds, [k for k in range(len(placed)) if opened[k]], have
            rounds.append({"new": new, "marks": sorted(marks), "opened": now})
            have.update(new)
            have.update(marks)
            if new:
                spheres.append(new)

    rec = {"collects": [], "reaches": [], "reachCalls": 0}
    real_collect, real_reach, real_place = R.collect, R.reach, R.place
    inside = [False]

    def collect(placed):
        t = time.perf_counter()
        out = real_collect(placed)
        took = time.perf_counter() - t
        if inside[0]:
            placed = list(placed)
            spheres, rounds, reachable, final = trace(placed)
            if spheres != out:
                raise SystemExit("export: the trace's spheres are not collect()'s: the export is wrong")
            rec["collects"].append({"placed": enc_placed(placed), "spheres": out, "rounds": rounds,
                                    "reachable": reachable, "finalHave": sorted(final), "state": snapshot(),
                                    "pyMs": took * 1000})
            del rec["collects"][:-COLLECT_KEEP]
        return out

    def reach(have, placed):
        t = time.perf_counter()
        have = list(have)
        out = real_reach(have, placed)
        took = time.perf_counter() - t
        if inside[0]:
            n = rec["reachCalls"] = rec["reachCalls"] + 1
            if n <= REACH_SAMPLE or (n % REACH_EVERY == 0 and len(rec["reaches"]) < 2 * REACH_SAMPLE):
                rec["reaches"].append({"have": have, "placed": enc_placed(placed), "out": sorted(out),
                                       "state": snapshot(), "pyMs": took * 1000})
        return out

    def place(rng, spots, which, keys_mode, needs=None, *args, **kwargs):
        inside[0] = True
        t = time.perf_counter()
        try:
            got = real_place(rng, spots, which, keys_mode, needs, *args, **kwargs)
        finally:
            inside[0] = False
        rec["placeMs"] = (time.perf_counter() - t) * 1000
        rec["needsGiven"] = needs is not None
        rec["spots"] = len(spots)
        if needs is not None:   # (every check's rule, by its id as text: 64-bit ids do not fit a JS number)
            name = lambda h: "%016x" % h if isinstance(h, int) else repr(h)
            rec["checkNeeds"] = {name(h): need_id(n) for h, n in needs.items() if n is not None}
            # (every check reachable with what the accepted sweep ends with: the Checks page's "in logic" at the end)
            if rec["collects"]:
                seen = R.counted_as(set(rec["collects"][-1]["finalHave"]))
                rec["reachableChecks"] = sorted(name(h) for h, n in needs.items() if n is not None and R.met(n, seen))
                # (and the round of the accepted sweep each check is first in logic at: 0 with nothing, k after the
                #  k-th round's items and token words; the Checks page's "in logic" as a seed is played in order)
                have, first, ruled = set(), {}, [(name(h), n) for h, n in needs.items() if n is not None]
                for k, rnd in enumerate([None] + rec["collects"][-1]["rounds"]):
                    if rnd:
                        have.update(rnd["new"])
                        have.update(rnd["marks"])
                    seen = R.counted_as(have)
                    for h, n in ruled:
                        if h not in first and R.met(n, seen):
                            first[h] = k
                rec["checkRound"] = dict(sorted(first.items()))
        raise Stop()

    R.collect, R.reach, R.place = collect, reach, place

    game = tempfile.mkdtemp(prefix="way2-logic-game-")
    try:
        shutil.copy2(a.ini, os.path.join(game, "hookshot_options.ini"))
        sys.argv = ["rando_seed.py", os.path.abspath(a.romfs), "--game", game, "--seed", str(a.seed), "--dry-run"]
        stopped = False
        t0 = time.perf_counter()
        try:
            R.main()
        except Stop:
            stopped = True
        except SystemExit as e:
            raise SystemExit("export: the seed maker stopped before place(): %s" % e.code)
        if not stopped:
            raise SystemExit("export: main() ended without calling place()")
        rec["beforePlaceMs"] = (time.perf_counter() - t0) * 1000 - rec["placeMs"]
    finally:
        shutil.rmtree(game, ignore_errors=True)
    if not rec["collects"]:
        raise SystemExit("export: place() made no collect() call (no logic: rando_no_logic, or Major items off?)")
    rec["collects"][-1]["accepted"] = True
    out = {"label": a.label, "seed": a.seed, "placement": R.PLACEMENT, "needs": needs_list, **rec}
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))
    last = rec["collects"][-1]
    print("export: seed %d %s: %d rules, %d checks, %d spheres, %d reachable, %d reach calls (%d kept), place %.0f ms"
          % (a.seed, a.label, len(needs_list), len(last["placed"]), len(last["spheres"]), len(last["reachable"]),
             rec["reachCalls"], len(rec["reaches"]), rec["placeMs"]))


if __name__ == "__main__":
    main()
