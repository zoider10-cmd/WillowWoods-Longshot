// An area's map on the Checks page (Willow Woods's Tracker tab, gpu/vk/vk_menu.cpp tracker_area_map and its marks): the
// area's checks where they lie, seen from above, a mark each (a chest a square, a Gold Skulltula a diamond, anything else
// a circle), filled when in logic, and Link where he stands when he is in that map. In a dungeon, with Link there, the
// checks of another floor are drawn faint.
// Behind the marks, as in Willow Woods, the game's own map picture of the area: maps/index.json and maps/<name>.png in the
// profile's copy of the mod, made from the player's own game on their PC by the seed tool (tools/map_pictures.py, once a
// profile), never in this repository or a release; without them, the marks alone. A dungeon's picture is its every room at once.
// Since 2026-12-10 (step 2 of this mod on Longshot's mod index, where its folder is locked by its hash) they are the seed
// mod's (willowwoods/seed: its maps/), and an <Image> or d.image draws only a PNG of its own mod's folder: so the seed
// mod draws them, in this map's Slot "map-picture" (Longshot's Slots: mods' UI together), where and how large this says
// (its showPictures), and this draws the marks over them. With a seed mod of before, this mod's own maps/, as before.

import { Box, Canvas, Slot, useEffect, useState } from "longshot/ui";
import { json } from "longshot/files";
import log from "longshot/log";
import { Column, Note } from "longshot/ui/kit";
import { inFolder } from "./goto.ts";
import { seedMod, type SeedLib } from "./seedfiles.ts";

export interface MapCheck { id: string; name: string; folder?: string; ages?: string; face?: [number, number, number];
  hole?: [number, number, number] }

/** Where the area's map draws a check: a grotto's at its hole in the area (the grotto's room lies elsewhere in the map,
 *  off the picture: the owner, 2026-12-06), any other at the check itself. */
export function mapSpot(c: MapCheck): [number, number, number] {
  return c.hole ?? c.face!;
}
export interface LinkPlace { map: string; x: number; y: number; z: number; age: "child" | "adult" | null }

const HEIGHT = 300;
/** The slot the seed mod draws the map pictures in (willow-woods-seed-script/src/picture.tsx SLOT). */
export const PICTURE_SLOT = "map-picture";
const PICTURE_MAX = 380;   // (the tallest a map with its picture is drawn: the area's rows scroll under it, 2026-12-07)
const PAD = 18;
const FLOOR = 6;   // (Link's height and a check's this far apart: another floor, drawn faint)

// (a mark's colours: done, in logic, after temples, junk, out of logic or not known)
const INK: Record<string, string> = { "1": "#7a8496", L: "#78e096", A: "#e8c860", J: "#5c6678", "0": "#e07868" };

/** The kind of mark a check's name asks for. */
export function markShape(name: string): "square" | "diamond" | "circle" {
  if (/Gold Skulltula/i.test(name)) return "diamond";
  if (/Chest/i.test(name)) return "square";
  return "circle";
}

/** The checks the map draws: those of Link's age with a place, in one map: Link's when he is in one of the area's,
 *  else the map most of them are in. Also how many of the area's are in its other maps. */
export function mapChecks(checks: readonly MapCheck[], link: LinkPlace | null, linkAge: string | null = link?.age ?? null):
    { folder: string | null; shown: MapCheck[]; elsewhere: number } {
  const age = linkAge === "adult" ? "A" : linkAge === "child" ? "C" : null;
  const placed = checks.filter((c) => c.face && c.folder && (!age || !c.ages || c.ages.includes(age)));
  const count = new Map<string, number>();
  for (const c of placed) count.set(c.folder!, (count.get(c.folder!) ?? 0) + 1);
  let folder: string | null = null;
  for (const f of count.keys()) if (link && inFolder(link.map, f)) folder = f;
  if (!folder) for (const [f, n] of count) if (!folder || n > count.get(folder)!) folder = f;
  const shown = placed.filter((c) => c.folder === folder);
  return { folder, shown, elsewhere: placed.length - shown.length };
}

/** A map picture (maps/index.json, tools/map_pictures.py): its map folder, ages ("C", "A", "CA"), the PNG, its middle
 *  in the world (x, z), its width in metres and its size in pixels. */
export interface Picture { folder: string; ages: string; dungeon?: boolean; src: string; x: number; z: number; size: number; w: number; h: number }
let pictures: Picture[] = [];
let drawer: SeedLib | null = null;   // (the seed mod, when the pictures are its own and it draws them in the slot)

/** The pictures of a list that can be drawn. */
export function picturesOf(v: unknown): Picture[] {
  return Array.isArray(v) ? (v as unknown as Picture[]).filter((p) => p && typeof p.src === "string" && p.size > 0 && p.w > 0) : [];
}

/** Reads the pictures' list once: the seed mod's when it draws them (since 2026-12-10), else this mod's own; none
 *  without them (the marks alone). */
export async function loadPictures(): Promise<number> {
  const lib = await seedMod();
  if (lib?.pictures) {
    try {
      pictures = picturesOf(await lib.pictures());
      drawer = pictures.length ? lib : null;
      log.info(`maps: ${pictures.length} map pictures (the seed mod's, drawn by it)`);
      return pictures.length;
    } catch (e) {
      log.info(`maps: the seed mod's map pictures not read (${e}): the marks alone`);
      return 0;
    }
  }
  return json(["maps", "index.json"].join("/")).then((v) => {   // (built: mod check asks a written path to be in the folder, and the
    // folder is gone from a profile since 2026-12-10)
    pictures = picturesOf(v);
    log.info(`maps: ${pictures.length} map pictures`);
    return pictures.length;
  }, () => { log.info("maps: no map pictures (the seed tool makes them, tools/map_pictures.py): the marks alone"); return 0; });
}

/** Where each picture lies in the map's box (virtual px), as the seed mod's slot draws them (its View). */
export function placed(pics: readonly Picture[], at: (x: number, z: number) => [number, number]):
    { src: string; x: number; y: number; w: number; h: number }[] {
  return pics.map((p) => {
    const r = pictureRect(p);
    const [ax, ay] = at(r.x0, r.z0), [bx, by] = at(r.x1, r.z1);
    return { src: p.src, x: ax, y: ay, w: bx - ax, h: by - ay };
  });
}

/** The pictures of a map folder for an age ("child", "adult", null not known: the child's), in the list's order (Lake
 *  Hylia's before Hyrule Field's own, under it). */
export function picturesFor(list: readonly Picture[], folder: string, age: string | null): Picture[] {
  const a = age === "adult" ? "A" : "C";
  return list.filter((p) => p.folder === folder && p.ages.includes(a));
}

/** Where a picture lies in the world: its top left (x0, z0) and bottom right (x1, z1), x to the right and z down. */
export function pictureRect(p: Picture): { x0: number; z0: number; x1: number; z1: number } {
  const across = p.size * p.h / p.w;
  return { x0: p.x - p.size / 2, z0: p.z - across / 2, x1: p.x + p.size / 2, z1: p.z + across / 2 };
}

/** The view: from the map's x and z (seen from above, north up) to the canvas's px, the whole of the marks (and Link)
 *  in it with the same scale both ways. */
export function fit(points: readonly [number, number][], w: number, h: number, least = 20): (x: number, z: number) => [number, number] {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (!isFinite(x0)) { x0 = z0 = -10; x1 = z1 = 10; }
  // (the scale that fits both ways: a wide area fills the width, a tall one the height)
  const scale = Math.min((w - 2 * PAD) / Math.max(x1 - x0, least), (h - 2 * PAD) / Math.max(z1 - z0, least));
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  return (x, z) => [w / 2 + (x - cx) * scale, h / 2 + (z - cz) * scale];
}

/** Marks moved apart where they would cover each other (two chests side by side): each stays where it is when it can,
 *  else goes to the nearest free place round it, a step a ring. */
export function spread(points: readonly [number, number][], gap: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [x, y] of points) {
    let p: [number, number] = [x, y];
    for (let k = 0; out.some(([ox, oy]) => Math.hypot(ox - p[0], oy - p[1]) < gap) && k < 60; k++) {
      const ring = 1 + Math.floor(k / 6), angle = (k % 6) * Math.PI / 3 + ring * 0.5;
      p = [x + Math.cos(angle) * gap * ring, y + Math.sin(angle) * gap * ring];
    }
    out.push(p);
  }
  return out;
}

const DOT = 3.5;        // (a check not chosen: a small dot right on it, its colour alone, 2026-12-06's ask)
const R = 9;           // (the chosen row's check: its mark large, its number beside it)
const LABEL_OFF = 15;  // (the chosen mark's number, up and to the right)

/** The check a row's label names (`3. Chest (blue rupee)`: the area's third), or null. */
export function checkOfLabel(checks: readonly MapCheck[], label: string): string | null {
  const m = /^(\d+)\. /.exec(label);
  const c = m ? checks[Number(m[1]) - 1] : undefined;
  return c && label === `${m![1]}. ${c.name}` ? c.id : null;
}

/** `link`: Link when he is in one of the area's maps, else null; `age`: his age ("child", "adult"; null not known).
 *  Every check is a small dot in its colour; the one whose row the player is on (the page's help says which: a Box's
 *  onHelp) is its mark, large, with its row's number (the owner, 2026-12-06: every check's number at once crowded the
 *  map). */
/** The colour key under an area's map (its own, under the area's rows). */
export function mapKey(here: boolean, elsewhere: number): string {
  return `Each dot is a check. The row you are on shows large, with its number. Green: in logic. Grey: done. Yellow: after temples. Red: not yet. Large square: a chest; diamond: a Gold Skulltula.${here ? "" : " Link is not in this map."}${elsewhere ? ` ${elsewhere} more in another map of this area.` : ""}`;
}

/** Hands the seed mod where to draw the pictures (a View as JSON) when it changes: a component of its own, so its hook
 *  runs only while the slot is drawn. Draws nothing itself. */
function HandPictures({ view }: { view: string }) {
  useEffect(() => {
    if (!drawer?.showPictures) return;
    drawer.showPictures(JSON.parse(view)).then(
      (ok) => { if (!ok) log.warn("maps: the seed mod did not take the picture's place"); },
      (e) => log.warn(`maps: the seed mod did not draw the picture: ${e}`));
  }, [view]);
  return null;
}

/** `focus`: the check of the row the player is on (its area's one listener for the focus, AreaSection: a second Box's
 *  onHelp in the same page took it from the first in play, 2026-12-07), null none. */
export function AreaMap({ checks, marks, link, age, focus }: { checks: readonly MapCheck[]; marks: string; link: LinkPlace | null; age: string | null;
  focus: string | null }) {
  const [width, setWidth] = useState(600);
  const { folder, shown, elsewhere } = mapChecks(checks, link, age);
  if (!folder || shown.length === 0) return null;
  const here = link && inFolder(link.map, folder) ? link : null;
  const markOf = new Map(checks.map((c, i) => [c.id, marks[i] ?? "0"]));
  const numberOf = new Map(checks.map((c, i) => [c.id, i + 1]));
  const pts: [number, number][] = shown.map((c) => [mapSpot(c)[0], mapSpot(c)[2]]);
  if (here) pts.push([here.x, here.z]);
  const pics = picturesFor(pictures, folder, here?.age ?? age);
  // (the view: with a picture, the whole of it, as the game's own map shows the area, at the page's width; without, the
  //  marks and Link, as tall as their spread asks, between a short strip and HEIGHT)
  const view: [number, number][] = pics.length
    ? pics.flatMap((p) => { const r = pictureRect(p); return [[r.x0, r.z0], [r.x1, r.z1]] as [number, number][]; })
    : pts;
  let zs = 0, xs = 0;
  if (view.length > 1) {
    xs = Math.max(...view.map((p) => p[0])) - Math.min(...view.map((p) => p[0]));
    zs = Math.max(...view.map((p) => p[1])) - Math.min(...view.map((p) => p[1]));
  }
  const height = pics.length
    ? Math.round(Math.min(PICTURE_MAX, width * zs / Math.max(xs, 1)))
    : Math.round(Math.max(140, Math.min(HEIGHT, xs > 0 ? (width - 2 * PAD) * zs / xs + 2 * PAD + 2 * R : HEIGHT)));
  const fitted = pics.length ? fit(view, width + 2 * PAD, height + 2 * PAD) : fit(pts, width - 2 * R, height - 2 * R);
  const at = (x: number, z: number): [number, number] => {
    const [px, py] = fitted(x, z);
    return pics.length ? [px - PAD, py - PAD] : [px + R, py + R];
  };
  // (the seed mod's pictures: it draws them in the slot under the marks, where this says)
  const slotted = drawer !== null && pics.length > 0;
  const handed = slotted ? JSON.stringify({ width, height, pics: placed(pics, at) }) : "";
  const draw = (d: Parameters<NonNullable<Parameters<typeof Canvas>[0]["onDraw"]>>[0]) => {
    const spots = shown.map((c) => at(mapSpot(c)[0], mapSpot(c)[2]));   // (where each check is: right there)
    if (!slotted) d.rect({ x: 0, y: 0, w: width, h: height, radius: 6, fill: "$surfaceSunken" });
    if (pics.length) d.clip({ x: 0, y: 0, w: width, h: height }, (g) => {
      if (!slotted) for (const p of placed(pics, at)) g.image(p.src, { x: p.x, y: p.y, w: p.w, h: p.h, fit: "fill" });
      g.rect({ x: 0, y: 0, w: width, h: height, fill: "#0000004d" });   // (a little darker: the marks stand out)
    });
    if (here) {
      const [lx, ly] = at(here.x, here.z);
      d.circle({ x: lx, y: ly, r: 6, fill: "#101418" });
      d.circle({ x: lx, y: ly, r: 4.5, fill: "#ffffff" });
      d.text("Link", { x: lx, y: ly + 7, color: "#ffffff", size: 13, align: "center", shadow: "#101418" });
    }
    const ink = (c: MapCheck) => {
      const faint = here && Math.abs(mapSpot(c)[1] - here.y) > FLOOR;
      return INK[markOf.get(c.id) ?? "0"] + (faint ? "66" : "");
    };
    // (every check but the chosen one: a dot in its colour on a dark rim)
    shown.forEach((c, i) => {
      if (c.id === focus) return;
      const [x, y] = spots[i];
      d.circle({ x, y, r: DOT + 1.5, fill: "#101418" });
      d.circle({ x, y, r: DOT, fill: ink(c) });
    });
    // (the chosen one, over the rest: its mark large, filled in logic or done, an outline else, and its number)
    const i = shown.findIndex((c) => c.id === focus);
    if (i >= 0) {
      const c = shown[i], m = markOf.get(c.id) ?? "0", k = ink(c);
      const fill = m === "L" || m === "1" ? k : "#101418";
      const [x, y] = spots[i];
      const shape = markShape(c.name);
      if (shape === "square") {
        d.rect({ x: x - R - 2, y: y - R - 2, w: 2 * R + 4, h: 2 * R + 4, radius: 3, fill: "#101418" });
        d.rect({ x: x - R, y: y - R, w: 2 * R, h: 2 * R, radius: 2, fill, stroke: k, lineWidth: 3 });
      } else if (shape === "diamond") {
        const q = R + 3;
        d.path({ points: [x, y - q - 3, x + q + 3, y, x, y + q + 3, x - q - 3, y], closed: true, fill: "#101418" });
        d.path({ points: [x, y - q, x + q, y, x, y + q, x - q, y], closed: true, fill, stroke: k, lineWidth: 3 });
      } else {
        d.circle({ x, y, r: R + 2, fill: "#101418" });
        d.circle({ x, y, r: R, fill, stroke: k, lineWidth: 3 });
      }
      if (m === "J") d.line({ x1: x - R, y1: y + R, x2: x + R, y2: y - R, color: k, lineWidth: 3 });
      d.text(numberOf.get(c.id) ?? "", { x: x + LABEL_OFF, y: y - LABEL_OFF - 10, size: 20, weight: "bold", align: "center",
        color: INK[m], shadow: "#101418", shadowRing: true, tabular: true });
    }
  };
  const canvas = (style: Record<string, unknown>) => (
    <Canvas style={style} onLayout={(e: { width: number }) => { if (Math.abs(e.width - width) > 1) setWidth(e.width); }} onDraw={draw} />
  );
  if (slotted) return (
    <Column>
      <Box style={{ size: { width: "100%", height }, margin: { top: 8 }, borderRadius: 6, background: "$surfaceSunken", overflow: "clip" }}>
        <HandPictures view={handed} />
        <Slot name={PICTURE_SLOT} />
        {canvas({ position: "absolute", inset: { left: 0, top: 0 }, size: { width: "100%", height } })}
      </Box>
    </Column>
  );
  return (
    <Column>
      {canvas({ size: { width: "100%", height }, margin: { top: 8 } })}
    </Column>
  );
}
