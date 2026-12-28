// Changed settings always make a new seed (owner 2026-12-23): at a start, whether the seed in force is replaced because
// the PLAYER changed the settings since it was made. A seed is its number and its settings (the save records' identity,
// number and settings' stamp, says the same of the seed in force). Two questions, both needed:
//
// 1. Does the menu's choice (the Seed ID without its number, seedpick.ts choiceOf) differ from the seed's own? Never the
//    stamp: a mod update changes the stamp of the same choice.
// 2. Did the player change a row? The raw seed rows as the last start left them are kept with the profile (SEEN_KEY)
//    beside a mark of what this mod's settings are. Under the same mark, any seed row other than the record's is the
//    player's change (only the player and the mod write rows: Longshot fills a preset in, or puts Custom's rows back,
//    when the player chooses one, never at a start or an update; nightly-1859 service.rs before_preset's callers).
//    Under another mark (the mod was updated) a row that is at its default now may be the update's doing and is not
//    counted. One off its default counts, also a row the record does not have: it is new with the update, which leaves
//    it at its default, whatever preset is chosen. A mod update that only reads a row differently changes no row at all.
//
// A number the mod picked is drawn anew for it, but for a change of only the rows that move nothing (KEEPS_SEED, owner
// 2026-12-24): then the same number is made again with them, the same items in the same save folder.
//
// The cost of a wrong yes is a player's running seed, so everything else keeps the seed, with the reason in the log:
// no record or an unreadable one (a seed from before this rule), a preset the start filled in with no record of the rows
// before, settings the seed maker refuses, and an entry
// that starts with a game already in play (the mod turned on in the Mods tab: no seed is made inside a running game).
// A Seed ID pasted for this start is the player's own act and needs no record.
//
// Pure: no Longshot import.

import { BUILD_VERSION, DEFAULT_CODE, NEW_PLACEMENT, PRESET_CODES, fnv1a, isLiveRow, presetRowIds, presetRows, savedSettings, settingsStamp, startsAdult } from "./fixed.ts";
import { RANDOM, repickAtStart } from "./seedpick.ts";

/** The profile's record: the seed rows as the last start left them, and the mark of the mod's settings then. */
export const SEEN_KEY = "choiceSeen";
export type Rows = Readonly<Record<string, unknown>>;
export interface Seen { mark: string; rows: Rows }
export function readSeen(raw: unknown): Seen | null {
  const v = raw as Seen | null;
  return v && typeof v === "object" && !Array.isArray(v) && typeof v.mark === "string" && !!v.rows && typeof v.rows === "object" && !Array.isArray(v.rows) ? v : null;
}
/** The rows a seed is read from (mod.toml ids): all a preset fills in and No Logic, without the ones that work during a
 *  game. The Seed number, Preset and the paste rows are none of them. */
export const seedRowIds = (): string[] => presetRowIds().filter((id) => !isLiveRow(id));
export function seedRowsOf(read: (id: string) => unknown): Record<string, unknown> {
  return Object.fromEntries(seedRowIds().map((id) => [id, read(id)]));
}

/**
 * What mod.toml's seed rows can hold (each row's type, options' names and range), as test/seedchange.test.ts reads it
 * from mod.toml and holds this to it. A row of the profile that is no value of its setting any more reads as the default,
 * which under the same mark would count as the player's change: so a change of what a row can hold must change the mark.
 * When that test fails, set this to the value it names. (A row that was in the menu before and becomes a seed row, or
 * comes back, or is filled in by the mod itself, is in no record and may be off its default without the player's doing:
 * changedRows would count it; so is a choice when an option is put in before others: the profile keeps the option's name,
 * the record its number. Such a change needs its own rule there. Known and left: a row new with this version, moved,
 * then an older version played in between, whose record lacks it: back on this version it counts again.)
 */
export const ROWS_SHAPE = "63f4312d";
/** What this mod's settings are: its presets, the rows a seed is read from and what they can hold, and the stamp of
 *  Default's settings (so the fixed ones too). A version that changes a default, adds a row, changes a row's options or
 *  a fixed setting gives another mark. */
export function settingsMark(): string {
  let fixed = "";
  try { fixed = settingsStamp(savedSettings(NEW_PLACEMENT, false, DEFAULT_CODE)); } catch (error) { fixed = String(error); }
  return fnv1a([BUILD_VERSION, NEW_PLACEMENT, DEFAULT_CODE, ...Object.values(PRESET_CODES), presetRowIds().join(","), ROWS_SHAPE, fixed].join("\n"));
}

/**
 * The seed rows the player changed since the record. Same mark: every row whose value is not the record's (a row the
 * record lacks is not counted: it cannot be compared). Another mark: only rows that are not at their default now
 * (`defaults`: mod.toml's, the Default preset's rows), whose value is not the record's or which the record lacks.
 */
export function changedRows(seen: Seen, rows: Rows, mark: string, defaults: Rows = presetRows(4)): string[] {
  const same = seen.mark === mark;
  return rowsChanged(seen, rows, mark, defaults).filter((id) => same || rows[id] !== defaults[id]);
}

/**
 * The seed rows that move nothing, each with its setting: whatever they are at, a seed number gives the same items, prices,
 * doors, rules and save folder. With a number the mod picked, a change of only these keeps the number, the seed and the
 * player's saves (owner 2026-12-24); any other changed row makes a new seed. tools/comfort_keeps_check.mjs makes the seeds
 * and fails for a row here that moves an item. Left out, though it moves none: freeScarecrow. It is a new game's start
 * alone, so a save that is kept would not have it when it is turned on; and off, no rule asks for the song to be recorded.
 */
export const KEEPS_SEED: Readonly<Record<string, string>> = {
  skipOpening: "rando_skip_intro", fastPush: "rando_fast_push", fastSkullKid: "rando_skull_kid_fast", anyFish: "rando_any_fish",
  archeryWins: "rando_archery_wins", chestSizes: "rando_chest_size", seedHints: "rando_hints", houseHints: "rando_house_hints",
  startRupees: "rando_start_rupees", soilWithoutBugs: "rando_soil_bottle", skulltulasByDay: "rando_skulltulas_day",
  castleGuards: "rando_castle_guards",
};
/** Whether seed `seed` made of two choices (seedpick.ts choiceOf) is one seed: they differ in nothing but the rows above,
 *  and Link starts at the same age (Starting age Random draws it from the number and every setting, these too, and a save
 *  of the other age does not fit: savefolder.ts beginsWith). A choice that cannot be read: no. */
export function onlyKeeps(seed: number, a: string, b: string): boolean {
  const rest = (choice: string): string => {
    if (!/^[01]/.test(choice)) throw new Error("no choice");
    const s = savedSettings(NEW_PLACEMENT, choice[0] === "1", choice.slice(1));
    return Number(startsAdult(seed, s)) + settingsStamp({ ...s, ...Object.fromEntries(Object.values(KEEPS_SEED).map((key) => [key, 0])) });
  };
  try { return rest(a) === rest(b); } catch { return false; }
}

export interface StartChoice {
  /** null: the seed in force stays. "picked": the mod picked its number, a new one is picked. "again": the mod picked it,
   *  and only settings that move nothing changed: that number's seed is made with them, its saves kept. "typed": the number
   *  is the player's (typed or pasted), and that number's seed is made with the settings now. */
  replace: null | "picked" | "again" | "typed";
  /** why a seed whose settings differ from the menu's is kept ("" when they do not differ, and when it is replaced) */
  kept: string;
  /** kept only because a game is already in play: the next start of the game replaces it (said: STALE) */
  later?: true;
  /** the rows found changed (for the log) */
  rows?: string[];
}
const KEEP: StartChoice = { replace: null, kept: "" };

/**
 * At a start, for the seed in force (`appliedSeed`, null: none) and the Seed number wanted. `madeChoice`: the seed's own
 * choice, undefined when its plan does not say; `madeStamp` its stamp. `choice`, `stamp`: the menu's now (choice null:
 * not to be had). `seen`: the profile's record, null when none or unreadable; `rows`, `mark`: the seed rows and the mod's
 * mark now. `blindFill`: this start filled a preset in with no record of the rows before. `pasted`: a Seed ID pasted
 * for this start was used. `inPlay`: the entry started with a game already in play. `sameAgain`: this version makes the
 * seed in force again the same, in its own save folder (main.ts idBringsBack; left out: not known, so not).
 */
export function atStart(o: {
  wanted: number; picked: number; appliedSeed: number | null; madeChoice: string | undefined; madeStamp: string;
  choice: string | null; stamp: string; settingsError: boolean; seen: Seen | null; rows: Rows; mark: string;
  blindFill: boolean; pasted: boolean; inPlay: boolean; sameAgain?: boolean; defaults?: Rows;
}): StartChoice {
  // (no seed in force, Random, or another number wanted: that seed is made anyway, nothing to decide)
  if (o.appliedSeed === null || o.wanted === RANDOM || o.wanted !== o.appliedSeed) return KEEP;
  if (o.settingsError || o.choice === null) return { replace: null, kept: "the seed maker refuses the menu's settings" };
  const picked = o.picked === o.wanted;
  // (a plan without its choice: a picked number's is compared by its stamp, seedpick.ts repickAtStart, as before this
  //  rule; a typed one's settings are unknown)
  if (picked ? !repickAtStart(o) : o.madeChoice !== undefined ? o.madeChoice === o.choice : o.madeStamp === o.stamp) return KEEP;
  const now = decide(o, picked);
  if (now.replace && o.inPlay)
    return { replace: null, later: true, rows: now.rows, kept: "the mod was started with a game already in play: the next start of the game makes the new seed" };
  return now;
}
function decide(o: Parameters<typeof atStart>[0], picked: boolean): StartChoice {
  // (A typed number's plan that does not say its choice differs here by its stamp alone, which a mod update changes
  //  too: a paste proves nothing of it, and only rows the player changed since the record replace it. KEPT tells the
  //  player of a kept seed to change a setting again in the launcher: that must work for this seed as for any.)
  if (o.pasted && (picked || o.madeChoice !== undefined)) return { replace: picked ? "picked" : "typed", kept: "", rows: ["a pasted Seed ID"] };
  if (!o.seen) return { replace: null, kept: "there is no record of the rows at the last start (a seed from before the record, or a profile that lost it)" };
  if (o.blindFill) return { replace: null, kept: "this start filled a preset in with no record of the rows before" };
  const rows = changedRows(o.seen, o.rows, o.mark, o.defaults);
  if (!rows.length) return { replace: null, kept: o.seen.mark === o.mark ? "the rows are as the last start left them"
    : `the mod's settings changed since the last start (${o.seen.mark}, now ${o.mark}), and no row differs that an update could not have moved` };
  const again = picked && o.sameAgain === true && o.madeChoice !== undefined && o.choice !== null && onlyKeeps(o.wanted, o.madeChoice, o.choice);
  return { replace: again ? "again" : picked ? "picked" : "typed", kept: "", rows };
}

/**
 * Whether the seed in force is played on at a start that makes it again (bug 1282): the player changed only rows that move
 * nothing (onlyKeeps), so the seed made again is the one in the game, for the next start. A typed number's too; not a pasted
 * Seed ID's, whose seed is the player's choice at this start. main.ts holds play for a restart all the same when the seed in
 * force cannot be played, or the seed made has another save folder: something lies elsewhere in it.
 */
export function playsOn(o: { change: StartChoice; seed: number; madeChoice: string | undefined; choice: string | null; sameAgain: boolean; pasted: boolean }): boolean {
  if (o.change.replace === null || o.change.replace === "picked" || o.pasted || !o.sameAgain) return false;
  return o.madeChoice !== undefined && o.choice !== null && onlyKeeps(o.seed, o.madeChoice, o.choice);
}

/**
 * A seed kept by another version of the mod, whose plan this version cannot read: play is held, and the hold says to
 * change it in the launcher. Its own settings are unknown, so the only thing to go by is the rows: the first held start
 * records them (HELD_KEY, apart from SEEN_KEY: that record may be the other version's, of rows the player changed
 * before this start), and a later start that finds a seed row changed since (changedRows, as for any seed) makes the
 * new seed. `plan`: a hash of the stored parts, so that a record of another unreadable plan is never compared with.
 */
export const HELD_KEY = "heldSeen";
export interface HeldSeen extends Seen { plan: string }
export function readHeldSeen(raw: unknown): HeldSeen | null {
  const v = readSeen(raw) as HeldSeen | null;
  return v && typeof v.plan === "string" ? v : null;
}
export interface UnreadChoice {
  /** the seed is made with the rows now (false: play is held as before) */
  replace: boolean;
  /** the rows now are recorded for the next start (never by a start that replaces: a game closed before the new seed
   *  is stored must find the same change again) */
  record: boolean;
  rows: string[];
  why: string;
}
/** The seed rows whose value is not the record's. A row the record lacks counts only under another mark and off its
 *  default: it is new with an update, and the player moved it. */
export function rowsChanged(seen: Seen, rows: Rows, mark: string, defaults: Rows = presetRows(4)): string[] {
  return Object.keys(rows).filter((id) => id in seen.rows ? seen.rows[id] !== rows[id] : seen.mark !== mark && rows[id] !== defaults[id]);
}
/**
 * `pasted`: a Seed ID pasted for this start (or for one closed before its seed was stored) names this number: the
 * player's own choice of a seed, made whatever is known of the rows. Every row other than the record's counts, under
 * another mark too and one put back to its default (changedRows leaves those out to spare a seed that is played; this
 * one cannot be played, and with them left out and the record refreshed the change was lost for good).
 */
export function unreadAtStart(o: { plan: string; held: HeldSeen | null; rows: Rows; mark: string; settingsError: boolean; inPlay: boolean; pasted?: boolean; defaults?: Rows }): UnreadChoice {
  if (o.settingsError) return { replace: false, record: false, rows: [], why: "the seed maker refuses the menu's settings" };
  if (o.inPlay) return { replace: false, record: false, rows: [], why: "the mod was started with a game already in play" };
  if (o.pasted) return { replace: true, record: false, rows: ["a pasted Seed ID"], why: "" };
  if (!o.held || o.held.plan !== o.plan) return { replace: false, record: true, rows: [], why: "the first start that finds it: the rows are recorded" };
  const rows = rowsChanged(o.held, o.rows, o.mark, o.defaults);
  if (rows.length) return { replace: true, record: false, rows, why: "" };
  return { replace: false, record: true, rows, why: "the rows are as the last held start left them" };
}

/**
 * A number the mod picked, whose seed was to be replaced (the row went back to Random, `marker` that number) and never
 * was (no new seed stored: the seed in force is still `appliedSeed`): what a start does with the marker. "restore": the
 * settings are the seed's own again (or differ only in what moves nothing: onlyKeeps), so its number goes back into the row. "wait": the new seed is still to be made.
 * "clear": the row is the player's now, or another seed is in force.
 */
export function putBackPick(o: { marker: number | null; appliedSeed: number | null; wanted: number; picked: number; sameChoice: boolean }): "restore" | "wait" | "clear" | "none" {
  if (o.marker === null) return "none";
  const mods = o.wanted === RANDOM || o.wanted === o.picked;   // (Random, or a number the mod picked since: not typed)
  if (o.appliedSeed !== o.marker || !mods || o.wanted === o.marker) return "clear";
  return o.sameChoice ? "restore" : "wait";
}
