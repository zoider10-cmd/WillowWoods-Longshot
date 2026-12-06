"""Adds the cutscenes to skip to Willow Woods's data/seed.json, grouped by the map they play in: Longshot lets a mod skip
at most 64 events at once (rules.skips), and the game has about 300, so the script turns on the group of the map Link is
in (src/skips.ts).

  python -I tools/skip_table.py <the game's romfs> <the willow-woods mod folder>

The names come from the game's event table (RSDB/EventSetting), read with tools/rando/rando_seed.py's own readers. The
skipped set is Willow Woods's (host/hos_main.c oot_skip_cutscene_locked): every Dm_ event but the kept ones. Only names
are written, into the mod's folder on this PC; the file is made from the game, so it never leaves the PC.
"""
import argparse
import collections
import importlib.util
import json
import os
import re
import sys

LIMIT = 64
# (host/hos_main.c: the cutscenes Willow Woods never skips: the title, the credits, Navi's wake-up, the chests' and
# the item-gets' small scenes, the ending)
KEPT = ("Dm_Title", "Dm_StaffCredit", "Dm_Kokiri_0000", "Dm_SY_", "Dm_Ending")
FOUNTAINS = ["FairyFountain"]
# Map (its name's start, as the game names it: KokiriForest_Child, GohmaStage) -> the event groups (an event's name
# without its number: Dm_Kokiri_0060 is Kokiri) armed there, the most likely first: a group cut by the limit is the last.
MAPS = {
    "KokiriForest": ["Kokiri", "Deku", "MelodyGet_Saria"] + FOUNTAINS,
    "InsideTheDekuTree": ["Deku"],
    "GohmaStage": ["Deku", "Awake_Forest"],
    "LostWood": ["LostWood", "MelodyGet_Saria", "MelodyGet_Forest", "SacredForest"],
    "SacredForestMeadow": ["SacredForest", "MelodyGet_Forest", "MelodyGet_Saria", "LostWood"],
    "HyruleField": ["HrlField", "LonLon", "LakeHrl", "MelodyGet_Epona", "MelodyGet_Time", "GerudoValley"] + FOUNTAINS,
    "Market": ["TimeTemple", "HrlCastle", "MelodyGet_Time", "MelodyGet_Shine", "Awake_Fire", "Awake_Forest",
               "Awake_Water", "Awake_Shadow", "Awake_Spirit"],
    "HyruleCastle": ["HrlCastle", "MelodyGet_Zelda"] + FOUNTAINS,
    "KakarikoVillage": ["Kakariko", "MelodyGet_Storm", "MelodyGet_Manegement", "MelodyGet_Shadow", "MelodyGet_Sun"]
                       + FOUNTAINS,
    "Graveyard": ["Graveyard", "MelodyGet_Sun", "MelodyGet_Shadow", "Kakariko"],
    "BottomOfTheWell": ["Kakariko"],
    "DeathMountainTrail": ["DeathMtTrail", "Goron", "DeathMtCrater"] + FOUNTAINS,
    "DeathMountainCrater": ["DeathMtCrater", "MelodyGet_Fire", "DeathMtTrail", "Goron"] + FOUNTAINS,
    "GoronCity": ["Goron", "DeathMtTrail"],
    "DodongoCavern": ["DodongoCave"],
    "DodongoStage": ["DodongoCave"],
    "IceCavern": ["MelodyGet_Water", "Zora"],
    "ZoraRiver": ["ZoraRiver", "Zora"],
    "ZoraDomain": ["Zora", "ZoraFountain", "ZoraRiver"],
    "ZoraFountain": ["ZoraFountain", "Zora", "InsideJabu_Jabu"] + FOUNTAINS,
    "InsideJabuJabuBelly": ["InsideJabu_Jabu"],
    "BarinadeStage": ["InsideJabu_Jabu"],
    "ForestTemple": ["ForestTemple"],
    "PhantomGanonStage": ["ForestTemple", "Awake_Forest"],
    "FireTemple": ["FireTemple"],
    "VolvagiaStage": ["FireTemple", "Awake_Fire"],
    "WaterTemple": ["WaterTemple", "LakeHrl"],
    "MorphaStage": ["WaterTemple", "Awake_Water", "LakeHrl"],
    "ShadowTemple": ["ShadowTemple"],
    "BongoBongoStage": ["ShadowTemple", "Awake_Shadow"],
    "SpiritTemple": ["SpiritTemple", "DesertColossus"],
    "TwinrovaStage": ["SpiritTemple", "Awake_Spirit"],
    "NaboruStage": ["SpiritTemple"],
    "IronKnuckle": ["SpiritTemple"],
    "DesertColossus": ["DesertColossus", "MelodyGet_Spilit", "SpiritTemple"] + FOUNTAINS,
    "HountedWasteland": ["DesertColossus", "Gerudo"],
    "GerudoValley": ["GerudoValley", "Gerudo"],
    "GerudoFortress": ["Gerudo", "GerudoValley"],
    "GerudoTrainingGround": ["Gerudo"],
    "SageRoom": ["SageRoom", "Awake_Forest", "Awake_Fire", "Awake_Water", "Awake_Shadow", "Awake_Spirit"],
    "InsideGanonCastle": ["InsideGanonCastle", "GanonCastle"],
    "GanonCastle": ["GanonCastle", "InsideGanonCastle", "FinalBattle"],
    "CrumblingGanonCastle": ["FinalBattle", "GanonCastle"],
    "FinalBattleField": ["FinalBattle", "GanonCastle"],
    "GanondorfStage": ["FinalBattle", "InsideGanonCastle"],
    "GanonStage": ["FinalBattle"],
}


def group(name):
    """Dm_Kokiri_0060 -> Kokiri; Dm_MelodyGet_Sun_03 -> MelodyGet_Sun; Dm_FairyFountain_Din -> FairyFountain."""
    stem = re.sub(r"^Dm_", "", name)
    stem = re.sub(r"_(\d+\w*|BossIn|BossOut|Get|FromTop)$", "", stem)
    if stem.startswith("FairyFountain"):
        return "FairyFountain"
    return stem


def table(names):
    """The maps' lists from the game's event names: {map start: [event, ...]} (at most LIMIT each), and what no map has."""
    skip = sorted(n for n in names if n.startswith("Dm_") and not n.startswith(KEPT))
    groups = collections.defaultdict(list)
    for n in skip:
        groups[group(n)].append(n)
    out, cut = {}, []
    for m, gs in MAPS.items():
        lst = []
        for g in gs:
            lst += [n for n in groups.get(g, []) if n not in lst]
        if len(lst) > LIMIT:
            cut.append("%s: %d past %d" % (m, len(lst) - LIMIT, LIMIT))
            lst = lst[:LIMIT]
        out[m] = lst
    placed = set().union(*map(set, out.values()))
    return out, sorted(set(skip) - placed), cut


def event_names(romfs, rando=None):
    """the game's event names, read with rando_seed.py's readers (rando: its folder; else tools/rando beside this
    repository's parent)"""
    here = os.path.dirname(os.path.abspath(__file__))
    rando = rando or os.path.normpath(os.path.join(here, "..", "..", "tools", "rando"))
    spec = importlib.util.spec_from_file_location("rando_seed", os.path.join(rando, "rando_seed.py"))
    rs = importlib.util.module_from_spec(spec)
    sys.path.insert(0, rando)
    spec.loader.exec_module(rs)
    import zstandard as zs
    dicts = rs.dictionaries(romfs, zs)
    raw = rs.unpack(open(os.path.join(romfs, rs.EVENT_TABLES[0]), "rb").read(), zs, dicts)
    tree, _ = rs.byml_parse(raw)
    names = set()

    def walk(n):
        if isinstance(n, tuple) and n[0] == "dict":
            rid = n[1].get("__RowId")
            if isinstance(rid, tuple) and rid[0] == "string":
                names.add(rid[1])
            for v in n[1].values():
                walk(v)
        elif isinstance(n, tuple) and n[0] == "array":
            for v in n[1]:
                walk(v)
    walk(tree)
    return names


def main():
    p = argparse.ArgumentParser()
    p.add_argument("romfs")
    p.add_argument("mod")
    a = p.parse_args()
    out, unplaced, cut = table(event_names(a.romfs))
    path = os.path.join(a.mod, "data", "seed.json")
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    data["skips"] = out
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
    print("wrote %s: %d maps, %d events in all" % (path, len(out), len(set().union(*map(set, out.values())))))
    for c in cut:
        print("  cut by the limit:", c)
    if unplaced:
        print("  in no map's list (not skipped):", " ".join(unplaced))


if __name__ == "__main__":
    main()
