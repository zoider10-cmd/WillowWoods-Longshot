"""The overnight bug hunt (the owner, 2026-12-09: "save longer tests for later so they can be ran overnight"), in the
test copy, one part after another, and a summary for the morning in the main checkout's share/overnight-<date>.md:

1. "Go there" to every check as young Link, then as the adult (scn_goto-all-child, scn_goto-all-adult), Link kept alive;
2. every test scenario in a row (each its own seed, as the runner makes them), but the long sweeps and the probes;
3. a soak: an hour of area changes with the frame and audio logs on (scn_sound-leak-fast, twice), its slow frames counted;
4. the seed maker with pairs of settings changed together, and random seed numbers (no game: the seed maker refuses
   while the test game is open, so last).

  py -I longshot-mod/tools/overnight.py [--only goto,scenarios,soak,seeds]

Each part's whole output is kept beside the summary (share/overnight-<date>/<part>.txt). Nothing of the owner's is
touched: the runner works in the test copy and protects the owner's profiles and the shared grant file."""
import argparse
import datetime
import os
import re
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
MOD_REPO = os.path.dirname(HERE)
TEST_COPY = "F:/Games/longshot-ww-test"
EMPTY = TEST_COPY + "/items-empty-saves"
SHARE = "C:/Users/beerc/Hookshot/share"
# (left out of the scenario sweep: the sweeps of their own, the probes, the long sound recipes, one that needs
#  environment settings, and two another session keeps)
SKIP = {"goto-all-child", "goto-all-adult", "visit-all", "visit-adult", "goto-flagged", "save-probe", "keyring-icon-probe",
        "shelf-dungeon-look", "nut-room", "well-room5", "items-shelves", "minimap", "listen", "night-sound"}
SKIP_PREFIX = ("sound-leak",)
PAIRS = ("rando_chests,rando_keys,rando_keyrings,rando_maps,rando_boss_keys,rando_entrances,rando_boss_shuffle,"
         "rando_shops,rando_skulltulas,rando_songs,rando_triforce_hunt,rando_progressive")


def runner(args, out, hours, env=None):
    t = time.time()
    with open(out, "w", encoding="utf-8") as f:
        try:
            p = subprocess.run([sys.executable, "-I"] + args, cwd=MOD_REPO, stdout=f, stderr=subprocess.STDOUT,
                               timeout=hours * 3600, env=env)
            code = p.returncode
        except subprocess.TimeoutExpired:
            f.write("\n(stopped after %.1f hours)\n" % hours)
            code = -1
    return code, time.time() - t


def results(path):
    text = open(path, encoding="utf-8", errors="replace").read()
    return [l for l in text.splitlines() if re.match(r"^(PASS|FAIL|SKIP) ", l)], text


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--only", default="goto,scenarios,soak,seeds")
    a = p.parse_args()
    parts = a.only.split(",")
    day = datetime.datetime.now().strftime("%Y%m%d")
    folder = os.path.join(SHARE, "overnight-" + day)
    os.makedirs(folder, exist_ok=True)
    summary = os.path.join(SHARE, "overnight-%s.md" % day)
    lines = ["# Overnight bug hunt, %s" % datetime.datetime.now().strftime("%Y-%m-%d %H:%M"), "",
             "Each part's whole output is in `share/overnight-%s/`." % day, ""]

    def write():
        open(summary, "w", encoding="utf-8", newline="\n").write("\n".join(lines) + "\n")

    write()
    if "goto" in parts:
        for who in ("child", "adult"):
            out = os.path.join(folder, "goto-%s.txt" % who)
            code, secs = runner(["tools/scenario_run.py", "--saves", EMPTY, "goto-all-" + who], out, 5)
            res, text = results(out)
            found = re.search(r"note: checks that left Link elsewhere: (\[.*\])", text)
            try:
                import json
                bad = json.loads(found.group(1)) if found else []
            except ValueError:
                bad = [found.group(1)] if found else []
            lines += ["## Go there, %s (%d min)" % (who, secs // 60), ""] + ["- " + r[:300] for r in res]
            lines += ["- checks that left Link elsewhere: %d" % len(bad)] + ["  - " + str(b)[:300] for b in bad[:80]] + [""]
            write()
    if "scenarios" in parts:
        listed = subprocess.run([sys.executable, "-I", "tools/scenario_run.py", "--list"], cwd=MOD_REPO, capture_output=True,
                                text=True, encoding="utf-8", errors="replace").stdout.splitlines()
        names = [l.split()[0] for l in listed if l.strip() and "(skipped" not in l]
        names = [n for n in names if n not in SKIP and not n.startswith(SKIP_PREFIX)]
        out = os.path.join(folder, "scenarios.txt")
        code, secs = runner(["tools/scenario_run.py", "--make-seed"] + names, out, 4)
        res, _ = results(out)
        passed = sum(1 for r in res if r.startswith("PASS"))
        lines += ["## Every scenario (%d of them, %d min): %d passed" % (len(names), secs // 60, passed), ""]
        lines += ["- " + r[:300] for r in res if not r.startswith("PASS")] + [""]
        write()
    if "soak" in parts:
        env = dict(os.environ, HOS_FPS_LOG="1", HOS_AUDIO_STATS="1")
        for n in (1, 2):
            out = os.path.join(folder, "soak-%d.txt" % n)
            code, secs = runner(["tools/scenario_run.py", "--saves", EMPTY, "sound-leak-fast"], out, 1, env)
            res, text = results(out)
            scan = [l.strip() for l in text.splitlines() if re.search(r"log scan|^\s+(WARN|ERROR|FAULT|SLOW)", l)]
            lines += ["## Soak %d (%d min)" % (n, secs // 60), ""] + ["- " + r[:300] for r in res] + ["  - " + s[:300] for s in scan[:15]] + [""]
            write()
    if "seeds" in parts:
        for label, args, hours in (("pairs of settings", ["--pairs", PAIRS], 4), ("random seeds", ["--seeds", "20"], 2)):
            out = os.path.join(folder, "seeds-%s.txt" % label.split()[0])
            code, secs = runner(["tools/seed_stress.py"] + args, out, hours)
            text = open(out, encoding="utf-8", errors="replace").read()
            made = len(re.findall(r": made \(", text))
            bad = [l.strip() for l in text.splitlines() if "NOT MADE" in l]
            lines += ["## Seed maker: %s (%d min): %d made, %d not" % (label, secs // 60, made, len(bad)), ""]
            lines += ["- " + b[:400] for b in bad[:40]] + [""]
            write()
    lines += ["Finished %s." % datetime.datetime.now().strftime("%Y-%m-%d %H:%M")]
    write()
    print("summary: " + summary)
    return 0


if __name__ == "__main__":
    sys.exit(main())
