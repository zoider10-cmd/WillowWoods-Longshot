import { grantPrize as grant, grantResolved } from "./holders.ts";
// Stage B: a Gold Skulltula's pick-up taken gives the seed's item. Each pick-up is an item() of the mod's own, a copy of
// the token (declare_drops.ts): when Link takes one, the pouch adds it under its own name, and once its get scene is
// over it is taken back and the seed's item granted. Its pouch names the item itself as what the pouch adds
// (drops.ts pouchSets: PouchActor), so the game may add the item in its place: then nothing is left to do here.
// share/research-2026-12-12/way2-pickup-grant.md.

import { flags, state, update } from "longshot/game";
import { LAKE_TAKEN } from "./lake.ts";
import { granted, held, remove } from "longshot/items";
import { despawn, info, list, spawned } from "longshot/actors";
import player from "longshot/player";
import { save } from "longshot/storage";
import { has } from "longshot";
import log from "longshot/log";
import { startLooseLift } from "./loosespin.ts";
import { LOOKS_DONE, LookTakes, PAY_AFTER, type LookPlace } from "./lookswap.ts";
import { afterBagRemoval, levelForFind, resolveFound } from "./progressive.ts";
import { familyOf, level, tierOf } from "./families.ts";
import { banner } from "./swaps.ts";
import { grantCount, isNamed } from "./keys.ts";
import { bagPickup, skullFindLevel, standInNotice, standInOf } from "./drops.ts";
import { notify } from "longshot/ui";

/** A grant's options for an item: a key ring's keys at once (keys.ts), and the grant's key. */
const opts = (item: string, key?: string): { key?: string; count?: number } =>
  ({ ...(key ? { key } : {}), ...(grantCount(item) > 1 ? { count: grantCount(item) } : {}) });

// Older runtimes reject unknown options before enqueuing the reward.
// Never retry an unrelated failure or change the pickup's key.
async function earnedPickup(item: string, options: Parameters<typeof grant>[1], send: typeof grant) {
  // Replaying a selected tier through the event rules can turn Medium back into Small.
  const earned = { ...options, follow: true };
  if (familyOf(item) >= 0) {
    const resolved = { ...earned, exact: true };
    try { return await send(item, resolved); }
    catch (e) {
      if (!/\b(exact|follow)\b/i.test(String(e))) throw e;
      log.info("pick-ups: this runtime cannot preserve exact upgrade tiers on replay");
    }
  }
  try { return await send(item, earned); }
  catch (e) {
    if (!/\bfollow\b/i.test(String(e))) throw e;
    log.info("pick-ups: this runtime uses slot-bound grants");
    return send(item, options);
  }
};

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
  liftWrites?: Parameters<typeof startLooseLift>[2], sources: readonly string[] = [], givePickup: typeof grant = grant): void {
  startLooseLift(looks, places, liftWrites);
  let checkNames = true;
  save.loaded.on(() => { checkNames = true; });
  const owed: { name: string; count: number; item: string; at: number; before?: number; removal?: string; ready?: () => boolean; behind?: string }[] = [];
  let frame = 0;
  // A grant may finish after another pickup was queued. Consult its tier at
  // payment, not at pickup. A late promise must never affect a different save.
  let confirmed = new Map<number, number>();
  let delivering = new Map<number, string>();
  // Longshot journals the delivery in flight, but hasn't seen the pickups
  // waiting behind it. Remember only those, in this slot's mod data.
  const waitingKey = "waitingPickups";
  function keepWaiting() {
    const rows = owed.filter(o => o.behind).map(o => ({
      name: o.name, item: o.item, behind: o.behind, source: sources[pickOf(o.name)!] ?? "",
    }));
    try { save.set(waitingKey, JSON.stringify({ seed, rows })); }
    catch (e) { log.warn("pick-ups: cannot store waiting pickups: " + String(e)); }
  }
  function restoreWaiting() {
    try {
      const raw = save.get(waitingKey);
      if (typeof raw !== "string") return;
      const data = JSON.parse(raw);
      if (data?.seed !== seed || !Array.isArray(data.rows)) return;
      const seen = new Set<number>();
      for (const row of data.rows) {
        if (typeof row?.name !== "string" || typeof row.behind !== "string") continue;
        const index = pickOf(row.name);
        if (index === null || !items[index] || items[index] !== row.item || seen.has(index) ||
            (sources[index] ?? "") !== row.source || familyOf(row.behind) < 0 ||
            familyOf(row.behind) !== familyOf(row.item)) continue;
        seen.add(index);
        owed.push({ name: row.name, item: row.item, count: 1, at: frame, behind: row.behind, before: tierOf(row.behind) + 1 });
      }
    } catch (e) { log.warn("pick-ups: cannot restore waiting pickups: " + String(e)); }
  }
  restoreWaiting();
  const takes = looks.length ? new LookTakes({
    seed, places, items: looks,
    load: () => { try { return save.get(LOOKS_DONE); } catch { return null; } },
    keep: (v) => { try { save.set(LOOKS_DONE, v); } catch (e) { log.warn(`looks: the done places not kept: ${e}`); } },
    lakeTaken: () => { if (flags.has(LAKE_TAKEN)) flags.set(LAKE_TAKEN, 1); },
    grant: (item, key, confirm) => {
      // (Progressive items: the family's next, progressive.ts; the look's get scene named the piece, so the banner)
      const give = resolveFound(item);
      if (!give) { log.info(`looks: ${item} (${key}): nothing more of its family to give`); confirm?.(); return; }
      void grantResolved(give, opts(give, key)).then((r) => {
        log.info(`looks: ${give} (${key}): ${String(r)}`);
        finishLook(r, give, item, confirm, banner);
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
  save.loaded.on(() => { confirmed = new Map(); delivering = new Map(); owed.length = 0; restoreWaiting(); takes?.reload(); });
  if (takes) {
    // (a look made again, a map reload: taken out when its place is done in this save)
    spawned.on((e) => {
      const k = lookOf(e.file);
      if (k === null) return;
      const p = info(e.actor)?.position ?? null;
      takes.spawned(e.actor, k, where().map, p);
    });
  }
  granted.on((e) => {
    if (e.mod) return;
    const l = lookOf(e.item);
    if (l !== null && takes) { const w = where(); takes.taken(e.item, l, w.map, w.link); return; }
    const item = owedFor(e.item, items, looks);
    if (item === undefined) return;
    if (!item) { log.warn(`pick-ups: ${e.item} taken, which the plan has no item for`); return; }
    // (Progressive items: what Link had of the item's family before the take, for the tier it gives: progressive.ts)
    const behind = delivering.get(familyOf(item));
    owed.push({ name: e.item, count: e.count, item, at: frame, before: levelForFind(item), behind });
    if (behind) keepWaiting();
    log.info(`pick-ups: ${e.item} taken (${e.reason}): ${item} owed`);
  });
  update.on(() => {
    const st = state();
    if (st.mode !== "play" || st.loading) return;
    if (checkNames) {
      checkNames = false;
      try {
        const warning = checkPickupNames(save, has("content.item.lateName"));
        if (warning) {
          log.warn(warning);
          notify(warning, { key: "way2-pickup-names", seconds: 12 });
        }
      } catch (e) { log.warn("Cannot check this save's pickup names: " + String(e)); }
    }
    frame++;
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
    // (an item the game has no item actor of: its pick-up a stand-in's (drops.ts STAND_INS), the real item granted
    //  once, by its key: a second take of the pick-up (a reload before the save) gives nothing more)
    const stand = standInOf(o.item);
    if (stand) {
      const key = standInKey(seed, o.item);
      void grant(stand.gives, { key }).then((r) => {
        log.info(`pick-ups: ${stand.gives} for ${o.name} (${o.item}, key ${key}): ${String(r)} (${held_})`);
        if (r !== "given") return;
        const words = standInNotice(o.item);
        try { notify(words, { key: "way2-swap-item", seconds: 6 }); } catch { /* (no HUD now) */ }
        log.info(`pick-ups: notice "${words}"`);
      }, (e) => log.warn(`pick-ups: ${stand.gives} for ${o.name} not granted: ${e}`));
      return;
    }
    // (Progressive items: the family's next for what Link had before the take; the get scene named the seed's item)
    const family = familyOf(o.item);
    const session = confirmed;
    const give = resolveFound(o.item, skullFindLevel(o.item, o.before, session.get(family)));
    if (!give) {
      if (o.behind) keepWaiting();
      log.info(`pick-ups: ${o.item} for ${o.name}: nothing more of its family to give (${held_})`); return;
    }
    const index = pickOf(o.name);
    if (index === null) return;
    const key = `skull:${seed}:${sources[index] || index}`;
    const pending = delivering;
    if (family >= 0) {
      pending.set(family, give);
      let changed = !!o.behind;
      for (const later of owed) if (familyOf(later.item) === family) {
        later.behind = give;
        changed = true;
      }
      if (changed) keepWaiting();
    }
    void earnedPickup(give, opts(give, key), givePickup).then((r) => {
      pending.delete(family);
      log.info(`pick-ups: ${give} for ${o.name}: ${String(r)} (${held_})`);
      if (r === "given" && session === confirmed) {
        if (family >= 0 && familyOf(give) === family)
          session.set(family, Math.max(session.get(family) ?? 0, tierOf(give) + 1));
        announce(give);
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

/** A confirmed location and a newly delivered prize are separate events. */
export function finishLook(r: string, give: string, item: string, confirm: (() => void) | undefined, tell: (item: string) => void): void {
  if (r !== "given" && r !== "known") return;
  confirm?.();
  if (r === "given" && (give !== item || isNamed(give))) tell(give);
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
