"""A key ring looks like a small key of its dungeon's colour, half as large again (the owner's choices, 2026-12-08:
silver-blue, then "Yes, colour them": a colour for each dungeon, KEYRING_COLOURS; silver-blue for any other).

With Key rings on, a dungeon's ring is its small key of the shuffle, given on Longshot as the dungeon's own pick-up
(DUNGEON_PICKUP: a chest's, a pot's, a Gold Skulltula's). It looked like any small key. Now:
- keyring_design copies the small key's model under each ring's name (keyring_fmdb: its model's name and its file's
  after the project's; the project, its material and its other textures kept, so its animations still fit) with a copy
  of its colour texture turned that dungeon's colour (keyring_colour);
- dungeon_pickup_pack(..., ring=True) gives the ring's actor a ModelInfo of its own (keyring_model_info) naming that
  model (its dungeon's), KEYRING_SCALE times as large; the item's own ModelInfo, the game's small keys', is left as it was;
- keyring_rows makes the rows of the ring's actors in the lists of actors name it too;
- the seed maker makes rings only of its rings' dungeons (ring_counts), at the chests' and Skulltulas' and the pots'.

Game-free: the functions on made-up files.

    python -I -B tests/test_rando_keyring_look.py
"""
import collections
import colorsys
import os
import struct
import sys
import types

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "tools", "rando"))
import rando_seed as S  # noqa: E402

failed = []


def check(ok, what):
    if not ok:
        failed.append(what)
        print("FAIL: " + what)


def main():
    names = ("keyring_design", "keyring_model_info", "keyring_rows", "keyring_colour", "keyring_fmdb", "KEYRING_COLOURS", "KEYRING_SCALE")
    if not all(hasattr(S, n) for n in names):
        print("FAIL: the seed tool gives a key ring no look of its own: it is any small key")
        return 1
    od = collections.OrderedDict
    key, project = S.KEYRING_LOOK

    # ---- the colour: silver-blue, its brightness kept ----
    for rgb in ((150, 120, 60), (40, 30, 20), (230, 210, 120)):
        new = S.keyring_colour(rgb)
        h, s, v = colorsys.rgb_to_hsv(*(c / 255.0 for c in new))
        was = colorsys.rgb_to_hsv(*(c / 255.0 for c in rgb))[2]
        check(abs(h * 360 - S.KEYRING_HUE) < 1 and abs(s - S.KEYRING_SATURATION) < 0.01 and new[2] > new[1] > new[0] and
              abs(v - min(1.0, was * S.KEYRING_VALUE)) < 0.01, "%r is turned %r, not silver-blue of its brightness" % (rgb, new))

    # ---- the model: a copy under the ring's name (made-up names as the small key's file has them) ----
    tex = S.KEYRING_TEX % key.encode()
    fire = S.keyring_fmdb("FireTemple")
    # (bug 275: "Sh" and "Sp" were never made in the world: a name's last letter is of an odd code, as the key's "y")
    check(all(S.keyring_code_fits(code) for code, _, _ in S.KEYRING_COLOURS.values()) and S.keyring_code_fits("Sw") and
          not S.keyring_code_fits("Sh") and not S.keyring_code_fits("Sp") and not S.keyring_code_fits("S") and
          ord(S.KEYRING_FMDB[-1]) % 2 == ord(S.KEYRING_LOOK[0][-1]) % 2,
          "a dungeon's ring has a model name the small key's model file does not find (its last letter of an even code): %r"
          % sorted(code for code, _, _ in S.KEYRING_COLOURS.values() if not S.keyring_code_fits(code)))
    hues = {S.keyring_fmdb(d): S.KEYRING_COLOURS[d][1] for d in S.KEYRING_COLOURS}
    check(S.keyring_fmdb("DodongoCavern") == S.KEYRING_FMDB and len(set(hues)) == len(S.KEYRING_COLOURS) == 8 and
          all(len(f) == len(key) for f in hues) and min(abs(a - b) % 360 for a in hues.values() for b in hues.values() if a != b) >= 20,
          "the dungeons' rings are not each a name and a hue of their own, 20 degrees apart: %r" % hues)
    bfres = (b"FRES\x00\x14\x00" + key.encode() + b"\x00\x00)\x00" + ("%s.%s" % (project, key)).encode() + b"\x00\x17\x00Mt_" + key.encode() +
             b"\x00)\x00Dungeon_SmallKey__Mt_" + key.encode() + b"\x00\x1b\x00" + tex + b"\x00\x1b\x00Mt_" + key.encode() + b"_Nrm\x00")
    bntx = b"BNTX" + tex + b"\x00blocks"
    turned = []
    fake = types.ModuleType("rando_cosmetics")

    def turn(data, change, counts):
        turned.append(change((150, 120, 60)))
        return data.replace(b"blocks", b"BLOCKS")
    fake.turn = turn
    real = sys.modules.get("rando_cosmetics")
    sys.modules["rando_cosmetics"] = fake
    try:
        game = {"Model/%s.%s.bfres.zs" % (project, key): bfres, "Tex/%s.bntx.zs" % tex.decode(): bntx}
        made, size_as = S.keyring_design(lambda rel: game[rel], [S.KEYRING_FMDB, fire, fire])
    finally:
        if real is not None:
            sys.modules["rando_cosmetics"] = real
        else:
            del sys.modules["rando_cosmetics"]
    ring_tex = S.KEYRING_TEX % S.KEYRING_FMDB.encode()
    model_path, texture_path = "Model/%s.%s.bfres" % (project, S.KEYRING_FMDB), "Tex/%s.bntx" % ring_tex.decode()
    fire_model, fire_texture = "Model/%s.%s.bfres" % (project, fire), "Tex/%s.bntx" % (S.KEYRING_TEX % fire.encode()).decode()
    check(set(made) == {model_path, texture_path, fire_model, fire_texture} and
          size_as == {model_path: "Model/%s.%s.bfres" % (project, key), texture_path: "Tex/%s.bntx" % tex.decode(),
                      fire_model: "Model/%s.%s.bfres" % (project, key), fire_texture: "Tex/%s.bntx" % tex.decode()},
          "the ring's files are %r, taking the size table entries %r" % (sorted(made), size_as))
    model = made.get(model_path, b"")
    check(len(model) == len(bfres) and b"\x00" + S.KEYRING_FMDB.encode() + b"\x00" in model and
          ("%s.%s\x00" % (project, S.KEYRING_FMDB)).encode() in model and ring_tex in model and tex not in model,
          "the ring's model does not name itself and its own colour texture: %r" % model)
    check(b"\x17\x00Mt_" + key.encode() + b"\x00" in model and b"Mt_" + key.encode() + b"_Nrm" in model and
          model.count(key.encode()) == bfres.count(key.encode()) - 3,
          "the ring's model changed more than its own two names and its colour texture's (three): its material or project with them")
    fire_colour = S.keyring_colour((150, 120, 60), *S.KEYRING_COLOURS["FireTemple"][1:])
    check(made.get(texture_path) == b"BNTX" + ring_tex + b"\x00BLOCKS" and sorted(turned) == sorted([S.keyring_colour((150, 120, 60)), fire_colour]) and
          fire_colour[0] > fire_colour[1] and fire_colour[0] > fire_colour[2],
          "the rings' colour textures are not the key's turned silver-blue and the Fire Temple's red, once each: %r" % turned)
    check(made.get(fire_model, b"").count(fire.encode()) == 3 and (S.KEYRING_TEX % fire.encode()) in made.get(fire_model, b""),
          "the Fire Temple's ring's model does not name itself and its own texture")
    try:
        S.keyring_design(lambda rel: {**game, "Model/%s.%s.bfres.zs" % (project, key): bfres + bfres}[rel])
        check(False, "a key's model whose names are not as they were does not stop")
    except ValueError:
        pass

    # ---- the ring's actor: a ModelInfo of its own ----
    info = S.MODEL_INFO_FILE % S.SMALL_KEY
    pouch = "Component/PouchContentParam/%s.game__component__PouchContentParam.bgyml" % S.SMALL_KEY
    one = (0xD2, struct.pack("<f", 1.0))
    pack = S.sarc_write(od([
        (S.ACTOR_FILE % S.SMALL_KEY, S.byml_build(("dict", od([("Components", ("dict", od([
            ("ModelInfoRef", ("string", "?" + info)), ("PouchContentRef", ("string", "?" + pouch))])))])), 7)),
        (info, S.byml_build(("dict", od([("DebugModelScale", ("dict", od((a, one) for a in "XYZ"))), ("FmdbName", ("string", key)),
                                         ("ModelProjectName", ("string", project))])), 7)),
        (pouch, S.byml_build(("dict", od([("PouchActor", ("string", S.ACTOR_REF % S.SMALL_KEY))])), 7))]))
    ring = S.DUNGEON_PICKUP % (S.SMALL_KEY, "Dungeon_Water")
    water = S.keyring_fmdb("WaterTemple")
    files = S.sarc_read(S.dungeon_pickup_pack(S.SMALL_KEY, pack, ring, ring=water))
    own = S.MODEL_INFO_FILE % ring
    actor = S.byml_parse(files[S.ACTOR_FILE % ring])[0][1]["Components"][1]
    check(actor.get("ModelInfoRef") == ("string", "?" + own) and actor.get("PouchContentRef") == ("string", "?" + S.OWN_POUCH % ring),
          "the ring's actor does not name a ModelInfo of its own and its own pouch file: %r" % (actor,))
    if own in files:
        mine = S.byml_parse(files[own])[0][1]
        scale = [struct.unpack("<f", mine["DebugModelScale"][1][a][1])[0] for a in "XYZ"]
        check((mine["FmdbName"][1], mine["ModelProjectName"][1]) == (water, project) and scale == [S.KEYRING_SCALE] * 3 and
              S.KEYRING_SCALE == 1.5, "the ring's model is %s of %s at %r" % (mine["FmdbName"][1], mine["ModelProjectName"][1], scale))
    else:
        check(False, "the ring's pack has no ModelInfo of its own")
    check(S.byml_parse(files[info])[0][1]["FmdbName"][1] == key, "the small key's own ModelInfo was changed: every small key would be a ring")
    plain = S.sarc_read(S.dungeon_pickup_pack(S.SMALL_KEY, pack, ring))
    check("ModelInfoRef" not in S.byml_parse(plain[S.ACTOR_FILE % ring])[0][1]["Components"][1] and own not in plain,
          "a dungeon's own small key that is no ring shows the ring")

    # ---- the rows ----
    def row(name, model):
        return ("dict", od([("FmdbName", ("string", model)), ("ModelProjectName", ("string", project)), ("__RowId", ("string", name))]))
    table = S.byml_build(("array", [row(S.SMALL_KEY, key), row(ring, key), row("Rando_Fall_" + ring, key)]), 7)
    rows = {r[1]["__RowId"][1]: r[1]["FmdbName"][1] for r in S.byml_parse(S.keyring_rows(table, {ring: water, "Rando_Fall_" + ring: water}))[0][1]}
    check(rows == {S.SMALL_KEY: key, ring: water, "Rando_Fall_" + ring: water}, "the rows name %r" % rows)

    # ---- the seed maker: rings only of its rings' dungeons, at every place their pick-ups are made ----
    source = open(S.__file__, encoding="utf-8").read()
    check("rings = {DUNGEON_PICKUP % (SMALL_KEY, d): keyring_fmdb(d) for d in ring_counts}" in source, "the rings are not the dungeons' of ring_counts, each its own")
    check(source.count("ring=rings.get(key))") == 2, "the chests' and Skulltulas' and the pots' dungeon pick-ups are not both made rings")
    check(source.count("((MODEL_INFO_FILE % key,) if key in rings else ())") == 2, "a ring's own ModelInfo is not given a size table entry")
    check("ring_names.values())" in source.split("def main")[1] and "pot_size_as.update(size_as)\n            folder" in source,
          "the ring's model and texture are not written with their size table entries")
    print("FAIL" if failed else "PASS: a key ring is a small key of its dungeon's colour, half as large again")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
