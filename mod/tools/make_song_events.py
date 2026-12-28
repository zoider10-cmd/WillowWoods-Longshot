"""Build local event targets from the player's files, never for distribution.
Use --rando PATH (Way 1's tools/rando) with --romfs PATH, or use --list-assets
to list paths for Longshot mod asset extract, then --extracted DIR (the
extracted-assets folder) and --out FILE to generate in a private staging area.
"""
import argparse
import json
import sys
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
source = parser.add_mutually_exclusive_group(required=True)
source.add_argument("--romfs", type=Path)
source.add_argument("--extracted", type=Path)
source.add_argument("--list-assets", action="store_true")
parser.add_argument("--rando", type=Path, required=True)
parser.add_argument("--out", type=Path)
args = parser.parse_args()
if args.list_assets and args.out:
    parser.error("--list-assets writes to stdout, omit --out")
if args.extracted and not args.out:
    parser.error("provide --out for the extracted files' private output")
sys.path.insert(0, str(args.rando.resolve()))
import rando_seed as R


# The gifts the mod keeps out of the shuffle (src/fixed.ts GIFTS_OUT): each keeps the game's own item and scene. The
# frogs are out unless their Stage D row is on, and then have rows of their own (frog_gifts, below): never a second one here.
GIFTS_OUT = ("frogs", "frogs_game", "fairy_din", "fairy_farore", "fairy_nayru")


def shared_gifts():
    # Every gift a seed can shuffle is handed over by its own scene, renamed to the seed's item (owner 2026-12-20: the
    # scene shows the real item). The fountains have rows of their own (FOUNTAINS, below).
    for g in (*R.GIFTS, R.LETTER_GIFT):
        if g.flow and g.key not in GIFTS_OUT and g.key not in R.FAIRY_GIFTS:
            yield g


# Each a Piece of Heart that shares its map with another gift's, given by one call in its flow (mod/src/songs.ts
# LONE_HEARTS). A second call would be a gift nobody has checked, so it is refused.
LONE_HEARTS = ("roof_man", "dog_lady", "lab_dive", "skull_kid_game")


# The frogs' two prizes (opt-in, mod/src/fixed.ts rando_frog_checks): one flow, three handovers that all name a Piece of
# Heart. Told apart by the entry points that reach them, as Way 1 did from FROGS_SPLIT_FROM: the Song of Storms' one
# handover, the ocarina game's two (a first win from each of its two entries; the blue-rupee calls beside them stay).
FROG_COUNTS = {"frogs": 1, "frogs_game": 2}


def frog_gifts():
    for g in R.GIFTS:
        if g.key in FROG_COUNTS:
            entries = (R.FROG_STORMS_ENTRY,) if g.key == "frogs" else g.entry
            yield g, entries if isinstance(entries, tuple) else (entries,)


# Dungeon rewards shuffled (opt-in, mod/src/fixed.ts REWARD_KEYS): each of the eight endings' flows hands over its stone
# or medallion in exactly one call naming it (GetPouchContentByActorName), the five awakenings in a versioned twin too
# (the game's table picks the twin; tools/qol_fixes.py needs the same five). Every row is made whatever the seed: a seed
# with the setting off gives none of the keys, so songs.ts never patches them.
def reward_flows(g):
    yield g.flow
    if g.flow.startswith("Dm_Awake_"):
        yield g.flow + R.FLOW_TWIN


def asset(flow):
    return Path(R.GIFT_FLOWS) / (flow + ".bfevfl.zs")


fountains = [g for g in R.GIFTS if g.key in R.FAIRY_GIFTS] + list(R.MAGIC_GIFTS)
if len({g.key for g in fountains}) != 6 or len(fountains) != 6:
    raise ValueError("Expected six distinct fountain rewards")
song_flows = dict.fromkeys((*R.SONG_FLOWS, R.SONG_PLAY_FLOW, *R.OCARINA_KINDS))
if args.list_assets:
    for flow in sorted(set(song_flows) | {g.flow for g in shared_gifts()} | {R.SCRUB_FLOW} | {g.flow for g in fountains}
                       | {g.flow for g, _ in frog_gifts()}
                       | {f for g in R.REWARDS for f in reward_flows(g)}):
        print(asset(flow).as_posix())
    sys.exit(0)

import evfl

if args.romfs:
    import zstandard as zs
    dictionaries = R.dictionaries(str(args.romfs), zs)


def flow_bytes(flow):
    if args.extracted:
        return (args.extracted / asset(flow).with_suffix("")).read_bytes()
    return R.unpack((args.romfs / asset(flow)).read_bytes(), zs, dictionaries)


def events(flow):
    data = flow_bytes(flow)
    chart = evfl.EventFlow()
    chart.read(data)
    learning = set()
    if flow == R.SONG_PLAY_FLOW:
        for entry in R.SONG_PLAY_ENTRIES:
            learning.update(R.flow_reach(data, entry))
    for i, event in enumerate(chart.flowchart.events):
        params = getattr(event.data, "params", None)
        for key, value in (params.data.items() if params else ()):
            if type(value) is str:  # A literal, never a parameter passed on by its caller
                yield event, key, value, i in learning


def int_params(flow):
    """(event, key, value) of each whole-number literal parameter in a flow (a price, never a passed-on argument)"""
    chart = evfl.EventFlow()
    chart.read(flow_bytes(flow))
    for event in chart.flowchart.events:
        params = getattr(event.data, "params", None)
        for key, value in (params.data.items() if params else ()):
            if type(value) is int:
                yield event, key, value


def record(g):
    return dict(key=g.key, item=g.item, area=g.area, targets=[])


lessons = {g.item: record(g) for g in (*R.SONGS, R.OCARINA_GIFT, R.OCARINA_TIME_GIFT)}
own = {g.item: g.flow for g in R.SONGS}
words = {w + old: (w, old) for old in own for w in R.SONG_WORDS}
for name in song_flows:
    for event, key, value, learning in events(name):
        prefix, original = words.get(value, ("", value))
        action = isinstance(event.data, evfl.ActionEvent)
        call = isinstance(event.data, evfl.SubFlowEvent)
        if name == R.SONG_PLAY_FLOW:
            if not learning or not action or value not in own:
                continue
            role = "play"
        elif value in R.OCARINA_HELD and name in R.OCARINA_KINDS and (call or action):
            role = "ocarina"
        elif call and own.get(value) == name:
            role = "give"
        elif not call and value in words:
            role = "ask"
        else:
            continue
        lessons[original]["targets"].append([name, event.name, key, prefix, role])

for item, row in lessons.items():
    roles = {t[-1] for t in row["targets"]}
    if not ({"give", "play"} if item in own else {"ocarina"}) <= roles:
        raise ValueError("Missing event for " + item)

def fairy_prices(g):
    asks, pays = [], []
    for event, key, value in int_params(g.flow):
        call = event.data
        if (isinstance(call, evfl.SwitchEvent) and call.actor_query.v.v == "EventQueryHasRuppe"
                and key == "Value"):
            asks.append([g.flow, event.name, key, value, "ask"])
        if isinstance(call, evfl.SubFlowEvent) and getattr(call, "entry_point_name", None) == "Pay" and key == "Value":
            pays.append([g.flow, event.name, key, value, "pay"])
    if len(asks) != 1 or len(pays) != 1 or asks[0][3] <= 0 or pays[0][3] != -asks[0][3]:
        raise ValueError("Expected one price question and one payment of it for " + g.key)
    return asks + pays


# Only change the fountain's own reward check and handover. Other questions
# in these flows choose dialogue and may refer to another fairy.
fairy_rows = []
for g in fountains:
    row = record(g)
    for event, key, value, _ in events(g.flow):
        call = event.data
        if (isinstance(call, evfl.SwitchEvent) and call.actor_query.v.v == "EventQueryIsGameDataBool"
                and key == "GameDataName" and value == "IsGet." + g.item):
            row["targets"].append([g.flow, event.name, key, "IsGet.", "ask"])
        if (isinstance(call, evfl.SubFlowEvent) and call.res_flowchart_name == "Dm_SY_GetInEvent"
                and key == "ActorName" and value == g.item):
            row["targets"].append([g.flow, event.name, key, "", "give"])
    if sorted(t[-1] for t in row["targets"]) != ["ask", "give"]:
        raise ValueError("Expected one question and one handover for " + g.key)
    # Great Fairy prices (stage D): the fountain's one rupee question (EventQueryHasRuppe's Value, its price) and its one
    # call of Pay (Value, minus the price), as Way 1's fairy_price_flow finds them: [flow, event, param, the game's value,
    # role]. Made for every fountain; only a seed with other prices than the game's uses them (src/songs.ts).
    row["prices"] = list(fairy_prices(g))
    fairy_rows.append(row)

# Each shuffled gift's own handover calls: every call of its flow naming one of its old items (Willow Woods'
# gift_items, kind 4), or only the calls of one sub-flow's entry ("call:").
gifts = []
for g in shared_gifts():
    row = record(g)
    for event, key, value, _ in events(g.flow):
        if not isinstance(event.data, evfl.SubFlowEvent) or value not in g.olds:
            continue
        if g.entry and g.entry != "call:" + event.data.entry_point_name:
            continue
        row["targets"].append([g.flow, event.name, key, "", "give"])
    if not row["targets"]:
        raise ValueError("Missing gift for " + g.key)
    if g.key in LONE_HEARTS and len(row["targets"]) != 1:
        raise ValueError("Expected one handover for %s, found %d" % (g.key, len(row["targets"])))
    gifts.append(row)

# Scrubs share a flow, and the same Heart Piece appears under two roots.
# Follow entry reachability before matching the sale item (Way 1 bug 126).
sale_rows = {g.key: record(g) for g in R.scrubs_swapped()}
for flow in (R.SCRUB_FLOW, R.SCRUB_FLOW + R.FLOW_TWIN):
    path = (args.extracted / asset(flow).with_suffix("") if args.extracted else args.romfs / asset(flow))
    if flow != R.SCRUB_FLOW and not path.exists():
        continue
    raw = path.read_bytes() if args.extracted else R.unpack(path.read_bytes(), zs, dictionaries)
    sales = evfl.EventFlow()
    sales.read(raw)
    claimed = set()
    for g in R.scrubs_swapped():
        row = sale_rows[g.key]
        found = set()
        for i in sorted(R.flow_reach(raw, g.entry)):
            event = sales.flowchart.events[i]
            call = event.data
            if not isinstance(call, evfl.SubFlowEvent) or not call.params:
                continue
            params = call.params.data
            name = params.get("ActorName")
            if type(name) is not str or name not in g.olds:
                continue
            if type(params.get("Price")) is not int or event.name in claimed:
                raise ValueError("Unexpected or shared sale for " + g.key)
            found.add(name)
            claimed.add(event.name)
            row["targets"].append([flow, event.name, "ActorName", "", "give"])
        if found != set(g.olds):
            raise ValueError("Missing sale tier for " + g.key)
gifts.extend(sale_rows.values())

# Only the calls each frog prize's own entry points reach. Every row is made whatever the seed: a seed with the frogs
# off gives neither key, so songs.ts never patches them.
claimed = set()
for g, entries in frog_gifts():
    data = flow_bytes(g.flow)
    chart = evfl.EventFlow()
    chart.read(data)
    reach = set().union(*(R.flow_reach(data, e) for e in entries))
    row = record(g)
    for i, event in enumerate(chart.flowchart.events):
        call = event.data
        params = getattr(call, "params", None)
        value = params.data.get("ActorName") if params else None
        if i in reach and isinstance(call, evfl.SubFlowEvent) and type(value) is str and value in g.olds:
            if (g.flow, i) in claimed:
                raise ValueError("A frog handover reached by both prizes: " + event.name)
            claimed.add((g.flow, i))
            row["targets"].append([g.flow, event.name, "ActorName", "", "give"])
    if len(row["targets"]) != FROG_COUNTS[g.key]:
        raise ValueError("Expected %d handover(s) for %s, found %d" % (FROG_COUNTS[g.key], g.key, len(row["targets"])))
    gifts.append(row)
if len(claimed) != sum(FROG_COUNTS.values()):
    raise ValueError("Expected both frog prizes in the seed maker's gifts")

# Only the ending's own handover: a call whose ActorName is the ending's item (Ruto's display of the stone inside
# Jabu-Jabu, Dm_InsideJabu_Jabu_0030, is not an ending's flow and gives nothing).
if len(R.REWARDS) != 8 or len({g.item for g in R.REWARDS}) != 8:
    raise ValueError("Expected eight distinct dungeon rewards")
for g in R.REWARDS:
    row = record(g)
    for flow in reward_flows(g):
        found = [event.name for event, key, value, _ in events(flow)
                 if isinstance(event.data, evfl.SubFlowEvent) and key == "ActorName" and value == g.item]
        if len(found) != 1:
            raise ValueError("Expected one handover in %s for %s, found %d" % (flow, g.key, len(found)))
        row["targets"].append([flow, found[0], "ActorName", "", "give"])
    gifts.append(row)

path = args.out or Path(__file__).resolve().parents[1] / "src" / "lessonEvents.ts"
with path.open("w", encoding="utf8", newline="\n") as out:
    print("// Local data from tools/make_song_events.py. Never commit.", file=out)
    for key, rows in (("LESSONS", list(lessons.values())), ("SHARED_GIFTS", gifts), ("FOUNTAINS", fairy_rows)):
        print("export const " + key + " = " + json.dumps(rows) + " as const;", file=out)
    print("export const LESSON_NAMES: Readonly<Record<string, string>> = " + json.dumps(R.LESSON_NAMED) + ";", file=out)
    print("export const ASKED = new Set<string>(" + json.dumps(list(R.SONG_ASKED)) + ");", file=out)
print(len(lessons), "lessons and ocarinas,", len(gifts), "shared-map gifts")
