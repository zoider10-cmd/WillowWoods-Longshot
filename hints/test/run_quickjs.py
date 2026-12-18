"""Runs the differential check (hints.test.ts) in Longshot's QuickJS: a throwaway mod and a throwaway --profile under
%TEMP%, `mod test` over the fake game (no game run), one `mod test` a dump (a mod's heap is 64 MB), all deleted after.
    py -I hints/test/run_quickjs.py [--exe Longshot.exe] [--files] <consts.json> <dump.json> ...
--files: the text files' check (files.test.ts) on export_files.py's dumps.
    py -I hints/test/run_quickjs.py --unit
--unit: unit.test.ts, the checks no real seed reaches (made-up places with Python's answers): no dump.
    py -I hints/test/run_quickjs.py --rules <frozen tools/rando> <consts.json> <dump.json> ...
--rules: logic's own rule check (logic/test/rules_diff.ts, written for Node) on logic/tools/export_rules.py's dumps, as is
but for its node: imports, which a shim of this run's files stands in for (there is no Node on every PC).
The consts and dumps are export_hints.py's (made from the game: keep them under %TEMP%). Any file of this mod's in
%APPDATA%/Longshot/modstore/profile (local~way2-hints-test*) is removed after, and a list folder it left empty."""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
HINTS = os.path.dirname(HERE)
ROOT = os.path.dirname(HINTS)
args = sys.argv[1:]
EXE = os.environ.get("LONGSHOT_EXE") or os.environ.get("W2_RT_BUILDER")
if args[:1] == ["--exe"]:
    EXE, args = args[1], args[2:]
FILES = args[:1] == ["--files"]   # (the text files' check: files.test.ts on export_files.py's dumps)
if FILES:
    args = args[1:]
UNIT = args[:1] == ["--unit"]   # (unit.test.ts: no dump, no consts)
if UNIT:
    args = ["", "(unit)"]
RULES = args[:1] == ["--rules"]   # (logic's rules_diff.ts in QuickJS: its node: imports answered by a shim)
RANDO = None
if RULES:
    RANDO, args = args[1], args[2:]
TABLES = ["dungeon_rules_61.json", "dungeon_rules_25.json", "overworld_rules_61.json", "dungeon_keyless.json"]
RULES_TEST = """import type { Tests } from "longshot/testing";
import "../logic/test/rules_diff.ts";
import { exitCode } from "../logic/test/node_shim.ts";

export default {
  "the rules are Python's for this seed (logic/test/rules_diff.ts)": {
    fake: true, run: async (_game, assert) => {
      assert.equal(exitCode(), 0);
    },
  },
} satisfies Tests;
"""
STORE = os.path.join(os.environ.get("APPDATA", ""), "Longshot", "modstore", "profile")
OWN = "local~way2-hints-test"
MANIFEST = """id = "local/way2-hints-test"
name = "Way 2 hints test"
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


def copy_ts(src, dst):
    os.makedirs(dst, exist_ok=True)
    for name in os.listdir(src):
        if name.endswith(".ts") and not name.endswith(".test.ts"):
            shutil.copy(os.path.join(src, name), os.path.join(dst, name))


def main():
    if not EXE:
        sys.exit("Set LONGSHOT_EXE or W2_RT_BUILDER, or pass the builder path")
    consts, dumps = args[0], args[1:]
    root = tempfile.mkdtemp(prefix="way2-hints-qjs-")
    mod, profile = os.path.join(root, "way2-hints-test"), os.path.join(root, "profile")
    before = listing()
    same, differ = [], []
    try:
        os.makedirs(os.path.join(mod, "src"))
        os.makedirs(os.path.join(mod, "test"))
        os.makedirs(profile)
        with open(os.path.join(mod, "mod.toml"), "w", encoding="utf-8", newline="\n") as f:
            f.write(MANIFEST)
        with open(os.path.join(mod, "src", "main.ts"), "w", encoding="utf-8", newline="\n") as f:
            f.write('import log from "longshot/log";\nlog.info("way2 hints test mod");\n')
        copy_ts(os.path.join(ROOT, "rng"), os.path.join(mod, "rng"))
        copy_ts(os.path.join(ROOT, "streams"), os.path.join(mod, "streams"))
        copy_ts(os.path.join(ROOT, "logic", "src"), os.path.join(mod, "logic", "src"))
        copy_ts(os.path.join(HINTS, "src"), os.path.join(mod, "hints", "src"))
        copy_ts(HERE, os.path.join(mod, "hints", "test"))
        test = "files.test.ts" if FILES else "rules.test.ts" if RULES else "unit.test.ts" if UNIT else "hints.test.ts"
        if RULES:
            with open(os.path.join(mod, "test", test), "w", encoding="utf-8", newline="\n") as f:
                f.write(RULES_TEST)
            with open(os.path.join(ROOT, "logic", "test", "rules_diff.ts"), encoding="utf-8") as g:
                src = g.read()
            for old, new in [('import { readFileSync } from "node:fs";', 'import { readFileSync, join, process, performance, console } from "./node_shim.ts";'),
                             ('import { join } from "node:path";', "")]:
                assert src.count(old) == 1, old
                src = src.replace(old, new)
            os.makedirs(os.path.join(mod, "logic", "test"), exist_ok=True)
            with open(os.path.join(mod, "logic", "test", "rules_diff.ts"), "w", encoding="utf-8", newline="\n") as f:
                f.write(src)
        else:
            shutil.copy(os.path.join(HERE, test), os.path.join(mod, "test", test))
        consts_text = ""
        if not UNIT:
            with open(consts, encoding="utf-8") as g:
                consts_text = g.read()
        for path in dumps:
            if RULES:
                files = {"consts": consts_text, "dump": open(path, encoding="utf-8").read()}
                for t in TABLES:
                    with open(os.path.join(RANDO, t), encoding="utf-8") as g:
                        files["rando/" + t] = g.read()
                # (a mod's file may be 8 MB at most: each file's text in modules of 2 M characters, joined by the shim)
                test_dir = os.path.join(mod, "logic", "test")
                for old in os.listdir(test_dir):
                    if old.startswith("data_"):
                        os.remove(os.path.join(test_dir, old))
                head, parts = ['import log from "longshot/log";\n'], []
                for key, text in files.items():
                    names = []
                    for k in range(0, max(len(text), 1), 2_000_000):
                        n = "data_%d" % len(head)
                        with open(os.path.join(test_dir, n + ".ts"), "w", encoding="utf-8", newline="\n") as g:
                            g.write("export default %s;\n" % json.dumps(text[k:k + 2_000_000]))
                        head.append('import %s from "./%s.ts";\n' % (n, n))
                        names.append(n)
                    parts.append("%s: %s" % (json.dumps(key), " + ".join(names)))
                with open(os.path.join(test_dir, "node_shim.ts"), "w", encoding="utf-8", newline="\n") as f:
                    f.write("".join(head) + "const FILES: Record<string, string> = { %s };\n" % ", ".join(parts))
                    f.write("export const readFileSync = (p: string, _e?: string): string => { if (!(p in FILES)) throw new Error(\"no file \" + p); return FILES[p]; };\n"
                            "export const join = (a: string, b: string): string => a + \"/\" + b;\n"
                            "let code = -1;\nexport const exitCode = (): number => code;\n"
                            "export const process = { argv: [\"qjs\", \"rules_diff.ts\", \"consts\", \"rando\", \"dump\"], exit: (c: number) => { code = c; } };\n"
                            "export const performance = { now: (): number => Date.now() };\n"
                            "export const console = { log: (s: string) => { for (const ln of String(s).split(\"\\n\")) log.info(\"[rules] \" + ln); } };\n")
                r = subprocess.run([EXE, "--profile", profile, "--output", "text", "mod", "test", mod, "--echo"],
                                   capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=1800)
                lines = [ln for ln in r.stdout.splitlines() if "[rules]" in ln]
                print("\n".join(lines) if lines else r.stdout[-6000:], flush=True)
                if r.stderr.strip():
                    print("stderr:", r.stderr[-3000:])
                (same if r.returncode == 0 else differ).append(os.path.basename(path))
                continue
            with open(os.path.join(mod, "hints", "test", "fixture.ts"), "w", encoding="utf-8", newline="\n") as f:
                if UNIT:
                    f.write("export default null;\n")
                else:
                    with open(path, encoding="utf-8") as g:
                        f.write("import { decode } from \"../../logic/src/py.ts\";\nconst raw = JSON.parse(%s);\nconst consts: Record<string, unknown> = {};\n"
                                "for (const k of Object.keys(raw)) consts[k] = decode(raw[k]);\n"
                                "export default [%s, consts, JSON.parse(%s)];\n" % (json.dumps(consts_text), json.dumps(os.path.basename(path)), json.dumps(g.read())))
            r = subprocess.run([EXE, "--profile", profile, "--output", "text", "mod", "test", mod, "--echo"],
                               capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=1800)
            lines = [ln for ln in r.stdout.splitlines() if "[hints]" in ln or "[files]" in ln]
            print("\n".join(lines) if lines else r.stdout[-6000:], flush=True)
            if r.stderr.strip():
                print("stderr:", r.stderr[-3000:])
            (same if r.returncode == 0 else differ).append(os.path.basename(path))
        print("QuickJS: %d dumps the same, %d not%s" % (len(same), len(differ), (": " + ", ".join(differ)) if differ else ""))
        return 1 if differ or not same else 0
    finally:
        shutil.rmtree(root, ignore_errors=True)
        print("deleted", root, "(gone)" if not os.path.exists(root) else "(NOT gone)")
        gone = clean(before)
        print("modstore/profile: %s" % ("removed " + ", ".join(gone) if gone else "nothing of this mod's there"))


if __name__ == "__main__":
    sys.exit(main())
