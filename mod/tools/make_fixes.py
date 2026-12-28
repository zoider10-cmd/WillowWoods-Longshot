"""Step 6: the map and flow fixes Python's run makes for every seed of the cut's fixed settings, as asset patches of
this mod (romfs/<path>.lspatch), made on this PC from the game's own files by Python's own fix functions.

    python -I mod/tools/make_fixes.py --rando <tools/rando frozen at Hookshot ef7532a2> --romfs <the game's romfs>
        [--builder <Longshot.exe with `mod asset`> --profile <a profile whose game is built>] [--no-scan]
        [--map-list FILE] [--only NAME,...] [--list]

To make the whole set anew, use tools/prepared.py make: it runs make_song_events.py and this, and writes the committed
list of the set's hashes that the gate and the release compare. Without --builder this reads the game's files from
--romfs itself (own_builder), and the patches are the same. --no-scan leaves out the whole-game check of the stored
bytes, nearly all of the time this takes: the release's own scan is then the first look at them.

Each fix: `mod asset extract` of its files (the game's, decompressed, into mod/extracted-assets/), Python's function on
them, in the order Python's main() applies them (a later fix of one file works on what the earlier made), then
`mod asset diff`, each patch then written again by tools/strict_wire.py: the strict writer (tools/strict_patch.py:
only our bytes stored, the rest taken from the player's file, a ledger in ledgers/, the stored bytes checked against
the whole game, --check-romfs) where a fix edits the game's file, today's tools/lspatch.py where it writes the file
anew (listed in ledgers/strict-report.json); the same result either way, checked. Every patch is held to SIZE_CAP
and all of them to TOTAL_CAP: past either, the tool stops and says which. extracted-assets/, romfs/ and ledgers/ are
made of the game: git-ignored, never shipped from here (C1 is open).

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


# Bug 786. The shops' flow asks the game twice whether Link has room for the shelf's item: when it is chosen (2, "no": "your
# bag's full", no "Buy?") and once more after his yes. The game always has room for its "key items" (the bags, the
# bracelet, the scales, the wallets), and none for a thing it does not stack once he holds one: so the first tiers of three
# of families.ts's families, which a shelf sells as the family's next tier. A shelf is named by its item's ActorName or its
# pouch's name: both asked. (the names of the first tier, the last tier)
NEXT_TIERS = ((("Item_Hookshot",), "Item_Longshot"),
              (("Weapon_Range_Bow", "Item_Range_Bow"), "Item_Quiver_Large"),
              (("Weapon_Range_SlingShot", "Item_Range_SlingShot"), "Item_BulletBag_Large"))


def shop_next_tiers(R, raw):
    """The shops' flow (shop_bottles' bytes) selling a shelf's first tier that Link already holds (NEXT_TIERS), until he
    holds the family's last. Only the game's "no room" (2) goes another way, at both of its questions: what it sells it
    sells as before ("it overflows", 1, too: "Still wanna make the purchase?"), and any other item refused is refused as
    before, nothing paid. ValueError: not the flow known"""
    import io
    evfl = R.evfl_module()
    flow = evfl.EventFlow()
    flow.read(raw)
    events = flow.flowchart.events
    query = lambda e: e.data.actor.v.identifier.name + "." + e.data.actor_query.v.v if isinstance(e.data, evfl.SwitchEvent) else None
    asks = [e for e in events if query(e) == "GameDataActor.EventQueryIsGameDataString64"
            and e.data.params.data.get("GameDataName") == "Shop_SelectItemName"]
    held = [e for e in events if query(e) == "PouchSystemActor.EventQueryIsExistInPouch"]
    rooms = [e for e in events if query(e) == "PouchSystemActor.EventQueryCanAddToPorchByGameData"]
    # (after the yes: where a bottle sold as an item goes; when the item is chosen: the other, which only 2 refuses)
    after, = [e.data.cases[0].v for e in events if e.name == "WillowShopBottle_sold"]
    chosen = [e for e in rooms if e is not after]
    if (len(rooms) != 2 or len(chosen) != 1 or any(sorted(e.data.cases) != [0, 1, 2] for e in rooms)
            or chosen[0].data.cases[0].v is not chosen[0].data.cases[1].v or not asks or not held):
        raise ValueError("the shops' questions of room are not the ones known")

    def ask(name, like, params, yes, no):
        e = evfl.Event()
        e.name = "WillowNextTier_" + name
        e.data = evfl.SwitchEvent()
        e.data.actor.v, e.data.actor_query.v = like.data.actor.v, like.data.actor_query.v
        e.data.params = evfl.Container()
        e.data.params.data.update(params)
        for value, to in ((0, yes), (1, no)):
            e.data.cases[value] = evfl.util.RequiredIndex()
            e.data.cases[value].v = to
        events.append(e)
        return e

    for stage, room in ("ask", chosen[0]), ("buy", after):
        sale, refused = (room.data.cases[k].v for k in (0, 2))
        steps = []
        for names, last in NEXT_TIERS:
            whole = ask(f"{stage}_{last}", held[0], {"Actor": last, "Num": 1}, refused, sale)
            steps += [(name, whole) for name in names]
        to = refused
        for k, (name, whole) in reversed(list(enumerate(steps))):
            to = ask(f"{stage}_{k}", asks[0], {"GameDataName": "Shop_SelectItemName", "Index": -1, "Value": name}, whole, to)
        room.data.cases[2].v = to
    out = io.BytesIO()
    flow.write(out)
    return out.getvalue()


# Bug 855. The game sells no second shield or tunic, and a check's shelf with one stayed for sale for ever once Link had one. Its
# own shelf's and a check's have one name (their ActorName), so the shops that have a shelf of their own refuse it still, until
# the seed takes that shelf too. (its word in our events, its name, the mod's flag for that (src/fixcheck.ts FLOW_FLAGS), those shops)
SHOP_SHIELDS = (("Deku", "Weapon_Shield_Deku", "SellDekuShield", (("Kokiri", "KokiriForest_Shop_Talking"),)),
                ("Hylian", "Weapon_Shield_Hylian", "SellEveryShelf", (("Market", "Market_Hylia_018_Shop_Talking"),
                                                                      ("Kakariko", "KakarikoVillage_Hylia_018_Shop_Talking"))),
                ("Goron", "Armor_Adult_Goron", "SellEveryShelf", (("City", "GoronCity_Shop_Talking"),)),
                ("Zora", "Armor_Adult_Zora", "SellEveryShelf", (("Domain", "ZoraDomain_Shop_Talking"),)))


def shop_shields(R, raw):
    """The shops' flow (shop_next_tiers' bytes) selling a check's shelf of a shield or tunic Link has (SHOP_SHIELDS), asked where the
    next tier's questions end, both times. ValueError: not the flow known"""
    import io
    evfl = R.evfl_module()
    flow = evfl.EventFlow()
    flow.read(raw)
    events = flow.flowchart.events
    by = {e.name: e for e in events}
    flagged = next((e for e in events if isinstance(e.data, evfl.SwitchEvent) and e.data.actor_query.v.v == "EventQueryIsGameDataBool"), None)

    def ask(name, like, params, yes, no):
        e = evfl.Event()
        e.name = name
        e.data = evfl.SwitchEvent()
        e.data.actor.v, e.data.actor_query.v = like.data.actor.v, like.data.actor_query.v
        e.data.params = evfl.Container()
        e.data.params.data.update(params)
        for value, to in ((0, yes), (1, no)):
            e.data.cases[value] = evfl.util.RequiredIndex()
            e.data.cases[value].v = to
        events.append(e)
        return e

    for stage in ("ask", "buy"):
        head, whole = f"WillowNextTier_{stage}_", by.get(f"WillowNextTier_{stage}_{NEXT_TIERS[0][1]}")
        steps = sum(len(names) for names, _ in NEXT_TIERS)
        last = by.get(f"{head}{steps - 1}")
        if not whole or not last or not flagged or last.data.cases[1].v is not whole.data.cases[0].v:
            raise ValueError("the shops' questions of the next tier do not end as known: " + stage)
        refused, sale = whole.data.cases[0].v, whole.data.cases[1].v
        to = refused
        for shield, item, flag, homes in reversed(SHOP_SHIELDS):
            name, own = f"WillowShield_{stage}_{shield}", sale
            for shop, talking in reversed(homes):
                own = ask(f"{name}_{shop}", flagged, {"GameDataName": talking, "Index": -1}, refused, own)
            sold = ask(name + "_All", flagged, {"GameDataName": race_won_flag().split(".")[0] + "." + flag, "Index": -1}, sale, own)
            to = ask(name, last, {"GameDataName": "Shop_SelectItemName", "Index": -1, "Value": item}, sold, to)
        last.data.cases[1].v = to
    out = io.BytesIO()
    flow.write(out)
    return out.getvalue()


# Bug 802. Before it sells its own seeds, arrows and bombs the game asks for a seed bag got, a quiver got and the Goron's
# Ruby quest done, and refuses without a reason at most counters. (The kind of ware, what is asked, the game's own wares
# of the kind, by their ActorName: a seed's shelf sells a chest's bundle, never one of these.)
SHOP_SUPPLIES = ((2, "IsGet.Item_BulletBag_Small", ("Shop_DekuSeedBundle_01", "Shop_DekuSeedBundle_02")),
                 (3, "IsGet.Item_Quiver_Small", ("Shop_ArrowBundle_01", "Shop_ArrowBundle_02", "Shop_ArrowBundle_03")),
                 (4, "Get_StoneOfFire_IsCompleted_Exp",
                  ("Shop_BombBundle_01", "Shop_BombBundle_02", "Shop_BombBundle_03", "Shop_BombBundle_04")))


def shop_supplies(R, raw):
    """The shops' flow (shop_bottles' bytes) selling a seed's shelf of bombs, arrows or seeds as any other ware: a "no" to
    what the game asks first (SHOP_SUPPLIES) refuses its own wares alone. The rupees and the room for it are asked as
    before. So too where a shop asks as soon as one is chosen, before "Buy?": of bombs the Goron shop and the Market's
    Bazaar, of arrows both Bazaars and the Zora shop (bug 870). ValueError: not the flow known"""
    import io
    evfl = R.evfl_module()
    flow = evfl.EventFlow()
    flow.read(raw)
    events = flow.flowchart.events
    like = next(e for e in events if e.name == "WillowShopBottle_available")
    kinds = [e for e in events if isinstance(e.data, evfl.SwitchEvent) and 5 in e.data.cases and e.data.cases[5].v is like]

    def chosen(kind, asked):
        """the questions of a ware's kind that ask this of it, but for the one before the sale"""
        ask = lambda e: e.data.cases[kind].v and e.data.cases[kind].v.data
        return [e for e in events if e not in kinds and isinstance(e.data, evfl.SwitchEvent) and kind in e.data.cases
                and e.data.actor_query.v.v == "EventQueryCheckShopSelectItemName" and isinstance(ask(e), evfl.SwitchEvent)
                and ask(e).params and ask(e).params.data.get("GameDataName") == asked]
    # (nothing is asked of the seeds as soon as they are chosen)
    for prefix, kinds, (kind, asked, wares) in [*(("WillowSupply_", kinds, s) for s in SHOP_SUPPLIES),
                                                *(("WillowChosen_", chosen(*s[:2]), s) for s in SHOP_SUPPLIES[1:])]:
        ask = kinds[0].data.cases[kind].v if len(kinds) == 1 else None
        if (ask is None or not isinstance(ask.data, evfl.SwitchEvent) or sorted(ask.data.cases) != [0, 1]
                or ask.data.params.data.get("GameDataName") != asked or ask.data.cases[0].v is not kinds[0].data.cases[0].v):
            raise ValueError("the shops' question before the sale of supplies is not the one known: " + asked)
        to = ask.data.cases[0].v
        for ware in reversed(wares):
            e = evfl.Event()
            e.name = prefix + ware
            e.data = evfl.SwitchEvent()
            e.data.actor.v, e.data.actor_query.v = like.data.actor.v, like.data.actor_query.v
            e.data.params = evfl.Container()
            e.data.params.data.update({"GameDataName": "Shop_SelectItemName", "Index": -1, "Value": ware})
            for value, step in ((0, ask.data.cases[1].v), (1, to)):
                e.data.cases[value] = evfl.util.RequiredIndex()
                e.data.cases[value].v = step
            events.append(e)
            to = e
        ask.data.cases[1].v = to
    out = io.BytesIO()
    flow.write(out)
    return out.getvalue()


def shop_flow(R, raw):
    """The shops' flow with Shops on (behind ShuffleShops, COMFORT_FLOWS): whole bottles sold as items; a tunic of the
    Goron or Zora shop sold at either age, as the rules count (the first version's cure of its bug 213; bug 787); a
    shelf's next tier sold (bug 786); a shelf's shield or tunic sold to a Link who has one (bug 855); a shelf's bombs, arrows and
    seeds sold as any other ware (bugs 802, 870)."""
    return shop_supplies(R, shop_shields(R, shop_next_tiers(R, R.shop_tunic_flow(shop_bottles(R, raw)))))


# The seed maker's QUEST_LATE leads talks into a quest's own flow file (the gift still owed). The game refuses a WHOLE
# event when its row in the analyzed table does not name a flow file it can call, also when the call would not be reached
# (nightly 1900 and later fill the row by themselves): the rows, and what the gifts' flows add to what each can reach.
# tools/check_sub_flows.py asks this of every flow and row we ship.
LATE_ROWS = {
    "Npc_Goron_DaruniaJr_Adult_DC0_TT": ("ActionGuide", "Dm_SY_Get", "Dm_SY_GetInEvent", "GetPouchContent", "SageOfFire"),
    "Npc_Goron_DaruniaJr_Adult_C1C2C3C4C5_TTTTT": ("ActionGuide", "Dm_SY_Get", "Dm_SY_GetInEvent", "GetPouchContent", "SageOfFire"),
    "Npc_Zora_KingZora_adult_D_T": ("SageOfWater",),
}
# One of its entries is no talk: the balloon the rolling Goron says when Link comes near (row D_N, always beside a talk row). With the
# gift there too, walking up to him would start the gift's scene: the balloon stays the game's.
LATE_NEAR = "Npc_Goron_DaruniaJr_Step3_on"


def quest_order(R, fs, paths, table):
    """the late gifts' flows ({path: flow name}) as the seed maker makes them, but for LATE_NEAR, and their rows of the
    analyzed table `table` (LATE_ROWS): {path: new bytes}. ValueError: not the files this was written for."""
    was = R.QUEST_LATE
    if not any(LATE_NEAR in late[1] for late in was):
        raise ValueError("QUEST_LATE has no %s" % LATE_NEAR)
    R.QUEST_LATE = tuple((late[0], tuple(e for e in late[1] if e != LATE_NEAR), *late[2:]) for late in was)
    try:
        out = {path: R.quest_order_flow(fs[path], name) for path, name in paths.items()}
    finally:
        R.QUEST_LATE = was
    tree, version = R.byml_parse(fs[table])
    rows = {r[1]["__RowId"][1]: r[1] for r in tree[1] if r[0] == "dict" and "__RowId" in r[1]}
    for key, more in LATE_ROWS.items():
        have = rows.get(key, {}).get("SubFlowList", (None,))
        if have[0] != "array" or not have[1]:
            raise ValueError("the row of %s has no list of flows" % key)
        # (the game's lists are sorted with no regard to case, each of them: "Get_StoneOfWater" before "GetPouchContent")
        rows[key]["SubFlowList"] = ("array", [("string", n) for n in sorted({x[1] for x in have[1]} | set(more), key=str.lower)])
    out[table] = R.byml_build(tree, version)
    return out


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
        # (the game's plate over the vines made the catch, there always: vine_plate; the plate's pack is read to see it
        #  is the one src/fixcheck.ts VINE copies and changes, never written. baked_climb_hook stays: see VINE_PACK)
        vine_known(R, fs[VINE_PACK])
        out = {rel: vine_plate(R, fs[rel], vine_name(R)) for rel in R.TREE_WALL_FILES}
        out.update({rel: R.baked_climb_hook(fs[rel]) for rel in R.BAKED_TREE_FILES})
        return out
    def deku(fs):
        new, hashes = R.deku_mouth_open(fs[R.DEKU_MOUTH_FILES[0]], fs[R.DEKU_MOUTH_FILES[1]])
        return {R.DEKU_MOUTH_FILES[0]: new, R.DEKU_MOUTH_CELL: R.deku_mouth_bodies(fs[R.DEKU_MOUTH_CELL], hashes)}
    def well(fs):   # (16179: the door's part of the model and the stone plug behind it drawn with nothing, and the door's
        #           one kind-10 collision entry off in the dry and the rainy village's cells, WELL_DOOR_WALLS)
        out = {R.WELL_DOOR_MODEL: R.model_tris_hidden(R.well_door_hidden(fs[R.WELL_DOOR_MODEL], R.WELL_DOOR_SHAPE),
                                                      R.WELL_PLUG_SHAPE, R.WELL_PLUG_FACES, 4)}
        for rel, piece, kinds, place in R.WELL_DOOR_WALLS:
            out[rel] = R.well_wall_off(out.get(rel, fs[rel]), piece, kinds, [place])
        if len(out) != 3:
            raise ValueError("the well's bottom door: %d files, not the model and the two villages' cells" % len(out))
        return out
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
    if cut["rando_gerudo_guards"]:   # (15358; built on, both ways kept: COMFORT_FLOWS' GerudoGuards picks one in the game)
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
        ("lake_tree", list(R.TREE_WALL_FILES) + list(R.BAKED_TREE_FILES) + [VINE_PACK], tree),          # 16126
        # (the ring over the Water Temple's gate: no file of it is changed here; run() makes its typed patch of the
        #  pack as read, ring_patch)
        ("lake_ring", [RING_PACK], lambda fs: {}),
    ]
    # (16142, 16179: the Deku Tree's mouth and the Well's bottom door open for the adult in EVERY seed (owner 2026-12-20):
    #  their collision is an asset patch, served whenever the mod is on, so it cannot follow a seed's setting; the setting
    #  rando_adult_doors, a menu row, changes the logic alone. Python makes them unless a.deku_shut / a.well_shut.)
    out.append(("deku_mouth", list(R.DEKU_MOUTH_FILES) + [R.DEKU_MOUTH_CELL], deku))                    # 16142
    out.append(("well_door", [R.WELL_DOOR_MODEL] + [w[0] for w in R.WELL_DOOR_WALLS], well))              # 16179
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
        ("quest_order", [flow(n) for n in quest_names] + [R.EVENT_TABLES[1]],                          # 16587, and our rows
         lambda fs: quest_order(R, fs, {flow(n): n for n in quest_names}, R.EVENT_TABLES[1])),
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
        out.append(("shop_bottles", [R.SHOP_FLOW], one(R.SHOP_FLOW, lambda raw: shop_flow(R, raw))))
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
    # (a placement the ops make exactly the made file's is that; else it is the made file's with its Presence taken
    #  out where ours is always true. vine_plate keeps the Presence, always true and not negated: the first holds)
    want = b[1]["Actors"][1]
    got = [x if k < len(want) and x == want[k] else strip(x) for k, x in enumerate(actors)]
    if got != want:
        bad = next((h(x) for x, y in zip(got, want) if x != y), "the count %d, not %d" % (len(got), len(want)))
        raise ValueError("the typed ops do not give Python's file: %s" % bad)


# The ring over the Water Temple's gate at Lake Hylia's bottom (Obj_LakeHrl_SwitchHit_A_01) turns on for a Hookshot's
# hit alone, and its hit zone ("Tgt": two cylinders, the front one the wider) is its solid body's own size but for
# 0.10 m in front: the Hookshot's tip is stopped by the body and bounces before its hit is ever counted in those
# 0.10 m. Seen in the game 2026-12-06 (the older Longshot mod, its commit 11461d71; the owner's save at the shut gate,
# a shot 0.1 m from the ring's middle): the game's file bounces at 60, 90 and 240 fps; the front cylinder 0.7 long each
# way from its middle (the game's: 0.2113), the same radius, so the aim must still be on the ring, and one shot plays
# the gate's scene and opens it, at all three. Not the cause, each tried: the aim, the frame rate, the order of the
# body's materials, the "nothing in the way" check, the story's flags. (The research note of 2026-12-06, "Why the
# Hookshot's hit never reaches the Water Temple's ring".) Here it is a typed patch of those two numbers in the pack's
# shape file (Longshot's `ops`, the member patched in the pack that carries it: only the ring's own does), one
# declaration; nothing of the game's is stored.
RING_PACK = "Pack/Actor/Obj_LakeHrl_SwitchHit_A_01.pack.zs"
RING_SHAPE = "Phive/ShapeParam/Obj_LakeHrl_SwitchHit_A_01__Tgt.phive__ShapeParam.bgyml"
RING_HALF = 0.7
RING_DESCRIPTION = "Willow Woods: the Water Temple gate's ring takes the Hookshot's hit"
BYML_FLOAT = 0xD2


def ring_patch(R, pack):
    """the typed patch (`ops`) that makes the ring's hit zone deep enough: the ring's pack (unpacked, read only) ->
    {target: its hit zone's shape file, ops: its front cylinder's two ends set RING_HALF from its middle}. The front
    cylinder is the wider of the two. ValueError when the pack or the shape is not the one known (another game
    version, or a zone made deep already)."""
    import struct
    parts = R.sarc_read(pack)
    if RING_SHAPE not in parts:
        raise ValueError("the ring's pack has no %s" % RING_SHAPE)
    tree = R.byml_parse(parts[RING_SHAPE])[0]
    cylinders = tree[1].get("Cylinder") if tree[0] == "dict" else None
    if not cylinders or cylinders[0] != "array" or len(cylinders[1]) != 2:
        raise ValueError("the ring's hit zone is not the two cylinders known")
    def number(node):
        if node[0] != BYML_FLOAT:
            raise ValueError("the ring's hit zone has a number that is no float (%r)" % (node[0],))
        return struct.unpack("<f", node[1])[0]
    try:
        at = max(range(2), key=lambda i: number(cylinders[1][i][1]["Radius"]))
        front = cylinders[1][at][1]
        a, b = front["CenterA"][1], front["CenterB"][1]
        low, high = number(a["Y"]), number(b["Y"])
        aside = max(abs(number(end[k])) for end in (a, b) for k in "XZ")
    except (KeyError, IndexError, TypeError) as e:
        raise ValueError("the ring's hit zone is not the one known (%r)" % e)
    if low != -high or not 0.1 < high < RING_HALF - 0.01 or aside > 1e-4:
        raise ValueError("the ring's front cylinder is not the one known (its ends %r and %r, %r off its axis)" % (low, high, aside))
    patch = {"target": RING_SHAPE, "description": RING_DESCRIPTION, "ops": [
        {"op": "set", "path": "Cylinder/%d/CenterA/Y" % at, "value": -RING_HALF, "type": "float"},
        {"op": "set", "path": "Cylinder/%d/CenterB/Y" % at, "value": RING_HALF, "type": "float"}]}
    # (what Longshot will serve differs from the game's shape in these two ends and nothing else)
    changed = key_ops_changes(tree, patch["ops"])
    if sorted(changed) != [op["path"] for op in patch["ops"]]:
        raise ValueError("the ring's patch changes %s" % sorted(changed))
    return patch


# The vines of Lake Hylia's dead tree never hold the Hookshot's tip: it reaches the vine sheet and comes back with no
# pull, whatever the baked collision's material table says (seen in the game 2026-12-06, the older Longshot mod, shots
# driven from the ground at 60 and 240 fps; the research note of 2026-12-06). What works is
# the game's own plate over the vines, FldObj_AirWall_Hookshot (a box only the Hookshot's tip hits, there until the
# Water Temple's room 7 is walked into: it stops the Hookshot, and the seed maker takes it out, TREE_WALL), put back
# as a catch: a material the tip sticks to pulls Link to it; while only the tip hits it he then drops and hangs under
# the vines, stuck; solid for him too and of Grass/Vine, he holds on where he arrives and climbs to the top. The
# older mod's commit 1bd3910e wrote that plate as an actor of its own, the plate's 23 other placements left as they are.
# Here: the actor is a declaration of the content module (src/fixcheck.ts VINE: Longshot's actor(), a copy of the
# plate's pack made on the player's PC with its body's and its box's own copies changed), and the plate's placement in
# both ages' maps is made that actor, there always, by typed placement ops (vine_plate). Nothing of the game's ships.
# The baked climbing boxes' Hookshot tag (baked_climb_hook, bug 119) stays as it was: on Longshot it only turns the
# aim's marker green, and every seed the older mod's plate was seen working in had it too, so what was seen is the two
# together; whether the plate alone gives the marker is for a run in the game to say before it is taken out.
VINE_ID = "VineCatch"                                           # (src/fixcheck.ts VINE.id)
VINE_PACK = "Pack/Actor/FldObj_AirWall_Hookshot.pack.zs"
VINE_BODY_PATH = "ControllerSetPath/RigidBodyEntityNamePathAry/0/FilePath/EnableSubLayerHitMask"
VINE_BOX_PATH = "ControllerSetPath/ShapeNamePathAry/0/FilePath/Box/0/MaterialPresets"
VINE_HITS = ("HitOnlyHookshot", "Default")                      # (the plate's body: only the Hookshot hits it; the catch's)
VINE_PRESETS = ["Material_Grass_Vine", "Wall_StickHookshot"]    # (the game's climbable ivy's material, a Hookshot catch)
BYML_BOOL = 0xD0


def mod_word():
    """The mod's word in every game name Longshot makes for it: M + FNV-1a 32 of the mod's id, mod.toml's."""
    text = open(os.path.join(MOD, "mod.toml"), encoding="utf-8").read()
    m = re.search(r'^id\s*=\s*"([^"]+)"', text, re.M)
    if not m:
        sys.exit("mod.toml names no id")
    h = 0x811C9DC5
    for ch in m.group(1).encode("utf-8"):
        h = ((h ^ ch) * 0x01000193) & 0xFFFFFFFF
    return "M%08x" % h


def vine_name(R):
    """the catch's game name, as Longshot's actor() makes it: the copied actor's first part, the mod's word, the id"""
    return "%s_%s_%s" % (R.TREE_WALL[0].split("_")[0], mod_word(), VINE_ID)


def vine_work(ref):
    """a file of a pack as another file names it ("Work/<path>.gyml"): its path in the pack"""
    if not (isinstance(ref, str) and ref.startswith("Work/") and ref.endswith(".gyml")):
        raise ValueError("%r names no file of the pack" % (ref,))
    return ref[len("Work/"):-len(".gyml")] + ".bgyml"


def vine_files(R, pack):
    """the files of the plate's pack (unpacked) the catch's changes go through, by the paths src/fixcheck.ts VINE gives
    Longshot (its actor's PhysicsRef, then VINE_BODY_PATH and VINE_BOX_PATH, each `FilePath` another file of the
    pack): (the body's path and tree, the box's shape's path and tree). ValueError when a step is not there."""
    parts = R.sarc_read(pack)
    tree = lambda path: R.byml_parse(parts[path])[0]
    try:
        actor = tree("Actor/%s.engine__actor__ActorParam.bgyml" % R.TREE_WALL[0])
        ref = actor[1]["Components"][1]["PhysicsRef"][1]
        if not ref.startswith("?"):
            raise ValueError("the plate's actor names its physics as %r" % ref)
        physics = tree(ref[1:])
        cset = tree(vine_work(physics[1]["ControllerSetPath"][1]))
        body = vine_work(cset[1]["RigidBodyEntityNamePathAry"][1][0][1]["FilePath"][1])
        shape = vine_work(cset[1]["ShapeNamePathAry"][1][0][1]["FilePath"][1])
        return (body, tree(body)), (shape, tree(shape))
    except (KeyError, IndexError, TypeError) as e:
        raise ValueError("the plate's pack is not the one known (%r)" % e)


def vine_known(R, pack):
    """the plate's pack is the one the catch is a changed copy of: its body the one only the Hookshot hits, its shape
    one box with a list of materials. ValueError when not (another game version)."""
    (_, body), (_, shape) = vine_files(R, pack)
    if body[1].get("EnableSubLayerHitMask", ("", ""))[1] != VINE_HITS[0]:
        raise ValueError("the plate's body is not the one only the Hookshot hits")
    boxes = shape[1].get("Box", ("", []))[1]
    if len(boxes) != 1 or boxes[0][1].get("MaterialPresets", ("", None))[0] != "array":
        raise ValueError("the plate's shape is not one box with its materials")


def vine_plate(R, data, name):
    """a Hyrule Field map file with the game's plate over the dead tree's vines (TREE_WALL: the one that is there
    until its flag is set) made the catch `name`, there always: its Gyaml the catch's, its Presence the always-true
    formula's, not negated. Its place, turn, size and hash stay the game's. The file written anew. ValueError: not
    one such plate in it."""
    import struct
    tree, version = R.byml_parse(data)
    actors = tree[1].get("Actors")
    if not actors or actors[0] != "array":
        raise ValueError("the map file has no actors")
    walls = [a for a in actors[1] if a[1].get("Gyaml", ("", ""))[1] == R.TREE_WALL[0] and a[1].get("Presence", ("", {}))[0] == "dict"
             and a[1]["Presence"][1].get("FlagName", ("", ""))[1] == R.TREE_WALL[1]]
    if len(walls) != 1:
        raise ValueError("%d plates %s by %s in it, not 1" % (len(walls), R.TREE_WALL[0], R.TREE_WALL[1]))
    presence = walls[0][1]["Presence"][1]
    neg = presence.get("IsNegation")
    if neg is None or neg[0] != BYML_BOOL or not struct.unpack("<I", neg[1])[0]:
        raise ValueError("the plate is not there until %s is set" % R.TREE_WALL[1])
    walls[0][1]["Gyaml"] = ("string", name)
    presence["FlagName"] = ("string", R.ALWAYS_EXP)
    presence["IsNegation"] = (BYML_BOOL, struct.pack("<I", 0))
    return R.byml_build(tree, version)


def vine_made(R, typed, name):
    """data/fixes.json's "vine" (src/fixcheck.ts vineCatch): the catch's name, the actor it copies, and each map
    file's plate (its hash) the typed ops make the catch. ValueError unless each of TREE_WALL_FILES has exactly the
    three ops of one plate."""
    plates = {}
    for t in typed:
        ops = [op for op in t.get("placements", ()) if op.get("op") == "set" and op.get("path") == "Gyaml" and op.get("value") == name]
        if ops:
            mine = sorted((op["path"], op["value"]) for op in t["placements"] if op.get("hash") == ops[0]["hash"])
            if len(ops) != 1 or mine != sorted([("Gyaml", name), ("Presence/FlagName", R.ALWAYS_EXP), ("Presence/IsNegation", False)]):
                raise ValueError("%s: the vine catch's ops are %r" % (t["target"], mine))
            plates[t["target"]] = ops[0]["hash"]
    if sorted(plates) != sorted(R.TREE_WALL_FILES):
        raise ValueError("the vine catch is placed in %s, not both ages' Hyrule Field" % sorted(plates))
    return {"actor": name, "from": R.TREE_WALL[0], "plates": plates}


def key_ops_changes(tree, ops):
    """{path: (the value before, the value after)} for every leaf that differs once the key `set` ops are applied to
    the BYML `tree` (the seed maker's reader's) as Longshot applies them: the value at the path set, its type kept
    (a float stays a float). The tree is left as read. ValueError: an op that is no set of a float the file has
    (Longshot would leave it out and say so in its log)."""
    import copy
    import struct
    after = copy.deepcopy(tree)
    for op in ops:
        if op.get("op") != "set" or op.get("type", "float") != "float":
            raise ValueError("%r: not a set of a float" % (op,))
        node = after
        parts = op["path"].split("/")
        try:
            for k in parts[:-1]:
                node = node[1][int(k)] if node[0] == "array" else node[1][k]
            last = int(parts[-1]) if node[0] == "array" else parts[-1]
            old = node[1][last]
        except (KeyError, IndexError, ValueError, TypeError):
            raise ValueError("%s: the file has no such value" % op["path"])
        if old[0] != BYML_FLOAT:
            raise ValueError("%s: not a float in the file" % op["path"])
        node[1][last] = (BYML_FLOAT, struct.pack("<f", op["value"]))
    out = {}
    def walk(a, b, path):
        if a[0] != b[0]:
            out["/".join(path)] = (a, b)
        elif a[0] == "dict":
            for k in list(a[1]) + [k for k in b[1] if k not in a[1]]:
                if k not in a[1] or k not in b[1]:
                    out["/".join(path + [k])] = (a[1].get(k), b[1].get(k))
                else:
                    walk(a[1][k], b[1][k], path + [k])
        elif a[0] == "array":
            if len(a[1]) != len(b[1]):
                out["/".join(path)] = (len(a[1]), len(b[1]))
            else:
                for i, (x, y) in enumerate(zip(a[1], b[1])):
                    walk(x, y, path + [str(i)])
        elif a != b:
            pair = tuple(struct.unpack("<f", v[1])[0] if v[0] == BYML_FLOAT else v for v in (a, b))
            out["/".join(path)] = pair
    walk(tree, after, [])
    return out


COMFORT_FLOWS = {"goron_bag": "ShuffleQuests", "shop_bottles": "ShuffleShops",
                 "castle_guards": "CastleGuards", "gerudo_guards": "GerudoGuards",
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
    return mod_word() + ".RaceWon"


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
# (rando_adult_doors is not one: the Deku Tree's and the Well's doors are open for every seed, deku_mouth and well_door)
CUT_KEYS = ("rando_open_door", "rando_quests", "rando_master_sword", "rando_ageless", "rando_ageless_items",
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


def own_builder(R, romfs):
    """`mod asset extract` and `mod asset diff` over the game's romfs (read only), as run() asks them of the builder"""
    import zstandard as zs
    dicts = R.dictionaries(romfs, zs)
    made = os.path.join(MOD, "extracted-assets")

    def game(rel):
        """(the name the game has the file under, its bytes decompressed)"""
        for name in (rel + ".zs", rel):
            path = os.path.join(romfs, *name.split("/"))
            if os.path.isfile(path):
                with open(path, "rb") as f:
                    data = f.read()
                return name, R.unpack(data, zs, dicts) if name.endswith(".zs") else data
        raise ValueError("%s is not in %s" % (rel, romfs))

    def write(path, data):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(data)

    def ask(what, *args):
        try:
            if what == "extract":
                for rel in args:
                    if not rel.startswith("--"):
                        write(os.path.join(made, *rel.split("/")), game(rel)[1])
            elif what == "diff":
                for d, _, names in os.walk(made):
                    for n in names:
                        full = os.path.join(d, n)
                        name, was = game(os.path.relpath(full, made).replace(os.sep, "/"))
                        with open(full, "rb") as f:
                            now = f.read()
                        if now != was:
                            write(os.path.join(MOD, "romfs", *(name + ".lspatch").split("/")), lspatch().make(was, now))
            else:
                raise ValueError("no `%s` without --builder" % what)
        except (OSError, ValueError) as e:
            return subprocess.CompletedProcess([what, *args], 1, "", str(e))
        return subprocess.CompletedProcess([what, *args], 0, "", "")
    return ask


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
    problem = built_problem(text, out)
    if problem:
        sys.exit("fixed.ts: " + problem)
    return out


def built_problem(text, cut):
    """the first version ships one set of fixes (fixed.ts PINNED and BUILT): CUT_KEYS must be exactly their keys, and the
    cut made with their values, or a player's choice could need files this set lacks. A reason, or None."""
    want = {}
    for name in ("PINNED", "BUILT"):
        start = text.index("export const %s:" % name)
        part = text[start:text.index("};", start)]
        want.update({k: int(v) for k, v in re.findall(r"(rando_\w+): (-?\d+)\b", part)})
    if set(want) != set(CUT_KEYS):
        return "PINNED and BUILT name %s, CUT_KEYS %s" % (sorted(set(want) - set(CUT_KEYS)), sorted(set(CUT_KEYS) - set(want)))
    wrong = ["%s %s, built %s" % (k, cut.get(k), want[k]) for k in CUT_KEYS if cut.get(k) != want[k]]
    return ("the cut differs from PINNED and BUILT: " + "; ".join(wrong)) if wrong else None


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


def strict_wire():
    """tools/strict_wire.py (each patch through the strict writer, tools/strict_patch.py)"""
    qol()   # (puts this folder on the path)
    import strict_wire
    return strict_wire


PATCH_NAMES = os.path.join(MOD, "tools", "patch_names.txt")


def patch_names():
    """{game path: the names reviewed for that patch's stored bytes}: tools/patch_names.txt's `NAME @ PATH` lines
    (owner 12-20, names; the release gate gives the scanner the same list)"""
    strict_wire()
    import scan_shipped
    scoped, bad = scan_shipped.read_patch_names([PATCH_NAMES])
    if bad:
        sys.exit("tools/patch_names.txt: " + "; ".join(bad))
    return scoped


def shipped_source():
    """([(mod path, bytes)] of our own source as the release ships it, the names the list gives our text): the mod's
    files release_build.ALLOW lets ship, less the prepared ones (PREPARED: the patches and what this build writes after
    them), for the writer's whole-game check (owner 12-20 ~10:50, (a): the stored bytes judged beside the source, as
    the release gate judges them)"""
    strict_wire()
    import release_build as RB
    import scan_shipped
    allow = [re.compile(x) for x in RB.ALLOW]
    prepared = [re.compile(x) for x in RB.PREPARED]
    out = []
    for top, dirs, names in os.walk(MOD):
        dirs.sort()
        for n in sorted(names):
            full = os.path.join(top, n)
            rel = os.path.relpath(full, MOD).replace(os.sep, "/")
            if any(x.fullmatch(rel) for x in allow) and not any(x.fullmatch(rel) for x in prepared):
                with open(full, "rb") as f:
                    out.append((rel, f.read()))
    listed, bad = scan_shipped.read_names([PATCH_NAMES])
    if bad:
        sys.exit("tools/patch_names.txt: " + "; ".join(bad))
    return out, listed


def check_romfs(o):
    """the game's romfs the stored bytes are checked against (whole): --check-romfs, else the profile's game (without a
    builder: --romfs)"""
    if o.check_romfs:
        romfs = o.check_romfs
    elif not o.profile:
        romfs = getattr(o, "romfs", "")
    else:
        try:
            with open(os.path.join(o.profile, "profile.json"), encoding="utf-8") as f:
                romfs = os.path.join(json.load(f)["game"], "romfs")
        except (OSError, ValueError, KeyError, TypeError):
            romfs = ""
    if not romfs or not os.path.isdir(romfs):
        sys.exit("the whole-game check of the patches needs the game's romfs: give --check-romfs")
    return romfs


def epona_alias_item(R, orig, new_files, romfs_out):
    """Epona's own flow, a file the game lacks: served as an alias of epona_alias.SOURCE (Get_Epona's flow;
    src/content.ts declares it when fixes.json says eponaAlias) and a patch of that flow's ORIGINAL bytes, never whole
    (`orig` holds them: run() extracts them). (rel, original, result, owners), the whole file taken out of the mod's
    romfs; None without the file."""
    qol()
    import epona_alias
    target = R.EPONA_OWN_FLOW
    if target not in new_files:
        return None
    if target != epona_alias.TARGET:
        sys.exit("Epona: the seed maker's flow is not the one src/content.ts aliases")
    if plain(epona_alias.SOURCE) not in orig:
        sys.exit("Epona: the aliased flow (%s) was not read" % epona_alias.SOURCE)
    whole = os.path.join(romfs_out, *target.split("/"))
    if os.path.exists(whole):
        os.remove(whole)
    return (target, orig[plain(epona_alias.SOURCE)], new_files[target], ["epona_song"])


def triforce_alias_item(R, orig, builder):
    """Triforce Hunt's ending, a flow the game lacks: served as an alias of triforce_alias.SOURCE (Defeat_Ganon's flow;
    src/content.ts declares it when fixes.json says triforceAlias) and a patch of that flow's ORIGINAL bytes, written
    whole on them (tools/flow_append.py WHOLE_READY). The original is extracted when no fix read it. (rel, original,
    result, owners)."""
    import triforce_alias
    base = plain(triforce_alias.SOURCE)
    if base not in orig:
        r = builder("extract", "--force", base)
        if r.returncode != 0:
            sys.exit("Triforce Hunt: extract %s: %s" % (base, (r.stdout + r.stderr).strip()[-600:]))
        with open(os.path.join(MOD, "extracted-assets", *base.split("/")), "rb") as f:
            orig[base] = f.read()
    try:
        return triforce_alias.item(R, orig[base])
    except ValueError as e:
        sys.exit(str(e))


FLOW_DESCRIPTION = "Willow Woods: story flow fixes"


def typed_flow_items(R, items, fulls, skip=()):
    """the story flows a fix rewrites whole (the strict writer refuses their patch: strict_wire.plan), each made a
    typed flow patch where tools/typed_flows.py says the fix exactly (its ops applied as Longshot 4.2 applies them make
    a flow that plays as the fix's: typed_flows.equivalent): (the typed patches, the items left to write as patches,
    {rel: why kept} for the rewritten flows kept as patches). A converted flow's asset patch is taken out of romfs/.
    `skip`: files the game lacks (Epona's own flow, an alias): never typed, their patch is of another file."""
    qol()
    import typed_flows as T
    W = strict_wire()
    word = race_won_flag().split(".")[0]
    with open(os.path.join(MOD, "mod.toml"), encoding="utf-8") as f:
        mod_id = re.search(r'^id\s*=\s*"([^"]+)"', f.read(), re.M).group(1)
    own = set(COMFORT_FLOWS.values()) | {T.ALWAYS}
    flows, left, kept = [], [], {}
    for item in items:
        rel, original, result, owners = item
        if rel in skip or not plain(rel).startswith("Event/EventFlow/") or not plain(rel).endswith(".bfevfl") or original[:8] != b"BFEVFL\0\0":
            left.append(item)
            continue
        try:
            W.plan(rel, original, result, owners)
            left.append(item)      # (an edit the strict writer takes: kept as a strict patch)
            continue
        except W.NotStrict:
            pass
        ops, why = T.convert(R.evfl_module(), original, result, word, own, mod_id)
        if ops is None:
            kept[rel] = why
            left.append(item)
            continue
        flows.append({"target": rel, "description": FLOW_DESCRIPTION, "flow": ops})
        if os.path.exists(fulls.get(rel, "")):
            os.remove(fulls[rel])
        print("%s: %d typed flow ops (%s), its asset patch taken out" % (rel, len(ops), "+".join(owners)))
    return flows, left, kept


def strict_patches(o, items, fulls, patches, write_ledgers=True, evfl=None, served=None):
    """each patch written (strict_wire.write_all) to fulls[rel], into `patches` (plain rel -> (full, size, rel)), and
    its ledger to ledgers/<rel>.ledger.json (private: holds a few of the game's bytes, git-ignored, never shipped:
    release_build.py gives the folder to the scanner); a summary of counts and reasons beside them. `evfl` (the evfl
    library) lets the story flows tools/flow_append.py has proven be written append-only."""
    W = strict_wire()
    import lspatch as L
    scan = not getattr(o, "no_scan", False)
    source, listed = shipped_source() if scan else (None, frozenset())
    print("strict: the whole-game check sees %d files of our source beside the patches" % len(source) if scan else
          "strict: NOT SCANNED: the stored bytes are not checked against the whole game (--no-scan)", flush=True)
    strict, legacy, rewritten = W.write_all(items, check_romfs(o) if scan else None, log=lambda m: print(m, flush=True),
                                            evfl=evfl, names=patch_names(), source=source, listed=listed, scan=scan)
    # (a story flow written append-only (tools/flow_append.py) serves its own result: the same flow as the fix's,
    #  its structures elsewhere. extracted-assets/ holds what each file is served as: `assets` below is read from it)
    for rel, made in rewritten.items():
        os.makedirs(os.path.dirname(os.path.join(MOD, "extracted-assets", *plain(rel).split("/"))), exist_ok=True)
        with open(os.path.join(MOD, "extracted-assets", *plain(rel).split("/")), "wb") as f:
            f.write(made)
    if served is not None:   # (what each such file is served as now: the alias's own flow among them)
        served.update(rewritten)
    led_dir = os.path.join(MOD, "ledgers")
    if write_ledgers:
        import shutil
        shutil.rmtree(led_dir, ignore_errors=True)
    rows = {}
    for rel, original, result, owners in items:
        data = strict[rel][0] if rel in strict else legacy[rel][0]
        os.makedirs(os.path.dirname(fulls[rel]), exist_ok=True)
        with open(fulls[rel], "wb") as f:
            f.write(data)
        patches[plain(rel)] = (fulls[rel], len(data), rel)
        today = len(L.parse(legacy[rel][0] if rel in legacy else L.make(original, result))[2])
        row = {"fixes": owners, "strict": rel in strict, "stored": len(L.parse(data)[2]), "stored_today": today,
               "patch_bytes": len(data), "original": len(original), "result": len(result)}
        if rel in rewritten:
            row.update(append_only=True, result=len(rewritten[rel]))
        if rel in strict:
            led, rep = strict[rel][1], strict[rel][2]
            row.update(fields=len(led["changed"]), appended=len(led["appended"]), warnings=rep["warnings"],
                       whole_game=rep.get("whole_game"))
            if write_ledgers:
                lp = os.path.join(led_dir, *(rel + ".ledger.json").split("/"))
                os.makedirs(os.path.dirname(lp), exist_ok=True)
                with open(lp, "w", encoding="utf-8") as f:
                    json.dump(led, f, indent=1)
        else:
            row["why"] = legacy[rel][1]
        rows[rel] = row
    out = {"patches": len(rows), "strict": len(strict), "legacy": sorted(legacy),
           "stored": sum(r["stored"] for r in rows.values()), "stored_today": sum(r["stored_today"] for r in rows.values()),
           "stored_strict": sum(r["stored"] for r in rows.values() if r["strict"]),
           "stored_strict_today": sum(r["stored_today"] for r in rows.values() if r["strict"])}
    if write_ledgers:
        os.makedirs(led_dir, exist_ok=True)
        with open(os.path.join(led_dir, "strict-report.json"), "w", encoding="utf-8") as f:
            json.dump(dict(out, rows=rows), f, indent=1)
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--builder", help="Longshot with `mod asset`; left out: the game's files are read from --romfs")
    p.add_argument("--profile", help="with --builder: a profile whose game is built")
    p.add_argument("--map-list", help="UTF-8 list of all served maps instead of test/local/world.json, "
                   "one Banc/<folder>/<name>_Static or _Dynamic.bcett.byml path per line, optional .zs suffix")
    p.add_argument("--only", default="")
    p.add_argument("--list", action="store_true")
    p.add_argument("--romfs", default="", help="the seed maker's copy of the game's files (read only): where the packs with a "
                   "block's push curve are found (fast_push)")
    p.add_argument("--whole-files", action="store_true", default=True, help="make the files the game lacks too (epona_song's flow, "
                   "served as an alias of the song's flow and a patch of it, eponaAlias: made from the game's flow; and Triforce Hunt's "
                   "ending, an alias of Defeat_Ganon's flow and a patch of it, triforceAlias): as it is without this switch")
    p.add_argument("--without-whole-files", dest="whole_files", action="store_false", help="leave those two out: for a trial of "
                   "the other fixes, never for play or a release")
    p.add_argument("--no-scan", action="store_true", help="leave out the whole-game check of the patches' stored bytes (hours): "
                   "for use on this PC; the release scans the package itself")
    p.add_argument("--check-romfs", default="", help="the game's romfs (read only) every patch's stored bytes are "
                   "checked against, whole (strict_patch.write_checked); default: the profile's game")
    p.add_argument("--stock-data", help="local mod data --lists maps,actors --json --out FILE from the tested build")
    o = p.parse_args()
    if bool(o.builder) != bool(o.profile):
        p.error("--builder and --profile go together")
    if not o.builder and not o.list and (o.stock_data or not o.romfs):
        p.error("give --romfs (the game's files), or --builder and --profile")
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
        left = os.path.join(MOD, "extracted-assets")
        if not o.builder and os.path.isdir(left):   # (own_builder's own folder, as a stopped run left it: its files would be
            shutil.rmtree(left)                     #  read as this run's, and a flow the game lacks ends the diff)
        run(o, R, todo, only, {k: cut[k] for k in keys})
        ok = not only
    finally:
        if ok:
            shutil.rmtree(aside, ignore_errors=True)
        elif os.path.isdir(os.path.join(aside, "romfs")):
            shutil.rmtree(romfs, ignore_errors=True)
            shutil.move(os.path.join(aside, "romfs"), romfs)
            shutil.rmtree(aside, ignore_errors=True)
    if not o.whole_files:   # (last, where it is read)
        print(NOT_WHOLE)


# (what a set made with --without-whole-files lacks; release_build.py check_fixes refuses one)
NOT_WHOLE = ("NOT A WHOLE SET (--without-whole-files): Triforce Hunt has no ending (triforce_win) and Epona's Song brings no "
             "Epona (epona_song). For a trial only: never play it, never carry it on; the gate and the release refuse it")


def run(o, R, todo, only, made_for):
    """Extract, apply typed and asset changes, and write preparation metadata."""
    # The shipped set needs runtime variants even when the menu hides Fast Push.
    night = None
    pushes = []
    ring = None
    own = []
    def builder(*args):
        if not o.builder:
            if not own:   # (the game's dictionaries are read once, when a file is first asked for)
                own.append(own_builder(R, o.romfs))
            return own[0](*args)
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
            if name == "fast_push":
                pushes = push_ops(R, fs)
                out = {}
            elif name == "lake_ring":
                ring = ring_patch(R, fs[RING_PACK])
                out = {}
            else:
                out = fn(fs)
            if name == "skulltulas_day":
                night = night_variant(R, fs, out)
            if name in COMFORT_FLOWS:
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
    owner = {}
    for name, paths, _ in todo:
        if not only or name in only:
            for x in paths:
                owner.setdefault(plain(x), set()).add(name)
    if ring:   # (the ring's hit zone: a key patch of a file inside its pack; the pack itself is the game's, no patch of it)
        typed.append(ring)
        owner.setdefault(ring["target"], set()).add("lake_ring")
        print("%s: %d key ops (typed): %s" % (ring["target"], len(ring["ops"]), "; ".join("%s %s" % (o["path"], o["value"]) for o in ring["ops"])))
    r = builder("diff")
    if r.returncode != 0:
        sys.exit("diff: %s" % (r.stdout + r.stderr).strip()[-600:])
    # (`mod asset diff` finds which files changed and names their patches; each patch is then written again by
    #  tools/strict_wire.py: the strict writer (strict_patch.py) where the fix edits the game's file, every unchanged
    #  byte taken from the player's own file, only our bytes stored, a ledger beside it and the stored bytes checked
    #  against the whole game; today's tools/lspatch.py where the fix writes the file anew (listed, not strict). Either
    #  way the same result, checked: it applies to the game's file to make the file as the fixes made it.)
    patches = {}
    items, fulls = [], {}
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
                    with open(full, "rb") as f:
                        if lspatch().apply(orig[plain(rel)], f.read()) != made:   # (diff's own, of the same files)
                            raise ValueError("`mod asset diff`'s patch makes another file")
                except ValueError as e:
                    sys.exit("%s: %s" % (rel, e))
                items.append((rel, orig[plain(rel)], made, sorted(owner.get(plain(rel), ()))))
                fulls[rel] = full
    if any(plain(k) == plain(R.EPONA_OWN_FLOW) for k in new_files):   # (the flow its alias serves: the game's, read)
        qol()
        import epona_alias
        base = plain(epona_alias.SOURCE)
        if base not in orig:
            r = builder("extract", "--force", base)
            if r.returncode != 0:
                sys.exit("Epona: extract %s: %s" % (base, (r.stdout + r.stderr).strip()[-600:]))
            with open(os.path.join(MOD, "extracted-assets", *base.split("/")), "rb") as f:
                orig[base] = f.read()
    alias = epona_alias_item(R, orig, new_files, romfs_out=os.path.join(MOD, "romfs"))
    if alias:
        items.append(alias)
        fulls[alias[0]] = os.path.join(MOD, "romfs", *(alias[0] + ".lspatch").split("/"))
    # (Triforce Hunt's ending, first update: made always with the files the game lacks, as one prepared set serves every
    #  seed; inert until a hunt seed asks for it. tools/triforce_alias.py; written strict or not at all, below)
    tri = triforce_alias_item(R, orig, builder) if o.whole_files and (not only or "triforce_win" in only) else None
    if tri:
        items.append(tri)
        fulls[tri[0]] = os.path.join(MOD, "romfs", *(tri[0] + ".lspatch").split("/"))
        owner.setdefault(plain(tri[0]), set()).add(tri[3][0])
    # (a story flow the fixes rewrite whole: its fix as Longshot 4.2's typed flow ops where they say it exactly, so the
    #  mod ships the ops and not the flow's bytes; tools/typed_flows.py, checked equivalent to the fix's flow)
    flows, items, flow_report = typed_flow_items(R, items, fulls, skip=set(new_files) | ({tri[0]} if tri else set()))
    typed += flows
    if not only:   # (--only is a trial: the mod's files are written by a whole run alone)
        os.makedirs(os.path.join(MOD, "data"), exist_ok=True)
        with open(os.path.join(MOD, "data", "fixes_typed.json"), "w", encoding="utf-8") as f:
            json.dump(typed, f)
    served_now = {}
    strict = strict_patches(o, items, fulls, patches, write_ledgers=not only, evfl=R.evfl_module(), served=served_now)
    if tri and tri[0] not in served_now:   # (only the strict, append-only patch stores nothing of the game's: no other kind)
        sys.exit("Triforce Hunt's ending: its patch was not written append-only (tools/flow_append.py build_whole)")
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
            if os.path.exists(os.path.join(MOD, "extracted-assets", *rel.split("/"))):   # (the Epona alias has none)
                os.remove(os.path.join(MOD, "extracted-assets", *rel.split("/")))
            dropped.add(rel)
            del patches[rel]
    for name, why in sorted(over.items()):
        print("LEFT OUT %s: over the cap of %d a patch (%s): needs a typed patch" % (name, SIZE_CAP, "; ".join(why)))
    total = sum(size for _, size, _ in patches.values())
    if total > TOTAL_CAP:
        sys.exit("the patches: %d bytes, over the cap of %d" % (total, TOTAL_CAP))
    if not only and (not pushes or set(COMFORT_FLOWS).intersection(over)
                                or not set(COMFORT_FLOWS).issubset({n for rel in list(patches) + [plain(t["target"]) for t in flows]
                                                                    for n in owner.get(rel, ())})):
        sys.exit("Missing a switchable comfort patch")
    kept = sorted({n for rel in list(patches) + [plain(t["target"]) for t in typed] for n in owner.get(rel, ())})
    print("patches: %d files, %d bytes in all (cap %d; %d a patch); fixes in: %s" % (len(patches), total, TOTAL_CAP, SIZE_CAP, ", ".join(kept)))
    # what each patched file is served as (the entry reads it back: its length and FNV-1a 32, src/fixcheck.ts)
    if night and (plain(night["pack"]) not in patches or plain(night["from"]) not in patches):
        sys.exit("Missing night Skulltula patch")
    assets = {}
    for rel, (_, _, served) in sorted(patches.items()):
        if served in new_files:   # (the Epona alias's patch: what it serves is the made file, below)
            continue
        with open(os.path.join(MOD, "extracted-assets", *rel.split("/")), "rb") as f:
            data = f.read()
        assets[served] = [len(data), fnv(data)]
    for served, data in sorted(new_files.items()):   # (stage E's files the game lacks, whole; the alias's as served)
        data = served_now.get(served, data)
        assets[served] = [len(data), fnv(data)]
    # (the game's copies go once the patches are made: the mod's folder holds none, as `mod check` of a release asks)
    import shutil
    shutil.rmtree(os.path.join(MOD, "extracted-assets"), ignore_errors=True)
    if not only:
        made = {"questFlow": True, "shopFlow": True, "guardFlow": True, "gerudoFlow": True, "swordFlow": True, "night": night, "comfort": {"push": pushes, "bowling": R.BOWLING_OUT_EVENT},
                "doors": door_variants(R, orig), "fixes": kept, "left_out": sorted(over), "bytes": total, "typed": len(typed),
                "ops": sum(len(t.get("placements", ())) + len(t.get("rows", ())) for t in typed), "cut": made_for, "assets": assets}
        if alias and plain(alias[0]) in patches:   # (src/content.ts: the alias declared before the patch applies)
            made["eponaAlias"] = True
        if tri and plain(tri[0]) in patches:   # (src/content.ts: Triforce Hunt's ending's alias, declared at every start)
            made["triforceAlias"] = True
        made["typedFlows"] = sorted(t["target"] for t in flows)   # (no asset patch: Longshot writes them from the ops)
        if "lake_tree" in kept:   # (src/fixcheck.ts vineCatch: the content module declares the catch the maps' ops name)
            try:
                made["vine"] = vine_made(R, typed, vine_name(R))
            except ValueError as e:
                sys.exit("lake_tree: %s" % e)
        if ring:   # (src/fixcheck.ts ringFix: the entry reads the zone back from this pack as served)
            made["ring"] = {"pack": RING_PACK, "target": RING_SHAPE}
        with open(os.path.join(MOD, "data", "fixes.json"), "w", encoding="utf-8") as f:
            json.dump(made, f)
        print("strict: %d of %d patches strict, %d stored bytes (today's writer: %d); not strict, kept as today's: %s"
              % (strict["strict"], strict["patches"], strict["stored"], strict["stored_today"],
                 ", ".join(sorted(strict["legacy"])) or "none"))
        print("typed flows: %d story flows as typed ops (%s); kept as asset patches: %s"
              % (len(flows), ", ".join(sorted(plain(t["target"]) for t in flows)) or "none",
                 "; ".join("%s: %s" % (k, v[:160]) for k, v in sorted(flow_report.items())) or "none"))


if __name__ == "__main__":
    main()
