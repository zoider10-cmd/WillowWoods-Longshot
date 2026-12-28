// A map file of the game read on the player's PC (C1: the world is no longer a file made from the game and carried by
// the mod): the bytes of Banc/<folder>/<map>_<Dynamic|Static>.bcett.byml.zs, decoded, to the neutral form the seed
// maker reads (pipeline/src/front.ts WorldFile), as pipeline/tools/export_seed.py's world() makes it with Python's
// readers (rando_seed.py at Hookshot ef7532a2: chests 3622, table 3603, entries 3612, byml_parse 4579, stone_places
// 11068). The same values for every field the seed maker uses: test/world.test.ts on made-up files, tools/diff_world.ts
// and test/world.game.test.ts against the export of this PC's game.
//
// Also here, as plain readers of bytes: a table of the game (RSDB, an array of rows), an archive's one file (SARC) and a
// text file's labels (MSBT LBL1), which name the map files and the Gossip Stones' labels.
//
// Pure: no Longshot import. The big reads are generators that yield between pieces of work, so the entry can spread
// them over frames (a frame's script has 50 ms of CPU): run() drives one.

import type { WorldActor, WorldFile } from "./port/pipeline/src/front.ts";

/** A little-endian BYML's bytes with its tables: keys whole, strings read as asked for. */
interface Le {
  u8: Uint8Array; d: DataView; keys: string[]; strings: number; nStrings: number; root: number;
  str(i: number): string;
}

class Skip extends Error {}

/** UTF-8 text from `at` to its NUL (Python's decode("utf-8", "replace"): a broken sequence is U+FFFD) */
function text(u8: Uint8Array, at: number): string {
  let end = at;
  while (end < u8.length && u8[end] !== 0) end++;
  if (end >= u8.length) throw new Skip("a text without its end");   // (d.index(b"\0"): ValueError)
  let s = "", ascii = true;
  for (let i = at; i < end; i++) if (u8[i] > 0x7f) { ascii = false; break; }
  if (ascii) {
    for (let i = at; i < end; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(end, i + 4096)) as unknown as number[]);
    return s;
  }
  for (let i = at; i < end;) {
    const b = u8[i];
    let n = b < 0x80 ? 0 : b >= 0xc2 && b < 0xe0 ? 1 : b >= 0xe0 && b < 0xf0 ? 2 : b >= 0xf0 && b < 0xf5 ? 3 : -1;
    let cp = n === 0 ? b : n === 1 ? b & 0x1f : n === 2 ? b & 0x0f : b & 0x07;
    if (n > 0) {
      if (i + n >= end) n = -1;
      else for (let k = 1; k <= n; k++) { const c = u8[i + k]; if ((c & 0xc0) !== 0x80) { n = -1; break; } cp = (cp << 6) | (c & 0x3f); }
    }
    if (n < 0 || (n === 2 && cp < 0x800) || (n === 3 && (cp < 0x10000 || cp > 0x10ffff)) || (cp >= 0xd800 && cp <= 0xdfff)) { s += "�"; i++; continue; }
    s += String.fromCodePoint(cp);
    i += n + 1;
  }
  return s;
}

const count = (u8: Uint8Array, at: number): number => u8[at + 1] | (u8[at + 2] << 8) | (u8[at + 3] << 16);
/** a node's count, the node's head inside the file */
function cnt(b: Le, at: number): number {
  if (at < 0 || at + 4 > b.u8.length) throw new Skip(`a read past the file's end (${at})`);
  return count(b.u8, at);
}

/** A read past the file's end is Python's struct.error or IndexError: the file is skipped (or does not parse). */
function u32(b: Le, at: number): number {
  if (at < 0 || at + 4 > b.u8.length) throw new Skip(`a read past the file's end (${at})`);
  return b.d.getUint32(at, true);
}
function byte(b: Le, at: number): number {
  if (at < 0 || at >= b.u8.length) throw new Skip(`a read past the file's end (${at})`);
  return b.u8[at];
}

/** table(d, at) (3603): a string table's texts */
function table(u8: Uint8Array, d: DataView, at: number): string[] {
  if (at + 4 > u8.length) throw new Skip("no table");
  const n = count(u8, at), out: string[] = [];
  for (let k = 0; k < n; k++) {
    if (at + 8 + 4 * k > u8.length) throw new Skip("a table past the file's end");
    out.push(text(u8, at + d.getUint32(at + 4 + 4 * k, true)));
  }
  return out;
}

function open(bytes: ArrayBuffer | Uint8Array, lazy = true): Le {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const d = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 16 || u8[0] !== 0x59 || u8[1] !== 0x42) throw new Skip("not a little-endian BYML");
  const keyAt = d.getUint32(4, true), strAt = d.getUint32(8, true), root = d.getUint32(12, true);
  const keys = keyAt ? table(u8, d, keyAt) : [];
  if (strAt && strAt + 4 > u8.length) throw new Skip("no string table");
  const nStrings = strAt ? count(u8, strAt) : 0;
  const cache = new Map<number, string>();
  const b: Le = {
    u8, d, keys, strings: strAt, nStrings, root,
    str(i) {
      let s = cache.get(i);
      if (s === undefined) {
        if (strAt + 8 + 4 * i > u8.length) throw new Skip("a string past the file's end");
        s = text(u8, strAt + d.getUint32(strAt + 4 + 4 * i, true));
        cache.set(i, s);
      }
      return s;
    },
  };
  if (!lazy) for (let i = 0; i < nStrings; i++) b.str(i);
  return b;
}

const hex16 = (hi: number, lo: number): string => (hi >>> 0).toString(16).padStart(8, "0") + (lo >>> 0).toString(16).padStart(8, "0");

/** export_seed.py's `three`: an array of three, its values read as float32 whatever their types */
function three(b: Le, v: number): number[] | null {
  if (v + 4 > b.u8.length) throw new Skip("an array past the file's end");
  if (count(b.u8, v) !== 3) return null;
  if (v + 20 > b.u8.length) throw new Skip("an array past the file's end");
  return [b.d.getFloat32(v + 8, true), b.d.getFloat32(v + 12, true), b.d.getFloat32(v + 16, true)];
}

/** What a reader keeps of the actors it reads (slimmer.ts): left out, every actor whole. */
export interface Keep { wanted(x: WorldActor): boolean; slim(x: WorldActor): WorldActor }

/** The names read of an actor: the Gossip Stones' and the grottos' anchors' (export_seed.py: the others' are dropped). */
export interface Names { stone: string; anchor: string }

/** Work between two yields: actors read, or values walked. */
const STEP_ACTORS = 128, STEP_VALUES = 6000;

/**
 * One map file as export_seed.py's world() gives it: { rel, actors, dropKey, parses, stones? }, or { rel, actors: [],
 * skipped } for a file main() skips (not a BYML, or broken where chests() reads it). `keep`: only these actors, slimmed.
 * A generator: it yields between pieces of work and returns the file.
 */
export function* readMapFile(rel: string, bytes: ArrayBuffer | Uint8Array, names: Names, keep?: Keep): Generator<void, WorldFile, void> {
  const f: WorldFile = { rel, actors: [] };
  let b!: Le;
  const actors: WorldActor[] = [];
  try {
    b = open(bytes);
    // (chests() decodes both tables whole: a string table broken anywhere skips the file. Read here as asked for; the
    //  game's own files are sound, and a broken one fails at the string it names)
    const u8 = b.u8, d = b.d, len = u8.length, keys = b.keys, nStr = b.nStrings;
    const K = (name: string): number => keys.indexOf(name);
    const kActors = K("Actors"), kHash = K("Hash"), kGyaml = K("Gyaml"), kName = K("Name"), kTranslate = K("Translate"), kRotate = K("Rotate"), kScale = K("Scale"),
      kDynamic = K("Dynamic");
    const past = (at: number): never => { throw new Skip(`a read past the file's end (${at})`); };
    if (byte(b, b.root) === 0xc1) {
      const n0 = cnt(b, b.root);
      if (b.root + 4 + 8 * n0 > len) past(b.root);
      for (let k0 = 0; k0 < n0; k0++) {
        const e0 = b.root + 4 + 8 * k0;
        // (a key the table has twice: the first is the name's index; the game's tables have each once)
        if ((d.getUint32(e0, true) & 0xffffff) !== kActors || kActors < 0 || u8[e0 + 3] !== 0xc0) continue;
        const value = d.getUint32(e0 + 4, true);
        const n = cnt(b, value), vals = value + 4 + ((n + 3) & ~3);
        if (vals + 4 * n > len) past(value);
        for (let i = 0; i < n; i++) {
          if (i % STEP_ACTORS === STEP_ACTORS - 1) yield;
          if (u8[value + 4 + i] !== 0xc1) continue;
          const at = d.getUint32(vals + 4 * i, true);
          if (at >= len) past(at);
          if (u8[at] !== 0xc1) { if (!keep || keep.wanted({})) actors.push(keep ? keep.slim({}) : {}); continue; }   // (entries() of no dictionary: nothing)
          const m = cnt(b, at);
          if (at + 4 + 8 * m > len) past(at);
          // the actor's entries by their place (the last of a name, as Python's a[...] = keeps it)
          let hT = 0, hV = 0, gV = -1, nV = -1, tV = -1, rV = -1, sV = -1, dV = -1;
          for (let k = 0; k < m; k++) {
            const e = at + 4 + 8 * k, key = d.getUint32(e, true) & 0xffffff, t = u8[e + 3];
            if (key === kHash) { if (t === 0xd5 || t === 0xd3) { hT = t; hV = d.getUint32(e + 4, true); } }
            else if (key === kGyaml) { if (t === 0xa0) gV = d.getUint32(e + 4, true); }
            else if (key === kName) { if (t === 0xa0) nV = d.getUint32(e + 4, true); }
            else if (key === kTranslate) { if (t === 0xc0) tV = d.getUint32(e + 4, true); }
            else if (key === kRotate) { if (t === 0xc0) rV = d.getUint32(e + 4, true); }
            else if (key === kScale) { if (t === 0xc0) sV = d.getUint32(e + 4, true); }
            else if (key === kDynamic) { if (t === 0xc1) dV = d.getUint32(e + 4, true); }
          }
          // (what chests() reads of every actor, kept or not: a break in it skips the file)
          if (hT === 0xd5 && hV + 8 > len) past(hV);
          if (gV >= nStr) throw new Skip("a Gyaml past the file's strings");   // (chests(): strings[v], IndexError)
          if (tV >= 0) { if (tV + 4 > len) past(tV); if (count(u8, tV) === 3 && tV + 20 > len) past(tV); }
          let dn = 0;
          if (dV >= 0) {
            if (dV >= len) past(dV);
            if (u8[dV] === 0xc1) { dn = cnt(b, dV); if (dV + 4 + 8 * dn > len) past(dV); }
          }
          const a: WorldActor = {};
          if (hT === 0xd5) a.h = hex16(d.getUint32(hV + 4, true), d.getUint32(hV, true));
          else if (hT === 0xd3) { a.h = hex16(0, hV); a.h32 = true; }
          if (gV >= 0) a.g = b.str(gV);
          if (dV >= 0) {
            const dyn: NonNullable<WorldActor["d"]> = [];
            for (let j = 0; j < dn; j++) {
              const de = dV + 4 + 8 * j;
              const dk = keys[d.getUint32(de, true) & 0xffffff] ?? "", dt = u8[de + 3], dv = d.getUint32(de + 4, true);
              dyn.push([dk, dt, dt === 0xa0 ? (dv < nStr ? b.str(dv) : null) : dv]);
            }
            a.d = dyn;
          }
          if (keep && !keep.wanted(a)) continue;   // (wanted by its Gyaml and its Dynamic alone: slimmer.ts)
          if (nV >= 0 && ((a.g ?? "").startsWith(names.stone) || a.g === names.anchor)) a.n = nV < nStr ? b.str(nV) : "";
          if (tV >= 0) { const x = three(b, tV); if (x !== null) a.t = x; }
          if (rV >= 0) { const x = three(b, rV); if (x !== null) a.r = x; }
          if (sV >= 0) { const x = three(b, sV); if (x !== null) a.s = x; }
          actors.push(keep ? keep.slim(a) : a);
        }
      }
    }
  } catch (e) {
    if (!(e instanceof Skip) && !(e instanceof RangeError)) throw e;
    f.skipped = e.message;
    return f;
  }
  f.actors = actors;
  f.dropKey = b.keys.includes("Drop__DropActor");
  // byml_parse (4579): whether the whole file reads as a tree, and (stone_places 11068) the Gossip Stones anywhere in it
  const parts = rel.split("/");
  const wantStones = parts.length === 3 && parts[2].endsWith(".bcett.byml.zs") && has(b.u8, names.stone);
  const stones: Array<[string, number[]]> = [];
  let parses = true;
  try {
    yield* walk(b, names.stone, wantStones ? stones : null);
  } catch (e) {
    if (!(e instanceof Skip) && !(e instanceof RangeError)) throw e;
    parses = false;
  }
  f.parses = parses;
  if (wantStones) f.stones = stones;
  return f;
}

/** whether the bytes hold the ASCII text `word` (Python's `word.encode() in d`) */
function has(u8: Uint8Array, word: string): boolean {
  const n = word.length, first = word.charCodeAt(0);
  outer: for (let i = u8.indexOf(first); i >= 0 && i + n <= u8.length; i = u8.indexOf(first, i + 1)) {
    for (let k = 1; k < n; k++) if (u8[i + k] !== word.charCodeAt(k)) continue outer;
    return true;
  }
  return false;
}

/**
 * byml_parse's walk of the whole tree from the root, each container read once (a container the file holds once and
 * names many times reads the same each time): throws Skip where byml_parse raises. `stones`: every dictionary with a
 * Gyaml text of the stone's actor, a Name text and a Translate array is added as [Name, Translate's first three as
 * float32], in the tree's order, once for each place the tree names it (export_seed.py's walk).
 */
function* walk(b: Le, stone: string, stones: Array<[string, number[]]> | null): Generator<void, void, void> {
  if (!b.root) return;
  const u8 = b.u8, d = b.d, len = u8.length, nKeys = b.keys.length, nStr = b.nStrings;
  const kGyaml = b.keys.indexOf("Gyaml"), kName = b.keys.indexOf("Name"), kTranslate = b.keys.indexOf("Translate");
  // a container's state by its place: 0 not read, 1 being read (a tree that holds itself never ends: not a tree),
  // 2 read, no stone in it, 3 read, its stones in `found`
  const state = new Uint8Array(len);
  const found = new Map<number, Array<[string, number[]]>>();
  const out: Array<[string, number[]]> = [];
  const sAt: number[] = [], sI: number[] = [], sFrom: number[] = [];
  let top = -1, values = 0;
  /** a container met: read before (its stones named again), or opened on the stack */
  const enter = (at: number): void => {
    if (at >= len) throw new Skip(`a node past the file's end (${at})`);
    const st = state[at];
    if (st === 2) return;
    if (st === 3) { out.push(...found.get(at)!); return; }
    if (st === 1) throw new Skip("a tree that holds itself");
    const kind = u8[at];
    if (kind !== 0xc1 && kind !== 0xc0) throw new Skip(`a BYML node of type ${kind.toString(16)}`);
    if (at + 4 > len) throw new Skip("a node past the file's end");
    const n = u8[at + 1] | (u8[at + 2] << 8) | (u8[at + 3] << 16);
    if ((kind === 0xc1 ? at + 4 + 8 * n : at + 4 + ((n + 3) & ~3) + 4 * n) > len) throw new Skip("a node past the file's end");
    state[at] = 1;
    const from = out.length;
    if (kind === 0xc1 && stones) {
      // (the dictionary itself first, then its values: the walk's order)
      let gy = -1, name = -1, tr = -1;
      for (let k = 0; k < n; k++) {
        const e = at + 4 + 8 * k, key = d.getUint32(e, true) & 0xffffff, t = u8[e + 3];
        if (key === kGyaml) { if (t === 0xa0) gy = d.getUint32(e + 4, true); }
        else if (key === kName) { if (t === 0xa0) name = d.getUint32(e + 4, true); }
        else if (key === kTranslate) { if (t === 0xc0) tr = d.getUint32(e + 4, true); }
      }
      if (gy >= 0 && name >= 0 && tr >= 0 && gy < nStr && name < nStr && byte(b, tr) === 0xc0 && b.str(gy).startsWith(stone)) {
        const tn = Math.min(cnt(b, tr), 3), tv = tr + 4 + ((cnt(b, tr) + 3) & ~3), at3: number[] = [];
        for (let k = 0; k < tn; k++) {
          const t = byte(b, tr + 4 + k), raw = u32(b, tv + 4 * k);
          if (t >= 0xd0 && t <= 0xd3 || t === 0xff) at3.push(d.getFloat32(tv + 4 * k, true));
          else if (t >= 0xd4 && t <= 0xd6) { u32(b, raw); at3.push(d.getFloat32(raw, true)); }
          else throw new Skip("a Gossip Stone's place is not three numbers");
        }
        out.push([b.str(name), at3]);
      }
    }
    top++;
    sAt[top] = at; sI[top] = 0; sFrom[top] = from;
  };
  enter(b.root);
  while (top >= 0) {
    const at = sAt[top];
    const dict = u8[at] === 0xc1, n = u8[at + 1] | (u8[at + 2] << 8) | (u8[at + 3] << 16);
    const vals = at + 4 + ((n + 3) & ~3);
    const start = sI[top];
    let i = start, down = false;
    for (; i < n; i++) {
      let t: number, raw: number;
      if (dict) {
        const e = at + 4 + 8 * i;
        if ((d.getUint32(e, true) & 0xffffff) >= nKeys) throw new Skip("a key past the file's keys");
        t = u8[e + 3];
        raw = d.getUint32(e + 4, true);
      } else {
        t = u8[at + 4 + i];
        raw = d.getUint32(vals + 4 * i, true);
      }
      if (t === 0xc0 || t === 0xc1) {
        if (raw < len && state[raw] === 2) continue;
        sI[top] = i + 1;
        enter(raw);
        down = true;
        break;
      }
      if (t === 0xa0) { if (raw >= nStr) throw new Skip("a string past the file's strings"); }
      else if (!(t >= 0xd0 && t <= 0xd6) && t !== 0xff) throw new Skip(`a BYML value of type ${t.toString(16)}`);
      // (0xd4-0xd6: data[raw:raw + 8], a slice, never fails)
    }
    values += i - start + 1;
    if (down) { if (values >= STEP_VALUES) { values = 0; yield; } continue; }
    // (enter() may have put a frame above this one only when `down`: here the container is read whole)
    const from = sFrom[top];
    top--;
    if (out.length > from) { state[at] = 3; found.set(at, out.slice(from)); } else state[at] = 2;
    if (values >= STEP_VALUES) { values = 0; yield; }
  }
  if (stones) stones.push(...out);
}

// ---- a table of the game, an archive, a text file's labels ----

/** A plain value of a little-endian BYML: a dictionary an object, an array a list, a text, a number (a 64-bit one and
 *  the like: null). For the game's small tables (RSDB/<name>.Product.<n>.rstbl.byml.zs: an array of rows). */
export function bymlValue(bytes: ArrayBuffer | Uint8Array, maxNodes = 200000): unknown {
  let b: Le;
  try { b = open(bytes); } catch (e) { throw new Error(e instanceof Error ? e.message : String(e)); }
  let left = maxNodes;
  const value = (t: number, where: number): unknown => {
    const raw = u32(b, where);
    if (t === 0xa0) return raw < b.nStrings ? b.str(raw) : null;
    if (t === 0xc0 || t === 0xc1) return node(raw);
    if (t === 0xd0) return raw !== 0;
    if (t === 0xd1) return raw | 0;
    if (t === 0xd3) return raw;
    if (t === 0xd2) return b.d.getFloat32(where, true);
    return null;
  };
  const node = (at: number): unknown => {
    if (--left < 0) throw new Error("a table bigger than this reads");
    const kind = byte(b, at), n = count(b.u8, at);
    if (kind === 0xc1) {
      const out: Record<string, unknown> = {};
      for (let k = 0; k < n; k++) { const e = at + 4 + 8 * k; out[b.keys[u32(b, e) & 0xffffff] ?? ""] = value(b.u8[e + 3], e + 4); }
      return out;
    }
    if (kind === 0xc0) {
      const vals = at + 4 + ((n + 3) & ~3), out: unknown[] = [];
      for (let k = 0; k < n; k++) out.push(value(byte(b, at + 4 + k), vals + 4 * k));
      return out;
    }
    throw new Error(`a BYML node of type ${kind.toString(16)}`);
  };
  try {
    return b.root ? node(b.root) : null;
  } catch (e) {
    throw new Error(e instanceof Error ? e.message : String(e));
  }
}

/** sarc_read (4520) for one file: its bytes in a little-endian SARC archive, or null when the archive has none of that name. */
export function sarcFile(bytes: ArrayBuffer | Uint8Array, name: string): Uint8Array | null {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const d = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 0x20 || String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== "SARC" || d.getUint16(6, true) !== 0xfeff) throw new Error("not a little-endian SARC archive");
  const head = d.getUint16(4, true), dataAt = d.getUint32(12, true);
  if (String.fromCharCode(u8[head], u8[head + 1], u8[head + 2], u8[head + 3]) !== "SFAT") throw new Error("a SARC archive without its file table");
  const n = d.getUint16(head + 6, true), nodes = head + 12, names = nodes + 16 * n + 8;
  for (let i = 0; i < n; i++) {
    const attr = d.getUint32(nodes + 16 * i + 4, true), a = d.getUint32(nodes + 16 * i + 8, true), z = d.getUint32(nodes + 16 * i + 12, true);
    const at = names + (attr & 0xffffff) * 4;
    let same = true;
    for (let k = 0; k < name.length; k++) if (u8[at + k] !== name.charCodeAt(k)) { same = false; break; }
    if (same && u8[at + name.length] === 0) return u8.subarray(dataAt + a, dataAt + z);
  }
  return null;
}

/** msbt_labels (10839): a text file's labels, in the file's own order (its LBL1 groups, each group's labels) */
export function msbtLabels(u8: Uint8Array): string[] {
  const d = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 0x20) throw new Error("a short message file header");
  const out: string[] = [];
  let at = 0x20;
  for (let s = d.getUint16(0x0e, true); s > 0; s--) {
    const body = at + 0x10;
    if (body > u8.length) throw new Error("a short message section header");
    const kind = String.fromCharCode(u8[at], u8[at + 1], u8[at + 2], u8[at + 3]), size = d.getUint32(at + 4, true);
    const end = body + size;
    if (end > u8.length) throw new Error("a message section past the end of the file");
    if (kind === "LBL1") {
      if (size < 4) throw new Error("a short label table");
      const groups = d.getUint32(body, true), first = body + 4 + 8 * groups;
      if (first > end) throw new Error("a short label group table");
      // Count each label against the section too, so repeated group offsets cannot multiply the work.
      let left = end - first;
      for (let g = 0; g < groups; g++) {
        const n = d.getUint32(body + 4 + 8 * g, true);
        let p = body + d.getUint32(body + 8 + 8 * g, true);
        if (n && (p < first || p + 5 * n > end || 5 * n > left)) throw new Error("a label group outside its section");
        for (let k = 0; k < n; k++) {
          if (p >= end) throw new Error("a missing label");
          const ln = u8[p];
          if (p + 5 + ln > end || 5 + ln > left) throw new Error("a short label or its index");
          let label = "";
          for (let c = 0; c < ln; c++) label += String.fromCharCode(u8[p + 1 + c]);   // (the game's labels are ASCII)
          out.push(label);
          p += 5 + ln;
          left -= 5 + ln;
        }
      }
    }
    at = body + 16 * Math.ceil(size / 16);
  }
  return out;
}

/** Runs a generator to its end, waiting (`wait`: the next frame) whenever `ms` of `now`'s clock have gone by since the last wait. */
export async function run<T>(g: Generator<void, T, void>, wait: () => Promise<unknown>, now: () => number, ms: number): Promise<T> {
  let t = now();
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
    if (now() - t >= ms) { await wait(); t = now(); }
  }
}

/** Runs a generator to its end at once (tools and tests). */
export function runNow<T>(g: Generator<void, T, void>): T {
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}
