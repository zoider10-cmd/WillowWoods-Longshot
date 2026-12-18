// Made-up map files for the Map tab's tests, in the game's layouts but with nothing of the game: a little-endian BYML
// of plain values (the map list and its captures), and a BNTX of one ASTC 5x5 texture whose blocks are void-extent
// blocks (one colour each), laid out block-linear as the Switch 2's (src/mappic.ts gobOffset).

import { gobOffset } from "../src/mappic.ts";

/** A little-endian BYML (version 7) of plain values: objects, arrays, strings, numbers (floats). */
export function bymlLE(root: unknown): Uint8Array {
  const keys = new Set<string>(), strings = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { keys.add(k); walk(x); }
    else if (typeof v === "string") strings.add(v);
  };
  walk(root);
  const K = [...keys].sort(), S = [...strings].sort();
  const out: number[] = [];
  const u8 = (v: number): void => { out.push(v & 255); };
  const u24 = (v: number): void => { u8(v); u8(v >> 8); u8(v >> 16); };
  const u32 = (v: number): void => { u8(v); u8(v >> 8); u8(v >> 16); u8(v >>> 24); };
  const set32 = (at: number, v: number): void => { out[at] = v & 255; out[at + 1] = (v >> 8) & 255; out[at + 2] = (v >> 16) & 255; out[at + 3] = (v >>> 24) & 255; };
  const pad = (): void => { while (out.length % 4) out.push(0); };
  out.push(0x59, 0x42, 7, 0); u32(0); u32(0); u32(0);
  const table = (list: string[]): number => {
    pad();
    const at = out.length;
    u8(0xc2); u24(list.length);
    const offs = out.length;
    for (let i = 0; i <= list.length; i++) u32(0);
    list.forEach((s, i) => { set32(offs + 4 * i, out.length - at); for (const ch of s) u8(ch.charCodeAt(0)); u8(0); });
    set32(offs + 4 * list.length, out.length - at);
    return at;
  };
  set32(4, table(K));
  set32(8, table(S));
  const f32 = (v: number): number => { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, v, true); return d.getUint32(0, true); };
  const typeOf = (v: unknown): number => (Array.isArray(v) ? 0xc0 : v && typeof v === "object" ? 0xc1 : typeof v === "string" ? 0xa0 : 0xd2);
  const node = (v: unknown): number => {
    // (children first, then this container)
    const kids = new Map<unknown, number>();
    const items = Array.isArray(v) ? v : Object.values(v as object);
    for (const x of items) if (x && typeof x === "object") kids.set(x, node(x));
    const val = (x: unknown): number => (x && typeof x === "object" ? kids.get(x)! : typeof x === "string" ? S.indexOf(x) : f32(Number(x)));
    pad();
    const at = out.length;
    if (Array.isArray(v)) {
      u8(0xc0); u24(v.length);
      for (const x of v) u8(typeOf(x));
      pad();
      for (const x of v) u32(val(x));
    } else {
      const e = Object.entries(v as object).sort(([a], [b]) => (a < b ? -1 : 1));
      u8(0xc1); u24(e.length);
      for (const [k, x] of e) { u24(K.indexOf(k)); u8(typeOf(x)); u32(val(x)); }
    }
    return at;
  };
  set32(12, node(root));
  return new Uint8Array(out);
}

/** A void-extent ASTC block: one colour (RGBA8, each made 16 bits) */
export function voidBlock(r: number, g: number, b: number, a: number): number[] {
  const c = (v: number): number[] => [v, v];   // (v * 257: the 16-bit value whose top byte is v)
  return [0xfc, 0xfd, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...c(r), ...c(g), ...c(b), ...c(a)];
}

/** A BNTX of one ASTC 5x5 texture `w` x `h` texels (sRGB, 0x2f06), one GOB a block of rows, its blocks from
 *  `block(x, y)` (16 bytes each). */
export function bntx(w: number, h: number, block: (x: number, y: number) => number[]): Uint8Array {
  const bw = Math.ceil(w / 5), bh = Math.ceil(h / 5), gobs = 1, pitch = Math.ceil(bw * 16 / 64);
  const size = Math.ceil(bh / (8 * gobs)) * 512 * gobs * pitch;
  const DATA = 0x100;
  const b = new Uint8Array(DATA + size);
  const dv = new DataView(b.buffer);
  b.set([0x42, 0x4e, 0x54, 0x58]);   // "BNTX"
  dv.setUint32(0x24, 1, true);
  dv.setBigUint64(0x28, 0x40n, true);   // the texture list: one pointer
  dv.setBigUint64(0x40, 0x48n, true);   // the BRTI at 0x48
  const p = 0x48;
  dv.setUint32(p + 0x1c, 0x2f06, true);
  dv.setUint32(p + 0x24, w, true);
  dv.setUint32(p + 0x28, h, true);
  dv.setUint32(p + 0x34, 0, true);   // (log2 of the GOBs a block: 1)
  dv.setBigUint64(p + 0x70, 0xc8n, true);   // the mip table
  dv.setBigUint64(0xc8, BigInt(DATA), true);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) b.set(block(x, y), DATA + gobOffset(x * 16, y, gobs, pitch));
  return b;
}
