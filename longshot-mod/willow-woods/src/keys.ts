// Dungeon keys found outside their dungeon (Willow Woods's Dungeon keys and Boss Keys "Anywhere": host/hos_main.c
// oot_dungeon_item). The game counts a key for the dungeon Link is in when he gets it: DungeonInfo.<the dungeon's
// folder>.SmallKeyNum (a count) or .IsGetBossKey. Willow Woods's game code counted one from a check of the seed's
// dungeon_items.txt for its own dungeon instead. On Longshot (the owner, 2026-12-06: Ganon's Castle's Boss Key from a
// pot in Kakariko, and his door would not open) the mod does it: each key check that lies outside its dungeon, once
// done, is counted for its dungeon, once a save (storage.save "keysGiven"). Got in another dungeon, the count the game
// gave that dungeon is taken back too, when the mod saw it got (not for one already done when the save was loaded:
// that key may have been used since). The same for a map and a compass (Maps and compasses: Anywhere: IsGetMap,
// IsGetCompass). Key rings (oot_keyring): a dungeon's small key of the shuffle is all its keys (keyrings.txt): counted
// so many for its dungeon, and got in its own dungeon (the game gave one), the rest added.
import { flags, state, update } from "longshot/game";
import { save } from "longshot/storage";
import log from "longshot/log";
import { notify } from "longshot/ui";
import { KEY_DUNGEONS } from "./logic.ts";

export interface KeyCheck {
  id: string; folder?: string; name?: string;
  key?: { dungeon: string; boss: boolean };
  dungeonItem?: { dungeon: string; flag: string };
}

/** What a check's dungeon item sets: its dungeon, the flag's last part, and whether it is a count. */
export interface DungeonGot { dungeon: string; flag: string; count: boolean }

// (bug 141, Willow Woods's DUNGEON_WORDS and hos_oot_get_name: a small key from a Kokiri Forest chest said only "You found
// a small key!", not whose. The get window's words are the game's here (Longshot 4.0 lets no mod change them: bug 229),
// so a notice says whose, as the mod counts it. A pot's key says it already: its pick-up is the dungeon's own,
// rando_seed.py DUNGEON_PICKUP)
const DUNGEON_SAY: Readonly<Record<string, string>> = {
  InsideTheDekuTree: "the Deku Tree", DodongoCavern: "Dodongo's Cavern", InsideJabuJabuBelly: "Jabu-Jabu's Belly",
  BottomOfTheWell: "the Bottom of the Well", ForestTemple: "the Forest Temple", FireTemple: "the Fire Temple",
  IceCavern: "the Ice Cavern", WaterTemple: "the Water Temple", ShadowTemple: "the Shadow Temple",
  SpiritTemple: "the Spirit Temple", GerudoTrainingGround: "the Gerudo Training Ground", InsideGanonCastle: "Ganon's Castle",
};

/** The notice for a dungeon item found away from its dungeon (Willow Woods's words), or null: a pot's (its own words). */
export function awayWords(c: KeyCheck & { name?: string }): string | null {
  const it = itemOf(c);
  if (!it || !away(c) || /^Pot #/.test(c.name ?? "")) return null;
  const d = DUNGEON_SAY[it.dungeon] ?? it.dungeon;
  if (it.flag === "SmallKeyNum") return `You found a small key for ${d}!`;
  if (it.flag === "IsGetBossKey") return `You found the boss key of ${d}!`;
  if (it.flag === "IsGetMap") return `You found the map of ${d}!`;
  if (it.flag === "IsGetCompass") return `You found the compass of ${d}!`;
  return null;
}

const KEY = "keysGiven";
const EVERY = 30;   // (frames between two looks)

/** The dungeon item a check gives, or null. */
export function itemOf(c: KeyCheck): DungeonGot | null {
  if (c.key) return { dungeon: c.key.dungeon, flag: c.key.boss ? "IsGetBossKey" : "SmallKeyNum", count: !c.key.boss };
  if (c.dungeonItem) return { dungeon: c.dungeonItem.dungeon, flag: c.dungeonItem.flag, count: false };
  return null;
}

/** The flag a key counts in: a dungeon's Boss Key, or its small keys' count. */
export function keyFlag(dungeon: string, boss: boolean): string {
  return `DungeonInfo.${dungeon}.${boss ? "IsGetBossKey" : "SmallKeyNum"}`;
}

/** Whether a check's dungeon item lies outside its dungeon (the game then counts it for another place). */
export function away(c: KeyCheck): boolean {
  const it = itemOf(c);
  return !!it && !!c.folder && c.folder !== it.dungeon;
}

/** The dungeon a check lies in, when it is one with keys (the game counted its item there). */
export function dungeonOf(c: KeyCheck): string | null {
  return c.folder && KEY_DUNGEONS.includes(c.folder) ? c.folder : null;
}

/** What the mod adds for a check: a count (a key: the ring's keys away, the rest of them in its own dungeon) or a flag
 *  set (1); 0: nothing to add (the game's own is right). */
export function adds(c: KeyCheck, rings: Readonly<Record<string, number>>): number {
  const it = itemOf(c);
  if (!it) return 0;
  const ring = it.count ? (rings[it.dungeon] ?? 1) : 1;
  if (away(c)) return ring;
  return it.count ? ring - 1 : 0;
}

let checks: readonly KeyCheck[] = [];
let rings: Readonly<Record<string, number>> = {};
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
  const it = itemOf(c)!;
  const flag = `DungeonInfo.${it.dungeon}.${it.flag}`;
  const now = read(flag);
  if (now === null) { log.warn(`keys: ${flag} is not in this game's flags`); return false; }
  const n = adds(c, rings);
  const want = it.count ? now + n : 1;
  if (!flags.set(flag, want)) return false;   // (not in play: tried again)
  let undone = "";
  const other = dungeonOf(c);
  if (seenGot && away(c) && other && other !== it.dungeon) {
    // (the game counted it for the dungeon it was got in: taken back there)
    const there = `DungeonInfo.${other}.${it.flag}`, was = read(there);
    const ownHeld = !it.count && checks.some((k) => { const o = itemOf(k); return o && !o.count && o.flag === it.flag && o.dungeon === other && !away(k) && isDone(k); });
    if (was !== null && was > 0 && !ownHeld) { flags.set(there, it.count ? was - 1 : 0); undone = `, ${there} ${was} -> ${it.count ? was - 1 : 0}`; }
  }
  log.info(`keys: ${it.flag} of ${it.dungeon} from ${c.folder} (${c.id}): ${flag} ${now} -> ${want}${undone}`);
  const words = seenGot ? awayWords(c) : null;   // (said as it is found, not for one done before the save was loaded)
  if (words) { try { notify(words, { key: "willow-woods:dungeon-item", seconds: 6 }); } catch { /* (no HUD now) */ } }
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

/** Starts it for the seed's checks (those whose dungeon item the game counts wrongly) and its key rings, with the
 *  page's own reading of done. */
export function startKeys(all: readonly KeyCheck[], done: (c: KeyCheck) => boolean,
                          keyrings: Readonly<Record<string, number>> = {}): void {
  rings = keyrings;
  checks = all.filter((c) => adds(c, rings) > 0);
  if (!checks.length) return;
  isDone = done;
  load();
  save.loaded.on(() => load());
  update.on(step);
  log.info(`keys: ${checks.length} dungeon items counted by the mod (away from their dungeon, or a key ring)`);
}
