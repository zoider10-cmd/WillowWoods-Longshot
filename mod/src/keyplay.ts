// Dungeon items Anywhere at play (src/keys.ts says what each spot holds): with the seed in force,
// - each chest holding one gets a reward by its location of the item by Longshot's name (#3862: the chest shows the
//   game's own key and its give counts for the dungeon the name says, in a dungeon or out); the content module's
//   Drop__DropActor stays the plain item (the chests' read-back);
// - a chest gives one key: a key ring's other keys are granted when the game reports the named key given (items.granted,
//   not a mod's: the swaps' own grants give the ring's count at once);
// - TEMPORARY, until Longshot lets an event's gift be a dungeon's item in place of another item (the ask in
//   share/research-2026-12-12/longshot-ask-dungeon-items-anywhere.md): a gift or a shop shelf holding one gives the
//   game's plain item (no dungeon's outside one), and once the Checks page ticks it (or the sale is seen) the named item is
//   granted here, as Way 1's keys.ts counted it, and a small key the game counted for the dungeon Link is in taken back;
// - every dungeon's DungeonInfo flags are read now and then and each change logged ("keys: flag ..."), for the game runs.

import { flags, state, update } from "longshot/game";
import { granted, grant, held, remove } from "longshot/items";
import { rewards } from "longshot/rules";
import { notify } from "longshot/ui";
import log from "longshot/log";
import { SMALL_KEY, dungeonOf, keyNotice, flagOf, grantCount, isNamed, keyWords, plainOf, setRings, type KeysPlan } from "./keys.ts";

/** The chests' rewards by place: [location (the chest's placement id), the named item]. */
export function chestRewards(dk: KeysPlan | undefined | null): [string, string][] {
  return (dk?.n ?? []).filter(([, , k]) => k === "c").map(([h, n]) => [h, n]);
}

/** The keys a ring still owes when the game reported `count` of a named small key given (a chest's reward gives one). */
export function ringRest(name: string, count: number): number {
  if (!isNamed(name) || plainOf(name) !== SMALL_KEY) return 0;
  return Math.max(0, grantCount(name) - Math.max(1, count));
}

/** What a gift's or a shelf's fix-up does (TEMPORARY, see above): the named item to grant and its count, and the small
 *  key to take back from the dungeon Link is in (`folder`, his map's), which the game's plain key counted for. */
export function fixUp(named: string, folder: string | null, dungeons: ReadonlySet<string>): { grant: string; count: number; takeBack: string | null } {
  const takeBack = plainOf(named) === SMALL_KEY && folder && dungeons.has(folder) ? `${SMALL_KEY}_${folder}` : null;
  return { grant: named, count: grantCount(named), takeBack };
}

const EVERY = 30;   // (frames between two reads of the dungeons' flags)

let fixable = new Map<string, string>();
let dungeons = new Set<string>();
let seen = new Map<string, number | null>();

/** A gift ticked on the Checks page, or a shelf's sale seen: its dungeon item counted for its own dungeon (TEMPORARY). */
export function keyCheckDone(id: string, announce: (text: string) => void = text => notify(text, { key: "way2-key", seconds: 8 })): true | null {
  const named = fixable.get(id);
  if (!named) return null;
  let folder: string | null = null;
  try { folder = state().map?.split("_")[0] ?? null; } catch { folder = null; }
  const f = fixUp(named, folder, dungeons);
  // (queued now, at the tick, in Longshot's queue saved on the PC: given at the first frame out of the gift's talk, so
  //  a quit or a warp before then loses nothing; its key makes it once, whatever ticks it again)
  void grant(f.grant, { key: `keys:${seedNow}:${id}`, ...(f.count > 1 ? { count: f.count } : {}) }).then((r) => {
    log.info(`keys: ${id}: ${f.grant} x${f.count} requested after the gift (temporary, until Longshot's gift by name): ${String(r)}`);
    if (r !== "given") return;
    const text = keyNotice(f.grant, f.count);
    log.info(`keys: notice "${text}"`);
    try { announce(text); } catch { /* no HUD during travel */ }
  }, (e) => log.warn(`keys: ${f.grant} not granted: ${e}`));
  if (f.takeBack) {
    let h: number | null = null;
    try { h = held(f.takeBack); } catch { h = null; }
    if (h !== null && h > 0) log.info(`keys: the game's plain key counted for ${folder}: ${remove(f.takeBack) ? "taken back" : "the take refused"} (${f.takeBack} held ${h})`);
  } else if (plainOf(named) !== SMALL_KEY && folder && dungeons.has(folder)) {
    log.warn(`keys: ${plainOf(named)} given in ${folder}: the game may have set ${folder}'s own; left (temporary fix-up)`);
  }
  // Suppress the generic gift notice while the keyed grant is pending.
  return true;
}

function readFlags(): void {
  for (const name of seen.keys()) {
    let v: number | null = null;
    try { v = flags.has(name) ? flags.get(name) : null; } catch { v = null; }
    const was = seen.get(name) ?? null;
    if (v !== was) {
      if (was !== null || v) log.info(`keys: flag ${name} ${was ?? "?"} -> ${v ?? "?"}`);
      seen.set(name, v);
    }
  }
}

let started = false;
/** Starts it for the seed in force's dungeon items (none: nothing to do). Once a session. */
let seedNow = "";
export function startKeys(seed: string, dk: KeysPlan | undefined | null,
    announce: (text: string) => void = text => notify(text, { key: "way2-swap-item", seconds: 6 })): void {
  if (started || !dk || !dk.n.length) return;
  started = true;
  seedNow = seed;
  setRings(dk.r);
  // (by the Checks page's id of the check, which its tick and the sale's hook give)
  fixable = new Map(dk.n.filter(([, , k]) => k === "g" || k === "h").map(([h, n, , page]) => [page ?? h, n]));
  dungeons = new Set(dk.n.map(([, n]) => dungeonOf(n)!).filter(Boolean));
  for (const d of dungeons) for (const k of ["SmallKey", "BossKey", "Map", "Compass"]) seen.set(flagOf(`Item_Dungeon_${k}_${d}`)!, null);
  let ok = 0;
  const chestItems = new Set<string>();
  for (const [location, item] of chestRewards(dk)) {
    chestItems.add(item);
    try { rewards.add({ where: { location }, give: { item } }); ok++; } catch (e) { log.warn(`keys: chest ${location} -> ${item}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  granted.on((e) => {
    if (!isNamed(e.item)) return;
    log.info(`keys: ${e.item} x${e.count} given (${e.reason}${e.mod ? `, ${e.mod}` : ""})`);
    if (e.mod) return;   // (a mod's grant: the swaps' and the fix-ups' give a ring's count at once)
    const rest = ringRest(e.item, e.count);
    if (!rest) {
      if (e.currentSave && e.count > 0 && chestItems.has(e.item) && e.reason === "pickedUp") {
        try { announce(keyWords(e.item)); } catch { /* no HUD */ }
      }
      return;
    }
    void grant(e.item, { count: rest, key: `ring:${seed}:${e.item}` }).then((r) => {
      log.info(`keys: the key ring of ${dungeonOf(e.item)}: ${rest} more keys (${String(r)})`);
      if (r !== "given") return;
      try { announce(keyWords(e.item, grantCount(e.item))); } catch { /* (no HUD now) */ }
    }, (err) => log.warn(`keys: the key ring's keys not granted: ${err}`));
  });
  let frame = 0;
  update.on(() => {
    if (++frame % EVERY) return;
    let mode: string | null = null;
    try { mode = state().mode; } catch { mode = null; }
    if (mode === "play") readFlags();
  });
  const kinds = dk.n.reduce<Record<string, number>>((m, [, , k]) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});
  log.info(`keys: seed ${seed}: ${dk.n.length} dungeon items by name (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(", ")}), ` +
    `${ok} chests' rewards, rings ${dk.r.map(([d, n]) => `${d} ${n}`).join(", ") || "none"}`);
}
