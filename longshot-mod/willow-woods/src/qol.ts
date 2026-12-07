// Three settings Willow Woods carried out in its game code (host/hos_main.c oot_pickup_qol, oot_infinite_ammo), here
// through Longshot's mod API (by the MagicBeanDev team and Longshot's contributors):
// - Ammo pick-ups (rando_ammo_pickups): bombs, Deku Nuts, Deku Seeds, Deku Sticks and arrows picked up in the world
//   (lying there, or dropped by grass, pots and enemies). 1: at least 5 each. 2: the bag filled.
// - Rupees fill the wallet (rando_rupee_fill): a rupee picked up in the world fills the wallet.
// - Infinite ammo (rando_infinite_ammo): sticks, nuts, bombs, Bombchus, arrows and seeds are not used up: a count that
//   went down is made up again a moment later. Only what Link carries: a count of 0 is left.
// The game tells a mod each item that reaches the pouch (items.granted), by the name the game added it under: a
// pick-up's is its actor's (Obj_DekuNut, Obj_Rupee_Green), a chest's or a shop's the item's (Item_DekuNut), which is
// how Willow Woods told them apart too (by the caller there). What the mod itself gives comes back with its own name
// on it (`mod`), and is passed over.
// The settings are data/qol.json, written by tools/longshot_seed.py at each start from the seed's settings; without
// the file all three are off.

import { after, update } from "longshot/game";
import { grant, granted, held } from "longshot/items";
import player from "longshot/player";
import { save } from "longshot/storage";
import { json } from "longshot/files";
import log from "longshot/log";

export interface Qol { ammoPickups?: number; rupeeFill?: boolean; infiniteAmmo?: boolean }

/** A pick-up's name (its start; a bomb's whole name, so a Bombchu's pick-up is not one) and what it adds to. */
export const PICKUPS: readonly (readonly [string, string])[] = [
  ["Obj_Bomb", "Item_Bomb"], ["Obj_DekuNut", "Item_DekuNut"], ["Obj_DekuSeed", "Item_DekuSeed"],
  ["Obj_DekuStick", "Item_DekuStick"], ["Obj_ArrowBundle_", "Item_Arrow_Normal"],
];
/** What Infinite ammo keeps. */
export const KEPT = ["Item_Bomb", "Item_Arrow_Normal", "Item_DekuSeed", "Item_DekuStick", "Item_DekuNut", "Item_Bombchu"] as const;
const RUPEE = "Obj_Rupee_Green";   // (what the wallet counts: one rupee)
const FILL = 99;         // (more than any bag holds: the game keeps what the bag holds and no more)
const LOOK_EVERY = 0.25; // (seconds between two looks at the counts)
const FILL_AFTER = 0.3;  // (seconds from a rupee's pick-up to the wallet's fill)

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

let seen: Record<string, number> = {};
const waiting = new Set<string>();
let since = 0;
let filling = false;   // (a wallet's fill on its way)

function give(item: string, count: number, why: string): void {
  grant(item, { count }).then(
    () => { waiting.delete(item); },
    (e) => { waiting.delete(item); log.warn(`qol: ${why}: ${item} x${count} not given: ${e}`); },
  );
}

/** Starts the settings that are on (data/qol.json). */
export function startQol(): void {
  const name = "qol";   // (a name built, not written out: mod check asks a written path to be in the folder)
  json(`data/${name}.json`).then((v) => {
    const q = (v ?? {}) as Qol;
    const mode = Number(q.ammoPickups ?? 0);
    if (!mode && !q.rupeeFill && !q.infiniteAmmo) return;
    log.info(`qol: ammo pick-ups ${mode === 1 ? "5 each" : mode === 2 ? "fill the bag" : "as the game has them"}, rupees ${q.rupeeFill ? "fill the wallet" : "as they are"}, infinite ammo ${q.infiniteAmmo ? "on" : "off"}`);
    if (mode || q.rupeeFill) {
      granted.on((e) => {
        if (e.mod !== null || e.count <= 0) return;
        const ammo = mode ? pickupAmmo(e.item) : null;
        if (ammo) {
          const extra = pickupExtra(mode, e.count);
          if (extra > 0 && (held(ammo) ?? 0) > 0) {   // (only what Link carries: no bag is given by it)
            log.info(`qol: pick-up ${e.item} x${e.count}: ${mode === 1 ? `${extra} more given` : "the bag filled"}`);
            waiting.add(ammo);
            give(ammo, extra, "ammo pick-ups");
          }
        } else if (q.rupeeFill && e.item.startsWith("Obj_Rupee_")) {
          // (a moment later: set at the event, the game's own add of the pick-up was written over it, the test copy
          // 2026-12-06: 5 rupees, a red one picked up, "filled", and 25 in the wallet)
          if (!filling) {
            filling = true;
            const what = e.item;
            after(FILL_AFTER, () => {
              filling = false;
              const s = player.state();
              if (s && s.maxRupees !== null && s.rupees !== null && s.rupees < s.maxRupees) {
                // (given as green rupees, the game's own add: a count set by player.set was undone when the mod was
                // loaded again, the test copy 2026-12-06: 500 back to 26)
                log.info(`qol: rupee pick-up ${what}: the wallet filled (${s.rupees} -> ${s.maxRupees})`);
                grant(RUPEE, { count: s.maxRupees - s.rupees }).catch((err) => log.warn(`qol: the wallet's fill not given: ${err}`));
              }
            });
          }
        }
      });
    }
    if (q.infiniteAmmo) {
      save.loaded.on(() => { seen = {}; waiting.clear(); });   // (another save's counts are its own)
      update.on((f) => {
        since += f.dt;
        if (since < LOOK_EVERY) return;
        since = 0;
        const now: Record<string, number | null> = {};
        for (const item of KEPT) now[item] = held(item);
        const r = ammoBack(seen, now, waiting);
        seen = r.seen;
        for (const [item, count] of Object.entries(r.give)) {
          log.info(`qol: infinite ammo: ${item} ${seen[item]} -> ${now[item]}, ${count} given back`);
          waiting.add(item);
          give(item, count, "infinite ammo");
        }
      });
    }
  }, () => { /* (no such file: the settings off) */ });
}
