"""The game's files the run-time world is read from (src/worldread.ts), decoded into a folder for tools/diff_world.ts:
the maps' table (RSDB/GameBancInfo), every map file (Banc/**/*.bcett.byml.zs), the text archives (Mals/*.sarc.zs) and
the flag list (GameData/GameDataList.*), each at its own path, its zstd frame decoded as Longshot's romfs.load gives it.

GAME-MADE: the folder holds the game's own files. Keep it in scratch (never in the repository), and delete it after.

    python -I mod/tools/decode_game.py --rando <frozen tools/rando> --romfs <romfs> --out <scratch folder>
"""
import argparse
import os
import sys


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True, help="the frozen tools/rando (its unpack and dictionaries)")
    p.add_argument("--romfs", required=True)
    p.add_argument("--out", required=True)
    a = p.parse_args()
    sys.path.insert(0, os.path.abspath(a.rando))
    import zstandard as zs
    import rando_seed as R
    romfs = os.path.abspath(a.romfs)
    dicts = R.dictionaries(romfs, zs)
    wanted = []
    for folder, test in (("RSDB", lambda n: n.startswith("GameBancInfo.")), ("Mals", lambda n: n.endswith(".sarc.zs")),
                         ("GameData", lambda n: n.startswith("GameDataList.") and ".byml" in n.lower())):
        top = os.path.join(romfs, folder)
        wanted += [os.path.join(top, n) for n in sorted(os.listdir(top)) if test(n)]
    for top, dirs, names in os.walk(os.path.join(romfs, "Banc")):
        dirs.sort()
        wanted += [os.path.join(top, n) for n in sorted(names) if ".bcett.byml" in n.lower()]
    total = 0
    for path in wanted:
        rel = os.path.relpath(path, romfs)
        dst = os.path.join(a.out, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        with open(path, "rb") as f:
            data = R.unpack(f.read(), zs, dicts)
        with open(dst, "wb") as f:
            f.write(data)
        total += len(data)
    print("decode_game: %d files, %.1f MB into %s (the game's own: scratch only)" % (len(wanted), total / 1e6, a.out))


if __name__ == "__main__":
    sys.exit(main())
