"""Writes the fixed ring of the Water Temple's gate into a seed's mod: the Hookshot then switches it on, the game's own
way (its cutscene, the pillars, the gate).

  python -I tools/ring_fix.py <the game's romfs> <the seed mod's folder>

The ring over the gate at Lake Hylia's bottom (Obj_LakeHrl_SwitchHit_A_01) turns on for a Hookshot's hit alone, and its
hit zone ("Tgt") is its solid body's own size but for 0.10 m in front: the Hookshot's tip is stopped by the body and
bounces before its attack is ever counted inside those 0.10 m, in Longshot and in Willow Woods alike. Seen in the game
2026-12-06 (Longshot 4.0, the owner's save at the shut gate, a shot 0.1 m from the ring's middle): with the game's
file the tip bounces at 60, 90 and 240 fps; with the zone's front cylinder 1.4 m long in place of 0.42 (the same
width, so the aim must still be on the ring) one shot plays the cutscene and opens the gate, at 90 and 240 fps.
Not the cause, each tried: the aim, the frame rate, the order of the body's materials, the "nothing in the way" check
(off for the ring and the tip), the story's flags (the lake's logic lets the ring be hit exactly when the Iron Boots
are on).

Only numbers of the pack's shape file change, so its size stays and the resource size table needs no new entry. The
pack is read with tools/rando/rando_seed.py's readers and written into the seed's mod on this PC: it is made from the
game, so it never leaves the PC.
"""
import importlib.util
import os
import struct
import sys

PACK = "Pack/Actor/Obj_LakeHrl_SwitchHit_A_01.pack.zs"
SHAPE = "Phive/ShapeParam/Obj_LakeHrl_SwitchHit_A_01__Tgt.phive__ShapeParam.bgyml"
HALF = 0.7          # the front cylinder's new half length, metres (the game's: 0.2113)
FLOAT = 210         # (a BYML float's type byte, as rando_seed.byml_parse keeps it)


def deepen(tree, half=HALF):
    """the hit zone's shape (a byml_parse tree) with its widest cylinder, the front one, `half` long each way from its
    middle: changed in place; returns its half length before. ValueError when the shape is not the one known."""
    root = tree[1] if tree[0] == "dict" else None
    cylinders = root.get("Cylinder") if root else None
    if not cylinders or cylinders[0] != "array" or len(cylinders[1]) != 2:
        raise ValueError("the ring's hit zone is not the two cylinders known")
    number = lambda node: struct.unpack("<f", node[1])[0]
    front = max(cylinders[1], key=lambda c: number(c[1]["Radius"]))[1]
    a, b = front["CenterA"][1], front["CenterB"][1]
    before = number(b["Y"])
    if number(a["Y"]) != -before or not 0.1 < before < half - 0.01 or any(abs(number(end[k])) > 1e-4 for end in (a, b) for k in "XZ"):
        raise ValueError("the ring's front cylinder is not the one known (its ends: %r, %r)" % (number(a["Y"]), before))
    a["Y"], b["Y"] = (FLOAT, struct.pack("<f", -half)), (FLOAT, struct.pack("<f", half))
    return before


def _rando_seed(rando):
    here = os.path.dirname(os.path.abspath(__file__))
    rando = rando or os.path.normpath(os.path.join(here, "..", "..", "tools", "rando"))
    rs = sys.modules.get("rando_seed")
    if rs is None:
        spec = importlib.util.spec_from_file_location("rando_seed", os.path.join(rando, "rando_seed.py"))
        rs = importlib.util.module_from_spec(spec)
        sys.path.insert(0, rando)
        sys.modules["rando_seed"] = rs
        spec.loader.exec_module(rs)
    return rs


def write(romfs, seed_dir, rando=None):
    """writes the fixed pack into <seed_dir>/romfs (from the seed's own copy of the pack when it has one, else the
    game's); returns the file written"""
    import zstandard as zs
    rs = _rando_seed(rando)
    out = os.path.join(seed_dir, "romfs", *PACK.split("/"))
    src = out if os.path.isfile(out) else os.path.join(romfs, *PACK.split("/"))
    with open(src, "rb") as f:
        files = rs.sarc_read(rs.unpack(f.read(), zs, rs.dictionaries(romfs, zs)))
    tree, version = rs.byml_parse(files[SHAPE])
    deepen(tree)
    files[SHAPE] = rs.byml_build(tree, version)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "wb") as f:
        f.write(zs.ZstdCompressor(level=9).compress(rs.sarc_write(files)))
    return out


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    print("wrote %s" % write(sys.argv[1], sys.argv[2]))
