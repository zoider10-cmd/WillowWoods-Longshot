"""Copies what Willow Woods's script mod needs from a seed (the folder tools/rando/rando_seed.py writes, mods/rando-seed)
into the mod's data/seed.json: the seed's id, its starting items, the flags a setting keeps set, and its checks (area, name,
placement id, map folder, ages and where Go there puts Link, its rule's letters, what the story holds it back for and
the dungeon key it gives, from checks.txt, check_after.txt and dungeon_items.txt, for the Checks page: never what a check
gives, but whether it holds a Triforce Piece, which the count needs, with Progressive items an upgrade, or what a pot of the
shuffle holds, which the pots' record needs: src/pots.ts), Triforce Hunt's two numbers (triforce.txt), the
Gossip Stones' places and hints (rando_hints.txt), the shop shelves of a family (shelf_tiers.txt) and the doors and boss rooms shuffled (entrances.txt, boss_doors.txt).

  python -I tools/seed_to_mod.py <the seed's folder> <the willow-woods mod folder> [--open-door] [--open-deku] [--open-forest]

The seed's game files stay a mod of their own (its romfs); this file is all the script reads. Only the seed's own
words are copied: no game file is read or written here.
"""
import argparse
import collections
import json
import os
import re
import shutil

# (tools/rando/rando_seed.py OPEN_DOOR: set as the flags' defaults for a new game; the script sets them again in a save
# made before, as host/hos_main.c oot_time_door does)
OPEN_DOOR = ("Market_Child_TimeTempleDoor_Opened", "HavePlayedEvent.Dm_TimeTemple_0065")
# (tools/rando/rando_seed.py OPEN: the forest's two ways, a flag put out each; a new game's by the defaults, a save made
# before by the script)
OPEN_DEKU = ("KokiriForest_Npc_Kokiri_Mido_Child_Blocker",)
OPEN_FOREST = ("KokiriForest_Npc_Kokiri_007_Child_Blocker_00",)
# (tools/rando/rando_seed.py TRIFORCE_ITEM: the piece, as checks.txt names what a check gives)
TRIFORCE_ITEM = "Item_TriforcePiece"
# (Progressive items: the families' tiers, every spelling (willow-woods/src/progressive.ts FAMILIES): a check holding one
# keeps its item, for the mod to give the family's next in its place; no other check's item is copied)
UPGRADES = {"Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large", "Item_Range_Bow", "Weapon_Range_Bow",
            "Item_Quiver_Medium", "Item_Quiver_Large", "Item_Range_SlingShot", "Weapon_Range_SlingShot", "Item_BulletBag_Medium",
            "Item_BulletBag_Large", "Item_Hookshot", "Item_Longshot", "Item_Gauntlet_Goron", "Armor_Child_Gauntlet_Goron",
            "Item_Gauntlet_Silver", "Armor_Adult_Gauntlet_Silver", "Item_Gauntlet_Gold", "Armor_Adult_Gauntlet_Gold",
            "Item_Scale_Silver", "Item_Scale_Gold", "Item_Wallet_Medium", "Item_Wallet_Large", "Item_StickBag_Small",
            "Item_StickBag_Medium", "Item_StickBag_Large", "Item_NutBag_Small", "Item_NutBag_Medium", "Item_NutBag_Large"}


# (Shop shelves, bugs 12 and 18 again on Longshot: a shelf's line in checks.txt has no placement id ("-"); its "still
# for sale" flag is shelf_flags.txt's, "<the shelf's name>|<its flag's hash>|<the flag>" (tools/rando/rando_seed.py
# SHELF_FLAGS), true in a new game. Its id on the Checks page is SHELF_ID and the hash, which no placement's id is)
SHELF_FLAGS = "shelf_flags.txt"
SHELF_ID = "shelf-"
# (Shuffle the Master Sword: the pedestal's check, a gift of the first trip through time, tools/rando/rando_seed.py
#  MASTER_GIFT; no placement of the game's gives it: willow-woods/src/pedestal.ts does)
PEDESTAL = "The Master Sword's pedestal"
# (A Piece of Heart lying in the world, a boss's Heart Container, Lake Hylia's Fire Arrows and Ruto's Letter give their
# own item in the game, whatever the seed put there: Willow Woods's game code gave the seed's in its place
# (host/hos_main.c oot_piece_gives). The script does it after (willow-woods/src/pieces.ts), by these checks' names, as
# tools/rando/rando_seed.py writes them: (the name's start, (what the game gives, its own item))
OWN_GIVES = (("Piece of Heart", ("piece", "Obj_Heart_Piece")), ("Heart Container, ", ("container", "Obj_Heart_Container")),
             ("Fire Arrows, the sun's shot", ("sun", "Item_Arrow_Fire")), ("Ruto's Letter, at the bottom", ("letter", "Item_Bottle_Letter")))
OWN_ITEMS = frozenset(own[1] for _, own in OWN_GIVES)
# (bug 162 and the found Master Sword: the seed gives an ocarina a check holds as its held item (rando_seed.py OCARINA_HELD)
# and the sword from a pot or a Skulltula as its pick-up (MASTER_PICKUP); the game's add is by that name, which Willow
# Woods's game code made the real item (host/hos_main.c oot_pot_as), and Longshot has no room for it (the test copy,
# 2026-12-07: "items: no room for 1 Item_HeldOcarina_Fairy"). checks.txt may name either: the real item is what is given)
REAL_ITEM = {"Item_Sword_Master": "Weapon_Sword_Master", "Item_HeldOcarina_Fairy": "Item_Ocarina_Fairy",
             "Item_HeldOcarina_Time": "Item_Ocarina_Time"}
# (and a check that holds one of these says so: willow-woods/src/pieces.ts gives it after the check when Link lacks it)
HELD_GIVES = ("Item_Ocarina_Fairy", "Item_Ocarina_Time", "Weapon_Sword_Master")
MAGIC_DOUBLE = "Item_FairyBless_MPDouble"
SMALL_KEY, BOSS_KEY = "Item_Dungeon_SmallKey", "Item_Dungeon_BossKey"   # (dungeon_items.txt's item column)
# (and a map's and a compass's, with Maps and compasses: Anywhere: the flag each sets of its dungeon, src/keys.ts)
DUNGEON_FLAGS = {"Item_Dungeon_Map": "IsGetMap", "Item_Dungeon_Compass": "IsGetCompass"}
# (A character's gift, a lesson, a game's prize, a Business Scrub's sale: no actor of a map, so no flag the game sets for
# it. Its id is a chest's hash ^ 2 (rando_seed.py GIFT_KEY), a value Willow Woods's game code set when the gift came
# (host/hos_main.c oot_tracker_item); in Longshot nothing sets it, and no gift was ever ticked on the Checks page (the
# owner, 2026-12-08, seed 1305684517: "i dont think the adult windmill guy check is working": their save had the
# windmill's Farore's Wind). So a gift's line carries what it gives (willow-woods/src/gifts.ts). Every line that is not
# one of these kinds, by its name as rando_seed.py writes it, nor a shelf, is a gift.)
NOT_GIFTS = ("Chest", "Big chest", "Gold Skulltula", "Pot", "Piece of Heart", "Heart Container, ", "Fire Arrows, the sun's shot",
             "Ruto's Letter, at the bottom", PEDESTAL)


def is_gift(check):
    """whether a check of read_seed's is a character's gift (NOT_GIFTS)"""
    return "shelf" not in check and not check["name"].startswith(NOT_GIFTS)


def read_lines(folder, name):
    """a seed file's lines, its comments and blank lines left out; none when it is not there"""
    path = os.path.join(folder, name)
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return [l.rstrip("\r\n") for l in f if l.strip() and not l.startswith("#")]


def read_seed(folder):
    with open(os.path.join(folder, "rando_stamp.txt"), encoding="utf-8") as f:
        stamp = f.readline().strip()
    m = re.search(r"\bseed (\d+)", stamp)
    start = []
    path = os.path.join(folder, "start_items.txt")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                parts = line.split()
                if not parts or parts[0].startswith("#"):
                    continue
                item = {"item": parts[0]}
                if len(parts) >= 3:
                    item["ammo"], item["count"] = parts[1], int(parts[2])
                start.append(item)
    checks = []
    shelf_flags = {}   # (a shelf's name -> (its flag's hash, the flag): shelf_flags.txt, SHELF_FLAGS)
    for line in read_lines(folder, SHELF_FLAGS):
        parts = line.split("|")
        if len(parts) >= 3 and parts[2].strip():
            shelf_flags[parts[0]] = (parts[1].strip(), parts[2].strip())
    path = os.path.join(folder, "checks.txt")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                parts = line.rstrip("\r\n").split("|")
                if line.startswith("#") or len(parts) < 7:
                    continue
                shelf = shelf_flags.get(parts[1]) if parts[6] == "-" else None
                if not shelf and not re.fullmatch(r"[0-9a-f]{16}", parts[6]):
                    continue
                # (a shop's shelf has no placement: its id is SHELF_ID and its flag's hash, and its record the flag,
                # willow-woods/src/sales.ts)
                check = {"area": parts[0], "name": parts[1], "id": SHELF_ID + shelf[0] if shelf else parts[6],
                         "folder": parts[2], "ages": parts[3]}
                if shelf:
                    check["shelf"] = {"flag": shelf[1], "item": parts[7] if len(parts) > 7 else ""}
                    price = re.search(r", (\d+) rupees?$", parts[1])
                    if price:
                        check["shelf"]["price"] = int(price.group(1))
                place = [float(v) for v in parts[4].split()]
                put = [float(v) for v in parts[8].split()] if len(parts) > 8 and parts[8].strip() else place
                check["at"], check["face"] = put, place   # (where Link is put, and the check itself, which he faces)
                hole = [float(v) for v in parts[9].split()] if len(parts) > 9 and parts[9].strip() else None
                if hole and len(hole) == 3:
                    check["hole"] = hole   # (a grotto's check: the hole in the area that leads down to it, where its map draws it)
                if len(parts) > 7 and parts[7] == TRIFORCE_ITEM:
                    check["piece"] = True
                if len(parts) > 7 and parts[7] == MAGIC_DOUBLE:
                    check["magic"] = True   # (a Gift of Doubled Magic: the meter is by how many of these are done, src/magic.ts)
                item = REAL_ITEM.get(parts[7], parts[7]) if len(parts) > 7 else ""
                own = next((it for start, it in OWN_GIVES if parts[1].startswith(start)), None)
                if own and item and item != own[1]:
                    check["swap"] = {"own": own[0], "gives": item}   # (willow-woods/src/pieces.ts)
                elif item in HELD_GIVES and not shelf and not parts[1].startswith(PEDESTAL):
                    check["swap"] = {"own": "held", "gives": item}   # (the real item, after the check: pieces.ts)
                if parts[1].startswith(PEDESTAL) and item:
                    check["pedestal"] = item   # (willow-woods/src/pedestal.ts)
                if len(parts) > 7 and parts[7] in UPGRADES and not shelf:   # (a shelf's tier is shelves.ts's, by its actor)
                    check["upgrade"] = parts[7]
                check["rule"] = parts[5]   # (the Tracker's letters: ways apart by "/", items by ","; "-" none, "?" not known)
                checks.append(check)
    by_id = {c["id"]: c for c in checks}
    # (what the story holds a check back for: check_after.txt, "<hash>|<the temples' folders, by commas>")
    for line in read_lines(folder, "check_after.txt"):
        h, _, temples = line.partition("|")
        if h in by_id and temples:
            by_id[h]["after"] = [t for t in temples.split(",") if t]
    # (how to get to a check, Willow Woods's Tracker tab's words (the Ocarina Atlas's): check_ways.txt, "<hash>|<words>",
    # for the Gold Skulltulas, the Pieces of Heart and the like; shown with the check's row on the Checks page)
    for line in read_lines(folder, "check_ways.txt"):
        h, _, way = line.partition("|")
        if h in by_id and way.strip():
            by_id[h]["way"] = way.strip()
    # (the keys a check gives: dungeon_items.txt, "<hash>|<dungeon>|<item>"; a rule's K<n>/B<n> is every such check of
    # that dungeon done, gpu/vk/vk_menu.cpp tracker_key_held)
    for line in read_lines(folder, "dungeon_items.txt"):
        parts = line.split("|")
        if len(parts) >= 3 and parts[0] in by_id and parts[2] in (SMALL_KEY, BOSS_KEY):
            by_id[parts[0]]["key"] = {"dungeon": parts[1], "boss": parts[2] == BOSS_KEY}
        elif len(parts) >= 3 and parts[0] in by_id and parts[2] in DUNGEON_FLAGS:
            by_id[parts[0]]["dungeonItem"] = {"dungeon": parts[1], "flag": DUNGEON_FLAGS[parts[2]]}
    # (a shop shelf's dungeon item, placement 64: dungeon_shelves.txt, "<its flag's hash>|<dungeon>|<item>"; a shelf's id
    # is SHELF_ID and that hash)
    for line in read_lines(folder, "dungeon_shelves.txt"):
        parts = line.split("|")
        c = by_id.get(SHELF_ID + parts[0]) if len(parts) >= 3 else None
        if c and parts[2] in (SMALL_KEY, BOSS_KEY):
            c["key"] = {"dungeon": parts[1], "boss": parts[2] == BOSS_KEY}
        elif c and parts[2] in DUNGEON_FLAGS:
            c["dungeonItem"] = {"dungeon": parts[1], "flag": DUNGEON_FLAGS[parts[2]]}
    # (a piece's or a letter's place giving a dungeon item, placement 64: its banner says its dungeon's words,
    # "<item>_<dungeon>", willow-woods/src/pieces.ts)
    for c in checks:
        told = c.get("key") or c.get("dungeonItem")
        if told and "swap" in c:
            c["swap"]["words"] = "%s_%s" % (c["swap"]["gives"], told["dungeon"])
    # (Pots: pot_looks.txt, "<the pot's actor of its own>|<its hash>|...": a check of such a hash is a pot, and what it
    # holds is checks.txt's item: willow-woods/src/pots.ts)
    items = {}
    path = os.path.join(folder, "checks.txt")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                parts = line.rstrip("\r\n").split("|")
                if not line.startswith("#") and len(parts) > 7:
                    items[parts[6]] = parts[7]
    for line in read_lines(folder, "pot_looks.txt"):
        parts = line.split("|")
        if len(parts) >= 2 and parts[1] in by_id and items.get(parts[1]):
            by_id[parts[1]]["pot"] = items[parts[1]]
            if len(parts) >= 3 and parts[2].strip():
                by_id[parts[1]]["potLook"] = parts[2].strip()   # (the game's pot it was: a collected pot is made it again)
            by_id[parts[1]]["potActor"] = parts[0].strip()      # (its own actor, by which the mod finds it in the map)
    # (a gift: what it gives, for the Checks page's mark (src/gifts.ts); "giftOnce" when no other check and no start item
    # gives it, so a save holding it got it there. Not what OWN_GIVES' actors give of their own before the swap: the
    # lake's letter is taken back, but its IsGet stays)
    counts = collections.Counter(items.values())
    started = {s["item"] for s in start}
    for c in checks:
        if is_gift(c) and items.get(c["id"]):
            c["gift"] = REAL_ITEM.get(items[c["id"]], items[c["id"]])
            if counts[items[c["id"]]] == 1 and c["gift"] not in started and c["gift"] not in OWN_ITEMS and "upgrade" not in c:
                c["giftOnce"] = True
    out = {"seed": m.group(1) if m else stamp, "stamp": stamp, "startItems": start, "checks": checks}
    # (Key rings: keyrings.txt, "<dungeon>|<the keys its ring is>": a dungeon's small key of the shuffle is its ring)
    rings = {}
    for line in read_lines(folder, "keyrings.txt"):
        d, _, n = line.partition("|")
        if d and n.strip().isdigit():
            rings[d] = int(n)
    if rings:
        out["keyrings"] = rings
    if re.search(r"\bmagic 1\b", stamp):   # (Magic and the fairies' gifts: rando_magic, willow-woods/src/magic.ts)
        out["magic"] = True
    if re.search(r"\bprogressive 1\b", stamp):   # (rando_progressive: the stamp's words, tools/rando/rando_seed.py)
        out["progressive"] = True
        # (the family tiers the seed made pick-ups beside a Gold Skulltula's drop: skull_tiers.txt, src/progressive.ts)
        tiers = [line.strip() for line in read_lines(folder, "skull_tiers.txt")]
        if tiers:
            out["pickupTiers"] = tiers
    else:
        for c in checks:
            c.pop("upgrade", None)
    # (the Gossip Stones: rando_hints.txt, "<the stone's name>|<its map folder>|<x y z>|<what it says>"; none with the
    # hints off, its header alone)
    hints = []
    for line in read_lines(folder, "rando_hints.txt"):
        parts = line.split("|", 3)
        if len(parts) == 4:
            at = [float(v) for v in parts[2].split()]
            if len(at) == 3:
                hints.append({"name": parts[0], "folder": parts[1], "at": at, "says": parts[3]})
    if hints:
        out["hints"] = hints
    # (Dungeon entrances and Boss shuffle: entrances.txt and boss_doors.txt, "<its own dungeon>|<the dungeon behind it>|
    # <their two names>"; neither file without the setting)
    for name, key in (("entrances.txt", "doors"), ("boss_doors.txt", "bosses")):
        rows = []
        for line in read_lines(folder, name):
            parts = line.split("|")
            if len(parts) >= 4:
                rows.append({"from": parts[0], "to": parts[1], "fromName": parts[2], "toName": parts[3]})
        if rows:
            out[key] = rows
    # (Progressive items' shop shelves of a family: shelf_tiers.txt, "<map file>[#<n>]|<items>|<shelf actors>", each
    # actor the item at its place; the seed's romfs has each tier's actor, "<actor>_<k>". willow-woods/src/shelfplan.ts)
    shelves = []
    for line in read_lines(folder, "shelf_tiers.txt"):
        parts = line.split("|")
        if len(parts) >= 3:
            for item, actor in zip(parts[1].split(","), parts[2].split(",")):
                if item and actor:
                    shelves.append({"file": parts[0].split("#")[0], "actor": actor, "item": item})
    if shelves and out.get("progressive"):
        out["shelves"] = shelves
    # (Jabu-Jabu as an adult: the seed maker leaves jabu_adult.txt beside the seed with the setting, rando_seed.py
    # JABU_ADULT_FLAG; willow-woods/src/jabu.ts sends an adult in and out by the mark it puts on the fountain's ice)
    if os.path.exists(os.path.join(folder, "jabu_adult.txt")):
        out["jabuAdult"] = True
    path = os.path.join(folder, "triforce.txt")   # ("<required> <in the seed>": tools/rando/rando_seed.py TRIFORCE_FILE)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            need, total = (int(v) for v in f.read().split()[:2])
        if total > 0:
            out["triforce"] = {"need": need, "total": total}
    return out


# (Triforce Hunt's ending, willow-woods/src/win.ts: the patches that add its flag and let the plain arrival
# (Dm_SY_BancChangeArrive) go on to the seed's WillowTriforceWin. Only a Triforce Hunt seed has that event: with the
# patches and a seed without it, every plain arrival (Dodongo's Cavern's door, a teleport into it) stayed black, the
# game in play under the loading fade (the owner, 2026-12-06). So they are the mod's patches only for such a seed.)
TRIFORCE_PATCHES = "triforce-patches"


def triforce_patches(mod, on, out=None):
    """out's patches/ (the seed mod's since 2026-12-10; left out, the mod's own, as before) holds the Triforce Hunt's
    patches (mod's TRIFORCE_PATCHES folder: the Willow Woods mod's, which ships them) when on, and none of them when not;
    the file names written"""
    src = os.path.join(mod, TRIFORCE_PATCHES)
    out_mod = out or mod
    names = []
    for root, _, files in os.walk(src):
        for name in files:
            rel = os.path.relpath(os.path.join(root, name), src)
            out = os.path.join(out_mod, "patches", rel)
            if on:
                os.makedirs(os.path.dirname(out), exist_ok=True)
                shutil.copyfile(os.path.join(root, name), out)
                names.append(rel.replace(os.sep, "/"))
            elif os.path.exists(out):
                os.remove(out)
    return names


# (Longshot reads a mod's JSON file of at most 262144 bytes: longshot/files json(), "a value of 311259 bytes is past the
# 262144 a value holds", the owner's seed of 864 checks, 2026-12-06, whose mod then had no seed at all. So the file is
# written without spaces, and a seed of more than PART checks keeps them beside it, PART a file: data/checks-<n>.json,
# seed.json's "checkParts" how many. A check is about 200 bytes so written.)
PART = 500


def seed_files(data, part=PART):
    """the script mod's data files for a seed: {file name: its text}. seed.json, and the checks' parts when they are many
    (more than part: part a file)"""
    dump = lambda value: json.dumps(value, separators=(",", ":")) + "\n"
    checks = data.get("checks", [])
    if len(checks) <= part:
        return {"seed.json": dump(data)}
    parts = [checks[at:at + part] for at in range(0, len(checks), part)]
    files = {"seed.json": dump(dict(data, checks=[], checkParts=len(parts)))}
    for n, part in enumerate(parts):
        files["checks-%d.json" % n] = dump(part)
    return files


# (Longshot's limits a seed's data must keep: a JSON file the script reads of at most JSON_LIMIT bytes (above), and at
# most SKIP_LIMIT events in one map's list of rules.skips (skip_table.py LIMIT, src/skips.ts). Over either, a seed's mod
# had no seed at all or played a scene it should skip: so a seed past them is refused as it is written, and the stress
# test (tools/rando_stress_one.py) says so for every whole seed)
JSON_LIMIT = 262144
SKIP_LIMIT = 64


def over_limits(data, files=None):
    """what of a seed's data is past Longshot's limits: ["<file>: <bytes> bytes", "skips <map>: <n> events"], [] when none"""
    files = seed_files(data) if files is None else files
    bad = ["%s: %d bytes, past the %d Longshot reads" % (name, len(text.encode("utf-8")), JSON_LIMIT)
           for name, text in sorted(files.items()) if len(text.encode("utf-8")) > JSON_LIMIT]
    skips = data.get("skips") or {}
    bad += ["skips %s: %d events, past the %d a map's list holds" % (m, len(lst), SKIP_LIMIT)
            for m, lst in sorted(skips.items()) if isinstance(lst, list) and len(lst) > SKIP_LIMIT]
    return bad


def write_seed(mod, data):
    """the seed's data files written into a mod's data folder (the seed mod's since 2026-12-10, in its smaller parts:
    SEED_MOD_PART; the script mod's, as before), an earlier seed's parts removed; seed.json's path. A seed past Longshot's
    limits (over_limits) stops with its words before anything is written."""
    files = seed_files(data, SEED_MOD_PART if is_seed_mod(mod) else PART)
    bad = over_limits(data, files)
    if bad:
        raise SystemExit("the seed's data is past Longshot's limits, so the mod could not read it:\n- " + "\n- ".join(bad))
    folder = os.path.join(mod, "data")
    os.makedirs(folder, exist_ok=True)
    for name in os.listdir(folder):
        if re.fullmatch(r"checks-\d+\.json", name):
            os.remove(os.path.join(folder, name))
    for name, text in files.items():
        with open(os.path.join(folder, name), "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    return os.path.join(folder, "seed.json")


# (the seed file a package's Willow Woods mod ships, and the script mod keeps once its seed is the seed mod's: no seed
# here. make_package.py SEED_NONE, the same)
NO_SEED = {"seed": "none", "stamp": "no seed made yet", "startItems": [], "flags": {}, "checks": []}


def write_no_seed(mod):
    """mod's data/seed.json: NO_SEED"""
    os.makedirs(os.path.join(mod, "data"), exist_ok=True)
    with open(os.path.join(mod, "data", "seed.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(NO_SEED, f)
        f.write("\n")


def read_mod_data(mod):
    """the script mod's seed data as write_seed wrote it, its checks' parts joined again; None without it"""
    folder = os.path.join(mod, "data")
    path = os.path.join(folder, "seed.json")
    if not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    parts = data.pop("checkParts", 0)
    if parts:
        data["checks"] = []
        for n in range(parts):
            with open(os.path.join(folder, "checks-%d.json" % n), encoding="utf-8") as f:
                data["checks"].extend(json.load(f))
    return data


def add_flags(mod, flags):
    """A kept seed's data given the flags it lacks (a seed made before Free Scarecrow's Song's flags were in it): how
    many were added; 0 writes nothing."""
    data = read_mod_data(mod)
    if data is None or data.get("seed") == NO_SEED["seed"]:   # (no seed here: a package's no-seed file, 2026-12-10)
        return 0
    have = data.setdefault("flags", {})
    lacks = {k: v for k, v in flags.items() if have.get(k) != v}
    if lacks:
        have.update(lacks)
        write_seed(mod, data)
    return len(lacks)


def add_pots(mod, seed):
    """A kept seed's data files (written before the pots' record, src/pots.ts) given each pot's "pot": read back from the
    mod's data folder, the checks of the seed's folder said which are pots, written again. Each check's "way" too (the
    Checks page's how-to-get-there, check_ways.txt; a seed kept from before 2026-12-07 lacks it). How many checks were
    marked; 0 writes nothing (no pots or ways in the seed, or marked already)."""
    data = read_mod_data(mod)
    if data is None or data.get("seed") == NO_SEED["seed"]:   # (no seed here: a package's no-seed file, 2026-12-10)
        return 0
    fresh = read_seed(seed)
    pots = {c["id"]: c for c in fresh["checks"] if "pot" in c or "way" in c}
    marked = 0
    if "pickupTiers" in fresh and "pickupTiers" not in data:   # (and the pick-up tiers, src/progressive.ts)
        data["pickupTiers"] = fresh["pickupTiers"]
        marked += 1
    for check in data.get("checks", []):
        p = pots.get(check.get("id"))
        if p and any(k in p and k not in check for k in ("pot", "potLook", "potActor", "way")):
            for k in ("pot", "potLook", "potActor", "way"):
                if k in p:
                    check[k] = p[k]
            marked += 1
    if marked:
        write_seed(mod, data)
    return marked


# ---- The seed mod's script (2026-12-10, the owner's ask to put the Willow Woods mod on Longshot's mod index, where an
# installed mod is locked by its files' hash): the player's seed mod (willowwoods/seed) gets the seed's data files and a
# small script that hands them over (willow-woods-seed-script/src/main.ts), and the Willow Woods mod reads them from it
# first (willow-woods/src/seedfiles.ts). The script mod's own data/ is still written as before, and read when the seed
# mod has no script: both are kept until the seed is written into the seed mod alone (a later step). ----
SEED_SCRIPT = "willow-woods-seed-script"   # (its folder in this repository, and in a package's mods/)
# (2026-12-10, step 2: the seed mod also keeps the shop shelves' plan, a content module and a setting of its own, and
# draws the Checks page's map pictures, in the Willow Woods mod's slot: willow-woods-seed-script/src/plan.ts, picture.tsx)
SEED_SCRIPT_LINES = ('runtime = "js"', 'entry = "src/main.ts"', 'content = "src/content.ts"',
                     'exports = ["part", "format", "plan", "setPlan", "pictures", "showPictures"]',
                     'permissions = ["content.add", "ui.settings"]')
SEED_SETTINGS = """[[settings]]
id = "shelf_plan"
type = "text"
label = "Shop shelves (kept by the mod)"
maxLength = 4096
help = "Which tier each shop shelf of a family shows, kept by the Willow Woods mod from what Link has. It changes the shelves at the next start: leave it as it is."
default = ""
restart = true
"""
SEED_MOD_ID = "willowwoods/seed"
SEED_MOD_PART = 150   # (checks a part of the seed mod's copy: script_seed_mod)
SEED_DATA = re.compile(r"(seed|qol|checks-\d+)\.json")


def seed_script(*roots):
    """the seed mod's script (SEED_SCRIPT/src/main.ts) in the first of roots (folders that hold SEED_SCRIPT) to have it:
    this repository's longshot-mod, a package's mods; None when none has it"""
    here = os.path.dirname(os.path.abspath(__file__))
    for root in [r for r in roots if r] + [os.path.join(here, ".."), os.path.join(here, "..", "mods")]:
        path = os.path.normpath(os.path.join(root, SEED_SCRIPT, "src", "main.ts"))
        if os.path.isfile(path):
            return path
    return None


def is_seed_mod(mod):
    """whether a mod folder is the seed mod (its mod.toml's id SEED_MOD_ID)"""
    try:
        with open(os.path.join(mod, "mod.toml"), encoding="utf-8") as f:
            return bool(re.search(r'^id = "%s"' % re.escape(SEED_MOD_ID), f.read(), re.M))
    except OSError:
        return False


def script_seed_mod(script_mod, seed_mod, script):
    """The seed mod given its script (script's src folder copied as its src/: main.ts, content.ts and their modules), its
    mod.toml the lines that run it (SEED_SCRIPT_LINES, SEED_SETTINGS), and its seed files: the script mod's (data/seed.json,
    its checks' parts, qol.json: copied, an earlier seed's left out) when it has a seed (script_mod None: none), else its
    own, as the seed maker writes them since 2026-12-10. The data first and the manifest last, so a copy stopped halfway
    leaves a seed mod with no script, which the Willow Woods mod passes over for its own data. The seed mod's data files'
    names; None when there is nothing to give: no seed mod's mod.toml, no script, or no seed in either."""
    manifest = os.path.join(seed_mod, "mod.toml")
    src = os.path.join(script_mod, "data") if script_mod else None
    if not os.path.isfile(manifest) or not script or not os.path.isfile(script):
        return None
    data = os.path.join(seed_mod, "data")
    if not (src and os.path.isfile(os.path.join(src, "seed.json")) and read_mod_data(script_mod) != NO_SEED):
        if not os.path.isfile(os.path.join(data, "seed.json")):
            return None
        return finish_seed_mod(seed_mod, script)
    os.makedirs(data, exist_ok=True)
    for name in os.listdir(data):
        if SEED_DATA.fullmatch(name):
            os.remove(os.path.join(data, name))
    # (the checks in smaller parts than the script mod's: the seed mod's script turns each part it hands over into JSON in
    # one frame, and a part of 500 checks, ~140 KB, took it 3.1 ms, past the 2 ms Longshot warns about, the test copy
    # 2026-12-10; SEED_MOD_PART's ~40 KB about a third of that)
    files = seed_files(read_mod_data(script_mod), SEED_MOD_PART)
    for name, text in files.items():
        with open(os.path.join(data, name), "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    if os.path.isfile(os.path.join(src, "qol.json")):
        shutil.copyfile(os.path.join(src, "qol.json"), os.path.join(data, "qol.json"))
    return finish_seed_mod(seed_mod, script)


def finish_seed_mod(seed_mod, script):
    """the seed mod's script (script's folder's .ts and .tsx files, its src/ as a whole) and manifest lines; its data
    files' names"""
    data = os.path.join(seed_mod, "data")
    names = sorted(n for n in os.listdir(data) if SEED_DATA.fullmatch(n))
    folder = os.path.join(seed_mod, "src")
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    here = os.path.dirname(script)
    for name in sorted(os.listdir(here)):
        if name.endswith((".ts", ".tsx")):
            shutil.copyfile(os.path.join(here, name), os.path.join(folder, name))
    manifest = os.path.join(seed_mod, "mod.toml")
    with open(manifest, encoding="utf-8") as f:
        text = f.read()
    text = manifest_scripted(text)
    with open(manifest, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    return names


def manifest_scripted(text, on=True):
    """a seed mod's mod.toml with the script's lines (SEED_SCRIPT_LINES) at the end of its top-level keys, before its
    first table ([game]), and its settings (SEED_SETTINGS) at the end, or (on False) without them; the same text again
    when it is so already"""
    # (the shelves' settings table, this one or an earlier one's: every line of it up to a blank line or the next table)
    text = re.sub(r'\n*\[\[settings\]\]\nid = "shelf_plan"\n(?:[^\[\n][^\n]*\n)*', "\n", text)
    if text.endswith("\n\n"):
        text = text.rstrip("\n") + "\n"
    keys = {line.split("=")[0].strip() for line in SEED_SCRIPT_LINES}
    lines = [line for line in text.splitlines() if line.split("=")[0].strip() not in keys]
    if on:
        at = next((i for i, line in enumerate(lines) if line.strip().startswith("[")), len(lines))
        while at > 0 and not lines[at - 1].strip():
            at -= 1
        lines[at:at] = list(SEED_SCRIPT_LINES)
        return "\n".join(lines) + "\n\n" + SEED_SETTINGS
    return "\n".join(lines) + "\n"


def unscript_seed_mod(seed_mod):
    """A seed mod as it was before 2026-12-10: no script, no data/ (the Willow Woods mod then reads its own data/). For
    tests of that way (tools/scenario_run.py --seed-from own). Whether it had a script."""
    manifest = os.path.join(seed_mod, "mod.toml")
    if not os.path.isfile(manifest):
        return False
    with open(manifest, encoding="utf-8") as f:
        text = f.read()
    had = manifest_scripted(text, False) != text
    with open(manifest, "w", encoding="utf-8", newline="\n") as f:
        f.write(manifest_scripted(text, False))
    for name in ("src", "data"):
        shutil.rmtree(os.path.join(seed_mod, name), ignore_errors=True)
    return had


def main():
    p = argparse.ArgumentParser()
    p.add_argument("seed")
    p.add_argument("mod")
    p.add_argument("--open-door", action="store_true", help="the Door of Time open (rando_open_door=1)")
    p.add_argument("--open-deku", action="store_true", help="Mido out of the Deku Tree's way (rando_open_deku=1)")
    p.add_argument("--open-forest", action="store_true", help="the forest's way out open (rando_open_forest=1)")
    a = p.parse_args()
    data = read_seed(a.seed)
    data["flags"] = {}
    for on, names, value in ((a.open_door, OPEN_DOOR, 1), (a.open_deku, OPEN_DEKU, 0), (a.open_forest, OPEN_FOREST, 0)):
        if on:
            data["flags"].update({name: value for name in names})
    out = write_seed(a.mod, data)
    patched = triforce_patches(a.mod, "triforce" in data)
    print("Triforce Hunt's patches: %s" % (", ".join(patched) if patched else "none (not a Triforce Hunt seed)"))
    print("wrote %s: seed %s, %d starting items, %d flags, %d checks, %d hints, %d doors, %d boss rooms, %d shelves" % (
        out, data["seed"], len(data["startItems"]), len(data["flags"]), len(data["checks"]), len(data.get("hints", [])),
        len(data.get("doors", [])), len(data.get("bosses", [])), len(data.get("shelves", []))))


if __name__ == "__main__":
    main()
