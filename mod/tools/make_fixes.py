"""Step 6: the map and flow fixes Python's run makes for every seed of the cut's fixed settings, as asset patches of
this mod (romfs/<path>.lspatch), made on this PC from the game's own files by Python's own fix functions.

    python -I mod/tools/make_fixes.py --rando <tools/rando frozen at Hookshot ef7532a2> --builder <Longshot.exe with
        `mod asset`> --profile <a profile whose game is built> [--map-list FILE] [--only NAME,...] [--list]

Each fix: `mod asset extract` of its files (the game's, decompressed, into mod/extracted-assets/), Python's function on
them, in the order Python's main() applies them (a later fix of one file works on what the earlier made), then
`mod asset diff`, each patch then written again by tools/lspatch.py (no stored run of 16 bytes or more that is in
the game's file). Every patch is held to SIZE_CAP and all of them to TOTAL_CAP: past either, the tool stops and says
which. extracted-assets/ and romfs/ are made of the game: git-ignored, never shipped from here (C1 is open).

Only fixes that are the same for every seed of the cut's settings are here. Seed-dependent ones (Dampe's race words)
are not; the Kokiri Sword chest's is made as every seed of the cut has it (Chests: All shuffles it).
"""
import argparse
import collections
import hashlib
import json
import os
import re
import subprocess
import sys

MOD = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIZE_CAP = 64 << 10      # (one patch: the largest seen is well under this; a bigger one means a whole file rewritten)
TOTAL_CAP = 512 << 10    # (all of them)


def shop_bottles(R, raw):
    """Sell a whole bottle as an item, both at the availability gate and at checkout."""
    import io
    evfl = R.evfl_module()
    flow = evfl.EventFlow()
    # Way 1 validates both kind switches and inserts the empty-bottle comparison.
    flow.read(R.shop_bottle_flow(raw))
    events = flow.flowchart.events
    for stage in ("available", "sold"):
        base, = (e for e in events if e.name == "WillowShopBottle_" + stage)
        previous = base
        # HalfMilk, potions and other refills still use the original container check.
        for suffix in ("Letter", "Milk"):
            event = evfl.Event()
            event.name = base.name + "_" + suffix
            event.data = evfl.SwitchEvent()
            event.data.actor.v = base.data.actor.v
            event.data.actor_query.v = base.data.actor_query.v
            event.data.params = evfl.Container()
            event.data.params.data.update(base.data.params.data, Value="Item_Bottle_" + suffix)
            for value in (0, 1):
                event.data.cases[value] = evfl.util.RequiredIndex()
                event.data.cases[value].v = previous.data.cases[value].v
            previous.data.cases[1].v = event
            events.append(event)
            previous = event
    result = io.BytesIO()
    flow.write(result)
    return result.getvalue()


def fixes(R, market_maps, forest_maps, cut, push_packs=None):
    """[(name, [romfs paths], fn(files) -> {path: new bytes})] in main()'s order (rando_seed.py at ef7532a2, its line
    numbers below); `files` maps a path to its bytes now, so a later fix of one file works on what the earlier made
    (Dm_SY_BancChangeArrive: goron_arrival, zora_order, zora_heal; MiniGame_BombchuBowling: bowling_order, chu_flows;
    the Market's maps: door_away, bombchu). `cut`: the cut's settings (mod/src/fixed.ts), for the fixes a setting asks."""
    one = lambda path, f: (lambda fs: {path: f(fs[path])})
    ageless = ((1 if cut["rando_ageless"] in (1, 2) else 0) | (2 if cut["rando_ageless"] == 2 or cut["rando_ageless_items"] == 1 else 0) |
               (4 if cut["rando_ageless_tunics"] == 1 else 0))   # (13724)
    if ageless & 4:
        raise SystemExit("either age's tunics (rando_ageless_tunics 1) need young Link's tunic packs: not made by this tool")
    def forest(fs):   # (15085: fix() on every chest map file; FIXES' placements are in the Forest Temple's)
        out = {rel: R.fix(fs[rel]) for rel in forest_maps}
        out = {rel: d for rel, d in out.items() if d is not None}
        if not out:
            raise ValueError("no Forest Temple map file has FIXES' placements")
        return out
    away = cut["rando_open_door"] == 1   # (13738: a.open_door; 2 is DOOR_SONG, a.door_song: Sheik alone, door=a.open_door)
    def door(fs):   # (16038: the Door of Time out of the way (Open Door of Time only), Sheik aside, in every Market file that has them)
        out, doors, sheiks = {}, 0, 0
        for rel in market_maps:
            if R.DOOR_ACTOR.encode() not in fs[rel] and R.DOOR_SHEIK.encode() not in fs[rel]:
                continue
            new, count, aside = R.door_away(fs[rel], door=away)
            if new is not None:
                out[rel], doors, sheiks = new, doors + count, sheiks + aside
        if bool(doors) != away or not sheiks:
            raise ValueError("the Door of Time: %d doors, %d Sheiks found in the Market's map files" % (doors, sheiks))
        return out
    def bombchu(fs):
        out = {}
        for rel in R.CHU_LOGIC:
            data = fs[rel]
            if rel == R.BOMBCHU_DOOR_LOGIC:
                data = R.bombchu_door_open(data)
            out[rel] = R.ainb_exp_swap(data)
        done = 0
        for rel in market_maps:
            if "_Child_" not in rel or R.BOMBCHU_QUEST.encode() not in fs[rel]:
                continue
            new, count = R.bombchu_presence(fs[rel])
            if new is not None:
                out[rel] = new
                done += count
        if done != 3:
            raise ValueError("the Bombchu Shop: %d of its keeper, music and sign found, not 3" % done)
        return out
    def tree(fs):
        out = {rel: R.water_wall_out(fs[rel], R.TREE_WALL) for rel in R.TREE_WALL_FILES}
        out.update({rel: R.baked_climb_hook(fs[rel]) for rel in R.BAKED_TREE_FILES})
        return out
    def deku(fs):
        new, hashes = R.deku_mouth_open(fs[R.DEKU_MOUTH_FILES[0]], fs[R.DEKU_MOUTH_FILES[1]])
        return {R.DEKU_MOUTH_FILES[0]: new, R.DEKU_MOUTH_CELL: R.deku_mouth_bodies(fs[R.DEKU_MOUTH_CELL], hashes)}
    def fire(fs):
        return {rel: R.ainb_fix_inputs(fs[rel], "Logic_Delete" if rel in R.FIRE_GORONS else "Unlock",
                                       "ActorLogicNpc" if rel in R.FIRE_GORONS else "ActorLogicTreasureBox",
                                       2 if rel in R.FIRE_GORONS else 1) for rel in R.FIRE_GORONS + R.FIRE_CHESTS}
    bombs = ["Pack/Actor/%s.pack.zs" % n for n in R.BOMB_PACKS]
    flow = lambda n: "%s/%s.bfevfl.zs" % (R.GIFT_FLOWS, n)
    scene = lambda n: "%s/%s.bfevfl.zs" % (R.SCENE_FLOWS, n)
    quest_names = [l[0] for l in R.QUEST_LATE] + [R.QUEST_ORDER[0], R.QUEST_MAKE[0]]
    darunia = [(flow(R.DARUNIA_LATE[0]), R.DARUNIA_LATE[0]), (scene(R.DARUNIA_ORDER[0]), R.DARUNIA_ORDER[0])]
    out = [
        ("forest_warp", list(forest_maps), forest),                                                      # 15085
        ("potion_errand", [R.POTION_FLOW], one(R.POTION_FLOW, R.potion_errand_skip)),                   # 15316
        ("era_sword", [R.ERA_FLOW], one(R.ERA_FLOW, lambda d: R.era_sword_fix(d, bool(cut["rando_master_sword"])))),   # 15324
        ("goron_arrival", [R.ARRIVE_FLOW], one(R.ARRIVE_FLOW, R.goron_arrival_fix)),                    # 15332
        ("cucco", [R.CUCCO_FLOW, R.CUCCO_LOGIC], lambda fs: {R.CUCCO_FLOW: R.cucco_flow_one(fs[R.CUCCO_FLOW]),
                                                         R.CUCCO_LOGIC: R.cucco_logic_one(fs[R.CUCCO_LOGIC])}),   # 15339, 16747
        ("fountains", [R.FOUNTAIN_FLOW], one(R.FOUNTAIN_FLOW, R.fountains_open)),                       # 15345
    ]
    if cut["rando_castle_guards"]:   # (15350: one who spots young Link goes back to his post)
        out.append(("castle_guards", [R.GUARDS_FLOW], one(R.GUARDS_FLOW, R.castle_guards_pass)))
    if cut["rando_gerudo_guards"]:   # (15358)
        out.append(("gerudo_guards", [R.GERUDO_GUARDS_FLOW], one(R.GERUDO_GUARDS_FLOW, R.gerudo_guards_pass)))
    # (15366, epona_song: not here: it adds a flow file of its own, EPONA_OWN_FLOW, which an asset patch cannot)
    out += [
        # (15898-15935: either age's items, the pouch table's age marks (rando_ageless), then Zelda's Letter in a slot
        #  of its own, every seed (LETTER_SLOT): the egg and the chicken stay choosable with the letter held)
        ("pouch", [R.AGELESS_TABLE], one(R.AGELESS_TABLE, lambda data: R.pouch_letter_slot(
            R.pouch_ageless(data, R.ageless_actors(ageless))[0] if ageless else data))),
    ]
    if cut["rando_open_door"] in (1, 2):   # (16027: a.open_door or a.door_song)
        out.append(("door_away", list(market_maps), door))                                              # 16038
    out += [
        ("bombchu", list(R.CHU_LOGIC) + list(market_maps), bombchu),                                    # 16064
        ("water_gate", [R.WATER_WALL_FILE], one(R.WATER_WALL_FILE, R.water_wall_out)),                  # 16105
        ("lake_tree", list(R.TREE_WALL_FILES) + list(R.BAKED_TREE_FILES), tree),                        # 16126
    ]
    if "InsideTheDekuTree" not in R.ADULT_DOORS_SHUT.get(cut["rando_adult_doors"], ()):   # (a.deku_shut: the setting keeps it shut)
        out.append(("deku_mouth", list(R.DEKU_MOUTH_FILES) + [R.DEKU_MOUTH_CELL], deku))                # 16142
    out += [
        ("sign_grotto", [R.SIGN_GROTTO_LOGIC], one(R.SIGN_GROTTO_LOGIC, R.sign_grotto_fix)),            # 16194
        ("bow_room", [R.BOW_ROOM_LOGIC], one(R.BOW_ROOM_LOGIC, R.bow_room_fix)),                        # 16202
        ("fire_gorons", list(R.FIRE_GORONS + R.FIRE_CHESTS), fire),                                     # 16212
        # (16217, Shuffle Dampe's Hookshot: the tomb's logic reads the mod's flag RaceWon, which the entry keeps equal to
        # the prize's IsGet flag, so the same bytes serve every seed; the race's flow is a typed flow patch, src/race.ts)
        ("dampe_race", list(R.DAMPE_LOGIC), lambda fs: {rel: R.ainb_exp_swap(fs[rel], "IsGet." + R.HOOK, race_won_flag()) for rel in R.DAMPE_LOGIC}),
        ("drawbridge", [R.DRAWBRIDGE_FILE], lambda fs: {R.DRAWBRIDGE_FILE: R.drawbridge_rupees(fs[R.DRAWBRIDGE_FILE])[0]}),   # 16239
        ("chu_limit", [POUCH_INFO], one(POUCH_INFO, R.chu_limit)),                                       # 16253 (every seed)
    ]
    if cut["rando_fast_push"]:   # (16290: each pack that holds a block's push curve, found in the seed maker's copy)
        if push_packs is None:
            raise SystemExit("fast_push (rando_fast_push 1) needs --romfs: the packs with a block's push curve are found there")
        def push(fs):
            out = {}
            for rel in push_packs:
                parts, done = R.sarc_read(fs[rel]), 0
                for prm in R.FAST_PUSH_PARAMS:
                    part = R.FAST_PUSH_PART % prm
                    new = R.fast_push_param(parts[part]) if part in parts else None
                    if new is not None:
                        parts[part], done = new, done + 1
                if done:
                    out[rel] = R.sarc_write(parts)
            if not out:
                raise ValueError("no pack with a block's push curve")
            return out
        out.append(("fast_push", list(push_packs), push))
    out += [
        ("bomb_lift", bombs, lambda fs: {rel: R.bomb_lift(fs[rel]) for rel in bombs}),                  # 16325
        ("quest_order", [flow(n) for n in quest_names], lambda fs: {flow(n): R.quest_order_flow(fs[flow(n)], n) for n in quest_names}),   # 16587
        ("darunia_late", [p for p, _ in darunia], lambda fs: {p: R.darunia_late_flow(fs[p], n) for p, n in darunia}),   # 16597
        ("zora_order", [scene(n) for n in R.ZORA_ORDER[0]], lambda fs: {scene(n): R.zora_order_flow(fs[scene(n)], n) for n in R.ZORA_ORDER[0]}),   # 16607
        ("zora_heal", [scene(n) for n, _ in R.ZORA_HEAL[0]], lambda fs: {scene(n): R.zora_heal_flow(fs[scene(n)], n) for n, _ in R.ZORA_HEAL[0]}),   # 16618
    ]
    for on, rel, saver in (("rando_any_fish", R.FISH_FLOW, "fish"), ("rando_skull_kid_fast", R.SKULL_KID_FLOW, "skull kid"),
                           ("rando_archery_wins", R.GALLERY_FLOW, "gallery"), ("rando_archery_wins", R.HORSE_ARCHERY_FLOW, "horse")):
        if cut[on]:   # (16624: the time savers, qol_flow; the tower's (rando_skip_tower) moves an anchor too: not here)
            out.append(("qol_" + saver.replace(" ", "_"), [rel], one(rel, lambda d, w=saver: R.qol_flow(d, w))))
    if cut["rando_skip_tower"]:
        raise SystemExit("rando_skip_tower 1: the tower's anchor (tower_anchor) is not made by this tool")
    out.append(("bowling_order", [R.BOWLING_FLOW], one(R.BOWLING_FLOW, R.bowling_order_flow)))       # 16647
    # (16655, bowling_out: not made yet. Its table row's SubFlowList is served by a typed rows patch, but its BgmNameList,
    #  a field the row lacks, is not added by a rows `set` (seen in the game 2026-12-12: 1 of 2 row ops served), and
    #  without the whole row the game may never begin the round's ending (bowling_out_rows' FOUND note): left to stage E)
    if cut["rando_archery_wins"] and BOWLING_OUT:   # (a round out of Bombchus is won, and its row of the analyzed table)
        out.append(("bowling_out", [R.BOWLING_FLOW, R.EVENT_TABLES[1]], lambda fs: {
            R.BOWLING_FLOW: R.bowling_out_flow(fs[R.BOWLING_FLOW]), R.EVENT_TABLES[1]: R.bowling_out_rows(fs[R.EVENT_TABLES[1]])}))
    if cut["rando_skip_intro"]:   # (16742: a new game starts without its two opening cutscenes)
        out.append(("opening_skip", [R.OPENING], one(R.OPENING, R.opening_skip)))
    if cut["rando_open_door"] in (1, 2):   # (16751: a.open_door or a.door_song)
        out.append(("sword_prompt", [R.SWORD_PROMPT_LOGIC], one(R.SWORD_PROMPT_LOGIC, R.sword_prompt_open)))   # 16753
    out.append(("kokiri_sword_chest", [R.SWORD_FLOW], one(R.SWORD_FLOW, R.sword_chest_plain)))          # 16760
    chu = [rel for rel, _ in R.CHU_FLOWS]
    def chu_flows(fs):   # (16832: every seed, on what the steps above made)
        now = dict(fs)
        for rel, event in R.CHU_FLOWS:
            now[rel] = R.flow_switch_yes(now[rel], event)
        return {rel: now[rel] for rel in chu}
    out.append(("chu_flows", chu, chu_flows))
    if cut["rando_quests"]:
        bag = sorted({rel for rel, _ in R.GORON_BAG_FLOWS})
        def goron_bag(fs):   # (16839)
            now = dict(fs)
            for rel, event in R.GORON_BAG_FLOWS:
                now[rel] = R.flow_switch_yes(now[rel], event, "EventQueryIsGameDataBool", R.GORON_BAG_FLAG, R.GORON_BAG_USES)
            return {rel: now[rel] for rel in bag}
        out.append(("goron_bag", bag, goron_bag))
    if cut["rando_shops"]:
        out.append(("shop_bottles", [R.SHOP_FLOW], one(R.SHOP_FLOW, lambda raw: shop_bottles(R, raw))))
    return out


BOWLING_OUT = True   # (its row put back whole by tools/qol_fixes.py's typed rows: remove, then add from the winner's row)
TYPED_ROWS = ("RSDB/GameAnalyzedEventInfo.Product.111.rstbl.byml",)   # (bowling_out_rows: its asset patch is most of the table)


def json_of(v):
    """a BYML value as plain JSON (a typed patch's value)"""
    if v[0] == "array":
        return [json_of(x) for x in v[1]]
    if v[0] == "dict":
        return {k: json_of(x) for k, x in v[1].items()}
    return value_of(v)[0]


def row_ops(R, old, new):
    """set ops (by row key) turning the table `old` into `new`: each changed field of a row a whole value"""
    rows = lambda t: {r[1]["__RowId"][1]: r[1] for r in R.byml_parse(t)[0][1] if r[0] == "dict" and "__RowId" in r[1]}
    a, b = rows(old), rows(new)
    if set(a) != set(b):
        raise ValueError("rows added or taken out: not written here")
    ops = []
    for key in sorted(b):
        for field in b[key]:
            if a[key].get(field) != b[key][field]:
                ops.append({"op": "set", "key": key, "path": field, "value": json_of(b[key][field])})
        if set(a[key]) - set(b[key]):
            raise ValueError("%s: a field taken out: not written here" % key)
    return ops


def typed_map(rel):
    """a map's placement file: written as a typed patch of placements (by hash), not an asset patch (Python writes its
    BYML anew, so an asset patch is most of the file)"""
    return rel.startswith("Banc/") and plain(rel).endswith(".bcett.byml")


SCALAR = {0xD0: "bool", 0xD1: "int", 0xD2: "float", 0xD3: "uint", 0xD4: "int64", 0xD5: "uint64", 0xD6: "double"}


def value_of(v):
    """a BYML leaf as a patch op's value and type"""
    import struct
    if v[0] == "string":
        return v[1], "string"
    t = SCALAR.get(v[0])
    if t is None:
        raise ValueError("a value of BYML type %r: not written here" % (v[0],))
    fmt = {"bool": "<I", "int": "<i", "float": "<f", "uint": "<I", "int64": "<q", "uint64": "<Q", "double": "<d"}[t]
    x = struct.unpack(fmt, v[1])[0]
    return (x != 0 if t == "bool" else x), t


def leaf_ops(hh, path, old, new, R):
    """set ops (by the placement's hash) turning a placement's value `old` into `new`: changed leaves of the same
    shape. A dictionary key taken out is refused, but for the placement's own Presence (bombchu_presence takes it out
    so the actor is there from the start): its FlagName becomes ALWAYS_EXP, the formula the flag patch makes always
    true, which says the same and is by hash (an index of the Actors array would move with any other change)."""
    if old == new:
        return []
    if old[0] == "dict" and new[0] == "dict":
        ops = []
        for k in old[1]:
            if k not in new[1]:
                if path == [] and k == "Presence" and old[1][k][0] == "dict" and "FlagName" in old[1][k][1]:
                    # (an always-true formula means "always there" only for a Presence not negated: a negated one would
                    #  mean "never", not Python's removal)
                    neg = old[1][k][1].get("IsNegation")
                    if neg is not None and value_of(neg)[0]:
                        raise ValueError("%s: a negated Presence taken out: its FlagName made always true would hide it" % hh)
                    ops.append({"op": "set", "hash": hh, "path": "Presence/FlagName", "value": R.ALWAYS_EXP, "type": "string"})
                    continue
                raise ValueError("%s: %s taken out: not written here" % (hh, "/".join(path + [k])))
        for k in new[1]:
            if k not in old[1]:
                raise ValueError("%s: %s added: not written here" % (hh, "/".join(path + [k])))
            ops += leaf_ops(hh, path + [k], old[1][k], new[1][k], R)
        return ops
    if old[0] == "array" and new[0] == "array" and len(old[1]) == len(new[1]):
        return [op for i, (a, b) in enumerate(zip(old[1], new[1])) for op in leaf_ops(hh, path + [str(i)], a, b, R)]
    if old[0] == new[0] and (old[0] == "string" or old[0] in SCALAR):
        value, t = value_of(new)
        return [{"op": "set", "hash": hh, "path": "/".join(path), "value": value, "type": t}]
    raise ValueError("%s: %s changed shape: not written here" % (hh, "/".join(path)))


def placement_ops(R, was, now):
    """placements patch ops turning the map BYML `was` into `now`, all by hash: placements removed, added (Gyaml,
    Translate, Rotate, Scale, SRTHash: what a placements add takes) and values changed in one (set by path, see
    leaf_ops). Anything else is refused."""
    import struct
    a, _ = R.byml_parse(was)
    b, _ = R.byml_parse(now)
    for k in set(a[1]) | set(b[1]):
        if k != "Actors" and a[1].get(k) != b[1].get(k):
            raise ValueError("its %s changed: not a placements patch" % k)
    h = lambda x: "0x%016x" % struct.unpack("<Q", x[1]["Hash"][1])[0]
    A = collections.OrderedDict((h(x), x) for x in a[1]["Actors"][1])
    B = collections.OrderedDict((h(x), x) for x in b[1]["Actors"][1])
    f32 = lambda v: [struct.unpack("<f", e[1])[0] for e in v[1]]
    ops = []
    for hh in A:
        if hh not in B:
            ops.append({"op": "remove", "hash": hh})
    for hh, x in B.items():
        if hh in A:
            ops += leaf_ops(hh, [], A[hh], x, R)
            continue
        value = {}
        for k, v in x[1].items():
            if k in ("Hash", "Phive"):
                if k == "Phive" and v != ("dict", {"Placement": ("dict", {"ID": x[1]["Hash"]})}):
                    raise ValueError("%s: a Phive other than its ID" % hh)
                continue
            if k == "Gyaml":
                value[k] = v[1]
            elif k in ("Translate", "Rotate", "Scale"):
                value[k] = f32(v)
            elif k == "SRTHash":
                value[k] = struct.unpack("<I", v[1])[0]
            else:
                raise ValueError("%s: a %s not written here" % (hh, k))
        ops.append({"op": "add", "hash": hh, "value": value})
    return ops


def ops_check(R, was, now, ops):
    """the ops applied to `was` as Longshot applies them (apply.rs: remove, set by path, add appended) give `now`, but
    for a Presence taken out (leaf_ops): there its FlagName is ALWAYS_EXP. Raises ValueError when not."""
    import copy
    import struct
    a, _ = R.byml_parse(was)
    b, _ = R.byml_parse(now)
    actors = copy.deepcopy(a[1]["Actors"][1])
    h = lambda x: "0x%016x" % struct.unpack("<Q", x[1]["Hash"][1])[0]
    pack = {"bool": "<I", "int": "<i", "float": "<f", "uint": "<I", "int64": "<q", "uint64": "<Q", "double": "<d"}
    for op in ops:
        at = next((i for i, x in enumerate(actors) if h(x) == op["hash"]), None)
        if op["op"] == "remove":
            del actors[at]
        elif op["op"] == "set":
            node = actors[at]
            parts = op["path"].split("/")
            for k in parts[:-1]:
                node = node[1][int(k)] if node[0] == "array" else node[1][k]
            last = int(parts[-1]) if node[0] == "array" else parts[-1]
            old = node[1][last]
            node[1][last] = (old[0], op["value"] if op["type"] == "string" else struct.pack(pack[op["type"]], int(op["value"]) if op["type"] == "bool" else op["value"]))
        else:
            want = next(x for x in b[1]["Actors"][1] if h(x) == op["hash"])
            actors.append(want)   # (its fields were each checked by placement_ops)
    def strip(x):   # (Python's: Presence taken out; ours: Presence always true)
        if x[0] == "dict" and "Presence" in x[1] and x[1]["Presence"][0] == "dict" and x[1]["Presence"][1].get("FlagName") == ("string", R.ALWAYS_EXP):
            d = collections.OrderedDict((k, v) for k, v in x[1].items() if k != "Presence")
            return ("dict", d)
        return x
    got = [strip(x) for x in actors]
    if got != b[1]["Actors"][1]:
        bad = next((h(x) for x, y in zip(got, b[1]["Actors"][1]) if x != y), "the count %d, not %d" % (len(got), len(b[1]["Actors"][1])))
        raise ValueError("the typed ops do not give Python's file: %s" % bad)


COMFORT_FLOWS = {"goron_bag": "ShuffleQuests", "shop_bottles": "ShuffleShops",
                 "castle_guards": "CastleGuards",
                 "kokiri_sword_chest": "ReplaceKokiriSword",
                 "qol_fish": "AnyFish", "qol_skull_kid": "FastSkullKid", "qol_gallery": "ArcheryWins",
                 "qol_horse": "ArcheryWins", "bowling_out": "ArcheryWins", "opening_skip": "SkipOpening"}


def night_variant(R, files, output):
    """Keep the stock utility in the same pack. Off selects it and a game-file alias."""
    pack, src = R.SKULLTULA_PACK, R.NIGHT_SKULLTULA_LOGIC
    stock = R.sarc_read(files[pack])
    parts = R.sarc_read(output[pack])
    ai = "AI/WWNightGold.utility.root.ainb"
    if ai in parts or parts[R.SKULLTULA_AI] != R.skulltula_ai_day(stock[R.SKULLTULA_AI]):
        raise ValueError("unexpected Gold Skulltula utility")
    parts[ai] = stock[R.SKULLTULA_AI]
    output[pack] = R.sarc_write(parts)
    def change(path, value):
        return {"op":"set", "path":path, "value":value}
    def patch(target, ops):
        return {"target":target, "description":"Willow Woods: night Skulltulas", "ops":ops}
    bsa, = [p for p in parts if p.startswith("Component/BSAParam/") and R.SKULLTULA_AI[3:-1].encode() in parts[p]]
    utility = R.byml_parse(parts[bsa])[0][1]["UtilityAinPath"][1]
    if not utility.endswith("/" + R.SKULLTULA_AI[3:-1]):
        raise ValueError("unexpected utility path")
    select = patch(bsa, [change("UtilityAinPath", utility.rsplit("/",1)[0] + "/" + ai[3:-1])])
    alias = "Logic/WWNightGold.logic.module.ainb"
    maps = []
    for path, data in files.items():
        if not path.startswith("Banc/") or src[6:-1].encode() not in data:
            continue
        groups = R.byml_parse(data)[0][1]["AiGroups"][1]
        ops = []
        for i, group in enumerate(groups):
            old = group[1].get("Logic", ("string",""))[1]
            if old.endswith("/" + src[6:-1]):
                ops.append(change(f"AiGroups/{i}/Logic", old.rsplit("/",1)[0] + "/" + alias[6:-1]))
        if ops:
            maps.append(patch(path, ops))
    if len(maps) != 18 or sum(len(t["ops"]) for t in maps) != 30:
        raise ValueError("unexpected night Skulltula groups")
    return {"pack":pack, "ai":ai, "from":src, "to":alias, "maps":maps, "select":select,
            "utilityHash":fnv(stock[R.SKULLTULA_AI]), "logicHash":fnv(files[src])}


def fnv(b):
    h = 0x811c9dc5
    for c in b:
        h = ((h ^ c) * 0x01000193) & 0xFFFFFFFF
    return h


def push_ops(R, files):
    """Target a member in every pack that carries it. Reject conflicting copies."""
    members = {}
    for data in files.values():
        parts = R.sarc_read(data)
        for prm in R.FAST_PUSH_PARAMS:
            part = R.FAST_PUSH_PART % prm
            if part in parts and members.setdefault(part, parts[part]) != parts[part]:
                raise ValueError("different push curves for " + part)
    patches = []
    for target, raw in sorted(members.items()):
        new = R.fast_push_param(raw)
        if not new:
            continue
        curve = R.byml_parse(new)[0][1]["MoveSpeed"][1]
        ops = [{"op":"set", "path":"MoveSpeed/MaxX", "value":json_of(curve["MaxX"])}]
        ops.extend({"op":"set", "path":f"MoveSpeed/Data/{i}", "value":json_of(v)}
                   for i, v in enumerate(curve["Data"][1]) if i % 4 != 1)
        patches.append({"target":target, "description":"Willow Woods: faster block pushing", "ops":ops})
    if not patches:
        raise ValueError("no block push curves found")
    return patches


def comfort_flow(R, raw, enabled, key):
    """Keep both versions only where their edges or arguments differ."""
    import io
    ev = R.evfl_module()
    before, flow = ev.EventFlow(), ev.EventFlow()
    before.read(raw)
    flow.read(enabled)
    fc = flow.flowchart
    current = {e.name:e for e in fc.events}
    flag = race_won_flag().split(".")[0] + "." + key
    actor = next((a for a in fc.actors if a.identifier.name == "GameDataActor" and not a.identifier.sub_name), None)
    if actor is None:
        import copy
        actor = ev.Actor()
        actor.identifier = ev.ActorIdentifier("GameDataActor")
        actor.params = copy.deepcopy(fc.actors[0].params)
        actor.params.data["EventMemberCreateMethod"] = 0
        actor.concurrent_clips = fc.actors[0].concurrent_clips
        fc.actors.append(actor)
    query = next((q for q in actor.queries if q.v == "EventQueryIsGameDataBool"), None)
    if query is None:
        query = ev.common.StringHolder("EventQueryIsGameDataBool")
        actor.queries.append(query)

    def choice(on, off):
        gate = ev.Event()
        gate.name = f"WWChoice{len(fc.events)}"
        gate.data = d = ev.SwitchEvent()
        d.actor.v, d.actor_query.v = actor, query
        d.params = ev.Container()
        d.params.data.update(GameDataName=flag, Index=-1)
        for arm, dest in enumerate((on, off)):
            d.cases[arm] = ev.util.RequiredIndex()
            d.cases[arm].v = dest
        fc.events.append(gate)
        return gate

    def edges(d):
        yield from (getattr(d, k) for k in ("nxt", "join") if hasattr(d, k))
        yield from getattr(d, "forks", [])
        yield from getattr(d, "cases", {}).values()

    def shape(d):
        return (type(d), getattr(getattr(d, "params", None), "data", None),
                list(getattr(d, "cases", {})), [r.v.name if r.v else None for r in edges(d)])

    incoming = [ref for e in fc.events for ref in edges(e.data)]
    targets = dict(current)
    for old in before.flowchart.events:
        on = current[old.name]
        d = old.data
        if shape(d) == shape(on.data):
            continue
        if type(d) != type(on.data) or not isinstance(d, (ev.ActionEvent, ev.SwitchEvent)):
            raise ValueError("unexpected comfort change " + old.name)
        d.actor = on.data.actor
        if isinstance(d, ev.ActionEvent):
            d.actor_action = on.data.actor_action
        else:
            d.actor_query = on.data.actor_query
        targets[old.name] = choice(on, old)
        incoming.extend(edges(d))
        fc.events.append(old)
    for ref in incoming:
        if ref.v:
            ref.v = targets[ref.v.name]
    starts = {p.name:p.main_event.v for p in before.flowchart.entry_points}
    for p in fc.entry_points:
        on, off = p.main_event.v, starts[p.name]
        if on and off:
            a, b = targets[on.name], targets[off.name]
            p.main_event.v = a if a is b else choice(a, b)
        elif on is not off:
            raise ValueError("unexpected empty entry " + p.name)
    for old in before.flowchart.events:
        if targets[old.name] is not current[old.name]:
            old.name = "WWAlt" + old.name
    result = io.BytesIO()
    flow.write(result)
    return result.getvalue()


def race_won_flag():
    """The mod's content flag RaceWon's game name (Longshot's content.flag: M + FNV-1a 32 of the mod's id, mod.toml's)."""
    text = open(os.path.join(MOD, "mod.toml"), encoding="utf-8").read()
    m = re.search(r'^id\s*=\s*"([^"]+)"', text, re.M)
    if not m:
        sys.exit("mod.toml names no id")
    h = 0x811C9DC5
    for ch in m.group(1).encode("utf-8"):
        h = ((h ^ ch) * 0x01000193) & 0xFFFFFFFF
    return "M%08x.RaceWon" % h


POUCH_INFO = "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs"   # (Python's POUCH_TABLE, as the game names it)


def push_packs(R, romfs):
    """the actor packs that hold a block's push curve (FAST_PUSH_PARAMS), as Python finds them: read, never written"""
    folder = os.path.join(romfs, "Pack", "Actor")
    import zstandard as zs
    dicts = R.dictionaries(romfs, zs)
    out = []
    for n in sorted(os.listdir(folder)):
        if n.endswith(".pack.zs"):
            was = R.unpack(open(os.path.join(folder, n), "rb").read(), zs, dicts)
            if any((R.FAST_PUSH_PART % p).encode() in was for p in R.FAST_PUSH_PARAMS):
                out.append("Pack/Actor/" + n)
    return out


# the settings the fixes read: written into data/fixes.json ("cut"), and the entry and the content module refuse the fix data
# when the seed's settings differ (src/fixcheck.ts fixesMadeFor: a file made for Open Door of Time never serves a 2 seed)
CUT_KEYS = ("rando_open_door", "rando_quests", "rando_master_sword", "rando_adult_doors", "rando_ageless", "rando_ageless_items",
            "rando_ageless_tunics", "rando_castle_guards", "rando_gerudo_guards", "rando_fast_push", "rando_any_fish",
            "rando_skull_kid_fast", "rando_archery_wins", "rando_skip_tower", "rando_skip_intro", "rando_shops", "rando_skip_cutscenes",
            "rando_epona_song", "rando_soil_bottle", "rando_skulltulas_day")   # (the last three: stage E, tools/qol_fixes.py)


def qol():
    """tools/qol_fixes.py (stage E's fixes, and the event tables' typed rows; -I leaves this folder off the path)"""
    here = os.path.dirname(os.path.abspath(__file__))
    if here not in sys.path:
        sys.path.insert(0, here)
    import qol_fixes
    return qol_fixes


def lspatch():
    """tools/lspatch.py (the asset patches' writer: no stored run of 16 bytes in the game's file)"""
    qol()   # (puts this folder on the path)
    import lspatch
    return lspatch


def cut_settings():
    """the cut's settings as mod/src/fixed.ts has them: OWNER, then CUT_OFF's values"""
    import re
    text = open(os.path.join(MOD, "src", "fixed.ts"), encoding="utf-8").read()
    owner = text[text.index("export const OWNER"):text.index("};", text.index("export const OWNER"))]
    cut = text[text.index("export const CUT_OFF"):text.index("};", text.index("export const CUT_OFF"))]
    out = {k: int(v) for k, v in re.findall(r"(rando_\w+): (-?\d+)\b", owner)}
    out.update({k: int(v) for k, v in re.findall(r"(rando_\w+): \[(-?\d+),", cut)})
    for k in CUT_KEYS:
        if k not in out:
            sys.exit("fixed.ts: no %s found" % k)
    return out


def plain(rel):
    return rel[:-3] if rel.lower().endswith(".zs") else rel


def map_paths(map_list):
    """All served layers (worldread.ts mapFiles). QoL also needs maps outside Market and ForestTemple.
    The caller must supply the complete list for this build. The folder checks only catch obvious omissions.
    """
    if map_list is None:
        with open(os.path.join(MOD, "test", "local", "world.json"), encoding="utf-8") as source:
            world = json.load(source)
        if world is None:
            sys.exit("no reference world: supply --map-list or run tools/make_local.ts")
        return sorted(plain(f["rel"]) + ".zs" for f in world["files"])

    paths = set()
    with open(map_list, encoding="utf-8-sig") as source:
        for number, line in enumerate(source, 1):
            path = line.rstrip("\r\n")
            if not path:
                continue
            if not re.fullmatch(r"Banc/(?:[A-Za-z0-9_-]+/)+[A-Za-z0-9_-]+_(?:Static|Dynamic)\.bcett\.byml(?:\.zs)?", path):
                sys.exit(f"{map_list}:{number}: expected a relative Banc map layer path")
            paths.add(plain(path) + ".zs")
    for folder in ("Market", "ForestTemple"):
        if not any(path.startswith(f"Banc/{folder}/") for path in paths):
            sys.exit(f"{map_list}: missing Banc/{folder}/ maps")
    return sorted(paths)


def stock_paths(path):
    """Private beta proof for the verified input set only. The actor catalogue
    lists actors, not pack contents. Never silently guess on different inputs.
    The fix functions still read the actual packs via the player's builder.
    """
    with open(path, encoding="utf-8-sig") as source:
        lists = json.load(source)["lists"]
    maps = sorted({name for row in lists["maps"] for name in row["files"]})
    moving = re.compile(
        r"Enemy_Amos(?:_AlwaysRespawn)?|ForestTemple_MovableBox_Puzzle_Manager|"
        r"Obj_(?:[A-Za-z0-9]+_)?MovableBox_A_[0-9]+|"
        r"Obj_(?:AmosStatue|Goron_Statue|ShadowTemple_Statue|Tombstone)_A_[0-9]+"
    )
    packs = sorted("Pack/Actor/" + row["name"] + ".pack.zs" for row in lists["actors"]
                   if moving.fullmatch(row["name"]))
    for label, paths, known in (
        ("maps", maps, "453b0a30d884abd63396d9f79ee6c17940cce51113e733d99c92cb4f46d86747"),
        ("push packs", packs, "64613b7055092574369735d529e331f112124f502060c961530036cf98d56fe2"),
    ):
        if any("\n" in p or "\r" in p for p in paths) or hashlib.sha256("\n".join(paths).encode()).hexdigest() != known:
            sys.exit("unrecognized stock " + label + ": check game version and data lists")
    return maps, packs


def door_variants(R, original):
    """Only the per-file changes that differ between the three Door settings."""
    variants = {}
    for rel, data in sorted(original.items()):
        if not rel.startswith("Banc/Market/") or not typed_map(plain(rel)):
            continue
        if R.DOOR_ACTOR.encode() not in data and R.DOOR_SHEIK.encode() not in data:
            continue
        choices = {}
        for key in ("song", "open"):
            new, _, _ = R.door_away(data, door=key == "open")
            ops = [] if new is None else placement_ops(R, data, new)
            if ops:
                ops_check(R, data, new, ops)
            choices[key] = ops
        if choices["open"]:
            variants[plain(rel) + ".zs"] = choices
    if not any(x["song"] for x in variants.values()) or not any(len(x["open"]) > len(x["song"]) for x in variants.values()):
        raise ValueError("Missing Door of Time or Sheik map edits")
    return variants


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--builder", required=True)
    p.add_argument("--profile", required=True)
    p.add_argument("--map-list", help="UTF-8 list of all served maps instead of test/local/world.json, "
                   "one Banc/<folder>/<name>_Static or _Dynamic.bcett.byml path per line, optional .zs suffix")
    p.add_argument("--only", default="")
    p.add_argument("--list", action="store_true")
    p.add_argument("--romfs", default="", help="the seed maker's copy of the game's files (read only): where the packs with a "
                   "block's push curve are found (fast_push)")
    p.add_argument("--whole-files", action="store_true", help="make the files the game lacks too (epona_song's flow, "
                   "served whole: made from the game's flow, for this PC's tests only, never shipped)")
    p.add_argument("--stock-data", help="local mod data --lists maps,actors --json --out FILE from the tested build")
    o = p.parse_args()
    if o.stock_data and (o.map_list or o.romfs):
        p.error("--stock-data replaces both --map-list and --romfs")
    if o.stock_data and not o.list and any(os.path.lexists(os.path.join(MOD, d)) for d in ("romfs", "extracted-assets")):
        p.error("use a fresh staging tree for --stock-data")
    sys.path.insert(0, o.rando)
    import rando_seed as R
    if o.stock_data:
        maps, packs = stock_paths(o.stock_data)
    else:
        maps = map_paths(o.map_list)
        packs = push_packs(R, o.romfs) if o.romfs else None
    market = [path for path in maps if path.startswith("Banc/Market/")]
    forest = [path for path in maps if path.startswith("Banc/ForestTemple/")]
    cut = cut_settings()
    # The private beta proof still exports placement 68. Its runtime expects
    # the original shop flow and the original set of manifest settings.
    keys = CUT_KEYS
    with open(os.path.join(MOD, "mod.toml"), encoding="utf-8") as manifest:
        if 'id = "noLogic"' not in manifest.read():
            keys = tuple(k for k in keys if k != "rando_shops")
            cut["rando_shops"] = 0
    todo = fixes(R, market, forest, cut, packs)
    todo = qol().merge(todo, qol().entries(R, cut, maps, o.whole_files))   # (stage E's)
    if o.list:
        for name, paths, _ in todo:
            print(name, len(paths), "files")
        return
    only = set(filter(None, o.only.split(",")))
    # the mod's patches made before are set aside while it runs (extract reads a file as the mod serves it: with its
    # patch, a fix would start from its own output); a whole run makes them anew, else they come back as they were
    import shutil, tempfile
    romfs = os.path.join(MOD, "romfs")
    if os.path.isdir(os.path.join(romfs, "romfs")):
        sys.exit("%s holds a romfs folder of its own (a run's patches put back inside it?): sort it out by hand first" % romfs)
    aside = tempfile.mkdtemp(prefix="make_fixes-romfs-")
    ok = False
    try:
        if os.path.isdir(romfs):
            shutil.move(romfs, os.path.join(aside, "romfs"))
        run(o, R, todo, only, {k: cut[k] for k in keys})
        ok = not only
    finally:
        if ok:
            shutil.rmtree(aside, ignore_errors=True)
        elif os.path.isdir(os.path.join(aside, "romfs")):
            shutil.rmtree(romfs, ignore_errors=True)
            shutil.move(os.path.join(aside, "romfs"), romfs)
            shutil.rmtree(aside, ignore_errors=True)


def run(o, R, todo, only, made_for):
    """Extract, apply typed and asset changes, and write preparation metadata."""
    with open(os.path.join(MOD, "mod.toml"), encoding="utf-8") as manifest:
        comfort = 'id = "fastPush"' in manifest.read()
    night = None
    pushes = []
    def builder(*args):
        result = subprocess.run([o.builder, "--profile", o.profile, "--output", "text", "mod", "asset", *args, "--mod", MOD],
                                capture_output=True, text=True, encoding="utf-8", errors="replace")
        if o.stock_data:
            print(result.stdout, end="", flush=True)
            print(result.stderr, end="", file=sys.stderr, flush=True)
        return result
    now = {}   # path -> bytes as the fixes so far made them
    orig = {}  # path -> the game's bytes (the map files written as typed patches)
    for name, paths, fn in todo:
        if only and name not in only:
            continue
        need = [plain(x) for x in paths if plain(x) not in now]
        if need:
            r = builder("extract", "--force", *need)
            if r.returncode != 0:
                sys.exit("%s: extract: %s" % (name, (r.stdout + r.stderr).strip()[-600:]))
        fs = {}
        for x in paths:
            if plain(x) not in now:
                with open(os.path.join(MOD, "extracted-assets", *plain(x).split("/")), "rb") as f:
                    now[plain(x)] = f.read()
                orig[plain(x)] = now[plain(x)]
            fs[x] = now[plain(x)]
        try:
            if comfort and name == "fast_push":
                pushes = push_ops(R, fs)
                out = {}
            else:
                out = fn(fs)
            if comfort and name == "skulltulas_day":
                night = night_variant(R, fs, out)
            if comfort and name in COMFORT_FLOWS:
                p = paths[0]
                out[p] = comfort_flow(R, fs[p], out[p], COMFORT_FLOWS[name])
        except (ValueError, KeyError, IndexError) as e:
            sys.exit("%s: %s" % (name, e))
        for x, data in out.items():
            now[plain(x)] = data
            with open(os.path.join(MOD, "extracted-assets", *plain(x).split("/")), "wb") as f:
                f.write(data)
        print("%s: %d file%s changed" % (name, len(out), "" if len(out) == 1 else "s"))
    # the map files: typed patches (data/fixes_typed.json, read by the content module), their copies the game's again
    typed = []
    for rel in sorted(now):
        if typed_map(rel) and now[rel] != orig[rel]:
            try:
                ops = placement_ops(R, orig[rel], now[rel])
                ops_check(R, orig[rel], now[rel], ops)
            except ValueError as e:
                sys.exit("%s: %s" % (rel, e))
            target = rel + ".zs"
            typed.append({"target": target, "description": "Willow Woods: map fixes", "placements": ops})
            with open(os.path.join(MOD, "extracted-assets", *rel.split("/")), "wb") as f:
                f.write(orig[rel])
            print("%s: %d placement ops (typed: %s)" % (rel, len(ops), ", ".join("%d %s" % (n, k) for k, n in sorted(collections.Counter(o["op"] for o in ops).items()))))
    for rel in sorted(now):
        if rel in TYPED_ROWS and rel not in qol().TYPED_TABLES and now[rel] != orig[rel]:
            try:
                ops = row_ops(R, orig[rel], now[rel])
            except (ValueError, KeyError, IndexError) as e:
                sys.exit("%s: %s" % (rel, e))
            typed.append({"target": rel + ".zs", "description": "Willow Woods: table rows", "rows": ops})
            with open(os.path.join(MOD, "extracted-assets", *rel.split("/")), "wb") as f:
                f.write(orig[rel])
            print("%s: %d row ops (typed): %s" % (rel, len(ops), "; ".join("%s %s" % (o["key"], o["path"]) for o in ops)))
    def put_back(rel, data):
        with open(os.path.join(MOD, "extracted-assets", *rel.split("/")), "wb") as f:
            f.write(data)
    try:   # (the event tables: typed rows patches, checked against Python's; the files the game lacks: whole, tools/qol_fixes.py)
        typed += qol().typed_rows(R, now, orig, put_back)
    except (ValueError, KeyError, IndexError) as e:
        sys.exit("table rows: %s" % e)
    new_files = qol().place_new(now, os.path.join(MOD, "romfs"), os.path.join(MOD, "extracted-assets"))
    if not only:   # (--only is a trial: the mod's files are written by a whole run alone)
        with open(os.path.join(MOD, "data", "fixes_typed.json"), "w", encoding="utf-8") as f:
            json.dump(typed, f)
    owner = {}
    for name, paths, _ in todo:
        if not only or name in only:
            for x in paths:
                owner.setdefault(plain(x), set()).add(name)
    r = builder("diff")
    if r.returncode != 0:
        sys.exit("diff: %s" % (r.stdout + r.stderr).strip()[-600:])
    # (`mod asset diff` finds which files changed and names their patches; each patch is then written again by
    #  tools/lspatch.py, which matches every 16-byte window of the game's file, not only its aligned blocks: no
    #  stored run of 16 bytes or more also occurs in the game's file, as required for the mods index. The same result,
    #  checked: it applies to the game's file to make the file as the fixes made it.)
    patches = {}
    for d, _, names in os.walk(os.path.join(MOD, "romfs")):
        for n in names:
            if n.endswith(".lspatch"):
                full = os.path.join(d, n)
                rel = os.path.relpath(full, os.path.join(MOD, "romfs")).replace(os.sep, "/")[:-len(".lspatch")]
                if plain(rel) not in orig:
                    sys.exit("%s: a patch of a file no fix read: its game file is not at hand to write it again" % rel)
                with open(os.path.join(MOD, "extracted-assets", *plain(rel).split("/")), "rb") as f:
                    made = f.read()
                try:
                    data = lspatch().make(orig[plain(rel)], made)
                    with open(full, "rb") as f:
                        if lspatch().apply(orig[plain(rel)], f.read()) != made:   # (diff's own, of the same files)
                            raise ValueError("`mod asset diff`'s patch makes another file")
                except ValueError as e:
                    sys.exit("%s: %s" % (rel, e))
                with open(full, "wb") as f:
                    f.write(data)
                patches[plain(rel)] = (full, len(data), rel)
    # (a fix with a patch over the cap is left out whole: its map file's BYML is written anew, every offset moved, so
    #  the patch is most of the file; such a fix needs a typed patch of the file's keys instead)
    over = {}
    for rel, (_, size, _) in patches.items():
        if size > SIZE_CAP:
            for name in owner.get(rel, ()):
                over.setdefault(name, []).append("%s %d bytes" % (rel, size))
    dropped = set()
    for rel in list(patches):
        if owner.get(rel, set()) & set(over):
            os.remove(patches[rel][0])
            os.remove(os.path.join(MOD, "extracted-assets", *rel.split("/")))
            dropped.add(rel)
            del patches[rel]
    for name, why in sorted(over.items()):
        print("LEFT OUT %s: over the cap of %d a patch (%s): needs a typed patch" % (name, SIZE_CAP, "; ".join(why)))
    total = sum(size for _, size, _ in patches.values())
    if total > TOTAL_CAP:
        sys.exit("the patches: %d bytes, over the cap of %d" % (total, TOTAL_CAP))
    if comfort and not only and (not pushes or set(COMFORT_FLOWS).intersection(over)
                                or not set(COMFORT_FLOWS).issubset({n for rel in patches for n in owner.get(rel, ())})):
        sys.exit("Missing a switchable comfort patch")
    kept = sorted({n for rel in list(patches) + [plain(t["target"]) for t in typed] for n in owner.get(rel, ())})
    print("patches: %d files, %d bytes in all (cap %d; %d a patch); fixes in: %s" % (len(patches), total, TOTAL_CAP, SIZE_CAP, ", ".join(kept)))
    # what each patched file is served as (the entry reads it back: its length and FNV-1a 32, src/fixcheck.ts)
    if night and (plain(night["pack"]) not in patches or plain(night["from"]) not in patches):
        sys.exit("Missing night Skulltula patch")
    assets = {}
    for rel, (_, _, served) in sorted(patches.items()):
        with open(os.path.join(MOD, "extracted-assets", *rel.split("/")), "rb") as f:
            data = f.read()
        assets[served] = [len(data), fnv(data)]
    for served, data in sorted(new_files.items()):   # (stage E's files the game lacks, whole)
        assets[served] = [len(data), fnv(data)]
    # (the game's copies go once the patches are made: the mod's folder holds none, as `mod check` of a release asks)
    import shutil
    shutil.rmtree(os.path.join(MOD, "extracted-assets"), ignore_errors=True)
    if not only:
        with open(os.path.join(MOD, "data", "fixes.json"), "w", encoding="utf-8") as f:
            json.dump({"questFlow": comfort, "shopFlow": comfort, "guardFlow": comfort, "swordFlow": comfort, "night": night, "comfort": {"push": pushes, "bowling": R.BOWLING_OUT_EVENT} if comfort else None,
                       "doors": door_variants(R, orig), "fixes": kept, "left_out": sorted(over), "bytes": total, "typed": len(typed),
                       "ops": sum(len(t.get("placements", ())) + len(t.get("rows", ())) for t in typed), "cut": made_for, "assets": assets}, f)


if __name__ == "__main__":
    main()
