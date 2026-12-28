import { NEW_PLACEMENT } from "../../mod/src/placement.ts";
// The seed's small text files, as rando_seed.py at Hookshot ef7532a2 writes them (placement 64, main 16694-17051 and
// the functions they call): each function returns the file's exact text, "\n" line ends (spoiler.txt and
// rando_stamp.txt are written by Python without newline="\n": on Windows their bytes have "\r\n"; withCRLF()).
// Hashes are 16-digit hex text. Game-made inputs (names of map files, places, the map's parts and exits, the grottos'
// marks, the stones' places, Ocarina Atlas's ways) are read at run time, never shipped.

import { cmpStr, Either, FS, PyMap, type Rule } from "../../logic/src/py.ts";
import { checkAges, giftHash, type Spot } from "../../logic/src/needs.ts";
import { LATER_MAP, ONE_AGE } from "../../logic/src/twomaps.ts";
import type { Consts } from "./consts.ts";
import { giftPlace, partAway, spaced, type Pos, type Part } from "./hints.ts";
import { ruleText } from "./tracker.ts";
import { stampOf, type StampArgs } from "../../streams/stamp.ts";
import { wayFor, wayOf, type WayFacts } from "./ways.ts";
import { dist, f1, hashXor, hex8, hypot, murmur3, padRight, posRepr, round1 } from "./pyfmt.ts";

export const withCRLF = (text: string): string => text.replace(/\n/g, "\r\n");
const cap = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);
/** a text cut to n code points (Python's s[:n]) */
const cut = (s: string, n: number): string => {
  const cps = [...s];
  return cps.length <= n ? s : cps.slice(0, n).join("");
};

// ---- checks.txt ----

/** what an actor says of itself (about[h]): its keys as main reads them */
export interface About { big?: unknown; room?: unknown; night?: unknown; soil?: unknown; turned?: number[] }
/** an exit of an area: [its place, the area it leads to] */
export type Exit = [Pos, string];

/** check_name(kind, item, about, pos, exits, parts) (10549) */
export function checkName(C: Consts, kind: string, item: string, about: About, pos: Pos | string, exits: readonly Exit[] = [],
                          parts: readonly Part[] = []): string {
  const AREA = C.map<string>("AREA_NAMES"), IW = C.map<string>("ITEM_WORDS");
  let name: string;
  if (kind === "Chest") name = (about.big ? "Big chest" : "Chest") + (item ? ` (${IW.get(item) || spaced(item)})` : "");
  else name = kind + (about.night ? ", night" : "") + (about.soil ? ", bean soil" : "");
  if (typeof about.room === "number" && Number.isInteger(about.room) && typeof about.room !== "boolean") return name + ", room " + about.room;
  if (pos.length !== 3 || typeof pos === "string") return name;
  const p3 = pos as Pos;
  let inside: [number, string] | null = null;
  for (const part of parts) {
    const d = partAway(part, p3), words = part[2];
    if (d !== null && (inside === null || d < inside[0] || (d === inside[0] && cmpStr(words, inside[1]) < 0))) inside = [d, words];
  }
  if (inside) return name + ", " + (AREA.get(inside[1]) ?? spaced(inside[1]));
  let near: [number, string] | null = null;
  for (const [p, words] of exits) {
    const d = dist(p3, p);
    if (d < C.num("EXIT_NEAR") && (near === null || d < near[0] || (d === near[0] && cmpStr(words, near[1]) < 0))) near = [d, words];
  }
  return name + (near ? `, by the ${AREA.get(near[1]) ?? spaced(near[1])} exit` : "");
}

/** chest_front(pos, turned) (9954): CHEST_FRONT before a chest */
export function chestFront(C: Consts, pos: Pos, turned: readonly number[]): [number, number, number] {
  const far = C.num("CHEST_FRONT");
  let x = 0.0, y = 0.0, z = 1.0;
  const [rx, ry, rz] = turned;
  [y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)];
  [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
  [x, y] = [x * Math.cos(rz) - y * Math.sin(rz), x * Math.sin(rz) + y * Math.cos(rz)];
  const flat = hypot(x, z) || 1.0;
  return [round1(pos[0] + far * x / flat), pos[1], round1(pos[2] + far * z / flat)];
}

const cmpPos = (a: Pos, b: Pos): number => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return a.length - b.length;
};
const uniqPos = (xs: Pos[]): Pos[] => {
  const seen = new Set<string>(), out: Pos[] = [];
  for (const p of xs) {
    const k = p.join(",");
    if (!seen.has(k)) {
      seen.add(k);
      out.push(p);
    }
  }
  return out.sort(cmpPos);
};

/** grottos(anchors) (10676): [(where Link lands, the hole in the field)] */
export function grottos(C: Consts, anchors: ReadonlyArray<[string, Pos]>): Array<[Pos, Pos]> {
  const [LANDING, FIELD] = [C.str("HOLE_LANDING"), C.str("HOLE_FIELD")];
  const fields = uniqPos(anchors.filter(([n]) => n.startsWith(FIELD)).map(([, p]) => p));
  const out: Array<[Pos, Pos]> = [];
  for (const landing of uniqPos(anchors.filter(([n]) => n.startsWith(LANDING)).map(([, p]) => p))) {
    const over = fields.filter((f) => f[1] > landing[1] && hypot(f[0] - landing[0], f[2] - landing[2]) <= C.num("HOLE_ASIDE"));
    if (over.length) out.push([landing, over.reduce((m, f) => (f[1] < m[1] ? f : m))]);
  }
  return out;
}

/** way_in(place, holes) (10688) */
export function wayIn(C: Consts, place: Pos, holes: ReadonlyArray<[Pos, Pos]> | undefined): Pos | null {
  let best: [number, Pos] | null = null;
  for (const [landing, field] of holes ?? []) {
    const flat = hypot(place[0] - landing[0], place[2] - landing[2]);
    const dy = place[1] - landing[1];
    if (flat <= C.num("HOLE_NEAR") && -C.num("HOLE_BELOW") <= dy && dy <= C.num("HOLE_ABOVE") && (best === null || flat < best[0])) best = [flat, field];
  }
  return best ? best[1] : null;
}

/** a check as check_lines is given it: [area, pos, ages, rule, name?, key?, given?, stand?, own?] */
export interface CheckIn {
  area: string; pos: Pos | string; ages: string; need: Rule;
  more: Array<string | Pos | null>;   // [name, key (hash or null), given, stand, own]
}

export type Row = [string, string, string, string, Pos, string, number, string | null, string, Pos | null, Pos | null, string | null];

/** check_rows(chests, skulls, gifts, holes, ties) (10709). ties: given, it is given the keys of the rows tied with
 *  another (the same area, kind, name and place: list_names) */
export function checkRows(C: Consts, chests: CheckIn[], skulls: CheckIn[], gifts: CheckIn[], holes: Map<string, Array<[Pos, Pos]>>,
                          ties?: Set<string | null>): Row[] {
  const AREA = C.map<string>("AREA_NAMES"), PLACE = C.map<Pos>("CHECK_PLACE"), NAME = C.num("CHECK_NAME");
  const ruleLine = (need: Rule): string => (need instanceof Either ? need.ways : [need as FS]).map((w) => ruleText(C, w)).join("/");
  const rows: Row[] = [];
  for (const [order, plain, those] of [[0, "Chest", chests], [1, "Gold Skulltula", skulls], [2, "", gifts]] as Array<[number, string, CheckIn[]]>) {
    for (const c of those) {
      let pos = c.pos;
      if (pos.length !== 3 || !c.ages) continue;
      let more = [...c.more];
      const name = more.length ? (more[0] as string) : plain;
      const placed = more.length > 1 && typeof more[1] === "string" && PLACE.has(more[1] as string);
      if (placed) {
        while (more.length < 4) more.push(null);
        more[3] = more[3] || [...(pos as Pos)];
        pos = PLACE.get(more[1] as string)!;
      }
      const hole = placed ? null : wayIn(C, pos as Pos, holes.get(c.area));
      rows.push([cut((AREA.get(c.area) ?? c.area).replace(/\|/g, "/"), 47), cap(name).replace(/\|/g, "/"), c.area, c.ages, pos as Pos,
        ruleLine(c.need), order, more.length > 1 ? (more[1] as string | null) : null, more.length > 2 ? ((more[2] as string) || "") : "",
        (more.length > 3 ? (more[3] as Pos | null) : null) || (hole ? [...(pos as Pos)] : null), hole,
        more.length > 4 ? (more[4] as string) : more.length > 1 ? (more[1] as string | null) : null]);
      more = [];
    }
  }
  const lower = (s: string): string => s.toLowerCase();
  rows.sort((a, b) => cmpStr(lower(a[0]), lower(b[0])) || a[6] - b[6] || cmpStr(a[1], b[1]) || cmpPos(a[4], b[4]));
  if (ties) {
    const tk = (r: Row): string => JSON.stringify([lower(r[0]), r[6], r[1], r[4]]);
    const tied = new Map<string, number>();
    for (const r of rows) tied.set(tk(r), (tied.get(tk(r)) ?? 0) + 1);
    for (const r of rows) if (tied.get(tk(r))! > 1) ties.add(r[7]);
  }
  const same = new Map<string, number>(), count = new Map<string, number>();
  const k2 = (r: Row): string => r[0] + "\u0000" + r[1];
  for (const r of rows) if (r[1] !== "Chest" && r[1] !== "Gold Skulltula") same.set(k2(r), (same.get(k2(r)) ?? 0) + 1);
  for (const r of rows) {
    if ((same.get(k2(r)) ?? 0) > 1 && r[6] < 2) {
      const k = k2(r);
      count.set(k, (count.get(k) ?? 0) + 1);
      r[1] = cut(r[1], NAME - 4) + " #" + count.get(k);
    }
    r[1] = cut(r[1], NAME);
  }
  return rows;
}

/** check_line(row) (10746) */
export function checkLine(row: Row): string {
  const [name, kind, area, ages, pos, need, , key, given, stand, hole] = row;
  return `${name}|${kind}|${area}|${ages}|${f1(pos[0])} ${f1(pos[1])} ${f1(pos[2])}|${need}` +
    (key === null && !given && !stand ? "" : key === null ? "|-" : "|" + key) +
    (given ? "|" + given : stand ? "|-" : "") + (stand ? `|${f1(stand[0])} ${f1(stand[1])} ${f1(stand[2])}` : "") +
    (hole ? `|${f1(hole[0])} ${f1(hole[1])} ${f1(hole[2])}` : "");
}

/** check_lines(...) (10761): the file's lines */
export function checkLines(C: Consts, chests: CheckIn[], skulls: CheckIn[], gifts: CheckIn[], holes: Map<string, Array<[Pos, Pos]>>): string[] {
  const rows = checkRows(C, chests, skulls, gifts, holes);
  const long = rows.find((r) => r[5].length > C.num("CHECK_NEED"));
  if (long) throw new Error(`a rule of ${long[1]} is ${long[5].length} letters long, more than the ${C.num("CHECK_NEED")} the tracker reads`);
  return ["# The checks of this seed, one by one, for the Tracker tab: <area>|<kind>|<folder>|<ages>|<x> <y> <z>|<the rules ask for>[|<the actor's hash>[|<the item it gives>[|<where Link is put>[|<its grotto's hole>]]]]",
    ...rows.slice(0, C.num("CHECK_ROWS")).map(checkLine)];
}

/** gift_keys(gifts, chests) (10577): a gift's mark kept by a chest's hash ^ GIFT_KEY */
export function giftKeys(C: Consts, gifts: string[], chests: string[]): Map<string, string> {
  const g = [...gifts].sort(cmpStr), c = [...chests].sort(cmpStr);
  if (g.length > c.length) throw new Error(`${g.length} gifts and ${c.length} chests to keep their marks by`);
  return new Map(g.map((h, i) => [h, hashXor(c[i], C.num("GIFT_KEY"))]));
}

/** what main reads for the files (its locals before finish_seed) */
export interface SeedFacts {
  seed: number | bigint; which: number; keysMode: number; placement: number; logic: boolean;
  settings: { skulltulas: number; heart_pieces: boolean | number; triforce: number; triforce_need: number; start: string[] | null;
    progressive: boolean | number; event_chests: boolean | number; songs: number; no_logic: boolean | number };
  spheres: string[][] | null;
  spots: PyMap<Spot>; gives: PyMap<string>;               // after the after-place step (afterPlace)
  gifts: PyMap<[string, string, string]>;                  // a gift's hash -> [key, area, name], in main's order
  maps: PyMap<string[]>;                                   // a check's hash -> the map files that have it
  userAges: PyMap<Array<string | null>>;                   // a check's lines of the check rules' file: each one's ages
  about: PyMap<About>; exits: Map<string, Exit[]>; subAreas: Map<string, Part[]>;
  magicChest: string | null; triforceWas: PyMap<string>; wasThere: PyMap<string>;
  skulls: PyMap<[string, Pos, boolean]>; able: string[]; drops: PyMap<string>;
  pots: PyMap<[string, Pos]>; pieces: PyMap<[string, Pos]>; bosses: PyMap<string>; suns: Set<string>; rutos: Set<string>;
  skullDrops: PyMap<string>; heartDrops: PyMap<string>; potDrops: PyMap<string>; owners: PyMap<string>;
  shelves: PyMap<[string, Pos, string]>;                   // a shelf's hash -> [its shop's first area, place, ages]
  holeMarks: Map<string, Array<[string, Pos]>>;
  bossPlaces?: Map<string, { pos: Pos; maps: Set<string> }>;   // Dungeon rewards shuffled: where each boss's Heart Container stands
  shelfFlag: PyMap<string> | null; newGameFlag: string | null; ringCounts: PyMap<number>;
  behind: PyMap<string>; fights: PyMap<string>;
  bridge?: Bridge;                                         // Ganon's bridge: checkAfter
  hints: Array<[string, string]>;                          // the stones' (label, line): chooseHints and hintText
  stones: Array<[string, string, Pos]>;                    // (a stone's name, its folder, its place): stone_places
  skullTierList: string[]; needs: PyMap<Rule | null>;
  tneeds: PyMap<Rule | null>;                              // trackerRules' tneeds
  rows: Record<"skull" | "pot" | "piece", PyMap<Rule | null>>;   // trackerRules' rules for those kinds, by hash
  /** a check that cannot be had in this seed (made.place.noWayHas): no line in checks.txt, as it has no Tracker row */
  noWay?: (h: string) => boolean;
  soil: Set<string>;
  atlas: Record<string, { id?: string; name: string; way: string; night?: unknown }>;
  wayFacts?: WayFacts;                                     // the settings its ways are held to; none: the texts as they are
}

/** The page's gift ids are shared by the tracker, dungeon owners and the mod's completion markers. */
export function pageGiftIds(C: Consts, s: SeedFacts): Map<string, string> {
  const places = C.map("GIFT_PLACES");
  return giftKeys(C, [...s.gifts].filter(([h, [key]]) => s.gives.has(h) && places.has(key)).map(([h]) => h), [...s.spots.keys()]);
}

/** the checks list main gives check_lines (16975-16992) */
export function checksText(C: Consts, s: SeedFacts): string {
  const CHEST_AGES = C.map<string>("CHEST_AGES"), CHEST_GO = C.map<Pos>("CHEST_GO"), SKULL_GO = C.map<Pos>("SKULL_GO");
  const AGES_FIXED = C.map<string>("AGES_FIXED"), AGE_NEVER = C.fs("AGE_NEVER"), GIFT_PLACES = C.map("GIFT_PLACES");
  const GIFT_STAND = C.map<Pos>("GIFT_STAND"), HEARTS = C.map<[string, string]>("BOSS_HEARTS");
  const userAges = (ages: string, h: string): string => {
    for (const a of s.userAges.get(h) ?? []) ages = a || ages;
    return ages;
  };
  const named = (kind: string, h: string, area: string, pos: Pos | string, item = ""): string =>
    checkName(C, kind, item, s.about.get(h) ?? {}, pos, s.exits.get(area) ?? [], s.subAreas.get(area) ?? []);
  const giftKey = pageGiftIds(C, s);
  // (a check that cannot be had in this seed is left off the Tracker: the owner, 2026-12-23. The spoiler keeps it.)
  const off = (h: string): boolean => s.noWay !== undefined && s.noWay(h);
  const chests: CheckIn[] = [];
  for (const [h, item] of s.gives) {
    if (s.gifts.has(h) || AGE_NEVER.has(h) || off(h)) continue;
    const sp = s.spots.get(h)!, pos = sp[5] as Pos;
    const about = s.about.get(h) ?? {};
    const stand = CHEST_GO.get(h) ?? (pos.length === 3 && about.turned !== undefined ? chestFront(C, pos, about.turned) : null);
    chests.push({ area: sp[0], pos, ages: userAges(CHEST_AGES.get(h) || checkAges(s.maps.get(h)!), h), need: s.tneeds.get(h)!,
      more: [named("Chest", h, sp[0], pos, h === s.magicChest ? C.str("MAGIC_JUNK") : s.wasThere.get(h) ?? s.triforceWas.get(h) ?? sp[1]), h, item, stand] });
  }
  const took = s.settings.skulltulas ? s.able : [];
  const skulls: CheckIn[] = took.filter((h) => !off(h)).map((h) => {
    const [area, pos] = s.skulls.get(h)!;
    return { area, pos, ages: userAges(AGES_FIXED.get(h) ?? ONE_AGE.get(h) ?? checkAges(s.maps.get(h)!), h), need: s.rows.skull.get(h)!,
      more: [named("Gold Skulltula", h, area, pos), h, s.skullDrops.get(h) || s.drops.get(h) || C.str("TOKEN"), SKULL_GO.get(h) ?? null] };
  });
  for (const [h, [area, pos]] of s.pots) {
    if (off(h)) continue;
    skulls.push({ area, pos, ages: userAges(ONE_AGE.get(h) ?? checkAges(s.maps.get(h)!), h), need: s.rows.pot.get(h)!,
      more: ["Pot", h, s.potDrops.get(h) ?? C.str("POT_OWN")] });
  }
  const pieceOwn = (h: string): string =>
    s.bosses.has(h) ? C.str("CONTAINER") : s.suns.has(h) ? C.str("SUN_ITEM") : s.rutos.has(h) ? C.str("RUTO") : C.str("HEART");
  for (const [h, [area, pos]] of s.pieces) {
    if (off(h)) continue;
    const name = s.bosses.has(h) ? "Heart Container, " + HEARTS.get(s.bosses.get(h)!)![1] : s.suns.has(h) ? C.str("SUN_NAME")
      : s.rutos.has(h) ? C.str("RUTO_NAME") : named("Piece of Heart", h, area, pos);
    skulls.push({ area, pos, ages: userAges(checkAges(s.maps.get(h)!), h), need: s.rows.piece.get(h)!,
      more: [name, h, s.heartDrops.get(h) ?? pieceOwn(h)] });
  }
  const gifts: CheckIn[] = [];
  for (const [h, [key, area, name]] of s.gifts) {
    if (!s.gives.has(h) || !GIFT_PLACES.has(key)) continue;
    const [ages, pos] = giftPlace(C, key);
    gifts.push({ area, pos, ages, need: s.tneeds.get(h)!, more: [name, giftKey.get(h)!, s.gives.get(h)!, GIFT_STAND.get(key) ?? null, h] });
  }
  for (const [h, [area, pos, ages]] of s.shelves) {
    if (!s.gives.has(h)) continue;
    gifts.push({ area, pos, ages, need: s.needs.get(h)!, more: [s.gifts.get(h)![2], null, s.gives.get(h)!, null, h] });
  }
  const holes = new Map<string, Array<[Pos, Pos]>>();
  for (const [folder, marks] of s.holeMarks) holes.set(folder, grottos(C, marks));
  return checkLines(C, chests, skulls, gifts, holes).join("\n") + "\n";
}

/** boss_rewards.txt, ours alone (the owner, 2026-12-26): with Dungeon rewards shuffled a row for each of the eight endings,
 *  written as checks.txt's, in the boss's own dungeon where his Heart Container stands; then "after|<id>|<temples>" for one
 *  that waits for the story, as check_after.txt has the others. Not in checks.txt, which every other reader takes for the
 *  game's places and gifts. Null (no file) in any other seed. `checks`: checks.txt. */
export function bossRewardsText(C: Consts, s: SeedFacts, checks: string, start: string[], behind: Map<string, string>): string | null {
  if (!s.bossPlaces) return null;
  const rows: CheckIn[] = [];
  for (const [folder, [key]] of C.map<[string, string]>("BOSS_HEARTS")) {
    const h = giftHash(key), at = s.bossPlaces.get(folder), need = s.tneeds.get(h);
    if (!at || !need || !s.gives.has(h) || !s.gifts.has(h) || s.noWay?.(h)) continue;
    rows.push({ area: folder, pos: at.pos, ages: checkAges(at.maps), need, more: [s.gifts.get(h)![2], h, s.gives.get(h)!, null, h] });
  }
  if (!rows.length) return null;
  const lines = checkRows(C, [], [], rows, new Map()).map(checkLine), mine = new Set(rows.map((r) => r.more[1]));
  const after = checkAfter(C, [...checks.split("\n"), ...lines], start, behind, s.bridge).filter(([h]) => mine.has(h));
  return [...lines, ...after.map(([h, temples]) => `after|${h}|${temples.join(",")}`)].join("\n") + "\n";
}

// ---- check_after.txt, check_ways.txt ----

/** Ganon's bridge of the seed's settings (pipeline/src/front.ts): 0 the game's own, 1 open, 2 after `medallions` */
export interface Bridge { mode: number; medallions: number }

/** check_after(lines, start, behind) (9691): [(hash, temples)]. With `bridge` the checks inside Ganon's Castle wait for
 *  it too (bug 653; the maker's rules ask no more than the Boss Keys of it, bug 953): the game's own comes behind Zelda's Light
 *  Arrows, so it waits for what they wait for; one by medallions is said "M<n>", which the page asks as an item
 *  (mod/src/checks.ts); an open one is no wait. */
export function checkAfter(C: Consts, lines: string[], start: string[], behind: Map<string, string>, bridge?: Bridge): Array<[string, string[]]> {
  const STORY = C.map<string[]>("STORY_GIFTS"), TEMPLES = C.list<string>("STORY_TEMPLES"), NAME = C.num("CHECK_NAME");
  const names = new Map<string, string[]>();
  for (const g of [...C.list<Record<string, string>>("SONGS"), ...C.list<Record<string, string>>("GIFTS")]) {
    if (STORY.has(g.key)) names.set(cut(cap(g.name).replace(/\|/g, "/"), NAME), STORY.get(g.key)!);
  }
  const rows = lines.filter((l) => !l.startsWith("#") && l.split("|").length >= 6).map((l) => l.split("|"));
  const hashes = new Map<string, string[]>();
  for (const h of [...C.list<string>("AFTER_WATER"), C.str("SUN_ARROWS")]) hashes.set(h, C.list<string>("STORY_HASH_TEMPLES"));
  for (const [h, temples] of LATER_MAP) hashes.set(h, [...temples]);
  const waits = new Map<number, Set<string>>();
  rows.forEach((r, i) => {
    const hash = r.length > 6 ? r[6] : "-";
    const wait = new Set([...(names.get(r[1]) ?? []), ...(hashes.get(hash) ?? [])]);
    if (wait.size) waits.set(i, wait);
  });
  const NOCTURNE = C.str("NOCTURNE");
  if (!start.includes(NOCTURNE) && !rows.some((r) => r.length > 7 && r[7] === NOCTURNE)) {
    const shut = behind.get("ShadowTemple") ?? "ShadowTemple";
    rows.forEach((r, i) => {
      if (r[2] === shut) {
        const w = waits.get(i) ?? new Set<string>();
        for (const t of STORY.get("song_nocturne")!) w.add(t);
        waits.set(i, w);
      }
    });
  }
  const medals = bridge?.mode === 2 ? [`M${bridge.medallions}`] : [];
  if (bridge && bridge.mode !== 1) {
    rows.forEach((r, i) => {
      if (r[2] === "InsideGanonCastle") waits.set(i, new Set([...(waits.get(i) ?? []), ...(medals.length ? medals : STORY.get("light_arrows")!)]));
    });
  }
  return [...waits.keys()].sort((a, b) => a - b).filter((i) => rows[i].length > 6 && rows[i][6] !== "-")
    .map((i) => [rows[i][6], [...TEMPLES, ...medals].filter((t) => waits.get(i)!.has(t))]);
}

export const checkAfterText = (after: Array<[string, string[]]>): string => after.map(([h, t]) => `${h}|${t.join(",")}\n`).join("");

/** check_ways(checks) (9640): directions for the checks Ocarina Atlas describes */
export function checkWaysText(checksText_: string, ways: SeedFacts["atlas"], facts?: WayFacts): string {
  const out: string[] = [], seen = new Set<string>();
  for (const line of checksText_.split("\n").filter((l, i, all) => i < all.length - 1 || l !== "")) {
    const parts = line.split("|");
    if (line.startsWith("#") || parts.length < 7 || seen.has(parts[6])) continue;
    const theirs = parts[6] in ways ? ways[parts[6]] : undefined, w0 = facts ? wayOf(parts[6], theirs) : theirs;
    if (!w0) continue;
    seen.add(parts[6]);
    const w = facts ? wayFor(w0, facts) : w0;   // (as this seed's settings have it: ways.ts)
    if (!w) continue;
    let words = `${w.name.replace(/\.+$/, "")}. ${w.way}`;
    if (w.night && !facts?.day && !w.way.toLowerCase().includes("night")) words += " It comes out at night only.";
    out.push(`${parts[6]}|${words.replace(/\|/g, "/").replace(/\r/g, " ").replace(/\n/g, " ")}\n`);
  }
  return out.join("");
}

// ---- the other small files ----

const cmpPair = (a: readonly unknown[], b: readonly unknown[]): number => cmpStr(a[0] as string, b[0] as string) || cmpStr(a[1] as string, b[1] as string);

/** rando_hints.txt (16904) */
export function hintsFileText(hints: Array<[string, string]>, stones: Array<[string, string, Pos]>): string {
  const st = [...stones].sort((a, b) => cmpPair(a, b) || cmpPos(a[2], b[2]));
  let out = "# <the stone's name>|<its map folder>|<x y z>|<what it says>: the Tracker's Gossip Stones row lists the ones heard\n";
  for (const [label, words] of [...hints].sort(cmpPair)) {
    for (const [name, folder, pos] of st) if (name === label) out += `${label}|${folder}|${f1(pos[0])} ${f1(pos[1])} ${f1(pos[2])}|${words}\n`;
  }
  return out;
}

/** tracker_lines(chests, skulls, gifts, hearts) (9596) and main's counts (16914) */
export function trackerText(C: Consts, s: SeedFacts): string {
  const AREA = C.map<string>("AREA_NAMES"), ROWS = C.num("TRACKER_ROWS");
  const counter = (xs: string[]): Map<string, number> => {
    const m = new Map<string, number>();
    for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
    return m;
  };
  // (a check that cannot be had in this seed is not counted, as it has no row in checks.txt)
  const on = (h: string): boolean => !(s.noWay !== undefined && s.noWay(h));
  const chests = counter([...s.gives.keys()].filter((h) => !s.gifts.has(h) && on(h)).map((h) => s.spots.get(h)![0]));
  const skulls = counter((s.settings.skulltulas ? s.able : []).filter(on).map((h) => s.skulls.get(h)![0]));
  const gifts = counter([...s.gifts.values()].map((g) => g[1]));
  const hearts = counter([...[...s.pieces].filter(([h]) => on(h)).map(([, p]) => p[0]), ...[...s.pots].filter(([h]) => on(h)).map(([, p]) => p[0])]);
  const what = (c: number, k: number, g: number, h = 0): string => {
    const parts = [...(c ? [`${c} chest${c === 1 ? "" : "s"}`] : []), ...(k ? [`${k} Gold Skulltula${k === 1 ? "" : "s"}`] : []),
      ...(h ? [`${h} heart${h === 1 ? "" : "s"}`] : []), ...(g ? [`${g} gift${g === 1 ? "" : "s"}`] : [])];
    return parts.join(", ") || "nothing";
  };
  const g0 = (m: Map<string, number>, a: string): number => m.get(a) ?? 0;
  const sum = (m: Map<string, number>): number => [...m.values()].reduce((x, y) => x + y, 0);
  // (Python sorts a set by the area's name: two folders of one name would come in its set's order; none here)
  const areas = [...new Set([...chests.keys(), ...skulls.keys(), ...gifts.keys(), ...hearts.keys()])]
    .sort((a, b) => cmpStr((AREA.get(a) ?? a).toLowerCase(), (AREA.get(b) ?? b).toLowerCase()) || cmpStr(a, b))
    .filter((a) => g0(chests, a) || g0(skulls, a) || g0(gifts, a) || g0(hearts, a));
  let rows: Array<[string, string]> = [["The whole game", what(sum(chests), sum(skulls), sum(gifts), sum(hearts))],
    ...areas.map((a): [string, string] => [AREA.get(a) ?? a, what(g0(chests, a), g0(skulls, a), g0(gifts, a), g0(hearts, a))])];
  if (rows.length > ROWS) rows = [...rows.slice(0, ROWS - 1), [`And ${rows.length - ROWS + 1} more areas`, "see the spoiler"]];
  return ["# The checks of this seed in each area, for the menu's Tracker tab: <name>|<what>",
    ...rows.map(([n, v]) => `${cut(n.replace(/\|/g, "/"), 47)}|${cut(v, 71)}`)].join("\n") + "\n";
}

/** dungeon_items.txt (16922) */
export function dungeonItemsText(C: Consts, s: SeedFacts): string {
  const giftKey = pageGiftIds(C, s);
  return [...s.owners.keys()].sort(cmpStr).map((h) =>
    `${giftKey.get(h) ?? h}|${s.owners.get(h)}|${s.gives.get(h) || s.skullDrops.get(h) || s.potDrops.get(h) || s.heartDrops.get(h) || "None"}\n`).join("");
}

/** dungeon_shelves.txt (16927), or null: not written */
export function dungeonShelvesText(C: Consts, s: SeedFacts): string | null {
  const ITEMS = new Set(C.list<string>("DUNGEON_ITEMS"));
  const rows = [...s.owners.keys()].sort(cmpStr).filter((h) => s.shelfFlag?.has(h) && ITEMS.has(s.gives.get(h)!))
    .map((h) => `${hex8(murmur3(s.shelfFlag!.get(h)!))}|${s.owners.get(h)}|${s.gives.get(h)}\n`);
  return rows.length ? rows.join("") : null;
}

const AREA_OR = (C: Consts, a: string): string => C.map<string>("AREA_NAMES").get(a) ?? a;

/** boss_doors.txt (16933), or null: no boss moved */
export function bossesText(C: Consts, s: SeedFacts): string | null {
  if (![...s.fights].some(([room, boss]) => room !== boss)) return null;
  return [...s.fights].map(([room, boss]) => `${room}|${boss}|${AREA_OR(C, room)}|${AREA_OR(C, boss)}\n`).join("");
}

/** entrances.txt (16941), or null: no door moved */
export function entrancesText(C: Consts, s: SeedFacts): string | null {
  if (![...s.behind].some(([door, d]) => door !== d)) return null;
  return [...s.behind].map(([door, d]) => `${door}|${d}|${AREA_OR(C, door)}|${AREA_OR(C, d)}\n`).join("");
}

/** keyrings.txt (16949), or null */
export function keyringsText(s: SeedFacts): string | null {
  if (!s.ringCounts.size) return null;
  return [...s.ringCounts].sort((a, b) => cmpStr(a[0], b[0])).map(([d, n]) => `${d}|${n}\n`).join("");
}

/** start_lines(codes) (9524) */
export function startLines(C: Consts, codes: string[]): string[] {
  const START = C.map<[string, string[], [string, number] | null]>("START_ITEMS");
  const out: string[] = [];
  for (const c of codes) {
    const [, names, ammo] = START.get(c)!;
    names.forEach((name, k) => out.push(name + (ammo && k === 0 ? ` ${ammo[0]} ${ammo[1]}` : "")));
  }
  return out;
}
export const startText = (C: Consts, codes: string[]): string =>
  "# the starting items, given to a save that does not hold them: <name> [<its ammo> <count>]\n" + startLines(C, codes).map((l) => l + "\n").join("");

/** skull_tiers(drops) (2591) */
export function skullTiers(C: Consts, drops: Iterable<string>): string[] {
  const NOT = C.list<string>("SKULL_TIERS_NOT"), FAMS = C.list<string[]>("SHELF_FAMILIES");
  const out = new Set<string>();
  for (const item of drops) for (const fam of FAMS) if (fam.includes(item) && !NOT.includes(fam[0])) for (const t of fam) out.add(t);
  return [...out].sort(cmpStr);
}
export const skullTiersText = (tiers: string[]): string =>
  "# the family tiers made pick-ups beside a Gold Skulltula's drop: its drop is shown as the family's next when it is one\n" + tiers.map((t) => t + "\n").join("");

/** shelf_flags.txt (17000), or null */
export function shelfFlagsText(C: Consts, s: SeedFacts): string | null {
  if (!s.shelfFlag || !s.shelfFlag.size) return null;
  return [...s.shelfFlag].map(([h, name]) =>
    `${cut(cap(s.gifts.get(h)![2]).replace(/\|/g, "/"), C.num("CHECK_NAME"))}|${hex8(murmur3(name))}|${name}\n`).join("");
}
export const newGameFlagText = (s: SeedFacts): string | null => (s.newGameFlag ? `${hex8(murmur3(s.newGameFlag))}|${s.newGameFlag}\n` : null);
export const triforceText = (s: SeedFacts): string | null => (s.settings.triforce ? `${s.settings.triforce_need} ${s.settings.triforce}\n` : null);
export const dungeonWordsText = (): string =>
  "# each dungeon's small key, boss key, map and compass have words of their own: <item>_<dungeon> (DUNGEON_WORDS)\n";

// ---- rando_stamp.txt ----

/** the stamp of a new seed at placement 64: streams/stamp.ts's stampOf with what main does to `rest` before the stamp is
 *  made (13861-13871): Major items always on (major_always_words: "major 1", the logic on unless No logic) and
 *  FIXED_SETTINGS_FROM (fixed_settings_words: Chests Overworld made All, no " gerudo card 1"). a: the settings as
 *  main's `rest` read them (line 13809) */
export function seedStamp(C: Consts, a: StampArgs, seed: number | bigint, which: number, keysMode: number, logicNow: boolean | number,
                          placement = NEW_PLACEMENT): string {
  const b: StampArgs = { ...a };
  let w = which, now = logicNow;
  if (!b.event_chests) {
    b.event_chests = true;
    now = !b.no_logic;
  }
  if ((w === 1 || b.gerudo_card)) {
    w = w === 1 ? 3 : w;
    b.gerudo_card = false;
  }
  return stampOf(b, seed, w, keysMode, now, placement);
}

// ---- spoiler.txt ----

/** spoiler.txt's text (16694-16735, 16877, 16910): Python's "\n" text (withCRLF for Windows' bytes). sphereLines: the
 *  spheres' lines (spoiler.ts), or null with the logic off. Python adds the doors' and bosses' lines to its list only
 *  after this text is made, so spoiler.txt has neither (they are in entrances.txt and boss_doors.txt). */
export function spoilerText(C: Consts, s: SeedFacts, sphereLines: string[] | null): string {
  const lines: string[] = [];
  if (s.logic && sphereLines) lines.push(...sphereLines);
  else if (!s.logic) {
    const why = s.settings.no_logic ? C.str("LOGIC_OFF_NONE") : !s.settings.event_chests && !s.settings.songs ? C.str("LOGIC_OFF_WORDS") : null;
    if (why) lines.push("", why);
  }
  const PLAIN = C.list<string>("PLAIN_EVENTS");
  const byPlace = <T extends readonly unknown[]>(m: PyMap<T>, area: (v: T) => string, pos: (v: T) => unknown): string[] =>
    [...m.keys()].sort((a, b) => cmpStr(area(m.get(a)!), area(m.get(b)!)) || cmpStr(posRepr(pos(m.get(a)!)), posRepr(pos(m.get(b)!))) || cmpStr(a, b));
  let areaNow: string | null = null;
  const gv = new PyMap<Spot>([...s.gives.keys()].map((h) => [h, s.spots.get(h)!]));
  for (const h of byPlace(gv, (v) => v[0], (v) => v[5])) {
    const [area, old, , , gyaml, pos, event] = s.spots.get(h)!;
    if (area !== areaNow) {
      lines.push("", area);
      areaNow = area;
    }
    const now = s.gives.get(h)!;
    lines.push(`  ${padRight(gyaml, 22)} ${padRight(posRepr(pos), 26)} ${padRight(old, 26)} -> ${now !== old ? now : "(the same)"}` +
      (event && !PLAIN.includes(event) ? `   [event: ${event}]` : ""));
  }
  if (s.settings.skulltulas) {
    lines.push("", "Gold Skulltulas (area, position -> what it drops)");
    for (const h of byPlace(s.skulls, (v) => v[0], (v) => v[1])) {
      const [area, pos, can] = s.skulls.get(h)!;
      lines.push(`  ${padRight(area, 22)} ${padRight(posRepr(pos), 26)} -> ${s.skullDrops.get(h) || (s.drops.has(h) ? s.drops.get(h) : can ? "(its token)" : "(its token: cannot be given a drop)")}`);
    }
  }
  if (s.settings.heart_pieces) {
    lines.push("", "Pieces of Heart lying in the world and the bosses' Heart Containers (area, position -> what it gives)");
    for (const h of byPlace(s.pieces, (v) => v[0], (v) => v[1])) {
      const [area, pos] = s.pieces.get(h)!;
      lines.push(`  ${padRight(area, 22)} ${padRight(posRepr(pos), 26)} -> ${s.heartDrops.get(h) ?? (s.bosses.has(h) ? "(its container)" : s.suns.has(h) ? "(its Fire Arrows)" : s.rutos.has(h) ? "(its letter)" : "(its piece)")}`);
    }
  }
  if (s.pots.size) {
    lines.push("", "Pots (area, position -> what it drops)");
    for (const h of byPlace(s.pots, (v) => v[0], (v) => v[1])) {
      const [area, pos] = s.pots.get(h)!;
      lines.push(`  ${padRight(area, 22)} ${padRight(posRepr(pos), 26)} -> ${s.potDrops.get(h) ?? C.str("POT_OWN")}`);
    }
  }
  if (s.suns.size && !s.settings.heart_pieces) {
    const h = [...s.suns][0];
    lines.push("", `Lake Hylia's Fire Arrows -> ${s.heartDrops.get(h) ?? "(its Fire Arrows)"}`);
  }
  if (s.rutos.size && !s.settings.heart_pieces) {
    const h = [...s.rutos][0];
    lines.push("", `Ruto's Letter's place at the lake's bottom -> ${s.heartDrops.get(h) ?? "(its letter)"}`);
  }
  if (s.hints.length) {
    lines.push("", "the Gossip Stones' hints (the stone's name -> what it says)",
      ...[...s.hints].sort(cmpPair).map(([l, w]) => `  ${padRight(l, 34)} ${w}`));
  }
  return `seed ${s.seed}, chests setting ${s.which}, dungeon keys setting ${s.keysMode}\n` +
    "(area: chest type, position, what it held -> what it holds now)\n" + lines.join("\n") + "\n";
}

/** every small text file main writes for the seed, by name (null: not written, a file of an earlier seed removed) */
export function seedTextFiles(C: Consts, s: SeedFacts, sphereLines: string[] | null, stamp: string, crlf = false): Record<string, string | null> {
  const nl = (t: string): string => (crlf ? withCRLF(t) : t);   // (Python's spoiler and stamp: the platform's line ends)
  const checks = checksText(C, s);
  const startNames = startLines(C, s.settings.start ?? []).map((l) => l.split(/\s+/)[0]);
  const entrances = entrancesText(C, s);
  const behind = new Map<string, string>(entrances ? [...s.behind] : []);
  const rewards = bossRewardsText(C, s, checks, startNames, behind);
  return {
    "checks.txt": checks,
    ...(rewards ? { "boss_rewards.txt": rewards } : {}),
    "check_after.txt": checkAfterText(checkAfter(C, checks.split("\n").filter((l, i, all) => i < all.length - 1 || l !== ""), startNames, behind, s.bridge)),
    "check_ways.txt": checkWaysText(checks, s.atlas, s.wayFacts),
    "rando_hints.txt": hintsFileText(s.hints, s.stones),
    "dungeon_items.txt": dungeonItemsText(C, s),
    "dungeon_shelves.txt": dungeonShelvesText(C, s),
    "tracker.txt": trackerText(C, s),
    "boss_doors.txt": bossesText(C, s),
    "entrances.txt": entrances,
    "keyrings.txt": keyringsText(s),
    "start_items.txt": startText(C, s.settings.start ?? []),
    "skull_tiers.txt": skullTiersText(s.skullTierList),
    "shelf_flags.txt": shelfFlagsText(C, s),
    "new_game_flag.txt": newGameFlagText(s),
    "triforce.txt": triforceText(s),
    "dungeon_words.txt": dungeonWordsText(),
    "spoiler.txt": nl(spoilerText(C, s, sphereLines)),
    "rando_stamp.txt": nl(stamp),
  };
}
