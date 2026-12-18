// main()'s front, at placement 64, for a NEW seed (rando_seed.py at Hookshot ef7532a2):
//   - settingsOf: the options file's lines to main's `a`, which, keys_mode, logic_now, shield_shelf, the seed and its
//     stamp (13536-14007: settings() 9534, start_option 9501, start_codes 9495, triforce_numbers 6720, the stamp's
//     `rest` and words: streams/stamp.ts);
//   - worldOf: the world (each map file's actors, a neutral form: see World) to main's chests, map files, the actors'
//     marks, the areas' exits and named parts, the Gold Skulltulas, pieces, bosses' hearts, the sun's and Ruto's,
//     pots and the actors each map file places (14008-14145: chests 3622, marks 9881, hearts 10477, boss_hearts 10497,
//     boss_hearts_into 13419, sun_arrows 10539, ruto_letter 10534, skulltulas 4216, stays_why 3580).
// Not here (a new seed in Longshot has none of them): an old seed in the game folder made again (same_seed, its
// placement, SEED_TRY_FILE, USER_RULES_FOUND), the test files (test_drops, test_chests, test_gifts, test_pickups, test
// pins, test_placement), Archipelago, --if-changed, and the command line's other switches (taken as not given).

import { FS, PyMap, cmpStr, type Rec } from "../../logic/src/py.ts";
import { pyInt, pyStrip } from "./pytext.ts";
import { UNRESTRICTED_FROM, type Consts, type Spot } from "../../logic/src/needs.ts";

export const PLACEMENT = 64;

// ---- the settings ----

/** settings()'s keys (9536), all 0 unless the file says otherwise */
const SETTING_KEYS = ["rando_gerudo_card", "rando_on", "rando_seed", "rando_chests", "rando_keys", "rando_keyrings", "rando_entrances",
  "rando_entrances_mix", "rando_boss_shuffle", "rando_no_logic", "rando_major", "rando_open_deku", "rando_open_forest", "rando_skip_intro",
  "rando_skip_cutscenes", "rando_skulltulas", "rando_quests", "rando_frogs", "rando_light_arrows", "rando_start_rupees", "rando_scrubs",
  "rando_shops", "rando_progressive", "rando_songs", "rando_heart_pieces", "rando_shop_shelves", "rando_sword_shield",
  "rando_dungeon_rewards", "rando_open_door", "rando_ammo_pickups", "rando_rupee_fill", "rando_skulltulas_day", "rando_jabu_adult",
  "rando_adult_doors", "rando_ganon_bridge", "rando_hints", "rando_ageless", "rando_letter", "rando_magic", "rando_ageless_items",
  "rando_ageless_tunics", "rando_chest_size", "rando_bridge_medallions", "rando_master_sword", "rando_dampe_hookshot",
  "rando_epona_song", "rando_ocarinas", "rando_castle_guards", "rando_free_scarecrow", "rando_any_fish", "rando_skull_kid_fast",
  "rando_skip_tower", "rando_fairy_prices", "rando_archery_wins", "rando_fast_push", "rando_low_health", "rando_triforce_hunt",
  "rando_triforce_need", "rando_soil_bottle", "rando_gerudo_guards", "rando_house_hints", "rando_maps", "rando_boss_keys", "rando_pots"];

/** main's stop (sys.exit) before anything is made: the words Python says */
export class FrontStop extends Error {}

const strip = pyStrip;
/** a file's lines as Python's text mode and `for line in f` give them (universal newlines) */
const fileLines = (text: string): string[] => {
  const t = text.replace(/\r\n?/g, "\n");
  const out = t.split("\n");
  if (out[out.length - 1] === "") out.pop();
  return out;
};

/** settings(game) (9534): the randomizer's lines of the options file's text, 0 where it does not say. Python's int()
 *  of any size: rando_seed past 2^53 a bigint, the others a number (no other is read past a comparison) */
export function settings(text: string): Record<string, number | bigint> {
  const got: Record<string, number | bigint> = {};
  let chests: number | bigint = 0;
  for (const k of SETTING_KEYS) got[k] = 0;
  for (const line of fileLines(text.replace(/^﻿/, ""))) {   // (utf-8-sig)
    const i = line.indexOf("=");
    if (i < 0) continue;
    const key = strip(line.slice(0, i)), value = strip(line.slice(i + 1));
    if (!(key in got)) continue;
    const n = pyInt(value);
    if (n === null) {
      if (key === "rando_on" || key === "rando_chests" || key === "rando_seed") {
        throw new FrontStop(`The settings file's ${key} is "${value.slice(0, 40)}", which isn't a number. Choose the randomizer's settings again. Nothing written.`);
      }
      continue;
    }
    got[key] = key === "rando_seed" ? n : Number(n);
    if (key === "rando_chests") chests = n;
  }
  if (!(chests >= 0 && chests <= 3)) {
    throw new FrontStop(`The settings file's rando_chests is ${chests}, and it can be 0 to 3. Choose the randomizer's settings again. Nothing written.`);
  }
  return got;
}

/** start_option(game) (9501): the first rando_start_items line's value (the file read as utf-8, not utf-8-sig) */
export function startOption(text: string): string {
  for (const line of fileLines(text)) {
    const i = line.indexOf("=");
    if (i >= 0 && strip(line.slice(0, i)) === "rando_start_items") return strip(line.slice(i + 1));
  }
  return "";
}

/** start_codes(text) (9495): the known codes, in START_ITEMS' order */
export function startCodes(C: Consts, text: string | null): string[] {
  const want = new Set((text ?? "").split(",").map((c) => strip(c).toUpperCase()));
  return [...(C.START_ITEMS as PyMap).keys()].filter((c) => want.has(c));
}

/** triforce_numbers(hunt, need) (6720) */
export function triforceNumbers(C: Consts, hunt: number, need: number): [number, number] {
  const counts = C.TRIFORCE_COUNTS as number[];
  const total = hunt > 0 && hunt < counts.length ? counts[hunt] : 0;
  return [total, need > 0 ? Math.min(total, need * (C.TRIFORCE_NEED_STEP as number)) : total];
}

export interface FrontOverrides {
  /** --seed: in place of the options file's rando_seed, and the randomizer counts as on */
  seed?: number | bigint | null;
  /** --dry-run (moves nothing; kept in `a` as Python's) */
  dryRun?: boolean;
  /** the placement the seed is made at: 64 (left out), or 65 (logic/src/needs.ts PLACEMENTS: its tables are
   *  ruleTableFiles(65)'s, and the stamp says 65) */
  placement?: number;
}

export interface Front {
  /** main()'s `a` as the rule making reads it (vars(a) without romfs and game), at 14146 */
  a: Rec;
  on: boolean;
  seed: number | bigint;
  which: number;
  keysMode: number;
  logicNow: boolean;
  shieldShelf: boolean;
  placement: number;
  /** the settings as the stamp reads them (main's `rest`, 13809: before the changes placement 64 makes), and which and
   *  logic_now then: hints/src/files.ts seedStamp makes the stamp of them */
  stampArgs: Rec;
  whichAtStamp: number;
  logicNowAtStamp: boolean;
  /** main's early end (13996): nothing to shuffle */
  nothing: string | null;
  /** what main printed that a player would read (the notes, not the progress lines) */
  notes: string[];
}

/** main() 13649-14003 for a new seed at placement 64, from the options file's text */
export function settingsOf(C: Consts, optionsText: string, over: FrontOverrides = {}): Front {
  const got = settings(optionsText);
  const ini = got as Record<string, number>;   // (all but rando_seed numbers)
  const notes: string[] = [];
  // (argparse's values, in its order: the command line gives only --seed and --dry-run)
  const a: Record<string, any> = {
    seed: over.seed ?? null, chests: null, keys: null, event_chests: false, no_logic: false, open_deku: false, open_forest: false,
    open_door: false, skip_intro: false, skip_cutscenes: false, skulltulas: null, quests: false, frogs: false, light_arrows: false,
    scrubs: false, shops: null, shop_shelves: null, sword_shield: null, ageless: null, start: null, deku_open: false, well_open: false,
    jabu_adult: false, free_scarecrow: false, castle_guards: false, gerudo_card: false, ocarinas: false, epona_song: false,
    dungeon_chests: false, chest_size: false, letter: false, master_sword: false, dampe_hookshot: false, hints: false,
    skulltulas_day: false, heart_pieces: false, songs: null, dungeon_rewards: null, progressive: false, start_rupees: false,
    if_changed: false, dry_run: over.dryRun ?? false, ap_export: null, ap_placements: null, ap_use: null, ap_leave: false, ap_setup: null,
    ap_name: "Player", wait: false,
  };
  const on = ini.rando_on !== 0 || a.seed !== null;
  const seed: number | bigint = a.seed !== null ? a.seed : got.rando_seed;
  let which = a.chests !== null ? a.chests : ini.rando_chests;
  let keysMode = a.keys !== null ? a.keys : ini.rando_keys;
  which = which >= 0 && which <= 3 ? which : 0;
  keysMode = keysMode >= 0 && keysMode <= 2 ? keysMode : 0;
  a.event_chests = a.event_chests || ini.rando_major !== 0;
  a.songs = a.songs !== null ? a.songs : ini.rando_songs;
  a.ocarina = !!C.SONGS_ANYWHERE && (a.songs === 3 || (!!(a.ocarinas || ini.rando_ocarinas === 1) && (a.songs === 1 || a.songs === 2)));
  a.songs = a.songs === 3 ? 2 : a.songs;
  a.songs = a.songs === 1 || a.songs === 2 ? (C.SONGS_ANYWHERE ? a.songs : 1) : 0;
  a.dungeon_rewards = a.dungeon_rewards !== null ? a.dungeon_rewards : ini.rando_dungeon_rewards;
  a.dungeon_rewards = (a.dungeon_rewards === 1 || a.dungeon_rewards === 2) && C.REWARDS_READY ? 1 : 0;
  a.heart_pieces = a.heart_pieces || ini.rando_heart_pieces !== 0;
  a.skulltulas_day = a.skulltulas_day || ini.rando_skulltulas_day !== 0;
  a.hints = a.hints || ini.rando_hints !== 0;
  a.chest_size = a.chest_size || ini.rando_chest_size !== 0;
  a.epona_song = a.epona_song || ini.rando_epona_song !== 0;
  a.castle_guards = a.castle_guards || ini.rando_castle_guards !== 0;
  a.gerudo_guards = ini.rando_gerudo_guards !== 0;
  const shut = ((C.ADULT_DOORS_SHUT as PyMap<string[]>).get(String(ini.rando_adult_doors)) ?? []) as string[];
  a.deku_shut = shut.includes("InsideTheDekuTree") && !a.deku_open;
  a.well_shut = shut.includes("BottomOfTheWell") && !a.well_open;
  a.jabu_adult = a.jabu_adult || ini.rando_jabu_adult !== 0;
  a.house_hints = ini.rando_house_hints !== 0;
  a.maps = [0, 1, 2].includes(ini.rando_maps) ? ini.rando_maps : 0;
  a.pots = ini.rando_pots === 1;
  a.boss_shuffle = ini.rando_boss_shuffle === 1;
  a.entrance_mix = ini.rando_entrances === 4 || (ini.rando_entrances_mix === 1 && ini.rando_entrances === 3);
  a.entrances = ini.rando_entrances === 4 ? 4 : (C.ENTRANCE_POOLS as PyMap).has(String(ini.rando_entrances)) ? ini.rando_entrances : 0;
  a.no_logic = a.no_logic || ini.rando_no_logic === 1;
  // Even dungeon-local keys need owner tags when No Logic can send them outside the dungeon.
  if ((over.placement ?? PLACEMENT) >= UNRESTRICTED_FROM && a.no_logic && keysMode === 1) keysMode = 2;
  a.keyrings = ini.rando_keyrings === 1 && keysMode === 2;
  a.boss_keys = ini.rando_boss_keys === 1;
  if (keysMode === 2) {
    a.boss_keys = true;
    a.maps = a.maps || 1;
  }
  a.soil_bottle = ini.rando_soil_bottle !== 0;
  a.fast_push = ini.rando_fast_push !== 0;
  a.low_health = ini.rando_low_health !== 0;
  [a.triforce, a.triforce_need] = triforceNumbers(C, ini.rando_triforce_hunt, ini.rando_triforce_need);
  a.archery_wins = ini.rando_archery_wins !== 0;
  a.any_fish = ini.rando_any_fish !== 0;
  a.skull_kid_fast = ini.rando_skull_kid_fast !== 0;
  a.skip_tower = ini.rando_skip_tower !== 0;
  const old = C.FAIRY_PRICE_OLD as PyMap<number>;
  a.fairy_prices = old.get(String(ini.rando_fairy_prices)) ?? ini.rando_fairy_prices;
  a.fairy_prices = a.fairy_prices >= 0 && a.fairy_prices <= 3 ? a.fairy_prices : 0;
  a.free_scarecrow = a.free_scarecrow || ini.rando_free_scarecrow !== 0;
  a.start = startCodes(C, a.start !== null ? a.start : startOption(optionsText));
  a.gate_open = ini.rando_letter === 2;
  a.letter = a.letter || ini.rando_letter === 1;
  if (a.ageless === null) {
    a.ageless = (ini.rando_ageless === 1 || ini.rando_ageless === 2 ? 1 : 0) | (ini.rando_ageless === 2 || ini.rando_ageless_items === 1 ? 2 : 0) |
      (ini.rando_ageless_tunics === 1 ? 4 : 0);
  }
  let logicNow = (a.event_chests || !!a.songs) && !a.no_logic;
  a.open_deku = a.open_deku || ini.rando_open_deku !== 0;
  a.open_forest = a.open_forest || ini.rando_open_forest !== 0;
  a.door_song = !a.open_door && ini.rando_open_door === 2;
  a.open_door = a.open_door || ini.rando_open_door === 1;
  a.master_sword = a.master_sword || ini.rando_master_sword === 1;
  a.gerudo_card = a.gerudo_card || ini.rando_gerudo_card === 1;
  a.dampe_hookshot = a.dampe_hookshot || ini.rando_dampe_hookshot === 1;
  if ((over.placement ?? PLACEMENT) < 70 && a.master_sword && !(a.open_door || a.door_song)) {
    notes.push("Shuffle the Master Sword needs Open Door of Time: left off");
    a.master_sword = false;
  }
  a.skip_intro = a.skip_intro || ini.rando_skip_intro !== 0;
  a.skip_cutscenes = a.skip_cutscenes || ini.rando_skip_cutscenes !== 0;
  a.start_rupees = a.start_rupees || ini.rando_start_rupees !== 0;
  a.scrubs = a.scrubs || ini.rando_scrubs !== 0;
  a.scrubs_cheap = a.scrubs && ini.rando_scrubs === 2;
  a.progressive = a.progressive || ini.rando_progressive !== 0;
  a.shops = a.shops !== null ? a.shops : ini.rando_shops;
  a.shops = a.shops >= 0 && a.shops <= 3 ? a.shops : 0;
  a.shop_shelves = (a.shop_shelves !== null ? a.shop_shelves : ini.rando_shop_shelves) === 1 && a.shops !== 0;
  a.sword_shield = (a.sword_shield !== null ? a.sword_shield : ini.rando_sword_shield) === 1;
  const shieldShelf = a.sword_shield && a.shops !== 0;
  a.skulltulas = a.skulltulas !== null ? a.skulltulas : ini.rando_skulltulas;
  a.skulltulas = a.skulltulas >= 0 && a.skulltulas <= 3 ? a.skulltulas : 0;
  a.quests = a.quests || ini.rando_quests !== 0;
  a.magic = ini.rando_magic === 1 && a.quests;
  a.frogs = a.quests;
  a.light_arrows = a.quests && (a.light_arrows || ini.rando_light_arrows !== 0);

  // (the stamp: from the settings as they are here, 13809; main changes them below)
  const placement = over.placement ?? PLACEMENT;
  const stampArgs: Rec = { ...a, start: [...a.start] };
  const whichAtStamp = which, logicNowAtStamp = logicNow;

  if (placement >= (C.MAJOR_ALWAYS_FROM as number) && !a.event_chests) {
    a.event_chests = true;
    logicNow = !a.no_logic;
  }
  if (placement >= (C.FIXED_SETTINGS_FROM as number) && (which === 1 || a.gerudo_card)) {
    which = which === 1 ? 3 : which;
    a.gerudo_card = false;
  }
  a.dampe_hookshot = a.dampe_hookshot || placement >= (C.DAMPE_HOOK_FROM as number);
  const nothing = !on || which === 0
    ? `nothing to shuffle: ${!on ? "Randomizer is Off" : "Chests is Off"}, so no item is shuffled and the other shuffles (Gold ` +
      "Skulltulas, Shops, Songs...) are not made either. Set Chests to Overworld, Dungeons or All in the launcher's Randomizer " +
      "settings."   // (main's words, a new seed's: no files of a last seed removed)
    : null;
  return { a, on, seed, which, keysMode, logicNow, shieldShelf, placement, stampArgs, whichAtStamp, logicNowAtStamp, nothing, notes };
}

// ---- the world ----

/** one actor of a map file, as Longshot's read.placements can give it: its 64-bit hash (16 hex digits; h32 when the
 *  file holds it as a 32-bit number), Gyaml, Name (read of the Gossip Stones and the grottos' DestinationAnchors alone),
 *  Translate / Rotate / Scale (three float32 each, as doubles), and its
 *  Dynamic entries [name, BYML type, value: a text for a string (0xA0), else the raw 32-bit value] in file order */
export interface WorldActor {
  h?: string; h32?: boolean; g?: string; n?: string; t?: number[]; r?: number[]; s?: number[];
  d?: Array<[string, number, string | number | null]>;
}
/** one map file of romfs/Banc: its path from the romfs ("Banc/<folder>/<name>.bcett.byml.zs"), its actors in file
 *  order; dropKey: the file's key table has Drop__DropActor; parses: the whole file reads as a BYML tree; skipped: it
 *  could not be read (main skips it) */
export interface WorldFile {
  rel: string; actors: WorldActor[]; dropKey?: boolean; parses?: boolean; skipped?: string;
  /** a Banc/<folder>/<name>.bcett.byml.zs holding the stone's actor name: every Gossip Stone dict anywhere in its tree
   *  (not only the top-level Actors), in stone_places' walk order: [its Name, its Translate] */
  stones?: Array<[string, number[]]>;
}
/** the game's facts the seed maker reads: the map files, the Gossip Stones' labels (the first Mals archive with
 *  EventFlowMsg/GossipStone.msbt, its LBL1 order, GOSSIP_ and not GOSSIP_RumorCommon_), the lesson names whose flags
 *  the game's flag list has (lesson_flag's names; null: the list could not be read) */
export interface World { files: WorldFile[]; stoneLabels: string[] | null; lessonFlagged: string[] | null }

/** Python's round(x, 1) of a double: the decimal nearest, an exact half to the even tenth */
export function round1(x: number): number {
  const q = x * 4;
  if (Number.isInteger(q) && Math.abs(q) % 2 === 1) {   // (x = odd / 4: x * 10 lies exactly on a half)
    const k = Math.floor(x * 10);
    const even = k % 2 === 0 ? k : k + 1;
    return even / 10;
  }
  return parseFloat(x.toFixed(1));
}
const r3 = (v: number[] | undefined): number[] => (v && v.length === 3 ? v.map(round1) : []);

export interface Chest { hash: string | null; gyaml: string; item: string; params: string[]; pos: number[]; event: string }
type Mark = [string | null, string, number[], number[], Map<string, unknown>];

/** chests(d) (3622): every actor with a Dynamic Drop__DropActor text */
function chestsOf(f: WorldFile): Chest[] {
  const out: Chest[] = [];
  for (const x of f.actors) {
    if (!x.d) continue;
    let item: string | null = null, event = "";
    const params: string[] = [];
    for (const [k, t, v] of x.d) {
      params.push(k);
      if (k === "Drop__DropActor" && t === 0xa0) {
        if (v === null) throw new Error(`${f.rel}: a Drop__DropActor past the file's strings`);
        item = v as string;
      } else if (k === "GetEventName" && t === 0xa0) event = (v as string | null) ?? "";
    }
    if (item !== null) out.push({ hash: x.h ?? null, gyaml: x.g ?? "", item, params, pos: r3(x.t), event });
  }
  return out;
}

/** marks(data) (9881) */
function marksOf(C: Consts, f: WorldFile): Mark[] {
  const MARKS = C.MARKS as string[], HEART_ACTORS = C.HEART_ACTORS as string[];
  const out: Mark[] = [];
  for (const x of f.actors) {
    const g = x.g ?? "";
    if (!(MARKS.includes(g) || g === C.SKULLTULA || g.startsWith("Obj_TBox") || HEART_ACTORS.includes(g) || g === C.CONTAINER ||
      g === C.SUN_ACTOR || g === C.RUTO_ACTOR || g.startsWith("Obj_Pot"))) continue;
    const words = new Map<string, unknown>();
    for (const [k, t, v] of x.d ?? []) words.set(k, t === 0xa0 ? (v ?? "") : v);
    words.set("Rotate", x.r && x.r.length === 3 ? x.r : [0, 0, 0]);
    out.push([x.h ?? null, g, r3(x.t), r3(x.s), words]);
  }
  return out;
}

/** skulltulas(data) (4216): [hash, place, can be given a drop in place, a dungeon's] (a 64-bit hash only) */
function skulltulasOf(C: Consts, f: WorldFile): Array<[string, number[], boolean, boolean]> {
  const out: Array<[string, number[], boolean, boolean]> = [];
  for (const x of f.actors) {
    if ((x.g ?? "") !== C.SKULLTULA || !x.h || x.h32) continue;
    const dyn = !!x.d;
    out.push([x.h, r3(x.t), dyn && !!f.dropKey, dyn && x.d!.some(([k]) => k === "DefaultDungeonRoomIndex")]);
  }
  return out;
}

const truthy = (v: unknown): boolean => !(v === undefined || v === null || v === false || v === 0 || v === "");

/** stays_why(c, events, placement) (3580), at placement 64 with HOOK_SHUFFLED */
function staysWhy(C: Consts, c: Chest, events: boolean, hookShuffled: boolean): string | null {
  let kept = (C.KEEP_IF as string[]).filter((k) => c.params.includes(k));
  if (kept.length === 2 && kept[0] === "Drop__CheckActor" && kept[1] === "Drop__DropActor_Substitute") kept = [];
  if (c.hash !== null && (C.DAMPE_RACE_CHESTS as FS).has(c.hash)) return null;
  if (hookShuffled && c.hash === C.DAMPE_HOOK_CHEST) return null;
  if (kept.includes("GetEventName") && ((C.PLAIN_EVENTS as string[]).includes(c.event) || (events && !c.event.startsWith("MiniGame")))) {
    kept.splice(kept.indexOf("GetEventName"), 1);
  }
  if (kept.length === 1 && kept[0] === "GetEventName") return "starts an event (--event-chests lets them take part)";
  if (kept.length) return "a mini-game's, or depends on what Link has";
  if (c.item.includes("MiniGame")) return "a mini-game's item";
  return null;
}

/** what an actor's marks say of it (main's `about`): big, turned, night, soil, room */
export interface About { big?: boolean; turned?: number[]; night?: boolean; soil?: boolean; room?: unknown }
export type Part = [number[], number, string];

export interface WorldInputs {
  files: Array<[string, Chest[]]>;                   // the map files with checks, in main's order (files), their chests
  spots: PyMap<Spot>;
  maps: PyMap<FS>;
  about: PyMap<About>;
  exits: Map<string, Array<[number[], string]>>;     // a set in Python: here in first-seen order, no repeats
  subAreas: Map<string, Part[]>;                     // the same
  skulls: PyMap<[string, number[], boolean, boolean, boolean]>;
  pieces: PyMap<[string, number[]]>;
  bosses: PyMap<string>;
  bossSeen: PyMap<[string, number[]]>;
  suns: FS;
  rutos: FS;
  pots: PyMap<[string, number[], string]>;
  placed: PyMap<Array<[string, number[], unknown]>>;
  everySkull: PyMap<[string, number[]]>;
  soil: FS;
  tbox: string[];                                    // the map files' chests that are an Obj_TBox_ actor (bombs_out_of_chests)
}

const keyOfTuple = (x: unknown): string => JSON.stringify(x);

/** main() 14010-14145: the world to the seed's chests and the other checks' facts (a: main's `a`, as settingsOf gives it) */
export function worldOf(C: Consts, a: Record<string, any>, placement: number, world: World): WorldInputs {
  const files: Array<[string, Chest[]]> = [];
  const maps = new PyMap<FS>(), mapsSet = new Map<string, Set<string>>();
  const addMap = (h: string, name: string): void => {
    (mapsSet.get(h) ?? mapsSet.set(h, new Set()).get(h)!).add(name);
  };
  const about = new PyMap<About>();
  const exits = new Map<string, Array<[number[], string]>>(), exitsSeen = new Map<string, Set<string>>();
  const subAreas = new Map<string, Part[]>(), subSeen = new Map<string, Set<string>>();
  const addSet = <T>(m: Map<string, T[]>, seen: Map<string, Set<string>>, k: string, v: T): void => {
    const key = keyOfTuple(v);
    const s = seen.get(k) ?? seen.set(k, new Set()).get(k)!;
    if (s.has(key)) return;
    s.add(key);
    (m.get(k) ?? m.set(k, []).get(k)!).push(v);
  };
  const skulls = new PyMap<[string, number[], boolean, boolean, boolean]>();
  const pieces = new PyMap<[string, number[]]>();
  const bosses = new PyMap<string>(), bossSeen = new PyMap<[string, number[]]>();
  const suns: string[] = [], rutos: string[] = [];
  const pots = new PyMap<[string, number[], string]>();
  const placed = new PyMap<Array<[string, number[], unknown]>>();
  const everySkull = new PyMap<[string, number[]]>();
  const BOSS_HEARTS = C.BOSS_HEARTS as PyMap, MARKS = C.MARKS as string[], HEART_ACTORS = C.HEART_ACTORS as string[];
  const SKULL_CHILD = C.SKULLTULA_CHILD_DUNGEONS as string[];
  const POTS_LEFT_OUT = C.POTS_LEFT_OUT as FS, AGE_NEVER = C.AGE_NEVER as FS;
  const setdefault = <V>(m: Map<string, V>, k: string, v: V): V => (m.has(k) ? m.get(k)! : (m.set(k, v), v));

  const sorted = [...world.files].sort((x, y) => cmpStr(x.rel, y.rel));
  for (const f of sorted) {
    if (f.skipped !== undefined) continue;
    const rel = f.rel, parts = rel.split("/"), base = parts[parts.length - 1];
    const found = chestsOf(f);
    const folder = parts.length > 2 ? parts[1] : "(Banc)";
    const marks = marksOf(C, f);
    for (const [h, gyaml, pos, scale, words] of marks) {
      const leads = words.get("Location");
      if (MARKS.includes(gyaml)) {
        if (typeof leads === "string" && leads && leads !== folder && pos.length === 3) {
          if (gyaml === "LocationArea") addSet(subAreas, subSeen, folder, [pos, scale.length === 3 ? Math.max(scale[0], scale[2], 60.0) : 60.0, leads] as Part);
          else addSet(exits, exitsSeen, folder, [pos, leads] as [number[], string]);
        }
      } else if (h !== null) {
        const was = setdefault(about, h, {} as About);
        was.big = !!was.big || gyaml.startsWith("Obj_TBox_A_02");
        if (!("turned" in was)) was.turned = (words.get("Rotate") as number[]) ?? [0, 0, 0];
        was.night = !!was.night || truthy(words.get("Enemy_Skulltula_Gold_Nocturnal"));
        was.soil = !!was.soil || truthy(words.get("Enemy_Skulltula_Gold_IsMagicBeanSoil"));
        if (words.has("DefaultDungeonRoomIndex")) was.room = words.get("DefaultDungeonRoomIndex");
      }
    }
    if (a.heart_pieces) {
      for (const [h, gyaml, pos] of marks) {
        if (!HEART_ACTORS.includes(gyaml) || h === null) continue;
        addMap(h, base);
        setdefault(pieces, h, [folder, pos]);
      }
    }
    if ((a.heart_pieces || a.boss_shuffle) && BOSS_HEARTS.has(folder)) {   // (boss_hearts_into)
      for (const [h, gyaml, pos] of marks) {
        if (gyaml !== C.CONTAINER || h === null) continue;
        setdefault(a.heart_pieces ? pieces : bossSeen, h, [folder, pos]);
        bosses.set(h, folder);
        addMap(h, base);
      }
    }
    if (folder === C.SUN_FOLDER) {
      for (const [h, gyaml, pos] of marks) {
        if (gyaml !== C.SUN_ACTOR || h === null || h !== C.SUN_ARROWS) continue;
        addMap(h, base);
        setdefault(pieces, h, [folder, pos]);
        if (!suns.includes(h)) suns.push(h);
      }
    }
    if (a.quests && folder === C.RUTO_FOLDER) {
      for (const [h, gyaml, pos] of marks) {
        if (gyaml !== C.RUTO_ACTOR || h === null || h !== C.RUTO_SPOT) continue;
        addMap(h, base);
        setdefault(pieces, h, [folder, pos]);
        if (!rutos.includes(h)) rutos.push(h);
      }
    }
    let here = skulltulasOf(C, f);
    for (const [h, pos] of here) setdefault(everySkull, h, [folder, pos]);
    // Even with shuffle Off, route rules need the map ages to distinguish
    // child-only tokens from tokens reachable with adult equipment.
    if (placement >= 71 && !a.no_logic && !a.skulltulas)
      for (const [h] of here) addMap(h, base);
    here = a.skulltulas ? here : [];
    if (here.some(([, , can]) => !can) && f.parses) here = here.map(([h, pos, , dungeon]) => [h, pos, true, dungeon]);
    for (const [h, pos, can, dungeon] of here) {
      addMap(h, base);
      const entry = setdefault(skulls, h, [parts.length > 2 ? parts[1] : "(Banc)", pos, true, false, false]);
      entry[2] = entry[2] && can;
      entry[3] = entry[3] || dungeon;
      entry[4] = entry[4] || base.includes("_Child_") || SKULL_CHILD.includes(entry[0] as string);
    }
    let potted = false;
    if (a.pots) {
      for (const [h, gyaml, pos, , words] of marks) {
        if (h !== null && pos.length === 3) setdefault(placed, rel, []).push([h, pos, words.has("DefaultDungeonRoomIndex") ? words.get("DefaultDungeonRoomIndex") : null]);
        if (gyaml.startsWith("Obj_Pot") && h !== null && pos.length === 3 && !POTS_LEFT_OUT.has(parts[1]) && !AGE_NEVER.has(h)) {
          addMap(h, base);
          setdefault(pots, h, [folder, pos, rel]);
          potted = true;
        }
      }
    }
    if (found.length || here.length || potted) files.push([rel, found]);
  }

  // ---- the chests: one per hash (14124) ----
  const spots = new PyMap<Spot>();
  for (const [rel, found] of files) {
    const parts = rel.split("/"), area = parts.length > 2 ? parts[1] : "(Banc)", base = parts[parts.length - 1];
    for (const c of found) {
      if (c.hash === null || !c.gyaml.startsWith("Obj_TBox")) continue;
      addMap(c.hash, base);
      let why = staysWhy(C, c, !!a.event_chests, !!a.dampe_hookshot);
      if (c.event === C.SWORD_EVENT && !a.sword_shield) why = why || "the Kokiri Sword stays in its chest (Shuffle sword and shield: Off)";
      const dungeon = c.params.includes("DefaultDungeonRoomIndex");
      if (!spots.has(c.hash)) spots.set(c.hash, [area, c.item, dungeon, why, c.gyaml, c.pos, c.event]);
      else {
        const s = spots.get(c.hash)!;
        if (s[1] !== c.item) s[3] = "holds different items in different files";
        else if (s[0] !== area) s[3] = s[3] || "is in two areas' files";
        s[3] = s[3] || why;
        s[2] = s[2] || dungeon;
      }
    }
  }
  for (const [h, s] of mapsSet) maps.set(h, new FS(s));
  const tbox: string[] = [];
  for (const [, found] of files) for (const c of found) if (c.hash !== null && c.gyaml.startsWith("Obj_TBox_")) tbox.push(c.hash);
  const soil = new FS([...about].filter(([, x]) => x.soil).map(([h]) => h));
  return { files, spots, maps, about, exits, subAreas, skulls, pieces, bosses, bossSeen, suns: new FS(suns), rutos: new FS(rutos), pots,
    placed, everySkull, soil, tbox };
}

/** pot_actors() (1036): {a pot's actor: its folder} of the tool's own tables (POT_TABLES, kind "pot"), as hashes */
export function potActors(tables: unknown[]): FS {
  const out: string[] = [];
  for (const table of tables as Array<Record<string, any>>) {
    if (!table) continue;
    const rows = table.by_actor ?? (Object.values(table.variants ?? {})[0] as Record<string, any> | undefined)?.by_actor ?? {};
    for (const [h, e] of Object.entries(rows as Record<string, any>)) if (e && e.kind === "pot") out.push(BigInt(h).toString(16).padStart(16, "0"));
  }
  return new FS(out);
}

/** the world with only what the seed maker reads of it: the actors main reads (worldOf's chests and marks, the Gold
 *  Skulltulas, the Gossip Stones, the grottos' anchors), each with the Dynamic entries read (KEEP_IF's, the item, the
 *  event, the room, the exit's area, the Skulltulas' night and soil). The same seed is made of it: a smaller input
 *  (Longshot's read.placements can be asked for these alone; QuickJS's 64 MB heap) */
export function slimWorld(C: Consts, world: World): World {
  const { wanted, slim } = slimmer(C);
  return {
    stoneLabels: world.stoneLabels, lessonFlagged: world.lessonFlagged,
    files: world.files.map((f) => ({ ...f, actors: f.actors.filter(wanted).map(slim) })),
  };
}

/** slimWorld's two steps for one actor, for a reader that keeps only what the seed maker reads as it goes (the mod's
 *  run-time world, mod/src/mapfile.ts): `wanted` says whether the actor is kept, `slim` gives it with only the Dynamic
 *  entries, the Name and the turn and scale that are read. C: the constants by name (MARKS, HEART_ACTORS, KEEP_IF,
 *  SKULLTULA, CONTAINER, SUN_ACTOR, RUTO_ACTOR, HINT_STONE_ACTOR, HOLE_ANCHOR) */
export function slimmer(C: Consts): { wanted: (x: WorldActor) => boolean; slim: (x: WorldActor) => WorldActor } {
  const MARKS = C.MARKS as string[], HEART_ACTORS = C.HEART_ACTORS as string[];
  const words = new Set([...(C.KEEP_IF as string[]), "Drop__DropActor", "GetEventName", "DefaultDungeonRoomIndex", "Location",
    "Enemy_Skulltula_Gold_Nocturnal", "Enemy_Skulltula_Gold_IsMagicBeanSoil"]);
  const stone = C.HINT_STONE_ACTOR as string, anchor = C.HOLE_ANCHOR as string;
  const wanted = (x: WorldActor): boolean => {
    const g = x.g ?? "";
    return MARKS.includes(g) || g === C.SKULLTULA || g.startsWith("Obj_TBox") || HEART_ACTORS.includes(g) || g === C.CONTAINER ||
      g === C.SUN_ACTOR || g === C.RUTO_ACTOR || g.startsWith("Obj_Pot") || g.startsWith(stone) || g === anchor ||
      !!x.d?.some(([k, t]) => k === "Drop__DropActor" && t === 0xa0);
  };
  const slim = (x: WorldActor): WorldActor => {
    const y: WorldActor & { n?: string } = { ...x };
    if (x.d) y.d = x.d.filter(([k]) => words.has(k));
    if (!(x.g ?? "").startsWith(stone) && x.g !== anchor) delete y.n;
    if (!(x.g ?? "").startsWith("Obj_TBox") && !MARKS.includes(x.g ?? "") && x.g !== C.SKULLTULA && !HEART_ACTORS.includes(x.g ?? "") &&
      x.g !== C.CONTAINER && x.g !== C.SUN_ACTOR && x.g !== C.RUTO_ACTOR && !(x.g ?? "").startsWith("Obj_Pot")) {
      delete y.r;
      delete y.s;
    }
    return y;
  };
  return { wanted, slim };
}
