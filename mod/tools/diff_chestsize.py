"""Chest size matches contents, the differential test: the chests the mod resizes (src/chestsize.ts kindsOf on
makeSeed's decisions and its PROGRESSION) against the frozen Python's seed files, seed by seed, with the Way 2 harness
(way2-port-harness/harness: dump.py).

For each case (the mod's cut settings, rando_chest_size 1 in them, on 10 seed numbers, and the owner's settings whole
on two):
  1. dump.py runs the frozen seed maker (tools/rando at Hookshot ef7532a2, a private copy under --work with
     PLACEMENT = 64) on a private game folder: the seed's map files in <game>/mods/rando-seed, written by its own
     chest_kinds.
  2. Python's side read here: every chest placement (CHEST_SIZES' four kinds) of its map files whose Gyaml is not the
     reference world's (test/local/world.json): [file, hash, Gyaml].
  3. tools/diff_chestsize.ts (Node): the same seed by makeSeed (no giftsOut), and kindsOf.
  4. Compared placement by placement.

Everything made is made from the game: it stays under --work and is deleted unless --keep.

  python -I mod/tools/diff_chestsize.py --harness <way2-port-harness/harness> --hookshot <Hookshot-longshot-mod checkout>
      --work <scratch folder> --node <node.exe> [--jobs 2] [--only a,b] [--keep] [--reuse]
"""
import argparse
import concurrent.futures
import json
import os
import re
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import diff_checks as dc   # (archive, options, python_side)

SEEDS = [11, 31] + list(range(101, 109))
OWNER_SEEDS = [1200901882, 12]
KINDS = ("Obj_TBox_A_01", "Obj_TBox_A_02", "Obj_TBox_A_01_NoBake", "Obj_TBox_A_02_NoBake")


def cases(a):
    out = {}
    cut, owner = dc.options(a.node, "cut"), dc.options(a.node, "owner")
    for lines in (cut, owner):
        if "rando_chest_size=1" not in lines:
            raise SystemExit("the mod's settings have no rando_chest_size=1: nothing to compare")
    for s in SEEDS:
        out["cut-%d" % s] = cut + ["rando_seed=%d" % s]
    for s in OWNER_SEEDS:
        out["owner-%d" % s] = owner + ["rando_seed=%d" % s]
    return out


def reference_kinds():
    """(file, hash) -> Gyaml of every chest of the reference world"""
    with open(os.path.join(HERE, "..", "test", "local", "world.json"), encoding="utf-8") as f:
        world = json.load(f)
    return {(f["rel"], x["h"]): x.get("g") for f in world["files"] for x in f["actors"] if x.get("h") and x.get("g") in KINDS}


def python_sizes(a, rando, game, ref):
    """the Python seed's resized chests (py-sizes.json)"""
    sys.path.insert(0, rando)
    import rando_seed as R
    import zstandard as zs
    dicts = R.dictionaries(a.romfs, zs)
    seed = os.path.join(game, "mods", "rando-seed")
    sizes, seen = [], 0
    for root, _, files in os.walk(seed):
        for n in files:
            if not n.endswith(".bcett.byml.zs"):
                continue
            path = os.path.join(root, n)
            rel = path.replace("\\", "/")
            if "/Banc/" not in rel:
                continue
            rel = rel[rel.index("/Banc/") + 1:]
            with open(path, "rb") as f:
                tree, _ = R.byml_parse(R.unpack(f.read(), zs, dicts))
            for actor in tree[1].get("Actors", (None, []))[1]:
                d = actor[1]
                g = d.get("Gyaml", (None, ""))[1]
                h = d.get("Hash", (None, None))[1]
                if isinstance(h, bytes):
                    h = int.from_bytes(h, "little")
                hx = "%016x" % h if isinstance(h, int) else None
                if g not in KINDS or hx is None:
                    continue
                seen += 1
                if (rel, hx) in ref and ref[(rel, hx)] != g:
                    sizes.append([rel, hx, g])
    with open(os.path.join(game, "py-sizes.json"), "w", encoding="utf-8") as f:
        json.dump({"sizes": sizes, "seen": seen}, f)


def compare(name, game):
    with open(os.path.join(game, "py-sizes.json"), encoding="utf-8") as f:
        py = json.load(f)
    with open(os.path.join(game, "ts-sizes.json"), encoding="utf-8") as f:
        ts = json.load(f)
    want = {(f, h): g for f, h, g in py["sizes"]}
    got = {(f, h): g for f, h, g in ts["sizes"]}
    bad = [("%s %s" % (k[1], k[0].split("/")[-1]), want.get(k), got.get(k)) for k in sorted(set(want) | set(got)) if want.get(k) != got.get(k)]
    row = {"case": name, "python": len(want), "ts": len(got), "same": not bad and bool(want), "chests_in_python_files": py["seen"]}
    if bad:
        row["diffs"] = len(bad)
        row["first"] = [str(b) for b in bad[:6]]
    if ts.get("notes"):
        row["notes"] = ts["notes"][:4]
    print(json.dumps(row), flush=True)
    return row


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--harness", required=True)
    p.add_argument("--hookshot", required=True)
    p.add_argument("--romfs", default=os.environ.get("WAY2_ROMFS"), required=not os.environ.get("WAY2_ROMFS"))
    p.add_argument("--work", required=True)
    p.add_argument("--node", required=True)
    p.add_argument("--jobs", type=int, default=2)
    p.add_argument("--only")
    p.add_argument("--keep", action="store_true")
    p.add_argument("--reuse", action="store_true", help="the Python side already made under --work: only compared again")
    a = p.parse_args()
    a.harness, a.work = os.path.abspath(a.harness), os.path.abspath(a.work)
    os.makedirs(a.work, exist_ok=True)
    rando_root = os.path.join(a.work, "frozen")
    rando = os.path.join(rando_root, "tools", "rando")
    if not a.reuse:
        shutil.rmtree(rando_root, ignore_errors=True)
        dc.archive(a.hookshot, dc.FROZEN, "tools/rando", rando_root)
        src_path = os.path.join(rando, "rando_seed.py")
        with open(src_path, encoding="utf-8") as f:
            src = f.read()
        src, n = re.subn(r"^PLACEMENT = \d+", "PLACEMENT = 64", src, count=1, flags=re.M)
        if n != 1:
            raise SystemExit("no PLACEMENT line in the frozen rando_seed.py")
        with open(src_path, "w", encoding="utf-8", newline="") as f:
            f.write(src)
        shutil.rmtree(os.path.join(a.work, "seed_to_mod"), ignore_errors=True)
        dc.archive(a.hookshot, dc.SEED_TO_MOD, "longshot-mod/tools/seed_to_mod.py", os.path.join(a.work, "seed_to_mod"))
    all_cases = cases(a)
    names = a.only.split(",") if a.only else list(all_cases)
    t0 = time.perf_counter()
    if a.reuse:
        games = {n: os.path.join(a.work, "games", n) for n in names}
    else:
        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, a.jobs)) as pool:
            games = dict(zip(names, pool.map(lambda n: dc.python_side(a, rando, n, all_cases[n]), names)))
    ref = reference_kinds()
    for n in names:
        python_sizes(a, rando, games[n], ref)
    done = subprocess.run([a.node, "--experimental-transform-types", "--no-warnings", os.path.join(HERE, "diff_chestsize.ts")] + [games[n] for n in names],
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    print(done.stdout[-3000:], flush=True)
    if done.returncode:
        raise SystemExit("diff_chestsize.ts failed")
    rows = [compare(n, games[n]) for n in names]
    same = [r for r in rows if r["same"]]
    print("diff_chestsize: %d of %d cases the same; resized placements: Python %d, the mod %d; %.0f s"
          % (len(same), len(rows), sum(r["python"] for r in rows), sum(r["ts"] for r in rows), time.perf_counter() - t0))
    with open(os.path.join(a.work, "summary-chestsize.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, indent=1)
    if not a.keep:
        shutil.rmtree(os.path.join(a.work, "games"), ignore_errors=True)
        shutil.rmtree(rando_root, ignore_errors=True)
        shutil.rmtree(os.path.join(a.work, "seed_to_mod"), ignore_errors=True)
    sys.exit(0 if len(same) == len(rows) else 1)


if __name__ == "__main__":
    main()
