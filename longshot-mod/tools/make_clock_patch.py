"""Writes Willow Woods's day-and-night fix (bug 58) as an IPS32 file for Longshot's ExeFS loader.

The game holds the day at 15:00 until the cutscene Dm_HrlField_0020 has played (Zelda's escape, the Door of Time's
story): f_803edf70 reads its flag (HavePlayedEvent.Dm_HrlField_0020, 0x53efe6f6) at 0x803ee630 and, while it is not
set, hands the world's clock a limit of 15:00 (54000 s). A shuffle and the skipped story reach that scene late or never,
so the day stood still at 15:00. Willow Woods's own build sends that branch where the game goes once the scene has
played (nx2/oot_patches.py patch_clock_cap: L_803ee2c8, the clock plus its step, no limit); a Longshot mod does the
same to the instruction itself: at 0x803ee634, `ldrb w8, [sp, #8]` (the flag read) becomes `b 0x803ee2c8`.

  python -I tools/make_clock_patch.py <the mod's exefs folder> [--exefs <a dump's exefs, to check the old word>]

The file is named for main's build id, as Atmosphere and Longshot read it; the offset counts the NSO header (0x100).
"""
import argparse
import os
import struct

BUILD_ID = "E0F3CCFAF50065AE4EA01EB5AEB13B1A45DA3348"
MAIN_BASE = 0x80020000          # (main's place in the 39-bit image, after rtld's 0x20000)
SITE = 0x803EE634               # f_803edf70's read of the scene's flag: ldrb w8, [sp, #8]
TARGET = 0x803EE2C8             # where the game goes with the scene played: the clock plus its step, no limit
OLD = 0x394023E8                # ldrb w8, [sp, #8]
NEW = 0x14000000 | (((TARGET - SITE) >> 2) & 0x3FFFFFF)   # b TARGET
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
            raise SystemExit("the game's word at main+%#x is %08x, not ldrb w8,[sp,#8] (%08x): another build?" % (offset, word, OLD))
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, BUILD_ID + ".ips")
    with open(path, "wb") as f:
        f.write(ips32([(offset + NSO_HEADER, struct.pack("<I", NEW))]))
    print("wrote %s: main+%#x ldrb w8,[sp,#8] -> b %#x (%08x)" % (path, offset, TARGET, NEW))


if __name__ == "__main__":
    main()
