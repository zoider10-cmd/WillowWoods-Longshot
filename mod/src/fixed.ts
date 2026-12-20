// Initial settings from the owner's seed builder on 2026-12-11.
// CUT_OFF lists unsupported options and why they are disabled.
// Shared by the entry, the worker and the tests.

/** The mod's id (mod.toml's): Longshot names its content flags by it (src/race.ts modWord), and tools/make_fixes.py
 *  writes the flag's name into the tomb's logic files from mod.toml. */
export const MOD_ID = "local/willow-woods-way2";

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
  rando_fairy_prices: 2, rando_archery_wins: 1, rando_fast_push: 1, rando_soil_bottle: 1, rando_gerudo_guards: 0,
  rando_house_hints: 1, rando_maps: 2, rando_boss_keys: 1, rando_fast_crawl: 1, rando_pots: 1, rando_keyrings: 1,
  rando_entrances: 3, rando_entrances_mix: 1, rando_boss_shuffle: 1, rando_jabu_adult: 0, rando_no_logic: 0,
  rando_gerudo_card: 1, rando_low_health: 0, rando_triforce_hunt: 5, rando_triforce_need: 0, rando_adult_doors: 0,
  rando_start_items: "", rando_on: 1,
};

/**
 * What the first cut switches off from the owner's choices, because the mod cannot yet make the files they need
 * (way2-game-files-plan.md, "Minimum playable cut"). An item the seed put in a place the mod cannot change would be
 * lost, so these must be off for a seed that can be finished. The owner's yes (2026-12-11) was to "fixed settings, the
 * owner's current choices": these departures are for them to confirm.
 */
// (dungeon keys Anywhere, Boss Keys Anywhere and key rings: no longer cut, the owner's yes 2026-12-12; each spot's item by
//  Longshot's name, src/keys.ts and src/keyplay.ts, Longshot #3862 for the chests)
export const CUT_OFF: Readonly<Record<string, [number, string]>> = {
  rando_pots: [0, "pots' look actors (stage B)"],
  rando_dungeon_rewards: [0, "the sages' gifts are untried by rewards; kept out of the first cut"],
  // (the Master Sword shuffled: no longer cut, the owner's ask 2026-12-12: the pedestal's item granted at the first trip
  //  through time, src/pedestal.ts; the era_sword fix made with it, tools/make_fixes.py)
  // (Dungeon entrances, mixed, and Boss shuffle: no longer cut, the owner's ask 2026-12-12: doors.ts, bossdoors.ts, warp.ts)
  // (Chest size matches contents: no longer cut, the owner's ask 2026-12-12: each chest's actor by its item, src/chestsize.ts)
  rando_triforce_hunt: [0, "the Triforce pieces are pick-ups of ours and the win is the game's side (stage E)"],
  rando_fairy_prices: [1, "the Great Fairies' prices are flow params (later): the game's own"],
};

/**
 * The gifts this cut keeps out of the shuffle (makeSeed's giftsOut, not Python's: with them the seed differs from
 * Python's for the same options, and its stamp says " gifts out ..."). A gift's rule is keyed by the old item and the map
 * (rules.rewards cannot tell two gifts of one item in one map apart), so of each such pair the second's seed item would
 * never be given; the frogs both, as the plan said. Each keeps the game's own item.
 */
export const GIFTS_OUT: Readonly<Record<string, string>> = {
  frogs: "the frogs' two prizes are both a Piece of Heart in Zora's River (the plan: no frogs)",
  frogs_game: "the frogs' two prizes are both a Piece of Heart in Zora's River (the plan: no frogs)",
  roof_man: "a Piece of Heart in Kakariko, as the Skulltula house's 50 tokens",
  dog_lady: "a Piece of Heart in the Market, as Bombchu Bowling's",
  lab_dive: "a Piece of Heart in Hyrule Field's folder, as the child's fishing",
  skull_kid_game: "a Piece of Heart in the Lost Woods, as the Skull Kid's song",
  // (stage G's cold check: a Great Fairy's fountain asks for its spell by name, IsGet.Item_DinFire etc., and no flow op of
  //  Longshot main can route that question to the seed's item: with the reward rule alone the fountain may give again on
  //  each visit, and with the spell found elsewhere first it reads "already given" and never gives its own item)
  fairy_din: "Din's fountain asks for Din's Fire by name: it may give again each visit, or never if the spell is found first",
  fairy_farore: "Farore's fountain asks for Farore's Wind by name: it may give again each visit, or never if the spell is found first",
  fairy_nayru: "Nayru's fountain asks for Nayru's Love by name: it may give again each visit, or never if the spell is found first",
};

const spellFountains = ["fairy_din", "fairy_farore", "fairy_nayru"];
export function excludedGifts(settings: Readonly<Record<string, number | string>>) {
  return Object.keys(GIFTS_OUT).filter(key => !settings.rando_magic || !spellFountains.includes(key));
}

/** The cut's settings: the owner's, then CUT_OFF. */
export function cutSettings(placement = NEW_PLACEMENT, noLogic = false): Record<string, number | string> {
  const out: Record<string, number | string> = { ...OWNER };
  for (const [k, [v]] of Object.entries(CUT_OFF)) out[k] = v;
  out.rando_magic = 0; // Legacy codes and all named presets keep the original meter.
  out.rando_scrubs = 0; // The saved-plan baseline predates the Scrubs control.
  if (noLogic) out.rando_no_logic = 1;
  return out;
}

import { NEW_PLACEMENT } from "./placement.ts";
export { NEW_PLACEMENT };
export const BUILD_VERSION = "0.1.0";

/** A short stamp of settings (FNV-1a 32 of their sorted lines): a stored seed made with other settings is made again. */
export function settingsStamp(s: Readonly<Record<string, number | string>>, placement = NEW_PLACEMENT): string {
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
    rando_keyrings: 0, rando_entrances: 0, rando_boss_shuffle: 0 };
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
const COMFORT_LABELS = ["Skip the opening","Faster block pushing","Faster crawling","Faster Skull Kid game","Any fish wins","Archery games won","Skulltula House hints","Start with 200 rupees","Free Scarecrow's Song"];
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
  return id === "dungeonKeys" || id === "bossKeys" || id === "mapsCompasses" || id === "shopPrices" || id === "goldSkulltulas" || id === "preset" || id === "ammoPickups" || id === "dungeonEntrances" || id === "scrubs" || id === "doorOfTime";
}
// Extensions store only through the last choice that differs from its
// original default. The letter setting uses 2 (open) for a zero digit.
const extensions = "9ABCDEFGHIJKLMNOPQ";
const extensionKeys = ["rando_heart_pieces", "rando_skulltulas", "rando_skulltulas_day",
  "rando_soil_bottle", "rando_sword_shield", "rando_open_deku", "rando_letter",
  "rando_castle_guards", "rando_light_arrows", "rando_shop_shelves", "rando_shops", "rando_quests", "rando_ageless", "rando_boss_keys", "rando_maps", "rando_ocarinas", "rando_magic"];
const extensionDefaults = "131111111101112100";

export function validOptions(code: unknown): code is string {
  if (typeof code !== "string" || !code) return false;
  const last = extensions.indexOf(code[0]);
  if (last < 0) return /^(?:1[012][01]{4}|2[012][01]{5}|3[012][01]{5}[0-3][01]|4[012][01]{5}[0-3][01]{2}|5[012][01]{4}[012][0-3][01]{2}[012]|6[012][01]{4}[012][34][01]{2}[012]|8[012][01]{4}[012][0-4][01]{2}[012][012][01]{10}|7[012][01]{4}[012][0-4][01]{2}[012](?:[01][01]|20))$/.test(code);
  return code.length === 23 + last && code[22 + last] !== extensionDefaults[last] &&
    /^[012][01]{4}[012][0-4][01]{2}[012][012][01]{10}$/.test(code.slice(1, 22)) &&
    /^[01](?:[0-3][01]{0,8})?$/.test(code.slice(22,32)) &&
    (last < 10 || /^[0-3][01]{0,3}$/.test(code.slice(32,36)) && (last < 14 || /^[012]$/.test(code[36]))) &&
    (last < 15 || /^[01]$/.test(code[37]) && (code[11] !== "2" || code[37] === "1")) &&
    (last < 16 || code[38] === "0" || code[38] === "1" && code[33] === "1") &&
    (last < 17 || code[39] === "1") &&
    (code[33] !== "0" || code[30] === "0");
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
    ? Number(values[key] !== 2) : key === "rando_shops" ? (Number(values[key] ?? 1) + 3) % 4 : values[key] ?? extensionDefaults[i]).join("") + Number(!!values.rando_ocarinas !== !!songs);
  let n = suffix.length;
  while (n && suffix[n-1] === extensionDefaults[n-1]) n--;
  const code = n ? extensions[n-1] + full + suffix.slice(0,n) :
    comfort !== "111111111" ? "8" + full : schema + full.slice(0, schema === "7" ? 12 : 10);
  if (!validOptions(code)) throw new Error("Unsupported seed settings. Restore defaults and try again.");
  return code;
}
export function savedSettings(placement: number | undefined, noLogic: boolean, code?: string) {
  const values = cutSettings(placement, noLogic);
  if (code !== undefined) {
    if (!validOptions(code)) throw new Error("This seed uses unsupported settings.");
    SEED_KEYS.forEach((key, i) => { if (i + 1 < code.length) values[key] = Number(code[i + 1]); });
    if (values.rando_keyrings === 2) values.rando_keys = values.rando_keyrings = 0;
    extensionKeys.forEach((key,i) => {
      const digit = code[22+i];
      if (digit !== undefined) values[key] = key === "rando_letter" ? (digit === "0" ? 2 : 1) : key === "rando_shops" ? (Number(digit) + 1) % 4 : Number(digit);
    });
    if (!values.rando_ocarinas) values.rando_songs = 0;
    if (code[39] === "1") values.rando_ocarinas = Number(!values.rando_ocarinas);
    if (!values.rando_quests) values.rando_frogs = values.rando_magic = 0;
    if (code.length >= 22) COMFORT_KEYS.forEach((key, i) => { values[key] = Number(code[13 + i]); });
    if ((code[0] === "6" || (code.length >= 13 && noLogic)) && values.rando_entrances === 3) values.rando_entrances_mix = 0;
  }
  return values;
}
export function chosenSettings(read: (id: string) => unknown, noLogic: boolean, instruments?: boolean) {
  // Freeze named choices as ordinary seed options. Restoring an old seed never
  // consults the current preset or the player's retained Custom preferences.
  const preset = read("preset") ?? 0;
  if (preset === 1) return savedSettings(NEW_PLACEMENT, noLogic, "52100000010");
  if (preset === 2) return savedSettings(NEW_PLACEMENT, noLogic, "51000000011");
  if (preset === 3) return savedSettings(NEW_PLACEMENT, noLogic, "61001114111");
  // Default freezes the original-game settings. Custom retains preferences,
  // including No Logic, while Default always uses ordinary logic.
  if (preset === 4) return savedSettings(NEW_PLACEMENT, false, "O0000000000000000000000000001000301120");
  if (preset !== 0) throw new Error("Unsupported seed preset");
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
  if (hearts !== undefined && typeof hearts !== "boolean") throw new Error("Unsupported Heart Piece setting");
  values.rando_heart_pieces = Number(hearts ?? true);
  COMFORT_CONTROLS.forEach((id, i) => {
    const value = read(id);
    if (value === undefined) return; // pre-schema-8 manifest
    if (typeof value !== "boolean") throw new Error("Unsupported seed setting " + id);
    values[COMFORT_KEYS[i]] = Number(value);
  });
  if (noLogic && values.rando_entrances === 3) values.rando_entrances_mix = 0;
  return values;
}

export function seedSummary(seed: number, stamp: string, values: ReturnType<typeof cutSettings>, placement = NEW_PLACEMENT): string[] {
  const closed = !values.rando_open_forest && !values.rando_no_logic;
  const on = (key: string) => values[key] ? "On" : "Off";
  return [
    "Active seed " + seed + "   ·   " + stamp,
    "No Logic — " + on("rando_no_logic"),
    "Ammo pickups — " + ["Normal", "At least five", "Fill bag"][Number(values.rando_ammo_pickups)],
    "Rupees fill wallet — " + on("rando_rupee_fill"),
    "Infinite ammo — " + on("rando_infinite_ammo"),
    "Gossip Stone hints — " + on("rando_hints"),
    "Small keys — " + (!values.rando_keys ? "Original chests" : values.rando_keyrings ? "Key rings" : "Individual keys"),
    "Boss Keys — " + (values.rando_boss_keys ? "Anywhere" : "Original chest"),
    "Maps and compasses — " + ["Original chests", "Anywhere", "Given at start"][Number(values.rando_maps)],
    "Shuffle Master Sword — " + on("rando_master_sword"),
    "Magic — " + (values.rando_magic ? "Shuffled" : "Off"),
    "Songs — " + (values.rando_songs ? "Anywhere" : "Not shuffled"),
    "Ocarinas — " + (values.rando_ocarinas ? "Shuffled" : "Not shuffled"),
    "Door of Time — " + ["Closed", "Open", "Song of Time"][Number(values.rando_open_door)],
    "Open Forest — " + on("rando_open_forest"),
    "Scrubs — " + ["Off", "Normal", "Cheap"][Number(values.rando_scrubs)],
    "Dungeon entrances — " + ["Original", "Adult only", "Child only", values.rando_no_logic && values.rando_entrances_mix ? "Both (mixed)" : "Both (separate)", "Mixed"][Number(values.rando_entrances)]
      + (values.rando_entrances === 4 && !values.rando_no_logic && values.rando_open_door !== 0 ? (closed ? " (Deku Tree fixed, cross via Dodongo's Cavern)" : " (cross via Dodongo's Cavern)") : "")
      + (!values.rando_no_logic && (Number(values.rando_entrances) & 2)
        ? (closed ? " (Deku Tree, Dodongo's Cavern and Spirit Temple fixed)" : " (Dodongo's Cavern and Spirit Temple fixed)") : ""),
    "Boss shuffle — " + on("rando_boss_shuffle") + (closed && values.rando_boss_shuffle ? " (child bosses fixed)" : ""),
    "Chest sizes match rewards — " + on("rando_chest_size"),
    "Shuffle sword and shield — " + on("rando_sword_shield"),
    "Open Deku Tree — " + on("rando_open_deku"),
    "Kakariko gate requires letter — " + (values.rando_letter === 2 ? "Off" : "On"),
    "Castle guards let Link pass — " + on("rando_castle_guards"),
    "Shop prices \u2014 " + ["Off","Low","Any","Affordable"][Number(values.rando_shops)],
    "Shuffle every shop shelf \u2014 " + on("rando_shop_shelves"),
    "Quest Rewards — " + on("rando_quests"),
    "Either age's swords — " + on("rando_ageless"),
    "Shuffle Light Arrows — " + on("rando_light_arrows"),
    "Soil Skulltulas without bugs — " + on("rando_soil_bottle"),
    "Skulltulas in daytime — " + on("rando_skulltulas_day"),
    "Gold Skulltulas — " + GOLD_MODES[Number(values.rando_skulltulas)],
    "Shuffle loose Heart Pieces and boss containers — " + on("rando_heart_pieces"),
    ...COMFORT_KEYS.map((k, i) => COMFORT_LABELS[i] + " — " + on(k)),
    "Seed ID — WW" + placement + "-" + seed + "-" + Number(values.rando_no_logic) + encodeOptions(values),
  ];
}
