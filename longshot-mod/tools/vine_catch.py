"""Writes the Hookshot's catch over the vines of Lake Hylia's dead tree into a seed's mod: the Hookshot or the Longshot
shot at the vines pulls Link up and he holds on to them, the game's own way (HookshotStings, HookshotMove, ClimbWait).

  python -I tools/vine_catch.py <the game's romfs> <the seed mod's folder>

What was found in the game, 2026-12-06 (Longshot 4.0, the owner's save at the tree, shots driven from the ground at
60 fps; share/research-hookshot-hits.md):
- The tip reaches the vine sheet (an impact puff) and comes back with no pull and no bounce (Link: HookshotShoot,
  then HookshotCatch), whatever the baked collision's material table says: every entry tagged StickHookshot, then every
  entry made Grass/Vine with the tag, changed nothing for the vines, while the trunk's wood beside them then pulled.
  (Willow Woods's own remedy, the climbing boxes' AirWall tagged: the marker turns green and nothing more here.)
- The game has a plate exactly over the vine sheet, FldObj_AirWall_Hookshot: a box only the Hookshot's tip hits, there
  until the Water Temple's room 7 (the Longshot's chest) is walked into, to stop the Hookshot. Every seed takes it out
  (Willow Woods's TREE_WALL).
- The same plate put back as a catch pulls Link: with a material the tip sticks to (Wall_StickHookshot) he is pulled
  to it; while only the tip hits it he then drops and hangs under the vines; once it is solid for him too and
  Grass/Vine (the game's climbable ivy's material), he holds on where he arrives and climbs to the top.

So the plate goes back at its own place, there always, as an actor of its own (CATCH): the game's other plates of this
kind (the Fire Temple's, Death Mountain Crater's...) stay what they are. Its pack is the plate's with five files of its
own (the actor, its physics, its controller set, its body without "only the Hookshot hits it", its box of Grass/Vine
that the Hookshot sticks to); it has the plate's rows in the game's lists of actors, and entries in the size table.

Read with tools/rando/rando_seed.py's readers and written into the seed's mod on this PC: made from the game, so it
never leaves the PC.
"""
import collections
import importlib.util
import os
import sys

WALL = "FldObj_AirWall_Hookshot"
CATCH = "FldObj_AirWall_HookshotCatch"
WALL_FLAG = "WaterTemple_Room07_00"
MAPS = tuple("Banc/HyruleField/HyruleField_%s_Dynamic.bcett.byml.zs" % age for age in ("Adult", "Child"))
PACK = "Pack/Actor/%s.pack.zs"
ACTOR = "Actor/%s.engine__actor__ActorParam.bgyml"
PHYSICS = "Component/Physics/%s.engine__component__PhysicsParam.bgyml"
SET = "Phive/ControllerSetParam/%s.phive__ControllerSetParam.bgyml"
BODY = "Phive/RigidBodyEntityParam/%s.phive__RigidBodyEntityParam.bgyml"
WALL_SHAPE = "Phive/ShapeParam/FldObj_AirWall_Player_GenerateNavMesh_Body_0.phive__ShapeParam.bgyml"
SHAPE = "Phive/ShapeParam/%s_Body_0.phive__ShapeParam.bgyml" % CATCH
PRESETS = ("Material_Grass_Vine", "Wall_StickHookshot")
SIZE_TABLE = "System/Resource"   # (the folder of the seed's ResourceSizeTable.*.rsizetable.zs)


def work(path):
    """a pack's file as other files name it (Work/..., its .bgyml a .gyml)"""
    return "Work/" + path.replace(".bgyml", ".gyml")


def catch_files(files, parse, build):
    """the plate's pack ({name: bytes}, in order) as the catch's: (its files, the names that are its own). ValueError
    when the pack is not the one known."""
    out = collections.OrderedDict((n, d) for n, d in files.items() if n not in (ACTOR % WALL, PHYSICS % WALL, SET % WALL, BODY % WALL))
    try:
        actor, v = parse(files[ACTOR % WALL])
        if actor[1]["Components"][1]["PhysicsRef"][1] != "?" + PHYSICS % WALL:
            raise ValueError("the plate's actor names another physics file")
        actor[1]["Components"][1]["PhysicsRef"] = ("string", "?" + PHYSICS % CATCH)
        out[ACTOR % CATCH] = build(actor, v)
        physics, v = parse(files[PHYSICS % WALL])
        if physics[1]["ControllerSetPath"][1] != work(SET % WALL):
            raise ValueError("the plate's physics names another controller set")
        physics[1]["ControllerSetPath"] = ("string", work(SET % CATCH))
        out[PHYSICS % CATCH] = build(physics, v)
        cset, v = parse(files[SET % WALL])
        body_ref, shape_ref = cset[1]["RigidBodyEntityNamePathAry"][1][0][1], cset[1]["ShapeNamePathAry"][1][0][1]
        if body_ref["FilePath"][1] != work(BODY % WALL) or shape_ref["FilePath"][1] != work(WALL_SHAPE):
            raise ValueError("the plate's controller set names another body or shape")
        body_ref["FilePath"], shape_ref["FilePath"] = ("string", work(BODY % CATCH)), ("string", work(SHAPE))
        out[SET % CATCH] = build(cset, v)
        body, v = parse(files[BODY % WALL])
        if body[1].pop("EnableSubLayerHitMask", ("", ""))[1] != "HitOnlyHookshot":
            raise ValueError("the plate's body is not the one only the Hookshot hits")
        out[BODY % CATCH] = build(body, v)
        shape, v = parse(files[WALL_SHAPE])
        boxes = shape[1]["Box"][1]
        if len(boxes) != 1:
            raise ValueError("the plate's shape is not one box")
        boxes[0][1]["MaterialPresets"] = ("array", [("string", p) for p in PRESETS])
        out[SHAPE] = build(shape, v)
    except (KeyError, IndexError, TypeError) as e:
        raise ValueError("the plate's pack is not the one known (%r)" % e)
    return out, [ACTOR % CATCH, PHYSICS % CATCH, SET % CATCH, BODY % CATCH, SHAPE]


def catch_placed(seed_map, game_map):
    """the seed's map (a byml_parse tree, changed in place) with the game's plate at the tree (game_map's: the WALL that
    waits for WALL_FLAG) put in as the CATCH, there always; a map that still has the plate has it made the catch.
    ValueError: the game's map has not that one plate, or the seed's map has the catch already."""
    is_wall = lambda a: (a[1].get("Gyaml", ("", ""))[1] == WALL and a[1].get("Presence", ("", {}))[0] == "dict"
                         and a[1]["Presence"][1].get("FlagName", ("", ""))[1] == WALL_FLAG)
    walls = [a for a in game_map[1]["Actors"][1] if is_wall(a)]
    if len(walls) != 1:
        raise ValueError("%d plates by %s in the game's map, not 1" % (len(walls), WALL_FLAG))
    actors = seed_map[1]["Actors"][1]
    if any(a[1].get("Gyaml", ("", ""))[1] == CATCH for a in actors):
        raise ValueError("the seed's map has the catch already")
    node = ("dict", collections.OrderedDict((k, v) for k, v in walls[0][1].items() if k != "Presence"))
    node[1]["Gyaml"] = ("string", CATCH)
    actors[:] = [a for a in actors if not is_wall(a)] + [node]


def catch_rows(table):
    """one of the game's lists of actors (a byml_parse tree: its rows) with the plate's row copied for the catch; the
    rows as they were where the list has no row of the plate, or has the catch's"""
    by = {r[1]["__RowId"][1]: r for r in table[1]}
    if WALL not in by or CATCH in by:
        return table
    row = ("dict", collections.OrderedDict(by[WALL][1]))
    row[1]["__RowId"] = ("string", CATCH)
    return (table[0], sorted(table[1] + [row], key=lambda r: r[1]["__RowId"][1]))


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
    """writes the catch into <seed_dir>/romfs: its pack, the two maps, the lists of actors, the size table. Each file is
    read from the seed's own copy when it has one, else the game's. Nothing is written unless every part can be made.
    Returns the files written (their paths in the romfs)."""
    import zstandard as zs
    rs = _rando_seed(rando)
    dicts = rs.dictionaries(romfs, zs)
    out_root = os.path.join(seed_dir, "romfs")
    game = lambda rel: rs.unpack(open(os.path.join(romfs, *rel.split("/")), "rb").read(), zs, dicts)
    seed_path = lambda rel: os.path.join(out_root, *rel.split("/"))
    newest = lambda rel: rs.unpack(open(seed_path(rel), "rb").read(), zs, dicts) if os.path.isfile(seed_path(rel)) else game(rel)
    made, sizes, packs = collections.OrderedDict(), {}, {}
    files, own = catch_files(rs.sarc_read(game(PACK % WALL)), rs.byml_parse, rs.byml_build)
    made[PACK % CATCH] = rs.sarc_write(files)
    packs[(PACK % CATCH)[:-3]] = len(made[PACK % CATCH])
    for rel in MAPS:
        tree, version = rs.byml_parse(newest(rel))
        catch_placed(tree, rs.byml_parse(game(rel))[0])
        made[rel] = rs.byml_build(tree, version)
        sizes[rel[:-3]] = len(made[rel])
    tables = {}
    for kind in rs.SHOP_TABLES:
        name = next(n for n in sorted(os.listdir(os.path.join(romfs, "RSDB"))) if n.startswith(kind + ".") and ".byml" in n.lower())
        rel = "RSDB/" + name
        tree, version = rs.byml_parse(newest(rel))
        rows = catch_rows(tree)
        if rows is not tree:
            made[rel] = rs.byml_build(rows, version)
            tables[rel[:-3] if rel.lower().endswith(".zs") else rel] = len(made[rel])
    if not tables:
        raise ValueError("none of the game's lists of actors has the plate's row")
    folder = seed_path(SIZE_TABLE)
    table_name = next((n for n in sorted(os.listdir(folder)) if n.lower().endswith(".rsizetable.zs")), None) if os.path.isdir(folder) else None
    if table_name is None:
        raise ValueError("the seed's mod has no size table")
    rel = SIZE_TABLE + "/" + table_name
    tbl = rs.unpack(open(seed_path(rel), "rb").read(), zs, dicts)
    tbl = rs.size_table_add_each(tbl, [(path, rs.size_entry(size, rs.PACK_EXTRA)) for path, size in packs.items()])
    tbl = rs.size_table_add(tbl, own)
    tbl = rs.size_table_update(rs.size_table_update(tbl, sizes), tables, rs.SHOP_EXTRA)
    made[rel] = tbl
    for rel, data in made.items():
        os.makedirs(os.path.dirname(seed_path(rel)), exist_ok=True)
        with open(seed_path(rel), "wb") as f:
            f.write(zs.ZstdCompressor(level=9).compress(data) if rel.lower().endswith(".zs") else data)
    return list(made)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    for rel in write(sys.argv[1], sys.argv[2]):
        print("wrote %s" % rel)
