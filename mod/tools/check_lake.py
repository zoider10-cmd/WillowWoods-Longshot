# @way2-check suite=rules needs=scene seconds=? why="Lake Hylia's two Hookshot fixes against the game's files: what is served differs from the game's in the values meant only, and no other actor shares what they change"
"""Lake Hylia's Hookshot fixes against the game's own files, without the game running. Pass the frozen rando folder
and the local romfs (read only; nothing is written):

    python -I -B mod/tools/check_lake.py <tools/rando> <the game's romfs>

The ring over the Water Temple's gate (make_fixes.ring_patch): its patch is two `set` ops on the front cylinder of the
hit zone's shape; applied as Longshot applies them, the shape differs from the game's in those two ends alone (0.2113
to 0.7, the radius as it was) and is written no longer than before; every other file of the pack is the game's; the
shape is in no other actor's pack (a key patch goes into every pack that carries its file), and the ring is placed at
the lake alone.

The catch over the dead tree's vines (make_fixes.vine_plate, vine_known; the actor is src/fixcheck.ts VINE, made by
Longshot on the player's PC): the game's plate's pack is the one known; the two values VINE changes are each reached
through a file another file names, so Longshot changes the catch's own copies: the plate's body (its own pack's
alone) and its box's shape (shared with two other actors' packs) stay the game's; "Default", the catch's mask, is one
the game's own bodies name; in each age's Hyrule Field map the ops are three `set`s of the one plate at the tree (its
actor, its Presence's formula and negation), which applied give the made file; every other placement, the plate's 23
others among them, is the game's.
"""
import os
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(1, sys.argv[1])
import make_fixes as maker
import rando_seed as R
import zstandard as zs

root = Path(sys.argv[2])
ds = R.dictionaries(str(root), zs)
read = lambda rel: R.unpack((root / rel).read_bytes(), zs, ds)
packs = sorted(p.name for p in (root / "Pack" / "Actor").glob("*.pack.zs"))
assert len(packs) > 1000, "the game's actor packs were not found under %s" % root


def carriers(member):
    """the actor packs that carry a file of this path"""
    out = []
    for name in packs:
        raw = read("Pack/Actor/" + name)
        if member.encode() in raw and member in R.sarc_read(raw):
            out.append(name[:-len(".pack.zs")])
    return out


def placed(actor):
    """{map file: how many placements of the actor}"""
    out = {}
    for path in sorted((root / "Banc").rglob("*.bcett.byml.zs")):
        raw = read(path.relative_to(root).as_posix())
        if actor.encode() in raw:
            n = sum(1 for a in R.byml_parse(raw)[0][1]["Actors"][1] if a[1].get("Gyaml", ("", ""))[1] == actor)
            if n:
                out[path.name] = n
    return out


# ---- the ring
pack = read(maker.RING_PACK)
patch = maker.ring_patch(R, pack)
assert patch["target"] == maker.RING_SHAPE and [op["path"] for op in patch["ops"]] == ["Cylinder/1/CenterA/Y", "Cylinder/1/CenterB/Y"], patch
assert [op["value"] for op in patch["ops"]] == [-0.7, 0.7] and all(op["op"] == "set" and op["type"] == "float" for op in patch["ops"])
parts = R.sarc_read(pack)
tree, version = R.byml_parse(parts[maker.RING_SHAPE])
changed = maker.key_ops_changes(tree, patch["ops"])
assert sorted(changed) == ["Cylinder/1/CenterA/Y", "Cylinder/1/CenterB/Y"], changed
for path, (was, now) in changed.items():
    assert abs(abs(was) - 0.2113) < 1e-4 and abs(abs(now) - 0.7) < 1e-6 and (was < 0) == (now < 0), (path, was, now)
front = tree[1]["Cylinder"][1][1][1]
radius = struct.unpack("<f", front["Radius"][1])[0]
assert abs(radius - 0.5212) < 1e-4, radius   # (the zone no wider: the aim must still be on the ring)
# (the shape as served: the same tree with the two floats written over; no key or string added, so no longer)
import copy
after = copy.deepcopy(tree)
for op in patch["ops"]:
    end = after[1]["Cylinder"][1][1][1][op["path"].split("/")[2]][1]
    end["Y"] = (maker.BYML_FLOAT, struct.pack("<f", op["value"]))
served = R.byml_build(after, version)
assert len(served) == len(R.byml_build(tree, version)), "the patched shape is written longer"
assert maker.key_ops_changes(R.byml_parse(served)[0], []) == {} and R.byml_parse(served)[0] == after
assert carriers(maker.RING_SHAPE) == ["Obj_LakeHrl_SwitchHit_A_01"], "another actor's pack carries the ring's hit zone"
ring_places = placed("Obj_LakeHrl_SwitchHit_A_01")
assert ring_places == {"HyruleField_Adult_Static.bcett.byml.zs": 1, "HyruleField_Child_Static.bcett.byml.zs": 1}, ring_places
print("ring: 2 values of 1 file of 1 pack (%d files in it); placed %d times, at the lake only" % (len(parts), sum(ring_places.values())))

# ---- the vines
WALL, FLAG = R.TREE_WALL
plate_pack = read(maker.VINE_PACK)
maker.vine_known(R, plate_pack)
(body_path, body), (shape_path, shape) = maker.vine_files(R, plate_pack)
assert body[1]["EnableSubLayerHitMask"] == ("string", maker.VINE_HITS[0])
assert [p[1] for p in shape[1]["Box"][1][0][1]["MaterialPresets"][1]] == ["Material_AirWall_All"], "the plate's box is not the wall's own material"
# (each value is reached through `FilePath`, a file the controller set names: a copy's own files are changed, never
#  a file of the game's by its own path)
for path in (maker.VINE_BODY_PATH, maker.VINE_BOX_PATH):
    assert path.startswith("ControllerSetPath/") and path.count("/FilePath/") == 1, path
assert carriers(body_path) == [WALL], "another actor's pack carries the plate's body"
shared = carriers(shape_path)
assert shared == [WALL, "FldObj_AirWall_Player_GenerateNavMesh", "FldObj_AirWall_Player_GenerateNavMesh_Dynamic"], shared
masks = {}
for name in packs:
    raw = read("Pack/Actor/" + name)
    if b"Phive/RigidBodyEntityParam/" in raw:
        for member, data in R.sarc_read(raw).items():
            if member.startswith("Phive/RigidBodyEntityParam/") and member not in masks:
                masks[member] = R.byml_parse(data)[0][1].get("EnableSubLayerHitMask", ("", None))[1]
named = sum(1 for v in masks.values() if v == maker.VINE_HITS[1])
assert named >= 5 and masks[body_path] == maker.VINE_HITS[0], "%r is not a mask the game's own bodies name" % maker.VINE_HITS[1]
plates = placed(WALL)
assert sum(plates.values()) == 25 and all(plates.get(Path(rel).name) == 1 for rel in R.TREE_WALL_FILES), plates
catch = maker.vine_name(R)
typed = []
for rel in R.TREE_WALL_FILES:
    was = read(rel)
    now = maker.vine_plate(R, was, catch)
    ops = maker.placement_ops(R, was, now)   # (every placement and every other key of the file compared)
    assert len({op["hash"] for op in ops}) == 1 and sorted((op["op"], op["path"], op["value"]) for op in ops) == [
        ("set", "Gyaml", catch), ("set", "Presence/FlagName", R.ALWAYS_EXP), ("set", "Presence/IsNegation", False)], ops
    maker.ops_check(R, was, now, ops)
    node, = [a for a in R.byml_parse(was)[0][1]["Actors"][1] if "0x%016x" % struct.unpack("<Q", a[1]["Hash"][1])[0] == ops[0]["hash"]]
    assert node[1]["Gyaml"][1] == WALL and node[1]["Presence"][1]["FlagName"][1] == FLAG
    at = [struct.unpack("<f", v[1])[0] for v in node[1]["Translate"][1]]
    assert [round(v, 1) for v in at] == [-196.3, 144.8, 515.4], at   # (over the vines; its foot 13 m above the ground there)
    typed.append({"target": rel, "placements": ops})
vine = maker.vine_made(R, typed, catch)
print("vines: the catch %s, a copy of %s (%d files); 2 of its %d placements made the catch, 3 ops each; %d bodies of the game's name the mask %s; the box's shape is in %d packs"
      % (catch, WALL, len(R.sarc_read(plate_pack)), sum(plates.values()), named, maker.VINE_HITS[1], len(shared)))
print("PASS")
