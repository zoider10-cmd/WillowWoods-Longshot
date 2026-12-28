import { pickupReceived } from "./pickmarks.ts";
// The Checks page and the spoiler (plan step 7), in this mod's page of the Mods tab: the seed's checks by area, each
// done or not and in or out of logic, and the spoiler behind a question. Made from the small text files the worker's
// makeSeed writes for the seed (checks.ts readChecks: the willow-woods mod's seed_to_mod.py read_seed, the same
// fields), kept with the profile (storage.profile, PAGE_KEY) when the seed is made; a seed in force with none kept (made
// before this page) is made again in a worker of its own, the same seed for the same number and settings.
//
// What the owner sees is the willow-woods mod's Checks page (its src/checklist.tsx): the whole game's count, the checks
// in logic now, the Show row, an area per row that opens its checks, each check "Done", "In logic", "After temples" or
// "-", its help the logic's words and the Ocarina Atlas's way. The areas' maps and Go there are the tracker's (tracker.tsx,
// goto.ts). Not here yet: junk marks, the
// hints, doors, bosses and dungeon items (their settings are cut off in this mod).
//
// What is done is the save's own record (never what a check gives): a chest's flag IsTreasureBoxOpen.<its hash in
// decimal>, a shelf's "still for sale" flag put out or the save's record of it bought (shopsales.ts), a gift its item
// given near it (the mod's record with the save slot), anything else its placement flag.

import { flags, state, update } from "longshot/game";
import { heardNow, startHeard } from "./heard.ts";
import { CHECK_WORDS_LABEL } from "./seedwords.ts";
import { checked, checksReset, granted, held } from "longshot/items";
import { LAKE_SPOT, LAKE_TAKEN } from "./lake.ts";
import { profile } from "longshot/storage";
import { keepRecord, recordOf, saveLoaded, saveTaken } from "./saveseed.ts";
import { onceKnown, seedUpdate } from "./seedplay.ts";
import { inFinale } from "./finale.ts";
import { tellGot } from "./gotnotice.ts";
import { renderer } from "longshot/gfx";
import { Box, Icon, mount, Text, useEffect, useGame, useMemo, useState } from "longshot/ui";
import { Button, Column, Fact, Field, Link, Note, Progress, Row, Section } from "longshot/ui/kit";
import player from "longshot/player";
import { trackerKey } from "./trackerkey.ts";
import time from "longshot/time";
import log from "longshot/log";
import { workerFile } from "./maker.ts";
import { nativeItemEligible } from "longshot/items";
import { bottleState, LETTER } from "./bottles.ts";
export { BOTTLE_BY_SAVE, bottleBySave } from "./bottles.ts";
import { ask, seedJob } from "./seedjobs.ts";
import { sendWorld } from "./worldstore.ts";
import { LOST_AGAIN, meterCount, trackerItemCount } from "./meter.ts";
import { shelfDone, shelfTicks, watchShelves } from "./shopsales.ts";
import { pedestalDone } from "./pedestal.ts";
import { DREAM_REASONS, bagIsLent, inDream } from "./dream.ts";
import { isPotCheck } from "./pots.ts";
import { potDone, potTicks } from "./potplay.ts";
import { PIECE_GIFT, TRIFORCE_ITEM, seedItemOf } from "./triforce.ts";
import { modelSeedItem } from "./models.ts";
import { checkSteps, shelvesInOrder, storePage, loadPage, byArea, checkLabel, chestFlag, chestGives, giftFor, giftNotice, givenFlag, givesItem, holdsOf, isGift, ownedIsTaken, plainChests, progressiveSeed, seedBosses, seedRings, progressiveSpoiler, readChecks, readHints, spoilerBlocks, spoilerParts, utf8Bytes, numberedShelves, spotFlags, SPOT_GIVEN_FLAGS, type Area, type Check, type Hint, type PageFiles } from "./checks.ts";
import { inLogic, LOGIC_ITEMS, MEDALLIONS, STORY_TEMPLES, TEMPLE_SCENES, TOKEN_ITEM, type Have, type Logic } from "./rules.ts";

/** storage.profile's key: { seed, st, fp, files } of the seed made last (one kept: a new seed takes its place). */
export const PAGE_KEY = "page";
const GIFTS_KEY = "gifts";   // (storage.save: the gifts done in this slot)

export interface Kept { seed: number; st: string; fp: string; files: Record<string, string | null> }

/** Whether a kept page is the seed's: its number, settings and data the same. */
export function keptFits(v: unknown, seed: number, st: string, fp: string): v is Kept {
  if (!v || typeof v !== "object") return false;
  const k = v as Partial<Kept>;
  return k.seed === seed && k.st === st && k.fp === fp && !!k.files && typeof k.files === "object";
}

/** Keeps the page's files of a seed just made (main.ts make()): read at the next start, when it is in force. */
export function keepPage(seed: number, st: string, fp: string, files: Record<string, string | null> | undefined): void {
  if (!files) return;
  try {
    storePage(profile, { seed, st, fp, files });
    log.info(`checks: the page of seed ${seed} kept (${Object.values(files).reduce((n, t) => n + (t?.length ?? 0), 0)} bytes)`);
  } catch (e) {
    log.warn(`checks: the page of seed ${seed} not kept: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// ---- the page's state ----

let areas: Area[] = [];
let all: Check[] = [];
let gifts: Check[] = [];
let spoiler: string[] = [];
let holds = new Map<string, string>();   // (what each check holds: the tracker's "Holds", shown only when asked)
// (the seed's starting items as the meter reads them, pipe.ts startItems: [name, ammo, count], for a magic gift's step)
let startMagic: [string, string | null, number][] = [];
let progressive = false;   // (the seed's Progressive items: a list names a family's find "Progressive <Item>", checks.ts listWords)
let keyRings = false;      // (the seed's Key rings: a dungeon's small keys are one item)
let hints: Hint[] = [];
let heardHints: Hint[] | null = null;   // (the hints heard, worked out again when a stone is heard or a save loaded)
let why = "No seed is in force yet: the page shows its checks once a seed is made and the game restarted.";
const done = new Set<string>();
const giftsDone = new Set<string>();
let version = 0;
const areaVersion = new Map<string, number>();
const bumpArea = (area: string): void => { areaVersion.set(area, (areaVersion.get(area) ?? 0) + 1); };

// (the willow-woods page's pacing: a few reads a frame, each frame's reads stopped once their time is spent)
const PER_FRAME = 8;
const PLACES_A_CALL = 64;
const LOOK_MS = 1;
const LOGIC_PER_FRAME = 16;   // (24 until 2026-12-12: the Still needs parts cost more a check, and 24 went over 4 ms on the first pass)
const LOGIC_FRESH = 8;   // (of them, rules worked out and not known from the pass: they are what costs, and a clock that stands still, as mod test's, ends no frame)
const LOGIC_MS = 0.5;
/** The areas whose row the Checks page draws: all from the menu's first opening on, until then some more a frame. */
let rowsMade = 0, idle = 0;
const ROWS_A_FRAME = 2, IDLE_FRAMES = 40;
let next = 0;
// (the checks only their place's mark tells, in the sweep's order; how many this round has passed, and has the marks of)
let places: Check[] = [];
let placesPassed = 0, placesRead = 0;
let nextItem = 0;
const counts = new Map<string, number>();
const templesDone = new Set<string>();
let nocturnePlayed: boolean | null = null;
const logic = new Map<string, Logic>();
let inputs = 0, logicFor = -1, logicAt = 0;
const logicMoved = new Set<string>();
let tokenSteps: number[] = [];

const readCapacity = () => readFlag("PlayerStatus.MPMax");

function readFlag(name: string): number | null {
  try { return flags.has(name) ? flags.get(name) : null; } catch { return null; }
}

/** The rules' "T<n>" thresholds, highest first. */
export function tokenThresholds(rules: readonly (string | undefined)[]): number[] {
  const at = new Set<number>();
  for (const r of rules) if (r) for (const m of r.matchAll(/(?:^|[,/])T(\d+)(?=$|[,/])/g)) at.add(Number(m[1]));
  return [...at].sort((a, b) => b - a);
}

/** An item's count as the rules can tell it: 1 or 0, the tokens the highest threshold reached. */
export function logicCount(item: string, n: number, steps: readonly number[]): number {
  if (item !== TOKEN_ITEM) return n > 0 ? 1 : 0;
  for (const t of steps) if (n >= t) return t;
  return 0;
}

let letterDelivered = false;
let lastBottles: ReturnType<typeof bottleState> | undefined;
/** Whether a rule of the seed asks for medallions (Ganon's bridge by medallions): read only then. */
let medallionsAsked = false;
/** The checks that hold what can be lost again (meter.ts), by that item, and whether one of them is done. */
let givenBy = new Map<string, string[]>();
const wasFound = (given: string): boolean => givenBy.get(given)?.some((id) => done.has(id)) ?? false;
/** The same asked of the save now, not of the Tracker's last round (which can still be another save's). */
export const foundNow = (given: string): boolean => all.some((c) => holds.get(c.id) === given && isDone(c));

let itemsToRead = LOGIC_ITEMS.length + PER_FRAME;   // (until every item was read once in play since the last load)
function readItems(): void {
  // (in a boss dream the counts stay as they were read before it. A save loaded in the museum is read once, its bag still
  //  Link's own; one loaded in the middle of a fight shows the lent bag alone, so nothing counts until he wakes: dream.ts)
  if (itemsToRead <= 0 && inDream()) return;
  if (bagIsLent()) { if (counts.size) { counts.clear(); inputs++; } return; }
  try { const s = state(); if (s.mode === "play" && !s.loading) itemsToRead -= PER_FRAME; } catch { /* not in play */ }
  for (let k = 0; k < PER_FRAME; k++, nextItem = (nextItem + 1) % LOGIC_ITEMS.length) {
    const item = LOGIC_ITEMS[nextItem];
    if (item === LETTER) continue; // sampled with the bottle in the same frame
    let n = 0;
    try {
      if (item === "Item_Bottle") {
        const b = bottleState(readFlag, held, nativeItemEligible, lastBottles);
        lastBottles = b;
        if ((counts.get(LETTER) ?? 0) !== Number(b.letter) || letterDelivered !== b.delivered) {
          counts.set(LETTER, Number(b.letter));
          letterDelivered = b.delivered;
          inputs++;
        }
        n = Number(b.usable);
      } else if (item === "Item_Bottle_Milk") {
        // The full-progression rule tracks the pickup even after drinking it.
        n = readFlag("IsGet.Item_Bottle_Milk") ?? 0;
      } else n = trackerItemCount(item, readCapacity, held, readFlag, wasFound);
    } catch { n = 0; }
    n = logicCount(item, n, tokenSteps);
    if ((counts.get(item) ?? 0) !== n) { counts.set(item, n); inputs++; }
  }
  if (nextItem < PER_FRAME) {
    if (medallionsAsked) for (const m of MEDALLIONS) {
      let n = 0;
      try { n = Number((held(m) ?? 0) > 0); } catch { /* (not readable: none) */ }
      if ((counts.get(m) ?? 0) !== n) { counts.set(m, n); inputs++; }
    }
    STORY_TEMPLES.forEach((t, i) => {
      const flag = readFlag(TEMPLE_SCENES[i]);
      const is = flag === 1;
      if (t === "ShadowTemple") {
        const scene = readFlag("HavePlayedEvent.Dm_MelodyGet_Shadow");
        const played = flag === null || scene === null ? null : scene === 1;
        if (nocturnePlayed !== played) { nocturnePlayed = played; inputs++; }
      }
      if (is !== templesDone.has(t)) { if (is) templesDone.add(t); else templesDone.delete(t); inputs++; }
    });
  }
}

const keyCounts = new Map<string, { got: number; all: number }>();
const have: Have = {
  // Handing over the letter opens access permanently, but removes it from Items.
  count: (item) => item === LETTER && letterDelivered ? 1 : counts.get(item) ?? 0,
  keys: (dungeon, boss) => {
    const k = `${dungeon}:${boss ? "B" : "K"}`;
    let had = keyCounts.get(k);
    if (!had) {
      let got = 0, n = 0;
      for (const c of all) if (c.key && c.key.dungeon === dungeon && c.key.boss === boss) { n++; if (done.has(c.id)) got++; }
      had = { got, all: n };
      keyCounts.set(k, had);
    }
    return had;
  },
};

/** A check's answer in one pass, worked out once for each rule with its story wait: a seed's checks share a few hundred
 *  rules, and inLogic's answer is the rule's, the wait's and what is held (which is one pass's: `inputs`). Kakariko's
 *  are worked out each: two of its chests answer by their own id (rules.ts inLogic, bug 131). `seen` is the pass's. */
export function logicOnce(seen: Map<string, Logic>, c: { rule?: string; after?: readonly string[]; folder?: string }, work: () => Logic): Logic {
  if (!c.rule || c.folder === "KakarikoVillage") return work();
  const key = c.after?.length ? `${c.rule}\n${c.after.join(",")}` : c.rule;
  let l = seen.get(key);
  if (!l) { l = work(); seen.set(key, l); }
  return l;
}
const logicSeen = new Map<string, Logic>();

/** Whether a missing bottle is said to be King Zora's to make (rules.ts Have.letterBottle): the Letter held and not shown, no
 *  bottle, and he can be reached, by the rule the seed maker goes by too: the Zoras' diving game's (logic/src/rules.ts
 *  countedAs). A page without that check (Quest Rewards off) cannot tell: false. */
function letterMakesBottle(): boolean {
  if (letterDelivered || !counts.get(LETTER) || counts.get("Item_Bottle")) return false;
  const c = all.find((x) => x.folder === "ZoraDomain" && x.name === "The Zoras' diving game");
  return !!c && inLogic(c.rule, c.after, have, templesDone, c.folder, c.id, nocturnePlayed).state === "in";
}

/** One frame's part of a logic pass over `n` checks, from `at`: `one` answers a check, and says
 *  whether it worked the answer out afresh. Where the next frame goes on. */
export function logicPart(at: number, n: number, one: (i: number) => boolean, now: () => number = time.now): number {
  const end = Math.min(n, at + LOGIC_PER_FRAME), t0 = now();
  for (let i = at, fresh = 0; i < end; i++) {
    if (one(i)) fresh++;
    if (fresh >= LOGIC_FRESH || now() - t0 > LOGIC_MS) return i + 1;
  }
  return end;
}

function logicStep(): void {
  if (inputs !== logicFor) { logicFor = inputs; logicAt = 0; logicSeen.clear(); have.letterBottle = letterMakesBottle(); }
  if (logicAt >= all.length) return;
  logicAt = logicPart(logicAt, all.length, (i) => {
    const c = all[i];
    let fresh = false;
    const was = logic.get(c.id), l = logicOnce(logicSeen, c, () => { fresh = true; return inLogic(c.rule, c.after, have, templesDone, c.folder, c.id, nocturnePlayed); });
    logic.set(c.id, l);
    if (!was || was.state !== l.state || was.words !== l.words) logicMoved.add(c.area);
    return fresh;
  });
  if (logicAt >= all.length) logicSeen.clear();
  if (logicAt >= all.length && logicMoved.size > 0) {
    for (const a of logicMoved) bumpArea(a);
    logicMoved.clear();
    version++;
  }
}

/** Whether a boss's reward was had: each stone and medallion comes from its ending alone and stays Link's, so once he holds
 *  it. While his bag is not his own (dream.ts) as it was before. */
function rewardHad(id: string, item: string): boolean {
  if (bagIsLent() || inDream()) return done.has(id);
  try { return (held(item) ?? 0) > 0; } catch { return done.has(id); }
}
/** Whether the save has a check done (never what it gives). */
export function isDone(c: Check): boolean {
  if (c.reward) return rewardHad(c.id, c.reward);
  if (c.id === LAKE_SPOT && readFlag(LAKE_TAKEN) === 1) return true;
  if (c.pedestal) return pedestalDone();
  // (Pot shuffle: the save's record of the pots done, potplay.ts; a pot's own place reads broken only until it comes back)
  if (isPotCheck(c)) return potDone(c.id);   // (Shuffle the Master Sword: the save's record of the first trip's item, pedestal.ts)
  if (c.shelf) return shelfDone(c.id) || readFlag(c.shelf.flag) === 0;   // (its flag is the game's, which raises it again: bug 800)
  if (isGift(c) && c.gift) return giftsDone.has(c.id);
  const flag = chestFlag(c);
  if (flag !== null) { const v = readFlag(flag); if (v !== null) return v === 1; }
  if (pickupReceived(c.id)) return true;
  try { return flags.placement(c.id) === true; } catch { return false; }
}

/** Whether no flag of the check's own tells it (isDone's last line): its place's mark in the save does. */
const byPlace = (c: Check): boolean =>
  !c.reward && c.id !== LAKE_SPOT && !c.pedestal && !isPotCheck(c) && !c.shelf && !(isGift(c) && c.gift) && chestFlag(c) === null;

/** Reads the marks of the round's next places in one call: asked one at a time, Longshot walks the game's whole list of
 *  places for each it has not among its last 64, and a round has more (test/placemarks.test.ts). */
function readPlaces(): void {
  const part = places.slice(placesRead, placesRead + PLACES_A_CALL);
  placesRead += part.length;
  let marks: (boolean | null)[] | null = null;
  try { marks = flags.placements(part.map((c) => c.id)); } catch { marks = null; }
  part.forEach((c, i) => mark(c, marks ? marks[i] === true || pickupReceived(c.id) : isDone(c)));
}

const look = (c: Check): void => mark(c, isDone(c));
function mark(c: Check, now: boolean): void {
  if (now === done.has(c.id)) return;
  if (now) done.add(c.id); else done.delete(c.id);
  version++;
  bumpArea(c.area);
  if (c.key) { keyCounts.clear(); inputs++; }
}

function step(): void {
  watchReading();
  if (!all.length) return;
  const t0 = time.now();
  for (let k = 0; k < PER_FRAME; k++) {
    if (next === 0) placesPassed = placesRead = 0;   // (a new round)
    if (all[next] !== places[placesPassed]) look(all[next]);
    else if (placesPassed++ === placesRead) readPlaces();
    next = (next + 1) % all.length;
    if (time.now() - t0 > LOOK_MS) break;
  }
  readItems();
  const busy = logicAt < all.length || inputs !== logicFor;
  logicStep();
  // (the page's rows, a few a frame once the first logic pass and some frames without one are over, and in no frame that
  //  works on one: Checks)
  if (!busy && rowsMade < areas.length && ++idle > IDLE_FRAMES) rowsMade += ROWS_A_FRAME;
}

// (Longshot #3612's events, in rt-main-46a4285de: a check the placement watch sees is looked at in its frame, not when
//  the paced sweep comes round to it; a new baseline (a save loaded) starts the sweep again from the first. The watch is
//  on already for `granted`, so it costs nothing more. flagsChanged is not used: it reads every listed flag every
//  frame, more than the sweep's eight. The sweep stays for the checks a flag of their own tells.)
let byId: Map<string, Check> | null = null;
function checkOf(id: string): Check | undefined {
  if (!byId || byId.size === 0) byId = new Map(all.map((c) => [c.id, c]));
  return byId.get(id);
}
function onChecked(e: { id: string; resets: boolean }): void {
  if (!all.length || e.resets) return;
  const c = checkOf(e.id);
  if (c && chestFlag(c) !== null) chestOpened.set(c.id, time.now());   // (its item's grant is the chest's, chestTook)
  if (c) look(c);
}
// (a shelf and a pot have no such event: their own records tell, as each is written. Bug 1225)
const lookNow = (id: string): void => { const c = checkOf(id); if (c) look(c); };
shelfTicks.push(lookNow);
potTicks.push(lookNow);

// ---- a chest's item is no gift ----
// A chest's item reaches Link as a scene's hand-over does: a grant of the game's own with the reason "event" (Longshot's
// docs/dev/reference/items.md: "granted 1 x Item_Dungeon_SmallKey (event)" from a Kokiri chest). So a chest opened
// within 60 m of a gift not done that holds the same item ticked that gift, and at a Great Fairy or a lesson the tick
// sets the scene's completion flag: the scene never gave its item (the Ice Cavern's chest starts Sheik's lesson 1.3 m
// from it; 20 gifts have a chest within 60 m). A grant is the chest's when Link stands at a chest of the page that
// holds the item and is being opened: closed still, or told opened a moment ago (which of the grant and the chest's
// flag comes first is not known). One chest explains one grant, so the lesson's own after it is ticked.
const CHEST_NEAR = 4;   // (metres from the chest's place: Link opens it from a step away)
const CHEST_OPENED_MS = 15000;
let chestList: Check[] | null = null;
const chestOpened = new Map<string, number>();   // (a chest told opened in this session: when, time.now())
const chestPaid = new Set<string>();             // (the chests that explained a grant already)

function chestTook(item: string, map: string | null, link: { x: number; y: number; z: number } | null): Check | null {
  if (!map || !link) return null;
  const folder = map.split("_")[0];
  chestList ??= all.filter((c) => chestFlag(c) !== null);
  const now = time.now();
  for (const c of chestList) {
    if (c.folder !== folder || c.face.length !== 3 || chestPaid.has(c.id)) continue;
    if (Math.hypot(c.face[0] - link.x, c.face[1] - link.y, c.face[2] - link.z) > CHEST_NEAR) continue;
    if (!chestGives(holds.get(c.id), item, progressive)) continue;
    const at = chestOpened.get(c.id);
    // (a chest open since before, in an earlier session or far back in this one, gives nothing now)
    if (!(at !== undefined && now - at <= CHEST_OPENED_MS) && readFlag(chestFlag(c)!) === 1) continue;
    chestPaid.add(c.id);
    return c;
  }
  return null;
}

// The Treasure Chest game's chests stand in the Market's own map and are none of the page's, so chestTook knows none of
// them: a losing one's green rupee ticked a Bowling prize 50 m away, or the Triforce Piece it holds (bug 1153). Nobody gives a gift in that house. Its door is at x -61, its rooms go on
// west of it to -132 (read in the map); the page's westernmost gift of the Market is Bowling's, at -25.
const inChestGame = (map: string | null, link: { x: number } | null): boolean => map === "Market_Child" && !!link && link.x < -61;

// Content bool flags persist across slot changes. Restore lesson completion
// only from the save being loaded and notify again on each actual gift.
let syncLessons: ((done: ReadonlySet<string>) => void) | undefined;
let marked: ReadonlySet<string> = new Set();   // (the lessons and fountains with a mark of ours, in every seed that shuffles them)
let told: ReadonlySet<string> = new Set();     // (those of them whose flag says the item came: songs.ts lessonTold)
/** `sync`: the lessons' and fountains' marks set by the gifts done; `ids`: those gifts; `tell`: those the look may tick. */
export function trackLessons(sync: (done: ReadonlySet<string>) => void, ids: readonly string[] = [], tell: readonly string[] = []): void {
  syncLessons = sync;
  marked = new Set(ids);
  told = new Set(tell);
  sync(giftsDone);
}

/** `back`: the records of the save played are back (standstill.ts): what was seen of its chests and scenes stands. */
function loadGifts(back = false): void {
  if (!back) { chestOpened.clear(); chestPaid.clear(); }   // (another save: its chests may be closed again)
  lastBottles = undefined;
  itemsToRead = LOGIC_ITEMS.length + PER_FRAME;
  letterDelivered = false;
  counts.delete(LETTER);
  counts.delete("Item_Bottle");
  inputs++;
  giftsDone.clear();
  try {
    const v = recordOf(GIFTS_KEY);
    if (Array.isArray(v)) for (const id of v) if (typeof id === "string") giftsDone.add(id);
  } catch (e) { log.warn(`checks: the slot's gifts could not be read: ${e}`); }
  // (a save that got a giftOnce gift's item before the record)
  //  (not by an item the game gives out itself, checks.ts GAME_GIVES: milk bought or the story's sword is no gift taken)
  for (const g of gifts) if (g.giftOnce && !giftsDone.has(g.id) && ownedIsTaken(g.gift!) && readFlag(`IsGet.${g.gift}`) === 1) giftsDone.add(g.id);
  syncLessons?.(giftsDone);
  if (!back) { spotSeen.clear(); lookAtSpots(); }
  version++;
  if (!back) stood = null;
  lookBack();
}

// ---- a save newer than our notes (bug 684) ----
// A save's own flags can be up to 10 s newer than our notes in it: a gift's scene played, its tick (its Piece, a
// lesson's mark) lost. So once after a load the gifts not ticked are asked of the game (checks.ts givenFlag) and ticked;
// nothing is given but a dungeon's key never given (giftAgain). A wrong tick can lose a gift, and the game before's flags
// can stand for a while after a load: read after BACK_AFTER seconds of unbroken play, and again BACK_AGAIN later. Not
// ticked: an item Link never got (IsGet 0); a lesson or a fountain with our mark (a played scene's flag may come before the
// hand-over, and twice is better than never) but the two whose own flag comes after it (`told`, bug 950), and those only
// when the flag stood at the first moment of play after the load and ever since (`stood`): one that a lesson begun since
// then set is left to its item; a save that named no seed (its gifts may have been the game's own).
const BACK_AFTER = 3, BACK_AGAIN = 0.75;
let settled = 0;   // (seconds of play; -1: this load's look is over)
let seenGiven: Set<Check> | null = null;
/** The told lessons whose flag is set since the load's first moment of play; null: none yet. A wait begun anew by a scene
 *  or a load screen does not ask again: the flag may be that scene's. */
let stood: Set<Check> | null = null;
function lookBack(): void { settled = 0; seenGiven = null; }
/** Whether the save says Link never got the item: the game's flag names it as the pouch does (Item_GlassTruth is
 *  Armor_GlassTruth, Item_HeavyBoot Armor_Adult_HeavyBoot). Not told of an upgrade: a lower one may have come. */
function neverGot(g: Check): boolean {
  if (g.upgrade !== undefined) return false;
  const own = g.gift!.replace(/^(Item|Obj(_Armor)?|TBox)_/, "");
  return [g.gift, "Armor_" + own, "Armor_Adult_" + own, "Weapon_" + own].some((n) => readFlag("IsGet." + n) === 0);
}
const unticked = (): Check[] => gifts.filter((g) => {
  const flag = giftsDone.has(g.id) || (marked.has(g.id) && !stood?.has(g)) ? undefined : givenFlag(g);
  return !!flag && readFlag(flag) === 1 && !neverGot(g);
});
/** Called for each gift ticked again. */
export const giftAgain: ((id: string) => unknown)[] = [];
function giftsBack(e: { dt: number }): void {
  if (settled < 0 || !gifts.length || saveTaken()) return;
  const now = state();
  if (now.mode !== "play" || now.loading) { lookBack(); return; }
  const set = (g: Check): boolean => { const flag = givenFlag(g); return !!flag && readFlag(flag) === 1; };
  if (!stood) stood = new Set(gifts.filter((g) => told.has(g.id) && set(g)));
  else for (const g of stood) if (!set(g)) stood.delete(g);
  settled += Math.min(e.dt || 1, 1 / 60);
  if (settled < BACK_AFTER) return;
  if (!seenGiven) { seenGiven = new Set(unticked()); return; }
  if (settled < BACK_AFTER + BACK_AGAIN) return;
  const back = unticked().filter((g) => seenGiven!.has(g));
  settled = -1;
  if (!back.length) return;
  for (const g of back) giftsDone.add(g.id);
  syncLessons?.(giftsDone);
  try { keepRecord(GIFTS_KEY, [...giftsDone]); } catch (e2) { log.warn(`checks: the gifts' record not kept: ${e2}`); }
  // (ticked alone in the finale: a death there empties the notes, and each gift's key was given long ago. finale.ts)
  const give = inFinale(now.map) ? [] : giftAgain;
  for (const g of back) try { look(g); for (const f of give) f(g.id); } catch (e3) { log.warn(`checks: ${e3}`); }
  log.info(`checks: ticked again, taken in this save and missing in its notes: ${back.map((g) => g.name).join("; ")}`);
}

// (how the game gives a gift's item: anything but a pick-up, a sale, an item's own use or a boss dream's exchange)
const NOT_GIFT = new Set(["pickedUp", "bought", "sold", "used", "putBack", "borrowed", "broke", ...DREAM_REASONS]);

/** Whether a grant may be a character's gift: the game's own (a mod's grant is none: the willow-woods mod's gifts.ts
 *  takes only e.mod === null), not picked up, bought or the like. */
export function mayBeGift(e: { mod: string | null; reason: string }): boolean {
  return e.mod === null && !NOT_GIFT.has(e.reason);
}

// (the same-spot flags seen set at an earlier look, a load or a grant before this one: such a prize was paid before
//  this grant, whatever the order of a hand-over and its flag inside one scene, checks.ts atSpot `given`)
const spotSeen = new Set<string>();
function lookAtSpots(): void {
  for (const f of SPOT_GIVEN_FLAGS) { if (readFlag(f) === 1) spotSeen.add(f); else spotSeen.delete(f); }
}
const givenBefore = (flag: string): boolean => spotSeen.has(flag) && readFlag(flag) === 1;

type Got = { item: string; count: number; mod: string | null; reason: string; currentSave?: boolean };
/** What tells whose a grant is, as it was when it came. */
interface Scene { map: string | null; age: string | null; moatEvent: boolean; position: { x: number; y: number; z: number } | null;
  chest: Check | null; given: ReadonlySet<string> }
function sceneOf(got: Got): Scene {
  let map: string | null = null, age: string | null = null;
  try { const current = state(); map = current.map; age = current.age ?? null; } catch { map = null; }
  let moatEvent = false;
  if (map === "HyruleField_Child" && got.reason === "event") {
    try { moatEvent = flags.enumValue("Step_DoorOfTime") === "Step04"; }
    catch { /* Without story evidence keep the normal proximity check. */ }
  }
  const position = player.state()?.position ?? null;
  return { map, age, moatEvent, position, chest: chestTook(seedNameOf(got.item), map, position), given: new Set([...spotSeen].filter(givenBefore)) };
}
// (a copy of ours: the seed's name of it; a chest's model of ours: the dungeon item it stands for, which the chest
//  is known to hold, so the chest explains it, chestTook, and not the next grant beside it)
const seedNameOf = (item: string): string => modelSeedItem(seedItemOf(item));

/** A grant: a gift ticked when it is one, and the notice naming its item shown (its text, else null). Exported for the
 *  fake test: the fake game makes no grant of the game's own. */
export function onGranted(got: Got): string | null {
  // (an item of another save, one being loaded or left: no gift of the save played, and its record not written)
  if (!gifts.length || got.mod !== null || got.currentSave === false) return null;
  let words: string | null = null;
  // (nothing given in a boss dream is a gift, a scene's hand-over there neither: dream.ts)
  const scene = mayBeGift(got) && !inDream() ? sceneOf(got) : null;
  // (while the save's records are away, standstill.ts, the list of the gifts done is empty: every gift of old would be a new
  //  one, and its key given, or one of the dungeon's taken. Judged once the list is known, by the scene as it is now)
  onceKnown(() => { words = grantedNow(got, scene); });
  lookAtSpots();
  return words;
}

function grantedNow(got: Got, scene: Scene | null): string | null {
  const e = { ...got, item: seedNameOf(got.item) };
  // (a line when a gift not done gives this item and the grant is not taken for it: what the game reports for a gift's
  //  rupees or Piece of Heart, seen in the game, verified-way2-checks.md 3)
  const open = gifts.some((g) => givesItem(g, e.item) && !giftsDone.has(g.id));
  if (!scene) { if (open) log.info(`checks: ${e.item} x${e.count} ${e.reason}: not taken for a gift`); return null; }
  const { map, age, moatEvent, position, chest } = scene;
  const givenThen = (flag: string): boolean => scene.given.has(flag);
  if (chest) {
    if (open || e.item === PIECE_GIFT) log.info(`checks: ${e.item} x${e.count} (${e.reason}): from the chest Link stands at (${chest.id}), no gift`);
    return null;
  }
  if (inChestGame(map, position)) {
    if (open || e.item === PIECE_GIFT) log.info(`checks: ${e.item} x${e.count} (${e.reason}): in the Treasure Chest game's house, no gift`);
    return null;
  }
  let g: Check | null = null;
  // (a Triforce Piece's gift hands over one green rupee, triforce.ts PIECE_GIFT: the gift nearest Link of those that hold
  //  a green rupee or a piece is the one ticked, a piece's named as the piece. Near Link first: a green rupee is given in
  //  many places, so the rule "the only one left anywhere" comes after, else the seed's only green rupee at a gift far
  //  away took a piece's rupee, and the piece was never counted)
  if (e.item === PIECE_GIFT && gifts.some((x) => x.gift === TRIFORCE_ITEM && !giftsDone.has(x.id))) {
    const near = giftFor(gifts.map((x) => (x.gift === TRIFORCE_ITEM ? { ...x, gift: PIECE_GIFT, giftOnce: false }
      : x.giftOnce ? { ...x, giftOnce: false } : x)), giftsDone, PIECE_GIFT, map, position, 60, age, moatEvent, readFlag, givenThen);
    g = near ? gifts.find((x) => x.id === near.id) ?? null : null;
    if (g?.gift === TRIFORCE_ITEM) e.item = TRIFORCE_ITEM;
  }
  g ??= giftFor(gifts, giftsDone, e.item, map, position, 60, age, moatEvent, readFlag, givenThen);
  if (!g) {
    if (open) log.info(`checks: ${e.item} x${e.count} given (${e.reason}) in ${map}: no gift of it near Link at ${JSON.stringify(position)}`);
    return null;
  }
  giftsDone.add(g.id);
  syncLessons?.(giftsDone);
  try { keepRecord(GIFTS_KEY, [...giftsDone]); } catch (e2) { log.warn(`checks: the gifts' record not kept: ${e2}`); }
  look(g);   // (now, not when the round comes to it: bug 1225)
  log.info(`checks: ${g.name}: done (${e.item} given, ${e.reason})`);
  // (a gift that shares its spot: what the save says of its scene at the grant, for the game runs)
  const told = spotFlags(g);
  if (told.length) log.info(`checks: ${g.name}: one of a shared spot, ${age ?? "no age"} in ${map}: ${told.map((f) => `${f} ${readFlag(f) ?? "?"}`).join(", ")}`);
  // A hook may take responsibility for its own notice once delivery settles.
  let deferred = false;
  for (const f of giftTicks) { try { if (f(g.id, map) === true) deferred = true; } catch (e3) { log.warn(`checks: ${e3}`); } }
  if (deferred) return null;
  // (the game's window names its own prize: the seed's item named on screen)
  let st: { rupees: number | null; maxRupees: number | null } | null = null;
  try { st = player.state(); } catch { st = null; }
  // (the doubled magic gives the meter's next step: named by the finds counted as the meter counts them, this one in)
  const steps = g.magic ? meterCount(startMagic, all.filter((c) => c.magic), isDone) : null;
  const text = giftNotice(e.item, st?.rupees ?? null, st?.maxRupees ?? null, steps);
  try { tellGot(text, 8); } catch (e3) { log.warn(`checks: the gift's notice not shown: ${e3}`); }
  log.info(`checks: notice "${text}"`);
  return text;
}

/** Run every hook, with the map the item was given in. Returning true suppresses the original item's generic notice. */
export const giftTicks: ((id: string, map: string | null) => true | null | void)[] = [];

// A newer seed supersedes any pending worker result and staged page callbacks.
let pageRequest = 0;

/** The spoiler's words as the page shows them: a progressive item named as found (checks.ts progressiveSpoiler), a shop's
 *  shelves numbered as they lie (numberedShelves). */
const spoilerWords = (files: PageFiles) => shelvesInOrder(numberedShelves(progressiveSpoiler(files["spoiler.txt"], progressiveSeed(files)), files["checks.txt"]));

/** The page's checks and spoiler from the seed's files. */
export function setFiles(files: PageFiles): void {
  pageRequest++;
  reading = null;
  installPage(files, readChecks(files), spoilerBlocks(spoilerWords(files)));
}

// ---- the list read in steps ----
// Each step was a one-shot timer's call. Longshot cuts the one that passes what is left of the frame's 50 ms, runs none of
// the mod's later calls in that frame, and never makes such a call again: the reading stopped there and the list was empty
// for the session (Tracker, dungeon keys and Triforce Pieces from characters). So the page's own frame step, which comes
// every frame whatever was cut in the last, makes the steps, one a frame, and asks again for one that did not end.
/** Frames without the asked step's end, which comes on the next frame: it was cut, or never called. */
const STEP_LOST = 30;
/** Seconds before each new asking. A cut is a fault of the mod's, and three faults in a minute stop the whole mod: after
 *  the second none is risked for a minute. */
const ASK_AGAIN: readonly number[] = [0, 61, 61];

interface Reading { name: string; step: () => void; waited: number; tries: number; from: number | null; wrong: string;
  /** the step to make at the next frame */
  due: (() => void) | null;
  defer: ((step: () => void) => void) | null; say: (line: string) => void }
let reading: Reading | null = null;

/** Asks for the reading's next step, or once more for the one that was lost. A late call of an asking before it does nothing. */
function askStep(r: Reading, name: string, step: () => void): void {
  const asking = () => {
    if (reading !== r || r.step !== asking) return;
    // (a throw caught here is no fault; the step then has no end, and is asked again as a cut one is)
    try { step(); } catch (e) {
      r.wrong = e instanceof Error ? e.message : String(e);
      if (reading !== r) log.warn(`checks: after the check list came: ${r.wrong}`);
    }
  };
  Object.assign(r, { name, step: asking, waited: 0, wrong: "" });
  dueStep(r);
}
const dueStep = (r: Reading): void => { if (r.defer) r.defer(r.step); else r.due = r.step; };

/** Each frame: a step that did not end is asked again, a few times at most. */
function watchReading(): void {
  const r = reading;
  if (!r) return;
  if (r.from !== null) {
    if (time.now() < r.from) return;
    r.from = null;
    r.waited = 0;
    r.wrong = "";
    dueStep(r);
  }
  if (r.due) {
    const step = r.due;
    r.due = null;   // (first: a cut step is not made again at once)
    step();
    return;
  }
  if (++r.waited < STEP_LOST) return;
  const why = r.wrong || "cut by Longshot, or its call skipped";
  if (r.tries >= ASK_AGAIN.length) {
    reading = null;
    r.say(`checks: NO CHECK LIST THIS SESSION: its step "${r.name}" did not end in ${r.tries + 1} tries (${why}). The Tracker stays empty, and dungeon keys and Triforce Pieces from characters are not counted. Start the game again`);
    return;
  }
  const wait = ASK_AGAIN[r.tries++];
  r.from = time.now() + wait * 1000;
  r.say(`checks: the check list's step "${r.name}" did not end (${why}): asked again ${wait ? `in ${wait} s` : "now"}, ${r.tries} of ${ASK_AGAIN.length}`);
}

/** The page's list read over several frames, whole when it shows; `done` once it does. `defer`: the tests' own frames. */
export function preparePage(files: PageFiles, done?: () => void, defer: ((step: () => void) => void) | null = null,
    say: (line: string) => void = line => log.warn(line)): void {
  pageRequest++;
  const r: Reading = { name: "", step: () => {}, waited: 0, tries: 0, from: null, wrong: "", due: null, defer, say };
  reading = r;
  // (a cut ends a generator for good, its next answer reads "done" with nothing: the rows are read again from the first)
  let steps: ReturnType<typeof checkSteps> | null = null, whole = false, parsed: Check[] | null = null;
  const rows = () => {
    if (!parsed) {
      if (!whole || !steps) steps = checkSteps(files);
      whole = false;
      const result = steps.next();
      if (result.done) parsed = result.value;
      whole = true;
      if (!result.done) { askStep(r, "rows", rows); return; }
    }
    const list = parsed!;
    askStep(r, "spoiler words", () => {
      const words = spoilerWords(files);
      askStep(r, "spoiler", () => {
        const blocks = spoilerBlocks(words);
        askStep(r, "list", () => {
          installPage(files, list, blocks);
          reading = null;
          done?.();
        });
      });
    });
  };
  askStep(r, "rows", rows);
}

/** Whether the seed in force has Chest sizes match rewards on (its plan's, chestsize.ts resized). */
let sizesMatch = false;

function installPage(files: PageFiles, parsed: Check[], blocks: string[]): void {
  all = parsed;
  if (sizesMatch) log.info(`checks: this seed's chest sizes match rewards: ${plainChests(all)} chests named without a size`);
  places = all.filter(byPlace);
  watchShelves(all);   // (stage D: a shelf bought stays bought, shopsales.ts)
  byId = null;
  chestList = null;
  areas = byArea(all);
  gifts = all.filter((c) => isGift(c) && !!c.gift);
  progressive = progressiveSeed(files);
  have.keyRings = keyRings = seedRings(files);
  have.bossesMoved = seedBosses(files);
  startMagic = String(files["start_items.txt"] ?? "").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    .map((l) => { const [name, ammo, n] = l.split(/\s+/); return [name, ammo ?? null, Number(n ?? 0)] as [string, string | null, number]; });
  spoiler = blocks;
  spoilerShown = false;
  spoilerPart = 0;
  holds = holdsOf(files);
  medallionsAsked = all.some((c) => /(^|[,/])M\d/.test(c.rule ?? ""));
  givenBy = new Map(Object.values(LOST_AGAIN).map(({ given }) => [given, all.filter((c) => holds.get(c.id) === given).map((c) => c.id)]));
  hints = readHints(files["rando_hints.txt"]);
  heardHints = null;
  startHeard(files["rando_hints.txt"], () => { heardHints = null; version++; });
  tokenSteps = tokenThresholds(all.map((c) => c.rule));
  done.clear(); logic.clear(); keyCounts.clear(); areaVersion.clear();
  next = 0; inputs++;
  loadGifts();
  version++;
  log.info(`checks: ${all.length} checks in ${areas.length} areas (${gifts.length} gifts), spoiler ${spoiler.length} blocks, ${hints.length} hints`);
}

/** What the tracker window reads of the page's state (tracker.tsx): the same checks, marks and logic, never a copy.
 *  `version` moves whenever a check's done mark or the logic of one moved. */
export const tracked = {
  version: (): number => version,
  keyRings: (): boolean => keyRings,
  areas: (): readonly Area[] => areas,
  all: (): readonly Check[] => all,
  why: (): string => why,
  isDone: (id: string): boolean => done.has(id),
  logicOf: (id: string): Logic | undefined => logic.get(id),
  /** What a check holds (the spoiler): ask only when the player asked to see it */
  holds: (id: string): string | null => holds.get(id) ?? null,
  /** Whether the seed has Progressive items on (the "Holds" words, checks.ts listWords) */
  progressive: (): boolean => progressive,
  /** The hints a Gossip Stone heard says (heard.ts): only those show */
  hints: (): readonly Hint[] => (heardHints ??= heardNow(hints)),
  /** Every hint of the seed, heard or not (their count) */
  allHints: (): readonly Hint[] => hints,
  /** How many of an item the logic counts Link has (its LOGIC_ITEMS, read a few a frame) */
  count: (item: string): number => counts.get(item) ?? 0,
  /** Ruto's Letter shown to King Zora: gone from Items for good, a bottle since */
  letterShown: (): boolean => letterDelivered,
};

// ---- the page ----

const FILTERS = ["All", "Not done", "In logic"] as const;
const MARK_WORDS: Record<string, string> = { "1": "Done", L: "In logic", A: "After temples", "0": "-" };
export function shown(mark: string, filter: number): boolean {
  if (filter === 1) return mark !== "1";
  if (filter === 2) return mark === "L";
  return true;
}

/** An area's marks, one a check ("1" done, "L" in logic, "A" held but waiting for temples, "0" else), and the words of
 *  each not done (apart by "|"). */
export function areaMarks(area: Area, isDoneId: (id: string) => boolean, logicOf: (id: string) => Logic | undefined): { marks: string; words: string } {
  let marks = "";
  const words: string[] = [];
  for (const c of area.checks) {
    const l = logicOf(c.id);
    marks += isDoneId(c.id) ? "1" : l?.state === "in" ? "L" : l?.state === "after" ? "A" : "0";
    words.push(isDoneId(c.id) || !l ? "" : l.words);
  }
  return { marks, words: words.join("|") };
}

const marksKept = new Map<string, { key: number; m: { marks: string; words: string } }>();
function marksOf(a: Area): { marks: string; words: string } {
  const key = areaVersion.get(a.name) ?? 0;
  const kept = marksKept.get(a.name);
  if (kept && kept.key === key) return kept.m;
  const m = areaMarks(a, (id) => done.has(id), (id) => logic.get(id));
  marksKept.set(a.name, { key, m });
  return m;
}

const openAreas = new Set<string>();   // (the longest open first)
let pressed: string | null = null;     // (the area just opened by the player, until the page is drawn with it)
/** An area whose opening shut one above it: its row is made anew, by the number `n`, and takes the focus again, which
 *  scrolls the list to it (the rows above it are gone, and Longshot leaves the list where it was scrolled: the row had left
 *  the screen). For a second `room`, the height of the rows gone, stays free under the list: a list that ends above where
 *  it is scrolled to is cut there, and the scrolling to the row stops. */
let stay: { area: string; n: number; room: number } | null = null;
let stays = 0;
const rowMade = new Map<string, number>();   // (each area's `n`)
const ROW_HEIGHT = 64, ROOM_MOST = 16384, STAY_SECONDS = 1;   // (Longshot refuses a height over 16,384)
let filter = 0;
let spoilerShown = false;
let spoilerPart = 0;
let draws = 0;
/** The page's draws so far (for a look at what the page costs; no test reads it). */
export function checksDraws(): number { return draws; }

/** The check rows the page draws at once, at most. Longshot stops a mod that draws more than 2,000 parts in all its
 *  windows (4,000 from nightly 1862). A row is 6; the page with every area shut and the spoiler shown is about 340, and
 *  the tracker popped out and stretched as tall as its lists 920: 1,796 with these rows (test/checkslimit.test.tsx). */
export const ROWS_MOST = 90;
const HELP_BYTES = 1000;   // (Longshot refuses a row's help over 1,024 bytes, as it refuses too many parts)

/** The open areas (the longest open first) to shut so that at most `most` rows are drawn: from the longest open on, no
 *  more than that takes, none that draws no row, never the one opened last. */
export function areasToShut(open: readonly string[], rowsOf: (area: string) => number, most = ROWS_MOST): string[] {
  let n = open.reduce((t, a) => t + rowsOf(a), 0);
  const shut: string[] = [];
  for (const a of open.slice(0, -1)) {
    if (n <= most) break;
    if (!rowsOf(a)) continue;
    n -= rowsOf(a);
    shut.push(a);
  }
  return shut;
}

/** A text of at most `most` UTF-8 bytes: a longer one cut between two letters, "..." after it. */
export function cutBytes(text: string, most = HELP_BYTES): string {
  if (text.length * 3 <= most) return text;
  let bytes = 0, end = 0;   // (`end`: where the text is cut if it is too long, room left for the dots)
  for (const ch of text) {
    bytes += utf8Bytes(ch);
    if (bytes > most) return `${text.slice(0, end).trimEnd()}...`;
    if (bytes <= most - 3) end += ch.length;
  }
  return text;
}

function AreaRow({ area, marks, open, keep, redraw }: { area: Area; marks: string; open: boolean; keep: number; redraw: () => void }) {
  useEffect(() => {
    if (!keep) return;
    const drop = () => { if (stay?.n === keep) stay = null; };
    time.after(STAY_SECONDS, () => { drop(); redraw(); });
    return drop;   // (the row gone before: made again, by another Show, it takes no focus)
  }, [keep]);
  const n = [...marks].filter((m) => m === "1").length;
  const now = [...marks].filter((m) => m === "L").length;
  const says = `${n} / ${area.checks.length}${now ? `, ${now} in logic` : ""}`;
  return <Link label={area.name} value={says} focusKey={`area:${area.name}`} autoFocus={keep > 0}
    help={open ? "Shuts this area's checks." : "Opens this area's checks."}
    onPress={() => { if (open) openAreas.delete(area.name); else { openAreas.add(area.name); pressed = area.name; } redraw(); }} />;
}

function AreaChecks({ area, marks, words, filter }: { area: Area; marks: string; words: string; filter: number }) {
  const why = words.split("|");
  const rows = area.checks.map((c, i) => {
    if (!shown(marks[i], filter)) return null;
    const help = [why[i], c.way?.replace(/\.$/, "")].filter(Boolean).join(". ") || undefined;
    return <Link key={c.id} label={`${i + 1}. ${checkLabel(c)}`} value={MARK_WORDS[marks[i]] ?? "-"} focusKey={`check:${c.id}`} help={help && cutBytes(help)} />;
  }).filter((r) => r !== null);
  // (one area alone past the limit: no seed has one, the largest seen 79)
  return <>{rows.slice(0, ROWS_MOST)}{rows.length > ROWS_MOST ? <Note key="more" tone="muted">...</Note> : null}</>;
}

function SpoilerSection({ blocks, part, shownNow, redraw }: { blocks: string[]; part: number; shownNow: boolean; redraw: () => void }) {
  return (
    <Section title="Spoiler" id="spoiler" shut value={blocks.length ? "" : "none"}>
      <Note tone="muted" small>The spoiler says where every item of this seed is.</Note>
      {blocks.length ? (
        <Field>
          <Button focusKey="spoiler" label={shownNow ? "Hide the spoiler" : "Show the spoiler"} variant="secondary"
            help={shownNow ? "Hides the spoiler again." : "Shows where every item of this seed is."}
            onPress={() => { spoilerShown = !spoilerShown; redraw(); }}>
            <Text>{shownNow ? "Hide the spoiler" : "Show the spoiler"}</Text>
          </Button>
        </Field>
      ) : <Note tone="muted">This seed has no spoiler kept.</Note>}
      {shownNow ? <SpoilerPart blocks={blocks} part={part} redraw={redraw} /> : null}
    </Section>
  );
}

/** The spoiler shown a part at a time (checks.ts spoilerParts: the page's height has a limit), with buttons to move. */
function SpoilerPart({ blocks, part, redraw }: { blocks: string[]; part: number; redraw: () => void }) {
  const parts = spoilerParts(blocks);
  const k = Math.min(part, parts.length - 1);
  const [from, to] = parts[k];
  return (
    <Column>
      {parts.length > 1 ? (
        <Field>
          <Row style={{ gap: 8 }}>
            <Button focusKey="spoiler:prev" label="Previous part" variant="secondary" disabled={k === 0}
              help="Shows the spoiler's part before this one." onPress={() => { spoilerPart = Math.max(0, k - 1); redraw(); }}>
              <Text>Previous part</Text>
            </Button>
            <Button focusKey="spoiler:next" label="Next part" variant="secondary" disabled={k === parts.length - 1}
              help="Shows the spoiler's next part." onPress={() => { spoilerPart = Math.min(parts.length - 1, k + 1); redraw(); }}>
              <Text>Next part</Text>
            </Button>
          </Row>
        </Field>
      ) : null}
      {parts.length > 1 ? <Fact label="Part" value={`${k + 1} of ${parts.length}`} /> : null}
      {blocks.slice(from, to).map((b, i) => (
        <Box key={`sp:${from + i}`} style={{ padding: { left: 14, right: 14, top: 4, bottom: 4 } }}>
          <Text>{b}</Text>
        </Box>
      ))}
    </Column>
  );
}

/** Where the tracker window is: its own key, not this page (the key as the player has it: bug 1179; with none, the menu
 *  alone). */
let seedInfo = "";
function TrackerNote() {
  const key = useGame(trackerKey);
  return <Note tone="muted">{`${seedInfo}Open the tracker with ${key ? `${key} or ` : ""}the pause menu.`}</Note>;
}

function menuOpen(): boolean {
  try { return renderer().menuOpen; } catch { return true; }
}
let shownKey = 0;

function Checks() {
  draws++;
  // (Longshot draws the page at the start, behind the shut menu, and its 31 areas' rows were 3 ms of the first frame's 5.
  //  They are drawn all at once as the menu is first opened, else a few a frame after the start (step). The second needs
  //  no signal: a renderer with no status yet says the menu is shut, it does not throw.)
  useGame(() => { if (menuOpen()) { shownKey = version; rowsMade = Infinity; } return `${shownKey}:${Math.min(rowsMade, areas.length)}`; });
  const [, setTick] = useState(0);
  const redraw = useMemo(() => () => setTick((n) => n + 1), []);
  const total = all.length;
  if (total === 0) return <Column><TrackerNote /><Note tone="muted">{why}</Note><SpoilerSection blocks={spoiler} part={spoilerPart} shownNow={spoilerShown} redraw={redraw} /></Column>;
  if (rowsMade === 0) return <Column><TrackerNote /></Column>;
  const rows = new Map(areas.map((a) => [a.name, [...marksOf(a).marks].filter((k) => shown(k, filter)).length]));
  const rowsOf = (area: string): number => rows.get(area) ?? 0;
  const shut = areasToShut([...openAreas].filter((a) => rows.has(a)), rowsOf);
  for (const a of shut) openAreas.delete(a);
  if (pressed !== null && areas.slice(0, areas.findIndex((a) => a.name === pressed)).some((a) => shut.includes(a.name))) {
    stay = { area: pressed, n: ++stays, room: Math.min(ROOM_MOST, ROW_HEIGHT * shut.reduce((n, a) => n + Math.min(ROWS_MOST, rowsOf(a)), 0)) };
    rowMade.set(pressed, stay.n);
  }
  pressed = null;
  const nowIn = all.filter((c) => !done.has(c.id) && logic.get(c.id)?.state === "in").length;
  return (
    <Column>
      <TrackerNote />
      <Section title="The whole game" collapsible={false} value={`${done.size} / ${total}`}>
        <Fact label="Checks done" value={`${done.size} of ${total}`} />
        <Progress value={done.size} max={total} />
        <Fact label="In logic now" value={`${nowIn}`} />
        <Fact label="Show" value={FILTERS[filter]} />
        <Field>
          <Row style={{ gap: 8 }}>
            {FILTERS.map((name, i) => (
              <Button key={name} focusKey={`show:${i}`} label={`Show: ${name}`} variant="secondary"
                help="Which checks the areas list: every one, those not done, or those Link can get now."
                style={{ flexGrow: 1 }} onPress={() => { filter = i; redraw(); }}>
                <Row style={{ gap: 6, alignItems: "center" }}>
                  {i === filter ? <Icon name="check" /> : null}
                  <Text>{name}</Text>
                </Row>
              </Button>
            ))}
          </Row>
        </Field>
      </Section>
      <SpoilerSection blocks={spoiler} part={spoilerPart} shownNow={spoilerShown} redraw={redraw} />
      {/* (an area's checks beside its row, not inside: an area shut is then taken off before another's checks are added) */}
      {areas.slice(0, rowsMade).flatMap((a) => {
        const m = marksOf(a), open = openAreas.has(a.name);
        if (filter > 0 && !rowsOf(a.name)) return [];
        return [<AreaRow key={`area:${a.name}:${rowMade.get(a.name) ?? 0}`} keep={stay?.area === a.name ? stay.n : 0} area={a} marks={m.marks} open={open} redraw={redraw} />,
          open ? <AreaChecks key={`checks:${a.name}`} area={a} marks={m.marks} words={m.words} filter={filter} /> : null];
      })}
      {stay ? <Box key="room" style={{ size: { height: stay.room } }} /> : null}
    </Column>
  );
}

// ---- the seed's files: kept, or made again ----

export interface Remake {
  seed: number; settings: Readonly<Record<string, number | string>>; gifts: readonly { key: string; item: string }[];
  /** the placement the seed was made at */
  placement: number;
  failTries?: Record<number, number>; budgetMs?: number;   // (tests only: worker.ts's)
}

/** The worker calls the last remake() took (tests: a slow seed's goes over several). */
export let remakeCalls = 0;

/** The page's files made again by makeSeed in a worker of the page's own (the same seed for the same number and
 *  settings): for a seed made before the page was kept. */
export async function remake(req: Remake): Promise<Record<string, string | null>> {
  // (a seed job, seedjobs.ts: after the entry's make or any other job, its worker stopped once the page is made)
  return seedJob(workerFile(req.placement), async (w) => {   // (a placement not made here: refused, not made at another)
    await sendWorld(w);   // (C1: the world kept by the entry, the player's own game's; none kept: said, the page not made)
    let resume: unknown;
    for (let calls = 1; calls <= 40; calls++) {
      const r = await ask(w, { ...req, standIn: false, chests: [], ...(resume ? { resume } : {}) });
      if (r.error) throw new Error(String(r.error));
      if (r.slow) { resume = r.slow; continue; }
      if (!r.page) throw new Error("the worker gave no page");
      log.info(`checks: the seed's page made in ${calls} worker call${calls === 1 ? "" : "s"}`);
      remakeCalls = calls;
      return r.page as Record<string, string | null>;
    }
    throw new Error("not made after 40 calls");
  });
}

let started = false;

/**
 * Starts the page (once, at the entry's start). `seed`: the seed in force (null: none, the page says why); `st`/`fp`
 * its settings' stamp and data; `remakeWith`: when its kept page is missing and it can be made again (its settings
 * are this mod's), the worker's request; `chestSizes`: whether the seed's chest sizes match their rewards.
 */
export function startChecks(seed: number | null, st: string, fp: string, words: string | null, remakeWith: Remake | null, summary: readonly string[] = [],
    chestSizes = false): void {
  const request = ++pageRequest;
  sizesMatch = chestSizes;
  reading = null;
  // (the seed, its stamp and its ID; then its check words, which two players compare: seedwords.ts)
  const checkWords = summary.find((l) => l.startsWith(CHECK_WORDS_LABEL + " "));
  seedInfo = summary.length ? summary[0] + "   ·   " + summary[summary.length - 1] + "\n" + (checkWords ? checkWords + "\n" : "") : "";
  if (!started) {
    started = true;
    update.on(step);
    granted.on(onGranted);
    checked.on(onChecked);
    checksReset.on(() => { next = 0; byId = null; lookBack(); });
    seedUpdate.on(giftsBack);
    saveLoaded.on((e) => { if (all.length) loadGifts(e.back); });
    mount(<Checks />, { surface: "settings" });
  }
  if (words) { why = words; version++; }
  if (seed === null) return;
  let kept: unknown = null;
  try { kept = loadPage(profile); } catch (e) { log.warn(`checks: storage not read: ${e}`); }
  // (a page kept before the tracker has no hints file: made again when it can be, else shown without hints)
  const old = keptFits(kept, seed, st, fp) ? kept.files : null;
  if (old && ("rando_hints.txt" in old || !remakeWith)) {
    // Count raw rows before the tracker parser runs. The game test cannot read profile storage.
    const rows = (old["checks.txt"] ?? "").split(/\r?\n/).filter(r => r.trim() && !r.startsWith("#"));
    const areas = new Set(rows.map(r => r.split("|", 1)[0]));
    log.info(`checks: matched stored page for seed ${seed} ${st} with ${rows.length} checks in ${areas.size} areas`);
    // Keep ordinary stored pages ready before entering the map. Verbose directions
    // can exceed 60k even for 393 checks. Only stage the larger lists here.
    if (rows.length <= 400) setFiles(old);
    else preparePage(old);
    return;
  }
  if (!remakeWith) {
    why = "This seed's checks were not kept (it was made by another version of the mod's settings).";
    version++;
    return;
  }
  why = "Making this seed's check list...";
  version++;
  const t0 = time.now();
  remake(remakeWith).then((files) => {
    if (request !== pageRequest) return;
    // Parsing a large pot list in the worker delivery frame can trip the CPU limit.
    // (its steps asked for first: were this call cut in the page's keeping, the list still comes)
    preparePage(files, () => {
      log.info(`checks: the page of seed ${seed} made again in ${(time.now() - t0).toFixed(0)} ms`);
    });
    keepPage(seed, st, fp, files);
  }, (e) => {
    if (request !== pageRequest) return;
    const err = e instanceof Error ? e.message : String(e);
    if (old) {
      // (a page kept before the tracker: shown as it was kept, only without the stones' hints)
      log.warn(`checks: the page of seed ${seed} not made again (${err}): the kept page shown, without hints`);
      preparePage(old);
      return;
    }
    why = `This seed's checks could not be made: ${err}`;
    version++;
    log.warn(`checks: ${why}`);
  });
}
