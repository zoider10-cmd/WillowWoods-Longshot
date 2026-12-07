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


# (a cutscene inside a script: the game asks for the script's event, KokiriForest_Meet_DekuTree_MeetDekuTree_01, whose
# flowchart plays the cutscenes Dm_Kokiri_0070 and _0075, and Longshot's skip is of the event asked for alone: with the
# cutscenes' own names listed the Deku Tree's talk played whole (the owner, 2026-12-06). The game's analyzed event table
# names each event's cutscenes (ChildEventList), so an event that holds a skipped cutscene is listed beside it; Longshot
# then starts none of its timelines and tells its script it was skipped. Not the kept ones, and not the dungeons' shared
# door scripts (Common_: a locked door's opening with the boss's scene inside it).)
PARENTS_NOT = ("Common_",)


def table(names, parents=None):
    """The maps' lists from the game's event names: {map start: [event, ...]} (at most LIMIT each), what no map has, and
    what the limit cut. parents: {an event: the cutscenes it plays} (event_parents): each event that plays a skipped
    cutscene is listed right after it."""
    skip = sorted(n for n in names if n.startswith("Dm_") and not n.startswith(KEPT))
    holders = collections.defaultdict(list)
    for parent, children in sorted((parents or {}).items()):
        if parent.startswith(KEPT + PARENTS_NOT) or parent in skip:
            continue
        for child in children:
            if child in skip and parent not in holders[child]:
                holders[child].append(parent)
    groups = collections.defaultdict(list)
    for n in skip:
        groups[group(n)].append(n)
    out, cut = {}, []
    for m, gs in MAPS.items():
        lst = []
        for g in gs:
            for n in groups.get(g, []):
                for e in [n] + holders.get(n, []):
                    if e not in lst:
                        lst.append(e)
        if len(lst) > LIMIT:
            cut.append("%s: %d past %d" % (m, len(lst) - LIMIT, LIMIT))
            lst = lst[:LIMIT]
        out[m] = lst
    placed = set().union(*map(set, out.values()))
    return out, sorted(set(skip) - placed), cut


def _table_rows(romfs, rando, which):
    """the rows of one of the game's event tables (rando_seed.py EVENT_TABLES[which]), as rando_seed.py's readers give them"""
    here = os.path.dirname(os.path.abspath(__file__))
    rando = rando or os.path.normpath(os.path.join(here, "..", "..", "tools", "rando"))
    rs = sys.modules.get("rando_seed")
    if rs is None:
        spec = importlib.util.spec_from_file_location("rando_seed", os.path.join(rando, "rando_seed.py"))
        rs = importlib.util.module_from_spec(spec)
        sys.path.insert(0, rando)
        sys.modules["rando_seed"] = rs
        spec.loader.exec_module(rs)
    import zstandard as zs
    dicts = rs.dictionaries(romfs, zs)
    raw = rs.unpack(open(os.path.join(romfs, rs.EVENT_TABLES[which]), "rb").read(), zs, dicts)
    return rs.byml_parse(raw)[0]


def event_names(romfs, rando=None):
    """the game's event names, read with rando_seed.py's readers (rando: its folder; else tools/rando beside this
    repository's parent)"""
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
    walk(_table_rows(romfs, rando, 0))
    return names


def event_parents(romfs, rando=None):
    """{an event: the events it plays} from the game's analyzed event table (its rows' ChildEventList)"""
    out = {}

    def walk(n):
        if isinstance(n, tuple) and n[0] == "dict":
            rid, kids = n[1].get("__RowId"), n[1].get("ChildEventList")
            if isinstance(rid, tuple) and rid[0] == "string" and isinstance(kids, tuple) and kids[0] == "array":
                names = [k[1] for k in kids[1] if isinstance(k, tuple) and k[0] == "string"]
                if names:
                    out[rid[1]] = names
            for v in n[1].values():
                walk(v)
        elif isinstance(n, tuple) and n[0] == "array":
            for v in n[1]:
                walk(v)
    walk(_table_rows(romfs, rando, 1))
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("romfs")
    p.add_argument("mod")
    a = p.parse_args()
    out, unplaced, cut = table(event_names(a.romfs), event_parents(a.romfs))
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
