"""Writes Willow Woods's young Link's boots (Either age's items) as an IPS32 file for Longshot's ExeFS loader.

The game asks IsChild (f_804d6db0) at four places before a child gets equipment of the kinds 8 to 10 (8 the tunics, 9 the
boots, 10 the gauntlets), and a child stops there: his boots slot stays empty and the d-pad does nothing (Willow Woods,
nx2/oot_patches.py patch_boots_child, traced 2026-11-20; on Longshot the owner saw the same and a walk measured the same
with the Iron Boots on and off, 2026-12-06). Willow Woods's own build passes each answer through a function of its host;
a Longshot mod changes the instructions themselves, so that the boots' kind alone is let through for a child:

  f_82e16c80 (the saved equipment put in its slots): kinds 8..10 skipped for a child -> 8 and 10
  f_82e21a90 (the request's actor made): kinds with (kind & 10) == 8 fail for a child -> those but 9
  f_81033f20 (the made actor handed to the equipment): kinds 8..10 return 0 for a child -> 8 and 10
  f_804d6eb0 (the boots' effect each frame): a child returns -> never

  python -I tools/make_boots_patch.py <the mod's exefs folder> [--tunics] [--exefs <a dump's exefs, to check the old words>]

--tunics (the young Link's tunics mod's patch, willow-woods-tunics, which takes the boots' place when a seed has Either
age's tunics: two code patches at the same words cannot both be on) lets the tunics through too, so only the gauntlets
stop a child, and lets a child's Equip on a tunic through on the Equipment page (TUNIC_WORDS). The name of the tunic he
then wears is made his own actor's by that mod's rules, not here.

The file is named for main's build id (e0f3ccfa), as Atmosphere and Longshot read it; offsets count the NSO header.
With the patch and a seed without Either age's items, a child cannot set boots in the menu (the pouch table's marks are
the seed's), but boots an adult wears stay on him through a change of age.
"""
import argparse
import os
import struct

BUILD_ID = "E0F3CCFAF50065AE4EA01EB5AEB13B1A45DA3348"
MAIN_BASE = 0x80020000
NSO_HEADER = 0x100
# (address, the game's word, the new word, what it is)
WORDS = (
    (0x82E16D8C, 0x7100091F, 0x721E791F, "cmp w8,#2 -> tst w8,#0xfffffffd   (w8 = kind - 8: zero for 8 and 10 alone)"),
    (0x82E16D90, 0x540007C8, 0x540007C1, "b.hi -> b.ne"),
    (0x82E223A8, 0x52800148, 0x7100269F, "mov w8,#10 -> cmp w20,#9"),
    (0x82E223AC, 0x0A080288, 0x52800148, "and w8,w20,w8 -> mov w8,#10"),
    (0x82E223B0, 0x7100211F, 0x0A080288, "cmp w8,#8 -> and w8,w20,w8"),
    (0x82E223B4, 0x1A9F17E8, 0x7A481900, "cset w8,eq -> ccmp w8,#8,#0,ne   (eq: (kind & 10) == 8 and kind != 9)"),
    (0x82E223B8, 0x0A0802C8, 0x1A9F02C8, "and w8,w22,w8 -> csel w8,w22,wzr,eq   (w22: IsChild)"),
    (0x8103401C, 0x71000D1F, 0x721E791F, "cmp w8,#3 -> tst w8,#0xfffffffd"),
    (0x81034020, 0x540000A2, 0x540000A1, "b.hs -> b.ne"),
    (0x804D6ED8, 0x360000E0, 0x14000007, "tbz w0,#0,+0x1c -> b +0x1c"),
)

# (--tunics: kinds 8 and 9 through, 10 alone stopped; the words the game's own are left out)
TUNIC_WORDS = (
    (0x82E16D90, 0x540007C8, 0x540007C1, "b.hi -> b.ne   (cmp w8,#2 kept: kind 10 alone skipped)"),
    (0x82E223B4, 0x1A9F17E8, 0x7A490A80, "cset w8,eq -> ccmp w20,#9,#0,eq   (hi: (kind & 10) == 8 and kind > 9)"),
    (0x82E223B8, 0x0A0802C8, 0x1A9F82C8, "and w8,w22,w8 -> csel w8,w22,wzr,hi   (w22: IsChild)"),
    (0x8103401C, 0x71000D1F, 0x7100091F, "cmp w8,#3 -> cmp w8,#2"),
    (0x81034020, 0x540000A2, 0x540000A1, "b.hs -> b.ne   (kind 10 alone returns 0)"),
    (0x804D6ED8, 0x360000E0, 0x14000007, "tbz w0,#0,+0x1c -> b +0x1c"),
    # (the Equipment page's Equip, f_833da470: a child (w25) whose item's category (w1) is 4, Armor, is refused; Willow
    # Woods asked its host there, nx2/oot_patches.py patch_tunic_menu. A category of 0xfff is none: never refused)
    (0x833DA6A0, 0x7100103F, 0x713FFC3F, "cmp w1,#4 -> cmp w1,#0xfff"),
)


def ips32(records):
    out = bytearray(b"IPS32")
    for offset, data in records:
        out += struct.pack(">IH", offset, len(data)) + data
    return bytes(out + b"EEOF")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("out")
    p.add_argument("--tunics", action="store_true", help="the tunics' patch (TUNIC_WORDS): kinds 8 and 9 through")
    p.add_argument("--exefs", help="a dump's exefs folder: the words at the sites are checked to be the game's")
    a = p.parse_args()
    words = TUNIC_WORDS if a.tunics else WORDS
    if a.exefs:
        import sys
        here = os.path.dirname(os.path.abspath(__file__))
        sys.path.insert(0, os.path.join(here, "..", "..", "nx2"))
        import kit, nso2, nso  # noqa: F401
        main_mod = [m for m in nso.load_exefs(a.exefs) if m.name == "main"][0]
        for at, old, _new, what in words:
            word = struct.unpack_from("<I", main_mod.image, at - MAIN_BASE)[0]
            if word != old:
                raise SystemExit("the game's word at %#x is %08x, not %08x (%s): another build?" % (at, word, old, what))
        print("the game's %d words are as expected" % len(words))
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, BUILD_ID + ".ips")
    with open(path, "wb") as f:
        f.write(ips32([(at - MAIN_BASE + NSO_HEADER, struct.pack("<I", new)) for at, _old, new, _what in words]))
    print("wrote %s: %d instructions" % (path, len(words)))


if __name__ == "__main__":
    main()
