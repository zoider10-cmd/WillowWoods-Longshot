"""Copies what Willow Woods's script mod needs from a seed (the folder tools/rando/rando_seed.py writes, mods/rando-seed)
into the mod's data/seed.json: the seed's id, its starting items and the flags a setting keeps set.

  python -I tools/seed_to_mod.py <the seed's folder> <the willow-woods mod folder> [--open-door] [--open-deku] [--open-forest]

The seed's game files stay a mod of their own (its romfs); this file is all the script reads. Only the seed's own
words are copied: no game file is read or written here.
"""
import argparse
import json
import os
import re

# (tools/rando/rando_seed.py OPEN_DOOR: set as the flags' defaults for a new game; the script sets them again in a save
# made before, as host/hos_main.c oot_time_door does)
OPEN_DOOR = ("Market_Child_TimeTempleDoor_Opened", "HavePlayedEvent.Dm_TimeTemple_0065")
# (tools/rando/rando_seed.py OPEN: the forest's two ways, a flag put out each; a new game's by the defaults, a save made
# before by the script)
OPEN_DEKU = ("KokiriForest_Npc_Kokiri_Mido_Child_Blocker",)
OPEN_FOREST = ("KokiriForest_Npc_Kokiri_007_Child_Blocker_00",)


def read_seed(folder):
    with open(os.path.join(folder, "rando_stamp.txt"), encoding="utf-8") as f:
        stamp = f.readline().strip()
    m = re.search(r"\bseed (\d+)", stamp)
    start = []
    path = os.path.join(folder, "start_items.txt")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                parts = line.split()
                if not parts or parts[0].startswith("#"):
                    continue
                item = {"item": parts[0]}
                if len(parts) >= 3:
                    item["ammo"], item["count"] = parts[1], int(parts[2])
                start.append(item)
    return {"seed": m.group(1) if m else stamp, "stamp": stamp, "startItems": start}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("seed")
    p.add_argument("mod")
    p.add_argument("--open-door", action="store_true", help="the Door of Time open (rando_open_door=1)")
    p.add_argument("--open-deku", action="store_true", help="Mido out of the Deku Tree's way (rando_open_deku=1)")
    p.add_argument("--open-forest", action="store_true", help="the forest's way out open (rando_open_forest=1)")
    a = p.parse_args()
    data = read_seed(a.seed)
    data["flags"] = {}
    for on, names, value in ((a.open_door, OPEN_DOOR, 1), (a.open_deku, OPEN_DEKU, 0), (a.open_forest, OPEN_FOREST, 0)):
        if on:
            data["flags"].update({name: value for name in names})
    os.makedirs(os.path.join(a.mod, "data"), exist_ok=True)
    out = os.path.join(a.mod, "data", "seed.json")
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
    print("wrote %s: seed %s, %d starting items, %d flags" % (out, data["seed"], len(data["startItems"]), len(data["flags"])))


if __name__ == "__main__":
    main()
