// makeSeed: a new seed, from the options file's text, the world (the map files' actors, the stones' labels, the flags)
// and the tool's own tables, made as rando_seed.py's make() and main() make it at placement 64 (Hookshot ef7532a2):
//   settings -> the world's checks -> the random streams (shop and fairy prices, doors, bosses) -> the rules
//   (makeNeeds, with the check rules' lines found by list_names) -> prepare -> place -> after place (the magic's swap,
//   the dungeon items' owners, the drops, the bombs) -> the hints -> the Tracker's rules, the spoiler's spheres -> the
//   small text files and the stamp.
// A SeedRetry (place() found no way with the logic, every chest and the major items on; or the magic's swap) tries the
// seed number's next arrangement, k = 1 to 4 (seed_drawn), as make()'s more_tries does.
// Everything given in is read at run time: nothing here is game-made.

import { cmpStr, decode, Either, FS, PyMap, type Rec, type Rule } from "../../logic/src/py.ts";
import { makeNeeds, NeedsStop, TOWER_CHEST, type Inputs, type Spot, type Streams, type Tables as RuleTables, type UserPoint } from "../../logic/src/needs.ts";
import { EARLIER_MAP, SCENERY } from "../../logic/src/twomaps.ts";
import { PyRandom } from "../../rng/random.ts";
import { excludeChecks, type Excluded } from "./exclude.ts";
import { finishesWithout, proveHero, place, placeBudget, PlaceError, PlaceSlow, type PlaceResult } from "../../place/src/place.ts";
import { prepare, SeedStop } from "../../place/src/prep.ts";
import { Consts } from "../../hints/src/consts.ts";
import { afterPlace, SeedRetry } from "../../hints/src/after.ts";
import { bossesHad, chooseHints, endingAsks, heldOf, hintText, startHeld, withoutAreas, type Pos } from "../../hints/src/hints.ts";
import { sphereLines } from "../../hints/src/spoiler.ts";
import { trackerRules } from "../../hints/src/tracker.ts";
import { pageGiftIds, seedStamp, seedTextFiles, skullTiers, type SeedFacts } from "../../hints/src/files.ts";
import { bossFights, dungeonEntrances, type DoorSettings } from "../../streams/entrances.ts";
import { fairyPriceMode, fairyPrices, separatePrices, shopPrices, shops, shopSlots } from "../../streams/shops.ts";
import { seedDrawn, SEED_TRIES } from "../../streams/seed.ts";
import { pyD } from "../../streams/util.ts";
import type { StampArgs } from "../../streams/stamp.ts";
import { FrontStop, potActors, settingsOf, worldOf, type World, type WorldInputs } from "./front.ts";
import { ruleId, userFoundOf, userNames, userRuleKey, userRulesFound, userRulesParse, userText, splitlines, type UserLine } from "./names.ts";

/** the tool's own files the seed maker reads (tools/rando beside rando_seed.py): read at run time */
export interface Tables {
  consts: Record<string, unknown>;            // the module's constants, pyjson as exported (decoded here)
  rules: RuleTables;                          // dungeon_rules_61.json, dungeon_rules_25.json, overworld_rules_61.json, dungeon_keyless.json
  potTables: unknown[];                       // POT_TABLES: overworld_rules.json, dungeon_rules.json (only their pots' ids are read)
  checkRules: Array<[string, string]>;        // the check rules' files found, in main's order: [name, text] (check_rules.txt)
  atlas: SeedFacts["atlas"];                  // atlas_ways.json's "ways"
}

export interface Options {
  seed?: number | bigint | null;              // --seed (else the options file's rando_seed)
  crlf?: boolean;
  /** the first arrangement tried (a test: Python's --try k; make() starts at 0) */
  firstTry?: number;                             // spoiler.txt and rando_stamp.txt with "\r\n", as Python writes them on Windows
  clock?: () => number;
  /** Way 2's worker: place()'s tries stop at this time (clock's) with outcome "slow" and `resume`, and no further
   *  arrangement begins less than ARRANGEMENT_MS before it; a later call with `resume` goes on from there (the
   *  arrangement, the try, the generator's state): the same seed as one call */
  deadline?: number;
  resume?: Resume;
  /** Way 2's cut only (not Python's): these gifts kept out of the shuffle, keeping the game's own item (the mod cannot tell
   *  two gifts of one item in one map apart yet). Not empty: the seed is not Python's for the same options; the stamp
   *  says " gifts out <keys>" */
  giftsOut?: string[];
  /** Way 2's cut only: Triforce Hunt is won by its pieces, not by beating Ganon, and a piece may be at any kind of spot
   *  (placement 81; chests only before). Only a hunt seed changes: its stamp says " pieces anywhere" */
  triforceGoal?: boolean;
  /** Way 2's cut only (first update): Exclude checks. The spots of these ids (a chest's, a gift's, a shelf's, a Gold
   *  Skulltula's, a pot's, a lying heart's: the fill's own 16-digit ids) hold only rupees or ammo the logic does not
   *  count on (pipeline/src/exclude.ts: the fill's `holds`), so nothing needed is ever there. Left out or empty: today's
   *  seed byte for byte. An id that is no spot of the seed, or whose spot cannot be kept to junk, is left out and told
   *  in SeedOut.excluded. Its stamp says " exclude N" (N: the ids that took effect; none, no word) */
  excludeChecks?: string[];
  /** the placement: 64 (left out), or 65; tables.rules must be ruleTableFiles(placement)'s (logic/src/needs.ts) */
  placement?: number;
  /** tests only: place()'s first tries made to fail, by arrangement (400: the arrangement fails, a SeedRetry) */
  failTries?: Record<number, number>;
}

/** What a further arrangement must have left of a call's time (Options.deadline) to begin in it: the worker's 6.5 s
 *  (mod/src/serve.ts), so none begins later than 2 s after the message came. On a slow PC one arrangement takes 5 s and
 *  more, and Longshot stops a message at 10 s: a seed that needed several could never be made there (bug 867). Beginning
 *  it in the next message costs nothing: no work of this one is done again. */
const ARRANGEMENT_MS = 4500;

/** where a slow makeSeed stopped: the arrangement, place()'s try and its generator's state (null: the arrangement was
 *  not begun) */
export interface Resume { k: number; attempt: number; state: unknown; retries: string[] }

/** the canonical text of a rule, the same as pipeline/tools/export_seed.py's: None, {a,b}, E[a,b/c] */
export const ruleText = (r: Rule | null | undefined): string =>
  r == null ? "None" : r instanceof Either ? "E[" + r.ways.map((w) => w.a.join(",")).join("/") + "]" : "{" + (r as FS).a.join(",") + "}";

export interface Decisions {
  stamp: string; draw: string; logic: boolean;
  gives: Array<[string, string]>;
  shelfPrices: Array<[string, number]>; fairyPrices: Array<[string, number]>;
  behind: Array<[string, string]>; fights: Array<[string, string]>; owners: Array<[string, string]>;
  skullDrops: Array<[string, string]>; heartDrops: Array<[string, string]>; potDrops: Array<[string, string]>;
  hints: Array<[string, string]>;
  spheres: string[][] | null; sphereLines: string[] | null;
  tneeds: Array<[string, string]>;
  tracker: Record<string, Array<[string, string]>>;
}

export interface SeedOut {
  /** made: the seed; nothing: nothing to shuffle (the settings); stop: main's stop, nothing written; slow: place()'s
   *  tries reached Options.deadline (Way 2's mod: go on with Options.resume) */
  outcome: "made" | "nothing" | "stop" | "slow";
  /** slow: where to go on from (Options.resume) */
  resume?: Resume;
  /** made in two goes (USER_AGAIN): the first's list named the check rules' checks otherwise than they were found
   *  before placing, or a line names a tied check (NAMES_TIED, made without the lines); the second go found them by
   *  the list the first wrote, as make()'s last("second") */
  secondGo?: boolean;
  message?: string;
  seed: number | bigint;
  /** main's front as settingsOf made it (absent when the options file stopped it): `a` (vars(a) at 14146), which,
   *  keys_mode, logic_now, shield_shelf, the placement */
  front?: { a: Rec; which: number; keysMode: number; logicNow: boolean; shieldShelf: boolean; placement: number };
  tries: number;                              // the arrangement made (0: the seed's own)
  retries: string[];                          // each arrangement's SeedRetry words before it
  decisions?: Decisions;
  files?: Record<string, string | null>;      // the small text files by name (null: not written)
  user?: Array<[string, string[]]>;           // the check rules' lines found, by check
  /** The check rules' lines left out because no check of the player's game is the one they name (absent: none, as it must be
   *  with the files we know). A note says each for the log; our own checks stop on it (logic/test/observe69.ts noLineLost) */
  userLost?: string[];
  /** PROGRESSION as place() had it (main's, with the seed's gating items added; sorted): what Way 2's chest sizes ask
   *  (rando_seed.py chest_major, 3762) */
  progression?: string[];
  /** Each gift's id on the Checks page: a lesson's or a fountain's completion is kept by it. */
  giftIds?: [string, string][];
  /** Options.excludeChecks given and not empty: the ids that took effect, and each id left out with its reason (for a
   *  caller to tell the player) */
  excluded?: Excluded;
  notes: string[];
  ms: Record<string, number>;
}

const pairs = <V>(m: Map<string, V>): Array<[string, V]> => [...m];
const asMap = (m: Map<string, string>): PyMap<string> => new PyMap<string>([...m]);
const fmt = (f: string, ...xs: string[]): string => {
  let i = 0;
  return f.replace(/%s/g, () => xs[i++]);
};

/** shelf_flags(count, every, shield, placement) (2972): the flags of `count` shelves that sell a shuffled item */
export function shelfFlags(C: Consts, count: number, every: boolean, shield: boolean, placement: number): string[] {
  const SHIELD = C.list<unknown>("SHIELD_SHELF") as [string, number, string];
  const sold = new Set<string>();
  for (const shop of shops(placement)) {
    const taken = new Set(shopSlots(shop, every, shield).map((s) => JSON.stringify(s)));
    for (const slot of [...shop.slots, ...shop.rest, ...(shop.key === SHIELD[0] ? [[SHIELD[1], SHIELD[2]] as [number, string]] : [])]) {
      if (!taken.has(JSON.stringify(slot))) sold.add(slot[1]);
    }
  }
  const WORDS = C.list<string>("SHELF_FLAG_WORDS");
  const actors = [...C.list<string>("SHELF_FLAG_NEVER"), ...C.list<string>("SHELF_FLAG_SHOP").filter((n) => !sold.has(n))];
  const names = WORDS.flatMap((w) => actors.map((x) => w + x));
  names.push(...WORDS.flatMap((w) => C.list<string>("SHELF_FLAG_MORE_NOW").map((x) => w + x)));
  names.push(...["Weapon_Lure", ...C.list<string>("SHELF_FLAG_ARROWS")].map((x) => WORDS[0] + x));
  if (count > names.length) throw new SeedStop(`the shops: ${count} shelves and ${names.length} flags to keep them sold by. Nothing written.`);
  return names.slice(0, count);
}

/** hole_anchors(data) (10650) of every map file read: {folder: [(name, place)]} */
function holeMarks(C: Consts, world: World): Map<string, Array<[string, Pos]>> {
  const ANCHOR = C.str("HOLE_ANCHOR"), LANDING = C.str("HOLE_LANDING"), FIELD = C.str("HOLE_FIELD");
  const out = new Map<string, Array<[string, Pos]>>();
  const round1 = (x: number): number => Number(fixed1(x));
  for (const f of [...world.files].sort((x, y) => (x.rel < y.rel ? -1 : x.rel > y.rel ? 1 : 0))) {
    if (f.skipped !== undefined) continue;
    const parts = f.rel.split("/");
    const folder = parts.length > 2 ? parts[1] : "(Banc)";
    const list = out.get(folder) ?? out.set(folder, []).get(folder)!;
    for (const x of f.actors as Array<{ g?: string; n?: string; t?: number[] }>) {
      const called = x.n ?? "";
      if (x.g === ANCHOR && x.t && x.t.length === 3 && (called.startsWith(LANDING) || called.startsWith(FIELD))) list.push([called, x.t.map(round1)]);
    }
  }
  return out;
}
/** '%.1f' (Python's: an exact half to the even tenth) */
function fixed1(x: number): string {
  const m = Math.abs(x), neg = x < 0 || Object.is(x, -0);
  let s: string;
  if (Number.isInteger(m * 4) && !Number.isInteger(m * 2)) {
    const t = Math.floor(m * 10);
    s = ((t % 2 === 0 ? t : t + 1) / 10).toFixed(1);
  } else s = m.toFixed(1);
  return (neg ? "-" : "") + s;
}

/** stone_places (11068): {(a Gossip Stone's name, its folder): its place}, as [name, folder, place] in Python's order */
function stonePlaces(C: Consts, world: World): Array<[string, string, Pos]> {
  const ACTOR = C.str("HINT_STONE_ACTOR");
  const out: Array<[string, string, Pos]> = [], seen = new Set<string>();
  // (main's order: the folders sorted, then each folder's names: not the paths' text, where "Foo-x/" sorts before "Foo/")
  const files = world.files.map((f) => ({ f, parts: f.rel.split("/") }))
    .filter(({ parts }) => parts.length === 3 && parts[0] === "Banc" && parts[2].endsWith(".bcett.byml.zs"))
    .sort((x, y) => cmpStr(x.parts[1], y.parts[1]) || cmpStr(x.parts[2], y.parts[2]));
  for (const { f, parts } of files) {
    // (the whole tree's stones where the world has them; an older world's top-level Actors otherwise)
    const found: Array<[string, number[]]> = f.stones ?? (f.actors as Array<{ g?: string; n?: string; t?: number[] }>)
      .filter((x) => x.g && x.g.startsWith(ACTOR) && x.n !== undefined && x.t).map((x) => [x.n!, x.t!]);
    for (const [name, at] of found) {
      const key = JSON.stringify([name, parts[1]]);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push([name, parts[1], at as Pos]);
    }
  }
  return out;
}

/** stop_advice(which, major, logic) (13460): what a stopped seed's message asks the player to change */
export function stopAdvice(which: number, major: boolean, logic: boolean): string {
  const tries: string[] = [];
  if (which !== 3) tries.push("Chests: All");
  if (!major) tries.push("Major items on");
  if (!tries.length) tries.push("a new seed number (with these settings, another seed number is usually made)");
  if (logic) tries.push("No logic (the seed may then not be finishable)");
  return "Try " + tries.join(", or ") + ".";
}

/** afterPlace's stops (14945, the magic's trade): its SeedRetry, or another error as main's SystemExit, with main's
 *  words after it ("Nothing written." and stop_advice) */
function afterOrStop<T>(f: () => T, which: number, major: boolean, logic: boolean): T {
  try {
    return f();
  } catch (e) {
    if (!(e instanceof SeedRetry) && !(e instanceof Error && e.constructor === Error)) throw e;   // (a TypeError: a bug, not a stop)
    const words = `${e.message}. Nothing written. ${stopAdvice(which, major, logic)}`;
    throw e instanceof SeedRetry ? new SeedRetry(words) : new SeedStop(words);
  }
}

/** make(): the seed's arrangements until one is made */
export function makeSeed(optionsText: string, world: World, tables: Tables, opts: Options = {}): SeedOut {
  const clock = opts.clock ?? (() => Date.now());
  const raw: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(tables.consts)) raw[k] = decode(v);
  const C = new Consts(raw);
  const ms: Record<string, number> = {};
  let t = clock();
  let front;
  try {
    front = settingsOf(raw, optionsText, { seed: opts.seed ?? null, dryRun: false, placement: opts.placement });
  } catch (e) {
    if (e instanceof FrontStop) return { outcome: "stop", message: e.message, seed: 0, tries: 0, retries: [], notes: [], ms };
    throw e;
  }
  const notes = [...front.notes];
  const base: SeedOut = { outcome: "stop", seed: front.seed, tries: 0, retries: [], notes, ms, front: { a: front.a, which: front.which,
    keysMode: front.keysMode, logicNow: front.logicNow, shieldShelf: front.shieldShelf, placement: front.placement } };
  if (front.nothing) return { ...base, outcome: "nothing", message: front.nothing };
  const potTable = potActors(tables.potTables);
  const [rules, wrong] = userRulesParse(C, userText(tables.checkRules));
  for (const w of wrong) notes.push(`the check rules' file: ${w} (the line is left out)`);
  ms.front = clock() - t;
  const retries: string[] = [...(opts.resume?.retries ?? [])];
  // Keep the first Mixed draws intact. If crossings fail, give the
  // child-safe pool the normal five attempts, including the first fallback.
  const a = front.a;
  // A fixed Bracelet can block the route to Saria's lesson via the
  // shuffled Tree. Give those draws extra chances without relaxing logic.
  const fixedBracelet = !a.quests && a.open_forest && (a.entrances || a.boss_shuffle);
  const lastDraw = !a.no_logic && !a.songs && fixedBracelet ? SEED_TRIES * 4 :
    !a.no_logic && a.open_door && !a.songs && a.entrances === 4 ? SEED_TRIES * 2 : SEED_TRIES;
  const firstDraw = opts.resume?.k ?? opts.firstTry ?? 0;
  for (let k = firstDraw; k <= lastDraw; k++) {
    try {
      // (a call's first arrangement always begins, so every call gets on)
      if (k > firstDraw && opts.deadline !== undefined && clock() > opts.deadline - ARRANGEMENT_MS) throw new PlaceSlow(0, null);
      placeBudget.deadline = opts.deadline ?? null;
      placeBudget.clock = clock;
      placeBudget.from = opts.resume && opts.resume.k === k && opts.resume.state !== null ? { attempt: opts.resume.attempt, state: opts.resume.state } : null;
      placeBudget.failTries = opts.failTries?.[k] ?? 0;
      let out: ReturnType<typeof makeOnce>;
      try {
        out = makeOnce(C, raw, front, world, tables, potTable, rules, k, opts, clock, ms, null);
      } finally {
        placeBudget.deadline = null;
        placeBudget.from = null;
        placeBudget.failTries = 0;
      }
      if (out.userLost) notes.push(...out.userLost.map((l) => `the check rules: no check of this game is the one this line names (it is left out): ${l}`));
      if (!out.again) return { ...base, ...out, tries: k, retries };
      if (out.tied) notes.push(`the check rules: a line names one of two checks of one name at one place (${out.tied.join(", ")}): this seed is made once without the lines, then with them by its list`);
      try {
        // (the second go in one call: no deadline, a resume names the first go's place())
        const second = makeOnce(C, raw, front, world, tables, potTable, rules, k, opts, clock, ms, out.again);
        if (second.userLost) notes.push(...second.userLost.map((l) => `the check rules: made the second time, this line's name is no longer the check's it was put on: ${l}`));
        const lost = [...(out.userLost ?? []), ...(second.userLost ?? [])];
        return { ...base, ...second, ...(lost.length ? { userLost: lost } : {}), tries: k, retries, secondGo: true };
      } catch (e) {
        if (e instanceof SeedRetry) return { ...base, tries: k, retries, message: e.message };   // (a second go's: make's last() stops)
        throw e;
      }
    } catch (e) {
      if (e instanceof PlaceSlow) {
        return { ...base, outcome: "slow", tries: k, retries, message: e.message,
          resume: { k, attempt: e.attempt, state: e.state, retries: [...retries] } };
      }
      if (e instanceof SeedRetry) {
        retries.push(e.message);
        continue;
      }
      if (e instanceof SeedStop || e instanceof FrontStop) return { ...base, tries: k, retries, message: e.message };
      throw e;
    }
  }
  return { ...base, tries: lastDraw, retries, message: `${retries[0]} (Its next ${lastDraw} arrangements were tried too.)` };
}

type Front = ReturnType<typeof settingsOf>;

/** main() for one arrangement k of the seed number */
function makeOnce(C: Consts, raw: Record<string, unknown>, front: Front, world: World, tables: Tables, potTable: FS, rules: UserLine[], k: number,
                  opts: Options, clock: () => number, ms: Record<string, number>, userFixed: PyMap<UserLine[]> | null):
    Partial<SeedOut> & { again?: PyMap<UserLine[]>; tied?: string[] } {
  let t = clock();
  const a: Rec = { ...front.a, start: [...(front.a.start as string[])], ...(opts.giftsOut?.length ? { gifts_out: [...opts.giftsOut] } : {}) };
  const { which, keysMode, seed } = front;
  const draw = seedDrawn(seed, k);
  const w: WorldInputs = worldOf(raw, a, front.placement, world);
  ms.world = clock() - t;

  // ---- the random streams ----
  const shelfPriceList = a.shops ? shopPrices(draw, a.shops as number, front.placement, !!a.shop_shelves, front.shieldShelf) : [];
  const fairyMode = fairyPriceMode(a.fairy_prices as number, a.shops as number);
  const fairyCost = fairyMode ? fairyPrices(draw, fairyMode) : new Map<string, number>();
  let doors: DoorSettings | null = null, doorsOut: ReturnType<typeof dungeonEntrances> | null = null;
  const T = tables.rules;
  const childTemples = Object.entries(T.dungeon.child_temples ?? {}).filter(([, i]) => i.boss_heart == null || i.boss).map(([f]) => f);
  const adultFinished = Object.entries(T.dungeon.adult_dungeons ?? {}).filter(([, i]) => i.boss).map(([f]) => f);
  const streams: Streams = {
    shopPrices: shelfPriceList.map((p) => p.price),
    fairyPrices: fairyMode ? new PyMap<number>([...fairyCost]) : null,
    entrances: (progression: FS) => {
      doors = {
        draw, placement: front.placement, entrances: a.entrances as number, entranceMix: !!a.entrance_mix, ageless: (a.ageless as number) || 0,
        noLogic: !!a.no_logic, openForest: !!a.open_forest, dekuShut: !!a.deku_shut, wellShut: !!a.well_shut, bossShuffle: !!a.boss_shuffle,
        doorRules: !!a.open_door || (!!a.door_song && progression.has(C.str("_TIME"))),
        // Vanilla Song of Time comes after the stones. An already-open
        // Door bypasses it. Switch to child-safe layouts
        // if earlier crossings needed the song to reach its own stone.
        keepStonesChild: !a.songs && (!a.open_door || k >= SEED_TRIES),
        // (bug 295) The Song of Storms drains the well. Not an item, it is adult Link's lesson; with the Door of
        // Time closed adult Link waits for the three stones, so none may be behind the Well's door.
        wellAdult: !a.no_logic && !(!!a.open_door || (!!a.door_song && progression.has(C.str("_TIME")))) && !progression.has(C.str("STORMS")),
        // (bug 731) King Zora's own gift, not to be had elsewhere: his ice must melt without it.
        tunicWaits: !a.no_logic && !a.quests && progression.has(C.str("BOTTLE")) && !startHeld(C, a.start as string[]).has("Obj_Armor_Zora"),
        nocturneFree: progression.has(C.str("NOCTURNE")) || !!a.no_logic, childTemples, adultFinished,
      };
      try {
        doorsOut = dungeonEntrances(doors);
      } catch (e) {
        throw new SeedStop(`Dungeon entrances: ${(e as Error).message}. Nothing written.`);
      }
      return [asMap(doorsOut.behind)];
    },
    fights: () => {
      if (!doors || !doorsOut) throw new Error("the bosses before the doors");
      try {
        return asMap(bossFights(doors, doorsOut.behind, doorsOut.adultDoors));
      } catch (e) {
        throw new SeedStop(`Boss shuffle: ${(e as Error).message}. Nothing written.`);
      }
    },
  };

  // ---- the rules, with the check rules' lines found by the names the list will give them ----
  // (a line that finds no check is left out and named in SeedOut.userLost: by its id that is a check this game does not
  //  have, and a stop would refuse the player every seed. Bug 945: it was left out without a word)
  const userLost = new Set<string>();
  let userFound: PyMap<UserLine[]> = new PyMap(), tied: string[] = [];
  const nameFacts = {
    which, keysMode, placement: front.placement, skulltulas: a.skulltulas as number, maps: w.maps, about: w.about, exits: w.exits,
    subAreas: w.subAreas, skulls: w.skulls, pots: w.pots, pieces: w.pieces, bosses: w.bosses, suns: w.suns, rutos: w.rutos,
  };
  const inputs: Inputs = {
    settings: a, spots: w.spots, maps: w.maps, skulls: w.skulls, pieces: w.pieces, bosses: w.bosses, boss_seen: w.bossSeen, suns: w.suns,
    rutos: w.rutos, pots: w.pots, placed: w.placed, every_skull: w.everySkull, which, keys_mode: keysMode, logic_now: front.logicNow,
    shield_shelf: front.shieldShelf, soil: w.soil, potTable, progression: raw.PROGRESSION as FS,
    lessonFlagged: world.lessonFlagged === null ? null : new FS(world.lessonFlagged), placement: front.placement,
  };
  t = clock();
  let made: ReturnType<typeof makeNeeds>;
  try {
    made = makeNeeds(raw, T, inputs, streams, (at: UserPoint) => {
      if (userFixed) {   // (the second go: the same seed, its lines found by the list the first wrote)
        userFound = userFixed;
        return userFixed;
      }
      const got = userFoundOf(C, rules, at, nameFacts as never, a.maps as number);
      userFound = got.found;
      for (const l of got.lost) userLost.add(l);
      tied = got.tied;
      return got.found;
    });
  } catch (e) {   // (the rule making's stops, placement 65's Songs: Off: main's SystemExit or SeedRetry)
    if (!(e instanceof NeedsStop)) throw e;
    const words = e.advise ? `${e.message} ${stopAdvice(which, !!a.event_chests, front.logicNow)}` : e.message;
    throw e.retry ? new SeedRetry(words) : new SeedStop(words);
  }
  ms.makeNeeds = clock() - t;

  // ---- prepare and place ----
  t = clock();
  // (Way 2's Triforce Hunt: no kind of spot kept from holding a piece; the hero hints prove against the hunt's goal,
  //  proveHero)
  const hunt = !!a.triforce && !!opts.triforceGoal;
  const prep = prepare(hunt ? { ...raw, TRIFORCE_NOT_YET: [], TRIFORCE_DROPS: [] } : raw, made, a, which, keysMode, draw, []);
  if (hunt) prep.args.goal = { item: C.str("TRIFORCE_ITEM"), need: Number(a.triforce_need) };
  const unrestricted = !!a.no_logic;
  prep.args.unrestricted = unrestricted;
  // (No Logic keeps the same two chests on the same junk as the logic does: owner 2026-12-23)
  if (unrestricted) {
    const held = prep.args.holds ?? new PyMap<FS>();
    prep.args.junkOnly = new PyMap([...C.list<string>("JUNK_ONLY"), ...EARLIER_MAP, ...SCENERY].filter((h) => held.has(h)).map((h) => [h, held.get(h)!]));
  }
  // (a shop opens its shelves again after a sale: two upgrades of one family there can be bought in one visit)
  if (made.place.shelves.size) {
    const shops = new Map<string, string[]>();
    for (const [h, [shop]] of made.place.shelves) shops.set(shop.key as string, [...(shops.get(shop.key as string) ?? []), h]);
    prep.args.familyOnce = [...shops.values()];
  }
  // Partial shops also run short of compatible filler when all 100 tokens move.
  const tightPool = !a.shops || (a.skulltulas === 3 && !a.shop_shelves);
  prep.args.tightTokens = tightPool && !a.no_logic && made.logic;
  if (a.hints && world.stoneLabels !== null) prep.args.required = new Set<string>();
  // ---- Exclude checks: the named spots kept to junk by the fill's own `holds` ----
  const excluded = opts.excludeChecks?.length ? excludeChecks(opts.excludeChecks, prep.args, prep.state, new Set(made.place.noWay.filter((h) => !SCENERY.includes(h)))) : null;   // (SCENERY: no doors open it)
  const excludedN = excluded?.took.length ?? 0;
  const fewer = (left: number): string => `Excluded checks: ${excludedN} checks are excluded, and only ${left} rupees and ammo take part for them to hold. Nothing written. Exclude fewer checks.`;
  if (excluded && excludedN > excluded.leftAny) throw new SeedStop(fewer(excluded.leftAny));
  // (too few by this arrangement's doors alone: the next one's, where a fill that fails is tried again too)
  if (excluded && excludedN > excluded.left && made.logic && which === 3 && a.event_chests) throw new SeedRetry(fewer(excluded.left));
  // (a fill that fails with checks excluded says so: they may be why)
  const excludedWords = excludedN ? ` (${excludedN} checks are excluded: with fewer excluded it may be made.)` : "";
  ms.prepare = clock() - t;
  t = clock();
  let placed: PlaceResult;
  try {
    placed = place(prep.rng, prep.args, prep.state);
  } catch (e) {
    if (!(e instanceof PlaceError)) throw e;
    const words = `${e.message}. Nothing written. ${stopAdvice(which, !!a.event_chests, made.logic)}${excludedWords}`;
    if (made.logic && which === 3 && a.event_chests) throw new SeedRetry(words);
    throw new SeedStop(words);
  }
  ms.place = clock() - t;
  // ---- after place ----
  t = clock();
  const P = made.place;
  let asPlaced = placed.gives;   // (each key still under its dungeon's name)
  const out = afterOrStop(() => afterPlace(C, {
    beforeSplit: () => {
      asPlaced = new PyMap(placed.gives);
      if (prep.args.required && placed.spheres)
        proveHero(prep.args, prep.state, placed.gives, !!a.progressive, startHeld(C, a.start as string[]));
      else if (hunt && placed.spheres) {   // (no hints: the same proof, for its count of pieces reached alone)
        prep.args.required = new Set<string>();
        proveHero(prep.args, prep.state, placed.gives, !!a.progressive, startHeld(C, a.start as string[]));
        prep.args.required = undefined;
      }
      // (Triforce Hunt with the logic: the pieces it reaches with every item placed are at least the required; a fill
      //  places them as it places the tokens, where the logic reaches, so this only stops a bug)
      if (hunt && placed.spheres && prep.args.goal && prep.args.goalReached !== undefined &&
          prep.args.goalReached < prep.args.goal.need)
        throw new SeedRetry(`Triforce Hunt: the logic reaches ${prep.args.goalReached} of the ${prep.args.goal.need} pieces required`);
    },
    spots: P.spots, gives: placed.gives, needs: made.needs, shelves: [...P.shelves.keys()], lessonOnly: P.lessonOnly.keys(), joined: P.joined,
    holds: prep.args.holds ?? new PyMap<FS>(), progression: prep.state.progression, loose: prep.args.loose, bossTags: P.bossTags.keys(),
    smallTags: P.smallTags.keys(), bosses: new Set(w.bosses.keys()), suns: new Set(w.suns.a), rutos: new Set(w.rutos.a), tbox: w.tbox,
    unrestricted: true, magic: !!a.magic, logic: made.logic, which, eventChests: !!a.event_chests, draw,
  }), which, !!a.event_chests, made.logic);
  ms.after = clock() - t;
  // (Exclude checks: an excluded spot holds junk, so no hero's proof can name it: a bug otherwise, not a stop)
  if (excluded && prep.args.required) for (const h of excluded.took)
    if (prep.args.required.has(h)) throw new Error(`Exclude checks: the excluded check ${h} is on the way of the hero`);
  // Compare the purchased item after dungeon owners have been split off.
  if (P.shelves.size) {
    const rows = [...P.shelves].map(([h, [shop]]) => ({
      h, shop: String(shop.key), item: out.gives.get(h)!, price: P.shelfPrices.get(h)!,
    }));
    const prices = separatePrices(rows, a.shops === 3, (raw.WALLETS as [number, FS][]).map(([max]) => max));
    rows.forEach(({ h, price }, i) => {
      if (price === prices[i]) return;
      const gift = P.gifts.get(h)!;
      gift.name = String(gift.name).replace(/\d+ rupees?$/, prices[i] + " rupees");
      P.spots.get(h)![5] = gift.name;
      P.shelfPrices.set(h, prices[i]);
    });
  }

  // ---- the drops main gives the pick-ups ----
  const drops = new PyMap<string>(), POT_AS = C.map<string>("POT_AS"), DUNGEON_ITEMS = C.list<string>("DUNGEON_ITEMS");
  let tiers: string[] = [];
  if (a.skulltulas) {
    for (const [h, item] of out.skullDrops) {
      if (!drops.has(h)) drops.set(h, POT_AS.get(item) ?? item);
      if (DUNGEON_ITEMS.includes(item) && out.owners.get(h) && drops.get(h) === item) drops.set(h, fmt(C.str("DUNGEON_PICKUP"), item, out.owners.get(h)!));
    }
    tiers = a.progressive ? skullTiers(C, out.skullDrops.values()) : [];
  }
  if (out.potDrops.size) {
    for (const [h, item] of out.potDrops) if (!drops.has(h)) drops.set(h, item);
    if (a.progressive) tiers = [...new Set([...tiers, ...skullTiers(C, out.potDrops.values())])].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  }

  // ---- the hints ----
  t = clock();
  let hints: Array<[string, string]> = [], stones: Array<[string, string, Pos]> = [];
  const pos2 = (m: Map<string, readonly unknown[]>): PyMap<[string, Pos]> => new PyMap([...m].map(([h, v]) => [h, [v[0] as string, v[1] as Pos]]));
  const giftsKA = new PyMap<[string, string]>([...P.gifts].map(([h, g]) => [h, [g.key as string, g.area as string]]));
  if (a.hints) {
    const hero = prep.args.required ? new Set<string>() : undefined;
    const checks = {
      spots: out.spots, gives: out.gives, owners: out.owners, skulls: pos2(w.skulls), able: P.able, skullDrops: out.skullDrops,
      pieces: pos2(w.pieces), heartDrops: out.heartDrops, pots: pos2(w.pots), potDrops: out.potDrops, gifts: giftsKA,
      shelfPlace: new PyMap([...P.shelves].map(([h, [shop]]) => [h, shop.place as Pos])), subAreas: w.subAreas,
    };
    const held = heldOf(C, checks, prep.args.required, hero);
    const truly = hero ? new Set<string>() : undefined;
    const had = heldOf(C, { ...checks, had: bossesHad(C, P.fights, w.bosses) }, prep.args.required, truly);
    const ends = finishesWithout(prep.args, prep.state, made, asPlaced, !!a.progressive, startHeld(C, a.start as string[]), {
      bridge: a.ganon_bridge as number, medallions: a.bridge_medallions as number, rewards: !!a.dungeon_rewards,
      medals: new Set(C.list<string>("REWARD_ITEMS").filter((i) => i.startsWith("Item_Medal_"))), temples: C.list<string>("STORY_TEMPLES"),
      first: a.open_forest ? [] : ["InsideTheDekuTree"], tower: TOWER_CHEST, arrowsAfter: C.map<string[]>("STORY_GIFTS").get("light_arrows")!,
      bossKey: a.boss_keys ? `${C.str("BOSS_KEY")}@InsideGanonCastle` : null,
    });
    const truth = { held: had, hero: truly, without: withoutAreas(C, had, P.fights, made.waits.inside, ends) };
    if (world.stoneLabels !== null) {
      const chosen = chooseHints(C, new PyRandom(fmt(C.str("HINT_RANDOM").replace("%d", "%s"), pyD(draw))), held,
        prep.state.progression.minus(startHeld(C, a.start as string[])), world.stoneLabels, !!a.progressive,
        undefined, undefined, undefined, hero, endingAsks(C, hunt, a.bridge_medallions as number), truth);
      hints = chosen.map((c) => [c.label, hintText(C, c.hint, !!a.progressive, !!a.keyrings, front.placement)]);
    }
    stones = stonePlaces(C, world);
  }
  ms.hints = clock() - t;

  // ---- the Tracker's rules and the spoiler's spheres ----
  t = clock();
  // The original tracker's fixed-size field can drop routes after key tags
  // are added. Way 2 reads whole lines. Keep the maker's limits unchanged.
  const trackerC = new Consts({ ...raw, CHECK_NEED: Number.MAX_SAFE_INTEGER });
  const tr = trackerRules(trackerC, {
    freeBridge: !!a.open_forest,
    freeCastle: !!a.open_forest,
    needs: made.needs, gives: out.gives, owners: out.owners, skullDrops: out.skullDrops, potDrops: out.potDrops, fights: P.fights,
    bosses: w.bosses, gifts: new PyMap<string>([...giftsKA].map(([h, [key]]) => [h, key])), shelves: [...P.shelves.keys()],
    soil: new Set(w.soil.a), took: a.skulltulas ? P.able : [], pots: [...w.pots.keys()], pieces: [...w.pieces.keys()],
    skullAsks: made.skullAsks, heartAsks: made.heartAsks, noWay: P.noWayHas,
  });
  const spheres = placed.spheres;
  const lines = made.logic && spheres ? sphereLines({
    spheres, spots: out.spots, gives: out.gives, skulls: w.skulls as never, skullDrops: out.skullDrops, pieces: w.pieces as never,
    heartDrops: out.heartDrops, bosses: new Set(w.bosses.keys()), suns: new Set(w.suns.a), rutos: new Set(w.rutos.a),
  }) : null;
  ms.tracker = clock() - t;

  // ---- the small text files ----
  t = clock();
  const shelfFlagList = shelfFlags(C, P.shelves.size, !!a.shop_shelves, front.shieldShelf, front.placement);
  let newGameFlag: string | null = null;
  if (a.pots) {
    try {
      newGameFlag = shelfFlags(C, P.shelves.size + 1, !!a.shop_shelves, front.shieldShelf, front.placement).pop()!;
    } catch (e) {
      if (!(e instanceof SeedStop)) throw e;
    }
  }
  const facts: SeedFacts = {
    seed, which, keysMode, placement: front.placement, logic: made.logic, settings: a as never, spheres,
    spots: out.spots, gives: out.gives,
    gifts: new PyMap([...P.gifts].map(([h, g]) => [h, [g.key as string, g.area as string, g.name as string]])),
    maps: new PyMap([...w.maps].map(([h, s]) => [h, [...s.a]])),
    userAges: new PyMap([...userFound].map(([h, rs]) => [h, rs.map((r) => r.ages)])),
    about: w.about as never, exits: w.exits as never, subAreas: w.subAreas as never, magicChest: P.magicChest, triforceWas: prep.triforceWas, wasThere: P.wasThere,
    skulls: new PyMap([...w.skulls].map(([h, s]) => [h, [s[0], s[1], s[2]]])), able: P.able, drops,
    pots: pos2(w.pots), pieces: pos2(w.pieces), bosses: w.bosses, suns: new Set(w.suns.a), rutos: new Set(w.rutos.a),
    skullDrops: out.skullDrops, heartDrops: out.heartDrops, potDrops: out.potDrops, owners: out.owners,
    shelves: new PyMap([...P.shelves].map(([h, [shop]]) => [h, [(shop.areas as string[])[0], shop.place as Pos, shop.ages as string]])),
    ...(a.dungeon_rewards ? { bossPlaces: w.bossPlaces as never } : {}),
    holeMarks: holeMarks(C, world), shelfFlag: new PyMap([...P.shelves.keys()].map((h, i) => [h, shelfFlagList[i]])), newGameFlag,
    ringCounts: P.ringCounts, behind: P.behind, fights: P.fights,
    bridge: { mode: a.ganon_bridge as number, medallions: a.bridge_medallions as number }, hints, stones, skullTierList: tiers, needs: made.needs,
    tneeds: tr.tneeds, rows: { skull: new PyMap(tr.rows.skull), pot: new PyMap(tr.rows.pot), piece: new PyMap(tr.rows.piece) },
    soil: new Set(w.soil.a), atlas: tables.atlas, noWay: P.noWayHas,
    wayFacts: { day: !!a.skulltulas_day, soil: !!a.soil_bottle, songs: !!a.songs, quests: !!a.quests, smallKeys: keysMode !== 0, bossKeys: !!a.boss_keys,
      maps: !!a.maps, scrubs: !!a.scrubs, bosses: !!a.boss_shuffle, pots: !!a.pots, scarecrow: !!a.free_scarecrow },
  };
  const stamp = seedStamp(C, front.stampArgs as unknown as StampArgs, seed, front.whichAtStamp, keysMode, front.logicNowAtStamp, front.placement);
  const files = seedTextFiles(trackerC, facts, lines, stamp, !!opts.crlf);
  // (the stamp's file says Way 2's own options as the decisions' stamp does)
  const excludeStamp = excludedN ? ` exclude ${excludedN}` : "";
  if (excludeStamp && files["rando_stamp.txt"] != null)
    files["rando_stamp.txt"] = files["rando_stamp.txt"].replace(/(\r?\n)*$/, "") + excludeStamp + (opts.crlf ? "\r\n" : "\n");
  ms.files = clock() - t;

  const decisions: Decisions = {
    stamp: stamp + (opts.giftsOut?.length ? " gifts out " + [...opts.giftsOut].sort().join(",") : "") + (hunt ? " pieces anywhere" : "") + excludeStamp, draw: pyD(draw), logic: made.logic, gives: pairs(out.gives),
    shelfPrices: pairs(P.shelfPrices), fairyPrices: pairs(fairyCost),
    behind: pairs(P.behind), fights: pairs(P.fights), owners: pairs(out.owners),
    skullDrops: pairs(out.skullDrops), heartDrops: pairs(out.heartDrops), potDrops: pairs(out.potDrops),
    hints, spheres, sphereLines: lines,
    tneeds: [...tr.tneeds].map(([h, r]) => [h, ruleText(r)]),
    tracker: Object.fromEntries(Object.entries(tr.rows).map(([kind, rows]) => [kind, (rows as Array<[string, Rule | null]>).map(([h, r]) => [h, ruleText(r)])])),
  };
  // (17029-17037: the lines found by the list written; another finding, or a tied line, wants the second go)
  let again: PyMap<UserLine[]> | undefined;
  if (!userFixed) {
    const [now, lost] = userRulesFound(rules.filter((r) => !userLost.has(r.line)), userNames(splitlines(files["checks.txt"] ?? "")));
    const byHash = (m: PyMap<UserLine[]>): string => JSON.stringify([...m].map(([h, rs]) => [h, rs.map((r) => r.line)]).sort());
    if (tied.length || byHash(now) !== byHash(userFound)) again = now;
    for (const l of lost) userLost.add(l);
  } else {
    // (no name hangs on what lies where, so the second list gives every line the check the first did. Were that to end, it is said)
    const names = userNames(splitlines(files["checks.txt"] ?? ""));
    for (const [h, rs] of userFixed) for (const x of rs) if (ruleId(x) === undefined && names.get(userRuleKey(x.area, x.name)) !== h) userLost.add(x.line);
  }
  return {
    giftIds: [...pageGiftIds(C, facts)],
    again, tied: tied.length ? tied : undefined,
    ...(userLost.size ? { userLost: [...userLost] } : {}),
    ...(excluded ? { excluded: { took: excluded.took, ignored: excluded.ignored } } : {}),
    outcome: "made", decisions, files, progression: [...prep.state.progression.a].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)), user: [...userFound].map(([h, rs]) => [h, rs.map((r) => r.line)]),
  };
}
export type { Spot };
