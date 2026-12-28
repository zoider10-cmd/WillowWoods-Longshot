"""Step 6 and stage E against Python: every file the mod's fixes serve (data/fixes.json: each patched or new file's
length and FNV-1a 32 as served, plain) and every typed rows patch (data/fixes_typed.json) compared with what the frozen
Python seed maker writes for the cut's settings (mod/src/fixed.ts, OWNER then CUT_OFF) in a plain run.

    python -I mod/tools/diff_fixes.py --rando <tools/rando frozen at Hookshot ef7532a2: a private copy, PLACEMENT 64>
        --romfs <the game's romfs> --work <a scratch folder on F:, never C:> [--seeds 31,7] [--keep]

Per seed: a game folder under --work with the cut's hookshot_options.ini, `rando_seed.py <romfs> --game <it>`, then each
served file of the mod against <game>/mods/rando-seed/romfs (decompressed), and each typed rows table (the ops applied
to the game's table as Longshot's docs say, tools/qol_fixes.py apply_rows) against Python's table row by row, and each typed map op against Python's map file of the seed (by hash), the rows
Python adds for settings the cut has no file of (ROWS_PYTHON_ALONE) set aside and named. A file Python writes otherwise
than the mod for a known reason (KNOWN_APART: a gift's item in a flow, the mod gives gifts by rules; RaceWon; Skip
cutscenes) is counted and named apart; any other difference makes the exit 1. Each seed also checks itself: the
bowling row's ops without GetPouchContent must be caught.
Everything made is made from the game: it stays under --work and is deleted unless --keep.
"""
import argparse
import json
import os
import re
import shutil
import struct
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MOD = os.path.dirname(HERE)
# rows Python writes into the event tables every seed for files of its game side (gerudo_card_flow: the host's
# oot_gerudo_card asks for it): the mod makes no such event
ROWS_PYTHON_ALONE = {"WillowGerudoCard"}
# files Python writes otherwise than the mod for a reason of the seed or of a fix the mod makes elsewhere (checked by the
# stage E cold check, verified-way2-qol.md section 3): listed and set aside, the run's verdict on the rest
KNOWN_APART = {
    "Event/EventFlow/AllSage.bfevfl.zs": "the Prelude's scene and the first pull put the last Sages' quest back no more (bug 975, quest_steps.py)",
    "Event/EventFlow/Dm_Goron_0030.bfevfl.zs": "the seed's gift items; Skip cutscenes' quiet_scene",
    "Event/EventFlow/Dm_SY_Ocarina_EponaSong.bfevfl.zs": "no Epona in Ingo's paid ride or race (bug 798, qol_fixes.epona_song)",
    "Event/EventFlow/Get_StoneOfFire.bfevfl.zs": "Skip cutscenes' nested timelines (rules.skips, not made)",
    "Event/EventFlow/Get_StoneOfWater.bfevfl.zs": "a late letter puts no quest back (bug 820, quest_steps.py); Skip cutscenes' nested timelines (rules.skips, not made)",
    "Event/EventFlow/MiniGame_BombchuBowling.bfevfl.zs": "the seed's gift items",
    "Event/EventFlow/MiniGame_Fishing.bfevfl.zs": "the seed's gift items",
    "Event/EventFlow/MiniGame_HitTarget.bfevfl.zs": "the seed's gift items",
    "Event/EventFlow/Minigame_CatchCucco.bfevfl.zs": "the seed's gift items",
    "Event/EventFlow/Minigame_HorsebackArchery.bfevfl.zs": "the seed's gift items",
    "Event/EventFlow/Npc_Goron_006_Child.bfevfl.zs": "the seed's gift items",
    "Event/EventFlow/Npc_Hylia_020_Shop_Child.bfevfl.zs": "the seed's gift items",
    "Event/EventFlow/Npc_SkullKid_Child_02.bfevfl.zs": "the seed's gift items",
    "Event/EventFlow/SageOfFire.bfevfl.zs": "the seed's gift items",
    "Event/EventFlow/TriForcePoint.bfevfl.zs": "the seed's gift items",
    "Logic/UnderTheGrave_Prefab_0a7f.logic.module.ainb": "Dampe's race prize (RaceWon: the mod's own flag)",
    "Logic/UnderTheGrave_Prefab_6971.logic.module.ainb": "Dampe's race prize (RaceWon: the mod's own flag)",
}


def fnv(b):
    h = 0x811c9dc5
    for c in b:
        h = ((h ^ c) * 0x01000193) & 0xFFFFFFFF
    return h


GORON = "Event/EventFlow/Npc_Goron_DaruniaJr_Adult.bfevfl.zs"


def goron_apart(R, base, ours, theirs):
    """the rolling Goron's flow as the mod serves it (`ours`) against Python's (`theirs`), `base` the game's: None when they
    play the same from every entry point but his balloon's (make_fixes.py LATE_NEAR), which is the game's own with us and
    leads to the gift in Python's; else what differs"""
    import typed_flows as T
    from make_fixes import LATE_NEAR
    base, ours, theirs = (T.model(T.read(R.evfl_module(), x)) for x in (base, ours, theirs))
    near = [m["entries"].pop(LATE_NEAR, None) for m in (base, ours, theirs)]
    if None in near:
        return "his balloon: %s in the game, %s here, %s in Python's" % tuple(near)
    alone = [dict(m, entries={LATE_NEAR: first}) for m, first in zip((base, ours, theirs), near)]   # (every step from it)
    same, why = T.equivalent(alone[1], alone[0])
    if not same:
        return "his balloon is not the game's: " + why
    if T.equivalent(alone[2], alone[0])[0]:
        return "his balloon is the game's in Python's too: LATE_NEAR asks for nothing"
    same, why = T.equivalent(ours, theirs)
    return None if same else why


def value_is(node, want):
    """a byml_parse leaf against a typed op's JSON value"""
    if node[0] == "string":
        return node[1] == want
    fmt = {0xD0: "<I", 0xD1: "<i", 0xD2: "<f", 0xD3: "<I", 0xD4: "<q", 0xD5: "<Q", 0xD6: "<d"}.get(node[0])
    if fmt is None:
        return False
    got = struct.unpack(fmt, node[1])[0]
    if node[0] == 0xD0:
        return (got != 0) == bool(want)
    return abs(got - want) <= 1e-3 * max(1.0, abs(want)) if node[0] == 0xD2 else got == want


def cut_ini(seed):
    text = open(os.path.join(MOD, "src", "fixed.ts"), encoding="utf-8").read()
    owner = text[text.index("export const OWNER"):text.index("};", text.index("export const OWNER"))]
    cut = text[text.index("export const CUT_OFF"):text.index("};", text.index("export const CUT_OFF"))]
    s = dict(re.findall(r"(rando_\w+): (-?\d+|\"[^\"]*\")", owner))
    s.update(dict(re.findall(r"(rando_\w+): \[(-?\d+),", cut)))
    s["rando_seed"] = str(seed)
    return "".join("%s=%s\n" % (k, v.strip('"')) for k, v in s.items())


def rows_against(R, Q, read, romfs, out, rel, ops, aside):
    """a typed rows patch applied to the game's table (Longshot's rules, qol_fixes.apply_rows) against Python's table:
    every row either has, field by field; the rows Python alone has (`aside`, and their names in Python's lists) set
    aside; to Python's rows of make_fixes.py LATE_ROWS the names the mod alone adds are added, and no more. ([what
    differs], {the rows set aside})"""
    from make_fixes import LATE_ROWS
    want = Q.rows_of(R, read(os.path.join(out, *rel.split("/"))))
    got = {r[1]["__RowId"][1]: r for r in Q.apply_rows(R, read(os.path.join(romfs, *rel.split("/"))), ops)}
    gone = {k for k in want if k not in got and k in aside}
    for k in gone:
        del want[k]

    def strip(v):   # (a set-aside row's name in a list of Python's, as Dm_SY_Ocarina's ChildEventList names WillowEponaOwn)
        if v[0] == "array":
            return ("array", [strip(x) for x in v[1] if not (x[0] == "string" and x[1] in gone)])
        if v[0] == "dict":
            return ("dict", {k: strip(x) for k, x in v[1].items()})
        return v
    for k in set(LATE_ROWS) & set(want):
        names = {x[1] for x in want[k][1]["SubFlowList"][1]} | set(LATE_ROWS[k])
        want[k] = ("dict", dict(want[k][1], SubFlowList=("array", [("string", n) for n in sorted(names, key=str.lower)])))
    wrong = []
    if set(got) - set(want):
        wrong.append("rows Python has not: %s" % ", ".join(sorted(set(got) - set(want))))
    if set(want) - set(got):
        wrong.append("rows the mod has not: %s" % ", ".join(sorted(set(want) - set(got))))
    wrong += ["row %s" % k for k in sorted(set(want) & set(got)) if Q.unordered(strip(want[k])) != Q.unordered(got[k])]
    return wrong, gone


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--work", required=True)
    p.add_argument("--seeds", default="31,7")
    p.add_argument("--keep", action="store_true")
    a = p.parse_args()
    sys.path.insert(0, a.rando)
    sys.path.insert(0, HERE)
    import rando_seed as R
    import qol_fixes as Q
    import zstandard as zs
    made = json.load(open(os.path.join(MOD, "data", "fixes.json"), encoding="utf-8"))
    typed = json.load(open(os.path.join(MOD, "data", "fixes_typed.json"), encoding="utf-8"))
    if not made or typed is None:
        sys.exit("no data/fixes.json or fixes_typed.json: run tools/make_fixes.py first")
    dicts = R.dictionaries(a.romfs, zs)
    read = lambda path: R.unpack(open(path, "rb").read(), zs, dicts)
    os.makedirs(a.work, exist_ok=True)
    bad = 0
    for seed in [int(x) for x in a.seeds.split(",") if x]:
        game = os.path.join(a.work, "game-%d" % seed)
        shutil.rmtree(game, ignore_errors=True)
        os.makedirs(game)
        with open(os.path.join(game, "hookshot_options.ini"), "w", encoding="utf-8", newline="\n") as f:
            f.write(cut_ini(seed))
        r = subprocess.run([sys.executable, "-I", "-B", os.path.join(a.rando, "rando_seed.py"), a.romfs, "--game", game],
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
        with open(os.path.join(game, "py.log"), "w", encoding="utf-8") as f:
            f.write(r.stdout + r.stderr)
        if r.returncode != 0:
            sys.exit("seed %d: Python's run failed (%s)" % (seed, os.path.join(game, "py.log")))
        out = os.path.join(game, "mods", "rando-seed", "romfs")
        same, differ, missing = [], [], []
        for path, (length, h) in sorted(made["assets"].items()):
            py = os.path.join(out, *path.split("/"))
            if not os.path.exists(py):
                missing.append(path)
                continue
            data = read(py)
            if path == GORON:
                import lspatch
                base = read(os.path.join(a.romfs, *path.split("/")))
                ours = lspatch.apply(base, open(os.path.join(MOD, "romfs", *(path + ".lspatch").split("/")), "rb").read())
                why = "the patch does not make the file listed" if (len(ours), fnv(ours)) != (length, h) else goron_apart(R, base, ours, data)
                (differ if why else same).append("%s (%s)" % (path, why) if why else path)
                continue
            (same if (len(data), fnv(data)) == (length, h) else differ).append(path)
        # the typed map ops: each against Python's own map file of this seed (its placement by hash: removed, added
        # with its actor, or the value at the op's path)
        ops_same, ops_bad, ops_vine = 0, [], 0
        # (the plate over Lake Hylia's dead tree's vines: Python takes it out, the mod keeps it as its Hookshot catch,
        #  make_fixes.py vine_plate: its ops are the mod's alone, and Python's map must have no such placement)
        vine = (made.get("vine") or {}).get("plates") or {}
        for t in typed:
            if "placements" not in t:
                continue
            py = os.path.join(out, *t["target"].split("/"))
            if not os.path.exists(py):
                ops_bad.append("%s: Python wrote no such map" % t["target"])
                continue
            tree, _ = R.byml_parse(read(py))
            by = {"0x%016x" % struct.unpack("<Q", x[1]["Hash"][1])[0]: x for x in tree[1]["Actors"][1]}
            for op in t["placements"]:
                x = by.get("0x%016x" % int(op["hash"], 16))
                if vine.get(t["target"]) == op["hash"]:
                    if x is None:
                        ops_vine += 1
                    else:
                        ops_bad.append("%s %s %s %s: Python keeps the plate the mod makes its vine catch" % (t["target"], op["op"], op["hash"], op.get("path", "")))
                    continue
                if op["op"] == "remove":
                    ok = x is None
                elif op["op"] == "add":
                    ok = x is not None and x[1]["Gyaml"][1] == op["value"]["Gyaml"]
                else:
                    node = x
                    for k in op["path"].split("/"):
                        node = None if node is None else (node[1][int(k)] if node[0] == "array" else node[1].get(k))
                    if op["path"].endswith("Presence/FlagName") and node is None:
                        ok = x is not None and "Presence" not in x[1]   # (Python takes the Presence out: make_fixes leaf_ops)
                    else:
                        ok = node is not None and value_is(node, op["value"])
                if ok:
                    ops_same += 1
                else:
                    ops_bad.append("%s %s %s %s" % (t["target"], op["op"], op["hash"], op.get("path", "")))
        rows_same, rows_bad, alone = 0, [], set()
        whole = R.EPONA_OWN_FLOW in made["assets"]   # (make_fixes --whole-files: Epona's event's own flow served)
        aside = set(ROWS_PYTHON_ALONE) | (set() if whole else {R.EPONA_OWN})
        for t in typed:
            if "rows" not in t:
                continue
            wrong, gone = rows_against(R, Q, read, a.romfs, out, t["target"], t["rows"], aside)
            alone |= gone
            if wrong:
                rows_bad.append("%s: %s" % (t["target"], "; ".join(wrong)))
            else:
                rows_same += 1
            # (the check's own check: the bowling row without GetPouchContent, as the cold check made it, must be caught)
            bowl = [i for i, op in enumerate(t["rows"]) if op["op"] == "add" and op["key"] == R.BOWLING_OUT_EVENT]
            if bowl:
                import copy
                bent = copy.deepcopy(t["rows"])
                lst = bent[bowl[0]]["set"]["SubFlowList"]
                lst.remove("GetPouchContent")
                caught, _ = rows_against(R, Q, read, a.romfs, out, t["target"], bent, aside)
                print("seed %d: self-check, the bowling row without GetPouchContent: %s" % (seed, "caught" if caught else "NOT CAUGHT"))
                if not caught:
                    rows_bad.append("%s: the self-check's broken bowling row passed" % t["target"])
        known = [d for d in differ if d in KNOWN_APART]
        differ = [d for d in differ if d not in KNOWN_APART]
        print("seed %d: %d of %d served files the same as Python's%s%s%s; typed rows tables %d of %d the same%s" % (
            seed, len(same), len(made["assets"]),
            "; %d differ as known (KNOWN_APART: the seed's gift items, RaceWon, Skip cutscenes)" % len(known) if known else "",
            "; DIFFER: " + ", ".join(differ) if differ else "", "; Python wrote none of: " + ", ".join(missing) if missing else "",
            rows_same, rows_same + len(rows_bad), " (set aside, Python's alone%s: %s)" % ("" if whole else " or made with --whole-files alone", ", ".join(sorted(alone))) if alone else ""))
        for b in rows_bad:
            print("  rows not the same: " + b)
        print("seed %d: typed map ops %d of %d as Python's map files have them%s" % (seed, ops_same, ops_same + len(ops_bad),
              "; %d more make the plate Python takes out the vine catch" % ops_vine if ops_vine else ""))
        for b in ops_bad:
            print("  map op not as Python's: " + b)
        bad += len(differ) + len(missing) + len(rows_bad) + len(ops_bad)
    if not a.keep:
        shutil.rmtree(a.work, ignore_errors=True)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
