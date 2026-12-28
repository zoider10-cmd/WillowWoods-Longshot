// Initial settings from the owner's seed builder on 2026-12-11.
// CUT_OFF lists unsupported options and why they are disabled.
// Shared by the entry, the worker and the tests.

/** The mod's id (mod.toml's): Longshot names its content flags by it (src/race.ts modWord), and tools/make_fixes.py
 *  writes the flag's name into the tomb's logic files from mod.toml. */
export const MOD_ID = "wollie/willow-woods";

/** The owner's choices, as the seed builder wrote them (rando_seed left out: the mod's own "seed" setting is it). */
export const OWNER: Readonly<Record<string, number | string>> = {
  rando_chests: 3, rando_skulltulas: 3, rando_quests: 1, rando_songs: 3, rando_heart_pieces: 1, rando_shops: 1,
  rando_scrubs: 1, rando_dungeon_rewards: 0, rando_keys: 2, rando_major: 1, rando_open_deku: 1, rando_open_forest: 1,
  rando_skip_intro: 1, rando_frogs: 1, rando_light_arrows: 1, rando_start_rupees: 1, rando_progressive: 1,
  rando_skip_cutscenes: 1, rando_shop_shelves: 1, rando_sword_shield: 1, rando_open_door: 2, rando_ammo_pickups: 1,
  rando_rupee_fill: 1, rando_skulltulas_day: 1, rando_ganon_bridge: 0, rando_hints: 1, rando_ageless: 1,
  rando_letter: 1, rando_magic: 1, rando_ageless_items: 0, rando_chest_size: 1, rando_bridge_medallions: 0,
  rando_master_sword: 1, rando_infinite_ammo: 0, rando_epona_song: 1, rando_castle_guards: 1, rando_free_scarecrow: 1,
  rando_ocarinas: 1, rando_ageless_tunics: 0, rando_any_fish: 1, rando_skull_kid_fast: 1, rando_skip_tower: 0,
  rando_fairy_prices: 2, rando_archery_wins: 1, rando_fast_push: 1, rando_soil_bottle: 1, rando_gerudo_guards: 1,
  rando_house_hints: 1, rando_maps: 2, rando_boss_keys: 1, rando_fast_crawl: 1, rando_pots: 1, rando_keyrings: 1,
  rando_entrances: 3, rando_entrances_mix: 1, rando_boss_shuffle: 1, rando_jabu_adult: 0, rando_no_logic: 0,
  rando_gerudo_card: 1, rando_low_health: 0, rando_triforce_hunt: 5, rando_triforce_need: 0, rando_adult_doors: 0,
  rando_start_items: "", rando_on: 1,
};

/**
 * What the first cut switches off from the owner's choices, because the mod cannot yet make the files they need
 * (way2-game-files-plan.md, "Minimum playable cut"). An item the seed put in a place the mod cannot change would be
 * lost, so these must be off for a seed that can be finished.
 */
// (dungeon keys Anywhere, Boss Keys Anywhere and key rings: no longer cut; each spot's item by
//  Longshot's name, src/keys.ts and src/keyplay.ts, Longshot #3862 for the chests)
export const CUT_OFF: Readonly<Record<string, [number, string]>> = {
  // (Pot shuffle: Custom's row potShuffle sets it to 1, All, over this; every preset keeps 0, Off: src/pots.ts)
  rando_pots: [0, "pots are off unless Custom's Pot shuffle row asks for them"],
  // (stage D: Custom's Dungeon rewards row, shuffleRewards, sets it to 1 over this; every preset keeps 0)
  rando_dungeon_rewards: [0, "the sages' gifts are untried by rewards; kept out of the first cut"],
  // (the Master Sword shuffled: no longer cut, the owner's ask 2026-12-12: the pedestal's item granted at the first trip
  //  through time, src/pedestal.ts; the era_sword fix made with it, tools/make_fixes.py)
  // (Dungeon entrances, mixed, and Boss shuffle: no longer cut, the owner's ask 2026-12-12: doors.ts, bossdoors.ts, warp.ts)
  // (Chest size matches contents: no longer cut, the owner's ask 2026-12-12: each chest's actor by its item, src/chestsize.ts)
  // (first update: the Triforce Hunt rows, triforceHunt and triforceNeed, set it over this; every preset fills in 0)
  rando_triforce_hunt: [0, "the Triforce pieces are pick-ups of ours and the win is the game's side (stage E)"],
  // (stage D: Custom's Great Fairy prices row, fairyPrices, sets it over this; every preset keeps the game's own)
  rando_fairy_prices: [1, "the Great Fairies' prices are flow params (later): the game's own"],
};

/**
 * The gifts this cut keeps out of the shuffle (makeSeed's giftsOut, not Python's: with them the seed differs from
 * Python's for the same options, and its stamp says " gifts out ..."). Each keeps the game's own item. (A reward rule is
 * keyed by the old item and the map, so it cannot tell two gifts of one item in one map apart: such gifts are renamed at
 * their own handovers instead, src/songs.ts. The roof man, the dog lady, the lab dive and the Skull Kids' game were out for
 * that until placement 80.)
 */
export const GIFTS_OUT: Readonly<Record<string, string>> = {
  frogs: "the frogs' two prizes are both a Piece of Heart in Zora's River (the plan: no frogs)",
  frogs_game: "the frogs' two prizes are both a Piece of Heart in Zora's River (the plan: no frogs)",
  // (stage G's cold check: a Great Fairy's fountain asks for its spell by name, IsGet.Item_DinFire etc., and no flow op of
  //  Longshot main can route that question to the seed's item: with the reward rule alone the fountain may give again on
  //  each visit, and with the spell found elsewhere first it reads "already given" and never gives its own item)
  fairy_din: "Din's fountain asks for Din's Fire by name: it may give again each visit, or never if the spell is found first",
  fairy_farore: "Farore's fountain asks for Farore's Wind by name: it may give again each visit, or never if the spell is found first",
  fairy_nayru: "Nayru's fountain asks for Nayru's Love by name: it may give again each visit, or never if the spell is found first",
};

const spellFountains = ["fairy_din", "fairy_farore", "fairy_nayru"];
/** Great Fairy prices (stage D, Custom only, menu row fairyPrices; src/fairyprices.ts): rando_fairy_prices as Willow Woods
 *  has it (1 the game's own, 2 Low, 3 Affordable; 0, as the shops, is not offered). Every seed's settings hold 1 already
 *  (CUT_OFF), so the row's first choice changes no setting, stamp, code or seed. The menu row's choice i is setting i + 1. */
export const FAIRY_PRICE_CHOICES = ["The game's own", "Low", "Affordable"] as const;
export const fairyPriceChoice = (s: Readonly<Record<string, number | string>>): number =>
  s.rando_fairy_prices === 2 || s.rando_fairy_prices === 3 ? Number(s.rando_fairy_prices) - 1 : 0;
/** The frogs' two Pieces of Heart as checks (stage D, Custom only, off by default; menu row frogChecks). Each prize is
 *  renamed in its own handover event (src/songs.ts, tools/make_song_events.py), so the two are told apart without a reward
 *  rule. The key is in a seed's settings only when on (and Quest Rewards on): with it off every setting, Seed ID, stamp
 *  and seed is today's. */
export const FROG_KEYS = ["frogs", "frogs_game"];
/** Ganon's bridge (stage D, Custom only, menu row ganonBridge; src/bridge.ts): rando_ganon_bridge 0 as the game has it, 1
 *  Open, 2 after N medallions, with rando_bridge_medallions 0-5 for 6-1 needed (Willow Woods's 0-3 for 6-3, extended). Both
 *  keys are in every seed's settings already (OWNER's 0 and 0), so the row's first choice changes no setting, stamp, code
 *  or seed. The logic is unchanged by it: Inside Ganon's Castle already asks for every progression item. */
export const BRIDGE_OPEN = 1, BRIDGE_MEDALLIONS = 2;
/** The menu row's choices, as mod.toml names them: 0 as the game has it, 1 Open, 1 + N for N medallions. */
export const BRIDGE_CHOICES = ["The game's own", "Open", "1 medallion", "2 medallions", "3 medallions", "4 medallions",
  "5 medallions", "6 medallions"] as const;
export const bridgeMode = (s: Readonly<Record<string, number | string>>): number =>
  s.rando_ganon_bridge === BRIDGE_OPEN || s.rando_ganon_bridge === BRIDGE_MEDALLIONS ? Number(s.rando_ganon_bridge) : 0;
/** How many medallions raise the bridge (6 to 1, from rando_bridge_medallions 0 to 5). */
export const medallionsNeeded = (s: Readonly<Record<string, number | string>>): number =>
  6 - Math.min(5, Math.max(0, Math.trunc(Number(s.rando_bridge_medallions) || 0)));
/** The row's (and the Seed ID digit's) value of these settings. */
export const bridgeChoice = (s: Readonly<Record<string, number | string>>): number =>
  bridgeMode(s) === BRIDGE_MEDALLIONS ? 1 + medallionsNeeded(s) : bridgeMode(s);
function setBridge(values: Record<string, number | string>, choice: number): void {
  values.rando_ganon_bridge = choice >= 2 ? BRIDGE_MEDALLIONS : choice;
  values.rando_bridge_medallions = choice >= 2 ? 7 - choice : 0;
}
/** Pot shuffle (Custom only, menu row potShuffle; src/pots.ts): rando_pots 0 Off, 1 All, every
 *  pot of the seed maker's world a check (Willow Woods' Pots). Off is every seed's today (CUT_OFF), so the row's first
 *  choice changes no setting, stamp, code or seed. Dungeons only and Overworld only come later, as choices 2 and 3. */
export const POT_CHOICES = ["Off", "All"] as const;
export const potChoice = (s: Readonly<Record<string, number | string>>): number => (s.rando_pots === 1 ? 1 : 0);
/** Dungeon rewards shuffled (stage D, Custom only, menu row shuffleRewards): the seed maker's REWARDS keys, the eight
 *  dungeons' endings, whose stones and medallions trade places among themselves (rando_dungeon_rewards 1, "Dungeons").
 *  Each ending's item is renamed in its own handover event (src/songs.ts, tools/make_song_events.py): no reward rule, so
 *  no map is needed. The Light Medallion stays Rauru's. 0, every preset's and today's, changes nothing. */
export const REWARD_KEYS = ["reward_deku", "reward_dodongo", "reward_jabu", "reward_forest", "reward_fire", "reward_water",
  "reward_shadow", "reward_spirit"] as const;
/** Starting age (menu row startingAge): rando_starting_age 0 Child, 1 Adult, 2 Random. Child is
 *  the default and every preset's, and is never written in a seed's settings (older seeds are child starts). */
export const STARTING_AGE_CHOICES = ["Child", "Adult", "Random"] as const;
export const startingAgeChoice = (s: Readonly<Record<string, number | string>>): number =>
  s.rando_starting_age === 1 || s.rando_starting_age === 2 ? Number(s.rando_starting_age) : 0;
/** Whether these settings allow an adult start (owner 2026-12-21): Open Forest on and the Door of Time Open or by the
 *  Song of Time. Closed: the pedestal waits for the whole story, so he could never go back to child; the forest shut: the
 *  child's way out of it is not a child start's (src/adultstart.ts). */
export function adultAllowed(s: Readonly<Record<string, number | string>>): boolean {
  const door = Number(s.rando_open_door);
  return Number(s.rando_open_forest) === 1 && (door === 1 || door === 2);
}
/** Random's age, from the seed number and the settings the seed is made of (seedOptions: without those that act during a
 *  game, so two players with the same Check words start the same): the same Seed ID gives the same age on every PC and
 *  version, and no other draw of the seed moves it. */
export function randomAdult(seed: number, s: Readonly<Record<string, number | string>>): boolean {
  let x = parseInt(fnv1a("starting age:" + seed + ":" + seedOptions(s)), 16);
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);   // (FNV's low bits barely mix: murmur3's finish)
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) & 1) === 1;
}
/** Whether a seed's new game starts Link an adult (src/adultstart.ts; the seed itself is made as a child start's). */
export function startsAdult(seed: number, s: Readonly<Record<string, number | string>>): boolean {
  const choice = startingAgeChoice(s);
  return choice !== 0 && adultAllowed(s) && (choice === 1 || randomAdult(seed, s));
}
/** The Seed tab's and the spoiler's line (owner's wording 2026-12-21), null for Child: a child's summary as before. */
export function startingAgeLine(seed: number, s: Readonly<Record<string, number | string>>): string | null {
  const choice = startingAgeChoice(s);
  if (!choice) return null;
  const age = startsAdult(seed, s) ? "Adult" : "Child";
  if (choice === 2) return `Starting age — Random (${age})`;
  // (DRAFT wording: Adult chosen with settings that do not allow it)
  return age === "Adult" ? "Starting age — Adult" : "Starting age — Child (Adult is not possible with these settings)";
}
/**
 * Excluded checks (first update; Seed ID ZD to ZN, a digit a row): the menu's eleven switches, each with the checks it
 * keeps to rupees and ammo, by gift key (src/gifts.ts; test/excluderows.test.ts holds every key to a real gift). One key
 * holds them all, rando_exclude: a bit a row in this order (bit 0 the first), in a seed's settings only when not 0.
 * `name` is the Seed tab's word for the row. A gift that takes no part in a seed (the frogs without their row, a quest
 * reward with Quest Rewards off) is left out by the seed maker and said in a note (pipe.ts). Wording: draft, the owner
 * approves.
 */
export const EXCLUDE_ROWS: readonly { id: string; name: string; gifts: readonly string[] }[] = [
  { id: "excludeSkulltulaHouse", name: "30-50 tokens", gifts: ["skulltula_house_30", "skulltula_house_40", "skulltula_house_50"] },
  { id: "excludeFrogs", name: "Frogs", gifts: ["frogs", "frogs_game"] },
  { id: "excludeFishing", name: "Fishing", gifts: ["fishing_child", "fishing_adult"] },
  { id: "excludeBowling", name: "Bowling", gifts: ["bowling_bag", "bowling_heart"] },
  { id: "excludeArchery", name: "Archery", gifts: ["archery_heart", "archery_quiver"] },
  { id: "excludeGalleries", name: "Galleries", gifts: ["gallery_market", "gallery_kakariko"] },
  { id: "excludeSkullKid", name: "Skull Kid", gifts: ["skull_kid_game"] },
  { id: "excludeForestStage", name: "Forest Stage", gifts: ["forest_stage_skull", "forest_stage_truth"] },
  { id: "excludeDiving", name: "Diving game", gifts: ["diving"] },
  { id: "excludeCuccos", name: "Cucco lady", gifts: ["cucco_lady"] },
  { id: "excludeDog", name: "Dog lady", gifts: ["dog_lady"] },
];
/** Whether the row's checks take part in a seed of these settings (so the switch can keep them to rupees and ammo). */
export function excludeTakesPart(id: string, s: Readonly<Record<string, number | string>>): boolean {
  return !!s.rando_quests && (id !== "excludeFrogs" || s.rando_frog_checks === 1);
}
export const isExcludeRow = (id: string): boolean => EXCLUDE_ROWS.some((r) => r.id === id);
/** rando_exclude's bits (0 for none, or for a value that is no mask of the eleven). */
export function excludeMask(s: Readonly<Record<string, number | string>>): number {
  const v = s.rando_exclude;
  return typeof v === "number" && Number.isInteger(v) && v > 0 && v < 1 << EXCLUDE_ROWS.length ? v : 0;
}
/** The gift keys of the switched-on rows, in the table's order. */
export function excludedCheckKeys(s: Readonly<Record<string, number | string>>): string[] {
  const mask = excludeMask(s);
  return EXCLUDE_ROWS.filter((_, i) => mask >> i & 1).flatMap((r) => [...r.gifts]);
}
export function excludedGifts(settings: Readonly<Record<string, number | string>>) {
  return Object.keys(GIFTS_OUT).filter(key => (!settings.rando_magic || !spellFountains.includes(key)) &&
    (settings.rando_frog_checks !== 1 || !FROG_KEYS.includes(key)));
}

/**
 * The first version's fixed settings (owner 2026-12-19: "All ON", "Keep them fixed off", the tower escape played): the
 * same for every player, preset and Custom alike, with no menu row. One set of prepared files serves every seed, and
 * these keys cannot switch in the game. (The five comfort settings once here have rows since 2026-12-21, On in every
 * preset: the prepared files keep the game's own events beside the changed ones, src/fixcheck.ts FLOW_FLAGS.)
 */
export const PINNED: Readonly<Record<string, number>> = {
  rando_skip_cutscenes: 1, rando_epona_song: 1,
  rando_skip_tower: 0, rando_ageless_items: 0, rando_ageless_tunics: 0,
};
/** Adult Link's way into the Deku Tree and the Bottom of the Well (rando_adult_doors; Custom
 *  row adultDoors, Seed ID letter Z). The vines, rocks and stump before the Deku Tree and the Well's fake door are out of
 *  every seed's world (tools/make_fixes.py deku_mouth and well_door: collision cannot change per seed), so the row
 *  changes the logic alone. Off (0, as the seed maker's ADULT_DOORS_SHUT has "both shut", every preset and every older
 *  Seed ID): both stay child dungeons, the logic never expects adult Link through either door. On (3, "both open"):
 *  adult Link may be expected through them, and the entrance draw may put Dodongo's Cavern or the Spirit Temple behind
 *  them. The seed maker's 1 and 2 (one door each) are not offered. */
export const ADULT_DOORS_ON = 3;
/**
 * The values the one shipped set of prepared files is made with, for tools/make_fixes.py's CUT_KEYS that stay choosable.
 * Each switches in the game only away from its built value (src/fixcheck.ts fixesMadeFor), so each is built with the
 * value that keeps the other choice reachable. CUT_KEYS is exactly PINNED's and these keys (make_fixes.py checks it).
 */
export const BUILT: Readonly<Record<string, number>> = {
  rando_open_door: 2, rando_master_sword: 1, rando_quests: 1, rando_shops: 1, rando_ageless: 1,
  rando_skulltulas_day: 1, rando_soil_bottle: 1, rando_castle_guards: 1, rando_gerudo_guards: 1,
  rando_skip_intro: 1, rando_fast_push: 1, rando_any_fish: 1, rando_skull_kid_fast: 1, rando_archery_wins: 1,
};
function pinned<T extends Record<string, number | string>>(values: T): T {
  return Object.assign(values, PINNED);
}

/** The cut's settings: the owner's, then CUT_OFF, then PINNED. */
export function cutSettings(placement = NEW_PLACEMENT, noLogic = false): Record<string, number | string> {
  const out: Record<string, number | string> = { ...OWNER };
  for (const [k, [v]] of Object.entries(CUT_OFF)) out[k] = v;
  out.rando_magic = 0; // Legacy codes and all named presets keep the original meter.
  out.rando_scrubs = 0; // The saved-plan baseline predates the Scrubs control.
  if (noLogic) out.rando_no_logic = 1;
  return pinned(out);
}

import { utf8Bytes } from "./checks.ts";
import { NEW_PLACEMENT } from "./placement.ts";
import { seedWordsLine } from "./seedwords.ts";
import { COUNTS, NEED_MAX, NEED_STEP, huntOf } from "./triforce.ts";

/** Triforce Hunt's rows (src/triforce.ts): triforceHunt
 *  0 off or 1-5 for 10-50 pieces (rando_triforce_hunt, Willow Woods' meaning), and triforceNeed 0 all of them or 1-9 for
 *  5-45 required (rando_triforce_need). A number at or above the pieces placed is all of them: saved as 0, so one
 *  meaning has one code. */
export const TRIFORCE_CHOICES = ["Off", "10 pieces", "20 pieces", "30 pieces", "40 pieces", "50 pieces"] as const;
export const NEED_CHOICES = ["All of them", "5", "10", "15", "20", "25", "30", "35", "40", "45"] as const;
/** The need as saved: 0 (all) when it asks for every piece placed, or more. */
export function needSaved(hunt: number, need: number): number {
  return hunt > 0 && need > 0 && need * NEED_STEP < COUNTS[hunt] ? need : 0;
}
export { NEW_PLACEMENT };
export const BUILD_VERSION = "0.0.5";

/**
 * The settings that work during a game (owner 2026-12-22): ammo.ts and crawl.ts read the rows as they are now, whatever
 * seed is in force. They place nothing, so they are no part of the settings a seed is known by (settingsStamp,
 * seedOptions): changing one never makes another seed. The Seed ID (encodeOptions) still carries them, as made.
 */
const LIVE_ROWS = { ammoPickups: "rando_ammo_pickups", rupeeFill: "rando_rupee_fill", infiniteAmmo: "rando_infinite_ammo", fastCrawl: "rando_fast_crawl" } as const;
const LIVE_OFF = Object.fromEntries(Object.values(LIVE_ROWS).map((k) => [k, 0]));
export const isLiveRow = (id: string): boolean => id in LIVE_ROWS;
/** Their values now, from the rows (mod.toml ids). */
export function liveSettings(read: (id: string) => unknown): Record<string, number> {
  return Object.fromEntries(Object.entries(LIVE_ROWS).map(([id, k]) => [k, Number(read(id)) || 0]));
}
/** Their lines of the Seed tab. */
export function liveLines(s: Readonly<Record<string, number | string>>): string[] {
  const on = (key: string) => s[key] ? "On" : "Off";
  return ["Ammo pickups — " + ["Normal", "At least five", "Fill bag"][Number(s.rando_ammo_pickups)], "Rupees fill wallet — " + on("rando_rupee_fill"),
    "Infinite ammo — " + on("rando_infinite_ammo"), "Faster crawling — " + on("rando_fast_crawl")];
}
/** A summary (seedSummary) with those lines as the rows are now, in place: the tracker keeps the list. */
export function putLiveLines(summary: string[], s: Readonly<Record<string, number | string>>): void {
  for (const line of liveLines(s)) {
    const at = summary.findIndex((l) => l.startsWith(line.slice(0, line.indexOf("—") + 1)));
    if (at >= 0) summary[at] = line;
  }
}
/** The summary's lines for the log: the settings together, "settings: a | b | ...", each whole, the lines at both ends (the
 *  seed, its Check words, its Seed ID, the data check) as they are. A line a setting was 44 of the 100 a second that Longshot
 *  keeps of a mod, and the start says all it has to say in one frame. `most`: the bytes of a line that Longshot's own view of
 *  a mod's log keeps (inspect.rs LINE_BYTES; the log file keeps 4,095). A longer setting has a line to itself. */
export function summaryLog(summary: readonly string[], most = 239): string[] {
  const own = (l: string): boolean => /^(Active seed |Check words — |Seed ID — |Game data check — )/.test(l), out: string[] = [];
  const settings = lineBatch("settings: ", (l) => { out.push(l); }, most);
  for (const line of summary) {
    if (own(line)) { settings.flush(); out.push(line); } else settings.add(line);
  }
  settings.flush();
  return out;
}
/** Details gathered into lines "<prefix>a | b", each detail whole, a line told when the next detail would make it longer
 *  than `most` bytes, prefix and all, and at flush. A longer detail has a line to itself. Each text's bytes are counted
 *  once: the whole line counted again for each setting took 3 ms of the start's one frame. */
export function lineBatch(prefix: string, tell: (line: string) => void, most = 2000): { add: (detail: string) => void; flush: () => void } {
  const head = utf8Bytes(prefix);
  let line = "", bytes = head;
  const flush = (): void => {
    if (line) tell(prefix + line);
    line = "";
    bytes = head;
  };
  const add = (detail: string): void => {
    const more = utf8Bytes(detail);
    if (line && bytes + 3 + more > most) flush();
    bytes += (line ? 3 : 0) + more;   // (" | ")
    line += (line ? " | " : "") + detail;
  };
  return { add, flush };
}
/** The options code of what a seed is made of: encodeOptions without the settings above. */
export const seedOptions = (s: Readonly<Record<string, number | string>>): string => encodeOptions({ ...s, ...LIVE_OFF });

/** A short stamp of settings (FNV-1a 32 of their sorted lines): a stored seed made with other settings is made again.
 *  The settings that work during a game are left as off. */
export function settingsStamp(made: Readonly<Record<string, number | string>>, placement = NEW_PLACEMENT): string {
  const s: Readonly<Record<string, number | string>> = { ...made, ...LIVE_OFF };
  return `${BUILD_VERSION}-p${placement}-` + fnv1a(Object.keys(s).sort().map((k) => `${k}=${s[k]}`).join("\n") + "\ngifts out " + Object.keys(GIFTS_OUT).sort().join(","));
}

export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

// Baseline for partial controls and fixtures. Complete Custom selections come
// from the manifest. Never change the implied digits in existing option codes.
export function nextSeedDefaults(noLogic = false): Record<string, number | string> {
  return { ...cutSettings(NEW_PLACEMENT, noLogic), rando_open_forest: 0, rando_scrubs: 1,
    rando_ammo_pickups: 0, rando_rupee_fill: 0, rando_infinite_ammo: 0, rando_hints: 0, rando_chest_size: 0,
    rando_keyrings: 0, rando_entrances: 0, rando_boss_shuffle: 0, rando_gerudo_guards: 0 };
}

// Schema C adds the option to require live bugs at soil patches.
// Schema B adds daytime Off. On retains the previous codes.
// Schema A adds the Skulltula pool after heart shuffle. All retains the original code.
// Single-character versions keep the option offsets stable.
export const GOLD_MODES = ["Off", "Dungeons only", "Overworld only", "All"] as const;
// Schema 9 appends Heart Pieces Off. On keeps the original code.
// Schema 8 appends nine Custom toggles. Keep the existing code when all are on.
export const COMFORT_KEYS = ["rando_skip_intro","rando_fast_push","rando_fast_crawl","rando_skull_kid_fast","rando_any_fish","rando_archery_wins","rando_house_hints","rando_start_rupees","rando_free_scarecrow"] as const;
export const COMFORT_CONTROLS = ["skipOpening","fastPush","fastCrawl","fastSkullKid","anyFish","archeryWins","houseHints","startRupees","freeScarecrow"] as const;
const COMFORT_LABELS = ["Skip the opening","Faster block pushing","Faster crawling","Faster Skull Kid game","Any fish wins","Easier mini-games","Skulltula House hints","Start with 200 rupees","Free Scarecrow's Song"];
// Schema 7 adds Door and Sword. Song plus shuffle keeps the original code.
// Schema 6 distinguishes separate and mixed pools. Preserve the legacy No Logic Both draw.
// Schema 5 appends Scrubs. Older plans keep their original unshuffled sales.
// Schema 4 appends Open Forest.
// Schema 3 appends entrances and bosses. Earlier seeds always used both groups and shuffled bosses.
// Schema 2 adds key rings. Schema 1 always used rings. No Logic has its own
// existing plan field. Never reinterpret a saved digit under a new schema.
export const SEED_KEYS = ["rando_ammo_pickups", "rando_rupee_fill", "rando_infinite_ammo", "rando_hints", "rando_chest_size", "rando_keyrings", "rando_entrances", "rando_boss_shuffle", "rando_open_forest", "rando_scrubs", "rando_open_door", "rando_master_sword"] as const;
export const SEED_CONTROLS = ["ammoPickups", "rupeeFill", "infiniteAmmo", "seedHints", "chestSizes", "dungeonKeys", "dungeonEntrances", "shuffleBosses", "openForest", "scrubs", "doorOfTime", "shuffleMasterSword"] as const;
export function numericOption(id: string): boolean {
  return id === "dungeonKeys" || id === "bossKeys" || id === "mapsCompasses" || id === "shopPrices" || id === "goldSkulltulas" || id === "preset" || id === "ammoPickups" || id === "dungeonEntrances" || id === "scrubs" || id === "doorOfTime" || id === "fairyPrices" || id === "ganonBridge" || id === "startingAge" || id === "potShuffle" || id === "triforceHunt" || id === "triforceNeed";
}
// Extensions store only through the last choice that differs from its
// original default. The letter setting uses 2 (open) for a zero digit.
const extensions = "9ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const extensionKeys = ["rando_heart_pieces", "rando_skulltulas", "rando_skulltulas_day",
  "rando_soil_bottle", "rando_sword_shield", "rando_open_deku", "rando_letter",
  "rando_castle_guards", "rando_light_arrows", "rando_shop_shelves", "rando_shops", "rando_quests", "rando_ageless", "rando_boss_keys", "rando_maps", "rando_ocarinas", "rando_magic"];
// R (owner 2026-12-19: the Gerudo guards toggle) follows Q's instrument flip. Its digit's default is 1, the value every
// older code was made with, so older codes read as before; the menu's default is off (an R code ending in 0).
// Stage D rows follow R, one letter each, every default the value older codes were made with, so no older code changes:
// S the frogs' prizes as checks (rando_frog_checks, 0 off, 1 on; needs Quest Rewards). T Ganon's bridge, the row's choice
// (bridgeChoice, 0 as the game has it, 1 Open, 2-7 for 1-6 medallions), default 0. U Great Fairy prices, fairyPriceChoice + 1
// (rando_fairy_prices: 1 the game's own, 2 Low, 3 Affordable), default 1. V dungeon rewards shuffled
// (rando_dungeon_rewards, 0 off, 1 on; never with No Logic), default 0. (The frogs' and the bridge's branches both took S;
// on the release line the bridge is T.)
// W and X are Triforce Hunt's: code[45] rando_triforce_hunt (0-5) and code[46] rando_triforce_need (0-9, saved by
// needSaved), both default 0; an X code needs W on. Y Pot shuffle (potChoice: rando_pots 0 Off, 1 All), default 0,
// code[47]. Z adult Link through the Deku Tree's and the Well's
// doors (rando_adult_doors: 0 off, 1 on for ADULT_DOORS_ON; owner's letter 2026-12-21), default 0, code[48], the value
// every older code was made with (it was pinned to 0).
// Z is the last letter (a pasted ID is upper-cased), so the rows after it take a two-letter group: Z and a second letter,
// ZA for one row past Z, ZB for two, ..., ZZ for 26 (then ZZ and a third letter, when ever needed). The code after the
// group reads as a one-letter code with Z would, its digits at the same places (normOptions): every older code is read
// as before, and W to Z keep their places. ZA: Starting age (startingAgeChoice: 0 Child, the default, 1 Adult, 2 Random),
// code[49] of the normalized code. ZB and ZC, code[50] and code[51], belong to two rows to come (Hint strength and Item
// pool) that this version does not have: always 0 here, and a code with another digit there is refused as a setting this
// version does not know (validOptions), so one Seed ID never means two things. ZD to ZN: the eleven Excluded checks switches (EXCLUDE_ROWS' order,
// 0 off, 1 on), code[52] to code[62]. Every one's default is 0, the value every older code was made with (none had the row).
const extensionDefaults = "13111111110111210010010" + "0000" + "0" + "00" + "00000000000";
const LONG_EXTENSIONS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** A code with the two-letter group (Z and a letter) as its one-letter form (the group's second letter left out), and the
 *  index of its last digit's row (27 for ZA); a one-letter or older code as it is, its letter's index (-1: an older
 *  schema's). */
export function normOptions(code: string): { norm: string; last: number } {
  if (/^Z[A-Z]/.test(code)) return { norm: "Z" + code.slice(2), last: 27 + LONG_EXTENSIONS.indexOf(code[1]) };
  return { norm: code, last: extensions.indexOf(code[0]) };
}

export function validOptions(raw: unknown): raw is string {
  if (typeof raw !== "string" || !raw) return false;
  const { norm: code, last } = normOptions(raw);
  if (last >= extensionDefaults.length) return false;   // (a row this version does not know)
  if (last < 0) return /^(?:1[012][01]{4}|2[012][01]{5}|3[012][01]{5}[0-3][01]|4[012][01]{5}[0-3][01]{2}|5[012][01]{4}[012][0-3][01]{2}[012]|6[012][01]{4}[012][34][01]{2}[012]|8[012][01]{4}[012][0-4][01]{2}[012][012][01]{10}|7[012][01]{4}[012][0-4][01]{2}[012](?:[01][01]|20))$/.test(code);
  return code.length === 23 + last && code[22 + last] !== extensionDefaults[last] &&
    /^[012][01]{4}[012][0-4][01]{2}[012][012][01]{10}$/.test(code.slice(1, 22)) &&
    /^[01](?:[0-3][01]{0,8})?$/.test(code.slice(22,32)) &&
    (last < 10 || /^[0-3][01]{0,3}$/.test(code.slice(32,36)) && (last < 14 || /^[012]$/.test(code[36]))) &&
    (last < 15 || /^[01]$/.test(code[37]) && (code[11] !== "2" || code[37] === "1")) &&
    (last < 16 || code[38] === "0" || code[38] === "1" && code[33] === "1") &&
    (last < 17 || /^[01]$/.test(code[39]) && (last > 17 || code[39] === "1")) &&
    (last < 18 || /^[01]$/.test(code[40]) && (last > 18 || code[40] === "0")) &&
    (last < 19 || /^[01]$/.test(code[41]) && (code[41] === "0" || code[33] === "1")) &&
    (last < 20 || /^[0-7]$/.test(code[42])) &&
    (last < 21 || /^[123]$/.test(code[43])) &&
    (last < 22 || /^[01]$/.test(code[44])) &&
    (last < 23 || /^[0-5]$/.test(code[45])) &&
    (last < 24 || code[46] === "0" || /^[1-9]$/.test(code[46]) && Number(code[46]) * NEED_STEP < COUNTS[Number(code[45])]) &&
    (last < 25 || /^[01]$/.test(code[47])) &&
    (last < 26 || /^[01]$/.test(code[48])) &&
    (last < 27 || /^[012]$/.test(code[49])) &&
    (last < 28 || code[50] === "0") && (last < 29 || code[51] === "0") &&   // (two rows to come: not known here)
    (last < 30 || /^[01]+$/.test(code.slice(52))) &&
    (code[33] !== "0" || code[30] === "0");
}
/** Z's digit: 1 for adult Link through both doors, 0 for neither (a one-door value no row makes is refused). */
function adultDoorsDigit(values: Readonly<Record<string, number | string>>): number {
  const v = Number(values.rando_adult_doors ?? 0);
  if (v !== 0 && v !== ADULT_DOORS_ON) throw new Error("Unsupported seed settings. Close the game, use Restore defaults in the launcher and start again.");
  return Number(v === ADULT_DOORS_ON);
}
/** W and X: the hunt's two digits, or none when it is off (both 0, the defaults). */
function triforceDigits(values: Readonly<Record<string, number | string>>): string {
  const hunt = Number(values.rando_triforce_hunt ?? 0);
  return hunt > 0 ? `${hunt}${needSaved(hunt, Number(values.rando_triforce_need ?? 0))}` : "00";
}
export function encodeOptions(values: Readonly<Record<string, number | string>>): string {
  const schema = values.rando_open_door !== 2 || !values.rando_master_sword ? "7" : values.rando_entrances === 4 || (values.rando_entrances === 3 && !values.rando_entrances_mix) ? "6" : "5";
  const comfort = COMFORT_KEYS.map(k => values[k] ?? 1).join("");
  if (!/^[01]{9}$/.test(comfort)) throw new Error("Unsupported Comfort settings.");
  // Digit 6 retains 0 for single keys and 1 for rings. 2 keeps the original chests.
  const full = SEED_KEYS.map(k => k === "rando_keyrings" && values.rando_keys === 0 ? 2 : values[k]).join("") + comfort;
  // O records the common choice. Q flips just the instruments, so older
  // matching choices retain their original code and seed.
  const songs = Number(!!values.rando_songs);
  const suffix = extensionKeys.map((key,i) => key === "rando_ocarinas" ? songs : key === "rando_letter"
    ? Number(values[key] !== 2) : key === "rando_shops" ? (Number(values[key] ?? 1) + 3) % 4 : values[key] ?? extensionDefaults[i]).join("") + Number(!!values.rando_ocarinas !== !!songs) +
    Number(values.rando_gerudo_guards ?? 1) + Number(values.rando_frog_checks === 1) + bridgeChoice(values) + (fairyPriceChoice(values) + 1) +
    Number(values.rando_dungeon_rewards === 1) + triforceDigits(values) + potChoice(values) + adultDoorsDigit(values) + startingAgeChoice(values) +
    "00" + EXCLUDE_ROWS.map((_, i) => excludeMask(values) >> i & 1).join("");
  let n = suffix.length;
  while (n && suffix[n-1] === extensionDefaults[n-1]) n--;
  const code = n > 27 ? "Z" + LONG_EXTENSIONS[n-28] + full + suffix.slice(0,n) : n ? extensions[n-1] + full + suffix.slice(0,n) :
    comfort !== "111111111" ? "8" + full : schema + full.slice(0, schema === "7" ? 12 : 10);
  if (!validOptions(code)) throw new Error("Unsupported seed settings. Close the game, use Restore defaults in the launcher and start again.");
  return code;
}
export function savedSettings(placement: number | undefined, noLogic: boolean, raw?: string) {
  const values = cutSettings(placement, noLogic);
  if (raw !== undefined) {
    if (!validOptions(raw)) throw new Error("This seed uses unsupported settings.");
    const code = normOptions(raw).norm;
    SEED_KEYS.forEach((key, i) => { if (i + 1 < code.length) values[key] = Number(code[i + 1]); });
    if (values.rando_keyrings === 2) values.rando_keys = values.rando_keyrings = 0;
    extensionKeys.forEach((key,i) => {
      const digit = code[22+i];
      if (digit !== undefined) values[key] = key === "rando_letter" ? (digit === "0" ? 2 : 1) : key === "rando_shops" ? (Number(digit) + 1) % 4 : Number(digit);
    });
    if (!values.rando_ocarinas) values.rando_songs = 0;
    if (code[39] === "1") values.rando_ocarinas = Number(!values.rando_ocarinas);
    if (code[40] === "0") values.rando_gerudo_guards = 0;
    if (code[43] !== undefined) values.rando_fairy_prices = Number(code[43]);
    if (code[41] === "1") values.rando_frog_checks = 1;
    if (code[42] !== undefined) setBridge(values, Number(code[42]));
    if (code[44] === "1" && !noLogic) values.rando_dungeon_rewards = 1;   // (No Logic: stays off, chosenSettings)
    if (code[47] === "1") values.rando_pots = 1;
    if (code[48] === "1") values.rando_adult_doors = ADULT_DOORS_ON;
    if (code[49] === "1" || code[49] === "2") values.rando_starting_age = Number(code[49]);   // (Starting age, ZA)
    const excluded = EXCLUDE_ROWS.reduce((mask, _, i) => mask | (code[52 + i] === "1" ? 1 << i : 0), 0);   // (ZD to ZN)
    if (excluded) values.rando_exclude = excluded;
    if (code.length > 45) values.rando_triforce_hunt = Number(code[45]);
    if (code.length > 46) values.rando_triforce_need = Number(code[46]);
    if (!values.rando_quests) values.rando_frogs = values.rando_magic = 0;
    if (code.length >= 22) COMFORT_KEYS.forEach((key, i) => { values[key] = Number(code[13 + i]); });
    if ((code[0] === "6" || (code.length >= 13 && noLogic)) && values.rando_entrances === 3) values.rando_entrances_mix = 0;
  }
  return pinned(values);
}
/** The Default preset's options code. mod.toml's row defaults give the same settings (tools/preset_check.mjs). */
export const DEFAULT_CODE = "R0000000000001101110000000001100301120000";
/**
 * Each named preset's options code: the values choosing it fills in (presetRows). Every named preset keeps the original
 * Gerudo guards (owner 2026-12-19, "closest to vanilla"): the R codes are the older 5, 6 and O codes with that one digit
 * off. A preset is a suggestion, not a requirement (owner 2026-12-20): the seed reads the rows, never these.
 */
export const PRESET_CODES: Readonly<Record<1 | 2 | 3 | 4, string>> = {
  1: "R2100000010211111111111311111111011121000",
  2: "R1000000011211111111111311111111011121000",
  3: "R1001114111211111111111311111111011121000",
  4: DEFAULT_CODE,
};
const namedPreset = (p: unknown): p is 1 | 2 | 3 | 4 => p === 1 || p === 2 || p === 3 || p === 4;
/** The settings a named preset's rows make: its code, with the No Logic row as it is (Beginner, Standard and Everything
 *  leave that row alone) or off (Default fills it in off). The seed of a preset whose rows were not changed. */
export function presetSettings(preset: 1 | 2 | 3 | 4, noLogic: boolean) {
  return savedSettings(NEW_PLACEMENT, preset === 4 ? false : noLogic, PRESET_CODES[preset]);
}
/** The rows (mod.toml ids) choosing a named preset fills in: every seed row; No Logic only for Default (off). */
export function presetRows(preset: 1 | 2 | 3 | 4): Record<string, boolean | number> {
  const rows = rowsFromSettings(presetSettings(preset, false));
  if (preset !== 4) delete rows.noLogic;
  return rows;
}
/** Every row a preset can fill in (Default's: the most), in mod.toml's ids. */
export function presetRowIds(): string[] {
  return Object.keys(presetRows(4));
}
export function chosenSettings(read: (id: string) => unknown, noLogic: boolean, instruments?: boolean) {
  // The rows are the seed's settings whatever the Preset row says: a named preset only fills them in when chosen
  // (owner 2026-12-20, main.ts fillPreset). Restoring an old seed reads its own code, never the rows.
  const values = nextSeedDefaults(noLogic);
  SEED_CONTROLS.forEach((id, i) => {
    const value = read(id);
    if (numericOption(id)
      ? typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > (id === "dungeonEntrances" ? 4 : 2)
      : typeof value !== "boolean")
      throw new Error("Unsupported seed setting " + id);
    values[SEED_KEYS[i]] = Number(value);
  });
  if (values.rando_keyrings === 2) values.rando_keys = values.rando_keyrings = 0;
  for (const [id, key, max] of [["bossKeys", "rando_boss_keys", 1], ["mapsCompasses", "rando_maps", 2]] as const) {
    const value = read(id);
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > max)
      throw new Error("Unsupported seed setting " + id);
    values[key] = value;
  }
  const shuffleSwordShield = read("shuffleSwordShield");
  if (shuffleSwordShield !== undefined && typeof shuffleSwordShield !== "boolean") throw new Error("Unsupported shuffleSwordShield setting");
  values.rando_sword_shield = Number(shuffleSwordShield ?? true);
  const openDeku = read("openDeku");
  if (openDeku !== undefined && typeof openDeku !== "boolean") throw new Error("Unsupported openDeku setting");
  values.rando_open_deku = Number(openDeku ?? true);
  const requireLetter = read("requireLetter");
  if (requireLetter !== undefined && typeof requireLetter !== "boolean") throw new Error("Unsupported requireLetter setting");
  values.rando_letter = requireLetter === false ? 2 : 1;
  const castleGuards = read("castleGuards");
  if (castleGuards !== undefined && typeof castleGuards !== "boolean") throw new Error("Unsupported castleGuards setting");
  values.rando_castle_guards = Number(castleGuards ?? true);
  const gerudoGuards = read("gerudoGuards");
  if (gerudoGuards !== undefined && typeof gerudoGuards !== "boolean") throw new Error("Unsupported gerudoGuards setting");
  values.rando_gerudo_guards = Number(gerudoGuards === true);   // (off by default: the original game, owner 2026-12-19)
  const price = read("shopPrices") ?? 0;
  if (typeof price !== "number" || !Number.isInteger(price) || price < 0 || price > 3)
    throw new Error("Unsupported shop prices");
  values.rando_shops = (price + 1) % 4;
  const everyShelf = read("everyShelf");
  if (everyShelf !== undefined && typeof everyShelf !== "boolean") throw new Error("Unsupported shelf setting");
  values.rando_shop_shelves = Number(everyShelf ?? true);
  const shuffleLightArrows = read("shuffleLightArrows");
  if (shuffleLightArrows !== undefined && typeof shuffleLightArrows !== "boolean") throw new Error("Unsupported shuffleLightArrows setting");
  values.rando_light_arrows = Number(shuffleLightArrows ?? true);
  const swords = read("eitherAgeSwords");
  if (swords !== undefined && typeof swords !== "boolean") throw new Error("Unsupported sword age setting");
  values.rando_ageless = Number(swords ?? true);
  const songs = read("shuffleSongs");
  if (songs !== undefined && typeof songs !== "boolean") throw new Error("Unsupported song setting");
  if (songs === false) {
    if (values.rando_open_door === 2) throw new Error("Choose Closed or Open for the Door of Time when songs are not shuffled.");
    values.rando_songs = values.rando_ocarinas = 0;
  }
  // Older callers without an instrument preference keep the songs choice.
  const ocarinas = instruments ?? read("shuffleOcarinas");
  if (ocarinas !== undefined && typeof ocarinas !== "boolean") throw new Error("Unsupported ocarina setting");
  if (ocarinas !== undefined) values.rando_ocarinas = Number(ocarinas);
  const magic = read("shuffleMagic");
  if (magic !== undefined && typeof magic !== "boolean") throw new Error("Unsupported Magic setting");
  values.rando_magic = Number(magic === true);
  const quests = read("shuffleQuests");
  if (quests !== undefined && typeof quests !== "boolean") throw new Error("Unsupported Quest Rewards setting");
  values.rando_quests = Number(quests ?? true);
  if (!values.rando_quests) values.rando_light_arrows = values.rando_frogs = values.rando_magic = 0;
  // (stage D, owner-approved 2026-12-20) The game's own prices by default and in every named preset.
  const fairy = read("fairyPrices");
  if (fairy !== undefined && (typeof fairy !== "number" || !Number.isInteger(fairy) || fairy < 0 || fairy >= FAIRY_PRICE_CHOICES.length))
    throw new Error("Unsupported Great Fairy prices setting");
  if (fairy) values.rando_fairy_prices = fairy + 1;
  // (stage D, wording approved 2026-12-20) Off by default and in every named preset; with Quest Rewards off it stays off.
  const frogChecks = read("frogChecks");
  if (frogChecks !== undefined && typeof frogChecks !== "boolean") throw new Error("Unsupported frogs setting");
  if (frogChecks === true && values.rando_quests) values.rando_frog_checks = 1;
  // (stage D, wording approved 2026-12-20) The game's own by default and in every named preset.
  const bridge = read("ganonBridge");
  if (bridge !== undefined && (typeof bridge !== "number" || !Number.isInteger(bridge) || bridge < 0 || bridge >= BRIDGE_CHOICES.length))
    throw new Error("Unsupported Ganon's bridge setting");
  if (bridge) setBridge(values, bridge);
  // (stage D, wording approved 2026-12-20) Off by default and in every named preset; independent of Quest Rewards (the
  // endings are a group of their own in the seed maker). With No Logic it stays off: No Logic's fill keeps no group, so
  // any item could land at an ending and a stone or medallion in any chest, none of which the endings' renames serve.
  const shuffleRewards = read("shuffleRewards");
  if (shuffleRewards !== undefined && typeof shuffleRewards !== "boolean") throw new Error("Unsupported dungeon rewards setting");
  if (shuffleRewards === true && !noLogic) values.rando_dungeon_rewards = 1;
  // Off by default and in every named preset.
  const pots = read("potShuffle");
  if (pots !== undefined && (typeof pots !== "number" || !Number.isInteger(pots) || pots < 0 || pots >= POT_CHOICES.length))
    throw new Error("Unsupported Pot shuffle setting");
  if (pots) values.rando_pots = pots;
  // Off by default and in every named preset: the Deku Tree and the Well stay
  // child dungeons in the logic. On: adult Link may be expected through their doors (ADULT_DOORS_ON).
  const adultDoors = read("adultDoors");
  if (adultDoors !== undefined && typeof adultDoors !== "boolean") throw new Error("Unsupported adult doors setting");
  if (adultDoors === true) values.rando_adult_doors = ADULT_DOORS_ON;
  // (Starting age) Child by default and in every named preset: then the key is in no seed's
  // settings, so a child start's settings, stamp, Seed ID and seed are as before. Adult and Random are kept as chosen;
  // whether Link starts an adult is startsAdult's (the settings that allow it).
  const age = read("startingAge");
  if (age !== undefined && (typeof age !== "number" || !Number.isInteger(age) || age < 0 || age >= STARTING_AGE_CHOICES.length))
    throw new Error("Unsupported starting age setting");
  if (age) values.rando_starting_age = age;
  // (first update) Excluded checks: off by default and in every named preset: with none on, no key.
  // A switch whose checks take no part in the seed is left out, as frogChecks is without Quest Rewards: every gift of
  // the eleven rows is a quest reward, which keeps the game's own item with Quest Rewards off, and the frogs' two take
  // part only with their own row (the seed maker leaves such an id out, pipeline/src/exclude.ts). So the settings, the
  // Seed ID, the Check words and the Seed tab's line name only what is really kept to rupees and ammo
  // (tools/exclude_rows_check.mjs holds this rule to the seed maker: no id asked for is ever left out by it).
  let excluded = 0;
  EXCLUDE_ROWS.forEach((row, i) => {
    const on = read(row.id);
    if (on !== undefined && typeof on !== "boolean") throw new Error("Unsupported Excluded checks setting " + row.id);
    if (on === true && excludeTakesPart(row.id, values)) excluded |= 1 << i;
  });
  if (excluded) values.rando_exclude = excluded;
  // Off by default and in every named preset
  const hunt = read("triforceHunt"), need = read("triforceNeed");
  for (const [id, v, max] of [["triforceHunt", hunt, COUNTS.length - 1], ["triforceNeed", need, NEED_MAX]] as const)
    if (v !== undefined && (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > max)) throw new Error("Unsupported seed setting " + id);
  values.rando_triforce_hunt = Number(hunt ?? 0);
  values.rando_triforce_need = needSaved(values.rando_triforce_hunt, Number(need ?? 0));
  const soil = read("soilWithoutBugs");
  if (soil !== undefined && typeof soil !== "boolean") throw new Error("Unsupported soil setting");
  values.rando_soil_bottle = Number(soil ?? true);
  const daytime = read("skulltulasByDay");
  if (daytime !== undefined && typeof daytime !== "boolean") throw new Error("Unsupported daytime setting");
  values.rando_skulltulas_day = Number(daytime ?? true);
  const gold = read("goldSkulltulas") ?? 3;
  if (typeof gold !== "number" || !Number.isInteger(gold) || gold < 0 || gold >= GOLD_MODES.length)
    throw new Error("Unsupported Gold Skulltula setting");
  values.rando_skulltulas = gold;
  const hearts = read("shuffleHearts");
  if (hearts !== undefined && typeof hearts !== "boolean") throw new Error("Unsupported Piece of Heart setting");
  values.rando_heart_pieces = Number(hearts ?? true);
  COMFORT_CONTROLS.forEach((id, i) => {
    const value = read(id);
    if (value === undefined) return; // pre-schema-8 manifest
    if (typeof value !== "boolean") throw new Error("Unsupported seed setting " + id);
    values[COMFORT_KEYS[i]] = Number(value);
  });
  if (noLogic && values.rando_entrances === 3) values.rando_entrances_mix = 0;
  return pinned(values);
}

/** The preset row's choices, as mod.toml names them. */
export const PRESET_NAMES = ["Custom", "Beginner", "Standard", "Everything", "Default"] as const;
/**
 * The preset as the seed's rows show it (owner 2026-12-20): "Custom"; a named preset's name when the rows make its
 * settings (presetSettings); "<name> (changed)" when the rows were changed since it filled them in, so the seed is not
 * the preset's. `read` is as chosenSettings'. Wording approved 2026-12-20.
 */
export function presetLabel(read: (id: string) => unknown, noLogic: boolean): string {
  const preset = read("preset");
  if (!namedPreset(preset)) return PRESET_NAMES[0];
  let rows: string | null = null;   // (null: the rows are a pair the seed maker refuses, so changed)
  try { rows = settingsStamp(chosenSettings(read, noLogic)); } catch { /* changed */ }
  return rows === settingsStamp(presetSettings(preset, noLogic)) ? PRESET_NAMES[preset] : PRESET_NAMES[preset] + PRESET_CHANGED;
}
/** What a changed preset's name is followed by (wording approved 2026-12-20). */
export const PRESET_CHANGED = " (changed)";
/** The rows the Preset row filled in at the last start or change, kept with the profile (main.ts). */
export type PresetSnapshot = { p: number; rows: Record<string, unknown> };
/**
 * A preset chosen while the game was closed (the launcher), filled in at the next start: the rows to set. With no
 * snapshot (the first start of this version, or none kept) every row takes the preset's value, so a player's named
 * preset makes the seed it made before. Otherwise a row the player changed since the snapshot (in the launcher, with
 * the preset) keeps its value, and is listed in `kept`; every other row takes the preset's value. Null when the Preset
 * row has not changed since the snapshot, or is Custom.
 */
export function presetFill(read: (id: string) => unknown, snapshot: PresetSnapshot | null): { set: Record<string, boolean | number>; kept: string[] } | null {
  const preset = read("preset");
  if (!namedPreset(preset) || (snapshot && snapshot.p === preset)) return null;
  const set: Record<string, boolean | number> = {}, kept: string[] = [];
  for (const [id, value] of Object.entries(presetRows(preset))) {
    if (snapshot && id in snapshot.rows && read(id) !== snapshot.rows[id]) { if (read(id) !== value) kept.push(id); continue; }
    set[id] = value;
  }
  return { set, kept };
}
/** The Longshot feature by which the launcher, the Mods tab and the Insert menu fill a preset's rows in themselves
 *  (mod.toml's presetValues, Longshot #4407). */
export const PRESET_VALUES_FEATURE = "settings.get.presetValues";
/**
 * The start's fill-in of a preset chosen in the launcher (presetFill), or null when Longshot fills a preset's rows in
 * itself (PRESET_VALUES_FEATURE): it did so when the preset was chosen, so a row the player changed after, even back to
 * its old value, is the player's. A Longshot without it (4.2) fills nothing in, and the start does, as before.
 */
export function startFill<F extends string>(has: (feature: F) => boolean, read: (id: string) => unknown, snapshot: PresetSnapshot | null) {
  // (4.2's types name no such feature: any text at run time, and false where there is none)
  return has(PRESET_VALUES_FEATURE as F) ? null : presetFill(read, snapshot);
}
/**
 * Restore defaults' writes, in order: Preset (Default) first, then Default's rows. Longshot with presetValues keeps the
 * rows as they are when Custom is left as Custom's, so the player's own Custom rows are kept, not Default's.
 */
export function defaultsWrites(): [string, boolean | number][] {
  return [["preset", 4], ...Object.entries(presetRows(4))];
}
/**
 * A pasted Seed ID's writes, in order: its rows, Restore defaults off, then Preset (Custom) last. A mod setting Custom
 * makes the rows as they are then Custom's (Longshot with presetValues), so Custom keeps the pasted rows.
 */
export function pasteWrites(rows: Readonly<Record<string, unknown>>): [string, unknown][] {
  return [...Object.entries(rows), ["resetSeedOptions", false], ["preset", 0]];
}
/**
 * The snapshot the start compares with: the one the profile kept; else, in a new profile,
 * mod.toml's defaults (Default's rows, Custom), so a row changed in the launcher before the first start keeps its value;
 * else null, for a profile that played an older version (`played`: it kept a world), where a named preset fills in
 * whole and so makes the seed it made before.
 */
export function startSnapshot(kept: PresetSnapshot | null, played: boolean): PresetSnapshot | null {
  return kept ?? (played ? null : { p: 0, rows: presetRows(4) });
}
/** The Preset row's notices (wording approved 2026-12-20). */
export const PRESET_NOTICES = {
  filled: (name: string) => `Preset ${name}: its settings are filled in. You can still change any of them.`,
  atStart: (name: string, kept: number) => `Preset ${name} filled in its settings at this start.` +
    (kept ? ` ${kept === 1 ? "One setting" : kept + " settings"} you changed in the launcher kept your choice.` : ""),
} as const;

export function seedSummary(seed: number, stamp: string, values: ReturnType<typeof cutSettings>, placement = NEW_PLACEMENT, preset?: string): string[] {
  const closed = !values.rando_open_forest && !values.rando_no_logic;
  const adultDoorsOn = values.rando_adult_doors === ADULT_DOORS_ON;
  const fixedList = (names: string[]) => {
    const n = names.filter(Boolean);
    return n.length ? " (" + n.join(" and ") + " fixed)" : "";
  };
  const wellFixed = !values.rando_no_logic && !values.rando_songs && Number(values.rando_open_door) !== 1;
  const on = (key: string) => values[key] ? "On" : "Off";
  return [
    "Active seed " + seed + "   ·   " + stamp,
    seedWordsLine(seed, stamp),
    // (the Preset row when the seed was made, presetLabel: "Standard", "Standard (changed)", "Custom"; seeds made before
    //  the plan kept it have no line. Wording approved 2026-12-20)
    ...(preset ? ["Preset — " + preset] : []),
    "No Logic — " + on("rando_no_logic"),
    ...(huntOf(values) ? [`Triforce Hunt — ${huntOf(values)!.need} of ${huntOf(values)!.total} pieces`] : []),
    ...liveLines(values).slice(0, 3),
    "Gossip Stone hints — " + on("rando_hints"),
    ...(excludeMask(values) ? ["Excluded checks — " + EXCLUDE_ROWS.filter((_, i) => excludeMask(values) >> i & 1).map((r) => r.name).join(", ")] : []),
    "Small keys — " + (!values.rando_keys ? "Original chests" : values.rando_keyrings ? "Key rings" : "Individual keys"),
    "Boss Keys — " + (values.rando_boss_keys ? "Anywhere" : "Original chest"),
    "Maps and compasses — " + ["Original chests", "Anywhere", "Given at start"][Number(values.rando_maps)],
    "Shuffle Master Sword — " + on("rando_master_sword"),
    "Magic — " + (values.rando_magic ? "Shuffled" : "Off"),
    "Songs — " + (values.rando_songs ? "Anywhere" : "Not shuffled"),
    "Ocarinas — " + (values.rando_ocarinas ? "Shuffled" : "Not shuffled"),
    "Door of Time — " + ["Closed", "Open", "Song of Time"][Number(values.rando_open_door)],
    "Open Forest — " + on("rando_open_forest"),
    ...(startingAgeLine(seed, values) !== null ? [startingAgeLine(seed, values)!] : []),
    "Scrubs — " + ["Off", "Normal", "Cheap"][Number(values.rando_scrubs)],
    "Dungeon entrances — " + ["Original", "Adult only", "Child only", values.rando_no_logic && values.rando_entrances_mix ? "Both (mixed)" : "Both (separate)", "Mixed"][Number(values.rando_entrances)]
      + (values.rando_entrances === 4 && !values.rando_no_logic && values.rando_open_door !== 0 ? (closed ? " (Deku Tree fixed, cross via Dodongo's Cavern)" : " (cross via Dodongo's Cavern)") : "")
      // (bug 295, wording approved by the owner 2026-12-20) songs not shuffled with the Door of Time Closed: the well's Song of
      // Storms is adult Link's, after the stones, so no stone's dungeon goes behind its door (streams/entrances.ts)
      + (wellFixed && values.rando_entrances === 4 ? (closed ? " (no child door moves while songs are not shuffled and the Door of Time is Closed)" : " (Bottom of the Well fixed)") : "")
      + (!values.rando_no_logic && (Number(values.rando_entrances) & 2)
        // (adult doors On, DRAFT wording: Dodongo's Cavern moves among the child doors; the Spirit Temple too once the
        //  Door of Time's rules open it, streams/entrances.ts entranceChildPool)
        // (wellFixed: with the forest closed nothing moves with adult doors On either: neither stone's dungeon left may go
        //  behind the Well's door, nor the cavern behind Jabu-Jabu's)
        ? (wellFixed && closed ? " (no child door moves while songs are not shuffled and the Door of Time is Closed)"
          : wellFixed ? fixedList([adultDoorsOn ? "Bottom of the Well" : "Dodongo's Cavern, Bottom of the Well", "Spirit Temple"])
          : adultDoorsOn ? fixedList([closed ? "Deku Tree" : "", Number(values.rando_open_door) === 0 ? "Spirit Temple" : ""])
          : closed ? " (Deku Tree, Dodongo's Cavern and Spirit Temple fixed)" : " (Dodongo's Cavern and Spirit Temple fixed)") : ""),
    ...(adultDoorsOn ? ["Adult Deku and Well — On"] : []),   // (the row's label)
    "Boss shuffle — " + on("rando_boss_shuffle") + (closed && values.rando_boss_shuffle ? " (child bosses fixed)" : ""),
    "Chest sizes match rewards — " + on("rando_chest_size"),
    "Sword and shield — " + on("rando_sword_shield"),
    "Open Deku Tree — " + on("rando_open_deku"),
    "Letter for Kakariko — " + (values.rando_letter === 2 ? "Off" : "On"),
    "Castle guards let Link pass — " + on("rando_castle_guards"),
    "Gerudo guards let Link pass — " + on("rando_gerudo_guards"),
    "Shop prices \u2014 " + ["Off","Low","Any","Affordable"][Number(values.rando_shops)],
    "Shuffle every shop shelf \u2014 " + on("rando_shop_shelves"),
    ...(fairyPriceChoice(values) ? ["Great Fairy prices — " + FAIRY_PRICE_CHOICES[fairyPriceChoice(values)]] : []),
    "Quest Rewards — " + on("rando_quests"),
    "Either age's swords — " + on("rando_ageless"),
    "Shuffle Light Arrows — " + on("rando_light_arrows"),
    ...(values.rando_frog_checks ? ["Frogs' Pieces of Heart — Shuffled"] : []),
    ...(bridgeChoice(values) ? ["Castle bridge — " + BRIDGE_CHOICES[bridgeChoice(values)]] : []),
    ...(values.rando_dungeon_rewards === 1 ? ["Dungeon rewards — Shuffled"] : []),
    ...(potChoice(values) ? ["Pot shuffle — " + POT_CHOICES[potChoice(values)]] : []),
    "Soil without bugs — " + on("rando_soil_bottle"),
    "Skulltulas in daytime — " + on("rando_skulltulas_day"),
    "Gold Skulltulas — " + GOLD_MODES[Number(values.rando_skulltulas)],
    "Shuffle hearts — " + on("rando_heart_pieces"),
    ...COMFORT_KEYS.map((k, i) => COMFORT_LABELS[i] + " — " + on(k)),
    "Seed ID — " + seedIdOf(seed, values, placement),
  ];
}

/** The Seed ID as the tracker's Seed tab prints it (seedSummary's last line, after "Seed ID — "). */
export function seedIdOf(seed: number, values: Readonly<Record<string, number | string>>, placement = NEW_PLACEMENT): string {
  return "WW" + placement + "-" + seed + "-" + Number(values.rando_no_logic) + encodeOptions(values);
}

/** The menu rows (mod.toml's ids) a seed's settings read back from: the reverse of chosenSettings with preset Custom.
 *  PINNED's rows are not in mod.toml, so they are left out (PINNED overrules them anyway). */
export function rowsFromSettings(s: Readonly<Record<string, number | string>>): Record<string, boolean | number> {
  const rows: Record<string, boolean | number> = { noLogic: !!s.rando_no_logic };
  SEED_CONTROLS.forEach((id, i) => {
    const value = id === "dungeonKeys" && !s.rando_keys ? 2 : Number(s[SEED_KEYS[i]]);
    rows[id] = numericOption(id) ? value : !!value;
  });
  rows.bossKeys = Number(s.rando_boss_keys);
  rows.mapsCompasses = Number(s.rando_maps);
  rows.shuffleSwordShield = !!s.rando_sword_shield;
  rows.openDeku = !!s.rando_open_deku;
  rows.requireLetter = s.rando_letter !== 2;
  rows.castleGuards = !!s.rando_castle_guards;
  rows.gerudoGuards = !!s.rando_gerudo_guards;
  rows.shopPrices = (Number(s.rando_shops) + 3) % 4;
  rows.everyShelf = !!s.rando_shop_shelves;
  rows.shuffleLightArrows = !!s.rando_light_arrows;
  rows.eitherAgeSwords = !!s.rando_ageless;
  rows.shuffleSongs = !!s.rando_songs;
  rows.shuffleOcarinas = !!s.rando_ocarinas;
  rows.shuffleMagic = !!s.rando_magic;
  rows.shuffleQuests = !!s.rando_quests;
  rows.fairyPrices = fairyPriceChoice(s);
  rows.frogChecks = s.rando_frog_checks === 1;          // (stage D rows: S, T and V)
  rows.ganonBridge = bridgeChoice(s);
  rows.shuffleRewards = s.rando_dungeon_rewards === 1;
  rows.triforceHunt = Number(s.rando_triforce_hunt ?? 0);
  rows.triforceNeed = Number(s.rando_triforce_need ?? 0);
  rows.potShuffle = potChoice(s);
  rows.adultDoors = s.rando_adult_doors === ADULT_DOORS_ON;
  rows.startingAge = startingAgeChoice(s);
  EXCLUDE_ROWS.forEach((row, i) => { rows[row.id] = !!(excludeMask(s) >> i & 1); });
  rows.soilWithoutBugs = !!s.rando_soil_bottle;
  rows.skulltulasByDay = !!s.rando_skulltulas_day;
  rows.goldSkulltulas = Number(s.rando_skulltulas);
  rows.shuffleHearts = !!s.rando_heart_pieces;
  COMFORT_CONTROLS.forEach((id, i) => { rows[id] = !!s[COMFORT_KEYS[i]]; });
  return rows;
}

/** The pasted Seed ID's notices (wording approved 2026-12-20 and 2026-12-21: the seed is made at
 *  once now, on the title too). */
export const PASTE_NOTICES = {
  loaded: "Seed ID loaded. Your settings and seed number now match it. The mod makes the seed now: restart once when it is ready, then start a new game. " +
    "Compare the Check words with your friend's.",
  before: (old: string) => " Your settings before: " + old,
  placement: (n: number) => `This Seed ID was made by another version of Willow Woods (placement ${n}; yours is ${NEW_PLACEMENT}). ` +
    "Ask your friend which version they play. Nothing was changed.",
  unknown: "This Seed ID has a setting this version does not know. It may come from a newer version, or a character may be wrong. " +
    "Nothing was changed.",
  notId: "That is not a Seed ID. Copy the part that starts with WW from the tracker's Seed tab. Nothing was changed.",
  oldWillowWoods: "This is a seed ID from the older Willow Woods (Hookshot). This version cannot use it. Nothing was changed.",
} as const;

/** The largest seed number the Seed row takes (mod.toml's max). */
export const SEED_MAX = 2147483647;

export type PastedSeedId =
  | { ok: true; seed: number; rows: Record<string, boolean | number>; settings: Record<string, number | string> }
  | { ok: false; why: "placement" | "unknown" | "notId" | "oldWillowWoods"; notice: string };

/**
 * A pasted Seed ID (the "Paste a Seed ID" row) read: the seed number and every menu row that make the same seed, or why
 * not. Spaces and case are ignored, and only "Seed ID — " or "Seed ID - " may precede WW. The rows are
 * checked to give exactly the ID's settings back through chosenSettings (Custom) before they are offered, so a refusal
 * changes nothing and an accepted ID makes the very seed it names.
 */
export function readPastedSeedId(text: string): PastedSeedId {
  const refuse = (why: "unknown" | "notId" | "oldWillowWoods"): PastedSeedId => ({ ok: false, why, notice: PASTE_NOTICES[why] });
  const plain = String(text).replace(/\s+/g, "").toUpperCase();
  const m = /^(?:SEEDID[-\u2014])?WW(\d{1,4})-(\d{1,10})-([01])([0-9A-Z]+)$/.exec(plain);
  if (!m) {
    // (Willow Woods' own IDs: Crockford base32, 15 to 35 characters in groups of five joined by "-")
    if (/^\s*[0-9A-Za-z]{5}(?:[\s-]+[0-9A-Za-z]{5}){2,6}\s*$/.test(String(text))) return refuse("oldWillowWoods");
    return refuse("notId");
  }
  const placement = Number(m[1]), seed = Number(m[2]), noLogic = m[3] === "1", code = m[4];
  if (placement !== NEW_PLACEMENT) return { ok: false, why: "placement", notice: PASTE_NOTICES.placement(placement) };
  // (seed number 0 is the row's Random, never a seed's: no Seed ID of this version carries it)
  if (!Number.isSafeInteger(seed) || seed < 1 || seed > SEED_MAX || !validOptions(code)) return refuse("unknown");
  // savedSettings clears shuffled dungeon rewards for No Logic. Reject that
  // combination before both sides of the round trip lose the requested value.
  if (noLogic && normOptions(code).norm[44] === "1") return refuse("unknown");
  let settings: Record<string, number | string>, rows: Record<string, boolean | number>, back: Record<string, number | string>;
  try {
    settings = savedSettings(placement, noLogic, code);
    rows = rowsFromSettings(settings);
    back = chosenSettings(id => id === "preset" ? 0 : rows[id], rows.noLogic === true);
  } catch { return refuse("unknown"); }
  // (a code these rows cannot make, an older schema's odd one: refused rather than made into another seed)
  if (settingsStamp(back, placement) !== settingsStamp(settings, placement)) return refuse("unknown");
  return { ok: true, seed, rows, settings };
}
