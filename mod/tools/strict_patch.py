"""The strict asset-patch writer (preparation plan 1219, step 4): a `.lspatch` that stores **only our own bytes** and
takes every byte of the game's from the player's own file, with the ledger sidecar scan_shipped.py checks.

Longshot 4.2 reads an asset patch as ops that each add stored bytes, then copy any range of the player's original
(docs/modding/lspatch.md; game/crates/content/src/binpatch.rs `apply`, 4.2 at 2843429fd). A copy may be any length
from 1 byte and start anywhere, so "take these bytes from the player's file" is what the format does natively. This
writer uses it to the full:

- **The original-length part (the prefix)**: every byte equal to the original's at the same offset is copied in
  place (runs of any length, even 1 byte between two changed bytes). A changed byte is copied from elsewhere in the
  original when it starts a run of `min_copy` (4) or more found there, and stored otherwise. So the prefix stores
  at most the bytes that differ, each inside a named changed field.
- **Past the original (the appended structures)**: the longest run found in the original of `min_copy` or more
  bytes is copied, and a byte is stored only when the `min_copy` bytes starting at it occur nowhere in the original.
  Why 4: a flow's structures are dense with 8-byte pointers; moved, each differs from the original in its low bytes
  only, so with 8 the rest of each structure (its type, counts, indices) was stored too, and those stretches were
  found in other flows of the game (the real try of 12-19: refused at 8, passing at 4, with a third of the stored
  bytes). Below 4 a copy would be a byte or two picked anywhere: the patch would grow and say nothing.
- **The stored stream** (every stored byte, end to end, as `lspatch.parse` returns it and scan_shipped scans it):
  no 16-byte window of it may occur in the original or in the given corpus (other game files), nor may a text run
  in it occur there in the other encoding (8+ ASCII characters as UTF-16LE, 16+ UTF-16LE characters as ASCII: the
  plan's UTF-16LE pass, 16 bytes in either form). Where two stored stretches put end to end would make such a
  window across their join, the join is moved by storing one more byte beside it, when that byte is in a named
  place or is a neighbour the scanner allows (within 15 bytes, the 16 bytes starting at it nowhere in the original).
  A window that remains is refused, unless every byte of it lies in places named with `game_run_ok` (a reason);
  that only turns the refusal into a warning: scan_shipped's byte rule has no exemptions and will still fail it.

Refused (`Refused`, every reason listed), before anything is written:
- a result shorter than the original; a byte of the prefix that differs outside a named changed field; a byte past
  the original outside an appended structure or its alignment (at most 7 bytes after it, to its `align`);
- named places that overlap, lie on the wrong side of the original's end, have no name or the same name twice;
  two appended structures with the same bytes;
- a place that stores more than its budget (scan_shipped's: its size, + 7 for a structure, + 2 x 15 neighbours; or
  its lower `max_stored`), or a patch storing more than `max_stored_total`;
- for an event flow (BFEVFL): the original's relocation table not kept in place, the header's table not past the
  original's length and last in the file, or the header's size not the file's (scan_shipped's `relocation` rule);
- a game run (above); and, last, any of scan_shipped's patch rules failing on the patch made (it is imported and
  run on the result: the writer passes them by construction and checks that it did).

    write(original, result, target, changed, appended, corpus=()) -> (patch bytes, ledger dict, report dict)
    write_checked(jobs, romfs) -> [(patch, ledger, report)]   # the stored bytes checked against the WHOLE game
        (scan_shipped's whole-game byte scan, every hit), runs found broken at their joins, until none is left
    game_runs(streams, romfs) -> {stream: [(offset, length, game label, game file, game offset)]}
    from_edits(original, edits) -> (result, changed, appended)        # set / append edits, any file
    FlowAppend(original): .set(...), .set_pointer(...), .append(...), .finish()   # an event flow, append-only,
        its new relocation table written as 4.2's own flow writer writes one (evfl.rs, "the relocation table")
    evfl_rebase_append(original, rewritten): a flow rewritten whole (today's story patches) re-expressed
        append-only: see its docstring for what that does and does not prove
    apply(original, patch) -> result     # the 4.2 apply step (binpatch.rs `apply`), every check

A changed field: {"name", "offset", "size", "why", "from" (optional: the original's bytes it replaces, inside moved
bytes)} (the writer adds `old` and `new`). An appended structure: {"name", "offset", "size", "why", "align" (default
8), "max_stored" (optional), "game_run_ok" (optional reason)}. A moved range (`moved=`, owner 12-20): {"name",
"offset", "size", "from", "why"}, the original's bytes copied whole to another offset, none stored. The names reviewed
for a patch's stored bytes (`names=`, owner 12-20) are stored whole as the flow's texts, never stitched from copies.
The ledger is scan_shipped's version 1 (its docstring); it holds a few bytes of the game's (`old`) and stays on this
PC beside the private build. Needs `zstandard`. No game file is read here: the caller passes the bytes.

    python -I mod/tools/strict_patch.py --original O --result R --places places.json --target <game path>
        --out <patch> --ledger <ledger.json> [--corpus FILE ...] [--min-copy 8]
"""
import argparse
import hashlib
import json
import os
import struct
import sys
import time

import zstandard

MAGIC = b"LSPATCH\0"
VERSION = 1
HEAD = 100
RESULT_MAX = 256 << 20
WINDOW_MAX = 8 << 20
RUN = 16           # the owner's rule: a stored run of 16 bytes or more of the game's is refused
# the kinds of run in our own source the release gate counts for review, not failure (release_build.release_gate,
# owner's 12-18 rule); any other kind there fails it (game_runs' `source`)
GATE_REVIEW_KINDS = frozenset({"name", "text", "low-diversity"})
NEAR = 15          # scan_shipped: a stored neighbour may sit this far from a named place
ALIGN_MAX = 7      # scan_shipped: alignment bytes after an appended structure, at most
MIN_COPY = 4       # a run of the original this long or longer is copied, not stored (4 to 16; see below)
EVFL = b"BFEVFL\0\0"
HDR_RELT, HDR_SIZE = 0x18, 0x1C   # evfl.rs HDR_RELT, HDR_SIZE


class Refused(ValueError):
    """the patch was not written: every reason in .reasons"""

    def __init__(self, reasons):
        self.reasons = list(reasons)
        super().__init__("; ".join(self.reasons))


# ---------------------------------------------------------------- the format (docs/modding/lspatch.md)

def _varint(out, v):
    while True:
        b = v & 0x7F
        v >>= 7
        if v:
            out.append(b | 0x80)
        else:
            out.append(b)
            return


def _zigzag(n):
    return ((n << 1) ^ (n >> 63)) & ((1 << 64) - 1)


def _unzigzag(v):
    return (v >> 1) ^ -(v & 1)


def _frame_window(frame):
    """binpatch.rs `frame_window`: the window the frame asks for; refused past 8 MiB, with a dictionary, or not zstd"""
    if len(frame) < 6 or frame[:4] != b"\x28\xb5\x2f\xfd":
        raise ValueError("its body is not a zstd frame")
    fhd = frame[4]
    if fhd & 3:
        raise ValueError("its body's frame names a dictionary")
    if fhd & 0x20:
        n = (1, 2, 4, 8)[fhd >> 6]
        if len(frame) < 5 + n:
            raise ValueError("its body's frame head is cut short")
        v = int.from_bytes(frame[5:5 + n], "little")
        if n == 2:
            v += 256
    else:
        d = frame[5]
        base = 1 << (10 + (d >> 3))
        v = base + (base // 8) * (d & 7)
    if v > WINDOW_MAX:
        raise ValueError("its body's zstd window is larger than 8 MiB")
    return v


def encode(original, result, ops, level=19):
    """the patch bytes of ops [(add, copy, copy_from)] (the added bytes taken from `result` in order)"""
    stream, added, last_end, at = bytearray(), bytearray(), 0, 0
    for add, copy, frm in ops:
        if not add and not copy:
            raise ValueError("an op that makes nothing")
        _varint(stream, add)
        _varint(stream, copy)
        added += result[at:at + add]
        at += add
        if copy:
            _varint(stream, _zigzag(frm - last_end))
            last_end = frm + copy
            at += copy
    if at != len(result):
        raise ValueError("the ops make %d bytes, not the result's %d" % (at, len(result)))
    if len(stream) > len(result) + 64:   # binpatch.rs ops_max: a reader refuses more
        raise ValueError("the op stream (%d bytes) is past the format's bound (%d)" % (len(stream), len(result) + 64))
    body = bytearray()
    _varint(body, len(stream))
    body += stream
    body += added
    frame = zstandard.ZstdCompressor(level=level, write_content_size=True, write_checksum=True).compress(bytes(body))
    _frame_window(frame)
    head = (MAGIC + struct.pack("<IQQ", VERSION, len(original), len(result)) + hashlib.sha256(original).digest()
            + hashlib.sha256(result).digest() + struct.pack("<Q", len(frame)))
    return head + frame


def apply(original, patch):
    """the 4.2 apply step, check for check (binpatch.rs `head`, `apply`, `frame_window`, `read_varint`): the result,
    or ValueError naming the refusal"""
    if len(patch) < 8 or patch[:8] != MAGIC:
        raise ValueError("not a patch")
    if len(patch) < HEAD:
        raise ValueError("its head is cut short")
    (version,) = struct.unpack_from("<I", patch, 8)
    if version != VERSION:
        raise ValueError("version %d" % version)
    olen, rlen = struct.unpack_from("<QQ", patch, 12)
    osha, rsha = patch[28:60], patch[60:92]
    (blen,) = struct.unpack_from("<Q", patch, 92)
    for n in (olen, rlen):
        if n > RESULT_MAX:
            raise ValueError("too large: %d" % n)
    if blen != len(patch) - HEAD:
        raise ValueError("its body is not the length its head says")
    if len(original) != olen or hashlib.sha256(original).digest() != osha:
        raise ValueError("made from another version of the file")
    frame = bytes(patch[HEAD:])
    _frame_window(frame)
    dobj = zstandard.ZstdDecompressor().decompressobj()
    try:
        body = dobj.decompress(frame)
    except zstandard.ZstdError:
        raise ValueError("its body cannot be decompressed")
    if not dobj.eof:
        raise ValueError("its body is cut short")
    if dobj.unused_data:
        raise ValueError("bytes after its body's zstd frame")

    def rv(buf, at, lim, what):
        v = 0
        for shift in range(0, 64, 7):
            if at >= lim:
                raise ValueError(what)
            b = buf[at]
            at += 1
            part = b & 0x7F
            if shift == 63 and part > 1:
                raise ValueError("a number too large")
            v |= part << shift
            if not b & 0x80:
                return v, at
        raise ValueError("a number too long")

    ops_len, i = rv(body, 0, len(body), "its body is cut short")
    if ops_len > rlen + 64:
        raise ValueError("its ops are longer than its result can need")
    if i + ops_len > len(body):
        raise ValueError("its ops are cut short")
    ops_end = i + ops_len
    a = ops_end
    out = bytearray()
    last_end = 0
    while i < ops_end:
        add, i = rv(body, i, ops_end, "an op is cut short")
        copy, i = rv(body, i, ops_end, "an op is cut short")
        if add == 0 and copy == 0:
            raise ValueError("an op that makes nothing")
        if add > rlen - len(out):
            raise ValueError("an add past the result's end")
        if a + add > len(body):
            raise ValueError("an add past the added bytes' end")
        out += body[a:a + add]
        a += add
        if copy:
            step, i = rv(body, i, ops_end, "an op is cut short")
            frm = last_end + _unzigzag(step)
            if frm < 0:
                raise ValueError("a copy before the original's start")
            end = frm + copy
            if end > len(original) or copy > rlen - len(out):
                raise ValueError("a copy past the original's end or the result's")
            out += original[frm:end]
            last_end = end
    if a != len(body):
        raise ValueError("added bytes no op uses")
    if len(out) != rlen or hashlib.sha256(out).digest() != rsha:
        raise ValueError("its result is not the file its head names")
    return bytes(out)


def parse_ops(patch):
    """[(add, copy, copy_from)] and the stored stream of a patch (no checks against an original)"""
    frame = bytes(patch[HEAD:])
    body = zstandard.ZstdDecompressor().decompressobj().decompress(frame)

    def rv(at):
        v = shift = 0
        while True:
            b = body[at]
            at += 1
            v |= (b & 0x7F) << shift
            shift += 7
            if not b & 0x80:
                return v, at

    n, i = rv(0)
    end, ops, last = i + n, [], 0
    while i < end:
        add, i = rv(i)
        copy, i = rv(i)
        frm = None
        if copy:
            z, i = rv(i)
            frm = last + _unzigzag(z)
            last = frm + copy
        ops.append((add, copy, frm))
    return ops, bytes(body[end:])


# ---------------------------------------------------------------- finding runs

class _Index:
    """offsets of every k-byte window of `data` (a dict for data up to 8 MiB, bytes.find past it)"""

    def __init__(self, data, k):
        self.d, self.k = data, k
        self.ix = None
        if len(data) <= (8 << 20):
            ix = {}
            for i in range(len(data) - k + 1):
                w = data[i:i + k]
                lst = ix.get(w)
                if lst is None:
                    ix[w] = [i]
                elif len(lst) < 64:
                    lst.append(i)
            self.ix = ix

    def find(self, w):
        if self.ix is not None:
            return self.ix.get(w, ())
        out, at = [], self.d.find(w)
        while at >= 0 and len(out) < 16:
            out.append(at)
            at = self.d.find(w, at + 1)
        return out

    def has(self, w):
        """is the window w (any length >= k) anywhere in the data"""
        if self.ix is None or len(w) < self.k:
            return self.d.find(w) >= 0
        for s in self.ix.get(w[:self.k], ()):
            if self.d[s:s + len(w)] == w:
                return True
        if len(self.ix.get(w[:self.k], ())) >= 64:   # (a full list: look the slow way)
            return self.d.find(w) >= 0
        return False


def _common(a, i, b, j, lim):
    n = 0
    lim = min(lim, len(a) - i, len(b) - j)
    for step in (4096, 256, 32, 4, 1):
        while n + step <= lim and a[i + n:i + n + step] == b[j + n:j + n + step]:
            n += step
    return n


def _runs_in(stream, blob, run=RUN):
    """[(stream offset, length, blob offset)]: each maximal run of `run` bytes or more of `stream` found in `blob`
    (every 8th offset of blob sampled for an 8-byte word of stream: a run of 16 holds one)"""
    if len(stream) < run or len(blob) < run:
        return []
    words = {}
    for j in range(len(stream) - 7):
        words.setdefault(stream[j:j + 8], []).append(j)
    hits, seen = [], set()
    get = words.get
    for i in range(0, len(blob) - 7, 8):
        js = get(blob[i:i + 8])
        if not js:
            continue
        for j in js:
            back = 0
            while back < j and back < i and stream[j - back - 1] == blob[i - back - 1]:
                back += 1
            s, b = j - back, i - back
            if (s, b) in seen:
                continue
            n = _common(stream, s, blob, b, len(stream))
            if n >= run:
                seen.add((s, b))
                hits.append((s, n, b))
    return hits


def _text_variants(stream):
    """[(stream offset, length, bytes in the other encoding)]: ASCII runs of 8+ characters as UTF-16LE, UTF-16LE runs
    of 16+ characters as ASCII (16 bytes or more in the other form)"""
    out = []
    pr = lambda c: 0x20 <= c < 0x7F
    i, n = 0, len(stream)
    while i < n:
        j = i
        while j < n and pr(stream[j]):
            j += 1
        if j - i >= 8:
            out.append((i, j - i, stream[i:j].decode("ascii").encode("utf-16-le")))
        i = j + 1 if j == i else j
    for par in (0, 1):
        i = par
        while i + 1 < n:
            j = i
            while j + 1 < n and pr(stream[j]) and stream[j + 1] == 0:
                j += 2
            if (j - i) // 2 >= 16:
                out.append((i, j - i, bytes(stream[i:j:2])))
            i = j + 2 if j == i else j
    return out


# ---------------------------------------------------------------- places (the ledger's)

def _places(changed, appended, olen, rlen, moved=()):
    """[(start, end, kind, name, entry)] sorted, and what is wrong with them"""
    bad, out, names = [], [], set()
    for kind, lst in (("field", changed), ("struct", appended), ("moved", moved)):
        for e in lst:
            name = e.get("name")
            if not isinstance(name, str) or not name.strip():
                bad.append("a %s has no name" % kind)
            elif name in names:
                bad.append("the name %r is used twice" % name)
            names.add(name)
            s, n = e.get("offset"), e.get("size")
            if not isinstance(s, int) or not isinstance(n, int) or s < 0 or n <= 0:
                bad.append("%s needs an offset (0 or more) and a size (1 or more)" % name)
                continue
            f = e.get("from", s)
            if (kind == "moved" or "from" in e) and (not isinstance(f, int) or f < 0 or f + n > olen):
                bad.append("%s: its original bytes (from %r, %d) are not inside the original's %d" % (name, f, n, olen))
                continue
            if kind == "moved" and (s + n > rlen or f == s):
                bad.append("moved range %s at %d+%d is not inside the result (%d), or does not move" % (name, s, n, rlen))
            if kind == "field" and "from" in e and s + n > rlen:
                bad.append("changed field %s at %d+%d is not inside the result (%d)" % (name, s, n, rlen))
            if kind == "field" and "from" not in e and s + n > olen:
                bad.append("changed field %s at %d+%d is not inside the original's %d bytes" % (name, s, n, olen))
            if kind == "struct" and (s < olen or s + n > rlen):
                bad.append("appended structure %s at %d+%d is not past the original (%d) and inside the result (%d)"
                           % (name, s, n, olen, rlen))
            if kind == "struct" and int(e.get("align", 8) or 1) < 1:
                bad.append("%s's align is not 1 or more" % name)
            out.append((s, s + n, kind, name, e))
    out.sort(key=lambda p: p[0])
    for x, y in zip(out, out[1:]):
        if y[0] < x[1]:
            bad.append("named places %s and %s overlap" % (x[3], y[3]))
    return out, bad


def _place_of(places, p):
    for pl in places:
        if pl[0] <= p < pl[1]:
            return pl
    return None


def _align_of(places, p):
    for pl in places:
        if pl[2] == "struct":
            a = int(pl[4].get("align", 8) or 1)
            end = pl[1] + (-pl[1]) % a
            if pl[1] <= p < min(end, pl[1] + ALIGN_MAX) and _place_of(places, p) is None:
                return pl
    return None


def _nearest(places, p):
    best = None
    for pl in places:
        d = pl[0] - p if p < pl[0] else (p - (pl[1] - 1) if p >= pl[1] else 0)
        if best is None or abs(d) < abs(best[1]):
            best = (pl, d)
    return best


def _own_budget(pl):
    s, e, kind, _, d = pl
    if kind == "moved":
        return 0
    own = (e - s) + (ALIGN_MAX if kind == "struct" else 0) + 2 * NEAR
    if d.get("max_stored") is not None:
        own = min(own, int(d["max_stored"]))
    return own


# ---------------------------------------------------------------- the ops

def _ops(original, result, ix, min_copy, moved=(), whole=()):
    """[(add, copy, from)]: a moved range copied whole from where it comes from; a `whole` range stored whole (a listed
    name's text, owner 12-20, names); in place where the prefix is unchanged, else the longest run of min_copy or more found in the
    original (ties: the one going on from the last copy's end), else one byte stored"""
    olen, rlen = len(original), len(result)
    ops, pend, pos, last_end = [], 0, 0, 0
    wh = sorted(whole)
    while pos < rlen:
        m = next(((s, e, f) for s, e, f in moved if s <= pos < e), None)
        if m is not None:
            s, e, f = m
            ops.append((pos - pend, e - pos, f + pos - s))
            pend, last_end = e, f + e - s
            pos = e
            continue
        if any(s <= pos < e for s, e in wh):
            pos += 1
            continue
        if pos < olen and result[pos] == original[pos]:
            n = _common(original, pos, result, pos, olen - pos)
            n = min([n] + [s - pos for s, _, _ in moved if s > pos] + [s - pos for s, _ in wh if s > pos])
            ops.append((pos - pend, n, pos))
            pos += n
            pend, last_end = pos, pos
            continue
        best, blen = None, 0
        if ix is not None and pos + min_copy <= rlen:
            w = result[pos:pos + min_copy]
            cands = list(ix.find(w))
            if last_end + min_copy <= olen and original[last_end:last_end + min_copy] == w and last_end not in cands:
                cands.insert(0, last_end)
            stop = min([rlen] + [s for s, _, _ in moved if s > pos] + [s for s, _ in wh if s > pos])
            for s in cands:
                n = min_copy + _common(original, s + min_copy, result, pos + min_copy, rlen)
                n = min(n, stop - pos)
                if n < min_copy:
                    continue
                if n > blen or (n == blen and s == last_end):
                    best, blen = s, n
        if best is None:
            pos += 1
            continue
        ops.append((pos - pend, blen, best))
        pos += blen
        pend, last_end = pos, best + blen
    if pend < rlen:
        ops.append((rlen - pend, 0, None))
    return ops


def _stored(ops):
    """[(result offset, length)] of each stored stretch"""
    out, at = [], 0
    for add, copy, _ in ops:
        if add:
            out.append((at, add))
        at += add + copy
    return out


def _stream(ops, result):
    return b"".join(result[s:s + n] for s, n in _stored(ops))


def _stream_map(ops):
    """the result offset of each byte of the stored stream"""
    m = []
    for s, n in _stored(ops):
        m.extend(range(s, s + n))
    return m


def _byte_ok(p, places, original, result, olen, rlen):
    """may the byte at result offset p be stored (scan_shipped's ledger rule): never inside a moved range"""
    pl = _place_of(places, p)
    if pl is not None:
        return pl[2] != "moved"
    if _align_of(places, p) is not None:
        return True
    nb = _nearest([q for q in places if q[2] != "moved"], p)
    if nb is None or abs(nb[1]) > NEAR:
        return False
    return not (p + 16 <= rlen and original.find(result[p:p + 16]) >= 0)


def _store_one(ops, p):
    """ops with the byte at result offset p stored instead of copied (p must be inside a copy)"""
    out, at = [], 0
    for k, (add, copy, frm) in enumerate(ops):
        cs = at + add
        if copy and cs <= p < cs + copy:
            i = p - cs
            if i > 0:
                out.append((add, i, frm))
                add = 0
            rest = copy - i - 1
            if rest:
                out.append((add + 1, rest, frm + i + 1))
                out.extend(ops[k + 1:])
            else:
                nxt = ops[k + 1:]
                if nxt:
                    a2, c2, f2 = nxt[0]
                    out.append((add + 1 + a2, c2, f2))
                    out.extend(nxt[1:])
                else:
                    out.append((add + 1, 0, None))
            return out
        out.append((add, copy, frm))
        at += add + copy
    raise ValueError("byte %d is not copied" % p)


def _game_hits(stream, original, corpus):
    """[(stream offset, length, where)]: 16-byte runs of the stored stream in the original or the corpus, and text
    runs of it found there in the other encoding"""
    hits = []
    blobs = [("the original", original)] + [(n, b) for n, b in corpus]
    for name, blob in blobs:
        for s, n, b in _runs_in(stream, blob):
            hits.append((s, n, "%s at %d" % (name, b)))
    for s, n, other in _text_variants(stream):
        for name, blob in blobs:
            if len(other) >= RUN and blob.find(other[:RUN]) >= 0:
                at = blob.find(other[:RUN])
                hits.append((s, n, "%s at %d (text, other encoding)" % (name, at)))
                break
    return hits


def _move_joins(ops, original, result, corpus, places):
    """moves joins of stored stretches off runs of the game (see the module's docstring); ops, and the hits left"""
    olen, rlen = len(original), len(result)
    for _ in range(4096):
        stream = _stream(ops, result)
        hits = _game_hits(stream, original, corpus)
        if not hits:
            return ops, []
        m = _stream_map(ops)
        moved = False
        for s, n, _ in hits:
            joins = [k for k in range(s + 1, s + n) if m[k] != m[k - 1] + 1]
            if not joins:
                continue   # (a run inside one stretch: no join to move)
            for k in joins:
                for p in (m[k - 1] + 1, m[k] - 1):   # (the byte after the stretch before, the byte before the next)
                    if 0 <= p < rlen and _byte_ok(p, places, original, result, olen, rlen):
                        try:
                            ops = _store_one(ops, p)
                        except ValueError:
                            continue
                        moved = True
                        break
                if moved:
                    break
            if moved:
                break
        if not moved:
            return ops, hits
    return ops, _game_hits(_stream(ops, result), original, corpus)


# ---------------------------------------------------------------- relocation tables (event flows)

def relt_pointers(b):
    """the pointer slots a flow's relocation table names, sorted (evfl.rs `relt_read`, without its before-the-table
    bound); None when the header's table is not one"""
    if len(b) < 0x20 or b[:8] != EVFL:
        return None
    (t,) = struct.unpack_from("<I", b, HDR_RELT)
    if t % 8 or t + 16 > len(b) or b[t:t + 4] != b"RELT":
        return None
    (ns,) = struct.unpack_from("<I", b, t + 8)
    if ns > 64 or t + 16 + ns * 24 > len(b):
        return None
    entries = t + 16 + ns * 24
    out = []
    for k in range(ns):
        s = t + 16 + k * 24
        base, _size, first, count = struct.unpack_from("<IIII", b, s + 8)
        if entries + (first + count) * 8 > len(b):
            return None
        for e in range(count):
            at, bits = struct.unpack_from("<II", b, entries + (first + e) * 8)
            for i in range(32):
                if bits >> i & 1:
                    out.append(base + at + 8 * i)
    return sorted(out)


def relt_size(b, t):
    """the byte length of the relocation table at t (scan_shipped's `relt_size`), None when there is none there"""
    if t is None or t + 16 > len(b) or b[t:t + 4] != b"RELT":
        return None
    (ns,) = struct.unpack_from("<I", b, t + 8)
    if ns > 64 or t + 16 + ns * 24 > len(b):
        return None
    last = 0
    for k in range(ns):
        first, count = struct.unpack_from("<II", b, t + 16 + k * 24 + 16)
        last = max(last, first + count)
    return 16 + ns * 24 + last * 8


def relt_bytes(at, data_end, ptrs):
    """a relocation table at `at` naming `ptrs`, as 4.2's flow writer writes one (evfl.rs, after "the relocation
    table: one section over the data"): one section over [0, data_end), each entry a pointer not yet taken and the
    ones of the next 32 slots of 8 bytes"""
    ptrs = sorted(set(ptrs))
    out = bytearray(b"RELT" + struct.pack("<III", at, 1, 0))
    out += struct.pack("<QIIII", 0, 0, data_end, 0, 0)
    taken = [False] * len(ptrs)
    n = 0
    for i in range(len(ptrs)):
        if taken[i]:
            continue
        base, bits = ptrs[i], 0
        for j in range(i, len(ptrs)):
            if ptrs[j] >= base + 32 * 8:
                break
            if not taken[j] and (ptrs[j] - base) % 8 == 0:
                bits |= 1 << ((ptrs[j] - base) // 8)
                taken[j] = True
        out += struct.pack("<II", base, bits)
        n += 1
    struct.pack_into("<I", out, 16 + 20, n)
    return bytes(out)


def _relocation_problems(original, result):
    """scan_shipped's `relocation` rule; [] when it holds or the file is not a flow"""
    if original[:8] != EVFL:
        return []
    olen, rlen = len(original), len(result)
    u32 = lambda b, at: struct.unpack_from("<I", b, at)[0] if at + 4 <= len(b) else None
    t0, t1 = u32(original, HDR_RELT), u32(result, HDR_RELT)
    why = []
    if relt_size(original, t0) is None:
        why.append("the original has no relocation table where its header says")
    elif rlen == olen:
        if t1 != t0:
            why.append("a flow that did not grow moved its relocation table")
    else:
        if result[t0:olen] != original[t0:olen]:
            why.append("the original's relocation table is not kept in place")
        if t1 is None or t1 < olen:
            why.append("the header's table (offset %s) is not past the original's length %d" % (t1, olen))
        else:
            size1 = relt_size(result, t1)
            if size1 is None:
                why.append("no relocation table at the header's offset %d" % t1)
            elif t1 + size1 != rlen:
                why.append("the new relocation table is not the last thing in the file")
        if u32(result, HDR_SIZE) != rlen:
            why.append("the header's file size is not the result's length")
    return why


# ---------------------------------------------------------------- the writer

def write(original, result, target, changed=(), appended=(), corpus=(), *, min_copy=MIN_COPY,
          max_stored_total=None, level=19, check_with_scanner=True, avoid=(), moved=(), names=()):
    """(patch bytes, ledger, report) for `result` made of `original`, or Refused. `corpus`: [(name, bytes)] of other
    game files (decoded) a stored run must not be found in either. `avoid`: [(result offset, result end)] of runs a
    whole-game scan (scan_shipped) found in an earlier patch of the same result (`avoid_of` maps its report's stored
    offsets): a join of stored stretches inside each is moved, as for a corpus hit.
    `moved` (owner 12-20, moved ranges): [{"name", "offset", "size", "from", "why"}] ranges of the result that are the original's bytes
    from `from`, copied whole: the patch stores none of them (scan_shipped's ledger "moved"). A changed field may then
    lie inside moved bytes with its own "from" (the original's bytes it replaces).
    `names` (owner 12-20, names): the names reviewed for this patch's stored bytes (scan_shipped's `NAME @ PATH` lines): each
    such text the result adds past the original (as a pascal string, scan_shipped.pascal) and the original lacks is
    stored whole, so the stored stream holds it as the scanner checks it (name_spans), never stitched."""
    original, result = bytes(original), bytes(result)
    olen, rlen = len(original), len(result)
    if min_copy < 4 or min_copy > RUN:
        raise ValueError("min_copy is 4 to 16")
    why = []
    if olen > RESULT_MAX or rlen > RESULT_MAX:
        raise Refused(["over the format's 256 MiB"])
    if rlen < olen:
        why.append("the result (%d bytes) is shorter than the original (%d)" % (rlen, olen))
    changed = [dict(c) for c in changed]
    appended = [dict(a) for a in appended]
    moved = [dict(m) for m in moved]
    for a in appended:
        a.setdefault("align", 8)
    places, bad = _places(changed, appended, olen, rlen, moved)
    why += bad
    if why:
        raise Refused(why)
    fields = [p for p in places if p[2] == "field"]
    mvd = [p for p in places if p[2] == "moved"]
    # the prefix: every difference inside a named field or a moved range
    undeclared = []
    for i in range(0, olen, 4096):
        if original[i:i + 4096] != result[i:i + 4096]:
            undeclared += [j for j in range(i, min(olen, i + 4096))
                           if original[j] != result[j] and not any(s <= j < e for s, e, *_ in fields + mvd)]
    if undeclared:
        why.append("%d bytes of the original's %d differ outside a named field (first at offset %d)"
                   % (len(undeclared), olen, undeclared[0]))
    for c in changed:
        s, n = c["offset"], c["size"]
        f = c.get("from", s)
        c["old"], c["new"] = original[f:f + n].hex(), result[s:s + n].hex()
    for m in moved:
        s, n, f = m["offset"], m["size"], m["from"]
        if result[s:s + n] != original[f:f + n]:
            why.append("moved range %s: the result's %d+%d is not the original's bytes from %d" % (m["name"], s, n, f))
    # the tail: every byte in a structure or its alignment
    tail_bad = [p for p in range(olen, rlen) if _place_of(places, p) is None and _align_of(places, p) is None]
    if tail_bad:
        why.append("%d bytes past the original in no appended structure or its alignment (first at offset %d)"
                   % (len(tail_bad), tail_bad[0]))
    seen = {}
    for s, e, kind, name, _ in places:
        if kind == "struct":
            if result[s:e] in seen:
                why.append("structures %s and %s have the same bytes" % (seen[result[s:e]], name))
            seen.setdefault(result[s:e], name)
    why += _relocation_problems(original, result)
    if why:
        raise Refused(why)
    # the ops
    ix = _Index(original, min_copy) if olen >= min_copy else None
    whole = name_frames(original, result, names, [p for p in places if p[2] == "struct"])
    ops = _ops(original, result, ix, min_copy, [(m["offset"], m["offset"] + m["size"], m["from"]) for m in moved],
               whole)
    corpus = [(n, bytes(b)) for n, b in corpus]
    ops, hits = _move_joins(ops, original, result, corpus, places)
    for a0, a1 in avoid:
        ops = _break_at(ops, a0, a1, original, result, places)
    if avoid:
        ops, hits = _move_joins(ops, original, result, corpus, places)
    m = _stream_map(ops)
    warnings = []
    for s, n, where in hits:
        offs = m[s:s + n]
        pls = {(_place_of(places, p) or _align_of(places, p) or (None, None, None, None, {}))[3] for p in offs}
        ok = all(isinstance(nm, str) and _named(places, nm).get("game_run_ok") for nm in pls)
        msg = "a stored run of %d bytes (result offset %d) is in the game: %s" % (n, offs[0], where)
        if ok:
            warnings.append(msg + " (named: %s; scan_shipped will still fail it)"
                            % "; ".join(_named(places, nm)["game_run_ok"] for nm in sorted(pls)))
        else:
            why.append(msg)
    # the budget
    share = {p[3]: 0 for p in places}
    unplaced = []
    for p in m:
        pl = _place_of(places, p) or _align_of(places, p)
        if pl is not None and pl[2] == "moved":
            unplaced.append(p)
            continue
        if pl is None:
            nb = _nearest(places, p)
            if nb is not None and abs(nb[1]) <= NEAR and _byte_ok(p, places, original, result, olen, rlen):
                pl = nb[0]
        if pl is None:
            unplaced.append(p)
        else:
            share[pl[3]] += 1
    if unplaced:
        why.append("%d stored bytes in no named place (first at offset %d)" % (len(unplaced), unplaced[0]))
    for pl in places:
        if share[pl[3]] > _own_budget(pl):
            why.append("%s stores %d bytes, over its budget of %d" % (pl[3], share[pl[3]], _own_budget(pl)))
    if max_stored_total is not None and len(m) > max_stored_total:
        why.append("stores %d bytes, over the patch's budget of %d" % (len(m), max_stored_total))
    if why:
        raise Refused(why)
    patch = encode(original, result, ops, level)
    if apply(original, patch) != result:
        raise Refused(["the patch made does not make the result"])
    ledger = {"format": "way2-lspatch-ledger", "version": 1, "target": target,
              "source": {"length": olen, "sha256": hashlib.sha256(original).hexdigest()},
              "changed": [{k: c[k] for k in ("name", "offset", "size", "old", "new", "why") if k in c}
                          for c in changed],
              "appended": [{k: a[k] for k in ("name", "offset", "size", "align", "max_stored", "why", "game_run_ok")
                            if k in a} for a in appended]}
    for c, out in zip(changed, ledger["changed"]):
        if "from" in c:
            out["from"] = c["from"]
    if moved:
        ledger["moved"] = [{k: m[k] for k in ("name", "offset", "size", "from", "why") if k in m} for m in moved]
    report = {"stored": len(m), "patch_bytes": len(patch), "ops": len(ops), "original": olen, "result": rlen,
              "moved": sum(x["size"] for x in moved), "names_whole": len(whole),
              "prefix_diff_bytes": sum(1 for s, e, *_ in fields for j in range(s, e) if original[j] != result[j]),
              "stored_by_place": share, "warnings": warnings}
    if check_with_scanner:
        rules = scanner_rules(target, patch, original, ledger)
        failed = ["%s: %s" % (r, w) for r, (ok, w) in rules.items() if ok is False]
        if failed:
            raise Refused(["scan_shipped's patch rules fail on the patch made: " + "; ".join(failed)])
        report["scanner"] = {r: ok for r, (ok, _) in rules.items()}
    return patch, ledger, report


def name_frames(original, result, names, structs):
    """[(start, end)] of the result's pascal strings of `names` (owner 12-20, names) that lie in an appended structure and whose
    name the original lacks: what write stores whole"""
    out = []
    for nm in sorted(set(names)):
        if original.find(nm) >= 0:
            continue
        p = struct.pack("<H", len(nm)) + nm + b"\0"
        at = result.find(p, len(original))
        while at >= 0:
            if any(s <= at and at + len(p) <= e for s, e, *_ in structs):
                out.append((at, at + len(p)))
            at = result.find(p, at + 1)
    return sorted(out)


def _break_at(ops, a0, a1, original, result, places):
    """ops with one more byte stored at the join of stored stretches nearest the middle of result range [a0, a1)
    (a run the whole-game scan found across joins); ops unchanged when the range holds no join"""
    olen, rlen = len(original), len(result)
    st = _stored(ops)
    joins = []
    for (s1, n1), (s2, _) in zip(st, st[1:]):
        if a0 <= s1 + n1 - 1 and s2 < a1 and s1 + n1 < s2:
            joins.append((s1 + n1, s2 - 1))
    mid = (a0 + a1) // 2
    for after, before in sorted(joins, key=lambda j: abs(j[0] - mid)):
        for p in (after, before):
            if _byte_ok(p, places, original, result, olen, rlen):
                return _store_one(ops, p)
    return ops


def avoid_of(patch, runs):
    """[(result offset, result end)] of runs [(stored offset, length)] of a patch's stored stream (scan_shipped's
    report: `shipped_offset`, `length`)"""
    ops, _ = parse_ops(patch)
    m = _stream_map(ops)
    return [(m[s], m[s + n - 1] + 1) for s, n in runs]


def _named(places, name):
    for pl in places:
        if pl[3] == name:
            return pl[4]
    return {}


def _scanner():
    here = os.path.dirname(os.path.abspath(__file__))
    if here not in sys.path:
        sys.path.insert(0, here)
    import scan_shipped
    return scan_shipped


def scanner_rules(target, patch, original, ledger):
    """scan_shipped.check_patch's rules for this patch (imported from beside this file)"""
    rules, _ = _scanner().check_patch(target, patch, original, ledger)
    return rules


# ---------------------------------------------------------------- the whole game (scan_shipped's byte scan)

def game_runs(streams, romfs, workers=2, run=RUN, log=None, names=None, source=None, listed=frozenset()):
    """{stream index: [(stream offset, length, game label, game file, game offset)]}: every run of `run` bytes or
    more of each stream (bytes) found anywhere in the game's RomFS, decoded: scan_shipped's whole-game byte scan
    (its index of every window of the streams, the game streamed once, every hit confirmed byte for byte), every hit
    kept but those scan_shipped allows in a patch's stored bytes: `names` (one per stream, or None: a set, or a
    {name: its `also-in:` kinds} dict as scan_shipped.read_patch_names gives) are the names
    reviewed for it (`NAME @ PATH`, owner 12-20, names), judged by scan_shipped.patch_name_verdict. Reads the game's files in
    place; copies nothing.
    `source` ([(shipped path, bytes)]: our own shipped source, no patch) and `listed` (the names list's names for our
    text) make it the release gate's judgement (owner 12-20 ~10:50, (a)): the source is scanned beside the stored
    streams, a stored run's places in the source are passed over by the patch rule and judged by our text's rule
    (scan_shipped.source_rule). A stored run allowed for its patch whose source place fails that rule is Refused here:
    the gate would fail it, and no byte of the patch can mend it. A failing run found along a source place is the
    patch's when its stored bytes hold a window of it; a run in the source alone is the gate's to judge, not the
    writer's."""
    S = _scanner()
    labelled = [("%d [stored]" % i, bytes(b)) for i, b in enumerate(streams)]
    src = []
    for name, data in source or ():
        if name.endswith(".lspatch"):
            raise ValueError("game_runs: %s is a patch, not our source" % name)
        src += S.streams_of(name, bytes(data), S.load_dicts(romfs) if data[:4] == S.ZSTD else {})[0]
    sh = S.Shipped(labelled + src)
    npatch = sum(len(b) >= 8 for _, b in labelled)   # (Shipped keeps the order, and leaves out streams under 8 bytes)
    back = [int(lab.split(" ", 1)[0]) for lab in sh.labels[:npatch]]
    out = {i: [] for i in range(len(streams))}
    if not npatch:
        return out
    nsrc = len(sh.labels) - npatch
    pn = tuple((dict(names[i]) if isinstance(names[i], dict) else dict.fromkeys(names[i], frozenset()))
               if names and names[i] else None for i in back) + (None,) * nsrc   # ({name: its also-in kinds})
    if nsrc:
        nm = (frozenset(listed), S.code_names(source), tuple(False for _ in back)
              + tuple(S.nameable_label(l) for l in sh.labels[npatch:]), S.NAME_MAX, pn,
              (True,) * npatch + (False,) * nsrc)
    else:
        nm = (frozenset(), frozenset(), tuple(False for _ in back), S.NAME_MAX, pn) if any(pn) else None
    init = (sh.blob, sh.starts, sh.ends, romfs, run, run, frozenset(), nm)
    jobs = [(romfs, rel) for rel in S.game_files(romfs)]
    t0 = time.time()
    if workers <= 1:
        S._init(*init)
        it, pool = map(S.scan_game_file, jobs), None
    else:
        import multiprocessing
        pool = multiprocessing.get_context("spawn").Pool(workers, initializer=S._init, initargs=init)
        it = pool.imap_unordered(S.scan_game_file, jobs, chunksize=8)
    src_bad = []
    try:
        for n, r in enumerate(it, 1):
            if "error" in r:
                raise Refused(["the game file %s could not be read: the whole-game check is not whole" % r["rel"]])
            sf = {(label, goff, si, soff) for label, goff, _, si, soff, _ in r.get("source_fail", ())}
            src_bad += [(sh.labels[si], soff, r["rel"], kind) for _, _, _, si, soff, kind in r.get("source_fail", ())
                        if kind not in GATE_REVIEW_KINDS]
            for label, goff, ln, si, soff, _ in r["matches"]:
                if (label, goff, si, soff) in sf:
                    continue   # (allowed for its patch; its source place is our text's: src_bad, or the gate's review)
                if si < npatch:
                    out[back[si]].append((soff, ln, label, r["rel"], goff))
                    continue
                # (found along a place in our source: the patch's run when a patch's stored bytes hold a window of it)
                held = sh.blob[sh.starts[si] + soff:sh.starts[si] + soff + ln]
                for k in range(npatch):
                    pb = sh.blob[sh.starts[k]:sh.ends[k]]
                    for j in range(0, ln - run + 1):
                        p = pb.find(held[j:j + run])
                        if p >= 0:
                            out[back[k]].append((p, run, label, r["rel"], goff + j))
            if log and n % 20000 == 0:
                log("  whole-game check: %d/%d files, %.0f s" % (n, len(jobs), time.time() - t0))
    finally:
        if pool is not None:
            pool.close()
            pool.join()
    if not jobs:
        raise Refused(["no game files under %s: the whole-game check saw nothing" % romfs])
    if src_bad:
        raise Refused(["%d runs beside a patch's listed name fail our source's own rule, as the release gate would "
                       "fail them (no patch byte can mend them; e.g. %s at %d, game file %s, %s)"
                       % ((len(src_bad),) + src_bad[0])])
    return out


def _snippet(romfs, rel, label, goff, n, dicts, pad=256):
    """the game's bytes around a hit (in memory only: a corpus entry for the writer's own check)"""
    S = _scanner()
    with open(os.path.join(romfs, *rel.split("/")), "rb") as f:
        raw = f.read()
    for lab, b in S._blobs_of(rel, raw, dicts)[0]:
        if lab == label:
            return b[max(0, goff - pad):goff + n + pad]
    return b""


def write_checked(jobs, romfs, *, workers=2, rounds=6, snippets=200, log=None, source=None, listed=frozenset(),
                  **kw):
    """[(patch, ledger, report)] for jobs [(original, result, target, changed, appended, corpus[, {"moved", "names"}])]
    (the dict: write's own arguments for that job), each stored stream
    checked against the WHOLE game, not a sample: each patch is written (`write`), every stored stream is scanned in
    one whole-game pass (`game_runs`), and every run found is fed back (`avoid`: a byte stored beside a join inside
    it) with the game's bytes around it added to that patch's corpus (up to `snippets` pieces, in memory: the
    writer's own check then sees them too), and the patches are written again, until a pass finds no stored run of
    RUN bytes anywhere in the game. Refused after `rounds` passes, or when a pass finds runs nothing more can break
    (a run inside one stored stretch is our own bytes, end to end, equal to the game's: no join to move; `write`
    refuses it once the corpus holds it, or names it `game_run_ok` as a warning scan_shipped still fails).
    `source` and `listed` (game_runs): our shipped source and the list's names for it, so that each pass judges the
    stored bytes as the release gate will, beside the source (owner 12-20 ~10:50, (a))."""
    S = _scanner()
    dicts = S.load_dicts(romfs)
    avoid = [set() for _ in jobs]
    corp = [list(j[5]) for j in jobs]
    seen = [set() for _ in jobs]
    left = {}
    extra = [dict(j[6]) if len(j) > 6 else {} for j in jobs]
    for k in range(1, rounds + 1):
        outs = [write(o, r, t, ch, ap, corpus=corp[i], avoid=sorted(avoid[i]), **extra[i], **kw)
                for i, (o, r, t, ch, ap, *_) in enumerate(jobs)]
        streams = [parse_ops(p)[1] for p, _, _ in outs]
        hits = game_runs(streams, romfs, workers, log=log, names=[e.get("names") for e in extra], source=source,
                         listed=listed)
        left = {i: h for i, h in hits.items() if h}
        if log:
            log("whole-game pass %d: %s" % (k, ", ".join("%s %d runs" % (jobs[i][2], len(h)) for i, h in hits.items())))
        if not left:
            for i, (_, _, rep) in enumerate(outs):
                rep["whole_game"] = {"passes": k, "runs": 0, "avoid": len(avoid[i]),
                                     "corpus_snippets": len(corp[i]) - len(jobs[i][5])}
            return outs
        progress = False
        for i, h in left.items():
            new = set(avoid_of(outs[i][0], [(s, n) for s, n, *_ in h])) - avoid[i]
            if new:
                avoid[i] |= new
                progress = True
            for s, n, label, rel, goff in h:
                key = (label, goff)
                if key in seen[i] or len(seen[i]) >= snippets:
                    continue
                seen[i].add(key)
                b = _snippet(romfs, rel, label, goff, n, dicts)
                if b:
                    corp[i].append(("%s at %d" % (label, goff), b))
                    progress = True
        if not progress:
            break
    raise Refused(["%s: %d stored runs of %d+ bytes are still in the game after %d whole-game passes (longest %d; "
                   "e.g. %s)" % (jobs[i][2], len(h), RUN, k, max(n for _, n, *_ in h), h[0][2])
                   for i, h in sorted(left.items())])


# ---------------------------------------------------------------- edits

def from_edits(original, edits):
    """(result, changed, appended) of edits, in order: {"op": "set", "name", "offset", "data", "why"} (bytes inside the
    original's length) and {"op": "append", "name", "data", "why", "align" (8), "max_stored"} (after the last, padded
    with zeros to its align; the padding is the structure before's alignment, so at most 7 bytes)"""
    out = bytearray(original)
    changed, appended = [], []
    for e in edits:
        if e["op"] == "set":
            s, d = e["offset"], bytes(e["data"])
            if s < 0 or s + len(d) > len(original):
                raise Refused(["%s: a set outside the original" % e["name"]])
            out[s:s + len(d)] = d
            changed.append({"name": e["name"], "offset": s, "size": len(d), "why": e.get("why", "")})
        elif e["op"] == "append":
            a = int(e.get("align", 8))
            pad = (-len(out)) % a
            if pad and (not appended or pad > ALIGN_MAX):
                raise Refused(["%s: %d padding bytes before it that no structure's alignment covers" % (e["name"], pad)])
            out += b"\0" * pad
            ent = {"name": e["name"], "offset": len(out), "size": len(e["data"]), "align": a, "why": e.get("why", "")}
            if e.get("max_stored") is not None:
                ent["max_stored"] = e["max_stored"]
            out += bytes(e["data"])
            appended.append(ent)
        else:
            raise ValueError("unknown edit %r" % e["op"])
    return bytes(out), changed, appended


class FlowAppend:
    """An event flow (BFEVFL) changed append-only: the original kept whole (its relocation table too, unused),
    named fields set inside it, structures appended after it, then a new relocation table naming the original's
    pointers and the new ones, last, and the header's table offset and size set (both named fields)."""

    def __init__(self, original):
        self.o = bytes(original)
        self.ptrs = relt_pointers(self.o)
        if self.ptrs is None:
            raise Refused(["not an event flow with a relocation table"])
        self.t0 = struct.unpack_from("<I", self.o, HDR_RELT)[0]
        if len(self.o) % 8:
            raise Refused(["the flow's length is not a multiple of 8"])
        self.b = bytearray(self.o)
        self.changed, self.appended = [], []
        self.new_ptrs = []

    def set(self, name, offset, data, why):
        data = bytes(data)
        if offset < 0 or offset + len(data) > self.t0 or offset < HDR_SIZE + 4 and offset + len(data) > HDR_RELT:
            raise Refused(["%s: a set must lie before the relocation table and off the header's table and size"
                           % name])
        self.b[offset:offset + len(data)] = data
        self.changed.append({"name": name, "offset": offset, "size": len(data), "why": why})

    def set_pointer(self, name, offset, value, why):
        """a pointer slot of the original (its relocation table names it) pointed somewhere else"""
        if offset not in self.ptrs:
            raise Refused(["%s: offset %d is not a pointer of the original's table" % (name, offset)])
        self.set(name, offset, struct.pack("<Q", value), why)

    def next_offset(self, align=8):
        return len(self.b) + (-len(self.b)) % align

    def append(self, name, data, why, pointers=(), align=8, max_stored=None):
        """the data's offset; `pointers` are offsets inside data of u64 slots the game relocates (their values are
        file offsets the caller wrote, next_offset() giving where data goes)"""
        at = self.next_offset(align)
        if at - len(self.b) > ALIGN_MAX or (at != len(self.b) and not self.appended):
            raise Refused(["%s: %d padding bytes before it that no structure's alignment covers"
                           % (name, at - len(self.b))])
        self.b += b"\0" * (at - len(self.b))
        for p in pointers:
            if (at + p) % 8 or p < 0 or p + 8 > len(data):
                raise Refused(["%s: pointer slot %d is not 8-aligned inside the data" % (name, p)])
            self.new_ptrs.append(at + p)
        self.b += bytes(data)
        ent = {"name": name, "offset": at, "size": len(data), "align": align, "why": why}
        if max_stored is not None:
            ent["max_stored"] = max_stored
        self.appended.append(ent)
        return at

    def finish(self):
        """(result, changed, appended): the new relocation table appended (a named structure), the header's fields"""
        pad = (-len(self.b)) % 8
        if pad and not self.appended:
            raise Refused(["padding before the table that no structure's alignment covers"])
        self.b += b"\0" * pad
        at = len(self.b)
        t = relt_bytes(at, at, self.ptrs + self.new_ptrs)
        self.b += t
        self.appended.append({"name": "relocation_table", "offset": at, "size": len(t), "align": 8,
                              "why": "the new relocation table: the original's pointers and the appended ones"})
        struct.pack_into("<I", self.b, HDR_RELT, at)
        struct.pack_into("<I", self.b, HDR_SIZE, len(self.b))
        self.changed.append({"name": "header.relocation_table", "offset": HDR_RELT, "size": 4,
                             "why": "points at the new table"})
        self.changed.append({"name": "header.file_size", "offset": HDR_SIZE, "size": 4, "why": "the grown file's size"})
        return bytes(self.b), list(self.changed), list(self.appended)


EVFL_HEAD = 0x48   # the header of a version-0x400 flow: up to the flowchart's pointer (its 0x28 points here)
HDR_NAME = 0x10    # u32: where the file's name is (in the string pool, not a relocated pointer)


def evfl_rebase_append(original, rewritten, name="flow.rewritten"):
    """(result, changed, appended): a flow rewritten whole (re-serialized: every structure moved) re-expressed
    append-only. The original is kept; the rewritten flow's data (all but its header and its relocation table) is
    appended after it with every pointer its table names moved by the same amount; the header's pointers and its
    name offset point into it; a new table names them.

    What it proves: the game's bytes the rewrite kept come from the player's file (copied by `write`), and only the
    moved pointers and the real changes are stored. What it does not: the appended copy is one structure as long as
    the whole flow, so the ledger does not say *which* structures are new or altered; the plan's step 4 wants those
    named, which needs a flow-aware writer (FlowAppend). Use it to measure, and as the fallback a reviewer may refuse."""
    o, r = bytes(original), bytes(rewritten)
    po, pr = relt_pointers(o), relt_pointers(r)
    if po is None or pr is None:
        raise Refused(["not two event flows with relocation tables"])
    tr = struct.unpack_from("<I", r, HDR_RELT)[0]
    hp_o = [p for p in po if p < EVFL_HEAD]
    hp_r = [p for p in pr if p < EVFL_HEAD]
    if hp_o != hp_r:
        raise Refused(["the two headers' pointer slots differ"])
    if struct.unpack_from("<Q", r, 0x28)[0] != EVFL_HEAD:
        raise Refused(["the rewritten flow's data does not start at 0x%x" % EVFL_HEAD])
    fa = FlowAppend(o)
    base = fa.next_offset(8) - EVFL_HEAD
    data = bytearray(r[EVFL_HEAD:tr])
    body_ptrs = [p for p in pr if p >= EVFL_HEAD]
    for p in body_ptrs:
        if p + 8 > tr:
            raise Refused(["a pointer slot past the rewritten flow's data"])
        v = struct.unpack_from("<Q", r, p)[0]
        if v:
            if v < EVFL_HEAD or v > tr:
                raise Refused(["a pointer (at %d) outside the rewritten flow's data" % p])
            struct.pack_into("<Q", data, p - EVFL_HEAD, v + base)
    for p in hp_r:
        v = struct.unpack_from("<Q", r, p)[0]
        nv = v + base if v else 0
        if o[p:p + 8] != struct.pack("<Q", nv):
            fa.set_pointer("header.ptr_0x%x" % p, p, nv, "the header points into the appended flow")
    (nm,) = struct.unpack_from("<I", r, HDR_NAME)
    fa.set("header.name_offset", HDR_NAME, struct.pack("<I", nm + base), "the file's name, in the appended flow")
    for j in range(8, EVFL_HEAD):   # (any other header byte the rewrite changed: a count, a flag)
        if HDR_NAME <= j < HDR_NAME + 4 or HDR_RELT <= j < HDR_SIZE + 4 or any(q <= j < q + 8 for q in hp_r):
            continue
        if o[j] != r[j]:
            fa.set("header.0x%x" % j, j, r[j:j + 1], "the rewritten flow's header byte")
    fa.append(name, bytes(data), "the rewritten flow's data, every pointer moved by %d" % base,
              pointers=[p - EVFL_HEAD for p in body_ptrs])
    return fa.finish()


# ---------------------------------------------------------------- command line

def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--original", required=True)
    ap.add_argument("--result", required=True)
    ap.add_argument("--places", required=True, help='JSON {"changed": [...], "appended": [...]}')
    ap.add_argument("--target", required=True, help="the game path, e.g. Event/EventFlow/Foo.bfevfl.zs")
    ap.add_argument("--out", required=True)
    ap.add_argument("--ledger", required=True)
    ap.add_argument("--corpus", nargs="*", default=[])
    ap.add_argument("--min-copy", type=int, default=MIN_COPY)
    ap.add_argument("--max-stored", type=int)
    ap.add_argument("--romfs", help="the game's romfs folder: check the stored bytes against the whole game "
                                    "(write_checked; one pass of every game file a round)")
    ap.add_argument("--workers", type=int, default=2)
    a = ap.parse_args(argv)
    rd = lambda p: open(p, "rb").read()
    pl = json.loads(rd(a.places))
    corpus = [(os.path.basename(c), rd(c)) for c in a.corpus]
    try:
        if a.romfs:
            [(patch, ledger, rep)] = write_checked(
                [(rd(a.original), rd(a.result), a.target, pl.get("changed", ()), pl.get("appended", ()), corpus)],
                a.romfs, workers=a.workers, log=print, min_copy=a.min_copy, max_stored_total=a.max_stored)
        else:
            patch, ledger, rep = write(rd(a.original), rd(a.result), a.target, pl.get("changed", ()),
                                       pl.get("appended", ()), corpus, min_copy=a.min_copy,
                                       max_stored_total=a.max_stored)
    except Refused as e:
        print("REFUSED:")
        for r in e.reasons:
            print("  - " + r)
        return 1
    with open(a.out, "wb") as f:
        f.write(patch)
    with open(a.ledger, "w", encoding="utf-8") as f:
        json.dump(ledger, f, indent=1)
    print("stored %d bytes, patch %d bytes, %d ops%s" % (rep["stored"], rep["patch_bytes"], rep["ops"],
                                                       "".join("\n  warning: " + w for w in rep["warnings"])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
