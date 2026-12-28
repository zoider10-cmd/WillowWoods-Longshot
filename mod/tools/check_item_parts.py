# @way2-check suite=rules needs=scene seconds=3 why="every part a shop shelf or a pick-up borrows of another actor is in that actor's pack, and every value set in it is there to set: one that is not is refused, and the seed with it"
"""The parts the shelves and the pick-ups of every item borrow (shops.ts, shelflooks.ts, turns.ts), against the game's
own files, read only.

    python -I -B mod/tools/check_item_parts.py RANDO ROMFS

tools/item_parts.mjs says what they are, from the mod's own code: an item added to a table is asked here with no change.
Longshot refuses a pack that adds a component its donor lacks (content pack.rs DonorLacks) or whose file is in no pack.
"""
import json
import re
import struct
import subprocess
import sys
from pathlib import Path

MOD = Path(__file__).resolve().parents[1]
HEAPS = ("InstanceHeapSize", "PreActorRenderInfoHeapSize")

LOOK = ("FmdbName", "ModelProjectName", "ModelVariationFmabName", "ModelVariationFmabFrame")


def value(node):
    kind, v = node
    if kind == "dict":
        return {k: value(x) for k, x in v.items()}
    if kind == "array":
        return [value(x) for x in v]
    if kind == 0xD2:
        return struct.unpack("<f", v)[0]
    if kind in (0xD1, 0xD3):
        return struct.unpack("<i" if kind == 0xD1 else "<I", v)[0]
    return v


def member(ref):
    """The pack's member a reference names: "?Component/X.bgyml", or a parent's "Work/Component/X.gyml"."""
    ref = ref.lstrip("?")
    return ref[len("Work/"):-len(".gyml")] + ".bgyml" if ref.startswith("Work/") else ref


def merged(pack, name):
    """A file of a pack with what it takes of its parents ($parent), or None: not in the pack. A parent that is not (the
    shared defaults' are in no actor's) is passed over, as Longshot does (needs_of): only what is read here counts."""
    if name not in pack:
        return None
    own = pack[name]
    if "$parent" not in own:
        return own
    up = merged(pack, member(own["$parent"])) or {}
    out = {**up, **own}
    if "Components" in up or "Components" in own:
        out["Components"] = {**up.get("Components", {}), **own.get("Components", {})}
    return out


def at(tree, path):
    for key in path.split("/"):
        if not isinstance(tree, dict) or key not in tree:
            return None
        tree = tree[key]
    return tree


def faults(parts, packs, rows):
    """What is wrong, as words. `packs(actor)`: {member: its tree} or None; `rows`: the game's list of actors."""
    wrong = []

    def component(actor, ref):
        pack = packs(actor)
        if pack is None:
            return "it has no pack"
        params = merged(pack, "Actor/%s.engine__actor__ActorParam.bgyml" % actor)
        name = (params or {}).get("Components", {}).get(ref)
        if not name:
            return "it has no " + ref
        tree = merged(pack, member(name))
        return tree if tree is not None else "%s (%s) is not in its pack" % (ref, name)

    def ask(who, actor, ref, paths):
        got = component(actor, ref)
        if isinstance(got, str):
            wrong.append("%s: %s: %s" % (who, actor, got))
            return
        for path in paths:
            if not isinstance(at(got, path), float):
                wrong.append("%s: %s's %s has no number at %s" % (who, actor, ref, path))

    for who, base, item, ref, donor, paths in parts["borrow"]:
        ask("%s of %s" % (who, item), donor, ref, paths)
        if packs(base) is None:
            wrong.append("%s of %s: its base %s has no pack" % (who, item, base))
    for who, actor, ref, paths in parts["set"]:
        ask(who, actor, ref, paths)
    for who, item, paths in parts["rows"]:
        for path in paths:
            if not isinstance(at(rows.get(item, {}), path), float):
                wrong.append("%s: %s's row has no number at %s" % (who, item, path))
    # (a pose is played by the graph of the actor copied: the shelf's must be the very one the item's pose is made for)
    for who, base, item in parts["graph"]:
        graphs = []
        for actor in (base, item):
            pack = packs(actor) or {}
            graphs.append((merged(pack, "Actor/%s.engine__actor__ActorParam.bgyml" % actor) or {}).get("Components", {}).get("ASRef"))
        if not graphs[0] or graphs[0] != graphs[1]:
            wrong.append("%s: %s plays %s, the pose of %s is for %s" % (who, base, graphs[0], item, graphs[1]))
    # (turns.ts: a pick-up that takes a whole ModelInfo has the row of the item it takes it from, colour and all)
    for item, donor, look in parts["looks"]:
        row = rows.get(donor, {})
        own = {k: row[k] for k in LOOK if row.get(k)}
        if {k: v for k, v in look.items() if v} != own:
            wrong.append("pick-up of %s: its row %s, not %s's %s" % (item, look, donor, own))
    for item in parts["plain"]:
        info = component(item, "ModelInfoRef")
        for anim in (info.get("ModelVariationAnims") or []) if isinstance(info, dict) else []:
            if anim.get("Frame"):
                wrong.append("pick-up of %s: it takes the model's name alone, and shows frame 0 of %s, not %g" % (item, anim["Fmab"], anim["Frame"]))
    # (shelflooks.ts: our models are the small key's and the token's with their one shape changed)
    start, more, like = parts["heaps"]
    for heap in HEAPS:
        have = rows[start][heap] + more
        for item in like:
            if rows[item][heap] > have:
                wrong.append("a shelf's %s (%d) is less than %s's own (%d)" % (heap, have, item, rows[item][heap]))
    return wrong


def main():
    sys.path.insert(1, sys.argv[1])
    import rando_seed as R
    import zstandard as zs
    root = Path(sys.argv[2])
    ds = R.dictionaries(str(root), zs)
    node = Path.home() / "AppData/Local/mise/installs/node/22.23.5/node.exe"
    parts = json.loads(subprocess.run([str(node) if node.is_file() else "node", "--experimental-transform-types", "--no-warnings",
                                       str(MOD / "tools/item_parts.mjs")], check=True, capture_output=True).stdout)
    seen = {}

    class Pack(dict):
        """(each file read when it is asked for)"""
        def __getitem__(self, name):
            v = super().__getitem__(name)
            return value(R.byml_parse(v)[0]) if isinstance(v, (bytes, bytearray, memoryview)) else v

    def packs(actor):
        if actor not in seen:
            path = root / "Pack/Actor" / (actor + ".pack.zs")
            seen[actor] = Pack(R.sarc_read(R.unpack(path.read_bytes(), zs, ds))) if path.is_file() else None
        return seen[actor]

    lists = sorted((root / "RSDB").glob("ActorInfo.Product.*.rstbl.byml.zs"), key=lambda p: int(re.findall(r"\d+", p.name)[0]))
    rows = {r["__RowId"]: r for r in value(R.byml_parse(R.unpack(lists[-1].read_bytes(), zs, ds))[0])}
    wrong = faults(parts, packs, rows)
    for w in wrong:
        print("FAIL", w)
    if wrong:
        return 1
    print("PASS %d parts borrowed for %d items, %d rows, %d poses" % (len(parts["borrow"]), len(parts["items"]),
          sum(bool(r[2]) for r in parts["rows"]), len(parts["graph"])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
