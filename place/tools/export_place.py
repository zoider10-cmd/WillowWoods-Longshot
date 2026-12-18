"""Export one seed's place() from the Python seed maker, for the TypeScript port's check (place/test/place_diff.ts).

Like logic/tools/export_rules.py (whose private copy, hooks and records it reuses): the frozen seed maker (tools/rando at
Hookshot ef7532a2) is copied into a private folder under %TEMP% with PLACEMENT 64, main() runs with --dry-run on a
private game folder, and the rule making is recorded at its hooks. Then place() is wrapped: its full arguments, the
module state it reads (PROGRESSION, MASTER_SHUFFLED, KING_ZORA, the test pins), the generator's state before, and what
it returns (gives in order, stays, spheres) or the error it raises, with the generator's state after. main() is stopped
there: nothing of the game is written. Written to --out (export_rules' fields, plus):

  lesson       what the lessons' limits read from the game's flag list: the names it has the flags of (lesson_flag)
  placeIn      place()'s arguments and the state it reads; the generator's state ([625 words]) before
  placeOut     gives, stays, spheres, the state after, Python's time; or error

--try k: the seed number's arrangement k (SEED_TRY, seed_drawn). --pins file: a test pins file put beside the copy.
All of it holds the game's ids and the player's game's facts: keep it under %TEMP%, never commit it.

  python -I export_place.py --rando <frozen tools/rando> --romfs <romfs> --ini <options.ini> --seed N --out f.json
                            [--try k] [--pins test_pins.txt] [--consts consts.json]
"""
import argparse
import json
import os
import shutil
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
LOGIC_TOOLS = os.path.join(os.path.dirname(os.path.dirname(HERE)), "logic", "tools")
sys.path.insert(0, LOGIC_TOOLS)
import pyjson  # noqa: E402
import export_rules as X  # noqa: E402


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--ini", required=True)
    p.add_argument("--seed", type=int, required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--label", default="")
    p.add_argument("--try", dest="try_", type=int, default=0)
    p.add_argument("--pins")
    p.add_argument("--consts")
    a = p.parse_args()
    work, src = X.private_copy(os.path.abspath(a.rando), 64)
    if a.pins:
        shutil.copy2(a.pins, os.path.join(src, "test_pins.txt"))
    game = os.path.join(work, "game")
    os.makedirs(game)
    shutil.copy2(a.ini, os.path.join(game, "hookshot_options.ini"))
    try:
        sys.path.insert(0, src)
        import rando_seed as R   # noqa: E402
        E = lambda v: pyjson.enc(v, R.Either)
        if a.consts:
            consts = {}
            for k, v in sorted(vars(R).items()):
                if k[:1].isupper() or k.startswith("_") and k[1:2].isupper():
                    ok, val = pyjson.try_enc(v, R.Either)
                    if ok:
                        consts[k] = val
            with open(a.consts, "w", encoding="utf-8") as f:
                json.dump(consts, f, separators=(",", ":"))
        R.SEED_TRY = a.try_
        rec = {"label": a.label, "seed": a.seed, "try": a.try_, "placement": 64, "points": {}, "streams": {
            "shopPrices": [], "fairyPrices": None, "entrances": [], "fights": None}}

        def hook(name, where):
            if name == "chests":
                rec["inputs"] = {k: E(where[k]) for k in X.INPUTS if k in where}
                rec["inputs"]["settings"] = E(dict(vars(where["a"])))
                rec["inputs"]["soil"] = E(sorted(h for h, x in where["about"].items() if x.get("soil")))
                rec["inputs"]["potTable"] = E(sorted(where["pot_table"]))
                rec["inputs"]["progression"] = E(R.PROGRESSION)
                return
            if name == "user":
                rec["user"] = E(where["user_found"] or {})
            got = {"needs": E(where["needs"]), "progression": E(R.PROGRESSION)}
            if name == "first":
                got["doorNeeds"] = E(where["door_needs"])
            if name == "over":
                got["ruleAs"] = E(R.RULE_AS)
            if name == "keys":   # (place_in's own reads: the lessons' flags, and for the diagnosis holds and lesson_only)
                names = sorted({R.lesson_flag(i) for i in R.LESSON_ITEMS + tuple(R.LESSON_NAMED) + R.LESSON_FAMILIES})
                fl = where.get("flagged")
                rec["lesson"] = {"read": fl is not None, "flagged": [n for n in names if fl(n)] if fl else []}
                got["holds"] = E(where["holds"])
                got["lessonOnly"] = E(where["lesson_only"])
                got["spots"] = E(where["spots"])
            rec["points"][name] = got
        R._HOOK = hook

        inner = [0]   # (shared: a stream inside another, fairy_prices drawing with shop_price, is the outer one's)

        def wrap(name, key, many):
            real = getattr(R, name)

            def call(*args, **kwargs):
                inner[0] += 1
                try:
                    out = real(*args, **kwargs)
                finally:
                    inner[0] -= 1
                if inner[0]:
                    return out
                if many:
                    rec["streams"][key].append(E(out))
                else:
                    rec["streams"][key] = E(out)
                return out
            setattr(R, name, call)
        wrap("shop_price", "shopPrices", True)
        wrap("fairy_prices", "fairyPrices", False)
        wrap("entrance_shuffle", "entrances", True)
        wrap("entrance_mixed", "entrances", True)
        wrap("boss_shuffle", "fights", False)

        real_place = R.place
        state = lambda rng: [int(x) for x in rng.getstate()[1]]

        def place(rng, spots, which, keys_mode, needs=None, bound=None, only=None, apart=(), holds=None, counted=False,
                  fixed_more=(), loose=frozenset(), even=frozenset(), only_misses=False):
            rec["final"] = {"needs": E(needs or {}), "progression": E(R.PROGRESSION), "kingZora": E(R.KING_ZORA[0]),
                            "counted": bool(counted), "keptTokens": E(list(fixed_more or [])), "logic": needs is not None}
            rec["placeIn"] = {
                "spots": E(spots), "which": which, "keysMode": keys_mode, "logic": needs is not None,
                "bound": E(bound), "only": E(only), "apart": E(apart), "holds": E(holds), "counted": bool(counted),
                "fixedMore": E(list(fixed_more or [])), "loose": E(loose), "even": E(even), "onlyMisses": bool(only_misses),
                "progression": E(R.PROGRESSION), "masterShuffled": bool(R.MASTER_SHUFFLED), "pins": [list(x) for x in R.read_pins()],
                "state": state(rng)}
            t0 = time.perf_counter()
            try:
                gives, stays, spheres = real_place(rng, spots, which, keys_mode, needs, bound, only, apart, holds, counted,
                                                   fixed_more, loose, even, only_misses)
            except ValueError as e:
                rec["placeOut"] = {"error": str(e), "state": state(rng), "ms": (time.perf_counter() - t0) * 1000}
                raise X.Stop()
            rec["placeOut"] = {"gives": E(gives), "stays": E(dict(stays)), "spheres": spheres, "state": state(rng),
                               "ms": (time.perf_counter() - t0) * 1000}
            raise X.Stop()
        R.place = place
        sys.argv = ["rando_seed.py", os.path.abspath(a.romfs), "--game", game, "--seed", str(a.seed), "--dry-run"]
        try:
            R.main()
        except X.Stop:
            pass
        except SystemExit as e:
            raise SystemExit("export: the seed maker stopped before place(): %s" % e.code)
        if "placeOut" not in rec:
            raise SystemExit("export: main() ended without calling place()")
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(rec, f, separators=(",", ":"))
        out = rec["placeOut"]
        print("export: seed %d try %d %s: %s, %.0f ms" % (
            a.seed, a.try_, a.label, ("error: " + out["error"]) if "error" in out else "%d given" % len(out["gives"]["m"]), out["ms"]))
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
