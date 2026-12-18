"""The Checks page's differential test (plan step 7): the page's list and the seed's small text files of the TypeScript
port against the frozen Python, seed by seed, with the Way 2 harness (way2-port-harness/harness: dump.py, compare.py).

For each case (the mod's cut settings on several seed numbers, the owner's settings whole, and cases of the harness's
regression set):
  1. dump.py runs the frozen seed maker (tools/rando at Hookshot ef7532a2, a private copy under --work with
     PLACEMENT = 64) on a private game folder: a Python dump, and the seed's files in <game>/mods/rando-seed.
  2. tools/diff_checks.ts (Node) makes the same seed with makeSeed and the mod's local data (no giftsOut: Python's
     seed), and reads the Checks page's list with src/checks.ts from Python's files and from its own.
  3. compare.py --partial --files: the small text files' sizes and SHA-256s (the Python dump's files cut to them), and
     the page's list against seed_to_mod.py read_seed's "checks" on Python's files (the willow-woods mod's seed builder,
     a private copy of longshot-mod/tools/seed_to_mod.py), value by value (compare.py's first_diff); and the list read
     from makeSeed's files against the same.

Everything made is made from the game: it stays under --work (in %TEMP%) and is deleted unless --keep.

  python -I mod/tools/diff_checks.py --harness <way2-port-harness/harness> --hookshot <Hookshot-longshot-mod checkout>
      --work <%TEMP% folder> --node <node.exe> [--jobs 4] [--only a,b] [--keep]
"""
import argparse
import concurrent.futures
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
FROZEN = "ef7532a2"   # (Hookshot's tools/rando the port is of)
SEED_TO_MOD = "07d1baf4"   # (the willow-woods mod's seed builder the page's list is read as)
CUT_SEEDS = [11, 31] + list(range(101, 111))
OWNER_SEEDS = [1200901882, 12]
COMPARED = ["checks.txt", "check_after.txt", "check_ways.txt", "rando_hints.txt", "dungeon_items.txt", "dungeon_shelves.txt",
            "tracker.txt", "boss_doors.txt", "entrances.txt", "keyrings.txt", "start_items.txt", "skull_tiers.txt", "shelf_flags.txt",
            "new_game_flag.txt", "triforce.txt", "dungeon_words.txt", "spoiler.txt", "rando_stamp.txt"]
REGRESSION = ["beginner-11", "standard-11", "everything-11", "keys-anywhere-11", "keys-off-maps-anywhere-11", "pots-keys-anywhere-22",
              "shops-any-price-11", "master-sword-11", "door-song-triforce-11", "entrances-mixed-11", "bosses-11",
              "songs-anywhere-ocarinas-22"]


def archive(repo, rev, path, into):
    """git archive of one path at rev, unpacked into `into` (read only: the checkout is not touched)"""
    data = subprocess.run(["git", "-C", repo, "archive", rev, path], check=True, stdout=subprocess.PIPE).stdout
    with tarfile.open(fileobj=io.BytesIO(data)) as t:
        t.extractall(into, filter="data")


def options(node, lines_extra):
    """the mod's settings (fixed.ts cutSettings, or OWNER with `owner`) as the options file's lines"""
    which = "OWNER" if lines_extra == "owner" else "cutSettings()"
    code = ('import { cutSettings, OWNER } from "%s";\nconst s = %s;\nconsole.log(Object.keys(s).sort().map((k) => `${k}=${s[k]}`).join("\\n"));'
            % ("file:///" + os.path.join(HERE, "..", "src", "fixed.ts").replace("\\", "/"), which))
    out = subprocess.run([node, "--experimental-transform-types", "--no-warnings", "--input-type=module", "-e", code],
                         check=True, stdout=subprocess.PIPE, text=True).stdout
    return [l for l in out.splitlines() if l.strip()]


def cases(a):
    sys.path.insert(0, a.harness)
    from common import load_cases
    out = {}
    cut, owner = options(a.node, "cut"), options(a.node, "owner")
    for s in CUT_SEEDS:
        out["cut-%d" % s] = cut + ["rando_seed=%d" % s]
    for s in OWNER_SEEDS:
        out["owner-%d" % s] = owner + ["rando_seed=%d" % s]
    reg = load_cases()
    for name in REGRESSION:
        out[name] = reg[name][0]
    return out


def python_side(a, rando, name, lines):
    """dump.py on the case's game folder; then read_seed's checks of the seed it wrote"""
    game = os.path.join(a.work, "games", name)
    shutil.rmtree(game, ignore_errors=True)
    os.makedirs(game)
    with open(os.path.join(game, "hookshot_options.ini"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")
    t = time.perf_counter()
    done = subprocess.run([sys.executable, "-I", "-B", os.path.join(a.harness, "dump.py"), "--rando", rando, "--out", game,
                           "--name", "py-dump.json", "--", a.romfs, "--game", game],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    with open(os.path.join(game, "py.log"), "w", encoding="utf-8") as f:
        f.write(done.stdout + "\n---- stderr\n" + done.stderr)
    seed = os.path.join(game, "mods", "rando-seed")
    checks = None
    if os.path.isfile(os.path.join(seed, "checks.txt")):
        sys.path.insert(0, os.path.join(a.work, "seed_to_mod", "longshot-mod", "tools"))
        import seed_to_mod
        checks = seed_to_mod.read_seed(seed)["checks"]
    with open(os.path.join(game, "py-checks.json"), "w", encoding="utf-8") as f:
        json.dump(checks, f)
    print("python %s: exit %s in %.0f s" % (name, done.returncode, time.perf_counter() - t), flush=True)
    return game


def compare(a, name, game):
    """compare.py --files on the small text files, and the page's lists against read_seed's"""
    sys.path.insert(0, a.harness)
    from compare import first_diff
    with open(os.path.join(game, "py-dump.json"), encoding="utf-8") as f:
        py = json.load(f)
    with open(os.path.join(game, "ts-dump.json"), encoding="utf-8") as f:
        ts = json.load(f)
    # (the small text files makeSeed writes: COMPARED in diff_checks.ts; Python's others, pot_looks.txt, the check rules'
    # copies, the manifest and the game files, are not made by the port)
    names = set(COMPARED)
    py["files"] = {n: v for n, v in py["files"].items() if n in names}
    ts["args"] = py["args"]
    with open(os.path.join(game, "py-dump-files.json"), "w", encoding="utf-8") as f:
        json.dump(py, f)
    with open(os.path.join(game, "ts-dump.json"), "w", encoding="utf-8") as f:
        json.dump(ts, f)
    done = subprocess.run([sys.executable, "-I", "-B", os.path.join(a.harness, "compare.py"), "--partial", "--files",
                           os.path.join(game, "py-dump-files.json"), os.path.join(game, "ts-dump.json")],
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    files_same = done.returncode == 0
    with open(os.path.join(game, "py-checks.json"), encoding="utf-8") as f:
        want = json.load(f)
    with open(os.path.join(game, "ts-checks.json"), encoding="utf-8") as f:
        got = json.load(f)
    with open(os.path.join(game, "ts-own-checks.json"), encoding="utf-8") as f:
        own = json.load(f)
    d_list = first_diff(want, got, "checks")
    d_own = first_diff(want, own, "checks")
    fields = sum(len(c) for c in want or [])
    row = {"case": name, "files": len(py["files"]), "files_same": files_same, "checks": len(want or []), "fields": fields,
           "list_same": d_list is None, "own_list_same": d_own is None}
    if not files_same:
        row["compare"] = done.stdout.strip()[-600:]
    if d_list:
        row["list_diff"] = str(d_list)[:400]
    if d_own:
        row["own_list_diff"] = str(d_own)[:400]
    print(json.dumps(row), flush=True)
    return row


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--harness", required=True)
    p.add_argument("--hookshot", required=True, help="a Hookshot checkout holding ef7532a2 and the longshot-mod tools (read only)")
    p.add_argument("--romfs", default=os.environ.get("WAY2_ROMFS"), required=not os.environ.get("WAY2_ROMFS"))
    p.add_argument("--work", required=True)
    p.add_argument("--node", required=True)
    p.add_argument("--jobs", type=int, default=4)
    p.add_argument("--only")
    p.add_argument("--keep", action="store_true")
    a = p.parse_args()
    a.harness, a.work = os.path.abspath(a.harness), os.path.abspath(a.work)
    os.makedirs(a.work, exist_ok=True)
    rando_root = os.path.join(a.work, "frozen")
    shutil.rmtree(rando_root, ignore_errors=True)
    archive(a.hookshot, FROZEN, "tools/rando", rando_root)
    rando = os.path.join(rando_root, "tools", "rando")
    src_path = os.path.join(rando, "rando_seed.py")
    with open(src_path, encoding="utf-8") as f:
        src = f.read()
    src, n = re.subn(r"^PLACEMENT = \d+", "PLACEMENT = 64", src, count=1, flags=re.M)
    if n != 1:
        raise SystemExit("no PLACEMENT line in the frozen rando_seed.py")
    with open(src_path, "w", encoding="utf-8", newline="") as f:
        f.write(src)
    shutil.rmtree(os.path.join(a.work, "seed_to_mod"), ignore_errors=True)
    archive(a.hookshot, SEED_TO_MOD, "longshot-mod/tools/seed_to_mod.py", os.path.join(a.work, "seed_to_mod"))
    all_cases = cases(a)
    names = a.only.split(",") if a.only else list(all_cases)
    t0 = time.perf_counter()
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, a.jobs)) as pool:
        games = dict(zip(names, pool.map(lambda n: python_side(a, rando, n, all_cases[n]), names)))
    done = subprocess.run([a.node, "--experimental-transform-types", "--no-warnings", os.path.join(HERE, "diff_checks.ts")] + [games[n] for n in names],
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    print(done.stdout[-3000:], flush=True)
    if done.returncode:
        raise SystemExit("diff_checks.ts failed")
    rows = [compare(a, n, games[n]) for n in names]
    same = [r for r in rows if r["files_same"] and r["list_same"] and r["own_list_same"]]
    print("diff_checks: %d of %d cases the same (files byte for byte, the page's list value by value); %d checks, %d fields; %.0f s"
          % (len(same), len(rows), sum(r["checks"] for r in rows), sum(r["fields"] for r in rows), time.perf_counter() - t0))
    with open(os.path.join(a.work, "summary.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, indent=1)
    if not a.keep:
        shutil.rmtree(os.path.join(a.work, "games"), ignore_errors=True)
        shutil.rmtree(rando_root, ignore_errors=True)
        shutil.rmtree(os.path.join(a.work, "seed_to_mod"), ignore_errors=True)
    sys.exit(0 if len(same) == len(rows) else 1)


if __name__ == "__main__":
    main()
