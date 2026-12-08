// Items of another seed given again (the owner, 2026-12-08: "Entering Deku tree ... gave me a bunch of items"). Longshot
// keeps every profile's mod grants in one file on the PC (%APPDATA%\Longshot\longshot_mod_items.txt), by save slot, and
// gives a slot's grants "since the game last saved" again when that slot's save is loaded or written. A grant this mod
// made in another profile's slot 4 (the test copy's seed 588951809) was so given to the owner's new game in its own
// slot 4: the Slingshot, the Bow, the Hookshot and Longshot, a shield, an ocarina and a song. Every grant of this mod
// names its seed in its key (start:<seed>:..., swap:<seed>:..., holder:<seed>:..., pedestal:<seed>), so a grant whose
// key names another seed is taken back here (items.remove) and logged; one that the game will not give up (a bag, the
// Master Sword) is said on screen instead. A single item Link held already as the game last saved (this save's own
// record, HELD_KEY) is left: taking it would take his own. Ammo and other counts: what was added is taken.

import { state, update } from "longshot/game";
import { granted, held, remove } from "longshot/items";
import { save } from "longshot/storage";
import { notify } from "longshot/ui";
import log from "longshot/log";

export const OWN = "willowwoods/willow-woods";
export const HELD_KEY = "heldItems";
const EVERY = 120;            // (frames between two looks at what Link holds: 2 s at 60 a second)
const TRIES = 60 * 20;        // (frames a take-back is tried, in play, before it is said on screen)

/** The single items looked at (with the seed's starting items): what this mod may grant that Link keeps one of. */
export const WATCHED = [
  "Weapon_Sword_Kokiri", "Weapon_Sword_Master", "Weapon_Shield_Deku", "Weapon_Shield_Hylian", "Weapon_Shield_Mirror",
  "Weapon_Range_SlingShot", "Weapon_Range_Bow", "Item_Boomerang", "Item_Hookshot", "Item_Longshot", "Item_Hammer",
  "Item_GlassTruth", "Item_DinFire", "Item_Arrow_Fire", "Item_Ocarina_Fairy", "Item_Ocarina_Time", "Item_MagicMeter",
  "Item_NutBag_Small", "Item_StickBag_Small", "Item_BulletBag_Small", "Item_Quiver_Small", "Item_BombBag_Small",
  "Item_Scale_Silver", "Item_Scale_Gold", "Item_Wallet_Medium", "Item_Wallet_Large", "Item_Bottle",
  "Armor_Adult_Goron", "Armor_Adult_Zora", "Armor_Adult_HoverBoot", "Armor_Adult_HeavyBoot",
  "Item_Gauntlet_Goron", "Item_Gauntlet_Silver", "Item_Gauntlet_Gold", "Item_ZeldaLetter",
  "Item_Melody_ZeldaLullaby", "Item_Melody_EponaSong", "Item_Melody_SariaSong", "Item_Melody_SunSong",
  "Item_Melody_TimeSong", "Item_Melody_StormSong", "Item_Melody_ForestMinuet", "Item_Melody_FireBolero",
  "Item_Melody_ShadowNocturne", "Item_Melody_SpiritRequiem",
];

/** The seed a key of this mod's names: its second part when it is a number ("start:588951809:Item_Bow" -> 588951809). */
export function seedOfKey(key: string | null | undefined): string | null {
  const m = /^[a-z]+:(\d+)(?::|$)/.exec(key ?? "");
  return m ? m[1] : null;
}

/** Whether a grant is this mod's for another seed than the one played. */
export function isStale(e: { mod: string | null; key: string | null }, seed: string): boolean {
  if (e.mod !== OWN) return false;
  const of = seedOfKey(e.key);
  return of !== null && of !== seed;
}

/** An item that is counted (ammo, bombs, rupees): what was added is what is taken. */
export function counted(item: string, count: number): boolean {
  if (/Bag_|Quiver_|Wallet_/.test(item)) return false;
  return count > 1 || /^Item_(Arrow_Normal|DekuSeed|DekuNut|DekuStick|Bomb$|Bombchu|Rupee)/.test(item);
}

/** What to do with a stale grant: "take" it, "keep" it (Link held it before), or "tell" (unknown: said on screen).
 *  had: whether Link held the item as the save was last written (null: no record) or a moment ago (null: no look). */
export function decide(item: string, count: number, record: boolean | null, look: boolean | null): "take" | "keep" | "tell" {
  if (counted(item, count)) return "take";
  if (record === true || look === true) return "keep";
  if (record === false || look === false) return "take";
  return "tell";
}

/** The banner's words for an item from another seed that stays. */
export function tellWords(item: string, why: string): string {
  return `An item from an earlier seed came back: ${item.replace(/^(Item|Weapon|Armor)_/, "").replace(/_/g, " ")} (${why}).`;
}

let seed = "";
let watch = new Set<string>();
let look: Set<string> | null = null;          // (what Link held at the last look, this play; null: none yet)
let frame = 0;
const AFTER = 30;             // (frames after a remove before it is looked at)
const queue: { item: string; count: number; key: string; tries: number; before?: number | null; at?: number }[] = [];

function readRecord(): Set<string> | null {
  try { const v = save.get(HELD_KEY); return Array.isArray(v) ? new Set(v.filter((x): x is string => typeof x === "string")) : null; }
  catch { return null; }
}

function say(item: string, why: string): void {
  const words = tellWords(item, why);
  log.warn(`staleguard: ${words}`);
  try { notify(words, { key: "willow-woods:stale-item", seconds: 10 }); } catch { /* (no HUD now) */ }
}

function onGranted(e: { item: string; count: number; mod: string | null; key: string | null }): void {
  if (!isStale(e, seed)) return;
  watch.add(e.item);
  const record = readRecord();
  const what = decide(e.item, e.count, record ? record.has(e.item) : null, look ? look.has(e.item) : null);
  log.info(`staleguard: ${e.item} x${e.count} given again by Longshot for seed ${seedOfKey(e.key)} (${e.key}), this seed ${seed}: ${what}`);
  if (what === "keep") return;
  if (what === "tell") { say(e.item, "this save has no record of what Link held: left as it is"); return; }
  queue.push({ item: e.item, count: Math.max(1, Math.min(999, e.count)), key: e.key ?? "", tries: 0 });
}

function step(): void {
  frame++;
  let st;
  try { st = state(); } catch { return; }
  if (st.mode !== "play" || st.loading) { if (st.mode !== "play") look = null; return; }
  for (let i = queue.length - 1; i >= 0; i--) {
    const q = queue[i];
    q.tries++;
    const count = (): number | null => { try { return held(q.item); } catch { return null; } };
    if (q.before === undefined) {   // (taken by the game a few frames after the call: looked at again AFTER frames on)
      let took = false;
      const before = count();
      try { took = remove(q.item, { count: q.count }); } catch (e) { q.tries = TRIES; log.warn(`staleguard: ${q.item} not taken: ${e}`); }
      if (took) { q.before = before; q.at = q.tries; }
      else if (q.tries >= TRIES) { queue.splice(i, 1); say(q.item, "the game will not give it up"); }
      continue;
    }
    if (q.tries - (q.at ?? 0) < AFTER) continue;
    const now = count();
    queue.splice(i, 1);
    if (q.before === null || now === null || now === 0 || now < q.before) log.info(`staleguard: ${q.item} x${q.count} of ${q.key} taken back (${q.before} -> ${now})`);
    else say(q.item, "the game will not give it up");
  }
  if (frame % EVERY) return;
  const now = new Set<string>();
  for (const name of watch) {
    let n: number | null = null;
    try { n = held(name); } catch { n = null; }
    if (n === null) return;   // (the pouch can't be read now: the next look)
    if (n > 0) now.add(name);
  }
  look = now;
  const record = readRecord();
  if (!record || record.size !== now.size || [...now].some((n) => !record.has(n))) {
    try { save.set(HELD_KEY, [...now].sort()); } catch { /* (no slot yet: the next look) */ }
  }
}

/** Starts it for the seed played; items: every item the seed knows (its starting items and its checks' items). */
export function startStaleGuard(seedId: string, items: Iterable<string>): void {
  seed = seedId;
  watch = new Set([...WATCHED, ...items].filter((n) => !counted(n, 1)));
  granted.on(onGranted);
  update.on(step);
  try { save.loaded.on(() => { look = null; }); } catch { /* (an older Longshot: the looks alone) */ }
  log.info(`staleguard: items this mod granted for another seed are taken back (${watch.size} items watched)`);
}
