// Dungeon items Anywhere at play (src/keys.ts says what each spot holds): with the seed in force,
// - each chest holding one gets a reward by its location of the item by Longshot's name (#3862: the chest shows the
//   game's own key and its give counts for the dungeon the name says, in a dungeon or out); the content module's
//   Drop__DropActor stays the plain item (the chests' read-back);
// - a chest whose item has a model of ours (models.ts: a key ring, a Boss Key) gives our item instead, which counts for
//   no dungeon, and the named item is granted here once the save says the chest is open. That record, and never the
//   item's own event: some big chests give their item without one, and a key must not be lost;
// - a chest gives one key: a key ring's other keys are granted when the game reports the named key given (items.granted,
//   not a mod's: the swaps' own grants give the ring's count at once);
// - TEMPORARY, until Longshot lets an event's gift be a dungeon's item in place of another item:
//   a gift or a shop shelf holding one gives the
//   game's plain item (no dungeon's outside one), and once the Checks page ticks it (or the sale is seen) the named item is
//   granted here, as Way 1's keys.ts counted it, and a small key the game counted for the dungeon Link is in taken back;
// - every dungeon's DungeonInfo flags are read now and then and each change logged ("keys: flag ..."), for the game runs.

import { has } from "longshot";
import { flags, state, update } from "longshot/game";
import { checked, granted, grant, held, remove } from "longshot/items";
import { save } from "longshot/storage";
import { saveOfAnotherSeed } from "./saveguard.ts";
import { putSave, saveLoaded } from "./saveseed.ts";
import { rewards } from "longshot/rules";
import { tellGot } from "./gotnotice.ts";
import log from "longshot/log";
import { SMALL_KEY, dungeonOf, keyNotice, flagOf, grantCount, isNamed, keyWords, plainOf, setRings, type KeysPlan } from "./keys.ts";
import { chestFlag } from "./checks.ts";
import { onItsWay, startOnWay } from "./holders.ts";
import { MODEL_FEATURE, chestModels, modelGameName, type ChestModel } from "./models.ts";
import { addReward, seedChecked, seedGranted, seedUpdate } from "./seedplay.ts";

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

/** Longshot's grant, a refusal always its answer: thrown, it cut the look at the chests short (hunt 31). */
const ask = async (item: string, options: { key: string; count?: number }) => grant(item, options);
/** A gift ticked on the Checks page, or a shelf's sale seen: its dungeon item counted for its own dungeon (TEMPORARY). */
// (`map`: the one it was given in, where that is known: Link may be in another by now. `again`: a gift found taken after a load: given only if it never was; nothing taken back, Link may be in any dungeon)
export function keyCheckDone(id: string, announce: (text: string) => void = text => tellGot(text, 8), again = false, map?: string | null): true | null {
  const named = fixable.get(id);
  if (!named) return null;
  if (saveOfAnotherSeed()) return null;   // (nothing of this seed is given into another seed's save: saveguard.ts)
  let folder: string | null = null;
  if (!again) try { folder = (map === undefined ? state().map : map)?.split("_")[0] ?? null; } catch { folder = null; }
  const f = fixUp(named, folder, dungeons);
  // (queued now, at the tick, in Longshot's queue saved on the PC: given at the first frame out of the gift's talk, so
  //  a quit or a warp before then loses nothing; its key makes it once, whatever ticks it again)
  const options = { key: `keys:${seedNow}:${id}`, ...(f.count > 1 ? { count: f.count } : {}) };
  void onItsWay(f.grant, options, ask(f.grant, options)).then((r) => {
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

const PAID = "keyChests";   // (the save's own record: a chest paid here is never paid again)
let modelChests: (ChestModel & { id: string; flag: string })[] = [];
let paid: Set<string> | null = null;

/** The save's paid chests. A save with no record was last played without the models, where an open chest had given its
 *  dungeon's item itself: those are paid (`had`: whether the dungeon has the item). */
export function paidChests(raw: unknown, seed: string, open: readonly { id: string; had: boolean }[]): Set<string> {
  const r = raw as { seed?: unknown; ids?: unknown } | null;
  if (r && typeof r === "object" && r.seed === seed && Array.isArray(r.ids)) return new Set(r.ids.filter(x => typeof x === "string"));
  return new Set(open.filter(c => c.had).map(c => c.id));
}

const readFlag = (name: string): number | null => {
  try { return flags.has(name) ? Number(flags.get(name)) : null; } catch { return null; }
};

/** The named item of each open chest that gave a model of ours, once. */
function payChests(): void {
  if (!modelChests.length) return;
  try { const s = state(); if (s.loading || s.mode === "title" || s.mode === "loading") return; } catch { return; }
  if (saveOfAnotherSeed()) return;   // (its open chests are another seed's: none paid, its record left. saveguard.ts)
  const open = modelChests.filter(c => readFlag(c.flag) === 1);
  const keep = (): void => {
    try { putSave(PAID, { seed: seedNow, ids: [...paid!] }); } catch (e) { log.warn(`keys: the paid chests not kept: ${e}`); }
  };
  if (!paid) {
    let raw: unknown = null;
    try { raw = save.get(PAID); } catch { raw = null; }
    const total = (item: string): number => readFlag(flagOf(item)!.replace(/SmallKeyNum$/, "SmallKeyTotalNum")) ?? 0;
    paid = paidChests(raw, seedNow, open.map(c => ({ id: c.id, had: total(c.item) >= c.count })));
    keep();
  }
  for (const c of open) {
    if (paid.has(c.id)) continue;
    paid.add(c.id);
    keep();
    // (saved on the PC at once, and given again after a load whose save lacks it: its key makes it once)
    const options = { key: `chest:${seedNow}:${c.id}`, ...(c.count > 1 ? { count: c.count } : {}) };
    void onItsWay(c.item, options, ask(c.item, options)).then(
      (r) => log.info(`keys: chest ${c.id}: ${c.item} x${c.count} (${String(r)})`),
      (e) => log.warn(`keys: chest ${c.id}: ${c.item} not granted: ${e}`));
  }
}

let started = false;
/** chests whose reward was refused at the start (Longshot refuses a dungeon's name while the game has no flag of it) */
let refused: { location: string; item: string; model?: (typeof modelChests)[number] }[] = [];
/** the refused ones whose place another running mod's reward has */
const claimed = new Set<string>();
let chestItems = new Set<string>();

function addChest(location: string, item: string, warn: boolean): boolean {
  try { addReward({ where: { location }, give: { item } }); claimed.delete(location); return true; }
  catch (e) { if (e instanceof Error && e.name === "ClaimError") claimed.add(location); if (warn) log.warn(`keys: chest ${location} -> ${item}: ${e instanceof Error ? e.message : String(e)}`); return false; }
}

/** One refused chest asked for again: whether it is taken now. (One paid by its flag, below, takes no item but ours: the
 *  game's would pay it a second time.) */
function askAgain({ location, item, model }: (typeof refused)[number], warn: boolean): boolean {
  if (model && addChest(location, modelGameName(model.model), warn)) {
    if (!modelChests.includes(model)) modelChests.push(model);
    return true;
  }
  if (model && modelChests.includes(model)) return false;
  if (!addChest(location, item, warn)) return false;
  chestItems.add(item);
  return true;
}
/** The refused chests asked for again, and how many are taken. `all`: the ones another mod holds too, and each still
 *  refused is told. */
function addRefused(all: boolean): void {
  const was = refused.length;
  refused = refused.filter((r) => (!all && claimed.has(r.location)) || !askAgain(r, all));
  if (refused.length < was) log.info(`keys: ${was - refused.length} of ${was} chests' rewards refused at the start are there now`);
}
let askFrame = 0;
/** Each frame, the start's check still running or not: the refused chests are asked for every EVERY frames until they are
 *  taken, for a reward is a chest's only from the next load of its map. Not the ones another mod holds: Longshot warns of
 *  each such try, so those are asked for once more only, when the seed is in force (startKeys). */
export function askRefusedKeys(): void {
  if (refused.some((r) => !claimed.has(r.location)) && ++askFrame % EVERY === 0) addRefused(false);
}

/** Starts it for the seed's dungeon items (none: nothing to do). Called at the start, before a map is loaded, and again
 *  once the seed is in force. */
let seedNow = "";
export function startKeys(seed: string, dk: KeysPlan | undefined | null,
    announce: (text: string) => void = text => tellGot(text, 6)): void {
  if (!dk || !dk.n.length) return;
  if (started) {
    addRefused(true);
    // (a chest of our own refused still: it holds our item, from the content module, and is paid by its flag)
    for (const { model } of refused) if (model && !modelChests.includes(model)) modelChests.push(model);
    return;
  }
  started = true;
  startOnWay();
  seedNow = seed;
  setRings(dk.r);
  // (by the Checks page's id of the check, which its tick and the sale's hook give)
  fixable = new Map(dk.n.filter(([, , k]) => k === "g" || k === "h").map(([h, n, , page]) => [page ?? h, n]));
  dungeons = new Set(dk.n.map(([, n]) => dungeonOf(n)!).filter(Boolean));
  for (const d of dungeons) for (const k of ["SmallKey", "BossKey", "Map", "Compass"]) seen.set(flagOf(`Item_Dungeon_${k}_${d}`)!, null);
  let ok = 0;
  chestItems = new Set<string>();
  refused = [];
  claimed.clear();
  const ours = has(MODEL_FEATURE) ? chestModels(dk) : new Map<string, ChestModel>();
  modelChests = [];
  paid = null;
  const chestOf = (c: ChestModel, id: string) => ({ ...c, id, flag: chestFlag({ name: "chest", id })! });
  for (const [location, item] of chestRewards(dk)) {
    const c = ours.get(location);
    const model = c && chestOf(c, location);
    if (model && addChest(location, modelGameName(model.model), false)) { modelChests.push(model); ok++; continue; }
    if (!model) chestItems.add(item);
    if (addChest(location, item, false)) { chestItems.add(item); ok++; }
    else refused.push({ location, item, model });
  }
  seedGranted.on((e) => {
    if (!isNamed(e.item)) return;
    log.info(`keys: ${e.item} x${e.count} given (${e.reason}${e.mod ? `, ${e.mod}` : ""})`);
    if (e.mod) return;   // (a mod's grant: the swaps' and the fix-ups' give a ring's count at once)
    if (saveOfAnotherSeed()) return;   // (another seed's save: its ring is not filled up by this seed. saveguard.ts)
    const rest = ringRest(e.item, e.count);
    if (!rest) {
      if (e.currentSave && e.count > 0 && chestItems.has(e.item) && (e.reason === "pickedUp" || e.reason === "event")) {
        try { announce(keyWords(e.item)); } catch { /* no HUD */ }
      }
      return;
    }
    const options = { count: rest, key: `ring:${seed}:${e.item}` };
    void onItsWay(e.item, options, ask(e.item, options)).then((r) => {
      log.info(`keys: the key ring of ${dungeonOf(e.item)}: ${rest} more keys (${String(r)})`);
      if (r !== "given") return;
      try { announce(keyWords(e.item, grantCount(e.item))); } catch { /* (no HUD now) */ }
    }, (err) => log.warn(`keys: the key ring's keys not granted: ${err}`));
  });
  if (modelChests.length || refused.some((r) => r.model)) {
    saveLoaded.on(() => { paid = null; });
    seedChecked.on(payChests);
  }
  let frame = 0;
  seedUpdate.on(() => {
    if (++frame % EVERY) return;
    payChests();
    let mode: string | null = null;
    try { mode = state().mode; } catch { mode = null; }
    if (mode === "play") readFlags();
  });
  const kinds = dk.n.reduce<Record<string, number>>((m, [, , k]) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});
  log.info(`keys: seed ${seed}: ${dk.n.length} dungeon items by name (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(", ")}), ` +
    `${ok} chests' rewards, ${refused.length ? `${refused.length} refused for now, ` : ""}rings ${dk.r.map(([d, n]) => `${d} ${n}`).join(", ") || "none"}`);
}
