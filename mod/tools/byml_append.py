"""A BYML file's fix written append-only: the game's file kept byte for byte, only slots (an array's or a
dictionary's value, the header's root) changed in place, and the fix's new containers added after the game's bytes.
The result reads back as the fix's file, value for value, so the strict writer (strict_patch.py, through
strict_wire.py) stores only our bytes: every string, key and unchanged entry is the game's, taken from the player's
own file.

Where the fix's file has:
- a container equal to the game's at the same place: the game's is kept (its slot unchanged);
- an array of the same values in another order, the array used once: its types and slots permuted in place (Malon's
  schedule: one condition moved to the end, every condition's dictionary still the game's);
- a container of the same keys (or length) and types, used once: changed where it differs, its slots in place;
- anything else: a new container after the game's bytes, its unchanged entries copied from the game's (key index,
  type and value as the game wrote them), its slot pointed at it.
Refused (`NotAppendable`): a key or string the game's tables do not hold (adding one would rewrite the tables), a
hash map or binary value to write, or a result that does not read back as the fix.

    build(original, fixed) -> (result, report)      # result: the game's bytes, slots changed, containers appended
    same(a, b) -> bool                              # the two files read back as the same values (types, bits)
    READY                                           # the files whose fix is written so (each proven one by one)

Only bytes are taken and returned: the caller reads the files.
"""
import struct

# the files proven one by one (decoded equal to today's result, 4.2's own reader too; strict, 0 game runs)
READY = ("RSDB/PouchActorInfo.Product.111.rstbl.byml.zs",   # chu_limit: the Bombchus' row, a new dictionary
         "Component/AIScheduleParam/Npc_Hylia_Malon_Child.game__component__AIScheduleParam.bgyml")   # malon_egg: permuted

ARRAY, DICT, TABLE, STRING = 0xC0, 0xC1, 0xC2, 0xA0
SCALAR = (0xD0, 0xD1, 0xD2, 0xD3, 0xFF)   # bool, int, float, uint, null: the value in the slot
WIDE = (0xD4, 0xD5, 0xD6)                 # int64, uint64, double: the slot points at 8 bytes
CONTAINER = (ARRAY, DICT)


class NotAppendable(ValueError):
    def __init__(self, reasons):
        self.reasons = list(reasons)
        super().__init__("; ".join(self.reasons))


def _u32(d, at):
    return struct.unpack_from("<I", d, at)[0]


def _u24(d, at):
    return int.from_bytes(d[at:at + 3], "little")


class Doc:
    """a little-endian BYML read with its offsets: canon(kind, slot) is the value at a slot, every type kept"""

    def __init__(self, data):
        d = bytes(data)
        if d[:2] != b"YB" or len(d) < 16:
            raise NotAppendable(["not a little-endian BYML"])
        self.d = d
        self.version = struct.unpack_from("<H", d, 2)[0]
        if not 2 <= self.version <= 7:
            raise NotAppendable(["BYML version %d" % self.version])
        self.key_at, self.str_at, self.root = struct.unpack_from("<III", d, 4)
        self.keys = self._table(self.key_at)
        self.strs = self._table(self.str_at)
        self.key_index = {k: i for i, k in enumerate(self.keys)}
        self.str_index = {s: i for i, s in enumerate(self.strs)}
        self._memo = {}
        self.refs = {}       # container offset -> how many slots (and the header) point at it
        self.wide = {}       # an 8-byte value's bytes -> where the game keeps one
        self.containers = {}  # a container's canon -> its first offset
        self._counting = True
        if self.root:
            self.refs[self.root] = 1
            self.root_canon = self.node(self.root)
        else:
            self.root_canon = None
        self._counting = False

    def _table(self, at):
        if not at:
            return []
        d = self.d
        if d[at] != TABLE:
            raise NotAppendable(["a string table of type %#x" % d[at]])
        n = _u24(d, at + 1)
        out = []
        for i in range(n):
            s = at + _u32(d, at + 4 + 4 * i)
            out.append(d[s:d.index(b"\0", s)])
        return out

    def slots(self, at):
        """[(key or None, type, slot offset)] of the container at `at`"""
        d = self.d
        kind, n = d[at], _u24(d, at + 1)
        if kind == DICT:
            return [(self.keys[_u24(d, at + 4 + 8 * k)], d[at + 4 + 8 * k + 3], at + 4 + 8 * k + 4) for k in range(n)]
        if kind == ARRAY:
            vals = at + 4 + ((n + 3) & ~3)
            return [(None, d[at + 4 + k], vals + 4 * k) for k in range(n)]
        raise NotAppendable(["a BYML container of type %#x (only arrays and dictionaries are read here)" % kind])

    def value(self, kind, slot):
        d = self.d
        raw = d[slot:slot + 4]
        if kind == STRING:
            return ("s", self.strs[_u32(d, slot)])
        if kind in SCALAR:
            return (kind, raw)
        if kind in WIDE:
            at = _u32(d, slot)
            self.wide.setdefault(d[at:at + 8], at)
            return (kind, d[at:at + 8])
        if kind in CONTAINER:
            at = _u32(d, slot)
            if self._counting:
                self.refs[at] = self.refs.get(at, 0) + 1
            return self.node(at)
        raise NotAppendable(["a BYML value of type %#x" % kind])

    def node(self, at):
        if at in self._memo:
            return self._memo[at]
        kind = self.d[at]
        parts = tuple((k, self.value(t, s)) if kind == DICT else self.value(t, s) for k, t, s in self.slots(at))
        canon = ("d" if kind == DICT else "a", parts)
        self._memo[at] = canon
        self.containers.setdefault(canon, at)
        return canon


def same(a, b):
    """whether two BYML files read back as the same values (every type and float bit kept; tables and layout aside)"""
    x, y = Doc(a), Doc(b)
    return x.version == y.version and x.root_canon == y.root_canon


def _type_of(canon):
    k = canon[0]
    return {"s": STRING, "a": ARRAY, "d": DICT}.get(k, k)


def build(original, fixed):
    """(result, report): the fix (`fixed`, the whole file as the fix writes it) written append-only on the game's
    file (`original`). NotAppendable when it cannot be."""
    o, f = Doc(original), Doc(fixed)
    if o.version != f.version:
        raise NotAppendable(["the fix's file is BYML version %d, the game's %d" % (f.version, o.version)])
    out = bytearray(o.d)
    report = {"in_place": [], "permuted": [], "appended": []}
    why = []

    def align():
        while len(out) % 4:
            out.append(0)

    def put_slot(slot, raw, what):
        if bytes(out[slot:slot + 4]) != raw:
            out[slot:slot + 4] = raw
            report["in_place"].append({"slot": slot, "what": what})

    def raw_of(canon, here):
        """the 4 slot bytes for a value (`here`: the game's container at that place, or None)"""
        t = _type_of(canon)
        if t == STRING:
            if canon[1] not in o.str_index:
                why.append("the string %r is not in the game's string table" % canon[1][:40])
                return bytes(4)
            return struct.pack("<I", o.str_index[canon[1]])
        if t in SCALAR:
            return canon[1]
        if t in WIDE:
            at = o.wide.get(canon[1])
            if at is None:
                align()
                at = len(out)
                out.extend(canon[1])
                report["appended"].append({"at": at, "what": "an 8-byte value"})
            return struct.pack("<I", at)
        return struct.pack("<I", place(canon, here))

    def place(canon, at):
        """an offset in `out` of a container that reads as `canon`; `at`: the game's container at that place"""
        if at is not None and o.node(at) == canon:
            return at
        if canon in o.containers:
            return o.containers[canon]
        mine = at is not None and o.refs.get(at, 0) == 1 and o.d[at] == _type_of(canon)
        if mine:
            old = o.node(at)
            slots = o.slots(at)
            if canon[0] == "a" and len(old[1]) == len(canon[1]) and sorted(map(repr, old[1])) == sorted(map(repr, canon[1])):
                # (the same values in another order: the types and slots permuted in place)
                free = list(range(len(old[1])))
                order = []
                for c in canon[1]:
                    k = next(k for k in free if old[1][k] == c)
                    free.remove(k)
                    order.append(k)
                n = len(slots)
                types = bytes(o.d[at + 4 + k] for k in order)
                vals = [o.d[slots[k][2]:slots[k][2] + 4] for k in order]
                if bytes(out[at + 4:at + 4 + n]) != types:
                    out[at + 4:at + 4 + n] = types
                for (_, _, slot), raw in zip(slots, vals):
                    put_slot(slot, raw, "an array's value moved")
                report["permuted"].append({"at": at, "order": order})
                return at
            same_shape = (len(slots) == len(canon[1]) and
                          all((canon[0] == "a" or k == c[0]) and t == _type_of(c[1] if canon[0] == "d" else c)
                              for (k, t, _), c in zip(slots, canon[1])))
            if same_shape:
                for (k, t, slot), c, was in zip(slots, canon[1], old[1]):
                    new, prev = (c[1], was[1]) if canon[0] == "d" else (c, was)
                    if new == prev:
                        continue
                    here = _u32(o.d, slot) if t in CONTAINER else None
                    put_slot(slot, raw_of(new, here), "a value changed")
                return at
        # (a new container after the game's bytes: its unchanged entries as the game wrote them)
        game = dict((k, (t, s)) for k, t, s in o.slots(at)) if at is not None and o.d[at] == DICT else {}
        entries = []
        for item in canon[1]:
            key, c = item if canon[0] == "d" else (None, item)
            t = _type_of(c)
            if key is not None and key not in o.key_index:
                why.append("the key %r is not in the game's key table" % key[:40])
                continue
            g = game.get(key) if key is not None else None
            if g and g[0] == t and o.value(*g) == c:
                entries.append((key, t, bytes(o.d[g[1]:g[1] + 4])))
            else:   # (under a new container the game's are never changed in place: they may be used elsewhere)
                entries.append((key, t, raw_of(c, None)))
        align()
        new = len(out)
        n = len(entries)
        out.extend(bytes((ARRAY if canon[0] == "a" else DICT,)) + n.to_bytes(3, "little"))
        if canon[0] == "d":
            for key, t, raw in entries:
                out.extend(o.key_index[key].to_bytes(3, "little") + bytes((t,)) + raw)
        else:
            out.extend(bytes(t for _, t, _ in entries))
            while len(out) % 4:
                out.append(0)
            for _, _, raw in entries:
                out.extend(raw)
        report["appended"].append({"at": new, "what": "a dictionary" if canon[0] == "d" else "an array",
                                   "entries": n})
        return new

    if f.root_canon is None or o.root_canon is None:
        raise NotAppendable(["a document without a root"])
    root = place(f.root_canon, o.root)
    if root != o.root:
        put_slot(12, struct.pack("<I", root), "the header's root")
    if why:
        raise NotAppendable(why)
    result = bytes(out)
    if Doc(result).root_canon != f.root_canon:
        raise NotAppendable(["the result does not read back as the fix's file"])
    if result[:len(o.d)] == o.d and len(result) == len(o.d):
        raise NotAppendable(["the fix changes nothing"])
    return result, report
