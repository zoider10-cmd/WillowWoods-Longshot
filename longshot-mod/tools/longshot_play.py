"""Willow Woods for Longshot, the player's start: finds Longshot and the profile to play in, makes a seed when the
settings picked in Longshot's menu changed (tools/longshot_seed.py), and starts the game. What the package's two files
run with the Python packed beside them (tools/make_package.py):

  Play Willow Woods.bat   -> longshot_play.py           (a seed when the settings changed, then the game)
  Make a new seed.bat     -> longshot_play.py --new     (a new seed whatever the settings, the game not started)

The choices are kept in willow-woods.json beside the package: the profile (asked the first time: the installed Longshot's
profiles are listed by name; a portable Longshot's are found from its folder, typed or browsed to) and Longshot.exe (the
profile's own Longshot's, beside its profiles folder; else %LOCALAPPDATA%\\Longshot's newest; LONGSHOT_BUILDER_EXE names
another). `--reset` forgets them. Nothing here reads or sends anything but the player's own files.
Longshot is by the MagicBeanDev team and Longshot's contributors.
"""
import argparse
import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import longshot_seed  # noqa: E402

ROOT = os.path.dirname(HERE)   # (the package's folder: tools/ is in it, with rando/ and mods/)
KEPT = os.path.join(ROOT, "willow-woods.json")


def longshot_data():
    """Longshot's data folder on this PC, or None"""
    base = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), ".local", "share")
    path = os.path.join(base, "Longshot", "data")
    return path if os.path.isdir(path) else None


def find_longshot(data, named=True):
    """Longshot's builder program: LONGSHOT_BUILDER_EXE (named), else the newest version's under Longshot's data folder"""
    named = named and os.environ.get("LONGSHOT_BUILDER_EXE")
    if named and os.path.isfile(named):
        return named
    found = glob.glob(os.path.join(data, "versions", "*", "Longshot.exe")) + glob.glob(os.path.join(data, "versions", "*", "Longshot")) if data else []
    return max(found, key=os.path.getmtime) if found else None


def profile_longshot(data, profile):
    """the Longshot program of the version the profile plays (its profile.json's version), or None: after an update of
    Longshot the program kept may be an older version's, still on the PC"""
    try:
        with open(os.path.join(profile, "profile.json"), encoding="utf-8") as f:
            version = json.load(f).get("version")
    except (OSError, ValueError, TypeError):
        return None
    for name in ("Longshot.exe", "Longshot"):
        path = os.path.join(data, "versions", str(version), name) if data and version else ""
        if path and os.path.isfile(path):
            return path
    return None


def data_of(profile):
    """the Longshot data folder a profile is in (<data>/profiles/<id>), wherever it is: the installed one's, or a portable
    Longshot's beside its launcher (the owner, 2026-12-07); None when the profile is not in a profiles folder"""
    parent = os.path.dirname(os.path.normpath(profile or ""))
    return os.path.dirname(parent) if os.path.basename(parent).lower() == "profiles" else None


def longshot_for(data, profile):
    """Longshot's program for a profile: its version's in the profile's own data folder (a portable Longshot's too),
    else the newest there, else the version's or the newest in `data` (the installed Longshot's); None when none"""
    own = data_of(profile)
    for base in (own, data):
        if base and os.path.isdir(os.path.join(base, "versions")):
            found = profile_longshot(base, profile) or find_longshot(base, named=False)
            if found:
                return found
    return None


def profiles_in(folder, depth=4):
    """the Longshot profiles in a folder the player picked: the folder itself when it is one, else every folder with a
    profile.json under it (in a Longshot data folder's profiles, a portable Longshot's folder or its
    LongshotLauncher-data, or a profile kept anywhere), at most `depth` folders down: [(name, folder)], by name"""
    folder = os.path.normpath(folder)
    out = []
    for here, dirs, files in os.walk(folder):
        if "profile.json" in files:   # (a profile: nothing of another under it)
            out.append((profile_name_of(here), here))
            dirs[:] = []
            continue
        down = 0 if here == folder else os.path.relpath(here, folder).count(os.sep) + 1
        # (the game's own folders and caches hold no profiles: not walked)
        dirs[:] = [] if down >= depth else [d for d in dirs if d.lower() not in ("versions", "builds", "cache", "romfs", "saves")]
    return sorted(out, key=lambda p: p[0].lower())


def profile_name_of(folder):
    """a profile's name, from its profile.json; its folder's name when it has none"""
    try:
        with open(os.path.join(folder, "profile.json"), encoding="utf-8") as f:
            return str(json.load(f).get("name") or os.path.basename(folder))
    except (OSError, ValueError, AttributeError):
        return os.path.basename(folder)


def profiles(data):
    """the Longshot profiles on this PC: [(name, folder)], by name"""
    out = []
    for path in glob.glob(os.path.join(data, "profiles", "*", "profile.json")) if data else []:
        try:
            with open(path, encoding="utf-8") as f:
                name = json.load(f).get("name") or os.path.basename(os.path.dirname(path))
        except (OSError, ValueError):
            continue
        out.append((str(name), os.path.dirname(path)))
    return sorted(out, key=lambda p: p[0].lower())


SAVES_WARNING = ("The profile %s already has saves, and Willow Woods has never been added to it. Willow Woods changes the "
                 "game for every save of the profile it is in: a save of the normal game played with it can be spoiled, "
                 "and Willow Woods's saves would sit among yours. Use a profile of its own instead (in Longshot's "
                 "launcher: a new profile, or a copy of yours).")


def saves_at_risk(profile):
    """whether the profile has saves of its own and Willow Woods was never added to it (no seed maker's folder): the
    player's normal saves, which the randomizer's mods would be played over (2026-12-07: the second PC's first test
    went into its default profile)"""
    saves = os.path.join(profile, "saves")
    if os.path.isdir(os.path.join(profile, "willow-woods-seed-maker")) or not os.path.isdir(saves):
        return False
    return any(names for _r, _d, names in os.walk(saves))


def choose(found, ask=input, say=print):
    """the profile the player picks from the list, or a folder they type; None when they give up. A profile with saves
    of its own asks again (saves_at_risk)"""
    while True:
        picked = choose_one(found, ask, say)
        if not picked or not saves_at_risk(picked):
            return picked
        say(SAVES_WARNING % picked)
        if ask("Use it anyway? Type yes to use it, anything else to pick another: ").strip().lower() == "yes":
            return picked


def choose_one(found, ask=input, say=print):
    """the profile the player picks from the list, or a folder they type; None when they give up"""
    say("Willow Woods is added to one Longshot profile: its mods, its seed and its settings.")
    say("Use a profile of its own (in Longshot's launcher: a new profile, or a copy of yours): saves of other games")
    say("do not fit a randomizer seed.")
    for n, (name, folder) in enumerate(found, 1):
        say("  %d. %s   (%s)" % (n, name, folder))
    while True:
        answer = ask("The profile's number, or its folder (empty: stop): ").strip().strip('"')
        if not answer:
            return None
        if answer.isdigit() and 1 <= int(answer) <= len(found):
            return found[int(answer) - 1][1]
        if os.path.isfile(os.path.join(answer, "profile.json")):
            return answer
        more = profiles_in(answer) if os.path.isdir(answer) else []
        if more:   # (a Longshot folder, a portable one's too: its profiles listed to pick from)
            found = more
            for n, (name, folder) in enumerate(found, 1):
                say("  %d. %s   (%s)" % (n, name, folder))
            continue
        say("That is not one of the numbers, nor a profile's folder or a Longshot folder with profiles in it.")


def seed_args(kept, new, root=ROOT):
    """tools/longshot_seed.py's arguments for the package: the settings from Longshot's menu; Play: a seed only when
    they changed, then the game; --new: a seed whatever they are, the game not started"""
    args = ["--profile", kept["profile"], "--rando", os.path.join(root, "rando"), "--mods", os.path.join(root, "mods"),
            "--longshot", kept["longshot"], "--menu-settings"]
    return args if new else args + ["--if-changed", "--play"]


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--new", action="store_true", help="a new seed whatever the settings; the game is not started")
    p.add_argument("--reset", action="store_true", help="forget the Longshot program and the profile chosen")
    a = p.parse_args()
    kept = {}
    if os.path.isfile(KEPT) and not a.reset:
        try:
            with open(KEPT, encoding="utf-8") as f:
                kept = json.load(f)
        except (OSError, ValueError):
            kept = {}
    data = longshot_data()
    if not kept.get("profile") or not os.path.isfile(os.path.join(kept["profile"], "profile.json")):
        # (a portable Longshot's profiles are not in the installed one's folder: typing its folder lists them)
        kept["profile"] = choose(profiles(data))
        if not kept["profile"]:
            raise SystemExit("No profile chosen: nothing was changed.")
    # (the program of the profile's own Longshot, wherever it is: a portable one's beside its profiles)
    kept["longshot"] = longshot_for(data, kept["profile"]) or (kept.get("longshot") if kept.get("longshot") and os.path.isfile(kept["longshot"]) else None)         or find_longshot(data)
    if not kept["longshot"]:
        raise SystemExit("Longshot was not found for this profile. Install Longshot (or unpack the portable one) and start it once, then try again.")
    with open(KEPT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(kept, f, indent=2)
        f.write("\n")
    longshot_seed.main(seed_args(kept, a.new))


if __name__ == "__main__":
    main()
