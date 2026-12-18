"""The whole-seed check: Python's seeds (export_seed.py) against the TypeScript makeSeed (pipeline/test/check.ts), in Node.

The cases are the harness's regression set (way2-port-harness/harness/regression.txt) and MORE below, each an options
file and a seed number. Each case's seed is made by the frozen seed maker as make() makes it: arrangement 0, and on
SeedRetry the next (--try 1..4, each a run of its own as make()'s goes are). The world (the map files' actors, the
stones' labels, the flags) is exported once. Everything exported holds the game's ids: it stays in --work (under
%TEMP%) and is deleted at the end unless --keep.

  python -I pipeline/tools/run_check.py --rando <frozen tools/rando> --romfs <romfs> --harness <harness folder>
                                        --work <%TEMP% folder> --node <node.exe> [--jobs 4] [--only a,b] [--keep]
                                        [--no-export: check the records already in --work]
                                        [--placement 65] [--cases cases.json]

--placement: PLACEMENT in the private copies (64; 65 for a seed maker that has it, e.g. the songs-off-loop branch), and
the tables the TypeScript reads (logic/src/needs.ts ruleTableFiles). --cases: these cases in place of the regression set,
MORE and the texts: a JSON list of {"name", "base": a regression case's name or an options file's path (read only),
"changes": {key: value}, "seed": N, "try": k (0)}.
"""
import argparse
import concurrent.futures
import glob
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RETRY = 75
TRIES = 4

# (a player's check rules, as a player writes them: CRLF, a comment, lower case, a curly apostrophe, "#2" in a name, a
#  hash for a name, an item that is not one, a check that is not there, a line that is not a rule)
MY_RULES = ("# my rules\r\n"
            "Death Mountain Trail | Gold Skulltula at -51 103 27 | add: Bomb Bag or Hammer    # by the entrance\r\n"
            "death mountain trail | gold skulltula at 3 187 -111 | only: adult and Hookshot\r\n"
            "Dodongo\u2019s Cavern | Chest (blue rupee), room 1 | add: child, Slingshot\r\n"
            "Bottom of the Well | Chest (red rupee), room 1 #2 | only: Zelda\u2019s Lullaby, adult or child, Boomerang\r\n"
            "Death Mountain Crater | Piece of Heart #2 | add: Hover Boots\r\n"
            "Kokiri Forest | #0123456789abcdef | add: Bow\r\n"
            "Kokiri Forest | Chest (blue rupee) | add: Moon Boots\r\n"
            "Nowhere Land | Chest | add: Bow\r\n"
            "this is not a rule\r\n")

# (name, the regression case its lines come from, the lines changed, seed[, the first arrangement tried: --try[, a
#  player's my_check_rules.txt]])
MORE = [
    ("standard-11-try1", "standard-11", {}, 11, 1),
    ("everything-11-try2", "everything-11", {}, 11, 2),
    # (a player's check rules naming a tied check, Kakariko's two adult "Chest (purple rupee)" at one place: make()'s
    #  second go, NAMES_TIED)
    ("standard-11-tied", "standard-11", {}, 11, 0, "Kakariko Village | Chest (purple rupee) #1 | add: Hookshot\n"),
    ("everything-12-tied", "everything-11", {}, 12, 0,
     "# mine\nKakariko Village | Chest (purple rupee) #2 | only: adult, Longshot\nKokiri Forest | Chest (blue rupee) | add: Slingshot\n"),
    ("standard-301", "standard-11", {}, 301),
    ("standard-302", "standard-11", {}, 302),
    ("everything-301", "everything-11", {}, 301),
    ("everything-302", "everything-11", {}, 302),
    ("beginner-301", "beginner-11", {}, 301),
    ("pots-keys-anywhere-306", "pots-keys-anywhere-22", {}, 306),
    ("forest-shut-501", "standard-11", {"rando_open_forest": 0, "rando_open_deku": 0}, 501),
    ("everything-forest-shut-502", "everything-11", {"rando_open_forest": 0, "rando_open_deku": 0}, 502),
    ("bosses-entrances-mixed-503", "bosses-entrances-mixed-22", {}, 503),
    # (the cold check of d3f828f: Entrances: Adult with Mixed asked, unused (a.entrance_mix only with entrances 3); the
    #  arrangement loop's last arrangement entered directly; a seed number past 2^53; a player's check rules saved
    #  with a BOM, which Python keeps in the first line's area and so loses the line; a player's own check rules)
    ("entrances-adult-mix-asked-11", "entrances-adult-11", {"rando_entrances_mix": 1}, 11),
    ("nologic-bosses-adult-mix-asked-11", "no-logic-11", {"rando_boss_shuffle": 1, "rando_entrances": 1, "rando_entrances_mix": 1}, 11),
    ("standard-11-try4", "standard-11", {}, 11, 4),
    ("standard-past-2-53", "standard-11", {}, 9007199254740993),
    ("standard-11-rules-bom", "standard-11", {}, 11, 0,
     "\ufeffKokiri Forest | Chest (green rupee) | add: Slingshot\r\nDeath Mountain Crater | Piece of Heart #2 | add: Hover Boots\r\n"),
    ("standard-702-my-rules", "standard-11", {}, 702, 0, MY_RULES),
    ("everything-715-my-rules", "everything-11", {}, 715, 0, MY_RULES),
]

# (whole options files, as they are: name -> (the text, seed, the first arrangement))
TEXTS = {
    # the owner's test copy: its seed maker's options file and the items test's
    "owner-profile": (('rando_chests=3\n'
     'rando_skulltulas=3\n'
     'rando_quests=1\n'
     'rando_songs=2\n'
     'rando_heart_pieces=1\n'
     'rando_shops=3\n'
     'rando_scrubs=2\n'
     'rando_dungeon_rewards=2\n'
     'rando_keys=2\n'
     'rando_major=1\n'
     'rando_open_deku=1\n'
     'rando_open_forest=1\n'
     'rando_skip_intro=1\n'
     'rando_frogs=1\n'
     'rando_light_arrows=1\n'
     'rando_start_rupees=1\n'
     'rando_progressive=1\n'
     'rando_skip_cutscenes=1\n'
     'rando_shop_shelves=1\n'
     'rando_sword_shield=1\n'
     'rando_open_door=1\n'
     'rando_ammo_pickups=2\n'
     'rando_rupee_fill=1\n'
     'rando_skulltulas_day=1\n'
     'rando_ganon_bridge=1\n'
     'rando_hints=1\n'
     'rando_ageless=1\n'
     'rando_letter=2\n'
     'rando_magic=1\n'
     'rando_ageless_items=0\n'
     'rando_chest_size=1\n'
     'rando_bridge_medallions=0\n'
     'rando_master_sword=1\n'
     'rando_infinite_ammo=1\n'
     'rando_epona_song=1\n'
     'rando_castle_guards=1\n'
     'rando_free_scarecrow=1\n'
     'rando_ocarinas=0\n'
     'rando_ageless_tunics=0\n'
     'rando_any_fish=1\n'
     'rando_skull_kid_fast=1\n'
     'rando_skip_tower=0\n'
     'rando_fairy_prices=0\n'
     'rando_archery_wins=1\n'
     'rando_fast_push=1\n'
     'rando_soil_bottle=1\n'
     'rando_gerudo_guards=1\n'
     'rando_house_hints=1\n'
     'rando_maps=2\n'
     'rando_boss_keys=1\n'
     'rando_fast_crawl=1\n'
     'rando_pots=1\n'
     'rando_keyrings=1\n'
     'rando_entrances=3\n'
     'rando_entrances_mix=1\n'
     'rando_boss_shuffle=1\n'
     'rando_jabu_adult=0\n'
     'rando_no_logic=0\n'
     'rando_gerudo_card=0\n'
     'rando_low_health=0\n'
     'rando_triforce_hunt=0\n'
     'rando_triforce_need=0\n'
     'rando_adult_doors=1\n'
     'rando_start_items=MW,DS\n'
     'rando_seed=1200901882\n'
     'rando_on=1\n'), 1200901882, 0),
    "owner-items-test": (('rando_chests=3\n'
     'rando_skulltulas=3\n'
     'rando_quests=1\n'
     'rando_songs=3\n'
     'rando_heart_pieces=1\n'
     'rando_shops=3\n'
     'rando_scrubs=1\n'
     'rando_dungeon_rewards=0\n'
     'rando_keys=2\n'
     'rando_major=1\n'
     'rando_open_deku=1\n'
     'rando_open_forest=1\n'
     'rando_skip_intro=1\n'
     'rando_frogs=1\n'
     'rando_light_arrows=1\n'
     'rando_start_rupees=1\n'
     'rando_progressive=1\n'
     'rando_skip_cutscenes=1\n'
     'rando_shop_shelves=1\n'
     'rando_sword_shield=1\n'
     'rando_open_door=2\n'
     'rando_ammo_pickups=1\n'
     'rando_rupee_fill=1\n'
     'rando_skulltulas_day=1\n'
     'rando_ganon_bridge=0\n'
     'rando_hints=1\n'
     'rando_ageless=1\n'
     'rando_letter=1\n'
     'rando_magic=1\n'
     'rando_ageless_items=0\n'
     'rando_chest_size=1\n'
     'rando_bridge_medallions=0\n'
     'rando_master_sword=1\n'
     'rando_infinite_ammo=0\n'
     'rando_epona_song=1\n'
     'rando_castle_guards=1\n'
     'rando_free_scarecrow=1\n'
     'rando_ocarinas=1\n'
     'rando_ageless_tunics=0\n'
     'rando_any_fish=1\n'
     'rando_skull_kid_fast=1\n'
     'rando_skip_tower=0\n'
     'rando_fairy_prices=2\n'
     'rando_archery_wins=1\n'
     'rando_fast_push=1\n'
     'rando_soil_bottle=1\n'
     'rando_gerudo_guards=0\n'
     'rando_house_hints=1\n'
     'rando_maps=2\n'
     'rando_boss_keys=1\n'
     'rando_fast_crawl=1\n'
     'rando_pots=1\n'
     'rando_keyrings=1\n'
     'rando_entrances=3\n'
     'rando_entrances_mix=1\n'
     'rando_boss_shuffle=1\n'
     'rando_jabu_adult=0\n'
     'rando_no_logic=0\n'
     'rando_gerudo_card=1\n'
     'rando_low_health=0\n'
     'rando_triforce_hunt=5\n'
     'rando_triforce_need=0\n'
     'rando_adult_doors=0\n'
     'rando_start_items=\n'
     'rando_seed=1305684517\n'
     'rando_on=1\n'), 1305684517, 0),
}


def oddities(lines):
    """an options file of a case's lines with the format's oddities: a BOM, CRLF, blank lines, spaces and tabs around
    "=", a duplicate key (the last wins), unknown keys, [section] and # lines, +2, 1_0, 03, 0x1, yes, start items with
    spaces and empty codes"""
    keep = [l for l in lines if not l.startswith(("rando_skulltulas=", "rando_scrubs=", "rando_hints=", "rando_maps=", "rando_start_items="))]
    return ("\ufeff[randomizer]\r\n# made by hand\r\n\r\n" + "\r\n".join(keep) +
            "\r\nrando_skulltulas = 1\r\n\trando_skulltulas\t=\t+2 \r\nrando_scrubs=1_0\r\nrando_hints=03\r\nrando_maps=0x1\r\n"
            "rando_pots=yes\r\nrando_unknown=1\r\nrando_start_items= KS , ds,,\r\n\r\n")


def text_cases(cases):
    """(name, the options file's text, seed, first arrangement) of TEXTS and the made-up ones of the regression cases"""
    std = cases["standard-11"][0]
    out = [(name, text, seed, first) for name, (text, seed, first) in TEXTS.items()]
    out.append(("format-oddities", oddities(std), 11, 0))
    # (a BOM before the first line's key: Python's start_option reads the file as plain utf-8, and finds no start items)
    out.append(("bom-start-items", "\ufeffrando_start_items=KS,SL\n" + "\n".join(std) + "\n", 11, 0))
    # (a BOM inside the file: the line is not read; digits of other scripts: int() takes them)
    out.append(("bom-inside-digits", "\n".join(l for l in std if not l.startswith(("rando_pots=", "rando_scrubs=", "rando_shops="))) +
                "\n\ufeffrando_pots=1\nrando_scrubs=\uff11\nrando_shops=\u0663\n", 11, 0))
    return out


def lines_with(lines, changes):
    out = [l for l in lines if l.split("=", 1)[0].strip() not in changes]
    return out + ["%s=%s" % kv for kv in changes.items()]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--harness", required=True)
    p.add_argument("--work", required=True)
    p.add_argument("--node", default="node")
    p.add_argument("--jobs", type=int, default=4)
    p.add_argument("--only", default="")
    p.add_argument("--keep", action="store_true")
    p.add_argument("--no-export", action="store_true")
    p.add_argument("--placement", type=int, default=64)
    p.add_argument("--cases", default="")
    a = p.parse_args()
    sys.path.insert(0, a.harness)
    from common import load_cases   # (the harness's reader of regression.txt)
    cases = load_cases(os.path.join(a.harness, "regression.txt"))
    os.makedirs(a.work, exist_ok=True)
    jobs = []
    for name, (lines, _) in cases.items():
        seed = int(next(l.split("=", 1)[1] for l in lines if l.startswith("rando_seed=")))
        jobs.append((name, "\n".join(lines) + "\n", seed, 0, None))
    for name, case, changes, seed, *more in MORE:
        jobs.append((name, "\n".join(lines_with(cases[case][0], dict(changes, rando_seed=seed))) + "\n", seed, more[0] if more else 0,
                     more[1] if len(more) > 1 else None))
    for name, text, seed, first in text_cases(cases):
        jobs.append((name, text, seed, first, None))
    if a.cases:   # (the cases given, alone)
        with open(a.cases, encoding="utf-8") as f:
            given = json.load(f)
        jobs = []
        for c in given:
            if c["base"] in cases:
                base = cases[c["base"]][0]
            else:
                with open(c["base"], encoding="utf-8") as f:
                    base = [l for l in f.read().splitlines() if l.strip()]
            jobs.append((c["name"], "\n".join(lines_with(base, dict(c.get("changes", {}), rando_seed=c["seed"]))) + "\n", c["seed"],
                         c.get("try", 0), None))
    only = set(filter(None, a.only.split(",")))
    jobs = [j for j in jobs if not only or j[0] in only]
    world, consts = os.path.join(a.work, "world.json"), os.path.join(a.work, "consts.json")
    exporter = os.path.join(HERE, "export_seed.py")

    def one(job):
        name, text, seed, first, mine = job
        my_rules = None
        if mine:
            my_rules = os.path.join(a.work, name + ".my_check_rules.txt")
            with open(my_rules, "w", encoding="utf-8", newline="") as f:
                f.write(mine)
        ini = os.path.join(a.work, name + ".ini")
        with open(ini, "w", encoding="utf-8", newline="") as f:   # (as it is: a BOM, CRLF)
            f.write(text)
        tries = []
        for k in range(first, TRIES + 1):
            out = os.path.join(a.work, "%s.try%d.json" % (name, k))
            r = subprocess.run([sys.executable, "-I", exporter, "--rando", a.rando, "--romfs", a.romfs, "--ini", ini,
                                "--seed", str(seed), "--try", str(k), "--out", out, "--placement", str(a.placement)] + (["--my-rules", my_rules] if my_rules else []), capture_output=True, text=True,
                               encoding="utf-8", errors="replace")
            if not os.path.isfile(out):
                return name, "export failed: " + (r.stderr.strip().splitlines() or ["?"])[-1]
            with open(out, encoding="utf-8") as f:
                tries.append(json.load(f))
            os.remove(out)
            if r.returncode != RETRY:
                break
        rec = {"name": name, "options": text, "seed": seed, "seedText": str(seed), "firstTry": first, "tries": tries, "placement": a.placement}
        if mine:
            rec["myRules"] = mine
        with open(os.path.join(a.work, name + ".json"), "w", encoding="utf-8") as f:
            json.dump(rec, f, separators=(",", ":"))
        last = tries[-1]
        return name, "%d tries: %s" % (len(tries), last.get("retry") or last.get("stop") or "%d given" % len(last["decisions"]["gives"]))

    try:
        if not a.no_export:
            r = subprocess.run([sys.executable, "-I", exporter, "--rando", a.rando, "--romfs", a.romfs, "--world", world,
                                "--consts", consts, "--placement", str(a.placement)], capture_output=True, text=True, encoding="utf-8", errors="replace")
            print((r.stdout + r.stderr).strip().splitlines()[-1], flush=True)
            with concurrent.futures.ThreadPoolExecutor(a.jobs) as ex:
                for name, said in ex.map(one, jobs):
                    print("%s: %s" % (name, said), flush=True)
        recs = [os.path.join(a.work, j[0] + ".json") for j in jobs if os.path.isfile(os.path.join(a.work, j[0] + ".json"))]
        r = subprocess.run([a.node, "--experimental-transform-types", "--no-warnings", os.path.join(ROOT, "test", "node.ts"), consts,
                            a.rando, world] + recs)
        return r.returncode
    finally:
        if not a.keep:
            for d in glob.glob(os.path.join(a.work, "*.json")) + glob.glob(os.path.join(a.work, "*.ini")) + glob.glob(os.path.join(a.work, "*.txt")):
                os.remove(d)


if __name__ == "__main__":
    sys.exit(main())
