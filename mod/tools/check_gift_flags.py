# @way2-check suite=rules needs=scene seconds=20 why="the flag that ticks a gift again after a load is set only once the gift was handed over"
"""Each flag of src/checks.ts GIVEN and SPOT_GIVEN is set past its gift's hand-over, on every way, in every flow that
sets it: a save made inside the scene must not say "given" of a gift Link never got. The game's files as we serve them,
read only.

    python -I -B mod/tools/check_gift_flags.py RANDO ROMFS

A way is walked from every entry of a flow. It stops at a hand-over to Link of the gift's own item (data/tables.json
`olds`), and where the flag, or a sale's "bought" (itself checked so), was set already. Another item handed over, or
something taken from Link, stops nothing. A flag set on a branch beside the hand-over is not past it. A step that starts another flow and waits
for its end is a hand-over when that flow hands the item over on every way (the Serenade's scene). An entry only its
own flow calls may be listed (INNER): it is judged inside its caller. Where a hand-over names no item (the flow has it
in a value), we have no list of the gift's items, or READ says so, only "past a hand-over" is asked, and the row is told. The "~" ones
(HavePlayedEvent) are set by the game's program and in no flow: their order cannot be read here (src/checkspage.tsx
unticked says what is done about it).
"""
import json
import re
import sys
from pathlib import Path

MOD = Path(__file__).resolve().parents[1]
FLOWS, END = "Event/EventFlow/", ".bfevfl.zs"
GIVES = re.compile("GetInEvent|HandOver(?!_PlayerToNpc)|GetPouchContent|DisplayGet")
ITEM = re.compile("(Item|Obj|TBox|Weapon|Armor)_")
BOUGHT = "ScrubBusiness_BuySuccess"
SET, ASK, YES = "EventTriggerSetGameDataBool", "EventQueryIsGameDataBool", 0
# (entries that set the flag and hand nothing over themselves: started by nothing but their own flow, which main() asks)
INNER = {
    ("SageOfFire", "Step02_DoorOpen"): "opens the door once Step02 has handed the tunic over",
    ("MiniGame_BombchuBowling", "MiniGameClearCount"): "counts the prize GetPrise has just handed over",
    **{("Dm_MelodyGet_Shine", e): "a part of the Prelude's scene past C14_Learn_melody, which hands the song over"
       for e in ("C15", "Navi_Reaction", "C18")},
}
# (rows whose item this walk cannot tell, for it does not remember a flag's answer: only "past a hand-over to Link" is asked)
READ = {
    "MiniGame_BombchuBowling_ClearSecondTime": "read by hand: the heart is paid when ClearFirstTime is set and this one is "
    "not, and MiniGameClearCount, next, asks the same two before it sets this one",
}
ev = None   # (the event flow library, of the game's tools: main)


def table():
    """({flag: a gift's name}, the names whose flag the game's program sets)"""
    text = (MOD / "src/checks.ts").read_text(encoding="utf-8")
    cut = lambda name: re.search(r"^const %s\b.*?^};" % name, text, re.S | re.M).group(0)
    rows = re.findall(r'^  "([^"]+)": "([^"]+)"', cut("GIVEN") + "\n" + cut("SPOT_GIVEN"), re.M)
    house = re.search(r"\.\.\.Object\.fromEntries\(\[([\d, ]+)\].*?`(\w+)\$\{n\}`\]", cut("SPOT_GIVEN"))
    rows += [("the skulltula house: %s tokens" % n.strip(), house.group(2) + n.strip()) for n in house.group(1).split(",")]
    return {f: n for n, f in rows if f[0] != "~"}, [n for n, f in rows if f[0] == "~"]


def gift_items():
    """{a gift's name: the items the game's own hand-over of it names}"""
    consts = json.loads((MOD / "data/tables.json").read_text(encoding="utf-8"))["consts"]
    return {x["f"]["name"].lower(): set(x["f"]["olds"]) for x in consts["GIFTS"] + consts["SONGS"]}


def flag_of(event, kind, what):
    d = event.data
    call = getattr(d, "actor_" + kind, None)
    if call is None or not str(getattr(call.v, "v", call.v)).endswith(what):
        return None
    return (d.params.data if d.params else {}).get("GameDataName")


def sets(event, flag):
    return isinstance(event.data, ev.ActionEvent) and flag_of(event, "action", SET) == flag and event.data.params.data.get("Value") is True


def hands_over(event, items, sure):
    """whether the step hands Link one of `items`; one that names no item, or `items` None: only when not `sure`"""
    d = event.data
    if not GIVES.search(d.entry_point_name) and not GIVES.search(d.res_flowchart_name or ""):
        return False
    params = d.params.data if d.params else {}
    named = [v for k, v in params.items() if k in ("ActorName", "ReveiveItem", "ReceiveItem") and isinstance(v, str) and ITEM.match(v)]
    return (items is not None and any(v in items for v in named)) or (not sure and (items is None or not named))


def started(event):
    """the flow a step starts and waits for (EventTransition with IsWaitEnd), or None"""
    d = event.data
    if not isinstance(d, ev.ActionEvent) or getattr(d.actor_action.v, "v", d.actor_action.v) != "EventTransition":
        return None
    params = d.params.data if d.params else {}
    return params.get("EventName") if params.get("IsWaitEnd") is True else None


def early(fc, flag, items=None, sure=False, paying=()):
    """{entry: the step} for the entries from which `flag` is set with the gift not handed over yet; `paying`: the flows
    that hand it over on every way (always_pays), so that a step that waits for one is a hand-over"""
    entries, done, nexts = ways(fc, flag, items, sure, paying)
    out = {}
    for name, first in entries.items():
        seen, todo = set(), [first]
        while todo:
            e = todo.pop()
            if e is None or e.name in seen:
                continue
            if sets(e, flag):
                out[name] = e.name
                break
            seen.add(e.name)
            todo += nexts(e)
    return out


def always_pays(fc, flag, items):
    """whether a flow started by its name hands one of `items` over on every way to its end (an item not told: no)"""
    entries, done, _ = ways(fc, flag, items, True, ())
    first = entries.get("EntryPoint0")
    return first is not None and first.name not in done


def ways(fc, flag, items, sure, paying):
    """(the entries' first steps, the steps from which a way ends with nothing handed over, what comes after a step)"""
    entries = {p.name: p.main_event.v for p in fc.entry_points}
    done = set()   # (the steps from which a way ends with nothing handed over)

    def nexts(e, inside=True):
        """what comes after `e` while nothing was handed over; `inside`: also the steps of the flows and branches it starts"""
        d = e.data
        ends = lambda x: x is None or x.name in done
        if isinstance(d, ev.SubFlowEvent):
            if hands_over(e, items, sure):
                return []
            to = None if d.res_flowchart_name else entries.get(d.entry_point_name)
            return ([to] if to and inside else []) + ([d.nxt.v] if ends(to) else [])
        if paying and started(e) in paying:
            return []
        if isinstance(d, ev.SwitchEvent):
            asked = flag_of(e, "query", ASK)
            return [x.v for value, x in d.cases.items() if not (asked in (flag, BOUGHT) and value == YES)] + \
                ([None] if len(d.cases) < 2 else [])   # (an answer that leads nowhere ends the flow)
        if isinstance(d, ev.ForkEvent):
            return ([x.v for x in d.forks] if inside else []) + ([d.join.v] if all(ends(x.v) for x in d.forks) else [])
        return [d.nxt.v] if hasattr(d, "nxt") else [None]

    # (all steps together until nothing is added: flows that call each other have no order to ask them in)
    more = True
    while more:
        new = {e.name for e in fc.events if e.name not in done and any(x is None or x.name in done for x in nexts(e, False))}
        done |= new
        more = bool(new)
    return entries, done, nexts


def main():
    global ev
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    sys.path.insert(1, sys.argv[1])
    import lspatch
    import qol_fixes as Q
    import rando_seed as R
    import typed_flows
    import zstandard as zs

    root = Path(sys.argv[2])
    ds, ev = R.dictionaries(str(root), zs), R.evfl_module()
    flags, unread = table()
    items = gift_items()
    assert len(flags) > 20 and unread and items, "the tables of src/checks.ts and data/tables.json were not read"
    asked = [*flags, BOUGHT]
    where, wrong, untold, inner = {f: [] for f in asked}, [], [], {}
    calls = set()   # (each entry of another flow that some flow starts)

    def served(path):
        raw = R.unpack(path.read_bytes(), zs, ds)
        patch = MOD / "romfs" / FLOWS / (path.name + ".lspatch")
        return typed_flows.read(ev, lspatch.apply(raw, patch.read_bytes()) if patch.is_file() else raw).flowchart

    for path in sorted((root / FLOWS).glob("*" + END)):
        fc = served(path)
        flow = path.name.removesuffix(END)
        for e in fc.events if fc else ():
            if isinstance(e.data, ev.SubFlowEvent) and e.data.res_flowchart_name:
                calls.add((e.data.res_flowchart_name, e.data.entry_point_name))
        for f in asked:
            if fc is None or not any(sets(e, f) for e in fc.events):
                continue
            where[f].append(flow)
            name = flags.get(f, "a sale")
            own = items.get(name.split("|")[-1])
            if f in READ:
                if not set(early(fc, f, own)) - {e for w, e in INNER if w == flow}:
                    wrong.append("%s: no reading by hand is needed" % f)
                own = None
            paying = set()
            for other in sorted({started(e) for e in fc.events} - {None, flow}) if own else ():
                there = root / FLOWS / (other + END)
                to = served(there) if there.is_file() else None
                if to and always_pays(to, f, own):
                    paying.add(other)
            loose, strict = early(fc, f, own, paying=paying), early(fc, f, own, True, paying)
            if paying and early(fc, f, own):
                print("%s: handed over by %s, which %s waits for" % (name, ", ".join(sorted(paying)), flow))
            for entry, step in loose.items():
                if (flow, entry) in INNER:
                    inner[flow, entry] = step
                else:
                    wrong.append("%s: %s is set before a hand-over in %s, from %s (%s)" % (name, f, flow, entry, step))
            if set(strict) - set(loose):
                untold.append("%s (%s)" % (name, flow))
    rows = [r for t in R.EVENT_TABLES for r in Q.rows_of(R, R.unpack((root / t).read_bytes(), zs, ds)).values()]
    calls |= {(r[1].get("FlowchartFileName", (0, ""))[1].rsplit("/", 1)[-1].removesuffix(".evfc"), r[1].get("EntryPointName", (0, ""))[1]) for r in rows}
    wrong += ["%s: %s is started by itself too, not only by its own flow" % x for x in INNER if x in calls]
    wrong += ["%s: %s sets no flag early: no exception" % x for x in INNER if x not in inner]
    wrong += ["%s: no flow sets %s" % (flags.get(f, "a sale"), f) for f in asked if not where[f]]
    for x in wrong:
        print("  " + x)
    if untold:
        print("past a hand-over, but its item is not told by the flow (%d): %s" % (len(untold), "; ".join(untold)))
    for (flow, entry), step in inner.items():
        print("judged inside its caller: %s %s (%s): %s" % (flow, entry, step, INNER[flow, entry]))
    print("%d flags set in flows, %d by the game's program (not asked)" % (len(flags), len(unread)))
    print("FAIL: such a flag does not say that the gift was handed over" if wrong else "PASS")
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
