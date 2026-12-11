// The shop shelves of a family (Progressive items): the running mod's half (shelfplan.ts says the whole). In play, it
// finds each shelf's placement in its map (read.placements, once a session: the actor is the seed's shelf actor, or a
// tier's when an earlier plan changed it, and its id the same), then keeps the plan setting to what Link's levels ask
// for, at once. The shelves change at the next start: the game reads a map's placements as it is started. (Kept at each
// save instead, so a wallet bought and not saved would not move them (the owner's run, 2026-12-06), the plan was never
// kept: saveWriting was not seen at the save menu's saves in Longshot 4.0, the same day. So it is kept at once again,
// and a save loaded with less than the last run had shows the shelves one step on until the next start.)
// And at once, in the shop: when Link is in a shelf's map and the shelf there is another tier than his levels ask for,
// the shelf's actor is taken away and the tier's put in its place (actors.despawn and spawn, as pots.ts swaps pots),
// once each visit to the map: a Bracelet bought in one shop shows the Silver Gauntlets in another with no restart.
import { saveWriting, state, update } from "longshot/game";
import { despawn, list, spawn } from "longshot/actors";
import { read } from "longshot/content";
import { get, set } from "longshot/settings";
import log from "longshot/log";
import { FAMILIES, familyOf, levelsNow } from "./progressive.ts";
import { mapOfFile, planText, PLAN_SETTING, shelfActor, type ShelfChange } from "./shelfplan.ts";
import { seedMod, type SeedLib } from "./seedfiles.ts";

/** A shelf of a family the seed has: its map file, its actor (the seed's), the item the seed put there. */
export interface Shelf { file: string; actor: string; item: string }

const EVERY = 60;   // (frames between two looks at the levels)
let shelves: readonly Shelf[] = [];
let seedId = "";
const ids = new Map<string, string | null>();   // (file|actor -> its placement id; null: not found)
let finding = false;
let frame = 0;
let wanted: string | null = null;   // (the plan for what Link has now, kept at the next save)

async function findIds(): Promise<void> {
  for (const s of shelves) {
    const key = `${s.file}|${s.actor}`;
    if (ids.has(key)) continue;
    let id: string | null = null;
    for (const name of [s.actor, `${s.actor}_0`, `${s.actor}_1`, `${s.actor}_2`]) {
      try {
        const all = (await read.placements(mapOfFile(s.file), { actor: name })) ?? [];
        const found = all.filter((p) => p.file === s.file);
        if (found.length) { id = found[0].id; break; }
        if (all.length) log.warn(`shelves: ${name} is in ${all.map((p) => p.file).join(", ")}, not ${s.file}`);
      } catch (e) { log.warn(`shelves: ${s.file}: ${e}`); break; }
    }
    if (!id) log.warn(`shelves: ${s.actor} not found in ${s.file}: it keeps the seed's item`);
    ids.set(key, id);
  }
}

/** The plan for these levels: each shelf found whose tier is not its own. */
export function planFor(list: readonly Shelf[], found: (s: Shelf) => string | null, levels: readonly number[]): ShelfChange[] {
  const out: ShelfChange[] = [];
  for (const s of list) {
    const f = familyOf(s.item);
    const id = found(s);
    if (f < 0 || !id) continue;
    const actor = shelfActor(s.actor, s.item, FAMILIES[f], levels[f] ?? 0);
    if (actor !== s.actor) out.push({ file: s.file, id, actor });
  }
  return out;
}

function step(): void {
  try { swapHere(); } catch (e) { log.warn(`shelves: ${e}`); }
  if (++frame % EVERY) return;
  if (state().mode !== "play") return;   // (only with a save in play: the title's levels are none)
  if (!finding) { finding = true; findIds().catch((e) => log.warn(`shelves: ${e}`)); return; }
  if (shelves.some((s) => !ids.has(`${s.file}|${s.actor}`))) return;
  wanted = planText(seedId, planFor(shelves, (s) => ids.get(`${s.file}|${s.actor}`) ?? null, levelsNow()));
  keep();
}

/** The tier each shelf of this map should show now and the actor it shows: [{ shelf, want, have }] for the shelves of
 *  the map (by its name, as state().map gives it) whose tier is not the one asked for. `shown(s)`: the type of the
 *  shelf's actor in the map now (the seed's or a tier's), null when it is not there. */
export function swapsFor(list: readonly Shelf[], map: string, shown: (s: Shelf) => string | null,
                         levels: readonly number[]): { shelf: Shelf; want: string; have: string }[] {
  const out: { shelf: Shelf; want: string; have: string }[] = [];
  for (const s of list) {
    const f = familyOf(s.item);
    if (f < 0 || mapOfFile(s.file) !== map) continue;
    const have = shown(s);
    const want = shelfActor(s.actor, s.item, FAMILIES[f], levels[f] ?? 0);
    if (have && have !== want) out.push({ shelf: s, want, have });
  }
  return out;
}

/** The type of a shelf's actor in the map now: its own or one of its tiers' (`<shelf>_<k>`). */
function shownNow(s: Shelf): string | null {
  for (const a of list({ type: s.actor }).concat(...[0, 1, 2, 3].map((k) => list({ type: `${s.actor}_${k}` })))) {
    if (a.type === s.actor || a.type.startsWith(s.actor + "_")) return a.type;
  }
  return null;
}

let swapMap: string | null = null, swapIn = 0, swapsDone = new Set<string>();
const SWAP_AFTER = 30;   // (frames in play in the map before its shelves are looked at)

function swapHere(): void {
  const st = state();
  if (st.map !== swapMap) { swapMap = st.map; swapIn = 0; swapsDone = new Set(); }
  if (st.mode !== "play" || st.loading || !st.map) { swapIn = 0; return; }
  if (++swapIn < SWAP_AFTER || swapIn % 15) return;
  for (const w of swapsFor(shelves, st.map, shownNow, levelsNow())) {
    const key = `${w.shelf.file}|${w.want}`;
    if (swapsDone.has(key)) continue;
    const a = list({ type: w.have })[0];
    if (!a?.position || !despawn(a.actor)) continue;
    swapsDone.add(key);
    const r = a.rotation;
    spawn({ type: w.want, position: a.position, rotation: r ? { yaw: r.yaw, pitch: r.pitch, roll: r.roll } : undefined }).then(
      (made) => log.info(`shelves: ${w.have} shows ${w.want} now${made ? "" : ": the game did not make it"}`),
      (e) => log.warn(`shelves: ${w.want} not made: ${e}`));
  }
}

let keeper: SeedLib | null = null;   // (the seed mod, when it keeps the plan: since 2026-12-10, seedfiles.ts seedMod)
let handed: string | null = null;    // (the plan last handed to it)

/** The plan kept: what Link has now. By the seed mod when it keeps it (its own setting, which its content module reads
 *  at the next start), else in this mod's own setting, as before (content.ts). */
function keep(): void {
  const text = wanted;
  if (text === null) return;
  if (keeper?.setPlan) {
    if (text === handed) return;
    handed = text;
    keeper.setPlan(text).then(
      (changed) => { if (changed) log.info(`shelves: the plan is now ${text} (kept by the seed mod; the shelves change at the next start)`); },
      (e) => { handed = null; log.warn(`shelves: the seed mod did not keep the plan: ${e}`); });
    return;
  }
  if (text === get(PLAN_SETTING)) return;
  try {
    set(PLAN_SETTING, text);
    log.info(`shelves: the plan is now ${text} (the shelves change at the next start)`);
  } catch (e) { log.warn(`shelves: the plan could not be kept: ${e}`); }
}

/** Starts keeping the plan for a seed's shelves (none: nothing to do). */
export function startShelves(seed: string, list: readonly Shelf[]): void {
  if (!list.length) return;
  shelves = list;
  seedId = seed;
  seedMod().then((lib) => {
    keeper = lib;
    log.info(`shelves: the plan is kept by ${lib ? "the seed mod" : "this mod"}`);
    update.on(step);
  });
  saveWriting.on(() => log.info("shelves: the game saves"));   // (to learn whether saveWriting is seen: above)
  log.info(`shelves: ${list.length} shelves of a family`);
}
