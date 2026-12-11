"""Scenarios run in the Longshot test copy, and the run's log scanned (the owner, 2026-12-07: "improve our testing").

  python -I tools/scenario_run.py [names...] [--keep] [--installed] [--saves FOLDER] [--seed-from mod|own] [--list]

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
A scenario's head says what it needs: "// needs: rando_x=1" (the seed's settings: else SKIP), "// pins: <check> = <item>"
(an item the seed must put at a check: else SKIP), "// expect-log: <regex>" (a line of the game's log while it ran: else
FAIL), "// expect-text: <words>" (the same, plain words: no regex), "// refuse-log: <regex>" (a line the log must
never say while it ran: else FAIL), "// within: <s>" (the whole scenario's time, 180),
"// skip: <why>" (not run: SKIP with the reason).
"{{check:<the Checks page's name>}}" in a scenario is that check's record from the seed (JSON).
--make-seed: a scenario whose needs or pins the test profile's seed does not meet gets a seed of its own, made in the
runner's own folder (<test copy>/scenario-seeds/<key>: the test profile's settings with the needs put in, the pins as
test_pins.txt), and is run in a game started on it; scenarios that want the same share one seed, kept for later runs.
--plan: what --make-seed would do, said, and nothing done.
Around every run: Longshot's grant record (%APPDATA%/Longshot/longshot_mod_items.txt, every profile's, bug 235) backed
up and put back, the lines the run added said; the owner's profiles' files hashed before and after, a change said.
The exit code is 0 only when every scenario passed or was skipped and the scan found no fault.
"""
import argparse
import datetime
import hashlib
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


def runtime_users():
    """with --runtime: a user folder the runtime or the builder beside it made (none seen in 2026-12-10's runs, which
    hand the game the scenario profile; looked for so a later Longshot that makes one can't carry a run's settings into
    the next: the review of 26d35f9d, F1)"""
    if not RUNTIME:
        return []
    dirs = [RUNTIME, os.path.dirname(RUNTIME)]
    out = [os.path.join(d, "user") for d in dirs if os.path.isdir(os.path.join(d, "user"))]
    return out + builds_user(versions=os.devnull, extra=dirs)


def set_users_aside(versions=VERSIONS, extra=()):
    """each build's user folder moved aside (user.from-driven-runs-<time>); the new names"""
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    moved, seen = [], set()
    for u in builds_user(versions, extra) + runtime_users():
        # (each folder once: a --runtime run's extra is the builder's folder, which runtime_users looks in too, and a
        #  second rename of the moved folder failed: the review of 11537a57)
        key = os.path.normcase(os.path.normpath(os.path.abspath(u)))
        if key in seen or not os.path.isdir(u):
            continue
        seen.add(key)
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
    """a scenario's head: {"needs": [(key, value)], "pins": [(check, item)], "expect-log": [regex], "expect-text":
    [words], "within": seconds, "skip": why or None}"""
    out = {"needs": [], "pins": [], "expect-log": [], "expect-text": [], "refuse-log": [], "within": 180, "skip": None}
    for line in text.splitlines():
        m = re.match(r"//\s*(needs|pins|expect-log|expect-text|refuse-log|within|skip):\s*(.+?)\s*$", line)
        if not m:
            continue
        kind, words = m.groups()
        if kind == "needs":
            out["needs"] += [tuple(x.split("=", 1)) for x in words.split() if "=" in x]
        elif kind == "pins":   # (one a line: a check's name may hold spaces and commas; its item is after the last "=")
            check, eq, item = words.rpartition("=")
            if eq and check.strip() and item.strip():
                out["pins"].append((check.strip(), item.strip()))
        elif kind in ("expect-log", "expect-text", "refuse-log"):
            out[kind].append(words)
        elif kind == "skip":
            out["skip"] = words
        else:
            out["within"] = float(words)
    return out


def missed(head, lines):
    """what the log's lines lack of the head's expect-log (a regex) and expect-text (plain words: brackets as they are,
    f4d8c1ad: a regex's "[bombs]" matched nothing and a passed run was failed), as words; "" when all were said"""
    for want in head["expect-log"]:
        if not any(re.search(want, ln) for ln in lines):
            return "the log never said /%s/" % want
    for want in head.get("expect-text", []):
        if not any(want in ln for ln in lines):
            return "the log never said %r" % want
    for bad in head.get("refuse-log", []):
        said = [ln for ln in lines if re.search(bad, ln)]
        if said:
            return "the log said /%s/ %d times (first: %s)" % (bad, len(said), said[0].strip()[:160])
    return ""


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


def seed_data(mod_dir, seed_mod=None):
    """the seed's data from the mod's folder (seed.json, its checks' parts joined), else (it holds none: every profile's
    Willow Woods mod since 2026-12-10) seed_mod's"""
    import seed_to_mod
    data = seed_to_mod.read_mod_data(mod_dir)
    if (data is None or data == seed_to_mod.NO_SEED) and seed_mod:
        data = seed_to_mod.read_mod_data(seed_mod)
    return data or {}


# ---- A seed made for a scenario (--make-seed, --plan): the owner, 2026-12-08, "creating a new seed that fits our need
# will be better then trying to find what we need in an exisiting seed". Made in the runner's own folder alone, never
# the test profile's or the owner's ----
SEEDS = "scenario-seeds"            # (<test copy>/scenario-seeds/<key>: a profile folder for each made seed, kept)
SEED_MOD = os.path.join("mods", "willow-woods-seed")
SEED_INI = os.path.join("willow-woods-seed-maker", "hookshot_options.ini")
MADE = "made.json"                  # (written once the seed is whole: a folder without it is made again)
PIN_FILE = "test_pins.txt"          # (tools/rando/rando_seed.py reads it beside itself: read_pins)


def seed_checks(seed_dir):
    """a seed's checks from its mod's checks.txt: {name: {"folder", "place": [x, y, z], "item"}}, each also under
    "<area>: <name>"; a name two areas share is under that form alone (a pin must say which)"""
    found = {}
    path = os.path.join(seed_dir, "checks.txt")
    if not os.path.isfile(path):
        return {}
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            parts = line.rstrip("\r\n").split("|")
            if line.startswith("#") or len(parts) < 5:
                continue
            try:
                place = [float(v) for v in parts[4].split()]
            except ValueError:
                continue
            rec = {"folder": parts[2], "place": place, "item": parts[7] if len(parts) > 7 else "", "name": parts[1]}
            found.setdefault(parts[1], []).append((parts[0], rec))
    out = {}
    for name, recs in found.items():
        for area, rec in recs:
            out["%s: %s" % (area, name)] = rec
        if len(recs) == 1:
            out[name] = recs[0][1]
    return out


def spot_of(rec):
    """a check's spot as a test pin names it: "<its map's folder>|<its place as the seed's spoiler writes it>" """
    return "%s|(%s)" % (rec["folder"], ", ".join(str(round(v, 1)) for v in rec["place"]))


def pin_line(check, item, checks):
    """one line of test_pins.txt for a pin head: the check by its name (or "<area>: <name>"), or a spot written as the
    pin file has it ("<folder>|<place, or its start>"); a name the seed lacks: ValueError"""
    if "|" in check:
        return "%s|%s" % (check, item)
    if check not in checks:
        raise ValueError("pins: no check named %r in the test profile's seed (a name two areas share: \"<area>: <name>\")" % check)
    return "%s|%s" % (spot_of(checks[check]), item)


def pins_unmet(pins, checks):
    """the pins the seed's checks don't hold, as words ("" when all are met)"""
    out = []
    for check, item in pins:
        if "|" in check:
            folder, _, where = check.partition("|")   # (a shelf's or a gift's spot is its name, as the spoiler has it)
            rec = next((r for r in checks.values() if spot_of(r).startswith(check)), None) or next(
                (r for r in checks.values() if r["folder"] == folder and r.get("name", "").lower().startswith(where.lower())), None)
        else:
            rec = checks.get(check)
        has = rec["item"] if rec else None
        if has is None or has.partition("@")[0] != item.partition("@")[0]:
            out.append("%s = %s (the seed has %s)" % (check, item, has or "no such check"))
    return ", ".join(out)


def seed_key(base_ini, needs, pins):
    """a made seed's name: the settings it is made with (the test profile's, the needs put in; not the seed number) and
    its pins, hashed: the same wants on the same settings share one seed, and new settings make a new one"""
    settings = dict(base_ini)
    settings.pop("rando_seed", None)
    settings.update(needs)
    words = json.dumps([sorted(settings.items()), sorted(pins)])
    return hashlib.sha256(words.encode("utf-8")).hexdigest()[:12]


def seed_number(key):
    """a made seed's number, from its key: the same wants, the same seed"""
    return int(key[:8], 16) % 2 ** 31


def plan(head_of, base_ini, checks, make_seed):
    """the run in groups, each a game: ([{"key": None (the test profile's seed) or a made seed's, "needs", "pins",
    "names"}], [the names whose head says skip]). The test profile's seed first; without make_seed every scenario is
    in it (one whose needs it lacks is a SKIP, as before). A pin naming a check the seed lacks: ValueError."""
    base, made, skipped = [], {}, []
    for name, head in head_of.items():
        if head["skip"]:
            skipped.append(name)
            continue
        for check, item in head["pins"]:
            pin_line(check, item, checks)   # (a wrong name said now, before any game)
        if not make_seed or (not unmet(head["needs"], base_ini) and not pins_unmet(head["pins"], checks)):
            base.append(name)
            continue
        needs, pins = tuple(sorted(head["needs"])), tuple(sorted(head["pins"]))
        key = seed_key(base_ini, needs, pins)
        made.setdefault(key, {"key": key, "needs": list(needs), "pins": list(pins), "names": []})["names"].append(name)
    groups = ([{"key": None, "needs": [], "pins": [], "names": base}] if base else []) + list(made.values())
    return groups, skipped


def plan_words(groups, skipped, base_ini, checks, test_copy):
    """the plan, a line or more a group (--plan)"""
    out = []
    for g in groups:
        if not g["key"]:
            out.append("the test profile's seed %s: %s" % (base_ini.get("rando_seed", "?"), ", ".join(g["names"])))
            continue
        home = os.path.join(test_copy, SEEDS, g["key"])
        out.append("seed %d (%s, %s): %s" % (seed_number(g["key"]), home,
                                             "made before, kept" if os.path.isfile(os.path.join(home, MADE)) else "to be made",
                                             ", ".join(g["names"])))
        out.append("  settings: the test profile's, with %s" % (" ".join("%s=%s" % kv for kv in g["needs"]) or "nothing changed"))
        for check, item in g["pins"]:
            out.append("  pin: %s" % pin_line(check, item, checks))
    if skipped:
        out.append("skipped by their heads: %s" % ", ".join(skipped))
    return "\n".join(out) or "nothing to run"


def runner_own(path, test_copy):
    """path, when it is in the runner's own seeds folder; anything else (the test profile, the owner's) stops the run"""
    own = os.path.normcase(os.path.abspath(os.path.join(test_copy, SEEDS)))
    here = os.path.normcase(os.path.abspath(path))
    if not here.startswith(own + os.sep):
        raise SystemExit("refused: %s is not in the runner's own %s" % (path, own))
    return path


def seed_options(base_text, needs, number):
    """the made seed's options file: the test profile's lines, the needs and its number put in"""
    import longshot_seed
    return longshot_seed.merged(base_text, dict(needs, rando_seed=str(number)))   # (a "placement" need: a line the seed maker passes over, test_placement.txt says it)


def make_seed(test_copy, group, run=subprocess.run, rando=None):
    """the group's seed made in the runner's own folder (<test copy>/scenario-seeds/<key>, kept: made once); the folder.
    The way the test profile's own is made (tools/longshot_seed.py), from the game's files the test profile's seed maker
    extracted already (no Longshot, no game): the test profile is read, never written"""
    import longshot_seed
    home = runner_own(os.path.join(test_copy, SEEDS, group["key"]), test_copy)
    if os.path.isfile(os.path.join(home, MADE)):
        return home
    src = os.path.join(test_copy, "profile")
    romfs = os.path.join(src, "willow-woods-seed-maker", "romfs")
    if not longshot_seed.romfs_ready(romfs):
        raise SystemExit("--make-seed: the test profile's seed maker has no game files ready (%s): make one seed for the "
                         "test profile first" % romfs)
    shutil.rmtree(home, ignore_errors=True)
    os.makedirs(home)
    for name in ("profile.json", "trust.json"):
        if os.path.isfile(os.path.join(src, name)):
            shutil.copy2(os.path.join(src, name), home)
    for name in ("settings", "mods"):   # (the seed's own mod is made anew: the test profile's not copied)
        if os.path.isdir(os.path.join(src, name)):
            shutil.copytree(os.path.join(src, name), os.path.join(home, name),
                            ignore=shutil.ignore_patterns("willow-woods-seed") if name == "mods" else None)
    # (the Checks page's map pictures the test profile's seed maker made once, so each seed's mod gets them too: made in
    # its own folder they need texture2ddecoder, which a plain Python lacks; longshot_seed.give_pictures, 2026-12-10)
    pictures = longshot_seed.map_cache(os.path.join(src, SEED_MOD))
    if os.path.isdir(pictures):
        shutil.copytree(pictures, longshot_seed.map_cache(os.path.join(home, SEED_MOD)))
    # (the seed maker copied, its pins beside it: the repository's own copy is never given a pin file)
    pins_at = runner_own(os.path.join(test_copy, SEEDS, "rando"), test_copy)
    shutil.rmtree(pins_at, ignore_errors=True)
    shutil.copytree(rando or longshot_seed.RANDO, pins_at, ignore=shutil.ignore_patterns("__pycache__", PIN_FILE, "test_placement.txt"))
    checks = seed_checks(os.path.join(src, SEED_MOD))
    if group["pins"]:
        with open(os.path.join(pins_at, PIN_FILE), "w", encoding="utf-8", newline="\n") as f:
            f.write("# Made by tools/scenario_run.py --make-seed for %s\n" % ", ".join(group["names"]))
            f.write("".join(pin_line(c, i, checks) + "\n" for c, i in group["pins"]))
    placement = dict(group["needs"]).get("placement")   # ("// needs: placement=64": the next placement's rules, tried before it is raised)
    if placement:
        with open(os.path.join(pins_at, "test_placement.txt"), "w", encoding="utf-8", newline="\n") as f:
            f.write("%s\n" % placement)
    with open(os.path.join(src, SEED_INI), encoding="utf-8-sig", errors="replace") as f:
        base_text = f.read()
    ini = os.path.join(home, "options.ini")
    number = seed_number(group["key"])
    with open(ini, "w", encoding="utf-8", newline="\n") as f:
        f.write(seed_options(base_text, group["needs"], number))
    ran = run([sys.executable, "-I", os.path.join(HERE, "longshot_seed.py"), "--profile", home, "--options", ini,
               "--seed", str(number), "--romfs", romfs, "--rando", pins_at],
              capture_output=True, text=True, encoding="utf-8", errors="replace")
    said = (ran.stdout or "") + (ran.stderr or "")
    with open(os.path.join(home, "seed.log"), "w", encoding="utf-8") as f:
        f.write(said)
    if ran.returncode or not os.path.isfile(os.path.join(home, SEED_MOD, "rando_stamp.txt")):
        raise SystemExit("--make-seed: the seed for %s was not made (all it said: %s):\n%s"
                         % (", ".join(group["names"]), os.path.join(home, "seed.log"), said[-900:]))
    with open(os.path.join(home, MADE), "w", encoding="utf-8", newline="\n") as f:
        json.dump({"seed": number, "needs": group["needs"], "pins": group["pins"], "for": group["names"]}, f, indent=2)
    return home


# ---- Longshot's grant record, every profile's (bug 235: the test copy's slot-4 grants reached the owner's new game in
# slot 4): backed up before a run, put back after it, and what the run added said ----
GRANTS = os.path.expandvars("%APPDATA%/Longshot/longshot_mod_items.txt")
GRANTS_BACKUP = "longshot_mod_items.before-run.txt"   # (in <test copy>/scenario-runs while a test game is open)
ABSENT = ".absent"   # (beside the backup: there was no grant record before the run)


def keep_grants(path, backup):
    """the grant record backed up (or its absence noted); whether a backup was made now. One already there is kept: it
    is the record from before a game a run left open (--keep, live.py), and that is the one to put back"""
    if os.path.exists(backup) or os.path.exists(backup + ABSENT):
        return False
    os.makedirs(os.path.dirname(os.path.abspath(backup)), exist_ok=True)
    if os.path.isfile(path):
        shutil.copy2(path, backup)
    else:
        open(backup + ABSENT, "w").close()
    return True


def _lines(path):
    if not os.path.isfile(path):
        return []
    with open(path, encoding="utf-8", errors="replace") as f:
        return [ln.rstrip("\r\n") for ln in f if ln.strip()]


def grants_added(path, backup):
    """the record's lines now that the backup lacks (a line there twice now and once before: once)"""
    import collections
    left = collections.Counter(_lines(backup))
    out = []
    for ln in _lines(path):
        if left[ln]:
            left[ln] -= 1
        else:
            out.append(ln)
    return out


def put_grants_back(path, backup, keep_after=None):
    """the record as it was before the run, its backup gone; the lines the run had added. keep_after: a file the record
    as the run left it is copied to first, when it added any (nothing lost if the owner's own game wrote meanwhile)"""
    if os.path.exists(backup + ABSENT):
        added = _lines(path)
        if added and keep_after:
            shutil.copy2(path, keep_after)
        if os.path.isfile(path):
            os.remove(path)
        os.remove(backup + ABSENT)
        return added
    if not os.path.isfile(backup):
        return []
    added = grants_added(path, backup)
    if added and keep_after and os.path.isfile(path):
        shutil.copy2(path, keep_after)
    shutil.copy2(backup, path)
    os.remove(backup)
    return added


def grant_words(added, put_back):
    """the report's words of the grant record"""
    state = "put back as it was before the run" if put_back else \
        "NOT put back yet: the game is still open (a run without --keep, or live.py stop, puts it back)"
    if not added:
        return "grant record (%s): the run added no lines; %s" % (GRANTS, state)
    return "grant record (%s): the run added %d line%s; %s\n%s" % (GRANTS, len(added), "s" * (len(added) != 1), state,
                                                               "\n".join("  + " + ln for ln in added))


# ---- The owner's own profiles: hashed before and after a run (read only), so a run that reached them is said ----
PROFILES = os.path.expandvars("%LOCALAPPDATA%/Longshot/data/profiles")


def owner_profiles(root=PROFILES):
    """the profiles under Longshot's own folder (the owner's: the test copy's are elsewhere)"""
    if not os.path.isdir(root):
        return []
    return [os.path.join(root, n) for n in sorted(os.listdir(root)) if os.path.isfile(os.path.join(root, n, "profile.json"))]


def profile_hashes(profiles):
    """{"<profile>/<file>": sha256} of each profile's profile.json, trust.json and mod list (the mods folder's files:
    their names, sizes and times); None for a file that is not there"""
    out = {}
    for p in profiles:
        name = os.path.basename(p)
        for f in ("profile.json", "trust.json"):
            path = os.path.join(p, f)
            out["%s/%s" % (name, f)] = hashlib.sha256(open(path, "rb").read()).hexdigest() if os.path.isfile(path) else None
        listing = []
        for dirpath, dirs, files in os.walk(os.path.join(p, "mods")):
            dirs.sort()
            for fn in sorted(files):
                st = os.stat(os.path.join(dirpath, fn))
                listing.append("%s %d %d" % (os.path.relpath(os.path.join(dirpath, fn), p).replace("\\", "/"), st.st_size, st.st_mtime_ns))
        out["%s/mods" % name] = hashlib.sha256("\n".join(listing).encode("utf-8")).hexdigest()
    return out


def owner_words(before, after):
    """"owner's profile unchanged", or what changed"""
    changed = sorted(k for k in set(before) | set(after) if before.get(k) != after.get(k))
    if not changed:
        return "owner's profile unchanged (%d files and mod lists hashed before and after)" % len(before)
    return "OWNER'S PROFILE CHANGED during the run: %s" % ", ".join(changed)


# ---- The permissions the run will ask for, said before the game starts (the owner, 2026-12-07: a prompt stalled a run) ----
def allow_words(asks):
    """one line for the owner: every permission the game will ask for, to press Allow on at the start"""
    if not asks:
        return "ALLOW AT START: none (the scenario profile has granted every permission the run asks for)"
    return ("ALLOW AT START: %s: when the game opens, press Allow for Willow Woods in Longshot's menu, Mods tab "
            "(%d to allow)" % (", ".join(asks), len(asks)))


def asks_up_front(test_copy, installed):
    """the permissions the run's game will ask for: the dev copy's mod.toml as prepare makes it, less what the scenario
    profile and the test profile have granted"""
    import tempfile
    src = os.path.join(test_copy, "profile", "mods", "willow-woods", "mod.toml") if installed else \
        os.path.join(REPO, "willow-woods", "mod.toml")
    if not os.path.isfile(src):
        return []
    kept = set(granted(os.path.join(test_copy, "scenario-profile", "profile.json")) or []) | \
        set(granted(os.path.join(test_copy, "profile", "profile.json")) or [])
    with tempfile.TemporaryDirectory() as d:
        toml = os.path.join(d, "mod.toml")
        shutil.copy2(src, toml)
        allow_turning(toml)
        return to_allow(toml, kept)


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
        elif kind == "RELAUNCH":
            self.still_since = None
            return ("RELAUNCH", 0)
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


# (--runtime: a game folder Longshot's dev.py made over a shared base (`dev.py rt`, docs/dev/developing.md "Test a change
#  against a base"), played as `mod run --eval` plays a profile: its builder's `game` starts its longshot-game.exe with
#  the profile (LONGSHOT_PROFILE), the mod linked in (LONGSHOT_DEV_MODS), dev mode and the control bridge with eval on;
#  the mod commands reach it at that bridge (--socket))
RUNTIME = None
RUNTIME_PIPE = "longshot-scenarios"


class Game:
    def __init__(self, longshot, profile, dev, log_path):
        self.longshot, self.profile, self.dev, self.log_path = longshot, profile, dev, log_path
        self.runtime = RUNTIME
        if self.runtime:
            # (dev.py puts the checkout's builder beside its runtimes, build-windows/longshot-builder.exe)
            found = [b for b in (os.path.join(d, "longshot-builder.exe") for d in (self.runtime, os.path.dirname(self.runtime)))
                     if os.path.isfile(b)]
            if not found:   # (the review of 26d35f9d, F3: said, not a bare FileNotFoundError later)
                raise SystemExit("no longshot-builder.exe in %s or the folder above it" % self.runtime)
            self.longshot = found[0]

    def mod(self, *args):
        """the command line of a mod command for this game"""
        if self.runtime:
            return [self.longshot, "mod", *args, "--socket", RUNTIME_PIPE]
        return [self.longshot, "--profile", self.profile, "mod", *args]

    def bridge(self, *args, timeout=200):
        r = subprocess.run(self.mod(*args), cwd=self.dev,
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
        return (r.stdout + r.stderr).strip()

    def answers(self, *args, timeout=60):
        """whether the game answered the bridge's call with a yes (a wait met in time)"""
        try:
            r = subprocess.run(self.mod(*args), cwd=self.dev,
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

    def state_now(self, states=("play", "menu", "intro", "loading")):
        """the first of `states` the game is in now (a wait of a second for each), or None (booting, or no answer)"""
        for st in states:
            if st == "play":
                if self.answers("wait", "in_play", "--timeout", "1", timeout=15):
                    return "play"
            elif self.answers("wait", "state", "--state", st, "--timeout", "1", timeout=15):
                return st
        return None

    def start(self):
        """the game started and brought into play; the time each phase took is printed (the owner, 2026-12-08: about
        10 s were lost at the intro): no fixed waits, the screen's state read instead (Longshot's `mod wait state`:
        boot, intro, menu, loading, play); the intro is pressed through, and at the title A is pressed again only while
        the title is still up"""
        t0 = time.time()
        said = lambda what: print("    %5.1f s  %s" % (time.time() - t0, what), flush=True)
        if self.runtime:
            cmd = [self.longshot, "game", os.path.join(self.runtime, "longshot-game.exe"), "--mod-dev"]
            env = dict(os.environ, HOS_CONTROL=RUNTIME_PIPE, HOS_CONTROL_EVAL="1", HOS_MODS_WATCH="0",
                       LONGSHOT_PROFILE=os.path.abspath(self.profile), LONGSHOT_DEV_MODS=os.path.abspath(self.dev))
        else:
            cmd = [self.longshot, "--profile", self.profile, "--output", "text", "mod", "run", ".", "--eval"]
            env = None
        with open(self.log_path, "w", encoding="utf-8") as log:
            subprocess.Popen(cmd, cwd=self.dev, stdout=log, stderr=subprocess.STDOUT, env=env,
                             creationflags=getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0))
        return self.to_play(t0, said)

    def to_play(self, t0, said):
        """from boot to play: the intro pressed through, the title's Continue (none when the profile loads the newest
        save itself)"""
        # (the test profile may skip the title and load the newest save itself, a setting of Longshot's the owner
        #  turned on 2026-12-08; then no A is pressed, which would act in play)
        at, seen, allowed = None, set(), False
        while time.time() - t0 < 600:
            at = self.state_now()
            if at and at not in seen:
                seen.add(at)
                said("the game: %s" % at)
            if at and not allowed:
                self.wait_allow()
                allowed = True
            if at == "play":
                break
            if at in ("intro", "menu"):
                self.bridge("press", "A", "--frames", "6")   # (the intro skipped, or the title's Continue and save)
                time.sleep(0.8)
            elif at is None:
                time.sleep(1)
        out = self.bridge("wait", "in_play", "--timeout", "150", timeout=170)
        said("in play")
        time.sleep(2)   # (the map's first frames: the mod's scripts settle)
        return out

    def relaunch(self):
        """the game started again by its builder (Longshot's `mod relaunch`, as the Insert menu's Restart now: a new
        process on the same arguments and log), then brought into play; what the bridge said"""
        t0 = time.time()
        said = lambda what: print("    %5.1f s  %s (after the relaunch)" % (time.time() - t0, what), flush=True)
        out = self.bridge("relaunch", "--timeout", "300", timeout=330)
        said("relaunched: %s" % (out[-200:] or "ok"))
        self.to_play(t0, said)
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


def prepare(test_copy, saves, installed, source=None, seed_from="mod"):
    """the scenario profile and the dev mod made from the test profile (source: a seed made for the run, its folder in
    scenario-seeds: its mods, settings and list in place of the test profile's; the saves are still the test
    profile's); their paths"""
    src_profile = source or os.path.join(test_copy, "profile")
    profile = os.path.join(test_copy, "scenario-profile")
    dev = os.path.join(test_copy, "dev-scenario")
    kept = granted(os.path.join(profile, "profile.json"))
    kept_seed = granted(os.path.join(profile, "profile.json"), SEED_MOD_ID)
    kept_other = {mod_id: granted(os.path.join(profile, "profile.json"), mod_id) for mod_id, _folder in OTHER_MODS}
    kept_trust = trusted(os.path.join(profile, "trust.json"), [mod_id for mod_id, _folder in OTHER_MODS])
    shutil.rmtree(profile, ignore_errors=True)
    os.makedirs(profile)
    for name in ("profile.json", "trust.json"):
        if os.path.isfile(os.path.join(src_profile, name)):
            shutil.copy2(os.path.join(src_profile, name), profile)
    if kept:
        grant_again(os.path.join(profile, "profile.json"), kept)
    if kept_seed:
        grant_again(os.path.join(profile, "profile.json"), kept_seed, SEED_MOD_ID)
    for mod_id, was in kept_other.items():
        if was:
            grant_again(os.path.join(profile, "profile.json"), was, mod_id)
    trust_again(os.path.join(profile, "trust.json"), kept_trust)
    for name in ("settings", "mods"):
        if os.path.isdir(os.path.join(src_profile, name)):
            shutil.copytree(os.path.join(src_profile, name), os.path.join(profile, name),
                            ignore=shutil.ignore_patterns("willow-woods") if name == "mods" else None)
    shutil.copytree(saves or os.path.join(test_copy, "profile", "saves"), os.path.join(profile, "saves"))
    for _ in range(60):   # (the game before may still be closing and hold its files: two runs in a row, 2026-12-09)
        shutil.rmtree(dev, ignore_errors=True)
        if not os.path.exists(dev):
            break
        time.sleep(0.5)
    shutil.copytree(os.path.join(src_profile, "mods", "willow-woods"), dev)
    if not installed:
        shutil.rmtree(os.path.join(dev, "src"))
        shutil.copytree(os.path.join(REPO, "willow-woods", "src"), os.path.join(dev, "src"))
        # (the repository's whole manifest: its src may read a setting, or use a permission, the installed copy's lacks:
        # health_bars, 2026-12-07, "declares no setting")
        shutil.copy2(os.path.join(REPO, "willow-woods", "mod.toml"), os.path.join(dev, "mod.toml"))
        # (and the seed's data given what this code adds to a kept seed: the checks' ways, 2026-12-07; the seed mod's own
        # since 2026-12-10, below)
        seed = os.path.join(src_profile, "mods", "willow-woods-seed")
        if os.path.isdir(seed):
            import seed_to_mod
            seed_to_mod.add_pots(dev, seed)
    # (where the Willow Woods mod reads its seed, willow-woods/src/seedfiles.ts, 2026-12-10: "mod", the seed mod given
    # the dev mod's seed files and this repository's script, as the seed maker makes it now; "own", the seed mod with no
    # script, as every seed made before, so the mod reads its own data/: --seed-from)
    import seed_to_mod
    seed_mod = os.path.join(profile, "mods", "willow-woods-seed")
    if not installed and os.path.isdir(seed_mod):
        seed_to_mod.add_pots(seed_mod, seed_mod)   # (a seed written into the seed mod alone, 2026-12-10: its data there)
    if seed_from == "own":
        own_from_seed_mod(dev, seed_mod)
        seed_to_mod.unscript_seed_mod(seed_mod)
        print("the seed read from the Willow Woods mod's own data/ (the seed mod has no script)", flush=True)
    else:
        given = seed_to_mod.script_seed_mod(dev, seed_mod, seed_to_mod.seed_script(REPO))
        print("the seed read from the seed mod: %s" % (", ".join(given) if given else "NOT GIVEN (no seed mod, script or seed): the mod's own data/"), flush=True)
    shutil.copy2(os.path.join(SCENARIOS, LIB), dev)
    for f in sorted(os.listdir(SCENARIOS)):   # (a shared helper of some scenarios, <name>_lib.ts: dungeon_items_lib.ts)
        if f.endswith("_lib.ts") and f != LIB:
            shutil.copy2(os.path.join(SCENARIOS, f), dev)
    allow_turning(os.path.join(dev, "mod.toml"))
    asks = to_allow(os.path.join(dev, "mod.toml"), granted(os.path.join(profile, "profile.json")) or kept)
    if asks:
        print("NEEDS ALLOW: the game will ask the player to allow %s for Willow Woods (Longshot's menu, Mods tab)"
              % ", ".join(asks), flush=True)
    seed_asks = to_allow(os.path.join(seed_mod, "mod.toml"), granted(os.path.join(profile, "profile.json"), SEED_MOD_ID) or kept_seed)         if os.path.isfile(os.path.join(seed_mod, "mod.toml")) else []
    if seed_asks:
        print("NEEDS ALLOW: the game will ask the player to allow %s for the Willow Woods seed (Longshot's menu, Mods tab)"
              % ", ".join(seed_asks), flush=True)
    # (the code patches and game fixes mods, 2026-12-10: the test profile's copies, granted there or not)
    for mod_id, folder in OTHER_MODS:
        toml = os.path.join(profile, "mods", folder, "mod.toml")
        if os.path.isfile(toml):
            # (an unsafe permission or a code patch's exefs is kept in trust.json, a safe one in profile.json)
            have = (granted(os.path.join(profile, "profile.json"), mod_id) or kept_other.get(mod_id) or []) + [
                p for m in trusted(os.path.join(profile, "trust.json"), [mod_id])
                for p in m.get("granted", []) + (["exefs"] if m.get("accepted") else [])]   # (a code warning accepted: its exefs)
            asks = to_allow(toml, have)
            if asks:
                print("NEEDS ALLOW: the game will ask the player to allow %s for %s (Longshot's menu, Mods tab)"
                      % (", ".join(asks), mod_id), flush=True)
    return profile, dev


MOD_ID = "willowwoods/willow-woods"
SEED_MOD_ID = "willowwoods/seed"
OTHER_MODS = (("willowwoods/code-patches", "willow-woods-patches"), ("willowwoods/game-fixes", "willow-woods-fixes"))


def own_from_seed_mod(dev, seed_mod):
    """--seed-from own on a seed written into the seed mod alone (2026-12-10): the dev mod given the seed mod's seed and
    qol as its own data/, as a seed of before had them, so it can be read from there; nothing when the dev mod has a
    seed already"""
    import seed_to_mod
    if seed_to_mod.read_mod_data(dev) not in (None, seed_to_mod.NO_SEED):
        return
    data = seed_to_mod.read_mod_data(seed_mod)
    if data is None:
        return
    seed_to_mod.write_seed(dev, data)
    qol = os.path.join(seed_mod, "data", "qol.json")
    if os.path.isfile(qol):
        shutil.copyfile(qol, os.path.join(dev, "data", "qol.json"))


def granted(profile_json, mod_id=None):
    """what the player granted the Willow Woods mod (or mod_id) in the last scenario profile (the game's own question,
    answered by them: the owner allowed actors.write there, 2026-12-07); None when that profile or its entry is missing"""
    mod_id = mod_id or MOD_ID
    try:
        with open(profile_json, encoding="utf-8") as f:
            mods = json.load(f).get("mods", [])
    except (OSError, ValueError):
        return None
    for m in mods:
        if m.get("id") == mod_id and m.get("granted"):
            return list(m["granted"])
    return None


def trusted(trust_json, ids):
    """the entries of trust.json (Longshot's record of the code warnings the player accepted, by mod) for ids, from the
    last scenario profile: [] when it has none"""
    try:
        with open(trust_json, encoding="utf-8") as f:
            return [m for m in json.load(f).get("mods", []) if m.get("id") in ids]
    except (OSError, ValueError):
        return []


def trust_again(trust_json, entries):
    """the new scenario profile's trust.json given the last one's entries (trusted), each in place of one of its id, so a
    code warning the player accepted in a run is not asked again while the mod is the same (Longshot compares its
    hash itself: a changed mod is asked again)"""
    if not entries:
        return
    try:
        with open(trust_json, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        data = {"mods": []}
    ids = {m["id"] for m in entries}
    data["mods"] = [m for m in data.get("mods", []) if m.get("id") not in ids] + entries
    with open(trust_json, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2)


def grant_again(profile_json, grants, mod_id=None):
    """the new scenario profile given the grants the player made in the last one (the Willow Woods mod's, or mod_id's),
    so the game does not ask each run"""
    with open(profile_json, encoding="utf-8") as f:
        data = json.load(f)
    for m in data.get("mods", []):
        if m.get("id") == (mod_id or MOD_ID):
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


def run_one(game, name, ini, checks, out_dir, seed=None, items=None):
    """one scenario: (result, why, steps, notes)"""
    path = os.path.join(SCENARIOS, "scn_%s.ts" % name)
    with open(path, encoding="utf-8") as f:
        text = f.read()
    head = heads(text)
    if head["skip"]:
        return "SKIP", "its head says skip: " + head["skip"], [], []
    missing = unmet(head["needs"], ini)
    if missing:
        return "SKIP", "the seed lacks " + missing, [], []
    if head["pins"] and items is not None:
        lack = pins_unmet(head["pins"], items)
        if lack:
            return "SKIP", "the seed lacks the pins " + lack + " (--make-seed makes one)", [], []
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
    # (a scenario's part after the game is started again: its `after` steps, run under the same name once in play)
    with open(os.path.join(game.dev, "scn_go_after.ts"), "w", encoding="utf-8", newline="\n") as f:
        f.write('import { run } from "./scn_lib.ts";\nimport * as scn from "./scn_%s.ts";\n'
                'run("%s", ((scn as { after?: unknown }).after ?? []) as Parameters<typeof run>[1]);\n' % (name, run))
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
                if ask and ask[0] == "RELAUNCH":
                    # (the scenario asks for the game started again: relaunched, in play, then its `after` steps)
                    game.relaunch()
                    time.sleep(3)
                    said = game.bridge("eval", "-f", "scn_go_after.ts", timeout=60)
                    if "threw" in said or "rror" in said:
                        v.result, v.why = "FAIL", "the part after the relaunch did not start: " + said[-300:]
                    v.notes.append("relaunched; the part after it started")
                    break
                if ask:
                    game.bridge("press", ask[0], "--frames", str(ask[1]), timeout=60)
        seen = len(lines)
        if time.time() - t0 > head["within"] and v.result is None:
            v.result, v.why = "FAIL", "not over in %d s (the last step: %s)" % (head["within"], v.steps[-1] if v.steps else "none")
    if v.result == "PASS":
        lack = missed(head, game.lines()[start:])
        if lack:
            v.result, v.why = "FAIL", lack
    if v.result == "FAIL":
        game.bridge("shot", os.path.join(out_dir, "%s.png" % name).replace("\\", "/"), timeout=60)
    return v.result, v.why, v.steps, v.notes


GAME_SEED = "game-seed.txt"   # (in scenario-runs while a run's game is open: the seed it was started on, "test profile" or a key)


def scenario_head(name):
    with open(os.path.join(SCENARIOS, "scn_%s.ts" % name), encoding="utf-8") as f:
        return heads(f.read())


def open_seed(test_copy):
    """the seed the game a run left open was started on ("test profile", a made seed's key, or None)"""
    path = os.path.join(test_copy, "scenario-runs", GAME_SEED)
    if not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as f:
        return f.read().strip() or None


def mark_seed(test_copy, key):
    path = os.path.join(test_copy, "scenario-runs", GAME_SEED)
    if key is None:
        if os.path.isfile(path):
            os.remove(path)
        return
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(key + "\n")


def close(game, test_copy):
    """the run's game closed, its live log gone, the build user folder it made set aside"""
    game.stop()
    for _ in range(60):   # (the game may hold its log a moment after it closes: the overnight run, 2026-12-09)
        try:
            if os.path.isfile(game.log_path):
                os.remove(game.log_path)
            break
        except PermissionError:
            time.sleep(0.5)
    mark_seed(test_copy, None)
    for m in set_users_aside(extra=[os.path.dirname(os.path.abspath(game.longshot))]):
        print("moved this run's build user folder aside: %s" % m, flush=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("names", nargs="*", help="scenarios (scenarios/scn_<name>.ts); none: all")
    p.add_argument("--test-copy", default=TEST_COPY)
    p.add_argument("--longshot", default=LONGSHOT)
    p.add_argument("--runtime", help="a game folder made by Longshot's dev.py rt over a shared base, played instead of --longshot's build")
    p.add_argument("--saves", help="the saves to start from (a profile's saves folder); the test profile's when none")
    p.add_argument("--installed", action="store_true", help="the profile's own mod code, not this repository's")
    p.add_argument("--keep", action="store_true", help="the game left running after")
    p.add_argument("--seed-from", choices=("mod", "own"), default="mod",
                   help="where the Willow Woods mod reads the seed: the seed mod's script (mod, as the seed maker makes it now) or its own data/ (own: a seed mod of before, with no script)")
    p.add_argument("--make-seed", action="store_true", help="a seed made for scenarios whose needs or pins the test profile's seed lacks")
    p.add_argument("--plan", action="store_true", help="say which seeds the run would use or make (--make-seed), and stop")
    p.add_argument("--slow-ms", type=float, default=log_scan.SLOW_MS, help="a frame of our mods' over this is SLOW (%(default)s)")
    p.add_argument("--list", action="store_true")
    a = p.parse_args()
    global RUNTIME
    RUNTIME = a.runtime and os.path.abspath(a.runtime)
    every = sorted(f[4:-3] for f in os.listdir(SCENARIOS) if f.startswith("scn_") and f.endswith(".ts") and f != LIB)
    if a.list:
        for n in every:
            why = scenario_head(n)["skip"]
            print(n + ("  (skipped: %s)" % why if why else ""))
        return 0
    names = a.names or every
    for n in names:
        if n not in every:
            raise SystemExit("no scenario %s (there are: %s)" % (n, ", ".join(every)))
    src_profile = os.path.join(a.test_copy, "profile")
    base_ini = options(os.path.join(src_profile, SEED_INI))
    base_checks = seed_checks(os.path.join(src_profile, SEED_MOD))
    try:
        groups, skipped = plan({n: scenario_head(n) for n in names}, base_ini, base_checks, a.make_seed or a.plan)
    except ValueError as e:
        raise SystemExit(str(e))
    if a.plan:
        print(plan_words(groups, skipped, base_ini, base_checks, a.test_copy))
        return 0
    runs = os.path.join(a.test_copy, "scenario-runs")
    out_dir = os.path.join(runs, datetime.datetime.now().strftime("%Y%m%d-%H%M%S"))
    os.makedirs(out_dir)
    probe = Game(a.longshot, os.path.join(a.test_copy, "scenario-profile"), os.path.join(a.test_copy, "dev-scenario"),
                 os.path.join(runs, "game.log"))
    kept = probe.running()
    if kept and not os.path.isfile(probe.log_path):
        raise SystemExit("a Longshot game is running that this script did not start: close it first")
    if not kept and groups:
        print(allow_words(asks_up_front(a.test_copy, a.installed)), flush=True)
    results = [(n, "SKIP", "its head says skip: " + scenario_head(n)["skip"], [], []) for n in skipped]
    for n, _, why, _, _ in results:
        print("SKIP  %s: %s" % (n, why))
    backup = os.path.join(runs, GRANTS_BACKUP)
    keep_grants(GRANTS, backup)
    owner_before = profile_hashes(owner_profiles())
    scans, found_all, done = [], [], False
    try:
        for n_group, group in enumerate(groups):
            want = group["key"] or "test profile"
            source = None
            if group["key"]:
                print("seed %d for %s ..." % (seed_number(group["key"]), ", ".join(group["names"])), flush=True)
                source = make_seed(a.test_copy, group)
                print("  made: %s" % source, flush=True)
            if kept and (open_seed(a.test_copy) or "test profile") == want:   # (a game kept before the mark: the test profile's)
                print("the game left running by the last run (--keep) is used")
                game, log_start = probe, len(probe.lines())
            else:
                if probe.running():
                    print("the open game is on another seed: closed", flush=True)
                    close(probe, a.test_copy)
                for m in set_users_aside(extra=[os.path.dirname(os.path.abspath(a.longshot))]):
                    print("moved a driven run's build user folder aside: %s" % m, flush=True)
                profile, dev = prepare(a.test_copy, a.saves, a.installed, source, a.seed_from)
                game, log_start = Game(a.longshot, profile, dev, probe.log_path), 0
                t0 = time.time()
                print("starting the game ...", flush=True)
                said = game.start()
                mark_seed(a.test_copy, want)
                print("  in play after %d s (%s)" % (time.time() - t0, said.splitlines()[-1] if said else "?"), flush=True)
            kept = False   # (a later group starts a game of its own)
            home = source or src_profile
            ini = options(os.path.join(home, SEED_INI))
            seed = seed_data(game.dev, os.path.join(profile, SEED_MOD))
            checks = seed.get("checks", [])
            items = seed_checks(os.path.join(home, SEED_MOD))
            for name in group["names"]:
                t0 = time.time()
                r = run_one(game, name, ini, checks, out_dir, seed, items)
                results.append((name,) + r)
                print("%-5s %s  (%d s)%s" % (r[0], name, time.time() - t0, ": " + r[1] if r[1] else ""), flush=True)
                for n in r[3]:
                    print("        note: " + n)
            found = log_scan.scan(game.lines(), log_start, a.slow_ms)
            found_all += found
            words = log_scan.report(found)
            if len(groups) > 1:
                words = "(%s) %s" % ("the test profile's seed" if not group["key"] else "seed %d" % seed_number(group["key"]), words)
            scans.append(words)
            print(words)
            shutil.copy2(game.log_path, os.path.join(out_dir, "game.log" if n_group == 0 else "game-%d.log" % (n_group + 1)))
            if not (a.keep and n_group == len(groups) - 1):
                close(game, a.test_copy)
        done = True
    finally:
        if not done and not a.keep and probe.running() and os.path.isfile(probe.log_path):
            print("the run broke off: its game closed", flush=True)   # (so the grant record can be put back)
            close(probe, a.test_copy)
        open_now = probe.running()
        if open_now:
            added = grants_added(GRANTS, backup)
        else:
            added = put_grants_back(GRANTS, backup, os.path.join(out_dir, "longshot_mod_items.after-run.txt"))
        grants = grant_words(added, not open_now)
        owner = owner_words(owner_before, profile_hashes(owner_profiles()))
        print(grants)
        print(owner)
    with open(os.path.join(out_dir, "report.md"), "w", encoding="utf-8", newline="\n") as f:
        f.write("# Scenario run %s\n\n" % os.path.basename(out_dir))
        # (a --runtime run names the runtime and its builder, not --longshot's build: the review of 26d35f9d, F2)
        f.write(("Runtime: %s (its builder: %s)\n\n" % (RUNTIME, Game(None, None, None, None).longshot)) if RUNTIME
                else "Longshot: %s\n\n" % a.longshot)
        for name, result, why, steps, notes in results:
            f.write("- **%s** %s%s\n" % (result, name, ": " + why if why else ""))
            for n in notes:
                f.write("  - note: %s\n" % n)
            if result == "FAIL" and steps:
                f.write("  - steps reached: %s\n" % " / ".join(steps))
        for g in groups:
            if g["key"]:
                f.write("\nSeed %d made for %s: %s\n" % (seed_number(g["key"]), ", ".join(g["names"]), os.path.join(a.test_copy, SEEDS, g["key"])))
        f.write("\n%s\n\n%s\n" % (owner, grants))
        f.write("\n```\n%s\n```\n" % ("\n".join(scans) or "no game: nothing scanned"))
    print("report: %s" % os.path.join(out_dir, "report.md"))
    bad = any(r[1] == "FAIL" for r in results) or any(f[0] == "FAULT" for f in found_all)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
