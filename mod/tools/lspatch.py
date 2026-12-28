"""Asset patches (Longshot's `.lspatch`, docs/modding/lspatch.md) written so that **no stored run of 16 bytes or more
also occurs in the game's file** (16 bytes is the format's matching unit).

`mod asset diff` (content::binpatch::make) indexes the original by its *aligned* 16-byte blocks, one block a hash slot:
a run of 16 to 30 bytes that sits across two blocks of the original, or a block whose slot an equal or colliding one
took, is not found, and is stored. This writer indexes every 16-byte window of the original (every offset), so at each
byte of the result it either copies (the longest match from the original, ties to the copy that goes on where the last
one stopped) or stores that byte only when the 16 bytes starting at it occur nowhere in the original. Every stored byte
therefore starts a window the original lacks: no stored run of 16 or more is in the original; and where two stored
stretches, stored end to end, would make such a run across their join, the join is moved (`_across`). Any diff in the format's
ops is valid (lspatch.md, "Making one"); Longshot reads it as its own.

    make(original, result) -> patch bytes          apply(original, patch) -> result bytes (every check of lspatch.md)
    parse(patch) -> (head dict, ops [(add, copy, from)], added bytes)

Needs `zstandard` (the body is one zstd frame without a dictionary).
"""
import hashlib
import struct

import zstandard

MAGIC = b"LSPATCH\0"
VERSION = 1
HEAD = 100
BLOCK = 16
RESULT_MAX = 256 << 20
WINDOW_MAX = 8 << 20
BIG = 4 << 20   # (an original past this is searched with bytes.find, not indexed by every window: memory)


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
    return (n << 1) ^ (n >> 63) if n < 0 else n << 1


def _ext(a, i, b, j):
    """bytes a[i:] and b[j:] have in common, from their start"""
    n = 0
    lim = min(len(a) - i, len(b) - j)
    for step in (4096, 256, 32, 4, 1):
        while n + step <= lim and a[i + n:i + n + step] == b[j + n:j + n + step]:
            n += step
    return n


class _Index:
    def __init__(self, original):
        self.o = original
        self.big = len(original) > BIG
        if not self.big:
            ix = {}
            for i in range(len(original) - BLOCK + 1):
                ix.setdefault(original[i:i + BLOCK], []).append(i)
            self.ix = ix

    def has(self, w):
        return (w in self.ix) if not self.big else (w in self.o)

    def candidates(self, w, prefer):
        """offsets of the original holding window w: `prefer` first when it is one, then the others (at most 64)"""
        if not self.big:
            c = self.ix.get(w)
            if not c:
                return []
            if len(c) > 64:
                c = c[:64]
            return ([prefer] + c) if prefer is not None and self.o[prefer:prefer + BLOCK] == w else c
        out = []
        if prefer is not None and self.o[prefer:prefer + BLOCK] == w:
            out.append(prefer)
        at = self.o.find(w)
        while at >= 0 and len(out) < 16:
            out.append(at)
            at = self.o.find(w, at + 1)
        return out


def _ops(original, result):
    """[(add_len, copy_len, copy_from)] and the added bytes, greedy longest match at every byte"""
    ops, added = [], bytearray()
    rlen = len(result)
    ix = _Index(original) if len(original) >= BLOCK else None
    pos = pending = 0
    last_end = 0
    while pos + BLOCK <= rlen and ix is not None:
        w = result[pos:pos + BLOCK]
        best, best_len = None, 0
        for s in ix.candidates(w, last_end):
            n = BLOCK + _ext(original, s + BLOCK, result, pos + BLOCK)
            if n > best_len:
                best, best_len = s, n
        if best is None:
            pos += 1
            continue
        ops.append((pos - pending, best_len, best))
        added += result[pending:pos]
        pos += best_len
        pending = pos
        last_end = best + best_len
    if pending < rlen:
        ops.append((rlen - pending, 0, None))
        added += result[pending:]
    if ix is not None:
        ops = _across(ops, result, ix)
    return ops, _added(ops, result)


def _added(ops, result):
    out, at = bytearray(), 0
    for add, copy, _ in ops:
        out += result[at:at + add]
        at += add + copy
    return bytes(out)


def _across(ops, result, ix):
    """The added bytes are stored end to end: two stored stretches side by side may make, across the copy between
    them, 16 bytes that are in the original. Each such join is moved: the copy's first byte is stored at the end of
    the stretch before it (a window starting in that stretch was already found to be nowhere in the original, so the
    stretch stays clean), until no window of the stored bytes is in the original. Where no such step helps, the copy is
    made whole again and parted by a byte or a few stored from within it (`_parted`)."""
    ops, whole = list(ops), list(ops)
    for _ in range(64 * len(ops) + 64):
        added = _added(ops, result)
        ends, x = [], 0
        for k, (add, copy, _) in enumerate(ops):
            x += add
            if copy:
                ends.append((x, k))
        bad = None
        for b, k in ends:
            for i in range(max(0, b - BLOCK + 1), min(b, len(added) - BLOCK + 1)):
                if ix.has(added[i:i + BLOCK]):
                    bad = k
                    break
            if bad is not None:
                break
        if bad is None:
            for i in range(len(added) - BLOCK + 1):   # (none by construction: checked, not assumed)
                if ix.has(added[i:i + BLOCK]):
                    raise ValueError("a stored run of 16 bytes is in the original at stored byte %d" % i)
            return ops
        add, copy, frm = ops[bad]
        if copy <= 1:
            ops[bad:bad + 1] = whole[bad:bad + 1] = _parted(ops, whole[bad], bad, result, ix)
            continue
        ops[bad] = (add + 1, copy - 1, frm + 1)
    raise ValueError("the joins of stored bytes did not settle")


def _parted(ops, op, k, result, ix):
    """the op `op` (as it was before its copy was shortened), the k-th of `ops`, as two: its copy parted by 1 to 4 bytes
    stored from within it, which no window over the stretches beside them has in common with the original"""
    add, copy, frm = op
    added = _added([*ops[:k], op, *ops[k + 1:]], result)
    b = sum(o[0] for o in ops[:k]) + add
    start = sum(o[0] + o[1] for o in ops[:k]) + add
    for n in range(1, 5):
        for at in range(1, copy - n):
            near = added[max(0, b - BLOCK + 1):b] + result[start + at:start + at + n] + added[b:b + BLOCK - 1]
            if not any(ix.has(near[i:i + BLOCK]) for i in range(len(near) - BLOCK + 1)):
                return [(add, at, frm), (n, copy - at - n, frm + at + n)]
    raise ValueError("a join of stored bytes could not be moved off the original's bytes")


def make(original, result, level=19):
    if len(original) > RESULT_MAX or len(result) > RESULT_MAX:
        raise ValueError("over the format's 256 MiB")
    ops, added = _ops(original, result)
    stream = bytearray()
    last_end = 0
    for add, copy, frm in ops:
        _varint(stream, add)
        _varint(stream, copy)
        if copy:
            _varint(stream, _zigzag(frm - last_end))
            last_end = frm + copy
    if len(stream) > len(result) + 64:   # (cannot happen: every op makes 16 bytes or more but the last)
        raise ValueError("op stream past the format's bound")
    body = bytearray()
    _varint(body, len(stream))
    body += stream
    body += added
    # (zstd sizes the window to the body, the content size known: within WINDOW_MAX, 8 MiB, at any level)
    frame = zstandard.ZstdCompressor(level=level, write_content_size=True, write_checksum=True).compress(bytes(body))
    head = (MAGIC + struct.pack("<IQQ", VERSION, len(original), len(result)) + hashlib.sha256(original).digest()
            + hashlib.sha256(result).digest() + struct.pack("<Q", len(frame)))
    assert len(head) == HEAD
    patch = head + frame
    if apply(original, patch) != result:
        raise ValueError("the patch made does not make the result")
    return patch


def _read_varint(b, i):
    v = shift = 0
    for k in range(10):
        if i >= len(b):
            raise ValueError("varint past the end")
        c = b[i]
        i += 1
        v |= (c & 0x7F) << shift
        shift += 7
        if not c & 0x80:
            return v, i
    raise ValueError("varint over 10 bytes")


def parse(patch):
    if patch[:8] != MAGIC:
        raise ValueError("not an asset patch")
    version, olen, rlen = struct.unpack_from("<IQQ", patch, 8)
    if version != VERSION:
        raise ValueError("version %d" % version)
    osha, rsha = patch[28:60], patch[60:92]
    (blen,) = struct.unpack_from("<Q", patch, 92)
    if HEAD + blen != len(patch) or olen > RESULT_MAX or rlen > RESULT_MAX:
        raise ValueError("corrupt head")
    frame = patch[HEAD:]
    fp = zstandard.get_frame_parameters(frame)
    if fp.window_size > WINDOW_MAX:
        raise ValueError("window over 8 MiB")
    d = zstandard.ZstdDecompressor().decompressobj()
    body = d.decompress(frame)
    if d.unused_data or not d.eof:
        raise ValueError("bytes after the frame, or a frame cut short")
    ops_len, i = _read_varint(body, 0)
    if ops_len > rlen + 64 or i + ops_len > len(body):
        raise ValueError("op stream too long")
    end = i + ops_len
    ops, last_end = [], 0
    while i < end:
        add, i = _read_varint(body, i)
        copy, i = _read_varint(body, i)
        frm = None
        if copy:
            z, i = _read_varint(body, i)
            frm = last_end + ((z >> 1) ^ -(z & 1))
            last_end = frm + copy
        if not add and not copy:
            raise ValueError("an op that makes nothing")
        ops.append((add, copy, frm))
    if i != end:
        raise ValueError("op stream ends inside an op")
    return {"original_len": olen, "result_len": rlen, "original_sha256": osha, "result_sha256": rsha}, ops, body[end:]


def apply(original, patch):
    head, ops, added = parse(patch)
    if len(original) != head["original_len"] or hashlib.sha256(original).digest() != head["original_sha256"]:
        raise ValueError("made from another version of the file")
    out, a = bytearray(), 0
    for add, copy, frm in ops:
        if a + add > len(added):
            raise ValueError("added bytes run out")
        out += added[a:a + add]
        a += add
        if copy:
            if frm < 0 or frm + copy > len(original):
                raise ValueError("copy outside the original")
            out += original[frm:frm + copy]
        if len(out) > head["result_len"]:
            raise ValueError("result too long")
    if a != len(added):
        raise ValueError("added bytes left over")
    if len(out) != head["result_len"] or hashlib.sha256(out).digest() != head["result_sha256"]:
        raise ValueError("the result is not the one named")
    return bytes(out)
