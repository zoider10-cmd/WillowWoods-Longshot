"""Runs the differential check (rng.test.ts) in Longshot's QuickJS: a throwaway mod and a throwaway --profile under
%TEMP%, `mod test` over the fake game (no game run), both deleted after. Prints the test's log lines.
    py -I rng/test/run_quickjs.py [Longshot.exe]
Set LONGSHOT_EXE or W2_RT_BUILDER to the current Longshot builder."""
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
RNG = os.path.dirname(HERE)
EXE = (sys.argv[1] if len(sys.argv) > 1 else
       os.environ.get("LONGSHOT_EXE") or os.environ.get("W2_RT_BUILDER"))

MANIFEST = """id = "local/way2-rng-test"
name = "Way 2 RNG test"
version = "0.1.0"
api = "0.1"
runtime = "js"
entry = "src/main.ts"
permissions = []
multiplayer = "all"

[game]
builds = ["*"]
"""


def main():
    if not EXE:
        sys.exit("Set LONGSHOT_EXE or W2_RT_BUILDER, or pass the builder path")
    root = tempfile.mkdtemp(prefix="way2-rng-")
    mod, profile = os.path.join(root, "way2-rng-test"), os.path.join(root, "profile")
    try:
        os.makedirs(os.path.join(mod, "src"))
        os.makedirs(os.path.join(mod, "rng", "test"))
        os.makedirs(os.path.join(mod, "test"))
        os.makedirs(profile)
        with open(os.path.join(mod, "mod.toml"), "w", encoding="utf-8", newline="\n") as f:
            f.write(MANIFEST)
        with open(os.path.join(mod, "src", "main.ts"), "w", encoding="utf-8", newline="\n") as f:
            f.write('import log from "longshot/log";\nlog.info("way2 rng test mod");\n')
        shutil.copy(os.path.join(RNG, "random.ts"), os.path.join(mod, "rng", "random.ts"))
        shutil.copy(os.path.join(HERE, "check.ts"), os.path.join(mod, "rng", "test", "check.ts"))
        shutil.copy(os.path.join(HERE, "rng.test.ts"), os.path.join(mod, "test", "rng.test.ts"))
        with open(os.path.join(HERE, "fixture.json"), encoding="utf-8") as f:
            text = f.read()
        with open(os.path.join(mod, "rng", "test", "fixture.ts"), "w", encoding="utf-8", newline="\n") as f:
            f.write("export default JSON.parse(%s);\n" % json.dumps(text))
        r = subprocess.run([EXE, "--profile", profile, "--output", "text", "mod", "test", mod, "--echo"],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=1800)
        print(r.stdout[-20000:])
        if r.stderr.strip():
            print("stderr:", r.stderr[-4000:])
        print("exit", r.returncode)
        return r.returncode
    finally:
        shutil.rmtree(root, ignore_errors=True)
        print("deleted", root, "(gone)" if not os.path.exists(root) else "(NOT gone)")


if __name__ == "__main__":
    sys.exit(main())
