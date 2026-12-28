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
/** Numbers of a picture put in its kept row between two looks at the clock */
const NUMBERS = 1024;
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
/** The folder the Map tab asked for last, the one on show: made next, and kept in memory until the tab goes (bug 1216) */
let shown = "";
export function noneShown(): void { shown = ""; }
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

/** The outdoor areas shown by the game's own picture. Measured 2026-12-25 on the game's files with the tracker's own
 *  projection (the capture's Height as the picture's width): the map screen's exit icons (MapIconEntranceAnchor) lie on
 *  the drawn exits of each. Not here, so drawn in rectangles as before: GanonCastle, whose picture does not lie over its
 *  ground (its exit about 13 m past the drawn path, four of its five landing points off it). */
const SHARP = new Set(["HyruleField", "KokiriForest", "KakarikoVillage", "LostWood", "Market", "GoronCity", "ZoraDomain",
  "SacredForestMeadow", "HyruleCastle", "Graveyard", "DeathMountainTrail", "DeathMountainCrater", "ZoraRiver", "ZoraFountain",
  "GerudoFortress", "GerudoValley", "HountedWasteland", "DesertColossus"]);

/** The map (as state().map names it) an area's first picture is of, null for another area's or a later state's (_01) */
function mapOfPicture(area: string, texture: string): string | null {
  if (texture === "HyruleCastle_Child_00") return area === "HyruleCastle" ? area : null;   // (the castle is the child's alone)
  return ["Child", "Adult"].map(age => `${area}_${age}`).find(map => texture === `${map}_00`) ?? null;
}

/** An outdoor picture's width by its height: 2000 x 1440, all 39 (read from the game's files) */
const PICTURE_SHAPE = 2000 / 1440;
/** The part of the capture's Height Longshot gives an outdoor picture's height since its #4647 (nightly 1964) */
const FRAME_SHOWN = 2 / 3;

// Longshot's frame says which picture a map has and its shape, never how large it is on our map: that is the place's size,
// the capture's Height as the picture's width. Measured again 2026-12-27 on the game's files (bug 1272): of 108 exits (each age's
// picture counted; Lost Woods and the Wasteland show no ways) 98 lie on the drawn ground so, 20 by the frame since #4647 (0.926 of it across); and the edges of the
// ground Link walks on lie best on the drawn lines at 0.965 to 1.02 of it, 0.99 in the middle, in the 14 areas that tell.
/** Whether a frame `w` x `h` metres is one Longshot gives an outdoor picture of this size: the Height as its height (until
 *  nightly 1959), two thirds of it (since 1964), or the picture's true extent, should it be put right */
function knownFrame(w: number, h: number, size: number): boolean {
  // (a hundred-thousandth of the size: the frame's numbers are rounded, more coarsely the larger they are)
  const same = (a: number, b: number): boolean => Math.abs(a - b) <= size * 1e-5;
  if (same(h, size)) return true;
  return [size * FRAME_SHOWN, size / PICTURE_SHAPE].some((high) => same(h, high) && same(w, high * PICTURE_SHAPE));
}

// All layers must match the sources used to make the cached overview. Never show
// the field by itself with the lake's checks floating outside its image.
// The picture is the one the rectangles are of (pictureSource: the child's, else the adult's), never the other age's.
// A sharp area that keeps its rectangles is told in the log (bug 1272: all 18 fell back without a word).
export async function nativePicture(folder: string, texture: string,
    frame: (map: string) => Promise<Frame | null>, sources: readonly FieldMap[],
    say: (line: string) => void = (line) => log.info(line)): Promise<NativeLayer[] | null> {
  if (!SHARP.has(folder)) return null;
  const got = await nativeLayers(folder, texture, frame, sources).catch((err: unknown) => err instanceof Error ? err.message : String(err));
  if (typeof got !== "string") return got;
  say(`map pictures: ${folder} drawn in rectangles, not sharp: ${got}`);
  return null;
}

/** The layers, or why there are none */
async function nativeLayers(folder: string, texture: string,
    frame: (map: string) => Promise<Frame | null>, sources: readonly FieldMap[]): Promise<NativeLayer[] | string> {
  const names = folder === "HyruleField" ? ["LakeHylia", "HyruleField"] : [folder];
  if (sources.length !== names.length || texture !== sources.map(s => s.texture).join(" + "))
    return `made of ${texture}, the map list has ${sources.map(s => s.texture).join(" + ") || "none"}`;
  const layers: NativeLayer[] = [];
  for (const [i, name] of names.entries()) {
    const source = sources[i], map = mapOfPicture(name, source.texture);
    // (two layers: both of one age)
    if (!map || map.slice(name.length) !== mapOfPicture(names[0], sources[0].texture)?.slice(names[0].length))
      return `${source.texture} is not a first picture of ${name}, or not of the same age`;
    const f = await frame(map);
    if (!f) return `Longshot has no frame of ${map}`;
    if (f.picture !== source.texture) return `Longshot's frame of ${map} is of ${f.picture}, not ${source.texture}`;
    const { x, z, size } = source.place;
    const w = f.right - f.left, h = f.bottom - f.top, mx = (f.left + f.right) / 2, mz = (f.top + f.bottom) / 2;
    const off = (a: number, b: number): boolean => Math.abs(a - b) > size * 1e-5;
    if (![x, z, size, w, h].every(Number.isFinite) || w <= 0 || h <= 0 || size <= 0 || off(mx, x) || off(mz, z) || !knownFrame(w, h, size))
      return `Longshot's frame of ${map} is ${w.toFixed(1)} x ${h.toFixed(1)} m, its middle ${mx.toFixed(1)}, ${mz.toFixed(1)}; the capture's Height is ${size} m, its middle ${x}, ${z}`;
    // Every outdoor picture of the game has transparent margins (all 51 measured), so a full drawn box is a decode
    // failure's: no picture is lost by asking this.
    const d = f.drawn;
    if (d && d.left === 0 && d.top === 0 && d.right === 1 && d.bottom === 1) return `${source.texture} not decoded by Longshot`;
    // Only the aspect comes from the frame. The tracker uses the capture's
    // Height as the world width, independently for each layer.
    layers.push({ texture: source.texture, place: source.place, w, h });
  }
  return layers;
}

/** Starts a folder's picture (once: kept in `cache` as loading, then ready or none) */
function begin(folder: string, background: boolean): Promise<void> {
  cache.set(folder, { state: "loading" });
  return make(folder, background).then((pic) => {
    cache.set(folder, { state: "ready", pic });
    // (at most KEEP pictures in memory: the one used longest ago goes, never the one on show, read again if it is asked for)
    const ready = [...cache].filter(([, e]) => e.state === "ready");
    if (ready.length > KEEP) {
      const [name, old] = ready.find(([f]) => f !== shown)!;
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
  shown = folder;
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

/** A long step's end: the next frame waited for, the time since `t` counted */
type Slice = (t: number) => Promise<void>;
/** Work of a picture's size, spread over frames: run from yield to yield, the next frame waited for once the budget is used
 *  and at its end. Nothing that goes over a whole picture runs outside it (bug 1237: 12 to 20 ms in one frame). */
async function overFrames<T>(work: Generator<void, T, void>, budget: () => number, slice: Slice): Promise<T> {
  for (;;) {
    const t = clock();
    let r = work.next();
    while (!r.done && clock() - t < budget()) r = work.next();
    await slice(t);
    if (r.done) return r.value;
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
  const { maps, id } = await pictureSource(list.get(`${folder}|C`), list.get(`${folder}|A`), (of) => idOf(of, budget, slice));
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
    const typed = (got: number[][]): Promise<Float32Array[]> => overFrames((function* () {
      const out: Float32Array[] = [];
      for (const r of got) { out.push(Float32Array.from(r)); yield; }
      return out;
    })(), budget, slice);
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
    return pic;
  }, () => (folder === shown ? 1 : 0));
  const said = await writeKept(folder, id, pic, budget, slice);
  // (told with the keeping done: the busiest slice is of all the work, bug 1237)
  stats.made++;
  stats.busiestMs = Math.max(stats.busiestMs, busiest);
  log.info(`map pictures: ${folder}: ${pic.texture} decoded, ${pic.w} x ${pic.h} cells, ${pic.colors.length} colours, ${pic.count} rectangles, in ${((time.now() - t0) / 1000).toFixed(1)} s${background ? " in the background" : ""}, ${placeWords(pic.place)}; the entry's busiest slice ${busiest.toFixed(2)} ms of ${frames}`);
  log.info(`map pictures: ${folder}: close-up ${pic.detail.w} x ${pic.detail.h} cells, ${pic.detail.count} rectangles in ${pic.detail.tiles.length} tiles; inset ${pic.inset.w} x ${pic.inset.h}, ${pic.inset.count}`);
  log.info(`map pictures: ${folder}: ${said}`);
  return display(pic);
}

// ---- kept on this PC: storage.global, one value an area, its numbers 16-bit in base64 ----

/** The game's files a picture is made from, as a name: each texture's name, size and a sample of its bytes (a game
 *  update that changes one makes the picture again), with the making's format */
async function idOf(maps: readonly FieldMap[], budget: () => number, slice: Slice): Promise<string> {
  const parts: string[] = [];
  for (const m of maps) {
    const b = new Uint8Array(await romfs.load(fieldFile(m.texture)));
    const h = await overFrames((function* () {
      let h = 0x811c9dc5;
      for (let i = 0, n = 1; i < b.length; i += 61, n++) { h = Math.imul(h ^ b[i], 0x01000193) >>> 0; if (n % 2048 === 0) yield; }
      return h;
    })(), budget, slice);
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
function* packed(pic: AreaPicture): Generator<void, Uint16Array, void> {
  const layers = [pic.rects, pic.inset.rects, ...pic.detail.tiles.map((x) => x.rects)];
  const out = new Uint16Array(8 + 4 * pic.detail.tiles.length + layers.reduce((n, l) => l.reduce((m, r) => m + 1 + r.length, n), 0));
  let at = 0;
  const put = (...v: number[]): void => { for (const x of v) out[at++] = x; };
  function* layer(rects: readonly Float32Array[]): Generator<void, void, void> {
    for (const r of rects) {
      put(r.length / 4);
      for (let i = 0; i < r.length; i += NUMBERS) { const some = r.subarray(i, i + NUMBERS); out.set(some, at); at += some.length; yield; }
    }
  }
  put(pic.w, pic.h); yield* layer(pic.rects);
  put(pic.inset.w, pic.inset.h); yield* layer(pic.inset.rects);
  put(pic.detail.w, pic.detail.h, pic.detail.n, pic.detail.tiles.length);
  for (const t of pic.detail.tiles) { put(t.x, t.y, t.w, t.h); yield* layer(t.rects); }
  return out;
}

/** Keeps a picture; the log's words for it. */
async function writeKept(folder: string, id: string, pic: AreaPicture, budget: () => number, slice: Slice): Promise<string> {
  try {
    const parts = await overFrames((function* () {
      const bytes = new Uint8Array((yield* packed(pic)).buffer), parts: string[] = [];
      for (let k = 0; k < bytes.length; k += PIECE) { yield; parts.push(toBase64(bytes.subarray(k, Math.min(bytes.length, k + PIECE)))); }
      return parts;
    })(), budget, slice);
    // (whole, as the storage takes it: 0.1 ms for the game's largest, 91 KB; the join and the count of bytes are not to be measured)
    const t = clock();
    const value: KeptValue = { id, texture: pic.texture, place: pic.place, colors: pic.colors, insetColors: pic.inset.colors, data: parts.join("") };
    const size = value.data.length + 512, full = store.usedBytes() + size > KEPT_MOST;
    if (!full) store.set(keptKey(folder), { ...value, place: { x: value.place.x, z: value.place.z, size: value.place.size } });
    await slice(t);
    return full ? "not kept on this PC (the mod's storage is full)" : `kept on this PC (${Math.round(size / 1024)} KB)`;
  } catch (err) {
    return `not kept on this PC (${err instanceof Error ? err.message : String(err)})`;
  }
}

/** A kept picture, read a slice a frame; null when there is none or it was made from other files or another format
 *  (then made again, and kept over it) */
async function readKept(folder: string, id: string, budget: () => number, slice: Slice): Promise<AreaPicture | null> {
  const t = clock();
  let v: KeptValue | null;
  try { v = store.get(keptKey(folder)) as KeptValue | null; } catch { return null; }
  if (!v || v.id !== id || typeof v.data !== "string") { await slice(t); return null; }
  await slice(t);
  return overFrames(unpacked(v), budget, slice);
}

/** A kept picture's numbers back in their layers; null when they are not read whole (made again) */
function* unpacked(v: KeptValue): Generator<void, AreaPicture | null, void> {
  // (base64 back to bytes, 4,096 characters a piece)
  const bytes = new Uint8Array(Math.floor(v.data.length / 4) * 3);
  let filled = 0;
  for (let k = 0; k < v.data.length; k += 4096) { filled += fromBase64(v.data.slice(k, k + 4096), bytes, filled); yield; }
  const u = new Uint16Array(bytes.buffer, 0, filled >> 1);
  let at = 0;
  const next = (): number => u[at++];
  function* layer(n: number): Generator<void, { rects: Float32Array[]; count: number }, void> {
    const rects: Float32Array[] = [];
    let count = 0;
    for (let c = 0; c < n; c++) { const k = next(); rects.push(Float32Array.from(u.subarray(at, at + 4 * k))); at += 4 * k; count += k; yield; }
    return { rects, count };
  }
  const w = next(), h = next(), whole = yield* layer(v.colors.length);
  const iw = next(), ih = next(), ins = yield* layer(v.insetColors.length);
  const dw = next(), dh = next(), n = next(), nt = next();
  const tiles: DetailTile[] = [];
  for (let k = 0; k < nt; k++) {
    const x = next(), y = next(), tw = next(), th = next(), r = yield* layer(v.colors.length);
    tiles.push({ x, y, w: tw, h: th, count: r.count, rects: r.rects });
  }
  if (at !== u.length) return null;
  return {
    w, h, colors: v.colors, rects: whole.rects, count: whole.count, place: v.place, texture: v.texture,
    inset: { w: iw, h: ih, colors: v.insetColors, rects: ins.rects, count: ins.count },
    detail: { w: dw, h: dh, n, count: tiles.reduce((a, x) => a + x.count, 0), tiles },
  };
}

const placeWords = (p: MapPlace): string => `middle ${p.x.toFixed(0)}, ${p.z.toFixed(0)}, ${p.size.toFixed(0)} m across`;

/** One texture to the worker: read (zstd), its first level in base64 parts, a slice a frame, then decoded a strip of
 *  block rows a message. */
async function send(w: Worker, fm: FieldMap, budget: () => number, slice: Slice): Promise<void> {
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
export const keepForTest = (folder: string, id: string, pic: AreaPicture, budget = (): number => 1, slice: Slice = () => Promise.resolve()): Promise<string> => writeKept(folder, id, pic, budget, slice);
export const readForTest = (folder: string, id: string, budget = (): number => 1, slice: Slice = () => Promise.resolve()): Promise<AreaPicture | null> => readKept(folder, id, budget, slice);
