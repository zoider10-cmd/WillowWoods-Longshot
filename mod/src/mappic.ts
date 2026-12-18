// The Map tab's picture: the game's own map of an area, read from the player's game at run time (romfs.load), never
// shipped. Pure here (no Longshot module), so the tests and a worker can use it:
// - bntxTexture: the first texture of a BNTX (the Switch 2's, "Ounc"): its format, size, and where its blocks are;
// - mapPicture: its ASTC blocks decoded (src/astc.ts), each cell of a smaller grid the mean of the texels in it;
// - paletteOf / runsOf: the picture in a few colours, as runs of one colour a row (a Canvas's d.rects, one call a
//   colour), under a cap of rectangles (a Canvas draws 10,000 commands at most, a mod's canvases 20,000).
// Where the picture lies in the world (the game's Game/MapMenuInfo and Game/MapCaptureInfo, read as Willow Woods
// did, Hookshot nx2/map_assets.py): its middle is the capture camera's X and Z, its width the capture's Height in
// metres, x to the right and z down.

import { decodeBlock } from "./astc.ts";

/** ASTC block sizes by the BNTX format's high byte */
export const ASTC_BLOCK: Readonly<Record<number, readonly [number, number]>> = {
  0x2d: [4, 4], 0x2e: [5, 4], 0x2f: [5, 5], 0x30: [6, 5], 0x31: [6, 6], 0x32: [8, 5], 0x33: [8, 6], 0x34: [8, 8],
};

export interface Texture { format: number; width: number; height: number; gobs: number; data: number }

const u32 = (b: Uint8Array, o: number): number => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
const u64 = (b: Uint8Array, o: number): number => u32(b, o) + u32(b, o + 4) * 2 ** 32;

/** the first texture of a BNTX */
export function bntxTexture(b: Uint8Array): Texture | null {
  if (b.length < 0x30 || String.fromCharCode(b[0], b[1], b[2], b[3]) !== "BNTX") return null;
  const count = u32(b, 0x24);
  if (!count) return null;
  const info = u64(b, 0x28);
  const p = u64(b, info);
  const mips = u64(b, p + 0x70);
  return { format: u32(b, p + 0x1c), width: u32(b, p + 0x24), height: u32(b, p + 0x28), gobs: 1 << u32(b, p + 0x34), data: u64(b, mips) };
}

/** a byte's place in a block-linear texture (x in bytes, y in rows of blocks): the Switch 2's GOB (the Tegra X1's with
 *  offset bits 5 and 6 swapped; Hookshot wheel_assets.py gob_offset) */
export function gobOffset(x: number, y: number, gobs: number, pitch: number): number {
  const a = Math.floor(y / (8 * gobs)) * 512 * gobs * pitch + Math.floor(x / 64) * 512 * gobs + Math.floor((y % (8 * gobs)) / 8) * 512;
  return a + (((x & 63) >> 5) << 8 | ((y & 7) >> 2) << 7 | ((x & 31) >> 4) << 6 | ((y >> 1) & 1) << 5 | (y & 1) << 4 | (x & 15));
}

/** A picture made small: `w` x `h` cells, RGBA8 each (the mean of the texels it covers; alpha the covered share). */
export interface Small { w: number; h: number; rgba: Uint8Array }

/** The blocks of a texture, a cell each: sums of the texels' colours (weighted by their alpha) and alphas, and the
 *  texels counted, filled row of blocks by row (decodeRows), made a picture by blockPicture. */
export interface BlockSums { bw: number; bh: number; sum: Float64Array; cnt: Uint32Array }

export function blockSums(t: Texture): BlockSums | null {
  const bs = ASTC_BLOCK[t.format >> 8];
  if (!bs) return null;
  const bw = Math.ceil(t.width / bs[0]), bh = Math.ceil(t.height / bs[1]);
  return { bw, bh, sum: new Float64Array(bw * bh * 4), cnt: new Uint32Array(bw * bh) };
}

/** The bytes of the texture's first level as laid out (block-linear): its data offset on, for this many bytes. */
export function levelBytes(t: Texture): number {
  const bs = ASTC_BLOCK[t.format >> 8];
  if (!bs) return 0;
  const bw = Math.ceil(t.width / bs[0]), bh = Math.ceil(t.height / bs[1]);
  const pitch = Math.ceil(bw * 16 / 64);
  return Math.ceil(bh / (8 * t.gobs)) * 512 * t.gobs * pitch;
}

/** The rows of blocks y0 to y1 (not y1) decoded into `acc`; `b` the first level's bytes (levelBytes from its data
 *  offset). False: the bytes cut short. */
export function decodeRows(b: Uint8Array, t: Texture, acc: BlockSums, y0: number, y1: number): boolean {
  const [bx, by] = ASTC_BLOCK[t.format >> 8];
  const pitch = Math.ceil(acc.bw * 16 / 64);
  const texels = new Uint8Array(bx * by * 4);
  for (let y = y0; y < Math.min(y1, acc.bh); y++) {
    for (let x = 0; x < acc.bw; x++) {
      const at = gobOffset(x * 16, y, t.gobs, pitch);
      if (at + 16 > b.length) return false;
      decodeBlock(b, at, bx, by, texels);
      const c = y * acc.bw + x;
      let r = 0, g = 0, bl = 0, a = 0, n = 0;
      for (let j = 0; j < by && y * by + j < t.height; j++)
        for (let i = 0; i < bx && x * bx + i < t.width; i++) {
          const k = (j * bx + i) * 4, al = texels[k + 3];
          r += texels[k] * al; g += texels[k + 1] * al; bl += texels[k + 2] * al; a += al; n++;
        }
      acc.sum[c * 4] = r; acc.sum[c * 4 + 1] = g; acc.sum[c * 4 + 2] = bl; acc.sum[c * 4 + 3] = a; acc.cnt[c] = n;
    }
  }
  return true;
}

/** The blocks' sums made `w` cells wide (the height in proportion): each cell the mean of the blocks whose middle is in it. */
export function shrink(acc: BlockSums, w: number): Small {
  w = Math.max(1, Math.min(w, acc.bw));
  const h = Math.max(1, Math.round(w * acc.bh / acc.bw));
  const sum = new Float64Array(w * h * 4), cnt = new Uint32Array(w * h);
  for (let y = 0; y < acc.bh; y++) {
    const cy = Math.min(h - 1, Math.floor((y + 0.5) * h / acc.bh));
    for (let x = 0; x < acc.bw; x++) {
      const cx = Math.min(w - 1, Math.floor((x + 0.5) * w / acc.bw)), c = cy * w + cx, k = y * acc.bw + x;
      for (let ch = 0; ch < 4; ch++) sum[c * 4 + ch] += acc.sum[k * 4 + ch];
      cnt[c] += acc.cnt[k];
    }
  }
  const rgba = new Uint8Array(w * h * 4);
  for (let c = 0; c < w * h; c++) {
    const a = sum[c * 4 + 3];
    if (a > 0) for (let ch = 0; ch < 3; ch++) rgba[c * 4 + ch] = Math.round(sum[c * 4 + ch] / a);
    rgba[c * 4 + 3] = cnt[c] ? Math.round(a / cnt[c]) : 0;
  }
  return { w, h, rgba };
}

/** The texture decoded whole (the tests, a tool): `w` cells wide. */
export function mapPicture(b: Uint8Array, t: Texture, w: number): Small | null {
  const acc = blockSums(t);
  if (!acc) return null;
  if (!decodeRows(b.subarray(t.data), t, acc, 0, acc.bh)) return null;
  return shrink(acc, w);
}

/** A picture in a few colours: `colors` ("#rrggbb"), each cell's index (-1: see-through). */
export interface Paletted { w: number; h: number; colors: string[]; index: Int16Array }

const hex = (v: number): string => v.toString(16).padStart(2, "0");

/** The picture's colours cut to `k` at most (median cut over the opaque cells; a cell under half opaque left out). */
export function paletteOf(p: Small, k: number): Paletted {
  const cells: number[] = [];
  for (let c = 0; c < p.w * p.h; c++) if (p.rgba[c * 4 + 3] >= 128) cells.push(c);
  const boxes: number[][] = cells.length ? [cells] : [];
  const ch = (c: number, i: number): number => p.rgba[c * 4 + i];
  while (boxes.length < k) {
    // the box with the widest channel range, cut at its median
    let best = -1, bestRange = 0, bestCh = 0;
    boxes.forEach((bx, i) => {
      if (bx.length < 2) return;
      for (let c = 0; c < 3; c++) {
        let lo = 255, hi = 0;
        for (const x of bx) { const v = ch(x, c); if (v < lo) lo = v; if (v > hi) hi = v; }
        if (hi - lo > bestRange) { bestRange = hi - lo; best = i; bestCh = c; }
      }
    });
    if (best < 0 || bestRange < 4) break;
    // (cut at the median's value, never between two cells of one value: a colour is never split in two)
    const bx = boxes[best].sort((a, b) => ch(a, bestCh) - ch(b, bestCh));
    const med = ch(bx[bx.length >> 1], bestCh);
    let cut = bx.findIndex((x) => ch(x, bestCh) >= med);
    if (cut <= 0) cut = bx.findIndex((x) => ch(x, bestCh) > med);
    boxes.splice(best, 1, bx.slice(0, cut), bx.slice(cut));
  }
  // (the most cells first: the order the colours are drawn in, a colour covered by those after it)
  boxes.sort((a, b) => b.length - a.length);
  const index = new Int16Array(p.w * p.h).fill(-1);
  const colors = boxes.map((bx, i) => {
    let r = 0, g = 0, b = 0;
    for (const x of bx) { r += ch(x, 0); g += ch(x, 1); b += ch(x, 2); index[x] = i; }
    const n = bx.length;
    return `#${hex(Math.round(r / n))}${hex(Math.round(g / n))}${hex(Math.round(b / n))}`;
  });
  return { w: p.w, h: p.h, colors, index };
}

/** Each colour's rectangles: runs of one colour along a row, a run the same as the row's above it grown down
 *  instead (x, y, w, h in cells, four numbers a rectangle). With `cover`, the colours are drawn in their order (the
 *  palette's: the most cells first) and a colour's run may pass over the cells of any colour drawn after it, which are
 *  drawn over it: a field's colour is a few big rectangles under the paths and houses, not hundreds round them. A run
 *  never covers a see-through cell or one of a colour drawn before it, and starts and ends on its own colour. */
export function runsOf(p: Paletted, cover = false): { rects: number[][]; count: number } {
  const rects: number[][] = p.colors.map(() => []);
  let count = 0;
  for (let c = 0; c < p.colors.length; c++) {
    // open runs of the row above: key x0,x1 → the rectangle's place in the colour's list
    let open = new Map<number, number>();
    const list = rects[c];
    for (let y = 0; y < p.h; y++) {
      const next = new Map<number, number>(), row = y * p.w;
      let x = 0;
      while (x < p.w) {
        const v = p.index[row + x];
        if (v !== c) { x++; continue; }
        // (the run: its own cells, and with cover the later colours' between them, ended at its last own cell)
        let e = x + 1, last = x + 1;
        while (e < p.w) {
          const u = p.index[row + e];
          if (u === c) last = e + 1;
          else if (!cover || u < c) break;
          e++;
        }
        const key = x * 65536 + last;
        const at = open.get(key);
        if (at !== undefined) { list[at + 3]++; next.set(key, at); }
        else { next.set(key, list.length); list.push(x, y, last - x, 1); count++; }
        x = last;
      }
      open = next;
    }
  }
  return { rects, count };
}

/** A picture as drawn: its cells, each colour's rectangles (x, y, w, h in cells). */
export interface Drawn { w: number; h: number; colors: string[]; rects: number[][]; count: number }

/** The finest picture within `most` rectangles: from `widths` (widest first), the first whose runs fit (else the last). */
export function fitted(acc: BlockSums, widths: readonly number[], colors: number, most: number, smooth = 0, cover = false): Drawn {
  let out: Drawn | null = null;
  for (const w of widths) {
    const pal0 = paletteOf(shrink(acc, w), colors), pal = smooth ? smoothed(pal0, smooth) : pal0;
    const runs = runsOf(pal, cover);
    out = { w: pal.w, h: pal.h, colors: pal.colors, rects: runs.rects, count: runs.count };
    if (runs.count <= most) break;
  }
  return out!;
}

/** A picture's cells in colours already chosen (the overview's): each opaque cell the nearest of them, a cell under
 *  half opaque see-through. */
export function inColors(p: Small, colors: readonly string[]): Paletted {
  const pal = colors.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  const index = new Int16Array(p.w * p.h).fill(-1);
  for (let c = 0; c < p.w * p.h; c++) {
    if (p.rgba[c * 4 + 3] < 128) continue;
    const r = p.rgba[c * 4], g = p.rgba[c * 4 + 1], b = p.rgba[c * 4 + 2];
    let best = 0, bestD = Infinity;
    for (let k = 0; k < pal.length; k++) {
      const d = (r - pal[k][0]) ** 2 + (g - pal[k][1]) ** 2 + (b - pal[k][2]) ** 2;
      if (d < bestD) { bestD = d; best = k; }
    }
    index[c] = best;
  }
  return { w: p.w, h: p.h, colors: [...colors], index };
}

/** Specks smoothed away: `passes` times, a cell takes the colour most of its 3 x 3 neighbourhood has (5 of 9 at least,
 *  see-through counted as a colour): a lone cell or a ragged edge, which costs a rectangle each, goes; a field, a road or
 *  a river a cell or more wide stays. */
export function smoothed(p: Paletted, passes: number): Paletted {
  let cur = p.index;
  const k = p.colors.length + 1, counts = new Int32Array(k);
  for (let n = 0; n < passes; n++) {
    const next = new Int16Array(cur.length);
    for (let y = 0; y < p.h; y++)
      for (let x = 0; x < p.w; x++) {
        counts.fill(0);
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= p.h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx >= 0 && xx < p.w) counts[cur[yy * p.w + xx] + 1]++;
          }
        }
        let best = cur[y * p.w + x] + 1;
        for (let c = 0; c < k; c++) if (counts[c] > counts[best]) best = c;
        next[y * p.w + x] = counts[best] >= 5 ? best - 1 : cur[y * p.w + x];
      }
    cur = next;
  }
  return { w: p.w, h: p.h, colors: p.colors, index: cur };
}

/** A tile of a detailed picture: its first cell, its size, and its colours' rectangles (x, y, w, h in the whole's cells) */
export interface Tile { x: number; y: number; w: number; h: number; count: number; rects: number[][] }

/** A picture cut in `n` x `n` tiles, each its own runs (a close-up draws only the tiles it shows). */
export function tilesOf(p: Paletted, n: number, cover = false): Tile[] {
  const tw = Math.ceil(p.w / n), th = Math.ceil(p.h / n), out: Tile[] = [];
  for (let ty = 0; ty < n; ty++)
    for (let tx = 0; tx < n; tx++) {
      const x0 = tx * tw, y0 = ty * th, w = Math.max(0, Math.min(tw, p.w - x0)), h = Math.max(0, Math.min(th, p.h - y0));
      const index = new Int16Array(w * h);
      for (let y = 0; y < h; y++) index.set(p.index.subarray((y0 + y) * p.w + x0, (y0 + y) * p.w + x0 + w), y * w);
      const r = runsOf({ w, h, colors: p.colors, index }, cover);
      for (const list of r.rects) for (let i = 0; i < list.length; i += 4) { list[i] += x0; list[i + 1] += y0; }
      out.push({ x: x0, y: y0, w, h, count: r.count, rects: r.rects });
    }
  return out;
}

/** Several pictures' block sums made one, each where its place puts it (a block of the coarsest's size, metres a block):
 *  in order, a later one over the ones before where it is at least half opaque, and where nothing is yet. The place of
 *  the whole: its middle and its width. */
export function joinSums(parts: readonly { acc: BlockSums; place: MapPlace }[]): { acc: BlockSums; place: MapPlace } {
  if (parts.length === 1) return parts[0];
  const mpb = Math.max(...parts.map((p) => p.place.size / p.acc.bw));   // (metres a block)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of parts) {
    const w = p.place.size, h = w * p.acc.bh / p.acc.bw;
    x0 = Math.min(x0, p.place.x - w / 2); x1 = Math.max(x1, p.place.x + w / 2);
    z0 = Math.min(z0, p.place.z - h / 2); z1 = Math.max(z1, p.place.z + h / 2);
  }
  const bw = Math.max(1, Math.round((x1 - x0) / mpb)), bh = Math.max(1, Math.round((z1 - z0) / mpb));
  const out: BlockSums = { bw, bh, sum: new Float64Array(bw * bh * 4), cnt: new Uint32Array(bw * bh) };
  for (const p of parts) {
    const one: BlockSums = { bw, bh, sum: new Float64Array(bw * bh * 4), cnt: new Uint32Array(bw * bh) };
    const k = p.place.size / p.acc.bw, left = p.place.x - p.place.size / 2, top = p.place.z - k * p.acc.bh / 2;
    for (let y = 0; y < p.acc.bh; y++) {
      const ty = Math.floor((top + (y + 0.5) * k - z0) / mpb);
      if (ty < 0 || ty >= bh) continue;
      for (let x = 0; x < p.acc.bw; x++) {
        const tx = Math.floor((left + (x + 0.5) * k - x0) / mpb);
        if (tx < 0 || tx >= bw) continue;
        const c = ty * bw + tx, f = y * p.acc.bw + x;
        for (let ch = 0; ch < 4; ch++) one.sum[c * 4 + ch] += p.acc.sum[f * 4 + ch];
        one.cnt[c] += p.acc.cnt[f];
      }
    }
    for (let c = 0; c < bw * bh; c++) {
      if (!one.cnt[c]) continue;
      if (out.cnt[c] && one.sum[c * 4 + 3] / one.cnt[c] < 128) continue;   // (under half opaque: the one before stays)
      for (let ch = 0; ch < 4; ch++) out.sum[c * 4 + ch] = one.sum[c * 4 + ch];
      out.cnt[c] = one.cnt[c];
    }
  }
  return { acc: out, place: { x: (x0 + x1) / 2, z: (z0 + z1) / 2, size: x1 - x0 } };
}

/** Where a picture lies in the world: its middle (camera X, Z) and its width in metres. */
export interface MapPlace { x: number; z: number; size: number }

/** A world point (x, z) on a picture `w` x `h` (any unit) of that place: x to the right, z down, a metre width / size
 *  units both ways. */
export function onPicture(place: MapPlace, w: number, h: number, x: number, z: number): [number, number] {
  const k = w / place.size;
  return [w / 2 + (x - place.x) * k, h / 2 + (z - place.z) * k];
}

// ---- the game's map list (Game/MapMenuInfo, Game/MapCaptureInfo): a BYML of plain values ----

/** A BYML (little- or big-endian, version 2 to 7) as plain values: dictionaries as objects, arrays, strings, numbers,
 *  booleans; a 64-bit number as a number. */
export function readByml(b: Uint8Array): unknown {
  const le = b[0] === 0x59 && b[1] === 0x42;
  if (!le && !(b[0] === 0x42 && b[1] === 0x59)) throw new Error("not a BYML");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u32 = (o: number): number => dv.getUint32(o, le);
  const u24 = (o: number): number => (le ? b[o] | b[o + 1] << 8 | b[o + 2] << 16 : b[o] << 16 | b[o + 1] << 8 | b[o + 2]);
  const table = (o: number): string[] => {
    if (!o) return [];
    const n = u24(o + 1), out: string[] = [];
    for (let i = 0; i < n; i++) {
      let at = o + u32(o + 4 + 4 * i), str = "";
      while (b[at]) str += String.fromCharCode(b[at++]);
      out.push(str);
    }
    return out;
  };
  const keys = table(u32(4)), strings = table(u32(8));
  const value = (type: number, v: number, at: number): unknown => {
    switch (type) {
      case 0xa0: return strings[v];
      case 0xc0: case 0xc1: return node(v);
      case 0xd0: return v !== 0;
      case 0xd1: return dv.getInt32(at, le);
      case 0xd2: return dv.getFloat32(at, le);
      case 0xd3: return v;
      case 0xd4: case 0xd5: return Number(le ? dv.getBigUint64(v, true) : dv.getBigUint64(v, false));
      case 0xd6: return dv.getFloat64(v, le);
      default: return null;
    }
  };
  const node = (o: number): unknown => {
    const type = b[o], n = u24(o + 1);
    if (type === 0xc1) {
      const out: Record<string, unknown> = {};
      for (let i = 0; i < n; i++) {
        const e = o + 4 + 8 * i;
        out[keys[u24(e)]] = value(b[e + 3], u32(e + 4), e + 4);
      }
      return out;
    }
    if (type === 0xc0) {
      const vals = o + 4 + ((n + 3) & ~3), out: unknown[] = [];
      for (let i = 0; i < n; i++) out.push(value(b[o + 4 + i], u32(vals + 4 * i), vals + 4 * i));
      return out;
    }
    return null;
  };
  return node(u32(12));
}

/** An outdoor area's map picture: its texture's name and where it lies; and the pictures drawn under it, each by its own
 *  place (Lake Hylia's under Hyrule Field's: the lake's checks are the field's, south of its picture). */
export interface FieldMap { texture: string; place: MapPlace; under?: FieldMap[] }

/** A map whose checks are another folder's (Willow Woods' FOLDER_OF: Lake Hylia's checks are Hyrule Field's) */
const FOLDER_OF: Readonly<Record<string, string>> = { LakeHylia: "HyruleField" };

/** Each Banc folder's outdoor pictures by age ("C", "A"), from the map list and its captures (the n-th map has the n-th
 *  capture): as Willow Woods' map_assets.py pictures(), its outdoor rows. A later map of the same folder and age takes
 *  over. Another folder's map whose checks are this folder's is drawn under its own (Lake Hylia's under Hyrule Field's,
 *  as Willow Woods drew them), or is its picture when it has none of its own. */
export function fieldMaps(menu: unknown, captures: unknown): Map<string, FieldMap> {
  const m = (menu as { MapMenuParamArray?: unknown[] })?.MapMenuParamArray ?? [];
  const c = (captures as { MapCaptureParamArray?: unknown[] })?.MapCaptureParamArray ?? [];
  const own = new Map<string, FieldMap>(), under = new Map<string, FieldMap>();
  m.forEach((e, i) => {
    const cap = c[i] as { CameraPos?: { X?: number; Z?: number }; Height?: number } | undefined;
    if (!cap?.Height) return;
    const place = { x: Number(cap.CameraPos?.X ?? 0), z: Number(cap.CameraPos?.Z ?? 0), size: Number(cap.Height) };
    const entry = e as { BancName?: string[]; TextureName?: string[] };
    for (const age of [0, 1]) {
      const banc = entry.BancName?.[age], tex = entry.TextureName?.[age];
      if (!banc || !tex || !/_(Child|Adult)_\d+$/.test(tex)) continue;   // (outdoor pictures: <Area>_<Age>_<nn>)
      const base = banc.replace(/_(Child|Adult)(_Alternative)?$/, "");
      const folder = FOLDER_OF[base] ?? base;
      (folder === base ? own : under).set(`${folder}|${"CA"[age]}`, { texture: tex, place });
    }
  });
  for (const [k, v] of under) {
    const o = own.get(k);
    if (o) own.set(k, { ...o, under: [v] }); else own.set(k, v);
  }
  return own;
}

// ---- base64, for a worker's messages (JSON only) ----

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_INDEX = new Int16Array(128).fill(-1);
for (let i = 0; i < 64; i++) B64_INDEX[B64.charCodeAt(i)] = i;

/** Base64 of the bytes: their codes put in a byte array, then made text 8,192 characters a call (QuickJS: a string of 4
 *  characters a 3 bytes added up, as before, is several times slower). */
const B64_CODES = Uint8Array.from(B64, (c) => c.charCodeAt(0));
export function toBase64(b: Uint8Array): string {
  const n = b.length, out = new Uint8Array(4 * Math.ceil(n / 3));
  let o = 0, i = 0;
  for (; i + 2 < n; i += 3) {
    const v = b[i] << 16 | b[i + 1] << 8 | b[i + 2];
    out[o++] = B64_CODES[v >> 18 & 63]; out[o++] = B64_CODES[v >> 12 & 63]; out[o++] = B64_CODES[v >> 6 & 63]; out[o++] = B64_CODES[v & 63];
  }
  if (i < n) {
    const v = b[i] << 16 | (i + 1 < n ? b[i + 1] << 8 : 0);
    out[o++] = B64_CODES[v >> 18 & 63]; out[o++] = B64_CODES[v >> 12 & 63];
    out[o++] = i + 1 < n ? B64_CODES[v >> 6 & 63] : 61; out[o++] = 61;
  }
  const parts: string[] = [];
  for (let k = 0; k < out.length; k += 8192) parts.push(String.fromCharCode.apply(null, out.subarray(k, k + 8192) as unknown as number[]));
  return parts.join("");
}

export function fromBase64(s: string, out: Uint8Array, at: number): number {
  let n = 0, bits = 0, o = at;
  for (let i = 0; i < s.length; i++) {
    const v = B64_INDEX[s.charCodeAt(i)];
    if (v < 0) continue;
    n = n << 6 | v; bits += 6;
    if (bits >= 8) { bits -= 8; out[o++] = (n >> bits) & 255; }
  }
  return o - at;
}

/** The outdoor places beside each (by Banc folder, as the checks and Link's map name them): the ones the background
 *  decodes after Link's own, nearest first. A dungeon's is the place its door is in. Lake Hylia and Lon Lon Ranch have no
 *  checks of their own (theirs are Hyrule Field's). */
export const NEIGHBOURS: Readonly<Record<string, readonly string[]>> = {
  HyruleField: ["KakarikoVillage", "Market", "LostWood", "KokiriForest", "ZoraRiver", "GerudoValley"],
  LakeHylia: ["HyruleField", "ZoraDomain"],
  LonLonRanch: ["HyruleField"],
  KokiriForest: ["LostWood", "HyruleField"],
  LostWood: ["KokiriForest", "SacredForestMeadow", "GoronCity", "ZoraRiver", "HyruleField"],
  SacredForestMeadow: ["LostWood", "KokiriForest"],
  Market: ["HyruleCastle", "GanonCastle", "HyruleField"],
  HyruleCastle: ["Market", "HyruleField"],
  GanonCastle: ["Market", "HyruleField"],
  KakarikoVillage: ["Graveyard", "DeathMountainTrail", "HyruleField"],
  Graveyard: ["KakarikoVillage", "DeathMountainTrail"],
  DeathMountainTrail: ["KakarikoVillage", "GoronCity", "DeathMountainCrater"],
  GoronCity: ["DeathMountainTrail", "DeathMountainCrater", "LostWood"],
  DeathMountainCrater: ["GoronCity", "DeathMountainTrail"],
  ZoraRiver: ["ZoraDomain", "HyruleField", "LostWood"],
  ZoraDomain: ["ZoraFountain", "ZoraRiver", "HyruleField"],
  ZoraFountain: ["ZoraDomain"],
  GerudoValley: ["GerudoFortress", "HyruleField"],
  GerudoFortress: ["GerudoValley", "HountedWasteland"],
  HountedWasteland: ["GerudoFortress", "DesertColossus"],
  DesertColossus: ["HountedWasteland", "GerudoFortress"],
  InsideTheDekuTree: ["KokiriForest"],
  DodongoCavern: ["DeathMountainTrail"],
  InsideJabuJabuBelly: ["ZoraFountain"],
  ForestTemple: ["SacredForestMeadow"],
  FireTemple: ["DeathMountainCrater"],
  WaterTemple: ["HyruleField"],
  ShadowTemple: ["Graveyard"],
  SpiritTemple: ["DesertColossus"],
  BottomOfTheWell: ["KakarikoVillage"],
  IceCavern: ["ZoraFountain"],
  GerudoTrainingGround: ["GerudoFortress"],
  InsideGanonCastle: ["GanonCastle"],
};

/** The folders the background decodes for Link in `here`, in order: his own, then the ones beside, those `has` (a
 *  picture in the game's map list) only, each once. */
export function backgroundOrder(here: string, has: (folder: string) => boolean): string[] {
  const out: string[] = [];
  for (const f of [here, ...(NEIGHBOURS[here] ?? [])]) if (has(f) && !out.includes(f)) out.push(f);
  return out;
}
