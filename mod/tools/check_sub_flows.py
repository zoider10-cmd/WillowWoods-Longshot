# @way2-check suite=rules needs=scene seconds=15 why="every row that starts a flow we change lists every flow that talk can reach"
"""Every talk and scene our flow changes touch still opens on any Longshot: the row of the game's table that starts it
names every flow file it can reach. Read only, the game is not run.

    python -I -B mod/tools/check_sub_flows.py RANDO ROMFS [MOD]     (MOD: another folder with data/ and romfs/)

The game refuses a WHOLE event when its row in GameAnalyzedEventInfo lacks (in SubFlowList) a flow file the event can
call, also when the call would not be reached that time: a talk's box never opens. The game's own rows list exactly what
they reach (asked first, below: so this reads the calls as the game's makers did). Longshot fills short rows by itself
from nightly 1900 on; the mod is for older ones too.

Read: the flows as served (romfs/Event/EventFlow/*.lspatch, data/fixes_typed.json's `flow` ops) and the two event tables
with data/fixes_typed.json's `rows`. A setting that is Off changes a flag and never a list (test/pins.test.ts holds the
served lists the same for each), and the flows keep both ways, so this one reading is every setting's. Not read: what a seed adds to a flow as it is made (src/songs.ts, doors.ts and the
like); those lead to answers the same flow already has.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(1, sys.argv[1])
import epona_alias
import lspatch
import make_fixes as maker
import qol_fixes as Q
import rando_seed as R
import triforce_alias
import typed_flows
import zstandard as zs

root = Path(sys.argv[2])
MOD = Path(sys.argv[3] if len(sys.argv) > 3 else maker.MOD)
ds = R.dictionaries(str(root), zs)
ev = R.evfl_module()
FLOWS = "Event/EventFlow/"
END = ".bfevfl.zs"
ALIAS = {epona_alias.TARGET: epona_alias.SOURCE, triforce_alias.TARGET: triforce_alias.SOURCE}   # (flows the game lacks)


def game(rel):
    return R.unpack((root / rel).read_bytes(), zs, ds)


def calls(raw, added=()):
    """({entry point: the (flow file, entry) it can call}, what an entry point's own list of calls lacks); `added`:
    (event, event) ways a typed patch adds. A file with no flowchart (a timeline) calls nothing."""
    fc = typed_flows.read(ev, raw).flowchart
    if fc is None:
        return {}, []
    more = {}
    for a, b in added:
        more.setdefault(a, []).append(next(e for e in fc.events if e.name == b))
    out, short = {}, []
    for p in fc.entry_points:
        seen, todo, got, made = set(), [p.main_event.v], set(), set()
        while todo:
            e = todo.pop()
            if e is None or e.name in seen:
                continue
            seen.add(e.name)
            d = e.data
            if isinstance(d, (ev.SubFlowEvent, ev.SubFlowSwitchEvent)):
                got.add((d.res_flowchart_name or "", d.entry_point_name))
                made.add(e.name)
            todo += more.get(e.name, [])
            todo += [getattr(d, k).v for k in ("nxt", "join") if hasattr(d, k)]
            todo += [x.v for x in (*getattr(d, "forks", []), *getattr(d, "cases", {}).values())]
        out[p.name] = got
        lacks = made - {fc.events[i].name for i in p._sub_flow_event_indices}
        if lacks and not added:   # (a typed patch's own lists are Longshot's to write)
            short.append("%s: its own list lacks %s" % (p.name, ", ".join(sorted(lacks))))
    return out, short


def text(row, field, other=""):
    return row[1].get(field, (0, other))[1]


NO_ROW = "no row of the analyzed table"


def short_rows(flows, settings, analyzed):
    """({row: the flow files it reaches and does not list}, {row: those it lists and does not reach}, how many rows were
    asked, {(row, what it calls that is no flow or no entry of one)}); an event with no row in the analyzed table is
    among the last, as (its row, "no row of the analyzed table")"""
    short, extra, asked, lost = {}, {}, 0, set()
    for key, row in settings.items():
        if not text(row, "FlowchartFileName"):
            continue
        if key not in analyzed:
            lost.add((key, NO_ROW))
            continue
        own = text(row, "FlowchartFileName").rsplit("/", 1)[-1].removesuffix(".evfc")
        todo, seen, reached = [(own, text(row, "EntryPointName", "EntryPoint0"))], set(), set()
        while todo:
            at = todo.pop()
            if at in seen:
                continue
            if at[1] not in flows.get(at[0], {}):
                lost.add((key, "%s:%s" % at))
                if at[0] not in flows:
                    continue
            seen.add(at)
            if at[0].split(".")[0] != own.split(".")[0]:   # (a scene's `.110` file is the same flow, a later version)
                reached.add(at[0])
            todo += [(to or at[0], entry) for to, entry in flows[at[0]].get(at[1], ())]
        listed = {x[1] for x in text(analyzed[key], "SubFlowList", [])}
        asked += 1
        if reached - listed:
            short[key] = sorted(reached - listed)
        if listed - reached:
            extra[key] = sorted(listed - reached)
    return short, extra, asked, lost


typed = json.loads((MOD / "data/fixes_typed.json").read_text(encoding="utf-8"))
if not typed:
    sys.exit("no data/fixes_typed.json: run tools/make_fixes.py first")
flows = {p.name[:-len(END)]: calls(game(FLOWS + p.name))[0] for p in sorted((root / FLOWS).glob("*" + END))}
tables = [Q.rows_of(R, game(t)) for t in R.EVENT_TABLES]
short, extra, asked, own_lost = short_rows(flows, *tables)
assert asked > 2000 and not short and not extra, "the game's own %d rows: %d short, %d with more than they reach" % (asked, len(short), len(extra))
in_order = lambda row: [x[1] for x in text(row, "SubFlowList", [])] == sorted((x[1] for x in text(row, "SubFlowList", [])), key=str.lower)
assert all(map(in_order, tables[1].values())), "the game's own lists are not in the order known"

wrong, changed, ours = [], {}, set()
for path in sorted((MOD / "romfs" / FLOWS).glob("*.lspatch")):
    rel = FLOWS + path.name.removesuffix(".lspatch")
    changed[rel] = lspatch.apply(game(ALIAS.get(rel, rel)), path.read_bytes())
ways = {}
for t in typed:
    if "flow" in t:
        then = {op["id"]: op.get("next") for op in t["flow"] if op["op"] == "action"}
        ways[t["target"]] = [(op["before"], then.get(op["then"], op["then"])) for op in t["flow"] if op["op"] == "branch"]
for rel in sorted({*changed, *ways}):
    name = rel[len(FLOWS):-len(END)]
    flows[name], lists = calls(changed.get(rel) or game(rel), [w for w in ways.get(rel, ()) if w[1]])
    wrong += ["%s %s" % (name, x) for x in lists]
for i, table in enumerate(R.EVENT_TABLES):
    ops = [op for t in typed if maker.plain(t["target"]) == maker.plain(table) for op in t.get("rows", ())]
    tables[i] = {r[1]["__RowId"][1]: r for r in Q.apply_rows(R, game(table), ops)}
    ours |= {op["key"] for op in ops if op.get("path") == "SubFlowList" or "SubFlowList" in op.get("set", {})}
short, extra, asked, lost = short_rows(flows, *tables)
wrong += ["row %s lacks %s" % (key, ", ".join(names)) for key, names in sorted(short.items())]
wrong += ["row %s: %s" % x if x[1] == NO_ROW else "row %s calls %s, which is not there" % x for x in sorted(lost - own_lost)]
for key in sorted(ours):   # (the lists we write: no name too many, in the game's order)
    if key in extra:
        wrong.append("row %s lists %s, which it cannot reach" % (key, ", ".join(extra.pop(key))))
    if not in_order(tables[1][key]):
        wrong.append("row %s: its list is not in the game's order" % key)
# (Triforce Hunt's row is the seed's to add, with an empty list: src/triforce.ts)
if any(flows.get(triforce_alias.EVENT, {}).values()):
    wrong.append("%s calls a flow, and its row lists none" % triforce_alias.EVENT)

print("%d flows changed (%d by patch, %d by typed ops), %d rows asked, %d short; %d lists written by us; "
      "%d of the game's lists name a flow our changes no longer reach (harmless)"
      % (len({*changed, *ways}), len(changed), len(ways), asked, len(short), len(ours), len(extra)))
for x in wrong:
    print("  " + x)
print("FAIL: the game would not open these" if wrong else "PASS")
sys.exit(1 if wrong else 0)
