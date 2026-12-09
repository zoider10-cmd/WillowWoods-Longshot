"""Scenarios run in the Longshot test copy, and the run's log scanned (the owner, 2026-12-07: "improve our testing").

  python -I tools/scenario_run.py [names...] [--keep] [--installed] [--saves FOLDER] [--list]

What it does, in a folder of its own for each run (<test copy>/scenario-runs/<time>/: report.md, game.log, pictures):
  1. A profile of its own, <test copy>/scenario-profile: the test profile's mods, settings, trust and seed copied, and
     its saves (or --saves FOLDER's). The test profile itself is never changed: the owner's saves stay as they are.
  2. The Willow Woods mod run from <test copy>/dev-scenario (`mod run --eval`): the profile's copy (its seed data)
     with this repository's src/ (--installed: the profile's own), so the newest code is what is tried.
  3. The game started, the title passed (A three times: Continue, the newest save), and each scenario evaluated in
     the mod (scenarios/scn_<name>.ts, with scenarios/scn_lib.ts): it writes "SCN <run> ..." lines, and this script
     reads them, holds the buttons it asks for, answers a game over with Try Again, and stops it when nothing moves
     outside play for 30 s (a hang) or its time is up.
  4. The run's whole log through tools/log_scan.py: a mod's warnings and faults are in the report, passed or not.
  5. The game closed (--keep: left running, and the next run uses it).
A scenario's head says what it needs: "// needs: rando_x=1" (the seed's settings: else SKIP), "// expect-log: <regex>"
(a line of the game's log while it ran: else FAIL), "// within: <s>" (the whole scenario's time, 180).
"{{check:<the Checks page's name>}}" in a scenario is that check's record from the seed (JSON).
The exit code is 0 only when every scenario passed or was skipped and the scan found no fault.
"""
import argparse
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import log_scan  # noqa: E402

TEST_COPY = "F:/Games/longshot-ww-test"
LONGSHOT = os.path.expandvars("%LOCALAPPDATA%/Longshot/data/versions/30d08cb4698413e0/Longshot.exe")
# (a driven `mod run` makes the game build's own user folder, builds\<id>\user; once there, every later start of that
# build uses it, the launcher's too: the owner's menu settings vanished once (2026-12-06), and its
# longshot_mod_items.txt gave a run's items again in the next run (2026-12-07: a scenario's gauntlet given, the next
# run's "Link has every gauntlet"). So it is moved aside, user.from-driven-runs-<time>, before and after each run)
VERSIONS = os.path.expandvars("%LOCALAPPDATA%/Longshot/data/versions")
WAITS_GRANT = re.compile(r"willowwoods/willow-woods.*: not started: it waits for the player to grant: (.+?)\. The game asks")
GRANTED = "willowwoods/willow-woods: the player granted"
ALLOW_WAIT = 600   # (seconds the run waits for the player's Allow)


def builds_user(versions=VERSIONS, extra=()):
    """the game builds' user folders a driven run made (builds/<id>/user); extra: other version folders (a version
    built elsewhere, as a build of main in the test copy, which keeps its builds beside its Longshot.exe)"""
    out = []
    folders = [os.path.join(versions, v) for v in (os.listdir(versions) if os.path.isdir(versions) else [])]
    known = [os.path.normcase(os.path.normpath(f)) for f in folders]
    for v in folders + [e for e in extra if os.path.normcase(os.path.normpath(e)) not in known]:
        b = os.path.join(v, "builds")
        for bid in os.listdir(b) if os.path.isdir(b) else []:
            u = os.path.join(b, bid, "user")
            if os.path.isdir(u):
                out.append(u)
    return out


def set_users_aside(versions=VERSIONS, extra=()):
    """each build's user folder moved aside (user.from-driven-runs-<time>); the new names"""
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    moved = []
    for u in builds_user(versions, extra):
        to = u + ".from-driven-runs-" + stamp
        n = 1
        while os.path.exists(to):
            n += 1
            to = "%s.from-driven-runs-%s-%d" % (u, stamp, n)
        os.rename(u, to)
        moved.append(to)
    return moved


def permissions_of(toml):
    """a mod.toml's permissions"""
    with open(toml, encoding="utf-8") as f:
        m = PERMISSIONS.search(f.read())
    return re.findall(r'"([^"]+)"', m.group(0)) if m else []


def to_allow(toml, kept):
    """the permissions the game will ask the player for: the dev copy's, less those granted in the last run"""
    return [x for x in permissions_of(toml) if x not in set(kept or [])]


SCENARIOS = os.path.join(REPO, "scenarios")
LIB = "scn_lib.ts"
HUNG_AFTER = 30      # (seconds outside play with Link and the map unchanged: a hang)
ANSWER_AFTER = 10    # (... and before that, A pressed once: a talk or a get scene waiting for a button)
GAME_OVERS = 3       # (Try Again pressed at most this many times in a scenario)


def heads(text):
    """a scenario's head: {"needs": [(key, value)], "expect-log": [regex], "within": seconds}"""
    out = {"needs": [], "expect-log": [], "within": 180}
    for line in text.splitlines():
        m = re.match(r"//\s*(needs|expect-log|within):\s*(.+?)\s*$", line)
        if not m:
            continue
        if m.group(1) == "needs":
            out["needs"] += [tuple(x.split("=", 1)) for x in m.group(2).split() if "=" in x]
        elif m.group(1) == "expect-log":
            out["expect-log"].append(m.group(2))
        else:
            out["within"] = float(m.group(2))
    return out


def unmet(needs, ini):
    """the needs the seed's settings don't meet, as words ("" when all are met)"""
    return ", ".join("%s=%s (the seed has %s)" % (k, v, ini.get(k, "none")) for k, v in needs if ini.get(k) != v)


def fill(text, checks, seed=None):
    """{{check:<name>}} made the check's record (JSON); a name the seed lacks: ValueError. {{checks}}: every check;
    {{seed:<key>}}: a part of the seed's data (null when it lacks it: `keyrings`, the keys each dungeon's ring is)"""
    by_name = {c["name"]: c for c in checks}

    def one(m):
        if m.group(1) not in by_name:
            raise ValueError("no check named %r in the seed" % m.group(1))
        return json.dumps(by_name[m.group(1)])
    text = text.replace("{{checks}}", json.dumps(checks))   # (every check, for a scenario that picks one itself)
    text = re.sub(r"\{\{seed:(\w+)\}\}", lambda m: json.dumps((seed or {}).get(m.group(1))), text)
    return re.sub(r"\{\{check:(.+?)\}\}", one, text)


def options(path):
    out = {}
    if os.path.isfile(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                if "=" in line and not line.lstrip().startswith(("#", ";")):
                    k, v = line.split("=", 1)
                    out[k.strip()] = v.strip()
    return out


def seed_data(mod_dir):
    """the seed's data from the mod's folder (seed.json, its checks' parts joined)"""
    import seed_to_mod
    return seed_to_mod.read_mod_data(mod_dir) or {}


class Verdict:
    """what the log said of one scenario"""

    def __init__(self, run):
        self.run, self.result, self.why, self.steps, self.notes, self.presses = run, None, "", [], [], []
        self.game_overs, self.last_see, self.still_since, self.answered = 0, None, None, False

    def line(self, words, at):
        """one "SCN <run> ..." line's words; what to press, if anything"""
        kind, _, rest = words.partition(" ")
        if kind in ("STEP", "PRESS") and self.still_since is not None:
            # (the scenario is working: a shop's screens stand still while it presses its way through them)
            self.still_since, self.answered = at, False
        if kind == "STEP":
            self.steps.append(rest)
        elif kind == "NOTE":
            self.notes.append(rest)
        elif kind in ("PASS", "FAIL", "SKIP"):
            if self.result is None:
                self.result, self.why = kind, rest
        elif kind == "PRESS":
            buttons, _, frames = rest.partition(" ")
            return (buttons, int(frames or 6))
        elif kind == "SEE":
            parts = (rest.split() + ["?"] * 6)[:6]
            mode, life = parts[0], parts[5]
            look = tuple(parts[:5])
            if look != self.last_see or mode == "play":
                self.last_see, self.still_since, self.answered = look, at, False
            elif self.still_since is not None and at - self.still_since >= HUNG_AFTER and self.result is None:
                self.result, self.why = "FAIL", "HUNG: %s in %s, nothing moved for %d s" % (mode, parts[2], HUNG_AFTER)
            elif self.still_since is not None and at - self.still_since >= ANSWER_AFTER and not self.answered:
                self.answered = True
                self.notes.append("A pressed: %s for %d s with nothing moving (a talk waiting?)" % (mode, ANSWER_AFTER))
                return ("A", 6)
            if life == "0" and self.game_overs < GAME_OVERS:
                self.game_overs += 1
                return ("A", 6)
        return None


class Game:
    def __init__(self, longshot, profile, dev, log_path):
        self.longshot, self.profile, self.dev, self.log_path = longshot, profile, dev, log_path

    def bridge(self, *args, timeout=200):
        r = subprocess.run([self.longshot, "--profile", self.profile, "mod", *args], cwd=self.dev,
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
        return (r.stdout + r.stderr).strip()

    def answers(self, *args, timeout=60):
        """whether the game answered the bridge's call with a yes (a wait met in time)"""
        try:
            r = subprocess.run([self.longshot, "--profile", self.profile, "mod", *args], cwd=self.dev,
                               capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
        except subprocess.TimeoutExpired:
            return False
        return r.returncode == 0 and "no game answers" not in (r.stdout + r.stderr)

    def running(self):
        out = subprocess.run(["tasklist"], capture_output=True, text=True).stdout.lower()
        return "longshot-game" in out

    def wait_allow(self):
        """when the game says the mod waits for the player's grant: said, and waited for (ALLOW_WAIT at most)"""
        asked = None
        for line in self.lines():
            m = WAITS_GRANT.search(line)
            if m:
                asked = m.group(1)
        if not asked or any(GRANTED in l for l in self.lines()):
            return
        print("WAITING FOR ALLOW: the game asks the player to allow %s (Longshot's menu, Mods tab: press Allow)" % asked, flush=True)
        t0 = time.time()
        while time.time() - t0 < ALLOW_WAIT:
            if any(GRANTED in l for l in self.lines()):
                print("  allowed after %d s" % (time.time() - t0), flush=True)
                time.sleep(5)
                return
            time.sleep(3)
        print("  not allowed in %d s: the run goes on without the mod" % ALLOW_WAIT, flush=True)

    def start(self):
        with open(self.log_path, "w", encoding="utf-8") as log:
            subprocess.Popen([self.longshot, "--profile", self.profile, "--output", "text", "mod", "run", ".", "--eval"],
                             cwd=self.dev, stdout=log, stderr=subprocess.STDOUT,
                             creationflags=getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0))
        time.sleep(10)
        # (the title, or play at once: the test profile may skip the title and load the newest save itself, a setting
        #  of Longshot's the owner turned on 2026-12-08; then no A is pressed, which would act in play)
        at = None
        for _ in range(60):
            if self.answers("wait", "state", "--state", "menu", "--timeout", "10"):
                at = "menu"
                break
            if self.answers("wait", "in_play", "--timeout", "5"):
                at = "play"
                break
        self.wait_allow()
        if at != "play":
            for _ in range(3):   # (the title: Continue, then the newest save)
                time.sleep(3)
                self.bridge("press", "A", "--frames", "6")
        out = self.bridge("wait", "in_play", "--timeout", "150", timeout=170)
        time.sleep(5)
        return out

    def stop(self):
        self.bridge("quit", timeout=60)
        for _ in range(20):
            if not self.running():
                return
            time.sleep(3)
        subprocess.run(["taskkill", "/IM", "longshot-game.exe", "/F"], capture_output=True)

    def lines(self):
        with open(self.log_path, encoding="utf-8", errors="replace") as f:
            return f.read().splitlines()


def prepare(test_copy, saves, installed):
    """the scenario profile and the dev mod made from the test profile; their paths"""
    src_profile = os.path.join(test_copy, "profile")
    profile = os.path.join(test_copy, "scenario-profile")
    dev = os.path.join(test_copy, "dev-scenario")
    kept = granted(os.path.join(profile, "profile.json"))
    shutil.rmtree(profile, ignore_errors=True)
    os.makedirs(profile)
    for name in ("profile.json", "trust.json"):
        if os.path.isfile(os.path.join(src_profile, name)):
            shutil.copy2(os.path.join(src_profile, name), profile)
    if kept:
        grant_again(os.path.join(profile, "profile.json"), kept)
    for name in ("settings", "mods"):
        if os.path.isdir(os.path.join(src_profile, name)):
            shutil.copytree(os.path.join(src_profile, name), os.path.join(profile, name),
                            ignore=shutil.ignore_patterns("willow-woods") if name == "mods" else None)
    shutil.copytree(saves or os.path.join(src_profile, "saves"), os.path.join(profile, "saves"))
    shutil.rmtree(dev, ignore_errors=True)
    shutil.copytree(os.path.join(src_profile, "mods", "willow-woods"), dev)
    if not installed:
        shutil.rmtree(os.path.join(dev, "src"))
        shutil.copytree(os.path.join(REPO, "willow-woods", "src"), os.path.join(dev, "src"))
        # (the repository's whole manifest: its src may read a setting, or use a permission, the installed copy's lacks:
        # health_bars, 2026-12-07, "declares no setting")
        shutil.copy2(os.path.join(REPO, "willow-woods", "mod.toml"), os.path.join(dev, "mod.toml"))
        # (and the seed's data given what this code adds to a kept seed: the checks' ways, 2026-12-07)
        seed = os.path.join(src_profile, "mods", "willow-woods-seed")
        if os.path.isdir(seed):
            import seed_to_mod
            seed_to_mod.add_pots(dev, seed)
    shutil.copy2(os.path.join(SCENARIOS, LIB), dev)
    allow_turning(os.path.join(dev, "mod.toml"))
    asks = to_allow(os.path.join(dev, "mod.toml"), kept)
    if asks:
        print("NEEDS ALLOW: the game will ask the player to allow %s for Willow Woods (Longshot's menu, Mods tab)"
              % ", ".join(asks), flush=True)
    return profile, dev


MOD_ID = "willowwoods/willow-woods"


def granted(profile_json):
    """what the player granted the Willow Woods mod in the last scenario profile (the game's own question, answered
    by them: the owner allowed actors.write there, 2026-12-07); None when that profile or its entry is missing"""
    try:
        with open(profile_json, encoding="utf-8") as f:
            mods = json.load(f).get("mods", [])
    except (OSError, ValueError):
        return None
    for m in mods:
        if m.get("id") == MOD_ID and m.get("granted"):
            return list(m["granted"])
    return None


def grant_again(profile_json, grants):
    """the new scenario profile given the grants the player made in the last one, so the game does not ask each run"""
    with open(profile_json, encoding="utf-8") as f:
        data = json.load(f)
    for m in data.get("mods", []):
        if m.get("id") == MOD_ID:
            m["granted"] = sorted(set(m.get("granted", [])) | set(grants))
    with open(profile_json, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2)


PERMISSIONS = re.compile(r"(?m)^permissions = \[.*\]$")


def use_permissions(toml, repo_toml):
    """the dev copy's mod.toml given the repository's permissions (its src may use one the installed copy lacks: the
    sword's input.read, 2026-12-07); the game asks the player for a new one once"""
    with open(repo_toml, encoding="utf-8") as f:
        want = PERMISSIONS.search(f.read())
    with open(toml, encoding="utf-8") as f:
        text = f.read()
    if want and PERMISSIONS.search(text):
        text = PERMISSIONS.sub(lambda _m: want.group(0), text, count=1)
        with open(toml, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)


def allow_turning(toml):
    """the dev copy's mod.toml given actors.write, for scn_lib's turn (Link faced to a chest or a counter), and
    camera.write, for scn_lib's look (the camera put before a thing for a picture), and actors.pose (src/spin.ts asks
    for it in play, where a driven run has no one to answer); the profile's own copy and the
    players' mod are left as they are"""
    with open(toml, encoding="utf-8") as f:
        text = f.read()
    for perm in ("actors.write", "camera.write", "actors.pose"):
        listed = re.search(r'(?m)^permissions = \[[^\]]*\]', text)   # (not optionalPermissions: those ask in play)
        if not listed or '"%s"' % perm not in listed.group(0):
            text = re.sub(r'(?m)^(permissions = \[)', r'\1"%s", ' % perm, text, count=1)
        # (and taken out of optionalPermissions: Longshot refuses a mod that lists one in both, and the game never
        #  started, 2026-12-08)
        text = re.sub(r'(?m)^(optionalPermissions = \[[^\]]*)\]', lambda m: re.sub(r'"%s",?\s*' % re.escape(perm), "", m.group(1)).rstrip(", ") + "]", text)
    text = re.sub(r'(?m)^optionalPermissions = \[\s*\][^\n]*\n', "", text)   # (none left: the line goes)
    with open(toml, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def run_one(game, name, ini, checks, out_dir, seed=None):
    """one scenario: (result, why, steps, notes)"""
    path = os.path.join(SCENARIOS, "scn_%s.ts" % name)
    with open(path, encoding="utf-8") as f:
        text = f.read()
    head = heads(text)
    missing = unmet(head["needs"], ini)
    if missing:
        return "SKIP", "the seed lacks " + missing, [], []
    try:
        text = fill(text, checks, seed)
    except ValueError as e:
        return "SKIP", str(e), [], []
    run = "%s-%d" % (name, int(time.time()))
    reloads = sum("reloading (its files changed)" in ln for ln in game.lines())
    with open(os.path.join(game.dev, "scn_%s.ts" % name), "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    with open(os.path.join(game.dev, "scn_go.ts"), "w", encoding="utf-8", newline="\n") as f:
        f.write('import { run } from "./scn_lib.ts";\nimport steps from "./scn_%s.ts";\nrun("%s", steps);\n' % (name, run))
    for _ in range(40):   # (the mod reloads as its folder changes: the eval waits for it)
        if sum("reloading (its files changed)" in ln for ln in game.lines()) > reloads:
            break
        time.sleep(0.25)
    time.sleep(1)
    start = len(game.lines())
    said = game.bridge("eval", "-f", "scn_go.ts", timeout=60)
    if "threw" in said or "rror" in said:
        return "FAIL", "the scenario did not start: " + said[-300:], [], []
    v, seen, t0 = Verdict(run), 0, time.time()
    while v.result is None:
        time.sleep(0.5)
        lines = game.lines()[start:]
        for ln in lines[seen:]:
            m = re.search(r"SCN %s (.*)$" % re.escape(run), ln)
            if m and m.group(1).startswith("SHOT "):   # (a picture asked for by the scenario: shot(), <name>-<label>.png)
                label = re.sub(r"[^A-Za-z0-9_-]+", "-", m.group(1)[5:]).strip("-") or "shot"
                game.bridge("shot", os.path.join(out_dir, "%s-%s.png" % (name, label)).replace("\\", "/"), timeout=60)
                continue
            if m:
                ask = v.line(m.group(1), time.time())
                if ask:
                    game.bridge("press", ask[0], "--frames", str(ask[1]), timeout=60)
        seen = len(lines)
        if time.time() - t0 > head["within"] and v.result is None:
            v.result, v.why = "FAIL", "not over in %d s (the last step: %s)" % (head["within"], v.steps[-1] if v.steps else "none")
    if v.result == "PASS":
        said_lines = game.lines()[start:]
        for want in head["expect-log"]:
            if not any(re.search(want, ln) for ln in said_lines):
                v.result, v.why = "FAIL", "the log never said /%s/" % want
    if v.result == "FAIL":
        game.bridge("shot", os.path.join(out_dir, "%s.png" % name).replace("\\", "/"), timeout=60)
    return v.result, v.why, v.steps, v.notes


def main():
    p = argparse.ArgumentParser()
    p.add_argument("names", nargs="*", help="scenarios (scenarios/scn_<name>.ts); none: all")
    p.add_argument("--test-copy", default=TEST_COPY)
    p.add_argument("--longshot", default=LONGSHOT)
    p.add_argument("--saves", help="the saves to start from (a profile's saves folder); the test profile's when none")
    p.add_argument("--installed", action="store_true", help="the profile's own mod code, not this repository's")
    p.add_argument("--keep", action="store_true", help="the game left running after")
    p.add_argument("--list", action="store_true")
    a = p.parse_args()
    every = sorted(f[4:-3] for f in os.listdir(SCENARIOS) if f.startswith("scn_") and f.endswith(".ts") and f != LIB)
    if a.list:
        print("\n".join(every))
        return 0
    names = a.names or every
    for n in names:
        if n not in every:
            raise SystemExit("no scenario %s (there are: %s)" % (n, ", ".join(every)))
    out_dir = os.path.join(a.test_copy, "scenario-runs", datetime.datetime.now().strftime("%Y%m%d-%H%M%S"))
    os.makedirs(out_dir)
    probe = Game(a.longshot, os.path.join(a.test_copy, "scenario-profile"), os.path.join(a.test_copy, "dev-scenario"),
                 os.path.join(a.test_copy, "scenario-runs", "game.log"))
    kept = probe.running()
    if kept and not os.path.isfile(probe.log_path):
        raise SystemExit("a Longshot game is running that this script did not start: close it first")
    if kept:
        print("the game left running by the last run (--keep) is used")
        game = probe
    else:
        for m in set_users_aside(extra=[os.path.dirname(os.path.abspath(a.longshot))]):
            print("moved a driven run's build user folder aside: %s" % m, flush=True)
        profile, dev = prepare(a.test_copy, a.saves, a.installed)
        game = Game(a.longshot, profile, dev, probe.log_path)
        t0 = time.time()
        print("starting the game ...", flush=True)
        said = game.start()
        print("  in play after %d s (%s)" % (time.time() - t0, said.splitlines()[-1] if said else "?"), flush=True)
    log_start = 0 if not kept else len(game.lines())
    ini = options(os.path.join(a.test_copy, "profile", "willow-woods-seed-maker", "hookshot_options.ini"))
    seed = seed_data(game.dev)
    checks = seed.get("checks", [])
    results = []
    for name in names:
        t0 = time.time()
        r = run_one(game, name, ini, checks, out_dir, seed)
        results.append((name,) + r)
        print("%-5s %s  (%d s)%s" % (r[0], name, time.time() - t0, ": " + r[1] if r[1] else ""), flush=True)
        for n in r[3]:
            print("        note: " + n)
    found = log_scan.scan(game.lines(), log_start)
    scan_words = log_scan.report(found)
    print(scan_words)
    shutil.copy2(game.log_path, os.path.join(out_dir, "game.log"))
    if not a.keep:
        game.stop()
        os.remove(game.log_path)
        for m in set_users_aside(extra=[os.path.dirname(os.path.abspath(a.longshot))]):
            print("moved this run's build user folder aside: %s" % m, flush=True)
    with open(os.path.join(out_dir, "report.md"), "w", encoding="utf-8", newline="\n") as f:
        f.write("# Scenario run %s\n\n" % os.path.basename(out_dir))
        f.write("Longshot: %s\n\n" % a.longshot)
        for name, result, why, steps, notes in results:
            f.write("- **%s** %s%s\n" % (result, name, ": " + why if why else ""))
            for n in notes:
                f.write("  - note: %s\n" % n)
            if result == "FAIL" and steps:
                f.write("  - steps reached: %s\n" % " / ".join(steps))
        f.write("\n```\n%s\n```\n" % scan_words)
    print("report: %s" % os.path.join(out_dir, "report.md"))
    bad = any(r[1] == "FAIL" for r in results) or any(f[0] == "FAULT" for f in found)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
