import { trackReceipts } from "./pickmarks.ts";
import { earnedPickup, grantPrize as grant, grantResolved, onItsWay, startOnWay } from "./holders.ts";
// Stage B: a Gold Skulltula's pick-up taken gives the seed's item. Each pick-up is an item() of the mod's own, a copy of
// the token (declare_drops.ts): when Link takes one, the pouch adds it under its own name, and once its get scene is
// over it is taken back and the seed's item granted. Its pouch names the item itself as what the pouch adds
// (drops.ts pouchSets: PouchActor), so the game may add the item in its place: then nothing is left to do here.

import { flags, state, update } from "longshot/game";
import { LAKE_TAKEN } from "./lake.ts";
import { checksReset, granted, held, remove } from "longshot/items";
import { despawn, info, list, spawned } from "longshot/actors";
import player from "longshot/player";
import { save } from "longshot/storage";
import { saveOfAnotherSeed } from "./saveguard.ts";
import { has } from "longshot";
import log from "longshot/log";
import { startLooseLift } from "./loosespin.ts";
import { LOOKS_DONE, LOOKS_WAITING, LookTakes, PAY_AFTER, type LookPlace } from "./lookswap.ts";
import { PaidChecks } from "./paidchecks.ts";
import { ticks } from "./playclock.ts";
import { keepRecord, putSave, recordOf } from "./saveseed.ts";
import { afterBagRemoval, givesOf, levelAtPayment, levelForFind, resolveFound } from "./progressive.ts";
import { familyOf, level, tierOf } from "./families.ts";
import { banner } from "./swaps.ts";
import { givable } from "./ammo.ts";
import { MAGIC_ITEMS } from "./checks.ts";
import { progressiveWords } from "./progressivewords.ts";
import { givesContainers } from "./hearts.ts";
import { grantCount } from "./keys.ts";
import { PICKUP_BASE, bagPickup, lookGameName, pickupGameName, skullFindLevel, standInNotice, standInOf, usesSkullScene } from "./drops.ts";
import { notify } from "longshot/ui";
import { tellGot } from "./gotnotice.ts";
import { potKey, potPickOf } from "./pots.ts";
import type { PotPay } from "./potplay.ts";
import { TRIFORCE_ITEM } from "./triforce.ts";
import { seedChecked, seedGranted, seedLoaded, seedUpdate } from "./seedplay.ts";

/** A grant's options for an item: a key ring's keys at once (keys.ts), and the grant's key. */
const opts = (item: string, key?: string): { key?: string; count?: number } =>
  ({ ...(key ? { key } : {}), ...(grantCount(item) > 1 ? { count: grantCount(item) } : {}) });

/** Whether a notice of ours follows an item taken, `give` granted for the seed's `item`. Its own get window has said it
 *  already when Link had one (`seen`; bug 1101, owner approved 2026-12-26). Still said: another item than the window's; one
 *  that comes in steps, for the window's words are made before the step is known; and a pick-up in the token's scene, which
 *  shows the token's words (drops.ts TOKEN_SCENE). */
export function toldAfter(give: string, item: string, seen: boolean): boolean {
  return !seen || give !== item || progressiveWords(item) !== undefined || MAGIC_ITEMS.has(item) || (!usesSkullScene(item) && item !== PICKUP_BASE);
}
/** Whether a scene is up: a get window is one for state(), from before the take is told until it closes. */
/** Whether a scene seen at play frame `frame` is the get window of a take of frame `at` (play frames: a scene counts none).
 *  Its window opens at once; a take that waits longer to be paid must not count another scene as its own. */
export const itsWindow = (at: number, frame: number): boolean => frame - at < PAY_AFTER;
const inScene = (): boolean => { try { return state().mode === "movie"; } catch { return false; } };

/** The save's list of the Gold Skulltulas and the pieces' looks paid, by their placements' ids (paidchecks.ts). */
export const PICKS_PAID = "picksPaid";

/** The grant's key of a stand-in's item (drops.ts STAND_INS) taken from a pick-up: one per seed and item. */
export const standInKey = (seed: string, item: string): string => `pick:${seed}:${item}`;

/** A pick-up's number from its game name ("Obj_M6c0221f4_Pick15" -> 15), or null. */
export function pickOf(name: string): number | null {
  const m = /^[A-Za-z]+_M[0-9a-f]{8}_Pick(\d+)$/.exec(name);
  return m ? Number(m[1]) : null;
}

/** A piece's look's number from its game name ("Obj_M6c0221f4_Look3" -> 3), or null. */
export function lookOf(name: string): number | null {
  const m = /^[A-Za-z]+_M[0-9a-f]{8}_Look(\d+)$/.exec(name);
  return m ? Number(m[1]) : null;
}

/** The seed's item a granted name owes: a pick-up's (`items`, by number) or a look's (`looks`); undefined: none of
 *  these, null: one the plan has no item for. */
export function owedFor(name: string, items: readonly string[], looks: readonly string[]): string | null | undefined {
  const k = pickOf(name);
  if (k !== null) return items[k] ?? null;
  const l = lookOf(name);
  if (l !== null) return looks[l] ?? null;
  return undefined;
}

/** Starts the swap: `items` is the plan's pick-ups' items by number (dropsByName(plan).pickups), `looks` the pieces'
 *  looks' (dropsByName(plan).looks), taken once per save at each of `places` (lookswap.ts); `healGuard` swaps.ts's. */
export function startPickSwaps(items: readonly string[], looks: readonly string[] = [], places: readonly LookPlace[] = [],
  seed = "", healGuard: (name: string) => void = () => {}, announce: (item: string) => void = banner,
  liftWrites?: Parameters<typeof startLooseLift>[2], sources: readonly string[] = [], givePickup: typeof grant = grant,
  pots: PotPay | null = null): void {
  startOnWay();
  startLooseLift(looks, places, liftWrites);
  let checkNames = true;
  seedLoaded.on(() => { checkNames = true; });
  // (`pot`: Pot shuffle, the pot a pot's pick-up pays (potplay.ts), null when every pot of its kind is done; pots.ts)
  const owed: { name: string; count: number; item: string; at: number; before?: number; gives?: number; removal?: string; ready?: () => boolean; behind?: string; pot?: string | null; left?: true; seen?: boolean }[] = [];
  /** the last take, a pick-up's or a look's: a scene that opens before its pay is its window, not an earlier take's */
  let last: { seen?: boolean } | null = null, lastAt = 0;
  let frame = 0;
  // A grant may finish after another pickup was queued. Consult its tier at
  // payment, not at pickup. A late promise must never affect a different save.
  let confirmed = new Map<number, number>();
  let delivering = new Map<number, string>();
  // Longshot journals what it was asked to give, but hasn't seen the pickups
  // not paid yet. Remember them in this slot's mod data from the take on
  // (bug 663: only those behind another of their family were, and a save made
  // at a take and loaded again had the place done and its item never asked for).
  // (`left`: taken up again after a load. What Link had at its take is no measure any more: progressive.ts "proxy")
  const waitingKey = "waitingPickups";
  function keepWaiting() {
    const rows = owed.map(o => ({
      name: o.name, item: o.item, ...(o.behind ? { behind: o.behind } : {}),
      ...(o.count !== 1 ? { count: o.count } : {}), source: o.pot !== undefined ? "" : sources[pickOf(o.name)!] ?? "",
      ...(o.pot !== undefined ? { pot: o.pot } : {}),
    }));
    if (saveOfAnotherSeed()) return;   // (another seed's save: its records left as they are. saveguard.ts)
    try { putSave(waitingKey, JSON.stringify({ seed, rows })); }
    catch (e) { log.warn("pick-ups: cannot store waiting pickups: " + String(e)); }
  }
  function restoreWaiting() {
    try {
      const raw = saveOfAnotherSeed() ? null : save.get(waitingKey);
      if (typeof raw !== "string") return;
      const data = JSON.parse(raw);
      if (data?.seed !== seed || !Array.isArray(data.rows)) return;
      const seen = new Set<number>();
      for (const row of data.rows) {
        if (typeof row?.name !== "string" || !(row.behind === undefined || typeof row.behind === "string")) continue;
        const count = Number.isInteger(row.count) && row.count > 0 ? row.count : 1;
        const strayed = row.behind !== undefined && (familyOf(row.behind) < 0 || familyOf(row.behind) !== familyOf(row.item));
        // (a pot's pick-up: its kind's item and the pot it pays, as kept)
        const potK = pots ? potPickOf(row.name) : null;
        if (potK !== null) {
          if (pots!.item(potK) !== row.item || strayed ||
              !(row.pot === null || typeof row.pot === "string")) continue;
          owed.push({ name: row.name, item: row.item, count, at: frame, behind: row.behind, left: true, pot: row.pot });
          // (else its pay counts as the save before's, and the pot stayed not done. A done pot's row too: its pick-up's copy
          //  is in the bag still, to be taken back)
          if (row.pot !== null) pots!.took(row.pot);
          continue;
        }
        const index = pickOf(row.name);
        if (index === null || !items[index] || items[index] !== row.item || seen.has(index) ||
            (sources[index] ?? "") !== row.source || strayed) continue;
        seen.add(index);
        owed.push({ name: row.name, item: row.item, count, at: frame, behind: row.behind, left: true });
      }
    } catch (e) { log.warn("pick-ups: cannot restore waiting pickups: " + String(e)); }
  }
  restoreWaiting();
  const late = has("content.item.lateName");
  // (the looks taken at no place near Link, by look: the paid ones whose place is not known yet, the numbers of the keys
  //  asked, and the items Longshot gave again whose takes the save lacks: lookswap.ts LookDeps.far)
  // (kept with the save: loaded before the game marks the place, its item was paid a second time by the place's key. A
  //  save of a build before this record has none: a key of its own answered "known" is passed over, and such a take's
  //  place may be paid once more)
  const strays = new Map<number, number>(), farUsed = new Map<number, Set<number>>(), credit = new Map<number, number>();
  const STRAYS = "looksStray";
  function keepStrays(): void { try { keepRecord(STRAYS, [...farUsed].map(([k, n]) => [k, strays.get(k) ?? 0, [...n], credit.get(k) ?? 0])); } catch (e) { log.warn(`looks: the paid ones of no known place not kept: ${e}`); } }
  function loadStrays(): void {
    strays.clear();
    farUsed.clear();
    credit.clear();
    try {
      const v = recordOf(STRAYS);
      if (Array.isArray(v)) for (const row of v as unknown[])
        if (Array.isArray(row) && looks[row[0] as number] && Number.isInteger(row[1]) && Array.isArray(row[2])) {
          const k = row[0] as number;
          if (row[1] as number > 0) strays.set(k, row[1] as number);
          farUsed.set(k, new Set((row[2] as unknown[]).filter((n): n is number => Number.isInteger(n))));
          if (Number.isInteger(row[3]) && row[3] as number > 0) credit.set(k, row[3] as number);
        }
    } catch (e) { log.warn(`looks: the paid ones of no known place not read: ${e}`); }
  }
  loadStrays();
  /** The place of one of them is known now. */
  function useStray(k: number): void {
    const n = strays.get(k) ?? 0;
    if (n > 1) strays.set(k, n - 1); else strays.delete(k);
    keepStrays();
  }
  // (its own calls `far` and `paid` ask it back; with none, which is a plan with no look, no place counts as done by it)
  const takes: LookTakes | null = looks.length ? new LookTakes({
    seed, places, items: looks,
    load: () => { try { return saveOfAnotherSeed() ? null : save.get(LOOKS_DONE); } catch { return null; } },
    keep: (v) => { try { if (!saveOfAnotherSeed()) putSave(LOOKS_DONE, v); } catch (e) { log.warn(`looks: the done places not kept: ${e}`); } },
    waiting: () => { try { return recordOf(LOOKS_WAITING); } catch { return null; } },
    keepWaiting: (v) => { try { keepRecord(LOOKS_WAITING, v); } catch (e) { log.warn(`looks: the takes not paid yet not kept: ${e}`); } },
    nameOf: (k) => lookGameName(k, late),
    // (a look the plan gives no place at all: one take of it, as before)
    far: (k) => ({ used: farUsed.get(k) ?? new Set(), unplaced: strays.get(k) ?? 0, credit: credit.get(k) ?? 0, open: places.some((p) => p.look === k)
      ? places.filter((p) => p.look === k && !paid.isPaid(p.id) && !takes?.isDone(p)).length : 1 }),
    farUsed: (k, n) => { farUsed.set(k, (farUsed.get(k) ?? new Set()).add(n)); keepStrays(); },
    farCredit: (k, by) => { credit.set(k, Math.max(0, (credit.get(k) ?? 0) + by)); keepStrays(); },
    givenAgain: (place) => { log.info(`looks: ${place.id}: its item given again after the load`); paid.mark(place.id); },
    farFound: (place) => { useStray(place.look); paid.mark(place.id); },
    paid: (place, k) => {
      if (place) { paid.mark(place.id); return; }
      // (taken at no place near Link: which of its places it was only the game's flags say)
      // (one take is one place: another of them done and unpaid is another take's)
      const its = places.find((p) => p.look === k && !paid.isPaid(p.id) && placed(p.id));
      if (its) { paid.mark(its.id); takes?.found(its); }
      // (the game may mark it a moment later: the next of them found done is that one)
      else strays.set(k, (strays.get(k) ?? 0) + 1);
      keepStrays();
    },
    lakeTaken: () => { if (flags.has(LAKE_TAKEN)) flags.set(LAKE_TAKEN, 1); },
    grant: (item, key, confirm, _left, known, seen = false) => {
      // (Progressive items: the family's next, progressive.ts; the look's get scene named the piece, so the banner)
      // (a look puts nothing of a family in the bag, so what he has now is what he had: by the lowest of the last 3 s a
      //  person's gift or a sale just before it was taken for its own. bug 1004)
      const found = resolveFound(item, "proxy"), give = found && givable(found);
      if (!give) { log.info(`looks: ${item} (${key}): nothing more of its family to give`); confirm?.(); return; }
      void onItsWay(give, opts(give, key), grantResolved(give, opts(give, key))).then((r) => {
        log.info(`looks: ${give} (${key}): ${String(r)}`);
        if (r === "known" && known) { known(); return; }
        finishLook(r, give, item, confirm, announce, seen);
      },
        (e) => log.warn(`looks: ${give} not granted: ${e}`));
    },
    held: (name) => held(name),
    remove: (name) => remove(name),
    despawn: (actor) => despawn(actor as never, { respawn: false }),
    healGuard, log: (x) => log.info(x),
  }) : null;
  const where = (): { map: string | null; link: { x: number; y: number; z: number } | null } => {
    let map: string | null = null;
    try { map = state().map; } catch { map = null; }
    return { map, link: player.state()?.position ?? null };
  };
  // (those taken in the very moment of a save, which has no note of them: paidchecks.ts. A place its look's own record has
  //  as paid is one, so a save from before this list is read right. Not a Triforce Piece or a Heart Container the mod
  //  counts by its check: nothing is granted for one)
  // (nor a plain dungeon item's copy: its pouch adds the game's own item, drops.ts TOKEN_SCENE, told by that name and never
  //  to us, so one done and "not paid" is in the bag already: paid after a load it was there twice)
  const pickOfSource = new Map<string, number>();
  sources.forEach((s, k) => { if (/^[0-9a-f]{16}$/.test(s) && items[k] && !byItsCheck(items[k]!) && usesSkullScene(items[k]!) && !pickOfSource.has(s)) pickOfSource.set(s, k); });
  // (a Skulltula's blue rupee, drops.ts blueRupees, is its place's too: the arrows' pick-up comes first and stands for both)
  const placeOf = new Map(places.filter((p) => looks[p.look] && !byItsCheck(looks[p.look]!)).map((p) => [p.id, p]));
  trackReceipts(seed, pickOfSource.keys(), placeOf.keys());
  const paid = new PaidChecks({
    ids: [...new Set([...pickOfSource.keys(), ...placeOf.keys()])],
    done: placed,
    many: (ids) => flags.placements(ids),
    pending: (id) => owed.some((o) => o.pot === undefined && pickOfSource.has(id) && sources[pickOf(o.name) ?? -1] === id) ||
      (placeOf.has(id) && !!takes && (takes.waitsAt(id) || takes.isDone(placeOf.get(id)!))),
    load: () => recordOf(PICKS_PAID),
    keep: (ids) => { try { keepRecord(PICKS_PAID, ids); } catch (e) { log.warn(`pick-ups: the paid ones not kept: ${e}`); } },
    unheard: () => !saveOfAnotherSeed(),
    lost: (id) => {
      const k = pickOfSource.get(id);
      if (k === undefined) {
        const place = placeOf.get(id)!, k = place.look, back = (strays.get(k) ?? 0) <= 0;
        if (!back || (credit.get(k) ?? 0) > 0) {
          if (back) { credit.set(k, credit.get(k)! - 1); keepStrays(); } else useStray(k);
          paid.mark(id);
          takes?.found(place);
          log.info(`looks: ${id}: ${back ? "its item given again after the load" : "the look taken away from every place"}, paid already: nothing more given`);
        } else takes?.lost(place);
        return;
      }
      owed.push({ name: pickupGameName(k, late), count: 1, item: items[k]!, at: frame, left: true, behind: delivering.get(familyOf(items[k]!)) });
      keepWaiting();
    },
    log: (text) => log.info(`pick-ups: ${text}`),
  });
  checksReset.on(() => paid.reset());
  seedChecked.on((e) => paid.checked(e.id));
  seedLoaded.on(() => { confirmed = new Map(); delivering = new Map(); owed.length = 0; loadStrays(); restoreWaiting(); takes?.reload(); paid.loaded(); last = null; });
  if (takes) {
    // (a look made again, a map reload: taken out when its place is done in this save)
    spawned.on((e) => {
      const k = lookOf(e.file);
      if (k === null) return;
      const p = info(e.actor)?.position ?? null;
      takes.spawned(e.actor, k, where().map, p);
    });
    // (and those of a map already there: a save loaded while the start's check ran)
    try {
      if (places.some((p) => takes.isDone(p))) for (const a of list({})) {
        const k = lookOf(a.file);
        if (k !== null) takes.spawned(a.actor, k, where().map, a.position ?? null);
      }
    } catch (e) { log.warn(`looks: those in the map already not looked at: ${e}`); }
  }
  seedGranted.on((e) => {
    if (takes && e.mod && e.key && e.reason === "script" && e.currentSave !== false) takes.given(e.key);
    if (!pickTold(e)) return;
    const l = lookOf(e.item);
    if (l !== null && takes) { const w = where(); takes.taken(e.item, l, w.map, w.link); last = takes.newest(); lastAt = frame; if (last && inScene()) last.seen = true; return; }
    // (Pot shuffle: a pot's pick-up, one a kind of item; the pot it pays is the one broken before it, potplay.ts)
    const potK = pots ? potPickOf(e.item) : null;
    if (potK !== null) {
      const it = pots!.item(potK);
      if (!it) { log.warn(`pick-ups: ${e.item} taken, which the plan has no pot item for`); return; }
      const pot = pots!.take(potK);
      const behind = delivering.get(familyOf(it));
      owed.push({ name: e.item, count: e.count, item: it, at: frame, before: levelForFind(it), gives: givesOf(it), behind, pot, seen: inScene() });
      last = owed.at(-1)!; lastAt = frame;
      keepWaiting();
      log.info(`pick-ups: ${e.item} taken (${e.reason}): ${it} owed for pot ${pot ?? "none (every pot of its kind done)"}`);
      return;
    }
    const item = owedFor(e.item, items, looks);
    if (item === undefined) return;
    if (!item) { log.warn(`pick-ups: ${e.item} taken, which the plan has no item for`); return; }
    // (Progressive items: what Link had of the item's family before the take, for the tier it gives: progressive.ts)
    const behind = delivering.get(familyOf(item));
    owed.push({ name: e.item, count: e.count, item, at: frame, before: levelForFind(item), gives: givesOf(item), behind, seen: inScene() });
    last = owed.at(-1)!; lastAt = frame;
    keepWaiting();
    log.info(`pick-ups: ${e.item} taken (${e.reason}): ${item} owed`);
  });
  seedUpdate.on(({ dt }) => {
    const st = state();
    if (st.loading || st.mode === "loading" || st.mode === "title") paid.loading();
    if (st.mode === "movie" && !st.loading && last && itsWindow(lastAt, frame)) last.seen = true;
    if (st.mode !== "play" || st.loading) return;
    if (checkNames) {
      checkNames = false;
      try {
        const warning = checkPickupNames({ get: (key) => save.get(key), set: putSave }, has("content.item.lateName"));
        if (warning) {
          log.warn(warning);
          notify(warning, { key: "way2-pickup-names", seconds: 12 });
        }
      } catch (e) { log.warn("Cannot check this save's pickup names: " + String(e)); }
    }
    frame++;
    paid.step(ticks(dt));
    if (takes) {
      takes.step();
      const paid = takes.pay();
      // (the look still standing where it was taken, w2b10: taken out of the map)
      if (paid) for (const a of list({ near: { position: { x: paid.at[0], y: paid.at[1], z: paid.at[2] }, within: 2 }, limit: 16 })) {
        const k = lookOf(a.file ?? "");
        if (k !== null) takes.spawned(a.actor, k, st.map, a.position ?? null);
      }
    }
    // (paid PAY_AFTER frames in play after the take: the pouch's count shows a give or a take a frame late, Longshot
    //  #3644, so the pick-up is taken back by what is held then, and remove()'s answer is only said)
    // Do not choose the next tier until the preceding pickup resolves.
    // A slow save must not block an unrelated family.
    const next = owed.findIndex(o => {
      const f = familyOf(o.item);
      if (delivering.has(f)) return false;
      if (!o.behind) return true;
      const target = tierOf(o.behind) + 1;
      return (confirmed.get(f) ?? 0) >= target || level(f, k => held(k) ?? 0) >= target;
    });
    if (next < 0 || frame - owed[next].at < PAY_AFTER) return;
    const ready = owed[next].ready;
    if (ready && !ready()) return;
    const [o] = owed.splice(next, 1);
    const held_ = o.removal ?? takeBack(o);
    // A pickup with a native bag name still counts as that upgrade on the removal frame.
    // Preserve the original level and let the pouch settle before resolving the reward.
    if (bagPickup(o.item) && !o.removal) {
      owed.unshift({ ...o, at: frame, removal: held_, ready: afterBagRemoval() });
      return;
    }
    // (from here on it is asked for or has nothing to give, in this very frame: its note goes)
    keepWaiting();
    if (o.pot === undefined) { const s = sources[pickOf(o.name) ?? -1]; if (s) paid.mark(s); }
    // (a pot's pick-up with no pot to pay: a done pot that came back with it, or every pot of its kind done: taken back,
    //  nothing given; pots.ts PotOwed)
    if (o.pot === null) {
      log.info(`pick-ups: ${o.name}: no pot of its kind left to pay, nothing given (${held_})`);
      return;
    }
    // (an item the game has no item actor of: its pick-up a stand-in's (drops.ts STAND_INS), the real item granted
    //  once, by its key: a second take of the pick-up (a reload before the save) gives nothing more)
    const stand = saveOfAnotherSeed() ? null : standInOf(o.item);   // (none into another seed's save: saveguard.ts)
    if (stand) {
      const key = standInKey(seed, o.item);
      void onItsWay(stand.gives, { key }, grant(stand.gives, { key })).then((r) => {
        log.info(`pick-ups: ${stand.gives} for ${o.name} (${o.item}, key ${key}): ${String(r)} (${held_})`);
        if (o.pot && (r === "given" || r === "known")) pots?.paid(o.pot);
        if (r !== "given" || o.item === TRIFORCE_ITEM || o.seen) return;   // (the hunt says its own count, triforcewin.ts)
        const words = standInNotice(o.item);
        try { tellGot(words, 6); } catch { /* (no HUD now) */ }
        log.info(`pick-ups: notice "${words}"`);
      }, (e) => log.warn(`pick-ups: ${stand.gives} for ${o.name} not granted: ${e}`));
      return;
    }
    // (Progressive items: the family's next for what Link had before the take and the upgrades of its family told
    //  since, whoever gave them: a found bag counted as come already by a chest's, a person's or a gift's, and its step was
    //  lost, bugs 1013 and 1015. The get scene named the seed's item)
    const family = familyOf(o.item);
    const session = confirmed;
    const found = resolveFound(o.item, o.left ? "proxy" : skullFindLevel(o.item, levelAtPayment(o.item, o.before, o.gives ?? 0)));
    const give = found && givable(found);
    if (!give) {
      if (o.pot) pots?.paid(o.pot);
      log.info(`pick-ups: ${o.item} for ${o.name}: nothing more of its family to give (${held_})`); return;
    }
    let key: string;
    if (o.pot) key = potKey(seed, o.pot);   // (a pot's: its own key, so a pot that came back never gives twice)
    else {
      const index = pickOf(o.name);
      if (index === null) return;
      key = `skull:${seed}:${sources[index] || index}`;
    }
    const pending = delivering;
    if (family >= 0) {
      pending.set(family, give);
      let changed = false;
      for (const later of owed) if (familyOf(later.item) === family) {
        later.behind = give;
        changed = true;
      }
      if (changed) keepWaiting();
    }
    void onItsWay(give, opts(give, key), earnedPickup(give, opts(give, key), givePickup)).then((r) => {
      pending.delete(family);
      log.info(`pick-ups: ${give} for ${o.name}: ${String(r)} (${held_})`);
      if (o.pot && (r === "given" || r === "known")) pots?.paid(o.pot);
      // (it was given before, or is not coming: what waits behind it must not wait for a tier that never comes)
      if (r !== "given") for (const later of owed) if (later.behind === give) later.behind = undefined;
      if (r === "given" && session === confirmed) {
        if (family >= 0 && familyOf(give) === family)
          session.set(family, Math.max(session.get(family) ?? 0, tierOf(give) + 1));
        if (toldAfter(give, o.item, !!o.seen)) announce(give);
      }
    },
      (e) => {
        pending.delete(family);
        log.warn(`pick-ups: ${give} for ${o.name} not granted: ${e}`);
      });
  });
}

function takeBack(o: { name: string; count: number }): string {
  let h: number | null = null, asked = false;
  try { h = held(o.name); } catch { h = null; }
  // (the count taken is the take's own, never what held() says: w2b11 read 21 held of Pick16, a copy of the token,
  //  which may count what its pouch category holds, not the pick-up)
  try { if (h === null || h > 0) asked = remove(o.name, { count: Math.max(1, Math.min(999, o.count)) }); } catch (e) { log.warn(`pick-ups: ${o.name} not taken back: ${e}`); }
  return `the pick-up held ${h ?? "?"}${h === 0 ? "" : asked ? ", its take asked" : ", its take refused"}`;
}

/** Whether a `granted` can be a pick-up of this save's: the game's own, and not one of the save played before, told after
 *  another was loaded (Longshot says so: the checks page, the pots and the upgrades asked it already). */
export const pickTold = (e: { mod: string | null; currentSave?: boolean }): boolean => !e.mod && e.currentSave !== false;

/** Whether the game's own flag of a placement says it is done. */
function placed(id: string): boolean { try { return flags.placement(id) === true; } catch { return false; } }
/** An item no grant gives: its check itself counts (triforce.ts, hearts.ts; holders.ts grantPrize). */
function byItsCheck(item: string): boolean { return item === TRIFORCE_ITEM || (item === "Obj_Heart_Container" && givesContainers()); }

/** A confirmed location and a newly delivered prize are separate events. */
export function finishLook(r: string, give: string, item: string, confirm: (() => void) | undefined, tell: (item: string) => void, seen = false): void {
  if (r !== "given" && r !== "known") return;
  confirm?.();
  if (r === "given" && toldAfter(give, item, seen)) tell(give);
}

// Remember the original mode, even when a different runtime opens this slot.
export function checkPickupNames(store: { get(key: string): unknown; set(key: string, value: string): unknown },
    late: boolean): string | null {
  const key = "pickupNames", prefix = late ? "Zed" : "Obj";
  const original = store.get(key);
  if (original == null) store.set(key, prefix);
  else if (original !== prefix)
    return "This save used different pickup names. Return to its original Longshot build before saving.";
  return late ? null : "This older Longshot build can give Ice Arrows early. Use nightly 1587 with a new save.";
}
