"""Copies what Willow Woods's script mod needs from a seed (the folder tools/rando/rando_seed.py writes, mods/rando-seed)
into the mod's data/seed.json: the seed's id, its starting items and the flags a setting keeps set.

  python -I tools/seed_to_mod.py <the seed's folder> <the willow-woods mod folder> [--open-door]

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
    a = p.parse_args()
    data = read_seed(a.seed)
    data["flags"] = {name: 1 for name in OPEN_DOOR} if a.open_door else {}
    os.makedirs(os.path.join(a.mod, "data"), exist_ok=True)
    out = os.path.join(a.mod, "data", "seed.json")
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
    print("wrote %s: seed %s, %d starting items, %d flags" % (out, data["seed"], len(data["startItems"]), len(data["flags"])))


if __name__ == "__main__":
    main()
