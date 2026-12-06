"""Copies the game's own map pictures into the willow-woods mod, for the Checks page's area maps: from a Willow Woods game
folder on the same PC, where Willow Woods made them from that player's own game (nx2/map_assets.py at its build, then
maps/view/<name>.png when its Tracker window first asked for them: gpu/vk/vk_map_pictures.h map_export_wanted).

  python -I tools/maps_to_mod.py <the Willow Woods game folder> <the willow-woods mod folder>

Run on the player's PC, by the player, into their own copy of the mod: the pictures are made from the game, so they never
go into this repository, a release or a mod sent to anyone (the mod works without them: its marks alone). What is copied:
each outdoor area's picture (one an age) and each dungeon's picture of all its rooms ("All"), as they are (1000 x 720 PNGs,
under Longshot's 4 MiB a picture), and maps/index.json, where each lies in the world: the picture's middle at the camera's
X and Z, its width `size` metres (maps/index.txt, nx2/map_assets.py's words), x to the right and z down.
"""
import json
import os
import shutil
import sys


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    game, mod = sys.argv[1], sys.argv[2]
    index = os.path.join(game, "maps", "index.txt")
    if not os.path.exists(index):
        sys.exit("no %s: is this a Willow Woods game folder, built with the map pictures?" % index)
    out_dir = os.path.join(mod, "maps")
    os.makedirs(out_dir, exist_ok=True)
    pictures, missing = [], []
    with open(index, encoding="utf-8") as f:
        for line in f:
            if line.startswith("#") or not line.strip():
                continue
            parts = line.rstrip("\r\n").split("|")
            if len(parts) < 9 or parts[2] not in ("", "All"):
                continue   # (a dungeon's single floors: the page draws its every room at once)
            folder, ages, floor, name = parts[:4]
            png = os.path.join(game, "maps", "view", name + ".png")
            if not os.path.exists(png):
                missing.append(name)
                continue
            shutil.copyfile(png, os.path.join(out_dir, name + ".png"))
            pictures.append({"folder": folder, "ages": ages, "dungeon": floor == "All", "src": "maps/%s.png" % name,
                             "x": float(parts[4]), "z": float(parts[5]), "size": float(parts[6]),
                             "w": int(parts[7]), "h": int(parts[8])})
    with open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(pictures, f, indent=1)
        f.write("\n")
    print("copied %d map pictures into %s" % (len(pictures), out_dir))
    if missing:
        print("%d not made yet in %s (open Willow Woods's Tracker window once, in that game, and run this again): %s"
              % (len(missing), os.path.join(game, "maps", "view"), ", ".join(missing[:8]) + (" ..." if len(missing) > 8 else "")))


if __name__ == "__main__":
    main()
