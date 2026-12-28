"""A story flow's fix written append-only (part 2 of the append-only work): the game's flow kept
byte for byte, the fix's new structures appended after it, and only links, pointers and counts changed in place, as
Longshot 4.2's own flow writer writes a flow (game/crates/content/src/evfl.rs, "How the file is written"). The strict
writer (strict_patch.write) then stores only our own bytes and copies the rest from the player's file.

    build(evfl, original, fixed) -> (result, changed, appended, report)

`original` is the game's flow, `fixed` today's fixed flow (the fix functions' output, re-serialized whole by the evfl
library). The result plays exactly as `fixed` does: `same(evfl, result, fixed)` reads both with the evfl library and
compares every event (kind, actor, action or query, params with their types, next, cases, forks, join, subflow), every
entry point (its first event, its subflow events and variables) and every actor (its params, argument, actions and
queries). Only the events' order and the places of structures differ.

How the result is laid out (every structure after the game's bytes, before the new relocation table):
- **events**: the game's events at their own indices (each copied byte for byte when the fix leaves it alone; else
  written again from the fix, its pointers to the game's own structures where they hold the same thing), then the
  fix's new events. The flowchart's events pointer and count are changed in place (as evfl.rs does).
- **actors**: when the fix adds actors, the game's actors copied and the new ones after them (the flowchart's actor
  pointer and counts changed); an actor whose actions or queries grow gets a new list (the game's names first).
- **params**: each new or changed event's params container: the game's own container when one holds exactly the same
  params; else a new one whose name dictionary (DIC) is the game's when a game container has the same names, and whose
  items are the game's own items where they hold the same value.
- **cases, forks, subflow lists**: a game switch's (fork's, entry point's) array whose links the fix moves, with the
  same count, is changed in place (links only); else a new array.
- **strings**: every text (an event's name, a param's value, a dictionary's name, an actor's or action's name) points
  at the same text in the game's flow when it has it; else it is appended once (the strings named in the report).
Refused (`NotAppendable`, every reason): a fix that adds entry points, a flow the library cannot read, events with the
same name twice, or a result that does not read back exactly as the fix.

Nothing here reads the game: the caller passes the bytes.
"""
import struct

import strict_patch as SP

EVENT_KINDS = {"ActionEvent": 0, "SwitchEvent": 1, "ForkEvent": 2, "JoinEvent": 3, "SubFlowEvent": 4,
               "SubFlowSwitchEvent": 5, "ReturnEvent": 6}
NONE16 = 0xFFFF
# The story flows proven append-only, one by one (each: its result reads back exactly as today's fix, Longshot 4.2's own
# flow reader and writer take it, its stored bytes are in no game file):
# tools/strict_wire.py writes these append-only, the others keep today's patch
READY = frozenset({
    "AllSage",   # (the scan of its stored bytes over the whole game: still owed, before the join)
    "DefaultBootEvent",   # (owner 12-20, names: 8 game names stored whole, one of them also-in voice and sound names)
    "DisplayShop",
    "Dm_Goron_0030",
    "Dm_Kokiri_0155",   # (the scan of its stored bytes over the whole game: still owed, before a release)
    "Dm_SY_BancChangeArrive",
    "Dm_SY_BancChangeGo",
    "Dm_SY_BancChange_EscapeDungeon",
    "Dm_SY_Ocarina_EponaSong",   # (owner 12-20, names: stores 3 game names whole, reviewed in tools/patch_names.txt)
    "DoorOfTime",
    "Get_StoneOfFire",
    "Get_StoneOfWater",
    "Goto_HyruleCastle",
    "MiniGame_BombchuBowling",
    "MiniGame_DampeRace",
    "MiniGame_Fishing",
    "Npc_Goron_DaruniaJr_Adult",
    "Npc_SkullKid_Child_02",
    "Npc_Zora_KingZora_adult",
    "SageOfFire",
    "SageOfSpirit",
    "SageOfWater",
})
# Flows of the fix's own, written whole on another game flow an alias serves at their path (build_whole):
# Epona's own event on Get_Epona's flow, which holds every text it names (tools/epona_alias.py's SOURCE); Triforce Hunt's
# ending on Defeat_Ganon's, whose four steps it copies (tools/triforce_alias.py: stores only its own name)
WHOLE_READY = frozenset({"WillowEponaOwn", "WillowTriforceWin"})
ACTOR_SIZE = 0x38
ENTRY_SIZE = 0x20
# The kinds of in-place change a result may make to the game's bytes (the ledger's changed fields, by name prefix)
IN_PLACE = ("header.relocation_table", "header.file_size", "header.name", "header.flowchart_dic", "flowchart.", "entry.",
            "cases.", "forks.", "actor.")


class NotAppendable(ValueError):
    def __init__(self, reasons):
        self.reasons = list(reasons)
        super().__init__("; ".join(self.reasons[:6]))


def u16(b, at):
    return struct.unpack_from("<H", b, at)[0]


def u32(b, at):
    return struct.unpack_from("<I", b, at)[0]


def u64(b, at):
    return struct.unpack_from("<Q", b, at)[0]


def pascal(s):
    b = s.encode()
    return struct.pack("<H", len(b)) + b + b"\0"


# ---------------------------------------------------------------- values, typed

def vkey(v, evfl_mods):
    """a param's value as a key that keeps its type (True is not 1, 1.0 is not 1)"""
    common = evfl_mods["common"]
    util = evfl_mods["util"]
    if isinstance(v, bool):
        return ("bool", v)
    if isinstance(v, int):
        return ("int", v)
    if isinstance(v, float):
        return ("float", struct.pack("<f", v))
    if isinstance(v, common.Argument):
        return ("arg", str(v))
    if isinstance(v, str):
        return ("str", v)
    if isinstance(v, common.ActorIdentifier):
        return ("actor", v.name, v.sub_name)
    if isinstance(v, common.CustomKey):
        return ("key", v.name, v.key)
    if isinstance(v, list):
        return ("list",) + tuple(vkey(x, evfl_mods) for x in v)
    raise NotAppendable(["a param value of type %s" % type(v).__name__])


def ckey(data, mods):
    """a container's params, typed, names unordered"""
    return frozenset((k, vkey(v, mods)) for k, v in (data or {}).items())


# ---------------------------------------------------------------- the flow's raw layout

class Raw:
    """offsets of a flow's structures (as evfl.rs flow_read finds them) and its relocation table's pointers"""

    def __init__(self, b):
        self.b = b
        if b[:8] != SP.EVFL:
            raise NotAppendable(["not an event flow"])
        ver = u16(b, 8)
        self.es = 0x30 if ver >= 0x400 else 0x28
        fcp = u64(b, 0x28)
        self.fc = u64(b, fcp)
        fc = self.fc
        self.nactors, self.nactions, self.nqueries, self.nevents, self.nentries = struct.unpack_from("<5H", b, fc + 0x10)
        self.actors, self.events, self.entry_dic, self.entries = (u64(b, fc + 0x28), u64(b, fc + 0x30),
                                                                  u64(b, fc + 0x38), u64(b, fc + 0x40))
        self.relt = u32(b, SP.HDR_RELT)
        ptrs = SP.relt_pointers(b)
        if ptrs is None:
            raise NotAppendable(["no relocation table"])
        self.ptrs = set(ptrs)

    def event(self, i):
        return self.events + i * self.es

    def actor(self, i):
        return self.actors + i * ACTOR_SIZE

    def entry(self, i):
        return self.entries + i * ENTRY_SIZE

    def registered(self, at, size):
        """the offsets (relative to at) of the 8-byte slots in [at, at+size) the relocation table names"""
        return [s for s in range(0, size - 7, 8) if at + s in self.ptrs]


# ---------------------------------------------------------------- the appended structures

class Blob:
    """an appended structure: its bytes, its pointer slots (relative) and what each points at, filled in at layout"""

    def __init__(self, name, size, why, align=8):
        self.name, self.why, self.align = name, why, align
        self.data = bytearray(size)
        self.refs = []          # (rel, target): target ("abs", v) | ("blob", Blob, rel) | ("str", text)
        self.reg = set()        # relative slots the new relocation table names
        self.at = None

    def ptr(self, rel, target, register=True):
        self.refs.append((rel, target))
        if register:
            self.reg.add(rel)

    def raw(self, rel, fmt, *v):
        struct.pack_into(fmt, self.data, rel, *v)


class Writer:
    def __init__(self, evfl, original, fixed):
        import evfl.common as common
        import evfl.util as util
        import evfl.container as container
        self.mods = {"common": common, "util": util, "container": container}
        self.evfl = evfl
        self.o, self.f = bytes(original), bytes(fixed)
        self.R, self.RF = Raw(self.o), Raw(self.f)
        import typed_flows as T
        self.T = T
        self.OF, self.FF = T.read(evfl, self.o).flowchart, T.read(evfl, self.f).flowchart
        self.blobs, self.sets, self.strings = [], [], {}
        self.why = []
        self.made = {}     # (a new structure's content key -> its Blob: two alike would be one structure twice)
        self._index_original()

    # ---- the game's flow, indexed

    def _read_container(self, at):
        util, container = self.mods["util"], self.mods["container"]
        import evfl.enums as E
        st = util.ReadStream(self.o)
        st.version = E.Version.V4 if self.R.es == 0x30 else E.Version.V3
        st.seek(at)
        c = container.Container()
        c.read(st)
        n = u16(self.o, at + 2)
        items = [u64(self.o, at + 16 + 8 * i) for i in range(n)]
        return c, items, u64(self.o, at + 8)

    def _index_original(self):
        R, o = self.R, self.o
        self.cont = {}     # ckey -> offset (a game container holding exactly these params)
        self.dics = {}     # frozenset(names) -> (dic offset, [names in item order])
        self.items = {}    # vkey -> item offset
        seen = set()
        spots = []
        for i in range(R.nevents):
            e = R.event(i)
            t = o[e + 8]
            if t in (0, 1, 4, 5):
                spots.append(u64(o, e + 0x10))
        for i in range(R.nactors):
            spots.append(u64(o, R.actor(i) + 0x28))
        for at in spots:
            if not at or at in seen:
                continue
            seen.add(at)
            c, items, dic = self._read_container(at)
            names = list(c.data.keys())
            self.cont.setdefault(ckey(c.data, self.mods), at)
            self.dics.setdefault(frozenset(names), (dic, names))
            for k, it in zip(names, items):
                self.items.setdefault(vkey(c.data[k], self.mods), it)
        # cases and forks arrays: how many game events point at each (an array shared is never changed in place)
        self.arr_users = {}
        for i in range(R.nevents):
            e = R.event(i)
            t = o[e + 8]
            if t in (1, 5):
                p = u64(o, e + 0x18)
            elif t == 2:
                p = u64(o, e + 0x10)
            else:
                continue
            if p:
                self.arr_users[p] = self.arr_users.get(p, 0) + 1

    # ---- strings

    def string(self, s):
        """("abs", offset) of the text s in the game's flow, else ("str", s): appended once"""
        p = pascal(s)
        at = self.o.find(p, 0, self.R.relt)
        if at >= 0:
            return ("abs", at)
        self.strings.setdefault(s, None)
        return ("str", s)

    # ---- containers

    def container(self, data, owner):
        """a target for the params `data` (None for none)"""
        if not data:
            return None
        k = ckey(data, self.mods)
        if k in self.cont:
            return ("abs", self.cont[k])
        if ("params", k) in self.made:
            return ("blob", self.made[("params", k)], 0)
        names = list(data.keys())
        dic = self.dics.get(frozenset(names))
        if dic is not None:
            names = dic[1]
        n = len(names)
        b = Blob("params.%s" % owner, 16 + 8 * n, "the params of %s (%s)" % (
            owner, "a new container, the game's name dictionary" if dic else "a new container and name dictionary"))
        b.raw(0, "<BBHI", 1, 0, n, 0)
        self.blobs.append(b)
        self.made[("params", k)] = b
        if dic is not None:
            b.ptr(8, ("abs", dic[0]))
        else:
            b.ptr(8, ("blob", self.dic_blob(names, owner), 0))
        for i, name in enumerate(names):
            b.ptr(16 + 8 * i, self.item(data[name], "%s.%s" % (owner, name)))
        return ("blob", b, 0)

    def dic_blob(self, names, owner):
        if ("dic", tuple(names)) in self.made:
            return self.made[("dic", tuple(names))]
        import evfl.dic as D
        tree = D.Tree()
        for k in names:
            tree.insert(k)
        table = tree.get_index_table()
        b = Blob("dic.%s" % owner, 8 + 16 * len(table), "the name dictionary of %s's new params" % owner)
        b.data[0:4] = b"DIC "
        b.raw(4, "<I", len(table) - 1)
        for i, e in enumerate(table):
            b.raw(8 + 16 * i, "<IHH", e.compact_bit_idx & 0xFFFFFFFF, e.idx0, e.idx1)
            b.ptr(8 + 16 * i + 8, self.string(e.name))
        self.blobs.append(b)
        self.made[("dic", tuple(names))] = b
        if [e.name for e in table[1:]] != list(names):
            raise NotAppendable(["%s: the dictionary's order is not the items'" % owner])
        return b

    def item(self, v, owner):
        k = vkey(v, self.mods)
        if k in self.items:
            return ("abs", self.items[k])
        if ("item", k) in self.made:
            return ("blob", self.made[("item", k)], 0)
        mods = self.mods
        if isinstance(v, (bool, int, float)) and not isinstance(v, list):
            b = Blob("item.%s" % owner, 20, "a param's new value")
            if isinstance(v, bool):
                b.raw(0, "<BBHIQ", 3, 0, 1, 0, 0)
                b.raw(16, "<I", 0x80000001 if v else 0)
            elif isinstance(v, int):
                b.raw(0, "<BBHIQ", 2, 0, 1, 0, 0)
                b.raw(16, "<i", v)
            else:
                b.raw(0, "<BBHIQ", 4, 0, 1, 0, 0)
                b.raw(16, "<f", v)
        elif isinstance(v, str):
            kind = 0 if isinstance(v, mods["common"].Argument) else 5
            b = Blob("item.%s" % owner, 24, "a param's new text")
            b.raw(0, "<BBHIQ", kind, 0, 1, 0, 0)
            b.ptr(16, self.string(str(v)))
        elif isinstance(v, (mods["common"].ActorIdentifier, mods["common"].CustomKey)):
            a, c = (v.name, v.sub_name) if isinstance(v, mods["common"].ActorIdentifier) else (v.name, v.key)
            b = Blob("item.%s" % owner, 32, "a param's new pair of texts")
            b.raw(0, "<BBHIQ", 12 if isinstance(v, mods["common"].ActorIdentifier) else 13, 0, 2, 0, 0)
            b.ptr(16, self.string(a))
            b.ptr(24, self.string(c))
        elif isinstance(v, list) and v:
            x = v[0]
            n = len(v)
            if isinstance(x, bool):
                kind, fmt = 8, "<i"
            elif isinstance(x, int):
                kind, fmt = 7, "<i"
            elif isinstance(x, float):
                kind, fmt = 9, "<f"
            elif isinstance(x, str):
                kind, fmt = 10, None
            else:
                raise NotAppendable(["%s: an array of %s" % (owner, type(x).__name__)])
            size = 16 + (8 * n if fmt is None else 4 * n)
            b = Blob("item.%s" % owner, size, "a param's new array")
            b.raw(0, "<BBHIQ", kind, 0, n, 0, 0)
            for i, y in enumerate(v):
                if fmt is None:
                    b.ptr(16 + 8 * i, self.string(y))
                else:
                    b.raw(16 + 4 * i, fmt, int(y) if kind == 8 else y)
        else:
            raise NotAppendable(["%s: a param value %r" % (owner, v)])
        self.blobs.append(b)
        self.made[("item", k)] = b
        return ("blob", b, 0)

    # ---- in-place changes

    def set(self, name, offset, fmt, value, why, pointer=False):
        """a change of the game's bytes: value a number, or a target (pointer)"""
        self.sets.append((name, offset, fmt, value, why, pointer))

    # ---- the whole fix

    def build(self):
        R, o, OF, FF = self.R, self.o, self.OF, self.FF
        mods = self.mods
        oev = {e.name: i for i, e in enumerate(OF.events)}
        if len(oev) != len(OF.events):
            raise NotAppendable(["the game's flow names two events alike"])
        fnames = [e.name for e in FF.events]
        if len(set(fnames)) != len(fnames):
            raise NotAppendable(["the fixed flow names two events alike"])
        if set(p.name for p in FF.entry_points) != set(p.name for p in OF.entry_points):
            raise NotAppendable(["the fix adds or removes entry points"])
        # events: the game's at their own indices, the fix's new ones after
        emap = {}
        new = [n for n in fnames if n not in oev]
        for n in fnames:
            emap[n] = oev[n] if n in oev else R.nevents + new.index(n)
        total = R.nevents + len(new)
        if total > 0xFFFE:
            raise NotAppendable(["too many events"])
        # actors: by identifier; the game's first
        oact = [(a.identifier.name, a.identifier.sub_name) for a in OF.actors]
        if len(set(oact)) != len(oact):
            raise NotAppendable(["the game's flow has an actor twice"])
        fact = [(a.identifier.name, a.identifier.sub_name) for a in FF.actors]
        if len(set(fact)) != len(fact):
            raise NotAppendable(["the fixed flow has an actor twice"])
        add_actors = [a for a in fact if a not in oact]
        amap = {a: oact.index(a) if a in oact else len(oact) + add_actors.index(a) for a in fact}
        lists = {}   # A actor index -> [actions, queries] names
        for i, a in enumerate(OF.actors):
            lists[i] = [[x.v for x in a.actions], [x.v for x in a.queries]]
        grow = {}
        for a in FF.actors:
            k = amap[(a.identifier.name, a.identifier.sub_name)]
            if k >= len(oact):
                lists[k] = [[], []]
            for q, have in enumerate(([x.v for x in a.actions], [x.v for x in a.queries])):
                for name in have:
                    if name not in lists[k][q]:
                        lists[k][q].append(name)
                        grow.setdefault(k, [False, False])[q] = True
        for a in FF.actors:   # (the fix changes no game actor's own fields)
            k = amap[(a.identifier.name, a.identifier.sub_name)]
            if k < len(oact):
                g = OF.actors[k]
                if (g.argument_name != a.argument_name or ckey(g.params and g.params.data, mods)
                        != ckey(a.params and a.params.data, mods) or g.argument_entry_point._idx != a.argument_entry_point._idx):
                    raise NotAppendable(["the fix changes the game's actor %s" % (fact,)])

        def verb(fe, q):
            d = fe.data
            ident = d.actor.v.identifier
            k = amap[(ident.name, ident.sub_name)]
            name = (d.actor_action if q == 0 else d.actor_query).v.v
            return k, lists[k][q].index(name)

        # the events array
        ev = Blob("events", total * R.es, "the events, moved to a longer array: the game's %d at their own indices "
                  "(copied), then the fix's %d new ones" % (R.nevents, len(new)))
        ev.data[:R.nevents * R.es] = o[R.events:R.events + R.nevents * R.es]
        for i in range(R.nevents):
            for s in R.registered(R.event(i), R.es):
                ev.reg.add(i * R.es + s)
        self.blobs.append(ev)
        report = {"new_events": new, "rewritten_events": [], "in_place": [], "strings": []}
        idx = lambda e: NONE16 if e is None else emap[e.name]
        ref = lambda r: None if r is None or getattr(r, "v", None) is None else r.v

        for j, fe in enumerate(FF.events):
            a = emap[fe.name]
            base = a * R.es
            d = fe.data
            kind = type(d).__name__
            if kind not in EVENT_KINDS:
                raise NotAppendable(["%s: an event of kind %s" % (fe.name, kind)])
            ge = OF.events[a] if a < R.nevents else None
            gat = R.event(a) if ge is not None else None
            # the event's fields as the fix has them
            want = bytearray(R.es)
            want[8] = EVENT_KINDS[kind]
            refs = {}
            if kind in ("ActionEvent", "SwitchEvent"):
                k, v = verb(fe, 0 if kind == "ActionEvent" else 1)
                struct.pack_into("<HH", want, 0xC, k, v)
            if kind in ("ActionEvent", "JoinEvent", "SubFlowEvent"):
                struct.pack_into("<H", want, 0xA, idx(ref(d.nxt)))
            if kind in ("SwitchEvent", "SubFlowSwitchEvent"):
                struct.pack_into("<H", want, 0xA, len(d.cases))
            if kind == "ForkEvent":
                struct.pack_into("<HH", want, 0xA, len(d.forks), idx(ref(d.join)))
            if kind == "ReturnEvent":
                struct.pack_into("<HI", want, 0xA, 0, d.value)
            same_kind = ge is not None and type(ge.data).__name__ == kind
            same_fields = same_kind and o[gat + 8:gat + 0x10] == bytes(want[8:0x10])
            # params
            if kind not in ("ForkEvent", "JoinEvent", "ReturnEvent"):
                gp = ge.data.params.data if same_kind and ge.data.params is not None else None
                fp = d.params.data if d.params is not None else None
                if same_kind and ckey(gp, mods) == ckey(fp, mods):
                    refs[0x10] = ("keep",)
                else:
                    refs[0x10] = self.container(fp, fe.name)
            # cases / forks
            if kind in ("SwitchEvent", "SubFlowSwitchEvent"):
                cases = [(int(v), idx(ref(c))) for v, c in d.cases.items()]
                refs[0x18] = self.cases(ge, gat, cases, fe.name, same_kind)
            if kind == "ForkEvent":
                forks = [idx(ref(x)) for x in d.forks]
                refs[0x10] = self.forks(ge, gat, forks, fe.name, same_kind)
            if kind in ("SubFlowEvent", "SubFlowSwitchEvent"):
                at = 0x18 if kind == "SubFlowEvent" else 0x20
                gsub = (ge.data.res_flowchart_name, ge.data.entry_point_name) if same_kind else None
                if gsub == (d.res_flowchart_name, d.entry_point_name):
                    refs[at] = refs[at + 8] = ("keep",)
                else:
                    refs[at] = self.string(d.res_flowchart_name) if d.res_flowchart_name else None
                    refs[at + 8] = self.string(d.entry_point_name)
            # name
            refs[0] = ("keep",) if ge is not None else self.string(fe.name)
            if ge is not None and all(r == ("keep",) for r in refs.values()) and same_fields:
                continue          # (the game's event as it is: copied)
            if ge is not None:
                report["rewritten_events"].append(fe.name)
            # write the slot: the fields, then each pointer (kept: the game's value and registration)
            ev.data[base + 8:base + R.es] = want[8:]
            regs = {s for s in ev.reg if base <= s < base + R.es}
            for s in regs:
                ev.reg.discard(s)
            for s in range(0, R.es - 7, 8):
                if s == 8:
                    continue
                r = refs.get(s)
                if r == ("keep",):
                    ev.data[base + s:base + s + 8] = o[gat + s:gat + s + 8]
                    if base + s in regs:
                        ev.reg.add(base + s)
                elif r is not None:
                    ev.ptr(base + s, r)
                else:
                    ev.data[base + s:base + s + 8] = bytes(8)
                    # (a null slot the fix's writer names, as it names it)
                    if self.RF.events + j * self.RF.es + s in self.RF.ptrs:
                        ev.reg.add(base + s)
        # actors
        self.actors(oact, add_actors, lists, grow, FF, amap, report)
        # entry points: their first event and subflow lists
        oents = {p.name: k for k, p in enumerate(OF.entry_points)}
        for p in FF.entry_points:
            k = oents[p.name]
            g = OF.entry_points[k]
            at = R.entry(k)
            first = idx(ref(p.main_event))
            if first != u16(o, at + 0x1C):
                self.set("entry.%s.first" % p.name, at + 0x1C, "<H", first, "the entry point's first event (a link)")
            fsub = [emap[FF.events[i].name] if i < len(FF.events) else None for i in p._sub_flow_event_indices]
            if None in fsub:
                raise NotAppendable(["entry %s: a subflow index past the events" % p.name])
            gsub = list(g._sub_flow_event_indices)
            if fsub != gsub:
                if len(fsub) == len(gsub) and gsub:
                    arr = u64(o, at)
                    for n, (x, y) in enumerate(zip(gsub, fsub)):
                        if x != y:
                            self.set("entry.%s.subflow%d" % (p.name, n), arr + 2 * n, "<H", y,
                                     "the entry point's subflow event (a link)")
                else:
                    b = Blob("subflows.%s" % p.name, 2 * len(fsub) + (-2 * len(fsub)) % 8,
                             "the entry point's subflow events, one more")
                    for n, y in enumerate(fsub):
                        b.raw(2 * n, "<H", y)
                    self.blobs.append(b)
                    self.set("entry.%s.subflows" % p.name, at, "<Q", ("blob", b, 0), "points at its new list",
                             pointer=True)
                    self.set("entry.%s.subflow_count" % p.name, at + 0x18, "<H", len(fsub), "the list's count")
            if ckey_vars(g) != ckey_vars(p):
                raise NotAppendable(["entry %s: the fix changes its variables" % p.name])
        # the flowchart: the events' array and count
        self.set("flowchart.events", R.fc + 0x30, "<Q", ("blob", ev, 0), "points at the longer events array",
                 pointer=True)
        if total != R.nevents:
            self.set("flowchart.event_count", R.fc + 0x16, "<H", total, "the events' count")
        return self.finish(report)

    def cases(self, ge, gat, cases, owner, same_fields):
        """a target for a switch's cases [(value, event index)]"""
        o = self.o
        if same_fields:
            arr = u64(o, gat + 0x18)
            g = [(u32(o, arr + 8 * k), u16(o, arr + 8 * k + 4)) for k in range(u16(o, gat + 0xA))] if arr else []
            if g == cases:
                return ("keep",)
            if arr and len(g) == len(cases) and [v for v, _ in g] == [v for v, _ in cases] \
                    and self.arr_users.get(arr) == 1:
                for k, ((_, x), (v, y)) in enumerate(zip(g, cases)):
                    if x != y:
                        self.set("cases.%s.%d" % (owner, v), arr + 8 * k + 4, "<H", y,
                                 "the switch's case %d goes elsewhere (a link)" % v)
                return ("keep",)
        if not cases:
            return None
        if ("cases", tuple(cases)) in self.made:
            return ("blob", self.made[("cases", tuple(cases))], 0)
        b = Blob("cases.%s" % owner, 8 * len(cases), "the switch's cases")
        for k, (v, y) in enumerate(cases):
            b.raw(8 * k, "<IH", v, y)
        self.blobs.append(b)
        self.made[("cases", tuple(cases))] = b
        return ("blob", b, 0)

    def forks(self, ge, gat, forks, owner, same_fields):
        o = self.o
        if same_fields:
            arr = u64(o, gat + 0x10)
            g = [u16(o, arr + 2 * k) for k in range(u16(o, gat + 0xA))]
            if g == forks:
                return ("keep",)
            if len(g) == len(forks) and self.arr_users.get(arr) == 1:
                for k, (x, y) in enumerate(zip(g, forks)):
                    if x != y:
                        self.set("forks.%s.%d" % (owner, k), arr + 2 * k, "<H", y,
                                 "the fork's branch %d goes elsewhere (a link)" % k)
                return ("keep",)
        if ("forks", tuple(forks)) in self.made:
            return ("blob", self.made[("forks", tuple(forks))], 0)
        b = Blob("forks.%s" % owner, 2 * len(forks) + (-2 * len(forks)) % 8, "the fork's branches")
        self.made[("forks", tuple(forks))] = b
        for k, y in enumerate(forks):
            b.raw(2 * k, "<H", y)
        self.blobs.append(b)
        return ("blob", b, 0)

    def actors(self, oact, add_actors, lists, grow, FF, amap, report):
        R, o = self.R, self.o
        if not add_actors and not grow:
            return
        moved = bool(add_actors)
        total = len(oact) + len(add_actors)
        if moved:
            arr = Blob("actors", total * ACTOR_SIZE, "the actors, moved to a longer array: the game's %d (copied), "
                       "then %d new" % (len(oact), len(add_actors)))
            arr.data[:len(oact) * ACTOR_SIZE] = o[R.actors:R.actors + len(oact) * ACTOR_SIZE]
            for i in range(len(oact)):
                for s in R.registered(R.actor(i), ACTOR_SIZE):
                    arr.reg.add(i * ACTOR_SIZE + s)
            self.blobs.append(arr)
            self.set("flowchart.actors", R.fc + 0x28, "<Q", ("blob", arr, 0), "points at the longer actors array",
                     pointer=True)
            self.set("flowchart.actor_count", R.fc + 0x10, "<H", total, "the actors' count")
        report["new_actors"] = ["%s%s" % (a[0], "[%s]" % a[1] if a[1] else "") for a in add_actors]
        added = [0, 0]
        for k in sorted(lists):
            if k >= len(oact):
                continue
            for q in (0, 1):
                if not (grow.get(k) or [False, False])[q]:
                    continue
                names = lists[k][q]
                n0 = u16(o, R.actor(k) + 0x30 + 2 * q)
                gl = u64(o, R.actor(k) + 0x18 + 8 * q)
                b = Blob("%s.%d.%s" % ("actions" if q == 0 else "queries", k, oact[k][0]), 8 * len(names),
                         "the actor's %s, %d more after the game's" % ("actions" if q == 0 else "queries",
                                                                       len(names) - n0))
                for i in range(n0):
                    b.ptr(8 * i, ("abs", u64(o, gl + 8 * i)))
                for i in range(n0, len(names)):
                    b.ptr(8 * i, self.string(names[i]))
                self.blobs.append(b)
                added[q] += len(names) - n0
                if moved:
                    arr.ptr(k * ACTOR_SIZE + 0x18 + 8 * q, ("blob", b, 0))
                    arr.raw(k * ACTOR_SIZE + 0x30 + 2 * q, "<H", len(names))
                else:
                    self.set("actor.%s.%s" % (oact[k][0], "actions" if q == 0 else "queries"),
                             R.actor(k) + 0x18 + 8 * q, "<Q", ("blob", b, 0), "points at its longer list", pointer=True)
                    self.set("actor.%s.%s_count" % (oact[k][0], "action" if q == 0 else "query"),
                             R.actor(k) + 0x30 + 2 * q, "<H", len(names), "the list's count")
        fa = {(a.identifier.name, a.identifier.sub_name): a for a in FF.actors}
        for j, key in enumerate(add_actors):
            a = fa[key]
            k = len(oact) + j
            at = k * ACTOR_SIZE
            arr.ptr(at, self.string(key[0]))
            arr.ptr(at + 8, self.string(key[1]))
            arr.ptr(at + 0x10, self.string(a.argument_name))
            for q in (0, 1):
                names = lists[k][q]
                if names:
                    b = Blob("%s.%d.%s" % ("actions" if q == 0 else "queries", k, key[0]), 8 * len(names),
                             "the new actor's %s" % ("actions" if q == 0 else "queries"))
                    for i, nm in enumerate(names):
                        b.ptr(8 * i, self.string(nm))
                    self.blobs.append(b)
                    arr.ptr(at + 0x18 + 8 * q, ("blob", b, 0))
                    added[q] += len(names)
                else:
                    arr.reg.add(at + 0x18 + 8 * q)
            c = self.container(a.params.data if a.params is not None else None, "actor " + key[0])
            if c is not None:
                arr.ptr(at + 0x28, c)
            arr.raw(at + 0x30, "<HHHH", len(lists[k][0]), len(lists[k][1]), a.argument_entry_point._idx,
                    a.concurrent_clips)
        for q, off in ((0, 0x12), (1, 0x14)):
            if added[q]:
                self.set("flowchart.%s_count" % ("action" if q == 0 else "query"), R.fc + off, "<H",
                         u16(o, R.fc + off) + added[q], "the flowchart's %s total" % ("action" if q == 0 else "query"))

    # ---- a flowchart of its own on another flow's bytes (Epona's own event)

    def build_whole(self):
        """the fix's flowchart written whole after the game's flow (`original`, the flow the alias copies), every text,
        params container, dictionary and value pointing at the game's own where it holds the same: the flowchart's
        name, actors, events and entry points (and the file's name and flowchart dictionary) changed in place to the
        new ones; the game's own structures stay, unused"""
        R, o, FF = self.R, self.o, self.FF
        fnames = [e.name for e in FF.events]
        if len(set(fnames)) != len(fnames):
            raise NotAppendable(["the fixed flow names two events alike"])
        for p in FF.entry_points:
            if p.variable_defs or p._sub_flow_event_indices:
                raise NotAppendable(["entry %s: variables or subflows (not written here)" % p.name])
        emap = {n: i for i, n in enumerate(fnames)}
        fact = [(a.identifier.name, a.identifier.sub_name) for a in FF.actors]
        if len(set(fact)) != len(fact):
            raise NotAppendable(["the fixed flow has an actor twice"])
        amap = {a: i for i, a in enumerate(fact)}
        lists = {i: [[x.v for x in a.actions], [x.v for x in a.queries]] for i, a in enumerate(FF.actors)}
        report = {"new_events": fnames, "rewritten_events": [], "in_place": [], "strings": [], "whole": True}
        idx = lambda e: NONE16 if e is None else emap[e.name]
        ref = lambda r: None if r is None or getattr(r, "v", None) is None else r.v
        # actors, all new (the game's own left as they are, unused)
        arr = Blob("actors", len(fact) * ACTOR_SIZE, "the flowchart's actors, %d, all new" % len(fact))
        self.blobs.append(arr)
        for k, a in enumerate(FF.actors):
            at = k * ACTOR_SIZE
            arr.ptr(at, self.string(fact[k][0]))
            arr.ptr(at + 8, self.string(fact[k][1]))
            arr.ptr(at + 0x10, self.string(a.argument_name))
            for q in (0, 1):
                names = lists[k][q]
                if names:
                    b = Blob("%s.%d.%s" % ("actions" if q == 0 else "queries", k, fact[k][0]), 8 * len(names),
                             "the actor's %s" % ("actions" if q == 0 else "queries"))
                    for i, nm in enumerate(names):
                        b.ptr(8 * i, self.string(nm))
                    self.blobs.append(b)
                    arr.ptr(at + 0x18 + 8 * q, ("blob", b, 0))
                else:
                    arr.reg.add(at + 0x18 + 8 * q)
            c = self.container(a.params.data if a.params is not None else None, "actor " + fact[k][0])
            if c is not None:
                arr.ptr(at + 0x28, c)
            else:
                arr.reg.add(at + 0x28)
            arr.raw(at + 0x30, "<HHHH", len(lists[k][0]), len(lists[k][1]), a.argument_entry_point._idx,
                    a.concurrent_clips)
        # events, all new
        ev = Blob("events", len(fnames) * R.es, "the flowchart's events, %d, all new" % len(fnames))
        self.blobs.append(ev)
        for j, fe in enumerate(FF.events):
            base = j * R.es
            d = fe.data
            kind = type(d).__name__
            if kind not in EVENT_KINDS:
                raise NotAppendable(["%s: an event of kind %s" % (fe.name, kind)])
            ev.data[base + 8] = EVENT_KINDS[kind]
            refs = {0: self.string(fe.name)}
            if kind in ("ActionEvent", "SwitchEvent"):
                ident = d.actor.v.identifier
                k = amap[(ident.name, ident.sub_name)]
                name = (d.actor_action if kind == "ActionEvent" else d.actor_query).v.v
                struct.pack_into("<HH", ev.data, base + 0xC, k, lists[k][0 if kind == "ActionEvent" else 1].index(name))
            if kind in ("ActionEvent", "JoinEvent", "SubFlowEvent"):
                struct.pack_into("<H", ev.data, base + 0xA, idx(ref(d.nxt)))
            if kind in ("SwitchEvent", "SubFlowSwitchEvent"):
                struct.pack_into("<H", ev.data, base + 0xA, len(d.cases))
                refs[0x18] = self.cases(None, None, [(int(v), idx(ref(c))) for v, c in d.cases.items()], fe.name, False)
            if kind == "ForkEvent":
                struct.pack_into("<HH", ev.data, base + 0xA, len(d.forks), idx(ref(d.join)))
                refs[0x10] = self.forks(None, None, [idx(ref(x)) for x in d.forks], fe.name, False)
            if kind == "ReturnEvent":
                struct.pack_into("<HI", ev.data, base + 0xA, 0, d.value)
            if kind not in ("ForkEvent", "JoinEvent", "ReturnEvent"):
                refs[0x10] = self.container(d.params.data if d.params is not None else None, fe.name)
            if kind in ("SubFlowEvent", "SubFlowSwitchEvent"):
                at = 0x18 if kind == "SubFlowEvent" else 0x20
                refs[at] = self.string(d.res_flowchart_name) if d.res_flowchart_name else None
                refs[at + 8] = self.string(d.entry_point_name)
            for s in range(0, R.es - 7, 8):
                if s == 8:
                    continue
                r = refs.get(s)
                if r is not None:
                    ev.ptr(base + s, r)
                elif self.RF.events + j * self.RF.es + s in self.RF.ptrs:
                    ev.reg.add(base + s)    # (a null slot the fix's writer names, as it names it)
        # entry points (no subflows, no variables: as the library writes one) and their dictionary
        ents = Blob("entries", ENTRY_SIZE * len(FF.entry_points), "the flowchart's entry points, all new")
        self.blobs.append(ents)
        for k, p in enumerate(FF.entry_points):
            ents.reg.add(ENTRY_SIZE * k + 0x10)
            ents.raw(ENTRY_SIZE * k + 0x1C, "<H", idx(ref(p.main_event)))
        edic = self.dic_blob([p.name for p in FF.entry_points], "entry points")
        # the flowchart's fields and the file's, in place
        fc = R.fc
        self.set("flowchart.name", fc + 0x20, "<Q", self.string(FF.name), "the flowchart's name", pointer=True)
        self.set("flowchart.actors", fc + 0x28, "<Q", ("blob", arr, 0), "points at the new actors", pointer=True)
        self.set("flowchart.events", fc + 0x30, "<Q", ("blob", ev, 0), "points at the new events", pointer=True)
        self.set("flowchart.entry_dic", fc + 0x38, "<Q", ("blob", edic, 0), "points at the new entry points' names",
                 pointer=True)
        self.set("flowchart.entries", fc + 0x40, "<Q", ("blob", ents, 0), "points at the new entry points", pointer=True)
        counts = (len(fact), sum(len(v[0]) for v in lists.values()), sum(len(v[1]) for v in lists.values()),
                  len(fnames), len(FF.entry_points))
        for n, (name, v) in enumerate(zip(("actor", "action", "query", "event", "entry"), counts)):
            if v != u16(o, fc + 0x10 + 2 * n):
                self.set("flowchart.%s_count" % name, fc + 0x10 + 2 * n, "<H", v, "the flowchart's %s count" % name)
        if u16(o, 0x20) != 1:
            raise NotAppendable(["the game's flow has %d flowcharts, not one" % u16(o, 0x20)])
        self.set("header.flowchart_dic", 0x30, "<Q", ("blob", self.dic_blob([FF.name], "flowcharts"), 0),
                 "points at the new flowchart's name", pointer=True)
        name = self.fixed_file_name()
        self.string(name)   # (its text in the game's flow, else appended with the others)
        self.set("header.name", 0x10, "<I", ("chars", name), "the file's name (its text, as the header names it)")
        return self.finish(report)

    def fixed_file_name(self):
        """the fixed flow's file name, as its header names it"""
        at = u32(self.f, 0x10)
        return self.f[at:self.f.index(b"\0", at)].decode()

    # ---- layout

    def finish(self, report):
        # the new texts, each once, last (2-aligned, as pascal strings)
        # (one structure, each text 2-aligned in it as the library writes the pool, padded to 8: the table follows)
        spos, pool = {}, bytearray()
        for s in self.strings:
            pool += b"\0" * (len(pool) % 2)
            spos[s] = len(pool)
            pool += pascal(s)
        pool += b"\0" * ((-len(pool)) % 8)
        report["strings"] = list(self.strings)
        blobs = list(self.blobs)
        if pool:
            sb = Blob("strings", len(pool), "the texts the game's flow does not have: " + ", ".join(self.strings))
            sb.data[:] = pool
            blobs.append(sb)
        fa = SP.FlowAppend(self.o)
        at = fa.next_offset(8)
        for b in blobs:
            at = at + (-at) % b.align
            b.at = at
            at += len(b.data)

        def resolve(t):
            if t is None:
                return 0
            if t[0] == "abs":
                return t[1]
            if t[0] == "blob":
                return t[1].at + t[2]
            if t[0] == "str":
                return sb.at + spos[t[1]]
            if t[0] == "chars":   # (a text's characters, past its length: as the header names the file)
                s = self.string(t[1])
                return (s[1] if s[0] == "abs" else sb.at + spos[t[1]]) + 2
            raise ValueError(t)

        for b in blobs:
            for rel, t in b.refs:
                struct.pack_into("<Q", b.data, rel, resolve(t))
        for b in blobs:
            got = fa.append(b.name, bytes(b.data), b.why, pointers=sorted(b.reg), align=b.align)
            assert got == b.at, (b.name, got, b.at)
        for name, off, fmt, value, why, pointer in self.sets:
            v = resolve(value) if isinstance(value, tuple) else value
            data = struct.pack(fmt, v)
            if pointer and off in fa.ptrs:
                fa.set_pointer(name, off, v, why)
            else:
                fa.set(name, off, data, why)
                if pointer:
                    fa.new_ptrs.append(off)
            report["in_place"].append(name)
        result, changed, appended = fa.finish()
        return result, changed, appended, report


def ckey_vars(p):
    return sorted((k, v.type, repr(getattr(v, "value", None))) for k, v in p.variable_defs.items())


def build(evfl, original, fixed):
    """(result, changed, appended, report): the fix `fixed` written append-only on the game's flow `original`, read
    back and checked to be exactly the fix (`same`); NotAppendable when it cannot be"""
    w = Writer(evfl, original, fixed)
    result, changed, appended, report = w.build()
    bad = same(evfl, result, fixed)
    if bad:
        raise NotAppendable(["the result does not read back as the fix: " + b for b in bad[:8]])
    return result, changed, appended, report


def build_whole(evfl, base, fixed):
    """(result, changed, appended, report): a flow of the fix's own (`fixed`, a flowchart that shares nothing with
    `base` but texts and values) written append-only on another game flow (`base`: the file an alias serves at the
    fix's path), read back and checked to be exactly the fix (`same`, and the file's name); NotAppendable when it
    cannot be"""
    w = Writer(evfl, base, fixed)
    result, changed, appended, report = w.build_whole()
    bad = same(evfl, result, fixed)
    if Writer.fixed_file_name(SimpleFlow(result)) != w.fixed_file_name():
        bad.append("the file's name")
    if bad:
        raise NotAppendable(["the result does not read back as the fix: " + b for b in bad[:8]])
    return result, changed, appended, report


class SimpleFlow:
    def __init__(self, b):
        self.f = b


# ---------------------------------------------------------------- the check

def canon(evfl, raw):
    """a flow as plain data that keeps every value's type: events by name, entry points, actors"""
    import evfl.common as common
    import evfl.util as util
    import typed_flows as T
    mods = {"common": common, "util": util}
    fc = T.read(evfl, raw).flowchart
    nm = lambda r: None if r is None or getattr(r, "v", None) is None else r.v.name
    ev = {}
    for e in fc.events:
        d = e.data
        row = {"t": type(d).__name__}
        if hasattr(d, "actor"):
            a = d.actor.v
            row["actor"] = (a.identifier.name, a.identifier.sub_name)
        if hasattr(d, "actor_action"):
            row["do"] = d.actor_action.v.v
        if hasattr(d, "actor_query"):
            row["do"] = d.actor_query.v.v
        if hasattr(d, "params"):
            row["params"] = sorted((k, vkey(v, mods)) for k, v in (d.params.data if d.params else {}).items())
        if hasattr(d, "nxt"):
            row["next"] = nm(d.nxt)
        if hasattr(d, "cases"):
            row["cases"] = sorted((int(k), nm(v)) for k, v in d.cases.items())
        if hasattr(d, "forks"):
            row["forks"] = [nm(x) for x in d.forks]
        if hasattr(d, "join"):
            row["join"] = nm(d.join)
        if hasattr(d, "res_flowchart_name"):
            row["sub"] = (d.res_flowchart_name, d.entry_point_name)
        if hasattr(d, "value"):
            row["value"] = d.value
        ev[e.name] = row
    names = [e.name for e in fc.events]
    ents = {p.name: {"first": nm(p.main_event),
                     "subflows": [names[i] if i < len(names) else ("past", i) for i in p._sub_flow_event_indices],
                     "vars": ckey_vars(p)} for p in fc.entry_points}
    acts = {}
    for a in fc.actors:
        acts[(a.identifier.name, a.identifier.sub_name)] = {
            "argument": a.argument_name, "entry": a.argument_entry_point._idx, "clips": a.concurrent_clips,
            "params": sorted((k, vkey(v, mods)) for k, v in (a.params.data if a.params else {}).items()),
            "actions": sorted(x.v for x in a.actions), "queries": sorted(x.v for x in a.queries)}
    return {"name": fc.name, "events": ev, "entries": ents, "actors": acts}


def same(evfl, a, b):
    """[] when the flows a and b (bytes) are the same flow but for the events' order and the structures' places;
    else what differs. An actor's actions and queries are compared as sets (the result's lists keep the game's
    order and add after it)."""
    A, B = canon(evfl, a), canon(evfl, b)
    out = []
    if A["name"] != B["name"]:
        out.append("the flowchart's name")
    for k in sorted(set(A["events"]) | set(B["events"])):
        if A["events"].get(k) != B["events"].get(k):
            out.append("event %s: %r / %r" % (k, A["events"].get(k), B["events"].get(k)))
    for k in sorted(set(A["entries"]) | set(B["entries"])):
        if A["entries"].get(k) != B["entries"].get(k):
            out.append("entry %s: %r / %r" % (k, A["entries"].get(k), B["entries"].get(k)))
    for k in sorted(set(A["actors"]) | set(B["actors"])):
        if A["actors"].get(k) != B["actors"].get(k):
            out.append("actor %s" % (k,))
    return out


def unchanged_outside(original, result, changed):
    """[] when every byte of the game's flow is as it was but inside the ledger's changed fields, and each changed
    field is one of the kinds IN_PLACE names (links, pointers, counts, the header's table and size); else why not"""
    o, r = bytes(original), bytes(result)
    out = []
    spans = [(c["offset"], c["offset"] + c["size"]) for c in changed]
    for c in changed:
        if not c["name"].startswith(IN_PLACE):
            out.append("a changed field of another kind: %s" % c["name"])
    diff = [i for i in range(len(o)) if o[i] != r[i] and not any(s <= i < e for s, e in spans)]
    if diff:
        out.append("%d bytes of the game's flow changed outside the named fields (first %d)" % (len(diff), diff[0]))
    return out
