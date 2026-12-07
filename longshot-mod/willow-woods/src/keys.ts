// Dungeon keys found outside their dungeon (Willow Woods's Dungeon keys and Boss Keys "Anywhere": host/hos_main.c
// oot_dungeon_item). The game counts a key for the dungeon Link is in when he gets it: DungeonInfo.<the dungeon's
// folder>.SmallKeyNum (a count) or .IsGetBossKey. Willow Woods's game code counted one from a check of the seed's
// dungeon_items.txt for its own dungeon instead. On Longshot (the owner, 2026-12-06: Ganon's Castle's Boss Key from a
// pot in Kakariko, and his door would not open) the mod does it: each key check that lies outside its dungeon, once
// done, is counted for its dungeon, once a save (storage.save "keysGiven"). Got in another dungeon, the count the game
// gave that dungeon is taken back too, when the mod saw it got (not for one already done when the save was loaded:
// that key may have been used since).
import { flags, state, update } from "longshot/game";
import { save } from "longshot/storage";
import log from "longshot/log";
import { KEY_DUNGEONS } from "./logic.ts";

export interface KeyCheck { id: string; folder?: string; key?: { dungeon: string; boss: boolean } }

const KEY = "keysGiven";
const EVERY = 30;   // (frames between two looks)

/** The flag a key counts in: a dungeon's Boss Key, or its small keys' count. */
export function keyFlag(dungeon: string, boss: boolean): string {
  return `DungeonInfo.${dungeon}.${boss ? "IsGetBossKey" : "SmallKeyNum"}`;
}

/** Whether a check's key lies outside its dungeon (the game then counts it for another place). */
export function away(c: KeyCheck): boolean {
  return !!c.key && !!c.folder && c.folder !== c.key.dungeon;
}

/** The dungeon a check lies in, when it is one with keys (the game counted its key there). */
export function dungeonOf(c: KeyCheck): string | null {
  return c.folder && KEY_DUNGEONS.includes(c.folder) ? c.folder : null;
}

let checks: readonly KeyCheck[] = [];
let isDone: (c: KeyCheck) => boolean = () => false;
const given = new Set<string>();
const wasDone = new Map<string, boolean>();   // (this session's reads since the save was loaded)
let frame = 0;

function load(): void {
  given.clear();
  wasDone.clear();
  try {
    const v = save.get(KEY);
    if (Array.isArray(v)) for (const id of v) if (typeof id === "string") given.add(id);
  } catch (e) { log.warn(`keys: the slot's list could not be read: ${e}`); }
}

function read(name: string): number | null {
  try { return flags.has(name) ? flags.get(name) : null; } catch { return null; }
}

function give(c: KeyCheck, seenGot: boolean): boolean {
  const { dungeon, boss } = c.key!;
  const flag = keyFlag(dungeon, boss);
  const now = read(flag);
  if (now === null) { log.warn(`keys: ${flag} is not in this game's flags`); return false; }
  if (!flags.set(flag, boss ? 1 : now + 1)) return false;   // (not in play: tried again)
  let undone = "";
  const other = dungeonOf(c);
  if (seenGot && other && other !== dungeon) {
    // (the game counted it for the dungeon it was got in: taken back there)
    const there = keyFlag(other, boss), n = read(there);
    const ownHeld = boss && checks.some((k) => k.key?.boss && k.key.dungeon === other && !away(k) && isDone(k));
    if (n !== null && n > 0 && !ownHeld) { flags.set(there, boss ? 0 : n - 1); undone = `, ${there} ${n} -> ${boss ? 0 : n - 1}`; }
  }
  log.info(`keys: ${boss ? "the Boss Key" : "a small key"} of ${dungeon} from ${c.folder} (${c.id}): ${flag} ${now} -> ${boss ? 1 : now + 1}${undone}`);
  return true;
}

function step(): void {
  if (++frame % EVERY) return;
  const st = state();
  if (st.mode !== "play" || st.loading) return;
  let changed = false;
  for (const c of checks) {
    if (given.has(c.id)) continue;
    const done = isDone(c);
    const before = wasDone.get(c.id);
    wasDone.set(c.id, done);
    if (!done) continue;
    if (give(c, before === false)) { given.add(c.id); changed = true; }
  }
  if (changed) {
    try { save.set(KEY, [...given]); } catch (e) { log.warn(`keys: not kept: ${e}`); }
  }
}

/** Starts it for the seed's checks (those of a key outside its dungeon), with the page's own reading of done. */
export function startKeys(all: readonly KeyCheck[], done: (c: KeyCheck) => boolean): void {
  checks = all.filter(away);
  if (!checks.length) return;
  isDone = done;
  load();
  save.loaded.on(() => load());
  update.on(step);
  log.info(`keys: ${checks.length} dungeon keys lie outside their dungeon: each counted for its own`);
}
