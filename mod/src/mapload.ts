// The Map tab's picture of an area: the game's own map, read from the player's game at run time (romfs.load, the
// permission romfs.read the mod has), decoded in a worker (src/mapworker.ts), kept in memory for the session and in the
// mod's own storage on this PC (storage.global: made on the player's PC from their game, as the game's own caches are;
// never shipped), so an area is decoded once a PC, by the game's file: a game update that changes a picture makes it
// again (the owner, 2026-12-12: "the game's real area map, always"; "the map section took a long time to load").
// CONTRIBUTING: nothing made from the game leaves the PC.

import * as romfs from "longshot/romfs";
import { read } from "longshot/content";
import time from "longshot/time";
import { global as store } from "longshot/storage";
import log from "longshot/log";
import { ask, seedJob } from "./seedjobs.ts";
import type { Worker } from "longshot/worker";
import { backgroundOrder, bntxTexture, fieldMaps, fromBase64, levelBytes, readByml, toBase64, type FieldMap, type MapPlace } from "./mappic.ts";

/** A picture as drawn: cells w x h, a colour's rectangles each (x, y, w, h in cells, typed for d.rects). */
export interface Layer { w: number; h: number; colors: string[]; rects: Float32Array[]; count: number }
/** The close-up's tile: its first cell, its size in cells, its colours' rectangles (in the close-up's cells) */
export interface DetailTile { x: number; y: number; w: number; h: number; count: number; rects: Float32Array[] }
/** One ground image. Only the ratio of w to h matters for projecting it. */
export interface NativeLayer { texture: string; place: MapPlace; w: number; h: number }
/** An area's picture: the whole (the overview), the inset's (the whole small), the close-up's finer cells in tiles (the
 *  overview's colours), and where it lies. */
export interface AreaPicture extends Layer {
  native?: NativeLayer[];
  place: MapPlace; texture: string; inset: Layer;
  detail: { w: number; h: number; n: number; count: number; tiles: DetailTile[] };
}

export const MENU_FILE = "Game/MapMenuInfo/MapMenuInfo.game__ui__MapMenuInfo.bgyml";
export const CAPTURE_FILE = "Game/MapCaptureInfo/MapCaptureInfo.game__MapCaptureInfo.bgyml";
export const fieldFile = (texture: string): string => `UI/CustomTex/Map/Field/${texture}.bntx.zs`;

/** The grid widths tried, finest first, the colours and the rectangles at most (a Canvas draws 10,000 commands, a
 *  mod's canvases 20,000 together: the map's marks keep the rest of its canvas, two commands a mark with their outline
 *  over a picture, under 200 for the most checks an area has (the Market's 87); its legend about 30; the other tabs'
 *  canvases are not there while the Map tab is). */
//  (2026-12-12, the owner's game: 97-112 fps with the Market's close-up open against 137 closed, the game's UI drawing
//  some 8,000 rectangles each a fill and an edge: the counts cut about three times, measured on the game's 39 pictures
//  with fewer colours, coarser close-up cells, specks smoothed and each colour drawn under the ones after it)
export const PICTURE_WIDTHS = [200, 160, 120];
export const PICTURE_COLORS = 12;
export const PICTURE_MOST = 2500;
/** The inset (the whole small, in the map's corner): its width in cells and its colours */
export const INSET_W = [48, 32];
/** The inset's rectangles at most (the narrowest width tried taken when none fits) */
export const INSET_MOST = 300;
export const INSET_COLORS = 10;
/** The close-up's finest cells across the whole picture, cut in TILES x TILES tiles: a close-up draws the tiles it
 *  shows */
export const DETAIL_W = 280;
export const TILES = 8;
/** Passes of the speck smoothing (mappic's smoothed), and each colour drawn under those after it (runsOf's cover) */
export const SMOOTH = 2;
export const COVER = true;
/** Pictures kept in memory at most (each about 100 to 250 KB as drawn) */
export const KEEP = 12;
/** Bytes of the texture a message carries (base64: 4/3 of it, under a message's 1 MB) */
const PART = 256 * 1024;
/** Block rows a message decodes (well under its 10 s) */
const STRIP = 24;
/** Bytes made base64 between two looks at the clock */
const PIECE = 3 * 1024;
/** The entry's time a frame for a picture, ms (its slices: the base64, a message posted, the answer's rectangles; the
 *  worker's decoding is on a thread of its own): the area the Map tab shows, and one decoded in the background while
 *  Link plays (the owner, 2026-12-12: "no visible stutter"; Longshot warns a mod over 5 ms a frame). */
export const SLICE_MS = { open: 1.5, background: 1 };
/** The kept pictures: their format (a change to the numbers above makes them again), and the storage they may use */
export const KEPT_V = 2;
const KEPT_MOST = 8 * 1024 * 1024;
const keptKey = (folder: string): string => `map/${folder}`;

type Entry = { state: "loading" } | { state: "ready"; pic: AreaPicture } | { state: "none"; why: string };
const cache = new Map<string, Entry>();
let version = 0;
let maps: Promise<Map<string, FieldMap>> | null = null;
/** The folders the Map tab asked for while they were made (their slices get SLICE_MS.open) */
const asked = new Set<string>();
/** What the pictures cost the entry: its busiest slice (ms) and the pictures made, by the background or asked for */
const stats = { busiestMs: 0, made: 0, background: 0 };
export const pictureStats = (): { busiestMs: number; made: number; background: number } => ({ ...stats });

/** Bumped when a picture is ready (or found missing). */
export const pictureVersion = (): number => version;

/** A folder's picture's state, for the Map tab to draw again when its own picture changes (not another's made in the
 *  background): "ready", "loading", "none" or "" (not asked for). */
export const pictureState = (folder: string): string => cache.get(folder)?.state ?? "";

/** The wall clock for a slice's time, ms (time.now() is the frame's clock: in the fake game it stands still within a
 *  frame): performance.now() where the engine has it, else Date.now() (whole ms). */
const perf = (globalThis as { performance?: { now(): number } }).performance;
const clock = (): number => (perf ? perf.now() : Date.now());

const nextFrame = (): Promise<void> => new Promise<void>((resolve) => { time.after(0, resolve); });

function mapList(): Promise<Map<string, FieldMap>> {
  maps ??= (async () => {
    const [menu, caps] = await Promise.all([romfs.load(MENU_FILE), romfs.load(CAPTURE_FILE)]);
    const m = fieldMaps(readByml(new Uint8Array(menu)), readByml(new Uint8Array(caps)));
    log.info(`map pictures: ${m.size} outdoor pictures in the game's map list`);
    return m;
  })();
  maps.catch(() => { maps = null; });   // (a list not read is read again next time)
  return maps;
}

// The tracker owns the only secondary cache. Re-registering replaces the callback.
let evicted: ((pic: AreaPicture) => void) | undefined;
export function onPictureEvicted(fn: (pic: AreaPicture) => void): void { evicted = fn; }

type Bounds = { left: number; right: number; top: number; bottom: number };
type Frame = Bounds & { picture: string | null; drawn?: Bounds };

// All layers must match the sources used to make the cached overview. Never show
// the field by itself with the lake's checks floating outside its image.
export async function nativePicture(folder: string, texture: string,
    frame: (map: string) => Promise<Frame | null>, sources: readonly FieldMap[]): Promise<NativeLayer[] | null> {
  const names = folder === "HyruleField" ? ["LakeHylia", "HyruleField"]
    : ["KokiriForest", "KakarikoVillage", "LostWood"].includes(folder) ? [folder] : [];
  if (!names.length || sources.length !== names.length ||
      texture !== sources.map(s => s.texture).join(" + ")) return null;
  const layers: NativeLayer[] = [];
  try {
    for (const [i, name] of names.entries()) {
      const source = sources[i], map = name + "_Child";
      if (source.texture !== map + "_00") return null;
      const f = await frame(map);
      if (!f || f.picture !== source.texture) return null;
      const { x, z, size } = source.place;
      const w = f.right - f.left, h = f.bottom - f.top;
      if (![x, z, size, w, h].every(Number.isFinite) || w <= 0 || h <= 0 || size <= 0 ||
          Math.abs((f.left + f.right) / 2 - x) > 0.001 ||
          Math.abs((f.top + f.bottom) / 2 - z) > 0.001 || Math.abs(h - size) > 0.001) return null;
      // These maps have transparent margins. A full drawn box can signal a decode failure.
      const d = f.drawn;
      if (d && d.left === 0 && d.top === 0 && d.right === 1 && d.bottom === 1) return null;
      // Only the aspect comes from the frame. The tracker uses the capture's
      // Height as the world width, independently for each layer.
      layers.push({ texture: source.texture, place: source.place, w, h });
    }
    return layers;
  } catch {
    return null;
  }
}

/** Starts a folder's picture (once: kept in `cache` as loading, then ready or none) */
function begin(folder: string, background: boolean): Promise<void> {
  cache.set(folder, { state: "loading" });
  return make(folder, background).then((pic) => {
    cache.set(folder, { state: "ready", pic });
    // (at most KEEP pictures in memory: the one used longest ago goes, read again if it is asked for)
    const ready = [...cache].filter(([, e]) => e.state === "ready");
    if (ready.length > KEEP) {
      const [name, old] = ready[0];
      cache.delete(name);
      if (old.state === "ready") evicted?.(old.pic);
    }
    version++;
  },
  (err: unknown) => {
    const why = err instanceof Error ? err.message : String(err);
    cache.set(folder, { state: "none", why });
    version++;
    log.warn(`map pictures: ${folder}: none (${why})`);
  }).finally(() => { asked.delete(folder); });
}

/** The picture of a Banc folder (child's first), or null while it is made or when there is none (`why` says). */
export function pictureOf(folder: string): AreaPicture | null {
  const e = cache.get(folder);
  if (e?.state === "ready") {
    // (used now: last to go)
    if ([...cache.keys()].pop() !== folder) { cache.delete(folder); cache.set(folder, e); }
    return e.pic;
  }
  asked.add(folder);   // (made in the background or not, it is wanted now)
  if (!e) void begin(folder, false);
  return null;
}

/** Whether a folder's picture is made (nothing started) */
export const pictureReady = (folder: string): boolean => cache.get(folder)?.state === "ready";

/** Why a folder has no picture (null: it has one, or it is being made) */
export function pictureWhy(folder: string): string | null {
  const e = cache.get(folder);
  return e?.state === "none" ? e.why : e?.state === "loading" ? "loading" : null;
}

// ---- the background: while Link plays, his area's picture, then the ones beside it, one at a time ----

let queue: string[] = [];
let running = false;
let lastHere = "";

/** Link is in `folder` now: his area's and its neighbours' pictures are made in the background, one at a time, those
 *  not made yet; a picture being made goes on (the next follows Link's new place). */
export function backgroundFor(folder: string): void {
  if (!folder || folder === lastHere) return;
  lastHere = folder;
  mapList().then((list) => {
    if (lastHere !== folder) return;
    // (his area and its neighbours first, then every other outdoor picture: most are made before the tracker opens;
    //  one kept on this PC is read when it is asked for)
    const has = (f: string): boolean => list.has(`${f}|C`) || list.has(`${f}|A`);
    const all = [...new Set([...list.keys()].map((k) => k.split("|")[0]))];
    const first = backgroundOrder(folder, has);
    queue = [...first, ...all.filter((f) => !first.includes(f))].filter((f) => !cache.has(f) && !keptOn(f));
    log.info(`map pictures: Link in ${folder}: ${queue.length ? `${queue.length} to make in the background, first ${queue.slice(0, 4).join(", ")}` : "nothing more to make"}${running ? " (one being made)" : ""}`);
    pump();
  }, (err: unknown) => {
    if (lastHere === folder) lastHere = "";   // (tried again at the next place)
    log.info(`map pictures: none in the background (${err instanceof Error ? err.message : String(err)})`);
  });
}

function pump(): void {
  if (running) return;
  const next = queue.shift();
  if (next === undefined) return;
  if (cache.has(next) || keptOn(next)) { pump(); return; }
  running = true;
  stats.background++;
  void begin(next, true).finally(() => { running = false; pump(); });
}

/** Tests: the background's state */
export function backgroundState(): { queue: string[]; running: boolean; here: string } {
  return { queue: [...queue], running, here: lastHere };
}

export async function pictureSource(child: FieldMap | undefined, adult: FieldMap | undefined,
    identify: (maps: FieldMap[]) => Promise<string>) {
  const fm = child ?? adult;
  if (!fm) throw new Error("no outdoor picture in the game's map list");
  // (the pictures drawn under it first, each by its own place; the worker makes them one)
  const maps = [...(fm.under ?? []), fm];
  // (kept on this PC from an earlier start: read a slice a frame, no worker)
  try {
    return { maps, id: await identify(maps) };
  } catch (err) {
    if (!child || !adult || child === adult || !String(err).includes("served no file")) throw err;
    return pictureSource(undefined, adult, identify);
  }
}

async function make(folder: string, background: boolean): Promise<AreaPicture> {
  const t0 = time.now();
  let busiest = 0, frames = 0;
  const budget = (): number => (background && !asked.has(folder) ? SLICE_MS.background : SLICE_MS.open);
  /** One slice's end: its time counted, and the next frame waited for */
  const slice = async (t: number): Promise<void> => {
    busiest = Math.max(busiest, clock() - t);
    frames++;
    await nextFrame();
  };
  const list = await mapList();
  const { maps, id } = await pictureSource(list.get(`${folder}|C`), list.get(`${folder}|A`), idOf);
  // Resolve on both warm and cold loads. The persistent cache always keeps the full fallback.
  const display = async (pic: AreaPicture): Promise<AreaPicture> => {
    const native = await nativePicture(folder, pic.texture, map => read.mapFrame(map), maps);
    if (!native) return pic;
    if (native.length === 1) native[0] = { ...native[0], w: pic.w, h: pic.h };
    log.info(`map pictures: ${folder}: native ground, ${native.length} layers, tracker placement`);
    return { ...pic, native, colors: [], rects: [], count: 0, detail: { ...pic.detail, tiles: [], count: 0 } };
  };
  const kept = await readKept(folder, id, budget, slice);
  if (kept) {
    stats.busiestMs = Math.max(stats.busiestMs, busiest);
    log.info(`map pictures: ${folder}: read from this PC's keep in ${((time.now() - t0) / 1000).toFixed(2)} s, ${kept.count} + ${kept.detail.count} + ${kept.inset.count} rectangles; the entry's busiest slice ${busiest.toFixed(2)} ms of ${frames}`);
    return display(kept);
  }
  const pic = await seedJob("src/mapworker.ts", async (w) => {
    for (const one of maps) await send(w, one, budget, slice);
    const f = await ask(w, { op: "finish", widths: PICTURE_WIDTHS, colors: PICTURE_COLORS, most: PICTURE_MOST, inset: INSET_W, insetColors: INSET_COLORS, insetMost: INSET_MOST, smooth: SMOOTH, cover: COVER });
    if (f.error) throw new Error(String(f.error));
    // (the answers' rectangles typed a few colours a slice)
    const typed = async (got: number[][]): Promise<Float32Array[]> => {
      const out: Float32Array[] = [];
      for (let i = 0; i < got.length;) {
        const t = clock();
        do out.push(Float32Array.from(got[i++])); while (i < got.length && clock() - t < budget());
        await slice(t);
      }
      return out;
    };
    const rects = await typed(f.rects as number[][]);
    const ins = f.inset as { w: number; h: number; colors: string[]; rects: number[][]; count: number };
    const inset: Layer = { w: ins.w, h: ins.h, colors: ins.colors, count: ins.count, rects: await typed(ins.rects) };
    const dt = await ask(w, { op: "detail", width: DETAIL_W, tiles: TILES, smooth: SMOOTH, cover: COVER });
    if (dt.error) throw new Error(String(dt.error));
    const tiles: DetailTile[] = [];
    for (let k = 0; k < Number(dt.tiles); k += TILES) {
      const r = await ask(w, { op: "tiles", from: k, to: k + TILES });
      if (r.error) throw new Error(String(r.error));
      for (const x of r.tiles as { x: number; y: number; w: number; h: number; count: number; rects: number[][] }[])
        tiles.push({ x: x.x, y: x.y, w: x.w, h: x.h, count: x.count, rects: await typed(x.rects) });
    }
    const pic: AreaPicture = {
      w: Number(f.w), h: Number(f.h), colors: f.colors as string[], count: Number(f.count), rects, place: f.place as MapPlace,
      texture: maps.map((m) => m.texture).join(" + "), inset,
      detail: { w: Number(dt.w), h: Number(dt.h), n: TILES, count: Number(dt.count), tiles },
    };
    stats.made++;
    stats.busiestMs = Math.max(stats.busiestMs, busiest);
    log.info(`map pictures: ${folder}: ${pic.texture} decoded, ${pic.w} x ${pic.h} cells, ${pic.colors.length} colours, ${pic.count} rectangles, in ${((time.now() - t0) / 1000).toFixed(1)} s${background ? " in the background" : ""}, ${placeWords(pic.place)}; the entry's busiest slice ${busiest.toFixed(2)} ms of ${frames}`);
    log.info(`map pictures: ${folder}: close-up ${pic.detail.w} x ${pic.detail.h} cells, ${pic.detail.count} rectangles in ${tiles.length} tiles; inset ${inset.w} x ${inset.h}, ${inset.count}`);
    return pic;
  });
  await writeKept(folder, id, pic, budget, slice);
  return display(pic);
}

// ---- kept on this PC: storage.global, one value an area, its numbers 16-bit in base64 ----

/** The game's files a picture is made from, as a name: each texture's name, size and a sample of its bytes (a game
 *  update that changes one makes the picture again), with the making's format */
async function idOf(maps: readonly FieldMap[]): Promise<string> {
  const parts: string[] = [];
  for (const m of maps) {
    const b = new Uint8Array(await romfs.load(fieldFile(m.texture)));
    let h = 0x811c9dc5;
    for (let i = 0; i < b.length; i += 61) h = Math.imul(h ^ b[i], 0x01000193) >>> 0;
    parts.push(`${m.texture}:${b.length}:${h.toString(16)}:${m.place.x},${m.place.z},${m.place.size}`);
  }
  return `${KEPT_V}|${parts.join("|")}`;
}

/** Whether a folder has a picture kept (its id checked when it is read) */
function keptOn(folder: string): boolean {
  try { return store.has(keptKey(folder)); } catch { return false; }
}

type KeptValue = { id: string; texture: string; place: MapPlace; colors: string[]; insetColors: string[]; data: string };

/** The numbers of a picture, 16-bit: the overview's and the inset's (w, h, then each colour's count and rectangles),
 *  the close-up's (w, h, n, tiles, then each tile's x, y, w, h and each colour's count and rectangles) */
function packed(pic: AreaPicture): Uint16Array {
  const out: number[] = [];
  const layer = (rects: Float32Array[]): void => { for (const r of rects) { out.push(r.length / 4); for (let i = 0; i < r.length; i++) out.push(r[i]); } };
  out.push(pic.w, pic.h); layer(pic.rects);
  out.push(pic.inset.w, pic.inset.h); layer(pic.inset.rects);
  out.push(pic.detail.w, pic.detail.h, pic.detail.n, pic.detail.tiles.length);
  for (const t of pic.detail.tiles) { out.push(t.x, t.y, t.w, t.h); layer(t.rects); }
  return Uint16Array.from(out);
}

async function writeKept(folder: string, id: string, pic: AreaPicture, budget: () => number, slice: (t: number) => Promise<void>): Promise<void> {
  try {
    let t = clock();
    const bytes = new Uint8Array(packed(pic).buffer), parts: string[] = [];
    for (let k = 0; k < bytes.length;) {
      do { parts.push(toBase64(bytes.subarray(k, Math.min(bytes.length, k + PIECE)))); k += PIECE; } while (k < bytes.length && clock() - t < budget());
      await slice(t);
      t = clock();
    }
    const value: KeptValue = { id, texture: pic.texture, place: pic.place, colors: pic.colors, insetColors: pic.inset.colors, data: parts.join("") };
    const size = value.data.length + 512;
    if (store.usedBytes() + size > KEPT_MOST) { log.info(`map pictures: ${folder}: not kept on this PC (the mod's storage is full)`); return; }
    store.set(keptKey(folder), { ...value, place: { x: value.place.x, z: value.place.z, size: value.place.size } });
    await slice(t);
    log.info(`map pictures: ${folder}: kept on this PC (${Math.round(size / 1024)} KB)`);
  } catch (err) {
    log.info(`map pictures: ${folder}: not kept on this PC (${err instanceof Error ? err.message : String(err)})`);
  }
}

/** A kept picture, read a slice a frame; null when there is none or it was made from other files or another format
 *  (then made again, and kept over it) */
async function readKept(folder: string, id: string, budget: () => number, slice: (t: number) => Promise<void>): Promise<AreaPicture | null> {
  let t = clock();
  let v: KeptValue | null;
  try { v = store.get(keptKey(folder)) as KeptValue | null; } catch { return null; }
  if (!v || v.id !== id || typeof v.data !== "string") { await slice(t); return null; }
  await slice(t);
  // (base64 back to bytes, 4,096 characters a piece)
  const bytes = new Uint8Array(Math.floor(v.data.length / 4) * 3);
  let filled = 0;
  for (let k = 0; k < v.data.length;) {
    t = clock();
    do { filled += fromBase64(v.data.slice(k, k + 4096), bytes, filled); k += 4096; } while (k < v.data.length && clock() - t < budget());
    await slice(t);
  }
  const u = new Uint16Array(bytes.buffer, 0, filled >> 1);
  let at = 0;
  const next = (): number => u[at++];
  const layer = (n: number): { rects: Float32Array[]; count: number } => {
    const rects: Float32Array[] = [];
    let count = 0;
    for (let c = 0; c < n; c++) { const k = next(); rects.push(Float32Array.from(u.subarray(at, at + 4 * k))); at += 4 * k; count += k; }
    return { rects, count };
  };
  t = clock();
  const w = next(), h = next(), whole = layer(v.colors.length);
  const iw = next(), ih = next(), ins = layer(v.insetColors.length);
  const dw = next(), dh = next(), n = next(), nt = next();
  const tiles: DetailTile[] = [];
  for (let k = 0; k < nt; k++) {
    const x = next(), y = next(), tw = next(), th = next(), r = layer(v.colors.length);
    tiles.push({ x, y, w: tw, h: th, count: r.count, rects: r.rects });
    if (clock() - t > budget()) { await slice(t); t = clock(); }
  }
  await slice(t);
  if (at !== u.length) return null;   // (not read whole: made again)
  return {
    w, h, colors: v.colors, rects: whole.rects, count: whole.count, place: v.place, texture: v.texture,
    inset: { w: iw, h: ih, colors: v.insetColors, rects: ins.rects, count: ins.count },
    detail: { w: dw, h: dh, n, count: tiles.reduce((a, x) => a + x.count, 0), tiles },
  };
}

const placeWords = (p: MapPlace): string => `middle ${p.x.toFixed(0)}, ${p.z.toFixed(0)}, ${p.size.toFixed(0)} m across`;

/** One texture to the worker: read (zstd), its first level in base64 parts, a slice a frame, then decoded a strip of
 *  block rows a message. */
async function send(w: Worker, fm: FieldMap, budget: () => number, slice: (t: number) => Promise<void>): Promise<void> {
  const b = new Uint8Array(await romfs.load(fieldFile(fm.texture), { zstd: true }));
  let t = clock();
  const tex = bntxTexture(b);
  if (!tex) throw new Error(`${fm.texture}: no texture read`);
  const size = levelBytes(tex);
  if (!size || tex.data + size > b.length) throw new Error(`${fm.texture}: format ${tex.format.toString(16)} or size not read`);
  const level = b.subarray(tex.data, tex.data + size);
  await slice(t);
  t = clock();
  const started = ask(w, { op: "start", tex: { ...tex, data: 0 }, size, place: fm.place });
  await slice(t);
  const st = await started;
  if (st.error) throw new Error(String(st.error));
  const rows = Number(st.rows);
  for (let at = 0; at < size; at += PART) {
    // (base64 a slice at a time, the clock read between pieces)
    const end = Math.min(size, at + PART), parts: string[] = [];
    for (let k = at; k < end;) {
      t = clock();
      do { parts.push(toBase64(level.subarray(k, Math.min(end, k + PIECE)))); k += PIECE; } while (k < end && clock() - t < budget());
      await slice(t);
    }
    t = clock();
    const sentPart = ask(w, { op: "part", b64: parts.join("") });
    await slice(t);
    const r = await sentPart;
    if (r.error) throw new Error(String(r.error));
  }
  for (let y = 0; y < rows; y += STRIP) {
    const r = await ask(w, { op: "rows", from: y, to: y + STRIP });
    if (r.error) throw new Error(String(r.error));
  }
}

/** Tests: a picture kept and read back as a start does (the test's own storage; no frame waited between slices) */
export const keepForTest = (folder: string, id: string, pic: AreaPicture): Promise<void> => writeKept(folder, id, pic, () => 1, () => Promise.resolve());
export const readForTest = (folder: string, id: string): Promise<AreaPicture | null> => readKept(folder, id, () => 1, () => Promise.resolve());
