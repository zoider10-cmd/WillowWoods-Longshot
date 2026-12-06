"""Copies what Willow Woods's script mod needs from a seed (the folder tools/rando/rando_seed.py writes, mods/rando-seed)
into the mod's data/seed.json: the seed's id, its starting items, the flags a setting keeps set, and its checks (area, name,
placement id, map folder, ages and where Go there puts Link, from checks.txt, for the Checks page: never what a check
gives, but whether it holds a Triforce Piece, which the count needs), and Triforce Hunt's two numbers (triforce.txt).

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
# (tools/rando/rando_seed.py TRIFORCE_ITEM: the piece, as checks.txt names what a check gives)
TRIFORCE_ITEM = "Item_TriforcePiece"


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
    checks = []
    path = os.path.join(folder, "checks.txt")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                parts = line.rstrip("\r\n").split("|")
                if line.startswith("#") or len(parts) < 7 or not re.fullmatch(r"[0-9a-f]{16}", parts[6]):
                    continue
                check = {"area": parts[0], "name": parts[1], "id": parts[6], "folder": parts[2], "ages": parts[3]}
                place = [float(v) for v in parts[4].split()]
                put = [float(v) for v in parts[8].split()] if len(parts) > 8 and parts[8].strip() else place
                check["at"], check["face"] = put, place   # (where Link is put, and the check itself, which he faces)
                if len(parts) > 7 and parts[7] == TRIFORCE_ITEM:
                    check["piece"] = True
                checks.append(check)
    out = {"seed": m.group(1) if m else stamp, "stamp": stamp, "startItems": start, "checks": checks}
    path = os.path.join(folder, "triforce.txt")   # ("<required> <in the seed>": tools/rando/rando_seed.py TRIFORCE_FILE)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            need, total = (int(v) for v in f.read().split()[:2])
        if total > 0:
            out["triforce"] = {"need": need, "total": total}
    return out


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
    print("wrote %s: seed %s, %d starting items, %d flags, %d checks" % (out, data["seed"], len(data["startItems"]),
                                                                        len(data["flags"]), len(data["checks"])))


if __name__ == "__main__":
    main()
