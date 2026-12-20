// The rule making: every check's rule from the tables, the settings and the seed's facts, as rando_seed.py's main()
// makes it (Hookshot ef7532a2, lines 14147-14850, and the helpers it calls), for a NEW seed at placement 64 only.
//
// At placement 64 every `placement >= X_FROM` of the source holds (no gate is above 64) and every `placement < X` fails,
// so those branches are gone here (README, "Dropped at placement 64"). Python line numbers are given as (NNNNN).
//
// Inputs (types below): the module's constants (Consts, exported from the frozen source at run time), the rule tables
// (Tables: the JSON files beside the source), the seed's facts read from the game (Inputs: checks, map files, positions),
// what the random streams gave (Streams: another branch ports them) and the check rules found by name (user rules).
// Output: every check's rule as place() takes it, the gating items, KING_ZORA, and the counted tokens.

import {
  andRules, cmpList, cmpStr, cmpTuple, each, either, Either, FS, fs, isEither, minBy, NONE_FS, PyMap, type Rec, type Rule,
  ruleWeight, undominated, waysOf, withWay,
} from "./py.ts";

import { NEW_PLACEMENT as PLACEMENT } from "../../mod/src/placement.ts";
import { adultCavernWays } from "./adult_cavern.ts";
export { PLACEMENT };

export function requirePlacement(value: number): void {
  if (value !== PLACEMENT) throw new Error("Unsupported placement " + value + ". Choose a new seed for placement " + PLACEMENT + ".");
}
export const castleGift = (key: string) => key === "song_zelda" || key === "zelda_letter";

/** The child route into Dodongo's Cavern can use the bracelet instead of bombs. */
export function flowerEntries(own: FS, bb: string, br: string, hasBracelet: boolean): FS[] | null {
  return hasBracelet ? [own.minus([bb]).or([br])] : null;
}
/** The pedestal's need (MASTER_GIFT): from SWORD_SONG_FROM, the Song of Time added when the door opens by it. */
export function masterNeed(need: FS, a: { door_song?: unknown; open_door?: unknown }, time: string): FS {
  return a.door_song && !a.open_door ? need.or([time]) : need;
}
/** the rule tables a seed of this placement reads (dungeon_table_for, overworld_table: 11632, 12005 at songs-off-loop) */
export function ruleTableFiles(): { dungeon: string; overworld: string } {
  return { dungeon: "dungeon_rules_65.json", overworld: "overworld_rules_65.json" };
}

/** A stop of the rule making, as main's: a SystemExit (retry false) or a SeedRetry (retry true); advise: main adds
 *  stop_advice's words after the message (the caller has them: pipeline/src/seed.ts stopAdvice) */
export class NeedsStop extends Error {
  constructor(message: string, readonly retry: boolean, readonly advise: boolean) {
    super(message);
  }
}

// ---- inputs ----

/** The module's constants by name (decoded pyjson). */
export type Consts = Record<string, unknown>;

/** The rule tables, as their JSON files hold them. */
export interface Tables {
  dungeon: DungeonFile;      // dungeon_rules_61.json (DUNGEON_RULES3_FILE); at 65 dungeon_rules_65.json (ruleTableFiles)
  dungeonNames: DungeonFile; // dungeon_rules_25.json (DUNGEON_RULES2_FILE: boss_heart reads its names)
  overworld: { variants: Record<string, OverVariant> };   // overworld_rules_61.json (OVERWORLD_RULES2_FILE); at 65 _65
  keyless: { keyless: Array<string | number> };            // dungeon_keyless.json
}
type Way = Record<string, number>;
interface DungeonEntryJson { ways: Way[]; age_ways?: Record<string, Way[] | null> | null; child_ways?: Way[] | null;
  adult_ways?: Way[] | null; names?: string[] }
interface DungeonFile { by_actor: Record<string, DungeonEntryJson>; ms_by_actor?: Record<string, DungeonEntryJson>;
  child_temples?: Record<string, { boss_heart?: string | null; boss?: boolean }>;
  adult_dungeons?: Record<string, { boss_heart?: string | null; boss?: boolean }> }
interface OverVariant { by_actor: Record<string, { ways: Way[] }>; named?: Record<string, Way[]>; own?: Record<string, Way[]>;
  own_from?: Record<string, Record<string, Way[]>>; letter?: { actors?: Array<string | number>; named?: string[] } }

/** A spot: [area, item, a dungeon's (or null), why it stays (or null), kind (Obj_TBox... or gift/scrub/...),
 *  position (or a gift's name), event] */
export type Spot = [string, string, boolean | null, string | null, string, unknown, string];

/** What main() has read from the game before the rules are made (its locals at line 14146). */
export interface Inputs {
  settings: Rec;
  spots: PyMap<Spot>;                         // the chests, in the order first read
  maps: PyMap<FS>;                            // a check's hash -> the names of the map files that have it
  skulls: PyMap<[string, unknown, boolean, boolean, boolean]>;
  pieces: PyMap<[string, unknown]>;
  bosses: PyMap<string>;
  boss_seen: PyMap<[string, unknown]>;
  suns: FS;
  rutos: FS;
  pots: PyMap<[string, number[], string]>;
  placed: PyMap<Array<[string, number[], unknown]>>;
  every_skull: PyMap<[string, unknown]>;
  which: number;
  keys_mode: number;
  logic_now: boolean;
  shield_shelf: boolean;
  soil: FS;                                   // the Gold Skulltulas in bean soil
  potTable: FS;
  progression: FS;                            // PROGRESSION before main adds the seed's gating items
  /** the names (lesson_flag's) whose flags the game's flag list has (flagged() at 14624, for lesson_items): read from
   *  the game at run time; null when the list could not be read (Python stops then, if it is asked); left out, no
   *  lesson_only is made (the rules alone: test/rules_diff.ts) */
  lessonFlagged?: FS | null;
  /** the seed's placement: defaults to the current placement */
  placement?: number;
}

/** What the random streams gave (another branch makes them). */
export interface Streams {
  shopPrices: number[];                       // shop_price's draws, in order
  fairyPrices: PyMap<number> | null;          // fairy_prices: {flow: price}
  entrances: Array<PyMap<string>> | ((progression: FS) => Array<PyMap<string>>);   // each entrance_shuffle/entrance_mixed
                                              // result, in order: {door: dungeon}; or made when main makes them (14285), from
                                              // PROGRESSION as it is then (pipeline/src/seed.ts)
  fights: PyMap<string> | null | (() => PyMap<string> | null);   // boss_shuffle: {room: boss}; or made at 14733
}

/** What main() holds where list_names runs (14522): what a new seed's check rules are found by (pipeline/src/names.ts) */
export interface UserPoint {
  spots: PyMap<Spot>;
  gifts: PyMap<Rec>;
  shelves: PyMap<[Rec, number, string]>;
  magicChest: string | null;
  /** items_as_placed (1546) on spots given (changed in place): the Boss Keys' and small keys' tags */
  itemsAsPlaced: (sp: PyMap<Spot>) => { bossTags: PyMap<string>; smallTags: PyMap<string>; ringCounts: PyMap<number> };
}

/** A check rule line found for a check (user_found's UserRule): only, and its ways [{item: level}, an adult's]. */
export interface UserRule { only: boolean; ways: Array<[PyMap<number>, boolean]> }

export interface Made {
  needs: PyMap<Rule | null>;
  progression: FS;
  kingZora: Rule | null;
  counted: boolean;
  fixedLight?: Rule;
  fixedQuests: Array<[Rule | null, string]>;
  keptTokens: Array<[Rule | null, string]>;
  points: Record<string, { needs: PyMap<Rule | null>; progression: FS }>;
  logic: boolean;
  /** what place_in and place() read besides the rules (place/src/prep.ts) */
  place: PlaceFacts;
  /** main()'s final skull_asks and heart_asks (after 14761): a Gold Skulltula's, and a lying check's (a piece, a pot,
   *  a boss's heart), own rule as the Tracker falls back to it. As in Python, a call may mark the check as ruled by
   *  its dungeon's table (own_rule): call them after the needs are taken. */
  skullAsks: (h: string, at?: string | null) => Rule | null;
  heartAsks: (h: string) => Rule | null;
}

/** main()'s locals at 14852 that place() and its preparation read (place/README.md) */
export interface PlaceFacts {
  spots: PyMap<Spot>;                 // every spot, its item as placed (key tags, starting items' junk, maps' junk)
  gifts: PyMap<Rec>;
  lessons: string[];                  // the lessons' hashes (Songs on)
  endings: string[];                  // the dungeons' endings' hashes (Dungeon rewards on)
  holds: PyMap<FS>;                   // what a fussy spot may hold, before the dungeon items anywhere (14644-14671)
  lessonOnly: PyMap<[FS, FS]>;        // lesson_only (14614-14635)
  bossTags: PyMap<string>;
  smallTags: PyMap<string>;
  keySets: PyMap<FS>;
  doorOf: PyMap<string>;              // a moved dungeon -> the door it is behind
  doorAccess: PyMap<Rule | null>;
  masterShuffled: boolean;
  bossNeed: (folder: string) => Rule;
  /** for the steps after place() (pipeline/src/seed.ts): main's values of the same names */
  able: string[];                     // the Gold Skulltulas taking part
  joined: PyMap<string>;              // a joined spot's hash -> its kind ("skulltula", "piece", "pot"), in main's order
  shelves: PyMap<[Rec, number, string]>;   // a shop shelf's hash -> [its shop, its place in the goods list, the game's actor]
  shelfPrices: PyMap<number>;
  magicChest: string | null;
  ringCounts: PyMap<number>;          // Key rings: {dungeon: the keys its ring is} (items_as_placed's ring_counts)
  behind: PyMap<string>;
  fights: PyMap<string>;
}

/** A wait that can never be met (Python's ValueError of door_waits and song_waits_out): its words */
export class WaitsLoop extends Error {}

/** door_waits (rando_seed.py 1703 at songs-off-loop): [needs with the checks behind the Shadow Temple's door asking for
 *  gate too, those checks]. areas: a check's area (the Colossus's hands the Spirit Temple's); shut: the dungeon the door
 *  leads to; waits: boss_key_story's; bossRoom: a moved boss's dungeon -> the room it is fought in; nocturneWaits:
 *  ENTRANCE_NOCTURNE_WAITS; fit: fit_rule. WaitsLoop: one of those temples is itself done behind the door */
export function doorWaits(ns: PyMap<Rule | null>, gate: Rule, areas: PyMap<string>, shut: string, waits: PyMap<string[]>,
                          bossRoom: PyMap<string>, nocturneWaits: readonly string[], fit: (r: Rule | null) => Rule | null): [PyMap<Rule | null>, Set<string>] {
  const temples = new Set<string>([...[...waits.values()].flat(), ...nocturneWaits]);
  const through = new Set([...temples].filter((d) => d === shut || (bossRoom.get(d) ?? d) === shut));
  const looped = nocturneWaits.filter((d) => through.has(d)).sort(cmpStr);
  if (looped.length) throw new WaitsLoop(`${looped.join(", ")} is done behind the Shadow Temple's door, which waits for it`);
  const out = new PyMap<Rule | null>(), held = new Set<string>();
  for (const [h, n] of ns) {
    const behind = areas.get(h) === shut || (waits.get(h) ?? []).some((d) => through.has(d));
    if (behind) held.add(h);
    out.set(h, behind && n !== null ? fit(andRules(n, gate)) : n);
  }
  return [out, held];
}

/** song_waits_out (rando_seed.py 12115 at songs-off-loop): [needs with the stand-in's rule (gate) wherever a way carries
 *  the mark, the checks so changed]. A way of gate that carries the mark itself is no way to the song. WaitsLoop: gate
 *  has no other way */
export function songWaitsOut(ns: PyMap<Rule | null>, gate: Rule, mark: string, fit: (r: Rule | null) => Rule | null): [PyMap<Rule | null>, Set<string>] {
  const ways = waysOf(gate).filter((w) => !w.has(mark));
  if (!ways.length) throw new WaitsLoop("Zelda's Lullaby and Saria's Song wait for the Deku Tree, and every way to finish it takes one of them");
  const stand = either(undominated(ways));
  const out = new PyMap<Rule | null>(ns), asked = new Set<string>();
  for (const [h, n] of ns) {
    if (n === null || !waysOf(n).some((w) => w.has(mark))) continue;
    const made: FS[] = [];
    for (const w of waysOf(n)) made.push(...waysOf(w.has(mark) ? andRules(w.minus([mark]), stand) : w));
    out.set(h, fit(either(undominated(made))));
    asked.add(h);
  }
  return [out, asked];
}

// ---- small things ----

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(s: string): number {
  let c = 0xffffffff;
  for (let i = 0; i < s.length; i++) {   // (the gifts' keys are ASCII: their bytes are their code units; QuickJS has no TextEncoder)
    const b = s.charCodeAt(i);
    if (b > 0x7f) throw new Error("gift_hash: a key not ASCII");
    c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
/** gift_hash(key) (3315): 0xF1F7000000000000 | crc32 */
export const giftHash = (key: string): string => "f1f70000" + crc32(key).toString(16).padStart(8, "0");
/** a table's decimal id as our hex text */
export const hexId = (h: string | number): string => {
  if (typeof h === "number" && !Number.isSafeInteger(h)) throw new Error("an id read as a JS number past 2^53: read the JSON's ids as text (readTable)");
  return BigInt(h).toString(16).padStart(16, "0");
};

/** A rule table's JSON text read with its 64-bit ids (JSON numbers of 16 digits or more, past a double's exact range)
 *  kept as text: dungeon_keyless.json's `keyless`, the overworld table's letter actors. */
export function readTable(text: string): any {
  return JSON.parse(text.replace(/([\[,:]\s*)(\d{16,})(?=\s*[\],}])/g, '$1"$2"'));
}

const doorKey = (door: string, age: string): string => `door|${door}|${age}`;
const isDoorKey = (h: string): boolean => h.startsWith("door|");

/** check_ages(names) (9768) */
export function checkAges(names: Iterable<string>): string {
  const list = [...names];
  const child = list.some((n) => n.includes("_Child") || !n.includes("_Adult"));
  const adult = list.some((n) => n.includes("_Adult") || !n.includes("_Child"));
  return (child ? "C" : "") + (adult ? "A" : "");
}

const ruleAge = (rel: string): string => {
  const name = rel.split("/").pop()!;
  return name.includes("_Child") ? "Child" : name.includes("_Adult") ? "Adult" : "";
};
const dir = (rel: string): string => rel.slice(0, rel.lastIndexOf("/"));
const cmpBoolNum = (x: [boolean, number], y: [boolean, number]): number =>
  x[0] !== y[0] ? (x[0] ? 1 : -1) : x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0;

// ---- the rule making ----

export function makeNeeds(C: Consts, T: Tables, inp: Inputs, streams: Streams,
                          userFoundIn: PyMap<UserRule[]> | ((at: UserPoint) => PyMap<UserRule[]>)): Made {
  const c = <V>(name: string): V => {
    if (!(name in C)) throw new Error("no constant " + name);
    return C[name] as V;
  };
  const S = c<string>("S"), SL = c<string>("SL"), BB = c<string>("BB"), BM = c<string>("BM"), BR = c<string>("BR"),
    LENS = c<string>("LENS"), BOW = c<string>("BOW"), IRON = c<string>("IRON"), LONG = c<string>("LONG"), DS = c<string>("DS"),
    SSC = c<string>("SSC"), ZL = c<string>("ZL"), ZT = c<string>("ZT"), HOOK = c<string>("HOOK"), MASTER = c<string>("MASTER"),
    LETTER = c<string>("LETTER"), LETTER_BOLERO = c<string>("LETTER_BOLERO"), OCARINA = c<string>("OCARINA"),
    BOTTLE = c<string>("BOTTLE"), MILK = c<string>("MILK"), RUTO = c<string>("RUTO"), CHU = c<string>("CHU"),
    DIN = c<string>("DIN"), MAGIC_DOUBLE = c<string>("MAGIC_DOUBLE"), SUN_ITEM = c<string>("SUN_ITEM"),
    TOKEN = c<string>("TOKEN"), NOCTURNE = c<string>("NOCTURNE"), STORMS = c<string>("STORMS"), GOLD_SCALE = c<string>("GOLD_SCALE"),
    CONTAINER = c<string>("CONTAINER"), SPIRIT = c<string>("SPIRIT"), JABU = c<string>("JABU"), WELL = c<string>("WELL"),
    DUNGEON_REQUIEM = c<string>("DUNGEON_REQUIEM"), FLOWER_ENTRY_AREA = c<string>("FLOWER_ENTRY_AREA"),
    SMALL_KEY = c<string>("SMALL_KEY"), BOSS_KEY = c<string>("BOSS_KEY"), DAMPE_EVENT = c<string>("DAMPE_EVENT"),
    DAMPE_HOOK_CHEST = c<string>("DAMPE_HOOK_CHEST"), MAGIC_JUNK = c<string>("MAGIC_JUNK"), OCARINA_TIME = c<string>("OCARINA_TIME");
  const _ZL = c<string>("_ZL"), _SARIA = c<string>("_SARIA"), _TIME = c<string>("_TIME"), _STORMS = c<string>("_STORMS");
  const CHILD = c<FS>("CHILD"), ADULT = c<FS>("ADULT"), MEDALS3 = c<FS>("MEDALS3"), DESERT = c<FS>("DESERT"),
    CHILD_BOMBS = c<FS>("CHILD_BOMBS"), TUNICS = c<FS>("TUNICS"), THIRTEEN = c<FS>("THIRTEEN"), SONG_GROWN = c<FS>("SONG_GROWN"),
    SHIELD_GATES = c<FS>("SHIELD_GATES"), SKULLTULA_ASKS = c<FS>("SKULLTULA_ASKS"), HOUSE_NEED = c<FS>("HOUSE_NEED"),
    DUNGEON_SHUFFLED_ONLY = c<FS>("DUNGEON_SHUFFLED_ONLY"), OVERWORLD_KILL = c<FS>("OVERWORLD_KILL");
  const RULES = c<PyMap<[FS, PyMap<Rule>]>>("RULES");
  const DUNGEON_AP_ITEMS = c<PyMap<string>>("DUNGEON_AP_ITEMS"), OVERWORLD_AP_ITEMS = c<PyMap<string>>("OVERWORLD_AP_ITEMS");
  const DUNGEON_ENTRY = c<PyMap<FS | null>>("DUNGEON_ENTRY"), DUNGEON_ENTRY_SONGS = c<PyMap<FS>>("DUNGEON_ENTRY_SONGS");
  const DOOR_ADULT_AREAS = c<FS>("DOOR_ADULT_AREAS");
  const ENTRANCE_ADULT = c<string[]>("ENTRANCE_ADULT"), ENTRANCE_ADULT_PASS = c<string[]>("ENTRANCE_ADULT_PASS");
  const PARTIAL_AREAS = c<string[]>("PARTIAL_AREAS");
  const GIFTS = c<Rec[]>("GIFTS"), SONGS = c<Rec[]>("SONGS"), REWARDS = c<Rec[]>("REWARDS"), SCRUBS = c<Rec[]>("SCRUBS");
  const DUNGEON_FOLDERS = c<string[]>("DUNGEON_FOLDERS");
  const a = inp.settings as Record<string, any>;
  const P = inp.placement ?? PLACEMENT;
  requirePlacement(P);
  // (SONG_WAITS_FROM: _SONG_WAITS, the songs whose need the rules mark; main sets it before the rules are made, 14444)
  let songWaits: FS = NONE_FS;
  const SONG_WAIT_MARK = c<string>("SONG_WAIT_MARK");
  const spots = new PyMap<Spot>();
  for (const [h, s] of inp.spots) spots.set(h, [...s] as Spot);
  const maps = inp.maps, pots = inp.pots, placed = inp.placed, skulls = inp.skulls, pieces = inp.pieces;
  const bosses = new PyMap<string>(inp.bosses), boss_seen = inp.boss_seen, suns = inp.suns, rutos = inp.rutos;
  const which = inp.which, keys_mode = inp.keys_mode;
  const has = <K>(m: Map<string, K> | FS, k: string | null | undefined): boolean =>
    k !== null && k !== undefined && (m instanceof FS ? m.has(k) : m.has(k));
  const inList = (xs: readonly unknown[], x: unknown): boolean => xs.includes(x);

  // the module's state main() sets (globals in Python)
  let PROGRESSION: FS = inp.progression;
  let LETTER_AS = SSC;
  let MASTER_SHUFFLED = false;
  const TIME_BLOCKS = true;   // (placement >= TIME_BLOCKS_FROM)
  const FLOWER = true;        // (_FLOWER_ENTRY: placement >= FLOWER_ENTRY_FROM)
  const RULE_AS = new PyMap<string>();
  let KING_ZORA: Rule | null = null;
  const points: Made["points"] = {};
  const point = (name: string, needs: PyMap<Rule | null>): void => {
    points[name] = { needs: new PyMap(needs), progression: PROGRESSION };
  };

  // ---- helpers (module functions of rando_seed.py) ----
  const rule = (area: string, event: string): Rule => {   // (3485)
    const r = RULES.get(area);
    if (!r) return PROGRESSION;
    const [def, byEvent] = r;
    return byEvent.has(event) ? byEvent.get(event)! : def;
  };
  const tokens = (n: number): string => c<string>("TOKEN_WORD").replace("%d", String(n));
  const tokenCount = (word: string): number | null => {
    const at = word.indexOf(":");
    const head = at < 0 ? word : word.slice(0, at), n = at < 0 ? "" : word.slice(at + 1);
    return head === "Tokens" && /^[0-9]+$/.test(n) ? Number(n) : null;
  };
  const wallet_need = (price: number): FS => {   // (2678)
    const W = c<Array<[number, FS]>>("WALLETS");
    for (const [most, need] of W) if (price <= most) return need;
    return W[W.length - 1][1];
  };
  const door_need = (need: FS, adultOnly: boolean, openForest = false, area: string | null = null, song = false,
                     swordAsked = true): FS => {   // (270)
    if (!adultOnly) return need;
    const sword = MASTER_SHUFFLED && swordAsked ? [MASTER] : [];
    if (!need.sup(ADULT)) return need.or(sword);
    const free = new Set<string>([BM]);
    if (!(area !== null && c<FS>("DOOR_SCALE").has(area)) && (LETTER_AS !== SSC || !need.has("Item_Scale_Gold"))) free.add(LETTER_AS);
    if (openForest) for (const x of [S, SL, DS]) free.add(x);
    if (area !== null && c<FS>("DOOR_NO_BOMBS").has(area)) for (const x of [BB, BR]) free.add(x);
    const DOOR_SONGS = c<PyMap<FS>>("DOOR_SONGS");
    if (area !== null && DOOR_SONGS.has(area)) for (const x of [_ZL, _SARIA, _TIME, _STORMS]) if (!DOOR_SONGS.get(area)!.has(x)) free.add(x);
    if (TIME_BLOCKS) {
      if (area !== null && c<FS>("TIME_BLOCK_AREAS").has(area)) free.delete(_TIME);
      else free.add(_TIME);
    }
    return need.minus(free).or(song ? [_TIME] : []).or(sword);
  };
  const quest_need = (need0: FS, area: string | null, tunics = false, deep = false): FS => {   // (3346)
    let need = need0;
    const flower = area === FLOWER_ENTRY_AREA && !(FLOWER && need.meets([BB, BR]));
    if (flower || need.sup(THIRTEEN)) need = need.or([BR]);
    if (need.sup(ADULT)) need = need.or([LETTER_AS]);
    if (tunics) {
      const TUNIC_AREAS = c<PyMap<string>>("TUNIC_AREAS");
      if (need.sup(ADULT) && area !== null && TUNIC_AREAS.has(area) && !(deep && area === "ZoraFountain")) need = need.or([TUNIC_AREAS.get(area)!]);
      if (deep && need.has(IRON)) need = need.or([ZT]);
      if (need.sup(MEDALS3) || need.sup(THIRTEEN)) need = need.or(TUNICS);
    }
    return need;
  };
  const fixedSongs = !a.songs && a.ocarina;
  const playsSong = (w: FS) => w.a.some(i => i.startsWith("Item_Melody_"));
  const song_need = (need: FS, area: string | null, key: string | null = null): FS => {   // (10275)
    let out = need;
    if (out.sup(ADULT)) out = out.or(SONG_GROWN);
    const SA = c<PyMap<FS>>("SONG_AREAS"), SG = c<PyMap<FS>>("SONG_GIFTS");
    if (area !== null && SA.has(area)) out = out.or(SA.get(area)!);
    if (key !== null && SG.has(key)) out = out.or(SG.get(key)!);
    // A fixed melody is learned at its lesson, never drawn from the pool.
    if (fixedSongs) return playsSong(out) ? need.or([OCARINA]) : need;
    return out;
  };
  const magic_need = (need: FS): FS => (need.has(LENS) ? need.or([MAGIC_DOUBLE]) : need);   // (6399)
  const zora_ways = (need: Rule, area: string | null): Rule => {   // (3438)
    if (!(area !== null && inList(c<string[]>("ZORA_WAY_AREAS"), area)) || isEither(need) || !need.sup(CHILD_BOMBS) || need.has(BM)) return need;
    const lake = need.minus(CHILD_BOMBS).minus([ZL]).or(CHILD).or([SSC]);
    return either([need, lake]);
  };
  const forest_open = (need: FS, area: string | null = null): FS => {   // (3475)
    if (!need.sup(CHILD) || need.has(BM)) return need;
    const FF = c<PyMap<FS>>("FOREST_FLOOR");
    let floor = area !== null && FF.has(area) ? FF.get(area)! : NONE_FS;
    if (FLOWER && area === FLOWER_ENTRY_AREA && need.meets([BB, BR])) floor = NONE_FS;
    return need.minus(CHILD).or(floor);
  };
  const shield_need = (need: FS): FS => (need.has(S) ? need.or(SHIELD_GATES) : need);   // (2113)
  const progressive_need = (need: FS, shuffled: FS): FS => {   // (2533)
    const more = new Set(need.a);
    for (const tiers of c<string[][]>("PROGRESSIVE_TIERS")) {
      tiers.forEach((item, k) => {
        if (need.has(item)) for (const i of tiers.slice(0, k)) if (shuffled.has(i)) more.add(i);
      });
    }
    return new FS(more);
  };
  const ocarina_need = (need: Rule, lesson = false): Rule =>   // (12522)
    each((w) => (lesson || w.a.some((i) => i.startsWith("Item_Melody_")) ? w.or([OCARINA]) : w), need);
  const letter_need = (need: Rule, area: string | null, bolero = false): Rule => {   // (12265)
    if (!(area !== null && c<FS>("LETTER_AREAS").has(area))) return need;
    return each((w) => (w.has(BB) || w.has(LETTER) ? w : either([w.or([LETTER]), w.or([BB]), ...(bolero ? [w.or([LETTER_BOLERO])] : [])])), need);
  };
  const stick_need = (need: FS, letter: boolean, bolero = false): Rule => {   // (12253)
    if (!need.has(S)) return need;
    const base = need.minus([S]);
    if (!letter || base.has(BB) || base.has(LETTER)) return base;
    const ways = letter_need(base, "GoronCity", bolero);
    return either([need, ...waysOf(ways)]);
  };
  const hook_need = (need: FS, also: string | null = null): Rule => {   // (3406)
    const ws = [HOOK, LONG, ...(also ? [also] : [])];
    return ws.some((w) => need.has(w)) ? need : either(ws.map((w) => need.or([w])));
  };
  const hook_asks = (area: string | null, event = "", key: string | null = null, h: string | null = null): boolean =>   // (3414)
    (area !== null && c<FS>("HOOK_AREAS").has(area)) || event === DAMPE_EVENT || (key !== null && c<FS>("HOOK_GIFTS").has(key)) ||
    (h !== null && c<FS>("HOOK_SKULLS").has(h)) || (h !== null && c<PyMap<number>>("HOOK_SKULLS_FROM").has(h));   // (HOOK_PLACEMENT is 64)
  const soil_need = (need: Rule, soil: boolean, bottles: boolean): Rule => (soil && bottles ? each((w) => w.or([BOTTLE]), need) : need);
  const start_held = (codes: string[]): FS => {   // (9514)
    const SI = c<PyMap<unknown[]>>("START_ITEMS"), SA = c<PyMap<string[]>>("START_ALSO");
    return new FS([...codes.map((k) => SI.get(k)![0] as string), ...codes.flatMap((k) => SA.get(k) ?? [])]);
  };
  const start_need = (need: Rule | null, held: FS): Rule | null => {   // (9519)
    if (!held.size) return need;
    // (Python's each() hands None to frozenset(): a TypeError, the seed maker stops; never on a real seed)
    if (need === null) throw new TypeError("start_need: a rule of None with starting items held");
    return each((w) => w.minus(held), need);
  };
  const shut_door = (r: Rule | null, progression: FS): Rule | null => {   // (9997)
    if (r === null || !progression.has(LETTER_AS)) return r;
    return each((w) => (w.sup(fs(BB, BM)) ? w.or([LETTER_AS]) : w), r);
  };
  const castle_keys = (r: Rule | null, keySets: PyMap<FS>): Rule | null => {   // (10006)
    let keys = NONE_FS;
    for (const [d, ks] of keySets) if (d !== "InsideGanonCastle") keys = keys.or(ks);
    return r !== null ? each((w) => w.or(keys), r) : null;
  };

  // fit_rule (10607) and the tracker's letters it counts by
  const CHECK_CODES = c<PyMap<string>>("CHECK_CODES"), CHECK_NEED = c<number>("CHECK_NEED");
  const token_codes = (way: FS): string[] =>
    way.a.map((w) => tokenCount(w) ?? 0).sort((x, y) => x - y).filter((n) => n).map((n) => "T" + n);
  const key_codes = (way: FS): string[] => {
    const out = new Set<string>();
    for (const word of way.a) {
      if (word.includes("@")) {
        const item = word.split("@")[0], owner = word.split("@")[1].split("#")[0];
        if (DUNGEON_FOLDERS.includes(owner) && (item === SMALL_KEY || item === BOSS_KEY)) {
          out.add((item === SMALL_KEY ? "K" : "B") + DUNGEON_FOLDERS.indexOf(owner));
        }
      }
    }
    return [...out].sort(cmpStr);
  };
  const rule_text = (way: FS): string =>
    [...[...CHECK_CODES].filter(([item]) => way.has(item)).map(([, code]) => code), ...token_codes(way), ...key_codes(way)].join(",") || "-";
  const fit_rule = <R extends Rule | null>(need: R): Rule | null => {
    if (!(need instanceof Either)) return need;
    const kept: FS[] = [];
    let size = -1;
    const sorted = [...need.ways].sort((x, y) => x.size - y.size || cmpList(x.a, y.a));
    for (const way of sorted) {
      const text = rule_text(way).length + 1;
      if (kept.length && size + text > CHECK_NEED) continue;
      kept.push(way);
      size += text;
    }
    return either(kept);
  };

  // the dungeon table (dungeon_table_for, dungeon_table: 11591, 11660)
  type DEntry = [Way[], Record<string, Way[] | null> | null, Way[] | null, Way[] | null];
  const longer = (ws: Way[] | null | undefined): Way[] | null =>
    !ws ? (ws ?? null) : ws.map((w) => (w["Progressive Hookshot"] === 1 ? { ...w, "Progressive Hookshot": 2 } : w));
  const dungeonTable = new PyMap<DEntry>();
  // No Logic still shows access requirements. Its fill ignores these rules.
  const adultNeedsFire = !(a.ageless & 2);
  const fixedFireRoutes = new Set<string>();
  let fixedFire: Rule | null = null;
  const resolveFire = (rule: Rule): Rule => {
    const fire = fixedFire;
    if (!fire) return rule;
    return either(undominated(waysOf(rule).flatMap(w => w.has(DIN)
      ? waysOf(andRules(w.minus([DIN]), fire)) : [w])));
  };
  {
    const sword = !!a.master_sword;
    const table = sword && T.dungeon.ms_by_actor ? T.dungeon.ms_by_actor : T.dungeon.by_actor;
    const WATER_LONG = c<FS>("WATER_LONG");
    for (const [h, e] of Object.entries(table)) {
      const id = hexId(h);
      // Only the adult Cavern routes use the original generator's borrowed sticks.
      const adult = e.adult_ways && adultNeedsFire
        ? adultCavernWays(e.names) ?? e.adult_ways : e.adult_ways;
      let entry: DEntry = [e.ways, e.age_ways ?? null, e.child_ways ?? null, adult ?? null];
      if (WATER_LONG.has(id)) entry = [longer(entry[0])!, entry[1], longer(entry[2]), longer(entry[3])];   // (water_long)
      dungeonTable.set(id, entry);
    }
  }
  const CHILD_TEMPLES = T.dungeon.child_temples ?? {}, ADULT_DUNGEONS = T.dungeon.adult_dungeons ?? {};
  const bossByName = new Map<string, string>();
  for (const [h, e] of Object.entries(T.dungeonNames.by_actor)) if (e.names && e.names.length === 1) bossByName.set(e.names[0], hexId(h));
  const boss_heart = (name: string): string | null => bossByName.get(name) ?? null;   // (7924)
  const child_temples = (): Set<string> =>
    new Set(Object.entries(CHILD_TEMPLES).filter(([, i]) => i.boss_heart == null || i.boss).map(([f]) => f));
  const adult_finished = (): Set<string> => new Set(Object.entries(ADULT_DUNGEONS).filter(([, i]) => i.boss).map(([f]) => f));
  void child_temples;
  void adult_finished;

  const apItem = (name: string, level: number): string | undefined => DUNGEON_AP_ITEMS.get(`${name}|${level}`);
  // Keep age requirements on the individual route. A child can own the shuffled
  // sword or play Requiem without ever having reached the pedestal.
  // No Logic ignores requirements during placement. F6 still needs the playable route.
  const grown_entry = (openDoor: boolean): FS[] => openDoor ? adultRoutes : [ADULT];
  const dungeon_age_entry = (requiem: boolean, openDoor = false): Record<string, FS[]> => {   // (11647)
    const child = requiem ? [CHILD.or(["Item_Melody_SpiritRequiem"])] : [DESERT];
    const adult = grown_entry(openDoor).flatMap(grown =>
      [grown.or(DESERT.minus(ADULT)), ...(requiem ? [grown.or(["Item_Melody_SpiritRequiem"])] : [])]);
    return { child, adult, both: child.flatMap((x) => adult.map((y) => x.or(y))) };
  };
  const partial_age_entry = (child: FS[], openDoor = false): Record<string, FS[]> => {   // (11738)
    const adult = grown_entry(openDoor);
    return { child: [...child], adult, both: child.flatMap(x => adult.map(y => x.or(y))) };
  };
  const dungeon_entries = (area: string, progression: FS, wellChild = false, noBottle = false): [FS[], boolean] => {   // (11773)
    const songs = progression.has("Item_Melody_ShadowNocturne");
    const everything = progression.minus(noBottle ? [BOTTLE] : []);
    const own = DUNGEON_ENTRY.get(area) ?? null;
    let entries = [own === null ? everything : songs ? (DUNGEON_ENTRY_SONGS.get(area) ?? own) : own];
    if (area === WELL && songs && wellChild) entries = [CHILD.or(fs(STORMS, OCARINA).and(progression))];
    if (area === DUNGEON_REQUIEM && progression.has("Item_Melody_SpiritRequiem")) entries.push(ADULT.or(["Item_Melody_SpiritRequiem"]));
    if (fixedSongs && playsSong(DUNGEON_ENTRY_SONGS.get(area) ?? NONE_FS))
      entries = entries.map(w => w.or([OCARINA]));
    const flower = area === FLOWER_ENTRY_AREA && FLOWER && progression.has(BR);
    const braceletOnly = area === FLOWER_ENTRY_AREA && own !== null ? flowerEntries(own, BB, BR, progression.has(BR)) : null;
    if (braceletOnly) entries = braceletOnly;   // (BRACELET_ENTRY_FROM, bug 319)
    else if (flower) entries.push(own!.minus([BB]).or([BR]));
    return [entries, flower];
  };
  const dungeon_rule = (h: string, area: string, progression: FS, pool: FS, openDoor: boolean, wellChild: boolean,
                        noBottle: boolean, forest: boolean, partial: boolean, moved: string | null): Rule | null => {   // (11800)
    const found = dungeonTable.get(RULE_AS.get(h) ?? h);
    if (!found || !DUNGEON_ENTRY.has(area)) return null;
    let ways = found[0];
    const ageWays = found[1], childWays = found[2], adultWays = found[3];
    if (moved === "child" && inList(ENTRANCE_ADULT, area) && childWays !== null) {   // (child_temple: CHILD_TEMPLES_FROM)
      if (!childWays.length) return progression;
      ways = childWays;
    }
    if (moved === "adult" && area === "DodongoCavern" && adultWays !== null) {   // (adult_dodongo: ADULT_DODONGO_FROM)
      if (!adultWays.length) return progression;
      ways = adultWays;
    }
    let [entries, flower] = dungeon_entries(area, progression, wellChild, noBottle);
    if (moved) {
      entries = moved === "adult" ? (DOOR_ADULT_AREAS.has(area) ? [ADULT] : grown_entry(openDoor)) : [NONE_FS];
      flower = false;
    }
    let tagged: Array<[Way, FS[]]> = ways.map((w) => [w, entries]);
    const modes = ["child", "adult", "both"];
    const nonEmpty = (x: Record<string, Way[] | null> | null): x is Record<string, Way[] | null> =>
      x !== null && Object.keys(x).length > 0;
    if (nonEmpty(ageWays) && area === DUNGEON_REQUIEM) {   // (ages: DUNGEON_AGES_FROM)
      let byAge = dungeon_age_entry(progression.has("Item_Melody_SpiritRequiem"), openDoor);
      if (moved) byAge = { child: [NONE_FS], adult: grown_entry(openDoor), both: grown_entry(openDoor) };
      tagged = modes.flatMap((m) => (ageWays[m] || []).map((w) => [w, byAge[m]] as [Way, FS[]]));
    }
    if (nonEmpty(ageWays) && inList(PARTIAL_AREAS, area) && partial) {
      const byAge = partial_age_entry(entries, openDoor);
      const heldOnly = DUNGEON_SHUFFLED_ONLY.minus(progression).minus(pool);
      tagged = modes.flatMap((m) => (ageWays[m] || [])
        .filter((w) => m === "child" || !Object.entries(w).some(([n, l]) => { const i = apItem(n, l); return i !== undefined && heldOnly.has(i); }))
        .map((w) => [w, byAge[m]] as [Way, FS[]]));
    }
    let plain: FS[] = [], other: FS[] = [];
    const adultCavern = area === "DodongoCavern" && moved === "adult" && adultNeedsFire;
    let onlyNotProg = DUNGEON_SHUFFLED_ONLY.minus(progression);
    if (adultCavern) onlyNotProg = onlyNotProg.minus([DIN]);
    for (const [way, ents0] of tagged) {
      let mine = new FS(Object.entries(way).map(([n, l]) => apItem(n, l))
        .filter((i): i is string => i !== undefined && (progression.has(i) || (DUNGEON_SHUFFLED_ONLY.has(i) && pool.has(i)))));
      // A fixed spell still has to be collected. Keep the marker until the
      // fountain's actual overworld routes and price are available below.
      if (adultCavern && way["Dins Fire"] && !progression.has(DIN)) {
        mine = mine.or([DIN]);
        fixedFireRoutes.add(h);
      }
      if (fixedSongs && Object.entries(way).some(([n,l]) => apItem(n,l)?.startsWith("Item_Melody_")))
        mine = mine.or([OCARINA]);
      if (songWaits.size && Object.entries(way).some(([n, l]) => { const i = apItem(n, l); return i !== undefined && songWaits.has(i); })) {
        mine = mine.or([SONG_WAIT_MARK]);   // (a way that takes a song whose lesson waits for the Deku Tree: SONG_WAITS_FROM, 11883)
      }
      const ents = forest ? ents0.map((b) => forest_open(b, area)) : ents0;
      (mine.meets(onlyNotProg) ? other : plain).push(...ents.map((b) => b.or(mine)));
    }
    if (flower) {
      plain = undominated(plain);
      other = undominated(other);
    }
    const result = either(plain.length ? plain : other);
    return fixedFireRoutes.has(h) ? resolveFire(result) : result;
  };

  // the overworld table (overworld_variant, overworld_table, overworld_own, letter_checks: 11924-12005)
  const forestWord = a.open_deku && a.open_forest ? "open" : a.open_forest ? "closed_deku" : "closed";
  const doorWord = a.door_song && !a.open_door ? "s" : a.open_door ? "1" : "0";
  const variantKey = `${forestWord},${a.gate_open ? "open" : "zelda"},${doorWord}${a.master_sword && a.open_door ? ",ms" : ""}`;
  const V = T.overworld.variants[variantKey];
  const over = new PyMap<Way[]>(), overNamed = new PyMap<Way[]>(), overOwn = new PyMap<Way[]>();
  if (V) {
    for (const [h, e] of Object.entries(V.by_actor)) over.set(hexId(h), e.ways);
    for (const [n, w] of Object.entries(V.named ?? {})) overNamed.set(n, w);
    for (const [h, w] of Object.entries(V.own ?? {})) overOwn.set(hexId(h), w);
    for (const ws of Object.values(V.own_from ?? {})) {
      for (const [h, w] of Object.entries(ws)) overOwn.set(hexId(h), w);
    }
  }
  const letterActors = new Set((V?.letter?.actors ?? []).map((x) => hexId(x))), letterNamed = new Set(V?.letter?.named ?? []);

  // ---- main(), from the gifts (14147) ----
  const gifts = new PyMap<Rec>();
  const kindSpot = (g: Rec, kind: string, item?: string): Spot => [g.area as string, item ?? (g.item as string), null, null, kind, g.name, ""];
  if (a.dampe_hookshot) PROGRESSION = PROGRESSION.or([HOOK]);
  const keepQuests = !a.quests;
  const questRoutes = !!a.quests || keepQuests;
  if (questRoutes) {
    PROGRESSION = PROGRESSION.or(c<FS>("QUEST_GATES")).or(TUNICS).or([GOLD_SCALE]);
  }
  if (a.quests) {
    for (let g of GIFTS) {
      if (((a.gifts_out as string[] | undefined) ?? []).includes(g.key as string)) continue;   // (Way 2's cut only: a gift kept out, giftsOut)
      if (g.when === null || (g.when === "frogs" && a.frogs) || (g.when === "light" && a.light_arrows)) {
        if (g.key === "frogs") g = { ...g, entry: c("FROG_STORMS_ENTRY"), name: c("FROG_STORMS_NAME") };
        gifts.set(giftHash(g.key as string), g);
        spots.set(giftHash(g.key as string), kindSpot(g, "gift"));
      }
    }
  }
  if (a.scrubs) {
    // (scrubs_swapped: 3300)
    const by = new Map(SCRUBS.map((g) => [g.key as string, g]));
    const field = by.get("scrub_heart_field")!, secret = by.get("scrub_heart_secret")!;
    const swap = new Map<string, Rec>([
      ["scrub_heart_field", { ...field, area: secret.area, name: "the Business Scrub in the crater: a Piece of Heart" }],
      ["scrub_heart_secret", { ...secret, area: field.area, name: "the Business Scrub with a secret (the password): a Piece of Heart", need: ADULT }],
    ]);
    for (const g0 of SCRUBS) {
      const g = swap.get(g0.key as string) ?? g0;
      gifts.set(giftHash(g.key as string), g);
      spots.set(giftHash(g.key as string), kindSpot(g, "scrub"));
    }
  }
  const gift_place = (key: string, def: unknown = null): unknown[] => {
    const SW = c<PyMap<unknown[]>>("SCRUB_PLACES_SWAPPED"), G61 = c<PyMap<unknown[]>>("GIFT_PLACES_61"), GP = c<PyMap<unknown[]>>("GIFT_PLACES");
    if (SW.has(key)) return SW.get(key)!;
    if (G61.has(key)) return G61.get(key)!;
    if (def === null) return GP.get(key)!;
    return GP.has(key) ? GP.get(key)! : (def as unknown[]);
  };
  // The bridge event uses the forest exit, independently of Mido and the Deku Tree.
  const freeBridge = !!a.open_forest;
  const freeCastle = !!a.open_forest;
  const dekuStory = c<string[]>("DEKU_STORY").filter(key =>
    !(freeBridge && key === "fairy_ocarina") && !(freeCastle && castleGift(key)));
  if (a.ocarina) {
    PROGRESSION = PROGRESSION.or([OCARINA]);
    const og = c<Rec>("OCARINA_GIFT"), ot = c<Rec>("OCARINA_TIME_GIFT");
    gifts.set(giftHash(og.key as string), freeBridge ? { ...og, need: NONE_FS } : og);
    spots.set(giftHash(og.key as string), kindSpot(og, "gift"));
    gifts.set(giftHash(ot.key as string), ot);
    spots.set(giftHash(ot.key as string), kindSpot(ot, "gift", OCARINA_TIME));
  }
  if (a.gerudo_card) {
    const cg = c<Rec>("CARD_GIFT");
    gifts.set(giftHash(cg.key as string), cg);
    spots.set(giftHash(cg.key as string), kindSpot(cg, "gift"));
  }
  let magicChest: string | null = null;   // (main's magic_chest)
  if (a.magic) {
    PROGRESSION = PROGRESSION.or([MAGIC_DOUBLE]);
    for (let g of c<Rec[]>("MAGIC_GIFTS")) {
      if (g.key === "fairy_courage") g = { ...g, need: c("COURAGE_NEED") };
      gifts.set(giftHash(g.key as string), g);
      spots.set(giftHash(g.key as string), kindSpot(g, "gift"));
    }
    const junk = [...spots.keys()].sort(cmpStr).find((h) => spots.get(h)![1] === MAGIC_JUNK && spots.get(h)![3] === null && !gifts.has(h));
    if (junk === undefined) throw new Error("Magic and the fairies' gifts: no chest of a blue rupee that takes part");
    spots.get(junk)![1] = MAGIC_DOUBLE;
    magicChest = junk;
  }
  if (a.letter) {
    PROGRESSION = PROGRESSION.or([LETTER]);
    const lg = c<Rec>("LETTER_GIFT");
    gifts.set(giftHash(lg.key as string), lg);
    spots.set(giftHash(lg.key as string), kindSpot(lg, "gift"));
  }
  MASTER_SHUFFLED = !!a.master_sword;
  if (a.master_sword) {
    PROGRESSION = PROGRESSION.or([MASTER]);
    const mg0 = c<Rec>("MASTER_GIFT");
    if (!(mg0.need instanceof FS)) throw new Error("MASTER_GIFT: its need is no set");
    const mg: Rec = { ...mg0, need: masterNeed(mg0.need, a, _TIME) };   // (SWORD_SONG_FROM, bug 305)
    gifts.set(giftHash(mg.key as string), mg);
    spots.set(giftHash(mg.key as string), kindSpot(mg, "gift"));
  }
  const lessons = new PyMap<Rec>();
  if (a.songs) {
    PROGRESSION = PROGRESSION.or(c<FS>("SONG_GATES")).or(c<FS>("SONG_MORE"));
    for (const g of SONGS) {
      gifts.set(giftHash(g.key as string), g);
      lessons.set(giftHash(g.key as string), g);
      spots.set(giftHash(g.key as string), kindSpot(g, "song"));
    }
  }
  if (a.dungeon_rewards) {
    for (const g of REWARDS) {
      gifts.set(giftHash(g.key as string), g);
      spots.set(giftHash(g.key as string), kindSpot(g, "reward"));
    }
  }
  const shelves = new PyMap<[Rec, number, string]>();
  const shelfPrices = new PyMap<number>();
  if (a.shops) {
    PROGRESSION = PROGRESSION.or(c<FS>("SHOP_GATES"));
    for (const g of GIFTS) {
      if (!keepQuests && inList(c<string[]>("SHOP_WALLET_GIFTS"), g.key) && !gifts.has(giftHash(g.key as string))) {
        gifts.set(giftHash(g.key as string), g);
        spots.set(giftHash(g.key as string), kindSpot(g, "gift"));
      }
    }
    let k = 0;
    const SHIELD_SHELF = c<unknown[]>("SHIELD_SHELF");
    for (const shop of c<Rec[]>("SHOPS")) {   // (shops(placement): SHOPS from SHOP_TOWNS)
      const slots = [...(shop.slots as Array<[number, string]>), ...(a.shop_shelves ? (shop.rest as Array<[number, string]>) : [])];
      if (inp.shield_shelf && shop.key === SHIELD_SHELF[0]) slots.push(SHIELD_SHELF.slice(1) as [number, string]);   // (shop_slots)
      for (const [n, [index, actor]] of slots.entries()) {
        if (k >= streams.shopPrices.length) throw new Error("streams: fewer shop prices than shelves");
        const price = streams.shopPrices[k++];
        const item = (c<Array<[string, string]>>("SHELF_ITEMS").find(([start]) => actor.startsWith(start)) ?? [null, c<string>("SHELF_OTHER")])[1];
        let need: FS = shop.need as FS;   // (shop_need: 2013)
        if (shop.key === "bombchu") need = CHILD;
        if (shop.key === "zora") need = CHILD_BOMBS;
        if (a.open_forest && (shop.areas as string[])[0] === "Market") need = need.minus(CHILD);
        const g: Rec = { $t: "Gift", key: `shop_${shop.key}_${index}`, flow: "", olds: [], item, area: (shop.areas as string[])[0],
          name: `${shop.key !== "bombchu" ? shop.name : "the Bombchu Shop (at night)"}: shelf ${n + 1}, ${price} rupee${price === 1 ? "" : "s"}`, need: need.or(wallet_need(price)), when: "shops", entry: null };
        const h = giftHash(g.key as string);
        gifts.set(h, g);
        shelves.set(h, [shop, index, actor]);
        shelfPrices.set(h, price);
        spots.set(h, kindSpot(g, "shop"));
      }
    }
    if (k !== streams.shopPrices.length) throw new Error("streams: more shop prices than shelves");
  }
  const logic = inp.logic_now;
  const keptGifts = new Set<string>();
  // Even No Logic needs the kept Bottle and Milk for tracker route descriptions.
  if (keepQuests) for (const g of GIFTS) {
    if (g.when !== null || ((a.gifts_out as string[] | undefined) ?? []).includes(g.key as string)) continue;
    const id = giftHash(g.key as string);
    if (gifts.has(id)) continue;
    keptGifts.add(id);
    gifts.set(id, g);
  }
  for (const [h, g] of gifts) if (c<string[]>("BOWLING_FREE").includes(g.key as string)) gifts.set(h, { ...g, need: CHILD });
  const HOUSE_TOKENS = c<PyMap<number>>("HOUSE_TOKENS");
  for (const [h, g] of gifts) if (HOUSE_TOKENS.has(g.key as string)) gifts.set(h, { ...g, need: HOUSE_NEED.or([tokens(HOUSE_TOKENS.get(g.key as string)!)]) });
  const FAIRY_PRICES = c<PyMap<[number, number, string]>>("FAIRY_PRICES");
  const fairyMode = a.fairy_prices === 0 ? a.shops : (c<PyMap<number>>("FAIRY_PRICE_MODES").get(String(a.fairy_prices)) ?? 0);
  const fairyCost = fairyMode ? (streams.fairyPrices ?? new PyMap<number>()) : new PyMap<number>();
  if (fairyMode && streams.fairyPrices === null) throw new Error("streams: the fairies' prices are missing");
  const byGift = new PyMap<number>();
  for (const [flow, price] of fairyCost) byGift.set(FAIRY_PRICES.get(flow)![2], price);
  for (const [h, g] of gifts) if (byGift.has(g.key as string) && g.need instanceof FS) gifts.set(h, { ...g, need: g.need.or(wallet_need(byGift.get(g.key as string)!)) });
  {
    const prices = [...gifts.values()].filter((g) => byGift.has(g.key as string)).map((g) => byGift.get(g.key as string)!);
    if (!a.shops && prices.some((p) => wallet_need(p).size > 0)) PROGRESSION = PROGRESSION.or(c<FS>("SHOP_GATES"));   // (fairy_wallet_gates)
  }
  const available = [...gifts.values()];
  if ([...spots.values()].some((s) => s[1] === CHU) || available.some((g) => g.item === CHU)) PROGRESSION = PROGRESSION.or([CHU]);
  if (available.some((g) => g.item === BOTTLE || g.item === MILK)) {
    PROGRESSION = PROGRESSION.or([BOTTLE]).or(available.some((g) => g.item === MILK) ? [MILK] : []);
  }
  const dungeon_on = dungeonTable.size > 0;
  if (dungeon_on && [...gifts.values()].some((g) => g.key === "fairy_din")) PROGRESSION = PROGRESSION.or(c<FS>("DUNGEON_GATES"));
  if (suns.size) PROGRESSION = PROGRESSION.or([SUN_ITEM]);
  LETTER_AS = SSC;
  if (rutos.size) {
    PROGRESSION = PROGRESSION.or([RUTO]);
    LETTER_AS = RUTO;
  }
  const pool = new FS([...spots.values()].map((s) => s[1]));

  const door_rules = !!(a.open_door || (a.door_song && PROGRESSION.has(_TIME)));
  // Use the child Market routes, without the shop price. Open Door removes
  // the song requirement but never supplies a route out of a closed forest.
  const marketName = c<PyMap<string>>("OVERWORLD_SHOPS").get("general")!;
  const market = !door_rules || a.open_forest ? NONE_FS
    : overworld_rule(overNamed.get(marketName) ?? [], PROGRESSION) ?? CHILD;
  const pedestal = each(w => masterNeed(w, a, _TIME), market);
  const adultRoutes = waysOf(pedestal).map(w => MASTER_SHUFFLED ? w.or([MASTER]) : w);
  // (Dungeon entrances: which door leads where is the streams' (entrance_shuffle, entrance_mixed))
  const behind = new PyMap<string>();
  for (const part of typeof streams.entrances === "function" ? streams.entrances(PROGRESSION) : streams.entrances) for (const [d, x] of part) behind.set(d, x);
  const adult_doors = ENTRANCE_ADULT_PASS.filter((d) => !a[c<PyMap<string>>("ADULT_SHUT").get(d)!]);
  const adult_pass = (doors: string[]): string[] => doors.filter((d) => ENTRANCE_ADULT_PASS.includes(d));
  const adult_in = (area: string): boolean => {   // (partial_adult: 11751)
    const doors = [...behind].filter(([, x]) => x === area).map(([d]) => d);
    if (!doors.length) return false;
    return [...adult_pass(adult_doors), ...ENTRANCE_ADULT, "DodongoCavern"].includes(doors[0]);
  };
  const moved_to = new PyMap<string>();
  // No Logic skips placement checks, but the tracker still needs the actual
  // entrance. Old room rules can include ways that cannot open the door.
  for (const [door, dungeon] of behind) if (door !== dungeon) moved_to.set(dungeon, door);
  const adult_through = (door: string): boolean => ENTRANCE_ADULT.includes(door) || door === "DodongoCavern" || door === SPIRIT || adult_doors.includes(door);
  const who_does = (dungeon: string, door: string): string =>
    ENTRANCE_ADULT.includes(dungeon) ? (adult_through(door) ? "adult" : "child")
      : dungeon === "DodongoCavern" ? (ENTRANCE_ADULT.includes(door) ? "adult" : adult_through(door) ? "either" : "child") : "child";
  const ruled = new Set<string>();
  const own_kept = !!a.open_forest;
  const opened = new Set<string>();
  const own_rule = (h: string, area: string, otherwise: () => Rule | null): Rule | null => {
    const made = dungeon_on ? dungeon_rule(h, area, PROGRESSION, pool, !!(a.open_door || (a.door_song && PROGRESSION.has(_TIME))),
      true, true, own_kept, adult_in(area), moved_to.has(area) ? who_does(area, moved_to.get(area)!) : null) : null;
    if (made !== null) {
      ruled.add(h);
      if (own_kept) opened.add(h);
    }
    return made === null ? otherwise() : made;
  };
  const rewardKeys = new Set(REWARDS.map((g) => g.key as string));
  const no_sword = (h: string): boolean =>
    !bosses.has(h) && (ruled.has(h) || shelves.has(h) || (gifts.has(h) && !rewardKeys.has(gifts.get(h)!.key as string)));
  // (bug 294, SONG_WAITS_FROM: the songs whose need the rules mark, from here on: dungeon_rule and song_lessons_for, 14444)
  // With Open Forest, Impa can teach Lullaby before the Tree. Saria
  // still waits for it. Marking both can lock the Scale behind itself.
  if (logic) songWaits = new FS(c<string[]>("SONG_WAIT_SONGS").filter((s) =>
    !PROGRESSION.has(s) && !(freeCastle && s === ZL)));
  // Use the shuffled gift's route transformations without putting the
  // fixed arrows in the reward pool or in any destination restrictions.
  const zelda = logic && questRoutes && !a.light_arrows
    ? GIFTS.find(g => g.key === "light_arrows") : undefined;
  const lightId = giftHash("light_arrows");
  // Run fixed rewards through the same access rules as their shuffled
  // counterparts. Remove the temporary spots before building the pool.
  for (const id of keptGifts) spots.set(id, kindSpot(gifts.get(id)!, "gift"));
  if (zelda) {
    gifts.set(lightId, zelda);
    spots.set(lightId, kindSpot(zelda, "gift"));
  }
  let needs = new PyMap<Rule | null>();
  for (const [h, s] of spots) needs.set(h, own_rule(h, s[0], () => rule(s[0], s[6])));
  const doorKeys = new PyMap<string>();
  for (const [dungeon, atDoor] of moved_to) {
    const age = who_does(dungeon, atDoor);
    const key = doorKey(atDoor, age);
    doorKeys.set(atDoor, key);
    let ins = dungeon_entries(atDoor, PROGRESSION, true, true)[0];
    if (atDoor === SPIRIT) {
      const byAge = dungeon_age_entry(PROGRESSION.has(c<string>("REQUIEM")), !!(a.open_door || (a.door_song && PROGRESSION.has(_TIME))));
      ins = age === "child" ? byAge.child : age === "adult" ? byAge.adult : [...byAge.child, ...byAge.adult];
    }
    const grownWays = grown_entry(door_rules);
    if (age === "adult" && adult_doors.includes(atDoor)) ins = grownWays;
    else if (age === "either") ins = atDoor === SPIRIT ? ins : [...ins, ...grownWays];   // (either_ways: SPIRIT_EITHER_FROM)
    if (own_kept) {
      ins = ins.map((b) => forest_open(b, atDoor));
      opened.add(key);
    }
    needs.set(key, either(ins));
    ruled.add(key);
  }
  const where = (h: string): string => (spots.has(h) ? spots.get(h)![0] : h.split("|")[1]);
  const deep = questRoutes;
  const mapNeeds = (f: (n: Rule | null, h: string) => Rule | null): void => {
    const out = new PyMap<Rule | null>();
    for (const [h, n] of needs) out.set(h, f(n, h));
    needs = out;
  };
  const eachN = (step: (w: FS) => Rule, n: Rule | null): Rule | null => (n === null ? null : each(step, n));
  if (deep) {
    const TD = c<PyMap<FS>>("TUNIC_DRY");
    mapNeeds((n, h) => (TD.has(h) ? TD.get(h)! : n));
  }
  {
    const CN = c<PyMap<[string, FS, FS]>>("CHEST_NEEDS");   // (chest_need: 9946)
    mapNeeds((n, h) => (CN.has(h) ? (door_rules ? CN.get(h)![1] : CN.get(h)![1].or(CN.get(h)![2])) : n));
  }
  const slingshot_room = new Set<string>();
  for (const h of [...c<string[]>("SLINGSHOT_ROOM"), ...c<string[]>("DEKU_THIRD_FLOOR")]) if (needs.has(h)) slingshot_room.add(h);
  mapNeeds((n, h) => (slingshot_room.has(h) ? eachN((w) => w.or(CHILD), n) : n));
  if (questRoutes) mapNeeds((n, h) => (gifts.has(h) ? quest_need(gifts.get(h)!.need as FS, gifts.get(h)!.area as string, true, deep)
    : eachN((w) => quest_need(w, where(h), true, deep), n)));
  else if (gifts.size) mapNeeds((n, h) => (gifts.has(h) ? (gifts.get(h)!.need as Rule) : n));
  const partial_well = (h: string): boolean => ruled.has(h) && where(h) === WELL && (spots.has(h) || ["adult", "either"].includes(h.split("|")[2]));
  const moved_song = (h: string, area: string): string | null => (!ruled.has(h) || !moved_to.has(area) ? area : null);
  if (a.songs || fixedSongs) {
    const HARD = c<string[]>("SONGS_HARD_SPLIT");
    mapNeeds((n, h) => (lessons.has(h) ? n : a.songs && gifts.has(h) && HARD.includes(gifts.get(h)!.key as string) ? PROGRESSION
      : eachN((w) => song_need(w, partial_well(h) ? null : spots.has(h) ? moved_song(h, where(h)) : where(h), gifts.has(h) ? gifts.get(h)!.key as string : null), n)));
  }
  if (a.magic) mapNeeds((n) => eachN(magic_need, n));
  mapNeeds((n, h) => (n === null ? null : zora_ways(n, where(h))));
  // With an open forest, needing a sword elsewhere does not mean passing
  // Mido. His equipment check belongs to the outside entrance only.
  const midoOnly = a.open_forest && !a.open_deku && inp.shield_shelf;
  const gear = !midoOnly && inp.shield_shelf && !a.open_deku ? shield_need : (need: FS): FS => need;
  if (inp.shield_shelf) PROGRESSION = PROGRESSION.or(SHIELD_GATES);
  const plain_step = a.progressive ? (need: FS): FS => progressive_need(gear(need), PROGRESSION) : gear;
  const step = (need: Rule): Rule => each(plain_step, need);
  mapNeeds((n) => (n === null ? null : step(n)));
  const forest = a.open_forest
    ? (need: Rule | null, area: string | null, h: string | null = null): Rule | null => (h !== null && opened.has(h) ? need : eachN((w) => forest_open(w, area), need))
    : (need: Rule | null): Rule | null => need;
  const story = new Set<string>([...[...gifts].filter(([, g]) => dekuStory.includes(g.key as string)).map(([h]) => h), ...slingshot_room]);
  mapNeeds((n, h) => (story.has(h) ? n : forest(n, where(h), h)));
  const grown = (h: string, area: string | null): boolean =>
    maps.has(h) ? (area !== null && DOOR_ADULT_AREAS.has(area)) || checkAges(maps.get(h)!.a) === "A" : area !== null && DOOR_ADULT_AREAS.has(area);
  if (door_rules) {
    mapNeeds((n, h) => eachN((w) => door_need(w, shelves.has(h) ? shelves.get(h)![0].ages === "A"
      : gifts.has(h) ? (gift_place(gifts.get(h)!.key as string, ["CA"])[0] === "A") : grown(h, where(h)), !!a.open_forest, where(h), !!a.door_song, !no_sword(h)), n));
  }
  const bolero = false;
  const letter_gate = a.letter ? (need: Rule | null, area: string | null): Rule | null => (need === null ? null : letter_need(need, area, bolero)) : (need: Rule | null): Rule | null => need;
  const gate = a.ocarina ? (need: Rule | null, area: string | null): Rule | null => { const x = letter_gate(need, area); return x === null ? null : ocarina_need(x); } : letter_gate;
  mapNeeds((n, h) => gate(n, where(h)));
  if (a.ocarina) mapNeeds((n, h) => (lessons.has(h) && n !== null ? ocarina_need(n, true) : n));
  const treeDoor = "InsideTheDekuTree";
  const passMido = (n: Rule | null) => eachN(w => w.or([S]).or(SHIELD_GATES), n);
  const door_needs = new PyMap<Rule | null>();
  for (const [door, key] of doorKeys) {
    const rule = needs.get(key) ?? null;
    door_needs.set(door, midoOnly && door === treeDoor ? passMido(rule) : rule);
    needs.delete(key);
  }
  point("first", needs);

  // ---- the overworld's own rules (14420) ----
  if (pots.size) {   // (Pots: RULE_AS)
    const ruledSet = new Set<string>([...dungeonTable.keys(), ...over.keys(), ...overOwn.keys(), ...inp.potTable.a]);
    for (const [h, x] of rule_sources(pots, placed, ruledSet)) RULE_AS.set(h, x);
    if (over.size) {
      const tableRules = new PyMap<Rule>();
      for (const k of new Set([...over.keys(), ...overOwn.keys()])) {
        // (14432 passes no placement: Python's default 0, so the PLAY_RULES_FROM skip of Din's Fire and the Fire Arrows
        //  stays off for this table alone; found by the cold check of 2026-12-12)
        const r = overworld_rule(overOwn.has(k) ? overOwn.get(k)! : over.get(k)!, PROGRESSION, null, false, false);
        if (r !== null) tableRules.set(k, r);
      }
      const byArea = area_sources(pots, placed, tableRules, DUNGEON_FOLDERS);
      for (const h of [...RULE_AS.keys()]) if (!DUNGEON_FOLDERS.includes(pots.get(h)![0]) && !byArea.has(h)) RULE_AS.delete(h);
      for (const [h, x] of byArea) RULE_AS.set(h, x);
    }
    for (const [h, x] of c<PyMap<string>>("RULE_FIXED")) if (pots.has(h)) RULE_AS.set(h, x);   // (rules_fixed)
  }
  // song_lessons_for (12042)
  const songLessons = new PyMap<Rule>();
  for (const g of SONGS) if (!PROGRESSION.has(g.item as string)) songLessons.set(g.item as string, g.need as Rule);
  if (freeCastle && songLessons.has(ZL)) songLessons.set(ZL, NONE_FS);
  for (const song of songWaits.a) {   // (its lesson waits for the Deku Tree: SONG_WAITS_FROM, 12140)
    if (songLessons.has(song)) songLessons.set(song, each((w) => w.or([SONG_WAIT_MARK]), songLessons.get(song)!));
  }
  if (fixedSongs) for (const [item, rule] of songLessons)
    songLessons.set(item, each(w => w.or([OCARINA]), rule));
  if (!PROGRESSION.has(DIN)) {   // (din_place: 12007)
    let song: FS = fs(ZL);
    if (!PROGRESSION.has(ZL)) {
      const lesson = songLessons.get(ZL) ?? NONE_FS;
      song = lesson instanceof Either ? minBy(lesson.ways, (x, y) => x.size - y.size) : lesson;
    }
    songLessons.set(DIN, (GIFTS.find((g) => g.key === "fairy_din")!.need as FS).or(song));
  }
  function lesson_rule(item: string, ls: PyMap<Rule>, progression: FS, seen: Set<string> = new Set()): FS {   // (12023)
    const l0 = ls.get(item)!;
    const lesson = l0 instanceof Either ? minBy(l0.ways, (x, y) => x.size - y.size) : l0;
    const seen2 = new Set([...seen, item]);
    let out = new Set<string>();
    for (const i of lesson.a) {
      if (progression.has(i) || !ls.has(i)) out.add(i);
      else if (!seen2.has(i)) out = new Set([...out, ...lesson_rule(i, ls, progression, seen2).a]);
    }
    return new FS(out);
  }
  function overworld_rule(ways: Way[], progression: FS, ls: PyMap<Rule> | null = null, childSkulltula = false,
                          play = true): Rule | null {   // (12051; play: placement >= PLAY_RULES_FROM as the caller passes it)
    const out: FS[] = [];
    for (const way of ways) {
      const ents = Object.entries(way);
      if (play && ents.some(([n, l]) => { const i = apItem(n, l); return i !== undefined && DUNGEON_SHUFFLED_ONLY.has(i) && !progression.has(i) && !(ls && ls.has(i)); })) continue;
      let mine = new Set<string>();
      for (const [n, l] of ents) {
        const item = apItem(n, l) ?? OVERWORLD_AP_ITEMS.get(`${n}|${l}`);
        if (item !== undefined && progression.has(item)) mine.add(item);
        else if (item && ls && ls.has(item)) mine = new Set([...mine, ...lesson_rule(item, ls, progression).a]);
      }
      if (childSkulltula && !new FS(mine).meets(OVERWORLD_KILL)) mine.add(S);
      out.push(new FS(mine));
    }
    return out.length ? either(out) : null;
  }
  function overworld_found(h: string, made0: Rule): Rule {   // (11913)
    let made = made0;
    const MORE = c<PyMap<FS[]>>("OVERWORLD_MORE"), LESS = c<PyMap<FS[]>>("OVERWORLD_LESS");
    const extra = MORE.get(h);
    if (extra) {
      const routes = waysOf(made);
      // The watchtower Boomerang exception replaces the Slingshot at the token.
      // In a closed forest keep the rest of each route to Kakariko.
      const watchtower = h === "d1cef51cf294fb86" && !a.open_forest;
      const added = watchtower
        ? routes.filter(w => w.has(SL)).map(w => w.minus([SL]).or([BM]))
        : extra;
      made = either([...routes, ...added]);
    }
    if (LESS.has(h)) {
      const less = new Set(LESS.get(h)!.map((w) => w.key));
      const ws = waysOf(made).filter((w) => !less.has(w.key));
      if (ws.length) made = either(ws);
    }
    return made;
  }
  const letter_takes = (progression: FS): FS => (progression.has(RUTO) ? fs(RUTO) : fs(SSC).and(progression));
  const letter_rule = (r: Rule | null, progression: FS): Rule | null => {
    const takes = letter_takes(progression);
    return r !== null && takes.size ? each((w) => w.or(takes), r) : r;
  };
  function overworld_check_rule(h0: string | null, area: string, childSkulltula = false, name: string | null = null,
                                given: Way[] | null = null): Rule | null {   // (12077)
    const h = h0 === null ? null : (RULE_AS.get(h0) ?? h0);
    const ways = given !== null ? given : name ? (overNamed.get(name) ?? null)
      : !DUNGEON_ENTRY.has(area) ? (h !== null && overOwn.has(h) ? overOwn.get(h)! : (h !== null ? over.get(h) ?? null : null)) : null;
    let made = ways && ways.length ? overworld_rule(ways, PROGRESSION, songLessons, childSkulltula) : null;
    if (made === null) return null;
    if (!name) made = overworld_found(h as string, made);
    if (name ? letterNamed.has(name) : h !== null && letterActors.has(h)) made = letter_rule(made, PROGRESSION);
    return made;
  }
  const over_rule = (h: string | null, area: string, childSkulltula = false, name: string | null = null, given: Way[] | null = null): Rule | null => {
    let made = overworld_check_rule(h, area, childSkulltula, name, given);
    if (made === null) return null;
    made = step(made);
    if (a.magic) made = each(magic_need, made);
    return a.ocarina ? ocarina_need(made) : made;
  };
  const gateNeed = (made: Rule): Rule => {
    const g = a.gate_open || !PROGRESSION.has(LETTER) ? NONE_FS : fs(LETTER);
    return each((w) => w.or(g), made);
  };
  const mask_need = (made: Rule | null): Rule => {
    let market = over.size ? over_rule(null, "Market", false, c<PyMap<string>>("OVERWORLD_SHOPS").get("general")!) : null;
    market = market === null ? CHILD : market;
    const g = a.gate_open || !PROGRESSION.has(LETTER) ? NONE_FS : fs(LETTER);
    const shop = each((w) => w.or(g), market);
    return made === null ? shop : each((w) => each((v) => w.or(v), shop), made);
  };
  const OVERWORLD_SHOPS = c<PyMap<string>>("OVERWORLD_SHOPS"), OVERWORLD_GIFTS = c<PyMap<string>>("OVERWORLD_GIFTS"),
    FAIRY_NAMED = c<PyMap<string>>("FAIRY_NAMED");
  const CARD_TABLE_NAME = c<string>("CARD_TABLE_NAME");
  for (const [h, s] of spots) {
    let made: Rule | null;
    if (shelves.has(h)) {
      made = over.size ? over_rule(h, s[0], false, OVERWORLD_SHOPS.get(shelves.get(h)![0].key as string) ?? null) : null;
      made = made === null ? null : each((w) => w.or(wallet_need(shelfPrices.get(h)!)), made);
      if (made !== null) made = step(made);
      // The named shop table describes the adult. Keep the child's lake and river
      // routes too, with the wallet and forest requirements already applied.
      if (shelves.get(h)![0].key === "zora") {
        const child = needs.get(h);
        if (child && made) made = either(undominated([...waysOf(child), ...waysOf(made)]));
      }
    } else if (gifts.has(h)) {
      const key = gifts.get(h)!.key as string;
      made = over.size && OVERWORLD_GIFTS.has(key) ? over_rule(h, s[0], false, OVERWORLD_GIFTS.get(key)!) : null;
      if (made === null && over.size && FAIRY_NAMED.has(key)) {
        made = over_rule(h, s[0], false, FAIRY_NAMED.get(key)!);
        if (made !== null) {
          const price = byGift.has(key) ? byGift.get(key)! : [...FAIRY_PRICES.values()].find(([, , k]) => k === key)![1];
          made = each((w) => w.or(wallet_need(price)), made);
        }
      }
      if (made === null && overOwn.has(h)) made = over_rule(h, s[0]);
      if (key === (c<Rec>("CARD_GIFT").key as string) && over.size) {
        const cell = over.get(c<string>("CARD_CELL"));
        const rescue = (cell ?? []).filter((w) => !(CARD_TABLE_NAME in w));   // (card_rescue_ways)
        if (rescue.length) made = over_rule(h, s[0], false, null, rescue);
      }
      if (c<string[]>("MASK_GIFTS").includes(key)) made = mask_need(made);
      if (key === c<string>("DOG_GIFT")) made = gateNeed(made !== null ? made : (gifts.get(h)!.need as Rule));
      // Impa teaches the lesson during the courtyard visit, before an instrument is required.
      if (freeCastle && castleGift(key)) made = NONE_FS;
    } else {
      made = over_rule(h, s[0]);
    }
    if (made !== null) {
      needs.set(h, made);
      ruled.add(h);
    }
  }
  if (adultNeedsFire && !PROGRESSION.has(DIN) && moved_to.has("DodongoCavern") &&
      who_does("DodongoCavern", moved_to.get("DodongoCavern")!) === "adult") {
    const fountain = GIFTS.find(g => g.key === "fairy_din")!;
    const access = over_rule(null, fountain.area as string, false, FAIRY_NAMED.get("fairy_din")!)
      ?? step(lesson_rule(DIN, songLessons, PROGRESSION));
    const price = byGift.get("fairy_din") ?? [...FAIRY_PRICES.values()].find(([, , k]) => k === "fairy_din")![1];
    fixedFire = andRules(access, wallet_need(price));
    for (const h of fixedFireRoutes) {
      const rule = needs.get(h);
      if (rule) needs.set(h, resolveFire(rule));
    }
  }
  point("over", needs);

  if (logic && door_rules && MASTER_SHUFFLED) {
    // The pedestal reward itself never requires the item shuffled away from it.
    const h = giftHash(c<Rec>("MASTER_GIFT").key as string);
    if (needs.get(h) != null) needs.set(h, gate(step(pedestal), "Market"));
  }

  // ---- the check rules' lines (user_need: 1010) ----
  // (a new seed's: found by list_names (14522) at this point, when the caller gives a function)
  const userFound = typeof userFoundIn === "function"
    ? userFoundIn({ spots, gifts, shelves, magicChest, itemsAsPlaced: (sp) => items_as_placed(sp) }) : userFoundIn;
  const adultCands = c<string[]>("ADULT_NAMED").filter((n) => overNamed.has(n)).map((n) => over_rule(null, "KakarikoVillage", false, n)).filter((w): w is Rule => w !== null);
  const user_adult = adultCands.length ? minBy(adultCands, (x, y) => cmpTuple(ruleWeight(x), ruleWeight(y))) : null;
  const user_need = (need0: Rule | null, rules: UserRule[]): Rule | null => {
    let need = need0;
    for (const r of rules) {
      const ways: FS[] = [];
      for (const [items, adult] of r.ways) {
        const obj: Way = {};
        for (const [k, v] of items) obj[k] = v;
        let way: Rule = over_rule(null, "", false, null, [obj]) ?? NONE_FS;
        if (adult && user_adult !== null) way = withWay(way, user_adult)!;
        ways.push(...waysOf(way));
      }
      const extra = ways.length ? either(ways) : NONE_FS;
      need = r.only ? extra : withWay(need, extra);
    }
    return need;
  };
  const user_rule = (h: string, need: Rule | null): Rule | null => (userFound.has(h) ? user_need(need, userFound.get(h)!) : need);
  point("user", needs);
  for (const h of spots.keys()) if (userFound.has(h) && needs.has(h)) needs.set(h, user_rule(h, needs.get(h)!));
  point("users", needs);

  // ---- the Gold Skulltulas', the pieces' and the pots' rules (14545) ----
  const door = door_rules
    ? (need: Rule | null, h: string, area: string): Rule | null => gate(eachN((w) => door_need(w, grown(h, area), !!a.open_forest, area, !!a.door_song, !no_sword(h)), forest(need, area, h)), area)
    : (need: Rule | null, h: string, area: string): Rule | null => gate(forest(need, area, h), area);
  const skull_door = door_rules
    ? (need: Rule | null, h: string, area: string): Rule | null => gate(eachN((w) => door_need(w, grown(h, area), !!a.open_forest, area, !!a.door_song, !no_sword(h)), need), area)
    : (need: Rule | null, _h: string, area: string): Rule | null => gate(need, area);
  const bottles = PROGRESSION.has(BOTTLE);
  const SKULLTULA_RULES = c<PyMap<FS>>("SKULLTULA_RULES"), HEART_RULES = c<PyMap<FS>>("HEART_RULES");
  const skulltula_rule = (h: string, area: string): Rule => (SKULLTULA_RULES.has(h) ? SKULLTULA_RULES.get(h)! : (rule(area, "") as FS).or(SKULLTULA_ASKS));
  const heart_rule = (h: string, area: string): Rule => (HEART_RULES.has(h) ? HEART_RULES.get(h)! : rule(area, ""));
  const BOSS_HEARTS = c<PyMap<[string, string]>>("BOSS_HEARTS");
  const boss_need = (folder: string): Rule => REWARDS.find((g) => g.key === BOSS_HEARTS.get(folder)![0])!.need as Rule;   // (10544)
  const deku3 = new Set(c<string[]>("DEKU_THIRD_FLOOR"));
  const skull_rule = (h: string, area: string): Rule | null =>
    own_rule(h, area, () => (skulltula_rule(h, area) as FS).or(deku3.has(h) ? CHILD : NONE_FS));
  const songStep = (n: Rule | null, area: string | null, h: string | null): Rule | null =>
    a.songs || fixedSongs ? eachN((w) => song_need(w, h === null ? area : moved_song(h, area!)), n) : n;
  const questStep = (n: Rule | null, area: string): Rule | null => (questRoutes ? eachN((w) => quest_need(w, area, true, deep), n) : n);
  let skull_asks = (h: string, at: string | null = null): Rule | null => {
    const area = at ?? skulls.get(h)![0];
    const base = questRoutes ? questStep(soil_need(skull_rule(h, area)!, inp.soil.has(h), bottles), area) : skull_rule(h, area);
    const st = songStep(base, area, h);
    return skull_door(st === null ? null : step(st), h, area);
  };
  const lyingArea = (h: string): string => (pieces.has(h) ? pieces.get(h)![0] : pots.has(h) ? pots.get(h)![0] : bosses.get(h) ?? boss_seen.get(h)![0]);   // (ChainMap)
  const RUTO_NEED = c<FS>("RUTO_NEED"), TUNIC_DRY = c<PyMap<FS>>("TUNIC_DRY");
  let heart_asks = (h: string): Rule | null => {
    const area = lyingArea(h);
    const own = own_rule(h, area, () => (bosses.has(h) ? boss_need(bosses.get(h)!) : suns.has(h) ? (boss_need("WaterTemple") as FS).or([BOW])
      : rutos.has(h) ? RUTO_NEED : deep && TUNIC_DRY.has(h) ? TUNIC_DRY.get(h)! : heart_rule(h, area)));
    const st = songStep(questStep(own, area), area, h);
    return (bosses.has(h) ? skull_door : door)(st === null ? null : step(st), h, area);
  };
  const piece_own = (h: string): string => (bosses.has(h) ? CONTAINER : suns.has(h) ? SUN_ITEM : rutos.has(h) ? RUTO : c<string>("HEART"));
  if (a.dampe_hookshot) {
    const skullPlain = skull_asks, heartPlain = heart_asks;
    const HOOK_OR = c<PyMap<string>>("HOOK_OR");
    skull_asks = (h, at = null) => {
      const n = skullPlain(h, at), area = at ?? skulls.get(h)![0];
      return hook_asks(area, "", null, h) ? eachN((w) => hook_need(w, HOOK_OR.get(h) ?? null), n) : n;
    };
    heart_asks = (h) => {
      const n = heartPlain(h);
      return hook_asks(lyingArea(h), "", null, h) ? eachN((w) => hook_need(w), n) : n;
    };
  }
  const sticks = !!(a.open_deku && a.open_forest);
  if (sticks) {
    const ss = skull_asks, hs = heart_asks;
    skull_asks = (h, at = null) => eachN((w) => stick_need(w, !!a.letter, bolero), ss(h, at));
    heart_asks = (h) => eachN((w) => stick_need(w, !!a.letter, bolero), hs(h));
  }
  if (dungeon_on) {
    const sl = skull_asks, hl = heart_asks;
    skull_asks = (h, at = null) => fit_rule(sl(h, at));
    heart_asks = (h) => fit_rule(hl(h));
  }
  if (over.size) {
    const skullOld = skull_asks, heartOld = heart_asks;
    const over_done = (made: Rule): Rule | null => fit_rule(sticks ? each((w) => stick_need(w, !!a.letter, bolero), made) : made);
    const skull_over = (h: string, at: string | null = null): Rule | null => {
      const area = at ?? skulls.get(h)![0];
      let made = over_rule(h, area, maps.has(h) && checkAges(maps.get(h)!.a) === "C");
      if (made !== null) made = soil_need(made, inp.soil.has(h), bottles);
      return made === null ? skullOld(h, at) : over_done(made);
    };
    const adultWays = c<string[]>("ADULT_NAMED").filter((n) => overNamed.has(n)).map((n) => over_rule(null, "KakarikoVillage", false, n)).filter((w): w is Rule => w !== null);
    const adult_way = adultWays.length ? minBy(adultWays, (x, y) => cmpTuple(ruleWeight(x), ruleWeight(y))) : null;
    const potAges = new PyMap<string>();
    if (adult_way !== null) {   // (actor_ages: 684)
      const filesOf = new Map<string, string[]>();
      for (const [rel, row] of placed) for (const [k] of row) (filesOf.get(k) ?? filesOf.set(k, []).get(k)!).push(rel);
      for (const [k, files] of filesOf) potAges.set(k, checkAges(files));
    }
    const adult_pot = (h: string): boolean => pots.has(h) && potAges.get(h) === "A";
    const heart_over = (h: string): Rule | null => {
      const made = !bosses.has(h) ? over_rule(h, lyingArea(h)) : null;
      if (adult_pot(h)) return made === null ? fit_rule(withWay(heartOld(h), adult_way)) : over_done(withWay(made, adult_way)!);
      return made === null ? heartOld(h) : over_done(made);
    };
    skull_asks = skull_over;
    heart_asks = heart_over;
  }
  // Dungeon Skulltulas and hearts rebuild their routes after the main
  // pass. Require the meter here too, before applying starting inventory.
  if (a.magic) {
    const skull = skull_asks, heart = heart_asks;
    skull_asks = (h, at = null) => eachN(magic_need, skull(h, at));
    heart_asks = h => eachN(magic_need, heart(h));
  }
  if (userFound.size) {
    const sb = skull_asks, hb = heart_asks;
    skull_asks = (h, at = null) => user_rule(h, sb(h, at));
    heart_asks = (h) => user_rule(h, hb(h));
  }
  if (a.start && a.start.length) {
    const held = start_held(a.start as string[]);
    const sh = skull_asks, hh = heart_asks;
    skull_asks = (h, at = null) => start_need(sh(h, at), held);
    heart_asks = (h) => start_need(hh(h), held);
  }
  // (Songs: Anywhere, the Great Fairies of the spells, Dampe's race: what a lesson asked about by name may hold, 14614)
  if (zelda) spots.delete(lightId);
  for (const id of keptGifts.keys()) spots.delete(id);
  const MAGIC_KEYS = c<Rec[]>("MAGIC_GIFTS").map((m) => m.key as string);
  const fairies = [...gifts].filter(([, g]) => c<string[]>("FAIRY_GIFTS").includes(g.key as string) || MAGIC_KEYS.includes(g.key as string)).map(([h]) => h);
  const lesson_only = new PyMap<[FS, FS]>();
  if ((a.songs === 2 || fairies.length || a.dampe_hookshot) && inp.lessonFlagged !== undefined) {   // (not given: the rules alone, test/rules_diff.ts)
    const flaggedNames = inp.lessonFlagged;
    if (flaggedNames === null) throw new Error("Songs: Anywhere (or the Great Fairies): the game's list of flags could not be read");
    const counts = new Map<string, number>();
    for (const s of spots.values()) counts.set(s[1], (counts.get(s[1]) ?? 0) + 1);
    const LESSON_NAMED = c<PyMap<string>>("LESSON_NAMED");
    const names = [...c<string[]>("LESSON_ITEMS"), ...(c<boolean>("LESSON_NAMED_READY") ? [...LESSON_NAMED.keys()] : []),
      ...(a.progressive ? [] : c<string[]>("LESSON_FAMILIES"))];
    const lesson_safe = new FS(names.filter((i) => counts.get(i) === 1 && flaggedNames.has(LESSON_NAMED.get(i) ?? i)));   // (lesson_items 10187)
    const songs = new FS(c<string[]>("SONG_ITEMS"));
    if (a.songs === 2) for (const key of c<string[]>("SONG_ASKED")) lesson_only.set(giftHash(key), [lesson_safe, songs]);
    // A fountain can give an item but cannot run a song lesson.
    for (const h of fairies) lesson_only.set(h, [lesson_safe, !a.magic && a.songs === 2 ? songs : NONE_FS]);
    if (a.dampe_hookshot && spots.has(DAMPE_HOOK_CHEST)) lesson_only.set(DAMPE_HOOK_CHEST, [lesson_safe, a.songs === 2 ? songs : NONE_FS]);
  }
  // (the spots of the Gold Skulltulas, the pieces and the pots: SHUFFLED_FROM)
  const mine = a.skulltulas ? [...skulls].filter(([, s]) => a.skulltulas === 3 || s[3] === (a.skulltulas === 1)).map(([h]) => h) : [];
  const able = mine.filter((h) => skulls.get(h)![2]);
  const joined = new PyMap<Spot>();
  for (const h of able) joined.set(h, [skulls.get(h)![0], TOKEN, null, null, "skulltula", skulls.get(h)![1], ""]);
  for (const [h, p] of pieces) if (a.heart_pieces || suns.has(h) || rutos.has(h)) joined.set(h, [p[0], piece_own(h), null, null, "piece", p[1], ""]);
  const POT_OWNS = c<string[]>("POT_OWNS");
  for (const [h, p] of pots) joined.set(h, [p[0], POT_OWNS[Number(BigInt("0x" + h) % BigInt(POT_OWNS.length))], null, null, "pot", p[1], ""]);
  for (const [h, s] of joined) {
    spots.set(h, s);
    needs.set(h, s[4] === "skulltula" ? skull_asks(h) : heart_asks(h));
  }
  // (what each of them may hold, 14640-14671: holds)
  const holds = new PyMap<FS>();
  {
    const DUNGEON_ITEMS = c<string[]>("DUNGEON_ITEMS"), MELODY = (i: string): boolean => i.startsWith("Item_Melody_");
    const SN = c<FS>("SKULLTULA_NEVER"), SI = c<string[]>("SKULLTULA_ITEMS"), SM = c<FS>("SKULLTULA_MORE"), DM = c<FS>("DROPS_MORE");
    const PN = c<FS>("PIECE_NEVER"), RI = c<string[]>("REWARD_ITEMS");
    const skulltula_holds = (i: string): boolean =>   // (4179)
      !(SN.has(i) || MELODY(i) || DUNGEON_ITEMS.includes(i)) && (i === TOKEN || SI.includes(i) || SM.has(i) || PROGRESSION.has(i));
    const drops_more = (i: string): boolean => i === "Item_TriforcePiece" || i === "Item_ArchipelagoItem" || DM.has(i) || MELODY(i);   // (4171)
    const piece_holds = (i: string): boolean => !(PN.has(i) || MELODY(i) || DUNGEON_ITEMS.includes(i) || RI.includes(i));   // (4197)
    const pieces_more = (i: string): boolean => MELODY(i) || i === "Item_ZeldaLetter";   // (4211)
    if (joined.size) {
      const kinds = new FS([...[...spots.values()].map((s) => s[1])]);   // (the joined spots are in spots already: the same set)
      const skull_may = new FS(kinds.a.filter((i) => skulltula_holds(i) || drops_more(i)), true);
      const piece_may = new FS(kinds.a.filter((i) => piece_holds(i) || pieces_more(i)), true);
      for (const [h, s] of joined) {
        holds.set(h, s[4] === "skulltula" || s[4] === "pot" ? skull_may : bosses.has(h) ? piece_may.or([CONTAINER])
          : suns.has(h) ? piece_may.or([SUN_ITEM]) : rutos.has(h) ? piece_may.or([RUTO]) : piece_may);
      }
    }
    if (a.master_sword) {   // (the pedestal: pedestal_holds 12515; the sword on no shelf and no scrub's sale)
      const every = new FS([...spots.values()].map((s) => s[1]));
      holds.set(giftHash(c<Rec>("MASTER_GIFT").key as string), new FS(every.a.filter((i) =>
        (i.startsWith("Item_") || i.startsWith("Weapon_")) && !(i.startsWith("Item_Melody_") || i.startsWith("Item_FairyBless_")) &&
        !DUNGEON_ITEMS.includes(i) && i !== TOKEN), true));
      for (const [h, s] of spots) if (s[4] === "shop" || s[4] === "scrub") holds.set(h, every.minus([MASTER]));
    }
    const SHELF_NEVER = c<FS>("SHELF_NEVER");
    if ([...spots.values()].some((s) => SHELF_NEVER.has(s[1]))) {
      const every = new FS([...spots.values()].map((s) => s[1]));
      for (const [h, s] of spots) if (s[4] === "shop") holds.set(h, (holds.get(h) ?? every).minus(SHELF_NEVER));
    }
    {   // (RAINY_FROM: junk_holds 6369)
      const junk = new FS([...spots.values()].map((s) => s[1]).filter((i) =>
        !PROGRESSION.has(i) && i !== TOKEN && (i.startsWith("TBox_Rupee_") || i.includes("Bundle"))));
      for (const h of c<string[]>("JUNK_ONLY")) if (spots.has(h)) holds.set(h, junk);
    }
  }
  point("joined", needs);

  // (bug 292, DOOR_WAITS_FROM: the Nocturne's lesson among the rules as a check asking for nothing, while the steps below
  //  add what the temples it waits for take; taken out again before the placement, door_waits. 14771)
  const DOOR_WAIT_H = giftHash(c<string>("DOOR_WAIT"));
  const doorWait = logic && !PROGRESSION.has(NOCTURNE) && !start_held((a.start ?? []) as string[]).has(NOCTURNE) &&
    !needs.has(DOOR_WAIT_H);
  if (doorWait) needs.set(DOOR_WAIT_H, NONE_FS);
  // (bug 294, SONG_WAITS_FROM: Impa's lesson the same way, asking for CHILD as the lesson does, waiting for the Deku Tree below)
  const SONG_WAIT_H = giftHash(c<string>("SONG_WAIT"));
  const songWait = songWaits.size > 0 && !needs.has(SONG_WAIT_H);
  if (songWait) needs.set(SONG_WAIT_H, CHILD);
  const deku = ["InsideTheDekuTree"];

  // ---- Dungeon entrances (14672) ----
  const door_of = new PyMap<string>();
  for (const [d, x] of behind) if (d !== x) door_of.set(x, d);
  const child_done = new PyMap<Rule | null>();
  for (const [d, atDoor] of moved_to) {
    const boss = ENTRANCE_ADULT.includes(d) ? CHILD_TEMPLES[d]?.boss_heart : ADULT_DUNGEONS[d]?.boss_heart;
    if (who_does(d, atDoor) === (ENTRANCE_ADULT.includes(d) ? "child" : "adult") && boss) {
      const hh = hexId(boss);
      const st = songStep(questStep(own_rule(hh, d, () => boss_need(d)), d), d, null);
      child_done.set(d, skull_door(st === null ? null : step(st), hh, d));
    }
  }
  const story_waits = (): PyMap<string[]> => {   // (9683)
    const out = new PyMap<string[]>();
    const SG = c<PyMap<string[]>>("STORY_GIFTS");
    for (const g of [...SONGS, ...GIFTS]) if (SG.has(g.key as string)) out.set(giftHash(g.key as string), SG.get(g.key as string)!);
    for (const h of [...c<string[]>("AFTER_WATER"), c<string>("SUN_ARROWS")]) out.set(h, c<string[]>("STORY_HASH_TEMPLES"));
    return out;
  };
  const withDeku = (waits: PyMap<string[]>): PyMap<string[]> => {
    for (const [h, g] of gifts) if (dekuStory.includes(g.key as string)) waits.set(h, [...(waits.get(h) ?? []), "InsideTheDekuTree"]);
    return waits;
  };
  const NOCTURNE_IN = PROGRESSION.has(NOCTURNE);
  void NOCTURNE_IN;
  // Boss completion is a route even when the heart is not randomized.
  // Feed these rule-only entries through doors, moved rooms, keys and waits.
  // Never add them to spots, the item pool or the returned list of checks.
  const stoneBosses = new Map<string, string>();
  const virtual = new Map<string, string>();
  if (zelda) virtual.set(lightId, zelda.area as string);
  for (const id of keptGifts) virtual.set(id, gifts.get(id)!.area as string);
  for (const [d, name] of c<PyMap<string>>("STONE_BOSSES")) {
    const id = [...bosses].find(([, folder]) => folder === d)?.[0] ?? boss_heart(name);
    if (!id) throw new Error("Missing stone boss rule for " + d);
    stoneBosses.set(d, id);
    if (!needs.has(id)) {
      bosses.set(id, d);
      virtual.set(id, d);
      needs.set(id, heart_asks(id));
    }
  }
  // Fixed tokens count towards the house rewards. Give them the same
  // route transformations as shuffled tokens without adding a reward slot.
  const fixedSkulls = new Map<string, string>();
  if (logic && a.skulltulas !== 3) {
    for (const [h, [area]] of inp.every_skull) {
      if (joined.has(h)) continue;
      fixedSkulls.set(h, area);
      needs.set(h, skull_asks(h, area));
    }
  }
  const areaFor = (id: string) => spots.get(id)?.[0] ?? virtual.get(id) ?? fixedSkulls.get(id) ?? null;
  if (midoOnly && !moved_to.has(treeDoor)) {
    const gated = (n: Rule | null, area: string | null) => area === treeDoor ? passMido(n) : n;
    // Saria waits for the Tree even though her lesson is in the meadow.
    // When the Tree moves, its new entrance supplies the requirements.
    const lesson = dekuStory.includes("song_saria") ? giftHash("song_saria") : null;
    mapNeeds((n,h) => h === lesson ? passMido(n) : gated(n,areaFor(h)));
    const skull = skull_asks, heart = heart_asks;
    skull_asks = (h, at = null) => gated(skull(h, at), at ?? skulls.get(h)![0]);
    heart_asks = h => gated(heart(h), lyingArea(h));
  }
  const door_access = new PyMap<Rule | null>();
  // (main's local `waits`: behind_door reads it when called, and the Boss Keys' step below rebinds it to boss_key_story's
  // (14850), so skull_asks/heart_asks called after that, by the Tracker, see the longer list, as in Python)
  let waits = new PyMap<string[]>();
  if (door_of.size) {
    for (const d of behind.keys()) door_access.set(d, door_needs.has(d) ? door_needs.get(d)! : entrance_access(needs, spots, d));
    if (!PROGRESSION.has(NOCTURNE) && door_access.has("ShadowTemple")) {
      const W = c<string[]>("ENTRANCE_NOCTURNE_WAITS");
      door_access.set("ShadowTemple", andRules(door_access.get("ShadowTemple")!, ...W.filter((t) => door_of.has(t)).map((t) => door_access.get(door_of.get(t)!)!),
        ...W.filter((t) => child_done.has(t)).map((t) => child_done.get(t)!)));
    }
    waits = withDeku(story_waits());   // (14690)
    if (songWait) waits.set(SONG_WAIT_H, deku);
    const ending_of_gift = new PyMap<string>();
    for (const d of door_of.keys()) if (BOSS_HEARTS.has(d)) ending_of_gift.set(giftHash(BOSS_HEARTS.get(d)![0]), d);
    const hands = new Set(c<string[]>("SPIRIT_HANDS").map((n) => boss_heart(n)).filter((x): x is string => x !== null));
    const behind_door = (h: string, area0: string | null, r: Rule | null): Rule | null => {
      const area = hands.has(h) ? SPIRIT : area0;
      const ds = [area, ending_of_gift.get(h) ?? null, ...(waits.get(h) ?? [])];
      const doors = new Set(ds.filter((d): d is string => d !== null && door_of.has(d)).map((d) => door_of.get(d)!));
      const done = [ending_of_gift.get(h) ?? null, ...(waits.get(h) ?? [])].filter((d): d is string => d !== null && child_done.has(d)).map((d) => child_done.get(d)!);
      return doors.size && r !== null ? fit_rule(andRules(r, ...[...doors].sort(cmpStr).map((d) => door_access.get(d)!), ...(done as Rule[]))) : r;
    };
    mapNeeds((n, h) => behind_door(h, areaFor(h), n));
    const sf = skull_asks, hf = heart_asks;
    skull_asks = (h, at = null) => behind_door(h, at ?? skulls.get(h)![0], sf(h, at));
    heart_asks = (h) => behind_door(h, lyingArea(h), hf(h));
  }
  point("doors", needs);

  // ---- Boss shuffle (14742) ----
  const fightsIn = typeof streams.fights === "function" ? streams.fights() : streams.fights;
  const fights = a.boss_shuffle ? (fightsIn ?? new PyMap<string>()) : new PyMap<string>();
  const boss_room = new PyMap<string>();
  for (const [room, boss] of fights) if (room !== boss) boss_room.set(boss, room);
  let boss_rooms_of = (_h: string): Set<string> => new Set();
  if (boss_room.size) {
    const heart_of = new PyMap<string>();
    for (const [h, folder] of bosses) heart_of.set(folder, h);
    const missing = [...boss_room.values()].filter((r) => !heart_of.has(r));
    if (missing.length) throw new Error("Boss shuffle: no Heart Container's rule for " + missing.join(", "));
    const room_access = new PyMap<Rule | null>();
    for (const room of new Set(boss_room.values())) room_access.set(room, heart_asks(heart_of.get(room)!));
    const boss_waits = withDeku(story_waits());
    if (songWait) boss_waits.set(SONG_WAIT_H, deku);
    const boss_gift = new PyMap<string>();
    for (const d of boss_room.keys()) if (BOSS_HEARTS.has(d)) boss_gift.set(giftHash(BOSS_HEARTS.get(d)![0]), d);
    boss_rooms_of = (h) => new Set([bosses.get(h) ?? null, boss_gift.get(h) ?? null, ...(boss_waits.get(h) ?? [])]
      .filter((d): d is string => d !== null && boss_room.has(d)).map((d) => boss_room.get(d)!));
    const boss_moved = (h: string, r: Rule | null): Rule | null => {
      const rooms = boss_rooms_of(h);
      return rooms.size && r !== null ? fit_rule(andRules(r, ...[...rooms].sort(cmpStr).map((x) => room_access.get(x)!) as Rule[])) : r;
    };
    mapNeeds((n, h) => boss_moved(h, n));
    const hu = heart_asks;
    heart_asks = (h) => boss_moved(h, hu(h));
  }
  point("bosses", needs);

  // ---- the counted tokens, Dampe's Hookshot, the temples waited for (14776) ----
  const counted = logic && [...needs.values()].some((n) => n !== null && waysOf(n).some((w) => w.a.some((word) => tokenCount(word))));
  let keptTokens: Array<[Rule | null, string]> = counted && !fixedSkulls.size
    ? [...inp.every_skull].filter(([h]) => !joined.has(h)).map(([h, s]) => [skull_asks(h, s[0]), TOKEN] as [Rule | null, string]) : [];
  if (a.dampe_hookshot) {
    const HOOK_OR = c<PyMap<string>>("HOOK_OR");
    for (const [h, area] of fixedSkulls) {
      if (hook_asks(area, "", null, h))
        needs.set(h, eachN(w => hook_need(w, HOOK_OR.get(h) ?? null), needs.get(h) ?? null));
    }
    for (const [h, s] of spots) {
      if (hook_asks(s[0], s.length > 6 ? s[6] : "", gifts.has(h) ? gifts.get(h)!.key as string : null, h)) {
        needs.set(h, eachN((w) => hook_need(w, HOOK_OR.get(h) ?? null), needs.get(h) ?? null));
      }
    }
  }
  // Mark individual alternatives before sticks and starting items remove
  // parts of ADULT. Expand only after the boss rules have all their keys.
  const stoneWait = "@three-stones";
  const time_late = (h: string, area: string | null, r: Rule | null, progression: FS): Rule | null => {   // (10013)
    const found = dungeonTable.get(RULE_AS.get(h) ?? h);
    const blocks = !!(found && found[0] && found[0].length && found[0].every((way) => "Song of Time" in way));
    if (r === null || !((area !== null && c<FS>("TIME_LATE_AREAS").has(area)) || (area !== null && DOOR_ADULT_AREAS.has(area) && blocks))) return r;
    const stones = ADULT.or([LETTER_AS]).and(progression).or([stoneWait]);
    return each((w) => w.or(stones), r);
  };
  const late = !a.songs && (a.open_door || a.door_song);
  if (logic) {
    const TEMPLE_BOSSES = c<PyMap<string>>("TEMPLE_BOSSES");
    const temple_done = (d: string): Rule | null => {
      const hh = boss_heart(TEMPLE_BOSSES.get(d)!)!;
      let made = own_rule(hh, d, () => boss_need(d));
      if (questRoutes) made = eachN((w) => quest_need(w, d, true, deep), made);
      if (a.songs || fixedSongs) made = eachN((w) => song_need(w, d), made);
      made = skull_door(made === null ? null : step(made), hh, d);
      if (a.dampe_hookshot && hook_asks(d)) made = eachN((w) => hook_need(w), made);
      return late ? time_late(hh, d, made, PROGRESSION) : made;
    };
    if (late) mapNeeds((n, h) => (spots.has(h) || fixedSkulls.has(h) ? time_late(h, areaFor(h), n, PROGRESSION) : n));
    if (!a.open_door && !a.door_song) mapNeeds((n) => shut_door(n, PROGRESSION));
    const nuts = giftHash("scrub_nuts");
    if (needs.get(nuts) != null) needs.set(nuts, each((w) => w.or([BB]), needs.get(nuts)!));
    for (const [h, temples] of story_waits()) {
      if (needs.get(h) != null) needs.set(h, fit_rule(andRules(needs.get(h)!, ...temples.filter((d) => TEMPLE_BOSSES.has(d)).map((d) => temple_done(d)) as Rule[])));
    }
  }
  {   // (AFTER_WATER_FROM)
    const water = boss_need("WaterTemple") as FS;
    for (const h of c<string[]>("AFTER_WATER")) if (needs.has(h)) needs.set(h, eachN((w) => w.or(water), needs.get(h)!));
  }
  // A full set of child tools can be an actual room requirement. Check the
  // room and its physical entrance before interpreting a way as an age gate.
  const stoneAreas = new Set(c<string[]>("STONE_DUNGEONS"));
  const childRoom = (area: string): boolean => {
    const door = door_of.get(area) ?? area;
    if (stoneAreas.has(area) || area === "BottomOfTheWell") return !ENTRANCE_ADULT.includes(door);
    return DOOR_ADULT_AREAS.has(area) && who_does(area, door) === "child";
  };
  // No Logic uses the same tracker requirements. Its fill shuffles the pool
  // directly and never consults the requirements (place.ts, unrestricted).
  const closedStones = !door_rules;
  const adultTools = new FS([HOOK, LONG, BOW, IRON, "Item_Hammer", "Item_HoverBoot",
    "Item_Gauntlet_Silver", "Item_Gauntlet_Gold", "Item_Shield_Mirror", "Item_Arrow_Fire"]);
  // Reaching the pedestal does not require owning the sword. Fight rules supply it separately.
  // The ordinary closed Door still needs the song after all three stones.
  // With vanilla songs the moat supplies it, so do not ask the pool for it.
  const access = door_rules ? pedestal : a.songs ? new FS([_TIME]) : NONE_FS;
  // A fixed Song of Time comes from the moat, but Link still has to play
  // it. With instruments shuffled there may be none at the moat.
  const adultAccess = a.ocarina ? ocarina_need(access, closedStones) : access;
  const adultWays = waysOf(adultAccess);
  // Closed keeps the story door. The first pull needs the three actual
  // stone routes and the song, never the sword that can be shuffled away.
  if (!door_rules && MASTER_SHUFFLED) {
    const h = giftHash(c<Rec>("MASTER_GIFT").key as string);
    if (needs.get(h) != null) needs.set(h, closedStones ? each(w => w.or([stoneWait]), adultAccess) : adultAccess);
  }
  const markAdult = (n: Rule | null, h: string, at = areaFor(h)) => {
    const boss = bosses.get(h);
    // The fixed lesson's stand-in represents the Tree boss. Its shuffled
    // child room can require the whole child kit without requiring adulthood.
    const roomBoss = songWait && h === SONG_WAIT_H ? deku[0] : boss;
    const area = roomBoss ? boss_room.get(roomBoss) ?? roomBoss : at;
    const child = (area && childRoom(area)) ||
      (!grown(h, area) && maps.has(h) && checkAges(maps.get(h)!.a) === "C");
    // A child can collect a reward after an adult opens the route. Only
    // constrain the alternatives that actually use adult equipment.
    return eachN(w => {
      if (w.meets(adultTools)) {
        if (closedStones) w = w.or([stoneWait]);
        return adultWays.some(route => w.sup(route)) ? w : andRules(w, adultAccess);
      }
      if (!closedStones || child || !w.sup(ADULT)) return w;
      const marked = w.or([stoneWait]);
      return andRules(marked, adultAccess);
    }, n);
  };
  {
    mapNeeds((n, h) => markAdult(n, h));
    const kept = [...inp.every_skull].filter(([h]) => !joined.has(h));
    keptTokens = keptTokens.map(([n, t], i) => [markAdult(n, kept[i][0], kept[i][1][0]), t]);
  }
  if (sticks) mapNeeds((n) => eachN((w) => stick_need(w, !!a.letter, bolero), n));
  if (dungeon_on) mapNeeds((n) => fit_rule(n));
  KING_ZORA = rutos.size ? (needs.get(giftHash("diving")) ?? null) : null;
  if (a.start && a.start.length) {
    const held = start_held(a.start as string[]);
    mapNeeds((n) => start_need(n, held));
  }
  point("late", needs);

  // ---- the small keys and Boss Keys anywhere (14810) ----
  const { bossTags, smallTags, ringCounts } = items_as_placed(spots);
  const key_sets = new PyMap<FS>();
  if (smallTags.size) {
    const sets = new PyMap<string[]>();
    for (const t of smallTags.values()) {
      const d = t.split("@")[1].split("#")[0];
      (sets.get(d) ?? sets.set(d, []).get(d)!).push(t);
    }
    for (const [d, ts] of sets) key_sets.set(d, new FS(ts));
    let free = new Set(T.keyless.keyless.map((h) => hexId(h)));
    if (!free.size) throw new Error("Small keys: Anywhere: the keyless file is missing");
    {   // (pots_keyless: 1618)
      const room_of = new Map<string, unknown>();
      for (const row of placed.values()) for (const [k, , r] of row) if (!room_of.has(k)) room_of.set(k, r);
      const potsFree = [...RULE_AS].filter(([h, src]) => free.has(src) && room_of.get(h) != null && room_of.get(h) === room_of.get(src)).map(([h]) => h);
      free = new Set([...free, ...potsFree]);
    }
    if (logic) {
      for (const h of needs.keys()) {
        const area = areaFor(h);
        if (area !== null && key_sets.has(area) && !free.has(h)) needs.set(h, eachN((w) => w.or(key_sets.get(area)!), needs.get(h)!));
        if (area === "InsideGanonCastle") needs.set(h, castle_keys(needs.get(h)!, key_sets));
      }
      for (const h of needs.keys()) {
        for (const room of [...boss_rooms_of(h)].sort(cmpStr)) {
          if (key_sets.has(room) && needs.get(h) != null) needs.set(h, each((w) => w.or(key_sets.get(room)!), needs.get(h)!));
        }
      }
      for (const [h, temples] of story_waits()) {   // (KEYS_ENDING_FROM; KEYS_MOVED_FROM)
        let keys = NONE_FS;
        for (const d of temples) if (!boss_room.has(d) && key_sets.has(d)) keys = keys.or(key_sets.get(d)!);
        if (keys.size && needs.get(h) != null) needs.set(h, each((w) => w.or(keys), needs.get(h)!));
      }
    }
    PROGRESSION = PROGRESSION.or([...smallTags.values()]);
  }
  if (bossTags.size && logic) {   // (BOSS_WAITS_FROM: boss_key_story, boss_key_waits)
    waits = boss_key_story();   // (14850: main's `waits` rebound, which behind_door reads)
    if (songWait) waits.set(SONG_WAIT_H, deku);
    const moved = new FS([...bossTags.values()]);
    const named = new Set<string>();
    for (const [h, dungeons] of waits) {
      const keys = new FS(dungeons.map((d) => `${BOSS_KEY}@${boss_room.get(d) ?? d}`)).and(moved);
      if (keys.size && needs.get(h) != null) {
        needs.set(h, each((w) => w.or(keys), needs.get(h)!));
        for (const k of keys.a) named.add(k);
      }
    }
    PROGRESSION = PROGRESSION.or(named);
  }
  if (doorWait) {   // (the checks behind the Shadow Temple's door ask for what the Nocturne's lesson waits for: DOOR_WAITS_FROM, 14969)
    const doorGate = needs.get(DOOR_WAIT_H)!;
    needs.delete(DOOR_WAIT_H);
    const doorShut = behind.get("ShadowTemple") ?? "ShadowTemple";
    const doorHands = new Set(c<string[]>("SPIRIT_HANDS").map((n) => boss_heart(n)));   // (the Colossus's two chests reached from inside the Spirit Temple)
    const areas = new PyMap<string>();
    for (const [h, s] of spots) areas.set(h, doorHands.has(h) ? SPIRIT : s[0]);
    for (const [h, d] of virtual) areas.set(h, d);
    for (const [h, d] of fixedSkulls) areas.set(h, d);
    try {
      needs = doorWaits(needs, doorGate, areas, doorShut, boss_key_story(), boss_room, c<string[]>("ENTRANCE_NOCTURNE_WAITS"), fit_rule)[0];
    } catch (e) {
      if (e instanceof WaitsLoop) throw new NeedsStop(`Songs: Off: ${e.message}. Nothing written.`, false, false);
      throw e;
    }
    if (keptTokens.length) {
      const keptAt = [...inp.every_skull].filter(([h]) => !joined.has(h)).map(([, s]) => s[0]);   // (as keptTokens was made)
      keptTokens = keptTokens.slice(0, keptAt.length).map(([n, t], i) =>
        [keptAt[i] === doorShut && n !== null ? fit_rule(andRules(n, doorGate)) : n, t] as [Rule | null, string]);
    }
  }
  if (songWait) {   // (the checks that need Zelda's Lullaby or Saria's Song ask for what their lessons wait for: SONG_WAITS_FROM, 14981)
    const songGate = needs.get(SONG_WAIT_H)!;
    needs.delete(SONG_WAIT_H);
    const out = (ns: PyMap<Rule | null>): PyMap<Rule | null> => {
      try {
        return songWaitsOut(ns, songGate, SONG_WAIT_MARK, fit_rule)[0];
      } catch (e) {   // (a SeedRetry with every chest and the major items, else main's SystemExit; stop_advice after: NeedsStop)
        if (e instanceof WaitsLoop) throw new NeedsStop(`Songs: Off: ${e.message}. Nothing written.`, which === 3 && !!a.event_chests, true);
        throw e;
      }
    };
    needs = out(needs);
    const keptOut = out(new PyMap<Rule | null>(keptTokens.map(([n], i) => [String(i), n])));
    keptTokens = keptTokens.map(([, t], i) => [keptOut.get(String(i))!, t] as [Rule | null, string]);
    KING_ZORA = out(new PyMap<Rule | null>([["0", KING_ZORA]])).get("0")!;
  }
  // The two moat rewards wait for all three stones even when the Song of
  // Time opens the door. ADULT alone misses the bracelet and moved doors.
  // Use the finished boss checks so the shuffled rooms, keys, alternative
  // routes and starting items are the same as for the hearts themselves.
  const moat = [giftHash("song_time"), giftHash("ocarina_time")].filter(h => needs.get(h) != null);
  let bossCap = boss_need;
  let finish = (r: Rule | null): Rule | null => r;
  if (moat.length || closedStones || (logic && !a.songs)) {
    const routes: Rule[] = [];
    for (const d of c<string[]>("STONE_DUNGEONS")) {
      const route = needs.get(stoneBosses.get(d)!);
      if (!route) throw new Error("Missing finished boss route for " + d);
      // A stone cannot unlock its own fight. Dodongo can have several
      // adult alternatives beside a valid child Slingshot route.
      const independent = waysOf(route).filter(w => !w.has(stoneWait));
      // An unrestricted draw may put a stone behind the Door. Keep its
      // actual item requirements in F6 without rejecting or rerolling it.
      if (!logic && closedStones && !independent.length) {
        routes.push(each(w => w.minus([stoneWait]), route));
        continue;
      }
      if (!independent.length) {
        // A Mixed draw can require the vanilla Song of Time before the
        // fight that awards a stone. Boss shuffle can move the fight too.
        if (late && a.entrances === 4) {
          const name = d === "InsideTheDekuTree" ? "the Deku Tree" : d === JABU ? "Jabu-Jabu's Belly" : "Dodongo's Cavern";
          throw new NeedsStop("With songs off, reaching the boss of " + name + " requires its own stone.", true, false);
        }
        throw new Error("Stone boss depends on adult access: " + d);
      }
      routes.push(either(independent));
    }
    const all = andRules(...routes);
    if (closedStones && logic) {
      // The cap is a single set. Add only items common to every stone
      // route. Never let a key count itself as a prerequisite for its spot.
      const common = waysOf(all).reduce((a, b) => a.and(b)).and(PROGRESSION);
      bossCap = d => childRoom(d) ? boss_need(d)
        : each(w => w.or(common), boss_need(d));
    }
    finish = (r: Rule | null): Rule | null => {
      if (!r || !waysOf(r).some(w => w.has(stoneWait))) return r;
      return fit_rule(each(w => w.has(stoneWait) ? andRules(w.minus([stoneWait]), all) : w, r));
    };
    mapNeeds(n => finish(n));
    keptTokens = keptTokens.map(([n, t]) => [finish(n), t]);
    KING_ZORA = finish(KING_ZORA);
    for (const h of moat) needs.set(h, fit_rule(andRules(needs.get(h)!, ...routes)));
  }
  {
    const tracker = (r: Rule | null, h: string, area: string) => {
      const timed = late ? time_late(h, area, r, PROGRESSION) : r;
      return finish(fit_rule(markAdult(timed, h, area)));
    };
    const skull = skull_asks, heart = heart_asks;
    skull_asks = (h, at = null) => tracker(skull(h, at), h, at ?? skulls.get(h)![0]);
    heart_asks = h => tracker(heart(h), h, lyingArea(h));
  }
  // With vanilla instruments the bridge supplies the first usable one.
  // Apply this after combining routes, including adult access and the moat.
  if (a.songs && !a.ocarina && !freeBridge) {
    const bridge = c<Rec>("OCARINA_GIFT").need as FS;
    const instrument = (r: Rule | null) => fit_rule(eachN(w => playsSong(w) ? w.or(bridge) : w, r));
    mapNeeds(n => instrument(n));
    keptTokens = keptTokens.map(([n,t]) => [instrument(n),t]);
    KING_ZORA = instrument(KING_ZORA);
    const skull = skull_asks, heart = heart_asks;
    skull_asks = (h, at = null) => instrument(skull(h, at));
    heart_asks = h => instrument(heart(h));
  }
  for (const id of fixedSkulls.keys()) {
    if (!needs.has(id)) throw new Error("Lost the rule for a fixed Skulltula");
    if (counted) keptTokens.push([needs.get(id)!, TOKEN]);
    needs.delete(id);
  }
  const fixedLight = zelda ? needs.get(lightId) ?? undefined : undefined;
  const fixedQuests: Array<[Rule | null, string]> = [];
  for (const id of keptGifts) {
    const g = gifts.get(id)!;
    if (!needs.has(id)) throw new Error("Lost fixed quest rule for " + g.key);
    // With both rewards fixed, Saria can wait for a shuffled Tree
    // behind the boulder. No rearrangement of items can move Darunia.
    const rule = needs.get(id)!;
    if (logic && !a.songs && g.key === "darunia" && rule &&
        waysOf(rule).every(w => w.has(BR)) && !start_held((a.start ?? []) as string[]).has(BR)) {
      throw new NeedsStop("Darunia's Bracelet is required to reach its own gift.", true, false);
    }
    fixedQuests.push([rule, g.item as string]);
    gifts.delete(id);
  }
  if (zelda) {
    if (!fixedLight) throw new Error("Missing fixed Light Arrows route");
    gifts.delete(lightId);
  }
  for (const id of virtual.keys()) needs.delete(id);
  point("keys", needs);
  const lessonHashes = a.songs ? [...lessons.keys()] : [];
  const endings = a.dungeon_rewards ? REWARDS.map((g) => giftHash(g.key as string)) : [];
  return { needs, fixedLight, fixedQuests, progression: PROGRESSION, kingZora: KING_ZORA, counted, keptTokens, points, logic,
    skullAsks: (h, at = null) => skull_asks(h, at), heartAsks: (h) => heart_asks(h),
    place: { spots, gifts, lessons: lessonHashes, endings, holds, lessonOnly: lesson_only, bossTags, smallTags, keySets: key_sets,
      doorOf: door_of, doorAccess: door_access, masterShuffled: MASTER_SHUFFLED, bossNeed: bossCap,
      able, joined: new PyMap<string>([...joined].map(([h, s]) => [h, s[4]])), shelves, shelfPrices, magicChest, ringCounts, behind, fights } };

  // ---- helpers that read main()'s values ----
  function boss_key_story(): PyMap<string[]> {   // (1669 at songs-off-loop: the story waits, DEKU_STORY, each boss's own check, each ending)
    const out = withDeku(story_waits());
    for (const [h, d] of bosses) out.set(h, [d]);
    for (const d of BOSS_HEARTS.keys()) out.set(giftHash(BOSS_HEARTS.get(d)![0]), [d]);
    return out;
  }
  function rule_sources(ps: PyMap<[string, number[], string]>, pl: PyMap<Array<[string, number[], unknown]>>, ruledSet: Set<string>): PyMap<string> {   // (642)
    const out = new PyMap<string>();
    for (const [h, [, at, rel]] of ps) {
      if (ruledSet.has(h)) continue;
      let here = pl.get(rel) ?? [];
      if (!here.some(([k]) => ruledSet.has(k))) {   // (folder_wide: POTS_FOLDER_FROM)
        const top = rel.slice(0, rel.lastIndexOf("/")) + "/";
        here = [...here, ...[...pl].sort(([x], [y]) => cmpStr(x, y))
          .filter(([other]) => other !== rel && other.startsWith(top) && ruleAge(other) === ruleAge(rel)).flatMap(([, row]) => row)];
      }
      const room = here.find(([k]) => k === h)?.[2] ?? null;
      let best: [[boolean, number], string] | null = null;
      for (const [k, pos, r] of here) {
        if (k === h || !ruledSet.has(k)) continue;
        let d = 0;
        for (let i = 0; i < Math.min(pos.length, at.length); i++) d += (pos[i] - at[i]) ** 2;
        const key: [boolean, number] = [room !== null && r !== room, d];
        if (best === null || cmpBoolNum(key, best[0]) < 0) best = [key, k];
      }
      if (best !== null) out.set(h, best[1]);
    }
    return out;
  }
  function area_sources(ps: PyMap<[string, number[], string]>, pl: PyMap<Array<[string, number[], unknown]>>, rules: PyMap<Rule>,
                        skip: string[]): PyMap<string> {   // (708)
    const filesOf = new Map<string, Set<string>>();
    for (const [rel, row] of pl) for (const [k] of row) (filesOf.get(k) ?? filesOf.set(k, new Set()).get(k)!).add(rel);
    const ages = new Map<string, string>();
    for (const [k, files] of filesOf) ages.set(k, checkAges(files));
    const byFolder = new Map<string, Set<string>>();
    for (const k of rules.keys()) for (const rel of filesOf.get(k) ?? []) (byFolder.get(dir(rel)) ?? byFolder.set(dir(rel), new Set()).get(dir(rel))!).add(k);
    const easiest = (ks: string[]): string | null =>
      ks.length ? minBy([...ks].sort(cmpStr), (x, y) => cmpTuple(ruleWeight(rules.get(x)!), ruleWeight(rules.get(y)!))) : null;
    const adults = easiest([...rules.keys()].filter((k) => ages.get(k) === "A"));
    const out = new PyMap<string>();
    for (const [h, [area, , rel]] of ps) {
      if (rules.has(h) || skip.includes(area)) continue;
      const mineAge = ages.get(h) || checkAges([rel]);
      const here = [...(byFolder.get(dir(rel)) ?? [])];
      let best = easiest(mineAge === "A" ? here.filter((k) => ages.get(k) === "A") : here.filter((k) => ages.get(k)!.includes("C")));
      if (best === null && mineAge === "A") best = adults;
      if (best !== null) out.set(h, best);
    }
    return out;
  }
  function entrance_access(ns: PyMap<Rule | null>, sp: PyMap<Spot>, d: string): Rule {   // (8108)
    const ws: FS[] = [];
    for (const [h, s] of sp) {
      if (s[0] === d && String(s[4]).startsWith("Obj_TBox") && ns.get(h) != null) ws.push(...waysOf(ns.get(h)!));
    }
    const und = undominated(ws);
    if (!und.length) throw new Error("no chest of " + d + " has a rule");
    return either(und.sort((x, y) => x.size - y.size || cmpList(x.a, y.a)).slice(0, c<number>("ENTRANCE_WAYS")));
  }
  function items_as_placed(sp: PyMap<Spot>): { bossTags: PyMap<string>; smallTags: PyMap<string>; ringCounts: PyMap<number> } {   // (1546)
    const START_ITEMS = c<PyMap<unknown[]>>("START_ITEMS");
    for (const code of (a.start ?? []) as string[]) {
      const item = START_ITEMS.get(code)![0] as string;
      if (c<string[]>("SONG_ITEMS").includes(item) || c<FS>("START_SUPPLIES").has(code)) continue;
      for (const h of [...sp.keys()].sort(cmpStr)) {
        if (sp.get(h)![1] === item) {
          sp.get(h)![1] = c<string>("START_JUNK");
          break;
        }
      }
    }
    if (a.maps === 2) {
      const MSJ = c<PyMap<string>>("MAPS_START_JUNK");
      for (const s of sp.values()) if (MSJ.has(s[1]) && s[4].startsWith("Obj_TBox")) s[1] = MSJ.get(s[1])!;
    }
    const bossTags = new PyMap<string>();
    if (a.boss_keys) {
      for (const [h, s] of sp) {
        if (s[1] === BOSS_KEY && String(s[4]).startsWith("Obj_TBox") && DUNGEON_FOLDERS.includes(s[0])) {
          s[1] = `${BOSS_KEY}@${s[0]}`;
          bossTags.set(h, s[1]);
        }
      }
    }
    let smallTags = new PyMap<string>();
    if (keys_mode === 2) {   // (key_tags: 1594)
      const count = new Map<string, number>();
      for (const h of [...sp.keys()].sort(cmpStr)) {
        const s = sp.get(h)!;
        if (s[3] || (which === 1 && s[2])) continue;
        if (s[1] === SMALL_KEY && String(s[4]).startsWith("Obj_TBox") && DUNGEON_FOLDERS.includes(s[0])) {
          count.set(s[0], (count.get(s[0]) ?? 0) + 1);
          smallTags.set(h, `${SMALL_KEY}@${s[0]}#${count.get(s[0])}`);
        }
      }
    }
    const ringCounts = new PyMap<number>();
    if (a.keyrings && smallTags.size) {   // (keyrings: 1581)
      for (const t of smallTags.values()) {
        const d = t.split("@")[1].split("#")[0];
        ringCounts.set(d, (ringCounts.get(d) ?? 0) + 1);
      }
      const kept = new PyMap<string>();
      const order = [...smallTags].sort(([, x], [, y]) => cmpStr(x.split("#")[0], y.split("#")[0]) || Number(x.split("#")[1]) - Number(y.split("#")[1]));
      for (const [h, t] of order) {
        if (t.endsWith("#1")) kept.set(h, t);
        else sp.get(h)![1] = c<string>("KEYRING_JUNK");
      }
      smallTags = kept;
    }
    for (const [h, t] of smallTags) sp.get(h)![1] = t;
    return { bossTags, smallTags, ringCounts };
  }
}
