"""The rando-test skill's readers (.claude/skills/rando-test/scripts) on a Longshot profile: the game's event flows,
logic, actors' places, texts and saves, read from the files the seed maker keeps in the profile.

  py -I longshot-mod/tools/ls_read.py [--profile <a Longshot profile>] <reader> <the reader's own arguments>

  <reader>: flow, logic, actors, text, savedata (each one's --help says its arguments)
  --profile: default the test copy's, F:\\Games\\longshot-ww-test\\profile; "scenario" is the scenario runner's copy

What changes from Willow Woods: the game's files are <profile>\\willow-woods-seed-maker\\romfs (Longshot's own copy of the
game's files, trimmed by the seed maker: Event, Logic, Banc, AI, Mals, Pack, RSDB and the rest it reads are kept); a
reader's --modded reads the seed's own files first, <profile>\\mods\\willow-woods-seed\\romfs (the seed mod's typed
patches, the Triforce Hunt's flow and the RSDB edits, are not files: a modded read does not show them). A save is a
progress.sav path, "live" (the newest slot of <profile>\\saves\\save) or "live#slot_03".

Nothing is written but savedata's name list (in WORK, as in the skill). What these read is the game's: it stays on this PC.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CHECKOUT = os.path.dirname(os.path.dirname(HERE))
SCRIPTS = os.path.join(CHECKOUT, ".claude", "skills", "rando-test", "scripts")
PROFILE = r"F:\Games\longshot-ww-test\profile"
SCENARIO = r"F:\Games\longshot-ww-test\scenario-profile"
READERS = ("flow", "logic", "actors", "text", "savedata")
SEED_MOD = "willow-woods-seed"


def newest_save(base, slot=""):
    """the newest progress.sav under base (its slot alone when given), or None"""
    found = []
    for root, _dirs, names in os.walk(base):
        if "progress.sav" in names and (not slot or os.path.basename(root) == slot):
            p = os.path.join(root, "progress.sav")
            found.append((os.path.getmtime(p), p))
    return max(found)[1] if found else None


def point(romfs, profile):
    """the readers' romfs module pointed at a Longshot profile"""
    game = os.path.join(profile, "willow-woods-seed-maker")
    romfs.GAME = game
    romfs.ROMFS = os.path.join(game, "romfs")
    romfs.SEED = os.path.join(profile, "mods", SEED_MOD, "romfs")
    plain = romfs.path_of.__wrapped__ if hasattr(romfs.path_of, "__wrapped__") else romfs.path_of

    def path_of(rel, modded=False):
        if modded:
            p = os.path.join(romfs.SEED, *rel.split("/"))
            if os.path.isfile(p):
                return p
        return os.path.join(romfs.ROMFS, *rel.split("/"))
    path_of.__wrapped__ = plain
    romfs.path_of = path_of
    return game


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    profile = PROFILE
    if argv[:1] == ["--profile"] and len(argv) > 1:
        profile = SCENARIO if argv[1] == "scenario" else argv[1]
        argv = argv[2:]
    if not argv or argv[0] not in READERS:
        raise SystemExit(__doc__)
    reader = argv.pop(0)
    files = profile   # (the game's files: the profile's own, else the test copy's: the scenario runner's copy has none)
    if not os.path.isdir(os.path.join(files, "willow-woods-seed-maker", "romfs")):
        files = PROFILE
    if not os.path.isdir(os.path.join(files, "willow-woods-seed-maker", "romfs")):
        raise SystemExit("%s has no willow-woods-seed-maker\\romfs: make a seed in it first (the seed builder)" % profile)
    sys.path.insert(0, SCRIPTS)
    import romfs
    point(romfs, files)
    romfs.SEED = os.path.join(profile, "mods", SEED_MOD, "romfs")
    mod = __import__(reader)
    if reader == "savedata":
        plain = mod.save_path

        def save_path(spec):
            name, _, slot = spec.partition("#")
            if name == "live":
                p = newest_save(os.path.join(profile, "saves", "save"), slot)
                if not p:
                    raise SystemExit("no save in %s" % os.path.join(profile, "saves", "save"))
                return p
            return plain(spec)
        mod.save_path = save_path
    sys.argv = [reader + ".py"] + argv
    mod.main()


if __name__ == "__main__":
    main()
