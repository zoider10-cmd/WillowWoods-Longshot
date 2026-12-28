// Bug 852 (seen in the game, 12-24): a shelf's ammunition bought with no bag for it. The game takes the rupees, says what
// Link got, and nothing comes. The shelf is a check and is bought, so nobody pays for it twice; but the rupees come back (the
// owner, 12-25): exactly the price, once, when Link is back in play. Nothing is said: the wallet shows it.
//
// THE RULE: what comes back for one payment is never more than was paid for it, whatever is loaded, lost or shown late.
// Where that cannot be told, nothing is given.
//
// What was paid is kept in the save with the sale, so a save made in the shop has it too. The rupees are put in the purse
// itself as that debt is dropped, not asked of Longshot as an item: it gives what was given since the last save again in
// whatever save is loaded, one of before the payment too. The notes alone do not say whether the purse has them: they may be
// read again with the purse kept as it is (a death), or be a file's own, with its own purse. So this session's refunds are
// remembered with the game's own seconds played, a flag saved with the purse: while that count goes on, they are in the
// purse; when it goes back to before one, that one is not.
//
// Not cured, both to Link's loss: the game's built-in System Save in the very moment they go back, whose notes are taken
// after its purse; and the mod turned off after they are back and before the next save (Longshot takes back what the mod
// wrote).

import { flags, saveWriting, state } from "longshot/game";
import { held } from "longshot/items";
import log from "longshot/log";
import player from "longshot/player";
import time from "longshot/time";
import { bagRoom, bundleOf, noBagFor } from "./ammo.ts";
import { PLAY_FLAG } from "./notesage.ts";
import { ticks } from "./playclock.ts";
import { keepRecord, recordOf } from "./saveseed.ts";
import { seedGranted, seedLoaded, seedUpdate } from "./seedplay.ts";

/** Whether ammunition paid for with a FULL bag is given back too. No: only a purchase with no bag at all is, and the game asks for
 *  room first and does not sell with a full bag (gauge.ts ROOMS). */
const FULL_BAG_TOO = false;

/** The save's record of the ammunition paid for and not given back yet, and of the last payment's while its shelf is not
 *  known (bug 942). */
export const AMMO_PAID_KEY = "ammoPaid";
const VISIT = "UI_IsPlayingShopEvent";   // (true from the shop's first look to its goodbye)
const CALM_MS = 1000, LOAD_CALM_MS = 4000;   // (as shelfnet.ts: after a load the purse may be the game before's for a moment)
/** Ticks no rupees go back after a save was asked for, an area change's too (whose waiting copy a System Save may take, bug
 *  684). Longshot copies the records at the request and lets them wait up to
 *  ten seconds for the game to open the file (its storage.md, "Save timing"); the purse may be taken as late, and the file
 *  would hold both the debt and the rupees. */
const SAVING = 11 * 60;
/** Ticks none go back after a rupee was picked up: the game's own add, written a moment later, goes over ours (ammo.ts). */
const PICKED = 2 * 60;
/** A purse that has not moved after so many frames and ticks never got what was written into it. */
const LOST_FRAMES = 60, LOST_TICKS = 3 * 60;
/** The seconds the game's count may be ahead of the clock's and still be the same play. */
const AHEAD = 5;

type Shelf = { id: string; shelf: { item: string; price: number } };
/** A payment: what Link had of the ammunition, what he paid, what came back of it (`base`: by the notes read), the seconds played.
 *  `due`: the shop is left, or another payment made: what is in the bag from here on says nothing of it. */
interface Paid { id: string; ammo: string; had: number; price: number; back: number; base: number; at: number; due?: boolean }
/** The payments known of this play, those given back too, until a load. */
let all: Paid[] = [];
/** The last payment's shelves, until it is known which was bought. */
let last: Paid[] = [];
/** The refunds in the purse as it is: of this session, by the seconds played. */
let inPurse: { id: string; n: number; at: number }[] = [];
let clock: number | null = null, clockAt = 0;
let calm: number | null = null, loadedNow = false, started = false, changed = false, saving = 0, picked = 0;
/** What was written into the purse last, until it shows something else than it did. */
let put: { was: number; to: number; frames: number; ticks: number; again: boolean } | null = null;

const count = (n: string): number | null => { try { return held(n); } catch { return null; } };
const played = (): number | null => {
  try { const v = flags.has(PLAY_FLAG) ? flags.get(PLAY_FLAG) : null; return typeof v === "number" ? v : null; } catch { return null; }
};
/** The ammunition a shelf sells and how much of it Link has; null: it sells none, or that cannot be read. */
export function ammoOf(s: { shelf: { item: string } }, have: (n: string) => number | null): { ammo: string; had: number } | null {
  const ammo = bundleOf(s.shelf.item), had = ammo ? have(ammo) : null;
  return ammo && had !== null ? { ammo, had } : null;
}

/** What is back of a payment: by its own count or by this purse, whichever says more. */
const here = (p: Paid): number => inPurse.reduce((n, r) => n + (r.id === p.id ? r.n : 0), 0);
const backOf = (p: Paid): number => Math.min(p.price, Math.max(p.back, here(p)));
const owed = (): Paid[] => all.filter((p) => backOf(p) < p.price);

function keep(): void {
  changed = false;
  try { keepRecord(AMMO_PAID_KEY, { owed: owed().map((p) => ({ ...p, back: backOf(p) })), last }); }
  catch (e) { log.warn(`shelves: the ammunition paid for not kept: ${e}`); }
}
function load(): void {
  all = []; last = []; calm = null; put = null; saving = picked = 0; loadedNow = true;   // (a save made in the shop says the visit is still on)
  try {
    const v = recordOf(AMMO_PAID_KEY) as { owed?: Paid[]; last?: Paid[] } | undefined;
    if (!v) return;
    if (Array.isArray(v.owed)) all = v.owed.map((p) => ({ ...p, base: p.back }));
    if (Array.isArray(v.last)) last = v.last.map((p) => ({ ...p }));
    changed = all.some((p) => backOf(p) > p.back);
  } catch (e) { log.warn(`shelves: the ammunition paid for not read: ${e}`); }
}

/** Whether the purse is still the one the refunds went into, by the game's count of the seconds played. */
function lookAtClock(): void {
  const now = played(), t = time.now();
  if (now === null) return;
  if (clock !== null && now < clock) {
    // (gone back: what was paid or given back since is undone, with or without a load told)
    inPurse = inPurse.filter((r) => r.at <= now);
    all = all.filter((p) => p.at <= now);
    for (const p of all) p.back = Math.min(p.back, Math.max(p.base, here(p)));
    changed = true;
  } else if (clock !== null && now - clock > AHEAD + (t - clockAt) / 1000) { inPurse = []; changed = true; }   // (another file's purse, whose notes are read)
  clock = now;
  clockAt = t;
}

/** Ammunition that shows in the bag while the shop still talks did come. */
function came(): void {
  const shows = (p: Paid): boolean => !p.due && (count(p.ammo) ?? 0) > p.had, n = all.length + last.length;
  all = all.filter((p) => !shows(p));
  last = last.filter((p) => !shows(p));
  if (all.length + last.length !== n) changed = true;
}
function settle(): void {
  for (const p of all) if (!p.due) { p.due = true; changed = true; }
}

/** The rupees due are put in Link's purse, what fits it; the rest is due until it fits. (In play, not in the shop: a purse
 *  that rises there could hide a payment.) */
function giveBack(): void {
  const p = player.state();
  if (p?.rupees == null || p.maxRupees == null) return;
  let left = p.maxRupees - p.rupees, back = 0;
  const parts = owed().map((d) => { const n = Math.max(0, Math.min(d.price - backOf(d), left)); left -= n; back += n; return { d, n }; }).filter((x) => x.n > 0);
  if (!back) return;
  try { if (!player.set({ rupees: p.rupees + back })) return; }
  catch (e) { log.warn(`shelves: the rupees not given back: ${e}`); return; }
  log.info(`shelves: ${parts.map(({ d, n }) => `${d.id}: ${d.price} rupees paid and no ${d.ammo} came: ${n} back`).join("; ")} (${p.rupees} -> ${p.rupees + back})`);
  put = { was: p.rupees, to: p.rupees + back, frames: 0, ticks: 0, again: false };
  for (const { d, n } of parts) { d.back = backOf(d) + n; inPurse.push({ id: d.id, n, at: played() ?? 0 }); }
  // (at once, not when the purse shows them: a save asked for in between would hold both)
  keep();
}
/** The purse looked at until it moves. One that shows anything else than before is done with: less than was written may be
 *  something bought in that frame as well as a write lost, and is not made up. One that never moved is written once more, to
 *  the very same sum, so that a first write that only comes late adds nothing. */
function lookAtPurse(t: number, may: boolean): void {
  const w = put!, now = player.state()?.rupees ?? null;
  if (now === null) return;
  w.frames++;
  w.ticks += t;
  if (now !== w.was) {
    if (now < w.to) log.info(`shelves: ${w.was} rupees, ${w.to} written, and the purse shows ${now}: left so`);
    put = null;
    return;
  }
  if (w.frames < LOST_FRAMES || w.ticks < LOST_TICKS) return;
  if (w.again) { log.warn(`shelves: ${w.to} rupees written twice and never shown: left so`); put = null; return; }
  if (!may) return;
  try { if (!player.set({ rupees: w.to })) return; } catch (e) { log.warn(`shelves: the rupees not written again: ${e}`); }
  log.info(`shelves: ${w.to} rupees never shown: written once more`);
  w.again = true;
  w.frames = w.ticks = 0;
}

/** Whether nothing can come of ammunition paid for now. */
const noRoom = (a: { ammo: string; had: number }): boolean =>
  noBagFor(a.ammo, count) || (FULL_BAG_TOO && bagRoom(a.ammo, count) === 0 && count(a.ammo) === a.had);
/** A payment, before its item comes: every shelf it can be for. `had`: what Link had of an item before it. What was bought
 *  before it is sure now: a bag bought next may bring ammunition of its own. */
export function ammoPaid(shelves: readonly Shelf[], had: (n: string) => number | null): void {
  settle();
  loadedNow = false; calm = null;
  const were = last.length;
  last = shelves.flatMap((s) => {
    const a = ammoOf(s, had);
    return a && noRoom(a) ? [{ id: s.id, price: s.shelf.price, back: 0, base: 0, at: played() ?? 0, ...a }] : [];
  });
  if (last.length || were || changed) keep();
}
/** The shelf it was for, now known (shopsales.ts soldHooks). True: nothing could come, so its rupees come back, and after a
 *  load the shelf's item is not given in its place. */
export function ammoSold(id: string): boolean {
  const p = last.find((x) => x.id === id), were = last.length;
  last = [];
  if (p) {
    // (sold again: a payment of its own, in a play that has not the one before)
    all = [...all.filter((x) => x.id !== id), p];
    inPurse = inPurse.filter((r) => r.id !== id);
  }
  if (were) keep();
  return !!p;
}

function step(t: number): void {
  if (saving > 0) saving -= t;
  if (picked > 0) picked -= t;
  if (!all.length && !last.length && !inPurse.length && !put && !changed) return;
  const st = state();
  if (st.loading || (st.mode !== "play" && st.mode !== "movie")) { calm = null; return; }
  lookAtClock();
  if (changed) keep();
  let visit = false;
  try { visit = !loadedNow && flags.has(VISIT) && !!flags.get(VISIT); } catch { visit = false; }
  const free = st.mode === "play" && !visit;
  if (put) lookAtPurse(t, free);
  if (!free) { if (!loadedNow) came(); calm = null; return; }
  settle();
  calm ??= time.now();
  if (time.now() - calm < (loadedNow ? LOAD_CALM_MS : CALM_MS)) return;
  calm = null;   // (what cannot be read or written now: looked at again a second later)
  if (saving <= 0 && picked <= 0 && !put) giveBack();
}

export function startAmmoPaid(): void {
  if (started) return;
  started = true;
  load();
  seedLoaded.on(load);
  saveWriting.on(() => { saving = SAVING; });
  seedGranted.on((e) => { if (/^(Obj|Item)_Rupee_/.test(e.item)) picked = PICKED; });
  seedUpdate.on(({ dt }) => step(ticks(dt)));
}
