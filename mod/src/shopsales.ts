// Stage D at play: a shop shelf bought stays bought. Each shelf that sells a shuffled item waits for a "still for
// sale" flag of its own, true in a new game (rando_seed.py SHELF_FLAGS, the goods list's Release); the game shows the
// shelf while it is true. Of a sale the game itself keeps a count in the save (soldcounts.ts), by which the shelf is sold
// out, but only until a new day comes: then a shelf bought would be for sale again. Python's game side put the flag
// out at the sale (host/hos_main.c oot_shelf_flags). Longshot tells of no sale (no items.granted for a shelf bought:
// the willow-woods mod's runs, 2026-12-07), so a sale is found by what it does, as the willow-woods mod's sales.ts
// finds it: in a shop, Link's rupees drop by a shelf's price, then he gains that shelf's item. The shelf so found
// has its flag put out, and the Checks page marks it by the flag. Shelves of one item and one price can belong to
// different dungeons. Remember the selection before the shop resets its cursor.
// The flag is the game's own "this ware was got" (IsGet.Shop_...), so the game raises it again when a Business Scrub, the
// carpet merchant or a scene gives the same ware (bug 800): the save keeps a record of the shelves bought, which tells
// their checks done whatever the flag does, and puts the flag out again.

import { shelfFlag, shelfNamed, type ShopPlan } from "./shops.ts";
import { MOD_ID } from "./fixed.ts";
import { modWord } from "./race.ts";
import { flags, state, update } from "longshot/game";
import { granted, held } from "longshot/items";
import player from "longshot/player";
import log from "longshot/log";
import time from "longshot/time";
import type { Check } from "./checks.ts";
import { bagRoom, bundleOf, noBagFor } from "./ammo.ts";
import { AMMO_PAID_KEY, ammoPaid, ammoSold, startAmmoPaid } from "./ammopaid.ts";
import { familyOf, level, tierAt } from "./families.ts";
import { itemWords, RUPEES } from "./checks.ts";
import { notify } from "longshot/ui";
import { tellGot } from "./gotnotice.ts";
import { OWED_KEY, shelfPaid, shelfSold, startShelfNet } from "./shelfnet.ts";
import { seedItemOf, TRIFORCE_ITEM } from "./triforce.ts";
import { seedGranted, seedLoaded, seedUpdate } from "./seedplay.ts";
import { ticks } from "./playclock.ts";
import { SETTLE } from "./paidchecks.ts";
import { grantResolved } from "./holders.ts";
import { grantCount } from "./keys.ts";
import { progressiveOn } from "./progressive.ts";
import { banner } from "./swaps.ts";
import { keepRecord, recordOf, saveTaken } from "./saveseed.ts";
import { COUNTED_KEY, SoldCounts, countsOf, readerOf, type ShelfNow } from "./soldcounts.ts";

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

/** The wares the game keeps one of, by the bag's names. (By name: the Gauntlets and boots are Armor_Adult_ too, and an
 *  upgrade's sale must reach its family's net, shelfnet.ts.) */
const ONE_KEPT: ReadonlySet<string> = new Set(["Weapon_Shield_Deku", "Weapon_Shield_Hylian", "Weapon_Shield_Mirror", "Armor_Adult_Goron", "Armor_Adult_Zora"]);
const MOST_LIFE = 80;       // (twenty hearts)
/** Whether a ware bought now can show a gain the mod sees. Not: a magic jar (the meter is no part of `Have`); a shield or
 *  tunic Link has (`called`: the bag's name for the ware), of which the game keeps one; ammunition with no bag for it or a full one;
 *  a heart at twenty. What the mod cannot read now counts as shown. */
export function showsGain(item: string, called: string | null, before: { maxLife: number | null }, have: (n: string) => number | null): boolean {
  if (/MagicJar/.test(item)) return false;
  if (item === HEART_CONTAINER || item === HEART_PIECE) return (before.maxLife ?? 0) < MOST_LIFE;
  if (called && ONE_KEPT.has(called)) return !((have(called) ?? 0) > 0);
  const ammo = bundleOf(item);
  return !ammo || (!noBagFor(ammo, have) && bagRoom(ammo, have) !== 0);
}

/** Prefer the observed gain. Break ties using the shelf selected at payment.
 * Some sales never emit a gain. At timeout accept a verified selection alone, never the only shelf at the price: other
 * payments of that price are made near a shop (a scrub summoned at its door), and that shelf was shut for good with its
 * item never given (bug 1007). A real sale has the cursor on its ware: the game moves it only as the buy screen opens
 * again, after the item's scene. */
export function saleOf<T extends ShelfCheck>(candidates: readonly T[], before: Have, after: Have, got: readonly string[], last: boolean, selected?: T): T | null {
  const items = [...new Set(candidates.map((c) => c.shelf.item))];
  const seen = items.filter((i) => gives(i, before, after, got));
  // (several wares fit, as two rupees do that both fill the wallet: the one the cursor was on, if it is one of them. Bug 1088)
  if (seen.length > 1) return selected && candidates.includes(selected) && seen.includes(selected.shelf.item) ? selected : null;
  if (!seen.length) return last && selected && candidates.includes(selected) ? selected : null;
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
  // The cursor read, and on no shelf or on one of another price: nothing says that a shelf was paid for.
  const away = index != null && (index < 0 || (price != null && price !== candidates[0]!.shelf.price));
  return { selected, conflict, ordinary, away };
}

let planShelves: ShopPlan["S"] = [];
/** The bag's name for a shelf's item, where it has another (the plan's `n`): a shield, a tunic, a sword. */
const calledBy = new Map<string, string>();
const heldNow = (item: string): number | null => { try { return held(item); } catch { return null; } };
/** How many of an item Link has, by either name (a family's: the most of its tiers he has, counted as its level). */
function count(item: string): number | null {
  const called = calledBy.get(item);
  try {
    const f = familyOf(item);
    if (f >= 0) return level(f, (t) => held(t) ?? 0);
  } catch { return null; }
  const own = heldNow(item), other = called ? heldNow(called) : null;
  return own === null ? other : Math.max(own, other ?? 0);
}

function forSale(s: ShelfCheck): boolean {
  try { return !flags.has(s.shelf.flag) || flags.get(s.shelf.flag) !== 0; } catch { return true; }
}

/** A payment of an earlier play of this save, its shelves by id; what Longshot gives again since the load (grants of the
 *  mods', by item) is no sale's. `purse`: the save's rupees less those, read once they are its own. */
interface Left { ids: string[]; selected: string | null; again: Map<string, number>; purse?: number }
/** Ticks of play since the save was loaded (a new session's start is none). A save loaded from the pause menu has its
 *  flags written in play, after its map's load, so for a while they are the game before's (paidchecks.ts). */
let sinceLoad = Infinity;
/** Another game was played before this load, so its purse may show a while longer; the ticks the purse has not moved. */
let gameBefore = false, playedHere = false, atRest = 0;
/** the ticks a purse must be at rest by then */
const REST = 30;
const VISIT = "UI_IsPlayingShopEvent";   // (true from a shop's first look to its goodbye, and in a save made in between)
/** a payment taken up again is settled from here on, */
const LEFT_AFTER = SETTLE + 60;
/** and until here a kept sale's flag that is out may still be the game before's */
const LEFT_SURE = 600;
/** the sales of `marking` that came with the save */
const leftMarks = new Set<string>();

let saleLog: Pick<typeof log, "info" | "warn"> = log;
let shelves: readonly ShelfCheck[] = [];
let inForce = false, started = false, shopSeed = "";
let lastRupees: number | null = null;
/** When the purse was last looked at. A ware comes half a second after its payment at the soonest: a payment found longer
 *  than this after the look before it may have its ware in the bag already. */
let lastLook = 0;
const LATE_MS = 400;
/** What Link had of the wares of the shop he stands in, read a few times a second (null: he stood in none since the load).
 *  A payment found late is judged by it: by what he has now, a ware that came already never came. */
let stock: Have | null = null, nextStock = 0;
const STOCK_EVERY = 10;
function lookAtStock(t: number, map: string | null, at: { x: number; y: number; z: number }): void {
  if ((nextStock -= t) > 0) return;
  nextStock = STOCK_EVERY;
  const items = shopAt(shelves, map, at).map((s) => s.shelf.item);
  if (items.length) stock = haveNow([...new Set([...items, ...items.flatMap((i) => bundleOf(i) ?? [])])]);
}
/** What Link had before a payment, of these items: now's, or for a payment found late the shop's last look. */
function haveBefore(items: readonly string[], late: boolean): Have {
  const now = haveNow(items);
  if (!late || !stock) return now;
  const was = stock;
  return { ...now, maxLife: was.maxLife, skulltulas: was.skulltulas, heartPieces: was.heartPieces,
    items: Object.fromEntries(Object.entries(now.items).map(([k, v]) => [k, was.items[k] ?? v])) };
}
let pending: { candidates: ShelfCheck[]; selected: ShelfCheck | undefined; allowFallback: boolean; away: boolean; before: Have; got: string[]; since: number; left?: Left;
  /** the shelf whose own name its item was told by (shelfnames.ts): the one bought, whatever the cursor said */
  named?: ShelfCheck } | null = null;
/** A shelf's own name told while no payment for it was seen yet (a stall at the payment, or both in one frame): the payment
 *  that follows takes it up. Kept for TOLD_FOR ticks of looks at the purse, in the map it was told in. */
let told: { shelf: ShelfCheck; map: string | null; ticks: number } | null = null;
const TOLD_FOR = 180;
function forgetTold(why: string): void {
  if (told) saleLog.info(`sales: the item of ${told.shelf.id} was told and no payment for it seen (${why}): forgotten`);
  told = null;
}
const mapNow = (): string | null => { try { return state().map; } catch { return null; } };

/** the shelves found bought whose flag is not out yet (a flag is written only in play, and a sale is found while the
 *  shop still talks: each is written again at each frame until it reads 0) */
const marking = new Map<string, ShelfCheck>();
/** The save's record of them, by check id (bug 663: in memory alone, a save the shop made while its keeper still talked
 *  had the shelf's stock gone and its flag never put out). */
export const SOLD_KEY = "shelvesSold";
function keepMarks(): void {
  try { keepRecord(SOLD_KEY, [...marking.keys()]); } catch (e) { saleLog.warn(`sales: the shelves bought not kept: ${e}`); }
}
function loadMarks(): void {
  marking.clear();
  leftMarks.clear();
  let read = true;
  try {
    const v = recordOf(SOLD_KEY);
    if (Array.isArray(v)) for (const s of shelves) if (v.includes(s.id)) { marking.set(s.id, s); leftMarks.add(s.id); }
  } catch (e) { read = false; saleLog.warn(`sales: the shelves bought not read: ${e}`); }
  if (!loadSold()) read = false;
  loadCounts(read);
}

/** The save's record of the shelves whose flag was put out, by check id: bought for good (bug 800). */
export const DONE_KEY = "shelvesDone";
const sold = new Set<string>();
/** Those whose flag was up at the last look; the ticks of play since the save was loaded or a game begun, and to the next look. */
const risen = new Set<string>();
let ownPlay = 0, nextLook = 0;
const LOOK_EVERY = 30;
/** Whether the save has this shelf as bought, whatever its flag says (the Checks page). */
export const shelfDone = (id: string): boolean => sold.has(id);
/** False: the record could not be read. */
function loadSold(): boolean {
  sold.clear();
  risen.clear();
  ownPlay = nextLook = 0;
  try {
    const v = recordOf(DONE_KEY);
    if (Array.isArray(v)) for (const s of shelves) if (v.includes(s.id)) sold.add(s.id);
    return true;
  } catch (e) { saleLog.warn(`sales: the shelves done not read: ${e}`); return false; }
}
const countReader = readerOf((names) => flags.getMany(names), (text) => saleLog.warn(text));
/** The game's own counts of the sales (bug 1271): one that another game left is put back (soldcounts.ts). */
const soldCounts = new SoldCounts({
  read: countReader, fresh: () => countReader.fresh(), write: (name, value) => { flags.set(name, value); },
  keep: (ids) => { try { keepRecord(COUNTED_KEY, ids); } catch (e) { saleLog.warn(`sales: the shelves counted not kept: ${e}`); } },
  held: (id) => { const s = shelves.find((x) => x.id === id); return !!s?.once && (count(s.shelf.item) ?? 0) > 0; },
  info: (text) => saleLog.info(text), warn: (text) => saleLog.warn(text),
});
/** The shelves of the save's last payment, where no shelf was found for it: two parts keep them until one is. None while the
 *  payment itself is kept, whose shelf is still looked for. */
function paidFor(): string[][] {
  if (recordOf(PAID_SHELF_KEY)) return [];
  const ids = (v: unknown): string[] => Array.isArray(v) ? v.map((x) => (x as { id?: unknown } | null)?.id).filter((x): x is string => typeof x === "string") : [];
  return [ids((recordOf(OWED_KEY) as { paid?: { all?: unknown } | null } | null | undefined)?.paid?.all), ids((recordOf(AMMO_PAID_KEY) as { last?: unknown } | null | undefined)?.last)];
}
let nextCount = 0;
/** `readable`: the save's records of its sales were read. */
function loadCounts(readable: boolean): void {
  nextCount = 0;
  let bought: unknown = null, paid: string[][] = [];
  try { if (readable) { paid = paidFor(); bought = recordOf(COUNTED_KEY) ?? []; } } catch (e) { saleLog.warn(`sales: the shelves counted not read: ${e}`); }
  const ids = new Map(planShelves.map((r) => [shelfFlag(r), r.id]));
  soldCounts.begin(shelves.map((s) => ({ id: s.id, name: s.name, counts: countsOf(ids.get(s.shelf.flag) ?? "") })), bought, paid);
}
/** A shelf by the sales known and its flag, which is read now (one that can't be read: as sold). */
function shelfNow(id: string): ShelfNow {
  if (sold.has(id) || marking.has(id)) return "sold";
  const s = shelves.find((x) => x.id === id);
  try { if (!s || flags.get(s.shelf.flag) === 0) return "sold"; } catch { return "sold"; }
  return pending && (pending.left?.ids.includes(id) || pending.candidates.some((c) => c.id === id)) ? "paying" : "open";
}
/** Twice a second, in play and while a keeper talks: what is up already, and once the flags are the save's own for sure, the looks. */
function lookAtCounts(t: number, play: boolean): void {
  if (ownPlay < LEFT_AFTER || (nextCount -= t) > 0) return;
  nextCount = LOOK_EVERY;
  try {
    if (saveTaken()) return;   // (whose counts they are is not known)
    const talk = flags.has(VISIT) && !!flags.get(VISIT), quiet = play && !talk;
    if (ownPlay < LEFT_SURE) soldCounts.before(shelfNow, quiet);
    else soldCounts.look(shelfNow, quiet, talk);
  } catch (e) { nextCount = Infinity; saleLog.warn(`sales: the game's sold counts not read, not asked again before a load: ${e}`); }
}
/** Called with a shelf's check id as the save has it bought for good (the Checks page's look, checkspage.tsx). */
export const shelfTicks: ((id: string) => void)[] = [];
function keepSold(s: ShelfCheck): void {
  if (sold.has(s.id)) return;
  sold.add(s.id);
  try { keepRecord(DONE_KEY, [...sold]); } catch (e) { saleLog.warn(`sales: the shelves done not kept: ${e}`); }
  for (const f of shelfTicks) { try { f(s.id); } catch (e) { saleLog.warn(`sales: ${e}`); } }
}
/** In play, twice a second: a shelf bought whose flag the game has raised is put out again, when two looks in a row see it
 *  up (never by one frame in which a load's flags and the record are not yet one save's). And a shelf whose flag is out
 *  with no record of it, as in a save from before there was one, was bought: once the flags are the save's own for sure
 *  (LEFT_SURE), and not in a save only taken as this seed's, whose flags no new game of the seed has lit. */
function lookAtSold(t: number): void {
  ownPlay += t;
  if (ownPlay < nextLook) return;
  nextLook = ownPlay + LOOK_EVERY;
  let own: boolean | null = null;
  for (const s of shelves) {
    if (marking.has(s.id)) continue;
    if (!forSale(s)) {
      risen.delete(s.id);
      if (!sold.has(s.id) && ownPlay >= LEFT_SURE && (own ??= !saveTaken())) keepSold(s);
    } else if (sold.has(s.id)) {
      if (!risen.has(s.id)) { risen.add(s.id); continue; }
      risen.delete(s.id);
      try {
        flags.set(s.shelf.flag, 0);
        saleLog.info(`sales: ${s.shelf.flag} was up again (${s.name}, bought before): put out`);
      } catch (e) { saleLog.warn(`sales: ${s.name}: its flag ${s.shelf.flag} could not be put out again: ${e}`); }
    }
  }
}

/** The save's record of a payment whose item has not come yet: until it does the sale is not known, and a save made in
 *  between had the stock gone, the item on its way and the check open for good. */
export const PAID_SHELF_KEY = "shelfPaid";
function keepPending(): void {
  const p = pending;
  try { keepRecord(PAID_SHELF_KEY, p ? { shelves: p.left?.ids ?? p.candidates.map((c) => c.id), selected: p.left ? p.left.selected : p.selected?.id ?? null, fallback: p.allowFallback, away: p.away, before: p.before, got: p.got } : null); }
  catch (e) { saleLog.warn(`sales: the payment not kept: ${e}`); }
}
/** The save's own payment taken up again, its time counted from now. */
function loadPending(): void {
  pending = null;
  try {
    const v = recordOf(PAID_SHELF_KEY) as { shelves?: unknown; selected?: unknown; fallback?: unknown; away?: unknown; before?: unknown; got?: unknown } | null | undefined;
    if (!v || !Array.isArray(v.shelves) || !v.before || typeof v.before !== "object") return;
    const ids = shelves.map((s) => s.id).filter((id) => (v.shelves as unknown[]).includes(id));
    const before = v.before as Have;
    if (!ids.length || !before.items || typeof before.items !== "object") return;
    pending = { candidates: [], selected: undefined, allowFallback: v.fallback === true, away: v.away === true, before,
      got: Array.isArray(v.got) ? v.got.filter((x): x is string => typeof x === "string") : [], since: time.now(),
      left: { ids, selected: typeof v.selected === "string" ? v.selected : null, again: new Map() } };
    saleLog.info(`sales: a payment of this save whose item had not come: ${ids.join(", ")}`);
  } catch (e) { saleLog.warn(`sales: the payment not read: ${e}`); }
}

/** The save's own rupees of `rupees` held: less what Longshot gave again since the load. */
const purseOf = (left: Left, rupees: number): number => {
  let own = rupees;
  for (const [item, n] of left.again) own -= (RUPEES[item] ?? 0) * n;
  return own;
};
/** A payment taken up again after a load: the shop's talk that brings the item is gone, so what did not come before the
 *  save is given here, by the shelf's key, and the shelf is out. `now`: another payment is seen, so not a moment later. */
function settleLeft(now: boolean): void {
  const p = pending!, left = p.left!;
  if (!now && sinceLoad < LEFT_AFTER) return;
  // (every one of them was for sale at the payment, and no other sale was made between it and the save, which would have
  //  settled it. So the flags are not asked: the game before's would leave the bought shelf out, and another of its price
  //  would be taken for it)
  p.candidates = shelves.filter((s) => left.ids.includes(s.id));
  p.selected = p.candidates.find((c) => c.id === left.selected);
  const after = haveNow(Object.keys(p.before.items));
  for (const [item, n] of left.again)
    if (typeof after.items[item] === "number") after.items[item] = Math.max(p.before.items[item] ?? 0, after.items[item]! - n);
  after.rupees = left.purse ?? purseOf(left, after.rupees);
  const s = p.candidates.length && p.allowFallback ? saleOf(p.candidates, p.before, after, p.got, true, p.selected) : null;
  if (!s) unresolved(p.candidates, p.away);
  else {
    const came = gives(s.shelf.item, p.before, after, p.got);
    const answered = mark(s, came ? "its item came before the save" : "its payment's save was left before its item came");
    // (an upgrade with Progressive items on: shelfnet.ts holds his level against what he bought, and gives the tier)
    leftMarks.add(s.id);   // (its flag may still be the game before's, as those the save has marked)
    if (!came && !answered && !(progressiveOn() && familyOf(s.shelf.item) >= 0)) giveShelf(s);
  }
  pending = null;
  keepPending();
}
function giveShelf(s: ShelfCheck): void {
  const item = s.shelf.item, n = grantCount(item);
  void grantResolved(item, { key: `shelf:${shopSeed}:${s.id}`, ...(n > 1 ? { count: n } : {}) }).then((r) => {
    saleLog.info(`sales: ${item} for ${s.name}: ${String(r)}`);
    if (r === "given") return banner(item);
  }, (e) => saleLog.warn(`sales: ${item} for ${s.name} not granted: ${e}`));
}

function haveNow(items: readonly string[]): Have {
  const out: Record<string, number | null> = {};
  for (const i of items) out[i] = count(i);
  if (items.includes(HEART_CONTAINER) || items.includes(HEART_PIECE)) out[HEART_PIECE] = count(HEART_PIECE);
  const p = player.state();
  return { rupees: p?.rupees ?? 0, maxRupees: p?.maxRupees ?? null, maxLife: p?.maxLife ?? null, skulltulas: p?.skulltulas ?? null,
           heartPieces: p?.heartPieces ?? null, items: out };
}

/** True: another part of the mod gives the shelf's item itself from here (keyplay.ts). */
function mark(s: ShelfCheck, why: string): boolean {
  marking.set(s.id, s);
  keepMarks();
  saleLog.info(`sales: ${s.name} bought (${why}): no longer for sale`);
  let answered = false;
  for (const f of soldHooks) { try { if (f(s.id) === true) answered = true; } catch (e) { saleLog.warn(`sales: ${e}`); } }
  return answered;
}

/** Called with a shelf's check id (its spot hash) when its sale is seen (keyplay.ts: a dungeon item sold there counted
 *  for its own dungeon). One that gives the item itself answers true. */
export const soldHooks: ((id: string) => unknown)[] = [];

function writeMarks(): void {
  if (!marking.size) return;
  let inPlay = false;
  try { const st = state(); inPlay = st.mode === "play" && !st.loading; } catch { inPlay = false; }
  const were = marking.size;
  for (const [id, s] of marking) {
    try {
      if (!forSale(s)) {
        // (out by the game before's flags, it may be: the save's own are still to come)
        if (leftMarks.has(id) && sinceLoad < LEFT_SURE) continue;
        marking.delete(id); leftMarks.delete(id); keepSold(s); saleLog.info(`sales: ${s.shelf.flag} is out (${s.name})`);
        continue;
      }
      if (inPlay) flags.set(s.shelf.flag, 0);
    } catch (e) { marking.delete(id); saleLog.warn(`sales: ${s.name}: its flag ${s.shelf.flag} could not be put out: ${e}`); }
  }
  if (marking.size !== were) keepMarks();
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
  try { tellGot(`Got: ${itemWords(tier)}`, 6); } catch { /* (no HUD now) */ }
}

/** `away`: no purchase by the cursor, nor a keeper talking. Then it is in the log alone: the player bought nothing here (bug
 *  1007). */
function unresolved(candidates: readonly ShelfCheck[], away: boolean): void {
  saleLog.warn("sales: unresolved purchase, none marked: " + candidates.map(c => c.id).join(", ") + (away ? " (the cursor on none of them)" : ""));
  try { soldCounts.unresolved(candidates.map((c) => c.id), !away); } catch (e) { saleLog.warn(`sales: the game's sold counts not read: ${e}`); }
  if (away) return;
  try {
    notify("Could not identify the purchased shelf. Check your reward before saving.", { key: "way2-sale-unknown", seconds: 12 });
  } catch { /* The log retains the candidate IDs even when no HUD is present. */ }
}

function settle(last: boolean): void {
  if (!pending) return;
  const after = haveNow(Object.keys(pending.before.items));
  // A kept shelf can match both the price and the item. Without a cursor
  // neither a later gain nor a timeout identifies a shuffled purchase.
  const s = pending.named ?? (pending.allowFallback
    ? saleOf(pending.candidates, pending.before, after, pending.got, last, pending.selected)
    : null);
  if (s) { mark(s, last ? "confirmed at timeout" : "its item came"); tellTier(s, after, pending.got); pending = null; keepPending(); return; }
  if (last) {
    unresolved(pending.candidates, pending.away);
    pending = null;
    keepPending();
  }
}

/** The purse as play ended, for the same game's play after a standstill: a sale in its first seconds, in which the mod
 *  sees nothing, shows by it (bug 738). */
let purseLeft: number | null = null;
function resetSales(): void {
  pending = null;
  purseLeft = lastRupees ?? purseLeft;
  lastRupees = null;
}

function keeperTalks(mode: string): boolean {
  try { return mode === "movie" && flags.has(VISIT) && !!flags.get(VISIT); } catch { return false; }
}

/** The keeper's talk was seen to be over since the load: a save made in one has it on, until the next goodbye. */
let talkOver = false;
let atTitle = false, restBefore = 0;
function step(t: number): void {
  if (!inForce || !shelves.length) return;
  const st = state();
  // (the marks and the payment go by the save's data alone, read at its load, which the title may still be up for)
  if (st.mode === "title") {
    // (left for the title: what is in memory is the game before's, a new game may follow with no load told)
    if (!atTitle) resetSales();
    atTitle = true;
    forgetTold("the title");
    return;
  }
  // (and so with the shelves it bought: read again from the records of the game played now, a new game's has none)
  if (atTitle) loadMarks();
  atTitle = false;
  if (st.mode === "loading" || st.loading) {
    lastRupees = null;
    forgetTold("a load");
    if (sinceLoad < LEFT_SURE) sinceLoad = 0;   // (the load's own; a map's later is no save's)
    if (ownPlay < LEFT_SURE) ownPlay = nextLook = 0;
    risen.clear();
    return;
  }   // (a save loaded: its rupees are no sale)
  if (st.mode === "play") sinceLoad += t;
  // (its time is over only after a look at the purse past it: a stall's first look may find the payment)
  if (told && told.map !== st.map) forgetTold("another map");
  else if (told && told.ticks > TOLD_FOR) forgetTold("its time is over");
  if (told) told.ticks += t;
  if (!talkOver && !keeperTalks("movie")) talkOver = true;
  if (marking.size) writeMarks();
  if (st.mode === "play") lookAtSold(t);
  lookAtCounts(t, st.mode === "play");
  const p = player.state();
  if (!p) return;
  const rupees = p.rupees;
  if (rupees === null || rupees === undefined) return;
  playedHere = true;
  atRest = rupees === lastRupees ? atRest + t : 0;
  // (the rupees a shelf gave are looked for in the save's own purse: a purchase or a find since the load is no part of it)
  if (pending?.left && sinceLoad >= SETTLE && lastRupees !== null) pending.left.purse ??= purseOf(pending.left, lastRupees);
  if (pending?.left) settleLeft(false);
  else if (pending) settle(time.now() - pending.since > WAIT_MS);
  const was = lastRupees, rested = restBefore;
  restBefore = atRest;
  lastRupees = rupees;
  const late = time.now() - lastLook > LATE_MS;
  lastLook = time.now();
  if (p.position && (was === null || rupees >= was) && !late) lookAtStock(t, st.map, p.position);
  if (was === null || rupees >= was) return;
  if (keeperTalks("movie")) soldCounts.payment();
  // (a talk of this play: a save made in one has it on, and its purse may be coming in)
  const talks = keeperTalks(talkOver ? "movie" : st.mode);
  if (!p.position) { if (talks) soldCounts.unplaced(null); return; }
  const paid = was - rupees;
  const shop = shopAt(shelves, st.map, p.position);
  const unplaced = (): void => { if (talks) soldCounts.unplaced(shop.map((s) => s.id)); };
  if (!shop.some(s => s.shelf.price === paid)) return unplaced();
  // (the game before's purse giving way to the save's: no purchase, unless a keeper talks)
  if (gameBefore && sinceLoad < LEFT_SURE && (sinceLoad < SETTLE || rested < REST) && !keeperTalks(st.mode)) return;
  if (pending?.left) { pending.left.purse ??= purseOf(pending.left, was); settleLeft(true); }
  else if (pending) settle(true);
  // The previous sale may just have marked one of the equal-price shelves.
  const candidates = shop.filter(s => s.shelf.price === paid && forSale(s) && !marking.has(s.id));
  if (!candidates.length) return unplaced();
  const items = [...new Set(candidates.map((c) => c.shelf.item))];
  const { selected: pointed, conflict, ordinary, away: off } = selectionAtPayment(candidates);
  // (paid while the keeper talks: a purchase at some shelf of his all the same, and the player is told: a Triforce Piece's
  //  shows no gain at all)
  const away = off && !(talkOver && keeperTalks(st.mode));
  saleLog.info(`sales: ${paid} rupees paid in ${shop[0].name.split(":")[0]}: ${candidates.length} shelves at that price (${items.join(", ")})`);
  if (ordinary) {
    saleLog.info("sales: not a shuffled shelf");
    return;
  }
  // (bug 1040: its name was told before this payment was seen. Not with the cursor on another shelf of that price, which
  //  then waits for its own item)
  const named = told && candidates.includes(told.shelf) && (!pointed || pointed === told.shelf) ? told.shelf : undefined;
  if (named) told = null;
  const selected = named ?? pointed;
  // (late with no look before it: only of what he has none is it known what he had)
  ammoPaid(candidates, (n) => late ? stock?.items[n] ?? (heldNow(n) === 0 ? 0 : null) : heldNow(n));
  // (bug 609, seen in the game: a Triforce Piece gives nothing a mod can see: it is counted by its check, not held,
  //  and a shelf bought tells no grant. Its sale was marked only at WAIT_MS, and a save made before that kept the
  //  game's "sold out" without the piece: a required piece lost. The payment with the cursor on that one shelf IS
  //  the sale: marked now. Only by the cursor: never by the price alone)
  if (selected && selected.shelf.item === TRIFORCE_ITEM) { mark(selected, "a Triforce Piece's shelf, by the cursor at its payment"); return; }
  // (bug 855: so too a ware that can show nothing now, as a shield he has: its shelf could be paid for again for a minute)
  if (selected && !showsGain(selected.shelf.item, calledBy.get(selected.shelf.item) ?? null, { maxLife: p.maxLife }, heldNow)) {
    mark(selected, "a ware that shows no gain now, by the cursor at its payment");
    return;
  }
  shelfPaid(candidates, selected, (item) => late ? stock?.items[item] ?? null : null);
  // A kept slot can cost the same. An item that comes is evidence without the cursor only when all eight slots are shuffled.
  const allowFallback = !!selected || (!conflict && shop.length === 8);
  pending = { candidates, selected, allowFallback, away, before: haveBefore(items, late), got: named ? [named.shelf.item] : [], since: time.now(),
    ...(named ? { named } : {}) };
  if (!away) soldCounts.payment();
  keepPending();
}

/** The seed's shelves (the Checks page's checks with a shelf and a price): watched while the seed's shops are in force. */
export function watchShelves(checks: readonly Check[], logger: typeof saleLog = log): void {
  saleLog = logger;
  shelves = checks.filter((c): c is ShelfCheck => !!c.shelf && !!c.shelf.flag && c.shelf.price !== undefined);
  start();
}

/** Whether the seed in force has its shops declared (the plan's sh): no sale is looked for otherwise. */
export function shopsInForce(plan: ShopPlan | undefined | null, seed = ""): void {
  forgetTold("the seed's shops set again");
  shopSeed = seed;
  goodsIndex.clear();
  calledBy.clear();
  planShelves = plan?.S ?? [];
  for (const row of plan?.S ?? []) {
    const suffix = /_(\d+)$/.exec(row.id);
    if (suffix) goodsIndex.set(shelfFlag(row), Number(suffix[1]));
    if (row.n) calledBy.set(row.item, row.n);
  }
  inForce = !!plan;
  start();
}

function start(): void {
  if (started || !inForce || !shelves.length) return;
  started = true;
  loadMarks();
  loadPending();
  if (pending) sinceLoad = 0;
  seedLoaded.on((e) => {
    resetSales();
    if (!e.back) forgetTold("a load");
    // (`back`: the records of the game played, put back, and no load: the purse is its own)
    if (e.back) lastRupees = purseLeft;
    else if (e.slot !== null) stock = null;   // (none: the title, a standstill's too, whose game may be back)
    sinceLoad = 0;
    talkOver = false;
    gameBefore = playedHere && !e.back;
    loadMarks(); loadPending();
  });
  seedUpdate.on(({ dt }) => step(ticks(dt)));
  seedGranted.on((e) => {
    const item = seedItemOf(e.item);
    // (bug 1040: a shelf named by itself has its item told by the shelf's name, and none of it is held)
    const flag = shelfNamed(planShelves, modWord(MOD_ID), item);
    const own = flag === null ? undefined : shelves.find((s) => s.shelf.flag === flag);
    if (own && e.reason !== "script") {
      if (pending && !pending.left && pending.candidates.includes(own) && (!pending.named || pending.named === own)) {
        pending.named = pending.selected = own;
        pending.allowFallback = true;   // (for a save made now, whose load settles it: settleLeft)
        pending.got.push(own.shelf.item);
        keepPending();
      } else if (e.currentSave !== false && !marking.has(own.id) && forSale(own)) {
        if (told?.shelf !== own) forgetTold("another shelf's came");
        told = { shelf: own, map: mapNow(), ticks: 0 };
      }
      return;
    }
    if (!pending) return;
    if (pending.left) {
      if (e.reason === "script") pending.left.again.set(item, (pending.left.again.get(item) ?? 0) + e.count);
      return;
    }
    // (told by the bag's name: the shelf's own item, if it is on one of them)
    pending.got.push(pending.candidates.find((s) => calledBy.get(s.shelf.item) === item)?.shelf.item ?? item);
    keepPending();
  });
  saleLog.info(`sales: ${shelves.length} shop shelves watched`);
  soldHooks.push(shelfSold, ammoSold);
  startShelfNet();
  startAmmoPaid();
}
