"""Makes a Willow Woods seed for a Longshot profile, in one step: what the Willow Woods launcher does at Play, for Longshot.

  python -I tools/longshot_seed.py --profile <the Longshot profile's folder> [--rando <the folder rando_seed.py is in>]
        [--options <a hookshot_options.ini>] [--seed N] [--romfs <the game's RomFS, extracted>] [--mods <this repository>]
        [--longshot <Longshot.exe>] [--menu-settings]

What it does:
  1. The settings: <profile>/willow-woods-seed-maker/hookshot_options.ini, the same file and lines the Willow Woods
     launcher keeps in its game folder (rando_on, rando_seed, rando_chests...). --options copies one there first.
     --menu-settings: the settings are the seed builder's (<profile>/willow-woods-seed-maker/picked.json; the rows of
     willow-woods-settings and willow-woods-start, made by make_settings_mod.py and make_start_mod.py, which are no
     longer mods of the profile: PAGES), written into that file (its other lines kept); an empty seed number is a new
     one, and the starting items are its rando_start_items line.
  2. The seed: rando_seed.py (this repository's tools/rando unless --rando names another) run with those settings (it reads them from the file), writing the seed's
     mod into that folder, which is then the profile's mods/willow-woods-seed, with a manifest of its own (the one
     before kept in the seed maker's folder as previous-seed).
  3. The seed's data: seed_to_mod.py's seed.json (with Skip cutscenes, skip_table.py's lists in it), the settings'
     qol.json, the Checks page's map pictures and Triforce Hunt's patches into the seed's mod, with the script that hands
     them to the Willow Woods mod (willow-woods-seed-script). Since 2026-12-10 nothing is written into the profile's
     mods/willow-woods, which is the Willow Woods mod as released (--mods: the mods copied from this repository first:
     willow-woods, and the code patch mods with their patch files made); a seed kept from before has its data moved out
     of it into the seed's mod.
     --if-changed: no seed is made while the settings (and a typed seed number) are the last seed's; --play: Longshot
     then starts the profile's game. Together: what the Willow Woods launcher's Play does.
  4. The profile's list (profile.json, the one before kept as profile.json.before-seed): the seed's mod on, any other
     Willow Woods seed off, the Willow Woods mods on (the boots' with Either age's items alone).
The seed maker: --rando, else this repository's own tools/rando (beside longshot-mod/: the seed maker this port keeps;
Willow Woods's own build is no longer worked on, 2026-12-07). The game's RomFS: --romfs, an extracted copy (Willow Woods's own game folder has one); without it Longshot extracts the
profile's game once into <profile>/willow-woods-seed-maker/romfs (--longshot, or LONGSHOT_BUILDER_EXE).

Everything it makes is made of the player's own game and stays on the PC. Longshot must not be running the game.
Longshot is by the MagicBeanDev team and Longshot's contributors.
"""
import argparse
import json
import os
import random
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ring_fix  # noqa: E402
import vine_catch  # noqa: E402
import map_pictures  # noqa: E402
import seed_to_mod  # noqa: E402
import skip_table  # noqa: E402
import make_exefs_patches  # noqa: E402

WORK = "willow-woods-seed-maker"
# (the seed's mod: a manifest of its own since 2026-12-07, so Longshot's Mods tab names it "Willow Woods: seed N"; it
# was a folder without one, listed by Longshot as local/willow-woods-seed. The seed before it is kept in the seed
# maker's folder, out of the mods Longshot lists: PREVIOUS)
SEED_MOD = ("willowwoods/seed", "mods/willow-woods-seed")
OLD_SEED_IDS = "local/willow-woods-seed"   # (that id and the older ones beginning so: taken out of the list)
PREVIOUS = "previous-seed"
# (the colours, 2026-12-07: Willow Woods's colour maker, tools/rando/rando_cosmetics.py, writes its mod in the seed maker's
# folder (mods/cosmetics, from hookshot_cosmetics.ini there); it is then this mod of the profile. The seed builder's
# colour rows (cosmetic_..., make_settings_mod.py COLOUR_ROWS) are never the seed's options: a colour changed needs no
# new seed, and is made again at the next Play)
COLOURS_MOD = ("willowwoods/colours", "mods/willow-woods-colours")
COLOURS_INI = "hookshot_cosmetics.ini"
COLOUR_KEY = "cosmetic_"
COLOURS_MANIFEST = """#:schema https://longshot.magicbean.dev/schemas/mod.schema.json
# Written by the Willow Woods seed maker (tools/longshot_seed.py) from the seed builder's colours: made of this PC's own game, never shared.
id = "%s"
name = "Willow Woods: colours"
version = "0.1.0"
description = "The tunics', hearts', magic meter's, Navi's, shields' and swords' colours picked in the Willow Woods seed builder, made from your own game. Changed at the next Play."
license = "GPL-3.0-or-later"
api = "0.1"
multiplayer = "all"

[game]
builds = ["*"]
"""
MODS = (("willowwoods/willow-woods", "willow-woods"), ("willowwoods/wheel-fix", "willow-woods-wheel"),
        ("willowwoods/child-boots", "willow-woods-boots"), ("willowwoods/fast-crawl", "willow-woods-crawl"),
        ("willowwoods/free-scarecrow", "willow-woods-scarecrow"), ("willowwoods/pots-return", "willow-woods-pots"),
        ("willowwoods/day-clock", "willow-woods-clock"), ("willowwoods/story-steps", "willow-woods-quests"),
        ("willowwoods/child-tunics", "willow-woods-tunics"), ("willowwoods/code-patches", "willow-woods-patches"))
# (the wheel's and the clock's patches as one mod, so a profile asks for one acceptance instead of two: copied only
# with --one-patch-mod, and then the two it is made of are listed off. Without it, it is not copied, and a copy of
# before is taken out of the profile, so the separate mods are on as they always were)
ONE_PATCH_MOD = "willow-woods-patches"
JOINED = ("willow-woods-wheel", "willow-woods-clock")
# (the settings' and the starting items' pages: their mod.toml files declare the seed builder's rows, and the values
# are the seed builder's own, PICKED in the seed maker's folder. They are no longer mods of the profile: in Longshot's
# menu their drop-downs could not be opened, and reading their 130 rows ran Longshot's menu past its time each frame,
# so it stopped and the permission prompt never showed (the second PC, 2026-12-07). A profile that has them: their
# values taken over once, then they are taken out, settings_home)
PAGES = (("willowwoods/seed-settings", "willow-woods-settings"), ("willowwoods/start-items", "willow-woods-start"))
PICKED = "picked.json"
RANDO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "rando"))   # (this repository's seed maker)
# (the code patch mods, whose IPS files tools/make_exefs_patches.py writes from tools/exefs_patches.toml as they are
# copied: the tunics' is the boots' patch with the tunics let through too. One table since 2026-12-08: before, each had
# its own maker, make_wheel_patch.py and the others, now kept as wrappers of it)
PATCH_MODS = ("willow-woods-wheel", "willow-woods-boots", "willow-woods-clock", "willow-woods-tunics", ONE_PATCH_MOD)
# (the seed's actor of young Link's plain tunic, the newest of his tunics' actors: a seed made with Either age's tunics
# has it, tools/rando/rando_seed.py TUNIC_CHILD)
TUNIC_ACTOR = "romfs/Pack/Actor/Armor_Child_Normal.pack.zs"
# (the script mod's folders a copy leaves: the repository's are the tests' seed, a profile's a seed of before 2026-12-10)
KEEP = ("data", "maps")
# (the RomFS folders the seed maker reads nothing of: a seed made without them was the same in every file as one made
# with the whole RomFS, the owner's settings, 864 checks, 2026-12-06. Model and Tex are read: the pots' looks.)
ROMFS_UNREAD = ("Sound", "TerrainArc", "Bake", "Voice", "Effect", "Foliage", "PreComputedCulling", "Shader")
# (and of those, the files it does read: the low-health warning's beep and the player's sound bank, rando_low_health. The
# second PC's first seed with it on stopped at the beep, 2026-12-07: the Sound folder had been deleted whole. A RomFS made
# ready before without them is made again)
ROMFS_KEEP = ("Sound/Resource/Stream/SE_Sys_HeartAlert.bwav", "Sound/Resource/Player.bars.zs")


ROMFS_READY = "willow-woods-ready.txt"   # (written in the RomFS once extracted and trimmed whole: one stopped halfway has none)
ROMFS_NEEDS = 27 * 10 ** 9   # (the free space the extraction asks: 25 GB written before the trim, on the owner's PC 2026-12-06)


def romfs_ready(romfs):
    """the RomFS made ready for the seed maker: extracted and trimmed to the end (ROMFS_READY), with the files it reads in
    the folders taken out (ROMFS_KEEP)"""
    return os.path.isfile(os.path.join(romfs, ROMFS_READY)) and \
        all(os.path.isfile(os.path.join(romfs, *rel.split("/"))) for rel in ROMFS_KEEP)


def make_romfs(longshot, game, work):
    """the profile's game's RomFS extracted into <work>/romfs by Longshot and trimmed (trim_romfs), marked ready; a
    player's words (SystemExit) when the game file is gone, the disk too full, or Longshot refused"""
    romfs = os.path.join(work, "romfs")
    shutil.rmtree(romfs, ignore_errors=True)   # (one made ready before ROMFS_KEEP, or stopped halfway)
    if not game or not os.path.exists(game):
        raise SystemExit("The game file of this Longshot profile was not found%s. In Longshot's launcher, check the "
                         "profile's game (and that the game was played once with it), then try again." % (": %s" % game if game else ""))
    os.makedirs(work, exist_ok=True)
    free = shutil.disk_usage(work).free
    if free < ROMFS_NEEDS:
        raise SystemExit("Not enough free space: the first seed needs about %d GB free on the drive of %s for a few minutes "
                         "(14 GB stay), and it has %.0f GB. Free some space and try again." % (ROMFS_NEEDS // 10 ** 9, work, free / 1e9))
    ran = subprocess.run([longshot, "extract-romfs", "--game", game, "--out", work], capture_output=True, text=True,
                         encoding="utf-8", errors="replace")
    if ran.returncode or not os.path.isdir(romfs):
        shutil.rmtree(romfs, ignore_errors=True)
        raise SystemExit("Longshot could not get the game's files ready (extract-romfs):\n%s" % (ran.stdout + ran.stderr)[-900:])
    trim_romfs(romfs)
    with open(os.path.join(romfs, ROMFS_READY), "w", encoding="utf-8") as f:
        f.write("extracted by Longshot and trimmed for the Willow Woods seed maker\n")
    return romfs


def trim_romfs(romfs):
    """the folders the seed maker reads nothing of deleted (ROMFS_UNREAD), the files of them it reads kept (ROMFS_KEEP)"""
    kept = {}
    for rel in ROMFS_KEEP:
        path = os.path.join(romfs, *rel.split("/"))
        if os.path.isfile(path):
            kept[rel] = os.path.join(romfs, "kept-" + rel.replace("/", "-"))
            os.replace(path, kept[rel])
    for name in ROMFS_UNREAD:
        shutil.rmtree(os.path.join(romfs, name), ignore_errors=True)
    for rel, aside in kept.items():
        path = os.path.join(romfs, *rel.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        os.replace(aside, path)


def options(path):
    """the options file's lines, {key: text}"""
    out = {}
    with open(path, encoding="utf-8-sig", errors="replace") as f:
        for line in f:
            key, eq, value = line.strip().partition("=")
            if eq and key and not key.startswith(("#", ";")):
                out[key.strip()] = value.strip()
    return out


def mod_settings(longshot, profile, mod):
    """a mod's declared settings as Longshot lists them (`mod settings`): [{id, value, ...}], in the mod's order"""
    ran = subprocess.run([longshot, "--profile", profile, "--output", "json", "mod", "settings", mod],
                         capture_output=True, text=True, encoding="utf-8", errors="replace")
    try:
        said = json.loads(ran.stdout)
    except ValueError:
        raise SystemExit("Longshot did not give the seed settings: %s" % (ran.stdout + ran.stderr)[-600:])
    if not said.get("ok"):
        raise SystemExit("Longshot did not give the seed settings (is the mod Willow Woods: seed settings in the profile?): %s"
                         % json.dumps(said)[:600])
    return said["result"]["settings"]


def declared_defaults(pages_dir):
    """{"settings": {id: default}, "start": {...}} from the pages' mod.toml files in pages_dir ({} each without them)"""
    import tomllib
    out = {}
    for key, (_mod_id, folder) in zip(("settings", "start"), PAGES):
        out[key] = {}
        path = os.path.join(pages_dir or "", folder, "mod.toml")
        if pages_dir and os.path.isfile(path):
            with open(path, "rb") as f:
                for row in tomllib.load(f).get("settings", []):
                    out[key][row["id"]] = row.get("default")
    return out


def write_json(path, data):
    """data written whole beside path, then put in its place"""
    new = path + ".willow-woods-new"
    with open(new, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
    os.replace(new, path)


def save_picked(profile, picked):
    """the seed builder's values (PICKED): {"settings": {id: value}, "start": {id: value}}"""
    os.makedirs(os.path.join(profile, WORK), exist_ok=True)
    write_json(os.path.join(profile, WORK, PICKED), {"settings": dict(picked.get("settings") or {}),
                                                     "start": dict(picked.get("start") or {})})


def retire_pages(profile, longshot=None):
    """the profile's mod list and mods folder without the settings' pages (PAGES), the seed mods of before (OLD_SEED_IDS:
    their entries; mods/willow-woods-seed.previous and mods/willow-woods-seed-*: their folders) and the seed of before
    moved to PREVIOUS; only Willow Woods's own entries and folders are touched. What was taken out, [names]"""
    profile_path = os.path.join(profile, "profile.json")
    mods_dir = os.path.join(profile, "mods")
    gone = []
    with open(profile_path, encoding="utf-8") as f:
        data = json.load(f)
    page_ids = {m for m, _f in PAGES}
    was = data.get("mods", [])
    keep = [m for m in was if m.get("id") not in page_ids and not str(m.get("id", "")).startswith(OLD_SEED_IDS)]
    # (a seed made before it had a manifest: given one, and listed by its id in the old entry's place, on as it was)
    seed_dir = os.path.join(profile, *SEED_MOD[1].split("/"))
    old_seed = next((m for m in was if m.get("id") == OLD_SEED_IDS), None)
    if os.path.isdir(seed_dir) and not os.path.isfile(os.path.join(seed_dir, "mod.toml")):
        ini = os.path.join(profile, WORK, "hookshot_options.ini")
        write_seed_manifest(seed_dir, options(ini).get("rando_seed", "?") if os.path.isfile(ini) else "?")
    if os.path.isfile(os.path.join(seed_dir, "mod.toml")) and not any(m.get("id") == SEED_MOD[0] for m in keep) and old_seed:
        keep.insert(0, {"id": SEED_MOD[0], "path": SEED_MOD[1], "on": bool(old_seed.get("on", True))})
    if keep != was:
        gone += [str(m.get("id")) for m in was if m not in keep]
        shutil.copyfile(profile_path, profile_path + ".before-seed")
        data["mods"] = keep
        write_json(profile_path, data)
    for _mod_id, folder in PAGES:
        if os.path.isdir(os.path.join(mods_dir, folder)):
            shutil.rmtree(os.path.join(mods_dir, folder), ignore_errors=True)
            gone.append(folder)
    for name in sorted(os.listdir(mods_dir)) if os.path.isdir(mods_dir) else []:
        path = os.path.join(mods_dir, name)
        if name == "willow-woods-seed.previous" and os.path.isdir(path):
            target = os.path.join(profile, WORK, PREVIOUS)
            shutil.rmtree(target, ignore_errors=True)
            os.makedirs(os.path.join(profile, WORK), exist_ok=True)
            shutil.move(path, target)
            gone.append(name)
        elif name.startswith("willow-woods-seed-") and os.path.isdir(path):   # (the first tests' seeds: -items, -shops...)
            shutil.rmtree(path, ignore_errors=True)
            gone.append(name)
    return gone


def settings_home(profile, longshot=None, pages_dir=None, retire=True):
    """the seed builder's values for the profile ({"settings", "start"}), from PICKED; the first time, the values
    Longshot kept for the pages when the profile has them (`mod settings`), else the pages' defaults. The pages and the
    seeds of before are then taken out of the profile (retire_pages)"""
    path = os.path.join(profile, WORK, PICKED)
    picked = None
    if os.path.isfile(path):
        try:
            with open(path, encoding="utf-8") as f:
                picked = json.load(f)
        except (OSError, ValueError):
            picked = None
    if picked is None:
        picked = declared_defaults(pages_dir or os.path.join(profile, "mods"))
        for key, (mod_id, folder) in zip(("settings", "start"), PAGES):
            if longshot and os.path.isdir(os.path.join(profile, "mods", folder)):
                try:
                    picked[key].update({row["id"]: row.get("value") for row in mod_settings(longshot, profile, mod_id)})
                except SystemExit:
                    pass
        save_picked(profile, picked)
    if retire:   # (not while the game runs: it watches the profile's list and mods)
        retire_pages(profile, longshot)
    return {"settings": dict(picked.get("settings") or {}), "start": dict(picked.get("start") or {})}


SEED_MANIFEST = """#:schema https://longshot.magicbean.dev/schemas/mod.schema.json
# Written by the Willow Woods seed maker (tools/longshot_seed.py) for each seed: made of this PC's own game, never shared.
id = "%s"
name = "Willow Woods: seed %s"
version = "0.1.0"
description = "This profile's Willow Woods seed: where the items are, made from your own game by the seed builder. A new seed replaces it; a new seed needs a new game."
license = "GPL-3.0-or-later"
api = "0.1"
multiplayer = "all"

[game]
builds = ["*"]
"""


def write_seed_manifest(seed_dir, seed):
    """the seed's mod.toml: Longshot lists it by its name (SEED_MOD)"""
    with open(os.path.join(seed_dir, "mod.toml"), "w", encoding="utf-8", newline="\n") as f:
        f.write(SEED_MANIFEST % (SEED_MOD[0], re.sub(r"[^0-9A-Za-z -]", "", str(seed))[:20] or "?"))


def give_seed_mod(script_mod, seed_dir, repo=None, take=True):
    """The seed mod given the script that hands the seed over to the Willow Woods mod (seed_to_mod.script_seed_mod; the
    script from repo, this repository or a package's mods) and its seed files: with take, the script mod's when it still
    holds a seed (one kept from before 2026-12-10), else (and for a new seed, take False) the seed mod's own. Then the script mod's seed files are taken out of it
    (clear_script_mod): the seed is the seed mod's alone. The line to print."""
    try:
        names = seed_to_mod.script_seed_mod(script_mod if take else None, seed_dir, seed_to_mod.seed_script(repo))
    except OSError as e:
        return "the seed mod: no script added (%s)" % e
    if names is None:
        return "the seed mod: no script added (no script or no seed found)"
    moved = clear_script_mod(script_mod, seed_dir) if script_mod else []
    return "the seed mod: its script and %d data files added (the Willow Woods mod reads the seed from it)%s" % (
        len(names), "; moved out of the Willow Woods mod: %s" % ", ".join(moved) if moved else "")


# (what the seed maker wrote into the script mod before 2026-12-10, the seed's and this PC's: since then the seed mod's)
SCRIPT_MOD_WRITTEN = ("data", "maps", "patches")


def clear_script_mod(script_mod, seed_dir):
    """The script mod's folders the seed maker wrote before 2026-12-10 (SCRIPT_MOD_WRITTEN) taken out of it, its map
    pictures first kept in the seed maker's folder (map_cache), so they are not made again; its data/ left with the seed
    file a package ships (seed_to_mod.NO_SEED: no seed here, the seed mod has it). The names taken out."""
    gone = []
    for name in SCRIPT_MOD_WRITTEN:
        path = os.path.join(script_mod, name)
        if not os.path.isdir(path):
            continue
        if name == "maps" and map_pictures.made(path):
            cache = map_cache(seed_dir)
            if cache and not map_pictures.made(cache):
                shutil.rmtree(cache, ignore_errors=True)
                shutil.copytree(path, cache)
        if name == "data" and seed_to_mod.read_mod_data(script_mod) in (None, seed_to_mod.NO_SEED):
            continue   # (no seed in it: a package's, or this one's done before)
        shutil.rmtree(path, ignore_errors=True)
        gone.append(name)
        if name == "data":
            seed_to_mod.write_no_seed(script_mod)
    return gone


def map_cache(seed_dir):
    """the map pictures' copy kept once a profile, in the seed maker's folder beside the seed's mod's profile: maps/ of
    <profile>/WORK (made from the player's game once: map_pictures.py), copied into each seed's mod"""
    profile = os.path.dirname(os.path.dirname(os.path.abspath(seed_dir)))
    return os.path.join(profile, WORK, "maps")


def give_pictures(romfs, seed_dir, rando):
    """the Checks page's map pictures into the seed's mod (its maps/): made from the player's game once a profile, into
    the seed maker's folder (map_cache), then copied. Never in the way of the seed: without them the page draws its
    marks alone. The line to print, or None when there is nothing to say."""
    cache = map_cache(seed_dir)
    try:
        n, new = map_pictures.make(romfs, os.path.dirname(cache), rando) if romfs and os.path.isdir(romfs) else (map_pictures.made(cache), False)
    except Exception as e:
        return "the Checks page's maps: no pictures (%s: %s); its marks alone" % (type(e).__name__, e)
    if not n:
        return None
    out = os.path.join(seed_dir, "maps")
    if not map_pictures.made(out):
        shutil.rmtree(out, ignore_errors=True)
        shutil.copytree(cache, out)
    return "the Checks page's maps: %d pictures made from your game" % n if new else None


def rows(values):
    """{id: value} as `mod settings`' rows, [{id, value}]"""
    return [{"id": k, "value": v} for k, v in values.items()]


def menu_settings(longshot, profile, pages_dir=None):
    """the seed builder's settings as the options file's lines, {key: text}: each choice its number, the seed's number as
    typed (empty: none), and rando_start_items when it has starting items"""
    picked = settings_home(profile, longshot, pages_dir)
    out = lines_of(rows(picked["settings"]))
    if picked["start"]:
        out["rando_start_items"] = start_codes(rows(picked["start"]))
    return out


def start_codes(settings):
    """the starting items ticked on the starting items mod's page, as the options file's rando_start_items value: the
    codes of the toggles that are on (start_ks: KS), in the page's order ("" none)"""
    prefix = "start_"
    return ",".join(row["id"][len(prefix):].upper() for row in settings
                    if str(row.get("id", "")).startswith(prefix) and row.get("value") is True)


def lines_of(settings):
    """`mod settings`' list as the options file's lines: a choice's index, a text as it is"""
    out = {}
    for row in settings:
        value = row.get("value")
        # (a toggle is its line's 0 or 1, a choice its index, a text as typed)
        out[row["id"]] = str(int(value)) if isinstance(value, (bool, int, float)) else str(value or "").strip()
    return out


def merged(old, new):
    """the options file's text: its lines kept, those of `new` put in their place or added, the randomizer on"""
    new = dict(new, rando_on="1")
    out, seen = [], set()
    for line in old.splitlines():
        key = line.partition("=")[0].strip()
        if key in new:
            if key not in seen:
                out.append("%s=%s" % (key, new[key]))
                seen.add(key)
        else:
            out.append(line)
    out += ["%s=%s" % (k, v) for k, v in new.items() if k not in seen]
    return "\n".join(out) + "\n"


def settings_changed(made_with, picked, typed):
    """whether the settings picked in the menu are not the ones the last seed was made with (the options file's lines):
    a setting or the starting items another, or a seed number typed that is not the seed's. A line the file lacks is
    its setting at 0 (or no starting items)."""
    for key, value in picked.items():
        if key == "rando_start_items":   # (the codes, whatever their order: the page's order is not the seed's)
            if {c for c in made_with.get(key, "").split(",") if c} != {c for c in value.split(",") if c}:
                return True
        elif key != "rando_seed" and made_with.get(key, "0") != value:
            return True
    return bool(typed) and typed != made_with.get("rando_seed", "")


def scarecrow_free(seed_dir):
    """whether the seed was made with Free Scarecrow's Song: its folder says so (scarecrow_free.txt, as Willow Woods's
    game side reads it); None when there is no seed's folder"""
    return os.path.isfile(os.path.join(seed_dir, "scarecrow_free.txt")) if os.path.isdir(seed_dir) else None


def pots_of(seed_dir):
    """{an area's folder: its pots of the shuffle's ids} from the seed's folder (pot_looks.txt names each pot's hash,
    checks.txt its folder)"""
    folders = {}
    path = os.path.join(seed_dir, "checks.txt")
    if os.path.isfile(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                parts = line.rstrip("\r\n").split("|")
                if not line.startswith("#") and len(parts) > 6:
                    folders[parts[6]] = parts[2]
    out = {}
    path = os.path.join(seed_dir, "pot_looks.txt")
    if os.path.isfile(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                parts = line.split("|")
                if not line.startswith("#") and len(parts) > 1 and parts[1] in folders:
                    out.setdefault(folders[parts[1]], []).append(parts[1])
    return out


def write_pots(pots_mod, seed_dir):
    """the pots mod's data/pots.json from the seed: whether the seed has pots of the shuffle (None: no seed's folder or
    no such mod in the profile)"""
    if not os.path.isdir(seed_dir) or not os.path.isdir(pots_mod):
        return None
    pots = pots_of(seed_dir)
    os.makedirs(os.path.join(pots_mod, "data"), exist_ok=True)
    with open(os.path.join(pots_mod, "data", "pots.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(pots, f, separators=(",", ":"))
        f.write("\n")
    return bool(pots)


def qol_of(ini):
    """the three settings the script mod carries out itself (its src/qol.ts), as its data/qol.json has them"""
    number = lambda key: int(ini.get(key, "0")) if ini.get(key, "0").isdigit() else 0
    return {"ammoPickups": number("rando_ammo_pickups"), "rupeeFill": number("rando_rupee_fill") == 1,
            "infiniteAmmo": number("rando_infinite_ammo") == 1}


def steps_of(ini):
    """the story steps mod's data/steps.json from the seed's settings: Ganon's Castle bridge (0 as the game has it, 1
    Open, 2 Medallions), how many medallions (Bridge medallions: 0 six, 1 five, 2 four, 3 three) and Kakariko gate Open
    (rando_letter 2)"""
    number = lambda key: int(ini.get(key, "0")) if ini.get(key, "0").isdigit() else 0
    bridge = number("rando_ganon_bridge")
    return {"bridge": bridge if bridge in (1, 2) else 0, "medallions": 6 - (number("rando_bridge_medallions") & 3),
            "gate": number("rando_letter") == 2}


def write_steps(steps_mod, ini):
    """data/steps.json of the story steps mod, from the seed's settings; whether the mod has work (None: no mod)"""
    if not os.path.isdir(steps_mod):
        return None
    steps = steps_of(ini)
    os.makedirs(os.path.join(steps_mod, "data"), exist_ok=True)
    with open(os.path.join(steps_mod, "data", "steps.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(steps, f)
        f.write("\n")
    return bool(steps["bridge"] or steps["gate"])


def write_qol(script_mod, ini):
    """data/qol.json of a mod (the seed mod's since 2026-12-10), from the seed's settings: written at each start, new
    seed or kept"""
    if not os.path.isdir(script_mod):
        return
    os.makedirs(os.path.join(script_mod, "data"), exist_ok=True)
    with open(os.path.join(script_mod, "data", "qol.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(qol_of(ini), f)
        f.write("\n")


def hook_fixes(romfs, seed_dir, rando):
    """The two Hookshot fixes a seed's mod carries, written where it lacks them (ring_fix.py, vine_catch.py): what to
    say, a line each. One that cannot be made (a game file not the one known) is left out, and said."""
    said = []
    for what, tool, rel in (("the Water Temple gate's ring: the Hookshot switches it on", ring_fix, ring_fix.PACK),
                            ("the vines of Lake Hylia's dead tree: the Hookshot catches them", vine_catch, vine_catch.PACK % vine_catch.CATCH)):
        if os.path.isfile(os.path.join(seed_dir, "romfs", *rel.split("/"))):
            continue
        try:
            tool.write(romfs, seed_dir, rando)
            said.append("%s (written into the seed's mod)" % what)
        except (OSError, KeyError, ValueError, StopIteration) as e:
            said.append("%s: NOT written, the game's own is kept (%s)" % (what.split(":")[0], e))
    return said


VENDORS = {"dlss": "NVIDIA", "fsr4": "AMD", "xess": "Intel"}   # (an upscaler and whose licence it needs)


def licences_missing(profile):
    """the vendors whose upscaler the profile asks for and whose licence was never accepted in it (profile.json's
    "upscalers" and "licenses"): Longshot's build then stops, and only its launcher asks for the licence (the second
    PC, an NVIDIA card, 2026-12-07: "NVIDIA DLSS needs NVIDIA's DLSS SDK ... Accept the license to build with it").
    Nothing is accepted here: that is the player's to do"""
    try:
        with open(os.path.join(profile, "profile.json"), encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return []
    accepted = data.get("licenses") if isinstance(data.get("licenses"), dict) else {}
    wanted = data.get("upscalers") if isinstance(data.get("upscalers"), list) else []
    return sorted({VENDORS[u] for u in wanted if u in VENDORS and VENDORS[u].lower() not in accepted})


def licence_words(missing, profile):
    return ("Longshot needs %s's licence accepted before it can build the game for this profile (%s), and only its "
            "launcher asks for it. Open Longshot's launcher, pick this profile and press Play there: accept the licence "
            "(or pick another upscaler), let it build, close the game, then come back here." % (" and ".join(missing), profile))


def play(a):
    """the profile's game started by Longshot (--play), left running; not when a licence its build needs was never
    accepted (licences_missing): the build would stop with the game not started"""
    if a.play:
        if not a.longshot:
            raise SystemExit("--play needs --longshot <Longshot.exe>")
        missing = licences_missing(a.profile)
        if missing:
            raise SystemExit(licence_words(missing, a.profile))
        subprocess.Popen([a.longshot, "play", "--profile", a.profile])


def open_builder():
    """the seed builder's window opened beside this (Play with nothing picked yet: the settings are picked there)"""
    builder = os.path.join(os.path.dirname(os.path.abspath(__file__)), "seed_builder.py")
    if os.path.isfile(builder):
        subprocess.Popen([sys.executable, "-I", "-X", "utf8", builder])


GAME_PROCESS = "longshot-game"   # (the game itself; Longshot.exe is its launcher, open beside it or alone: not the game)


def game_running():
    """whether Longshot's game runs now: its own process, longshot-game (Windows: tasklist; Linux: pgrep). Longshot's
    launcher left open is not the game (2026-12-07: asking for Longshot.exe refused a seed while the launcher alone was
    open)"""
    try:
        if os.name == "nt":
            said = subprocess.run(["tasklist", "/FI", "IMAGENAME eq %s.exe" % GAME_PROCESS, "/NH"], capture_output=True,
                                  text=True, creationflags=0x08000000).stdout
            return (GAME_PROCESS + ".exe") in said.lower()
        return subprocess.run(["pgrep", "-x", GAME_PROCESS], capture_output=True).returncode == 0
    except OSError:
        return False


def open_flags(ini):
    """seed_to_mod's flags for the settings that set flags in a save made before them: (open door, open deku, open forest)"""
    return ini.get("rando_open_door") == "1", ini.get("rando_open_deku") == "1", ini.get("rando_open_forest") == "1"


# (Free Scarecrow's Song: the song's "got" flags, set by the Willow Woods mod with the game's own setter (src/main.ts
# setFlags). The song's mod (willow-woods-scarecrow) writes the notes, the quest and these too, but the flags only when
# its check of the game's Bools passes, and in the test copy it never did: the owner, 2026-12-07, had no song)
SCARECROW_FLAGS = {"IsGet.Item_Melody_ScarecrowSong": 1, "HavePlayedGetEvent.Item_Melody_ScarecrowSong": 1}


def seed_flags(ini, seed_dir):
    """the flags the Willow Woods mod sets in every save: the open settings' (open_flags) and Free Scarecrow's Song's"""
    out = {}
    for on, names, value in zip(open_flags(ini), (seed_to_mod.OPEN_DOOR, seed_to_mod.OPEN_DEKU, seed_to_mod.OPEN_FOREST), (1, 0, 0)):
        if on:
            out.update({name: value for name in names})
    if scarecrow_free(seed_dir):
        out.update(SCARECROW_FLAGS)
    return out


def set_mods(profile, ageless_items, have, crawl=None, scarecrow=None, pots=None, steps=None, tunics=None, colours=None):
    """profile.json's list as the seed asks: the seed's mod first and on, other Willow Woods seeds off, each Willow Woods
    mod the profile has (have: their folders) on, the boots' with Either age's items alone, the crawl's with Link crawls
    faster alone, the song's with Free Scarecrow's Song alone, the story steps' with Ganon's Castle bridge or Kakariko
    gate Open alone, the tunics' with a seed of Either age's tunics alone, and then the boots' off: its patch is in the
    tunics' (crawl, scarecrow, pots, steps, tunics None: left as it is). The colours' mod (COLOURS_MOD) last, on, when
    colours is true; out of the list when false, or when the profile has it no more. The granted lists are kept."""
    mods = list(profile.get("mods", []))
    if ageless_items is not None:   # (a seed is made: its mod first and on, the seeds' entries of before out)
        mods = [m for m in mods if m.get("id") != SEED_MOD[0] and not str(m.get("id", "")).startswith(OLD_SEED_IDS)]
        mods.insert(0, {"id": SEED_MOD[0], "path": SEED_MOD[1], "on": True})
    for mod_id, folder in MODS:
        if folder not in have:
            continue
        was = next((m for m in mods if m.get("id") == mod_id), None)
        if folder == "willow-woods-boots":
            on = ageless_items if ageless_items is not None else bool(was and was.get("on"))
            if tunics:
                on = False
        elif folder == "willow-woods-tunics":
            on = tunics if tunics is not None else bool(was and was.get("on"))
        elif folder == "willow-woods-crawl":
            on = crawl if crawl is not None else bool(was and was.get("on"))
        elif folder == "willow-woods-scarecrow":
            on = scarecrow if scarecrow is not None else bool(was and was.get("on"))
        elif folder == "willow-woods-pots":
            on = pots if pots is not None else bool(was and was.get("on"))
        elif folder == "willow-woods-quests":
            on = steps if steps is not None else bool(was and was.get("on"))
        elif folder in JOINED:
            on = ONE_PATCH_MOD not in have   # (its words are in the joined mod's file: never both on)
        else:
            on = True
        entry = next((m for m in mods if m.get("id") == mod_id), None)
        if entry is None:
            mods.append({"id": mod_id, "path": "mods/" + folder, "on": on})
        else:
            entry["on"] = on
    if colours is not None or COLOURS_MOD[1].split("/")[-1] not in have:
        # (its line kept as Longshot left it, moved last: a player's "off" in the Mods tab stays. A line Longshot marked
        # "copied" is one it found unlisted (list_mods took it out at each Play before 2026-12-08): on again, as picked)
        was = next((m for m in mods if m.get("id") == COLOURS_MOD[0]), None)
        if was is not None and was.get("copied"):
            was = None
        mods = [m for m in mods if m.get("id") != COLOURS_MOD[0]]
        if colours and COLOURS_MOD[1].split("/")[-1] in have:   # (last: over every other mod's files)
            mods.append(was if was is not None else {"id": COLOURS_MOD[0], "path": COLOURS_MOD[1], "on": True})
    profile["mods"] = mods
    return profile


def list_mods(profile_path, mods_dir, ageless_items, crawl=None, scarecrow=None, pots=None, steps=None, tunics=None, colours=None):
    """profile.json's list set for the Willow Woods mods the profile has (set_mods), the file before kept beside it.
    ageless_items None: no seed is made yet, so the seed's mod is not listed and the boots' is left as it is."""
    with open(profile_path, encoding="utf-8") as f:
        profile = json.load(f)
    # (the folders' names alone: COLOURS_MOD's is "mods/willow-woods-colours", and set_mods looks for its last part. Before
    # 2026-12-08 its whole path went in, so every Play took the colours' line out, and Longshot, finding the folder
    # unlisted at the next start, put it back "copied" and off: the owner's "it starts off on every launch")
    have = {folder.split("/")[-1] for _id, folder in MODS + (COLOURS_MOD,) if os.path.isdir(os.path.join(mods_dir, folder.split("/")[-1]))}
    before = json.dumps(profile, sort_keys=True)
    profile = set_mods(profile, ageless_items, have, crawl, scarecrow, pots, steps, tunics, colours)
    if json.dumps(profile, sort_keys=True) == before:
        return
    shutil.copyfile(profile_path, profile_path + ".before-seed")
    # (written whole beside it, then put in its place: a stop halfway never leaves Longshot a broken profile.json.
    # Only "mods" is changed: every other key, every other mod and each mod's grants stay as Longshot wrote them)
    new = profile_path + ".willow-woods-new"
    with open(new, "w", encoding="utf-8", newline="\n") as f:
        json.dump(profile, f, indent=2)
        f.write("\n")
    os.replace(new, profile_path)


def colours_of(picked):
    """the seed builder's colour rows taken out of its settings (COLOUR_KEY): {key: text}"""
    return {k: picked.pop(k) for k in [k for k in picked if k.startswith(COLOUR_KEY)]}


def make_colours(romfs, work, mods_dir, rando, chosen):
    """the colours' mod of the profile from the seed builder's colours (chosen, {key: its colour's number as text}),
    made by Willow Woods's colour maker, rando_cosmetics.py, only when they are not the mod's already (--if-changed):
    whether the mod is there now (None: it could not be made, the mod of before is kept). Every colour the game's: no mod"""
    with open(os.path.join(work, COLOURS_INI), "w", encoding="utf-8", newline="\n") as f:
        f.write("".join("%s=%s\n" % kv for kv in sorted(chosen.items())))
    mod = os.path.join(mods_dir, COLOURS_MOD[1].split("/")[-1])
    if not any(v not in ("", "0") for v in chosen.values()):
        shutil.rmtree(mod, ignore_errors=True)
        return False
    # (the colour maker writes <game>/mods/cosmetics: the profile's mod is put there for it, renamed, and back after,
    # so the files it wrote before are its own to replace, and the same colours write nothing)
    made = os.path.join(work, "mods", "cosmetics")
    if os.path.isdir(mod):
        shutil.rmtree(made, ignore_errors=True)
        os.makedirs(os.path.dirname(made), exist_ok=True)
        os.replace(mod, made)
    try:
        ran = subprocess.run([sys.executable, "-I", "-X", "utf8", os.path.join(rando, "rando_cosmetics.py"), romfs, "--game", work, "--if-changed"],
                             capture_output=True, text=True, encoding="utf-8", errors="replace", env=dict(os.environ, PYTHONUTF8="1"))
    finally:
        if os.path.isdir(made):
            os.replace(made, mod)
    if ran.returncode or not os.path.isfile(os.path.join(mod, "cosmetics_stamp.txt")):
        print("the colours were not made (%s); the ones of before are kept" % (ran.stdout + ran.stderr).strip()[-600:])
        return os.path.isdir(os.path.join(mod, "romfs")) or None
    with open(os.path.join(mod, "mod.toml"), "w", encoding="utf-8", newline="\n") as f:
        f.write(COLOURS_MANIFEST % COLOURS_MOD[0])
    return True


def copy_mods(repo, mods_dir, one_patch_mod=False):
    """this repository's Willow Woods mods into the profile's mods folder (the script mod's data and maps left), the
    code patch mods' patch files made; the folders copied. one_patch_mod: the joined patch mod (ONE_PATCH_MOD) in
    place of the mods it is made of, which stay in the profile but are listed off (set_mods); without it, the joined
    mod is not copied and a copy of before is taken out"""
    done = []
    for _mod_id, folder in MODS:
        src = os.path.join(repo, folder)
        if folder == ONE_PATCH_MOD and not one_patch_mod:
            shutil.rmtree(os.path.join(mods_dir, folder), ignore_errors=True)   # (written by this tool alone)
            continue
        if folder in JOINED and one_patch_mod or not os.path.isdir(src):
            continue
        dst = os.path.join(mods_dir, folder)
        os.makedirs(dst, exist_ok=True)
        for name in os.listdir(src):
            # (the script mod's data and maps: never this repository's (the tests' seed) in a profile, nor a player's
            # copy touched here: give_seed_mod moves a seed of before out of it)
            if name in KEEP or name in ("types", "test", "node_modules"):
                continue
            a, b = os.path.join(src, name), os.path.join(dst, name)
            if os.path.isdir(a):
                shutil.rmtree(b, ignore_errors=True)
                shutil.copytree(a, b)
            else:
                shutil.copyfile(a, b)
        if folder in PATCH_MODS:
            make_exefs_patches.write(folder, os.path.join(dst, "exefs"))
        done.append(folder)
    return done


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--profile", required=True)
    p.add_argument("--rando", default=RANDO, help="the folder rando_seed.py is in (left out: this repository's tools/rando)")
    p.add_argument("--options", help="a hookshot_options.ini to use (copied into the profile's seed maker folder)")
    p.add_argument("--seed", type=int, help="the seed's number, in place of the options file's")
    p.add_argument("--romfs", help="the game's RomFS, extracted")
    p.add_argument("--mods", help="this repository: its Willow Woods mods are copied into the profile first")
    p.add_argument("--longshot", default=os.environ.get("LONGSHOT_BUILDER_EXE"), help="Longshot.exe, to extract the RomFS with")
    p.add_argument("--menu-settings", action="store_true", help="the settings picked in Longshot's menu (needs --longshot)")
    p.add_argument("--if-changed", action="store_true", help="with --menu-settings: a seed is made only when the settings are not the last seed's")
    p.add_argument("--play", action="store_true", help="then the profile's game is started (needs --longshot)")
    p.add_argument("--one-patch-mod", action="store_true", help="with --mods: the wheel's and the clock's code patches as one mod "
                   "(willow-woods-patches, one acceptance) in place of their two (REVIEW-BRANCH.md; not tried in the game)")
    a = p.parse_args(argv)
    profile_path = os.path.join(a.profile, "profile.json")
    if not os.path.isfile(profile_path):
        raise SystemExit("%s is not a Longshot profile (no profile.json)" % a.profile)
    if game_running():
        raise SystemExit("Longshot's game is running: close it first")
    script = os.path.join(a.rando, "rando_seed.py")
    if not os.path.isfile(script):
        raise SystemExit("no rando_seed.py in %s" % a.rando)
    work = os.path.join(a.profile, WORK)
    os.makedirs(work, exist_ok=True)
    ini_path = os.path.join(work, "hookshot_options.ini")
    if a.options:
        shutil.copyfile(a.options, ini_path)
    seed = a.seed
    mods_dir = os.path.join(a.profile, "mods")
    os.makedirs(mods_dir, exist_ok=True)
    if a.mods:
        print("mods copied: %s" % ", ".join(copy_mods(a.mods, mods_dir, a.one_patch_mod)))
        list_mods(profile_path, mods_dir, None)   # (listed before Longshot is asked for their settings)
    colours = None   # (the seed builder's colours: --menu-settings)
    undo = [None]   # (the options file as it was before the menu's settings were written in it, while no seed is made)

    def undo_ini():
        if undo[0] is None:
            return
        if undo[0]:
            with open(ini_path, "w", encoding="utf-8", newline="\n") as f:
                f.write(undo[0])
        elif os.path.isfile(ini_path):
            os.remove(ini_path)
    if a.menu_settings:
        picked = menu_settings(a.longshot, a.profile, a.mods)
        if picked.get("rando_chests", "0") == "0":
            # (a profile's first run, or every setting put back: nothing to shuffle. The game is not started: it would
            # be the game unshuffled, and Play's window closes with these words (2026-12-07, pre4's first-player test).
            # The seed builder is where the settings are picked: Play opens it)
            print("Willow Woods is in the profile, and no seed is made yet: Chests is Off.")
            print("Pick the settings in the seed builder (Chests first) and the starting items, and press Play there.")
            if a.play:
                open_builder()
            return
        typed = picked.pop("rando_seed", "")
        colours = colours_of(picked)   # (not the seed's: make_colours)
        made_with = options(ini_path) if os.path.isfile(ini_path) else {}
        if a.if_changed and a.seed is None and os.path.isdir(os.path.join(a.profile, *SEED_MOD[1].split("/")))                 and not settings_changed(made_with, picked, typed):
            print("the settings are the seed's own: seed %s kept" % made_with.get("rando_seed", "?"))
            # (a seed made before ring_fix.py or vine_catch.py: its mod gets the parts it lacks now)
            kept_seed = os.path.join(a.profile, *SEED_MOD[1].split("/"))
            script_mod = os.path.join(mods_dir, "willow-woods")
            # (a seed kept from before 2026-12-10: its data is the script mod's: the seed mod's first, as the rest below
            # adds to it there)
            print(give_seed_mod(script_mod, kept_seed, a.mods))
            write_qol(kept_seed, made_with)
            game_files = a.romfs or os.path.join(work, "romfs")
            coloured = make_colours(game_files, work, mods_dir, a.rando, colours) if os.path.isdir(game_files) else None
            list_mods(profile_path, mods_dir, None, made_with.get("rando_fast_crawl") == "1",   # (the crawl's, the song's, the pots' mods by the seed)
                      scarecrow_free(kept_seed), write_pots(os.path.join(mods_dir, "willow-woods-pots"), kept_seed),
                      write_steps(os.path.join(mods_dir, "willow-woods-quests"), made_with), colours=coloured)
            try:   # (a seed made before the pots' record: its data says which checks are pots now)
                marked = seed_to_mod.add_pots(kept_seed, kept_seed)
                if marked:
                    print("the seed's pots: %d marked in the mod's data (a pot gives its item once)" % marked)
            except (OSError, ValueError, KeyError) as e:
                print("the seed's pots are not marked in the mod's data (%s)" % e)
            try:   # (a seed made before Free Scarecrow's Song's flags: its data gets them, seed_flags)
                added = seed_to_mod.add_flags(kept_seed, seed_flags(made_with, kept_seed))
                if added:
                    print("the seed's flags: %d added to the mod's data" % added)
            except (OSError, ValueError, KeyError) as e:
                print("the seed's flags are not added to the mod's data (%s)" % e)
            seed_to_mod.triforce_patches(script_mod, "triforce" in (seed_to_mod.read_mod_data(kept_seed) or {}), kept_seed)
            line = give_pictures(game_files, kept_seed, a.rando)
            if line:
                print(line)
            if os.path.isdir(game_files):
                for line in hook_fixes(game_files, os.path.join(a.profile, *SEED_MOD[1].split("/")), a.rando):
                    print(line)
            play(a)
            return
        if seed is None:
            seed = int(typed) if typed.isdigit() and int(typed) < 2 ** 31 else random.SystemRandom().randrange(2 ** 31)
        picked["rando_seed"] = str(seed)
        old = open(ini_path, encoding="utf-8-sig", errors="replace").read() if os.path.isfile(ini_path) else ""
        with open(ini_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(merged(old, picked))
        # (a seed that then fails puts the file back: it says what the seed in the profile was made with, so the next
        # Play sees the settings changed and tries again. 2026-12-07: the kept seed was played under the new settings)
        undo[0] = old
    if not os.path.isfile(ini_path):
        raise SystemExit("no settings: give --options <a hookshot_options.ini> once (kept as %s)" % ini_path)
    ini = options(ini_path)
    if ini.get("rando_on") != "1":
        raise SystemExit("%s has the randomizer off (rando_on=1 turns it on)" % ini_path)
    with open(profile_path, encoding="utf-8") as f:
        profile = json.load(f)
    romfs = a.romfs
    if not romfs:
        romfs = os.path.join(work, "romfs")
        if not romfs_ready(romfs):
            if not a.longshot:
                raise SystemExit("no RomFS: give --romfs <an extracted RomFS>, or --longshot <Longshot.exe> to extract the profile's game")
            # (Longshot writes <out>/romfs, into a folder that is there: 46 s and 25 GB on the owner's PC, 2026-12-06.
            # The folders the seed maker reads nothing of are then deleted, 11 GB of them: ROMFS_UNREAD)
            print("getting the game's files ready for the seed maker, once (a few minutes; 25 GB written, 14 GB kept)...")
            sys.stdout.flush()
            try:
                make_romfs(a.longshot, profile.get("game"), work)
            except SystemExit:
                undo_ini()
                raise
    # (the seed: rando_seed.py reads the settings from the folder's options file and writes <folder>/mods/rando-seed.
    # PYTHONUTF8: its own second run, without -X utf8, prints the seed's folder, which has the player's name in it)
    # (--dungeon-chests: a chest's dungeon item says its dungeon, as Willow Woods's game code made it say: rando_seed.py
    # chest_dungeon_items)
    cmd = [sys.executable, "-I", "-X", "utf8", script, romfs, "--game", work, "--dungeon-chests"] + (["--seed", str(seed)] if seed is not None else [])
    ran = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", env=dict(os.environ, PYTHONUTF8="1"))
    with open(os.path.join(work, "last_seed.txt"), "w", encoding="utf-8") as f:
        f.write(ran.stdout + ran.stderr)
    made = os.path.join(work, "mods", "rando-seed")
    if ran.returncode or not os.path.isfile(os.path.join(made, "rando_stamp.txt")):
        undo_ini()
        if ini.get("rando_chests", "0") == "0":
            raise SystemExit("no seed was made: Chests is Off in the settings, and the shuffle starts from the chests")
        raise SystemExit("the seed was not made (the whole of what it said: %s):\n%s" % (os.path.join(work, "last_seed.txt"), (ran.stdout + ran.stderr)[-900:]))
    seed_dir = os.path.join(a.profile, *SEED_MOD[1].split("/"))
    if os.path.isdir(seed_dir):   # (the seed before it kept in the seed maker's folder, out of Longshot's list)
        previous = os.path.join(work, PREVIOUS)
        shutil.rmtree(previous, ignore_errors=True)
        os.rename(seed_dir, previous)
    shutil.move(made, seed_dir)
    # (the Water Temple's gate: the ring's hit zone made deep enough for the Hookshot's hit to count: ring_fix.py; the
    # vines of Lake Hylia's dead tree: the Hookshot's catch over them: vine_catch.py)
    for line in hook_fixes(romfs, seed_dir, a.rando):
        print(line)
    script_mod = os.path.join(mods_dir, "willow-woods")
    if not os.path.isdir(script_mod):
        raise SystemExit("the profile has no mods/willow-woods: give --mods <this repository> to copy the mods in")
    data = seed_to_mod.read_seed(seed_dir)
    write_seed_manifest(seed_dir, data["seed"])
    data["flags"] = seed_flags(ini, seed_dir)
    if ini.get("rando_open_door") == "2":   # (the Door of Time by the Song of Time: willow-woods/src/timedoor.ts)
        data["doorSong"] = True
    # (Skip cutscenes: the events to skip by map, from the game's event table: skip_table.py, src/skips.ts)
    if ini.get("rando_skip_cutscenes") == "1":
        data["skips"] = skip_table.table(skip_table.event_names(romfs, a.rando), skip_table.event_parents(romfs, a.rando),
                                         skip_table.gift_events(romfs, a.rando))[0]
    # (Boss shuffle: the flag its rooms' doors share, said by the seed maker alone; the Bosses' Go there puts it out)
    said = re.search(r"bosses' rooms led elsewhere \(the flag ([A-Za-z0-9_.]+)\)", ran.stdout)
    if said:
        data["bossFlag"] = said.group(1)
    # (the seed's data, settings, map pictures and patches: the seed mod's alone since 2026-12-10, so the Willow Woods
    # mod's folder stays as released, as Longshot's mod index asks)
    seed_to_mod.write_seed(seed_dir, data)
    write_qol(seed_dir, ini)
    seed_to_mod.triforce_patches(script_mod, "triforce" in data, seed_dir)
    print(give_seed_mod(script_mod, seed_dir, a.mods, take=False))
    # (the Checks page's map pictures, made from the player's own game once a profile: map_pictures.py, give_pictures;
    # after give_seed_mod, which keeps the pictures a profile of before had in the script mod)
    line = give_pictures(romfs, seed_dir, a.rando)
    if line:
        print(line)
    ageless_items = bool(re.search(r"\b(1)\b", ini.get("rando_ageless_items", "0"))) or ini.get("rando_ageless") == "2"
    tunics = ini.get("rando_ageless_tunics") == "1" and os.path.isfile(os.path.join(seed_dir, *TUNIC_ACTOR.split("/")))
    coloured = make_colours(romfs, work, mods_dir, a.rando, colours) if colours is not None else None
    list_mods(profile_path, mods_dir, ageless_items, ini.get("rando_fast_crawl") == "1", scarecrow_free(seed_dir),
              write_pots(os.path.join(mods_dir, "willow-woods-pots"), seed_dir), write_steps(os.path.join(mods_dir, "willow-woods-quests"), ini),
              tunics, coloured)
    print("seed %s is the profile's seed now (%d checks): %s" % (data["seed"], len(data["checks"]), data["stamp"]))
    print("start a new game in Longshot; a save of another seed does not fit this one")
    play(a)


if __name__ == "__main__":
    main()
