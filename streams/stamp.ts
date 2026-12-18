// The seed's stamp (rando_stamp.txt): rando_seed.py main()'s `rest` line, stamp_settings, the QOL words, and the stamp
// it writes, "placement <p><rest>fixes <FIXES_VERSION>" plus, on that second line, the QOL words and the words of the
// other settings that move no item (ef7532a2, lines 13817-13829, 13861-13870 and 13939-13963). From placement 64 main
// rewrites `rest` before the stamp: major_always_words and fixed_settings_words. Not here: the four test-only words
// (test drops / pickups / chests / gifts) and " pins ..." (files of a test copy, never in a player's seed), the
// Archipelago mark, and the reading of an old stamp (same_seed: which placement a seed is made again at) - main's.

import { pyD } from "./util.ts";

export const START_RUPEES = 200;
export const FIXES_VERSION = 142;
export const QOL_STAMP = [" intro skipped", " talks skipped", " rupees " + START_RUPEES, " skulltulas by day", " scrubs cheap"];
export const ADULT_SHUT_WORDS: Record<string, string> = { InsideTheDekuTree: " deku shut", BottomOfTheWell: " well shut" };

type B = boolean | number;
/** main()'s `a` after the options file and the command line are read (its names kept): a bool may be a 0/1 int */
export interface StampArgs {
  event_chests: B; no_logic: B; open_deku: B; open_forest: B; open_door: B; door_song: B; skip_intro: B; skip_cutscenes: B;
  start_rupees: B; skulltulas: number; quests: B; frogs: B; light_arrows: B; scrubs: B; scrubs_cheap: B; shops: number;
  shop_shelves: B; fairy_prices: number; sword_shield: B; progressive: B; songs: number; ocarina: B; dungeon_rewards: B;
  heart_pieces: B; skulltulas_day: B; letter: B; gate_open: B; start: readonly string[] | null; master_sword: B;
  dampe_hookshot: B; magic: B; maps: number; boss_keys: B; keyrings: B; boss_shuffle: B; entrances: number;
  ageless: number | null; entrance_mix: B; pots: B; gerudo_card: B; deku_shut: B; well_shut: B; triforce: number;
  triforce_need: number;
  // (the second line's: settings that move no item, added after the QOL words)
  hints?: B; chest_size?: B; epona_song?: B; castle_guards?: B; any_fish?: B; skull_kid_fast?: B; skip_tower?: B;
  archery_wins?: B; fast_push?: B; soil_bottle?: B; gerudo_guards?: B; house_hints?: B; low_health?: B; jabu_adult?: B;
  free_scarecrow?: B;
}

export const HINTS_VERSION = 3;
/** main()'s time savers' words, in its order (13954) */
export const SAVER_WORDS: [keyof StampArgs, string][] = [["any_fish", " any fish"], ["skull_kid_fast", " skull kid fast"],
  ["skip_tower", " tower skipped"], ["archery_wins", " archery won"], ["fast_push", " fast push"], ["soil_bottle", " soil bottle"],
  ["gerudo_guards", " gerudo guards pass"], ["house_hints", " house hints"], ["low_health", " low health quiet"], ["jabu_adult", " jabu adult"]];

const d = (x: B | null): string => pyD(Number(x ?? 0));
const times = (word: string, n: B): string => word.repeat(Math.max(0, Number(n)));

/** main()'s `rest`, before stamp_settings: " seed N chests N keys N major M logic L...\n". logicNow: main's
 *  logic_now; flags: main's open flags not empty (OPEN has flags for both: open_deku or open_forest). */
export function stampRest(a: StampArgs, seed: number | bigint, which: number, keysMode: number, logicNow: B): string {
  const ag = a.ageless || 0;
  const flags = !!(a.open_deku || a.open_forest);
  return " seed " + pyD(seed) + " chests " + d(which) + " keys " + d(keysMode) + " major " + d(a.event_chests) + " logic " + d(logicNow) +
    (a.no_logic ? " none" : "") +
    (flags ? " open " + d(a.open_deku) + d(a.open_forest) + " flags" : "") + (a.open_door ? " door 7" : "") + (a.door_song ? " door song 1" : "") +
    (a.skip_intro ? " intro skipped" : "") + (a.skip_cutscenes ? " talks skipped" : "") + (a.start_rupees ? " rupees " + START_RUPEES : "") +
    (a.skulltulas ? " skulltulas " + d(a.skulltulas) + times(" gated all", logicNow) : "") +
    (a.quests ? " quests 1" + times(" frogs", a.frogs) + times(" light", a.light_arrows) : "") + (a.scrubs ? " scrubs 1 words 2" : "") +
    (a.scrubs_cheap ? " scrubs cheap" : "") + (a.shops ? " shops " + d(a.shops) + " prices 5" : "") + (a.shop_shelves ? " shelves all" : "") +
    (a.fairy_prices ? " fairies " + d(a.fairy_prices) : "") + (a.sword_shield ? " sword and shield 1" : "") + (a.progressive ? " progressive 1" : "") +
    (a.songs ? " songs 2" + (a.songs === 2 ? " anywhere 2" : "") + (a.ocarina ? " ocarina 1" : "") : "") + (a.dungeon_rewards ? " rewards 1" : "") +
    (a.heart_pieces ? " hearts 2" : "") + (a.skulltulas_day ? " skulltulas by day" : "") + (a.letter ? " letter 1" : "") +
    (a.gate_open ? " gate open" : "") + (a.start && a.start.length ? " start " + a.start.join(",") : "") +
    (a.master_sword ? " master sword 2" : "") + (a.dampe_hookshot ? " dampe hookshot 1" : "") + (a.magic ? " magic 1" : "") +
    (a.maps ? " maps " + d(a.maps) : "") + (a.boss_keys ? " boss keys 1" : "") + (a.keyrings ? " keyrings 1" : "") + (a.boss_shuffle ? " bosses 1" : "") +
    (a.entrances ? " entrances " + d(a.entrances) + (a.entrances >= 2 && ag & 2 ? " ageless" : "") + (a.entrance_mix && ag & 2 ? " mixed " + d(ag & 6) : "") : "") +
    (a.pots ? " pots 1" : "") + " checks 10" +
    (a.gerudo_card ? " gerudo card 1" : "") + (a.deku_shut ? " deku shut" : "") + (a.well_shut ? " well shut" : "") +
    (a.triforce ? " triforce " + d(a.triforce_need) + " of " + d(a.triforce) : "") + "\n";
}

/** stamp_settings(line): without the QOL words */
export function stampSettings(line: string): string {
  for (const w of QOL_STAMP) line = line.split(w).join("");
  return line;
}

/** main()'s qol: the QOL words `rest` has, in QOL_STAMP's order */
export function qolWords(rest: string): string {
  return QOL_STAMP.filter((w) => rest.includes(w + " ") || rest.includes(w + "\n")).join("");
}

/** adult_shut_words(line): [the line without its shut doors' words (the first of each), those words] */
export function adultShutWords(line: string): [string, string[]] {
  const words = Object.values(ADULT_SHUT_WORDS).filter((w) => line.includes(w + " ") || line.includes(w + "\n"));
  for (const w of words) { const i = line.indexOf(w); if (i >= 0) line = line.slice(0, i) + line.slice(i + w.length); }
  return [line, words];
}

export const MAJOR_ALWAYS_FROM = 64;
export const FIXED_SETTINGS_FROM = 64;

/** major_always_words(rest): Major items always on: "major 0 logic L" made "major 1 logic 1" (0 with No logic), and
 *  " gated all" after the first " skulltulas N" when the logic was off and is now on (Python's regexes, as written) */
export function majorAlwaysWords(rest: string): string {
  const m = /^( seed \d+ chests \d+ keys \d+ major )(\d+)( logic )(\d+)( none)?/.exec(rest);
  if (!m || m[2] !== "0") return rest;
  const logic = m[5] ? 0 : 1;
  let out = m[1] + "1 logic " + logic + rest.slice(m[1].length + m[2].length + m[3].length + m[4].length);
  if (logic && m[4] === "0") out = out.replace(/( skulltulas \d+)(?! gated all)/, (_all, g1: string) => g1 + " gated all");
  return out;
}

/** fixed_settings_words(rest): Chests Overworld (1) made All (3), and every " gerudo card 1" taken out */
export function fixedSettingsWords(rest: string): string {
  rest = rest.replace(/^( seed \d+ chests )1( keys )/, (_all, g1: string, g2: string) => g1 + "3" + g2);
  return rest.split(" gerudo card 1").join("");
}

/** the stamp main() writes for a new seed at `placement`: "placement P<rest>fixes F\n", the QOL words on that line.
 *  From MAJOR_ALWAYS_FROM and FIXED_SETTINGS_FROM main rewrites `rest` first (13861-13870): `a`, which and logicNow
 *  are the settings as asked, before that rewrite (main changes a.event_chests, a.gerudo_card, which and logic_now
 *  there; the words after the fixes don't read them). */
export function stampOf(a: StampArgs, seed: number | bigint, which: number, keysMode: number, logicNow: B, placement: number,
                        fixes = FIXES_VERSION): string {
  const full = stampRest(a, seed, which, keysMode, logicNow);
  const qol = qolWords(full);
  let rest = stampSettings(full);
  if (placement >= MAJOR_ALWAYS_FROM && !a.event_chests) rest = majorAlwaysWords(rest);
  if (placement >= FIXED_SETTINGS_FROM && (which === 1 || a.gerudo_card)) rest = fixedSettingsWords(rest);
  let stamp = "placement " + pyD(placement) + rest + "fixes " + pyD(fixes) + "\n";
  if (qol) stamp = stamp.slice(0, -1) + qol + "\n";
  let more = "";
  if (a.hints) more += " hints " + HINTS_VERSION;
  if (a.chest_size) more += " chests sized";
  if (a.epona_song) more += " epona by song";
  if (a.castle_guards) more += " guards pass";
  for (const [k, w] of SAVER_WORDS) if (a[k]) more += w;
  if (a.free_scarecrow) more += " scarecrow free";
  if (a.ageless) more += " ageless " + d(a.ageless);
  return stamp.slice(0, -1) + more + "\n";
}
