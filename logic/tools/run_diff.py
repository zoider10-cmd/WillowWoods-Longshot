"""Make a set of seeds' sweeps with the Python seed maker (export_sweep.py), each in a private folder under --work, and
check the TypeScript sweep against each (test/diff.ts, in Node). With --rules: the rule making instead, at placement 64
(export_rules.py and test/rules_diff.ts), on these seeds and RULES_MORE's. The dumps hold the game's ids and item names: they
are deleted at the end unless --keep.

  python -I logic/tools/run_diff.py --rando <frozen tools/rando> --romfs <romfs> --base <hookshot_options.ini>
                                    --work <%TEMP% folder> --node <node.exe> [--only name,...] [--keep] [--rules]

The base options file is the test profile's seed maker's. Each variant changes some of its lines: three presets after
the seed builder's (longshot-mod/tools/seed_builder.py PRESETS, in the options file's own keys) and single modes.
"""
import argparse
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

OFF = {"rando_skulltulas": 0, "rando_scrubs": 0, "rando_shops": 0, "rando_shop_shelves": 0, "rando_light_arrows": 0,
       "rando_sword_shield": 0, "rando_keys": 0, "rando_keyrings": 0, "rando_pots": 0, "rando_entrances": 0,
       "rando_entrances_mix": 0, "rando_boss_shuffle": 0, "rando_master_sword": 0, "rando_dungeon_rewards": 0,
       "rando_ageless": 0, "rando_ageless_items": 0, "rando_magic": 0, "rando_letter": 0, "rando_boss_keys": 0,
       "rando_ocarinas": 0, "rando_fairy_prices": 0}
BEGINNER = dict(OFF, rando_chests=3, rando_heart_pieces=1, rando_quests=1, rando_songs=1, rando_open_deku=1,
                rando_open_forest=1, rando_open_door=1, rando_progressive=1, rando_maps=2)
STANDARD = dict(BEGINNER, rando_skulltulas=3, rando_scrubs=1, rando_shops=1, rando_shop_shelves=1, rando_light_arrows=1,
                rando_sword_shield=1, rando_songs=2, rando_keys=2, rando_keyrings=1)
EVERYTHING = dict(STANDARD, rando_pots=1, rando_ocarinas=1, rando_magic=1, rando_boss_keys=1, rando_maps=1,
                  rando_dungeon_rewards=1, rando_ageless=1, rando_ageless_items=1, rando_open_door=0, rando_fairy_prices=2)

# (name, the lines changed, the seed numbers)
VARIANTS = [
    ("beginner", BEGINNER, (101, 102, 103)),
    ("standard", STANDARD, (201, 202, 203)),
    ("everything", EVERYTHING, (301, 302, 303)),
    ("test-profile", {}, (11, 401, 402)),                       # (entrances mixed, boss shuffle, pots, master sword...)
    ("keys-own", dict(STANDARD, rando_keys=1, rando_keyrings=0), (501,)),
    ("forest-shut", dict(STANDARD, rando_open_forest=0, rando_open_deku=0), (502,)),
    ("dungeon-doors", dict(STANDARD, rando_entrances=1), (503,)),
    ("chests-dungeons", dict(STANDARD, rando_chests=2), (504,)),
    ("not-progressive", dict(STANDARD, rando_progressive=0), (505,)),
    ("triforce", dict(STANDARD, rando_triforce_hunt=5, rando_triforce_need=20), (506,)),
    ("songs-at-lessons-hook", dict(BEGINNER, rando_dampe_hookshot=1, rando_letter=2, rando_gerudo_card=1), (507,)),
    ("door-shut-sword", dict(STANDARD, rando_open_door=0, rando_master_sword=0, rando_magic=1), (508,)),
]

# (--rules: five more at placement 64, Chests: Dungeons; Major always on is every seed's at 64, MAJOR_ALWAYS_FROM)
RULES_MORE = [
    ("p64-chests-dungeons-standard", dict(STANDARD, rando_chests=2), (601, 602)),
    ("p64-chests-dungeons-everything", dict(EVERYTHING, rando_chests=2), (603, 604)),
    ("p64-chests-dungeons-beginner", dict(BEGINNER, rando_chests=2), (605,)),
    # (and the letter shuffled, which no preset has: letter_need, stick_need's letter ways)
    ("p64-letter", dict(STANDARD, rando_letter=1, rando_ocarinas=1, rando_master_sword=1), (606,)),
    ("p64-letter-forest-shut", dict(EVERYTHING, rando_letter=1, rando_open_forest=0, rando_open_deku=0), (607,)),
    # (the pots' area table made without the Din's Fire skip, as Python's 14432 makes it: Pots on, Quest rewards off,
    #  the forest shut, Kakariko's gate not Open, the Door of Time by the song; the cold check's 713 and 714)
    ("p64-pots-door-song", dict(STANDARD, rando_pots=1, rando_quests=0, rando_open_forest=0, rando_open_deku=0,
                                rando_letter=0, rando_open_door=2), (713, 714)),
    # (No logic: Python gives place() no rules)
    ("p64-no-logic", dict(STANDARD, rando_no_logic=1), (715,)),
    # (Boss Keys Anywhere with logic and dungeons behind other doors: main rebinds `waits` to boss_key_story's (14850),
    #  which behind_door reads late, so the Tracker's skull_asks/heart_asks see each boss's check and ending too; with
    #  doors mixed across ages a temple can be in child_done, whose rule behind_door adds; the cold check's 808, 811-813)
    ("p64-doors-boss-keys", dict(EVERYTHING, rando_entrances=1, rando_boss_keys=1, rando_keys=1, rando_keyrings=0,
                                 rando_heart_pieces=0, rando_boss_shuffle=1), (716, 717)),
    ("p64-mixed-boss-keys", dict(EVERYTHING, rando_entrances=3, rando_entrances_mix=1, rando_boss_keys=1,
                                 rando_heart_pieces=0, rando_boss_shuffle=1), (718, 719, 720, 721)),
]


def ini_with(base_text, changes):
    lines, done = [], set()
    for line in base_text.splitlines():
        key = line.partition("=")[0].strip()
        if key in changes:
            lines.append("%s=%s" % (key, changes[key]))
            done.add(key)
        else:
            lines.append(line)
    lines += ["%s=%s" % (k, v) for k, v in changes.items() if k not in done]
    return "\n".join(lines) + "\n"


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--base", required=True)
    p.add_argument("--work", required=True)
    p.add_argument("--node", default="node")
    p.add_argument("--only", default="")
    p.add_argument("--keep", action="store_true")
    p.add_argument("--rules", action="store_true")
    a = p.parse_args()
    only = set(filter(None, a.only.split(",")))
    with open(a.base, encoding="utf-8-sig") as f:
        base = f.read()
    os.makedirs(a.work, exist_ok=True)
    dumps, refused = [], []
    try:
        consts = os.path.join(a.work, "consts.json")
        for name, changes, seeds in VARIANTS + (RULES_MORE if a.rules else []):
            if only and name not in only:
                continue
            ini = os.path.join(a.work, name + ".ini")
            with open(ini, "w", encoding="utf-8", newline="\n") as f:
                f.write(ini_with(base, changes))
            for seed in seeds:
                out = os.path.join(a.work, "%s-%d.json" % (name, seed))
                tool = "export_rules.py" if a.rules else "export_sweep.py"
                more = ["--consts", consts] if a.rules and not os.path.isfile(consts) else []
                r = subprocess.run([sys.executable, "-I", os.path.join(HERE, tool), "--rando", a.rando,
                                    "--romfs", a.romfs, "--ini", ini, "--seed", str(seed), "--out", out, "--label", name] + more,
                                   capture_output=True, text=True, encoding="utf-8", errors="replace")
                last = [ln for ln in (r.stdout + r.stderr).splitlines() if ln.strip()]
                print("%s %d: %s" % (name, seed, last[-1] if last else "(nothing said)"), flush=True)
                if r.returncode == 0 and os.path.isfile(out):
                    dumps.append(out)
                else:
                    refused.append("%s %d" % (name, seed))
        if dumps:
            if a.rules:
                r = subprocess.run([a.node, os.path.join(ROOT, "test", "rules_diff.ts"), consts, a.rando] + dumps)
            else:
                r = subprocess.run([a.node, os.path.join(ROOT, "test", "diff.ts")] + dumps)
            code = r.returncode
        else:
            code = 1
        if refused:
            print("not made by the seed maker (no dump): " + ", ".join(refused))
        return code
    finally:
        if not a.keep:
            for d in dumps + ([consts] if os.path.isfile(consts) else []):
                os.remove(d)


if __name__ == "__main__":
    sys.exit(main())
