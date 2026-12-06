// An area's map on the Checks page (Willow Woods's Tracker tab, gpu/vk/vk_menu.cpp tracker_area_map and its marks): the
// area's checks where they lie, seen from above, a mark each (a chest a square, a Gold Skulltula a diamond, anything else
// a circle), filled when in logic, and Link where he stands when he is in that map. Willow Woods drew the game's own
// map picture behind the marks; a Longshot mod shows only pictures of its own folder, and those would be made from the
// game, so here the marks stand alone. In a dungeon, with Link there, the checks of another floor are drawn faint.

import { Canvas, useState } from "longshot/ui";
import { inFolder } from "./goto.ts";

export interface MapCheck { id: string; name: string; folder?: string; ages?: string; face?: [number, number, number] }
export interface LinkPlace { map: string; x: number; y: number; z: number; age: "child" | "adult" | null }

const HEIGHT = 300;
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

/** The view: from the map's x and z (seen from above, north up) to the canvas's px, the whole of the marks (and Link)
 *  in it with the same scale both ways. */
export function fit(points: readonly [number, number][], w: number, h: number): (x: number, z: number) => [number, number] {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (!isFinite(x0)) { x0 = z0 = -10; x1 = z1 = 10; }
  const span = Math.max(x1 - x0, z1 - z0, 20);
  const scale = Math.min(w - 2 * PAD, h - 2 * PAD) / span;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  return (x, z) => [w / 2 + (x - cx) * scale, h / 2 + (z - cz) * scale];
}

/** `link`: Link when he is in one of the area's maps, else null; `age`: his age ("child", "adult"; null not known). */
export function AreaMap({ checks, marks, link, age }: { checks: readonly MapCheck[]; marks: string; link: LinkPlace | null; age: string | null }) {
  const [width, setWidth] = useState(600);
  const { folder, shown } = mapChecks(checks, link, age);
  if (!folder || shown.length === 0) return null;
  const here = link && inFolder(link.map, folder) ? link : null;
  const markOf = new Map(checks.map((c, i) => [c.id, marks[i] ?? "0"]));
  const pts: [number, number][] = shown.map((c) => [c.face![0], c.face![2]]);
  if (here) pts.push([here.x, here.z]);
  const draw = (d: Parameters<NonNullable<Parameters<typeof Canvas>[0]["onDraw"]>>[0]) => {
    const at = fit(pts, width, HEIGHT);
    d.rect({ x: 0, y: 0, w: width, h: HEIGHT, radius: 6, fill: "$surfaceSunken" });
    for (const c of shown) {
      const m = markOf.get(c.id) ?? "0";
      const faint = here && Math.abs(c.face![1] - here.y) > FLOOR;
      const ink = INK[m] + (faint ? "55" : "");
      const fill = m === "L" || m === "1" ? ink : null;
      const [x, y] = at(c.face![0], c.face![2]);
      const shape = markShape(c.name);
      const r = shape === "diamond" ? 7 : 6;
      // (a dark rim under each mark: one apart from its neighbour where they crowd)
      if (shape === "square") {
        d.rect({ x: x - r - 1.5, y: y - r - 1.5, w: 2 * r + 3, h: 2 * r + 3, fill: "#101418" });
        d.rect({ x: x - r, y: y - r, w: 2 * r, h: 2 * r, fill, stroke: ink, lineWidth: 2 });
      } else if (shape === "diamond") {
        d.path({ points: [x, y - r - 2, x + r + 2, y, x, y + r + 2, x - r - 2, y], closed: true, fill: "#101418" });
        d.path({ points: [x, y - r, x + r, y, x, y + r, x - r, y], closed: true, fill, stroke: ink, lineWidth: 2 });
      } else {
        d.circle({ x, y, r: r + 1.5, fill: "#101418" });
        d.circle({ x, y, r, fill, stroke: ink, lineWidth: 2 });
      }
      if (m === "J") {   // (junk: crossed through)
        d.line({ x1: x - r, y1: y - r, x2: x + r, y2: y + r, color: ink, lineWidth: 2 });
        d.line({ x1: x - r, y1: y + r, x2: x + r, y2: y - r, color: ink, lineWidth: 2 });
      }
    }
    if (here) {
      const [x, y] = at(here.x, here.z);
      d.circle({ x, y, r: 8, fill: "#101418" });
      d.circle({ x, y, r: 6, fill: "#ffffff" });
      d.text("Link", { x, y: y + 9, color: "#ffffff", size: 13, align: "center", shadow: "#101418" });
    }
  };
  return <Canvas style={{ size: { width: "100%", height: HEIGHT }, margin: { top: 6, bottom: 6 } }}
    onLayout={(e: { width: number }) => { if (Math.abs(e.width - width) > 1) setWidth(e.width); }} onDraw={draw} />;
}
