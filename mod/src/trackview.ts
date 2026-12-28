import { flagHash } from "./flags.ts";
// The tracker window's rules, apart from its drawing (tracker.tsx): the areas' counts, an area's checks kind by kind and
// in the order they show, each check's state and its words ("Still needs: ..."), Show's choice, and the area Link is in.
// Pure, so the tests run it alone.
//
// Adapted from Longshot's Progress window rules (game/mods/progress/src/view.ts at Longshot main 46a4285de:
// zones(), groups(), the ORDER of a line's states, SHOWS), Copyright (C) 2026 the Longshot contributors, under the
// GNU General Public License, version 3 or (at your option) any later version. Changed for Way 2 (2026-12-12): the
// lines are this seed's checks (checks.ts) and their states the seed's logic (rules.ts inLogic), not Longshot's
// catalogue; a state "after" (held, but the story holds it back) counts with the locked ones; the kinds are the
// check list's own (chests, gifts, shop, ...); no chapters.

import { isGift, type Area, type Check } from "./checks.ts";
import { KEY_DUNGEONS, STORY_WORDS, type Logic } from "./rules.ts";

/** A check's state in the tracker: done, in logic now, or not yet (the logic's words say why). */
export type TrackState = "done" | "in" | "locked";

/** What Show lists: what is in logic now, what is left, or all of it. */
export const SHOWS = ["in", "left", "all"] as const;
export type Show = (typeof SHOWS)[number];
export const SHOW_NAMES: Record<Show, string> = { in: "In logic", left: "Left", all: "All" };

/** A check's state from the save and the logic. */
export function trackState(done: boolean, l: Logic | undefined): TrackState {
  return done ? "done" : l?.state === "in" ? "in" : "locked";
}

/** What a check not done is waiting for, in a few words: "Still needs: Hookshot (has: Bomb Bag)", "After the Water Temple", "Not known". */
export function needsText(l: Logic | undefined): string {
  if (!l) return "Not worked out yet";
  if (l.state === "in") return "In logic";
  if (l.state === "after") return l.words.replace(/^In logic after /, "After ");
  if (l.state === "unknown") return "Not known";
  // ("Still needs": what is lacking only, the rest held; what every way asks for and Link has, said after it)
  return l.words.replace(/^Still asked for/, "Still needs") + (l.has?.length ? ` (has: ${l.has.join(", ")})` : "");
}

/** The widths of words already measured, by the function that measures them, kept from one check to the next; let go when
 *  its type has another size (TWO is measured each time to see it) or when they are more than all rules together have. */
const measured = new WeakMap<(word: string) => number, Map<string, number>>();
const TWO = "a a", MEASURED_MOST = 1000;
type Rows = (text: string, room: number) => number;
/** The rows a text takes of the width `room`, by the widths of its words. */
function rowsBy(wide: (word: string) => number): Rows {
  let known = measured.get(wide);
  const two = wide(TWO);
  if (!known || known.get(TWO) !== two || known.size > MEASURED_MOST) measured.set(wide, known = new Map([[TWO, two]]));
  const width = (word: string): number => { let w = known.get(word); if (w === undefined) known.set(word, w = wide(word)); return w; };
  const space = two - 2 * width("a");
  return (text, room) => {
    let rows = 1, line = -space;
    for (const word of text.split(" ")) {
      const next = line + space + width(word);
      if (line > 0 && next > room) { rows++; line = width(word); } else line = next;
    }
    return rows;
  };
}
export const textRows = (text: string, room: number, wide: (word: string) => number): number => rowsBy(wide)(text, room);

/** `text` whole where it takes no more than `most` rows of the width `room`; else up to the end of the last whole choice
 *  (or, with no choice told yet, the last whole thing) after which " ..." still fits: never cut inside one, nor on "; or"
 *  (bug 1156). `wide` measures a word: give the same function each time, so that no word is measured twice. */
export function wholeChoices(text: string, most: number, room: number, wide: (word: string) => number): string {
  const rows = rowsBy(wide);
  if (rows(text, room) <= most) return text;
  for (const end of ["; ", ", "])
    for (let at = text.lastIndexOf(end); at > 0; at = text.lastIndexOf(end, at - 1)) {
      const part = text.slice(0, at) + " ...";
      if (rows(part, room) <= most) return part;
    }
  return text;
}

/** The kinds an area's checks come in, in the order they show. */
// (Pieces of Heart and Heart Containers apart, the shops' shelves and the Gold Skulltulas each their own: the owner,
//  2026-12-12, after the shops and drops came: "is everything included on the tracker?")
export const KINDS = ["chest", "heart", "container", "reward", "gift", "shop", "skulltula", "pot", "other"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_NAMES: Record<Kind, string> = { chest: "Chests", heart: "Pieces of Heart", container: "Heart Containers",
  reward: "Dungeon rewards", gift: "Gifts", shop: "Shop shelves", skulltula: "Gold Skulltulas", pot: "Pots", other: "Other" };

/** A check's kind, by its name as checks.txt words it. */
export function kindOf(c: Check): Kind {
  if (c.shelf) return "shop";
  if (c.reward) return "reward";
  if (/chest/i.test(c.name)) return "chest";
  if (/^Piece of Heart/.test(c.name)) return "heart";
  if (/^Heart Container/.test(c.name)) return "container";
  if (/^Gold Skulltula/.test(c.name)) return "skulltula";
  if (/^Pot\b/.test(c.name)) return "pot";
  if (isGift(c)) return "gift";
  return "other";
}

/** An entry of the left column: an area and its counts (whatever Show is, so its bar does not move with it). */
export interface AreaCount { name: string; done: number; inLogic: number; total: number }

/** Each area's done / in logic now (not done) / all. */
export function areaCounts(areas: readonly Area[], stateOf: (c: Check) => TrackState): AreaCount[] {
  return areas.map((a) => {
    let done = 0, inLogic = 0;
    for (const c of a.checks) {
      const s = stateOf(c);
      if (s === "done") done++; else if (s === "in") inLogic++;
    }
    return { name: a.name, done, inLogic, total: a.checks.length };
  });
}

/** An area's name as the list is sorted by: the Deku Tree, Jabu-Jabu and Ganon's Castle under their own letters, not
 *  under "Inside" (the owner, 2026-12-26). */
const sortName = (name: string): string => name.replace(/^Inside (?:the )?/, "").toLowerCase();
/** The areas in the order the left column lists them: Link's area first, then the rest, the seed's order (their names')
 *  with those three moved. */
export function areaOrder<T extends { name: string }>(list: readonly T[], here: string | null): T[] {
  const out = [...list], moved = out.filter((a) => a.name.startsWith("Inside "));
  for (const a of moved) {
    out.splice(out.indexOf(a), 1);
    const key = sortName(a.name), at = out.findIndex((b) => sortName(b.name) > key);
    out.splice(at < 0 ? out.length : at, 0, a);
  }
  const i = here === null ? -1 : out.findIndex((a) => a.name === here);
  if (i > 0) out.unshift(...out.splice(i, 1));
  return out;
}

/** The area of the checks in the map Link is in (its folder, the map's name to its first "_"), else null. */
export function areaHere(areas: readonly Area[], map: string | null): string | null {
  const folder = map ? map.split("_")[0] : "";
  if (!folder) return null;
  for (const a of areas) if (a.checks.some((c) => c.folder === folder)) return a.name;
  return null;
}

/** The order of an area's checks: in logic, then not yet, then done (Progress's ORDER). */
const ORDER: Record<TrackState, number> = { in: 0, locked: 1, done: 2 };

/** One kind's checks in an area, as shown: done and all of the kind whatever Show is. */
export interface Group { kind: Kind; done: number; total: number; checks: Check[] }

/** Whether Show lists a check of this state. */
export function shownBy(show: Show, s: TrackState): boolean {
  return show === "all" || (show === "left" ? s !== "done" : s === "in");
}

/** An area's checks as shown, kind by kind (KINDS' order): in logic first, then not yet, then done; within a state, the
 *  seed's order (checks.txt's). A kind with nothing shown is left out. */
export function groupsOf(area: Area, show: Show, stateOf: (c: Check) => TrackState): Group[] {
  const by = new Map<Kind, Group>();
  area.checks.forEach((c) => {
    const k = kindOf(c);
    const g = by.get(k) ?? { kind: k, done: 0, total: 0, checks: [] };
    by.set(k, g);
    const s = stateOf(c);
    g.total++;
    if (s === "done") g.done++;
    if (shownBy(show, s)) g.checks.push(c);
  });
  const at = new Map(area.checks.map((c, i) => [c.id, i] as const));
  for (const g of by.values()) g.checks.sort((a, b) => ORDER[stateOf(a)] - ORDER[stateOf(b)] || at.get(a.id)! - at.get(b.id)!);
  return [...by.values()].filter((g) => g.checks.length).sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
}

/** The line over an area's checks when Show is "In logic" and it has none: all are listed. One with every check done has
 *  nothing to wait for (bug 1218; the done words wait for the owner's yes). */
export const NONE_IN_LOGIC = {
  waits: (n: number): string => `None in logic here yet; showing all ${n}`,
  done: (n: number): string => `All ${n} done.`,
  /** Every check left is gone for good (Kakariko's ten pots, the windmill chest of the first map: rules.ts earlierMap) */
  gone: "Nothing in logic here now.",
};
export function noneInLogic(checks: readonly Check[], stateOf: (c: Check) => TrackState, logicOf: (c: Check) => Logic | undefined): string {
  const left = checks.filter((c) => stateOf(c) !== "done");
  if (!left.length) return NONE_IN_LOGIC.done(checks.length);
  return left.every((c) => logicOf(c)?.words === STORY_WORDS.earlierMap) ? NONE_IN_LOGIC.gone : NONE_IN_LOGIC.waits(checks.length);
}

/** The rows of the right column: a kind's heading, or a check (alt: every other check shaded). */
export type Row = { kind: Kind; done: number; total: number } | { check: Check; alt: boolean };
export const rowKey = (r: Row): string => ("check" in r ? `c${r.check.id}` : `k${r.kind}`);

export function rowsOf(groups: readonly Group[]): Row[] {
  let n = 0;
  return groups.flatMap((g) => [{ kind: g.kind, done: g.done, total: g.total } as Row,
    ...g.checks.map((check) => ({ check, alt: n++ % 2 === 1 }) as Row)]);
}

/** The whole game's counts, from the areas'. */
export function totals(list: readonly AreaCount[]): { done: number; inLogic: number; total: number } {
  return list.reduce((t, a) => ({ done: t.done + a.done, inLogic: t.inLogic + a.inLogic, total: t.total + a.total }),
    { done: 0, inLogic: 0, total: 0 });
}

// ---- the Items tab: the logic's items as a grid, progressive families as one cell ----

/** A cell of the grid: one item, or a family whose levels step up in place (the highest had shows). */
export interface Family { name: string; levels: readonly { item: string; name: string }[]; count?: boolean }

const one = (item: string, name: string): Family => ({ name, levels: [{ item, name }] });
const fam = (name: string, ...levels: [string, string][]): Family => ({ name, levels: levels.map(([item, n]) => ({ item, name: n })) });

/** The grid's rows: equipment and items, then the songs, then the dungeon rewards. */
export const ITEM_ROWS: readonly (readonly Family[])[] = [
  [one("Weapon_Sword_Kokiri", "Kokiri Sword"), one("Weapon_Sword_Master", "Master Sword"),
    fam("Slingshot", ["Weapon_Range_SlingShot", "Fairy Slingshot"], ["Item_BulletBag_Medium", "Bigger Seed Bag"], ["Item_BulletBag_Large", "Biggest Seed Bag"]),
    fam("Bombs", ["Item_BombBag_Small", "Bomb Bag"], ["Item_BombBag_Medium", "Big Bomb Bag"], ["Item_BombBag_Large", "Biggest Bomb Bag"]),
    one("Item_Bombchu", "Bombchus"), one("Item_Boomerang", "Boomerang"),
    fam("Bow", ["Weapon_Range_Bow", "Fairy Bow"], ["Item_Quiver_Medium", "Big Quiver"], ["Item_Quiver_Large", "Biggest Quiver"]),
    one("Item_Arrow_Fire", "Fire Arrows"), one("Item_Arrow_Light", "Light Arrows"), one("Item_DinFire", "Din's Fire")],
  [fam("Hookshot", ["Item_Hookshot", "Hookshot"], ["Item_Longshot", "Longshot"]), one("Item_Hammer", "Megaton Hammer"),
    one("Item_GlassTruth", "Lens of Truth"), fam("Ocarina", ["Item_Ocarina_Fairy", "Fairy Ocarina"], ["Item_Ocarina_Time", "Ocarina of Time"]),
    one("Item_Bottle", "Bottle"), one("Item_ZeldaLetter", "Zelda's Letter"), one("Item_Bottle_Letter", "Ruto's Letter"),
    fam("Magic", ["Item_MagicMeter", "Magic"], ["Item_FairyBless_MPDouble", "Double Magic"]),
    { name: "Gold Skulltula tokens", levels: [{ item: "Item_Token_Gold", name: "Gold Skulltula tokens" }], count: true }],
  [fam("Strength", ["Item_Gauntlet_Goron", "Goron's Bracelet"], ["Armor_Adult_Gauntlet_Silver", "Silver Gauntlets"], ["Armor_Adult_Gauntlet_Gold", "Golden Gauntlets"]),
    fam("Scale", ["Item_Scale_Silver", "Silver Scale"], ["Item_Scale_Gold", "Golden Scale"]),
    fam("Wallet", ["Item_Wallet_Medium", "Adult's Wallet"], ["Item_Wallet_Large", "Giant's Wallet"]),
    one("Armor_Adult_HeavyBoot", "Iron Boots"), one("Armor_Adult_HoverBoot", "Hover Boots"), one("Armor_Adult_Goron", "Goron Tunic"),
    one("Armor_Adult_Zora", "Zora Tunic"), one("Weapon_Shield_Deku", "Deku Shield"), one("Weapon_Shield_Mirror", "Mirror Shield")],
  [one("Item_Melody_ZeldaLullaby", "Zelda's Lullaby"), one("Item_Melody_EponaSong", "Epona's Song"), one("Item_Melody_SariaSong", "Saria's Song"),
    one("Item_Melody_SunSong", "Sun's Song"), one("Item_Melody_TimeSong", "Song of Time"), one("Item_Melody_StormSong", "Song of Storms"),
    one("Item_Melody_ForestMinuet", "Minuet of Forest"), one("Item_Melody_FireBolero", "Bolero of Fire"), one("Item_Melody_WaterSerenade", "Serenade of Water"),
    one("Item_Melody_ShadowNocturne", "Nocturne of Shadow"), one("Item_Melody_SpiritRequiem", "Requiem of Spirit"), one("Item_Melody_LightPrelude", "Prelude of Light")],
  [one("Item_Stone_Forest", "Kokiri's Emerald"), one("Item_Stone_Fire", "Goron's Ruby"), one("Item_Stone_Water", "Zora's Sapphire"),
    one("Item_Medal_Forest", "Forest Medallion"), one("Item_Medal_Fire", "Fire Medallion"), one("Item_Medal_Water", "Water Medallion"),
    one("Item_Medal_Shadow", "Shadow Medallion"), one("Item_Medal_Spirit", "Spirit Medallion"), one("Item_Medal_Light", "Light Medallion")],
];
export const ITEM_ROW_NAMES = ["Items", "", "Gear", "Songs", "Dungeon rewards"] as const;

/** A family's level now: the highest level had (from 0), -1 none. A later level counts even with an earlier one
 *  missing (a bigger bag given first). */
export function levelOf(f: Family, had: (item: string) => boolean): number {
  for (let i = f.levels.length - 1; i >= 0; i--) if (had(f.levels[i].item)) return i;
  return -1;
}

/** What a cell shows: the item to draw (the level had, else the first, dim), its words, and "2/3" for a family. */
export function cellOf(f: Family, had: (item: string) => boolean, count: (item: string) => number):
    { item: string; name: string; on: boolean; level: string } {
  if (f.count) {
    const n = count(f.levels[0].item);
    return { item: f.levels[0].item, name: f.name, on: n > 0, level: String(n) };
  }
  const at = levelOf(f, had);
  const shown = f.levels[Math.max(0, at)];
  return { item: shown.item, name: at < 0 ? f.name : shown.name, on: at >= 0, level: f.levels.length > 1 ? `${at + 1}/${f.levels.length}` : "" };
}

/** Each dungeon's keys the seed has checks for: small keys and the Boss Key, done of all (the logic's own count). In
 *  the game's order of dungeons: the list's would tell where their keys lie (bug 1219). */
export function keyRows(checks: readonly Check[], isDone: (id: string) => boolean): { dungeon: string; small: [number, number]; boss: [number, number] }[] {
  const by = new Map<string, { dungeon: string; small: [number, number]; boss: [number, number] }>();
  for (const c of checks) {
    if (!c.key) continue;
    const r = by.get(c.key.dungeon) ?? { dungeon: c.key.dungeon, small: [0, 0] as [number, number], boss: [0, 0] as [number, number] };
    by.set(c.key.dungeon, r);
    const k = c.key.boss ? r.boss : r.small;
    k[1]++;
    if (isDone(c.id)) k[0]++;
  }
  const at = (d: string): number => { const i = KEY_DUNGEONS.indexOf(d); return i < 0 ? KEY_DUNGEONS.length : i; };
  return [...by.values()].sort((a, b) => at(a.dungeon) - at(b.dungeon));
}

// ---- the Hints tab ----

/** The hints by what they say: the way of the hero first, then the items, then the foolish areas, then any other;
 *  within one, by the area they name. */
export const HINT_GROUPS = [["way", "On the way of the hero"], ["item", "Where items are"], ["barren", "Foolish to look in"],
  [null, "Other hints"]] as const;
export function hintGroups<H extends { kind: string | null; area: string }>(hints: readonly H[]): { title: string; hints: H[] }[] {
  return HINT_GROUPS.map(([kind, title]) => ({ title, hints: hints.filter((h) => h.kind === kind)
    .sort((a, b) => (a.area < b.area ? -1 : a.area > b.area ? 1 : 0)) })).filter((g) => g.hints.length);
}

/** The area a stone stands in, by its map folder: the area of the seed's checks in that folder, else its folder's
 *  name spelt out ("DeathMountainCrater" "Death Mountain Crater"). */
export function stoneArea(areas: readonly Area[], folder: string): string {
  for (const a of areas) if (a.checks.some((c) => c.folder === folder)) return a.name;
  return folder.replace(/([a-z])([A-Z])/g, "$1 $2");
}

// ---- the Map tab: an area's checks as marks where they lie, drawn by us (no picture of the game's) ----
//
// The game's own map pictures cannot be shown by a mod (a mod's Image and Canvas take only the PNGs of its own folder),
// so the map is our own drawing: each check's mark at its place in the
// map's files (checks.txt's place, a grotto's check at its hole in the field), north up (the game's -z), x to the right.
// The marks are Willow Woods' tracker map's (gpu/vk/vk_menu.cpp tracker_mark at Hookshot 42d0dec2): a shape a kind
// (a chest a square, a Gold Skulltula a diamond, a pot a small circle, anything else a circle), filled when in logic, an
// outline when not yet, a small dot when done; in a dungeon a check more than MAP_FLOOR metres above or below the one
// chosen is drawn faint (another floor).

/** A mark's shape, by its check's kind. */
export type MapMark = "chest" | "skulltula" | "pot" | "other";
export function markOf(c: Check): MapMark {
  const k = kindOf(c);
  return k === "chest" ? "chest" : k === "skulltula" ? "skulltula" : k === "pot" ? "pot" : "other";
}

/** Where a check is drawn, [x, y, z] in metres: a grotto's check at its hole in the field (its own place is the
 *  grotto's, another map's), else its place; null when it has none. */
export function mapPlace(c: Check): [number, number, number] | null {
  const p = c.hole && c.hole.length === 3 ? c.hole : c.at;
  return p && p.length === 3 && p.every(Number.isFinite) ? [p[0], p[1], p[2]] : null;
}

/** A check's mark on the map: its place in the box (virtual px from the box's top-left) and its height (metres). */
export interface MapDot { check: Check; x: number; y: number; height: number; mark: MapMark }
/** An area's map: its marks, the metres-to-px scale, and the checks with no place (not drawn). */
export interface AreaMap { dots: MapDot[]; scale: number; unplaced: Check[]; mid?: readonly [number, number] }

/** The least span drawn, metres: an area of one check, or of checks in a line, is not blown up past it. */
export const MAP_MIN_SPAN = 24;
/** How far apart two marks at one place are drawn (the fishing pond's child and adult checks), virtual px. */
export const MAP_SPREAD = 9;

/** An area's checks placed in a box w x h, pad px kept free at each edge: the checks' extent fitted, the same scale both
 *  ways (north up: z down the box), centred. Marks that fall on one spot (within 2 px) are spread round it. */
/** A map drawn over a picture of the place: the world point in the box's middle (x, z) and px a metre. */
export interface MapView { x: number; z: number; scale: number }

export function areaMap(checks: readonly Check[], w: number, h: number, pad: number, view?: MapView): AreaMap {
  const placed: { c: Check; p: [number, number, number] }[] = [];
  const unplaced: Check[] = [];
  for (const c of checks) {
    const p = mapPlace(c);
    if (p) placed.push({ c, p }); else unplaced.push(c);
  }
  // (a picture lies as it does with marks on it: Link's is still to be drawn there)
  if (!placed.length) return view ? { dots: [], scale: view.scale, unplaced, mid: [view.x, view.z] } : { dots: [], scale: 1, unplaced };
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const { p } of placed) {
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]);
  }
  const iw = Math.max(1, w - 2 * pad), ih = Math.max(1, h - 2 * pad);
  // (over the game's picture: its own place and scale; else fitted to the checks)
  const scale = view ? view.scale : Math.min(iw / Math.max(x1 - x0, MAP_MIN_SPAN), ih / Math.max(z1 - z0, MAP_MIN_SPAN));
  const mx = view ? view.x : (x0 + x1) / 2, mz = view ? view.z : (z0 + z1) / 2;
  const dots: MapDot[] = placed.map(({ c, p }) => ({ check: c, x: w / 2 + (p[0] - mx) * scale, y: h / 2 + (p[2] - mz) * scale,
    height: p[1], mark: markOf(c) }));
  // (one spot, several marks: spread on a small ring round it, in the seed's order)
  const done = new Set<number>();
  for (let i = 0; i < dots.length; i++) {
    if (done.has(i)) continue;
    const same = [i];
    for (let j = i + 1; j < dots.length; j++)
      if (!done.has(j) && Math.abs(dots[j].x - dots[i].x) <= 2 && Math.abs(dots[j].y - dots[i].y) <= 2) same.push(j);
    if (same.length < 2) continue;
    const cx = dots[i].x, cy = dots[i].y;
    same.forEach((k, n) => {
      done.add(k);
      const a = (2 * Math.PI * n) / same.length - Math.PI / 2;
      dots[k].x = cx + MAP_SPREAD * Math.cos(a);
      dots[k].y = cy + MAP_SPREAD * Math.sin(a);
    });
  }
  return { dots, scale, unplaced, mid: [mx, mz] };
}

/** The mark under a point of the box (a click): the nearest within `within` px, else -1. */
export function dotAt(dots: readonly MapDot[], x: number, y: number, within = 16): number {
  let best = -1, away = within * within;
  dots.forEach((d, i) => {
    const r = (d.x - x) ** 2 + (d.y - y) ** 2;
    if (r <= away) { away = r; best = i; }
  });
  return best;
}

/** How far above or below counts as another floor in a dungeon, metres (Willow Woods' kMapFloor). */
export const MAP_FLOOR = 4;
/** Whether a mark is drawn faint: in a dungeon, on another floor than the check chosen. Outdoors the ground rises and
 *  falls, so never there. */
export function faintOf(d: MapDot, chosen: MapDot | null, dungeon: boolean): boolean {
  return dungeon && chosen !== null && d !== chosen && Math.abs(d.height - chosen.height) > MAP_FLOOR;
}

/** How a mark is drawn: its shape's size (half its width, px) and its paint, by its state. In logic: filled in the
 *  window's in-logic colour; not yet: an outline; done: a small dot in the done colour; faint: an outline in the
 *  border's colour (on another floor). */
/** The marks' colours, as Willow Woods' tracker map had them (the owner, 2026-12-12): in logic as the lists
 *  have it, where green is done (the owner, 2026-12-26): bright blue with a white edge (the owner, 2026-12-28: the gold
 *  was hard to see on the game's tan and orange maps), IN_WORDS a lighter blue for words and glyphs on the window's
 *  dark ground; the "other" mark a
 *  circle with a dot in it (a pin's head). RING: the inset's outline of the close-up (the check chosen keeps the gold
 *  ring until the owner has tried it); LINK: Link's own point, a green triangle with a dark edge. */
export const IN_LOGIC = "#008cff";
export const IN_EDGE = "#ffffff";
export const IN_WORDS = "#4dabff";
export const RING = "#35d0f0";
export const PIN_R = 1.6;
export const LINK = "#7cff5a";

/** A world point (x, z) in a box w x h under a map's middle and scale */
export function toBox(map: { scale: number; mid?: readonly [number, number] }, w: number, h: number, x: number, z: number): [number, number] | null {
  return map.mid ? [w / 2 + (x - map.mid[0]) * map.scale, h / 2 + (z - map.mid[1]) * map.scale] : null;
}

export function markPaint(mark: MapMark, st: TrackState, faint: boolean): { r: number; fill: string | null; stroke: string | null } {
  const r = mark === "chest" ? 6 : mark === "skulltula" ? 8 : mark === "pot" ? 4.5 : 6.5;
  if (st === "done") return { r: 3.5, fill: faint ? "$border" : "$muted", stroke: null };
  if (faint) return { r, fill: null, stroke: "$border" };
  // (a little larger, so the fill keeps its size inside the white edge)
  return st === "in" ? { r: r + 0.8, fill: IN_LOGIC, stroke: IN_EDGE } : { r, fill: "#00000080", stroke: "$ink" };
}

/** The close-up's view (the owner, 2026-12-12, as Willow Woods' map: zoomed on the check chosen): `factor` times the
 *  whole picture's scale in a box w x h, its middle the world point `at` (x, z), even near the picture's edge (past it
 *  the box's dark ground: the owner, 2026-12-12, Zelda's Light Arrows were cut off at the edge); a picture smaller than
 *  the box is shown whole, at its middle. `cw` x `ch`: the picture's cells (its shape). */
export function zoomView(cw: number, chh: number, w: number, h: number, place: { x: number; z: number; size: number }, factor: number, at: readonly [number, number]): MapView {
  const scale = pictureBox(cw, chh, w, h, place).view.scale * factor;
  const pw = place.size, ph = place.size * chh / cw, hw = w / 2 / scale, hh = h / 2 / scale;
  const whole = pw / 2 <= hw && ph / 2 <= hh;
  return { x: whole ? place.x : at[0], z: whole ? place.z : at[1], scale };
}

/** A picture's cells (cw across `place`) to the box's px under a view: px = a + cell * k on each axis. */
export function cellsToBox(cw: number, chh: number, w: number, h: number, place: { x: number; z: number; size: number }, view: MapView): { ax: number; ay: number; k: number } {
  const mpc = place.size / cw, k = mpc * view.scale;
  return { ax: w / 2 + (place.x - place.size / 2 - view.x) * view.scale, ay: h / 2 + (place.z - (place.size * chh / cw) / 2 - view.z) * view.scale, k };
}

/** Rectangles in cells (x, y, w, h each) to the box's px, those that show in the box (w x h) alone; at most `room`
 *  more added to `out` (false when they did not all fit). */
export function rectsInBox(r: ArrayLike<number>, t: { ax: number; ay: number; k: number }, w: number, h: number, out: number[], room: number): boolean {
  for (let i = 0; i < r.length; i += 4) {
    const x = t.ax + r[i] * t.k, y = t.ay + r[i + 1] * t.k, rw = r[i + 2] * t.k, rh = r[i + 3] * t.k;
    if (x + rw <= 0 || y + rh <= 0 || x >= w || y >= h) continue;
    if (out.length / 4 >= room) return false;
    out.push(x - SEAM, y - SEAM, rw + 2 * SEAM, rh + 2 * SEAM);
  }
  return true;
}

/** How far each of a picture's rectangles is grown on every side, virtual px: the game draws a rectangle's fill half a
 *  pixel in from its edge with a pixel of fading fringe round it, so two rectangles that only touch leave a faint seam
 *  of the ground between them (the owner, 2026-12-12: thin stripes on Kakariko's close-up). Grown so, they overlap and
 *  no seam shows, down to a 720p window (half a pixel there); no rectangle is added. */
export const SEAM = 0.75;

/** The scale bar: a round number of metres about a fifth of the box wide, and its length in px. */
export function scaleBar(scale: number, w: number): { metres: number; px: number } {
  const want = w / 5 / Math.max(scale, 1e-6);
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  let m = steps[0];
  for (const s of steps) if (Math.abs(Math.log(s / want)) < Math.abs(Math.log(m / want))) m = s;
  return { metres: m, px: m * scale };
}

// ---- the Items tab's pictures: the game's icon of each item (`<Icon item>`, read from the player's files), or our
//      own simple drawing where the game has none a mod can show ----
//
// `<Icon item="X">` shows the game's UI/Tex/Icon/X.bntx.zs (Longshot textures.rs icon_file), decoded whole: each
// counts in full against the 16 MiB a mod's images may take together (api services/images.rs IMAGES_BYTES), so the
// Megaton Hammer's (1440 x 1440, 7.9 MiB) took half of it and every icon after it on the grid failed (the owner's
// try-out, seed 15: no pictures from the Fairy Ocarina on). The songs, the Spiritual Stones, the medallions and the
// Magic Meter have no icon file at all. Those are drawn by us (no game pixels); a few items' icons are under another
// name (the Lens of Truth's, the Goron's Bracelet's).

/** An item's icon under another name than the item's (the game's UI/Tex/Icon file names). */
export const ICON_NAME: Readonly<Record<string, string>> = { Item_GlassTruth: "Armor_GlassTruth", Item_Gauntlet_Goron: "Armor_Child_Gauntlet_Goron" };

/** Our own drawing of an item: a shape and its colour. */
export interface Drawn { shape: "note" | "stone" | "medal" | "hammer" | "magic" | "arrow" | "shield"; color: string }
const note = (color: string): Drawn => ({ shape: "note", color });
/** The items drawn by us: no icon file in the game, or one too big for a mod's images (the Hammer's; the Light Arrows' and
 *  the Deku Shield's, 0.4 MiB each, for which the other cells' icons leave no room). */
export const DRAWN: Readonly<Record<string, Drawn>> = {
  Item_Hammer: { shape: "hammer", color: "#b9a37a" }, Item_MagicMeter: { shape: "magic", color: "#3fbf5f" },
  Item_Arrow_Light: { shape: "arrow", color: "#f0e070" }, Weapon_Shield_Deku: { shape: "shield", color: "#a9743c" },
  Item_Melody_ZeldaLullaby: note("#c07ee0"), Item_Melody_EponaSong: note("#e0a050"), Item_Melody_SariaSong: note("#5fcf6f"),
  Item_Melody_SunSong: note("#f0d040"), Item_Melody_TimeSong: note("#6fa8f0"), Item_Melody_StormSong: note("#9aa4b4"),
  Item_Melody_ForestMinuet: note("#3fbf5f"), Item_Melody_FireBolero: note("#f05a3a"), Item_Melody_WaterSerenade: note("#4a8af0"),
  Item_Melody_ShadowNocturne: note("#a060d0"), Item_Melody_SpiritRequiem: note("#f0a030"), Item_Melody_LightPrelude: note("#f0e070"),
  Item_Stone_Forest: { shape: "stone", color: "#3fcf6f" }, Item_Stone_Fire: { shape: "stone", color: "#f04a4a" },
  Item_Stone_Water: { shape: "stone", color: "#4a8af0" },
  Item_Medal_Forest: { shape: "medal", color: "#3fbf5f" }, Item_Medal_Fire: { shape: "medal", color: "#f05a3a" },
  Item_Medal_Water: { shape: "medal", color: "#4a8af0" }, Item_Medal_Shadow: { shape: "medal", color: "#a060d0" },
  Item_Medal_Spirit: { shape: "medal", color: "#f0a030" }, Item_Medal_Light: { shape: "medal", color: "#f0e070" },
};

/** What a cell draws for an item: the game's icon by its file's name, or our drawing. */
export function pictureOf(item: string): { icon: string } | { drawn: Drawn } {
  const d = DRAWN[item];
  return d ? { drawn: d } : { icon: ICON_NAME[item] ?? item };
}

/** The bottles a pouch may hold, by what is in them (the game's actor names; each has its icon). */
export const BOTTLES: readonly (readonly [string, string])[] = [["Item_Bottle_Fish", "Fish"], ["Item_Bottle_Fairy", "Fairy"],
  ["Item_Bottle_Bug", "Bug"], ["Item_Bottle_BigPoe", "Big Poe"], ["Item_Bottle_Poe", "Poe"], ["Item_Bottle_BlueFire", "Blue Fire"],
  ["Item_Bottle_RedPotion", "Red Potion"], ["Item_Bottle_GreenPotion", "Green Potion"], ["Item_Bottle_BluePotion", "Blue Potion"],
  ["Item_Bottle_Milk", "Lon Lon Milk"], ["Item_Bottle_HalfMilk", "Half Milk"], ["Item_Bottle", "Empty"]];

// Bug 1290. The wheel knows whether a kind exists, but several slots may hold that kind.
const slotFields = [..."ABCDE"].flatMap(s =>
  ["IsValid", "BottleItem"].map(k => "PlayerStatus.AssignableItem.BottleInfo.Bottle" + s + "." + k));
const sealedLetter = flagHash("Letter");
const bottleKinds = BOTTLES.map(([id]) => flagHash(id === "Item_Bottle" ? "Empty" :
  id === "Item_Bottle_Milk" ? "MaxMilk" : id.slice("Item_Bottle_".length)));
type BottleReader = (names: string[]) => readonly (number | null)[];

function fromBottleSlots(read: BottleReader) {
  const values = read(slotFields);
  if (values.length !== slotFields.length) return null;
  let n = 0, first = -1, mixed = false;
  for (let i = 0; i < values.length; i += 2) {
    const valid = values[i], kind = values[i + 1];
    if ((valid !== 0 && valid !== 1) || typeof kind !== "number") return null;
    if (kind === sealedLetter) continue;
    const rank = bottleKinds.indexOf(kind);
    if (rank < 0) return null;
    if (!valid) continue;
    if (first < 0) first = rank;
    else if (rank !== first) mixed = true;
    n++;
  }
  // Mixed contents have no shared label. The multiplier counts bottles.
  if (mixed) return { item: "Item_Bottle", contents: "", n };
  const [item, contents] = BOTTLES[first < 0 ? BOTTLES.length - 1 : first];
  return { item, contents, n };
}

export function bottleOf(count: (item: string) => number, eligible?: (item: string) => boolean | null,
                         read?: BottleReader): { item: string; contents: string; n: number } {
  if (read) {
    try {
      const slots = fromBottleSlots(read);
      if (slots) return slots;
    } catch { /* If the flag service is unavailable, use the pouch and wheel together. */ }
  }
  let n = 0, first: readonly [string, string] | null = null;
  for (const b of BOTTLES) {
    // The wheel only proves presence. Prefer a positive pouch count, including duplicates.
    const held = count(b[0]);
    const k = held > 0 ? held : Number(eligible?.(b[0]) === true);
    if (k > 0) { n += k; first ??= b; }
  }
  const shown = first ?? BOTTLES[BOTTLES.length - 1];
  return { item: shown[0], contents: shown[1], n };
}

/** A hint's words as a line of the list: without "They say that", its first letter a capital. */
export function hintLine(words: string): string {
  const w = words.replace(/^They say that\s+/i, "");
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** The Banc folder most of an area's checks are in (its map picture's), or null. */
export function folderOf(checks: readonly Check[]): string | null {
  const n = new Map<string, number>();
  for (const c of checks) if (c.folder) n.set(c.folder, (n.get(c.folder) ?? 0) + 1);
  let best: string | null = null, most = 0;
  for (const [f, k] of n) if (k > most) { best = f; most = k; }
  return best;
}

/** Where a picture of `cw` x `ch` cells is drawn in a box `w` x `h`: whole, centred, a cell `cell` px; and the view
 *  its place gives (the world point in the box's middle, px a metre). */
export function pictureBox(cw: number, chh: number, w: number, h: number, place: { x: number; z: number; size: number }): { x: number; y: number; cell: number; view: MapView } {
  const cell = Math.min(w / cw, h / chh);
  const pw = cw * cell, ph = chh * cell;
  return { x: (w - pw) / 2, y: (h - ph) / 2, cell, view: { x: place.x, z: place.z, scale: pw / place.size } };
}
