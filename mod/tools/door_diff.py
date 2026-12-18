"""Stage G's check of the Door of Time by the Song of Time (rando_open_door 2) on the map side: Python's own door_away on the
game's Market files, for both settings, turned into the typed placements ops tools/make_fixes.py writes (placement_ops)
and checked against Python's output (ops_check). Reads the game's files from a RomFS folder (read only); writes nothing.

    python -I mod/tools/door_diff.py --rando <tools/rando frozen at Hookshot ef7532a2> --romfs <romfs> [--typed <data/fixes_typed.json> [--typed-for 1|2]]

Says, for rando_open_door 1 (door=True) and 2 (door=False, DOOR_SONG): each Market file's ops (the door's and Sheik's), and
that 2's are 1's less the door's. With --typed (a fixes_typed.json made by make_fixes.py), its Market
door and Sheik ops are compared with those of the setting it was made for (its fixes.json's "cut", or --typed-for): a door op
in a file made for 2 fails, as a missing one in a file made for 1.
"""
import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import make_fixes  # noqa: E402  (placement_ops, ops_check: the same code that writes data/fixes_typed.json)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--typed", default="")
    p.add_argument("--add-variants", action="store_true", help="upgrade verified Song map metadata in a local development copy")
    p.add_argument("--typed-for", type=int, default=0, help="the rando_open_door the typed file was made for (default: its "
                   "fixes.json's \"cut\")")
    o = p.parse_args()
    sys.path.insert(0, o.rando)
    import rando_seed as R
    import zstandard as zs
    dicts = R.dictionaries(o.romfs, zs)
    folder = os.path.join(o.romfs, "Banc", R.DOOR_AREA)
    original = {}
    by = {1: {}, 2: {}}
    counts = {1: [0, 0], 2: [0, 0]}
    for n in sorted(os.listdir(folder)):
        if ".bcett.byml" not in n.lower():
            continue
        rel = "Banc/%s/%s" % (R.DOOR_AREA, n)
        data = R.unpack(open(os.path.join(folder, n), "rb").read(), zs, dicts)
        if R.DOOR_ACTOR.encode() not in data and R.DOOR_SHEIK.encode() not in data:
            continue
        original[rel] = data
        for setting in (1, 2):
            new, doors, sheiks = R.door_away(data, door=setting == 1)
            counts[setting][0] += doors
            counts[setting][1] += sheiks
            if new is None:
                continue
            ops = make_fixes.placement_ops(R, data, new)
            make_fixes.ops_check(R, data, new, ops)   # (raises when the ops do not give Python's file)
            by[setting][rel] = ops
    ok = True
    for setting in (1, 2):
        print("rando_open_door %d: %d doors and %d Sheiks moved; %s" % (setting, counts[setting][0], counts[setting][1],
              ", ".join("%s %d ops" % (rel.split("/")[-1], len(ops)) for rel, ops in by[setting].items())))
    if counts[2][0] != 0 or counts[2][1] != counts[1][1] or counts[1][0] == 0:
        print("FAIL: the Song of Time's files move a door, or not the Sheiks Open Door of Time moves")
        ok = False
    door_y = lambda op: op.get("path") == "Translate/1"
    for rel, ops in by[1].items():
        want = [op for op in ops if not door_y(op)]
        got = by[2].get(rel, [])
        if got != want:
            print("FAIL: %s: the Song of Time's ops are not Open Door of Time's less the door's:\n  %s\n  %s" % (rel, got, want))
            ok = False
    if o.typed:
        typed = json.load(open(o.typed, encoding="utf-8")) or []
        made = os.path.join(os.path.dirname(os.path.abspath(o.typed)), "fixes.json")
        cut = (json.load(open(made, encoding="utf-8")) or {}).get("cut") if os.path.isfile(made) else None
        setting = o.typed_for or (cut or {}).get("rando_open_door")
        if setting not in (1, 2):
            print("FAIL: %s says no rando_open_door it was made for (no \"cut\" in %s): give --typed-for 1 or 2" % (o.typed, made))
            return 1
        if cut and o.typed_for and cut.get("rando_open_door") != o.typed_for:
            print("FAIL: %s was made for rando_open_door %s, not %d" % (made, cut.get("rando_open_door"), o.typed_for))
            ok = False
        # every hash either setting moves: a door op in a file made for 2 is caught, as a missing one in a file for 1
        either = {op["hash"] for s2 in (1, 2) for ops in by[s2].values() for op in ops}
        for rel in sorted(set(by[1]) | set(by[2])):
            want = by[setting].get(rel, [])
            have = [op for x in typed if x["target"] == rel for op in x.get("placements", [])]
            # (make_fixes also writes the Bombchu Shop's ops into the Market's child files: compare the door's and Sheik's)
            ours = [op for op in have if op.get("hash") in either]
            if ours != want:
                print("FAIL: %s: fixes_typed.json's door and Sheik ops differ from Python's door_away for %d:\n  %s\n  %s" % (rel, setting, ours, want))
                ok = False
        print("fixes_typed.json (rando_open_door %d%s): %s" % (setting, ", from fixes.json" if cut and not o.typed_for else "",
              "the same door and Sheik ops" if ok else "DIFFERS"))
    if o.add_variants:
        if not ok or not o.typed or setting != 2 or not cut or cut.get("rando_master_sword") != 1:
            raise ValueError("Only verified Song maps with the era sword fix can be upgraded")
        metadata = json.load(open(made, encoding="utf8"))
        metadata["doors"] = make_fixes.door_variants(R, original)
        for target, edits in metadata["doors"].items():
            if edits["song"] != by[2].get(target, []) or edits["open"] != by[1][target]:
                raise ValueError("Door variants differ from reference")
        with open(made + ".tmp", "x", encoding="utf8") as out:
            json.dump(metadata, out)
        os.replace(made + ".tmp", made)
    print("door_diff: %s" % ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
