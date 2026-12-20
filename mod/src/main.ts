// The entry. At a start whose stored seed is not the wanted one (a new seed number, new settings, or none yet) it makes
// the seed: reads the chests in the game (read.placements: no ids in the mod), asks the worker for the seed's items,
// finds the item copies' parts (read.component) and the starting flags' positions (romfs), keeps it all in the restart
// settings plan0..plan19, and stops play until the player restarts (the content module applies it at the next start).
// At a start whose stored seed is the wanted one it gives the gifts (rules.rewards, per map) and checks the chests.

import { read } from "longshot/content";
import settings from "longshot/settings";
import { flags, pause, state, update } from "longshot/game";
import { setAge, setPosition } from "longshot/player";
import { rewards } from "longshot/rules";
import { bombChestRewards, chestDrop } from "./bombchest.ts";
import { held as holding } from "longshot/items";
import * as romfs from "longshot/romfs";
import { notify } from "longshot/ui";
import time from "longshot/time";
import { within, type Timer } from "./deadline.ts";
import log from "longshot/log";
import { ClaimError, has } from "longshot";
import { running, self as modsSelf } from "longshot/mods";
import { MOD_ID, chosenSettings, encodeOptions, savedSettings, seedSummary, cutSettings, fnv1a, settingsStamp } from "./fixed.ts";
import { heldOcarina, lessonId, lessonRoutes, needsLessonChecks, songChecks, songFlows, songPlan } from "./songs.ts";
import { HOOK_PRIZE, RACE_ON, RACE_WON, modWord, raceFlowHeld, racePrize, raceQuestions, type RacePlan } from "./race.ts";
import { FP } from "./fp.ts";
import BASE_TYPED from "../data/fixes_typed.json" with { type: "json" };
import FIXES_MADE from "../data/fixes.json" with { type: "json" };
import { sarcFile } from "./mapfile.ts";
import { nightFiles, checkNightPaths, checkNightMap, Byml, FNV_START, fnvPart, doorMaps, fixesMadeFor, same,
  swordPatch, restrictedSwordsServed } from "./fixcheck.ts";
import { rowsHeld, type RowOp } from "./rowcheck.ts";
import { drive, driveTargets } from "./drive.ts";
import { GIFT_BY_KEY, PEDESTAL_GIFT, giftHash, giftRules, giftsFor } from "./gifts.ts";
import { findFlags, formulaSets, formulasHeld, startBools, startInts, valuesAt } from "./flags.ts";
import { NEW_PLACEMENT, workerFile, type SeedResult } from "./maker.ts";
import { ask, seedJob } from "./seedjobs.ts";
import { keptWorld, readAndKeep, sendWorld } from "./worldstore.ts";
import { actorIndex, dropsByName, giftSwapOf, pickupId, piecesSwapped, planDrops } from "./drops.ts";
import { startPickSwaps } from "./pickswap.ts";
import { giveNow, onLevels, startProgressive } from "./progressive.ts";
import { grantPrize as grant, startHolders } from "./holders.ts";
import { ammoWanted, startAmmo } from "./ammo.ts";
import { familyOf, level, startTier } from "./families.ts";
import { giftTicked, guardHeal, startPieces, type Swap } from "./swaps.ts";
import { keyCheckDone, startKeys } from "./keyplay.ts";
import { soldHooks } from "./shopsales.ts";
import { lookPlaces } from "./lookswap.ts";
import { LAKE_SPOT } from "./lake.ts";
import { dropsDrive as dropsDriveRun, type DropTarget } from "./dropsdrive.ts";
import { checkTexts, withTexts } from "./stones.ts";
import { startSwordPull } from "./swordpull.ts";
import { startPedestal } from "./pedestal.ts";
import { crawlWanted, startCrawl } from "./crawl.ts";
import { startWheel } from "./wheel.ts";
import { cwDrive } from "./cwdrive.ts";
import { textDeclarations } from "./texts.ts";
import { startTracker } from "./tracker.tsx";
import { startMagic } from "./magic.ts";
import { giftTicks, keepPage, startChecks, trackLessons } from "./checkspage.tsx";
import { startHealth } from "./health.ts";
import { startVisited } from "./visited.ts";
import { startDamageNumbers } from "./damagenum.ts";
import { doorWatches, startTimeDoor } from "./timedoor.ts";
import { SCRUB_TEXT, scrubTextWants, withScrubText } from "./scrubtext.ts";
import { TALON_TEXT, talonArchives, talonWants, withTalon } from "./talon.ts";
import { readFlowSliced, type Flow } from "./evflread.ts";
import { FOREST_FLOW, HANDOVER, forestMatches, handoverMatches, forestPatches, GOODBYE, GIFT, OWL, pastOwl } from "./forest.ts";
import { VIDEOS, videoMatches, videoPatches } from "./videos.ts";
import { PRACTICE, practiceMatches, practicePatches } from "./practice.ts";
import { GAUGE_FLOW, gaugeFlowHeld } from "./gauge.ts";
import { BOSS_ROOMS_FLAG, bossEvent, doorStartFlags, expandDoors, doorsPlan, factsToRead, unapplied, type DoorsPlan, type Place } from "./doors.ts";
import { startBossDoors } from "./bossdoors.ts";
import { startWarp } from "./warp.ts";
import { doorDrive as driveDoors } from "./doordrive.ts";
import { jabuDrive } from "./jabudrive.ts";
import { startShelfPoses } from "./shelfposes.ts";
import { checkShops, shopPlan, shopTargets } from "./shopentry.ts";
import { pinShelves, shelfFlag, shelfStartFlags, slicer } from "./shops.ts";
import type { Grown } from "./grown.ts";
import { POUCH, additions, baseStamp, baseRows, pouchRows, verifyCopies } from "./pouchcopies.ts";
import { scenePatches, verifyFixAsset } from "./fixassets.ts";
import { buyDrive } from "./buydrive.ts";
import { shopsInForce } from "./shopsales.ts";
import {
  DROP_KEY, MAX_DECLARATIONS, PARTS, PlanBuilder, lockSeedParts, partKey, seedOfParts, chestsOf, declarations, fromParts, giftsOf, partsOfText, type Copy, type Plan,
} from "./plan.ts";

const SEED_RESTART_TEXT = "A new seed is ready. Open the menu and choose Restart to play it.";
/** (C1) said when the game's maps must be read again and the stored seed's changes are in them: the stored seed is put
 *  away (a new seed number was chosen: it was to be replaced), and the next start reads the maps and makes the seed */
const MAPS_RESTART_TEXT = "Before a new seed can be made, the game's maps must be read without the old seed in them. Open the menu and choose Restart; " +
  "the new seed is made at that start, and one more restart plays it.";
let RESTART_TEXT = SEED_RESTART_TEXT;

/** The items a chest cannot show as they are, and the copy each gets (rando_seed.py chest_shown: MASTER_PICKUP,
 *  OCARINA_HELD). `rename`: the copied item's strings naming `from`'s own become the item's. */
const COPIES: Readonly<Record<string, { id: string; from: string; rename: [string, string]; components: string[]; held?: boolean }>> = {
  Weapon_Sword_Master: { id: "MasterSwordGet", from: "Item_Sword_Biggoron", rename: ["Weapon_Sword_Biggoron", "Weapon_Sword_Master"],
    components: ["PouchContent", "ActorName"] },
  Item_Ocarina_Fairy: { id: "HeldOcarinaFairy", from: "Item_Melody_SunSong", rename: ["Item_Melody_SunSong", "Item_Ocarina_Fairy"],
    components: ["PouchContent", "ActorName"], held: true },
  Item_Ocarina_Time: { id: "HeldOcarinaTime", from: "Item_Melody_SunSong", rename: ["Item_Melody_SunSong", "Item_Ocarina_Time"],
    components: ["PouchContent", "ActorName"], held: true },
};

const nextSettings = () => chosenSettings(id =>
  // Keep Magic hidden until the meter and fountain handover work in game.
  id === "shuffleMagic" ? false : id === "preset" && settings.get("resetSeedOptions") === true ? 4 : settings.get(id as Parameters<typeof settings.get>[0]), settings.get("noLogic") === true);
// Keep the entry alive to explain an invalid combination on screen.
let settingsError = "";
let STAMP = "";
try { STAMP = settingsStamp(nextSettings()); }
catch (error) { settingsError = error instanceof Error ? error.message : String(error); }
// The pre-game content module can only read restart settings. Keep its
// seed intact while the mod is running, including currently unused rows.
if (has("settings.setLocked")) {
  const error = lockSeedParts((key, reason) => settings.setLocked(key, reason));
  if (error) log.warn("Seed parts could not be locked. Leave them unchanged. " + error);
  else log.info("Seed parts requested locks for " + PARTS + " rows.");
}

function storedParts(): string[] {
  const parts: string[] = [];
  for (let k = 0; k < PARTS; k++) parts.push(String(settings.get(partKey(k)) ?? ""));
  return parts;
}
const storedPlan = (): Plan | null => fromParts(storedParts());



const wantedSeed = (): number => Number(settings.get("seed"));
/** made this session for the seed number and settings wanted (it waits for the restart) */
const isWanted = (p: Plan | null): p is Plan => !!p && p.seed === wantedSeed() && p.st === settingsStamp(nextSettings()) && (p.fp ?? "") === FP;

/** The plan the content module applied at this start (read once: a later set is the next start's). */
const applied = storedPlan();
const storedSettings = savedSettings(NEW_PLACEMENT, applied?.nl === true, applied?.options);
const FIXES_TYPED = doorMaps(FIXES_MADE, BASE_TYPED, storedSettings);
const appliedSeed = seedOfParts(storedParts());
/**
 * Whether the applied plan is played: the wanted seed number's, made from this game's files and data, and its chests
 * found in place by check(). A plan of the seed number made with other settings (a mod update changed the fixed ones)
 * is kept and played: a save in play is not re-rolled; a new seed number makes a seed with the new settings.
 */
let inForce = false;
const sameSeed = (): boolean => applied !== null && applied.seed === wantedSeed();
const filesChanged = sameSeed() && (applied!.fp ?? "") !== FP;
let busy = false;
/** the seed and maps make() was last started for (the watch's failure names them) */
let makingFor: { seed: number; maps: string[] } | null = null;
let needRestart = false;
let stoppedSaid = false;
let failedFor = "";
let held: ReturnType<typeof pause> | null = null;
let lastNotice = -1e9;
/**
 * Why play is held with no seed in force. The mod's asset patches (step 6's flows, logic and collision files) are
 * served whenever the mod is on: Longshot serves a mod's romfs/ always and has no way to serve it only with a seed, so a
 * game with the mod on and no seed in force has those files changed and the maps not (the Deku Tree's vines collide with
 * nothing, the Bombchu Shop's door is open with no keeper). It is not played: held, with the reason on screen, until a
 * new seed number is chosen or the mod is turned off.
 */
let holdWhy: string | null = null;
function holdPlay(why: string, what = "choose a new seed number, or turn the mod off to play without it."): void {
  holdWhy = why;
  tell(`${why} This mod changes some of the game's files even without a seed, so play is held: ${what}`);
}

/** Another randomizer mod in the profile (the willow-woods mod is one): the game's item rewards (`items.rewards`) are
 *  one mod's at a time, so the two can't both give their items. Said on screen, and play held, when another mod holds
 *  the claim; asked once a session, in play, by a reward rule added and taken away again at once. */
let claimAsked = false;
function claimHolder(e: unknown): string | null {
  return e instanceof ClaimError || (e as { name?: string } | null)?.name === "ClaimError" ? String((e as ClaimError).holder ?? "") : null;
}
/** Randomizer mods that give items through `rewards` without declaring `items.rewards` (the willow-woods mod, released
 *  without the line): our declared claim (#3783) wins at run time and their rewards are refused with no word to the
 *  player, so such a mod is looked for by its id. A mod not named here is found only if it holds or declares the claim. */
const OTHER_RANDOMIZERS = ["wollie/willow-woods"];
function rewardsFree(): void {
  if (claimAsked || state().mode !== "play" || state().loading) return;
  claimAsked = true;
  const other = OTHER_RANDOMIZERS.find((id) => id !== modsSelf && running(id));
  if (other !== undefined) {
    log.error(`rewards: ${other} is running and gives items through items.rewards: this mod's claim refuses its rewards`);
    rewardsTaken(other, false);
    return;
  }
  try {
    rewards.add({ where: { gives: "Item_Hookshot", map: "WillowWoodsWay2_NoMap" }, give: { item: "Item_Hookshot" } }).remove();
  } catch (e) {
    const holder = claimHolder(e);
    if (holder !== null) rewardsTaken(holder);
    else log.warn(`rewards: the check of the claim items.rewards: ${e instanceof Error ? e.message : String(e)}`);
  }
}
function rewardsTaken(holder: string, holds = true): void {
  if (holds) log.error(`rewards: ${holder || "another mod"} holds the claim items.rewards: this mod's gifts can't be given`);
  holdPlay(`Another randomizer mod${holder ? ` (${holder})` : " (the willow-woods mod is one)"} is on in this profile: two randomizers can't both give the game's items.`,
    "turn one of them off (Mods, in the launcher's profile) and start again.");
}

// ---- making a seed ----

function mapsToRead(): string[] {
  const named = String(settings.get("maps") ?? "").split(",").map((m) => m.trim()).filter(Boolean);
  if (named.length) return named;
  const s = state();
  return s.mode === "play" && s.map ? [s.map] : [];
}

/** A placement with a drop (Python's chests(), 3622: every actor whose Dynamic has a Drop__DropActor text): which of
 *  them take part is the seed maker's to say. */
interface Chest { id: string; actor: string; item: string; files: Set<string> }

/** The chests of `maps` with the items the game has there: a chest the applied seed changed is read as its own item
 *  (so a seed number always makes the same seed, whatever seed is in force). */
async function readChests(maps: readonly string[]): Promise<Chest[]> {
  const own = new Map<string, string>();
  if (applied) for (const c of chestsOf(applied)) own.set(`${c.file}|${c.id}`, c.own);
  const byId = new Map<string, Chest>();
  for (const map of maps) {
    const places = await read.placements(map, { param: DROP_KEY });
    if (!places) throw new Error(`no map ${map}`);
    for (const p of places) {
      const drop = p.params && typeof p.params === "object" ? (p.params as Record<string, unknown>)[DROP_KEY] : null;
      if (typeof drop !== "string" || !drop) continue;
      if (typeof p.file !== "string" || !p.file) throw new Error(`${map}: placement ${p.id} has no file (${JSON.stringify(p.file)})`);
      const c = byId.get(p.id) ?? { id: p.id, actor: p.actor, item: own.get(`${p.file}|${p.id}`) ?? drop, files: new Set<string>() };
      c.files.add(p.file);
      byId.set(p.id, c);
    }
  }
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The worker's calls one seed may take (each up to 10 s: 400 failing tries of an arrangement are ~37 s in QuickJS, and
 *  makeSeed tries 5 arrangements) */
const MAX_CALLS = 40;

/** Tests only: place()'s first tries made to fail, "k:n,..." by arrangement (400: the arrangement fails); "ms:n", the
 *  worker's time for place() a call (its own 6500 when left out). */
function failTries(): { failTries: Record<number, number>; budgetMs?: number } {
  const out: Record<number, number> = {};
  let budgetMs: number | undefined;
  for (const x of String(settings.get("failTries") ?? "").split(",")) {
    const [k, n] = x.split(":").map((y) => y.trim());
    if (k === "ms" && Number(n) > 0) budgetMs = Number(n);
    else if (Number.isInteger(Number(k)) && Number.isInteger(Number(n)) && k && n) out[Number(k)] = Number(n);
  }
  return { failTries: out, ...(budgetMs ? { budgetMs } : {}) };
}

/** The test pins' shelves: "<shop>_<place>=item[@price]" (a shelf's item, and its price, over the seed's: tests only). */
function shelfPins(): Map<string, [string, number | null]> {
  const out = new Map<string, [string, number | null]>();
  for (const x of String(settings.get("pins") ?? "").split(";")) {
    const m = /^\s*([a-z]+_\d+)\s*=\s*([A-Za-z0-9_]+)\s*(?:@\s*(\d+))?\s*$/.exec(x);
    if (m) out.set(m[1], [m[2], m[3] !== undefined ? Number(m[3]) : null]);
  }
  return out;
}

/** The test pins: "id=item;..." (a chest's item over the seed maker's: tests only). */
function pins(): [string, string][] {
  return String(settings.get("pins") ?? "").split(";").map((x) => x.trim()).filter(Boolean).map((x) => {
    const [id, item] = x.split("=").map((y) => y.trim());
    return [id, item] as [string, string];
  }).filter(([id, item]) => /^[0-9a-f]{16}$/.test(id) && !!item);
}

/** The seed's worker calls (each up to 10 s; a slow seed goes on from where it stopped, the same seed) in one seed job
 *  (seedjobs.ts): its own worker, after any other job, stopped once the seed is made (nothing holds one after start 1). */
function askSeed(req: Record<string, unknown>): Promise<{ answer: SeedResult & { slow?: unknown; message?: string; wall?: number }; calls: number }> {
  return seedJob(workerFile(NEW_PLACEMENT), async (w) => {
    // (C1: the real maker's world is the player's own game's, kept by the entry and handed to each worker first)
    if (!req.standIn) await sendWorld(w);
    const one = async (m: unknown): Promise<SeedResult & { slow?: unknown; message?: string; wall?: number }> => {
      const r = await ask(w, m);
      if (r && typeof r === "object" && "error" in r && r.error) throw new Error(`the seed maker: ${String(r.error)}`);
      return r as never;
    };
    let answer = await one(req);
    beat();
    let calls = 1;
    while (answer.slow) {
      if (calls >= MAX_CALLS) throw new Error(`still not made after ${calls} calls of the worker (${answer.message})`);
      log.info(`seed maker: ${answer.message}; asked again (call ${calls + 1})`);
      answer = await one({ ...req, resume: answer.slow });
      beat();
      calls++;
    }
    return { answer, calls };
  });
}

/** A copy's components: every string of the copied item's `components` naming `rename[0]` made to name `rename[1]`. */
async function copyOf(item: string): Promise<Copy> {
  const spec = COPIES[item];
  const components: Record<string, Record<string, string | number>> = {};
  for (const name of spec.components) {
    const value = await read.component(spec.from, name);
    if (value === null) continue;
    const paths: Record<string, string> = {};
    const walk = (v: unknown, path: string): void => {
      if (typeof v === "string") {
        if (v.includes(spec.rename[0]) && path) paths[path] = v.split(spec.rename[0]).join(spec.rename[1]);
      } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, path ? `${path}/${i}` : String(i)));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}/${k}` : k);
    };
    walk(value, "");
    if (Object.keys(paths).length) components[name] = paths;
  }
  if (!spec.held) return { id: spec.id, item, from: spec.from, model: item, components };
  // an ocarina held up (rando_seed.py held_ocarina_pack): the token's pose, and its model 1.8 times as large
  // (a component the copied item lacks is added from the token, as add copies it; one it has, which add and remove
  //  cannot replace, is given every value of the token's own file; one neither can read is left, and said)
  const add: [string, string][] = [];
  for (const ref of HELD_TURN) {
    const mine = await read.component(spec.from, ref);
    if (mine === null) { add.push([`${ref}Ref`, TURN_FROM]); continue; }
    const theirs = await read.component(TURN_FROM, ref);
    if (theirs === null) { log.warn(`the ocarina's copy keeps ${spec.from}'s ${ref}: ${TURN_FROM}'s is not read`); continue; }
    const paths: Record<string, string | number> = {};
    const leaves = (v: unknown, path: string): void => {
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") paths[path] = v as string | number;
      else if (Array.isArray(v)) v.forEach((x, i) => leaves(x, path ? `${path}/${i}` : String(i)));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) leaves(x, path ? `${path}/${k}` : k);
    };
    leaves(theirs, "");
    components[ref] = { ...(components[ref] ?? {}), ...paths };
  }
  components.ModelInfo = { ...(components.ModelInfo ?? {}), ...Object.fromEntries(["X", "Y", "Z"].map((a) => [`DebugModelScale/${a}`, HELD_SCALE])) };
  return { id: spec.id, item, from: spec.from, model: item, components, ...(add.length ? { add } : {}) };
}

/** The pose a held ocarina takes, and from whom (Python's HELD_TURN, PICKUP_BASE), and its scale (OCARINA_HELD_SCALE). */
const HELD_TURN = ["AS", "ASInfo", "Animation"] as const;   // (read.component's names: the references less "Ref")
const TURN_FROM = "Obj_Token_Gold";
const HELD_SCALE = 1.8;

/** The flag list's path: GameData/GameDataList.Product.<n>.byml.zs, the first n the game is served. */
function flagList(): string | null {
  for (let n = 100; n < 200; n++) {
    const path = `GameData/GameDataList.Product.${n}.byml.zs`;
    if (romfs.size(path) !== null) return path;
  }
  return null;
}

/** Timers checked each frame (update): a Promise that rejects after `ms` unless settled first. */
const timers: Timer[] = [];
/** the next frame's update (heavy reads are spread over frames: a frame's script has 50 ms of CPU) */
const nextFrame = (): Promise<void> => { beat(); return new Promise<void>((resolve) => { timers.push({ at: 0, fire: resolve }); }); };

/**
 * The make step's watch. A callback (its promise jobs included) that runs past Longshot's 50 ms is cut where it is,
 * uncatchably: the async make() it was part of never ends, its catch and finally never run, and play stayed held
 * ("the seed is being made") with no word (w2shops3). So make() is watched: each frame it waits for, each worker answer
 * and each read it asks for is a beat; with none for MAKE_QUIET_MS while it is busy, the update below ends it as a
 * failure: told on screen, "no seed" logged, and a late answer of the old make() is not stored (its `makeId` is gone).
 */
const MAKE_QUIET_MS = 90000;   // (a worker's call is at most 6.5 s of place(); a read is asked 3 times, 20 s each)
let makeId = 0;
let makeBeat = 0;
let makeQuiet = MAKE_QUIET_MS;
function beat(): void { if (busy) makeBeat = time.now(); }
/** The make step stopped: told, and the next seed number may be made. */
function makeFailed(why: string, seed: number, maps: readonly string[]): void {
  failedFor = `${seed}|${maps.join(",")}`;
  log.error(`no seed: ${why}`);
  // (the seed maker's own words, its advice what to change at their end: whole, up to what a notice holds)
  holdPlay(`No seed was made: ${why.replace(/^the seed maker: /, "").slice(0, 600)}`);
}

/** Tests only (setting `makeFault`): "throw" makes the make step throw at the shops, "stall" leaves it waiting there for
 *  ever, as a cut job does (and the watch's quiet time 2 s). */
function makeFault(): string { return String(settings.get("makeFault") ?? ""); }
/** romfs.load, asked again when it does not answer (Longshot aa910cb's fake game left one of a few unanswered). */
/** A served flow read over frames (evflread.ts readFlowSliced, SLICE_MS of work a frame): a game flow read in one go
 *  can take a whole frame's 50 ms (DisplayShop's 551 events, w2ckt1), a fault that stops the work after it. */
function flowOverFrames(buf: ArrayBuffer): Promise<Flow> {
  const s = slicer({ wait: nextFrame });
  return readFlowSliced(buf, () => s.step());
}

async function loadRetried(path: string): Promise<ArrayBuffer> {
  for (let k = 1; ; k++) {
    beat();
    try {
      return await within(timers, time.now(), romfs.load(path, { zstd: true }), 20000, `romfs.load ${path}`);
    } catch (e) {
      if (k >= 3 || !/no answer in/.test(e instanceof Error ? e.message : String(e))) throw e;   // (only an unanswered read is asked again)
      log.warn(`${e instanceof Error ? e.message : String(e)}: asked again`);
    }
  }
}

async function startFlags(seedSettings: ReturnType<typeof cutSettings>, more: Readonly<Record<string, boolean>> = {}, shelves: readonly string[] = []): Promise<Plan["fl"]> {
  const path = flagList();
  if (!path) throw new Error("no flag list found (GameData/GameDataList.Product.<n>.byml.zs)");
  const bytes = await loadRetried(path);
  // (stage D: each shelf's "still for sale" flag true in a new game, shelf_flags; stage F's flags beside them)
  const bools = { ...startBools(seedSettings), ...Object.fromEntries(shelves.map((f) => [f, true])), ...more }, ints = startInts(seedSettings);
  // (every flag, not only those that differ now: the list read is the served one, with the seed in force's patch, so a
  // flag already set by it would be left out of the next seed and go back to the game's value: seen in the game)
  // (each read in a frame of its own: a frame's script has 50 ms of CPU)
  const found = findFlags(bytes, "Bool", Object.keys(bools));
  const lost = shelves.filter((f) => !found.some((x) => x.name === f));
  if (lost.length) throw new Error(`the shops: the flag list has no ${lost.slice(0, 3).join(", ")}`);
  const b = found.map((f) => [f.index, bools[f.name] ? 1 : 0] as const);
  await nextFrame();
  const n = findFlags(bytes, "Int", Object.keys(ints)).map((f) => [f.index, ints[f.name]] as const);
  await nextFrame();
  const { f, e } = formulaSets(bytes, seedSettings);
  return { t: path, b, n, f, e };
}

// Longshot limits each mod to 100 lines per second. Group related file
// warnings so the seed result and the three verification counts stay visible.
function warningBatch(prefix: string) {
  let line = "";
  const flush = () => {
    if (line) log.warn(prefix + line);
    line = "";
  };
  const add = (detail: string) => {
    if (line.length + detail.length > 800) flush();
    line += (line ? " | " : "") + detail;
  };
  return { add, flush };
}

async function make(seed: number, maps: string[]): Promise<void> {
  const seedSettings = nextSettings();
  const noLogic = seedSettings.rando_no_logic === 1;
  const seedStamp = settingsStamp(seedSettings);
  log.info(`settings stamp: ${seedStamp}`);
  const id = ++makeId;
  busy = true;
  makeBeat = time.now();
  makeQuiet = makeFault() === "stall" ? 2000 : MAKE_QUIET_MS;
  const mine = (): boolean => id === makeId;
  try {
    const t0 = time.now();
    const standIn = settings.get("standIn") === true;
    // (the stand-in shuffles the chests the entry reads in `maps`; the real maker has its own world: nothing read here)
    const chests = standIn ? await readChests(maps) : [];
    // (C1: the real maker's world is read from the player's own game, once for a game build, and kept: worldstore.ts)
    if (!standIn && !(await worldKept())) return;
    const t1 = time.now();
    const gifts = giftsFor(seedSettings).map((g) => ({ key: g.key, item: g.item }));
    const req = { seed, settings: seedSettings, placement: NEW_PLACEMENT, standIn, chests: chests.map((c) => ({ id: c.id, actor: c.actor, item: c.item })), gifts,
      ...failTries(), ...(pins().length ? { dropPins: pins() } : {}) };
    // (a slow seed, place()'s tries past a message's time: asked again from where it stopped, the same seed)
    const { answer: result, calls } = await askSeed(req);
    await nextFrame();
    if (calls > 1) log.info(`seed maker: made in ${calls} calls of the worker`);
    const t2 = time.now();
    for (const note of result.notes) (/^(stamp|chest sizes): /.test(note) ? log.info : log.warn)(`seed maker: ${note}`);
    const gives = new Map(result.gives);
    const pinned = new Map(pins());
    for (const [id, item] of pinned) gives.set(id, item);
    const pb = new PlanBuilder(seed, seedStamp, result.maker);
    pb.nl = noLogic; pb.options = encodeOptions(seedSettings);
    pb.pl = NEW_PLACEMENT;   // (a stored plan is made again at its own placement: the Checks page's remake below)
    const placed = new Set<string>();
    let spots = chests.length;
    if (result.chests) {
      // the real maker's chests: [file, id, item, own, kind?], every check it filled (kept ones left out of the plan but
      // for a size to change: Chest size matches contents, chestsize.ts; a pin's item keeps the seed's item's size)
      spots = result.chests.length;
      for (const [file, id, item0, own, kind] of result.chests) {
        const item = pinned.get(id) ?? item0;
        if (item === own && !kind && chestDrop(noLogic, item) === own) continue;
        if (item !== own) placed.add(item);
        pb.chest(file, id, item, own, kind);
      }
    } else {
      for (const c of chests) {
        const item = gives.get(c.id) ?? c.item;
        if (item === c.item) continue;
        placed.add(item);
        for (const file of [...c.files].sort()) pb.chest(file, c.id, item, c.item);
      }
    }
    const made = new Map(result.gifts ?? []);
    if (seedSettings.rando_magic && !result.lessonSafe) throw new Error("Missing fountain item checks");
    const events = songPlan(gives, seedSettings.rando_songs ? result.lessonSafe ?? null : null,
      noLogic, seedSettings.rando_scrubs === 2, seedSettings.rando_magic ? result.lessonSafe : null, !standIn && !!seedSettings.rando_ocarinas);
    if (Object.keys(events).length) {
      pb.songs = events;
      if (noLogic && result.lessonSafe) pb.lessonMarks = await lessonRoutes(events, result.giftIds ?? [],
        async path => flowOverFrames(await loadRetried(path)));
      for (const [key, prize] of Object.entries(pb.songs)) {
        if (heldOcarina(key, prize)) placed.add(prize);
      }
    }
    for (const g of gifts) pb.gift(g.key, made.get(g.key) ?? gives.get(giftHash(g.key)) ?? g.item);
    for (const item of [...placed].sort()) if (COPIES[item]) pb.cp.push(await copyOf(item));
    await nextFrame();
    // (stage F: another dungeon behind Jabu-Jabu's door: his mouth open from the start, JABU_MOUTH; tests only: noDoors, a
    //  fake game has none of the doors' maps nor his flags)
    const noDoors = settings.get("noDoors") === true;
    const more = noDoors ? {} : doorStartFlags(result.doors);
    // (stage D: the shops' shelves, from the worker's shelves and the game's rows, packs and map files; tests only:
    //  noShops, a fake game has none of them)
    const shops = settings.get("noShops") === true ? undefined : pinShelves(result.shops, shelfPins());
    pb.fl = await startFlags(seedSettings, more, shelfStartFlags(shops));
    if (Object.keys(more).length) log.info(`doors: a new game starts with ${Object.keys(more).join(", ")} set (Jabu-Jabu's mouth)`);
    if (makeFault() === "throw") throw new Error("a fault in the make step (the test setting makeFault)");
    if (makeFault() === "stall") await new Promise<never>(() => {});   // (as a job cut at 50 ms: nothing settles)
    if (shops) pb.sh = await shopPlan(shops, applied?.sh, nextFrame, loadRetried);
    await nextFrame();
    pb.fp = FP;
    pb.si = (result.start ?? []).map(([n, a, c]) => [n, a, c] as [string, string | null, number]);
    if (result.race) pb.rc = await racePlan(result.race, gives, noLogic);
    if (result.drops) {
      // stage B (src/drops.ts): each Skulltula's position in its served file, each pick-up's pouch read from the game
      const warnings = warningBatch("drops: ");
      let r: Awaited<ReturnType<typeof planDrops>>;
      try {
        r = await planDrops(result.drops, {
          index: async (file) => {
            try { const at = actorIndex(new Byml(await loadRetried(file)) as never); await nextFrame(); return at; }
            catch (e) { warnings.add(`${file}: ${e instanceof Error ? e.message : String(e)}`); return null; }
          },
          component: async (a, name) => { const v = await read.component(a, name); await nextFrame(); return v; },
          moved: placementsMoved(), file: (f) => pb.file(f), item: (i) => pb.item(i),
        });
        for (const n of r.notes) warnings.add(n);
      } finally {
        warnings.flush();
      }
      // (tests only, `trust`: a fake game serves no map files; said, the seed made without those drops)
      if (r.lost.length && settings.get("trust") === true) log.warn(`drops: ${r.lost.length} Skulltula drops not given (trust, tests only)`);
      else if (r.lost.length) throw new Error(`the Gold Skulltulas' drops can't all be given in this game, so their items would be lost: ${r.lost.slice(0, 3).join("; ")}${r.lost.length > 3 ? ` (and ${r.lost.length - 3} more)` : ""}`);
      pb.dp = r.dr;
      if (r.dr) log.info(`drops: ${r.dr.s.length} Skulltula placements drop the seed's item (${r.dr.k.length} pickup templates), ${r.dr.c.length} pieces show theirs (${r.dr.l.length} looks), ${r.dr.w.length} swaps`);
    }
    // (dungeon items Anywhere, src/keys.ts: each spot's item by Longshot's name and the key rings)
    if (result.keys) pb.dk = result.keys;
    // (Shuffle the Master Sword: the pedestal's item, given at the first trip through time, src/pedestal.ts)
    //  (a test pin on its spot, gift_hash("master_sword"), is its item over the seed's: tests only)
    if (result.pedestal) pb.pd = pinned.get(giftHash(PEDESTAL_GIFT)) ?? result.pedestal;
    // (stage F before the build: Talon's build takes the plan as it is then; a part set after it is left out)
    if (result.doors && !noDoors) pb.dr = await doorsFor(result.doors);
    // (stage G: Talon's two English lines, where his gift gives another item than the milk: read with their tags)
    let built = pb.build();
    if (seedSettings.rando_magic || built.cp.length || built.sh?.S.length || dropsGrown(built).length) {
      const path = Object.keys(FIXES_MADE.assets).find(key => key.startsWith(POUCH));
      if (!path) throw new Error("Missing pouch table in prepared files");
      const bytes = await loadRetried(path);
      const rows = pouchRows(bytes), base = baseRows(rows);
      const [len, hash] = FIXES_MADE.assets[path as keyof typeof FIXES_MADE.assets];
      const original = rows.length === base && bytes.byteLength === len &&
        fnvPart(FNV_START, new Uint8Array(bytes), 0, len) === hash;
      const previousMagic = !!applied && !!storedSettings.rando_magic;
      const stamp = await baseStamp(rows, previousMagic && !original ? "prepare" : false, nextFrame);
      // The fake game supplies a 20-byte empty BYML array in trust tests only.
      const emptyFixture = rows.length === 0 && bytes.byteLength === 20 && settings.get("trust") === true;
      if (!original && rows.length === base && !emptyFixture && !previousMagic)
        throw new Error("Unexpected prepared pouch table");
      if (!original && applied?.pouchStamp !== undefined && applied.pouchStamp !== stamp) {
        throw new Error("Pouch rows changed since the previous seed");
      }
      built = { ...built, pouchBase: base, pouchStamp: stamp };
    }
    if (seedSettings.rando_skip_cutscenes && romfs.size(FOREST_FLOW) !== null) {
      try {
        const graph = await flowOverFrames(await loadRetried(FOREST_FLOW));
        if (forestMatches(graph) && handoverMatches(await flowOverFrames(await loadRetried(HANDOVER)), MOD_ID))
          built = { ...built, forestSkip: true };
        else log.warn("forest: unknown scene layout, keeping the original scenes");
      } catch (e) { log.warn(`forest: keeping the original scenes: ${e}`); }
    }
    if (seedSettings.rando_skip_cutscenes) {
      let videos = 0;
      for (const group of VIDEOS) {
        try {
          if (romfs.size(group.file) === null) continue;
          if (videoMatches(await flowOverFrames(await loadRetried(group.file)), group)) videos |= group.bit;
          else log.warn(`videos: unknown layout, keeping ${group.file}`);
        } catch (e) { log.warn(`videos: keeping ${group.file}: ${e}`); }
      }
      if (videos) built = { ...built, videos };
      let practice = 0;
      for (const [i, group] of PRACTICE.entries()) {
        try {
          if (romfs.size(group.file) === null) continue;
          if (practiceMatches(await flowOverFrames(await loadRetried(group.file)), group, MOD_ID)) practice |= 1 << i;
          else log.warn(`lessons: unknown layout, keeping ${group.file}`);
        } catch (e) { log.warn(`lessons: keeping ${group.file}: ${e}`); }
      }
      if (practice) built = { ...built, practice };
    }
    const archives = talonArchives(p => romfs.size(p));
    const scrub = await withScrubText(built, giftsOf(built), archives,
      (language, label) => read.text(SCRUB_TEXT, label, { language, tags: true }));
    for (const w of scrub.why) log.warn(`scrubs: ${w}: keeping original sale text`);
    const talon = await withTalon(scrub.plan, giftsOf(built), archives,
      (language, label) => read.text(TALON_TEXT, label, { language, tags: true }));
    for (const w of talon.why) log.warn(`talon: ${w}: his words there stay the game's`);
    if (talon.plan !== scrub.plan) log.info(`talon: his words in ${talonWants(talon.plan).length} lines (another item than his milk)`);
    // (stage C: the hints' texts, read in each language; left out, the player told, when late or too big)
    // (the content module declares the typed fixes, a declaration a file, and 3 of its own beside the seed's: content.ts)
    const incompatible = fixesMadeFor(FIXES_MADE, BASE_TYPED, seedSettings);
    if (incompatible) throw new Error(incompatible);
    const fixDecls = (doorMaps(FIXES_MADE, BASE_TYPED, seedSettings) ?? []).length + 3 +
      Number(!!nightFiles(FIXES_MADE, seedSettings)) + Number(!!swordPatch(FIXES_MADE, seedSettings)) + Number(!!seedSettings.rando_magic);
    // (the plan's JSON made once and kept, its steps each in a frame of their own: w2b8, seed 6161's texts and the fit
    //  check in one frame took Longshot's 50 ms)
    let text = "", textOf: object | null = null;
    let fitted: string[] | null = null;
    const step = (name: string, t: number): void => log.info(`plan: ${name}: ${(time.now() - t).toFixed(1)} ms`);
    const fits = async (p: Plan): Promise<boolean> => {
      let t = time.now();
      const n = declarations(p) + textDeclarations(p) + fixDecls;
      step("declarations", t);
      await nextFrame();
      if (n > MAX_DECLARATIONS) {
        log.info(`plan: hints exceed declaration limit (${n}/${MAX_DECLARATIONS})`);
        return false;
      }
      t = time.now();
      text = JSON.stringify(p);
      textOf = p;
      step(`stringify (${text.length} bytes)`, t);
      await nextFrame();
      t = time.now();
      try {
        fitted = partsOfText(text);
        const bytes = fitted.reduce((sum, part) => sum + part.length, 0);
        log.info(`plan: hints fit ${bytes} stored bytes, ${n}/${MAX_DECLARATIONS} declarations`);
      } catch (error) {
        fitted = null;
        log.info(`plan: hints do not fit, ${n}/${MAX_DECLARATIONS} declarations, ${error}`);
      }
      step("parts", t);
      await nextFrame();
      return fitted !== null;
    };
    const plan = await withTexts(talon.plan as Plan, result.words, { wait: nextFrame, tell, now: () => time.now(), fits: (p) => fits(p as Plan) });
    // (no texts, or left out: the plan as it is, checked here; withTexts's plan with texts was checked by `fits`)
    if (textOf !== plan) {
      const n = declarations(plan) + textDeclarations(plan) + fixDecls;
      if (n > MAX_DECLARATIONS) throw new Error(`${n} declarations: more than Longshot's ${MAX_DECLARATIONS}`);
      await nextFrame();
      text = JSON.stringify(plan);
      fitted = null;
      await nextFrame();
    }
    const parts = fitted ?? partsOfText(text);
    await nextFrame();
    log.info(`plan: ${text.length} code units stored as ${parts.join("").length} bytes in ${parts.filter((x) => x).length} of ${PARTS} parts (the doors ${plan.dr ? JSON.stringify(plan.dr).length : 0}, shops ${plan.sh ? JSON.stringify(plan.sh).length : 0}, drops ${plan.dp ? JSON.stringify(plan.dp).length : 0}, texts ${plan.tx ? JSON.stringify(plan.tx).length : 0}) seed ${seed} ${seedStamp}`);
    await nextFrame();
    for (let k = 0; k < PARTS; k++) settings.set(partKey(k), parts[k]);
    keepPage(seed, seedStamp, FP, result.page ? { ...result.page } : undefined);   // (the Checks page's, read at the next start)
    const t3 = time.now();
    log.info(`new seed: ${seed} (${plan.mk}), ${standIn ? `${chests.length} drops read in ${maps.length} maps` : `${spots} chests' spots of its world`}, ${plan.c.length} chest changes, ` +
      `${plan.g.length} gifts, ${plan.cp.length} copies, ${(plan.fl?.b.length ?? 0) + (plan.fl?.n.length ?? 0)} starting flags; ` +
      `read ${(t1 - t0).toFixed(1)} ms, maker ${(t2 - t1).toFixed(1)} ms (its own ${(result as { wall?: number }).wall ?? "?"} ms), plan and store ` +
      `${(t3 - t2).toFixed(1)} ms, ${parts.filter(Boolean).length} parts, gives ${fnv1a(JSON.stringify(result.gives))}`);
    needRestart = true;
    if (held && !stoppedSaid) {   // (held while it was made: said now, as the game's frame may not run while held)
      stoppedSaid = true;
      log.info("play stopped: restart needed");
      notify(RESTART_TEXT, { key: "restart", seconds: 10 });
      lastNotice = time.now();
    }
  } catch (e) {
    if (mine()) makeFailed(e instanceof Error ? e.message : String(e), seed, maps);
  } finally {
    if (mine()) busy = false;
  }
}

/**
 * C1: whether the world is kept for the seed maker, read now from the game when it is not. The world is the game's own
 * only at a start where the content module declared nothing: with a stored plan (`applied`), the maps may be served with
 * that seed's chests, fixes and doors in them, so the stored plan is put away (a new seed was asked for: it was to be
 * replaced) and a restart asked for; the next start reads the maps and makes the seed. False: not kept, a restart is
 * needed first.
 */
async function worldKept(): Promise<boolean> {
  // (the setting readMaps: the kept world is not used, the maps are read again; it is put out once they are read)
  const again = settings.get("readMaps") === true;
  const kept = again ? null : keptWorld();
  if (kept) {
    log.info(`world: kept for this game (${kept.files} map files, ${kept.actors} actors, ${kept.parts} parts, hash ${kept.hash})`);
    return true;
  }
  if (applied !== null) {
    for (let k = 0; k < PARTS; k++) settings.set(partKey(k), "");
    RESTART_TEXT = MAPS_RESTART_TEXT;
    needRestart = true;
    log.warn(`world: ${again ? "to be read again (the setting readMaps)" : "not kept for this game"}, and seed ${applied.seed} is stored (the maps may be served with its changes): the stored seed put away, the maps are read at the next start`);
    return false;
  }
  let said = 0;
  const { head, stats } = await readAndKeep(nextFrame, () => Date.now(), (done, all) => {
    if (done === 1 || done - said >= 40) {
      said = done;
      notify(`Reading the game's maps (once for this version of the game): ${done} of ${all}`, { key: "world", seconds: 6 });
    }
  });
  log.info(`world: read from the game: ${stats.files} map files, ${stats.actors} actors kept, ${(stats.bytes / 1e6).toFixed(1)} MB decoded, ` +
    `${stats.ms.toFixed(0)} ms over ${stats.waits} frames (busiest slice ${stats.maxSliceMs.toFixed(1)} ms, ${stats.maxAt}); kept in ${head.parts} parts, hash ${head.hash}`);
  if (again) settings.set("readMaps", false);
  return true;
}

/** The map files whose placements a map fix adds or removes (their positions in Actors may move). */
function placementsMoved(): Set<string> {
  const typed = (FIXES_TYPED ?? []) as { target: string; placements?: { op: string }[] }[];
  return new Set(typed.filter((t) => t.placements?.some((o) => o.op !== "set")).map((t) => t.target));
}

/** Dampe's race for the plan (src/race.ts): the prize's flag, and the flow's questions found in the game's flow (as
 *  Python's race_words and gift_items: every name it asks for found, or no seed). */
async function racePlan(race: NonNullable<SeedResult["race"]>, gives: ReadonlyMap<string, string>, noLogic: boolean): Promise<RacePlan> {
  const prize = racePrize(race, gives, noLogic);
  if (!prize.changed) return { f: prize.flag, flow: race.flow, q: [] };
  const found = raceQuestions(await loadRetried(race.flow), race.asks, MOD_ID);
  await nextFrame();
  const missed = race.asks.filter((a) => !found.found.has(a));
  if (missed.length || found.odd.length) {
    throw new Error(`Dampe's race: its flow ${missed.length ? `names no ${missed.join(", ")}` : ""}${found.odd.length ? ` has questions this mod cannot route: ${found.odd.join(", ")}` : ""}`);
  }
  log.info(`Dampe's race: its first prize is ${prize.flag}: ${found.q.length} questions of the flow ask for it`);
  return { f: prize.flag, flow: race.flow, q: found.q };
}

/** Stage F: the doors' and bosses' plan (src/doors.ts) from what the game has: the doors' and requests' placements
 *  (read.placements by actor, made the game's own again where the seed in force changed them), the rematches' flow and
 *  Get_StoneOfWater as served (the seed in force's checks skipped), and the analyzed table's template row. */
async function doorsFor(ds: NonNullable<SeedResult["doors"]>): Promise<DoorsPlan | null> {
  const want = factsToRead(ds);
  const places: Place[] = [];
  for (const [map, actor] of want.maps) {
    const got = await read.placements(map, { actor });
    if (!got) throw new Error(`Dungeon entrances: no map ${map}`);
    places.push(...got);
    await nextFrame();
  }
  const own = (name: string): boolean => name.startsWith(`${MOD_ID}.`) || name.startsWith(`${modWord(MOD_ID)}.`);
  const bossFlow = want.bossFlow ? await flowOverFrames(await loadRetried(want.bossFlow)) : null;
  await nextFrame();
  const bossTwin = want.bossTwin && romfs.size(want.bossTwin) !== null ? await flowOverFrames(await loadRetried(want.bossTwin)) : null;
  await nextFrame();
  const jabuFlow = want.jabuFlow ? await flowOverFrames(await loadRetried(want.jabuFlow)) : null;
  await nextFrame();
  let sub = false;
  if (want.bossFlow) {
    const row = await read.row(ds.k.tables[1].replace(/^RSDB\//, "").replace(/\..*$/, ""), ds.k.template);
    if (!row || typeof row !== "object") throw new Error(`Boss shuffle: the event table has no row ${ds.k.template}`);
    sub = "SubFlowList" in (row as Record<string, unknown>);
  }
  const plan = doorsPlan(ds, { places: unapplied(places, applied?.dr, ds.k), bossFlow, bossTwin, jabuFlow, templateHasSubFlows: sub }, `:${RACE_ON}`, own);
  if (plan) log.info(`doors: ${plan.dm.length} doors led elsewhere (${plan.p.length} placements), ${plan.bm.length} boss rooms (flag ${plan.bf ?? "none"}), ${(plan.b ? (plan.b.tw ? 2 : 1) : 0) + (plan.j ? 1 : 0)} flows patched, ${JSON.stringify(plan).length} bytes in the plan`);
  return plan;
}

/** Stage F read back after a restart: each door's Dynamic and each room's request as the plan set them, the rows there,
 *  and this mod's events in the flows. */
async function doorsHeld(part: DoorsPlan | undefined): Promise<{ ok: boolean; why: string }> {
  if (!part) { log.info("check doors: none led elsewhere"); return { ok: true, why: "" }; }
  const dr = expandDoors(part);
  let good = 0, all = 0;
  const byMap = new Map<string, Set<string>>();
  for (const [file] of [...dr.p, ...dr.r]) byMap.set(mapOfFile(file), (byMap.get(mapOfFile(file)) ?? new Set()).add(file));
  const served = new Map<string, Record<string, unknown>>();
  for (const map of byMap.keys()) {
    for (const p of (await read.placements(map)) ?? []) served.set(`${p.file}|${p.id}`, p.params as Record<string, unknown>);
    await nextFrame();
  }
  for (const [file, id, dyn] of dr.p) {
    all++;
    const got = served.get(`${file}|${id}`);
    const fine = !!got && Object.keys(got).length === Object.keys(dyn).length && Object.entries(dyn).every(([k, v]) => got[k] === v || same(got[k], v));
    if (fine) good++;
    else log.warn(`check doors: ${id} in ${file} is ${JSON.stringify(got)}, the seed says ${JSON.stringify(dyn)}`);
  }
  for (const [file, id, ev] of dr.r) {
    all++;
    const got = served.get(`${file}|${id}`)?.RequestEventName;
    if (got === ev) good++;
    else log.warn(`check doors: the request ${id} in ${file} asks ${String(got)}, the seed says ${ev}`);
  }
  let rows = 0, rowsAll = 0;
  for (const [table, ops] of dr.w) {
    for (const op of ops as { key: string }[]) {
      rowsAll++;
      try { if (await read.row(table.replace(/^RSDB\//, "").replace(/\..*$/, ""), op.key)) rows++; else log.warn(`check doors: no row ${op.key} in ${table}`); }
      catch (e) { log.warn(`check doors: ${table} ${op.key}: ${e instanceof Error ? e.message : String(e)}`); }
    }
  }
  let events = 0, eventsAll = 0;
  for (const [target, ops] of dr.o) {
    try {
      const names = new Set((await flowOverFrames(await loadRetried(target))).events.map((e) => e.name));
      for (const op of ops as { id: string }[]) {
        eventsAll++;
        if (names.has(`${MOD_ID}.${op.id}`) || names.has(`${modWord(MOD_ID)}.${op.id}`)) events++;
        else log.warn(`check doors: no event ${op.id} in ${target}`);
      }
    } catch (e) { log.warn(`check doors: ${target}: ${e instanceof Error ? e.message : String(e)}`); eventsAll += ops.length; }
    await nextFrame();
  }
  log.info(`check doors: ${good} of ${all} placements as the seed says (${dr.dm.length} doors, ${dr.bm.length} boss rooms), ${rows} of ${rowsAll} rows, ${events} of ${eventsAll} flow events`);
  const ok = good === all && rows === rowsAll && events === eventsAll;
  return { ok, why: ok ? "" : `doors ${good} of ${all}, rows ${rows} of ${rowsAll}, flow events ${events} of ${eventsAll}` };
}

/** RaceWon kept equal to the race's prize's IsGet flag, each frame in play: the tomb's logic files read it (an asset
 *  patch served with or without a seed), so with no seed in force it follows the Hookshot's, as the game's own does. */
let raceSaid = "";
function raceMirror(): void {
  if (state().mode !== "play") return;
  const rc = applied && (applied.fp ?? "") === FP ? applied.rc : undefined;
  const f = rc?.f ?? HOOK_PRIZE;
  try {
    const want = flags.get(f) ? 1 : 0;
    if ((flags.get(`:${RACE_WON}`) ? 1 : 0) !== want && flags.set(`:${RACE_WON}`, want) && raceSaid !== `${f}=${want}`) {
      raceSaid = `${f}=${want}`;
      log.info(`Dampe's race: RaceWon set to ${want}, as ${f}`);
    }
  } catch (e) {
    if (raceSaid !== "error") { raceSaid = "error"; log.warn(`Dampe's race: ${e instanceof Error ? e.message : String(e)}`); }
  }
}

// ---- playing a seed ----

/** Step 6's fixes read back after a restart: the typed map fixes (data/fixes_typed.json, declared by the content module
 *  with the seed) and the asset patches' files (data/fixes.json's lengths and hashes). Not made on this PC: not ok. */
/** The drops' rows (grown.ts): the pick-ups and the pieces' looks the seed declares, each an item() whose row is
 *  added to the pouch's table, which an asset patch of the fixes also changes: served bigger than make_fixes made it
 *  (w2b5: 52204 bytes, made 49372). */
function dropsGrown(plan: Plan): Grown[] {
  const d = dropsByName(plan), n = d.pickups.length + d.looks.length;
  return n ? [{ tables: ["RSDB/PouchActorInfo"], why: `the drops' ${n} pick-ups' and looks' rows` }] : [];
}

/** `flowed`: files the seed's doors also patch with flow events (Get_StoneOfWater: the swallow): served bigger than
 *  make_fixes made them, their own events read back by doorsHeld. `grown`: the tables the seed's own patches add rows
 *  to, served bigger than make_fixes made them (grown.ts: the shops' shelves, the drops' pick-ups). */
async function fixesHeld(flowed: ReadonlySet<string> = new Set(), grown: readonly Grown[] = []): Promise<{ ok: boolean; why: string }> {
  const warnings = warningBatch("check fixes: ");
  try {
    return await verifyFixes(flowed, grown, warnings);
  } finally {
    warnings.flush();
  }
}

async function verifyFixes(flowed: ReadonlySet<string>, grown: readonly Grown[], warnings: ReturnType<typeof warningBatch>) {
  const typed = FIXES_TYPED as { target: string; placements?: { op: string; hash: string; path?: string; value?: unknown }[];
    rows?: RowOp[] }[] | null;
  const made = FIXES_MADE as unknown as { assets?: Record<string, [number, number]> } | null;
  if (!typed || !made?.assets) {
    log.error("check fixes: the map fixes were not made on this PC (tools/make_fixes.py): the seed is not in force");
    return { ok: false, why: "the map fixes were not made on this PC" };
  }
  const other = fixesMadeFor(made, BASE_TYPED, storedSettings);
  if (other) {
    log.error(`check fixes: ${other}: the seed is not in force`);
    return { ok: false, why: other };
  }
  let good = 0, all = 0;
  // (a table's rows, tools/make_fixes.py and tools/qol_fixes.py: each op's row read back as the game serves it, src/rowcheck.ts)
  let rowsGood = 0, rowsAll = 0;
  for (const t of typed.filter((x) => x.rows)) {
    const table = /^RSDB\/(\w+)\./.exec(t.target)?.[1] ?? "";
    const r = await rowsHeld(async (key) => (await within(timers, time.now(), read.row(table, key), 10000, `read.row ${table} ${key}`)) as Record<string, unknown> | null, t.rows!);
    rowsGood += r.held;
    rowsAll += r.all;
    for (const w of r.wrong) warnings.add(`${w} of ${table} not as the fix says`);
    await nextFrame();
  }
  warnings.flush();
  if (rowsAll) log.info(`check fixes: ${rowsGood} of ${rowsAll} table rows as the fixes say`);
  for (const t of typed.filter((x) => x.placements)) {
    const listed = ((await read.placements(mapOfFile(t.target))) ?? []).filter((p) => p.file === t.target);
    const byId = new Map(listed.map((p) => [p.id, p] as const));
    let served: Map<string, unknown> | null = null;
    let bytes: Byml | null = null;
    for (const op of t.placements ?? []) {
      all++;
      const id = op.hash.replace(/^0x/, "").padStart(16, "0");
      const p = byId.get(id);
      let fine: boolean;
      if (!listed.length) fine = false;   // (a file not read proves no removal)
      else if (op.op === "remove") fine = !p;
      else if (op.op === "add") {
        const v = op.value as { Gyaml?: string; Translate?: number[] };
        fine = !!p && p.actor === v.Gyaml && (!v.Translate || v.Translate.every((x, i) => same(p.position[i], x)));
      } else if (op.path?.startsWith("Translate/")) fine = !!p && same(p.position[Number(op.path.slice(10))], op.value);
      else if (op.path?.startsWith("Dynamic/") && !op.path.slice(8).includes("/")) {
        fine = !!p && same((p.params as Record<string, unknown>)[op.path.slice(8)], op.value);
      } else {
        // (what read.placements does not give, a Presence: the served file's own value)
        try {
          if (!bytes) { bytes = new Byml(await loadRetried(t.target)); served = bytes.placements() as Map<string, unknown>; await nextFrame(); }
          const node = (served as Map<string, never>).get(id);
          const at = node ? bytes.at(node, op.path ?? "") : null;
          fine = !!at && same(bytes.value(at), op.value);
        } catch (e) {
          warnings.add(`${t.target}: ${e instanceof Error ? e.message : String(e)}`);
          fine = false;
        }
      }
      if (fine) good++;
      else warnings.add(`${op.op} ${id}${op.path ? ` ${op.path}` : ""} in ${t.target} not as the fix says${listed.length ? "" : " (the file's placements were not read)"}`);
    }
    await nextFrame();
  }
  warnings.flush();
  log.info(`check fixes: ${good} of ${all} map placements as the fixes say`);
  // the asset patches: each file served as make_fixes made it (its length and FNV-1a 32, 128 KiB a frame)
  let same_ = 0, files = 0;
  const night = nightFiles(FIXES_MADE, storedSettings);
  const swords = swordPatch(FIXES_MADE, storedSettings);
  const scenes = scenePatches(applied ?? {}, !!storedSettings.rando_skip_cutscenes);
  for (const [path, [len, hash]] of Object.entries(made.assets)) {
    // A typed patch adds the gauge after the bottle edits. Check the joined flow once below.
    if (path === GAUGE_FLOW && applied?.sh) continue;
    files++;
    try {
      const bytes = path.endsWith(".zs") ? await loadRetried(path) : await romfs.load(path);
      if (swords && path === swords.target) {
        if (!restrictedSwordsServed(new Byml(bytes))) throw new Error("Sword age permissions or Letter slot incorrect");
        log.info("check fixes: age-specific swords and Letter slot verified");
        same_++;
        continue;
      }
      if (night && path === night.pack) {
        // The typed selector changes the pack hash. Check the selected
        // original tree, its component binding, and the stock logic alias.
        const tree = sarcFile(bytes, night.ai);
        const bsa = sarcFile(bytes, night.select.target);
        const logic = new Uint8Array(await romfs.load(night.to));
        if (!tree || fnvPart(FNV_START, tree, 0, tree.length) !== night.utilityHash ||
            !bsa || !checkNightPaths(new Byml(bsa.slice().buffer), night.select) ||
            fnvPart(FNV_START, logic, 0, logic.length) !== night.logicHash)
          throw new Error("Night Skulltula behavior not restored");
        for (const map of night.maps) {
          if (!checkNightMap(new Byml(await loadRetried(map.target)), map, BASE_TYPED))
            throw new Error("Night Skulltula logic not selected in " + map.target);
          await nextFrame();
        }
        log.info("check fixes: night Skulltula AI and original logic verified on all 18 maps");
        same_++;
        continue;
      }
      const b = new Uint8Array(bytes);
      let h = FNV_START;
      for (let at = 0; at < b.length; at += 1 << 17) { h = fnvPart(h, b, at, Math.min(b.length, at + (1 << 17))); await nextFrame(); }
      const reason = await verifyFixAsset(path, [len, hash], [b.length, h], flowed, grown, scenes,
        async () => (await flowOverFrames(bytes)).byName,
        applied?.pouchBase === undefined ? undefined :
          () => verifyCopies(pouchRows(bytes), applied.cp, applied.pouchBase!, applied.pouchStamp,
            additions(applied, has("content.item.lateName")), !!storedSettings.rando_magic, nextFrame), !!storedSettings.rando_magic);
      if (reason === null) warnings.add(`${path} served with ${b.length} bytes (hash ${h.toString(16)}), made with ${len} (${hash.toString(16)})`);
      else {
        same_++;
        if (reason) log.info(`check fixes: ${path} served with ${b.length} bytes, made with ${len}: ${reason}`);
      }
    } catch (e) {
      warnings.add(`${path}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  warnings.flush();
  log.info(`check fixes: ${same_} of ${files} patched files served as made`);
  // Dampe's race: the served flow has this mod's checks before each question the plan routes, each link as made
  let raceOk = true;
  const rc = applied?.rc;
  if (rc) {
    let held_ = 0;
    if (rc.q.length) {
      try {
        const r = raceFlowHeld(await loadRetried(rc.flow), rc, MOD_ID);
        held_ = r.held;
        for (const w of r.wrong) log.warn(`check race: ${w}`);
      } catch (e) { log.warn(`check race: ${e instanceof Error ? e.message : String(e)}`); }
    }
    raceOk = held_ === rc.q.length;
    log.info(`check race: the prize is ${rc.f}; ${held_} of ${rc.q.length} questions of the flow ask for it, each link as made; the tomb reads RaceWon (patched files above)`);
  }
  // A missing or broken bottle check can make a shuffled reward impossible to buy.
  let shopOk = true;
  if (applied?.sh) {
    const bottles = !!made.assets[GAUGE_FLOW] || !!applied.nl;
    shopOk = !bottles;
    try {
      // (read over frames: the game's DisplayShop read in one go took 50 ms of a frame, a fault that stopped the check:
      //  w2qol1, w2ckt1)
      const s = slicer({ wait: nextFrame });
      const g = await gaugeFlowHeld(await loadRetried(GAUGE_FLOW), MOD_ID, () => s.step(), bottles);
      if (bottles) shopOk = g.ok;
      for (const w of g.wrong) log.warn(`check gauge: ${w}`);
      log.info(`check gauge: ${GAUGE_FLOW} ${g.ok ? "tells the heart gauge after a purchase, as made" : `not as made (${g.wrong.length} wrong)`}`);
    } catch (e) { log.warn(`check gauge: ${e instanceof Error ? e.message : String(e)}`); }
  }
  const ok = good === all && rowsGood === rowsAll && same_ === files && raceOk && shopOk;
  return { ok, why: ok ? "the fixes as made" : `map fixes ${good} of ${all}, patched files ${same_} of ${files}${raceOk ? "" : ", Dampe's race not as made"}${shopOk ? "" : ", shop flow not as made"}` };
}

/** Verify the served lesson rewards and their completion checks after restart. */
async function songsHeld(plan: Plan): Promise<string> {
  if (!plan.songs) return "";
  const checks = songChecks(plan.songs, plan.cp);
  if (checks.error) return checks.error;
  let checked = 0;
  if (needsLessonChecks(plan)) {
    if (!plan.lessonMarks) return "Missing lesson completion checks";
    for (const rc of plan.lessonMarks.routes) {
      await nextFrame();
      try {
        const r = raceFlowHeld(await loadRetried(rc.flow), rc, MOD_ID);
        if (r.held !== rc.q.length || r.wrong.length) return rc.flow + ": lesson checks did not hold " + r.wrong.join(", ");
        checked += r.held;
      } catch (e) { return rc.flow + ": cannot verify lesson checks " + String(e); }
    }
  }
  for (const p of checks.patches) {
    await nextFrame();
    try {
      if ("flow" in p) {
        const f = await flowOverFrames(await loadRetried(p.target));
        for (const op of p.flow) for (const [key, value] of Object.entries(op.set)) {
          const got = f.byName.get(op.event)?.params?.[key];
          if (!checks.matches(value, got)) {
            return `${p.target} ${op.event} ${key}: expected ${value}, got ${String(got)}`;
          }
          checked++;
        }
      } else {
        const b = new Byml(await romfs.load(p.target));
        for (const op of p.ops) {
          const node = b.at(b.root, op.path);
          if (!node || b.value(node) !== op.value) return `${p.target} does not check ${op.value}`;
          checked++;
        }
      }
    } catch (e) { return `${p.target}: ${String(e)}`; }
  }
  log.info(`check songs: ${checked} changes verified`);
  return "";
}

async function check(plan: Plan): Promise<void> {
  const byFile = new Map<string, Map<string, string>>();
  const kinds = new Map<string, string>();   // file|id -> the actor it became (Chest size matches contents)
  for (const c of chestsOf(plan)) {
    const m = byFile.get(c.file) ?? new Map<string, string>();
    m.set(c.id, chestDrop(plan.nl === true, c.item));
    byFile.set(c.file, m);
    if (c.kind) kinds.set(`${c.file}|${c.id}`, c.kind);
  }
  const copies = new Set(plan.cp.map((c) => c.item));
  let ok = 0, all = 0, sized = 0;
  const maps = new Set([...byFile.keys()].map(mapOfFile));
  for (const map of maps) {
    const places = await read.placements(map, { param: DROP_KEY });
    for (const p of places ?? []) {
      const want = byFile.get(p.file)?.get(p.id);
      if (want === undefined) continue;
      all++;
      const d = p.params && typeof p.params === "object" ? (p.params as Record<string, unknown>)[DROP_KEY] : null;
      const kind = kinds.get(`${p.file}|${p.id}`);
      const held = d === want || (copies.has(want) && typeof d === "string" && d.endsWith(COPIES[want].id));
      if (kind !== undefined && p.actor === kind) sized++;
      if (held && (kind === undefined || p.actor === kind)) ok++;
      else if (!held) log.warn(`mismatch: ${p.id} in ${p.file} holds ${String(d)}, the seed says ${want}`);
      else log.warn(`mismatch: ${p.id} in ${p.file} is ${String(p.actor)}, the seed says ${kind} (chest size)`);
    }
  }
  // (stage G: Talon's words read back, a log line: words only, the seed is played either way)
  void checkTalon(plan).catch((e) => log.warn(`check talon: ${e instanceof Error ? e.message : String(e)}`));
  // (stage C: the hints' texts and the stones' flow read back, beside the checks below)
  void checkTexts(plan, nextFrame, loadRetried).catch((e) => log.warn(`check texts: ${e instanceof Error ? e.message : String(e)}`));
  // (stage D: the shops' shelves, goods lists and map files read back)
  if (plan.sh) void checkShops(plan.sh, nextFrame, loadRetried).catch((e) => log.warn(`check shops: ${e instanceof Error ? e.message : String(e)}`));
  if (plan.options) log.info(`check options: stored options for seed ${plan.seed} ${plan.st}`);
  log.info(`check: seed ${plan.seed} (${plan.mk}) kept, not made again; chests in the game: ${ok} of ${plan.c.length} as the seed says (${all} found)` +
    (kinds.size ? `; sizes ${sized} of ${kinds.size} as the seed says` : ""));
  // step 6's map fixes read back (fixesHeld): each placement removed gone, each added there as the fix says, each value
  // set as it says; and each asset patch's file served as it was made
  const changedFlows = new Set(plan.dr ? expandDoors(plan.dr).o.map(([target]) => target) : []);
  for (const target of songFlows(plan)) changedFlows.add(target);
  const fixes0 = await fixesHeld(changedFlows,
    [...(plan.sh ? [{ tables: plan.sh.t, why: "the shops' rows (read back by check shops)" }] : []), ...dropsGrown(plan)]);
  const doorsOk = await doorsHeld(plan.dr);
  const songError = await songsHeld(plan);
  const fixes = { ok: fixes0.ok && doorsOk.ok && !songError, why: [fixes0.ok ? "" : fixes0.why, doorsOk.why, songError].filter(Boolean).join(", ") };
  let flagsOk = true;
  if (plan.fl) {
    try {
      // (romfs reads through the mods' layers: the served list, with this mod's patch)
      const bytes = await loadRetried(plan.fl.t);
      const bools = { ...startBools(storedSettings), ...Object.fromEntries((plan.sh?.S ?? []).map((s) => [shelfFlag(s), true])) }, ints = startInts(storedSettings);
      await nextFrame();
      const b = findFlags(bytes, "Bool", Object.keys(bools)).filter((f) => (f.now !== 0) === bools[f.name]).length;
      await nextFrame();
      const n = findFlags(bytes, "Int", Object.keys(ints)).filter((f) => (f.now | 0) === ints[f.name]).length;
      await nextFrame();
      // (values at the plan's own positions: a list whose order moved since would show here)
      const hereB = valuesAt(bytes, "Bool", plan.fl.b.map(([i]) => i)), hereN = valuesAt(bytes, "Int", plan.fl.n.map(([i]) => i));
      const posB = plan.fl.b.filter(([, v], k) => hereB[k] === v).length;
      const posN = plan.fl.n.filter(([, v], k) => hereN[k] === v).length;
      await nextFrame();
      const fx = formulasHeld(bytes, plan.fl.f ?? [], plan.fl.e ?? []);
      log.info(`check flags: a new game starts with ${b} of ${Object.keys(bools).length} truth values and ${n} of ${Object.keys(ints).length} numbers as the seed says ` +
        `(${posB} of ${plan.fl.b.length} and ${posN} of ${plan.fl.n.length} at the plan's positions); ${fx.ok} of ${fx.all} formulas and enums as the seed says`);
      flagsOk = posB === plan.fl.b.length && posN === plan.fl.n.length && fx.ok === fx.all;
    } catch (e) {
      log.warn(`check flags: ${e instanceof Error ? e.message : String(e)}`);
      flagsOk = false;
    }
  }
  if (settings.get("play") === true) {
    // (tests only: the play test's realm cannot read settings; it reads the part of the plan it drives from here)
    // (a line each: a log line is cut short past its length)
    for (const c of chestsOf(plan)) if (c.file.includes("/KokiriForest_Child_")) log.info(`play chest: ${JSON.stringify([c.file, c.id, c.item, c.own])}`);
    for (const g of giftsOf(plan)) log.info(`play gift: ${JSON.stringify(g)}`);
    log.info(`play plan: ${JSON.stringify({ si: plan.si ?? [] })}`);
  }
  const drops = await dropsHeld(plan);
  if (ok === plan.c.length && flagsOk && fixes.ok && drops.ok) { inForce = true; startUpgrades(plan); startHolders(String(plan.seed)); startDoor(String(plan.seed)); startBossDoors(plan.dr); startWarp(plan.dr); shopsInForce(buying() ? undefined : plan.sh); void playDrive(plan); void fixDrive(plan); void doorDrive(plan); startSwaps(plan); startPedestalOf(plan); void dropsDrive(plan); if (buying()) void buyDrive(plan.sh); if (settings.get("cwDrive") === true) void cwDrive(); }
  else if (settings.get("trust") === true) {
    // (tests only: a fake game that applies no content shows none of it; the real game's run checks it)
    log.warn(`seed ${plan.seed}: ${ok} of ${plan.c.length} chests, flags ${flagsOk ? "as it says" : "not as it says"}; played anyway (trust, tests only)`);
    inForce = true;
    startUpgrades(plan);
    startHolders(String(plan.seed));
    startDoor(String(plan.seed));
    shopsInForce(plan.sh);
    startSwaps(plan);
    startPedestalOf(plan);
    void playDrive(plan);
    void dropsDrive(plan);
  }
  else {
    // (the content stage adds none of a mod's content when one placement is missing: the seed is not in the game)
    log.error(`seed ${plan.seed} not in force: ${ok} of ${plan.c.length} chests as it says, flags ${flagsOk ? "as it says" : "not as it says"}, ${fixes.why}${drops.ok ? "" : `, ${drops.why}`}`);
    holdPlay(`The seed is not in the game as it was made (chests ${ok} of ${plan.c.length}${flagsOk ? "" : ", flags differ"}${fixes.ok ? "" : `, ${fixes.why}`}${drops.ok ? "" : `, ${drops.why}`}).`);
  }
}

/** Talon's words as the plan says, in each archive it changed (talon.ts). */
async function checkTalon(plan: Plan): Promise<void> {
  for (const [language, label, want] of scrubTextWants(plan)) {
    const got = await read.text(SCRUB_TEXT, label, { language, tags: true });
    if (got !== want) log.warn(`check scrubs: ${language} ${label} offer mismatch`);
  }
  const wants = talonWants(plan);
  if (!wants.length) return;
  let ok = 0;
  for (const [language, label, want] of wants) {
    const got = await read.text(TALON_TEXT, label, { language, tags: true });
    if (got === want) ok++;
    else log.warn(`check talon: ${language} ${label}: ${JSON.stringify((got ?? "null").slice(0, 80))}`);
  }
  log.info(`check talon: ${ok} of ${wants.length} lines as the seed says`);
}

/** Stage G, with a seed in force: the Master Sword answers before the story's Step06 (swordpull.ts: Open Door of Time and
 *  the door by the Song of Time), and with rando_open_door 2 the door opens once Link holds the song and an ocarina
 *  (timedoor.ts). A seed kept from an older version (made with Open Door of Time, 1) has its door's flags set by its own
 *  flag patch, so the door is open there as its logic says only once the song is held: told in the README. */
let doorStarted = false;
function startDoor(seed: string): void {
  if (doorStarted) return;   // (once a session: the sword's listeners are not added twice)
  doorStarted = true;
  // (ammo pick-ups, rupees fill the wallet, infinite ammo, ammo.ts: with the seed in force, as the door's; fixes of play,
  //  never in a seed's logic)
  startAmmo(ammoWanted(storedSettings), seed);
  if (storedSettings.rando_magic) startMagic(applied?.si);
  const watch = doorWatches(storedSettings);
  if (watch.pull) startSwordPull(Number(storedSettings.rando_open_door) === 0);
  if (watch.door) startTimeDoor();
  // (Link crawls faster, crawl.ts: with the seed in force, as the door's; a fix of play, never in a seed's logic)
  if (crawlWanted(storedSettings)) startCrawl();
  // (the one usable item on the wheel's button, wheel.ts, bug 57: with the seed in force, as the door's; Willow Woods's
  //  wheel patch was on with the randomizer)
  startWheel();
}

/** Shuffle the Master Sword (src/pedestal.ts): a seed whose pedestal is a check gives its item at the first trip through
 *  time. Once a session (startPedestal's own). */
function startPedestalOf(plan: Plan): void {
  // Keep the shared era fix that prevents phantom swords on later trips.
  const reward = storedSettings.rando_master_sword ? plan.pd : "Weapon_Sword_Master";
  if (reward) startPedestal(String(plan.seed), reward);
}

/** Progressive items (src/progressive.ts), with the seed's settings: the chests that hold an upgrade get the family's
 *  next by their location, every event's give of an upgrade too, and a gift's rule is set again (giftsFor_) whenever
 *  what Link has of a family changes. Once a session. */
let upgradesStarted = false;
function startUpgrades(plan: Plan): void {
  if (upgradesStarted) return;
  upgradesStarted = true;
  // (a chest in several map files is one chest: its id)
  const seen = new Set<string>();
  const list = chestsOf(plan).filter((c) => familyOf(c.item) >= 0 && !seen.has(c.id) && !!seen.add(c.id))
    .map((c) => ({ id: c.id, item: c.item, folder: c.file.split("/")[1] ?? "" }));
  startProgressive(String(plan.seed), !!storedSettings.rando_progressive, list);
  onLevels(() => { if (giftMap && applied) void giftsFor_(giftMap, applied); });
}

async function checkPractice(bits: number): Promise<void> {
  const patches = practicePatches(bits);
  let checked = 0;
  for (const p of patches) {
    try {
      const f = await flowOverFrames(await loadRetried(p.target));
      for (const op of p.flow) {
        const e = f.byName.get(MOD_ID + "." + op.id);
        if (op.op === "action") {
          if (e?.does !== "EventWait" || e.params?.Frames !== 1 || e.next !== null)
            throw new Error("missing exercise end");
        } else {
          const then = op.then === "PracticeEnd" ? MOD_ID + "." + op.then : op.then;
          if (e?.cases.get(0) !== then || e.cases.get(1) !== op.before) throw new Error("missing " + op.id);
        }
      }
      checked++;
    } catch (e) { log.warn(`lessons: cannot verify ${p.target}: ${e}`); }
  }
  log.info(`lessons: verified ${checked} of ${patches.length} practice skips`);
}

async function checkVideos(bits: number): Promise<void> {
  for (const p of videoPatches(bits)) {
    try {
      const f = await flowOverFrames(await loadRetried(p.target));
      for (const op of p.flow) {
        const e = f.byName.get(MOD_ID + "." + op.id);
        if (e?.cases.get(0) !== op.then || e.cases.get(1) !== op.before)
          throw new Error("missing redirect " + op.id);
      }
      log.info(`videos: verified ${p.flow.length} in ${p.target}`);
    } catch (e) { log.warn(`videos: cannot verify ${p.target}: ${e}`); }
  }
}

async function checkForestScenes(): Promise<void> {
  try {
    for (const p of forestPatches()) {
      const f = await flowOverFrames(await loadRetried(p.target));
      for (const op of p.flow) {
        const e = f.byName.get(MOD_ID + "." + op.id);
        if (e?.cases.get(0) !== op.then || e.cases.get(1) !== op.before) {
          log.warn(`forest: missing redirect ${op.id}`);
          return;
        }
      }
    }
  } catch (e) { log.warn(`forest: cannot read the scene checks: ${e}`); return; }
  log.info("forest: goodbye and owl skips verified");
}

function startForestScenes(): void {
  // Even if the file readback fails, a skipped goodbye must not send Link
  // out of the forest again. Only the game's own completion flags count.
  void checkForestScenes();
  let frames = 0;
  update.on(() => {
    if (++frames % 30) return;
    const s = state();
    if (s.mode !== "play" || s.loading) return;
    if (flags.has(GOODBYE) && flags.get(GOODBYE) === 0 && flags.has(GIFT) && flags.get(GIFT) === 1)
      flags.set(GOODBYE, 1);
    if (flags.has(OWL) && flags.get(OWL) === 0 && flags.has("Step_Goto_HyruleCastle") && pastOwl(flags.enumValue("Step_Goto_HyruleCastle")))
      flags.set(OWL, 1);
  });
}

/** Stage B's swaps (src/swaps.ts): the lying pieces, the containers, the sun's shot and Ruto's Letter of the plan give
 *  its item in their own's place. */
function startSwaps(plan: Plan): void {
  if (plan.forestSkip && storedSettings.rando_skip_cutscenes) startForestScenes();
  if (plan.videos && storedSettings.rando_skip_cutscenes) void checkVideos(plan.videos);
  if (plan.practice && storedSettings.rando_skip_cutscenes) void checkPractice(plan.practice);
  if (plan.sh) {
    try { startShelfPoses(plan.sh.S); }
    catch (e) { log.warn(`Shelf poses unavailable: ${e}`); }
  }
  // (dungeon items Anywhere first: the key rings' sizes the swaps' grants read, the chests' rewards by place, keyplay.ts;
  //  a gift's or a shelf's counted after it, TEMPORARY until Longshot's gift by name)
  startKeys(String(plan.seed), plan.dk);
  giftTicks.push(keyCheckDone);
  const lessons = plan.lessonMarks;
  if (plan.nl === true && lessons) {
    const pending = new Map<string, number>();
    let warned = false;
    const sync = () => {
      if (!pending.size) return;
      const s = state();
      if (s.mode !== "play" || s.loading) return;
      for (const [flag, value] of pending) {
        try {
          if (flags.get(flag) === value || flags.set(flag, value)) pending.delete(flag);
        } catch (e) {
          if (!warned) log.warn(`lessons: retrying ${flag}: ${e}`);
          warned = true;
        }
      }
    };
    trackLessons(done => {
      // A slot change supersedes any writes still pending for the previous save.
      for (const [key, page] of lessons.ids) pending.set(":" + lessonId(key), done.has(page) ? 1 : 0);
      sync();
    });
    update.on(sync);
  }
  // (a shelf's dungeon item: the sale's get window names the game's plain key, so the named item's notice here)
  soldHooks.push(keyCheckDone);
  const d = dropsByName(plan);
  // (a piece showing its look is swapped as the pick-ups are, pickswap.ts: left out here)
  const list: Swap[] = piecesSwapped(d.swaps, d.named).map((w) => ({ id: w.id, name: `${w.own} ${w.id}`, swap: { own: w.own, gives: w.gives },
    folder: w.folder, at: [w.at[0] ?? 0, w.at[1] ?? 0, w.at[2] ?? 0] as [number, number, number] }));
  // (and the gifts whose Piece of Heart the flow's heart step counts besides the seed's item, or the reverse)
  for (const [key, item] of giftsOf(plan)) {
    if (plan.songs?.[key]) continue;  // the scene itself already shows and gives its new item
    const own = giftSwapOf(key, GIFT_BY_KEY.get(key)?.olds ?? [], item);
    if (own) list.push({ id: giftHash(key), name: `gift ${key}`, swap: { own, gives: item }, folder: GIFT_BY_KEY.get(key)?.area ?? "", at: [0, 0, 0] });
  }
  startPieces(String(plan.seed), list, d.looks.length > 0);
  giftTicks.push(giftTicked);
  // (a Skulltula's pick-up taken: the seed's item in its place, pickswap.ts)
  const sources = d.pickups.map(p => p.source);
  for (const s of d.skulls) {
    // Older plans shared templates but did not store hashes. Use the served
    // actor's identity so map aliases cannot pay twice.
    if (sources[s.pick].startsWith("legacy-")) {
      sources[s.pick] = skullIds.get(`${s.file}|${s.at}`) ?? sources[s.pick];
    }
  }
  startPickSwaps(d.pickups.map(p => p.item), d.looks.map(l => l.item), lookPlaces(d.named, d.swaps),
    String(plan.seed), guardHeal, undefined, undefined, sources);
}

/** Stage B read back with the seed in force (check()): each Skulltula placement of the plan drops its pick-up in the
 *  served file, at the position the plan says (its Hash kept for the drive); each piece shows its look. A Skulltula not as
 *  the plan says holds the seed out of force (the key would be on another actor, or none: the item lost); a look not
 *  shown is said only (the piece still gives the seed's item, swaps.ts). */
async function dropsHeld(plan: Plan): Promise<{ ok: boolean; why: string }> {
  const d = dropsByName(plan);
  if (!d.skulls.length && !d.named.length) return { ok: true, why: "" };
  // (the served Skulltula files, each placement's drop as the plan says: read back)
  const byFile = new Map<string, typeof d.skulls>();
  for (const s of d.skulls) byFile.set(s.file, [...(byFile.get(s.file) ?? []), s]);
  let ok = 0;
  for (const [file, rows] of byFile) {
    try {
      const b = new Byml(await loadRetried(file));
      const actors = b.array(b.dict(b.root).get("Actors")!);
      for (const s of rows) {
        const node = actors[s.at];
        const h = node ? b.dict(node).get("Hash") : undefined;
        if (h) skullIds.set(`${s.file}|${s.at}`, String(b.value(h)));
        const v = node ? b.at(node, `Dynamic/${DROP_KEY}`) : null;
        const got = v ? String(b.value(v)) : "none";
        // (the actor at the plan's position a Gold Skulltula still: a file whose placements moved would have the key
        //  on another actor)
        const g = node ? b.dict(node).get("Gyaml") : undefined;
        const actor = g ? String(b.value(g)) : "none";
        if (actor === "Enemy_Skulltula_Gold" && got.endsWith(`_${pickupId(s.pick)}`)) ok++;
        else log.warn(`drops check: ${file} Actors/${s.at} is ${actor} and drops ${got}, the plan's ${pickupId(s.pick)} (${s.item}) on a Gold Skulltula`);
      }
    } catch (e) { log.warn(`drops check: ${file}: ${e instanceof Error ? e.message : String(e)}`); }
    await nextFrame();
  }
  log.info(`drops check: ${ok} of ${d.skulls.length} Skulltula placements drop the plan's pick-up in the served files`);
  let looksOk = 0;
  for (const map of new Set(d.named.map((n) => mapOfFile(n.file)))) {
    const byId = new Map(((await read.placements(map)) ?? []).map((p) => [`${p.file}|${p.id}`, p.actor] as const));
    for (const n of d.named.filter((x) => mapOfFile(x.file) === map)) {
      const a = byId.get(`${n.file}|${n.id}`) ?? "none";
      if (a.endsWith(`_${d.looks[n.look].id}`)) looksOk++;
      else if (n.id === LAKE_SPOT) return { ok: false, why: "Lake Hylia's replacement pickup is missing" };
      else log.warn(`drops check: ${n.id} in ${n.file} is ${a}, the plan's look ${d.looks[n.look].id} (${d.looks[n.look].item})`);
    }
  }
  log.info(`drops check: ${looksOk} of ${d.named.length} pieces show the plan's look`);
  return ok === d.skulls.length ? { ok: true, why: "" } : { ok: false, why: `Gold Skulltulas' drops ${ok} of ${d.skulls.length}` };
}

/** Tests only (setting `dropsDrive`): the plan's drops said, a line each ("drops plan: " JSON), and Link driven to a
 *  Skulltula and a piece of the plan in a child's map (src/dropsdrive.ts). */
async function dropsDrive(plan: Plan): Promise<void> {
  if (settings.get("dropsDrive") !== true) return;
  const d = dropsByName(plan);
  // (the test pins name Skulltulas and pieces by hash: those driven, each; else one of each in a child's map)
  const pinned = new Set(pins().map(([h]) => h));
  // (each pick-up's pouch as the plan sets it, as the game serves it, and its item's own: what the pouch adds)
  for (const [k, p] of d.pickups.entries()) {
    if (pinned.size && !d.skulls.some((s) => s.pick === k && pinned.has(skullIds.get(`${s.file}|${s.at}`) ?? ""))) continue;
    if (!pinned.size && k > 0) continue;
    const served = `:${p.id}`;
    let mine: unknown = null, its: unknown = null;
    try { mine = await read.component(served, "PouchContent"); } catch (e) { mine = `not read: ${e}`; }
    try { its = await read.component(p.item, "PouchContent"); } catch (e) { its = `not read: ${e}`; }
    log.info(`drops plan: pick-up ${p.id} (${p.item}): plan sets ${JSON.stringify(p.components)}, adds ${p.add.join(",") || "nothing"}`);
    log.info(`drops plan: pick-up ${p.id} served ${served}: PouchContent ${JSON.stringify(mine).slice(0, 700)}`);
    log.info(`drops plan: pick-up ${p.id} its item ${p.item}: PouchContent ${JSON.stringify(its).slice(0, 700)}`);
  }
  // (the plan's rows, after the pouch lines and only the pinned ones when pinned: Longshot drops a mod's log lines past
  //  100 a second, and w2b5b lost the pouch lines behind some 190 of these)
  const isPinned = (s: { file: string; at: number }): boolean => pinned.has(skullIds.get(`${s.file}|${s.at}`) ?? "");
  for (const s of d.skulls) if (!pinned.size || isPinned(s)) log.info(`drops plan: skull ${JSON.stringify([s.file, s.at, s.item, s.pick])}`);
  for (const n of d.named) if (!pinned.size || pinned.has(n.id)) log.info(`drops plan: look ${JSON.stringify([n.file, n.id, d.looks[n.look].item])}`);
  if (!pinned.size) for (const w of d.swaps) log.info(`drops plan: swap ${JSON.stringify([w.id, w.own, w.gives])}`);
  log.info(`drops plan: ${d.skulls.length} skulls, ${d.named.length} looks, ${d.swaps.length} swaps${pinned.size ? ` (${pinned.size} pinned said)` : ""}`);
  if (pinned.size) {
    const targets: DropTarget[] = [];
    for (const s of d.skulls) {
      const id = skullIds.get(`${s.file}|${s.at}`);
      if (id && pinned.has(id)) targets.push({ kind: "skull", map: mapOfFile(s.file), id, want: pickupId(s.pick), item: s.item });
    }
    for (const n of d.named) if (pinned.has(n.id)) targets.push({ kind: d.looks[n.look].base === "Obj_Heart_Container" ? "container" : "piece", map: mapOfFile(n.file), id: n.id, want: d.looks[n.look].item });
    for (const t of targets) log.info(`drops plan: drive ${JSON.stringify(t)}`);
    await dropsDriveRun(targets);
    return;
  }
  const child = (f: string): boolean => /_Child_|InsideTheDekuTree|DekuTree/.test(f);
  const skull = d.skulls.find((s) => child(s.file) && /KokiriForest|LostWood|HyruleField|DekuTree/.test(s.file)) ?? d.skulls.find((s) => child(s.file));
  const piece = d.named.find((n) => child(n.file) && /HyruleField|ZoraRiver|LonLon|KakarikoVillage/.test(n.file)) ?? d.named.find((n) => child(n.file));
  const targets: DropTarget[] = [];
  if (skull) {
    const id = skullIds.get(`${skull.file}|${skull.at}`);
    if (id) targets.push({ kind: "skull", map: mapOfFile(skull.file), id, want: pickupId(skull.pick) });
  }
  if (piece) targets.push({ kind: "piece", map: mapOfFile(piece.file), id: piece.id, want: d.looks[piece.look].item });
  await dropsDriveRun(targets);
}
/** (a Skulltula's id by its file and position: the plan keeps the position, the served file its Hash) */
const skullIds = new Map<string, string>();

/** A map file's map name, as read.placements takes it: Banc/<folder>/<map>_<Dynamic|Static>.bcett.byml.zs -> <map>. */
export function mapOfFile(file: string): string {
  const base = file.slice(file.lastIndexOf("/") + 1);
  return base.replace(/_(Dynamic|Static)\.bcett\.byml(\.zs)?$/, "");
}

const folders = new Map<string, string>();
/** The Banc folder of a map: its placements' file's, or the map's name before its first "_". */
async function folderOf(map: string): Promise<string> {
  const known = folders.get(map);
  if (known) return known;
  let folder = map.split("_")[0];
  try {
    const places = await read.placements(map, { param: DROP_KEY });
    const file = places?.[0]?.file;
    if (file && file.startsWith("Banc/")) folder = file.split("/")[1];
  } catch {
    // (a map too big to read whole: its name's first part)
  }
  folders.set(map, folder);
  return folder;
}

let giftMap = "";
let giftHandles: { remove(): boolean }[] = [];

/** The gifts of the map Link is in: their rules set (the old ones taken away). A gift's rule is by its old item and
 *  this map, so another map's give of that item is never changed. */
async function giftsFor_(map: string, plan: Plan): Promise<void> {
  for (const h of giftHandles) h.remove();
  giftHandles = [];
  if (!map) return;
  const folder = await folderOf(map);
  if (giftMap !== map) return;   // (Link went on meanwhile: the next map's call sets its own)
  const items = giftsOf(plan);
  // (tests: the gifts named by giftsHere are given in this map, as if it were their folder)
  const here = String(settings.get("giftsHere") ?? "").split(",").map((x) => x.trim()).filter((k) => items.has(k));
  const { rules, conflicts } = giftRules(folder, items, plan.songs, map);
  for (const key of here) {
    const one = giftRules(GIFT_BY_KEY.get(key)!.area, new Map([[key, items.get(key)!]]));
    rules.push(...one.rules);
  }
  // (Progressive items: a gift whose seed item is an upgrade gives its family's next, set again as Link's levels change)
  for (const r of rules) r.item = giveNow(r.item);
  try {
    for (const r of rules) giftHandles.push(rewards.add({ where: { gives: r.gives, map }, give: { item: r.item } }));
  } catch (e) {
    const holder = claimHolder(e);
    if (holder === null) throw e;
    rewardsTaken(holder);
    return;
  }
  if (rules.length || conflicts.length) {
    // (one line each: the game's log cuts a long line)
    log.info(`gifts: ${map} (${folder}): ${rules.length} rules${conflicts.length ? `, ${conflicts.length} not told apart` : ""}`);
    for (const r of rules) log.info(`gift: ${r.key} ${r.gives} -> ${r.item}`);
    for (const c of conflicts) log.warn(`gift not told apart: ${c}`);
  }
}

// ---- each frame ----

/** The starting items (start_items.txt), given to a save that does not hold them, once a session each (as the Python
 *  build's oot_start_items and willow-woods' giveStartItems: an item used up since is given again at the next start). */
const startAsked = new Set<string>();
function giveStart(plan: Plan): void {
  const s = state();
  if (s.mode !== "play" || s.loading || !plan.si?.length) return;
  for (const [name, ammo, count] of plan.si) {
    const key = `start:${plan.seed}:${name}`;
    if (startAsked.has(key)) continue;
    let has: number | null = null;
    try { has = holding(name); } catch { return; }
    if (has === null) return;   // (the pouch can't be read yet: the next frame)
    // (Progressive items: a starting tier above the first is given as the tiers up to it, one at a time: a tier given
    //  in order is itself. The willow-woods mod's starttiers.ts)
    const f = familyOf(name);
    if (storedSettings.rando_progressive && f >= 0) {
      let lvl = 0;
      try { lvl = level(f, (n) => holding(n) ?? 0); } catch { return; }
      const give = startTier(name, lvl);
      if (!give) { startAsked.add(key); continue; }
      const step = `${key}:${give}`;
      if (startAsked.has(step)) continue;   // (the next tier once this one is held)
      startAsked.add(step);
      log.info(`starting item ${name}: ${give} (tier ${lvl + 1} of the family)`);
      void grant(give, { key: step }).then((r) => log.info(`starting item ${give}: ${JSON.stringify(r)}`), (e) => log.warn(`starting item ${give}: ${e}`));
      continue;
    }
    startAsked.add(key);
    if (has > 0) continue;
    log.info(`starting item ${name}${ammo ? ` with ${count} ${ammo}` : ""}`);
    grant(name, { key }).then((r) => log.info(`starting item ${name}: ${JSON.stringify(r)}`), (e) => log.warn(`starting item ${name}: ${e}`));
    if (ammo && count > 0) void grant(ammo, { count: Math.min(count, 999), key: `${key}:ammo` });
  }
}

update.on(() => {
  if (timers.length) {
    const now = time.now();
    for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= now) timers.splice(i, 1)[0].fire();
  }
  raceMirror();
  rewardsFree();
  // (the make step's watch: a make() cut by a fault, or stuck, ends as a failure, told)
  if (busy && time.now() - makeBeat > makeQuiet && makingFor) {
    const { seed, maps } = makingFor;
    makeId++;
    busy = false;
    makeFailed(`the seed maker stopped: nothing moved for ${Math.round(makeQuiet / 1000)} s (a fault in the mod's script cut it; ` +
      `the log's "fault in" line says where)`, seed, maps);
  }
  // (while the first seed is made, seconds: play held, so nothing is played that the seed will change)
  if (busy && !held && state().mode === "play" && !state().loading) {
    held = pause();
    log.info("play held: the seed is being made");
  }
  if (holdWhy && !needRestart && !held && state().mode === "play") {
    held = pause();
    log.warn(`play held: ${holdWhy}`);
  }
  if (settingsError && !sameSeed()) return;
  if (needRestart) {
    const s = state();
    if (s.mode === "play" && !stoppedSaid) {
      if (!held) held = pause();   // (held already while the seed was made)
      stoppedSaid = true;
      log.info("play stopped: restart needed");
    }
    const now = time.now();
    if (now - lastNotice > 9000) {
      notify(RESTART_TEXT, { key: "restart", seconds: 10 });
      lastNotice = now;
    }
    return;
  }
  if (sameSeed()) {
    if (!inForce) return;   // (until check() says so, or never: told)
    giveStart(applied!);
    const map = state().map ?? "";
    if (map !== giftMap) {
      giftMap = map;
      void giftsFor_(map, applied!);
    }
    return;
  }
  if (busy) return;
  const seed = wantedSeed();
  if (appliedSeed === seed && !applied) return;   // (a plan of this number an older version of the mod made: told at the start)
  if (isWanted(storedPlan())) return;   // (made this session: waits for the restart above)
  const maps = mapsToRead();
  if (maps.length && failedFor !== `${seed}|${maps.join(",")}`) { makingFor = { seed, maps }; void make(seed, maps); }
});

/** Tests only (setting `play`): Link put before the Kokiri Forest chests whose item he can be seen to get, then the
 *  Skulltula house's man (the play test presses A and reads what the game gives). */
const NOT_HELD = /^(TBox_Rupee|Obj_Heart|Item_Dungeon|TBox_|Item_Arrow_|Item_Bomb_|Item_DekuNut|Item_DekuStick)/;
async function playDrive(plan: Plan): Promise<void> {
  if (settings.get("play") !== true) return;
  const ids = chestsOf(plan).filter((c) => c.file.includes("/KokiriForest_Child_") && c.id !== "3c5bb811b4cf54dd" && !NOT_HELD.test(c.item)).map((c) => c.id);
  const house: [number, number, number] = [-26.5, 110.1, 74.5];
  const targets = await driveTargets("KokiriForest_Child", [...new Set(ids)], [
    { key: "gift skulltula_house_10", map: "KakarikoVillage_Child", at: house, face: [-26.5, 109.9, 72.5] },
    { key: "gift skulltula_house_20", map: "KakarikoVillage_Child", at: house, face: [-26.5, 109.9, 72.5] },
    ...(plan.sh ? await shopTargets(plan.sh) : []),
  ]);
  drive(targets);
}

/** Tests only (setting `fixDrive`: "door" or "chu"): Link made the drive's age, and where the map fixes moved a
 *  placement of its map's files or changed its Presence, the served placement's actor and place said (one "fix drive:
 *  <drive> moved: " JSON line each); the fixes test goes there and finds the live actors at those places.
 *  door: the Market's adult files (the Door of Time out of the way, Sheik aside: door_away), Link an adult.
 *  chu: the Market's child files (the Bombchu Shop's keeper there from the start, its "Closed" sign gone:
 *  bombchu_presence), Link a child. */
const FIX_DRIVES: Record<string, { files: RegExp; age: "adult" | "child"; at: [number, number, number]; gone?: string }> = {
  door: { files: /\/Market_Adult_(Static|Dynamic)\./, age: "adult", at: [-4, 0.3, 3] },
  // (gone: the actor of the placement the fix takes out, Python's BOMBCHU_SIGN; the served ones near are said, so that
  //  the test can tell one more live, the one taken out, from those that stay)
  chu: { files: /\/Market_Child_(Static|Dynamic)\./, age: "child", at: [0, 0.3, 2.5], gone: "Land_HrlCity_ShopSign_A_01" },
};
async function fixDrive(_plan: Plan): Promise<void> {
  const want = String(settings.get("fixDrive") ?? "").split(",").map((x) => x.trim());
  const name = Object.keys(FIX_DRIVES).find((n) => want.includes(n));
  if (!name) return;
  const d = FIX_DRIVES[name];
  for (let k = 0; k < 600 && (state().mode !== "play" || state().loading); k++) await nextFrame();
  const age = await setAge(d.age).catch((e) => ({ done: false, map: null, why: String(e) }));
  log.info(`fix drive: ${d.age}: ${JSON.stringify(age)}`);
  const typed = (FIXES_TYPED ?? []) as { target: string; placements?: { op: string; hash: string; path?: string }[] }[];
  const moved: [string, string, string, number[], string][] = [];
  for (const t of typed.filter((x) => d.files.test(x.target))) {
    const map = mapOfFile(t.target);
    const byId = new Map(((await read.placements(map)) ?? []).filter((p) => p.file === t.target).map((p) => [p.id, p] as const));
    for (const op of t.placements ?? []) {
      const kind = op.op !== "set" ? "" : op.path?.startsWith("Translate/") ? "moved" : op.path === "Presence/FlagName" ? "presence" : "";
      if (!kind) continue;
      const p = byId.get(op.hash.replace(/^0x/, "").padStart(16, "0"));
      if (p) moved.push([map, p.id, p.actor, [...p.position], kind]);
    }
  }
  if (d.gone) {
    const keeper = moved.find(([, , a, p, k]) => k === "presence" && !a.startsWith("BGM_") && p[1] > -1000);
    const all = (await Promise.all([...new Set(moved.map(([m]) => m))].map((m) => read.placements(m)))).flatMap((x) => x ?? []);
    const near = keeper ? all.filter((p) => p.actor === d.gone && Math.hypot(...[0, 1, 2].map((k) => p.position[k] - keeper[3][k])) < 15) : [];
    log.info(`fix drive: ${name} gone: ${JSON.stringify([d.gone, keeper ? keeper[3] : null, near.length])}`);
  }
  // (one line each: the game's log cuts a long line)
  for (const m of moved) log.info(`fix drive: ${name} moved: ${JSON.stringify(m)}`);
  log.info(`fix drive: ${name}: ${moved.length}`);
  // Link put among them once the test has brought him to their map (the middle of the placements that stand in
  // the map, the sunk ones and sounds left out), as Go there puts him: settled, setPosition asked each frame until it takes
  const inRoom = moved.filter(([, , actor, p]) => p[1] > -1000 && !actor.startsWith("BGM_"));
  if (!inRoom.length) return;
  const mid = [0, 1, 2].map((k) => inRoom.reduce((a, [, , , p]) => a + p[k], 0) / inRoom.length);
  const to = { x: mid[0] + d.at[0], y: mid[1] + d.at[1], z: mid[2] + d.at[2] };
  let settled = 0;
  for (let k = 0; k < 60 * 120; k++) {
    await nextFrame();
    const st = state();
    if (st.mode !== "play" || st.loading || st.map !== moved[0][0]) { settled = 0; continue; }
    if (++settled < 300) continue;
    if (setPosition(to)) {
      log.info(`fix drive: ${name}: Link put at ${[to.x, to.y, to.z].map((v) => v.toFixed(1)).join(" ")}`);
      return;
    }
  }
  log.warn(`fix drive: ${name}: Link never put among the moved placements`);
}

/** Tests only (setting `buyDrive`): the Kokiri shop's shelves bought in play (src/buydrive.ts); the sales watch is not
 *  asked then (the Checks page names the seed's items, not the test pins'). */
function buying(): boolean { return settings.get("buyDrive") === true; }

/** Tests only (setting `doorDrive`): stage F in play (src/doordrive.ts). */
async function doorDrive(plan: Plan): Promise<void> {
  const want = String(settings.get("doorDrive") ?? "");
  if (want === "jabu" || want === "jabu-control") await jabuDrive(plan.dr, want === "jabu");   // (bug 298: Jabu-Jabu's mouth, src/jabudrive.ts)
  else if (want) await driveDoors(plan.dr, want);
}

/** A line on screen for the player (and the log), at most once a session each. */
const told = new Set<string>();
function tell(text: string): void {
  if (told.has(text)) return;
  told.add(text);
  log.warn(`told the player: ${text}`);
  notify(text, { key: `way2-${told.size}`, seconds: 20 });
}

if (filesChanged) {
  log.error(`seed ${applied!.seed} was made from other game files or data (${applied!.fp ?? "none"}, now ${FP}): not played`);
  holdPlay("The game's files changed since this seed was made, so it may not fit: it is not played.");
} else if (sameSeed()) {
  if (applied!.st !== STAMP) {
    log.warn(`seed ${applied!.seed} was made with other settings (${applied!.st}, now ${STAMP}): kept`);
    tell("This seed keeps its original settings. Choose a new seed number to use your new settings.");
  }
  // (Progressive items' rewards before the save's map is loaded: a chest's reward applies as its map loads, and check()
  //  puts the seed in force only after reading every patched file back, seconds after Link is in the map)
  let chestRewardsReady = true;
  try {
    if (applied!.nl) for (const [location, item] of bombChestRewards(chestsOf(applied!))) {
      rewards.add({ where: { location }, give: { item } });
    }
  } catch (e) {
    chestRewardsReady = false;
    log.error(`seed ${applied!.seed}: chest rewards unavailable: ${String(e)}`);
    holdPlay("The seed's chest rewards could not be set up.");
  }
  if (chestRewardsReady) {
    startUpgrades(applied!);
    void check(applied!);
  }
} else if (appliedSeed === wantedSeed()) {
  log.error(`seed ${appliedSeed} was kept by another version of the mod: not read, not made again`);
  holdPlay("This seed was made by another version of the mod and can't be read. Choose a new seed number and a fresh save.");
} else if (settingsError) {
  holdPlay(settingsError, "change the settings and restart.");
} else log.info(applied ? `stored seed is ${applied.seed} (settings ${applied.st}), wanted ${wantedSeed()} (settings ${STAMP})` : "no seed stored yet");

// the health bars over enemies, a boss's at the foot of the screen, and the damage numbers (health.ts, damagenum.ts):
// with or without a seed in force, each turned off by its own setting
startHealth();
startVisited();
startDamageNumbers();

// the Checks page and the spoiler (checkspage.tsx): the seed in force's, made again in a worker when it was not kept and
// its settings are this version's
const summary = sameSeed() && !filesChanged ? seedSummary(applied!.seed, applied!.st, storedSettings, NEW_PLACEMENT) : [];
startChecks(sameSeed() && !filesChanged ? applied!.seed : null, applied?.st ?? STAMP, FP, null,
  sameSeed() && !filesChanged && applied!.st === settingsStamp(storedSettings, NEW_PLACEMENT) && applied!.mk === "makeSeed"
    ? { seed: applied!.seed, settings: storedSettings, placement: NEW_PLACEMENT, gifts: giftsFor(storedSettings).map((g) => ({ key: g.key, item: g.item })) } : null, summary);

// the tracker window (tracker.tsx): its key and the pause menu's button; it reads the Checks page's state
// The host truncates long lines. Keep every active setting readable.
for (const line of summary) log.info(line);
startTracker(summary, summary.length > 0 && storedSettings.rando_no_logic === 1);

function restoreNextSeed(): void {
  if (settings.get("resetSeedOptions") !== true) return;
  settings.set("preset", 4);
  settings.set("resetSeedOptions", false);
}
settings.changed.on("resetSeedOptions", restoreNextSeed);
restoreNextSeed();
