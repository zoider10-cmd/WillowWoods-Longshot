"""Runs the place check (place.test.ts) in Longshot's QuickJS, one seed a `mod test` (a mod's heap is 64 MB): a
throwaway mod and a throwaway --profile under %TEMP%, `mod test` over the fake game (no game run), all deleted after.
Each dump is first made a slim fixture in Node (slim.ts). Prints the check's log lines.

    py -I place/test/run_quickjs.py --node <node.exe> --consts <consts.json> --rando <frozen tools/rando> <dump.json>...
          [--exe Longshot.exe]

Longshot keeps a mod's profile settings under %APPDATA%/Longshot/modstore/profile/list-<hash>: this mod has none; any
file of its own there (local~way2-place-test*) is removed after, and a list folder left empty that was not there before.
Nothing else there is touched. The fixtures hold the game's ids: they live in the throwaway folder only."""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
PLACE = os.path.dirname(HERE)
ROOT = os.path.dirname(PLACE)
STORE = os.path.join(os.environ.get("APPDATA", ""), "Longshot", "modstore", "profile")
OWN = "local~way2-place-test"
MANIFEST = """id = "local/way2-place-test"
name = "Way 2 place test"
version = "0.1.0"
api = "0.1"
runtime = "js"
entry = "src/main.ts"
permissions = []
multiplayer = "all"

[game]
builds = ["*"]
"""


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
    p.add_argument("--exe", default=os.environ.get("LONGSHOT_EXE") or os.environ.get("W2_RT_BUILDER"))
    p.add_argument("dumps", nargs="+")
    a = p.parse_args()
    if not a.exe:
        p.error("Set LONGSHOT_EXE or W2_RT_BUILDER, or pass --exe")
    root = tempfile.mkdtemp(prefix="way2-place-")
    mod, profile = os.path.join(root, "way2-place-test"), os.path.join(root, "profile")
    before = listing()
    code = 0
    try:
        for sub in ("src", "test", "rng", "logic/src", "place/src", "place/test"):
            os.makedirs(os.path.join(mod, sub))
        os.makedirs(profile)
        with open(os.path.join(mod, "mod.toml"), "w", encoding="utf-8", newline="\n") as f:
            f.write(MANIFEST)
        with open(os.path.join(mod, "src", "main.ts"), "w", encoding="utf-8", newline="\n") as f:
            f.write('import log from "longshot/log";\nlog.info("way2 place test mod");\n')
        shutil.copy(os.path.join(ROOT, "rng", "random.ts"), os.path.join(mod, "rng", "random.ts"))
        for name in os.listdir(os.path.join(ROOT, "logic", "src")):
            shutil.copy(os.path.join(ROOT, "logic", "src", name), os.path.join(mod, "logic", "src", name))
        for name in os.listdir(os.path.join(PLACE, "src")):
            shutil.copy(os.path.join(PLACE, "src", name), os.path.join(mod, "place", "src", name))
        shutil.copy(os.path.join(HERE, "check.ts"), os.path.join(mod, "place", "test", "check.ts"))
        shutil.copy(os.path.join(HERE, "place.test.ts"), os.path.join(mod, "test", "place.test.ts"))
        for dump in a.dumps:
            slim = os.path.join(root, "slim.json")
            r = subprocess.run([a.node, "--experimental-transform-types", os.path.join(HERE, "slim.ts"), a.consts, a.rando, dump, slim], capture_output=True, text=True)
            if r.returncode:
                print("slim failed:", r.stdout, r.stderr[-3000:])
                code = 1
                continue
            with open(slim, encoding="utf-8") as g, open(os.path.join(mod, "place", "test", "fixture.ts"), "w", encoding="utf-8", newline="\n") as f:
                f.write("export default JSON.parse(%s);\n" % json.dumps(g.read()))
            os.remove(slim)
            r = subprocess.run([a.exe, "--profile", profile, "--output", "text", "mod", "test", mod, "--echo"],
                               capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=1800)
            lines = r.stdout.splitlines()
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
