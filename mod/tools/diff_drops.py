"""Stage B's differential test: the Gold Skulltulas' drops, the lying pieces' looks and their swaps, as the mod plans
them (src/drops.ts dropsOf on makeSeed's decisions) against the frozen Python's seed files, seed by seed, with the Way 2
harness (way2-port-harness/harness: dump.py).

For each case (the mod's cut settings with rando_skulltulas=3 and rando_heart_pieces=1 on 20 seed numbers, and the
owner's settings whole on two):
  1. dump.py runs the frozen seed maker (tools/rando at Hookshot ef7532a2, a private copy under --work with
     PLACEMENT = 64) on a private game folder: the seed's files in <game>/mods/rando-seed.
  2. Python's side read here: every Enemy_Skulltula_Gold placement of its map files with its Drop__DropActor (hash ->
     drop), every placement its piece_named renamed (Obj_Heart_Piece_R.. / Obj_Heart_Container_R..: hash -> look), and
     the swaps seed_to_mod.py read_seed says (id -> own, gives).
  3. tools/diff_drops.ts (Node): the same seed by makeSeed with the mod's local data (no giftsOut), and dropsOf.
  4. Compared: the Skulltulas' drops hash by hash and file by file; the looks' placements and their grouping (one look
     per item, the same placements together: Python's look packs are by number, the item in their model); the swaps.

Everything made is made from the game: it stays under --work (in %TEMP%) and is deleted unless --keep.

  python -I mod/tools/diff_drops.py --harness <way2-port-harness/harness> --hookshot <Hookshot-longshot-mod checkout>
      --work <%TEMP% folder> --node <node.exe> [--jobs 4] [--only a,b] [--keep]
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

SEEDS = [11, 31] + list(range(101, 119))
OWNER_SEEDS = [1200901882, 12]
EXTRA = {"rando_skulltulas": "3", "rando_heart_pieces": "1"}
LOOK = re.compile(r"^(Obj_Heart_Piece|Obj_Heart_Container)_R\d\d$")


def cases(a):
    out = {}
    cut, owner = dc.options(a.node, "cut"), dc.options(a.node, "owner")
    cut = [l for l in cut if l.split("=")[0] not in EXTRA] + ["%s=%s" % kv for kv in EXTRA.items()]
    for s in SEEDS:
        out["cut-%d" % s] = cut + ["rando_seed=%d" % s]
    for s in OWNER_SEEDS:
        out["owner-%d" % s] = owner + ["rando_seed=%d" % s]
    return out


def python_drops(a, rando, game):
    """the Python seed's skull drops, renamed placements and swaps (py-drops.json)"""
    sys.path.insert(0, rando)
    import rando_seed as R
    import zstandard as zs
    dicts = R.dictionaries(a.romfs, zs)
    seed = os.path.join(game, "mods", "rando-seed")
    skulls, looks = [], []
    banc = None
    for root, _, files in os.walk(seed):
        if os.path.basename(root) == "Banc" or "/Banc/" in root.replace("\\", "/") + "/":
            banc = banc or root
        for n in files:
            if not n.endswith(".bcett.byml.zs"):
                continue
            path = os.path.join(root, n)
            rel = path.replace("\\", "/")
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
                if g == "Enemy_Skulltula_Gold":
                    dyn = d.get("Dynamic", (None, {}))[1]
                    drop = dyn.get("Drop__DropActor", (None, None))[1] if isinstance(dyn, dict) else None
                    skulls.append([rel, hx, drop])
                elif isinstance(g, str) and LOOK.match(g):
                    looks.append([rel, hx, g])
    swaps = []
    sys.path.insert(0, os.path.join(a.work, "seed_to_mod", "longshot-mod", "tools"))
    import seed_to_mod
    if os.path.isfile(os.path.join(seed, "checks.txt")):
        for c in seed_to_mod.read_seed(seed)["checks"]:
            if "swap" in c:
                swaps.append([c["id"], c["swap"]["own"], c["swap"]["gives"]])
    with open(os.path.join(game, "py-drops.json"), "w", encoding="utf-8") as f:
        json.dump({"skulls": skulls, "looks": looks, "swaps": swaps}, f)


def compare(name, game):
    with open(os.path.join(game, "py-drops.json"), encoding="utf-8") as f:
        py = json.load(f)
    with open(os.path.join(game, "ts-drops.json"), encoding="utf-8") as f:
        ts = json.load(f)
    row = {"case": name}
    # the Skulltulas: Python's every placement with a drop key against the mod's planned ones (a Skulltula of Python's
    # with no drop key is one the seed left as the game has it: the mod plans none there either)
    want = {(f, h): d for f, h, d in py["skulls"] if d}
    got = {(f, h): i for f, h, i, _ in ts["skulls"]}
    row["skulls"] = len(want)
    row["skulls_same"] = sum(1 for k, v in want.items() if got.get(k) == v)
    bad = [("%s %s" % (k[1], k[0].split("/")[-1]), want.get(k), got.get(k)) for k in sorted(set(want) | set(got)) if want.get(k) != got.get(k)]
    # the looks: the same placements renamed, and grouped the same (one look per item)
    pw = {(f, h): g for f, h, g in py["looks"]}
    tw = {(f, h): (b, i) for f, h, b, i in ts["looks"]}
    row["looks"] = len(pw)
    row["looks_same"] = sum(1 for k in pw if k in tw and pw[k].startswith(tw[k][0] + "_R"))
    groups_py = {}
    for k, g in pw.items():
        groups_py.setdefault(g, set()).add(k)
    groups_ts = {}
    for k, i in tw.items():
        groups_ts.setdefault(i, set()).add(k)
    row["look_groups_same"] = sorted(map(sorted, groups_py.values())) == sorted(map(sorted, groups_ts.values()))
    bad += [("look %s %s" % (k[1], k[0].split("/")[-1]), pw.get(k), tw.get(k)) for k in sorted(set(pw) ^ set(tw))]
    # the swaps (by id)
    sw_py = {i: (o, g) for i, o, g in py["swaps"]}
    sw_ts = {i: (o, g) for i, o, g in ts["swaps"]}
    row["swaps"] = len(sw_py)
    row["swaps_same"] = sum(1 for k, v in sw_py.items() if sw_ts.get(k) == v)
    bad += [("swap %s" % k, sw_py.get(k), sw_ts.get(k)) for k in sorted(set(sw_py) | set(sw_ts)) if sw_py.get(k) != sw_ts.get(k)]
    row["same"] = not bad and row["look_groups_same"]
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
    p.add_argument("--jobs", type=int, default=4)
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
    for n in names:
        python_drops(a, rando, games[n])
    done = subprocess.run([a.node, "--experimental-transform-types", "--no-warnings", os.path.join(HERE, "diff_drops.ts")] + [games[n] for n in names],
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    print(done.stdout[-3000:], flush=True)
    if done.returncode:
        raise SystemExit("diff_drops.ts failed")
    rows = [compare(n, games[n]) for n in names]
    same = [r for r in rows if r["same"]]
    print("diff_drops: %d of %d cases the same; Skulltula drops %d of %d, looks %d of %d, swaps %d of %d; %.0f s"
          % (len(same), len(rows), sum(r["skulls_same"] for r in rows), sum(r["skulls"] for r in rows),
             sum(r["looks_same"] for r in rows), sum(r["looks"] for r in rows),
             sum(r["swaps_same"] for r in rows), sum(r["swaps"] for r in rows), time.perf_counter() - t0))
    with open(os.path.join(a.work, "summary-drops.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, indent=1)
    if not a.keep:
        shutil.rmtree(os.path.join(a.work, "games"), ignore_errors=True)
        shutil.rmtree(rando_root, ignore_errors=True)
        shutil.rmtree(os.path.join(a.work, "seed_to_mod"), ignore_errors=True)
    sys.exit(0 if len(same) == len(rows) else 1)


if __name__ == "__main__":
    main()
