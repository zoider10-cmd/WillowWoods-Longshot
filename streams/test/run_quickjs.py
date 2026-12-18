"""Runs the differential check (streams.test.ts) in Longshot's QuickJS: a throwaway mod and a throwaway --profile under
%TEMP%, `mod test` over the fake game (no game run), both deleted after. Prints the test's log lines.
    py -I streams/test/run_quickjs.py [--exe Longshot.exe] [more fixture.json ...]
streams/test/fixture.json (made-up) always; real_capture.py's fixtures (made from seeds: keep them under %TEMP%) as
named. Set LONGSHOT_EXE or W2_RT_BUILDER to the current Longshot builder.
Longshot keeps a mod's profile settings under %APPDATA%/Longshot/modstore/profile/list-<hash>: this mod has no
settings; any file of its own there (local~way2-streams-test*) is removed after, and a list folder left empty that was
not there before. Nothing else there is touched."""
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
STREAMS = os.path.dirname(HERE)
ROOT = os.path.dirname(STREAMS)
args = sys.argv[1:]
EXE = os.environ.get("LONGSHOT_EXE") or os.environ.get("W2_RT_BUILDER")
if args[:1] == ["--exe"]:
    EXE, args = args[1], args[2:]
STORE = os.path.join(os.environ.get("APPDATA", ""), "Longshot", "modstore", "profile")

MANIFEST = """id = "local/way2-streams-test"
name = "Way 2 streams test"
version = "0.1.0"
api = "0.1"
runtime = "js"
entry = "src/main.ts"
permissions = []
multiplayer = "all"

[game]
builds = ["*"]
"""


OWN = "local~way2-streams-test"


def listing():
    return set(os.listdir(STORE)) if os.path.isdir(STORE) else set()


def clean(before):
    """this mod's own files in the modstore removed, and new list folders it left empty: what was removed"""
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
    if not EXE:
        sys.exit("Set LONGSHOT_EXE or W2_RT_BUILDER, or pass the builder path")
    root = tempfile.mkdtemp(prefix="way2-streams-")
    mod, profile = os.path.join(root, "way2-streams-test"), os.path.join(root, "profile")
    before = listing()
    try:
        os.makedirs(os.path.join(mod, "src"))
        os.makedirs(os.path.join(mod, "test"))
        os.makedirs(profile)
        with open(os.path.join(mod, "mod.toml"), "w", encoding="utf-8", newline="\n") as f:
            f.write(MANIFEST)
        with open(os.path.join(mod, "src", "main.ts"), "w", encoding="utf-8", newline="\n") as f:
            f.write('import log from "longshot/log";\nlog.info("way2 streams test mod");\n')
        os.makedirs(os.path.join(mod, "rng"))
        shutil.copy(os.path.join(ROOT, "rng", "random.ts"), os.path.join(mod, "rng", "random.ts"))
        os.makedirs(os.path.join(mod, "streams", "test"))
        for name in os.listdir(STREAMS):
            if name.endswith(".ts"):
                shutil.copy(os.path.join(STREAMS, name), os.path.join(mod, "streams", name))
        shutil.copy(os.path.join(HERE, "check.ts"), os.path.join(mod, "streams", "test", "check.ts"))
        shutil.copy(os.path.join(HERE, "streams.test.ts"), os.path.join(mod, "test", "streams.test.ts"))
        code = 0
        for path in [os.path.join(HERE, "fixture.json")] + args:   # (one `mod test` a fixture: a mod's heap is 64 MB)
            with open(os.path.join(mod, "streams", "test", "fixtures.ts"), "w", encoding="utf-8", newline="\n") as f:
                with open(path, encoding="utf-8") as g:
                    f.write("export default [[%s, JSON.parse(%s)]];\n" % (json.dumps(os.path.basename(path)), json.dumps(g.read())))
            r = subprocess.run([EXE, "--profile", profile, "--output", "text", "mod", "test", mod, "--echo"],
                               capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=1800)
            print(r.stdout[-20000:])
            if r.stderr.strip():
                print("stderr:", r.stderr[-4000:])
            print("exit", r.returncode)
            code = code or r.returncode
        return code
    finally:
        shutil.rmtree(root, ignore_errors=True)
        print("deleted", root, "(gone)" if not os.path.exists(root) else "(NOT gone)")
        gone = clean(before)
        print("modstore/profile: %s" % ("removed " + ", ".join(gone) if gone else "nothing of this mod's there"))


if __name__ == "__main__":
    sys.exit(main())
