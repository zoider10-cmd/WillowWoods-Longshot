// The shop shelves of a family (Progressive items): the running mod's half (shelfplan.ts says the whole). In play, it
// finds each shelf's placement in its map (read.placements, once a session: the actor is the seed's shelf actor, or a
// tier's when an earlier plan changed it, and its id the same), then keeps the plan setting to what Link's levels ask
// for, at once. The shelves change at the next start: the game reads a map's placements as it is started. (Kept at each
// save instead, so a wallet bought and not saved would not move them (the owner's run, 2026-12-06), the plan was never
// kept: saveWriting was not seen at the save menu's saves in Longshot 4.0, the same day. So it is kept at once again,
// and a save loaded with less than the last run had shows the shelves one step on until the next start.)
import { saveWriting, state, update } from "longshot/game";
import { read } from "longshot/content";
import { get, set } from "longshot/settings";
import log from "longshot/log";
import { FAMILIES, familyOf, levelsNow } from "./progressive.ts";
import { mapOfFile, planText, PLAN_SETTING, shelfActor, type ShelfChange } from "./shelfplan.ts";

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
  if (++frame % EVERY) return;
  if (state().mode !== "play") return;   // (only with a save in play: the title's levels are none)
  if (!finding) { finding = true; findIds().catch((e) => log.warn(`shelves: ${e}`)); return; }
  if (shelves.some((s) => !ids.has(`${s.file}|${s.actor}`))) return;
  wanted = planText(seedId, planFor(shelves, (s) => ids.get(`${s.file}|${s.actor}`) ?? null, levelsNow()));
  keep();
}

/** The plan kept: what Link has now. */
function keep(): void {
  const text = wanted;
  if (text === null || text === get(PLAN_SETTING)) return;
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
  update.on(step);
  saveWriting.on(() => log.info("shelves: the game saves"));   // (to learn whether saveWriting is seen: above)
  log.info(`shelves: ${list.length} shelves of a family`);
}
