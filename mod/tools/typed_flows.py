"""A story flow's fix as Longshot 4.2's typed flow ops (docs/modding/files.md "Event flows"; game/crates/content/src/
evfl.rs), in place of an asset patch of the whole re-serialized flow: the mod then ships only its own instructions, and
Longshot writes the flow on the player's PC from the player's own file.

    compile_ops(O, F)   the ops that make the game's flow O into the fix's flow F (both read with `model`), or
                        NotExpressible naming what 4.2's three ops cannot say
    apply_ops(O, ops)   the ops applied to O as evfl.rs applies them (action, branch, params; `redirect`; the loop guard)
    equivalent(A, F)    A and F play the same: from every entry point the same events in the same order, each the same
                        actor, action or query and params, every case and branch alike (a bisimulation: the events'
                        names may differ). Two readings, both written down in `why`: a check of the mod's always-set
                        flag RaceOn takes its case 0 (content.ts declares it default true and nothing clears it), and a
                        game-data switch whose possible answers all go to one event is that event (a query changes nothing).

Nothing here reads the game: `model` is given the evfl library's flow object, read by the caller from the game's file
on this PC. The ops hold event names, actor, action and flag names and param values: the fix's own words.
"""

ALWAYS = "RaceOn"          # (src/race.ts RACE_ON: the mod's content flag, default true, never cleared)


def _one_destination(model, row):
    """Drop a query only when every possible answer has the same destination."""
    if row["t"] != "Switch" or row.get("actor", [None])[0] != "GameDataActor":
        return False
    cases = row["cases"]
    if len(set(cases.values())) != 1:
        return False
    query = row.get("do")
    if query in ("EventQueryIsGameDataBool", "EventQueryIsGameDataBoolExp"):
        return set(cases) == {0, 1}
    if query == "EventQueryIsGameDataInt":  # less, equal, greater
        return set(cases) == {0, 1, 2}
    # The gallery counts ten targets. Other score counters can go much higher.
    return (model.get("name") == "MiniGame_HitTarget" and query == "EventQueryGameDataIntBranch"
            and row.get("params") == {"GameDataName": "MiniGame_Score"} and set(cases) == set(range(11)))


def _typed(value):
    """Preserve EVFL scalar types even when Python considers their values equal."""
    if isinstance(value, list):
        return [_typed(v) for v in value]
    if isinstance(value, dict):
        return {k: _typed(v) for k, v in value.items()}
    return (type(value), value)


NONE = None


class NotExpressible(ValueError):
    """the fix needs something 4.2's ops (action, branch, params) cannot say: `reasons`, each naming the event"""

    def __init__(self, reasons):
        self.reasons = list(reasons)
        super().__init__("; ".join(self.reasons[:6]) + ("" if len(self.reasons) <= 6 else "; ... %d in all" % len(self.reasons)))


def _val(v):
    if isinstance(v, bool) or isinstance(v, (int, float, str)):
        return v
    if isinstance(v, list):
        return [_val(x) for x in v]
    return ("?", type(v).__name__, repr(v))


def read(evfl, raw):
    """an evfl.EventFlow read from the bytes `raw`; a fork whose join is none (0xffff: tools/rando quiet_scene leaves
    such forks, the game and Longshot take them) is read with no join, where the library alone would stop"""
    import evfl.util as U
    was = U.RequiredIndex.set_value

    def set_value(self, values):
        if self._idx == 0xFFFF:
            self.v = None
        else:
            was(self, values)

    U.RequiredIndex.set_value = set_value
    try:
        f = evfl.EventFlow()
        f.read(raw)
        return f
    finally:
        U.RequiredIndex.set_value = was


def model(flow):
    """an evfl.EventFlow as plain data: {"events": {name: row}, "entries": {name: first}, "actors": [[name, sub]]}.
    A row: t (Action, Switch, Fork, Join, SubFlow, SubFlowSwitch), actor [name, sub], do (the action or query),
    params, next, cases {value: name}, forks [names], join, sub [flow, entry]."""
    fc = flow.flowchart

    def nm(ref):
        v = getattr(ref, "v", None)
        return None if v is None else v.name

    events = {}
    for e in fc.events:
        d = e.data
        row = {"t": type(d).__name__.replace("Event", "")}
        if hasattr(d, "actor"):
            row["actor"] = [d.actor.v.identifier.name, d.actor.v.identifier.sub_name]
        if hasattr(d, "actor_action"):
            row["do"] = d.actor_action.v.v
        if hasattr(d, "actor_query"):
            row["do"] = d.actor_query.v.v
        if getattr(d, "params", None) is not None and d.params.data:
            row["params"] = {k: _val(v) for k, v in d.params.data.items()}
        if hasattr(d, "nxt"):
            row["next"] = nm(d.nxt)
        if hasattr(d, "cases"):
            row["cases"] = {int(k): nm(v) for k, v in d.cases.items()}
        if hasattr(d, "forks"):
            row["forks"] = [nm(x) for x in d.forks]
        if hasattr(d, "join"):
            row["join"] = nm(d.join)
        if hasattr(d, "res_flowchart_name"):
            row["sub"] = [d.res_flowchart_name, d.entry_point_name]
        events[e.name] = row
    return {"name": fc.name, "events": events,
            "entries": {p.name: nm(p.main_event) for p in fc.entry_points},
            "actors": [[a.identifier.name, a.identifier.sub_name] for a in fc.actors]}


def links(row):
    """the names a row goes on to that a branch's redirect rewrites, as (key, index): never a fork's join"""
    out = []
    if row["t"] in ("Action", "SubFlow", "Join"):
        out.append(("next", None))
    if "cases" in row:
        out += [("cases", k) for k in row["cases"]]
    if row["t"] == "Fork":
        out += [("forks", i) for i in range(len(row["forks"]))]
    return out


def _get(row, key, i):
    return row[key] if i is None else row[key][i]


def _put(row, key, i, v):
    if i is None:
        row[key] = v
    else:
        row[key][i] = v


def flag_name(word, flag):
    """a branch's flag as evfl.rs flag_name names it: ":id" the patching mod's own (its word, a dot, the id)"""
    if ":" not in flag:
        return flag
    owner, id_ = flag.split(":", 1)
    if owner:
        raise ValueError("another mod's flag: not used here")
    return "%s.%s" % (word, id_)


def _param_ok(v):
    return isinstance(v, (bool, int, float, str)) and not (isinstance(v, int) and not isinstance(v, bool) and not -2**31 <= v < 2**31)


def apply_ops(o, ops, mod_id="mod", word="M00000000"):
    """the ops applied to the model `o` as Longshot 4.2 applies them (evfl.rs Work::op, redirect, reaches, params):
    a new model, and the list of ops left out with why (an op that does not apply is left out, the rest applied)"""
    import copy
    a = copy.deepcopy(o)
    ev, entries = a["events"], a["entries"]
    game = list(o["events"])        # (the flow's events, by name: found after the patch's ids)
    ids = {}                        # (this patch's id -> its event's name)
    flags = {}                      # (a new check's name -> its flag)
    left = []

    def find(name):
        if name in ids:
            return ids[name]
        return name if name in o["events"] else None

    def reaches(then, before, flag):
        """evfl.rs reaches: from `then`, is a link to `before` met (the flags the patch's checks read known along a
        route until an action, a subflow or a fork's branch)"""
        if then == before:
            return None
        start = (then, frozenset(), frozenset())
        seen, todo = {start}, [start]
        bit = lambda name: flags.get(name)
        while todo:
            at, known, sets = todo.pop()
            row = ev[at]
            steps = []
            if at in flags:                              # (a check of this patch)
                f = flags[at]
                for on, c in ((True, row["cases"][0]), (False, row["cases"][1])):
                    if f in known and ((f in sets) != on):
                        continue
                    steps.append((c, known | {f}, (sets | {f}) if on else (sets - {f})))
            elif at in o["events"] or row["t"] == "Action":
                keep = row["t"] in ("Join", "Switch")
                for key, i in links(row):
                    n = _get(row, key, i)
                    if n is not None:
                        steps.append((n, known if keep else frozenset(), sets if keep else frozenset()))
                if row["t"] == "Fork" and row.get("join"):
                    j = row["join"]
                    st = (j, frozenset(), frozenset())
                    if st not in seen:
                        seen.add(st)
                        todo.append(st)
            for n, k, s in steps:
                if n == before:
                    return at
                st = (n, k, s)
                if st not in seen:
                    seen.add(st)
                    todo.append(st)
        return None

    for n, op in enumerate(ops):
        kind = op["op"]
        if kind == "params":
            name = op["event"]
            row = ev.get(name) if name in o["events"] else None
            if row is None or row["t"] in ("Fork", "Join"):
                left.append((n, "no event %s" % name))
                continue
            have = row.get("params", {})
            bad = [k for k, v in op["set"].items() if k not in have or type(have[k]) is not type(v) or not _param_ok(v)]
            if bad:
                left.append((n, "params %s of %s" % (bad, name)))
                continue
            row["params"] = dict(have, **op["set"])
            continue
        id_ = op["id"]
        name = "%s.%s" % (mod_id, id_)
        if id_ in ids or name in ev:
            left.append((n, "id %s twice" % id_))
            continue
        if kind == "action":
            nxt = op.get("next")
            if nxt is not None and find(nxt) is None:
                left.append((n, "no event %s (next)" % nxt))
                continue
            params = op.get("params") or {}
            if not all(_param_ok(v) for v in params.values()):
                left.append((n, "a param that is not a bool, an int, a float or text"))
                continue
            sub = next((s for nm_, s in a["actors"] if nm_ == op["actor"]), None)
            if sub is None:
                a["actors"].append([op["actor"], ""])
                sub = ""
            row = {"t": "Action", "actor": [op["actor"], sub], "do": op["action"], "next": None if nxt is None else find(nxt)}
            if params:
                row["params"] = dict(params)
            ev[name] = row
            ids[id_] = name
            continue
        if kind != "branch":
            left.append((n, "op %s" % kind))
            continue
        b, t = find(op["before"]), find(op["then"])
        if b is None or t is None:
            left.append((n, "no event %s" % (op["before"] if b is None else op["then"])))
            continue
        flag = flag_name(word, op["flag"])
        ev[name] = {"t": "Switch", "actor": ["GameDataActor", next((s for nm_, s in a["actors"] if nm_ == "GameDataActor"), "")],
                    "do": "EventQueryIsGameDataBool", "params": {"GameDataName": flag, "Index": -1}, "cases": {0: t, 1: b}}
        flags[name] = flag
        loop = reaches(t, b, flag)
        if loop is not None:
            del ev[name], flags[name]
            left.append((n, "the check would route to itself (%s goes back to %s)" % (loop, op["before"])))
            continue
        if not any(nm_ == "GameDataActor" for nm_, _ in a["actors"]):
            a["actors"].append(["GameDataActor", ""])
        ids[id_] = name
        for other, row in ev.items():          # (redirect: every link to `before` but the check's own)
            if other == name:
                continue
            for key, i in links(row):
                if _get(row, key, i) == b:
                    _put(row, key, i, name)
        for k, v in entries.items():
            if v == b:
                entries[k] = name
    return a, left


def _norm(row, always):
    """a row's own fields (not its links), for the comparison"""
    return {k: _typed(v) for k, v in row.items() if k not in ("next", "cases", "forks", "join")}


def _step(m, name, always):
    """past the events that do nothing: a check of `always` (its case 0), a pure switch whose cases all go to one
    event (that event); None stays None. Cycles of such events are refused."""
    seen = set()
    while name is not None:
        if name in seen:
            raise ValueError("a loop of checks at %s" % name)
        seen.add(name)
        row = m["events"].get(name)
        if row is None:
            raise ValueError("no event %s" % name)
        if _gate(row) in always:
            name = row["cases"].get(0)
            continue
        if _one_destination(m, row):
            name = next(iter(row["cases"].values()))
            continue
        return name
    return None


def equivalent(a, f, always=()):
    """(True, "") when the flows `a` and `f` play the same from every entry point (see the top), else (False, why).
    `always`: the game names of flags always set (RaceOn's)."""
    always = set(always)
    if set(a["entries"]) != set(f["entries"]):
        return False, "the entry points differ"
    try:
        todo = [(_step(a, a["entries"][k], always), _step(f, f["entries"][k], always), "entry " + k) for k in sorted(a["entries"])]
    except ValueError as e:
        return False, str(e)
    seen = set()
    while todo:
        x, y, where = todo.pop()
        if (x, y) in seen:
            continue
        seen.add((x, y))
        if (x is None) != (y is None):
            return False, "%s: %s against %s" % (where, x, y)
        if x is None:
            continue
        rx, ry = a["events"][x], f["events"][y]
        if _norm(rx, always) != _norm(ry, always):
            diff = sorted(k for k in set(rx) | set(ry) if k not in ("next", "cases", "forks", "join") and _typed(rx.get(k)) != _typed(ry.get(k)))
            return False, "%s: %s and %s differ in %s (%r / %r)" % (where, x, y, diff, [rx.get(k) for k in diff], [ry.get(k) for k in diff])
        try:
            if "next" in rx or "next" in ry:
                todo.append((_step(a, rx.get("next"), always), _step(f, ry.get("next"), always), "%s next" % y))
            if "cases" in rx or "cases" in ry:
                cx, cy = rx.get("cases", {}), ry.get("cases", {})
                if set(cx) != set(cy):
                    return False, "%s: cases %s against %s" % (y, sorted(cx), sorted(cy))
                todo += [(_step(a, cx[k], always), _step(f, cy[k], always), "%s case %s" % (y, k)) for k in cx]
            if "forks" in rx or "forks" in ry:
                if len(rx["forks"]) != len(ry["forks"]):
                    return False, "%s: forks" % y
                todo += [(_step(a, p, always), _step(f, q, always), "%s fork" % y) for p, q in zip(rx["forks"], ry["forks"])]
            if "join" in rx or "join" in ry:
                todo.append((rx.get("join"), ry.get("join"), "%s join" % y))
        except ValueError as e:
            return False, str(e)
    return True, ""


def _gate(row):
    """a fix's new check of a bool flag (the game's own check, as a branch op makes): its flag, else None"""
    if row["t"] != "Switch" or row.get("do") != "EventQueryIsGameDataBool" or row.get("actor", [""])[0] != "GameDataActor":
        return None
    p = row.get("params", {})
    if set(p) != {"GameDataName", "Index"} or p["Index"] != -1 or set(row["cases"]) != {0, 1}:
        return None
    return p["GameDataName"]


def compile_ops(o, f, word, own=(), always_id=ALWAYS):
    """the ops (action, branch, params) that turn the game's flow `o` into the fix's `f`, both models; raises
    NotExpressible with every reason found. The result is to be checked with apply_ops and equivalent.

    `word`: the mod's flag word (M + FNV-1a 32 of its id): a fix's check of `word.X` is a branch of ":X". `own`: the
    ids of the mod's content flags such checks may name (the comfort switches' and RaceOn).

    How the fix's events are said:
    - a fix's new check of a bool flag (a 2-case EventQueryIsGameDataBool of GameDataActor, Index -1): a branch op
      before its case 1; a link of `f` to such a check is the link to its case 1 as far as the game's events go;
    - WWAlt<x> (tools/make_fixes.py comfort_flow: the game's event kept beside the changed one): the game's x;
    - a new action: an action op;
    - a game action the fix changed (params, or a next when not every way into that next moves with it): a new
      action (C<x>) and a branch before x: the fix's own check when it has one (comfort), else RaceOn's (always set),
      so every way in goes on to the new one, as every way in goes to the changed event in `f`; params alone, with
      no check of its own: a params op;
    - a game switch the fix sent every way to one event (flow_switch_yes): that event (a query changes nothing);
    - a link the fix moved from Y to Z (a next, a case, an entry point), when every way into Y moved to Z alike: a
      branch of RaceOn before Y going to Z.
    Anything else (a new switch of another query, a new subflow, fork or join, a param that is an array, a game
    switch or subflow whose links move while others into the same event do not) is named as not expressible."""
    oe, fe = o["events"], f["events"]
    bad = []
    kept = {n: n[5:] for n in fe if n.startswith("WWAlt") and n[5:] in oe}
    gates = {}
    for n, row in fe.items():
        if n not in oe and n not in kept:
            flag = _gate(row)
            if flag is not None:
                gates[n] = flag

    def base(name):
        """a link of `f` as the game's events see it: past the fix's checks (their case 1), WWAlt<x> as x"""
        seen = set()
        while name in gates and name not in seen:
            seen.add(name)
            name = fe[name]["cases"][1]
        return kept.get(name, name)

    alias, copy_of, guard = {}, {}, {}      # (f name -> f name it is; -> its new action's id; -> the gate before it)
    for g in gates:
        c1 = fe[g]["cases"][1]
        if c1 in kept:
            guard[kept[c1]] = g
    params_ops, moves = [], []              # (moves: (from event or None for an entry, key, index, old Y, new Z in f))
    for name, row in fe.items():
        if name not in oe or name in kept:
            continue
        was = oe[name]
        if row["t"] != was["t"]:
            bad.append("%s: its kind changed" % name)
            continue
        own_same = _norm(row, ()) == _norm(was, ())
        if _one_destination(f, row) and own_same and set(row["cases"]) == set(was["cases"]) \
                and len(set(was["cases"].values())) > 1:
            alias[name] = next(iter(row["cases"].values()))
            if name not in guard:
                moves.append((None, "all", None, name, alias[name]))
            continue
        changed_links = [(k, i) for k, i in links(row) if base(_get(row, k, i)) != _get(was, k, i)]
        if row.get("join") != was.get("join"):
            bad.append("%s: its join changed: no op changes one" % name)
            continue
        if own_same and not changed_links:
            continue
        if row["t"] == "Action" and (not own_same and not changed_links and name not in guard
                                     and set(row.get("params", {})) == set(was.get("params", {}))):
            ch = {k: v for k, v in row.get("params", {}).items() if _typed(was.get("params", {}).get(k)) != _typed(v)}
            if all(_param_ok(v) for v in ch.values()):
                params_ops.append({"op": "params", "event": name, "set": ch})
                continue
        if not own_same or name in guard:
            if row["t"] == "Action":
                copy_of[name] = "C" + name
            else:
                bad.append("%s: a game %s changed (%s): no op changes one" % (name, row["t"].lower(), ", ".join(
                    sorted(k for k in set(row) | set(was) if k not in ("next", "cases", "forks") and row.get(k) != was.get(k)) or ["its links"])))
            continue
        for k, i in changed_links:
            moves.append((name, k, i, _get(was, k, i), _get(row, k, i)))
    for e, first in f["entries"].items():
        if base(first) != o["entries"].get(e):
            moves.append(("entry " + e, "entry", None, o["entries"].get(e), first))
    for alt, x in kept.items():
        if _norm(fe[alt], ()) != _norm(oe[x], ()):
            bad.append("%s: not the game's %s" % (alt, x))
    # the moved links, by the event they left: each a branch of RaceOn when every way into it moved alike
    into = {}
    for n, row in oe.items():
        for k, i in links(row):
            t = _get(row, k, i)
            if t is not None:
                into.setdefault(t, set()).add((n, k, i))
    for e, first in o["entries"].items():
        into.setdefault(first, set()).add(("entry " + e, "entry", None))
    retarget, by = {}, {}
    for src, k, i, y, z in moves:
        by.setdefault(y, []).append((src, k, i, z))
    for y, ms in by.items():
        zs = {z for _, _, _, z in ms}
        whole = any(k == "all" for _, k, _, _ in ms)
        if whole:
            retarget[y] = ms[0][3] if len(zs) == 1 else None
            if retarget[y] is None:
                bad.append("%s: sent to two events" % y)
            continue
        moved = {(s, k, i) for s, k, i, _ in ms}
        stay = sorted("%s" % s for s, k, i in into.get(y, ()) if (s, k, i) not in moved and s not in copy_of and s not in alias)
        if len(zs) == 1 and not stay:
            retarget[y] = zs.pop()
            continue
        for s, k, i, z in ms:
            if s in oe and oe[s]["t"] == "Action":
                copy_of[s] = "C" + s
            else:
                bad.append("%s: its %s goes to %s, not %s, while %s still go%s to %s: no op moves one link" % (
                    s, k if k != "cases" else "case %s" % i, z, y, ", ".join(stay[:3]) or "others",
                    "es" if len(stay) == 1 else "", y))
    new = [n for n in fe if n not in oe and n not in kept and n not in gates]
    actions = []
    for name in new:
        row = fe[name]
        if row["t"] == "Action":
            actions.append(name)
        else:
            what = row["t"] if row["t"] != "Switch" else "switch of %s" % row.get("do")
            bad.append("%s: a new %s: no op adds one" % (name, what))
    for name in actions + sorted(copy_of):
        for k, v in fe[name].get("params", {}).items():
            if not _param_ok(v):
                bad.append("%s: its param %s is %s: an action op's params are a bool, an int, a float or text" % (
                    name, k, type(v).__name__ if not isinstance(v, tuple) else v[1]))
    for name, flag in gates.items():
        if flag.startswith(word + ".") and flag[len(word) + 1:] not in own:
            bad.append("%s: the mod's flag %s is not one it declares" % (name, flag[len(word) + 1:]))
    if bad:
        raise NotExpressible(sorted(set(bad), key=bad.index))

    ids = {}

    def ident(name):
        """an op id for the fix's event `name` (evfl.rs: a letter, then letters and digits, at most 24)"""
        if name not in ids:
            base = "".join(c for c in name if c.isalnum()) or "E"
            base = ("E" + base if not base[0].isalpha() else base)[:24]
            cand, k = base, 1
            while cand in ids.values() or cand in oe:
                k += 1
                cand = base[:24 - len(str(k))] + str(k)
            ids[name] = cand
        return ids[name]

    for n in list(copy_of):
        copy_of[n] = ident("C" + n)
    new_actions = set(actions)

    def say(name):
        """a name of `f` as the ops name it"""
        seen = set()
        while name in alias and name not in seen:
            seen.add(name)
            name = alias[name]
        if name is None:
            return None
        if name in kept:
            return kept[name]
        if name in copy_of:
            return copy_of[name]
        if name in gates or name in new_actions:
            return ident(name)
        return name

    def flag_op(flag):
        return ":" + flag[len(word) + 1:] if flag.startswith(word + ".") else flag

    nodes = {}
    for name in actions + sorted(copy_of):
        row = fe[name]
        op = {"op": "action", "id": say(name), "actor": row["actor"][0], "action": row["do"]}
        if row.get("params"):
            op["params"] = dict(row["params"])
        nx = say(row.get("next"))
        if nx is not None:
            op["next"] = nx
        nodes[op["id"]] = op
    for g, flag in gates.items():
        c = fe[g]["cases"]
        nodes[ident(g)] = {"op": "branch", "id": ident(g), "before": say(c[1]), "flag": flag_op(flag), "then": say(c[0])}
    for x, cid in copy_of.items():
        if x not in guard:
            retarget.setdefault(x, x)
            retarget[x] = x   # (placeholder: the copy below)
    for y, z in sorted(retarget.items()):
        then = copy_of[y] if y in copy_of and y not in guard else say(z)
        if then == y:
            continue
        nodes[ident("A" + y)] = {"op": "branch", "id": ident("A" + y), "before": y, "flag": ":" + always_id, "then": then}
    done, order, busy = set(), [], set()

    def visit(i):
        if i in done:
            return
        if i in busy:
            raise NotExpressible(["%s: its ops name each other in a loop" % i])
        busy.add(i)
        op = nodes[i]
        for key in ("next", "then", "before"):
            d = op.get(key)
            if d in nodes and d != i:
                visit(d)
        # (an op naming an event that a check is put before goes past that check: made after it, so the check's
        #  redirect, which moves only the links there are, leaves it alone)
        for key in ("next", "then"):
            to = op.get(key)
            if to is None:
                continue
            for j, b in nodes.items():
                if b["op"] == "branch" and b["before"] == to and j != i:
                    visit(j)
        busy.discard(i)
        done.add(i)
        order.append(op)

    for i in sorted(nodes, key=lambda k: (nodes[k]["op"] != "action", k)):
        visit(i)
    return params_ops + order


def convert(evfl, original, result, word, own, mod_id="mod"):
    """the fix (the game's flow bytes `original` made into `result`) as typed ops: (ops, "") when they make a flow
    that plays as `result` does (equivalent, with RaceOn always set), else (None, why)"""
    try:
        o, f = model(read(evfl, original)), model(read(evfl, result))
    except Exception as e:     # (a flow the library cannot read: kept as today's patch)
        return None, "not read: %s" % e
    try:
        ops = compile_ops(o, f, word, own)
    except NotExpressible as e:
        return None, str(e)
    a, left = apply_ops(o, ops, mod_id, word)
    if left:
        return None, "ops left out: %s" % "; ".join("%d %s" % x for x in left[:4])
    ok, why = equivalent(a, f, {"%s.%s" % (word, ALWAYS)})
    return (ops, "") if ok else (None, "not the fix's flow: " + why)
