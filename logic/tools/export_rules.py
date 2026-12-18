"""Export one seed's rule making from the Python seed maker, for the TypeScript port's check (logic/test/rules_diff.ts).

The frozen seed maker (tools/rando at Hookshot ef7532a2) is copied into a private folder under %TEMP%, its PLACEMENT set
(--placement, 64 by default) and a recording call put before a few lines of main() (HOOKS: each reads main's locals,
changes nothing). main() then runs with --dry-run on a private game folder (its hookshot_options.ini alone) and stops
when place() is called (no files are built). Written to --out:

  inputs       what the rule making reads that is not a rule: the settings, the chests (spots), the Gold Skulltulas,
               pieces, pots, bosses and the map files each check is in (maps), the actors of each map file (placed)
               ... (main's locals just before the gifts are added)
  streams      what the random streams gave: the shelves' prices, the fairies' prices, Dungeon entrances (behind),
               Boss shuffle (fights); another branch ports those
  user         the check rules found for the seed's checks (user_found; the names that find them are not rules)
  points       every check's rule at each hook (HOOKS), to say where a difference begins
  final        place()'s needs, the gating items (PROGRESSION), KING_ZORA, the counted tokens
and, with --consts, the module's constants (once per source).

All of it holds the game's ids and the player's game's facts: keep it under %TEMP%, never commit it.

  python -I export_rules.py --rando <frozen tools/rando> --romfs <romfs> --ini <options.ini> --seed N --out f.json
                            [--placement 64] [--consts consts.json]
"""
import argparse
import copy
import json
import os
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pyjson  # noqa: E402

# (name, the line of main() the call goes before: unique in the frozen source)
HOOKS = [
    ("chests", "    # ---- Quest rewards: the gifts that take part, as spots among the chests' ----"),
    ("first", "    # (each overworld check by its own rule, placement 23: its table ways"),
    ("over", "    def list_names(ties=None):"),
    ("user", "    user_rule = lambda h, need: user_need(need, user_found[h]"),
    ("users", "    door = (lambda need, h, area: gate(each(door_need"),
    ("joined", "    if a.master_sword:   # (the pedestal"),
    ("doors", "    # (Boss shuffle: what stands for a boss beaten asks"),
    ("bosses", "    # (the tokens are placed by the logic when a rule counts them"),
    ("late", "    # (the spots' items as placed: starting items' junk"),
    ("keys", "    triforce_was = {}"),
]
INPUTS = ["spots", "maps", "skulls", "pieces", "bosses", "boss_seen", "suns", "rutos", "pots", "placed", "every_skull",
          "which", "keys_mode", "placement", "draw", "logic_now", "shield_shelf"]


class Stop(Exception):
    pass


def private_copy(rando, placement):
    """the frozen tools/rando copied, PLACEMENT set and the hooks put in: the folder"""
    work = tempfile.mkdtemp(prefix="way2-rules-src-")
    dst = os.path.join(work, "rando")
    shutil.copytree(rando, dst, ignore=shutil.ignore_patterns("__pycache__", "test_pins.txt", "test_placement.txt"))
    path = os.path.join(dst, "rando_seed.py")
    with open(path, encoding="utf-8") as f:
        lines = f.read().split("\n")
    out = []
    for line in lines:
        if line.startswith("PLACEMENT = "):
            line = "PLACEMENT = %d  # (set by logic/tools/export_rules.py)" % placement
        for name, anchor in HOOKS:
            if line.startswith(anchor):
                out.append("    _HOOK(%r, locals())" % name)
        out.append(line)
    text = "\n".join(out) + "\n_HOOK = lambda name, where: None\n"
    for name, anchor in HOOKS:
        if text.count("_HOOK(%r," % name) != 1:
            raise SystemExit("export: the hook %s's line is not once in the source" % name)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return work, dst


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--ini", required=True)
    p.add_argument("--seed", type=int, required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--label", default="")
    p.add_argument("--placement", type=int, default=64)
    p.add_argument("--consts")
    a = p.parse_args()
    work, src = private_copy(os.path.abspath(a.rando), a.placement)
    game = os.path.join(work, "game")
    os.makedirs(game)
    shutil.copy2(a.ini, os.path.join(game, "hookshot_options.ini"))
    try:
        sys.path.insert(0, src)
        import rando_seed as R   # noqa: E402
        E = lambda v: pyjson.enc(v, R.Either)
        if a.consts:   # (the module's constants as imported: before main() changes any)
            consts = {}
            for k, v in sorted(vars(R).items()):
                if k[:1].isupper() or k.startswith("_") and k[1:2].isupper():
                    ok, val = pyjson.try_enc(v, R.Either)
                    if ok:
                        consts[k] = val
            with open(a.consts, "w", encoding="utf-8") as f:
                json.dump(consts, f, separators=(",", ":"))
        rec = {"label": a.label, "seed": a.seed, "placement": a.placement, "points": {}, "streams": {
            "shopPrices": [], "fairyPrices": None, "entrances": [], "fights": None}}

        def hook(name, where):
            if name == "chests":
                rec["inputs"] = {k: E(where[k]) for k in INPUTS if k in where}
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
            if name == "keys":   # (the Tracker's fallbacks, final by now: called at place(), after the needs are taken)
                asks.update(where)
            rec["points"][name] = got
        R._HOOK = hook

        inner = [0]
        asks = {}

        def wrap(name, key, many):
            real = getattr(R, name)

            def call(*args, **kwargs):
                inner[0] += 1
                try:
                    out = real(*args, **kwargs)
                finally:
                    inner[0] -= 1
                if inner[0]:   # (a stream inside another: fairy_prices draws with shop_price)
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

        def place(rng, spots, which, keys_mode, needs=None, *args, **kwargs):
            rec["final"] = {"needs": E(needs or {}), "progression": E(R.PROGRESSION), "kingZora": E(R.KING_ZORA[0]),
                            "counted": bool(kwargs.get("counted")), "keptTokens": E(list(kwargs.get("fixed_more") or [])),
                            "logic": needs is not None}
            if asks:   # (every Gold Skulltula by skull_asks, every lying check by heart_asks: Python's Tracker's)
                rec["final"]["skullAsks"] = E({h: asks["skull_asks"](h) for h in asks["skulls"]})
                rec["final"]["heartAsks"] = E({h: asks["heart_asks"](h) for h in list(asks["pieces"]) + list(asks["pots"])
                                               + list(asks["boss_seen"])})
            raise Stop()
        R.place = place
        sys.argv = ["rando_seed.py", os.path.abspath(a.romfs), "--game", game, "--seed", str(a.seed), "--dry-run"]
        try:
            R.main()
        except Stop:
            pass
        except SystemExit as e:
            raise SystemExit("export: the seed maker stopped before place(): %s" % e.code)
        if "final" not in rec:
            raise SystemExit("export: main() ended without calling place()")
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(rec, f, separators=(",", ":"))
        print("export: seed %d %s: %d checks with a rule at place(), %d points" % (
            a.seed, a.label, len(rec["final"]["needs"]["m"]), len(rec["points"])))
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
