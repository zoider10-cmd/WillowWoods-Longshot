"""Real cases for check.ts, from seeds made by the frozen seed maker (ef7532a2) with --dry-run in a private game folder
under %TEMP%: each run's draw, shelf prices, fairy prices, Dungeon entrances and Boss shuffle (main's own results and
the settings it made them from), dungeon_owners' inputs and output, and the stamp. The RomFS is only read (the test
copy's seed-maker RomFS). The output is made from the game (hashes, areas, items): KEEP IT UNDER %TEMP%, never commit it.
    py -I streams/test/real_capture.py <archived tools/rando> <out.json under %TEMP%> [--romfs DIR] [--runs N] [--variants 64]
Each seed is one run of the seed maker in a process of its own (main() changes its tables: rando_seed.py's GOES note)."""
import json
import os
import random
import subprocess
import sys
import tempfile
import time

ROMFS = os.environ.get("WAY2_ROMFS")


def enc(n):
    return {"i": str(n)} if abs(n) > 2 ** 53 - 1 else n


def one(src, spec_path, out_path):
    """in the child: one main() with the wrappers"""
    spec = json.load(open(spec_path, encoding="utf-8"))
    sys.path.insert(0, src)
    import rando_seed as R
    rec = {"owners": [], "draw": None, "shop_calls": 0}
    real = {n: getattr(R, n) for n in ("seed_drawn", "dungeon_owners", "stamp_settings")}

    def seed_drawn(seed, k):
        if sys._getframe(1).f_code is R.main.__code__:
            rec["main"] = sys._getframe(1)   # (main's frame: its locals are read after it ends)
        rec["draw"] = real["seed_drawn"](seed, k)
        rec["seed_drawn"] = [enc(seed), k, enc(rec["draw"])]
        return rec["draw"]

    def dungeon_owners(rng, spots, gives, loose):
        got = real["dungeon_owners"](rng, spots, gives, loose)
        rec["owners"].append([rec["draw"], [[str(h), list(spots[h][:2])] for h in gives], [[str(h), i] for h, i in gives.items()],
                              sorted(loose), [[str(h), d] for h, d in got.items()]])
        return got

    def stamp_settings(line):   # (called on main's `rest` just after it is made: main's locals then)
        f = sys._getframe(1)
        if f.f_code.co_name == "main" and "stamp_at" not in rec:
            L = f.f_locals
            rec["stamp_at"] = {"a": {k: (v if not isinstance(v, (set, frozenset, tuple)) else list(v)) for k, v in vars(L["a"]).items()
                                     if isinstance(v, (bool, int, str, list, tuple, type(None)))},
                               "seed": enc(L["seed"]), "which": L["which"], "keys_mode": L["keys_mode"], "logic_now": L["logic_now"],
                               "rest": line}
        return real["stamp_settings"](line)

    R.seed_drawn, R.dungeon_owners, R.stamp_settings = seed_drawn, dungeon_owners, stamp_settings
    R.SEED_TRY = spec["try"]
    sys.argv = ["rando_seed.py", spec["romfs"], "--game", spec["game"], "--seed", str(spec["seed"]), "--dry-run"]
    exit_code = None
    import io
    import contextlib
    said = io.StringIO()
    try:
        with contextlib.redirect_stdout(said):
            R.main()
    except SystemExit as e:
        exit_code = str(e.code)
    L = dict(rec["main"].f_locals) if "main" in rec else {}
    a = L.get("a")
    res = {"spec": spec, "exit": exit_code, "draw": enc(rec["draw"]) if rec["draw"] is not None else None, "owners": rec["owners"]}
    if "seed_drawn" in rec:
        res["seed_drawn"] = rec["seed_drawn"]
    if L.get("shelf_prices"):
        res["shop_stream"] = [enc(L["draw"]), a.shops, L["placement"], int(bool(a.shop_shelves)), bool(L["shield_shelf"]),
                              list(L["shelf_prices"].values())]
    if L.get("fairy_cost"):
        res["fairies"] = [enc(L["draw"]), L["fairy_mode"], list(L["fairy_cost"].items())]
    if "fights" in L:
        res["doors"] = {"settings": {"draw": enc(L["draw"]), "placement": L["placement"], "entrances": a.entrances or 0,
                                     "entranceMix": bool(a.entrance_mix), "ageless": a.ageless or 0, "noLogic": bool(a.no_logic),
                                     "openForest": bool(a.open_forest), "dekuShut": bool(a.deku_shut), "wellShut": bool(a.well_shut),
                                     "bossShuffle": bool(a.boss_shuffle), "doorRules": bool(L["door_rules"]), "nocturneFree": bool(L["nocturne_free"]),
                                     "childTemples": sorted(R.child_temples()), "adultFinished": sorted(R.adult_finished())},
                        "behind": list(L["behind"].items()), "fights": list(L["fights"].items())}
    if "stamp_at" in rec and "stamp" in L:
        s = rec["stamp_at"]
        s["placement"], s["stamp"] = L["placement"], L["stamp"]
        res["stamp"] = s
    res["said_tail"] = said.getvalue().splitlines()[-3:]
    json.dump(res, open(out_path, "w", encoding="utf-8"))


VARIANTS = [   # (changes to the test copy's options: Everything with entrances mixed, boss shuffle, pots)
    {},
    {"rando_entrances_mix": 0},
    {"rando_entrances": 1, "rando_entrances_mix": 0},
    {"rando_entrances": 2, "rando_ageless_items": 1},
    {"rando_entrances": 3, "rando_ageless": 2, "rando_ageless_tunics": 1},
    {"rando_entrances": 3, "rando_entrances_mix": 1, "rando_ageless_items": 1, "rando_adult_doors": 3},
    {"rando_entrances": 3, "rando_entrances_mix": 1, "rando_ageless_items": 1, "rando_ageless_tunics": 1, "rando_adult_doors": 1},
    {"rando_entrances": 3, "rando_open_door": 0, "rando_boss_shuffle": 1},
    {"rando_entrances": 3, "rando_open_forest": 0, "rando_adult_doors": 2},
    {"rando_entrances": 3, "rando_no_logic": 1, "rando_entrances_mix": 1},
    {"rando_shops": 1, "rando_shop_shelves": 0, "rando_fairy_prices": 3},
    {"rando_shops": 2, "rando_sword_shield": 0, "rando_fairy_prices": 2},
    {"rando_shops": 0, "rando_fairy_prices": 2, "rando_maps": 2},
    {"rando_shops": 3, "rando_fairy_prices": 1, "rando_maps": 1, "rando_songs": 0},
    {"rando_open_door": 2, "rando_entrances": 3, "rando_boss_shuffle": 1},
]

# (for a source with PLACEMENT = 64: --variants 64. What main rewrites in the stamp's line at 64: Major items off, Chests
#  Overworld, the Gerudo's Card shuffled: MAJOR_ALWAYS_FROM, FIXED_SETTINGS_FROM)
VARIANTS_64 = [
    {"rando_major": 0},
    {"rando_major": 0, "rando_songs": 0},
    {"rando_major": 0, "rando_skulltulas": 2},
    {"rando_chests": 1},
    {"rando_gerudo_card": 1},
    {"rando_chests": 1, "rando_gerudo_card": 1, "rando_major": 0},
    {"rando_major": 0, "rando_no_logic": 1},
    {"rando_chests": 2, "rando_gerudo_card": 1},
    {},
]


def main():
    src, out = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
    if not out.lower().startswith(os.path.abspath(os.environ["TEMP"]).lower()):
        sys.exit("the output is made from the game: put it under %TEMP%")
    romfs = sys.argv[sys.argv.index("--romfs") + 1] if "--romfs" in sys.argv else ROMFS
    runs = int(sys.argv[sys.argv.index("--runs") + 1]) if "--runs" in sys.argv else 30
    variants = VARIANTS_64 if "--variants" in sys.argv and sys.argv[sys.argv.index("--variants") + 1] == "64" else VARIANTS
    base = {}
    if not romfs:
        raise SystemExit("Specify --romfs or WAY2_ROMFS")
    ini = os.path.join(os.path.dirname(os.path.abspath(romfs)), "hookshot_options.ini")
    for line in open(ini, encoding="utf-8-sig"):
        k, eq, v = (p.strip() for p in line.partition("="))
        if eq:
            base[k] = v
    G = random.Random("way2 streams real")
    work = tempfile.mkdtemp(prefix="way2-streams-real-")
    fx = {"python": sys.version.split()[0], "seed_drawn": [], "shop_stream": [], "fairies": [], "doors": [], "owners": [], "stamps": [], "runs": []}
    try:
        for n in range(runs):
            game = os.path.join(work, "game%d" % n)
            os.makedirs(game)
            ini = dict(base)
            ini.update({k: str(v) for k, v in variants[n % len(variants)].items()})
            ini["rando_on"] = "1"
            with open(os.path.join(game, "hookshot_options.ini"), "w", encoding="utf-8") as f:
                f.write("".join("%s=%s\n" % kv for kv in ini.items()))
            seed = G.randrange(1, 2 ** 31)
            spec = {"romfs": romfs, "game": game, "seed": seed, "try": G.choice([0, 0, 0, 1, 2, 4]), "variant": n % len(variants)}
            sp, op = os.path.join(work, "spec%d.json" % n), os.path.join(work, "out%d.json" % n)
            json.dump(spec, open(sp, "w", encoding="utf-8"))
            t = time.time()
            r = subprocess.run([sys.executable, "-I", "-X", "utf8", os.path.abspath(__file__), "--one", src, sp, op],
                               capture_output=True, text=True, encoding="utf-8", errors="replace")
            if r.returncode or not os.path.isfile(op):
                print("run %d failed: %s" % (n, r.stderr[-2000:]))
                continue
            res = json.load(open(op, encoding="utf-8"))
            for k in ("shop_stream", "fairies", "doors", "seed_drawn"):
                if k in res:
                    fx[k].append(res[k])
            fx["owners"] += res["owners"]
            if "stamp" in res:
                fx["stamps"].append(res["stamp"])
            fx["runs"].append({"variant": spec["variant"], "seed": seed, "try": spec["try"], "exit": (res["exit"] or "")[:200],
                               "said": res["said_tail"], "s": round(time.time() - t, 1)})
            print("run %d (variant %d, seed %d, try %d): %.0f s, exit %s, %s" % (n, spec["variant"], seed, spec["try"], time.time() - t,
                  (res["exit"] or "0")[:80], ", ".join(k for k in ("shop_stream", "fairies", "doors", "stamp") if k in res) +
                  (", owners" if res["owners"] else "")), flush=True)
    finally:
        import shutil
        shutil.rmtree(work, ignore_errors=True)
    json.dump(fx, open(out, "w", encoding="utf-8"))
    print("wrote", out, {k: len(v) for k, v in fx.items() if isinstance(v, list)})


if __name__ == "__main__":
    if sys.argv[1] == "--one":
        one(*sys.argv[2:5])
    else:
        main()
