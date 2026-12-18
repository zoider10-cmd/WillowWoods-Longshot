"""Stage D's differential test: the shops as the mod makes them inside Longshot against the frozen Python, seed by seed.

For each case (the mod's cut settings with Shops on, on several seed numbers; the owner's settings whole; Shops' other
modes; the harness's regression case shops-any-price-11):
  1. the frozen seed maker (tools/rando at Hookshot ef7532a2, a private copy under --work with PLACEMENT = 64) writes the
     seed's game files into a private game folder (<case>/mods/rando-seed/romfs);
  2. tools/diff_shops.ts shelves: makeSeed (no giftsOut: Python's seed) and the worker's shelves of it (pipe.ts shopsOf);
  3. this script exports what the entry reads of the game for them (the ActorInfo and PouchActorInfo rows, the items'
     ModelInfo, the packs and map files, decompressed) into the case folder;
  4. tools/diff_shops.ts plan: the entry's plan (shops.ts planShops) and the values the content module declares;
  5. each shelf compared with what Python wrote: its ActorInfo and PouchActorInfo rows (the mod's rows patch: a copy of
     the item's row with the plan's paths set), its price (PriceParam), its model (ModelInfo), its pose, its size; each
     shelf placement (which, its actor, Y, Rotate, Scale) and bundle board (Y) of the map files; each goods list's
     entries sold (the shelf actor, stock, Release and its flag, the keys kept).
The mod's differences by design (shops.ts's head: no Scale key, no ActorNameRef, no item table entries, no hold offset,
no tiers) are left out of the comparison and counted apart.

Everything made is made from the game: it stays under --work (in %TEMP%) and is deleted unless --keep.

  python -I mod/tools/diff_shops.py --hookshot <Hookshot-longshot-mod checkout> --work <%TEMP% folder> --node <node.exe>
      [--harness <way2-port-harness/harness>] [--jobs 4] [--only a,b] [--keep]
"""
import argparse
import concurrent.futures
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from diff_checks import FROZEN, archive, options  # noqa: E402

CUT_SEEDS = [11, 31] + list(range(101, 115))
OWNER_SEEDS = [1200901882, 12, 7]
MODES = [("any", ["rando_shops=2"], [21, 22]), ("tens", ["rando_shops=3"], [23]), ("four", ["rando_shop_shelves=0"], [24, 25])]
REGRESSION = ["shops-any-price-11"]
SHELF = re.compile(r"^Shop_Rando_[a-z]+_\d+$")
POSE = ("ASInfoRef", "ASRef", "AnimationRef")
KNOWN_POSE = ("Item_Gauntlet_Silver", "Item_Gauntlet_Gold")
MAGIC_MARKS = ("ExpansionAvility", "MPMax")


def cases(a):
    cut = [l for l in options(a.node, "cut") if not l.startswith("rando_shops=")] + ["rando_shops=1"]
    owner = options(a.node, "owner")
    out = {}
    for s in CUT_SEEDS:
        out["cut-%d" % s] = cut + ["rando_seed=%d" % s]
    for s in OWNER_SEEDS:
        out["owner-%d" % s] = owner + ["rando_seed=%d" % s]
    for name, more, seeds in MODES:
        keys = {m.split("=")[0] for m in more}
        for s in seeds:
            out["%s-%d" % (name, s)] = [l for l in cut if l.split("=")[0] not in keys] + more + ["rando_seed=%d" % s]
    if a.harness:
        sys.path.insert(0, a.harness)
        from common import load_cases
        reg = load_cases()
        for name in REGRESSION:
            out[name] = reg[name][0]
    return out


def python_side(a, rando, name, lines):
    game = os.path.join(a.work, "games", name)
    shutil.rmtree(game, ignore_errors=True)
    os.makedirs(game)
    with open(os.path.join(game, "hookshot_options.ini"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")
    t = time.perf_counter()
    done = subprocess.run([sys.executable, "-I", "-B", os.path.join(rando, "rando_seed.py"), a.romfs, "--game", game],
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    with open(os.path.join(game, "py.log"), "w", encoding="utf-8") as f:
        f.write(done.stdout)
    print("python %s: exit %s in %.0f s" % (name, done.returncode, time.perf_counter() - t), flush=True)
    return game


# ---- the game's and Python's files, as JSON ----

class Game:
    def __init__(self, R, romfs):
        import zstandard
        self.R, self.romfs, self.zs = R, romfs, zstandard
        self.dicts = R.dictionaries(romfs, zstandard)

    def raw(self, rel, root=None):
        path = os.path.join(root or self.romfs, *rel.split("/"))
        if not os.path.isfile(path):
            return None
        data = open(path, "rb").read()
        return self.R.unpack(data, self.zs, self.dicts) if rel.endswith(".zs") else data

    def table(self, kind, root=None):
        folder = os.path.join(root or self.romfs, "RSDB")
        n = next(n for n in sorted(os.listdir(folder)) if n.startswith(kind + ".") and ".byml" in n.lower())
        return self.R.byml_parse(self.raw("RSDB/" + n, root))[0]


def js(node):
    """a BYML node as JSON: floats as float32's value, ints as ints, bools as bools, 64-bit as 16 hex digits"""
    k, v = node
    if k == "dict":
        return {a: js(b) for a, b in v.items()}
    if k == "array":
        return [js(b) for b in v]
    if k == "string":
        return v
    if isinstance(v, (bytes, bytearray)):
        if k == 0xD0:
            return struct.unpack("<I", v)[0] != 0
        if k == 0xD2:
            return struct.unpack("<f", v)[0]
        if k == 0xD1:
            return struct.unpack("<i", v)[0]
        if k == 0xD3:
            return struct.unpack("<I", v)[0]
        if len(v) == 8:
            return "%016x" % struct.unpack("<Q", v)[0]
        if k == 0xD6:
            return struct.unpack("<d", v)[0]
    return v


def merged(R, files, name):
    """a pack's file merged over its parents in the pack, "$parent" left out"""
    out, seen = {}, set()
    while name and name in files and name not in seen:
        seen.add(name)
        tree = js(R.byml_parse(files[name])[0])
        for k, v in tree.items():
            if k != "$parent" and k not in out:
                out[k] = v
        p = tree.get("$parent")
        name = R.ref_file(p) if isinstance(p, str) and p else None
    return out


def export(g, case):
    """what the entry reads of the game for the case's shelves, into the case folder"""
    with open(os.path.join(case, "ts-shelves.json"), encoding="utf-8") as f:
        shops = json.load(f)["shops"]
    if not shops:
        return
    R = g.R
    rows = {}
    for kind in ("ActorInfo", "PouchActorInfo"):
        rows[kind] = {r["__RowId"]: r for r in js(g.table(kind))}
    with open(os.path.join(case, "game-rows.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f)
    raw = os.path.join(case, "raw")

    def put(rel):
        data = g.raw(rel)
        if data is None:
            return None
        path = os.path.join(raw, *rel[:-3].split("/") if rel.endswith(".zs") else rel.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(data)
        return data

    comps, poses = {}, {}
    fit = shops["fit"]
    actors = set()
    for _, _, _, item, _, _ in shops["shelves"]:
        actors.add(item)
        actors.add(fit["modelAs"].get(item, item))
    for actor in sorted(actors):
        data = put("Pack/Actor/%s.pack.zs" % actor)
        if data is None:
            continue
        files = R.sarc_read(data)
        ref = None
        for _, tree, _ in R.actor_chain(actor, files):
            ref = tree[1].get("Components", ("dict", {}))[1].get("ModelInfoRef")
            if ref and ref[1]:
                break
        if ref and ref[1] and R.ref_file(ref[1]) in files:
            comps["%s|ModelInfo" % actor] = merged(R, files, R.ref_file(ref[1]))
        poses[actor] = sorted({k for _, tree, _ in R.actor_chain(actor, files) for k in POSE
                               if tree[1].get("Components", ("dict", {}))[1].get(k, ("string", ""))[1]})
    with open(os.path.join(case, "game-components.json"), "w", encoding="utf-8") as f:
        json.dump(comps, f)
    with open(os.path.join(case, "game-poses.json"), "w", encoding="utf-8") as f:
        json.dump(poses, f)
    for shop in shops["shops"]:
        for rel in shop["files"]:
            put(rel)
        for param in shop["params"]:
            for k in (param, param + "_Child", param + "_Adult", fit["potionKeeper"]):
                put("Pack/Actor/%s.pack.zs" % k)


def python_facts(g, case):
    """what Python wrote of the shops, as JSON"""
    R = g.R
    root = os.path.join(case, "mods", "rando-seed", "romfs")
    out = {"rows": {}, "packs": {}, "places": [], "boards": [], "goods": []}
    for kind in ("ActorInfo", "PouchActorInfo"):
        out["rows"][kind] = {r["__RowId"]: r for r in js(g.table(kind, root)) if SHELF.match(r["__RowId"])}
    packs = os.path.join(root, "Pack", "Actor")
    for n in sorted(os.listdir(packs)):
        name = n[:-len(".pack.zs")]
        if SHELF.match(name):
            files = R.sarc_read(g.raw("Pack/Actor/" + n, root))
            comps = js(R.byml_parse(files["Actor/%s.engine__actor__ActorParam.bgyml" % name])[0])["Components"]
            table = merged(R, files, R.ref_file(comps["GameParameterTableRef"]))
            price = merged(R, files, R.ref_file(table["Components"]["PriceParam"]))
            out["packs"][name] = {"price": price.get("BuyingPrice"), "model": merged(R, files, R.ref_file(comps["ModelInfoRef"])),
                                  "pose": sorted(k for k in POSE if k in comps), "table": sorted(table["Components"])}
        elif name.startswith("Npc_") and "Shop" in name:
            files = R.sarc_read(g.raw("Pack/Actor/" + n, root))
            for member, data in sorted(files.items()):
                if not member.startswith("Component/ShopParam/"):
                    continue
                goods = js(R.byml_parse(data)[0]).get("GoodsList", [])
                key = member
                if member == R.SHOP_PARAM % R.POTION_ADULT:
                    key = "keeper:%s" % R.POTION_KEEPER
                if any(x["member"] == key for x in out["goods"]):
                    continue
                entries = [{"index": i, "entry": e} for i, e in enumerate(goods) if SHELF.match(e.get("Actor", "").split("/")[-1].split(".")[0])]
                if entries:
                    out["goods"].append({"member": key, "entries": entries})
    for dirpath, _, names in os.walk(os.path.join(root, "Banc")):
        for n in sorted(names):
            rel = os.path.relpath(os.path.join(dirpath, n), root).replace("\\", "/")
            mine = js(R.byml_parse(g.raw(rel, root))[0]).get("Actors", [])
            if not any(SHELF.match(a.get("Gyaml", "")) for a in mine):
                continue
            theirs = {a.get("Hash"): a for a in js(R.byml_parse(g.raw(rel))[0]).get("Actors", [])}
            for a in mine:
                was = theirs.get(a.get("Hash"), {})
                if SHELF.match(a.get("Gyaml", "")):
                    out["places"].append({"file": rel, "hash": a["Hash"], "name": a["Gyaml"], "y": a["Translate"][1], "rot": a.get("Rotate"),
                                          "scale": a.get("Scale"), "gameY": was.get("Translate", [0, 0, 0])[1], "gameRot": was.get("Rotate")})
                elif a.get("Gyaml", "").startswith("Shop_Board_Bundle_") and a.get("Translate") != was.get("Translate"):
                    out["boards"].append({"file": rel, "hash": a["Hash"], "y": a["Translate"][1]})
    return out


def f32(x):
    return struct.unpack("<f", struct.pack("<f", x))[0]


def same(a, b):
    """values alike: a bool as 0 or 1, numbers within float32's rounding"""
    if isinstance(a, bool) or isinstance(b, bool):
        return int(a) == int(b) if isinstance(a, (bool, int)) and isinstance(b, (bool, int)) else False
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a == b or abs(a - b) <= 1e-6 * max(1.0, abs(a), abs(b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    return a == b


def compare(g, case):
    with open(os.path.join(case, "ts-shops.json"), encoding="utf-8") as f:
        ts = json.load(f)
    py = python_facts(g, case)
    with open(os.path.join(case, "py-shops.json"), "w", encoding="utf-8") as f:
        json.dump(py, f)
    with open(os.path.join(case, "game-rows.json"), encoding="utf-8") as f:
        game = json.load(f)
    diffs, n = [], {"shelves": 0, "fields": 0, "places": 0, "boards": 0, "goods": 0}

    def check(what, want, got, known=False):
        n["fields"] += 1
        if not same(want, got):
            (n.setdefault("known", []) if known else diffs).append("%s: python %s, mod %s" % (what, json.dumps(want)[:200], json.dumps(got)[:200]))

    if ts is None or "error" in (ts or {}):
        return {"diffs": ["mod: %s" % (ts or {}).get("error", "no shops")], **n}
    with open(os.path.join(case, "hookshot_options.ini"), encoding="utf-8") as f:
        magic_on = any(l.strip() in ("rando_magic=1",) for l in f)
    names = {s["name"] for s in ts["shelves"]}
    check("shelf actors", sorted(py["packs"]), sorted(names))
    for s in ts["shelves"]:
        name, item = s["name"], s["item"]
        n["shelves"] += 1
        # ActorInfo: the item's row copied (its ActorName renamed when it names the item), the plan's paths set
        row = dict(game["ActorInfo"][item])
        if row.get("ActorName") == item:
            row["ActorName"] = name
        row.update(s["r"])
        row["__RowId"] = name
        row.pop("DebugModelScale", None)
        pyrow = dict(py["rows"]["ActorInfo"].get(name, {}))
        pyrow.pop("DebugModelScale", None)
        check("%s ActorInfo" % name, pyrow, row)
        prow = dict(game["PouchActorInfo"][item], BuyingPrice=s["price"], SellingPrice=1, __RowId=name)
        pyprow = py["rows"]["PouchActorInfo"].get(name)
        # (known: Magic's marks, ExpansionAvility and MPMax, taken out of every row with Magic on: stage E, cut off)
        magic = magic_on and pyprow is not None and {k: v for k, v in prow.items() if k not in MAGIC_MARKS} == {k: v for k, v in pyprow.items() if k not in MAGIC_MARKS}
        check("%s PouchActorInfo" % name, pyprow, prow, known=magic)
        pack = py["packs"].get(name, {})
        check("%s price" % name, pack.get("price"), s["price"])
        model = {k: v for k, v in s["m"].items() if k != "DebugModelScale"}
        check("%s model" % name, {k: v for k, v in pack.get("model", {}).items() if k != "DebugModelScale"}, model)
        # (known: the gauntlets' own pose names the shared AS/Item_Common.root.asb, which no add can name: left out)
        check("%s pose" % name, pack.get("pose"), sorted(r for r, _ in s["a"] if r in POSE), known=item in KNOWN_POSE)
        sizes = [p["scale"] for p in py["places"] if p["name"] == name]
        want = [f32(s["scale"])] * 3 if s["scale"] != 1 else None
        check("%s size" % name, sizes, [want] * len(sizes))
    key = lambda p: (p["file"], p["hash"])
    mine = {key(p): p for p in ts["places"]}
    theirs = {key(p): p for p in py["places"]}
    check("shelf placements", sorted(theirs), sorted(mine))
    for k in sorted(set(mine) & set(theirs)):
        p, q = theirs[k], mine[k]
        n["places"] += 1
        check("%s %s actor" % k, p["name"], q["name"])
        check("%s %s Y" % k, p["y"], q["y"] if q["y"] is not None else p["gameY"])
        check("%s %s Rotate" % k, p["rot"], q["rot"] if q["rot"] is not None else p["gameRot"])
    check("boards", sorted((b["file"], b["hash"], b["y"]) for b in py["boards"]), sorted((b["file"], b["hash"], b["y"]) for b in ts["boards"]))
    n["boards"] = len(ts["boards"])
    pg = {(x["member"], e["index"]): e["entry"] for x in py["goods"] for e in x["entries"]}
    tg = {(x["member"], e["index"]): e["entry"] for x in ts["goods"] for e in x["entries"]}
    check("goods places", sorted(pg), sorted(tg))
    for k in sorted(set(pg) & set(tg)):
        n["goods"] += 1
        check("goods %s %d" % k, pg[k], tg[k])
    return {"diffs": diffs, **n}


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--hookshot", required=True)
    p.add_argument("--romfs", default=os.environ.get("WAY2_ROMFS"), required=not os.environ.get("WAY2_ROMFS"))
    p.add_argument("--work", required=True)
    p.add_argument("--node", required=True)
    p.add_argument("--harness")
    p.add_argument("--jobs", type=int, default=4)
    p.add_argument("--only")
    p.add_argument("--keep", action="store_true")
    p.add_argument("--reuse", action="store_true", help="the Python seeds of an earlier --keep run (not made again)")
    a = p.parse_args()
    a.work = os.path.abspath(a.work)
    os.makedirs(a.work, exist_ok=True)
    rando_root = os.path.join(a.work, "frozen")
    rando = os.path.join(rando_root, "tools", "rando")
    if not (a.reuse and os.path.isdir(rando)):
        shutil.rmtree(rando_root, ignore_errors=True)
        archive(a.hookshot, FROZEN, "tools/rando", rando_root)
        src_path = os.path.join(rando, "rando_seed.py")
        with open(src_path, encoding="utf-8") as f:
            src = f.read()
        src, k = re.subn(r"^PLACEMENT = \d+", "PLACEMENT = 64", src, count=1, flags=re.M)
        if k != 1:
            raise SystemExit("no PLACEMENT line in the frozen rando_seed.py")
        with open(src_path, "w", encoding="utf-8", newline="") as f:
            f.write(src)
    all_cases = cases(a)
    names = a.only.split(",") if a.only else list(all_cases)
    t0 = time.perf_counter()
    if a.reuse:
        games = {nm: os.path.join(a.work, "games", nm) for nm in names}
    else:
        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, a.jobs)) as pool:
            games = dict(zip(names, pool.map(lambda nm: python_side(a, rando, nm, all_cases[nm]), names)))
    ts = [a.node, "--experimental-transform-types", "--no-warnings", os.path.join(HERE, "diff_shops.ts")]
    done = subprocess.run(ts + ["shelves"] + [games[nm] for nm in names], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    print(done.stdout[-2000:], flush=True)
    if done.returncode:
        raise SystemExit("diff_shops.ts shelves failed")
    sys.path.insert(0, rando)
    import rando_seed as R
    g = Game(R, a.romfs)
    for nm in names:
        export(g, games[nm])
    done = subprocess.run(ts + ["plan"] + [games[nm] for nm in names], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    print(done.stdout[-2000:], flush=True)
    if done.returncode:
        raise SystemExit("diff_shops.ts plan failed")
    rows = []
    for nm in names:
        r = compare(g, games[nm])
        r["case"] = nm
        rows.append(r)
        print(json.dumps({k: (v[:8] if k == "diffs" else v) for k, v in r.items()}), flush=True)
    same_ = [r for r in rows if not r["diffs"]]
    print("diff_shops: %d of %d cases the same; %d known differences; %d shelves, %d fields, %d shelf placements, %d boards, %d goods entries; %.0f s" % (
        len(same_), len(rows), sum(len(r.get("known", [])) for r in rows), sum(r["shelves"] for r in rows), sum(r["fields"] for r in rows), sum(r["places"] for r in rows),
        sum(r["boards"] for r in rows), sum(r["goods"] for r in rows), time.perf_counter() - t0))
    with open(os.path.join(a.work, "summary-shops.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, indent=1)
    if not a.keep:
        shutil.rmtree(os.path.join(a.work, "games"), ignore_errors=True)
        shutil.rmtree(rando_root, ignore_errors=True)
    sys.exit(0 if len(same_) == len(rows) else 1)


if __name__ == "__main__":
    main()
