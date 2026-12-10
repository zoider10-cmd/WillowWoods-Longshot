"""The overnight bug hunt (the owner, 2026-12-09: "save longer tests for later so they can be ran overnight"), in the
test copy, one part after another, and a summary for the morning in the main checkout's share/overnight-<date>.md:

1. "Go there" to every check as young Link, then as the adult (scn_goto-all-child, scn_goto-all-adult), Link kept alive;
2. every test scenario in a row (each its own seed, as the runner makes them), but the long sweeps and the probes;
3. a soak: an hour of area changes with the frame and audio logs on (scn_sound-leak-fast, twice), its slow frames counted;
4. the scenarios again on Longshot's newest main, built from source when main moved (the owner, 2026-12-10: "Yes" to a
   main pass next to the release's), and what passes on the release but not on main;
5. the seed maker with pairs of settings changed together, and random seed numbers (no game: the seed maker refuses
   while the test game is open, so last).

  py -I longshot-mod/tools/overnight.py [--only goto,scenarios,soak,main,seeds]

Each part's whole output is kept beside the summary (share/overnight-<date>/<part>.txt). Nothing of the owner's is
touched: the runner works in the test copy and protects the owner's profiles and the shared grant file.

Pausing (the owner: "find a safe spot to pause the runs and work on the PR first, then continue"): the sweeps run in
chunks of a few areas and the scenarios in small groups, and before each piece the run looks for a file PAUSE in its
folder (share/overnight-<date>/PAUSE). While it is there the run writes PAUSED beside it and waits, the test game closed;
when PAUSE is taken away it goes on with the next piece."""
import argparse
import datetime
import json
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
SKIP_PREFIX = ("sound-leak", "probe-")   # (the probes: long, run one by one)
# (the boss tests other than Gohma: drafts that fail until each boss's last blow is found (share/design-boss-tests.md);
#  up to 25 min each, twice a night with the main pass: run one by one until they pass. The review of 083e0f42)
SKIP |= {"boss-king-dodongo", "boss-barinade", "boss-phantom-ganon", "boss-volvagia", "boss-morpha", "boss-bongo-bongo",
         "boss-twinrova", "boss-gohma-rewards"}
# (Longshot's newest main, built from source: the checkout fetched, the build kept while main stays where it was)
LONGSHOT_SRC = "C:/Users/beerc/Tools/longshot-main-src/upstream-main"
RELEASE = os.path.expandvars("%LOCALAPPDATA%/Longshot/data/versions/30d08cb4698413e0/Longshot.exe")
MAIN_POINTER = TEST_COPY + "/longshot-main-latest.txt"   # ("<Longshot.exe> <sha>": the last main that built)
PAIRS = ("rando_chests,rando_keys,rando_keyrings,rando_maps,rando_boss_keys,rando_entrances,rando_boss_shuffle,"
         "rando_shops,rando_skulltulas,rando_songs,rando_triforce_hunt,rando_progressive")


AREAS_A_CHUNK = 5          # (areas of a Go there chunk: about 15 to 20 minutes)
SCENARIOS_A_GROUP = 1      # (each scenario in a game of its own: in groups of 8, one's leftovers (a shop bought out, a talk
#  left open, the teleport limit) failed the next, the overnight run 2026-12-09; about 20 s more each)


def wants_empty(name):
    """a scenario whose head says "// saves: empty": run from the empty saves (a new game)"""
    try:
        with open(os.path.join(MOD_REPO, "scenarios", "scn_%s.ts" % name), encoding="utf-8") as f:
            return any(l.startswith("// saves: empty") for l in f.read().splitlines()[:40])
    except OSError:
        return False


def wait_if_paused(folder, say):
    pause, paused = os.path.join(folder, "PAUSE"), os.path.join(folder, "PAUSED")
    if not os.path.exists(pause):
        return
    open(paused, "w", encoding="utf-8").write("paused before %s, %s\n" % (say, datetime.datetime.now().strftime("%H:%M")))
    print("paused before %s" % say, flush=True)
    while os.path.exists(pause):
        time.sleep(20)
    try:
        os.remove(paused)
    except OSError:
        pass
    print("going on with %s" % say, flush=True)


def chunk_scenarios(who):
    """the Go there sweep of one age as scenario files of AREAS_A_CHUNK areas each (scn_zz-goto-<who>-NN.ts, made
    from scn_goto-all-<who>.ts; taken away again by clean_chunks): their names"""
    src = open(os.path.join(MOD_REPO, "scenarios", "scn_goto-all-%s.ts" % who), encoding="utf-8").read()
    head = "const ALL = ({{checks}} as Check[])"
    if head not in src:
        raise SystemExit("scn_goto-all-%s.ts has no %r to filter by area" % (who, head))
    folders = []
    for line in open(os.path.join(TEST_COPY, "profile", "mods", "willow-woods-seed", "checks.txt"), encoding="utf-8"):
        parts = line.split("|")
        if len(parts) > 3 and not line.startswith("#") and parts[2] not in folders:
            folders.append(parts[2])
    names = []
    for n, i in enumerate(range(0, len(sorted(folders)), AREAS_A_CHUNK), 1):
        only = sorted(folders)[i:i + AREAS_A_CHUNK]
        name = "zz-goto-%s-%02d" % (who, n)
        text = src.replace(head, "const ONLY: readonly string[] = %s;\n%s.filter((c) => ONLY.includes(c.folder))" % (
            json.dumps(only), head))
        text = text.replace("// within: 9000", "// within: 3600")
        open(os.path.join(MOD_REPO, "scenarios", "scn_%s.ts" % name), "w", encoding="utf-8", newline="\n").write(text)
        names.append(name)
    return names


def clean_chunks():
    for f in os.listdir(os.path.join(MOD_REPO, "scenarios")):
        if f.startswith("scn_zz-goto-"):
            os.remove(os.path.join(MOD_REPO, "scenarios", f))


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


def main_build(log):
    """Longshot.exe built from Longshot's newest main (origin/main fetched), made again only when main moved: (path, sha,
    note). A main that does not build (a77bf898c on 2026-12-10 stopped in Longshot's own content crate) leaves the last
    main that did, named in the note. The recipe of the bug 257 and #3719 A/Bs: git archive with its folder prefix,
    the release's from-source, then a build of the scenario profile, into longshot-main-<sha>; MAIN_POINTER names the
    last good one."""
    def git(*a):
        return subprocess.run(["git", "-C", LONGSHOT_SRC] + list(a), capture_output=True, text=True).stdout.strip()
    subprocess.run(["git", "-C", LONGSHOT_SRC, "fetch", "-q", "origin"], capture_output=True)
    sha = git("rev-parse", "origin/main")
    good = open(MAIN_POINTER).read().split() if os.path.isfile(MAIN_POINTER) else []
    last = (good[0], good[1]) if len(good) == 2 and os.path.isfile(good[0]) else (None, None)
    if len(sha) != 40:
        return last[0], last[1], "origin/main not read: the last main built"
    if last[1] == sha:
        return last[0], sha, ""
    out = "%s/longshot-main-%s" % (TEST_COPY, sha[:9])
    exe, archive = out + "/Longshot.exe", TEST_COPY + "/longshot-main-latest-src.tar.gz"
    with open(log, "w", encoding="utf-8") as f:
        steps = [["git", "-C", LONGSHOT_SRC, "archive", "--format=tar.gz", "--prefix=longshot-%s/" % sha, "-o", archive, sha],
                 [RELEASE, "from-source", "--archive", archive, "--commit", sha, "--out", out, "--output", "text"],
                 [exe, "build", "--profile", TEST_COPY + "/scenario-profile", "--output", "text"]]
        if os.path.isdir(out):
            subprocess.run(["cmd", "/c", "rmdir", "/s", "/q", out.replace("/", "\\")], capture_output=True)
        for st in steps:
            f.write("$ %s\n" % " ".join(st)); f.flush()
            try:
                code = subprocess.run(st, stdout=f, stderr=subprocess.STDOUT, timeout=3 * 3600).returncode
            except subprocess.TimeoutExpired:   # (the review of bf244473: uncaught, it stopped the whole night)
                f.write(chr(10) + "(stopped after 3 hours)" + chr(10))
                code = -1
            if code != 0:
                subprocess.run(["cmd", "/c", "rmdir", "/s", "/q", out.replace("/", "\\")], capture_output=True)
                why = "main %s did not build (%s stopped; %s)" % (sha[:9], os.path.basename(st[0]), log)
                return last[0], last[1], why + (": the last main built instead" if last[0] else "")
    open(MAIN_POINTER, "w").write("%s %s\n" % (exe, sha))
    if last[0] and "/longshot-main-" in last[0].replace("\\", "/"):   # (the one before, made by this: its room back)
        subprocess.run(["cmd", "/c", "rmdir", "/s", "/q", os.path.dirname(last[0]).replace("/", "\\")], capture_output=True)
    return exe, sha, ""


def by_name(res):
    """{scenario: PASS, FAIL or SKIP} from the runner's result lines"""
    out = {}
    for r in res:
        w = r.split()
        if len(w) >= 2:
            out[w[1]] = w[0]
    return out


def results(path):
    text = open(path, encoding="utf-8", errors="replace").read()
    return [l for l in text.splitlines() if re.match(r"^(PASS|FAIL|SKIP) ", l)], text


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--only", default="goto,scenarios,soak,main,seeds")
    p.add_argument("--name", default="", help="the summary's name after overnight- (the date when left out)")
    a = p.parse_args()
    parts = a.only.split(",")
    day = a.name or datetime.datetime.now().strftime("%Y%m%d")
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
            clean_chunks()
            chunks = chunk_scenarios(who)
            bad, res, t0 = [], [], time.time()
            for n, name in enumerate(chunks, 1):
                wait_if_paused(folder, "Go there, %s, chunk %d of %d" % (who, n, len(chunks)))
                out = os.path.join(folder, "goto-%s-%02d.txt" % (who, n))
                runner(["tools/scenario_run.py", "--saves", EMPTY, name], out, 1)
                r, text = results(out)
                res += r
                found = re.search(r"note: checks that left Link elsewhere: (\[.*\])", text)
                try:
                    bad += json.loads(found.group(1)) if found else []
                except ValueError:
                    bad += [found.group(1)] if found else []
            clean_chunks()
            lines += ["## Go there, %s (%d min, %d chunks)" % (who, (time.time() - t0) // 60, len(chunks)), ""]
            lines += ["- " + r[:300] for r in res if not r.startswith("PASS")]
            lines += ["- checks that left Link elsewhere: %d" % len(bad)] + ["  - " + str(x)[:300] for x in bad[:80]] + [""]
            write()
    def scenario_groups():
        listed = subprocess.run([sys.executable, "-I", "tools/scenario_run.py", "--list"], cwd=MOD_REPO, capture_output=True,
                                text=True, encoding="utf-8", errors="replace").stdout.splitlines()
        names = [l.split()[0] for l in listed if l.strip() and "(skipped" not in l]
        names = [n for n in names if n not in SKIP and not n.startswith(SKIP_PREFIX)]
        # (a scenario whose head says "// saves: empty" starts from a new game: the item tests, from their own group;
        #  the overnight run 2026-12-09 ran them on the test profile's save, 3 pieces held, and they missed)
        empty = [n for n in names if wants_empty(n)]
        names = [n for n in names if n not in empty]
        groups = [(g, []) for g in (names[i:i + SCENARIOS_A_GROUP] for i in range(0, len(names), SCENARIOS_A_GROUP))]
        groups += [([n], ["--saves", EMPTY]) for n in empty]
        return names + empty, groups

    def run_scenarios(label, prefix, longshot=None):
        names, groups = scenario_groups()
        res, t0 = [], time.time()
        for n, (group, extra) in enumerate(groups, 1):
            wait_if_paused(folder, "%s, group %d of %d" % (label, n, len(groups)))
            out = os.path.join(folder, "%s-%02d.txt" % (prefix, n))
            use = ["--longshot", longshot] if longshot else []
            runner(["tools/scenario_run.py", "--make-seed"] + use + extra + group, out, 1.5)
            res += results(out)[0]
        return names, res, time.time() - t0

    release = None
    if "scenarios" in parts:
        names, res, secs = run_scenarios("the scenarios", "scenarios")
        release = by_name(res)
        passed = sum(1 for r in res if r.startswith("PASS"))
        lines += ["## Every scenario (%d of them, %d min): %d passed" % (len(names), secs // 60, passed), ""]
        lines += ["- " + r[:300] for r in res if not r.startswith("PASS")] + [""]
        write()
    if "soak" in parts:
        env = dict(os.environ, HOS_FPS_LOG="1", HOS_AUDIO_STATS="1")
        for n in (1, 2):
            wait_if_paused(folder, "soak %d" % n)
            out = os.path.join(folder, "soak-%d.txt" % n)
            code, secs = runner(["tools/scenario_run.py", "--saves", EMPTY, "sound-leak-fast"], out, 1, env)
            res, text = results(out)
            scan = [l.strip() for l in text.splitlines() if re.search(r"log scan|^\s+(WARN|ERROR|FAULT|SLOW)", l)]
            lines += ["## Soak %d (%d min)" % (n, secs // 60), ""] + ["- " + r[:300] for r in res] + ["  - " + s[:300] for s in scan[:15]] + [""]
            write()
    if "main" in parts:
        wait_if_paused(folder, "the build of Longshot's main")
        exe, sha, note = main_build(os.path.join(folder, "main-build.txt"))
        if note:
            lines += ["Longshot's main: " + note, ""]
        if not exe:
            lines += ["## On Longshot's main: not run (no main built yet)", ""]
        else:
            names, res, secs = run_scenarios("the scenarios on main", "main", exe)
            on_main = by_name(res)
            passed = sum(1 for r in res if r.startswith("PASS"))
            lines += ["## Every scenario on Longshot's main @ %s (%d min): %d of %d passed" % (sha[:9], secs // 60, passed, len(names)), ""]
            if release is not None:
                worse = sorted(n for n, r in release.items() if r == "PASS" and on_main.get(n) == "FAIL")
                better = sorted(n for n, r in release.items() if r == "FAIL" and on_main.get(n) == "PASS")
                lines += ["Passes on the release (4.1), fails on main: a change coming in Longshot's next release, or a new "
                          "Longshot bug (run it again first: a scenario can miss once):", ""]
                lines += ["- " + r[:300] for r in res if r.split()[1:2] and r.split()[1] in worse] or ["- none"]
                lines += ["", "Fails on the release, passes on main: %s" % (", ".join(better) or "none"), ""]
            else:
                lines += ["- " + r[:300] for r in res if not r.startswith("PASS")] + [""]
        write()
    if "seeds" in parts:
        for label, args, hours in (("pairs of settings", ["--pairs", PAIRS], 4), ("random seeds", ["--seeds", "20"], 2)):
            wait_if_paused(folder, "the seed maker, %s" % label)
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
