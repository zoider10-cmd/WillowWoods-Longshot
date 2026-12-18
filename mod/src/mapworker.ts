// The Map tab's picture decoder, a worker (src/mapload.ts starts it through the one-worker lock, src/seedjobs.ts): the
// game's map texture comes in parts (base64: a worker's messages are JSON, 1 MB at most), is decoded a strip of block
// rows a message (one message's handling may take 10 s), and goes back as a few colours' rectangles. Nothing of it is
// kept here: the worker is stopped once the picture is made.

import { parent } from "longshot/worker";
import { blockSums, decodeRows, fitted, fromBase64, inColors, joinSums, shrink, smoothed, tilesOf, type BlockSums, type MapPlace, type Texture, type Tile } from "./mappic.ts";

let bytes: Uint8Array | null = null, filled = 0;
let tex: Texture | null = null;
let acc: BlockSums | null = null;
let place: MapPlace | null = null;
/** The textures decoded before this one (a picture drawn under another: Lake Hylia's under Hyrule Field's) */
const before: { acc: BlockSums; place: MapPlace }[] = [];
/** The close-up's tiles, made at finish, handed out a few a message */
let tiles: Tile[] = [];
let whole: { acc: BlockSums; place: MapPlace } | null = null;
let colors: string[] = [];

type Ask =
  | { op: "start"; tex: Texture; size: number; place: MapPlace }
  | { op: "part"; b64: string }
  | { op: "rows"; from: number; to: number }
  | { op: "finish"; widths: number[]; colors: number; most: number; inset: number[]; insetColors: number; insetMost: number; smooth: number; cover: boolean }
  | { op: "detail"; width: number; tiles: number; smooth: number; cover: boolean }
  | { op: "tiles"; from: number; to: number };

parent.message.on((m) => {
  const a = m as Ask;
  try {
    if (a.op === "start") {
      if (acc && place) before.push({ acc, place });   // (the one before done: another follows, drawn over it)
      tex = a.tex;
      place = a.place;
      bytes = new Uint8Array(a.size);
      filled = 0;
      acc = blockSums(a.tex);
      if (!acc) { parent.post({ error: `the texture's format ${a.tex.format.toString(16)} is not ASTC` }); return; }
      parent.post({ ok: true, rows: acc.bh });
    } else if (a.op === "part") {
      if (!bytes) throw new Error("no start");
      filled += fromBase64(a.b64, bytes, filled);
      parent.post({ ok: true, filled });
    } else if (a.op === "rows") {
      if (!bytes || !tex || !acc) throw new Error("no start");
      if (!decodeRows(bytes, tex, acc, a.from, a.to)) { parent.post({ error: "the texture's data is cut short" }); return; }
      parent.post({ ok: true });
    } else if (a.op === "finish") {
      if (!acc || !place) throw new Error("no start");
      bytes = null;
      whole = joinSums([...before, { acc, place }]);
      const d = fitted(whole.acc, a.widths, a.colors, a.most, a.smooth, a.cover);
      colors = d.colors;
      // (the inset: the whole small, in few colours)
      const inset = fitted(whole.acc, a.inset, a.insetColors, a.insetMost, a.smooth, a.cover);
      parent.post({ ok: true, w: d.w, h: d.h, colors: d.colors, rects: d.rects, count: d.count, place: { x: whole.place.x, z: whole.place.z, size: whole.place.size },
        inset: { w: inset.w, h: inset.h, colors: inset.colors, rects: inset.rects, count: inset.count } });
    } else if (a.op === "detail") {
      // (the close-up: the finest cells in the overview's colours, cut in tiles)
      if (!whole) throw new Error("no finish");
      const near = inColors(shrink(whole.acc, a.width), colors), fine = a.smooth ? smoothed(near, a.smooth) : near;
      tiles = tilesOf(fine, a.tiles, a.cover);
      whole = null;
      parent.post({ ok: true, w: fine.w, h: fine.h, tiles: tiles.length, count: tiles.reduce((n, t) => n + t.count, 0) });
    } else if (a.op === "tiles") {
      parent.post({ ok: true, tiles: tiles.slice(a.from, a.to).map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h, count: t.count, rects: t.rects })) });
    }
  } catch (e) {
    parent.post({ error: e instanceof Error ? e.message : String(e) });
  }
});
