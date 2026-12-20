// Three of Willow Woods's quality-of-life settings (host/hos_main.c oot_pickup_qol, oot_infinite_ammo), ported from Way 1's
// src/qol.ts (Hookshot-longshot-mod/longshot-mod/willow-woods), through Longshot's mod API (by the MagicBeanDev team and
// Longshot's contributors):
// - Ammo pick-ups (rando_ammo_pickups): bombs, Deku Nuts, Deku Seeds, Deku Sticks and arrows picked up in the world
//   (lying there, or dropped by grass, pots and enemies). 1: at least 5 each. 2: the bag filled.
// - Rupees fill the wallet (rando_rupee_fill): a rupee picked up in the world fills the wallet.
// - Infinite ammo (rando_infinite_ammo): sticks, nuts, bombs, Bombchus, arrows and seeds are not used up: a count that
//   went down is made up again a moment later. Only what Link carries: a count of 0 is left.
// The game tells a mod each item that reaches the pouch (items.granted), by the name the game added it under: a
// pick-up's is its actor's (Obj_DekuNut, Obj_Rupee_Green), a chest's, a gift's or a shop's the item's (Item_DekuNut),
// which is how Willow Woods told them apart too. What a mod gives comes back with that mod's id on it (`mod`), and is
// passed over for pickup bonuses. A bag awarded as a prize can itself be a mod grant.
// Way 1 read the settings from its seed mod's data/qol.json; here they are the seed's fixed settings (fixed.ts
// cutSettings: not logic settings, the seed maker reads none of them), started with the seed in force (main.ts
// startDoor). Permissions: items.read (granted, held), items.grant, state.read (player.state, game.after) and storage
// (save.loaded), all held already.

import { after, update } from "longshot/game";
import { grant, granted, held } from "longshot/items";
import player from "longshot/player";
import { save } from "longshot/storage";
import log from "longshot/log";
import { MOD_ID } from "./fixed.ts";

export interface Ammo { ammoPickups: number; rupeeFill: boolean; infiniteAmmo: boolean }

/** A pick-up's name (its start; a bomb's whole name, so a Bombchu's pick-up is not one) and what it adds to. */
export const PICKUPS: readonly (readonly [string, string])[] = [
  ["Obj_Bomb", "Item_Bomb"], ["Obj_DekuNut", "Item_DekuNut"], ["Obj_DekuSeed", "Item_DekuSeed"],
  ["Obj_DekuStick", "Item_DekuStick"], ["Obj_ArrowBundle_", "Item_Arrow_Normal"],
];
/** What Infinite ammo keeps. */
export const KEPT = ["Item_Bomb", "Item_Arrow_Normal", "Item_DekuSeed", "Item_DekuStick", "Item_DekuNut", "Item_Bombchu"] as const;
const RUPEE = "Obj_Rupee_Green";   // (what the wallet counts: one rupee)
const RUPEE_START = "Obj_Rupee_";  // (a world rupee's pick-up, any colour; a gift's is Item_Rupee_*)
const FILL = 99;         // (more than any bag holds: the game keeps what the bag holds and no more)
const LOOK_EVERY = 15;   // (game frames between two looks at the counts: a quarter of a second at 60)
const FILL_AFTER = 0.3;  // (seconds of play from a rupee's pick-up to the wallet's fill)
// Way 1's oot_fill_note: earned bags can arrive empty. Wait for the game's own fill
// before measuring the shortfall. A first bag supplied alongside ammo is not a prize.
const BAG_PRIZES = new Map<string, [string, number]>([
  ["Item_StickBag_Small", ["Item_DekuStick", 10]], ["Item_StickBag_Medium", ["Item_DekuStick", 20]],
  ["Item_StickBag_Large", ["Item_DekuStick", 30]], ["Item_NutBag_Small", ["Item_DekuNut", 20]],
  ["Item_NutBag_Medium", ["Item_DekuNut", 30]], ["Item_NutBag_Large", ["Item_DekuNut", 40]],
]);

/** Only these two first bags hang in the chest scene. Their ammunition
 * creates the native Small bag and has a working pickup scene. */
export function chestAmmo(bag: string): readonly [string, number] | undefined {
  return bag === "Item_StickBag_Small" || bag === "Item_NutBag_Small" ? BAG_PRIZES.get(bag) : undefined;
}

/** The settings, from the seed's (fixed.ts): a mode other than 1 or 2 is off. */
export function ammoWanted(settings: Readonly<Record<string, number | string>>): Ammo {
  const mode = Number(settings.rando_ammo_pickups ?? 0);
  return {
    ammoPickups: mode === 1 || mode === 2 ? mode : 0,
    rupeeFill: Number(settings.rando_rupee_fill ?? 0) === 1,
    infiniteAmmo: Number(settings.rando_infinite_ammo ?? 0) === 1,
  };
}

/** The ammunition a world pick-up of this name adds to, or null. */
export function pickupAmmo(name: string): string | null {
  for (const [start, item] of PICKUPS) {
    if (start === "Obj_Bomb" ? name === start : name.startsWith(start)) return item;
  }
  return null;
}

/** How many more to give for a pick-up of `count` (mode 1: at least 5 each; mode 2: the bag filled), 0 for none. */
export function pickupExtra(mode: number, count: number): number {
  if (mode === 1) return Math.max(0, 5 - count);
  return mode === 2 ? FILL : 0;
}

/** Infinite ammo's look: what to give back ({item: how many}) and the counts to remember. A count that went down
 * since the last look, Link having had some, is made up; one never seen above 0 is left; while a give is on its way
 * (`waiting`) the item is not looked at. */
export function ammoBack(seen: Readonly<Record<string, number>>, now: Readonly<Record<string, number | null>>,
                         waiting: ReadonlySet<string>): { give: Record<string, number>; seen: Record<string, number> } {
  const give: Record<string, number> = {}, next: Record<string, number> = { ...seen };
  for (const item of KEPT) {
    const n = now[item];
    if (n === null || n === undefined || waiting.has(item)) continue;
    const was = seen[item] ?? -1;
    if (was > 0 && n < was) give[item] = was - n;   // (remembered as it was: the give brings it back)
    else next[item] = n;
  }
  return { give, seen: next };
}

/** What the settings act through: the game's own by default. A test gives its own: the fake game's play is held by
 *  the entry until a seed is in force (its grants never given, its game time standing still). */
export interface AmmoIO {
  grant(item: string, count: number, key?: string): Promise<unknown>;
  held(item: string): number | null;
  /** The wallet now (null outside play, or on a build without the wallet's size). */
  wallet(): { rupees: number; max: number } | null;
  /** `fn` after `seconds` of play. */
  later(seconds: number, fn: () => void): void;
}
export const GAME_IO: AmmoIO = {
  grant: (item, count, key) => grant(item, key ? { count, key } : { count }),
  held,
  wallet: () => {
    const s = player.state();
    return s && s.maxRupees !== null && s.rupees !== null ? { rupees: s.rupees, max: s.maxRupees } : null;
  },
  later: (seconds, fn) => { after(seconds, fn); },
};

let started = false;

/** Starts the settings that are on. Once a session (its listeners are not added twice). */
export function bagFillKey(seed: string, bag: string): string {
  return "bag-fill:" + seed + ":" + bag;
}

export function startAmmo(q: Ammo, seed: string, io: AmmoIO = GAME_IO): void {
  if (started) return;
  started = true;
  const mode = q.ammoPickups;
  log.info(`qol: ammo pick-ups ${mode === 1 ? "5 each" : mode === 2 ? "fill the bag" : "as the game has them"}, rupees ${q.rupeeFill ? "fill the wallet" : "as they are"}, infinite ammo ${q.infiniteAmmo ? "on" : "off"}`);
  let seen: Record<string, number> = {};
  const waiting = new Set<string>();
  let frames = 0;
  let filling = false;   // (a wallet's fill on its way)
  const give = (item: string, count: number, why: string, key?: string): void => {
    waiting.add(item);
    io.grant(item, count, key).then(
      (result) => { waiting.delete(item); if (result === "dropped") log.warn(`qol: ${why}: ${item} x${count} dropped`); },
      (e) => { waiting.delete(item); log.warn(`qol: ${why}: ${item} x${count} not given: ${e}`); },
    );
  };
  let load = 0;
  const pending = new Map<string, number>();
  save.loaded.on(() => { load++; pending.clear(); });
  granted.on((e) => {
    const bag = BAG_PRIZES.get(e.item);
    if (!bag || !e.currentSave || e.count <= 0) return;
    if (e.mod === null) {
      if (e.reason !== "pickedUp" && e.reason !== "event" && e.reason !== "bought") return;
    } else if (e.mod !== MOD_ID || e.key?.startsWith("holder:") || e.key?.startsWith("start:")) return;
    const [item, capacity] = bag;
    if ((pending.get(item) ?? 0) >= capacity) return;
    pending.set(item, capacity);
    const from = load;
    io.later(0.2, () => {
      if (from !== load || pending.get(item) !== capacity) return;
      pending.delete(item);
      if ((io.held(e.item) ?? 0) <= 0) return;
      const count = io.held(item);
      if (count === null || count < 0 || count >= capacity) return;
      // The game's grant queue can replay an unsaved bag on reload. Its fill belongs
      // to the same save and can only be awarded once per tier.
      give(item, capacity - count, "bag prize", bagFillKey(seed, e.item));
    });
  });
  if (mode || q.rupeeFill) {
    granted.on((e) => {
      if (!e.currentSave || e.mod !== null || e.count <= 0) return;
      const ammo = mode ? pickupAmmo(e.item) : null;
      if (ammo) {
        const extra = pickupExtra(mode, e.count);
        if (extra <= 0) return;
        const from = load;
        const bonus = () => {
          log.info(`qol: pick-up ${e.item} x${e.count}: ${mode === 1 ? `${extra} more requested` : "bag fill requested"}`);
          give(ammo, extra, "ammo pick-ups");
        };
        // The first pickup can arrive before the pouch reflects the item. Recheck
        // once, still requiring ammo held so a missed pickup cannot create a bag.
        if ((io.held(ammo) ?? 0) > 0) bonus();
        else io.later(0.2, () => {
          if (from === load && (io.held(ammo) ?? 0) > 0) bonus();
        });
      } else if (q.rupeeFill && e.item.startsWith(RUPEE_START) && !filling) {
        // (a moment later: set at the event, the game's own add of the pick-up was written over it, Way 1's test copy
        // 2026-12-06: 5 rupees, a red one picked up, "filled", and 25 in the wallet)
        filling = true;
        const what = e.item;
        io.later(FILL_AFTER, () => {
          filling = false;
          const w = io.wallet();
          if (w && w.rupees < w.max) {
            // (given as green rupees, the game's own add: a count set by player.set was undone when the mod was loaded
            // again, Way 1's test copy 2026-12-06: 500 back to 26)
            log.info(`qol: rupee pick-up ${what}: wallet fill requested (${w.rupees} -> ${w.max})`);
            io.grant(RUPEE, w.max - w.rupees).then(r => { if (r === "dropped") log.warn("qol: wallet fill dropped"); }).catch((err) => log.warn(`qol: the wallet's fill not given: ${err}`));
          }
        });
      }
    });
  }
  if (q.infiniteAmmo) {
    save.loaded.on(() => { seen = {}; waiting.clear(); });   // (another save's counts are its own)
    update.on(() => {
      // (by frames, not Way 1's real time: the same look in a fake game's quick frames as in the game's)
      if (++frames < LOOK_EVERY) return;
      frames = 0;
      const now: Record<string, number | null> = {};
      for (const item of KEPT) now[item] = io.held(item);
      const r = ammoBack(seen, now, waiting);
      seen = r.seen;
      for (const [item, count] of Object.entries(r.give)) {
        log.info(`qol: infinite ammo: ${item} ${seen[item]} -> ${now[item]}, ${count} requested`);
        give(item, count, "infinite ammo");
      }
    });
  }
}
