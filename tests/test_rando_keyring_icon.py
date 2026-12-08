"""A key ring has an icon of its own: three keys on a ring in its dungeon's colour (the owner, 2026-12-08: "a unique icon
for the keyring", the drawn one).

tools/rando/keyring_icon.py draws it (our own art) a block a pixel and writes each pixel as one ASTC 4x4 "void-extent"
block over a copy of the game's small key icon file, in its block-linear order; rando_seed.py keyring_icons makes the
icon and its shadow for each ring's dungeon under the ring's own name (UI/Tex/Icon/Item_Dungeon_SmallKey_<dungeon>.bntx,
UI/Tex/IconSh/..._Sh.bntx), each taking the small key's size table entry, and the seed maker writes them with the rings'
models.

Game-free: a made-up BNTX of the game's icons' shape.

    python -I -B tests/test_rando_keyring_icon.py
"""
import os
import struct
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "tools", "rando"))
import rando_seed as S  # noqa: E402

failed = []


def check(ok, what):
    if not ok:
        failed.append(what)
        print("FAIL: " + what)


def bntx(side, gob_log2):
    """a made-up BNTX of one ASTC 4x4 sRGB texture `side` pixels square, as the game's icons are laid out"""
    bw = (side + 3) // 4
    pitch = (bw * 16 + 63) // 64
    rows = 8 << gob_log2
    size = ((bw + rows - 1) // rows) * 512 * (1 << gob_log2) * pitch
    b = bytearray(0x1000 + size)
    b[0:4] = b"BNTX"
    struct.pack_into("<IQ", b, 0x24, 1, 0x100)
    struct.pack_into("<Q", b, 0x100, 0x200)
    struct.pack_into("<I", b, 0x200 + 0x1C, 0x2D06)
    struct.pack_into("<II", b, 0x200 + 0x24, side, side)
    struct.pack_into("<I", b, 0x200 + 0x34, gob_log2)
    struct.pack_into("<Q", b, 0x200 + 0x70, 0x300)
    struct.pack_into("<Q", b, 0x300, 0x1000)
    return bytes(b)


def main():
    try:
        import keyring_icon as K
    except ImportError:
        print("FAIL: the seed tool draws no icon of the key ring's own (tools/rando/keyring_icon.py)")
        return 1
    if not hasattr(S, "keyring_icons"):
        print("FAIL: the seed maker writes no icon of the key ring's own")
        return 1

    # ---- one ASTC block of one colour ----
    blk = K.void_block((1.0, 0.5, 0.0, 1.0))
    check(len(blk) == 16 and int.from_bytes(blk[:2], "little") & 0x1FF == 0x1FC and not blk[1] & 0x02 and
          struct.unpack("<4H", blk[8:]) == (65535, 32768, 0, 65535) and blk[2:8] == b"\xff" * 6,
          "a block of one colour is not an LDR void-extent block: %s" % blk.hex())

    # ---- the drawing: a ring of keys, its colour, see-through round it ----
    pic = K.picture(48, 120.0, 0.8)
    alpha = [p[3] for p in pic]
    check(len(pic) == 48 * 48 and alpha[0] == 0 and alpha[-1] == 0 and 0.12 < sum(alpha) / len(alpha) < 0.5,
          "the drawing does not fill part of its square, its corners clear: %.2f covered" % (sum(alpha) / len(alpha)))
    solid = [p for p in pic if p[3] == 1.0 and max(p[:3]) > 0.5]
    check(solid and all(p[1] >= p[0] and p[1] >= p[2] for p in solid), "the Forest Temple's hue 120 does not draw it green")
    row = alpha[int(48 * K.RING[1]) * 48:(int(48 * K.RING[1]) + 1) * 48]
    check(row[24] == 0 and max(row[:24]) == 1 and max(row[24:]) == 1, "the ring's middle row is not its two sides round a hole")   # (its hole clear, its sides drawn)
    sh = K.shadow(24)
    check(all(p[:3] == (0.0, 0.0, 0.0) for p in sh) and max(p[3] for p in sh) > 0.8 and sh[0][3] == 0, "the shadow is not a black soft shape")

    # ---- the file: each pixel a block where the game's layout has it ----
    game = bntx(341, 4)
    made = K.icon_file(game, lambda side: [(1.0, 0.0, 0.0, 1.0) if x == 1 and y == 0 else (0.0, 0.0, 0.0, 0.0)
                                            for y in range(side) for x in range(side)])
    check(len(made) == len(game) and made[:0x1000] == game[:0x1000], "the icon's file is not the game's with only its picture changed")
    red = made.find(K.void_block((1.0, 0.0, 0.0, 1.0)))
    check(red == 0x1000 + 0x40, "the second block of the top row is not where the Switch 2's block-linear layout puts it, 64 bytes on (%#x)" % red)
    clear = K.void_block((0.0, 0.0, 0.0, 0.0))
    check(made[0x1000:0x1010] == clear and made.count(clear) == 86 * 86 - 1, "not every block of the picture was written")
    try:
        K.icon_file(game[:0x1000 + 100], lambda side: [(0.0, 0.0, 0.0, 0.0)] * side * side)
        check(False, "an icon file cut short does not stop")
    except ValueError:
        pass

    # ---- the seed maker: an icon and a shadow for each ring's dungeon, under the ring's name ----
    files = {"UI/Tex/Icon/%s.bntx.zs" % S.SMALL_KEY: game, "UI/Tex/IconSh/%s_Sh.bntx.zs" % S.SMALL_KEY: bntx(205, 3)}
    icons, size_as = S.keyring_icons(lambda rel: files[rel], ["FireTemple", "WaterTemple"])
    want = {"UI/Tex/Icon/Item_Dungeon_SmallKey_FireTemple.bntx", "UI/Tex/IconSh/Item_Dungeon_SmallKey_FireTemple_Sh.bntx",
            "UI/Tex/Icon/Item_Dungeon_SmallKey_WaterTemple.bntx", "UI/Tex/IconSh/Item_Dungeon_SmallKey_WaterTemple_Sh.bntx"}
    check(set(icons) == want and set(size_as) == want and
          all(size_as[p] == ("UI/Tex/Icon/%s.bntx" if "/Icon/" in p else "UI/Tex/IconSh/%s_Sh.bntx") % S.SMALL_KEY for p in want),
          "the rings' icons are %r, taking %r" % (sorted(icons), size_as))
    fire = icons.get("UI/Tex/Icon/Item_Dungeon_SmallKey_FireTemple.bntx", b"")
    water = icons.get("UI/Tex/Icon/Item_Dungeon_SmallKey_WaterTemple.bntx", b"")
    check(fire and water and fire != water and len(fire) == len(game), "the Fire and Water Temples' icons are not each their own colour")
    source = open(S.__file__, encoding="utf-8").read()
    check("icons, icons_as = keyring_icons(" in source and "made.update(icons)" in source and "size_as.update(icons_as)" in source,
          "the seed maker does not write the rings' icons with their size table entries")
    print("FAIL" if failed else "PASS: a key ring has an icon of its own, a ring of keys in its dungeon's colour")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
