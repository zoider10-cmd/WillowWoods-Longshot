"""Export one seed's after-place() decisions from the Python seed maker, for the TypeScript port's check (hints/test/).

The frozen seed maker (tools/rando at Hookshot ef7532a2) is copied into a private folder under %TEMP%, its PLACEMENT set
(64 by default) and three recording calls put before lines of main() (HOOKS: each reads main's locals, changes nothing).
main() runs with --dry-run on a private game folder (its hookshot_options.ini alone): it makes no file, and returns
after the spoiler's lines. Recorded, to --out:

  after    main's state as place() returned it: the inputs of the after-place step (the magic swap, the dungeon items'
           owners, the key tags taken off, the joined spots split into drops) and of everything after
  hints    the same state where the Gossip Stones' block begins: what the after-place step (and the chests' bombs) made
  held     choose_hints' arguments as main gave them (held, gating, labels, progressive) and what it returned
  where    what check_pos reads for each check (the gifts' keys and places, the shelves' places, the parts of each area)
  end      at the dry run's return: the spoiler's lines of the spheres, and the Tracker's rule of every check (tneeds,
           made by running the source's own lines, and the rules check_lines is given for each kind of check)
and, with --consts, the module's constants (once per source).

All of it holds the game's ids and the player's game's facts: keep it under %TEMP%, never commit it.

  python -I export_hints.py --rando <frozen tools/rando> --romfs <romfs> --ini <options.ini> --seed N --out f.json
                            [--placement 64] [--consts consts.json]
"""
import argparse
import json
import os
import shutil
import sys
import tempfile
import textwrap

HERE = os.path.dirname(os.path.abspath(__file__))
LOGIC_TOOLS = os.path.join(os.path.dirname(os.path.dirname(HERE)), "logic", "tools")
sys.path.insert(0, LOGIC_TOOLS)
import pyjson  # noqa: E402

HOOKS = [
    ("after", "    unknown = sorted({s[0] for h, s in spots.items() if s[0] not in RULES and h not in gifts"),
    ("hints", "    # ---- Hints from the Gossip Stones (rando_hints): every stone's line"),
    ("end", "    if a.dry_run:\n        print(\"\\n\".join(spoiler[:50]))"),
]
TNEEDS_FROM = "    moved_boss = {d for d in set(owners.values())"
TNEEDS_TO = "    tneeds = {h: tracked(h, tracked_soil(h, n), ending_of.get(h)) for h, n in needs.items()}"


class Stop(Exception):
    pass


def private_copy(rando, placement):
    work = tempfile.mkdtemp(prefix="way2-hints-src-")
    dst = os.path.join(work, "rando")
    shutil.copytree(rando, dst, ignore=shutil.ignore_patterns("__pycache__", "test_pins.txt", "test_placement.txt"))
    path = os.path.join(dst, "rando_seed.py")
    with open(path, encoding="utf-8") as f:
        text = f.read()
    lines = text.split("\n")
    lines = [("PLACEMENT = %d  # (set by hints/tools/export_hints.py)" % placement) if l.startswith("PLACEMENT = ") else l
             for l in lines]
    text = "\n".join(lines)
    for name, anchor in HOOKS:
        if text.count(anchor) != 1:
            raise SystemExit("export: the hook %s's line is not once in the source" % name)
        text = text.replace(anchor, "    _HOOK(%r, locals())\n" % name + anchor)
    start, end = text.index(TNEEDS_FROM), text.index(TNEEDS_TO) + len(TNEEDS_TO)
    tneeds_src = textwrap.dedent(text[start:end])
    text += "\n_HOOK = lambda name, where: None\n"
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return work, dst, tneeds_src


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
    work, src, tneeds_src = private_copy(os.path.abspath(a.rando), a.placement)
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
                if k[:1].isupper():
                    ok, val = pyjson.try_enc(v, R.Either)
                    if ok:
                        consts[k] = val
            with open(a.consts, "w", encoding="utf-8") as f:
                json.dump(consts, f, separators=(",", ":"))
        rec = {"label": a.label, "seed": a.seed, "placement": a.placement}

        def state(w):
            """the after-place values main holds (those there yet)"""
            out = {}
            for k in ("gives", "spots", "skull_drops", "heart_drops", "pot_drops"):
                if k in w:
                    out[k] = E(w[k])
            out["owners"] = E(w["owners"]) if "owners" in w else None
            return out

        def hook(name, w):
            s = w["a"]
            if name == "after":
                if R.read_pins():
                    raise SystemExit("export: test pins in the source folder")
                tbox = [c.hash for _rel, (_d, found) in w["files"].items() for c in found if (c.gyaml or "").startswith("Obj_TBox_")]
                rec["after"] = {
                    "settings": {k: E(getattr(s, k)) for k in ("magic", "ap_placements", "event_chests", "hints", "progressive",
                                                               "start", "skulltulas", "heart_pieces", "maps", "boss_keys", "keys")},
                    "which": w["which"], "keys_mode": w["keys_mode"], "logic": bool(w["logic"]), "draw": E(w["draw"]),
                    "spots": E(w["spots"]), "gives": E(w["gives"]), "spheres": E(w["spheres"]), "needs": E(w["needs"]),
                    "shelves": E(list(w["shelves"])), "gifts": E([[h, g.key, g.area] for h, g in w["gifts"].items()]),
                    "lessonOnly": E(sorted(w["lesson_only"])), "joined": E([[h, sp[4]] for h, sp in w["joined"].items()]),
                    "holds": E(w["holds"]), "progression": E(R.PROGRESSION), "loose": E(w["loose"]),
                    "bossTags": E(list(w["boss_tags"])), "smallTags": E(list(w["small_tags"])),
                    "skulls": E({h: v[:2] for h, v in w["skulls"].items()}), "able": E(w["able"]),
                    "pieces": E({h: v[:2] for h, v in w["pieces"].items()}), "pots": E({h: v[:2] for h, v in w["pots"].items()}),
                    "bosses": E(w["bosses"]), "suns": E(sorted(w["suns"])), "rutos": E(sorted(w["rutos"])),
                    "tbox": E(tbox), "skullDrops": E(w["skull_drops"]), "heartDrops": E(w["heart_drops"]), "potDrops": E(w["pot_drops"]),
                }
            elif name == "hints":
                rec["hints"] = state(w)
                gp = w["gift_place"]
                where = {"giftPlace": {}, "shelfPlace": [], "subAreas": {}}
                for h, g in w["gifts"].items():
                    where["giftPlace"][g.key] = E(gp(g.key, ("", ()))[1])
                for h, (shop, _, _) in w["shelves"].items():
                    where["shelfPlace"].append([E(h), E(shop.place)])
                # (an area's parts: a set in Python; check_pos takes the first of a name, hint_part sorts. Listed as Python walks it)
                where["subAreas"] = {k: E(list(v)) for k, v in w["sub_areas"].items()}
                rec["where"] = where
            elif name == "end":
                ns = dict(vars(R))
                ns.update(w)
                exec(tneeds_src, ns)
                tneeds, needs = ns["tneeds"], w["needs"]
                gives, gifts, spots = w["gives"], w["gifts"], w["spots"]
                took = list(w["able"]) if s.skulltulas else []
                tracked, tracked_soil, fit_rule = ns["tracked"], ns["tracked_soil"], R.fit_rule
                skull_asks, heart_asks, bosses = w["skull_asks"], w["heart_asks"], w["bosses"]
                asks = {"skull": {}, "heart": {}}
                rows = {"chest": [], "skull": [], "pot": [], "piece": [], "gift": [], "shelf": []}
                for h in gives:
                    if h not in gifts and R.check_listed(h, w["placement"]):
                        rows["chest"].append([h, tneeds[h]])
                for h in took:
                    if not tneeds.get(h):
                        asks["skull"][h] = skull_asks(h)
                    rows["skull"].append([h, tneeds.get(h) or fit_rule(tracked_soil(h, skull_asks(h)))])
                for h in w["pots"]:
                    if not tneeds.get(h):
                        asks["heart"][h] = heart_asks(h)
                    rows["pot"].append([h, tneeds.get(h) or heart_asks(h)])
                for h in w["pieces"]:
                    if not needs.get(h):
                        asks["heart"][h] = heart_asks(h)
                    rows["piece"].append([h, tracked(h, needs.get(h) or heart_asks(h), bosses.get(h))])
                for h, g in gifts.items():
                    if h in gives and g.key in R.GIFT_PLACES:
                        rows["gift"].append([h, tneeds[h]])
                for h in w["shelves"]:
                    if h in gives:
                        rows["shelf"].append([h, needs[h]])
                spoiler = w["spoiler"]
                rec["end"] = {
                    "spoilerSpheres": spoiler[:2 + len(w["spheres"])] if w["logic"] and w["spheres"] is not None else None,
                    "tneeds": E(tneeds), "rows": E(rows), "asks": E(asks), "bossRoom": E(w["boss_room"]),
                    "about": E(sorted(h for h, x in w["about"].items() if x.get("soil"))),
                    "state": state(w), "starts": E(sorted(R.start_held(s.start))),
                    "magicChest": E(w["magic_chest"]),
                }
                raise Stop()
        R._HOOK = hook

        real_choose = R.choose_hints

        def choose(rng, held, gating, labels, *args, **kwargs):
            state0 = rng.getstate()
            out = real_choose(rng, held, gating, labels, *args, **kwargs)
            rec["held"] = {"held": E(held), "gating": E(gating), "labels": E(list(labels)), "progressive": E(kwargs.get("progressive")),
                           "args": E(list(args)), "hints": E(out), "stateSame": state0 == R.random.Random(R.HINT_RANDOM % R_draw[0]).getstate()}
            return out
        R.choose_hints = choose
        R_draw = [None]
        real_owners = R.dungeon_owners

        def owners(rng, *args):
            out = real_owners(rng, *args)
            rec["ownersCalled"] = True
            return out
        R.dungeon_owners = owners

        def note_draw(name, w):
            if name == "after":
                R_draw[0] = w["draw"]
            hook(name, w)
        R._HOOK = note_draw
        sys.argv = ["rando_seed.py", os.path.abspath(a.romfs), "--game", game, "--seed", str(a.seed), "--dry-run"]
        try:
            R.main()
        except Stop:
            pass
        except SystemExit as e:
            raise SystemExit("export: the seed maker stopped: %s" % e.code)
        if "end" not in rec:
            raise SystemExit("export: main() ended before the dry run's end")
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(rec, f, separators=(",", ":"))
        print("export: seed %d %s: %d hints, %d spheres" % (
            a.seed, a.label, len(rec.get("held", {}).get("hints", [])), len(rec["after"]["spheres"] or [])))
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
