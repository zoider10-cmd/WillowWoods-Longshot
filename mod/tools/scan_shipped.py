"""The whole-game scan of what Way 2 would ship: nothing shipped holds the game's own bytes or text
(preparation plan 1219, step 2's tool and step 4's patch rules; reviews claude-prep-plan and claude-prep-plan2).

    python -I mod/tools/scan_shipped.py --shipped <staging folder | .lsmod | .zip> --romfs <the game's romfs folder>
        [--ledgers <folder of patch ledgers>] [--alias TO=FROM ...] [--exclude 'test/*' ...] [--json <report.json>]
        [--workers 2]
        [--min-run 16] [--short-run 12] [--words 8] [--words-info 5] [--patches-only] [--no-text]
        [--prose-policy strict|review --handwritten <list of tracked shipped paths>]

It reads the game's files where they are (read only) and copies nothing anywhere. Its report holds counts, file
names, offsets and lengths: never the game's bytes or text. Exit status 0 when every check passes, 1 when one fails,
2 on bad input.

## What it checks

1. **Bytes.** Every shipped file, raw and decoded (zstd frames decompressed; a `.lspatch` raw less its head's fixed
   bytes (`PATCH_FIXED`, owner 12-20), and its stored bytes as one joined stream from `lspatch.parse`; every JSON string; every TS/JS string literal with an escape in it), against
   every file of the game's RomFS, decoded (`.zs` decompressed with the game's dictionaries, archives read as they
   are, and a SARC member that is itself zstd decompressed too). **A run of `--min-run` (16) bytes or more that
   occurs anywhere in the game fails.** Each hit is confirmed by comparing bytes. Runs of `--short-run` (12) to 15
   bytes with at least 6 different byte values are counted for review, not failed (by a bit filter, not compared
   byte for byte: about 0.3% of that count may be false). Every match is sorted into
   low-diversity (2 or fewer byte values), name (letters, digits, `_./:-` only), text, UTF-16 text and binary: no
   kind is exempt but names, by this rule alone (the actor, file, flag and map names our code must mention):
   **a name run passes** when (a) every shipped place of each of its 16-byte windows lies in our text (a text file
   as written, its JSON strings or its string literals: never a patch's stored bytes, a decoded file or an archive
   member) inside one identifier token (`[A-Za-z0-9_./-]`, no spaces, at most 64 bytes) that our code names (a
   token of a shipped TS/JS/Python file, or a `/`-part of one) or that a `--names` list names; and (b) the game
   holds it as a string: the identifier token around it there (255 bytes at most) has a NUL, a delimiter or the
   file's edge on each side, or a length byte (u8 or u16 LE) before it whose string holds the run. Anything else
   (text with spaces, binary, a run inside binary data or inside a longer token) still fails. The report counts the
   allowed runs per rule (`names_allowed`: "our code", "allow-list", "patch allow-list"), never the names;
   `--names-candidates` writes, for the list's reviewer, our own tokens that failed only for want of a listing. The
   list: one name a line, `# reason` after it; a line that is anything but one identifier is a problem (fails).
   **A game name a patch must store** (owner 12-20: a text a fix adds to a story flow whose own copy lacks it) passes
   only by a list line `NAME @ GAME/PATH [GAME/PATH ...]  # reason`: each game path in full (no wildcard), a reason
   required. Such a run passes when every shipped place of each of its windows lies in a patch of a listed path (its
   stored bytes, or its file as shipped), inside the pascal strings of the names listed for it (a u16 length, the
   name, a NUL; with the zero bytes beside it, two before and one after at most; touching ones merged: `name_spans`),
   and every identifier stretch of
   the run is held by the game as a string (as (b) above). A name listed so is no name for our text, nor the reverse.
   **Only places in patches count for that rule** (owner 12-20 ~10:50, option (a)): a place of the same bytes in our
   own shipped source (any stream that is no patch: src/*.ts, data/*.json, ...) is passed over there, and judged
   instead by the rule for our text above, as if the patch were not there (`source_rule`: each stretch of the run
   with a source place passes only as a name our code or the list names, held by the game as a string). A run with
   no place in a patch is judged as before.
   **One exception, per name** (owner 12-20 ~09:20, widened ~10:40): a line may end `also-in: voice-filenames`,
   `also-in: sound-filenames` or both (before its `#`), and only then, a stretch the game holds inside a voice file
   name (a NUL-ended `<region><lang>_EventFlowMsg-_...--...` string of a decoded `Voice/Resource/*.bars.zs` BARS
   file) or a sound archive's track name (the name an AMTA entry of a decoded `Sound/Resource/*.bars.zs` BARS file's
   own table points to), not a string of its own there, also passes, when every shipped window of the run lies in a
   name flagged for that kind. No other kind, no wildcard, no global switch.
2. **Whole files.** The SHA-256 of every shipped file (raw, decoded, and each patch's result) against every game
   file's (raw, decoded, and each SARC member's). Any equal pair fails.
3. **Text.** The game's message files (`Mals/*.sarc.zs`, every MSBT, UTF-8 and UTF-16LE, control tags removed) are
   split into words. **A run of `--words` (8) words or more that a shipped text file also has fails**; runs of
   `--words-info` (5) to 7 words are listed for review. Also, as review items only: shipped text runs of 8 or more
   characters found in the game's text, which is how the game stores it (UTF-16LE): the plan's UTF-16LE pass. (A
   byte rule over UTF-16LE would flag every shared 8-letter word; the 8-word rule is the gate.) The shipped texts
   are each text file as written, and each JSON string and TS/JS string literal its escapes change (`\\u0020` for
   a space), decoded, one by one. Every maximal run is found and confirmed word by word in the text that holds it;
   each failing run names that text and the word it starts at there. **A scan that compared against nothing
   fails** (`coverage_problems`): no game files or bytes scanned, no message files, no game strings, or a message
   archive that could not be read.
4. **Each `.lspatch`** (story flows `Event/EventFlow/*.bfevfl.zs` and the small patches are counted apart):
   - `source`: it targets the game file at its path: the length and SHA-256 in its head are the decoded file's.
     A patch that cannot be read (cut short, damaged) fails every rule.
   - `prefix`: the result keeps the game's whole original length byte for byte, except at changed fields its
     ledger names, each with the original and the new value it holds, and its moved ranges. A result shorter than the
     original fails. **A moved range** (owner 12-20) is "copy the player's own bytes `from`..`from + size` to
     `offset`": the result holds exactly the original's bytes from `from` there, it moves (`from` is not `offset`),
     lies inside both files, and the patch stores **none** of its bytes (the `ledger` rule: a stored byte inside one
     fails; its budget is 0). Any other game data moved or copied into the original's length is a difference outside
     every named place and fails. A changed field may then lie inside moved bytes, with its own `from` naming the
     original's bytes it replaces (its `old`).
   - `ledger`: every stored byte (from `lspatch.parse`) lies in a named place of the ledger: (i) inside an appended
     structure, (ii) inside a changed field, (iii) a neighbour within 15 bytes of (i) or (ii) that the patch writer
     could not copy (the 16 bytes starting at it occur nowhere in the original), or (iv) up to 7 alignment bytes
     after an appended structure. Every byte of the result past the original's length lies in a structure or its
     alignment. Two structures with the same bytes fail. No ledger: fails.
   - `relocation` (event flows only): the original's relocation table is kept in place (unused), the header points at
     a new table that starts at or past the original's length, is the last thing in the file, and the header's size
     is the file's. A flow that did not grow keeps its table where it was.
   - `budget`: the stored bytes are within the sum of the named places (structures + fields + 15-byte neighbours +
     7 alignment bytes each), and each place within its own share; a ledger entry may set a lower `max_stored`.
   - `scan`: none of its stored bytes is a run of the game's (rule 1).
   Diagnostics given without a ledger: bytes of the original-length part that differ, and stored bytes there that
   are more than 15 bytes from any difference (unchanged game bytes stored).

## `--prose-policy review` (opt-in; the default, `strict`, is all of the above)

Pending the owner's policy: English in our own hand-written source and docs is
judged by the word pass, the rest stays strict. A shipped file is hand-written when a `--handwritten` list (the
paths tracked in git source; required) names it, it is not under `data/`, no patch or packed file, valid UTF-8
without NUL, and has no generated-file header: never by extension alone. A byte run of kind text with a space whose
every shipped place (each `--min-run` window's) lies in such a file as written, in a doc (`.md`/`.txt`/`.rst` or no
extension) or inside a comment a linear tokenizer finds in Python or JS/TS source (strings, CRLF
continuations, templates and code stay strict; TSX/JSX, HTML and every other kind of file stay strict whole), is
counted under `prose_review` (runs, and per file) instead of failing, but only when the word pass
read the whole game's text (no coverage problem, no `--no-text`, no `--limit`) and found no run of `--words` words
in any file that holds it. Everything else fails as before: binary, names outside the allow-list, game data,
generated files, patches, string literals, decoded streams, and every run when coverage is short.

## The ledger (a sidecar the patch maker writes; never shipped)

One JSON file per patch at `<ledgers>/<game path>.ledger.json` (the game path as the patch names it, e.g.
`Event/EventFlow/Foo.bfevfl.zs.ledger.json`). Offsets are in the decoded result; values are hex.

    {"format": "way2-lspatch-ledger", "version": 1,
     "target": "Event/EventFlow/Foo.bfevfl.zs",
     "source": {"length": 12345, "sha256": "<hex of the decoded original>"},
     "changed": [{"name": "header.relocation_table", "offset": 24, "size": 4, "old": "<hex>", "new": "<hex>",
                  "why": "points at the new table"}],
     "appended": [{"name": "events", "offset": 12352, "size": 1600, "align": 8, "max_stored": 1600}],
     "moved": [{"name": "data", "offset": 1056, "size": 9000, "from": 1000, "why": "the members, 56 bytes on"}]}

`old` holds a few bytes of the game's file: the ledger stays on this PC, beside the private build, like the game's
files. `appended` structures may overlap nothing and lie at or past the original's length; `changed` fields lie
inside it (or, with a `from`, inside the result). Every field shown is required but `why`, `align`, `max_stored` and
the whole `moved` list (a moved range needs `from`, and has no `align` or `max_stored`): `format` and `version` exactly as
shown, `target` the patch's game path, `source` the patch head's original, `old`/`new` `size` bytes of hex, names
not empty and each used once. A ledger missing any of it is not valid, and fails the `ledger` and `budget` rules.

## Speed and memory

The shipped side is small: every 8-byte window of it goes in one set, every 16-byte window in a sorted array of
(hash, offset) numbers. The game side is streamed once: each decoded file is read as 8-byte words at every 4th offset
(C speed), and a word that is in the set is checked where it lies, its 16-byte windows found by binary search and
compared byte for byte. A match is grown along the first shipped place found: its length is a lower bound.
Every run of 12 bytes or more holds such a word, so the scan is exact for runs of 16 except one blind spot, written
down: a run whose sampled words are all low-diversity (2 or fewer byte values; those are left out of the set, or
zero padding would match everywhere) is missed. Workers (default 2) each hold the set and the array; building them
takes a worker about 20 s and 1 GB at its peak for 14 MB of shipped streams, then about 0.4 GB.
"""
import argparse
import array
import bisect
import fnmatch
import hashlib
import io
import json
import os
import re
import struct
import sys
import time
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import lspatch  # noqa: E402  (mod/tools/lspatch.py: the format's parser and applier)
import zstandard  # noqa: E402

ZSTD = b"\x28\xb5\x2f\xfd"
EVFL = b"BFEVFL\0\0"
NEAR = 15          # a stored neighbour may sit this far from a named place
ALIGN_MAX = 7      # alignment bytes after an appended structure, at most
SHORT_DIVERSE = 6  # a short (12-15 byte) match is counted for review only with this many different byte values
GROW_CAP = 1 << 16
NAME_BYTES = frozenset(b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_./:-")
TEXT_EXT = (".ts", ".tsx", ".js", ".mjs", ".json", ".md", ".toml", ".txt", ".html", ".css", ".yml", ".yaml")
CODE_EXT = (".ts", ".tsx", ".js", ".mjs", ".py")   # (our code: its identifier tokens are names we mention)
IDENT = frozenset(b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_./-")
IDENT_RE = re.compile(rb"[A-Za-z0-9_./-]+")
DELIM = frozenset(b"\0\t\n\r \"',:;=()[]{}<>|@#?&!*+%$^~`\\")
NAME_MAX = 64         # a shipped name token, at most
GAME_NAME_MAX = 255   # the game's string that holds a name run, at most
# A `NAME @ PATH also-in: KIND [KIND]  # reason` line (owner 12-20 ~09:20 voice, ~10:40 sound; for one name only): that
# listed name may also match where the game holds it inside the named kinds of longer game string, never anywhere
# else (in_voice_file_name, in_sound_file_name)
ALSO_IN = "also-in:"
ALSO_IN_KINDS = frozenset({"voice-filenames", "sound-filenames"})
DOC_EXT = (".md", ".txt", ".rst")   # (--prose-policy review: docs, where no string is shipped as text; else code)
GENERATED = re.compile(rb"(?i)auto-?generated|@generated|generated by|generated file|do not edit")


# ---------------------------------------------------------------- the game's files: zstd, SARC, MSBT

def load_dicts(romfs):
    """{dict id: ZstdCompressionDict} from Pack/ZsDic.pack.zs (a SARC of zstd dictionaries); {} without one"""
    path = os.path.join(romfs, "Pack", "ZsDic.pack.zs")
    out = {}
    try:
        with open(path, "rb") as f:
            raw = zstandard.ZstdDecompressor().decompressobj().decompress(f.read())
    except (OSError, zstandard.ZstdError):
        return out
    for _, data in sarc_members(raw) or ():
        if data[:4] == b"\x37\xa4\x30\xec" and len(data) >= 8:
            out[struct.unpack_from("<I", data, 4)[0]] = zstandard.ZstdCompressionDict(
                data, dict_type=zstandard.DICT_TYPE_FULLDICT)
    return out


def unzstd(data, dicts):
    """the decoded bytes of a zstd frame (the game's own dictionary when the frame names one)"""
    try:
        did = zstandard.get_frame_parameters(data).dict_id
    except zstandard.ZstdError as e:
        raise ValueError("not a zstd frame: %s" % e)
    tries = [dicts[did]] if did and did in dicts else ([None] if not did else list(dicts.values()))
    for d in tries:
        try:
            z = zstandard.ZstdDecompressor(dict_data=d) if d is not None else zstandard.ZstdDecompressor()
            return z.decompressobj().decompress(data)
        except zstandard.ZstdError:
            continue
    raise ValueError("could not be decompressed")


def sarc_members(b):
    """[(name, bytes)] of a SARC archive, or None when b is not one (bounded by b's size)"""
    if len(b) < 0x20 or b[:4] != b"SARC":
        return None
    try:
        hsize, bom = struct.unpack_from("<HH", b, 4)
        if bom != 0xFEFF:
            return None
        (data_off,) = struct.unpack_from("<I", b, 0x0C)
        at = hsize
        if b[at:at + 4] != b"SFAT":
            return None
        fat_h, count = struct.unpack_from("<HH", b, at + 4)
        nodes = at + fat_h
        names_at = nodes + count * 16
        if b[names_at:names_at + 4] != b"SFNT":
            return None
        (nt_h,) = struct.unpack_from("<H", b, names_at + 4)
        names = names_at + nt_h
        out = []
        for k in range(count):
            _, attr, start, end = struct.unpack_from("<IIII", b, nodes + k * 16)
            name = ""
            if attr >> 24:
                n0 = names + (attr & 0xFFFFFF) * 4
                n1 = b.find(b"\0", n0)
                name = b[n0:n1 if n1 >= 0 else len(b)].decode("utf-8", "replace")
            if not (0 <= start <= end and data_off + end <= len(b)):
                return None
            out.append((name, b[data_off + start:data_off + end]))
        return out
    except struct.error:
        return None


def msbt_strings(b):
    """the strings of an MSBT message file, control tags taken out (each tag ends a word): [] when not one"""
    if len(b) < 0x20 or b[:8] != b"MsgStdBn":
        return []
    enc = b[0x0C]
    (nsec,) = struct.unpack_from("<H", b, 0x0E)
    at, out = 0x20, []
    for _ in range(nsec):
        if at + 16 > len(b):
            break
        magic, size = b[at:at + 4], struct.unpack_from("<I", b, at + 4)[0]
        data = at + 16
        if magic == b"TXT2" and data + 4 <= len(b):
            (count,) = struct.unpack_from("<I", b, data)
            offs = [struct.unpack_from("<I", b, data + 4 + 4 * i)[0] for i in range(min(count, (size - 4) // 4))]
            ends = offs[1:] + [size]
            for s, e in zip(offs, ends):
                if 0 <= s <= e <= size:
                    out.append(_msbt_text(b[data + s:data + e], enc))
        at = data + size
        at += (-at) % 16
    return out


def _msbt_text(raw, enc):
    if enc == 1:   # UTF-16: tags are 0x0E group type size params, 0x0F group type
        units = array.array("H")
        units.frombytes(raw[:len(raw) // 2 * 2])
        if sys.byteorder != "little":
            units.byteswap()
        chars, i, n = [], 0, len(units)
        while i < n:
            u = units[i]
            if u == 0x0E and i + 3 < n:
                i += 4 + units[i + 3] // 2
                chars.append(" ")
            elif u == 0x0F and i + 2 < n:
                i += 3
                chars.append(" ")
            elif u == 0:
                i += 1
            else:
                chars.append(chr(u))
                i += 1
        return "".join(chars).encode("utf-16-le", "surrogatepass").decode("utf-16-le", "replace")
    out, i, n = bytearray(), 0, len(raw)
    while i < n:
        c = raw[i]
        if c == 0x0E and i + 6 < n:
            i += 7 + struct.unpack_from("<H", raw, i + 5)[0]
            out += b" "
        elif c == 0x0F and i + 4 < n:
            i += 5
            out += b" "
        elif c == 0:
            i += 1
        else:
            out.append(c)
            i += 1
    return out.decode("utf-8", "replace")


# ---------------------------------------------------------------- the shipped side

def read_shipped(path, excludes):
    """[(name, bytes)] of what would ship: a folder's files, or a .zip/.lsmod's members"""
    out = []
    keep = lambda rel: not any(fnmatch.fnmatch(rel, e) for e in excludes)
    if os.path.isdir(path):
        for top, dirs, names in os.walk(path):
            dirs.sort()
            for n in sorted(names):
                full = os.path.join(top, n)
                rel = os.path.relpath(full, path).replace(os.sep, "/")
                if keep(rel):
                    with open(full, "rb") as f:
                        out.append((rel, f.read()))
    elif zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            for info in sorted(z.infolist(), key=lambda i: i.filename):
                if not info.is_dir() and keep(info.filename):
                    out.append((info.filename, z.read(info)))
    else:
        raise SystemExit("--shipped: %s is neither a folder nor a zip/.lsmod" % path)
    return out


_JS_STR = re.compile(r'"(?:[^"\\\n]|\\.)*"|\'(?:[^\'\\\n]|\\.)*\'|`(?:[^`\\]|\\.)*`', re.S)
_JS_ESC = re.compile(r"\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[0-7]{1,3}|.)", re.S)


def _js_unescape(s):
    def one(m):
        e = m.group(1)
        if e[0] == "u":
            return chr(int(e[2:-1] if e[1] == "{" else e[1:], 16))
        if e[0] == "x":
            return chr(int(e[1:], 16))
        if e[0] in "01234567":
            return chr(int(e, 8))
        return {"n": "\n", "r": "\r", "t": "\t", "b": "\b", "f": "\f", "v": "\v", "0": "\0"}.get(e, e)
    return _JS_ESC.sub(one, s)


def _js_literals(text):
    """every string-like piece of JS/TS/JSON source, read from every quote: a quote in a comment or a regex cannot
    swallow the real literal's opening quote (pieces overlap; catching more is the point). Linear: each match ends
    at the next quote of its kind (or line end)."""
    out = []
    for i, c in enumerate(text):
        if c in "\"'`":
            m = _JS_STR.match(text, i)
            if m:
                out.append(m.group(0))
    return out


class _Pairs(list):
    """a JSON object as every (key, value) pair it was written with: a duplicate key hides nothing"""


def _json_strings(v, out):
    if isinstance(v, str):
        out.append(v)
    elif isinstance(v, _Pairs):
        for k, x in v:
            out.append(k)
            _json_strings(x, out)
    elif isinstance(v, list):
        for x in v:
            _json_strings(x, out)


# The 4.2 patch head's fixed bytes (docs/modding/lspatch.md, "The head"; owner 12-20): the same in every
# patch Longshot reads, whatever the files. Magic and version (0-12), and the top halves of `original_len` (16-20)
# and `result_len` (24-28), zero in every patch because a reader refuses a length over 256 MiB. Nothing else of the
# head is fixed: the lengths' low halves (12-16, 20-24), the two SHA-256s and `body_len` stay in the scan.
PATCH_FIXED = ((0, lspatch.MAGIC + struct.pack("<I", lspatch.VERSION)), (16, bytes(4)), (24, bytes(4)))


def raw_parts(name, data):
    """[(file offset, bytes)] of a shipped file's raw bytes for the byte scan: the whole file, but for a `.lspatch`
    whose head holds every fixed byte (PATCH_FIXED), the file with those left out. A run is never joined across a
    left-out byte: the low halves of the lengths stand alone, 4 bytes each, under any run the scan reports, and a run
    that starts in the head and goes on past byte 28 is judged by its part from byte 28. A file without the name,
    the magic or any one of the fixed bytes is scanned whole."""
    if not name.endswith(".lspatch") or len(data) < lspatch.HEAD or any(
            data[at:at + len(b)] != b for at, b in PATCH_FIXED):
        return [(0, data)]
    parts, at = [], 0
    for lo, b in PATCH_FIXED:
        if lo > at:
            parts.append((at, data[at:lo]))
        at = lo + len(b)
    parts.append((at, data[at:]))
    return parts


def streams_of(name, data, dicts):
    """[(label, bytes)] to scan for one shipped file, its text (or None), its decoded SHA-256s, problems, and
    [(label, text)]: each JSON string or TS/JS string literal whose escapes change it, decoded, one by one (for the
    word pass: never joined, so separate values make no sentence), every duplicate JSON key's value kept, literals
    read from every quote (a quote in a comment or regex hides none), and the whole JS/TS/JSON source with only its
    escapes decoded (text in comments and regexes)"""
    out = [(name, part) if not at else (name, part, at) for at, part in raw_parts(name, data)]
    shas = []
    problems = []
    pieces = []
    text = None
    if name.endswith(".lspatch"):
        try:
            head, _, added = lspatch.parse(data)
            out.append((name + " [stored]", bytes(added)))
            shas.append(bytes(head["result_sha256"]))
        except (ValueError, struct.error, zstandard.ZstdError) as e:
            problems.append("%s: not a readable patch (%s)" % (name, e))
        return out, text, shas, problems, pieces
    if data[:4] == ZSTD:
        try:
            dec = unzstd(data, dicts)
            out.append((name + " [decoded]", dec))
            shas.append(hashlib.sha256(dec).digest())
            data = dec
        except ValueError as e:
            problems.append("%s: a zstd frame that does not decode (%s)" % (name, e))
    members = sarc_members(data)
    if members:
        for m, b in members:
            out.append(("%s [%s]" % (name, m), b))
            shas.append(hashlib.sha256(b).digest())
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        text = None
    if text is not None and "\0" in text:
        text = None
    if text is not None:
        low = name.lower()
        parsed = False
        if low.endswith(".json"):
            try:
                strs = []
                _json_strings(json.loads(text, object_pairs_hook=_Pairs), strs)
                parsed = True
            except (ValueError, RecursionError):
                pass   # (not plain JSON, e.g. with comments: its string literals are read as JS's below)
            if parsed:
                joined = "\n".join(s for s in strs if len(s.encode("utf-8")) >= 8)
                out.append((name + " [json strings]", joined.encode("utf-8", "surrogatepass")))
                if "\\" in text:
                    pieces += [(name + " [json strings]", s) for s in strs if s not in text]
        if not parsed and low.endswith((".json", ".ts", ".tsx", ".js", ".mjs")):
            label = name + (" [json strings]" if low.endswith(".json") else " [string literals]")
            lits = []
            seen = set()
            for lit in _js_literals(text):
                if "\\" in lit and lit not in seen:
                    seen.add(lit)
                    s = _js_unescape(lit[1:-1])
                    lits.append(s)
                    if s != lit[1:-1]:
                        pieces.append((label, s))
            if lits:
                out.append((label, "\n".join(lits).encode("utf-8", "surrogatepass")))
        if low.endswith((".json", ".ts", ".tsx", ".js", ".mjs")) and "\\" in text:
            # the whole source with only its escapes decoded: text in comments and regexes, and anything a
            # tokenizer could still misread, is word-scanned too
            whole = _js_unescape(text)
            if whole != text:
                pieces.append((name + " [unescaped]", whole))
    return out, text, shas, problems, pieces


class Shipped:
    """every stream to scan, end to end in one buffer (`blob`), with where each starts (`starts`) and, for a part of
    a file (`raw_parts`), the file offset it starts at (`bases`)"""

    def __init__(self, streams):
        self.labels, self.starts, self.bases = [], [], []
        parts, at = [], 0
        for s in streams:
            label, b = s[0], s[1]
            if len(b) < 8:
                continue
            self.labels.append(label)
            self.starts.append(at)
            self.bases.append(s[2] if len(s) > 2 else 0)
            parts.append(b)
            at += len(b)
        self.blob = b"".join(parts)
        self.ends = self.starts[1:] + [len(self.blob)]


def low_div(w):
    return len(set(w)) <= 2


def window_set(sh):
    """every 8-byte window of every stream (never across two), as little-endian ints, low-diversity ones left out"""
    keys = set()
    blob = sh.blob
    for s, e in zip(sh.starts, sh.ends):
        for off in range(8):
            m = (e - s - off) // 8
            if m > 0:
                a = array.array("Q")
                a.frombytes(blob[s + off:s + off + 8 * m])
                keys.update(a)
    if sys.byteorder != "little":
        keys = {int.from_bytes(k.to_bytes(8, "big"), "little") for k in keys}
    return {k for k in keys if len(set(k.to_bytes(8, "little"))) > 2}


def kind_of(b):
    if low_div(b):
        return "low-diversity"
    if all(c in NAME_BYTES for c in b):
        return "name"
    if len(b) >= 4 and all(b[i] == 0 for i in range(1, len(b) - 1, 2)) and all(32 <= b[i] < 127 for i in range(0, len(b), 2)):
        return "utf16-text"
    if all(32 <= c < 127 or c in (9, 10, 13) for c in b):
        return "text"
    return "binary"


# ---------------------------------------------------------------- the byte scan (workers)

_W = {}


def _init(blob, starts, ends, dicts_romfs, min_run, short_run, ship_shas, names=None, prose=None):
    _W["prose"] = prose   # (--prose-policy review: (eligible per stream, string spans per stream); else None)
    _W["prose_cache"] = {}
    _W["sh"] = (blob, starts, ends)
    _W["keys"] = None
    _W["dicts"] = load_dicts(dicts_romfs) if dicts_romfs else {}
    _W["min"], _W["short"] = min_run, short_run
    _W["shas"] = ship_shas
    _W["cache"] = {}
    _W["names"] = names or (frozenset(), frozenset(), ())   # (listed, our code's, nameable streams)
    _W["name_cache"] = {}
    _W["name_cache_src"] = {}   # (name_verdict's, patch places passed over: source_rule)
    _W["span_cache"] = {}
    _W["also_span_cache"] = {}


# ---------------------------------------------------------------- names (the allow-list)

def _token(b, s, e, lo, hi, cap):
    """(start, end) of the identifier token holding b[s:e] within [lo, hi), or None when b[s:e] is not all identifier
    bytes or the token is longer than cap"""
    if s >= e or e - s > cap or any(c not in IDENT for c in b[s:e]):
        return None
    while s > lo and b[s - 1] in IDENT:
        s -= 1
        if e - s > cap:
            return None
    while e < hi and b[e] in IDENT:
        e += 1
        if e - s > cap:
            return None
    return s, e


def game_bounded(g, x, n):
    """g[x:x + n] lies in a string of the game's, not in its binary data: the identifier token holding it is at most
    GAME_NAME_MAX bytes and has a NUL, a delimiter or the file's edge on each side, or a length byte (u8, or u16 LE)
    before it whose string holds the run"""
    t = _token(g, x, x + n, 0, len(g), GAME_NAME_MAX)
    if t is None:
        return False
    s, e = t
    if (s == 0 or g[s - 1] in DELIM) and (e == len(g) or g[e] in DELIM):
        return True
    for width in (1, 2):   # (a length-prefixed string: its length says where it ends, inside the token)
        if s >= width:
            ln = int.from_bytes(g[s - width:s], "little")
            if x + n <= s + ln <= e:
                return True
    return False


def name_verdict(r, skip_patches=False):
    """for a name run r found in the game: 'our code' or 'allow-list' when every shipped place of each of its
    --min-run windows lies in a nameable stream (our text: a text file as written, its JSON strings or string
    literals) inside an identifier token of NAME_MAX bytes or fewer that our code or the list names; else
    (stream, offset, the token when it is one that only lacks a listing, or None, why). `skip_patches` (source_rule
    only, owner 12-20 ~10:50 (a)): places in a patch are passed over, judged by patch_name_verdict already"""
    cache = _W["name_cache_src"] if skip_patches else _W["name_cache"]
    ps = _patch_streams() if skip_patches else None
    v = cache.get(r)
    if v is not None:
        return v
    listed, code, nameable = _W["names"][:3]
    name_max = _W["names"][3] if len(_W["names"]) > 3 else NAME_MAX
    blob, starts, ends = _W["sh"]
    idx, w = _W["index"], _W["min"]
    rule = "our code"
    v = None
    seen = set()
    for i in range(0, len(r) - w + 1):
        for at in idx.find_all(r[i:i + w]):
            if at in seen:
                continue
            k = bisect.bisect_right(starts, at) - 1
            if ps is not None and ps[k]:
                continue
            seen.add(at)
            ok = k < len(nameable) and nameable[k]   # (a library scan without names: no stream is nameable)
            t = _token(blob, at, at + w, starts[k], ends[k], name_max) if ok else None
            tok = blob[t[0]:t[1]] if t else None
            if tok is not None and tok in code:
                continue
            if tok is not None and tok in listed:
                rule = "allow-list"
                continue
            if tok is not None:
                why = "not listed"
            elif not ok:
                why = "not in our text"
            elif any(c not in IDENT for c in blob[at:at + w]):
                why = "not an identifier"
            else:
                why = "token over %d bytes" % name_max
            v = (k, at - starts[k], tok, why)
            break
        if v is not None:
            break
    if v is None:
        v = rule if seen else (-1, -1, None, "no shipped place")
    if len(cache) > 1 << 16:
        cache.clear()
    cache[r] = v
    return v


def code_names(files, name_max=NAME_MAX):
    """the identifier tokens (name_max bytes or fewer) of our code (the shipped TS/JS files), and each one's
    '/'-separated parts"""
    out = set()
    for name, data in files:
        if name.lower().endswith(CODE_EXT):
            for m in IDENT_RE.finditer(data):
                t = m.group(0)
                if len(t) <= name_max:
                    out.add(t)
                out.update(p for p in t.split(b"/") if p and len(p) <= name_max)
    return frozenset(out)


def _name_lines(paths, name_max=NAME_MAX):
    """(names for our text, {patch's game path: names for its stored bytes}, problems) of the --names files: one name a
    line, optionally followed by '# its reason'; a line that starts with '#' is a comment. A line is one identifier of
    name_max bytes or fewer, or `NAME @ GAME/PATH [GAME/PATH ...]  # reason` (owner 12-20, names): a game name a patch must store
    (a text the game's file lacks), allowed only in the stored bytes of the patches of those game paths, each named in
    full (no wildcard can be written: `*` and `?` are not identifier bytes), and only with a reason. Such a line may end
    `also-in: KIND [KIND]` (ALSO_IN_KINDS, each once; owner 12-20 ~09:20, ~10:40): that name alone may also match there
    (patch_name_verdict).
    Each game path maps to {name: frozenset of its also-in kinds}"""
    out, scoped, bad = set(), {}, []
    for p in paths:
        try:
            with open(p, encoding="utf-8") as f:
                lines = f.read().splitlines()
        except (OSError, UnicodeDecodeError) as e:
            bad.append("--names %s: cannot be read (%s)" % (p, e))
            continue
        for n, line in enumerate(lines, 1):
            body, hash_, reason = line.partition("#")
            s = body.strip()
            if not s:
                continue
            name, at, where = s.partition("@")
            name = name.strip().encode("utf-8")
            if not IDENT_RE.fullmatch(name) or len(name) > name_max:
                bad.append("--names %s line %d is not an identifier of %d bytes or fewer" % (os.path.basename(p), n,
                                                                                          NAME_MAX))
                continue
            if not at:
                out.add(name)
                continue
            paths_ = where.split()
            also = frozenset()
            if ALSO_IN in paths_:   # (`also-in: KIND [KIND]`: one narrow exception the owner approved for this one name)
                i = paths_.index(ALSO_IN)
                kinds = paths_[i + 1:]
                also = frozenset(kinds)
                if (paths_.count(ALSO_IN) != 1 or not kinds or len(also) != len(kinds)
                        or not also <= ALSO_IN_KINDS):
                    bad.append("--names %s line %d: '%s' is followed by one of %s, last before '#'" % (
                        os.path.basename(p), n, ALSO_IN, ", ".join(sorted(ALSO_IN_KINDS))))
                    continue
                paths_ = paths_[:i]
            if not paths_ or not all(IDENT_RE.fullmatch(x.encode("utf-8")) and "/" in x for x in paths_):
                bad.append("--names %s line %d: '@' is not followed by game paths (each in full)" % (
                    os.path.basename(p), n))
                continue
            if not hash_ or not reason.strip():
                bad.append("--names %s line %d: a name for a patch's stored bytes needs '# its reason'" % (
                    os.path.basename(p), n))
                continue
            for x in paths_:
                d = scoped.setdefault(x, {})
                d[name] = d.get(name, frozenset()) | also
    return frozenset(out), scoped, bad


def read_names(paths, name_max=NAME_MAX):
    """(the names the --names files list for our text, problems): see _name_lines"""
    out, _, bad = _name_lines(paths, name_max)
    return out, bad


def read_patch_names(paths, name_max=NAME_MAX):
    """({patch's game path: {name its stored bytes may hold: its also-in kinds}}, problems): the `NAME @ PATH` lines
    (_name_lines)"""
    _, scoped, bad = _name_lines(paths, name_max)
    return scoped, bad


def patch_rel(name):
    """the game path a shipped `.lspatch` (or its ' [stored]' stream) patches: what follows 'romfs/', less the suffix"""
    name = name.split(" [", 1)[0]
    rel = name[name.index("romfs/") + 6:] if "romfs/" in name else name
    return rel[:-len(".lspatch")] if rel.endswith(".lspatch") else rel


def pascal(name):
    """a name as a story flow stores a text: its length (u16 LE), its bytes, a NUL"""
    return struct.pack("<H", len(name)) + name + b"\0"


def name_spans(b, lo, hi, names):
    """[(start, end)] in b[lo:hi] of the listed names' pascal strings (pascal()), each with the zero bytes beside it
    (two at most before its length: the text before's NUL and its 2-byte alignment; one at most after its NUL: the
    next text's alignment), merged where they touch"""
    found = []
    for nm in names:
        p = pascal(nm)
        at = b.find(p, lo, hi)
        while at >= 0:
            s, e = at, at + len(p)
            while s > max(lo, at - 2) and b[s - 1] == 0:
                s -= 1
            if e < hi and b[e] == 0:
                e += 1
            found.append((s, e))
            at = b.find(p, at + 1, hi)
    found.sort()
    out = []
    for s, e in found:
        if out and s <= out[-1][1]:
            out[-1][1] = max(out[-1][1], e)
        else:
            out.append([s, e])
    return [tuple(x) for x in out]


def also_in(names, kind):
    """the names of a patch's reviewed names (a {name: its `also-in:` kinds} dict, or a plain set: none flagged) that
    carry the `also-in: kind` flag"""
    if not isinstance(names, dict):
        return frozenset()
    return frozenset(nm for nm, kinds in names.items() if kind in kinds)


# A voice file name as the game's voice archives hold it (owner 12-20 ~09:20, `also-in: voice-filenames`): in a
# decoded BARS file under Voice/ (never a pack member), a string `<region><lang>_EventFlowMsg-_<flow>--<line>`
# (e.g. `USen_EventFlowMsg-_<flow>--<flow>_Text_003_b`) ended by a NUL: the name of one recorded line. The bytes
# before such a name are the archive's binary hashes and offsets, which may happen to be identifier bytes (a `/`, a
# letter), so game_bounded sees a longer token there and refuses it; the name itself is found by its fixed shape.
VOICE_NAME_RE = re.compile(rb"[A-Z]{2}[a-z]{2}_EventFlowMsg-_[A-Za-z0-9_]+--[A-Za-z0-9_]+(?=\0)")
VOICE_FILE_RE = re.compile(r"Voice/Resource/[A-Za-z0-9_.-]+\.bars\.zs")   # (a file itself: a pack member's label has a `/` more)


def in_voice_file_name(label, g, x, n):
    """g[x:x + n] (the game stream `label`'s bytes) lies wholly inside one voice file name (VOICE_NAME_RE) of a voice
    archive: label is a file `Voice/Resource/<name>.bars.zs` itself (VOICE_FILE_RE: no member of a pack), its decoded
    bytes start `BARS`"""
    if not (VOICE_FILE_RE.fullmatch(label) and g[:4] == b"BARS"):
        return False
    lo = max(0, x - GAME_NAME_MAX)
    for m in VOICE_NAME_RE.finditer(g, lo, min(len(g), x + n + GAME_NAME_MAX)):
        if m.start() <= x and x + n <= m.end():
            return True
    return False


# A sound archive's track name (owner 12-20 ~10:40, `also-in: sound-filenames`): a decoded BARS file under Sound/
# (never a pack member) starts `BARS`, its entry count at 12, then that many u32 hashes, then that many (AMTA offset,
# BWAV offset) u32 pairs; each AMTA chunk (magic `AMTA`, its size at +8) points to its track's name with the u32 at
# +0x24 (relative to that field), a NUL-ended string inside the chunk. The bytes before that name are the chunk's
# binary fields, which may happen to end in an identifier byte (an `A`), so game_bounded sees a longer token there.
# Only names found through the file's own table count, never a name-shaped string elsewhere in the file.
SOUND_FILE_RE = re.compile(r"Sound/Resource/[A-Za-z0-9_.-]+\.bars\.zs")   # (a file itself: a pack member's label has a `/` more)


def sound_track_names(g):
    """[(start, end)] of the track names a decoded BARS archive's own table points to (see SOUND_FILE_RE above); [] when
    g is no BARS file or its table does not read"""
    if g[:4] != b"BARS" or len(g) < 16:
        return []
    n = struct.unpack_from("<I", g, 12)[0]
    tab = 16 + 4 * n
    if tab + 8 * n > len(g):
        return []
    out = []
    for i in range(n):
        a = struct.unpack_from("<I", g, tab + 8 * i)[0]
        if a + 0x28 > len(g) or g[a:a + 4] != b"AMTA":
            continue
        end = min(len(g), a + struct.unpack_from("<I", g, a + 8)[0])
        p = a + 0x24 + struct.unpack_from("<I", g, a + 0x24)[0]
        e = g.find(b"\0", p, end) if a + 0x28 <= p < end else -1
        if e > p:
            out.append((p, e))
    return out


def in_sound_file_name(label, g, x, n):
    """g[x:x + n] (the game stream `label`'s bytes) lies wholly inside one track name of a sound archive: label is a file
    `Sound/Resource/<name>.bars.zs` itself (SOUND_FILE_RE: no member of a pack), and the name is one its own BARS table
    points to (sound_track_names)"""
    if not SOUND_FILE_RE.fullmatch(label):
        return False
    return any(s <= x and x + n <= e for s, e in sound_track_names(g))


def _in_spans(spans, at, w):
    j = bisect.bisect_right(spans, (at, float("inf"))) - 1
    return j >= 0 and spans[j][0] <= at and at + w <= spans[j][1]


def patch_name_verdict(g, x, n, label=""):
    """'patch allow-list' for a run g[x:x + n] found in the game (the stream `label`) when (owner 12-20, names) every
    shipped place of each of its --min-run windows lies in a patch (its stored bytes, or its file as shipped) whose
    game path a `NAME @ PATH` line names, inside the pascal strings of the names listed for it (name_spans: a window
    touching any other byte fails), and every identifier stretch of the run is held by the game as a string
    (game_bounded); else None (judged as before). The one exception (owner 12-20 ~09:20, widened ~10:40): a stretch that
    is no string of the game's passes when it lies inside a voice file name (in_voice_file_name) or a sound archive's
    track name (in_sound_file_name) and every shipped window of the run lies inside the pascal string of a name whose
    line says `also-in:` that kind (voice-filenames, sound-filenames: that name's text alone).
    Owner 12-20 ~10:50, option (a): only the run's places IN PATCHES are judged here. A place in a shipped stream that
    is no patch (our source: src/*.ts, data/*.json, ...; `_patch_streams`) is passed over, and judged instead by the
    rule for our own text (source_rule, which the caller runs on every allowed run). A run with no place in a patch
    is no patch's: None. Without the patch-stream flags (an older caller), no place is passed over."""
    pn = _W["names"][4] if len(_W["names"]) > 4 else ()
    if not pn:
        return None
    ps = _patch_streams()
    blob, starts, ends = _W["sh"]
    idx, w = _W["index"], _W["min"]
    cache = _W.setdefault("span_cache", {})
    vcache = _W.setdefault("also_span_cache", {})
    seen = set()
    kinds_ok = {"voice-filenames": True, "sound-filenames": True}   # (every shipped window inside a name flagged so)
    for i in range(0, n - w + 1):
        for at in idx.find_all(g[x + i:x + i + w]):
            if at in seen:
                continue
            k = bisect.bisect_right(starts, at) - 1
            if ps is not None and not ps[k]:
                continue   # (owner 12-20 ~10:50, (a): a place in our own source is no place of a patch's; source_rule judges it)
            seen.add(at)
            names = pn[k] if k < len(pn) else None
            if not names:
                return None
            spans = cache.get(k)
            if spans is None:
                spans = cache[k] = name_spans(blob, starts[k], ends[k], names)
            if not _in_spans(spans, at, w):
                return None
            for kind in kinds_ok:
                if kinds_ok[kind]:
                    vspans = vcache.get((k, kind))
                    if vspans is None:
                        flagged = also_in(names, kind)
                        vspans = vcache[(k, kind)] = name_spans(blob, starts[k], ends[k], flagged) if flagged else []
                    kinds_ok[kind] = _in_spans(vspans, at, w)
    if not seen:
        return None
    j = 0
    while j < n:   # (the game side: each identifier stretch is a string of the game's, not its binary data)
        if g[x + j] in IDENT:
            e = j
            while e < n and g[x + e] in IDENT:
                e += 1
            if not (game_bounded(g, x + j, e - j)
                    or kinds_ok["voice-filenames"] and in_voice_file_name(label, g, x + j, e - j)
                    or kinds_ok["sound-filenames"] and in_sound_file_name(label, g, x + j, e - j)):
                return None
            j = e
        else:
            j += 1
    return "patch allow-list"


def is_patch_label(label):
    """a shipped stream that is a patch: a `.lspatch` file as shipped (its parts), or its stored bytes"""
    return label.endswith((".lspatch [stored]", ".lspatch"))


def _patch_streams():
    """per shipped stream, True when it is a patch (its file as shipped, or its stored bytes): the names tuple's 6th
    item (run(), strict_patch.game_runs); None when the caller gave none (then nothing is passed over as our source)"""
    return _W["names"][5] if len(_W["names"]) > 5 else None


def source_rule(g, x, n):
    """for a run g[x:x + n] that patch_name_verdict allowed: None when its places in our own source (streams that are
    no patch) pass the rule for our text, else (stream, offset, why, game offset, length, kind) of the first stretch
    that does not, reported as that stretch: a run of our source's own, weighed by the release gate as such. Owner 12-20 ~10:50,
    option (a): those places no longer count against the patch, and are judged here exactly as a run of our text alone
    would be: each maximal stretch of the run whose --min-run windows have a place in our source is a run of its own; it
    passes only as a name (kind_of), every source place of each of its windows inside a token our code or the list
    names (name_verdict, patch places passed over), and the game holding it as a string (game_bounded). No prose
    review and no other kind: such a stretch that is not a name fails."""
    ps = _patch_streams()
    if ps is None:
        return None
    blob, starts, ends = _W["sh"]
    idx, w = _W["index"], _W["min"]
    marked = []
    for i in range(0, n - w + 1):
        marked.append(any(not ps[bisect.bisect_right(starts, at) - 1] for at in idx.find_all(g[x + i:x + i + w])))
    i = 0
    while i < len(marked):
        if not marked[i]:
            i += 1
            continue
        j = i
        while j + 1 < len(marked) and marked[j + 1]:
            j += 1
        s, ln = x + i, j - i + w
        r = g[s:s + ln]
        kind = kind_of(r)
        at = next(a for a in idx.find_all(r[:w]) if not ps[bisect.bisect_right(starts, a) - 1])
        k = bisect.bisect_right(starts, at) - 1
        why = None
        if kind != "name":
            why = "not a name (in our source, beside a patch's listed name)"
        else:
            v = name_verdict(r, skip_patches=True)
            if not isinstance(v, str):
                k, at, why = v[0], starts[v[0]] + v[1], v[3]
            elif not game_bounded(g, s, ln):
                why = "inside the game's binary data"
        if why is not None:
            return (k, at - starts[k], why, s, ln, kind)
        i = j + 1
    return None


# ---------------------------------------------------------------- prose (--prose-policy review, off by default)

JS_EXT = (".ts", ".mts", ".cts", ".js", ".mjs", ".cjs")   # (no JSX: its text nodes are shown, and look like code)
_EOL = re.compile(rb"\r|\n|\xe2\x80[\xa8\xa9]")
_PY_NEXT = re.compile(rb"[\"'#]")
_JS_NEXT = re.compile(rb"[\"'`/{}]")
_REGEX_BEFORE = frozenset(b"(,=:[!&|?{};+-*%<>~^")
_REGEX_WORDS = (b"return", b"typeof", b"case", b"do", b"else", b"in", b"of", b"new", b"delete", b"void", b"throw",
                b"yield", b"await")


def _string_end(data, i, q, multi):
    """the end of a string whose body starts at i, closed by q (b'"', b"'", b'`', b'\"\"\"' or b"'''"): a backslash
    escapes the next byte (and a CRLF after it); unless multi, an unescaped line end closes it too (unterminated).
    Linear: one pass with find"""
    n = len(data)
    pat = re.compile(rb"\\|" + re.escape(q) + (b"" if multi else rb"|\r|\n"))
    while True:
        m = pat.search(data, i)
        if not m:
            return n
        if m.group(0) == b"\\":
            i = m.end() + (2 if data[m.end():m.end() + 2] == b"\r\n" else 1)
            continue
        return m.end() if m.group(0) == q else m.start()


def _comment_spans(name, data):
    """[(start, end)] of the comments a linear tokenizer finds for certain in Python or JS/TS source (no JSX); None
    for any other kind of file (no comment is trusted in it)"""
    base = name.rsplit("/", 1)[-1].lower()
    out, n, i = [], len(data), 0
    if base.endswith(".py"):
        while True:
            m = _PY_NEXT.search(data, i)
            if not m:
                return out
            c = m.group(0)
            if c == b"#":
                e = _EOL.search(data, m.start())
                e = e.start() if e else n
                out.append((m.start(), e))
                i = e
            elif data[m.start():m.start() + 3] == c * 3:
                i = _string_end(data, m.start() + 3, c * 3, True)
            else:
                i = _string_end(data, m.start() + 1, c, False)
    if not base.endswith(JS_EXT):
        return None
    stack = []   # (one brace depth per open template expression `${`)
    while True:
        m = _JS_NEXT.search(data, i)
        if not m:
            return out
        s, c = m.start(), m.group(0)
        i = m.end()
        if c in (b'"', b"'"):
            i = _string_end(data, i, c, False)
        elif c == b"`" or (c == b"}" and stack and stack[-1] == 0):
            if c == b"}":
                stack.pop()
            while True:   # (a template's text, to its end or its next `${`)
                t = re.compile(rb"\\|`|\$\{").search(data, i)
                if not t:
                    return out
                if t.group(0) == b"\\":
                    i = t.end() + 1
                    continue
                i = t.end()
                if t.group(0) == b"${":
                    stack.append(0)
                break
        elif c == b"{":
            if stack:
                stack[-1] += 1
        elif c == b"}":
            if stack:
                stack[-1] -= 1
        elif data[i:i + 1] == b"/":
            e = _EOL.search(data, s)
            e = e.start() if e else n
            out.append((s, e))
            i = e
        elif data[i:i + 1] == b"*":
            e = data.find(b"*/", i + 1)
            if e < 0:
                return out   # (unterminated: not trusted as a comment)
            out.append((s, e + 2))
            i = e + 2
        else:   # (a regex literal when what comes before cannot end a value; else division)
            j = s - 1
            while j >= 0 and data[j] in b" \t\r\n":
                j -= 1
            word = re.search(rb"[A-Za-z0-9_$]+\Z", data[max(0, j - 15):j + 1])
            if j < 0 or data[j] in _REGEX_BEFORE or (word and word.group(0) in _REGEX_WORDS):
                cls = False
                while i < n and data[i] not in b"\r\n":
                    b = data[i]
                    if b == 0x5C:   # (backslash)
                        i += 2
                        continue
                    i += 1
                    if b == 0x5B:
                        cls = True
                    elif b == 0x5D:
                        cls = False
                    elif b == 0x2F and not cls:
                        break


def read_handwritten(paths):
    """(the shipped paths the --handwritten lists name: one a line, '#' starts a comment, problems)"""
    out, bad = set(), []
    for p in paths:
        try:
            with open(p, encoding="utf-8") as f:
                lines = f.read().splitlines()
        except (OSError, UnicodeDecodeError) as e:
            bad.append("--handwritten %s: cannot be read (%s)" % (p, e))
            continue
        out.update(s for s in (line.split("#", 1)[0].strip().replace("\\", "/") for line in lines) if s)
    return frozenset(out), bad


def prose_file(name, data, handwritten):
    """None when a shipped file is hand-written source or docs (--prose-policy review may judge its English by the
    word pass), else why not: it must be on a --handwritten list (tracked source, not chosen by extension), not under
    data/, no patch or packed file, valid UTF-8 without NUL, and carry no generated-file header"""
    if name not in handwritten:
        return "not on the --handwritten list"
    if "data" in name.lower().split("/")[:-1]:
        return "under data/"
    if name.endswith(".lspatch") or data[:4] in (ZSTD, b"SARC"):
        return "a patch or packed file"
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        return "not UTF-8"
    if "\0" in text:
        return "holds NUL bytes"
    if GENERATED.search(data[:2048]):
        return "generated"
    return None


def string_spans(name, data):
    """merged [(start, end)] of the byte spans of one hand-written file where text its code ships may lie (a run
    that touches one stays failing): none in a doc (DOC_EXT or no extension); in Python or JS/TS source (JS_EXT, no
    JSX) everything but the comments a linear tokenizer finds (strings, docstrings, templates and code all stay
    strict); in any other file (TSX/JSX text nodes, HTML, JSON ...) the whole file"""
    base = name.rsplit("/", 1)[-1].lower()
    if base.endswith(DOC_EXT) or "." not in base:
        return []
    comments = _comment_spans(name, data)
    if not comments:
        return [(0, len(data))] if data else []
    out, at = [], 0
    for s, e in comments:
        if s > at:
            out.append((at, s))
        at = e
    if at < len(data):
        out.append((at, len(data)))
    return out


def _touches(spans, s, e):
    """[s, e) overlaps one of the merged spans"""
    i = bisect.bisect_left(spans, (e,)) - 1
    return i >= 0 and spans[i][1] > s


def prose_verdict(r):
    """for a text run r found in the game, with --prose-policy review: the shipped streams that hold it when every
    shipped place of each of its --min-run windows lies in hand-written source or docs (the file as written), outside
    any string its code may ship, and r is printable text with a space; else None (it fails as before)"""
    p = _W.get("prose")
    if not p or b" " not in r or kind_of(r) != "text":
        return None
    cache = _W["prose_cache"]
    if r in cache:
        return cache[r]
    eligible, spans = p
    blob, starts, ends = _W["sh"]
    idx, w = _W["index"], _W["min"]
    ks = set()
    v = None
    for i in range(0, len(r) - w + 1):
        for at in idx.find_all(r[i:i + w]):
            k = bisect.bisect_right(starts, at) - 1
            if not (k < len(eligible) and eligible[k]) or _touches(spans[k], at - starts[k], at - starts[k] + w):
                ks = None
                break
            ks.add(k)
        if ks is None:
            break
    if ks:
        v = frozenset(ks)
    if len(cache) > 1 << 16:
        cache.clear()
    cache[r] = v
    return v


def nameable_label(label):
    """a stream whose name runs may be names: a text file as written, or its JSON strings or string literals (never
    a patch's stored bytes, a decoded file or an archive member)"""
    base = label.split(" [", 1)[0]
    return base.lower().endswith(TEXT_EXT + CODE_EXT) and (label == base or label in (base + " [json strings]",
                                                                           base + " [string literals]"))


class Bloom:
    """a bit filter of every `width`-byte window of the shipped streams: no means no, yes means look (bytes.find)"""
    BITS = 28   # (32 MB: about 0.3% false yes at 8 million windows, two bits each)

    def __init__(self, sh, width):
        self.width, mask = width, (1 << self.BITS) - 1
        bits = bytearray(1 << (self.BITS - 3))
        blob = sh.blob
        for s, e in zip(sh.starts, sh.ends):
            for i in range(s, e - width + 1):
                h = hash(blob[i:i + width])
                a, b = h & mask, (h >> self.BITS) & mask
                bits[a >> 3] |= 1 << (a & 7)
                bits[b >> 3] |= 1 << (b & 7)
        self.bits, self.mask = bits, mask

    def has(self, w):
        h = hash(w)
        a, b = h & self.mask, (h >> self.BITS) & self.mask
        return bool(self.bits[a >> 3] >> (a & 7) & 1) and bool(self.bits[b >> 3] >> (b & 7) & 1)


def _keys():
    if _W["keys"] is None:
        blob, starts, ends = _W["sh"]
        sh = Shipped.__new__(Shipped)
        sh.blob, sh.starts, sh.ends = blob, starts, ends
        _W["keys"] = window_set(sh)
        _W["index"] = Index(sh, _W["min"])
        _W["bloom"] = Bloom(sh, _W["short"]) if _W["short"] < _W["min"] else None
    return _W["keys"]


class Index:
    """every `width`-byte window of the shipped streams, sorted by a hash: (hash's top bits, where it starts) in one
    64-bit number each. Finding a window: a binary search, then its bytes compared with the shipped ones."""

    def __init__(self, sh, width):
        self.width = width
        self.pb = max(24, len(sh.blob).bit_length())
        self.hmask = (1 << (64 - self.pb)) - 1
        blob, pb, hm = sh.blob, self.pb, self.hmask
        keys = []
        for s, e in zip(sh.starts, sh.ends):
            keys += [(hash(blob[i:i + width]) & hm) << pb | i for i in range(s, e - width + 1)]
        keys.sort()
        self.a = array.array("Q", keys)
        del keys
        self.blob, self.starts, self.ends = blob, sh.starts, sh.ends

    def find(self, w):
        h = hash(w) & self.hmask
        a, pb = self.a, self.pb
        i = bisect.bisect_left(a, h << pb)
        pmask = (1 << pb) - 1
        while i < len(a) and a[i] >> pb == h:
            at = a[i] & pmask
            if self.blob[at:at + self.width] == w:
                k = bisect.bisect_right(self.starts, at) - 1
                return k, at - self.starts[k]
            i += 1
        return None

    def find_all(self, w):
        """every place (in the joined buffer) where window w lies"""
        h = hash(w) & self.hmask
        a, pb = self.a, self.pb
        i = bisect.bisect_left(a, h << pb)
        pmask = (1 << pb) - 1
        out = []
        while i < len(a) and a[i] >> pb == h:
            at = a[i] & pmask
            if self.blob[at:at + self.width] == w:
                out.append(at)
            i += 1
        return out


def _found(w):
    """(stream index, offset) of a place window w (of --min-run bytes) lies inside one shipped stream, else None;
    for a short window (--short-run), the bit filter's yes: (-1, -1), not compared byte for byte"""
    if len(w) == _W["min"]:
        return _W["index"].find(w)
    f = _W["bloom"]
    return (-1, -1) if f is not None and len(w) == f.width and f.has(w) else None


def scan_blob(g, keys, min_run, short_run):
    """matches of g against the shipped streams: ([(g offset, length, stream, stream offset, kind)], short counts)"""
    n = len(g)
    matches, short = [], {}
    if n < short_run:
        return matches, short
    hits, words = set(), []
    for off in (0, 4):
        m = (n - off) // 8
        if m > 0:
            a = array.array("Q")
            a.frombytes(g[off:off + 8 * m])
            if sys.byteorder != "little":
                a.byteswap()
            hits |= keys.intersection(a)
            words.append((off, a))
    if not hits:
        return matches, short
    pos = []   # (the sampled words that are shipped: every common run of 12 or more holds one)
    for off, a in words:
        pos += [off + 8 * i for i, v in enumerate(a) if v in hits]
    pos.sort()
    ok_cache = {}

    def ok(i):
        r = ok_cache.get(i)
        if r is None:
            w = g[i:i + 8]
            r = len(w) == 8 and (int.from_bytes(w, "little") in keys or low_div(w))
            ok_cache[i] = r
        return r

    covered = -1
    for p in pos:
        if p + 8 <= covered:
            continue
        if len(ok_cache) > 4096:
            ok_cache.clear()
        a = p
        while a - 1 >= max(0, p - 8) and ok(a - 1):
            a -= 1
        b = p
        while b + 1 <= min(n - 8, p + 8) and ok(b + 1):
            b += 1
        span = b + 8 - a   # (every 8-byte window in [a, b + 8) is shipped: a common run lies inside, if any)
        if span < short_run:
            continue
        got = None
        if span >= min_run:
            for x in range(a, b + 8 - min_run + 1):
                f = _found(g[x:x + min_run])
                if f is not None:
                    got = (x, min_run, f)
                    break
        if got is not None:
            x, ln, f = got
            blob, starts, ends = _W["sh"]   # (grow it along the first shipped place found: a length at least)
            at = starts[f[0]] + f[1]
            lim = min(n - x, ends[f[0]] - at, GROW_CAP)
            lo = ln
            for step in (256, 16, 1):
                while lo + step <= lim and g[x + lo:x + lo + step] == blob[at + lo:at + lo + step]:
                    lo += step
            matches.append((x, lo, f[0], f[1], kind_of(g[x:x + lo])))
            covered = x + lo
            continue
        if short_run < min_run:
            for x in range(a, b + 8 - short_run + 1):
                w = g[x:x + short_run]
                if len(set(w)) < SHORT_DIVERSE:
                    continue
                f = _found(w)
                if f is not None:
                    key = (f[0], kind_of(w))
                    short[key] = short.get(key, 0) + 1
                    covered = x + short_run
                    break
    return matches, short


def _blobs_of(rel, raw, dicts):
    """[(label, decoded bytes)] of one game file: the file decoded, and each zstd SARC member decoded too"""
    out = []
    data = raw
    if raw[:4] == ZSTD:
        try:
            data = unzstd(raw, dicts)
        except ValueError:
            data = raw
    out.append((rel, data))
    members = sarc_members(data)
    if members:
        for m, b in members:
            if b[:4] == ZSTD:
                try:
                    out.append(("%s/%s" % (rel, m), unzstd(b, dicts)))
                except ValueError:
                    pass
    return out, members


def scan_game_file(job):
    """one game file: its SHA-256s against the shipped ones, its decoded bytes against the shipped streams"""
    romfs, rel = job
    try:
        with open(os.path.join(romfs, *rel.split("/")), "rb") as f:
            raw = f.read()
    except OSError as e:
        return {"rel": rel, "error": str(e)}
    keys = _keys()
    shas = _W["shas"]
    sha_hits = []
    if hashlib.sha256(raw).digest() in shas:
        sha_hits.append(rel)
    blobs, members = _blobs_of(rel, raw, _W["dicts"])
    scanned = 0
    for label, b in blobs:
        if b is not raw and hashlib.sha256(b).digest() in shas:
            sha_hits.append(label + " (decoded)")
    for m, b in members or ():
        if hashlib.sha256(b).digest() in shas:
            sha_hits.append("%s/%s" % (rel, m))
    out = []
    prose = []
    short = {}
    names, cands, nfail = {}, set(), {}
    src_fail = []   # (a patch's allowed run whose place in our source fails our text's rule: strict_patch.game_runs)
    for label, b in blobs:
        scanned += len(b)
        ms, sh = scan_blob(b, keys, _W["min"], _W["short"])
        for m in ms:
            x, ln, _, _, kind = m
            if kind != "low-diversity" and patch_name_verdict(b, x, ln, label):   # (owner 12-20, names: a listed name a patch stores)
                bad = source_rule(b, x, ln)   # (owner 12-20 ~10:50 (a): its places in our source, by our text's rule)
                if bad is None:
                    names["patch allow-list"] = names.get("patch allow-list", 0) + 1
                    continue
                nfail[bad[2]] = nfail.get(bad[2], 0) + 1
                out.append((label, bad[3], bad[4], bad[0], bad[1], bad[5]))
                src_fail.append((label, bad[3], bad[4], bad[0], bad[1], bad[5]))
                continue
            if kind == "text" and _W.get("prose"):   # (for review only if the word pass clears its files: run())
                v = prose_verdict(b[x:x + ln])
                if v:
                    prose.append((label,) + m + (sorted(v),))
                    continue
            if kind == "name":   # (allowed only when every shipped place is an allowed name and the game's a string)
                v = name_verdict(b[x:x + ln])
                bounded = game_bounded(b, x, ln)
                if isinstance(v, str):
                    if bounded:
                        names[v] = names.get(v, 0) + 1
                        continue
                else:
                    if v[0] >= 0:
                        m = (x, ln, v[0], v[1], kind)   # (the shipped place that is not allowed)
                    if v[2] is not None and bounded:
                        cands.add(v[2])
                why = v[3] if not isinstance(v, str) else "inside the game's binary data"
                if not isinstance(v, str) and not bounded and why == "not listed":
                    why = "inside the game's binary data"
                nfail[why] = nfail.get(why, 0) + 1
            out.append((label,) + m)
        for k, v in sh.items():
            short[k] = short.get(k, 0) + v
    return {"rel": rel, "bytes": scanned, "raw": len(raw), "matches": out, "prose": prose, "short": list(short.items()),
            "sha": sha_hits, "names": list(names.items()), "cands": sorted(cands), "names_failing": list(nfail.items()),
            "source_fail": src_fail}


def game_files(romfs):
    # Both the release scanner and strict patch writer require full coverage.
    # os.walk otherwise quietly drops an unreadable directory.
    # Keep the existing empty listing for a missing root. Both callers
    # reject empty scans, and strict_patch gives a specific diagnostic.
    try:
        os.stat(romfs)
    except FileNotFoundError:
        return []

    def abort(error):
        raise error

    out = []
    for top, dirs, names in os.walk(romfs, onerror=abort):
        dirs.sort()
        for n in sorted(names):
            out.append(os.path.relpath(os.path.join(top, n), romfs).replace(os.sep, "/"))
    return out


# ---------------------------------------------------------------- text

_WORD = re.compile(r"\w+", re.U)


def words_of(text):
    return [w.lower() for w in _WORD.findall(text)]


def text_scan(shipped_texts, game_strings, k_fail, k_info, chars=8):
    """word runs of shipped text in the game's strings, and character runs (the UTF-16LE pass, review only).
    Fails: every maximal run of k_fail words or more that one shipped text holds end to end, as (game string, its
    start word, length, start word in the shipped text, shipped text index), one per place in each text. Review:
    (game string, start word, length, shipped text index) of each stretch of k_info-word windows that has no
    failing run, with its longest run in one text and that text."""
    ship_words = [words_of(t) for _, t in shipped_texts]
    idx = {}   # (k_info words) -> [(text index, start word)]
    for fi, ws in enumerate(ship_words):
        for i in range(len(ws) - k_info + 1):
            idx.setdefault(tuple(ws[i:i + k_info]), []).append((fi, i))
    out_fail, out_info = [], []
    for si, s in enumerate(game_strings):
        ws = words_of(s)
        hit = [tuple(ws[i:i + k_info]) in idx for i in range(len(ws) - k_info + 1)]
        i = 0
        while i < len(hit):   # (each stretch of shipped windows, every window looked at: none skipped)
            if not hit[i]:
                i += 1
                continue
            j = i
            while j + 1 < len(hit) and hit[j + 1]:
                j += 1
            fails, best = _runs_in_texts(ws, i, j + k_info, ship_words, idx, k_info)
            long_ones = [r for r in fails if r[1] >= k_fail]
            if long_ones:
                out_fail += [(si, gi, ln, soff, fi) for gi, ln, soff, fi in long_ones]
            else:
                out_info.append((si, i, best[0], best[1]))
            i = j + 1
    # characters (the UTF-16LE pass): shipped 8-character windows, the game's strings at every offset
    cidx = set()
    for _, text in shipped_texts:
        for i in range(0, max(0, len(text) - chars + 1)):
            cidx.add(text[i:i + chars])
    char_runs = {}
    for s in game_strings:
        i = 0
        while i <= len(s) - chars:
            if s[i:i + chars] in cidx:
                j = i + chars
                while j < len(s) and s[j - chars + 1:j + 1] in cidx:
                    j += 1
                run = s[i:j]
                kind = "name" if re.fullmatch(r"[\w./:-]+", run) else ("words" if " " in run.strip() else "other")
                key = (kind, min(j - i, 64) // 8 * 8)
                char_runs[key] = char_runs.get(key, 0) + 1
                i = j - chars + 1   # (the first window not yet looked at: not shipped, or the run would be longer)
            else:
                i += 1
    return out_fail, out_info, char_runs


def _runs_in_texts(ws, lo, hi, ship_words, idx, k):
    """the maximal common runs (k words or more) of the game's words ws[lo:hi] with each shipped text, confirmed
    word by word where they lie: ([(game start word, length, shipped start word, text index)], (longest, its text))"""
    found = set()
    for gi in range(lo, hi - k + 1):
        for fi, j in idx.get(tuple(ws[gi:gi + k]), ()):
            sw = ship_words[fi]
            if gi > 0 and j > 0 and ws[gi - 1] == sw[j - 1]:
                continue   # (not where the run starts: found from its start)
            n = 0
            while gi + n < len(ws) and j + n < len(sw) and ws[gi + n] == sw[j + n]:
                n += 1
            found.add((gi, n, j, fi))
    runs = sorted(found, key=lambda r: (r[0], r[3], r[2]))
    best = max(((r[1], r[3]) for r in runs), key=lambda b: b[0], default=(0, -1))
    return runs, best


def game_text(romfs, dicts):
    """every message string of the game's Mals/*.sarc.zs archives, the message files read, and the archives that
    could not be read (an archive left unread is text never compared: the scan's verdict fails on it)"""
    out, files, bad = [], 0, []
    top = os.path.join(romfs, "Mals")
    if not os.path.isdir(top):
        return out, files, bad
    for n in sorted(os.listdir(top)):
        if not n.endswith(".sarc.zs"):
            continue
        with open(os.path.join(top, n), "rb") as f:
            raw = f.read()
        try:
            data = unzstd(raw, dicts)
        except ValueError:
            bad.append(n)
            continue
        members = sarc_members(data)
        if members is None:
            bad.append(n)
            continue
        for m, b in members:
            if m.endswith(".msbt") or b[:8] == b"MsgStdBn":
                files += 1
                out += [s for s in msbt_strings(b) if s.strip()]
    return out, files, bad


# ---------------------------------------------------------------- the patch rules

def _u32(b, at):
    return struct.unpack_from("<I", b, at)[0] if at + 4 <= len(b) else None


def relt_size(b, t):
    """the byte length of the relocation table at t, or None when there is none there"""
    if t is None or t + 16 > len(b) or b[t:t + 4] != b"RELT":
        return None
    ns = _u32(b, t + 8)
    if ns is None or ns > 64 or t + 16 + ns * 24 > len(b):
        return None
    last = 0
    for k in range(ns):
        s = t + 16 + k * 24
        first, count = _u32(b, s + 16), _u32(b, s + 20)
        last = max(last, first + count)
    return 16 + ns * 24 + last * 8


LEDGER_FORMAT, LEDGER_VERSION = "way2-lspatch-ledger", 1
_HEX = re.compile(r"(?:[0-9a-fA-F]{2})*")


def ledger_problems(led, rel, olen, osha):
    """what is wrong with a ledger's schema (version 1, the module's docstring), [] when nothing: every field is
    required but `why`, `align` and `max_stored`; names are not empty and not used twice"""
    isint = lambda v: isinstance(v, int) and not isinstance(v, bool)
    if not isinstance(led, dict):
        return ["not a JSON object"]
    bad = []
    if led.get("format") != LEDGER_FORMAT:
        bad.append("format is %r, not %r" % (led.get("format"), LEDGER_FORMAT))
    if not isint(led.get("version")) or led.get("version") != LEDGER_VERSION:
        bad.append("version is %r, not %d" % (led.get("version"), LEDGER_VERSION))
    if led.get("target") != rel:
        bad.append("target is %r, not the patch's %r" % (led.get("target"), rel))
    src = led.get("source")
    if not isinstance(src, dict) or not isint(src.get("length")) or not isinstance(src.get("sha256"), str):
        bad.append("source needs a length and a sha256")
    elif src["length"] != olen or src["sha256"].lower() != osha:
        bad.append("the source it names is another file (not the patch head's)")
    names = {}
    for key, kind in (("changed", "field"), ("appended", "struct"), ("moved", "moved")):
        lst = led.get(key, [] if key == "moved" else None)   # ("moved" is optional: owner 12-20, moved ranges)
        if not isinstance(lst, list):
            bad.append("%s is not a list" % key)
            continue
        for k, e in enumerate(lst):
            where = "%s[%d]" % (key, k)
            if not isinstance(e, dict):
                bad.append("%s is not an object" % where)
                continue
            name = e.get("name")
            if not isinstance(name, str) or not name.strip():
                bad.append("%s has no name" % where)
            elif name in names:
                bad.append("%s's name %r is used twice" % (where, name))
            else:
                names[name] = where
            if not isint(e.get("offset")) or e["offset"] < 0 or not isint(e.get("size")) or e["size"] <= 0:
                bad.append("%s needs an offset (0 or more) and a size (1 or more)" % where)
            if kind in ("field", "moved") and "from" in e or kind == "moved":
                if not isint(e.get("from")) or e["from"] < 0:
                    bad.append("%s needs 'from': the original's offset its bytes come from (0 or more)" % where)
            if kind == "moved":
                if "max_stored" in e or "align" in e:
                    bad.append("%s: a moved range stores nothing (no max_stored, no align)" % where)
                continue
            if kind == "field":
                for h in ("old", "new"):
                    v = e.get(h)
                    if not isinstance(v, str) or not _HEX.fullmatch(v) or (isint(e.get("size")) and len(v) != 2 * e["size"]):
                        bad.append("%s needs '%s': %s bytes in hex" % (where, h, e.get("size")))
            else:
                if "align" in e and (not isint(e["align"]) or e["align"] < 1):
                    bad.append("%s's align is not 1 or more" % where)
            if "max_stored" in e and (not isint(e["max_stored"]) or e["max_stored"] < 0):
                bad.append("%s's max_stored is not 0 or more" % where)
    return bad


def _places(led, olen, rlen):
    """the ledger's named places: [(start, end, kind, name)] and problems with the ledger itself"""
    out, bad = [], []
    for c in led.get("changed", ()):
        s, n = int(c["offset"]), int(c["size"])
        f = int(c.get("from", s))
        if "from" not in c and (n <= 0 or s < 0 or s + n > olen):
            bad.append("changed field %s at %d+%d is not inside the original's %d bytes" % (c.get("name"), s, n, olen))
        if "from" in c and (n <= 0 or s < 0 or s + n > rlen or f + n > olen):
            bad.append("changed field %s at %d+%d (from %d) is not inside the result (%d) and its old bytes inside the "
                       "original (%d)" % (c.get("name"), s, n, f, rlen, olen))
        out.append((s, s + n, "field", c.get("name", "?"), c))
    for m in led.get("moved", ()):
        s, n, f = int(m["offset"]), int(m["size"]), int(m["from"])
        if n <= 0 or s < 0 or s + n > rlen or f < 0 or f + n > olen or f == s:
            bad.append("moved range %s (the original's %d+%d to %d) is not inside the original (%d) and the result "
                       "(%d), or does not move" % (m.get("name"), f, n, s, olen, rlen))
        out.append((s, s + n, "moved", m.get("name", "?"), m))
    for a in led.get("appended", ()):
        s, n = int(a["offset"]), int(a["size"])
        if n <= 0 or s < olen or s + n > rlen:
            bad.append("appended structure %s at %d+%d is not past the original (%d) and inside the result (%d)"
                       % (a.get("name"), s, n, olen, rlen))
        out.append((s, s + n, "struct", a.get("name", "?"), a))
    out.sort(key=lambda p: p[0])
    for x, y in zip(out, out[1:]):
        if y[0] < x[1]:
            bad.append("named places %s and %s overlap" % (x[3], y[3]))
    return out, bad


def stored_offsets(ops):
    """[(result offset, length)] of each stored stretch"""
    out, at = [], 0
    for add, copy, _ in ops:
        if add:
            out.append((at, add))
        at += add + copy
    return out


def check_patch(rel, patch, original, ledger):
    """{rule: (passed, why)} and diagnostics for one .lspatch against its game file"""
    rules, diag = {}, {}
    fail_all = lambda why: {r: (False, why) for r in ("source", "prefix", "ledger", "relocation", "budget", "scan")}
    try:
        head, ops, added = lspatch.parse(patch)
    except (ValueError, struct.error, zstandard.ZstdError) as e:
        return fail_all("the patch cannot be read: %s" % e), diag
    if original is None:
        return fail_all("no game file at %s" % rel), diag
    olen, rlen = head["original_len"], head["result_len"]
    if len(original) != olen or hashlib.sha256(original).digest() != bytes(head["original_sha256"]):
        r = fail_all("made from another file: the head names %d bytes, sha256 %s...; the game's is %d bytes, %s..."
                     % (olen, bytes(head["original_sha256"]).hex()[:12], len(original),
                        hashlib.sha256(original).hexdigest()[:12]))
        return r, diag
    rules["source"] = (True, "")
    try:
        result = lspatch.apply(original, patch)
    except ValueError as e:
        r = fail_all("the patch does not apply: %s" % e)
        r["source"] = (True, "")
        return r, diag
    stored = stored_offsets(ops)
    nstored = sum(n for _, n in stored)
    diag["stored"] = nstored
    diag["result"] = rlen
    diag["original"] = olen
    # prefix: the original-length part
    m = min(olen, rlen)
    diffs = _diff_offsets(original, result, m)
    diag["prefix_diff_bytes"] = len(diffs)
    diag["prefix_diff_runs"] = _runs(diffs)
    far = 0
    for s, n in stored:
        for p in range(s, min(s + n, olen)):
            if not _near(diffs, p, NEAR) and (p >= rlen or result[p] == original[p]):
                far += 1
    diag["stored_unchanged_far"] = far
    schema = None
    if ledger is not None:
        schema = ledger_problems(ledger, rel, olen, bytes(head["original_sha256"]).hex())
    if schema:   # (a ledger that is not valid names nothing: every stored and changed byte is unaccounted for)
        schema_why = "the ledger is not valid: " + "; ".join(schema)
        diag["ledger_schema"] = schema
        ledger = None
    places, bad = _places(ledger, olen, rlen) if ledger is not None else ([], [])
    fields = [p for p in places if p[2] == "field"]
    moved = [p for p in places if p[2] == "moved"]
    diag["moved"] = sum(e - s for s, e, *_ in moved)
    if rlen < olen:
        rules["prefix"] = (False, "the result (%d bytes) is shorter than the original (%d)" % (rlen, olen))
    else:
        undeclared = [d for d in diffs if not any(s <= d < e for s, e, *_ in fields + moved)]
        wrong = []
        for s, e, _, name, c in fields:
            f = int(c.get("from", s))   # (a field inside moved bytes names the original's bytes it replaces)
            if bytes.fromhex(c.get("old", "")) != original[f:f + e - s]:
                wrong.append("%s: the original does not hold its 'old'" % name)
            if bytes.fromhex(c.get("new", "")) != result[s:e]:
                wrong.append("%s: the result does not hold its 'new'" % name)
        for s, e, _, name, m in moved:   # (owner 12-20, moved ranges: the player's own bytes, copied whole to another offset)
            f = int(m["from"])
            if result[s:e] != original[f:f + e - s]:
                wrong.append("moved range %s: the result does not hold the original's bytes from %d" % (name, f))
        if undeclared:
            rules["prefix"] = (False, "%d bytes of the original's %d differ outside a named field (%d runs, first at "
                               "offset %d)" % (len(undeclared), olen, _runs(undeclared), undeclared[0]))
        elif wrong:
            rules["prefix"] = (False, "; ".join(wrong[:3]))
        else:
            rules["prefix"] = (True, "")
    # ledger: every stored byte in a named place
    if schema:
        rules["ledger"] = (False, schema_why)
        rules["budget"] = (False, "the ledger is not valid: no budget")
    elif ledger is None:
        rules["ledger"] = (False, "no ledger (%d stored bytes, none named)" % nstored)
        rules["budget"] = (False, "no ledger: no budget")
    else:
        share = {p[3]: 0 for p in places}
        unplaced, align_used, near_bad, in_moved = [], {}, [], []
        named = [p for p in places if p[2] != "moved"]   # (a moved range is the game's bytes: no neighbour is ours)
        for s, n in stored:
            for p in range(s, s + n):
                hit = _place_of(places, p)
                if hit is not None and hit[2] == "moved":
                    in_moved.append(p)
                    share[hit[3]] += 1
                    continue
                if hit is not None:
                    share[hit[3]] += 1
                    continue
                al = _align_of(places, p)
                if al is not None:
                    align_used[al[3]] = align_used.get(al[3], 0) + 1
                    share[al[3]] += 1
                    continue
                nb = _nearest(named, p)
                if nb is not None and abs(nb[1]) <= NEAR:
                    if original.find(result[p:p + 16]) >= 0 and p + 16 <= rlen:
                        near_bad.append(p)
                    else:
                        share[nb[0][3]] += 1
                    continue
                unplaced.append(p)
        tail_bad = []
        for p in range(olen, rlen):
            if _place_of(places, p) is None and _align_of(places, p) is None:
                tail_bad.append(p)
        dup = []
        structs = [p for p in places if p[2] == "struct"]
        seen = {}
        for s, e, _, name, _ in structs:
            key = result[s:e]
            if key in seen:
                dup.append("%s and %s" % (seen[key], name))
            seen[key] = name
        why = []
        if bad:
            why += bad
        if in_moved:
            why.append("%d stored bytes inside moved ranges, which store none (first at offset %d)"
                       % (len(in_moved), in_moved[0]))
        if unplaced:
            why.append("%d stored bytes in no named place (%d runs, first at offset %d)"
                       % (len(unplaced), _runs(unplaced), unplaced[0]))
        if near_bad:
            why.append("%d stored neighbour bytes the writer could have copied (first at offset %d)"
                       % (len(near_bad), near_bad[0]))
        if tail_bad:
            why.append("%d bytes past the original in no structure (first at offset %d)" % (len(tail_bad), tail_bad[0]))
        if dup:
            why.append("structures with the same bytes: " + "; ".join(dup[:3]))
        rules["ledger"] = (not why, "; ".join(why))
        cap = 0
        over = []
        for s, e, kind, name, d in places:
            own = (e - s) + (ALIGN_MAX if kind == "struct" else 0) + 2 * NEAR if kind != "moved" else 0
            if d.get("max_stored") is not None:
                own = min(own, int(d["max_stored"]))
            cap += own
            if share[name] > own:
                over.append("%s stores %d of its %d" % (name, share[name], own))
        why = list(over)
        if nstored > cap:
            why.insert(0, "stores %d bytes, over the named places' %d" % (nstored, cap))
        rules["budget"] = (not why, "; ".join(why))
        diag["budget"] = [nstored, cap]
    # relocation (event flows)
    if original[:8] == EVFL:
        t0, t1 = _u32(original, 0x18), _u32(result, 0x18)
        size0 = relt_size(original, t0)
        why = []
        if size0 is None:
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
            if _u32(result, 0x1C) != rlen:
                why.append("the header's file size is not the result's length")
        rules["relocation"] = (not why, "; ".join(why))
    else:
        rules["relocation"] = (None, "not an event flow")
    rules["scan"] = (None, "set by the byte scan")
    return rules, diag


def _diff_offsets(a, b, n):
    out = []
    step = 4096
    for s in range(0, n, step):
        e = min(n, s + step)
        if a[s:e] != b[s:e]:
            out += [i for i in range(s, e) if a[i] != b[i]]
    return out


def _runs(sorted_offsets):
    runs, last = 0, None
    for x in sorted_offsets:
        if last is None or x != last + 1:
            runs += 1
        last = x
    return runs


def _near(sorted_offsets, p, d):
    k = bisect.bisect_left(sorted_offsets, p - d)
    return k < len(sorted_offsets) and sorted_offsets[k] <= p + d


def _place_of(places, p):
    for pl in places:
        if pl[0] <= p < pl[1]:
            return pl
    return None


def _align_of(places, p):
    for pl in places:
        if pl[2] == "struct":
            a = int(pl[4].get("align", 1) or 1)
            end = pl[1] + (-pl[1]) % a
            if pl[1] <= p < min(end, pl[1] + ALIGN_MAX) and _place_of(places, p) is None:
                return pl
    return None


def _nearest(places, p):
    best = None
    for pl in places:
        d = pl[0] - p if p < pl[0] else (p - (pl[1] - 1) if p >= pl[1] else 0)
        if best is None or d < abs(best[1]):
            best = (pl, d)
    return best


# ---------------------------------------------------------------- the run

def read_game_file(romfs, rel, dicts):
    try:
        with open(os.path.join(romfs, *rel.split("/")), "rb") as f:
            raw = f.read()
    except OSError:
        return None
    return unzstd(raw, dicts) if raw[:4] == ZSTD else raw


def peak_mb():
    try:
        if sys.platform == "win32":
            import ctypes
            from ctypes import wintypes

            class PMC(ctypes.Structure):
                _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD)] + [
                    (n, ctypes.c_size_t) for n in ("PeakWorkingSetSize", "WorkingSetSize", "QuotaPeakPagedPoolUsage",
                                                   "QuotaPagedPoolUsage", "QuotaPeakNonPagedPoolUsage",
                                                   "QuotaNonPagedPoolUsage", "PagefileUsage", "PeakPagefileUsage")]
            k32 = ctypes.WinDLL("kernel32")
            psapi = ctypes.WinDLL("psapi")
            k32.GetCurrentProcess.restype = wintypes.HANDLE
            psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(PMC), wintypes.DWORD]
            c = PMC()
            c.cb = ctypes.sizeof(c)
            psapi.GetProcessMemoryInfo(k32.GetCurrentProcess(), ctypes.byref(c), c.cb)
            return c.PeakWorkingSetSize / 2 ** 20
        import resource
        return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
    except Exception:
        return -1.0


def _worker_peak(_):
    return peak_mb()


def run(a):
    t0 = time.time()
    romfs = os.path.abspath(a.romfs)
    if not os.path.isdir(romfs):
        raise SystemExit("--romfs: no folder at %s" % romfs)
    dicts = load_dicts(romfs)
    files = read_shipped(a.shipped, a.exclude)
    if not files:
        raise SystemExit("--shipped: nothing to scan")
    streams, texts, shas, problems = [], [], set(), []
    for name, data in files:
        st, text, dec, pr, pieces = streams_of(name, data, dicts)
        streams += st
        problems += pr
        if data:   # (an empty file is no copy of anything)
            shas.add(hashlib.sha256(data).digest())
        shas.update(dec)
        if text is not None and name.lower().endswith(TEXT_EXT):
            texts.append((name, text))
        texts += pieces   # (escaped strings decoded, each its own text: the word pass sees what the game would)
    sh = Shipped(streams)
    listed, bad_names = read_names(a.names, a.name_max)
    scoped, _ = read_patch_names(a.names, a.name_max)
    problems += bad_names
    # (a patch's stored bytes, and its file as shipped: a zstd frame may keep them as they are)
    pnames = tuple(scoped.get(patch_rel(l)) if is_patch_label(l) else None for l in sh.labels)
    names = (listed, code_names(files, a.name_max), tuple(nameable_label(l) for l in sh.labels), a.name_max, pnames,
             tuple(is_patch_label(l) for l in sh.labels))   # (owner 12-20 ~10:50 (a): which streams are patches)
    report = {"shipped": a.shipped, "romfs": romfs, "files": len(files), "streams": len(sh.labels),
              "stream_bytes": len(sh.blob), "problems": problems, "names_listed": len(listed),
              "names_listed_patches": {k: len(v) for k, v in sorted(scoped.items())},
              "names_also_in": {k: {n.decode(): sorted(a) for n, a in sorted(v.items()) if a}
                                for k, v in sorted(scoped.items()) if any(v.values())},
              "prose_policy": a.prose_policy}
    prose = None
    if a.prose_policy == "review":   # (hand-written source and docs: English judged by the word pass, opt-in)
        handwritten, bad_hw = read_handwritten(a.handwritten)
        problems += bad_hw
        why_not = {name: prose_file(name, data, handwritten) for name, data in files}
        spans = {name: string_spans(name, data) for name, data in files if why_not[name] is None}
        prose = (tuple(why_not.get(l, "") is None for l in sh.labels), tuple(spans.get(l, []) for l in sh.labels))
        report["prose_files"] = {"eligible": sum(v is None for v in why_not.values()),
                                 "not eligible": _count(v for v in why_not.values() if v is not None),
                                 "listed but not shipped": len(handwritten - set(why_not))}
    log = lambda *x: print(*x, flush=True)
    log("shipped: %d files, %d streams, %d bytes to scan" % (len(files), len(sh.labels), len(sh.blob)))

    # the patches' rules (the byte scan's hits are added after it)
    patches = [(n, d) for n, d in files if n.endswith(".lspatch")]
    ledgers = a.ledgers and os.path.abspath(a.ledgers)
    aliases = dict(x.partition("=")[::2] for x in getattr(a, "alias", None) or ())
    results = {}
    for name, data in patches:
        rel = patch_rel(name)
        led = None
        if ledgers:
            lp = os.path.join(ledgers, *(rel + ".ledger.json").split("/"))
            if os.path.isfile(lp):
                try:
                    with open(lp, encoding="utf-8") as f:
                        led = json.load(f)
                except ValueError:
                    led = "unreadable"   # (not JSON: the schema check fails it)
        src = aliases.get(rel)
        try:
            if src is not None and read_game_file(romfs, rel, dicts) is not None:
                problems.append("--alias %s: the game has that file: an alias may name only a file the game lacks" % rel)
                original = None
            else:   # (an alias's patch applies to the file it aliases, as the content module serves it)
                original = read_game_file(romfs, src or rel, dicts)
        except ValueError:
            original = None
        results[name] = check_patch(rel, data, original, led)

    agg, short, sha_hits, scanned, nfiles, errors, nmatch = {}, {}, [], 0, 0, [], 0
    allowed, cands, nfail, prose_runs = {}, set(), {}, []

    def add(si, rel, gpath, goff, ln, soff, kind):   # (per shipped stream: counts and the 5 longest)
        g = agg.setdefault(si, {"runs": 0, "longest": 0, "kinds": {}, "games": set(), "top": []})
        g["runs"] += 1
        g["longest"] = max(g["longest"], ln)
        g["kinds"][kind] = g["kinds"].get(kind, 0) + 1
        g["games"].add(rel)
        g["top"].append((ln, gpath, goff, soff, kind))
        if len(g["top"]) > 50:
            g["top"] = sorted(g["top"], key=lambda t: -t[0])[:5]

    if not a.patches_only:
        jobs = [(romfs, rel) for rel in game_files(romfs)]
        if a.limit:
            jobs = jobs[:a.limit]
        log("game: %d files under %s" % (len(jobs), romfs))
        init = (sh.blob, sh.starts, sh.ends, romfs, a.min_run, a.short_run, frozenset(shas), names, prose)
        t1 = time.time()
        if a.workers <= 1:
            _init(*init)
            it = map(scan_game_file, jobs)
            pool = None
        else:
            import multiprocessing
            pool = multiprocessing.get_context("spawn").Pool(a.workers, initializer=_init, initargs=init)
            it = pool.imap_unordered(scan_game_file, jobs, chunksize=8)
        last = time.time()
        for r in it:
            nfiles += 1
            if "error" in r:
                errors.append(r["rel"])
                continue
            scanned += r["bytes"]
            for gpath, goff, ln, si, soff, kind in r["matches"]:
                nmatch += 1
                add(si, r["rel"], gpath, goff, ln, soff, kind)
            prose_runs += [(r["rel"],) + tuple(p) for p in r.get("prose", ())]
            sha_hits += r["sha"]
            for k, v in r["names"]:
                allowed[k] = allowed.get(k, 0) + v
            cands.update(r["cands"])
            for k, v in r["names_failing"]:
                nfail[k] = nfail.get(k, 0) + v
            for (si, kind), v in r["short"]:
                short[(si, kind)] = short.get((si, kind), 0) + v
            if time.time() - last > 60:
                last = time.time()
                log("  %d/%d files, %.1f GB decoded, %d matches, %.0f s" % (nfiles, len(jobs), scanned / 1e9,
                                                                          nmatch, time.time() - t1))
        if pool is not None:
            peaks = pool.map(_worker_peak, range(a.workers * 4), chunksize=1)
            pool.close()
            pool.join()
            report["worker_peak_mb"] = round(max(peaks), 1)
        else:
            report["worker_peak_mb"] = round(peak_mb(), 1)
        report["scan_seconds"] = round(time.time() - t1, 1)
        report["game_files"] = nfiles
        report["game_bytes_decoded"] = scanned
        report["game_errors"] = len(errors)

    # text
    coverage = []   # (what the scan could not see: a scan that compared against nothing is no pass)
    if not a.patches_only and (not report["game_files"] or not report["game_bytes_decoded"]):
        coverage.append("no game files scanned (%d files, %d bytes)" % (report["game_files"],
                                                                         report["game_bytes_decoded"]))
    if not a.no_text:
        gstrings, nmsbt, mals_bad = game_text(romfs, dicts)
        if mals_bad:
            coverage.append("%d unreadable message archives: %s" % (len(mals_bad), ", ".join(mals_bad[:6])))
        if not nmsbt:
            coverage.append("no game message files (Mals/*.sarc.zs) read: the text scan compared against nothing")
        elif not gstrings:
            coverage.append("no game strings in %d message files: the text scan compared against nothing" % nmsbt)
        fail, info, chars = text_scan(texts, gstrings, a.words, a.words_info)
        report["text"] = {"game_message_files": nmsbt, "game_strings": len(gstrings),
                          "game_archives_unreadable": len(mals_bad),
                          "shipped_texts": len(texts), "shipped_text_files": len({n.split(" [")[0] for n, _ in texts}),
                          "runs_failing": [{"shipped": texts[fi][0], "shipped_text": fi, "shipped_word": soff,
                                            "words": ln, "game_string": si, "game_word": gi}
                                           for si, gi, ln, soff, fi in fail],
                          "runs_info": _count("%s | %d words" % (texts[fi][0], ln) for si, _, ln, fi in info),
                          "char_runs_info": {"%s, %d+ chars" % k: v for k, v in sorted(chars.items())}}
    # prose (--prose-policy review): a text run in hand-written source or docs goes to review only when the word
    # pass ran over the whole of the game's text and found no run of --words words in any file that holds it
    if a.prose_policy == "review" and a.limit:
        coverage.append("--limit %d: a trial over part of the game (no prose goes to review)" % a.limit)
    word_pass_whole = not a.no_text and not coverage and bool(report.get("text", {}).get("game_strings"))
    word_failed = {texts[fi][0].split(" [", 1)[0] for _, _, _, _, fi in (fail if not a.no_text else ())}
    review, n_review = {}, 0
    for rel, gpath, goff, ln, si, soff, kind, ks in prose_runs:
        held = [sh.labels[k] for k in ks]
        if word_pass_whole and not any(f in word_failed for f in held):
            n_review += 1
            for f in held:
                review[f] = review.get(f, 0) + 1
        else:
            nmatch += 1
            add(si, rel, gpath, goff, ln, soff, kind)
    if a.prose_policy == "review":   # (counts per file only, never the text)
        report["prose_review"] = {"runs": n_review, "word_pass_whole": word_pass_whole,
                                  "files": dict(sorted(review.items()))}

    fails = []
    for si, g in sorted(agg.items()):
        fails.append({"shipped": sh.labels[si], "runs": g["runs"], "longest": g["longest"],
                      "kinds": dict(sorted(g["kinds"].items())), "game_files": len(g["games"]),
                      "first": [{"game": t[1], "game_offset": t[2], "length": t[0], "shipped_offset": sh.bases[si] + t[3],
                                 "kind": t[4]} for t in sorted(g["top"], key=lambda t: -t[0])[:5]]})
    report["byte_runs"] = fails
    report["byte_runs_total"] = nmatch
    kinds = {}
    for g in agg.values():
        for k, v in g["kinds"].items():
            kinds[k] = kinds.get(k, 0) + v
    report["byte_runs_kinds"] = dict(sorted(kinds.items()))
    report["short_runs"] = _count_into({}, ((k, v) for (_, k), v in short.items()))
    report["short_runs_total"] = sum(short.values())
    report["sha_matches"] = sha_hits
    report["names_allowed"] = dict(sorted(allowed.items()))   # (counts per rule only: never the names)
    report["names_allowed_total"] = sum(allowed.values())
    report["names_candidates"] = len(cands)
    report["names_failing"] = dict(sorted(nfail.items()))   # (failing name runs, counted by why)
    if a.names_candidates:   # (our own shipped tokens that only lack a listing: private, for the list's reviewer)
        with open(a.names_candidates, "w", encoding="utf-8", newline="\n") as f:
            f.write("".join(c.decode("utf-8") + "\n" for c in sorted(cands)))

    # the patch rules' scan, from the byte scan
    stream_of = {label: si for si, label in enumerate(sh.labels)}
    for name, (rules, _) in results.items():
        if not rules["source"][0]:
            continue   # (unreadable, or made from another file: every rule has failed already)
        if a.patches_only:
            rules["scan"] = (None, "not scanned (--patches-only)")
            continue
        g = agg.get(stream_of.get(name + " [stored]"))
        rules["scan"] = (g is None, "%d stored runs of %d+ bytes are in the game (longest %d)" % (
            g["runs"], a.min_run, g["longest"]) if g else "")
    report["patches"] = _patch_summary(results)

    report["seconds"] = round(time.time() - t0, 1)
    report["main_peak_mb"] = round(peak_mb(), 1)
    report["coverage_problems"] = coverage
    ok = (not report["byte_runs"] and not report["sha_matches"] and not problems and not coverage
          and all(v[0] is not False for r, _ in results.values() for v in r.values())
          and not (report.get("text") or {}).get("runs_failing"))
    report["passed"] = ok
    _print(report, results, log)
    if a.json:
        with open(a.json, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=1)
    return 0 if ok else 1


def _count_into(out, pairs):
    for k, v in pairs:
        out[k] = out.get(k, 0) + v
    return dict(sorted(out.items()))


def _count(it):
    out = {}
    for x in it:
        out[x] = out.get(x, 0) + 1
    return dict(sorted(out.items()))


def _patch_summary(results):
    groups = {}
    for name, (rules, diag) in sorted(results.items()):
        g = "story" if "/Event/EventFlow/" in "/" + name and name.endswith(".bfevfl.zs.lspatch") else "small"
        s = groups.setdefault(g, {"patches": 0, "rules": {}, "fail_kinds": {}, "failing": [], "stored": 0,
                                  "prefix_diff_bytes": 0, "stored_unchanged_far": 0})
        s["patches"] += 1
        s["stored"] += diag.get("stored", 0)
        s["prefix_diff_bytes"] += diag.get("prefix_diff_bytes", 0)
        s["stored_unchanged_far"] += diag.get("stored_unchanged_far", 0)
        bad = []
        for r, (passed, why) in rules.items():
            c = s["rules"].setdefault(r, {"pass": 0, "fail": 0, "n/a": 0})
            c["pass" if passed else ("n/a" if passed is None else "fail")] += 1
            if passed is False:
                bad.append(r)
                kind = r + ": " + re.sub(r"\d+", "N", why.split(";")[0].split("(")[0]).strip()
                s["fail_kinds"][kind] = s["fail_kinds"].get(kind, 0) + 1
        if bad:
            s["failing"].append({"patch": name, "rules": bad, "stored": diag.get("stored"),
                                 "prefix_diff_bytes": diag.get("prefix_diff_bytes"),
                                 "stored_unchanged_far": diag.get("stored_unchanged_far"),
                                 "why": {r: rules[r][1] for r in bad}})
        else:
            s.setdefault("passing", []).append(name)
    for s in groups.values():
        s["fail_kinds"] = dict(sorted(s["fail_kinds"].items(), key=lambda kv: -kv[1]))
    return groups


def _print(rep, results, log):
    log("")
    log("byte runs of the game in shipped files: %d (in %d streams); kinds %s" % (
        rep["byte_runs_total"], len(rep["byte_runs"]), rep["byte_runs_kinds"]))
    log("names allowed: %d %s; unlisted name tokens: %d; failing name runs by why: %s" % (
        rep["names_allowed_total"], rep["names_allowed"], rep["names_candidates"], rep["names_failing"]))
    pr = rep.get("prose_review")
    if pr is not None:
        log("prose for review (--prose-policy review; word pass whole: %s): %d runs in %d files; %s" % (
            pr["word_pass_whole"], pr["runs"], len(pr["files"]), rep.get("prose_files")))
    for f in rep["byte_runs"][:30]:
        log("  FAIL %s: %d runs, longest %d bytes, in %d game files, %s" % (f["shipped"], f["runs"], f["longest"],
                                                                             f["game_files"], f["kinds"]))
    if rep["short_runs_total"]:
        log("short runs (12-15 bytes, review): %d" % rep["short_runs_total"])
    for s in rep["sha_matches"][:20]:
        log("  FAIL whole file: a shipped file's SHA-256 is the game's %s" % s)
    for p in rep["problems"]:
        log("  FAIL %s" % p)
    for g, s in sorted(rep["patches"].items()):
        log("%s patches: %d; %s" % (g, s["patches"], "; ".join(
            "%s %d pass %d fail" % (r, c["pass"], c["fail"]) for r, c in s["rules"].items())))
        for k, v in list(s["fail_kinds"].items())[:8]:
            log("    %4d  %s" % (v, k))
    t = rep.get("text")
    if t:
        log("text: %d game strings from %d message files; %d runs of %s+ words FAIL; %d shorter runs for review" % (
            t["game_strings"], t["game_message_files"], len(t["runs_failing"]), "8", sum(t["runs_info"].values())))
        for r in t["runs_failing"][:20]:
            log("  FAIL %s: %d words of a game string" % (r["shipped"], r["words"]))
    for c in rep.get("coverage_problems", []):
        log("  FAIL coverage: %s" % c)
    log("%s in %.0f s (peak memory: main %.0f MB, a worker %s MB)" % ("PASSED" if rep["passed"] else "FAILED",
                                                                     rep["seconds"], rep["main_peak_mb"],
                                                                     rep.get("worker_peak_mb", "-")))


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--shipped", required=True, help="the staging folder, or the packed .lsmod/.zip, of what would ship")
    p.add_argument("--romfs", required=True, help="the game's romfs folder on this PC (read only)")
    p.add_argument("--ledgers", help="the folder of the patches' ledgers (<game path>.ledger.json)")
    p.add_argument("--alias", action="append", default=[], metavar="TO=FROM",
                   help="a patched file the game lacks, served as an alias of the game's FROM (the content module's "
                        "alias): its patch is checked against FROM (repeatable)")
    p.add_argument("--exclude", action="append", default=[], help="a glob of shipped paths to leave out (repeatable)")
    p.add_argument("--names", action="append", default=[],
                   help="an allow-list of names: one identifier a line, '# reason' after it (repeatable)")
    p.add_argument("--name-max", type=int, default=NAME_MAX,
                   help="the longest name token, in bytes (default %d)" % NAME_MAX)
    p.add_argument("--names-candidates", help="write here our shipped name tokens that failed only for want of a "
                                              "listing (private: for the list's reviewer)")
    p.add_argument("--prose-policy", choices=("strict", "review"), default="strict",
                   help="review: a run of printable English in a hand-written source or doc file (on a --handwritten "
                        "list, not generated, not under data/, UTF-8), outside any string its code may ship, is "
                        "listed for review instead of failing when the word pass over the whole game's text found no "
                        "run of --words words in that file (default strict: it fails)")
    p.add_argument("--handwritten", action="append", default=[],
                   help="with --prose-policy review: a list of the shipped paths tracked as hand-written source, one "
                        "a line (repeatable; required)")
    p.add_argument("--json", help="write the whole report here (counts, names and offsets only)")
    p.add_argument("--workers", type=int, default=2)
    p.add_argument("--min-run", type=int, default=16)
    p.add_argument("--short-run", type=int, default=12)
    p.add_argument("--words", type=int, default=8)
    p.add_argument("--words-info", type=int, default=5)
    p.add_argument("--limit", type=int, default=0, help="scan only the first N game files (a trial)")
    p.add_argument("--patches-only", action="store_true", help="the patch rules alone, no whole-game byte scan")
    p.add_argument("--no-text", action="store_true")
    a = p.parse_args(argv)
    if a.min_run < 12 or a.short_run < 12 or a.short_run > a.min_run:
        p.error("--min-run and --short-run: 12 or more, short no longer than min (every run of 12 holds a sampled word)")
    for x in a.alias:
        to, _, frm = x.partition("=")
        if not to or not frm or to == frm:
            p.error("--alias TO=FROM: two different game paths")
    if a.prose_policy == "review" and not a.handwritten:
        p.error("--prose-policy review needs --handwritten (the shipped paths tracked as hand-written source)")
    return run(a)


if __name__ == "__main__":
    sys.exit(main())
