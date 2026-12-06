"""Writes Willow Woods's R item wheel fix (bug 57) as an IPS32 file for Longshot's ExeFS loader.

The game opens the quick-select wheel ("ShortCut") only when the AINB query SeqQueryIsOpenableShortCut says so; its
function, f_8331efa0 in build e0f3ccfa, answers true when the shortcut manager counts more than 1 usable item
(`ldr w8, [x8, #0x498]`, then `cmp w8, #1` and `b.le`). A shuffle can leave young Link one usable item, so the wheel
never opened. Willow Woods's own build changes the 1 to 0 in its lift (nx2/oot_patches.py patch_wheel_fewest); a
Longshot mod does the same to the instruction itself, which Longshot writes into main before it translates it.

  python -I tools/make_wheel_patch.py <the mod's exefs folder> [--exefs <a dump's exefs, to check the old word>]

The file is named for main's build id, as Atmosphere and Longshot read it; the offset counts the NSO header (0x100).
"""
import argparse
import os
import struct

BUILD_ID = "E0F3CCFAF50065AE4EA01EB5AEB13B1A45DA3348"
MAIN_BASE = 0x80020000          # (main's place in the 39-bit image, after rtld's 0x20000)
SITE = 0x8331F018               # f_8331efa0 + 0x78: cmp w8, #1
OLD = 0x7100051F                # cmp w8, #1
NEW = 0x7100011F                # cmp w8, #0
NSO_HEADER = 0x100


def ips32(records):
    out = bytearray(b"IPS32")
    for offset, data in records:
        out += struct.pack(">IH", offset, len(data)) + data
    return bytes(out + b"EEOF")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("out")
    p.add_argument("--exefs", help="a dump's exefs folder: the word at the site is checked to be the game's")
    a = p.parse_args()
    offset = SITE - MAIN_BASE
    if a.exefs:
        import sys
        here = os.path.dirname(os.path.abspath(__file__))
        sys.path.insert(0, os.path.join(here, "..", "..", "nx2"))
        import kit, nso2, nso  # noqa: F401
        main_mod = [m for m in nso.load_exefs(a.exefs) if m.name == "main"][0]
        word = struct.unpack_from("<I", main_mod.image, offset)[0]
        if word != OLD:
            raise SystemExit("the game's word at main+%#x is %08x, not cmp w8,#1 (%08x): another build?" % (offset, word, OLD))
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, BUILD_ID + ".ips")
    with open(path, "wb") as f:
        f.write(ips32([(offset + NSO_HEADER, struct.pack("<I", NEW))]))
    print("wrote %s: main+%#x cmp w8,#1 -> cmp w8,#0" % (path, offset))


if __name__ == "__main__":
    main()
