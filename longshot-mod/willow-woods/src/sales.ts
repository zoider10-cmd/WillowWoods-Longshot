// Shop shelves bought stay bought (bugs 12 and 18, again on Longshot). Each shelf that sells a shuffled item waits for
// a "still for sale" flag of its own, true in a new game (tools/rando/rando_seed.py SHELF_FLAGS); the game shows the
// shelf while it is true, and keeps nothing of a sale itself, so a shelf bought was for sale again at the next visit.
// Willow Woods's game code put the flag out at the sale (host/hos_main.c oot_shelf_flags), knowing the sale from the
// game's own add. Longshot 4.0 tells of no sale (no items.granted for a shelf bought: seen 2026-12-07 with a Heart
// Container, a red rupee and a Gold Skulltula token in the Kokiri shop), and the shelf's actor stays as it was. So a
// sale is found by what it does: in a shop, Link's rupees drop by a shelf's price, then he gains that shelf's item (its
// rupees, a heart, one more of it). The shelf so found has its flag put out, and the Checks page marks it by the flag
// (checklist.tsx). Shelves of one item and one price in a shop are alike: the first still for sale is the one marked.

import { flags, state, update } from "longshot/game";
import { granted, held } from "longshot/items";
import { banner } from "./pieces.ts";
import player from "longshot/player";
import log from "longshot/log";
import { now } from "longshot/time";
import { inFolder } from "./goto.ts";
import { familyOf, level } from "./progressive.ts";

/** A shop's shelf on the Checks page: its shop's place (where Go there puts Link) and its flag. */
export interface ShelfCheck {
  id: string; name: string; folder: string; at?: [number, number, number];
  shelf: { flag: string; item: string; price?: number };
  // (placement 64: a shelf's dungeon item, told its dungeon, tools/seed_to_mod.py dungeon_shelves.txt)
  key?: { dungeon: string; boss: boolean };
  dungeonItem?: { dungeon: string; flag: string };
}

/** The item whose words say a shelf's dungeon item's dungeon ("<item>_<dungeon>", rando_seed.py DUNGEON_WORDS), or null. */
export function dungeonWords(s: ShelfCheck): string | null {
  const d = s.key?.dungeon ?? s.dungeonItem?.dungeon;
  return d ? `${s.shelf.item}_${d}` : null;
}

/** What a rupee of the seed is worth (as the game's own pick-ups give). */
export const RUPEES: Readonly<Record<string, number>> = {
  TBox_Rupee_Green: 1, TBox_Rupee_Blue: 5, TBox_Rupee_Red: 20, TBox_Rupee_Purple: 50, TBox_Rupee_Gold: 200,
};
const HEART_CONTAINER = "Obj_Heart_Container";
const HEART_PIECE = "Obj_Heart_Piece";
const TOKEN = "Item_Token_Gold";
const HEART = 4;            // (PlayerStatus.MaxLife counts quarter hearts: 12 is three hearts)
const SHOP_NEAR = 10;       // (how far from his shop's place Link stands at its counter: 2 there, 2026-12-07)
const WAIT_MS = 60000;      // (the item's words wait for the player's press: a sale is given that long to show)

/** What Link has that a sale can change: his rupees and his wallet's most, his most life (quarter hearts), his
 *  tokens and pieces of heart, and how many of each item it may give. */
export interface Have {
  rupees: number; maxRupees?: number | null; maxLife: number | null; skulltulas?: number | null; heartPieces?: number | null;
  items: Record<string, number | null>;
}

/** The shelves of the shop Link stands in: the nearest shop's in his map, within SHOP_NEAR of him. */
export function shopAt<T extends ShelfCheck>(shelves: readonly T[], map: string | null, p: { x: number; y: number; z: number }): T[] {
  let best: T[] = [];
  let bestD = SHOP_NEAR;
  const byPlace = new Map<string, T[]>();
  for (const s of shelves) {
    if (!s.at || !inFolder(map, s.folder)) continue;
    const k = s.at.join(" ");
    const list = byPlace.get(k) ?? [];
    list.push(s);
    byPlace.set(k, list);
  }
  for (const list of byPlace.values()) {
    const [x, y, z] = list[0].at!;
    const d = Math.hypot(x - p.x, y - p.y, z - p.z);
    if (d < bestD) { bestD = d; best = list; }
  }
  return best;
}

/** Whether Link's gain since `before` is what this item gives. `got`: the items granted since (any spelling). */
export function gives(item: string, before: Have, after: Have, got: readonly string[]): boolean {
  const value = RUPEES[item];
  const gain = after.rupees - before.rupees;
  // (a full wallet keeps what fits: a purple rupee bought at 170 of 200 is 30, the owner's wallet 2026-12-07)
  if (value !== undefined) return gain === value || (gain > 0 && gain < value && after.rupees === after.maxRupees);
  const changed = (a: number | null | undefined, b: number | null | undefined) => a !== null && a !== undefined && b !== null && b !== undefined && a !== b;
  const more = (n: string) => {
    const a = after.items[n], b = before.items[n];
    return a !== null && a !== undefined && b !== null && b !== undefined && a !== b;
  };
  const life = before.maxLife !== null && after.maxLife !== null ? after.maxLife - before.maxLife : 0;
  if (item === HEART_CONTAINER) return life === HEART;
  if (item === HEART_PIECE) return changed(after.heartPieces, before.heartPieces) || more(HEART_PIECE) || life === HEART;
  if (item === TOKEN && changed(after.skulltulas, before.skulltulas)) return true;
  if (got.includes(item)) return true;
  const f = familyOf(item);
  if (f >= 0 && got.some((g) => familyOf(g) === f)) return true;
  return more(item);
}

/** The shelf a sale was of: the candidates (still for sale, at the price paid) whose item Link gained, when that is
 *  one item; at the end of the wait (`last`), the candidates' one item when they hold only one. Null: not known yet,
 *  or never (a sale of two items alike is marked nowhere: a wrong mark would hide the shelf not bought). */
export function saleOf<T extends ShelfCheck>(candidates: readonly T[], before: Have, after: Have, got: readonly string[], last: boolean): T | null {
  const items = [...new Set(candidates.map((c) => c.shelf.item))];
  const seen = items.filter((i) => gives(i, before, after, got));
  const item = seen.length === 1 ? seen[0] : last && items.length === 1 ? items[0] : null;
  return item === null ? null : candidates.find((c) => c.shelf.item === item) ?? null;
}

/** The family items a count of an item reads: a family's level, so a shelf of Progressive items counts any tier. */
function count(item: string): number | null {
  try {
    const f = familyOf(item);
    if (f >= 0) return level(f, (n) => held(n) ?? 0);
    return held(item);
  } catch { return null; }
}

function forSale(s: ShelfCheck): boolean {
  try { return !flags.has(s.shelf.flag) || flags.get(s.shelf.flag) !== 0; } catch { return true; }
}

let shelves: readonly ShelfCheck[] = [];
let lastRupees: number | null = null;
let pending: { candidates: ShelfCheck[]; before: Have; got: string[]; since: number } | null = null;

function haveNow(items: readonly string[]): Have {
  const out: Record<string, number | null> = {};
  for (const i of items) out[i] = count(i);
  if (items.includes(HEART_CONTAINER) || items.includes(HEART_PIECE)) out[HEART_PIECE] = count(HEART_PIECE);
  const p = player.state();
  return { rupees: p?.rupees ?? 0, maxRupees: p?.maxRupees ?? null, maxLife: p?.maxLife ?? null, skulltulas: p?.skulltulas ?? null,
           heartPieces: p?.heartPieces ?? null, items: out };
}

// (the shelves found bought whose flag is not out yet: a flag is written only in play, and a sale is found while the
// shop still talks, which is not play: flags.set said false there and nothing was written, 2026-12-07. So each is
// written again at each frame until the flag reads 0)
const marking = new Map<string, ShelfCheck>();

function mark(s: ShelfCheck, why: string): void {
  marking.set(s.id, s);
  // (the shop's own words name no dungeon, "The Small Key": a banner says whose it is, as a piece's does)
  const words = dungeonWords(s);
  if (words) void banner(s.shelf.item, words).catch(() => { /* (no words: none said) */ });
  log.info(`sales: ${s.name} bought (${why}): no longer for sale`);
}

function writeMarks(): void {
  if (!marking.size) return;
  let inPlay = false;
  try { const st = state(); inPlay = st.mode === "play" && !st.loading; } catch { inPlay = false; }
  for (const [id, s] of marking) {
    try {
      if (!forSale(s)) { marking.delete(id); log.info(`sales: ${s.shelf.flag} is out (${s.name})`); continue; }
      // (written only in play: Longshot refuses it outside, and a write each frame while the shop talked filled the log, bug 270)
      if (inPlay) flags.set(s.shelf.flag, 0);   // (true: read back at a later frame)
    } catch (e) { marking.delete(id); log.warn(`sales: ${s.name}: its flag ${s.shelf.flag} could not be put out: ${e}`); }
  }
}

function settle(last: boolean): void {
  if (!pending) return;
  const after = haveNow(Object.keys(pending.before.items));
  const s = saleOf(pending.candidates, pending.before, after, pending.got, last);
  if (s) { mark(s, last ? "the only item it could be" : "its item came"); pending = null; return; }
  if (last) {
    log.info(`sales: a sale of ${pending.before.rupees} rupees' wait ended, the shelf not known: none marked`);
    pending = null;
  }
}

function step(): void {
  const st = state();
  if (st.mode === "title" || st.mode === "loading") { lastRupees = null; return; }   // (a save loaded: its rupees are no sale)
  // (not only in play: a shop's talk is no "play", and a sale's rupees were missed there, 2026-12-07)
  if (marking.size) writeMarks();
  const p = player.state();
  if (!p) return;
  const rupees = p.rupees;
  if (pending) {
    if (now() - pending.since > WAIT_MS) settle(true); else settle(false);
  }
  const was = lastRupees;
  lastRupees = rupees;
  if (was === null || rupees >= was || !p.position) return;
  const paid = was - rupees;
  const shop = shopAt(shelves, st.map, p.position);
  const candidates = shop.filter((s) => s.shelf.price === paid && forSale(s) && !marking.has(s.id));
  if (!candidates.length) return;
  if (pending) settle(true);   // (another sale: the last one's wait is over)
  const items = [...new Set(candidates.map((c) => c.shelf.item))];
  pending = { candidates, before: haveNow(items), got: [], since: now() };
  log.info(`sales: ${paid} rupees paid in ${shop[0].name.split(":")[0]}: ${candidates.length} shelves at that price (${items.join(", ")})`);
}

/** Starts watching the seed's shop shelves for sales. */
export function startSales(list: readonly ShelfCheck[]): void {
  shelves = list.filter((s) => s.shelf && s.shelf.flag && s.shelf.price !== undefined);
  if (!shelves.length) return;
  update.on(step);
  granted.on((e) => { if (pending) pending.got.push(e.item); });
  log.info(`sales: ${shelves.length} shop shelves watched`);
}
