"""Runs the whole-seed check (seed.test.ts) in Longshot's QuickJS, one seed a `mod test` (a mod's heap is 64 MB): a
throwaway mod and a throwaway --profile under %TEMP%, `mod test` over the fake game (no game run), all deleted after.
Each record is first made a slim fixture in Node (slim.ts: the world's actors the seed maker reads, the overworld
variants the seed reads), and checked there. Prints the check's log lines.

    py -I pipeline/test/run_quickjs.py --node <node.exe> --consts <consts.json> --rando <frozen tools/rando>
          --world <world.json> <record.json>... [--exe Longshot.exe]

Longshot keeps a mod's profile settings under %APPDATA%/Longshot/modstore/profile/list-<hash>: this mod has none; any
file of its own there (local~way2-seed-test*) is removed after, and a list folder left empty that was not there before.
Nothing else there is touched. The fixtures hold the game's ids: they live in the throwaway folder only."""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
STORE = os.path.join(os.environ.get("APPDATA", ""), "Longshot", "modstore", "profile")
OWN = "local~way2-seed-test"
MANIFEST = """id = "local/way2-seed-test"
name = "Way 2 seed test"
version = "0.1.0"
api = "0.1"
runtime = "js"
entry = "src/main.ts"
permissions = []
multiplayer = "all"

[game]
builds = ["*"]
"""
SOURCES = [("rng", ["random.ts"]), ("logic/src", None), ("place/src", None), ("hints/src", None), ("streams", None),
           ("pipeline/src", None), ("pipeline/test", ["check.ts"])]


def listing():
    return set(os.listdir(STORE)) if os.path.isdir(STORE) else set()


def clean(before):
    gone = []
    for folder in sorted(listing()):
        path = os.path.join(STORE, folder)
        for name in os.listdir(path) if os.path.isdir(path) else ():
            if name.startswith(OWN):
                os.remove(os.path.join(path, name))
                gone.append(folder + "/" + name)
        if folder not in before and os.path.isdir(path) and not os.listdir(path):
            os.rmdir(path)
            gone.append(folder + "/")
    return gone


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--node", required=True)
    p.add_argument("--consts", required=True)
    p.add_argument("--rando", required=True)
    p.add_argument("--world", required=True)
    p.add_argument("--exe", default=os.environ.get("LONGSHOT_EXE") or os.environ.get("W2_RT_BUILDER"))
    p.add_argument("records", nargs="+")
    a = p.parse_args()
    if not a.exe:
        p.error("Set LONGSHOT_EXE or W2_RT_BUILDER, or pass --exe")
    root = tempfile.mkdtemp(prefix="way2-seed-")
    mod, profile = os.path.join(root, "way2-seed-test"), os.path.join(root, "profile")
    before = listing()
    code = 0
    try:
        for sub in ["src", "test"] + [s for s, _ in SOURCES]:
            os.makedirs(os.path.join(mod, sub), exist_ok=True)
        os.makedirs(profile)
        with open(os.path.join(mod, "mod.toml"), "w", encoding="utf-8", newline="\n") as f:
            f.write(MANIFEST)
        with open(os.path.join(mod, "src", "main.ts"), "w", encoding="utf-8", newline="\n") as f:
            f.write('import log from "longshot/log";\nlog.info("way2 seed test mod");\n')
        for sub, names in SOURCES:
            for name in names or [n for n in os.listdir(os.path.join(ROOT, sub)) if n.endswith(".ts")]:
                shutil.copy(os.path.join(ROOT, sub, name), os.path.join(mod, sub, name))
        shutil.copy(os.path.join(HERE, "seed.test.ts"), os.path.join(mod, "test", "seed.test.ts"))
        for rec in a.records:
            slim = os.path.join(root, "slim.json")
            r = subprocess.run([a.node, "--experimental-transform-types", "--no-warnings", os.path.join(HERE, "slim.ts"), a.consts, a.rando,
                                a.world, rec, slim], capture_output=True, text=True, encoding="utf-8", errors="replace")
            print(r.stdout.strip(), flush=True)
            if r.returncode:
                print("slim failed:", r.stderr[-3000:])
                code = 1
                continue
            with open(slim, encoding="utf-8") as g, open(os.path.join(mod, "pipeline", "test", "fixture.ts"), "w", encoding="utf-8", newline="\n") as f:
                f.write("export default JSON.parse(%s);\n" % json.dumps(g.read()))
            os.remove(slim)
            r = subprocess.run([a.exe, "--profile", profile, "--output", "text", "mod", "test", mod, "--echo"],
                               capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=1800)
            lines = [l for l in r.stdout.splitlines() if "[seed" in l or "pass" in l.lower() or "fail" in l.lower() or "error" in l.lower()]
            print("\n".join(lines[-30:]) if lines else r.stdout[-4000:])
            if r.stderr.strip():
                print("stderr:", r.stderr[-3000:])
            print("exit", r.returncode, flush=True)
            code = code or r.returncode
        return code
    finally:
        shutil.rmtree(root, ignore_errors=True)
        print("deleted", root, "(gone)" if not os.path.exists(root) else "(NOT gone)")
        gone = clean(before)
        print("modstore/profile: %s" % ("removed " + ", ".join(gone) if gone else "nothing of this mod's there"))


if __name__ == "__main__":
    sys.exit(main())
