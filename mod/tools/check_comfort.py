# @way2-check suite=rules needs=scene seconds=? why="the comfort settings' edits against the game's own files"
"""Read-only. Pass the frozen rando tools directory and the local RomFS root."""
import base64
import json
import re
import subprocess
import sys
from pathlib import Path
import zstandard as zs
sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_fixes as maker
import typed_flows

sys.path.insert(0, sys.argv[1])
import rando_seed as R

root = Path(sys.argv[2])
ds = R.dictionaries(str(root), zs)
ev = R.evfl_module()


def read(path):
    return R.unpack((root / path).read_bytes(), zs, ds)


def chart(raw):
    f = ev.EventFlow()
    f.read(raw)
    return f.flowchart


def project(fc, arm, flag):
    def resolve(e):
        if e and e.name.startswith("WWChoice"):
            assert e.data.actor_query.v.v == "EventQueryIsGameDataBool"
            assert e.data.params.data["GameDataName"] == flag
            return e.data.cases[arm].v
        return e

    def name(e):
        return resolve(e).name.removeprefix("WWAlt") if e else None

    pending = [p.main_event.v for p in fc.entry_points]
    graph = {("entry", p.name): name(p.main_event.v) for p in fc.entry_points}
    while pending:
        e = resolve(pending.pop())
        if not e or name(e) in graph:
            continue
        d = e.data
        edges = {k: getattr(d, k).v for k in ("nxt", "join") if hasattr(d, k)}
        edges.update({i: v.v for i, v in getattr(d, "cases", {}).items()})
        edges.update({i: v.v for i, v in enumerate(getattr(d, "forks", []))})
        pending.extend(edges.values())
        op = getattr(d, "actor_query", None) or getattr(d, "actor_action", None)
        graph[name(e)] = (type(d), (d.actor.v.identifier.name, op.v.v) if op else None,
                          getattr(getattr(d, "params", None), "data", {}), {k:name(v) for k,v in edges.items()})
    return graph


for path, which, key in [(R.FISH_FLOW, "fish", "AnyFish"), (R.SKULL_KID_FLOW, "skull kid", "FastSkullKid"),
                         (R.GALLERY_FLOW, "gallery", "ArcheryWins"), (R.HORSE_ARCHERY_FLOW, "horse", "ArcheryWins"),
                         (R.BOWLING_FLOW, "bowling", "ArcheryWins"), (R.OPENING, "opening", "SkipOpening"),
                         (R.SWORD_FLOW, "sword", "ReplaceKokiriSword"),
                         (R.GUARDS_FLOW, "guards", "CastleGuards"),
                         (R.GERUDO_GUARDS_FLOW, "gerudo", "GerudoGuards"),
                         (R.SHOP_FLOW, "shops", "ShuffleShops")]:
    raw = read(path)
    if which == "bowling":
        raw = R.bowling_order_flow(raw)
    if which == "sword":
        assert maker.COMFORT_FLOWS.get("kokiri_sword_chest") == key, "sword event always shortened"
    if which == "shops":
        assert maker.COMFORT_FLOWS.get("shop_bottles") == key
    if which == "guards":
        assert maker.COMFORT_FLOWS.get("castle_guards") == key, "castle guards always let Link pass"
    if which == "gerudo":
        assert maker.COMFORT_FLOWS.get("gerudo_guards") == key, "Gerudo guards always let Link pass"
    transform = {"shops": lambda data: maker.shop_flow(R, data), "guards": R.castle_guards_pass, "gerudo": R.gerudo_guards_pass, "sword": R.sword_chest_plain,
                 "opening": R.opening_skip, "bowling": R.bowling_out_flow}
    on = transform[which](raw) if which in transform else R.qol_flow(raw, which)
    flag = maker.race_won_flag().split(".")[0] + "." + key
    made = maker.comfort_flow(R, raw, on, key)
    for arm, expected in enumerate((on, raw)):
        assert project(chart(made), arm, flag) == project(chart(expected), arm, flag), (which, arm)
    patch = maker.lspatch().make(read(path), made)
    assert len(patch) <= maker.SIZE_CAP
    print(which, "both graphs match", len(patch))



def shop_walk(flow, start, on, item, held=(), child=False, room=True):
    """The shops' flow played from the event `start` with Shops on or off, for one item: the names of the events passed,
    up to the first one that is no question or whose answer is not given here."""
    flag = maker.race_won_flag().split(".")[0] + ".ShuffleShops"
    by, path = {e.name: e for e in flow.events}, []
    e = by[start] if on else by.get("WWAlt" + start, by[start])
    while e and e.name not in path:
        path.append(e.name)
        if not isinstance(e.data, ev.SwitchEvent):
            break
        p = getattr(e.data.params, "data", None) or {}
        yes = {("EventQueryIsGameDataBool", flag): on,
               ("EventQueryIsGameDataString64", "Shop_SelectItemName"): p.get("Value") == item,
               ("EventQueryPlayerIsChild", None): child,
               ("EventQueryCanAddToPorchByGameData", None): room,
               ("EventQueryIsExistInPouch", None): p.get("Actor") in held}.get((e.data.actor_query.v.v, p.get("GameDataName")))
        if yes is None:
            break
        e = e.data.cases[0 if yes else 1].v
    return [n.removeprefix("WWAlt") for n in path]


shop_fix, = [fn for name, _, fn in maker.fixes(R, [], [], maker.cut_settings(), push_packs=[]) if name == "shop_bottles"]
stock_shop = read(R.SHOP_FLOW)
shop = chart(maker.comfort_flow(R, stock_shop, shop_fix({R.SHOP_FLOW: stock_shop})[R.SHOP_FLOW], "ShuffleShops"))
# (Event25: the Goron and Zora shops' question of a tunic; Event491: on to the sale; Event173: "still just for adults", bug 787)
for tunic in ("Armor_Adult_Goron", "Armor_Adult_Zora"):
    for on, child in ((True, True), (True, False), (False, True), (False, False)):
        path = shop_walk(shop, "Event25", on, tunic, child=child)
        assert path[-1] == ("Event491" if on or not child else "Event173"), ("Shops", on, "child", child, tunic, path)
print("tunics: sold at either age with Shops on, as the game's own with it off")


SUPPLIES = {}   # (bundles of seeds, arrows and bombs, by the name the shop knows its ware by: their kind to the shops' flow)


def shop_sale(flow, on, item, room=0, held=(), first=True, start="NormalFlow", early=False, where="KokiriForest_Shop_Talking", flags=()):
    """One item chosen on a shelf, played through the shops' flow from its very start to the shelves again, with rupees
    enough and "yes" to every question: what is said, paid, handed over and marked sold, in order. `room`: the game's
    answer to "is there room" (0 yes, 1 it overflows but can be got, 2 no), asked before "Buy?" and once more after. `early`: the Goron's Ruby quest is not done, no quiver and no
    seed bag was ever got (what the game asks of its bombs, arrows and seeds). `where`: the flag of the shop Link is in. `flags`: the mod's other
    flags that are set (SellDekuShield: the Kokiri shop's shield is the seed's; SellEveryShelf: every other shelf is)."""
    own = maker.race_won_flag().split(".")[0] + ".ShuffleShops"
    lit = {own.split(".")[0] + "." + f for f in flags}
    entry = {p.name: p.main_event.v for p in flow.entry_points}
    kind = {"Item_Arrow_Normal": 3, "Item_Bomb": 4, "Weapon_Shield_Deku": 6, "Weapon_Shield_Hylian": 7}.get(item, SUPPLIES.get(item, 8))
    done, asked = [], [0]

    def answer(d, p):
        does, name = d.actor_query.v.v, p.get("GameDataName")
        known = {"EventQueryCheckIsSoldOutSelectItem": 2, "EventQueryCheckShopSelectItemName": kind, "EventQueryCheckBuyResult": 0,
                 "EventQueryCanAddToPorchByGameData": room, "EventQueryTalkChoice2": 0, "EventQueryHavePlayedGetEventAtShop": int(first),
                 "EventQueryIsExistInPouch": int(p.get("Actor") not in held), "EventQueryPlayerIsChild": 0,
                 "EventQueryRandomChoice3": 0,
                 "EventQueryIsGameDataBoolExp": int(early and name == "Get_StoneOfFire_IsCompleted_Exp"),
                 "EventQueryIsGameDataString64": int(p.get("Value") != item),
                 "EventQueryIsGameDataBool": 0 if name == own and on or name in lit or name == where or str(name).startswith("IsGet.")
                 and not (early and name in ("IsGet.Item_BulletBag_Small", "IsGet.Item_Quiver_Small")) else 1}
        assert does in known, ("a question this walk does not know", does)
        return known[does]

    def play(e, until=None):
        """the events from e: a Return's value, or None at the end or at the browsing again"""
        while e and e is not until:
            asked[0] += 1
            assert asked[0] < 2000, "the walk goes round"
            d = e.data
            if isinstance(d, ev.SwitchEvent):
                e = d.cases[answer(d, getattr(d.params, "data", None) or {})].v
            elif isinstance(d, ev.SubFlowSwitchEvent):
                e = d.cases[play(entry[d.entry_point_name])].v
            elif isinstance(d, ev.ReturnEvent):
                return d.value
            elif isinstance(d, ev.ForkEvent):
                for branch in d.forks:
                    play(branch.v, d.join.v)
                e = d.join.v
            elif isinstance(d, ev.SubFlowEvent):
                if not d.res_flowchart_name and not d.entry_point_name.startswith("Buy_ReturnStart"):
                    play(entry[d.entry_point_name])
                e = d.nxt.v
            else:
                does = getattr(d, "actor_action", None) and d.actor_action.v.v
                what = {"EventTalk": "said", "EventTriggerPayItemPriceAtShop": "paid", "EventTriggerGetItemAtShop": "given",
                        "EventTriggerAddShopItemSoldNum": "sold", "EventTriggerSendErrorToEventResource": "error"}.get(does)
                if what:
                    done.append(d.params.data["MessageId"].split(":")[-1] if what == "said" else what)
                e = d.nxt.v
        return None

    play(entry[start])
    return done


# Bug 786. The game is asked for room twice: before "Buy?" (Event303, whose 2 is "your bag's full", Shop_03) and after the
# yes (Event77). What it answers for an item is its pouch table's to say (AI/PouchSystemActor.event.root.ainb and the
# code of its QueryIsMaxStockNum, read 2026-12-24; the game runs Seven682 and Sale682 saw the same split): a bundle is
# asked as what it holds; a key item always fits, but for a fixed maximum; what can be stacked fits up to its maximum; any
# other thing fits only while Link has none of it.
pouch = {row["__RowId"].split("/")[-1].split(".")[0]: row for row in maker.json_of(R.byml_parse(
    read(next(p.relative_to(root).as_posix() for p in root.glob("RSDB/PouchActorInfo.Product.*.rstbl.byml.zs"))))[0])}


def room_with_one(item):
    """the game's answer for an item Link has one of (nothing near its maximum)"""
    row = pouch[item]
    return 0 if row.get("BundleActor") or row["PouchCategory"] == "KeyItem" or row.get("PouchStockable") else 2


FULL = ["Shop_01_02_1", "Shop_03"]   # (the keeper agrees, then takes it back: the bag is full; seen in Seven682's pictures)
SOLD = {"paid": 1, "given": 1, "sold": 1, "error": 0}
assert shop_sale(shop, False, "Item_Hookshot", 2) == FULL, "the game's own refusal is not the one seen in the game"
assert shop_sale(shop, False, "Item_Hookshot", 0) == ["Shop_01", "sold", "paid", "given", "Shop_07"]
assert shop_sale(shop, False, "Item_Hookshot", 1)[:2] == ["Shop_01", "Shop_04"]   # ("Still wanna make the purchase?")
families = json.loads(re.sub(r",(\s*\])", r"\1", re.search(r"FAMILIES[^=]*= (\[\n.*?\n\]);", (
    Path(__file__).parents[1] / "src/families.ts").read_text(encoding="utf-8"), re.S)[1]))
assert len(families) == 9 and families[0][0] == ["Item_BombBag_Small"] and families[3][1][0] == "Item_Longshot", families
refused = set()
for family in families:
    last = family[-1][0]
    for item in (name for tier in family[:-1] for name in tier if name in pouch):
        room = room_with_one(item)
        if room:
            refused.add(item)
        # (one held, the family's last not: its next tier is sold, once, whatever the game's own answer)
        for first in (True, False):
            did = shop_sale(shop, True, item, room, held=(item,), first=first)
            assert {k: did.count(k) for k in SOLD} == SOLD and FULL[-1] not in did, (
                "a shelf's upgrade Link holds the first of is not sold", item, "the game's answer", room, did)
            assert did == shop_sale(shop, False, item, 0, first=first), ("not sold as the game sells", item, did)
        # (the family whole: nothing more to give, so nothing is paid)
        if room:
            assert shop_sale(shop, True, item, 2, held=(item, last)) == FULL, ("rupees for nothing", item)
assert refused == {"Item_Hookshot", "Weapon_Range_Bow", "Item_Range_Bow", "Weapon_Range_SlingShot", "Item_Range_SlingShot"}, refused
# (all else, and all with Shops off, as the game's own: really full, it overflows ("Still wanna make the purchase?", a yes
#  pays), and room)
for item in (*sorted(refused), "Item_Longshot", "Item_Arrow_Normal", "Item_Bomb", "Weapon_Boomerang", "Item_Token_Gold", "Item_Dungeon_SmallKey"):
    game = chart(stock_shop)
    for room in (0, 1, 2):
        for on in (False, *((True,) if room < 2 or item not in refused else ())):
            did = shop_sale(shop, on, item, room, held=(item,))
            assert did == shop_sale(game, False, item, room, held=(item,)), ("not the game's own way", on, item, room, did)
            assert did.count("paid") == did.count("given") == (room < 2), (on, item, room, did)
print("a shelf's upgrade already held: sold from the choice to the shelf, until the family's last; every other refusal the game's own")

# Bug 802 (seen in the game, 12-24: a check's shelf with Five Bombs, a Bomb Bag with room and the money, child and adult:
# refused, no reason said). Of its seeds, arrows and bombs the game asks more: a seed bag got, a quiver got, the Goron's
# Ruby quest done. A seed's shelf sells a chest's bundle, by its own name; the game's own shelves are named Shop_...
actors = {row["__RowId"].split("/")[-1].split(".")[0]: row for row in maker.json_of(R.byml_parse(
    read(next(p.relative_to(root).as_posix() for p in root.glob("RSDB/ActorInfo.Product.*.rstbl.byml.zs"))))[0])}
for name, row in pouch.items():
    supply = {"Item_DekuSeed": 2, "Item_Arrow_Normal": 3, "Item_Bomb": 4}.get((row.get("BundleActor") or "").split("/")[-1].split(".")[0])
    if supply:
        SUPPLIES[actors.get(name, {}).get("ActorName") or name] = supply
own_wares = {n for n in SUPPLIES if n.startswith("Shop_")}
assert len(own_wares) == 9 and {"Item_BombBundle_Small", "Obj_ArrowBundle_Medium", "TBox_DekuSeedBundle"} <= SUPPLIES.keys(), SUPPLIES
game = chart(stock_shop)
for item in (*sorted(SUPPLIES), "Item_Bomb", "Item_Arrow_Normal"):
    no = shop_sale(game, False, item, 0, early=True)
    assert no and not {"paid", "given", "sold"} & set(no), ("the game's own refusal is not the one seen in the game", item, no)
    for room in (0, 1, 2):
        # (the game's own ware, and everything with Shops off: refused as the game does, nothing paid)
        assert shop_sale(shop, False, item, room, early=True) == no, ("Shops off is not the game's own", item, room)
        did, sale = shop_sale(shop, True, item, room, early=True), shop_sale(game, False, item, room)
        assert did == (no if item in own_wares else sale), (
            "a game's own shelf sells before its time" if item in own_wares else "a check's shelf of supplies is refused", item, room, did)
        assert did.count("paid") == did.count("given") == (room < 2 and item not in own_wares), (item, room, did)
        assert shop_sale(shop, True, item, room) == sale, ("not the game's own once all is had", item, room)
print("a check's shelf of bombs, arrows or seeds: sold where there is room, whatever the game asks of its own shelves; those as they were")

# Bug 870. Some shops ask before that, as soon as a ware is chosen: the Goron shop and the Market's Bazaar have no bombs until
# the Goron's Ruby quest is done (Outofstock_SelectBomb), both Bazaars and the Zora shop no arrows until a quiver was got
# (Outofstock_SelectArrow). The whole way of a chosen ware is played here, in each shop; a check's supplies are sold as any
# ordinary ware is there at that time (a Goron's thanks grow warmer with his quest).
SHOPS = sorted({p["GameDataName"] for e in game.events for p in [getattr(getattr(e.data, "params", None), "data", None) or {}]
                if str(p.get("GameDataName")).endswith("_Shop_Talking")})
assert len(SHOPS) == 8, SHOPS
chosen = dict(start="Outofstock_SelectBomb")
asks_first = {}
for where in SHOPS:
    for item in (*sorted(SUPPLIES), "Item_Bomb", "Weapon_Boomerang"):
        no = shop_sale(game, False, item, early=True, where=where, **chosen)
        assert shop_sale(shop, False, item, early=True, where=where, **chosen) == no, ("Shops off is not the game's own", where, item)
        did, sale = shop_sale(shop, True, item, early=True, where=where, **chosen), shop_sale(game, False, item, where=where, **chosen)
        ordinary = shop_sale(game, False, "Weapon_Boomerang", early=True, where=where, **chosen)
        assert all(way.count("paid") == way.count("given") == 1 for way in (sale, ordinary)), (where, item, sale, ordinary)
        if item in SUPPLIES and no != shop_sale(game, False, item, early=True, where=where):
            asks_first.setdefault(SUPPLIES[item], set()).add(where.removesuffix("_Shop_Talking"))
        if item in own_wares:
            assert did == no and "paid" not in no, ("a game's own shelf sells before its time", where, item, did)
        else:
            assert did == ordinary, ("a check's shelf of supplies is refused as soon as it is chosen", where, item, did)
        assert shop_sale(shop, True, item, where=where, **chosen) == sale, ("not the game's own once all is had", where, item)
assert asks_first == {4: {"GoronCity", "Market_Hylia_018"}, 3: {"KakarikoVillage_Hylia_018", "Market_Hylia_018", "ZoraDomain"}}, asks_first
print("a check's shelf of bombs, arrows or seeds: sold in every shop, those too that ask as soon as it is chosen; the game's own as they were")

# Bug 855 (the Deku Shield's refusal seen in the game, 12-24). The game sells no second shield, and a check's shelf with one
# stayed for sale for ever once Link had that shield from elsewhere. The game knows its own shelf's shield and a check's by the
# same name, so its own shelves have to be told by the shop: the Kokiri shop has the Deku Shield, the Bazaars the Hylian,
# until the seed takes the shelf too (the two flags). A tunic goes the same way: the Goron shop has the one, the Zora shop the
# other, and a check's tunic bought second was refused for good.
OWN_SHIELDS = {"Weapon_Shield_Deku": ("SellDekuShield", {"KokiriForest_Shop_Talking"}),
               "Weapon_Shield_Hylian": ("SellEveryShelf", {"Market_Hylia_018_Shop_Talking", "KakarikoVillage_Hylia_018_Shop_Talking"}),
               "Armor_Adult_Goron": ("SellEveryShelf", {"GoronCity_Shop_Talking"}),
               "Armor_Adult_Zora": ("SellEveryShelf", {"ZoraDomain_Shop_Talking"})}
for item, (flag, homes) in OWN_SHIELDS.items():
    other, = {f for f, _ in OWN_SHIELDS.values()} - {flag}
    for where in SHOPS:
        for flags in ((), (flag,), (other,), (flag, other)):
            for room in (0, 1, 2):
                own_way = shop_sale(game, False, item, room, held=(item,), where=where)
                assert own_way.count("paid") == own_way.count("given") == (room < 2), (where, item, room, own_way)
                assert shop_sale(shop, False, item, room, held=(item,), where=where, flags=flags) == own_way, ("Shops off is not the game's own", where, item, room)
                did = shop_sale(shop, True, item, room, held=(item,), where=where, flags=flags)
                if room < 2 or where in homes and flag not in flags:
                    assert did == own_way, ("not the game's own way", where, item, flags, room, did)
                else:
                    assert did == shop_sale(game, False, item, 0, where=where), ("a check's shield or tunic is not sold to a Link who has one", where, item, flags, did)
print("a check's shelf of a shield or tunic Link has: sold; the game's own shelf of one, where the seed left it: refused as the game does")


NODE = Path.home() / "AppData/Local/mise/installs/node/22.23.5/node.exe"
READ_BACK = """
const src = process.argv[1];
const { readFlowSliced } = await import(src + "evflread.ts");
const { gaugeFlowHeld, gaugeHeld, gaugeOps, bottleRoutesWrong } = await import(src + "gauge.ts");
const { MOD_ID } = await import(src + "fixed.ts");
const asked = JSON.parse(await new Response(process.stdin).text());
const buffer = (b64) => Uint8Array.from(Buffer.from(b64, "base64")).buffer, step = async () => {};
const out = { mod: MOD_ID, ops: gaugeOps(), wrong: {} };
for (const [name, b64] of Object.entries(asked.files ?? {})) {
  out.wrong[name] = { all: (await gaugeFlowHeld(buffer(b64), MOD_ID, step, true)).wrong, routes: bottleRoutesWrong(await readFlowSliced(buffer(b64), step), MOD_ID) };
}
if (asked.joined) {
  const events = asked.joined.map((e) => ({ ...e, cases: new Map(e.cases) }));
  const flow = { events, byName: new Map(events.map((e) => [e.name, e])), entries: new Map() };
  out.wrong.joined = { all: [...gaugeHeld(flow, MOD_ID).wrong, ...bottleRoutesWrong(flow, MOD_ID)] };
}
console.log(JSON.stringify(out));
"""


def read_back(**asked):
    """what the mod's own check at the start (src/gauge.ts) finds wrong in real flows"""
    out = subprocess.run([str(NODE) if NODE.is_file() else "node", "--experimental-transform-types", "--no-warnings",
                          "--input-type=module", "-e", READ_BACK, (Path(__file__).resolve().parents[1] / "src").as_uri() + "/"],
                         input=json.dumps(asked), check=True, stdout=subprocess.PIPE, encoding="utf-8").stdout
    return json.loads(out.strip().splitlines()[-1])


def check_start():
    """The start holds a seed with Shops until gaugeFlowHeld finds the served DisplayShop as made (main.ts, "check gauge"):
    a wrong name there would hold every such seed. Asked here of the real file, made and patched; the game's own and one
    made without the last cures (787, 786, 802, 855) are named wrong."""
    made = maker.comfort_flow(R, stock_shop, shop_fix({R.SHOP_FLOW: stock_shop})[R.SHOP_FLOW], "ShuffleShops")
    tiers = maker.shop_next_tiers(R, R.shop_tunic_flow(maker.shop_bottles(R, stock_shop)))
    files = {"made": made, "game": stock_shop,
             "before": maker.comfort_flow(R, stock_shop, maker.shop_bottles(R, stock_shop), "ShuffleShops"),
             "no supplies": maker.comfort_flow(R, stock_shop, maker.shop_shields(R, tiers), "ShuffleShops"),
             "no shields": maker.comfort_flow(R, stock_shop, maker.shop_supplies(R, tiers), "ShuffleShops")}
    lacking = {"game", "before", "no supplies", "no shields"}
    # (the data prepared on this PC, where there is any: its patch on the game's file, held to its pin as with Shops off)
    mod = Path(__file__).resolve().parents[1]
    ready, pins = mod / "romfs" / (R.SHOP_FLOW + ".lspatch"), mod / "data/fixes.json"
    if ready.is_file() and pins.is_file():
        served = files["prepared"] = maker.lspatch().apply(stock_shop, ready.read_bytes())
        h = 0x811c9dc5
        for c in served:
            h = ((h ^ c) * 0x01000193) & 0xFFFFFFFF
        assert json.loads(pins.read_text(encoding="utf-8"))["assets"][R.SHOP_FLOW] == [len(served), h], "the prepared DisplayShop is not its pin's"
    got = read_back(files={name: base64.b64encode(data).decode() for name, data in files.items()})
    for name in files:
        routes = got["wrong"][name]["routes"]
        assert bool(routes) == (name in lacking), ("the start's check of the shops' flow", name, routes)
        # (without the gauge's typed patch, which Longshot puts on after the asset patch, the start refuses each)
        assert "GaugeTell is not in the flow" in got["wrong"][name]["all"], name
    # (that patch on top, as Longshot applies it: nothing is wrong)
    word = maker.race_won_flag().split(".")[0]
    for name in files.keys() - lacking:
        joined, left = typed_flows.apply_ops(typed_flows.model(typed_flows.read(ev, files[name])), got["ops"], got["mod"], word)
        assert not left, (name, left)
        kinds = {"Action": 0, "Switch": 1, "Fork": 2, "Join": 3, "SubFlow": 4, "SubFlowSwitch": 5, "Return": 6}
        rows = [{"name": n, "kind": kinds[e["t"]], "actor": (e.get("actor") or [None])[0], "does": e.get("do"),
                 "params": e.get("params"), "next": e.get("next"), "cases": list((e.get("cases") or {}).items())}
                for n, e in joined["events"].items()]
        wrong = read_back(joined=rows)["wrong"]["joined"]["all"]
        assert not wrong, ("the start would hold every seed with Shops", name, wrong)
    print("the start's check of the shops' flow passes on the real file" + (", the prepared one and its pin" if "prepared" in files else
          " (none prepared here)") + "; the game's own and one without the last cures are named wrong")


check_start()

packs = maker.push_packs(R, str(root))
files = {p:read(p) for p in packs}
patches = maker.push_ops(R, files)
by_target = {p["target"]:p["ops"] for p in patches}
seen = set()
for raw in files.values():
    parts = R.sarc_read(raw)
    for target in by_target.keys() & parts.keys():
        data = parts[target]
        curve = maker.json_of(R.byml_parse(data)[0][1]["MoveSpeed"])
        for op in by_target[target]:
            if op["path"] == "MoveSpeed/MaxX":
                curve["MaxX"] = op["value"]
            else:
                curve["Data"][int(op["path"].split("/")[-1])] = op["value"]
        assert curve == maker.json_of(R.byml_parse(R.fast_push_param(data))[0][1]["MoveSpeed"])
        seen.add(target)
assert seen == by_target.keys()
print(len(files), "packs,", len(seen), "typed curves match")


def check_goron():
    """Exercise the preparation writer without touching the installed patches."""
    import json
    import tempfile
    from types import SimpleNamespace
    from unittest.mock import patch

    key = "ShuffleQuests"
    assert maker.COMFORT_FLOWS.get("goron_bag") == key, "missing rolling Goron switch"
    cut = maker.cut_settings()
    todo = [row for row in maker.fixes(R, [], [], cut, packs) if row[0] == "goron_bag"]
    assert len(todo) == 1
    paths = todo[0][1]
    assert set(paths) == {p for p, _ in R.GORON_BAG_FLOWS}
    original = {p: read(p) for p in paths}
    changed = dict(original)
    for p, event in R.GORON_BAG_FLOWS:
        changed[p] = R.flow_switch_yes(changed[p], event, "EventQueryIsGameDataBool",
                                     R.GORON_BAG_FLAG, R.GORON_BAG_USES)

    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        (stage / "data").mkdir()
        (stage / "mod.toml").write_bytes((Path(maker.MOD) / "mod.toml").read_bytes())

        inputs = {maker.plain(p): data for p, data in {**original, **files}.items()}

        # Stand in for the external builder's extract/diff commands only.
        def builder(args, **kwargs):
            command = args[args.index("asset") + 1]
            assert command in ("extract", "diff")
            for p in (paths if command == "diff" else args[args.index("--force")+1:-2]):
                asset = stage / "extracted-assets" / maker.plain(p)
                if command == "extract":
                    asset.parent.mkdir(parents=True, exist_ok=True)
                    asset.write_bytes(inputs[p])
                else:
                    target = stage / "romfs" / (p + ".lspatch")
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(maker.lspatch().make(original[p], asset.read_bytes()))
            return SimpleNamespace(returncode=0)

        opts = SimpleNamespace(builder="builder", profile="test", stock_data=None, whole_files=False,
                               check_romfs=str(root))
        with (patch.object(maker, "MOD", tmp),
              patch.object(maker, "COMFORT_FLOWS", {"goron_bag": key}),
              patch.object(maker.subprocess, "run", builder),
              patch.object(maker, "door_variants", return_value={})):
            maker.run(opts, R, todo + [("fast_push", list(packs), None)], set(), cut)

        info = json.loads((stage / "data/fixes.json").read_text(encoding="utf-8"))
        assert info.get("questFlow") is True, "missing questFlow marker"
        word = maker.race_won_flag().split(".")[0]
        flag = word + "." + key
        # (the flow is Longshot's to write, from typed ops: applied here as Longshot applies them, each arm played whole)
        typed = json.loads((stage / "data/fixes_typed.json").read_text(encoding="utf-8"))
        for p in paths:
            ops, = [t["flow"] for t in typed if t["target"] == p]
            assert p in info["typedFlows"] and p not in info["assets"] and not (stage / "romfs" / (p + ".lspatch")).exists()
            for arm, expected in enumerate((changed[p], original[p])):
                made, left = typed_flows.apply_ops(typed_flows.model(typed_flows.read(ev, original[p])), ops, "test", word)
                asks = [e for e in made["events"].values() if (e.get("params") or {}).get("GameDataName") == flag]
                assert asks and not left, left
                for e in asks:   # (`equivalent` takes a named flag's yes: the arm's way put there)
                    e["cases"][0] = e["cases"][arm]
                same, why = typed_flows.equivalent(made, typed_flows.model(typed_flows.read(ev, expected)), {flag})
                assert same, ("goron", arm, why)
            print("rolling Goron both graphs and manifest match", len(ops), "ops")


check_goron()
