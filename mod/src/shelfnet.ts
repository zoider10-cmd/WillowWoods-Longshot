// The net under the shops' upgrades (Progressive items), as progressive.ts has one under the chests. A shop is one event
// from the first look to the goodbye: after a sale it opens its shelves again, so two upgrades of one family can be
// bought in it. The rule that makes the second one the family's next is then set while that event runs, and a rule set
// so did not always apply: the first came twice, and the second was lost. So once Link is back in play, what he has of
// the family is held against what he had and what he bought, and what is missing is given, once (by the shelf's key).
// What is owed is kept in the save: the shop saves after each sale, while its keeper still talks.

import { flags, state } from "longshot/game";
import log from "longshot/log";
import time from "longshot/time";
import { tellGot } from "./gotnotice.ts";
import { FAMILIES, familyOf, tierOf } from "./families.ts";
import { grantResolved } from "./holders.ts";
import { levelNow, progressiveOn, progressiveSeed, reportProgressive } from "./progressive.ts";
import { keepRecord, recordOf } from "./saveseed.ts";
import { seedGranted, seedLoaded, seedUpdate } from "./seedplay.ts";

/** The save's record of what is owed, and of the last payment's shelves until one is known to be it. */
export const OWED_KEY = "shelvesOwed";
const VISIT = "UI_IsPlayingShopEvent";   // (true from the shop's first look to its goodbye)
const CALM_MS = 1000;                    // (in play this long before the pouch is read: an item shows in it a little late)
const LOAD_CALM_MS = 4000;               // (after a load: the pouch may be the game before's for a moment, shopsales.ts LEFT_AFTER)

type Sold = { id: string; item: string };
type Shelf = { id: string; shelf: { item: string } };
/** A family's upgrades bought and not yet looked after: Link's level before the first, and the tiers others gave since. */
interface Owed { was: number; ids: string[]; others: number }
let owed: Record<string, Owed> = {};
let paid: { all: Sold[]; chosen: string | null; levels: Record<string, number> } | null = null;   // (the last payment, its shelf not sure yet)
let calm: number | null = null, loadedNow = false;

function keep(): void {
  try { keepRecord(OWED_KEY, { owed, paid }); } catch (e) { log.warn(`shelves: what is owed not kept: ${e}`); }
}
function load(): void {
  owed = {}; paid = null; calm = null;
  loadedNow = true;   // (a save made in the shop says the visit is still on: not asked until the next payment)
  try {
    const v = recordOf(OWED_KEY) as { owed?: typeof owed; paid?: typeof paid } | undefined;
    if (v?.owed) { owed = structured(v.owed); paid = v.paid ? structured(v.paid) : null; }
  } catch (e) { log.warn(`shelves: what is owed not read: ${e}`); }
}
const structured = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function add(s: Sold, levels: Record<string, number>): void {
  const f = familyOf(s.item);
  if (f < 0) return;
  const o = owed[f] ??= { was: levels[f] ?? 0, ids: [], others: 0 };
  if (!o.ids.includes(s.id)) o.ids.push(s.id);
}

/** A shelf paid for: every one it can be, and the one the cursor was on. `had`: Link's level in a shelf's family before the
 *  payment, where that is known better than by what he has now (null: it is not). */
export function shelfPaid(shelves: readonly Shelf[], chosen: Shelf | undefined, had: (item: string) => number | null = () => null): void {
  const all = shelves.map((s) => ({ id: s.id, item: s.shelf.item }));
  if (!progressiveOn() || !all.some((s) => familyOf(s.item) >= 0)) return;
  loadedNow = false; calm = null;
  // (the item comes half a second after its payment at the soonest: what he has now is what he had)
  const levels: Record<string, number> = {};
  for (const s of all) { const f = familyOf(s.item); if (f >= 0) levels[f] ??= had(s.item) ?? levelNow(f); }
  paid = { all, chosen: chosen?.id ?? null, levels };
  if (chosen) add({ id: chosen.id, item: chosen.shelf.item }, paid.levels);
  keep();
}

/** The shelf a payment was for, now sure: another than the cursor's takes its place. */
export function shelfSold(id: string): void {
  const s = paid?.all.find((x) => x.id === id);
  if (!paid || !s) return;
  if (paid.chosen !== id) {
    for (const [f, o] of Object.entries(owed)) {
      o.ids = o.ids.filter((x) => x !== paid!.chosen);
      if (!o.ids.length) delete owed[f];
    }
    add(s, paid.levels);
  }
  paid = null;
  keep();
}

function give(f: number, o: Owed): void {
  const now = levelNow(f), due = Math.min(o.was + o.others + o.ids.length, FAMILIES[f].length);
  for (let tier = now, k = 0; tier < due && k < o.ids.length; tier++, k++) {
    const item = FAMILIES[f][tier][0], id = o.ids[k];
    log.info(`shelves: ${o.ids.join(", ")} bought, ${FAMILIES[f][0][0]} family ${o.was} -> ${now}, not ${due}: granting ${item}`);
    void grantResolved(item, { key: `shelf:${progressiveSeed()}:${id}` }).then(
      (r) => reportProgressive(item, id, r, (text) => tellGot(text, 6)),
      (e) => log.warn(`shelves: ${item} not granted: ${e}`));
  }
}

function step(): void {
  if (!Object.keys(owed).length) return;
  const st = state();
  let visit = false;
  try { visit = !loadedNow && flags.has(VISIT) && !!flags.get(VISIT); } catch { visit = false; }
  if (st.mode !== "play" || st.loading || visit) { calm = null; return; }
  calm ??= time.now();
  if (time.now() - calm < (loadedNow ? LOAD_CALM_MS : CALM_MS)) return;
  const all = owed;
  owed = {}; calm = null;
  keep();
  for (const [f, o] of Object.entries(all)) give(Number(f), o);
}

let started = false;
export function startShelfNet(): void {
  if (started) return;
  started = true;
  load();
  seedLoaded.on(load);
  seedUpdate.on(step);
  seedGranted.on((e) => {
    const f = familyOf(e.item), o = owed[f];
    if (!o) return;
    calm = null;   // (the pouch shows it a frame later)
    // (a tier another check gave him meanwhile is not the shelf's: one he had not at the payment. Not one he has not now: a
    //  gift asked for before it and given after it is the very tier the shelf gave, bug 797)
    if (e.reason === "script" && tierOf(e.item) >= o.was) { o.others++; keep(); }
  });
}
