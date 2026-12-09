"""What Skip cutscenes takes away that a map still waits on: for every event the mod skips (data/seed.json's lists, Longshot's
rules.skips) or the seed passes over (tools/rando/rando_seed.py SCENE_VIDEOS: a timeline cut out of the flow around it),
the flags, quest steps and "visited" marks its flow would have set, who reads them (logic, AI, maps, other flows), and
whether anything else sets them (another flow, the mod's own src, the seed's new game).

  python -I tools/skip_audit.py [--romfs <the game's RomFS>] [--mod <the installed willow-woods mod>] [--src <its src>]
                                [--out <report file>] [--strict-played] [--all]

  --romfs  default the test copy's, F:\\Games\\longshot-ww-test\\profile\\willow-woods-seed-maker\\romfs (read only)
  --mod    default the test copy's installed mod, F:\\Games\\longshot-ww-test\\profile\\mods\\willow-woods: its
           data/seed.json holds the real skip lists (the repository's own is a test file); read only
  --src    default this repository's willow-woods/src (played.ts, visited.ts and every flag named there)
  --seed   default the test copy's seed mod (its profile's mods/willow-woods-seed/romfs): its flows, logic, maps and event table are
           read in place of the game's, as in play (read only; '' for the game's alone)
  --out    also write the report there. It is made from the game's files: keep it out of git (a work/ folder is ignored)
  --strict-played  do not take a skipped event as marked played (HavePlayedEvent.<it>): unproven either way, see below
  --all    list every lost flag, not only those something reads

Exit 1 when a flag that something reads is lost to a skip and nothing else sets it: a candidate bug, the kind of bugs
228, 241, 251, 253 and 256 were. Read each one before acting: a reader may only care before the skip, a flag may be set by
the game's code (no flow names it), and a set to false may be harmless.

What a skip loses (the model; each part is the port's own finding):
- An event Longshot skips: its timelines never start, its script is told it was skipped (game/modapi rules.skips). In play
  the whole event's steps were lost (bugs 228, 241, 256), so every flag its flow reaches is counted lost; a flag whose step
  also lies on the script's own skipped branch (EventQueryIsEventSkipedMostRecent, case 0) is marked "skip-branch": it may
  be set after all. Events it plays (EventTransition) and flows it calls are lost with it.
  Whether the game marks a skipped event itself played is not known (the test copy's saves are too early to say); it is
  taken as marked, as the player's own skip does, unless --strict-played.
- A scene the seed passes over: its flow goes on, so only its HavePlayedEvent is lost (bug 253). Its timeline sets no flag
  (no timeline in the game has a flag step: looked at, 2026-12-08).

The event flows are read with evfl: an installed one when this Python has it (C:\\Users\\beerc\\Tools\\py-modtools\\Scripts\\
python.exe -I tools/skip_audit.py), else the copy kept in tools/rando/evfl. zstandard is needed either way.
Flags are matched by name, whole: a reader that names a flag by its hash only (a map's actor, the game's code) is missed.
"""
import argparse
import collections
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MODS = os.path.dirname(HERE)
CHECKOUT = os.path.dirname(MODS)
PROFILE = r"F:\Games\longshot-ww-test\profile"
ROMFS = os.path.join(PROFILE, "willow-woods-seed-maker", "romfs")
MOD = os.path.join(PROFILE, "mods", "willow-woods")
SRC = os.path.join(MODS, "willow-woods", "src")
SEED = os.path.join(PROFILE, "mods", "willow-woods-seed", "romfs")

# A flow step's action -> what it sets: the parameter naming it, and its kind. (the setters the game's flows use, counted
# over all 914 flows: EventTriggerSetGameDataBool 3058 times, ExecuteProgressChallengeStep 287, OpenLocationUI 44...)
SETS = {
    "EventTriggerSetGameDataBool": ("GameDataName", "flag"),
    "EventTriggerSetGameDataInt": ("GameDataName", "flag"),
    "EventTriggerSetGameDataEnum": ("GameDataName", "flag"),
    "EventTriggerSetGameDataFloat": ("GameDataName", "flag"),
    "EventTriggerSetGameDataString64": ("GameDataName", "flag"),
    "EventTriggerAddOrSubGameDataInt": ("GameDataName", "flag"),
    "EventTriggerSetGameDataBoolArrayAllOnce": ("GameDataName", "flag"),
    "EventTriggerCopyGameDataInt": ("DstGameDataName", "flag"),
    "EventTriggerCopyGameDataString64": ("DstGameDataName", "flag"),
    "EventExecuteProgressChallengeStep": ("ChallengeName", "quest"),
    "EventTriggerProgressChallengeStep": ("ChallengeName", "quest"),
    "EventTriggerOpenLocationUI": ("LocationName", "visit"),
    "EventTriggerAddOrRemovePouchContent": ("Actor", "item"),
}
SKIP_QUERY = "EventQueryIsEventSkipedMostRecent"
TRANSITION = "EventTransition"


def flag_of(action, p):
    """(the flag's key, the value set, its kind) a step sets, or None. A quest's key is "Step_<quest>" (the flag the mod
    reads it by, played.ts), a visit's IsVisitLocation.<location> (visited.ts)."""
    if action not in SETS:
        return None
    key, kind = SETS[action]
    name = p.get(key)
    if not name:
        return None
    if kind == "quest":
        return "Step_%s" % name, p.get("StepName"), kind
    if kind == "visit":
        return "IsVisitLocation.%s" % name, True, kind
    return name, p.get("Value"), kind


# ---- the game's flows, as plain data (tests build these by hand) ----
# A chart: {"entries": {entry: step}, "steps": [step dicts]}; a step: {"kind": action|switch|fork|join|sub, "what": the
# action's or question's name, "p": its parameters, "next": a step or None, "cases": [(value, step)], "forks": [...],
# "join": step, "sub": (flow, entry)}. A timeline: {"timeline": [(action, params)]}.

def reach(charts, flow, entry, skipped=False):
    """[(flow, step index)] that an entry reaches, calls into other flows followed. skipped: at the script's question
    "was it skipped" only the skipped answer (case 0) is taken."""
    out, seen = [], set()
    todo = []
    ch = charts.get(flow)
    if ch and "entries" in ch and entry in ch["entries"]:
        todo.append((flow, ch["entries"][entry]))
    while todo:
        f, i = todo.pop()
        ch = charts.get(f)
        if i is None or (f, i) in seen or not ch or "steps" not in ch or not 0 <= i < len(ch["steps"]):
            continue
        seen.add((f, i))
        out.append((f, i))
        st = ch["steps"][i]
        if st.get("next") is not None:
            todo.append((f, st["next"]))
        cases = st.get("cases") or []
        if skipped and st.get("what") == SKIP_QUERY:
            cases = [c for c in cases if c[0] == 0]
        todo += [(f, c[1]) for c in cases]
        todo += [(f, x) for x in st.get("forks") or []]
        if st.get("join") is not None:
            todo.append((f, st["join"]))
        if st.get("sub"):
            sf, se = st["sub"]
            sf = sf or f
            sc = charts.get(sf)
            if sc and se in sc.get("entries", {}):
                todo.append((sf, sc["entries"][se]))
    return out


def event_flags(event, table, charts, played_by_skip=True, _seen=None):
    """What an event, skipped, takes away: {"sets": [(flag, value, kind, where, skip_branch)], "entries": {(flow, entry)},
    "events": [the events it plays]}. table: {event: (flow, entry)} for a flowchart event, (None, None) a timeline's."""
    seen = _seen if _seen is not None else set()
    out = {"sets": [], "entries": set(), "events": []}
    if event in seen:
        return out
    seen.add(event)
    flow, entry = table.get(event, (event, None))
    if not played_by_skip:
        out["sets"].append(("HavePlayedEvent.%s" % event, True, "played", event, False))
    ch = charts.get(flow) or {}
    if entry is None or "timeline" in ch:
        for action, p in ch.get("timeline", []):
            got = flag_of(action, p)
            if got:
                out["sets"].append(got + ("%s (timeline)" % event, False))
        return out
    out["entries"].add((flow, entry))
    full = reach(charts, flow, entry)
    # (only a flow that asks "was it skipped" has a skipped branch of its own; elsewhere nothing tells the steps apart)
    asks = any(charts[f]["steps"][i].get("what") == SKIP_QUERY for f, i in full)
    on_skip = set(reach(charts, flow, entry, skipped=True)) if asks else set()
    for f, i in full:
        st = charts[f]["steps"][i]
        if st.get("sub"):
            sf = st["sub"][0] or f
            out["entries"].add((sf, st["sub"][1]))
        got = flag_of(st.get("what"), st.get("p", {}))
        if got:
            out["sets"].append(got + ("%s:%d" % (f, i), (f, i) in on_skip))
        if st.get("what") == TRANSITION and st.get("p", {}).get("EventName"):
            child = st["p"]["EventName"]
            out["events"].append(child)
            # (a scene it plays is lost with it: never played, so never marked played either)
            sub = event_flags(child, table, charts, False, seen)
            out["sets"] += sub["sets"]
            out["entries"] |= sub["entries"]
            out["events"] += sub["events"]
    return out


def setters(charts, table):
    """{flag: {(flow, entry)}}: every entry of every flow that reaches a step setting it, and {event played: {(flow,
    entry)}} for the flows that play a scene by EventTransition (a scene played anywhere else is marked played there)."""
    out = collections.defaultdict(set)
    for f, ch in charts.items():
        for e in ch.get("entries", {}):
            for g, i in reach(charts, f, e):
                st = charts[g]["steps"][i]
                got = flag_of(st.get("what"), st.get("p", {}))
                if got:
                    out[got[0]].add((f, e))
                if st.get("what") == TRANSITION and st.get("p", {}).get("EventName"):
                    out["HavePlayedEvent.%s" % st["p"]["EventName"]].add((f, e))
    return out


def flow_readers(charts):
    """{name: {flow}}: the flows whose questions name it (a flag by GameDataName, an event by EventName as
    HavePlayedEvent.<it>, a quest by ChallengeName as Step_<it>)."""
    out = collections.defaultdict(set)
    for f, ch in charts.items():
        for st in ch.get("steps", []):
            if st.get("kind") != "switch":
                continue
            for k, v in st.get("p", {}).items():
                if not isinstance(v, str) or not v:
                    continue
                if k == "EventName":
                    out["HavePlayedEvent." + v].add(f)
                elif k == "ChallengeName":
                    out["Step_" + v].add(f)
                else:
                    out[v].add(f)
    return out


def file_readers(files, names):
    """{name: [file]}: the files (rel path -> bytes) that hold a name as a whole string (zero-ended, as ainb's and byml's
    strings are). A quest Step_<q> is looked for as <q>, and HavePlayedEvent.<e> as <e> too, as the logic names them
    (Kokiri Forest's bridge trigger: HoldGameDataHavePlayedEvent with "Dm_Kokiri_0150", bug 253)."""
    want = {}
    for n in names:
        keys = [n[5:]] if n.startswith("Step_") else [n] + ([n[16:]] if n.startswith("HavePlayedEvent.") else [])
        for key in keys:
            want.setdefault(key.encode(), []).append(n)
    out = collections.defaultdict(list)
    if not want:
        return out
    pat = re.compile(b"\\x00(" + b"|".join(re.escape(k) for k in sorted(want, key=len, reverse=True)) + b")\\x00")
    for rel, data in files:
        for m in set(pat.findall(data)):
            for n in want[m]:
                if rel not in out[n]:
                    out[n].append(rel)
    return out


# ---- what the mod and the seed set ----

def mod_sets(src, seed_flags=()):
    """{flag: why} the mod sets or names: played.ts MARKS (marked played), visited.ts LOCATIONS (marked visited), the
    seed's start flags, and every string in src that is a flag's whole name (named: likely set or mended there)."""
    out = {}
    for name in seed_flags:
        out[name] = "seed.json flags"
    texts = {}
    for root, _dirs, names in os.walk(src):
        for n in names:
            if n.endswith((".ts", ".tsx")):
                with open(os.path.join(root, n), encoding="utf-8") as f:
                    texts[n] = f.read()
    for n, t in texts.items():
        for lit in re.findall(r"""["'`]([A-Za-z][\w.]*)["'`]""", t):
            out.setdefault(lit, "named in src/%s" % n)
    played = texts.get("played.ts", "")
    for cut in re.findall(r"""cut:\s*["']([\w]+)["']""", played):
        out["HavePlayedEvent.%s" % cut] = "src/played.ts MARKS"
    visited = texts.get("visited.ts", "")
    m = re.search(r"LOCATIONS[^=]*=\s*\[(.*?)\]", visited, re.S)
    if m:
        for loc in re.findall(r"""["'](\w+)["']""", m.group(1)):
            out["IsVisitLocation.%s" % loc] = "src/visited.ts (each area marked visited)"
    return out


def seed_new_game(rs):
    """{flag: why}: what the seed maker's new game starts with under Skip cutscenes (rando_seed.py's lists)"""
    out = {}
    for name in ("AREA_INTROS", "FIRST_PICKUPS", "MINIMAP", "FIELD_CLOCK", "DPAD_HUD", "SHUFFLED_FIRSTS", "LINK_DOOR",
                 "OPEN_DOOR"):
        for flag in getattr(rs, name, {}) or {}:
            out[flag] = "the seed's new game (rando_seed.py %s)" % name
    return out


# ---- the audit ----

def audit(skips, passed, table, charts, readers, elsewhere, mod, played_by_skip=True, give_all=False):
    """The report's rows and the candidate bugs. skips: the events the mod skips; passed: the scenes the seed passes
    over; readers: {flag: [who reads it]}; elsewhere: setters(); mod: {flag: why} the mod or the seed sets."""
    rows, bad = [], []
    # (a scene both on a skip list and passed over is passed over: the seed took it out of its flow, so it is never asked
    #  for and Longshot's skip never sees it, nor marks it played: bug 253's Dm_Kokiri_0150 was on both)
    passed = list(dict.fromkeys(passed))
    skips = [s for s in dict.fromkeys(skips) if s not in passed]
    lost_entries = set()
    found = {}
    for ev in skips:
        got = event_flags(ev, table, charts, played_by_skip)
        found[ev] = ("skipped", got)
        lost_entries |= got["entries"]
    for ev in passed:
        got = event_flags(ev, table, charts, False)
        found[ev] = ("passed over", got)
        lost_entries |= got["entries"]
    for ev, (how, got) in found.items():
        seen = set()
        for flag, value, kind, where, on_skip in got["sets"]:
            if (flag, value) in seen or kind == "item":   # (an item's loss is skip_table.py's to keep: gift events play)
                continue
            seen.add((flag, value))
            who = sorted(set(readers.get(flag, [])))
            others = sorted("%s:%s" % fe for fe in elsewhere.get(flag, set()) - lost_entries)
            if flag.startswith("HavePlayedEvent.") and flag[16:] in passed:
                others = []   # (the seed cut it out of every flow that plays it: none marks it played)
            if flag.startswith("HavePlayedEvent.") and flag[16:] in skips and played_by_skip:
                continue   # (a scene the mod skips itself is taken as marked played by the skip)
            set_by = mod.get(flag) or ("also set by " + ", ".join(others[:3]) + (" ..." if len(others) > 3 else "")
                                       if others else "")
            row = dict(event=ev, how=how, flag=flag, value=value, kind=kind, where=where, skip_branch=on_skip,
                       readers=who, set_by=set_by)
            # (a map waits: its logic, AI or placement names the flag; a flow's question alone is listed, not counted)
            row["map_readers"] = [w for w in who if not w.startswith("flow ")]
            # (every map reader the seed's own rewritten copy: likely handled there, as the Fire Temple's Gorons are,
            #  FIRE_GORONS; listed apart, not counted. A map the seed rewrote (its items) is no such sign)
            row["seed_only"] = bool(row["map_readers"]) and all(w.startswith(("seed:Logic/", "seed:AI/"))
                                                                for w in row["map_readers"])
            if row["map_readers"] and not set_by and not row["seed_only"]:
                bad.append(row)
            if give_all or who:
                rows.append(row)
    return rows, bad


def candidates(rows):
    """the rows grouped by flag: the flag, the events that lose it, who reads it"""
    by = collections.OrderedDict()
    for r in rows:
        by.setdefault(r["flag"], []).append(r)
    out = []
    for flag, rs in sorted(by.items()):
        evs = sorted(set(r["event"] + ("*" if r["skip_branch"] else "") for r in rs))
        who = sorted(set(w for r in rs for w in r["readers"]))
        out.append("  %s  [%s, %s]\n      lost by: %s\n      read by: %s" % (
            flag, rs[0]["kind"], rs[0]["how"], ", ".join(evs[:6]) + (" (+%d)" % (len(evs) - 6) if len(evs) > 6 else ""),
            ", ".join(who[:4]) + (" (+%d)" % (len(who) - 4) if len(who) > 4 else "")))
    return out


def fmt(row):
    v = "" if row["value"] in (None, True) else "=%s" % row["value"]
    tag = " [skip-branch: may still be set]" if row["skip_branch"] else ""
    who = ", ".join(row["readers"][:4]) + (" (+%d)" % (len(row["readers"]) - 4) if len(row["readers"]) > 4 else "")
    return "  %-11s %s%s  (%s, %s)%s\n      read by: %s\n      set by:  %s" % (
        row["how"], row["flag"], v, row["kind"], row["where"], tag, who or "-", row["set_by"] or "NOTHING")


# ---- reading the game (not in the tests) ----

def _rando_seed():
    here = os.path.join(CHECKOUT, "tools", "rando")
    sys.path.insert(0, HERE)
    import skip_table
    if "rando_seed" not in sys.modules:   # (as skip_table.py loads it)
        import importlib.util
        spec = importlib.util.spec_from_file_location("rando_seed", os.path.join(here, "rando_seed.py"))
        rs = importlib.util.module_from_spec(spec)
        sys.path.insert(0, here)
        sys.modules["rando_seed"] = rs
        spec.loader.exec_module(rs)
    return sys.modules["rando_seed"], skip_table


def _evfl(rs):
    """evfl, for the timelines alone: an installed one (the py-modtools venv), else the copy in tools/rando/evfl
    (rando_seed puts tools/rando on the path, so the first may be the copy); (None, why) when neither imports"""
    try:
        import evfl
    except ImportError:
        try:
            evfl = rs.evfl_module()
        except ImportError:
            return None, "no evfl: timelines not read"
    return evfl, os.path.dirname(os.path.abspath(evfl.__file__))


def _plain(v):
    if isinstance(v, bool) or isinstance(v, (int, float)):
        return v
    return str(v)


def _params(c):
    return {str(k): _plain(getattr(v, "v", v)) for k, v in (c.data.items() if c is not None else [])}


def chart_of(fl):
    """an evfl.EventFlow as the plain data above"""
    if fl.timeline is not None:
        steps = []
        for c in list(fl.timeline.clips) + list(fl.timeline.oneshots):
            steps.append((str(c.actor_action.v), _params(c.params)))
        return {"timeline": steps}
    events = list(fl.flowchart.events)
    at = {id(e): i for i, e in enumerate(events)}
    ix = lambda h: None if h is None or getattr(h, "v", None) is None else at.get(id(h.v))
    steps = []
    for e in events:
        d = e.data
        st = {"p": _params(getattr(d, "params", None))}
        if hasattr(d, "actor_query"):
            st.update(kind="switch", what=str(d.actor_query.v), cases=[(int(k), ix(h)) for k, h in d.cases.items()])
        elif hasattr(d, "res_flowchart_name"):
            # (a call that answers, SubFlowSwitchEvent, goes on by its cases)
            st.update(kind="sub", sub=(str(d.res_flowchart_name or ""), str(d.entry_point_name)),
                      next=ix(getattr(d, "nxt", None)), cases=[(int(k), ix(h)) for k, h in getattr(d, "cases", {}).items()])
        elif hasattr(d, "forks"):
            st.update(kind="fork", forks=[ix(h) for h in d.forks], join=ix(d.join))
        elif hasattr(d, "actor_action"):
            st.update(kind="action", what=str(d.actor_action.v), next=ix(d.nxt))
        else:
            st.update(kind="join", next=ix(getattr(d, "nxt", None)))
        steps.append(st)
    entries = {str(ep.name): ix(ep.main_event) for ep in fl.flowchart.entry_points}
    return {"entries": entries, "steps": steps}


def raw_chart(d):
    """A flowchart file read without evfl, as the rando-test skill's flow.py does, and as forgiving as the game: a step's
    index past the steps (the seed's own flows have some, which evfl refuses) is taken as the branch's end. None for a
    file with no flowchart (a timeline's)."""
    import struct
    u16 = lambda a: struct.unpack_from("<H", d, a)[0]
    u32 = lambda a: struct.unpack_from("<I", d, a)[0]
    u64 = lambda a: struct.unpack_from("<Q", d, a)[0]
    if d[:6] != b"BFEVFL":
        raise ValueError("not an event flow")
    if u16(0x20) == 0:
        return None
    text = lambda p: bytes(d[p + 2:p + 2 + u16(p)]).decode("utf-8", "replace") if 0 < p < len(d) - 2 else ""
    c = u64(u64(0x28))
    nevt, nent = u16(c + 0x16), u16(c + 0x18)
    actors, events, names, entries = u64(c + 0x28), u64(c + 0x30), u64(c + 0x38), u64(c + 0x40)
    at = lambda i: None if i == 0xFFFF or i >= nevt else i

    def params(p):
        out = {}
        if not p:
            return out
        dic = u64(p + 8)
        for k in range(u16(p + 2)):
            key = text(u64(dic + 8 + 16 * (k + 1) + 8)) if dic else str(k)
            item = u64(p + 0x10 + 8 * k)
            t = d[item]
            if t in (0, 5) and u16(item + 2) == 1:
                out[key] = text(u64(item + 0x10))
            elif t == 2:
                out[key] = struct.unpack_from("<i", d, item + 0x10)[0]
            elif t == 3:
                out[key] = bool(u32(item + 0x10) & 1)
            elif t == 4:
                out[key] = struct.unpack_from("<f", d, item + 0x10)[0]
        return out

    def cases(p, n):
        return [(u32(p + 8 * k), at(u16(p + 8 * k + 4))) for k in range(n)]

    steps = []
    for i in range(nevt):
        e = events + 0x30 * i
        kind = d[e + 8]
        if kind == 0:
            a = u16(e + 0x0C)
            what = text(u64(u64(actors + 0x38 * a + 0x18) + 8 * u16(e + 0x0E)))
            steps.append(dict(kind="action", what=what, next=at(u16(e + 0x0A)), p=params(u64(e + 0x10))))
        elif kind == 1:
            a = u16(e + 0x0C)
            what = text(u64(u64(actors + 0x38 * a + 0x20) + 8 * u16(e + 0x0E)))
            steps.append(dict(kind="switch", what=what, p=params(u64(e + 0x10)), cases=cases(u64(e + 0x18), u16(e + 0x0A))))
        elif kind == 2:
            forks = u64(e + 0x10)
            steps.append(dict(kind="fork", forks=[at(u16(forks + 2 * k)) for k in range(u16(e + 0x0A))], join=at(u16(e + 0x0C))))
        elif kind == 3:
            steps.append(dict(kind="join", next=at(u16(e + 0x0A))))
        elif kind == 4:
            steps.append(dict(kind="sub", next=at(u16(e + 0x0A)), p=params(u64(e + 0x10)),
                              sub=(text(u64(e + 0x18)), text(u64(e + 0x20)))))
        elif kind == 5:   # (a call that answers: its cases, then the flow and entry)
            steps.append(dict(kind="sub", p=params(u64(e + 0x10)), cases=cases(u64(e + 0x18), u16(e + 0x0A)),
                              sub=(text(u64(e + 0x20)), text(u64(e + 0x28)))))
        else:
            steps.append(dict(kind="end"))
    ents = {text(u64(names + 8 + 16 * (k + 1) + 8)): at(u16(entries + 0x20 * k + 0x1C)) for k in range(nent)}
    return {"entries": ents, "steps": steps}


def load_game(romfs, seed=None):
    """(rando_seed, charts, event table, files to search, notes) from the game's files, the seed's own copy of a file
    (seed: the seed mod's romfs) read in place of the game's, as the game does: the seed rewrites flows (a scene passed
    over, Epona's own flow), logic (the Fire Temple's Gorons) and the event table."""
    rs, _skip_table = _rando_seed()
    evfl, which = _evfl(rs)
    import zstandard as zs
    dicts = rs.dictionaries(romfs, zs)
    notes = ["flowcharts read by this file, timelines with evfl (%s)" % which]
    over = 0

    def walk(top):
        """{rel: path} under romfs/top, the seed's copy winning"""
        nonlocal over
        out = {}
        for base in [romfs] + ([seed] if seed else []):
            for root, _dirs, names in os.walk(os.path.join(base, *top.split("/"))):
                for n in names:
                    p = os.path.join(root, n)
                    rel = os.path.relpath(p, base).replace("\\", "/")
                    over += base == seed
                    out[rel] = p
        return out

    def read(p):
        data = open(p, "rb").read()
        return rs.unpack(data, zs, dicts) if p.endswith(".zs") else data

    charts, failed, timelines = {}, [], 0
    for rel, p in sorted(walk("Event/EventFlow").items()):
        if not rel.endswith(".bfevfl.zs"):
            continue
        name = os.path.basename(rel)[:-len(".bfevfl.zs")]
        try:
            data = read(p)
            chart = raw_chart(data)
            if chart is None:   # (a timeline: evfl reads it, when there is one)
                timelines += 1
                if evfl is None:
                    continue
                fl = evfl.EventFlow()
                fl.read(data)
                chart = chart_of(fl)
            charts[name] = chart
        except Exception as e:   # (noted: a flow not read is a flow whose steps are not counted)
            failed.append("%s (%s)" % (rel, type(e).__name__))
    notes.append("%d flows read (%d timelines%s), %d not%s" % (
        len(charts), timelines, "" if evfl else ": not read, no evfl", len(failed),
        (": " + ", ".join(failed[:8])) if failed else ""))
    table = {}
    rel = rs.EVENT_TABLES[0]
    path = os.path.join(seed, *rel.split("/")) if seed and os.path.isfile(os.path.join(seed, *rel.split("/"))) else         os.path.join(romfs, *rel.split("/"))
    for row in rs.byml_parse(read(path))[0][1]:
        r = row[1] if isinstance(row, tuple) else {}
        rid, chart, entry = r.get("__RowId"), r.get("FlowchartFileName"), r.get("EntryPointName")
        if not isinstance(rid, tuple):
            continue
        if isinstance(chart, tuple):
            table[rid[1]] = (os.path.basename(chart[1]).replace(".evfc", ""), entry[1] if isinstance(entry, tuple) else None)
        else:
            table[rid[1]] = (rid[1], None)
    files = []
    for top in ("Logic", "AI", "Banc"):
        for rel, p in sorted(walk(top).items()):
            try:
                # ("seed:": the seed's own copy, rewritten: a reader may have been rewired, its names kept)
                files.append((("seed:" + rel) if seed and p.startswith(seed) else rel, read(p)))
            except Exception:
                continue
    notes.append("%d logic, AI and map files searched by name" % len(files))
    if seed:
        notes.append("the seed's own copies read first (%s, %d files)" % (seed, over))
    return rs, charts, table, files, notes


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--romfs", default=ROMFS)
    p.add_argument("--mod", default=MOD)
    p.add_argument("--src", default=SRC)
    p.add_argument("--seed", default=SEED, help="the seed mod's romfs, read before the game's ('' for none)")
    p.add_argument("--out")
    p.add_argument("--strict-played", action="store_true")
    p.add_argument("--all", action="store_true")
    a = p.parse_args(argv)
    if not os.path.isdir(os.path.join(a.romfs, "Event", "EventFlow")):
        raise SystemExit("no Event/EventFlow in %s: give --romfs (the game's RomFS, extracted)" % a.romfs)
    rs, charts, table, files, notes = load_game(a.romfs, a.seed if a.seed and os.path.isdir(a.seed) else None)
    with open(os.path.join(a.mod, "data", "seed.json"), encoding="utf-8") as f:
        seed = json.load(f)
    skips = [e for lst in (seed.get("skips") or {}).values() for e in lst]
    if not [e for e in skips if e in table]:
        # (the repository's seed.json is a test file: the lists come from the game, as skip_table.py writes them)
        import skip_table
        out, _unplaced, _cut = skip_table.table(skip_table.event_names(a.romfs), skip_table.event_parents(a.romfs),
                                                skip_table.gift_events(a.romfs))
        skips = [e for lst in out.values() for e in lst]
        notes.append("%s has no real skip lists: skip_table.py's, from the game" % a.mod)
    unknown = sorted(set(e for e in skips if e not in table))
    if unknown:
        notes.append("skipped but not in the game's event table: %s" % ", ".join(unknown))
    kept = set(getattr(rs, "SCENE_VIDEOS_KEPT", ()))
    passed = [s for s in getattr(rs, "SCENE_VIDEOS", ()) if s not in kept]
    names = set()
    for ev in list(skips) + passed:   # (a scene passed over is never marked played: its played mark is one of them)
        names |= {s[0] for s in event_flags(ev, table, charts, not a.strict_played and ev not in passed)["sets"]}
    readers = collections.defaultdict(list)
    for n, flows in flow_readers(charts).items():
        if n in names:
            readers[n] += ["flow " + f for f in sorted(flows)]
    for n, rels in file_readers(files, names).items():
        readers[n] += rels
    elsewhere = setters(charts, table)
    mod = dict(seed_new_game(rs))
    mod.update(mod_sets(a.src, (seed.get("flags") or {}).keys()))
    rows, bad = audit(skips, passed, table, charts, readers, elsewhere, mod, not a.strict_played, a.all)
    lines = ["skip audit: %d events skipped, %d scenes passed over; %s" % (len(set(skips) - set(passed)), len(passed), "; ".join(notes)),
             "flags lost that something reads: %d; of those, a map reads and nothing else sets: %d" % (
                 len(set(r["flag"] for r in rows if r["readers"])), len(set(r["flag"] for r in bad))), ""]
    by_event = collections.OrderedDict()
    for r in rows:
        by_event.setdefault(r["event"], []).append(r)
    for ev, rs_ in by_event.items():
        lines.append("%s%s" % (ev, "" if table.get(ev, (None, None))[1] is None else "  (flow %s : %s)" % table[ev]))
        lines += [fmt(r) for r in rs_]
    lines += ["", "(* after an event: the step is on its flow's own skipped branch, so it may be set after all)"]
    lines += ["", "CANDIDATES: a map's logic, AI or placement reads it, and nothing else sets it (%d flags)" %
              len(set(r["flag"] for r in bad))]
    lines += candidates(bad) or ["  none"]
    rewired = [r for r in rows if r["seed_only"] and not r["set_by"]]
    lines += ["", "READ ONLY BY LOGIC THE SEED REWROTE (likely handled by the seed; check; %d flags):" %
              len(set(r["flag"] for r in rewired))]
    lines += candidates(rewired) or ["  none"]
    asked = [r for r in rows if r["readers"] and not r["map_readers"] and not r["set_by"]]
    lines += ["", "ASKED IN FLOWS ONLY, nothing else sets it (not counted; %d flags):" %
              len(set(r["flag"] for r in asked))]
    lines += candidates(asked) or ["  none"]
    text = "\n".join(lines) + "\n"
    sys.stdout.write(text)
    if a.out:
        with open(a.out, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
