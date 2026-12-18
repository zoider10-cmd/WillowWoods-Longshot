// Stage D at play: a shop shelf bought stays bought. Each shelf that sells a shuffled item waits for a "still for
// sale" flag of its own, true in a new game (rando_seed.py SHELF_FLAGS, the goods list's Release); the game shows the
// shelf while it is true and keeps nothing of a sale itself, so a shelf bought would be for sale again at the next
// visit. Python's game side put the flag out at the sale (host/hos_main.c oot_shelf_flags). Longshot tells of no sale
// (no items.granted for a shelf bought: the willow-woods mod's runs, 2026-12-07), so a sale is found by what it does,
// as the willow-woods mod's sales.ts finds it: in a shop, Link's rupees drop by a shelf's price, then he gains that
// shelf's item. The shelf so found has its flag put out, and the Checks page marks it by the flag. Shelves of one item
// and one price can belong to different dungeons. Remember the selection before the shop resets its cursor.

import { shelfFlag, type ShopPlan } from "./shops.ts";
import { flags, state, update } from "longshot/game";
import { save } from "longshot/storage";
import { granted, held } from "longshot/items";
import player from "longshot/player";
import log from "longshot/log";
import time from "longshot/time";
import type { Check } from "./checks.ts";
import { familyOf, level, tierAt } from "./families.ts";
import { itemWords, RUPEES } from "./checks.ts";
import { notify } from "longshot/ui";

export { RUPEES };
const HEART_CONTAINER = "Obj_Heart_Container";
const HEART_PIECE = "Obj_Heart_Piece";
const TOKEN = "Item_Token_Gold";
const HEART = 4;            // (PlayerStatus.MaxLife counts quarter hearts)
const SHOP_NEAR = 10;       // (how far from his shop's place Link stands at its counter)
const WAIT_MS = 60000;      // (the item's words wait for the player's press: a sale is given that long to show)
/** rando_seed.py SHELF_FAMILIES: a shelf's item of a family may give the family's next (families.ts, Progressive items:
 *  the shelf's sale is an event's give, which progressive.ts's rules give as the family's next). */
export { familyOf };

/** A shelf watched: the Checks page's check of it (its flag, item and price; its shop's folder and place). */
export type ShelfCheck = Check & { shelf: { flag: string; item: string; price: number } };

/** What Link has that a sale can change. */
export interface Have {
  rupees: number; maxRupees?: number | null; maxLife: number | null; skulltulas?: number | null; heartPieces?: number | null;
  items: Record<string, number | null>;
}

function inFolder(map: string | null, folder: string): boolean {
  return !!map && (map === folder || map.startsWith(folder + "_"));
}

/** The shelves of the shop Link stands in: the nearest shop's in his map, within SHOP_NEAR of him. */
export function shopAt<T extends ShelfCheck>(shelves: readonly T[], map: string | null, p: { x: number; y: number; z: number }): T[] {
  let best: T[] = [];
  let bestD = SHOP_NEAR;
  const byPlace = new Map<string, T[]>();
  for (const s of shelves) {
    if (s.at.length !== 3 || !inFolder(map, s.folder)) continue;
    const k = s.at.join(" ");
    const list = byPlace.get(k) ?? [];
    list.push(s);
    byPlace.set(k, list);
  }
  for (const list of byPlace.values()) {
    const [x, y, z] = list[0].at;
    const d = Math.hypot(x - p.x, y - p.y, z - p.z);
    if (d < bestD) { bestD = d; best = list; }
  }
  return best;
}

/** Whether Link's gain since `before` is what this item gives. `got`: the items granted since. */
export function gives(item: string, before: Have, after: Have, got: readonly string[]): boolean {
  const value = RUPEES[item];
  const gain = after.rupees - before.rupees;
  // (a full wallet keeps what fits)
  if (value !== undefined) return gain === value || (gain > 0 && gain < value && after.rupees === after.maxRupees);
  const increased = (a: number | null | undefined, b: number | null | undefined) => a != null && b != null && b > a;
  const more = (n: string) => increased(before.items[n], after.items[n]);
  const life = before.maxLife !== null && after.maxLife !== null ? after.maxLife - before.maxLife : 0;
  if (item === HEART_CONTAINER) return life === HEART;
  if (item === HEART_PIECE) return increased(before.heartPieces, after.heartPieces) || more(HEART_PIECE) || life === HEART;
  if (item === TOKEN && increased(before.skulltulas, after.skulltulas)) return true;
  if (got.includes(item)) return true;
  const f = familyOf(item);
  if (f >= 0 && got.some((g) => familyOf(g) === f)) return true;
  return more(item);
}

/** Prefer the observed gain. Break ties using the shelf selected at payment.
 * Some sales never emit a gain. At timeout accept a verified selection or a single possible shelf. */
export function saleOf<T extends ShelfCheck>(candidates: readonly T[], before: Have, after: Have, got: readonly string[], last: boolean, selected?: T): T | null {
  const items = [...new Set(candidates.map((c) => c.shelf.item))];
  const seen = items.filter((i) => gives(i, before, after, got));
  if (seen.length !== 1) {
    if (!last || seen.length > 1) return null;
    if (candidates.length === 1) return candidates[0];
    return selected && candidates.includes(selected) ? selected : null;
  }
  const matches = candidates.filter(c => c.shelf.item === seen[0]);
  if (matches.length === 1) return matches[0];
  return selected && matches.includes(selected) ? selected : null;
}

// Tracker shelf numbers use display order. The shop reports the goods index in the plan ID.
const goodsIndex = new Map<string, number>();
export function selectedShelf(candidates: readonly ShelfCheck[], indices: ReadonlyMap<string, number>,
                              index: unknown, price: unknown): ShelfCheck | undefined {
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0) return;
  const matches = candidates.filter(c => c.shelf.price === price && indices.get(c.shelf.flag) === index);
  return matches.length === 1 ? matches[0] : undefined;
}

function selectionAtPayment(candidates: readonly ShelfCheck[]) {
  let index: number | null = null, price: number | null = null;
  try {
    index = flags.get("Shop_SelectItemIndex");
    price = flags.get("Shop_SelectItemPrice");
  } catch (e) { saleLog.warn("sales: cursor unavailable " + String(e)); }
  const selected = selectedShelf(candidates, goodsIndex, index, price);
  saleLog.info(`sales: index=${index} price=${price} shelf=${selected?.id ?? "none"}`);
  const single = candidates.length === 1 ? candidates[0] : undefined;
  // A reliable, different cursor rules out a timeout guess. An actual gain still wins.
  const conflict = !!single && index != null && index >= 0 && Number.isInteger(index)
    && single.shelf.price === price && goodsIndex.has(single.shelf.flag) && !selected;
  // A mapped cursor outside the candidates is a kept purchase. Stop watching it immediately.
  const ordinary = index != null && Number.isInteger(index) && index >= 0 && index < 8
    && candidates.every(c => c.shelf.price === price && goodsIndex.has(c.shelf.flag)
      && goodsIndex.get(c.shelf.flag) !== index);
  return { selected, conflict, ordinary };
}

/** How many of an item Link has (a family's: the most of its tiers he has, counted as its level). */
function count(item: string): number | null {
  try {
    const f = familyOf(item);
    if (f >= 0) return level(f, (t) => held(t) ?? 0);
    return held(item);
  } catch { return null; }
}

function forSale(s: ShelfCheck): boolean {
  try { return !flags.has(s.shelf.flag) || flags.get(s.shelf.flag) !== 0; } catch { return true; }
}

let saleLog: Pick<typeof log, "info" | "warn"> = log;
let shelves: readonly ShelfCheck[] = [];
let inForce = false, started = false;
let lastRupees: number | null = null;
let pending: { candidates: ShelfCheck[]; selected: ShelfCheck | undefined; allowFallback: boolean; before: Have; got: string[]; since: number } | null = null;
/** the shelves found bought whose flag is not out yet (a flag is written only in play, and a sale is found while the
 *  shop still talks: each is written again at each frame until it reads 0) */
const marking = new Map<string, ShelfCheck>();

function haveNow(items: readonly string[]): Have {
  const out: Record<string, number | null> = {};
  for (const i of items) out[i] = count(i);
  if (items.includes(HEART_CONTAINER) || items.includes(HEART_PIECE)) out[HEART_PIECE] = count(HEART_PIECE);
  const p = player.state();
  return { rupees: p?.rupees ?? 0, maxRupees: p?.maxRupees ?? null, maxLife: p?.maxLife ?? null, skulltulas: p?.skulltulas ?? null,
           heartPieces: p?.heartPieces ?? null, items: out };
}

function mark(s: ShelfCheck, why: string): void {
  marking.set(s.id, s);
  saleLog.info(`sales: ${s.name} bought (${why}): no longer for sale`);
  for (const f of soldHooks) { try { f(s.id); } catch (e) { saleLog.warn(`sales: ${e}`); } }
}

/** Called with a shelf's check id (its spot hash) when its sale is seen (keyplay.ts: a dungeon item sold there counted
 *  for its own dungeon). */
export const soldHooks: ((id: string) => void)[] = [];

function writeMarks(): void {
  if (!marking.size) return;
  let inPlay = false;
  try { const st = state(); inPlay = st.mode === "play" && !st.loading; } catch { inPlay = false; }
  for (const [id, s] of marking) {
    try {
      if (!forSale(s)) { marking.delete(id); saleLog.info(`sales: ${s.shelf.flag} is out (${s.name})`); continue; }
      if (inPlay) flags.set(s.shelf.flag, 0);
    } catch (e) { marking.delete(id); saleLog.warn(`sales: ${s.name}: its flag ${s.shelf.flag} could not be put out: ${e}`); }
  }
}

/** The tier a shelf of a family gave (Progressive items: the sale's give is the family's next, progressive.ts), when it
 *  is not the shelf's own item: the get scene named the shelf's, so the tier given is named on screen. Null: none to say. */
export function tierSold(item: string, after: Have, got: readonly string[]): string | null {
  const f = familyOf(item);
  if (f < 0) return null;
  const came = [...got].reverse().find((g) => familyOf(g) === f);
  const lvl = after.items[item];
  const tier = came ?? (lvl ? tierAt(f, lvl - 1) : null);
  return tier && tier !== item ? tier : null;
}

function tellTier(s: ShelfCheck, after: Have, got: readonly string[]): void {
  const tier = tierSold(s.shelf.item, after, got);
  if (!tier) return;
  saleLog.info(`sales: ${s.name} gave ${tier} (its family's next), not ${s.shelf.item}`);
  try { notify(`Got: ${itemWords(tier)}`, { key: "way2-sale-tier", seconds: 6 }); } catch { /* (no HUD now) */ }
}

function settle(last: boolean): void {
  if (!pending) return;
  const after = haveNow(Object.keys(pending.before.items));
  // A kept shelf can match both the price and the item. Without a cursor
  // neither a later gain nor a timeout identifies a shuffled purchase.
  const s = pending.allowFallback
    ? saleOf(pending.candidates, pending.before, after, pending.got, last, pending.selected)
    : null;
  if (s) { mark(s, last ? "confirmed at timeout" : "its item came"); tellTier(s, after, pending.got); pending = null; return; }
  if (last) {
    saleLog.warn("sales: unresolved purchase, none marked: " + pending.candidates.map(c => c.id).join(", "));
    try {
      notify("Could not identify the purchased shelf. Check your reward before saving.", { key: "way2-sale-unknown", seconds: 12 });
    } catch { /* The log retains the candidate IDs even when no HUD is present. */ }
    pending = null;
  }
}

function resetSales(): void {
  pending = null;
  marking.clear();
  lastRupees = null;
}

function step(): void {
  if (!inForce || !shelves.length) return;
  const st = state();
  if (st.mode === "title") { resetSales(); return; }
  if (st.mode === "loading" || st.loading) { lastRupees = null; return; }   // (a save loaded: its rupees are no sale)
  if (marking.size) writeMarks();
  const p = player.state();
  if (!p) return;
  const rupees = p.rupees;
  if (rupees === null || rupees === undefined) return;
  if (pending) settle(time.now() - pending.since > WAIT_MS);
  const was = lastRupees;
  lastRupees = rupees;
  if (was === null || rupees >= was || !p.position) return;
  const paid = was - rupees;
  const shop = shopAt(shelves, st.map, p.position);
  if (!shop.some(s => s.shelf.price === paid)) return;
  if (pending) settle(true);
  // The previous sale may just have marked one of the equal-price shelves.
  const candidates = shop.filter(s => s.shelf.price === paid && forSale(s) && !marking.has(s.id));
  if (!candidates.length) return;
  const items = [...new Set(candidates.map((c) => c.shelf.item))];
  const { selected, conflict, ordinary } = selectionAtPayment(candidates);
  saleLog.info(`sales: ${paid} rupees paid in ${shop[0].name.split(":")[0]}: ${candidates.length} shelves at that price (${items.join(", ")})`);
  if (ordinary) {
    saleLog.info("sales: not a shuffled shelf");
    return;
  }
  // A kept slot can cost the same. Price alone is evidence only when all eight slots are shuffled.
  const allowFallback = !!selected || (!conflict && shop.length === 8);
  pending = { candidates, selected, allowFallback, before: haveNow(items), got: [], since: time.now() };
}

/** The seed's shelves (the Checks page's checks with a shelf and a price): watched while the seed's shops are in force. */
export function watchShelves(checks: readonly Check[], logger: typeof saleLog = log): void {
  saleLog = logger;
  shelves = checks.filter((c): c is ShelfCheck => !!c.shelf && !!c.shelf.flag && c.shelf.price !== undefined);
  start();
}

/** Whether the seed in force has its shops declared (the plan's sh): no sale is looked for otherwise. */
export function shopsInForce(plan: ShopPlan | undefined | null): void {
  goodsIndex.clear();
  for (const row of plan?.S ?? []) {
    const suffix = /_(\d+)$/.exec(row.id);
    if (suffix) goodsIndex.set(shelfFlag(row), Number(suffix[1]));
  }
  inForce = !!plan;
  start();
}

function start(): void {
  if (started || !inForce || !shelves.length) return;
  started = true;
  save.loaded.on(resetSales);
  update.on(step);
  granted.on((e) => { if (pending) pending.got.push(e.item); });
  saleLog.info(`sales: ${shelves.length} shop shelves watched`);
}
