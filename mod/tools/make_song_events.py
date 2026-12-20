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


def shared_gifts():
    areas = {g.area for g in (*R.SONGS, R.OCARINA_GIFT, R.OCARINA_TIME_GIFT)}
    for g in (*R.GIFTS, R.LETTER_GIFT):
        # Include both horseback archery prizes so their rules cannot replace one another.
        if not g.flow or (g.area not in areas and g.area not in ("LostWood", "GerudoFortress")
                          and g.key != "rolling_goron"):
            continue
        if g.key not in ("dog_lady", "roof_man", "lab_dive", "fairy_nayru", "skull_kid_game"):
            yield g


def asset(flow):
    return Path(R.GIFT_FLOWS) / (flow + ".bfevfl.zs")


fountains = [g for g in R.GIFTS if g.key in R.FAIRY_GIFTS] + list(R.MAGIC_GIFTS)
if len({g.key for g in fountains}) != 6 or len(fountains) != 6:
    raise ValueError("Expected six distinct fountain rewards")
song_flows = dict.fromkeys((*R.SONG_FLOWS, R.SONG_PLAY_FLOW, *R.OCARINA_KINDS))
if args.list_assets:
    for flow in sorted(set(song_flows) | {g.flow for g in shared_gifts()} | {R.SCRUB_FLOW} | {g.flow for g in fountains}):
        print(asset(flow).as_posix())
    sys.exit(0)

import evfl

if args.romfs:
    import zstandard as zs
    dictionaries = R.dictionaries(str(args.romfs), zs)


def events(flow):
    if args.extracted:
        data = (args.extracted / asset(flow).with_suffix("")).read_bytes()
    else:
        data = R.unpack((args.romfs / asset(flow)).read_bytes(), zs, dictionaries)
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
    fairy_rows.append(row)

# Include every shuffled gift sharing a map with a directly awarded prize.
# A replacement may itself match another gift's old prize in the same area.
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

path = args.out or Path(__file__).resolve().parents[1] / "src" / "lessonEvents.ts"
with path.open("w", encoding="utf8", newline="\n") as out:
    print("// Local data from tools/make_song_events.py. Never commit.", file=out)
    for key, rows in (("LESSONS", list(lessons.values())), ("SHARED_GIFTS", gifts), ("FOUNTAINS", fairy_rows)):
        print("export const " + key + " = " + json.dumps(rows) + " as const;", file=out)
    print("export const LESSON_NAMES: Readonly<Record<string, string>> = " + json.dumps(R.LESSON_NAMED) + ";", file=out)
    print("export const ASKED = new Set<string>(" + json.dumps(list(R.SONG_ASKED)) + ");", file=out)
print(len(lessons), "lessons and ocarinas,", len(gifts), "shared-map gifts")
