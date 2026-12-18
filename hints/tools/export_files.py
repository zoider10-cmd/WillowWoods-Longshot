"""Export one seed's small text files from the Python seed maker, with what main() made them from, for the TypeScript
port's check (hints/test/files_check.ts).

The frozen seed maker (tools/rando at Hookshot ef7532a2) is copied into a private folder under %TEMP%, its PLACEMENT set
(64 by default) and one recording call put before main()'s last step (finish_seed: every file is written by then).
main() runs WITHOUT --dry-run on a private game folder under %TEMP% (its hookshot_options.ini alone), so it writes the
whole seed there; only the small text files are read back. Recorded, to --out:

  inputs   main's values the text files are made from (place()'s output and what came after it, the game's facts:
           places, names, map files), and the settings as the stamp read them (stamp_settings' moment, line 13809)
  files    the text files as written, byte for byte (latin-1 text of the raw bytes: CRLF kept)
and, with --consts, the module's constants.

The private copy, the game folder and the seed written in it are deleted at the end. All of the output holds the game's
ids and the player's game's facts: keep it under %TEMP%, never commit it.

  python -I export_files.py --rando <frozen tools/rando> --romfs <romfs> --ini <options.ini> --seed N --out f.json
"""
import argparse
import json
import os
import shutil
import sys
import tempfile
import textwrap

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "logic", "tools"))
import pyjson  # noqa: E402

ANCHOR = "    # (last: a run that stopped half way is made again)"
FILES = ["checks.txt", "check_after.txt", "check_ways.txt", "rando_hints.txt", "dungeon_items.txt", "dungeon_shelves.txt",
         "tracker.txt", "boss_doors.txt", "entrances.txt", "keyrings.txt", "start_items.txt", "skull_tiers.txt",
         "shelf_flags.txt", "new_game_flag.txt", "triforce.txt", "dungeon_words.txt", "spoiler.txt", "rando_stamp.txt",
         "rando_stamp.first.txt"]


class Stop(Exception):
    pass


def private_copy(rando, placement):
    work = tempfile.mkdtemp(prefix="way2-files-src-")
    dst = os.path.join(work, "rando")
    shutil.copytree(rando, dst, ignore=shutil.ignore_patterns("__pycache__", "test_pins.txt", "test_placement.txt"))
    path = os.path.join(dst, "rando_seed.py")
    with open(path, encoding="utf-8") as f:
        text = f.read()
    text = "\n".join(("PLACEMENT = %d  # (set by export_files.py)" % placement) if l.startswith("PLACEMENT = ") else l
                     for l in text.split("\n"))
    if text.count(ANCHOR) != 1:
        raise SystemExit("export: the hook's line is not once in the source")
    text = text.replace(ANCHOR, "    _HOOK('files', locals())\n" + ANCHOR) + "\n_HOOK = lambda name, where: None\n"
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
        real_stamp_settings = R.stamp_settings

        def stamp_settings(line):   # (called on main's `rest` just after it is made: the settings then)
            f = sys._getframe(1)
            if f.f_code.co_name == "main" and "stampAt" not in rec:
                L = f.f_locals
                rec["stampAt"] = {"a": {k: E(list(v) if isinstance(v, (set, frozenset, tuple)) else v) for k, v in vars(L["a"]).items()
                                        if isinstance(v, (bool, int, str, list, tuple, type(None)))},
                                  "seed": E(L["seed"]), "which": L["which"], "keys_mode": L["keys_mode"], "logic_now": E(L["logic_now"])}
            return real_stamp_settings(line)
        R.stamp_settings = stamp_settings

        def hook(name, w):
            s = w["a"]
            needs = w["needs"]
            asks = {"skull": {}, "heart": {}}
            took = list(w["able"]) if s.skulltulas else []
            tn = w["tneeds"]
            for h in took:
                if not tn.get(h):
                    asks["skull"][h] = w["skull_asks"](h)
            for h in w["pots"]:
                if not tn.get(h):
                    asks["heart"][h] = w["heart_asks"](h)
            for h in w["pieces"]:
                if not needs.get(h):
                    asks["heart"][h] = w["heart_asks"](h)
            about = {h: {k: x[k] for k in ("big", "room", "night", "soil", "turned") if k in x} for h, x in w["about"].items()}
            ways_all = {}
            try:
                with open(os.path.join(src, R.ATLAS_WAYS), encoding="utf-8") as f:
                    ways_all = json.load(f)["ways"]
            except (OSError, ValueError, KeyError):
                pass
            rec["inputs"] = {
                "settings": {k: E(getattr(s, k, None)) for k in ("skulltulas", "heart_pieces", "triforce", "triforce_need", "start", "progressive",
                                                                 "event_chests", "songs", "no_logic", "ap_placements", "hints")},
                "seed": E(w["seed"]), "which": w["which"], "keys_mode": w["keys_mode"], "logic": E(w["logic"]),
                "spheres": E(w["spheres"]), "spots": E(w["spots"]), "gives": E(w["gives"]),
                "gifts": E([[h, g.key, g.area, g.name] for h, g in w["gifts"].items()]),
                "maps": E({h: sorted(v) for h, v in w["maps"].items()}),
                "userAges": E({h: [r.ages for r in rs] for h, rs in (w["user_found"] or {}).items()}),
                "about": E(about), "exits": E({k: list(v) for k, v in w["exits"].items()}), "subAreas": E({k: list(v) for k, v in w["sub_areas"].items()}),
                "magicChest": E(w["magic_chest"]), "triforceWas": E(w["triforce_was"]),
                "skulls": E({h: v[:3] for h, v in w["skulls"].items()}), "able": E(w["able"]), "drops": E(w["drops"]),
                "pots": E({h: v[:2] for h, v in w["pots"].items()}), "pieces": E({h: v[:2] for h, v in w["pieces"].items()}),
                "bosses": E(w["bosses"]), "suns": E(sorted(w["suns"])), "rutos": E(sorted(w["rutos"])),
                "skullDrops": E(w["skull_drops"]), "heartDrops": E(w["heart_drops"]), "potDrops": E(w["pot_drops"]), "owners": E(w["owners"]),
                "shelves": E([[h, shop.areas[0], shop.place, shop.ages] for h, (shop, _, _) in w["shelves"].items()]),
                "holeMarks": E(w["hole_marks"]), "shelfFlag": E(w["shelf_flag"]) if "shelf_flag" in w else None,
                "newGameFlag": E(w["new_game_flag"]), "ringCounts": E(w["ring_counts"]),
                "behind": E(w["behind"]), "fights": E(w["fights"]), "hints": E(w["hints"]),
                "stones": E([[n, folder, pos] for (n, folder), pos in w["stones"].items()]),
                "skullTierList": E(w["skull_tier_list"]), "needs": E(needs), "tneeds": E(tn), "asks": E(asks),
                "soil": E(sorted(h for h, x in w["about"].items() if x.get("soil"))),
                "atlas": {k: v for k, v in ways_all.items()},
            }
        R._HOOK = hook
        sys.argv = ["rando_seed.py", os.path.abspath(a.romfs), "--game", game, "--seed", str(a.seed)]
        try:
            R.main()
        except SystemExit as e:
            if e.code not in (None, 0):
                raise SystemExit("export: the seed maker stopped: %s" % e.code)
        if "inputs" not in rec:
            raise SystemExit("export: main() ended before its files")
        mod = os.path.join(game, "mods", "rando-seed")
        rec["files"] = {}
        for name in FILES:
            path = os.path.join(mod, name)
            if os.path.isfile(path):
                with open(path, "rb") as f:
                    rec["files"][name] = f.read().decode("latin-1")
        rec["userAgain"] = bool(R.USER_AGAIN)
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(rec, f, separators=(",", ":"))
        print("export: seed %d %s: %d text files" % (a.seed, a.label, len(rec["files"])))
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
