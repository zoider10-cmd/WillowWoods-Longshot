// Willow Woods on Longshot: the randomizer's script part (stage 2 of share/design-longshot-mod.md in Willow Woods).
// The seed's game files are a mod of their own (its romfs, as tools/rando/rando_seed.py writes it); this script does what
// Willow Woods's own build did in its host code, through Longshot's mod API (by the MagicBeanDev team and Longshot's
// contributors, GPL-3.0-or-later):
// - the seed's starting items, given once to a save that lacks them (host/hos_main.c oot_start_items);
// - the flags a setting keeps set in a save made before it (Open Door of Time: oot_time_door);
// - the cutscenes skipped (oot_skip_cutscene_locked), by name, the list of the map Link is in (src/skips.ts);
// - the Checks page: the seed's checks by area, and which are done (src/checklist.tsx);
// - a shop's shelf bought kept bought: its "still for sale" flag put out (oot_shelf_flags: src/sales.ts);
// - a lying piece, a boss's heart, the sun's arrows and Ruto's Letter give the seed's item (oot_piece_gives: src/pieces.ts).
// The R item wheel's fix (bug 57) is no script: the code patches mod, willow-woods-patches, holds it.
// What the seed asks for is data/seed.json, written by tools/seed_to_mod.py from the seed's folder: the player's seed
// mod's (willowwoods/seed, through its script), else this mod's own (src/seedfiles.ts).

import { update, state, flags } from "longshot/game";
import { grant, held } from "longshot/items";
import { seedSource, type Source } from "./seedfiles.ts";
import log from "longshot/log";
import { skips } from "longshot/rules";
import { skipsFor } from "./skips.ts";
import { setRecordsSeed, startRecords } from "./records.ts";
import { checkDone, mountChecklist, startChecklist, type Check, type Triforce } from "./checklist.tsx";
import type { Hint } from "./hints.ts";
import type { Door } from "./doors.ts";
import { familyOf, level, startProgressive } from "./progressive.ts";
import { startTier, UNREAD } from "./starttiers.ts";
import { save } from "longshot/storage";
import { startShelves, type Shelf } from "./shelves.ts";
import { startMagic } from "./magic.ts";
import { startQol } from "./qol.ts";
import { startPots } from "./pots.ts";
import { startSales, type ShelfCheck } from "./sales.ts";
import { startPieces, type Swap } from "./pieces.ts";
import { startGifts, type Gift } from "./gifts.ts";
import { startTimeDoor } from "./timedoor.ts";
import { startHolders } from "./holders.ts";
import { startPedestal } from "./pedestal.ts";
import { startSwordPull } from "./swordpull.ts";
import { startStats } from "./stats.ts";
import { startHealth } from "./health.ts";
import { startJabu } from "./jabu.ts";
import { startStaleGuard } from "./staleguard.ts";
import { startSpin } from "./spin.ts";
import { startKeep } from "./keep.ts";
import { startVisited } from "./visited.ts";
import { startPlayed } from "./played.ts";
import { startArrows } from "./arrows.ts";

export interface StartItem { item: string; ammo?: string; count?: number }
export interface Seed {
  seed: string; startItems: StartItem[]; flags: Record<string, number>;
  skips?: Record<string, string[]>;      // (map name's start -> the events skipped there: tools/skip_table.py)
  checks?: Check[];                      // (the Checks page's: area, name, placement id)
  triforce?: Triforce;                   // (Triforce Hunt: the pieces required and in the seed)
  hints?: Hint[];                        // (the Gossip Stones: each one's place and what it says, rando_hints.txt)
  doors?: Door[];                        // (Dungeon entrances: entrances.txt)
  bosses?: Door[];                       // (Boss shuffle: boss_doors.txt)
  progressive?: boolean;                 // (Progressive items: the stamp's "progressive 1")
  shelves?: Shelf[];                     // (its shop shelves of a family: shelf_tiers.txt)
  magic?: boolean;                       // (Magic and the fairies' gifts: the stamp's "magic 1")
  // (a seed of many checks keeps them beside seed.json, data/checks-<n>.json, this many files: Longshot reads a JSON
  // file of at most 262144 bytes, and the owner's seed of 864 checks was past it, tools/seed_to_mod.py PART)
  checkParts?: number;
  keyrings?: Record<string, number>;     // (Key rings: the keys each dungeon's ring is, keyrings.txt)
  pickupTiers?: string[];                // (Progressive items: the tiers the seed made pick-ups, skull_tiers.txt)
  bossFlag?: string;                     // (Boss shuffle: the flag its rooms' doors share, tools/longshot_seed.py)
  doorSong?: boolean;                    // (Open Door of Time "With the Song of Time": src/timedoor.ts)
  jabuAdult?: boolean;                   // (Jabu-Jabu as an adult: jabu_adult.txt, src/jabu.ts)
}

let seed: Seed | null = null;
const asked = new Set<string>();    // (this session's grants, so a frame doesn't ask twice before the item arrives)
let flagsDone = false;              // (set again at each load: a save loaded may lack them)
let lastMap: string | null = null;
const missing = new Set<string>();   // (flags this game lacks, said once)
let armed: { key: string | null; rules: { remove(): boolean }[] } = { key: null, rules: [] };
const unlisted = new Set<string>();  // (maps with no list, said once)

// An item counts as held when Link has it, or a bigger one of its family (as oot_start_held).
export function holds(name: string, have: (n: string) => number | null): boolean | null {
  const own = have(name);
  if (own === null) return null;
  if (own > 0) return true;
  if (name === "Item_Hookshot") return (have("Item_Longshot") ?? 0) > 0;
  if (name === "Item_Ocarina_Fairy") return (have("Item_Ocarina_Time") ?? 0) > 0;
  if (name.endsWith("_Small")) {
    const stem = name.slice(0, -"_Small".length);
    return (have(stem + "_Medium") ?? 0) > 0 || (have(stem + "_Large") ?? 0) > 0;
  }
  return false;
}

const GIVEN_KEY = "startGiven";

function givenRecord(): Set<string> {
  try { const v = save.get(GIVEN_KEY); return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []); }
  catch { return new Set(); }
}

function giveStartItems(s: Seed): void {
  for (const it of s.startItems) {
    const tier = startTier(it.item, 0);
    if (tier.own) {
      const f = familyOf(it.item);
      let have = 0;
      try { have = level(f, (n) => held(n) ?? 0); } catch { return; }
      const now = startTier(it.item, have);
      if (!now.give) continue;
      const key = `start:${s.seed}:${it.item}:${have}`;
      if (asked.has(key)) continue;   // (one tier at a time: the next once this one is held)
      asked.add(key);
      log.info(`starting item ${it.item}: ${now.give} (the family at ${have})`);
      void grant(now.give, { key });
      if (have === 0 && it.ammo && it.count && it.count > 0)   // (its first ammo with the family's first)
        void grant(it.ammo, { count: Math.min(it.count, 999), key: `${key}:ammo` });
      continue;
    }
    const key = `start:${s.seed}:${it.item}`;
    if (asked.has(key)) continue;
    if (UNREAD.has(it.item)) {
      const given = givenRecord();
      asked.add(key);
      if (given.has(it.item)) continue;
      log.info(`starting item ${it.item} (once a save)`);
      void grant(it.item, { key });
      given.add(it.item);
      try { save.set(GIVEN_KEY, [...given]); } catch (e) { log.warn(`starting items: the record not kept: ${e}`); }
      continue;
    }
    const has = holds(it.item, held);
    if (has === null) return;          // (the pouch can't be read yet: next frame)
    asked.add(key);
    if (has) continue;
    log.info(`starting item ${it.item}`);
    void grant(it.item, { key });
    if (it.ammo && it.count && it.count > 0)
      void grant(it.ammo, { count: Math.min(it.count, 999), key: `${key}:ammo` });
  }
}

function setFlags(s: Seed): void {
  for (const [name, value] of Object.entries(s.flags)) {
    if (!flags.has(name)) {
      if (!missing.has(name)) { missing.add(name); log.warn(`flag ${name}: not in this game`); }
      continue;
    }
    if (flags.get(name) === value) continue;
    let took = false;
    try { took = flags.set(name, value); }
    catch (e) {                         // (refused: the game's deny list; the others are still set)
      if (!missing.has(name)) { missing.add(name); log.warn(`flag ${name}: not set: ${e}`); }
      continue;
    }
    if (took) log.info(`flag ${name} set to ${value} (a save from before the setting)`);
    else return;                        // (not in play after all: the next frame)
  }
  flagsDone = true;
}

// The skips of the map Link is in; the last map's are kept while a map with no list (a load, the title) is up.
function armSkips(s: Seed, map: string | null): void {
  if (!s.skips || !map) return;
  const want = skipsFor(map, s.skips);
  if (!want) {
    if (!unlisted.has(map)) { unlisted.add(map); log.info(`skips: no list for map ${map}`); }
    return;
  }
  if (want.key === armed.key) return;
  for (const r of armed.rules) r.remove();
  const rules: { remove(): boolean }[] = [];
  for (const event of want.events) {
    try { rules.push(skips.add({ event })); }
    catch (e) { log.warn(`skips: ${event}: ${e}`); }
  }
  armed = { key: want.key, rules };
  log.info(`skips: map ${map}: ${rules.length} cutscenes (${want.key}'s list)`);
}

/** The seed's data: seed.json, and its checks' parts joined in their order when it keeps them beside it. From the
 *  player's seed mod when it hands them over, else this mod's own data/ (src/seedfiles.ts). */
async function readSeed(source: Source): Promise<Seed> {
  const s = source.seed as Seed;
  const parts = s.checkParts ?? 0;
  if (parts > 0) {
    let read: unknown[];
    if (source.from === "own data") {
      read = await Promise.all(Array.from({ length: parts }, (_, n) => source.read(`checks-${n}`)));
    } else {
      // (one part at a time from the seed mod: each answer is turned from JSON in this mod's frame, ~150 KB a part)
      read = [];
      for (let n = 0; n < parts; n++) read.push(await source.read(`checks-${n}`));
    }
    s.checks = read.flatMap((part) => part as Check[]);
  }
  return s;
}

// (the seed's parts started one a frame, not all in the frame the seed was read: together, with the Checks page's first
// drawing, they took 5 ms of one frame here, and the owner's second PC (an i7-8700) is about half as fast: past what
// Longshot lets a mod's frame take, 2026-12-07)
const starts: (() => void)[] = [];
startRecords();   // (first, before the parts that keep records: bug 282, records.ts)
update.on(() => { const next = starts.shift(); if (next) next(); });

seedSource().then(readSeed).then((v) => {
  seed = v;
  setRecordsSeed(seed.seed);   // (before the parts that read records start: a load waiting for it puts them back now)
  log.info(`seed ${seed.seed}: ${seed.startItems.length} starting items, ${Object.keys(seed.flags).length} flags, ${seed.checks?.length ?? 0} checks${seed.triforce ? `, Triforce Hunt ${seed.triforce.need} of ${seed.triforce.total}` : ""}`);
  const s = seed;
  if (s.progressive) starts.push(() =>
    startProgressive((s.checks ?? []).filter((c) => c.upgrade).map((c) => ({ id: c.id, item: c.upgrade!, name: c.name, folder: c.folder,
      kind: c.pot ? "pot" as const : /^Gold Skulltula/.test(c.name) ? "skull" as const : undefined })), s.pickupTiers ?? []));
  if (s.progressive) starts.push(() => startShelves(s.seed, s.shelves ?? []));
  // (the gifts got: the Doubled Magic checks done, and one the seed starts with; the pouch holds only one, bug 276)
  if (s.magic) starts.push(() => startMagic(() => (s.checks ?? []).filter((c) => c.magic && checkDone(c.id) === true).length
    + s.startItems.filter((it) => it.item === "Item_FairyBless_MPDouble").length));
  starts.push(() => startPots((s.checks ?? []).filter((c) => c.pot && c.folder).map((c) => ({ id: c.id, item: c.pot!, folder: c.folder!, look: c.potLook, actor: c.potActor }))));
  if (s.doorSong) starts.push(() => startTimeDoor());
  if (s.jabuAdult) starts.push(() => startJabu());
  starts.push(() => startGifts((s.checks ?? []).filter((c): c is Check & Gift => !!c.gift), !!s.progressive));
  starts.push(() => startPieces(s.seed, (s.checks ?? []).filter((c): c is Check & Swap => !!c.swap), !!s.progressive));
  starts.push(() => startHolders(s.seed, (s.checks ?? []).filter((c) => /^Gold Skulltula/.test(c.name) && c.folder && c.at)
    .map((c) => ({ id: c.id, folder: c.folder!, at: c.at!, dungeon: c.key ? `Item_Dungeon_${c.key.boss ? "BossKey" : "SmallKey"}_${c.key.dungeon}`
        : c.dungeonItem ? `Item_Dungeon_${c.dungeonItem.flag.replace("IsGet", "")}_${c.dungeonItem.dungeon}` : undefined }))));
  starts.push(() => startStaleGuard(s.seed, s.startItems.map((it) => it.item)));
  starts.push(() => startSpin());
  starts.push(() => startKeep());
  starts.push(() => startVisited());
  starts.push(() => startPlayed());
  starts.push(() => startArrows((s.checks ?? []).flatMap((c) => (c.shelf?.flag ? [c.shelf.flag] : []))));
  const pedestal = (s.checks ?? []).find((c) => c.pedestal)?.pedestal;
  if (pedestal) starts.push(() => startPedestal(s.seed, pedestal));
  starts.push(() => startSwordPull());
  starts.push(() => startStats(s.seed));
  starts.push(() => startHealth());
  starts.push(() => startSales((s.checks ?? []).filter((c): c is Check & ShelfCheck => !!c.shelf && !!c.folder)));
  starts.push(() => startChecklist(s.checks ?? [], s.triforce ?? null, s.hints ?? [], s.doors ?? [], s.bosses ?? [], s.bossFlag ?? null, s.keyrings ?? {}));
  starts.push(() => mountChecklist());
}, (e) => log.warn(`the seed's data could not be read (${e}): its starting items, flags and checks are left out`));

startQol();

update.on(() => {
  if (!seed) return;
  const st = state();
  if (st.map !== lastMap) { lastMap = st.map; flagsDone = false; asked.clear(); armSkips(seed, st.map); }
  if (st.mode !== "play") return;
  if (!flagsDone) setFlags(seed);
  giveStartItems(seed);
});
