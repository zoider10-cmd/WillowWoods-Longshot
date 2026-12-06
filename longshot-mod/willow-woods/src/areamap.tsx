// An area's map on the Checks page (Willow Woods's Tracker tab, gpu/vk/vk_menu.cpp tracker_area_map and its marks): the
// area's checks where they lie, seen from above, a mark each (a chest a square, a Gold Skulltula a diamond, anything else
// a circle), filled when in logic, and Link where he stands when he is in that map. Willow Woods drew the game's own
// map picture behind the marks; a Longshot mod shows only pictures of its own folder, and those would be made from the
// game, so here the marks stand alone. In a dungeon, with Link there, the checks of another floor are drawn faint.

import { Canvas, useState } from "longshot/ui";
import { Column, Note } from "longshot/ui/kit";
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

const R = 12;   // (a mark's half size: the check's number fits in it)

/** `link`: Link when he is in one of the area's maps, else null; `age`: his age ("child", "adult"; null not known).
 *  Each mark carries its check's number, the same as its row's. */
export function AreaMap({ checks, marks, link, age }: { checks: readonly MapCheck[]; marks: string; link: LinkPlace | null; age: string | null }) {
  const [width, setWidth] = useState(600);
  const { folder, shown, elsewhere } = mapChecks(checks, link, age);
  if (!folder || shown.length === 0) return null;
  const here = link && inFolder(link.map, folder) ? link : null;
  const markOf = new Map(checks.map((c, i) => [c.id, marks[i] ?? "0"]));
  const numberOf = new Map(checks.map((c, i) => [c.id, i + 1]));
  const pts: [number, number][] = shown.map((c) => [c.face![0], c.face![2]]);
  if (here) pts.push([here.x, here.z]);
  // (as tall as the marks' spread asks, between a short strip and HEIGHT)
  let zs = 0, xs = 0;
  if (pts.length > 1) {
    xs = Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]));
    zs = Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1]));
  }
  const height = Math.round(Math.max(140, Math.min(HEIGHT, xs > 0 ? (width - 2 * PAD) * zs / xs + 2 * PAD + 2 * R : HEIGHT)));
  const draw = (d: Parameters<NonNullable<Parameters<typeof Canvas>[0]["onDraw"]>>[0]) => {
    const at = fit(pts, width - 2 * R, height - 2 * R);
    const placed = spread(shown.map((c) => at(c.face![0], c.face![2])).map(([x, y]) => [x + R, y + R] as [number, number]), 2 * R + 3);
    d.rect({ x: 0, y: 0, w: width, h: height, radius: 6, fill: "$surfaceSunken" });
    if (here) {
      const [lx, ly] = at(here.x, here.z);
      d.circle({ x: lx + R, y: ly + R, r: 9, fill: "#101418" });
      d.circle({ x: lx + R, y: ly + R, r: 7, fill: "#ffffff" });
      d.text("Link", { x: lx + R, y: ly + R + 10, color: "#ffffff", size: 14, align: "center", shadow: "#101418" });
    }
    shown.forEach((c, i) => {
      const m = markOf.get(c.id) ?? "0";
      const faint = here && Math.abs(c.face![1] - here.y) > FLOOR;
      const ink = INK[m] + (faint ? "66" : "");
      const solid = m === "L" || m === "1";
      const [x, y] = placed[i];
      const shape = markShape(c.name);
      // (a dark rim under each mark, then the mark: filled in logic or done, an outline else)
      const fill = solid ? ink : "#101418";
      if (shape === "square") {
        d.rect({ x: x - R - 2, y: y - R - 2, w: 2 * R + 4, h: 2 * R + 4, radius: 3, fill: "#101418" });
        d.rect({ x: x - R, y: y - R, w: 2 * R, h: 2 * R, radius: 2, fill, stroke: ink, lineWidth: 2.5 });
      } else if (shape === "diamond") {
        const q = R + 3;
        d.path({ points: [x, y - q - 3, x + q + 3, y, x, y + q + 3, x - q - 3, y], closed: true, fill: "#101418" });
        d.path({ points: [x, y - q, x + q, y, x, y + q, x - q, y], closed: true, fill, stroke: ink, lineWidth: 2.5 });
      } else {
        d.circle({ x, y, r: R + 2, fill: "#101418" });
        d.circle({ x, y, r: R, fill, stroke: ink, lineWidth: 2.5 });
      }
      d.text(numberOf.get(c.id) ?? "", { x, y: y - 9, size: 15, weight: "bold", align: "center",
        color: solid ? "#101418" : ink, tabular: true });
      if (m === "J") d.line({ x1: x - R, y1: y + R, x2: x + R, y2: y - R, color: ink, lineWidth: 2.5 });
    });
  };
  return (
    <Column>
      <Canvas style={{ size: { width: "100%", height }, margin: { top: 8 } }}
        onLayout={(e: { width: number }) => { if (Math.abs(e.width - width) > 1) setWidth(e.width); }} onDraw={draw} />
      <Note tone="muted" small>{`Each mark has its row's number. Green: in logic. Grey: done. Yellow: after temples. Red: not yet. Square: a chest; diamond: a Gold Skulltula.${here ? "" : " Link is not in this map."}${elsewhere ? ` ${elsewhere} more in another map of this area.` : ""}`}</Note>
    </Column>
  );
}
