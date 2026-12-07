"""The Checks page's map pictures, made on the player's PC from their own game (the owner, 2026-12-07: "the map in the
tracker for everyone"): the game's own map picture of each outdoor area (one an age) and of each dungeon (its every room at
once), as PNGs in the profile's script mod (mods/willow-woods/maps/<name>.png) with maps/index.json, where each lies in the
world (src/areamap.tsx loadPictures; the same list tools/maps_to_mod.py copied by hand from a Willow Woods game folder).

    python -I tools/map_pictures.py --romfs <the game's RomFS> --mod <the profile's mods/willow-woods> [--rando <tools/rando>]

The seed tool runs it after a seed (longshot_seed.py), once a profile: a later seed finds them made (MADE). The pictures
are found and placed by Willow Woods's own nx2/map_assets.py (the game's map list, its captures, the texture's ASTC blocks);
the ASTC blocks are decoded by texture2ddecoder (K0lb3, MIT), shipped in the package's Python. Made from the game: they
stay in the player's profile, never in this repository or a release. Without them the page draws its marks alone.
"""
import argparse
import json
import os
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
# (map_assets.py and wheel_assets.py: beside this file in the package, in the repository's nx2)
for _p in (HERE, os.path.normpath(os.path.join(HERE, "..", "..", "nx2"))):
    if os.path.isfile(os.path.join(_p, "map_assets.py")) and _p not in sys.path:
        sys.path.insert(0, _p)

VERSION = 2   # (2: halved to 1024 a side at most, as Willow Woods drew them: the Checks page drew none of 2000 x 1440, 2026-12-07)
MADE = "made.txt"   # (maps/made.txt: "map pictures <VERSION> <count>", written last)
MOST = 4 * 1024 * 1024   # (Longshot reads a mod's picture up to 4 MiB: a bigger one is halved)
SIDE = 1024   # (and its longer side at most this: the page's Canvas drew Willow Woods's 1000 x 720, not the game's 2000 x 1440)


def png(w, h, rgba):
    """a PNG of straight-alpha RGBA rows"""
    raw = b"".join(b"\0" + rgba[y * w * 4:(y + 1) * w * 4] for y in range(h))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


def rgba_of(bgra):
    """texture2ddecoder's BGRA as RGBA"""
    out = bytearray(bgra)
    out[0::4], out[2::4] = bgra[2::4], bgra[0::4]
    return bytes(out)


def mean(a, b):
    """each byte of two byte strings of one length, their mean (rounded down), at once: a byte's carry never reaches
    the next one's"""
    x, y = int.from_bytes(a, "big"), int.from_bytes(b, "big")
    low = int.from_bytes(bytes((0xFE,)) * len(a), "big")
    return ((x & y) + (((x ^ y) & low) >> 1)).to_bytes(len(a), "big")


def halved(w, h, rgba):
    """half the size both ways, each pixel the mean of the four it stands for (an odd last row or column left out)"""
    hw, hh, row = w // 2, h // 2, w * 4
    out = bytearray()
    for y in range(hh):
        both = mean(rgba[2 * y * row:(2 * y + 1) * row], rgba[(2 * y + 1) * row:(2 * y + 2) * row])
        even, odd = bytearray(hw * 4), bytearray(hw * 4)
        for c in range(4):
            even[c::4] = both[c:hw * 8:8]
            odd[c::4] = both[4 + c:hw * 8:8]
        out += mean(bytes(even), bytes(odd))
    return hw, hh, bytes(out)


def made(out):
    """how many pictures <out> holds of this version, 0 none or not all"""
    try:
        with open(os.path.join(out, MADE), encoding="utf-8") as f:
            words = f.read().split()
        with open(os.path.join(out, "index.json"), encoding="utf-8") as f:
            listed = json.load(f)
    except (OSError, ValueError):
        return 0
    if words[:3] != ["map", "pictures", str(VERSION)] or not listed:
        return 0
    if not all(os.path.isfile(os.path.join(os.path.dirname(out), p["src"])) for p in listed):
        return 0
    return len(listed)


def make(romfs, mod, rando=None):
    """the pictures into <mod>/maps, and its index.json: how many (made before: their count, nothing done)"""
    out = os.path.join(mod, "maps")
    have = made(out)
    if have:
        return have, False
    import texture2ddecoder
    import map_assets as M
    import wheel_assets as pa
    if rando:   # (map_assets reads the game's tables with rando_seed.py's BYML reader)
        sys.path.insert(0, rando)
    dictionary = pa.zs_dictionary(romfs)
    menu, captures = M.game_tables(romfs, dictionary)
    fields, dungeons = M.names_in(romfs, "Field"), M.names_in(romfs, "Dungeon")
    rows = [r for r in M.pictures(menu, captures, fields, dungeons) if r[2] in ("", "All")]   # (a dungeon's floors: its every room at once)
    if not rows:
        raise ValueError("no map pictures found")
    os.makedirs(out, exist_ok=True)
    if os.path.exists(os.path.join(out, MADE)):
        os.remove(os.path.join(out, MADE))
    listed, written = [], set()
    for folder, ages, floor, name, x, z, height in rows:
        if name not in written:
            kind = "Field" if name in fields else "Dungeon"
            b = pa.read_zs(romfs, os.path.join("UI", "CustomTex", "Map", kind, name + ".bntx.zs"), dictionary)
            tex = pa.bntx_textures(b)
            if not tex:
                continue
            t = next(iter(tex.values()))
            try:
                bx, by, blocks = M.linear_blocks(b, t)
            except ValueError:
                continue
            w, h = t[2], t[3]
            rgba = rgba_of(texture2ddecoder.decode_astc(blocks, w, h, bx, by))
            while max(w, h) > SIDE:
                w, h, rgba = halved(w, h, rgba)
            data = png(w, h, rgba)
            while len(data) > MOST and w > 64:
                w, h, rgba = halved(w, h, rgba)
                data = png(w, h, rgba)
            with open(os.path.join(out, name + ".png"), "wb") as f:
                f.write(data)
            written.add(name)
        listed.append({"folder": folder, "ages": ages, "dungeon": floor == "All", "src": "maps/%s.png" % name,
                       "x": x, "z": z, "size": height, "w": t[2], "h": t[3]})
    for f in os.listdir(out):   # (pictures of another version's list)
        if f.endswith(".png") and f[:-4] not in written:
            os.remove(os.path.join(out, f))
    with open(os.path.join(out, "index.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(listed, f, indent=1)
        f.write("\n")
    with open(os.path.join(out, MADE), "w", encoding="utf-8", newline="\n") as f:
        f.write("map pictures %d %d\n" % (VERSION, len(listed)))
    return len(listed), True


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--romfs", required=True)
    p.add_argument("--mod", required=True, help="the profile's mods/willow-woods")
    p.add_argument("--rando", help="the folder rando_seed.py is in")
    a = p.parse_args(argv)
    n, new = make(a.romfs, a.mod, a.rando)
    print("map pictures: %d %s" % (n, "made" if new else "already made"))


if __name__ == "__main__":
    main()
