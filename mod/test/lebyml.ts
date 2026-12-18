// A small little-endian BYML writer for the tests (the layout the game's map files and tables have: "YB", a key table,
// a string table, a root), and writers of the two other forms the run-time world reads: a SARC archive and an MSBT
// text file's labels. Made-up data only: no game data.

/** A value to write: a dictionary, an array, a text, a float, a 64-bit number, or a raw value of a BYML type. */
export type Node =
  | { dict: [string, Node][] }
  | { array: Node[] }
  | { s: string }
  /** a text by an index past the file's strings */
  | { sPast: number }
  | { f: number }
  | { u64: string }            // 16 hex digits
  | { t: number; v: number }   // a type byte and its 32 bits (0xd0 bool, 0xd1 int, 0xd3 uint, or a type no reader knows)
  /** a node written once and named again wherever it is used (the game's files hold a repeated node once) */
  | { shared: Node };

export const dict = (o: Record<string, Node>): Node => ({ dict: Object.entries(o) });
export const arr = (...items: Node[]): Node => ({ array: items });
export const str = (s: string): Node => ({ s });
export const f32 = (f: number): Node => ({ f });
export const int = (v: number): Node => ({ t: 0xd1, v: v >>> 0 });
export const bool = (v: boolean): Node => ({ t: 0xd0, v: v ? 1 : 0 });
export const u32v = (v: number): Node => ({ t: 0xd3, v: v >>> 0 });
export const u64 = (hex: string): Node => ({ u64: hex });
export const vec3 = (v: readonly number[]): Node => arr(...v.map(f32));

/** The file's bytes. `moreKeys`: keys in the key table that no dictionary uses. */
export function leByml(root: Node, moreKeys: readonly string[] = [], magic = "YB"): Uint8Array {
  const keys = new Set<string>(moreKeys), strings = new Set<string>();
  const gather = (n: Node): void => {
    if ("dict" in n) for (const [k, v] of n.dict) { keys.add(k); gather(v); }
    else if ("array" in n) n.array.forEach(gather);
    else if ("s" in n) strings.add(n.s);
    else if ("shared" in n) gather(n.shared);
  };
  gather(root);
  const K = [...keys].sort(), S = [...strings].sort();
  const out: number[] = [];
  const u32 = (v: number): void => { out.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255); };
  const set32 = (at: number, v: number): void => { out[at] = v & 255; out[at + 1] = (v >>> 8) & 255; out[at + 2] = (v >>> 16) & 255; out[at + 3] = (v >>> 24) & 255; };
  const pad = (n = 4): void => { while (out.length % n) out.push(0); };
  out.push(magic.charCodeAt(0), magic.charCodeAt(1), 7, 0);
  u32(0); u32(0); u32(0);
  const table = (names: string[]): number => {
    const at = out.length;
    out.push(0xc2, names.length & 255, (names.length >> 8) & 255, (names.length >> 16) & 255);
    const offs = out.length;
    for (let i = 0; i <= names.length; i++) u32(0);
    names.forEach((name, i) => {
      set32(offs + 4 * i, out.length - at);
      for (const b of utf8(name)) out.push(b);
      out.push(0);
    });
    set32(offs + 4 * names.length, out.length - at);
    pad();
    return at;
  };
  set32(4, table(K));
  set32(8, table(S));
  const shared = new Map<Node, [number, number]>();
  /** a value's [type, the 32 bits held where it is named] */
  const emit = (n: Node): [number, number] => {
    if ("shared" in n) {
      let was = shared.get(n.shared);
      if (!was) { was = emit(n.shared); shared.set(n.shared, was); }
      return was;
    }
    if ("s" in n) return [0xa0, S.indexOf(n.s)];
    if ("sPast" in n) return [0xa0, S.length + n.sPast];
    if ("f" in n) { const b = new DataView(new ArrayBuffer(4)); b.setFloat32(0, n.f, true); return [0xd2, b.getUint32(0, true)]; }
    if ("u64" in n) {
      pad(8);
      const at = out.length;
      u32(parseInt(n.u64.slice(8), 16)); u32(parseInt(n.u64.slice(0, 8), 16));
      return [0xd5, at];
    }
    if ("t" in n) return [n.t, n.v];
    if ("dict" in n) {
      const rows = n.dict.map(([k, v]) => [K.indexOf(k), emit(v)] as const).sort((a, b) => a[0] - b[0]);
      pad();
      const at = out.length;
      out.push(0xc1, rows.length & 255, (rows.length >> 8) & 255, (rows.length >> 16) & 255);
      for (const [k, [t, v]] of rows) { out.push(k & 255, (k >> 8) & 255, (k >> 16) & 255, t); u32(v); }
      return [0xc1, at];
    }
    const rows = n.array.map(emit);
    pad();
    const at = out.length;
    out.push(0xc0, rows.length & 255, (rows.length >> 8) & 255, (rows.length >> 16) & 255);
    for (const [t] of rows) out.push(t);
    pad();
    for (const [, v] of rows) u32(v);
    return [0xc0, at];
  };
  set32(12, emit(root)[1]);
  return Uint8Array.from(out);
}

function utf8(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** A little-endian SARC archive of `files` (name -> bytes), in the layout sarc_read reads. */
export function sarc(files: Record<string, Uint8Array>): Uint8Array {
  const names = Object.keys(files);
  const nameBytes: number[] = [], nameAt: number[] = [];
  for (const n of names) {
    nameAt.push(nameBytes.length / 4);
    for (const b of utf8(n)) nameBytes.push(b);
    nameBytes.push(0);
    while (nameBytes.length % 4) nameBytes.push(0);
  }
  const head = 0x14 + 12 + 16 * names.length + 8 + nameBytes.length;
  const dataAt = (head + 7) & ~7;
  const blobs: [number, number][] = [];
  let size = 0;
  for (const n of names) { size = (size + 7) & ~7; blobs.push([size, size + files[n].length]); size += files[n].length; }
  const out = new Uint8Array(dataAt + size), d = new DataView(out.buffer);
  out.set([0x53, 0x41, 0x52, 0x43]);
  d.setUint16(4, 0x14, true); d.setUint16(6, 0xfeff, true); d.setUint32(8, out.length, true); d.setUint32(12, dataAt, true); d.setUint16(16, 0x0100, true);
  out.set([0x53, 0x46, 0x41, 0x54], 0x14);
  d.setUint16(0x18, 12, true); d.setUint16(0x1a, names.length, true); d.setUint32(0x1c, 101, true);
  names.forEach((n, i) => {
    const at = 0x20 + 16 * i;
    d.setUint32(at, i, true); d.setUint32(at + 4, 0x01000000 | nameAt[i], true); d.setUint32(at + 8, blobs[i][0], true); d.setUint32(at + 12, blobs[i][1], true);
    out.set(files[n], dataAt + blobs[i][0]);
  });
  const sfnt = 0x20 + 16 * names.length;
  out.set([0x53, 0x46, 0x4e, 0x54], sfnt);
  d.setUint16(sfnt + 4, 8, true);
  out.set(nameBytes, sfnt + 8);
  return out;
}

/** An MSBT text file with only its labels (LBL1), in `groups` (the file's own order: each group's labels in turn),
 *  after a section of another kind. */
export function msbt(groups: readonly (readonly string[])[]): Uint8Array {
  const body: number[] = [];
  const u32 = (v: number, to = body): void => { to.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255); };
  u32(groups.length);
  const table = body.length;
  for (let g = 0; g < groups.length; g++) { u32(0); u32(0); }
  let index = 0;
  groups.forEach((labels, g) => {
    const at = body.length;
    body[table + 8 * g] = labels.length;
    body[table + 8 * g + 4] = at & 255; body[table + 8 * g + 5] = (at >> 8) & 255;
    for (const l of labels) { body.push(l.length); for (const c of l) body.push(c.charCodeAt(0)); u32(index++); }
  });
  const out: number[] = [];
  for (const c of "MsgStdBn") out.push(c.charCodeAt(0));
  out.push(0xff, 0xfe, 0, 0, 0, 3, 2, 0);   // BOM, ..., the count of sections at 0x0e
  while (out.length < 0x20) out.push(0);
  const section = (kind: string, bytes: number[]): void => {
    for (const c of kind) out.push(c.charCodeAt(0));
    u32(bytes.length, out);
    for (let k = 0; k < 8; k++) out.push(0);
    out.push(...bytes);
    while ((out.length - 0x20) % 16) out.push(0xab);
  };
  section("ATR1", [1, 2, 3, 4, 5]);
  section("LBL1", body);
  return Uint8Array.from(out);
}
