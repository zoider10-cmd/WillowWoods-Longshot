"""A pack's (SARC's) fix written on the game's own bytes, members added by moving the game's bytes, never storing them
(owner 12-20, moved ranges): the strict writer (strict_patch.py, through strict_wire.py) then stores only our bytes, and the release scan
checks each move as a named moved range (scan_shipped.py's ledger "moved": "copy the player's own bytes X..Y to Z").

A member added to a pack needs a node in the file table, which is kept in hash order, and a name: everything after the
new node moves. The fix's pack (rando_seed.sarc_write) lays every member out anew; this lays out the same members as
the game's pack plus the new ones:
- the game's nodes keep their order, each new node goes in at its hash's place; the nodes after it, the name table's
  head and the game's names move down by 16 bytes a new node (one moved range a stretch);
- the new names follow the game's names (each NUL-ended, 4-aligned); then zeros to the data;
- the game's member data moves as one block by `shift` (a multiple of every game member's alignment, so each keeps
  it), the members' offsets inside the data unchanged; a member the fix changes in place (same size) is a changed
  field inside the moved block, naming the game's bytes it replaces (`from`);
- each new member goes after the game's data, aligned as the game's are (an appended structure: its bytes are the
  fix's; where they are the game's, as a copy of a game member, the writer copies them from the player's file).
The header's size and data offset, the node count, the new nodes and names are changed fields.

Refused (`NotAppendable`): not a little-endian SARC, a member the fix removes, renames or resizes, or a result whose
members (name for name, byte for byte) are not the fix's.

    build(original, fixed) -> (result, changed, appended, moved, report)
    members(data) -> {name: bytes}
    READY                                           # the packs whose fix is written so (each proven one by one)

Only bytes are taken and returned: the caller reads the files.
"""
import struct

# the packs proven one by one (every member equal to the fix's; strict, 0 game runs; owner 12-20, moved ranges)
READY = ("Pack/Actor/Enemy_Skulltula_Gold.pack.zs",)   # skulltulas_day + night: the stock AI added as the night's

GAP = 8   # equal bytes between two changed runs that still make one field (as strict_wire's)


class NotAppendable(ValueError):
    def __init__(self, reasons):
        self.reasons = list(reasons) if isinstance(reasons, (list, tuple)) else [reasons]
        super().__init__("; ".join(self.reasons))


def _u16(d, at):
    return struct.unpack_from("<H", d, at)[0]


def _u32(d, at):
    return struct.unpack_from("<I", d, at)[0]


def _table(d):
    """(nodes [(hash, attr, start, end)], key, data offset, the name table's start, its end) of a SARC"""
    if len(d) < 0x20 or d[:4] != b"SARC" or _u16(d, 6) != 0xFEFF or _u16(d, 4) != 0x14 or d[0x14:0x18] != b"SFAT":
        raise NotAppendable("not a little-endian SARC")
    n, key, data = _u16(d, 0x1A), _u32(d, 0x1C), _u32(d, 0x0C)
    nodes = [struct.unpack_from("<IIII", d, 0x20 + 16 * i) for i in range(n)]
    sfnt = 0x20 + 16 * n
    if d[sfnt:sfnt + 4] != b"SFNT":
        raise NotAppendable("a SARC without its name table where its nodes end")
    end = sfnt + 8
    for _, attr, _, _ in nodes:
        if attr >> 24:
            at = sfnt + 8 + (attr & 0xFFFFFF) * 4
            z = d.index(b"\0", at)
            end = max(end, z + 1 + (-(z + 1 - sfnt - 8)) % 4)
    if end > data:
        raise NotAppendable("a SARC whose names run into its data")
    return nodes, key, data, sfnt, end


def members(d):
    """{name: bytes} of a SARC (every node named)"""
    nodes, _, data, sfnt, _ = _table(d)
    out = {}
    for _, attr, s, e in nodes:
        at = sfnt + 8 + (attr & 0xFFFFFF) * 4
        out[d[at:d.index(b"\0", at)].decode("utf-8")] = bytes(d[data + s:data + e])
    return out


def _hash(name, key):
    h = 0
    for c in name:
        h = (h * key + c) & 0xFFFFFFFF
    return h


def _align_of(nodes, data):
    """the largest power of two (to 4096) every member's place in the file is a multiple of"""
    a = 4096
    for _, _, s, _ in nodes:
        while (data + s) % a:
            a //= 2
    return max(a, 1)


def _runs(a, b, lo, hi, a_lo):
    """[(start, end)] of b[lo:hi]'s bytes that differ from a's from a_lo on, runs fewer than GAP equal bytes apart
    joined"""
    out = []
    for i in range(lo, hi):
        if a[a_lo + i - lo] != b[i]:
            if out and i - out[-1][1] < GAP:
                out[-1][1] = i + 1
            else:
                out.append([i, i + 1])
    return [tuple(x) for x in out]


def build(original, fixed):
    o, f = bytes(original), bytes(fixed)
    nodes, key, data, sfnt, names_end = _table(o)
    mo, mf = members(o), members(f)
    gone = sorted(set(mo) - set(mf))
    resized = sorted(k for k in mo if k in mf and len(mf[k]) != len(mo[k]))
    if gone or resized:
        raise NotAppendable("the fix removes or renames %s and resizes %s: not an addition" % (gone, resized))
    new = sorted((k for k in mf if k not in mo), key=lambda k: _hash(k.encode("utf-8"), key))
    if not new:
        raise NotAppendable("the fix adds no member")
    names = {}
    if len({_hash(k.encode("utf-8"), key) for k in list(mo) + new}) != len(mo) + len(new):
        raise NotAppendable("two members with the same hash")
    # the new names after the game's, each 4-aligned
    tail = bytearray()
    for k in new:
        names[k] = names_end - (sfnt + 8) + len(tail)
        tail += k.encode("utf-8") + b"\0"
        tail += b"\0" * (-len(tail) % 4)
    grow = 16 * len(new) + len(tail)
    align = max(8, _align_of(nodes, data))
    shift = grow + (-grow) % align
    olen = len(o)
    # the nodes, the new ones at their hash's place; the data's end, then each new member
    hashes = [h for h, _, _, _ in nodes]
    ins = []   # (index among the game's nodes it goes before, node)
    end_rel = olen - data
    blobs = []
    for k in new:
        end_rel += (-(data + shift + end_rel)) % align
        h = _hash(k.encode("utf-8"), key)
        ins.append((sum(1 for x in hashes if x < h), (h, 0x01000000 | (names[k] // 4), end_rel, end_rel + len(mf[k]))))
        blobs.append((end_rel, mf[k]))
        end_rel += len(mf[k])
    ins.sort(key=lambda x: (x[0], x[1][0]))
    r = bytearray(o[:0x20])
    struct.pack_into("<H", r, 0x1A, len(nodes) + len(new))
    moved = []
    j = 0
    for i in range(len(nodes) + 1):
        while j < len(ins) and ins[j][0] == i:
            r += struct.pack("<IIII", *ins[j][1])
            j += 1
        if i < len(nodes):
            r += o[0x20 + 16 * i:0x20 + 16 * (i + 1)]
    r += o[sfnt:names_end] + tail
    r += b"\0" * (data + shift - len(r))
    r += o[data:]
    for rel, b in blobs:
        r += b"\0" * (data + shift + rel - len(r))
        r += b
    struct.pack_into("<I", r, 0x08, len(r))
    struct.pack_into("<I", r, 0x0C, data + shift)
    for k in mo:   # (a member the fix changes in place: its bytes in the moved data)
        if mf[k] != mo[k]:
            node = next(x for x in nodes if _hash(k.encode("utf-8"), key) == x[0])
            r[data + shift + node[2]:data + shift + node[3]] = mf[k]
    r = bytes(r)
    if members(r) != mf:
        raise NotAppendable("the pack made does not hold the fix's members")
    # the moved ranges: each stretch of game nodes moved by the same count of new nodes before it, the name table's
    # head and the game's names (with the last stretch when it moves as far), the data
    before = [sum(1 for q, _ in ins if q <= i) for i in range(len(nodes))]
    i = 0
    while i < len(nodes):
        j = i
        while j < len(nodes) and before[j] == before[i]:
            j += 1
        if before[i]:
            moved.append([0x20 + 16 * i, 16 * (j - i), 16 * before[i]])
        i = j
    if moved and moved[-1][2] == 16 * len(new) and moved[-1][0] + moved[-1][1] == sfnt:
        moved[-1][1] += names_end - sfnt
    else:
        moved.append([sfnt, names_end - sfnt, 16 * len(new)])
    moved.append((data, olen - data, shift))
    changed, mv = [], []
    covered = []
    for frm, n, by in moved:   # (each split where the fix changed the game's bytes in it: a field naming them)
        at = frm + by
        runs = _runs(o, r, at, at + n, frm)
        cur = at
        for s, e in runs:
            if s > cur:
                mv.append({"name": "moved@0x%x" % cur, "offset": cur, "size": s - cur, "from": frm + cur - at,
                           "why": "the game's bytes from 0x%x, moved by %d" % (frm + cur - at, by)})
            changed.append({"name": "field@0x%x" % s, "offset": s, "size": e - s, "from": frm + s - at,
                            "why": "a member the fix changes in place, in the moved data"})
            cur = e
        if at + n > cur:
            mv.append({"name": "moved@0x%x" % cur, "offset": cur, "size": at + n - cur, "from": frm + cur - at,
                       "why": "the game's bytes from 0x%x, moved by %d" % (frm + cur - at, by)})
        covered.append((at, at + n))
    covered.sort()
    # the rest of the game's length: changed in place (header, node count, new nodes and names, zeros)
    pos = 0
    for s, e in covered + [(olen, olen)]:
        hi = min(s, olen)
        if hi > pos:
            for a, b in _runs(o, r, pos, hi, pos):
                changed.append({"name": "field@0x%x" % a, "offset": a, "size": b - a,
                                "why": "the pack's header, node count, a new node or name, or zeros"})
        pos = max(pos, e)
    # past the game's length and the moved data: each new member (with the zeros that align it)
    appended = []
    at = max(olen, max(e for _, e in covered))
    for rel, b in blobs:
        stop = data + shift + rel + len(b)
        appended.append({"name": "member@0x%x" % (data + shift + rel), "offset": at, "size": stop - at, "align": 1,
                         "why": "a member the fix adds (its bytes the fix's; copied where the game holds them)"})
        at = stop
    if at != len(r):
        raise NotAppendable("bytes past the last member")
    changed.sort(key=lambda c: c["offset"])
    mv.sort(key=lambda m: m["offset"])
    report = {"new": new, "changed_members": sorted(k for k in mo if mf[k] != mo[k]), "shift": shift,
              "align": align, "moved": sum(m["size"] for m in mv), "fields": len(changed)}
    return r, changed, appended, mv, report
