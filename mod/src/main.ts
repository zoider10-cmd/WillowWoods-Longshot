// The entry. At a start whose stored seed is not the wanted one (a new seed number, new settings, or none yet) it makes
// the seed, on the title screen (titleseed.ts; in play when the title's make did not finish): reads the chests in the
// game (read.placements: no ids in the mod), asks the worker for the seed's items,
// finds the item copies' parts (read.component) and the starting flags' positions (romfs), keeps it all in the restart
// settings plan0..plan19, and asks for a restart, play held until then (the content module applies it at the next start).
// At a start whose stored seed is the wanted one it gives the gifts (rules.rewards, per map) and checks the chests.

import { read } from "longshot/content";
import settings from "longshot/settings";
import { profile, save } from "longshot/storage";
import { flags, state, update } from "longshot/game";
import { setAge, setPosition } from "longshot/player";
import { rewards } from "longshot/rules";
import { bombChestRewards, chestDrop } from "./bombchest.ts";
import { STANDIN_KEY } from "./chestpatch.ts";
import { held as holding } from "longshot/items";
import * as romfs from "longshot/romfs";
import { notify } from "longshot/ui";
import time from "longshot/time";
import { within, type Timer } from "./deadline.ts";
import { StartCheck, type Once } from "./startcheck.ts";
import { Ahead } from "./ahead.ts";
import log from "longshot/log";
import { ClaimError, has, version } from "longshot";
import { LONGSHOT_NEEDED, longshotLacks } from "./longshotneed.ts";
import { DECLARATIONS_MOST } from "./declmost.ts";
import { sameIdentity, seedIdentity, setSeedInForce } from "./saveseed.ts";
import { chestFlag } from "./checks.ts";
import { startStandstill } from "./standstill.ts";
import { startSaveGuard } from "./saveguard.ts";
import { startNotesAge } from "./notesage.ts";
import { beginsWith, chooseFolder, folderNow, movedWords, otherFolders, ownSaves, planHash, seedFolder } from "./savefolder.ts";
import { holdAtOnce, playHold, startPlayHold } from "./holdgame.ts";
import { addReward, mayWrite, seedLoaded, seedUpdate, setSeedPlay } from "./seedplay.ts";
import { LAUNCHER_KEEPS, lockLauncherRows } from "./launcheronly.ts";
import { MOD_ID, lineBatch, summaryLog, PASTE_NOTICES, PRESET_NAMES, PRESET_NOTICES, startsAdult, chosenSettings, encodeOptions, defaultsWrites, pasteWrites, presetLabel, presetRowIds, presetRows, readPastedSeedId, startFill, startSnapshot, type PresetSnapshot, savedSettings, isLiveRow, liveLines, liveSettings, putLiveLines, seedIdOf, seedOptions, seedSummary, cutSettings, fnv1a, settingsStamp, BUILD_VERSION } from "./fixed.ts";
import { lessonTold, heldOcarina, lessonId, lessonRoutes, needsLessonChecks, planPrices, songChecks, songFlows, songPlan } from "./songs.ts";
import { HOOK_PRIZE, RACE_ON, RACE_WON, modWord, raceFlowHeld, raceFlows, racePrize, raceQuestions, type RacePlan } from "./race.ts";
import { FP, dataCheckLine, seedSource } from "./fp.ts";
import { resized } from "./chestsize.ts";
import { RANDOM, choiceOf, drawsFrom, pickSeedNumber, pickedNotice } from "./seedpick.ts";
import { HELD_KEY, SEEN_KEY, atStart, onlyKeeps, playsOn, putBackPick, readHeldSeen, readSeen, rowsChanged, seedRowsOf, settingsMark, unreadAtStart, type Seen, type StartChoice } from "./seedchange.ts";
import { CHECKING, CHECK_STOPPED, COUNTS_NEXT, FAILED_THEN, FOLDER_REFUSED, HELD, HOLD_REFUSED, HOLD_WHAT, KEPT, MAKING, OLD_ID, PAUSED, PUT_BACK, QUIET_MS, REFUSED_KEPT, REPLACED, REPLACED_SAME, STALE, besideHold, failedHoldWhat, placeKey, placeNow, type MakePlace } from "./titleseed.ts";
import { titlePanel } from "./titlepanel.tsx";
import { holdPanel } from "./holdpanel.tsx";
import { startTitlePicture } from "./titlepicture.tsx";
import BASE_TYPED from "../data/fixes_typed.json" with { type: "json" };
import { patrolPatches } from "./patrols.ts";
import FIXES_MADE from "../data/fixes.json" with { type: "json" };
import { sarcFile } from "./mapfile.ts";
import { nightFiles, checkNightPaths, checkNightMap, Byml, FNV_START, fnvPart, doorMaps, fixesMadeFor, same, ringFix, keyOpsServed, vineCatch, catchServed, fixDeclarations,
  swordPatch, restrictedSwordsServed, PLACED_STEP } from "./fixcheck.ts";
import { rowsHeld, type RowOp } from "./rowcheck.ts";
// @driver-begin play-import
import { drive, driveTargets } from "./drive.ts";
// @driver-end play-import
import { GIFT_BY_KEY, PEDESTAL_GIFT, giftHash, giftReward, giftRules, giftsFor } from "./gifts.ts";
import { findFlags, flagsHad, formulaSets, formulasHeld, resetsAt, startBools, startInts, valuesAt } from "./flags.ts";
import { RESET_DAY, RESET_NEW_GAME, allCounts } from "./soldcounts.ts";
import { NEW_PLACEMENT, workerFile, type SeedResult } from "./maker.ts";
import { ask, seedJob } from "./seedjobs.ts";
import { WORLD_KEY, keptWorld, readAndKeep, sendWorld, worldPartKey } from "./worldstore.ts";
import { NOTE_ROWS, POTS_ROW, type PotNote, findPotMarks, isPot, marksNote, readBack, readNote, stateNote } from "./potsback.ts";
import { BLUE_POTS, PAIR_ROWS, STOOD_KEY, designOf, ownPot, pairsHeld, pairsNote, pairsOf, pairsState, placesOf, potsIn, readPairs, twinOf, type PairsNote, type PotFile } from "./potpairs.ts";
import { startPotPairs } from "./potpairsplay.ts";
import type { WorldFile } from "./port/pipeline/src/front.ts";
import { CONTAINER, actorIndex, blueRupees, blueRupeesIfRoom, dropsByName, giftSwapOf, pickupGameName, pickupId, piecesSwapped, planDrops } from "./drops.ts";
import { startPickSwaps } from "./pickswap.ts";
import { giveNow, onLevels, startProgressive } from "./progressive.ts";
import { grantPrize as grant, startHolders } from "./holders.ts";
import { ammoWanted, startAmmo } from "./ammo.ts";
import { familyOf, level, startTier } from "./families.ts";
import { giftTicked, guardHeal, startPieces, type Swap } from "./swaps.ts";
import { askRefusedKeys, keyCheckDone, startKeys } from "./keyplay.ts";
import { soldHooks } from "./shopsales.ts";
import { lookPlaces } from "./lookswap.ts";
import { LAKE_SPOT } from "./lake.ts";
// @driver-begin drops-import
import { dropsDrive as dropsDriveRun, type DropTarget } from "./dropsdrive.ts";
// @driver-end drops-import
import { checkTexts, withTexts } from "./stones.ts";
import { goingFolder } from "./goto.ts";
import { startSwordPull } from "./swordpull.ts";
import { startPedestal } from "./pedestal.ts";
import { startWornGear } from "./worngear.ts";
import { adultStartBusy, startAdultStart } from "./adultstart.ts";
import { startWayBack } from "./wayback.ts";
import { everPulled, rauruWanted, startRauru } from "./rauru.ts";
import { PIECE_ID, TRIFORCE_ITEM, huntOf } from "./triforce.ts";
import { MODEL_FEATURE, chestModels, modelGameName, type ChestModel } from "./models.ts";
import { startHunt } from "./triforcewin.ts";
import { startHearts } from "./hearts.ts";
import { crawlWanted, startCrawl } from "./crawl.ts";
import { startWheel } from "./wheel.ts";
// @driver-begin cw-import
import { cwDrive } from "./cwdrive.ts";
// @driver-end cw-import
import { LANGUAGES, textDeclarations } from "./texts.ts";
import { planPots, potsByName } from "./pots.ts";
import { potDone, startPots, type PotPay } from "./potplay.ts";
import { startBlueChests } from "./bluechests.ts";
import { startBlueSkulls } from "./blueskulls.ts";
import { startFirstStick } from "./firststick.ts";
import { startTracker } from "./tracker.tsx";
import { startMagic } from "./magic.ts";
import { giftAgain, giftTicks, isDone, keepPage, startChecks, trackLessons, tracked } from "./checkspage.tsx";
import { startHealth } from "./health.ts";
import { startVisited } from "./visited.ts";
import { startDamageNumbers } from "./damagenum.ts";
import { doorWatches, startTimeDoor } from "./timedoor.ts";
import { startBridge } from "./bridge.ts";
import { startMalonLesson } from "./malon.ts";
import { startMidoWay } from "./midoway.ts";
import { startCarpenterScene } from "./carpenter.ts";
import { startJabuDoor } from "./jabudoor.ts";
import { startMouthLog } from "./mouthlog.ts";
import { startForestExit } from "./forestexit.ts";
import { SHIELD_FLOW, shieldMissing } from "./scrubshield.ts";
import { SCRUB_TEXT, scrubTextWants, withScrubText } from "./scrubtext.ts";
import { FAIRY_PRICE_TEXT, PRICE_NUMBER, fairyWordWants, priceInts, withFairyWords } from "./fairyprices.ts";
import { TALON_TEXT, talonArchives, talonWants, withTalon } from "./talon.ts";
import { keyKinds, keyLinesLast, lineWants, TOKEN, withFoundWords, withKeyWords, withPotionWords, withTokenWords } from "./linewords.ts";
import { readFlowSliced, type Flow } from "./evflread.ts";
import { bridgeFades, bridgeView, FOREST_FLOW, giftToldAnyway, HANDOVER, forestMatches, handoverMatches, forestMissing, forestPatches, GOODBYE, GIFT, OWL, pastOwl } from "./forest.ts";
import { VIDEOS, videoMatches, videoMissing, videoPatches, voicedAlone, voicedIn, voicedThere } from "./videos.ts";
import { PRACTICE, practiceMatches, practicePatches } from "./practice.ts";
import { GAUGE_FLOW, gaugeFlowHeld } from "./gauge.ts";
import { BOSS_ROOMS_FLAG, bossEvent, doorStartFlags, expandDoors, doorsPlan, factsToRead, madeBeforeWarps, unapplied, type DoorsPlan, type Place } from "./doors.ts";
import { startBossDoors } from "./bossdoors.ts";
import { startWarp } from "./warp.ts";
// @driver-begin door-imports
import { doorDrive as driveDoors } from "./doordrive.ts";
import { jabuDrive } from "./jabudrive.ts";
// @driver-end door-imports
import { startShelfPoses } from "./shelfposes.ts";
import { checkShops, shopPlan } from "./shopentry.ts";
import { shownShelves } from "./shelflooks.ts";
import { pinPage, pinShelves, shelfFlag, shelfStartFlags, slicer } from "./shops.ts";
import type { Grown } from "./grown.ts";
import { tellHold } from "./gotnotice.ts";
import { POUCH, additions, baseStamp, baseRows, pouchGrows, pouchRows, verifyCopies } from "./pouchcopies.ts";
import { scenePatches, typedFlowMissing, verifyFixAsset } from "./fixassets.ts";
// @driver-begin buy-import
import { shopTargets } from "./shopentry.ts";
import { buyDrive } from "./buydrive.ts";
// @driver-end buy-import
// @driver-begin save-folder-import
import { saves } from "longshot/storage";
import { setSaveFolders } from "./savefolder.ts";
// @driver-end save-folder-import
import { shopsInForce } from "./shopsales.ts";
import {
  DROP_KEY, PARTS, PlanBuilder, lockSeedParts, partKey, seedOfParts, chestsOf, declarations, seedDeclarations, seedNeedsLongshot, fromParts, giftsOf, partsOverFrames, type Copy, type Plan,
} from "./plan.ts";

const SEED_RESTART_TEXT = "A new seed is ready. Close the game and start it again to play it.";
/** (C1) said when the game's maps must be read again and the stored seed's changes are in them: the stored seed is put
 *  away (a new seed number was chosen: it was to be replaced), and the next start reads the maps and makes the seed */
const MAPS_RESTART_TEXT = "Before a new seed can be made, the game's maps must be read without the old seed in them. Close the game and start it again; " +
  "the new seed is made at that start, and one more restart plays it.";
let RESTART_TEXT = SEED_RESTART_TEXT;
/** The pick's notice (seedpick.ts pickedNotice), said with the restart's this session: empty when the number was typed. */
let pickSaid = "";
/** (the pick's only while the number wanted is still the mod's pick) */
const restartLines = (): string[] => (pickSaid && pickedNumber() === wantedSeed() ? [RESTART_TEXT, pickSaid] : [RESTART_TEXT]);
const restartText = (): string => restartLines().join(" ");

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

/** The menu's stored values as the seed reads them (the rows: a preset only fills them in, fillPreset below). */
const readNext = (id: string): unknown => settings.get(id as Parameters<typeof settings.get>[0]);
const nextSettings = () => chosenSettings(readNext, settings.get("noLogic") === true);

/** The "Paste a Seed ID" row (fixed.ts readPastedSeedId), and the row that keeps the Seed ID the paste replaced. */
const PASTE_ROW = "seedIdPaste", BEFORE_ROW = "seedIdBefore";
type Row = Parameters<typeof settings.get>[0];
/** The hidden row holding the Seed number the mod picked for Random (src/seedpick.ts); a typed or pasted one differs. */
const PICKED_ROW = "seedPicked";
const pickedNumber = (): number => Number(settings.get(PICKED_ROW as Row) ?? 0) || 0;
/**
 * Two numbers kept with the profile until a seed is stored (0: none), for a start that follows a game closed early:
 * REPICK_KEY, the number the mod had picked for a seed that was to be replaced (put back with the settings, below:
 * putBackPick; Restore defaults forgets it, asking for a fresh number); PASTE_KEY, the number of a pasted Seed ID whose
 * seed is not made yet (the paste stays the player's own act at the next start: seedchange.ts atStart's `pasted`).
 */
const REPICK_KEY = "repickOf", PASTE_KEY = "pasteOf";
function keepNumber(key: string, n: number): void { try { profile.set(key, n); } catch (error) { log.warn(`${key} not kept: ${String(error)}`); } }
function keptNumber(key: string): number | null {
  try { const v = Number(profile.get(key) ?? 0); return Number.isSafeInteger(v) && v > 0 ? v : null; } catch { return null; }
}
const keepRepick = (n: number): void => keepNumber(REPICK_KEY, n);
/**
 * A Seed ID in the paste row, used: every seed row, the seed number and Preset (Custom) set to match it, the Seed ID
 * they made before kept in BEFORE_ROW and said, and the paste row emptied. A refused ID changes no other row. Read at
 * the start, before the next seed's settings are worked out (the launcher's paste: a refused ID is emptied there, so it
 * is not read again), and when the player changes the row in the Mods tab (a refused text is left for the player to
 * mend: the row may be told of each character typed). Returns the notice and whether the ID was used; null when empty.
 */
function pasteSeedId(atStart: boolean): { said: string; used: boolean } | null {
  const text = String(settings.get(PASTE_ROW as Row) ?? "");
  if (!text.trim()) return null;
  const got = readPastedSeedId(text);
  if (!got.ok) {
    if (atStart) settings.set(PASTE_ROW as Row, "" as never);
    log.warn(`Seed ID paste refused (${got.why})`);
    return { said: got.notice, used: false };
  }
  settings.set(PASTE_ROW as Row, "" as never);
  let before = "";
  try { before = seedIdOf(Number(settings.get("seed")), nextSettings()); } catch { /* the rows before made no seed */ }
  for (const [id, value] of pasteWrites(got.rows)) settings.set(id as Row, value as never);
  settings.set("seed", got.seed);
  settings.set(PICKED_ROW as Row, 0 as never);   // (a pasted number is the player's: never picked again)
  keepNumber(PASTE_KEY, got.seed);
  if (before) settings.set(BEFORE_ROW as Row, before as never);
  log.info(`Seed ID pasted: ${seedIdOf(got.seed, got.settings)} (before: ${before || "none"})`);
  return { said: PASTE_NOTICES.loaded + (before ? PASTE_NOTICES.before(before) : ""), used: true };
}
/**
 * Presets are a suggestion, not a requirement (owner 2026-12-20): choosing Beginner, Standard, Everything or Default
 * fills in its values (fixed.ts presetRows), every row stays changeable, and the seed reads the rows. In the game's Mods
 * tab the rows fill in at once (the Preset row's `changed`, below). In the launcher, with the game closed, the mod cannot
 * run: a preset chosen there fills in at the next start, before the seed's settings are worked out; a row the player
 * changed there since the last start keeps its value (fixed.ts presetFill). A Longshot with presetValues (#4407) fills a
 * preset in itself, in the launcher, the Mods tab and the Insert menu, and the start fills nothing in (fixed.ts
 * startFill); the mod's own fill-in in the Mods tab writes the same values. The Preset row and the rows it last saw are
 * kept with the profile under PRESET_KEY, so the start can tell a newly chosen preset from one already filled in.
 */
const PRESET_KEY = "presetFill";
function presetSnapshot(): PresetSnapshot | null {
  try {
    const v = profile.get(PRESET_KEY) as PresetSnapshot | null;
    return v && typeof v === "object" && typeof v.p === "number" && v.rows && typeof v.rows === "object" ? v : null;
  } catch { return null; }
}
/** the Preset row as the last snapshot saw it (a `changed` of the row that leaves it so fills nothing in) */
let presetSeen: number | null = null;
function keepPresetSnapshot(): void {
  presetSeen = Number(settings.get("preset") ?? 0);
  const rows: Record<string, string | number | boolean> = {};
  for (const id of presetRowIds()) rows[id] = settings.get(id as Row) as string | number | boolean;   // (no key row among them)
  // (not kept: the next start sees no snapshot and fills a named preset in whole, as a first start does)
  try { profile.set(PRESET_KEY, { p: presetSeen, rows }); } catch (error) { log.warn(`preset rows not kept: ${String(error)}`); }
}
function setRows(rows: Readonly<Record<string, boolean | number>>): void {
  for (const [id, value] of Object.entries(rows)) settings.set(id as Row, value as never);
}
/** Restore defaults (its row on): the Default preset filled in whole, the Seed number back to Random with the mod's pick
 *  forgotten (owner 2026-12-21: the next seed gets a fresh number, typed or picked before), the row turned off again. */
function restoreDefaults(): boolean {
  if (settings.get("resetSeedOptions") !== true) return false;
  for (const [id, value] of defaultsWrites()) settings.set(id as Row, value as never);
  settings.set(PICKED_ROW as Row, 0 as never);
  settings.set("seed", RANDOM);
  keepRepick(0);   // (a fresh number: the one that was to be put back is forgotten too)
  settings.set("resetSeedOptions", false);
  return true;
}
// (in this order at the start: Restore defaults, then a preset chosen in the launcher, then a pasted Seed ID, which sets
// every row and Custom over both, its "before" ID the filled rows')
let presetSaid: string | null = null;
/** this start filled a preset in with no record of the rows before (seedchange.ts: no reason to replace a seed) */
let blindFill = false;
try { if (restoreDefaults()) presetSaid = PRESET_NOTICES.atStart(PRESET_NAMES[4], 0); }
catch (error) { log.error(`Restore defaults: ${error instanceof Error ? error.message : String(error)}`); }
try {
  // (no snapshot: a new profile is compared with mod.toml's defaults; one that kept a world played an older version)
  let played = false;
  try { played = profile.get(WORLD_KEY) != null; } catch { /* (unread: a new profile) */ }
  const fill = startFill(has, readNext, startSnapshot(presetSnapshot(), played));
  if (fill) {
    blindFill = presetSnapshot() === null;
    setRows(fill.set);
    const name = PRESET_NAMES[Number(settings.get("preset"))];
    presetSaid = PRESET_NOTICES.atStart(name, fill.kept.length);
    log.info(`preset ${name} filled in at the start: ${Object.keys(fill.set).length} rows` + (fill.kept.length ? `; kept the launcher's ${fill.kept.join(", ")}` : ""));
  }
} catch (error) { log.error(`Preset: ${error instanceof Error ? error.message : String(error)}`); }
let pasteSaid: string | null = null;
/** a Seed ID pasted for this start (the launcher's) was used: the player's own act (seedchange.ts) */
let pastedAtStart = false;
try {
  const pasted = pasteSeedId(true);
  pasteSaid = pasted?.said ?? null;
  pastedAtStart = pasted?.used === true;
  if (pasted?.used) presetSaid = null;   // (the pasted ID's rows replaced the preset's: its notice alone)
} catch (error) { log.error(`Seed ID paste: ${error instanceof Error ? error.message : String(error)}`); }
keepPresetSnapshot();
// Keep the entry alive to explain an invalid combination on screen.
let settingsError = "";
let STAMP = "";
try { STAMP = settingsStamp(nextSettings()); }
catch (error) { settingsError = error instanceof Error ? error.message : String(error); }
function storedParts(): string[] {
  const parts: string[] = [];
  for (let k = 0; k < PARTS; k++) parts.push(String(settings.get(partKey(k)) ?? ""));
  return parts;
}
/** The stored seed; null too where its settings, its identity or its Seed ID can't be had of it: it is then one this version
 *  can't read, and play is held. Thrown at the start instead, that would end the mod, and Longshot undoes the locks of one
 *  whose start failed, so no order of the start would keep the rows locked. No seed is known that does it. */
function storedPlan(): Plan | null {
  const p = fromParts(storedParts());
  if (!p) return null;
  try {
    seedIdentity(p.seed, p.st, p.ph);
    seedIdOf(p.seed, savedSettings(NEW_PLACEMENT, p.nl === true, p.options), p.pl ?? NEW_PLACEMENT);
    return p;
  } catch (error) { log.error(`the stored seed ${p.seed} can't be read: ${String(error)}`); return null; }
}



/** The Seed number wanted (0: Random; Restore defaults has set the row by now). */
const wantedSeed = (): number => Number(settings.get("seed"));
// Forget a pick when the player leaves its number, including changes made in the launcher.
// Typing that number again later must keep it even if the player changes other settings.
function forgetOldPick(): void {
  const picked = pickedNumber();
  if (picked && picked !== wantedSeed()) settings.set(PICKED_ROW as Row, 0 as never);
}
forgetOldPick();
settings.changed.on("seed", forgetOldPick);

/** The plan the content module applied at this start (read once: a later set is the next start's), and its parts as they
 *  were stored (put back when a seed made this session is no longer the wanted one). */
const applied = storedPlan();
const startParts = storedParts();
const storedSettings = savedSettings(NEW_PLACEMENT, applied?.nl === true, applied?.options);
// @driver-begin save-folder-test
{
  // (tests only: a fake game keeps no saves folder. The row says which one this start plays in, the profile's
  //  "saveFolderNext" the next one's: not a log line, which Longshot drops past 100 a second)
  // ("a~b+seed-..": another mod with saves of its own is on too, and Longshot's folder is of both)
  const [, beside, playsIn, fails] = /^([^+]*\+)?(.*?)(!?)$/.exec(String(settings.get("saveFolderTest") ?? ""))!;
  const now = playsIn === "own" || playsIn === "other" || playsIn === "base" ? null : playsIn;
  const ours = MOD_ID.replace("/", "~");
  if (playsIn === "none" || (!playsIn && version.longshot === "fake")) setSaveFolders({
    // (no saves folder, so no save to keep apart: whichever is asked for is the one played in. A fake game that goes by
    //  a real Longshot's name says "none" itself; any other game asks Longshot, as the player's package always does)
    current: () => ({ id: ours, name: null, separate: true }),
    profile: () => true,
  });
  else if (playsIn) setSaveFolders({
    // (other: another mod's own saves, this mod turned on in a running game)
    current: () => ({ id: playsIn === "own" ? "default" : playsIn === "other" ? "someone~other-mod" : (beside ?? "") + ours + (now ? `@${now}` : ""), name: now, separate: playsIn !== "own" }),
    profile: (name: string) => {
      if (fails) throw new Error("longshot/storage saves.profile() cannot be called from here");   // (all Longshot says of it)
      profile.set("saveFolderNext", name || "base");
      return playsIn !== "own" && playsIn !== "other" && (now ?? "") === name;
    },
  });
}
// @driver-end save-folder-test
/** The save folder of the stored seed (savefolder.ts), chosen at every start so that the next one plays in it whatever
 *  happened between: a seed that cannot be read keeps the folder it was found in. `here`: this start plays in it, or
 *  there is no stored seed to play and the saves are this mod's; everything that writes in a save asks it.
 *  `refused`: no folder could be chosen. */
const appliedIdentity = applied ? seedIdentity(applied.seed, applied.st, applied.ph) : null;
const startFolder = appliedIdentity ? seedFolder(appliedIdentity) : folderNow();
const folder = ((): { here: boolean; refused: boolean } => {
  if (!applied) return { here: !ownSaves(), refused: false };
  try {
    const here = chooseFolder(startFolder);
    log.info(`save folder: seed ${applied.seed}'s saves are in "${startFolder}"${here ? "" : `, and this start plays in "${folderNow() || "no seed's"}": the seed is not played in it`}`);
    return { here, refused: false };
  } catch (e) {
    log.error(`save folder: "${startFolder}" could not be chosen for seed ${applied.seed}: ${String(e)}`);
    return { here: folderNow() === startFolder, refused: true };
  }
})();
// (another mod with saves of its own turned on or off: the same name, and another folder of Longshot's. In the log only)
if (applied && folder.here) for (const line of otherFolders(startFolder, applied.seed)) log.warn(line);
/** Whether the stored seed's Seed ID, pasted, makes it again in its own save folder. Not for a seed stored before the folders
 *  (no `ph`: its saves are with the normal ones, or in a folder of the old kind of name), one that does not say its
 *  settings, one of other game files, or an ID this version does not take. */
const idBringsBack = ((): boolean => {
  if (!applied?.ph || applied.options === undefined || (applied.fp ?? "") !== FP) return false;
  const got = readPastedSeedId(seedIdOf(applied.seed, storedSettings, applied.pl ?? NEW_PLACEMENT));
  return got.ok && got.seed === applied.seed;
})();
// The pre-game content module can only read restart settings. Keep its
// seed intact while the mod is running, including currently unused rows.
if (has("settings.setLocked")) {
  const error = lockSeedParts((key, reason) => settings.setLocked(key, reason));
  if (error) log.warn("Seed parts could not be locked. Leave them unchanged. " + error);
  // (the rows that make a new seed: the launcher's alone while the game runs, launcheronly.ts. A stored seed this start could
  //  not make again, as after an update of the game, is replaced by any change: seedchange.ts atStart)
  const anyMakesNew = settings.get("startingAge" as Row) === 2 || (seedOfParts(storedParts()) !== null && !idBringsBack);
  let stays = 0;
  const open = lockLauncherRows((id, why) => { settings.setLocked(id as Row, why); if (why === LAUNCHER_KEEPS) stays++; }, anyMakesNew);
  // (one line for both: Longshot drops log lines past 100 a second, and a start has many)
  if (!error) log.info(`Seed parts requested locks for ${PARTS} rows. ${stays} launcher rows say the seed stays.`);
  if (open.length) log.warn("Seed settings that could not be locked in the game: " + open.join("; "));
}
/**
 * Bug 817: the last seed played with saves of its own (the profile's PLAYED_KEY), and its Seed ID: what the row
 * BEFORE_ROW names when a changed setting replaces the seed in force, as the title's sentence says (REPLACED). The seed
 * in force itself may have been made and never played: settings changed again at the next start. With no record (a
 * seed played before the record was kept) the seed in force counts as played.
 */
const PLAYED_KEY = "playedSeed";
interface Played { seed: string; id: string; fp: string; picked?: boolean }   // (picked: its number was the mod's pick, takenBack below)
const lastPlayed = ((): Played | null => {
  try {
    const v = profile.get(PLAYED_KEY) as unknown as Played | null;
    return v && typeof v === "object" && typeof v.seed === "string" && typeof v.id === "string" && typeof v.fp === "string" ? v : null;
  } catch { return null; }
})();
// (a picked number's seed made again with other settings that move nothing has the saves of the one before it)
const appliedPicked = applied !== null && (pickedNumber() === applied.seed || keptNumber(REPICK_KEY) === applied.seed);
const appliedPlayed = applied !== null && (lastPlayed === null || lastPlayed.seed === appliedIdentity ||
  (appliedPicked && sameIdentity(lastPlayed.seed, appliedIdentity!)));
/** that seed's Seed ID, "" when none brings it back here (idBringsBack; another version's, other game files') */
const playedId = appliedPlayed ? (idBringsBack ? seedIdOf(applied!.seed, storedSettings, applied!.pl ?? NEW_PLACEMENT) : "")
  : lastPlayed && lastPlayed.fp === FP && readPastedSeedId(lastPlayed.id).ok ? lastPlayed.id : "";
let playedKept = false;
function keepPlayed(): void {
  playedKept = true;
  if (!appliedIdentity || (lastPlayed?.seed === appliedIdentity && (lastPlayed.picked === true) === appliedPicked)) return;
  try { profile.set(PLAYED_KEY, { seed: appliedIdentity, id: idBringsBack ? seedIdOf(applied!.seed, storedSettings, applied!.pl ?? NEW_PLACEMENT) : "", fp: FP, picked: appliedPicked }); }
  catch (error) { log.warn(`the seed played not kept: ${String(error)}`); }
}
/** The seed in force is played, in a save of its own: remembered, once a start. In the pause menu too: a first save may be
 *  made there and the game closed from it. (The slot is told once the game has written its file, a save's event before.) */
function watchPlayed(): void {
  if (playedKept) return;
  const s = state();
  try { if ((s.mode === "play" || s.mode === "paused") && !s.loading && save.slot() !== null) keepPlayed(); } catch { /* (no slot told: asked again) */ }
}
/** The folder of the seed stored now is chosen for the next start. A refusal is only logged: the next start compares
 *  its folder with its seed's again. */
function folderFor(name: string): void {
  try { chooseFolder(name); log.info(`save folder: the next start plays in "${name || "no seed's"}"`); }
  catch (e) { log.error(`save folder: "${name}" could not be chosen: ${String(e)}`); }
}
// (the save's records name it, saveseed.ts; `sameSeed` false: another seed is wanted, no save is marked for this one; nor
//  is one that is not in the seed's own folder: it may be the player's own)
setSeedInForce(appliedIdentity, applied ? seedIdOf(applied.seed, storedSettings) : "", () => sameSeed() && folder.here, () => folder.here);
if (applied && folder.here) startStandstill(chestsOf(applied).map((c) => chestFlag({ name: "chest", id: c.id })!));   // (first: before anything reads the save; never on the player's own saves)
startPlayHold();   // (the mod's one hold of play, playhold.ts: its step is the first of each frame's)
startSaveGuard();   // (a save of another seed: said and held, saveguard.ts)
/** The settings that work during a game, as their rows are now (fixed.ts liveSettings), the Seed tab's lines with them. */
let live = liveSettings((id) => settings.get(id as Row));
let summary: string[] = [];
settings.changed.on(({ id }) => {
  if (!isLiveRow(id)) return;
  live = liveSettings((row) => settings.get(row as Row));
  putLiveLines(summary, live);
  log.info("changed during the game: " + liveLines(live).join(", "));
});
const FIXES_TYPED = doorMaps(FIXES_MADE, BASE_TYPED, storedSettings);
const appliedSeed = seedOfParts(storedParts());
/**
 * Changed settings always make a new seed (owner 2026-12-23; seedchange.ts atStart): the seed in force, its number
 * wanted, whose player changed the settings since the last start, is replaced. A number the mod picked goes back to
 * Random (owner 2026-12-20: a new number is picked when the seed is made, update below), unless only settings that move
 * nothing changed (owner 2026-12-24, seedchange.ts KEEPS_SEED); then, and for a typed or pasted number, the number is
 * kept, and its seed made with the settings now (otherSettings). With nothing the player changed the number and the
 * seed are kept, so a restart and New Game, or a save, play the same seed; so are they whenever the difference may not
 * be the player's (said in the log, and KEPT to the player).
 */
function choiceNow(): string | null {
  try { const s = nextSettings(); return choiceOf(s.rando_no_logic === 1, seedOptions(s)); } catch { return null; }   // (settingsError, below)
}
/** the seed in force's own choice (undefined: its plan does not say, or cannot be read as this version's) */
let madeChoice: string | undefined;
try { madeChoice = applied?.options === undefined ? undefined : choiceOf(applied.nl === true, seedOptions(storedSettings)); }
catch (error) { log.warn(`the stored seed's settings: ${String(error)}`); }
/** the mark of this mod's settings, the seed rows now, and the profile's record of them as the last start left them */
const MARK = settingsMark();
const rowsNow = (): Record<string, unknown> => seedRowsOf((id) => settings.get(id as Row));
let seenBefore: Seen | null = null;
try { seenBefore = readSeen(profile.get(SEEN_KEY)); } catch { /* (unread: as none) */ }
/** The entry started with a game already in play: the mod was turned on in the Mods tab (a packaged install switches
 *  while the game runs, its rows unlocked while it was off). No seed is made inside a running game: the seed in force is
 *  kept, the record left as it is, STALE said, and the next start of the game makes the seed. */
const startedInPlay = ((s: { mode: string; map?: string | null }) =>
  s.mode === "play" || s.mode === "paused" || s.mode === "movie" || (s.mode === "loading" && !!s.map))(state());   // (a cutscene, a map being loaded: a game too)
/**
 * A number the mod picked whose seed was to be replaced and never was (REPICK_KEY: set with the row's going back to
 * Random, cleared when a seed is stored): with the settings the seed's own again, its number goes back into the row,
 * and the seed is kept (seedchange.ts putBackPick).
 */
/** The stored seed cannot be read (kept by another version of the mod): a hash of its parts, and the rows the last held
 *  start recorded for it (seedchange.ts unreadAtStart). */
const storedHash = fnv1a(startParts.join("\n"));
let heldBefore: ReturnType<typeof readHeldSeen> = null;
if (!applied && appliedSeed !== null) try { heldBefore = readHeldSeen(profile.get(HELD_KEY)); } catch { /* (unread: as none) */ }
{
  const marker = keptNumber(REPICK_KEY);
  // (an unreadable seed does not say its choice: "the settings are its own again" is the rows as its held start recorded them)
  const unreadSame = !applied && heldBefore !== null && heldBefore.plan === storedHash && rowsChanged(heldBefore, rowsNow(), MARK).length === 0;
  const what = putBackPick({ marker, appliedSeed: applied ? applied.seed : appliedSeed, wanted: wantedSeed(), picked: pickedNumber(),
    sameChoice: !settingsError && (applied ? madeChoice !== undefined && (choiceNow() === madeChoice ||
      idBringsBack && onlyKeeps(applied.seed, madeChoice, choiceNow() ?? "")) : unreadSame) });
  if (what === "restore") {
    settings.set("seed", marker!);
    settings.set(PICKED_ROW as Row, marker! as never);
    log.info(`seed number ${marker} is put back: the settings are its seed's own again${choiceNow() === madeChoice || !applied ? "" : ", but for some that move nothing"}, and no other seed was made`);
  }
  if (what === "restore" || what === "clear") keepRepick(0);
}
const startChoice = choiceNow();
/** Whether the menu's choice is another than the seed in force's own (seedchange.ts atStart's first question): by the
 *  choice when the plan says its own, never by the stamp then; by the stamp when it does not. */
function differsFromMade(choice: string | null, stamp: string): boolean {
  if (!applied) return false;
  return madeChoice !== undefined ? choice !== null && choice !== madeChoice : applied.st !== stamp;
}
/** `seen`: the record a start finds. Called for this start, and to say what the next start will do (choiceChanged). */
function changeAtStart(choice: string | null, stamp: string, seen: Seen | null, pasted = false, inPlay = false): StartChoice {
  return atStart({ wanted: wantedSeed(), picked: pickedNumber(), appliedSeed: applied ? applied.seed : null, madeChoice, madeStamp: applied?.st ?? "",
    choice, stamp, settingsError: !!settingsError, seen, rows: rowsNow(), mark: MARK, blindFill, pasted, inPlay, sameAgain: idBringsBack });
}
/** a Seed ID pasted for this start, or for one before it that was closed before the paste's seed was stored */
const pasteWaiting = keptNumber(PASTE_KEY);
const startChange = changeAtStart(startChoice, STAMP, seenBefore, pastedAtStart || pasteWaiting === wantedSeed(), startedInPlay);
/** the stored seed of the wanted number cannot be read (unreadAtStart, below), and a pasted Seed ID names its number */
const unread = !applied && appliedSeed !== null && appliedSeed === wantedSeed();
const unreadPasted = unread && (pastedAtStart || pasteWaiting === wantedSeed());
// (nothing to make of it at this start, nor left for the next: the seed in force is the paste's, or another number is
//  wanted. A paste of an unreadable seed's number stays until its seed is stored)
if (pasteWaiting !== null && !startChange.replace && !startChange.later && !unreadPasted) keepNumber(PASTE_KEY, 0);
/** the record as the profile has it now: the rows the next start compares with */
let seenNow: Seen | null = seenBefore;
function keepSeen(): void {
  seenNow = { mark: MARK, rows: rowsNow() };
  try { profile.set(SEEN_KEY, { mark: MARK, rows: seenNow.rows as never }); } catch (error) { log.warn(`the rows as they are now not kept: ${String(error)}`); }
}
// Written only by a start whose wanted number is the seed in force's: those rows are the ones this seed was kept
// under. A start that wants another number, or Random, writes none (make() records the rows of the seed it stores): the
// game closed before that seed was stored, and the old number typed back, must still find the rows changed. Nor by a
// start that replaces the seed (the next start must find the same change), by one that leaves the change to the next
// start, nor with refused settings (the record stays that of the last rows a seed could be made of: put back, they are
// no change).
if (applied && applied.seed === wantedSeed() && !startChange.replace && !startChange.later && !settingsError && startChoice !== null) keepSeen();
if (startChange.kept && applied && !settingsError)
  log.warn(`seed ${applied.seed} is kept though its settings differ from the menu's: ${startChange.kept}` + (startChange.rows ? ` (${startChange.rows.join(", ")})` : ""));
if (startChange.replace) log.info(`the player's change since the last start: ${(startChange.rows ?? []).join(", ")}`);
/**
 * The stored seed of the wanted number was kept by another version of the mod and cannot be read (`applied` null): play
 * is held (OTHER_VERSION), and what the hold says to do is true of it: another Seed number makes that seed, and so does
 * a seed setting changed in the launcher since the first held start (seedchange.ts unreadAtStart; before, a changed
 * setting was held again at every start). A number the mod picked goes back to Random, as for any seed replaced.
 */
let unreadReplace = false;
/** that seed's number was the mod's pick (back to Random), and the change was a setting's (said: replacedLines) */
let unreadPicked = false, unreadSettings = false;
if (unread) {
  const u = unreadAtStart({ plan: storedHash, held: heldBefore, rows: rowsNow(), mark: MARK, settingsError: !!settingsError || startChoice === null,
    inPlay: startedInPlay, pasted: unreadPasted });
  if (u.record) try { profile.set(HELD_KEY, { mark: MARK, rows: rowsNow() as never, plan: storedHash }); } catch (error) { log.warn(`the rows of the held start not kept: ${String(error)}`); }
  unreadReplace = u.replace;
  if (u.replace) {
    unreadPicked = pickedNumber() === appliedSeed;
    unreadSettings = !unreadPasted;
    log.info(`seed ${appliedSeed} was kept by another version of the mod and cannot be read; the player changed ${u.rows.join(", ")} since it was held: ` +
      (unreadPicked ? "back to Random, a new number is picked for the next seed" : `seed ${appliedSeed} is made with the settings now`));
    if (unreadPicked) {
      keepRepick(appliedSeed!);   // (put back, with the settings, while no other seed is stored: putBackPick above)
      settings.set("seed", RANDOM);
    }
  } else log.info(`seed ${appliedSeed} was kept by another version of the mod and is held: ${u.why}`);
}
/** this start dropped the seed in force because its settings changed: the one made instead replaces it (said: replacedLines) */
const settingsReplace = startChange.replace === "picked";
if (settingsReplace) {
  log.info(`seed number ${applied!.seed} was picked by the mod and the settings changed (${applied!.st}, now ${STAMP}): ` +
    "back to Random, a new number is picked for the next seed");
  keepRepick(applied!.seed);   // (put back, with the settings, while no other seed is stored)
  settings.set("seed", RANDOM);
}
/** the same, the number the player's: that number's seed is made with the settings now, and replaces the one in force */
const madeAgain = startChange.replace === "again";   // (the mod's own pick, only settings that move nothing changed: its saves are the seed's still)
const sameNumberReplace = startChange.replace === "typed" || madeAgain;
if (sameNumberReplace)
  log.info(`seed number ${applied!.seed} ${madeAgain ? "was picked by the mod and only settings that move no item changed" : "is the player's and the settings changed"} (${applied!.st}, now ${STAMP}): ` +
    `seed ${applied!.seed} is made with the new settings`);
/** How many declarations a seed needs when the Longshot running takes fewer (pastLimit, below), else 0. */
function tooMany(plan: Plan): number {
  const n = seedDeclarations(declarations(plan), textDeclarations(plan), fixDeclarations(FIXES_MADE, FIXES_TYPED, storedSettings, patrolPatches(storedSettings).length));
  return n > DECLARATIONS_MOST ? n : 0;
}
/**
 * Bug 1282: only settings changed that move no item (seedchange.ts playsOn), so the seed in force is the one wanted: it is
 * checked and played as at any start, with the settings it was made with, and once its check has ended it is made again
 * with the settings now and stored for the next start. No restart is asked for (before: two starts for one hint setting,
 * and a save loaded at the first stood still). Not where the seed in force could not be played, or the maps must be read
 * first: there the seed made again is the cure, and the restart is asked for as before (comfortOver, when found later).
 * `comfortStart`: so at this start; `comfort`: and the settings are still such (choiceChanged); `comfortTried`: made, or not
 * to be made, in this session.
 */
let comfortStart = applied !== null && folder.here && playsOn({ change: startChange, seed: applied.seed, madeChoice, choice: startChoice, sameAgain: idBringsBack,
  pasted: pastedAtStart || pasteWaiting === applied.seed }) && !tooMany(applied) && !madeBeforeWarps(applied.dr) &&
  (standInWanted() || (settings.get("readMaps") !== true && keptWorld() !== null));
let comfort = comfortStart, comfortTried = false;
const comfortDue = (): boolean => comfort && !comfortTried && !waiting?.stored;
function comfortOver(why: string): void {
  comfort = comfortStart = false;
  otherSettings = true;
  log.warn(`seed ${applied!.seed} is not played on with its old settings: ${why}: a restart is asked for`);
}
if (comfort) log.info(`only settings that move no item changed: seed ${applied!.seed} is played on as it is, and made again for the next start`);
/** The number wanted is the seed in force's, the settings wanted are not: found so at this start (sameNumberReplace), or
 *  by a Seed ID pasted in this session (pastedHere). Over when the settings are the seed's own again (choiceChanged). */
let otherSettings = sameNumberReplace && !comfort, pastedHere = false;
/**
 * Bug 817: a changed setting replaced the seed in force: the Seed ID of the last seed played stands in the row a paste
 * fills, while the seed made instead is the one stored (`on`); put away again, the row is as it was. Not for a pasted
 * Seed ID, which filled the row itself, nor when that ID is the new seed's own; nor when the seed was made again in its own
 * save folder (madeAgain): no saves are left behind, and the row may name an earlier seed's that are.
 */
const bySettings = startChange.replace !== null && !pastedAtStart && pasteWaiting !== applied?.seed;
let rowWas: string | null = null, rowPasted = false;   // (a Seed ID pasted in this session: the row is the paste's from then on)
function keepOldId(on: boolean, madeId = "", folderName = ""): void {
  if (rowPasted) return;
  if (!on) { if (rowWas !== null) settings.set(BEFORE_ROW as Row, rowWas as never); rowWas = null; return; }
  if (!bySettings || !playedId || playedId === madeId || ((madeAgain || comfort) && folderName === startFolder)) return;
  if (rowWas === null) rowWas = String(settings.get(BEFORE_ROW as Row) ?? "");
  settings.set(BEFORE_ROW as Row, playedId as never);
  if (appliedPlayed) keepPlayed();
}
/**
 * Whether the applied plan is played: the wanted seed number's, made from this game's files and data, and its chests
 * found in place by check(). A plan of the seed number made with other settings (a mod update changed the fixed ones)
 * is kept and played: a save in play is not re-rolled; a new seed number makes a seed with the new settings.
 */
let inForce = false;
const sameSeed = (): boolean => applied !== null && applied.seed === wantedSeed() && !otherSettings;
/** the stored seed was the wanted one at this start: checked, and played when it holds */
const startedSame = sameSeed();
const filesChanged = sameSeed() && (applied!.fp ?? "") !== FP;
/** How many declarations the seed in force needs, when the Longshot running takes fewer (0: it takes them): a seed made on
 *  a newer Longshot (plan.ts declarationLimit). The content module has declared nothing of it, or all but its hints, so
 *  it is not played (check). Counted as make() and content.ts count it. The stored seed stays as it is. */
const pastLimit = ((): number => {
  if (!startedSame || filesChanged) return 0;
  return tooMany(applied!);
})();
/** The check of the stored seed at this start (check, startcheck.ts): the seed is in force once it has ended well. Its
 *  waits are all in `timers`: a frame's, or a read's with its time limit (asked). */
const startCheck = new StartCheck({ now: () => time.now(), waits: () => timers.length > 0, log: (t) => log.warn(t),
  // (two waits: a read's answer comes before the frame's own work, where the first ends)
  later: async () => { await nextFrame(); await nextFrame(); }, gaveUp: (why) => checkStopped(why) });
let busy = false;
/** the seed, settings and place make() was last started for (the watch's failure names them) */
let makingFor: { seed: number; stamp: string; at: MakePlace } | null = null;
let needRestart = false;
/** the seed in force is whole, but this start plays in another save folder than its own: a restart plays it (set below) */
let folderRestart = false;
let stoppedSaid = false;
/** the makes that failed (failKey), and why: none is tried again at the same place with the same settings */
const failed = new Map<string, string>();
const failKey = (seed: number, stamp: string, at: MakePlace): string => `${seed}|${stamp}|${placeKey(at)}`;
/** the seed made this session: it waits for the restart, stored while it is the one wanted (choiceChanged) */
let waiting: { seed: number; stamp: string; folder: string; parts: string[]; stored: boolean; id: string } | null = null;
/** the stored seed was put away so that the next start reads the game's own maps (worldKept) */
let putAway = false;
/** the player's choice now (the seed number and the settings' stamp), when it last changed, and whether a change is still
 *  to be looked at (choiceChanged) */
let choiceSeed = wantedSeed(), choiceStamp = STAMP, changedAt = -1e9, changed = false;
/** the title's words (titleWords): why its make failed; the seed in force's settings changed; the maps' reading; a seed
 *  waiting only for the settings to stay as they are */
let titleWhy = "", staleSaid = "", worldSaid = "", due = false;
if (startChange.later) staleSaid = STALE;
/** main.ts wants play held (the seed being made, a restart needed, a hold with its reason: holdWhy). The pause itself is
 *  the mod's one hold (playhold.ts, shared with the save guard): let go at Start for the game's menu and on the title,
 *  taken again in play while this is true. */
let held = false;
function holdMain(): void { held = true; playHold.keep("seed"); }
function freeMain(): void { held = heldForCheck = false; playHold.drop("seed"); }
/** held for the check of the stored seed alone: let go when it ends well */
let heldForCheck = false;
/** when the notice that says so was last shown (CHECKING), and how long each stands: shown again while play is held, so it
 *  is gone soon after */
let checkingSaidAt = -1e9;
const CHECKING_SECONDS = 4, CHECKING_EVERY = 3000;
/** the same for a seed being made when New Game or a save was chosen (MAKING, the title's words for it: bug 884) */
let makingSaidAt = -1e9;
/** the restart's notice: once those words were shown it takes their place, so the two never stand together */
let restartKey = "restart";
let lastNotice = -1e9;
/**
 * Why play is held with no seed in force. The mod's asset patches (step 6's flows, logic and collision files) are
 * served whenever the mod is on: Longshot serves a mod's romfs/ always and has no way to serve it only with a seed, so a
 * game with the mod on and no seed in force has those files changed and the maps not (the Deku Tree's vines collide with
 * nothing, the Bombchu Shop's door is open with no keeper). It is not played: held, with the reason on screen, until a
 * new seed number is chosen or the mod is turned off.
 */
let holdWhy: string | null = null;
// (seedplay.ts mayWrite: a seed is played when its plan was read, was made from these game files and this start plays in
//  its save folder; play is to be held for a hold's reason, a restart, a seed being made or the start's check, from the moment that is known, not only once
//  the pause is taken)
setSeedPlay({ played: () => applied !== null && !filesChanged && folder.here, held: () => held || holdWhy !== null || needRestart || busy || startCheck.running || (pastLimit > 0 && sameSeed()) });
holdAtOnce(() => busy || startCheck.running);   // (there a gift or a pot gives the game's own item, bug 642: not a frame is played)
if (folder.here) startNotesAge();   // (a save older than its notes, a backup put back: said, notesage.ts)
/** play is held for the seed number and settings chosen (refused, or no seed could be made of them): over once they change */
let holdChoice = false;
/** what the hold in force says to do after "... so play is held: " (null: the reason says it), and when it was last said */
let holdHow: string | null = null, holdSaidAt = -1e9;
/** the mod's pause was held for holdWhy at the last frame (said again when it is taken) */
let holdingWas = false;
/** Milliseconds between two sayings of a hold while play is held, and the seconds its notices show: Longshot shows a
 *  notice for 10 s at most, so at a longer pace there were seconds with no words. A pair of notices every 10 s. */
const HOLD_SAY_EVERY = 10000, HOLD_SAY_SECONDS = 10;
/** A hold's reason is one notice whatever the hold: a later one, or the same said again, takes its place. */
const HOLD_WHY_KEY = "way2-hold-why";   // (the second one's: gotnotice.ts tellHold)
/** What a seed kept by another version of the mod is held with (what to do: HOLD_WHAT, approved 2026-12-23). */
const OTHER_VERSION = "This seed was made by another version of the mod and can't be read.";
function holdPlay(why: string, what: string | null = HOLD_WHAT): void {
  holdWhy = why;
  holdHow = what;
  // Two notices, the reason and what to do: Longshot shows 199 characters of a notice (notices.rs TEXT_MAX), and the
  // words between the two take 80, so as one notice a long reason cut what to do off. "Told" once a session each
  // reason, as tell() has it; each of the two under one key, so a later hold's, and the same hold said again (sayHold),
  // takes the earlier one's place and a mod's three notices at once hold the pair and one more.
  if (told.has(why)) return;
  told.add(why);
  holdSaidAt = time.now();
  log.warn(`told the player: ${why}`);
  notify(why, { key: HOLD_WHY_KEY, seconds: 20 });
  if (what === null) return;   // (the reason says what to do)
  const how = HELD + what;
  log.warn(`told the player: ${how}`);
  tellHold(how, 20);
}
/**
 * The hold in force said again, in the words it was told with: when the mod's pause is taken for it and every
 * HOLD_SAY_EVERY while it holds. A hold found at the start was told once, at the start, while the picture may still be
 * loading: by the time a save is loaded the notice is gone, and the player saw a game standing still with no words.
 * (The too-old Longshot's hold says itself again in its own listener, below; the title's card has every hold: titleWords.)
 */
function sayHold(): void {
  const now = time.now();
  if (!holdWhy || now - holdSaidAt < 1000) return;   // (told this very moment: holdPlay in play)
  holdSaidAt = now;
  log.info(`said again: ${holdWhy}`);
  notify(holdWhy, { key: HOLD_WHY_KEY, seconds: HOLD_SAY_SECONDS });
  if (holdHow === null) return;
  log.info(`said again: ${HELD + holdHow}`);
  tellHold(HELD + holdHow, HOLD_SAY_SECONDS);
}

/** Another randomizer mod in the profile: the game's item rewards (`items.rewards`) are
 *  one mod's at a time, so the two can't both give their items. Said on screen, and play held, when another mod holds
 *  the claim; asked once a session, in play, by a reward rule added and taken away again at once. */
let claimAsked = false;
function claimHolder(e: unknown): string | null {
  return e instanceof ClaimError || (e as { name?: string } | null)?.name === "ClaimError" ? String((e as ClaimError).holder ?? "") : null;
}
// Both editions use the same mod ID. Longshot can load only one of them.
// A different mod can still hold the reward claim.
function rewardsFree(): void {
  if (claimAsked || state().mode !== "play" || state().loading) return;
  claimAsked = true;
  try {
    rewards.add({ where: { gives: "Item_Hookshot", map: "WillowWoodsWay2_NoMap" }, give: { item: "Item_Hookshot" } }).remove();
  } catch (e) {
    const holder = claimHolder(e);
    if (holder !== null) rewardsTaken(holder);
    else log.warn(`rewards: the check of the claim items.rewards: ${e instanceof Error ? e.message : String(e)}`);
  }
}
function rewardsTaken(holder: string): void {
  log.error(`rewards: ${holder || "another mod"} holds the claim items.rewards: this mod's gifts can't be given`);
  holdPlay(`Another randomizer mod${holder ? ` (${holder})` : ""} is on in this profile: two randomizers can't both give the game's items.`,
    "turn one of them off (Mods, in the launcher's profile) and start again.");
}

// ---- making a seed ----

/**
 * Bug 880: a picked number's seed is to be replaced (REPICK_KEY: its settings changed, and no new seed is stored yet),
 * and the settings wanted are exactly those of the last seed played, whose number was the mod's pick too: that number,
 * so the player who puts the settings back finds that seed and its saves (its folder is named by its number and plan,
 * so no other seed's saves are met). Once a session: a Random the player chooses after it draws. Null: a number is drawn.
 */
let tookBack = false;
function takenBack(): number | null {
  if (tookBack || !lastPlayed?.picked || lastPlayed.fp !== FP || !applied || keptNumber(REPICK_KEY) !== applied.seed) return null;
  const got = readPastedSeedId(lastPlayed.id);
  if (!got.ok || got.seed === applied.seed) return null;
  try { if (settingsStamp(got.settings) !== settingsStamp(nextSettings())) return null; } catch { return null; }
  tookBack = true;
  return got.seed;
}
/**
 * Random: a seed number picked (1 to the row's max, never 0, never the stored seed's), written into the Seed number row
 * and remembered in PICKED_ROW before the seed is made, so the launcher, the Mods tab, the tracker and the Seed ID show it.
 * The draws are Math.random's (the tests-only row seedPickTest gives its own first).
 */
function pickSeed(): number {
  const back = takenBack();
  const n = back ?? pickSeedNumber(drawsFrom(String(settings.get("seedPickTest") ?? "")), (k) => k === appliedSeed || k === waiting?.seed);
  settings.set("seed", n);
  settings.set(PICKED_ROW as Row, n as never);
  if (back !== null) {
    log.info(`seed number ${n} is taken back, not drawn anew: the settings are again those of the last seed played`);
    return n;
  }
  pickSaid = pickedNotice(n);
  log.info(`seed number picked: ${n}`);
  log.info(`told the player (with the restart's notice): ${pickSaid}`);
  return n;
}

function standInWanted(): boolean { return settings.get("standIn") === true; }   // (tests only: the stand-in maker)
/**
 * Whether the game's load flag was seen off on this title (watchTitleLoad, at every frame). Longshot 4.2's title says
 * `loading` at every frame from the start (a game run, 119 s with New Game showing; state.rs reads the game's
 * own flag, and the title never clears it): the flag alone names no save being loaded. A save's load is the flag turning
 * on while on the title after it was seen off there.
 */
let titleLoadOff = false;
function watchTitleLoad(): void {
  const s = state();
  if (s.mode !== "title") titleLoadOff = false;
  else if (!s.loading) titleLoadOff = true;
}
/** Where a seed can be made now (titleseed.ts placeNow). Play this mod holds is play: the game says "paused" then. */
function makePlace(): MakePlace | null {
  const named = String(settings.get("maps") ?? "").split(",").map((m) => m.trim()).filter(Boolean);
  const s = state();
  const loading = s.mode === "title" ? s.loading === true && titleLoadOff : s.loading;
  return placeNow({ mode: held && playHold.holding && s.mode === "paused" ? "play" : s.mode, map: s.map, loading }, named, standInWanted());
}

/** The title's line beside the restart's: the seed made this session replaces the one in force, whose settings had changed
 *  at this start. The mod's own pick (a number the player types after it is their choice), or the player's number made
 *  again with other settings; once made and stored. */
function replacedLines(): string[] {
  if (!waiting?.stored) return [];
  if (!applied) {
    // (a seed kept by another version, left by a changed setting: the same approved words, its number from the parts)
    if (!unreadSettings || appliedSeed === null) return [];
    if (!unreadPicked) return waiting.seed === appliedSeed ? [REPLACED_SAME(waiting.seed)] : [];
    return waiting.seed !== appliedSeed && waiting.seed === pickedNumber() ? [REPLACED(waiting.seed, appliedSeed, false)] : [];   // (its Seed ID is not known, and is refused here: another placement's)
  }
  if (otherSettings && waiting.seed === applied.seed) return [REPLACED_SAME(waiting.seed)];
  if (!settingsReplace || waiting.seed === appliedSeed || waiting.seed !== pickedNumber()) return [];
  return [REPLACED(waiting.seed, applied.seed, idBringsBack && appliedPlayed)];   // (never played: it has no saves)
}

/** the seed being made is to replace a seed in force whose settings the player changed: putting them back keeps that seed */
const replacing = (): boolean => !!applied && (settingsReplace || (otherSettings && applied.seed === wantedSeed()));

function storeParts(parts: readonly string[]): void {
  for (let k = 0; k < PARTS; k++) settings.set(partKey(k), parts[k] ?? "");
}

/**
 * The player's seed number or settings changed this session. The seed made this session stays stored only while it is
 * the one wanted: else the parts this start had are put back at once, so the next start never finds a seed of other
 * settings, and the seed is made again (update, once the settings stay as they are); changed back, it is stored again,
 * not made again. The seed in force is kept, as always; on the title its changed settings are said (staleSaid).
 */
function choiceChanged(): void {
  changedAt = time.now();
  choiceSeed = wantedSeed();
  if (holdChoice) { holdWhy = null; holdChoice = false; }   // (held again if this choice can't be made either: update)
  titleWhy = staleSaid = settingsError = choiceStamp = "";
  try { choiceStamp = settingsStamp(nextSettings()); }
  catch (error) { settingsError = error instanceof Error ? error.message : String(error); }
  if (sameNumberReplace || pastedHere) {   // (the seed in force's own settings again: it is the one wanted)
    const choice = choiceNow();
    comfort = comfortStart && !pastedHere && applied?.seed === wantedSeed() && !settingsError && choice !== null && choice !== madeChoice && onlyKeeps(applied.seed, madeChoice!, choice);
    comfortTried = false;
    if (choice !== null && madeChoice !== undefined) otherSettings = choice !== madeChoice && !comfort;
    if (!otherSettings) pastedHere = false;
  }
  const same = sameSeed();
  const fits = !!waiting && !settingsError && waiting.seed === wantedSeed() && waiting.stamp === choiceStamp;
  if (waiting && fits !== waiting.stored) {
    folderFor(fits ? waiting.folder : startFolder);
    storeParts(fits ? waiting.parts : startParts);
    waiting.stored = fits;
    keepOldId(fits, waiting.id, waiting.folder);
    log.info(`seed ${waiting.seed} made this session: ${fits ? "wanted again" : "not the one wanted now, put away"}`);
  }
  if (putAway && (same || fits)) {
    if (!fits) { folderFor(startFolder); storeParts(startParts); keepOldId(false); }
    putAway = false;
  }
  RESTART_TEXT = putAway ? MAPS_RESTART_TEXT : same && folderRestart ? movedWords(!!applied!.ph) : SEED_RESTART_TEXT;
  // (the stored seed's number wanted again at a start that did not ask for it: its changes are in the game, unchecked)
  needRestart = (fits && !comfort) || putAway || (same && (!startedSame || folderRestart));
  if (same && startedSame && !comfort && !filesChanged && !settingsError && choiceStamp !== applied!.st && choiceStamp !== STAMP)
    staleSaid = changeAtStart(choiceNow(), choiceStamp, seenNow).replace ? STALE : differsFromMade(choiceNow(), choiceStamp) ? KEPT : "";   // (what the next start will do)
  else if (startChange.later && same && !settingsError && choiceStamp === STAMP) staleSaid = STALE;
}
settings.changed.on(({ id }) => { if (!/^plan\d+$/.test(id) && id !== BEFORE_ROW && !(NOTE_ROWS as readonly string[]).includes(id) && !(PAIR_ROWS as readonly string[]).includes(id)) changed = true; });   // (the mod's own rows)
/** Whether the seed being made is still the one wanted (one that is not is never stored). */
function stillWanted(seed: number, stamp: string): boolean {
  try { return seed === wantedSeed() && stamp === settingsStamp(nextSettings()); } catch { return false; }
}

/** Comfort: Pots come back at once (potsback.ts): the mod's note of it, now, and the marks this start's content module had
 *  from it; the row now. */
const potsNote = (): PotNote | null => readNote(FP, NOTE_ROWS.map((row) => settings.get(row as Row)));
const keepPotsNote = (texts: readonly string[]): void => NOTE_ROWS.forEach((row, k) => settings.set(row as Row, (texts[k] ?? "") as never));
const POTS_SERVED = settings.get(POTS_ROW as Row) === true ? potsNote()?.marks ?? null : null;
let potsWanted = settings.get(POTS_ROW as Row) === true, potsSeen = false;
settings.changed.on(({ id }) => { if (id === POTS_ROW) potsWanted = settings.get(POTS_ROW as Row) === true; });
if (!potsWanted && potsNote()?.state) keepPotsNote([]);   // (a start with the row Off: what stopped it is tried anew once it is On)
const POTS_LATER = "pots come back at once: not in this session: ";
/** Once a session, with the row On and a seed stored, beside the seed and never in its way: the list as the game is served
 *  it read back (more other things' marks at once than without our patches: the next start declares nothing and looks
 *  again; there again after that: stopped), or the pots' marks found for the next start (this start's content module has
 *  run). A log line each time. */
async function potsAtStart(): Promise<void> {
  const file = flagList();
  if (!file) { log.warn(`${POTS_LATER}the game has no flag list`); return; }
  const work = slicer({ wait: nextFrame }), step = (): Promise<void> => work.step();
  if (POTS_SERVED?.file === file) {
    const bytes = await loadRetried(file);
    await nextFrame();
    const all = POTS_SERVED.ids.length, { held, others } = await readBack(bytes, POTS_SERVED.ids, step);
    // (a good start after a recount: an excess after it is a first one again)
    if (held && others <= POTS_SERVED.others && POTS_SERVED.again) keepPotsNote(marksNote(FP, { ...POTS_SERVED, again: false })!);
    if (held === all && others <= POTS_SERVED.others) { log.info(`pots come back at once: ${held} of ${all} pots`); return; }
    // (none changed at all: this start had no plan to declare beside, as when its seed is made in it, or another mod serves
    //  the list whole. No harm done, and the next start may do it)
    if (!held && others <= POTS_SERVED.others) { log.warn(`${POTS_LATER}none of the ${all} pots' marks is changed`); return; }
    if (others <= POTS_SERVED.others) { log.warn(`pots come back at once: ${held} of ${all} pots, the marks of the others are served otherwise (another mod's doing?)`); return; }
    keepPotsNote(stateNote(FP, file, POTS_SERVED.again ? "stopped" : "recount"));
    log.warn(`pots come back at once: stopped ${POTS_SERVED.again ? "until the game's flag list is another, or a start with the setting Off" : "for the next start, which looks again"}: ${held} of ${all} pots and ${others} other things are at once (${POTS_SERVED.others} of them without this setting)`);
    return;
  }
  const note = potsNote();
  if (note?.state === "stopped" && note.file === file) { log.warn(`${POTS_LATER}stopped at an earlier start, until the game's flag list is another, or a start with the setting Off`); return; }
  if (!POTS_SERVED && note?.marks) { log.info(`${POTS_LATER}from the next start`); return; }
  const head = keptWorld();
  if (!head) { log.warn(`${POTS_LATER}the game's maps are not kept (they are read before a new seed is made)`); return; }
  const ids = new Set<string>();
  for (let i = 0; i < head.parts; i++) {   // (a part a frame, as sendWorld)
    await nextFrame();
    for (const f of (profile.get(worldPartKey(i)) ?? []) as unknown as WorldFile[]) for (const a of f.actors) if (isPot(a.g) && a.h) ids.add(a.h);
  }
  await nextFrame();
  const bytes = await loadRetried(file);
  await nextFrame();
  const found = await findPotMarks(file, bytes, ids, step);
  await nextFrame();
  if (!found) { log.warn(`${POTS_LATER}none of the maps' ${ids.size} pots comes back slowly in the game's list`); return; }
  const texts = marksNote(FP, { ...found, again: note?.state === "recount" });
  if (!texts) { log.warn(`${POTS_LATER}${found.ids.length} pots are more than the mod can note`); return; }
  keepPotsNote(texts);
  log.info(`${POTS_LATER}from the next start (${found.ids.length} of the maps' ${ids.size} pots, their marks noted)`);
}

/** Pot shuffle's colour (src/potpairs.ts): the mod's note of the pots' numbers, now, and what this start's content module had
 *  from it. */
const pairsNow = (): PairsNote | null => readPairs(FP, PAIR_ROWS.map((row) => settings.get(row as Row)));
const keepPairs = (texts: readonly string[]): void => PAIR_ROWS.forEach((row, k) => settings.set(row as Row, (texts[k] ?? "") as never));
const PAIRS_SERVED = BLUE_POTS ? pairsNow()?.pairs ?? null : null;
const PAIRS_WORD = "pots' colour: ";
/** The things our map fixes take out, by map file: their ids. */
function fixesRemove(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const t of (FIXES_TYPED ?? []) as { target: string; placements?: { op: string; hash?: string }[] }[]) for (const o of t.placements ?? []) {
    if (o.op === "remove") out.set(t.target, (out.get(t.target) ?? new Set()).add(String(o.hash).replace(/^0x/, "")));
  }
  return out;
}
/** Where those stand in the game's own maps, kept as the maps are read (no seed is in force then), and the note of the pots made
 *  anew after it. Never held against the read. */
async function keepStood(): Promise<void> {
  const files: Record<string, Record<string, number>> = {};
  try {
    for (const [file, ids] of fixesRemove()) { files[file] = placesOf(new Byml(await loadRetried(file)), ids); await nextFrame(); }
    profile.set(STOOD_KEY, { build: String(version.gameBuild), files } as never);
  } catch (e) { log.warn(`${PAIRS_WORD}where the maps' fixes take things out is not kept: ${wrong(e)}`); }
  if (PAIR_ROWS.some((row) => settings.get(row as Row))) keepPairs([]);
}
function stoodIn(file: string): Record<string, number> {
  const kept = profile.get(STOOD_KEY) as { build?: string; files?: Record<string, Record<string, number>> } | undefined;
  return (kept?.build === String(version.gameBuild) ? kept.files?.[file] : null) ?? {};
}
/** Finds the pots' numbers in the map files that have any, and notes them for the next start: before a seed's restart is
 *  asked for, once for a game and the mod's data; again after a start that did not hold. */
async function notePairs(again: boolean): Promise<void> {
  const head = keptWorld(), list = flagList();
  if (!head || !list) { log.warn(`${PAIRS_WORD}none: the game's maps are not kept`); return; }
  const names: string[] = [];
  for (let i = 0; i < head.parts; i++) {   // (a part a frame, as sendWorld)
    await nextFrame();
    for (const f of (profile.get(worldPartKey(i)) ?? []) as unknown as WorldFile[]) if (f.actors.some((a) => designOf(a.g))) names.push(f.rel);
  }
  const work = slicer({ wait: nextFrame }), step = (): Promise<void> => work.step();
  const removed = fixesRemove(), files: PotFile[] = [], left: string[] = [];
  for (const file of names) {
    const f = await potsIn(new Byml(await loadRetried(file)), file, removed.get(file) ?? new Set(), step, stoodIn(file));
    if (f) files.push(f); else left.push(file);
    await nextFrame();
  }
  const texts = files.length ? pairsNote(FP, { list, files, ...(again ? { again: true } : {}) }) : null;
  if (!texts) { log.warn(`${PAIRS_WORD}none: ${files.length} files' pots could not be noted`); return; }
  keepPairs(texts);
  log.info(`${PAIRS_WORD}from the next start: ${files.reduce((a, f) => a + f.spots.length, 0)} pots in ${files.length} map files noted${left.length ? `, not those of ${left.join(", ")}` : ""}`);
}
/** Once a session with a seed of pots in force: the served files read back, and each pot whose pair is as meant follows the save
 *  from then on. Anything of ours elsewhere: nothing follows, the next start declares nothing and looks again, and after a
 *  second time no more. */
let pairsPlay: ReturnType<typeof startPotPairs> | null = null;
function pairsBad(why: string): void {
  keepPairs(pairsState(FP, PAIRS_SERVED?.again ? "stopped" : "recount"));
  log.warn(`${PAIRS_WORD}${why}: every pot stays blue; ${PAIRS_SERVED?.again ? "not tried again with this version of the game and the mod" : "looked at again at the next start"}`);
}
async function pairsAtStart(plan: Plan): Promise<void> {
  if (!PAIRS_SERVED) {
    const note = pairsNow();
    if (note?.state === "stopped") log.warn(`${PAIRS_WORD}none: stopped at an earlier start`);
    else if (!note?.pairs) await notePairs(note?.state === "recount");
    return;
  }
  const work = slicer({ wait: nextFrame }), step = (): Promise<void> => work.step();
  const seeds = new Set(potsByName(plan).pots.map((p) => p.id)), pairs = pairsOf(PAIRS_SERVED, seeds), held: string[] = [];
  let stray = 0;
  for (const { file } of PAIRS_SERVED.files) {
    const r = await pairsHeld(new Byml(await loadRetried(file)), pairs.filter((p) => p.file === file).map((p) => p.id), seeds, step);
    held.push(...r.held); stray += r.stray;
    await nextFrame();
  }
  if (stray) { pairsBad(`${stray} of our conditions or blue pots are on other things`); return; }
  pairsPlay?.hold(held);
  (held.length === pairs.length ? log.info : log.warn)(`${PAIRS_WORD}${held.length} of ${pairs.length} pots are plain once emptied`);
}

/** A placement with a drop (Python's chests(), 3622: every actor whose Dynamic has a Drop__DropActor text): which of
 *  them take part is the seed maker's to say. */
interface Chest { id: string; actor: string; item: string; files: Set<string> }

/** The chests of `maps` with the items the game has there: a chest the applied seed changed is read as its own item
 *  (so a seed number always makes the same seed, whatever seed is in force). */
async function readChests(maps: readonly string[]): Promise<Chest[]> {
  const own = new Map<string, string>();
  if (applied) for (const c of chestsOf(applied)) own.set(`${c.file}|${c.id}`, c.own);
  const twins = new Set(PAIRS_SERVED && applied?.pt ? pairsOf(PAIRS_SERVED, potsByName(applied).pots.map((p) => p.id)).map((p) => twinOf(p.id)) : []);
  const byId = new Map<string, Chest>();
  for (const map of maps) {
    const places = await read.placements(map, { param: DROP_KEY });
    if (!places) throw new Error(`no map ${map}`);
    for (const p of places) {
      const drop = p.params && typeof p.params === "object" ? (p.params as Record<string, unknown>)[DROP_KEY] : null;
      if (typeof drop !== "string" || !drop) continue;
      if (typeof p.file !== "string" || !p.file) throw new Error(`${map}: placement ${p.id} has no file (${JSON.stringify(p.file)})`);
      if (twins.has(p.id)) continue;   // (an emptied pot of ours, src/potpairs.ts)
      const c = byId.get(p.id) ?? { id: p.id, actor: ownPot(p.actor), item: own.get(`${p.file}|${p.id}`) ?? drop, files: new Set<string>() };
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
/** Play held for settings the seed maker refuses. */
function holdRefused(): void {
  holdPlay(settingsError, HOLD_REFUSED);
  holdChoice = true;
}

/** The make step stopped: told, and the next seed number may be made. On the title nothing is held: the title says it,
 *  and the seed is made again in play, as it was before the title made any. */
function makeFailed(why: string, seed: number, stamp: string, at: MakePlace): void {
  // (the seed maker's own words, its advice what to change at their end: whole, up to what a notice holds)
  const said = why.replace(/^the seed maker: /, "").slice(0, 600);
  failed.set(failKey(seed, stamp, at), said);
  if (comfort) {   // (the seed in force is played on as it is; the next start finds the change again)
    log.warn(`seed ${seed} not made again with the settings now: ${why}`);
    if (!stillWanted(seed, stamp)) return;
    staleSaid = KEPT;
    if (!at.title) tell(KEPT);
    return;
  }
  if (at.title) {
    log.error(`no seed on the title: ${why}`);
    if (stillWanted(seed, stamp)) titleWhy = said;
    return;
  }
  log.error(`no seed: ${why}`);
  if (!stillWanted(seed, stamp)) return;   // (changed meanwhile: the seed now wanted is made next)
  holdPlay(`No seed was made: ${said}`, failedHoldWhat(said, replacing()));
  holdChoice = true;
}

/** Tests only (setting `makeFault`): "throw" makes the make step throw at the shops, "stall" leaves it waiting there for
 *  ever, as a cut job does (and the watch's quiet time 2 s). */
function makeFault(): string { return String(settings.get("makeFault") ?? ""); }
/** Tests only (the same setting, "<refuse|stall|slow> <step> [times]"): the start check's step whose name begins so, or
 *  the read of a file or map whose name does, fails, waits for ever, or is 150 frames late; every time, or that many
 *  times only. */
let startFaults = 0;
async function startFault(step: string): Promise<void> {
  const [kind, at, times] = makeFault().split(" ");
  if (!at || !step.startsWith(at) || (times && ++startFaults > Number(times))) return;
  if (kind === "refuse") throw new Error(`${step} is refused (the test setting makeFault)`);
  if (kind === "stall") await new Promise<never>(() => {});
  if (kind === "slow") for (let k = 0; k < 150; k++) await nextFrame();
}
/** A served flow read over frames (evflread.ts readFlowSliced, SLICE_MS of work a frame): a game flow read in one go
 *  can take a whole frame's 50 ms (DisplayShop's 551 events, w2ckt1), a fault that stops the work after it. */
function flowOverFrames(buf: ArrayBuffer, step?: () => Promise<void>): Promise<Flow> {
  const s = slicer({ wait: nextFrame });
  return readFlowSliced(buf, step ?? (() => s.step()));
}

/** when this frame's work began (update) */
let frameAt = 0;
/** Milliseconds of a frame the start's check may work in, whatever went before in it: more while play is held for it, where
 *  the player waits for it. */
const CHECK_MS = 8, CHECK_HELD_MS = 12;
/** Tests only (setting `makeFault`, "crawl <end of a step's name>"): in that step of the check each look at the clock finds
 *  the frame's share gone, so its frames count its pieces, on any PC. Read once, as the check begins. */
let crawlAt = "";
const crawls = (step: string): boolean => crawlAt !== "" && step.endsWith(crawlAt);
/** Between two pieces of the check's work: the next frame once this one's share is gone (half of it in a step that was
 *  cut: startcheck.ts). */
async function breathe(): Promise<void> {
  if (crawls(startCheck.step) || Date.now() - frameAt >= (heldForCheck ? CHECK_HELD_MS : CHECK_MS) * startCheck.share) await nextFrame();
}
/** the check's reads under way at once, when none of them is big (ahead.ts) */
const AHEAD = 3;
/** About how many bytes the files of the game are once read, for ahead.ts: `size` gives a .zs file's as it is packed, and
 *  the game's tables, maps and flows unpack to several times that (taken high: a file wrongly held for big is only read
 *  alone). One not there, or with no size: none, its read says so. */
function unpacked(...paths: string[]): number {
  let n = 0;
  for (const path of paths) { try { n += (romfs.size(path) ?? 0) * (path.endsWith(".zs") ? 8 : 1); } catch { /* (its read says so) */ } }
  return n;
}

/** romfs.load, asked again when it does not answer (Longshot aa910cb's fake game left one of a few unanswered). */
const loadRetried = (path: string): Promise<ArrayBuffer> => asked(`romfs.load ${path}`, () => romfs.load(path, { zstd: true }));

/** the errors of reads refused, or never answered: what was asked for may well be there. Not among them: a file or a name
 *  the game does not have, which is an answer. */
const notRead = new WeakSet<object>();
/** What an error says of the seed as the game has it, for a step of the check that takes it for "not as made". A read that
 *  was refused says nothing of it: thrown on, and the check asks for the step again (startcheck.ts). */
function wrong(e: unknown): string {
  if (typeof e === "object" && e !== null && notRead.has(e)) throw e;
  return e instanceof Error ? e.message : String(e);
}

/** A read of the game with a time limit, asked again when it does not answer: 3 times, `ms` each. */
async function asked<T>(what: string, start: () => Promise<T>, ms = makeFault().startsWith("stall ") ? 300 : 20000): Promise<T> {
  for (let k = 1; ; k++) {
    beat();
    try {
      return await within(timers, time.now(), makeFault() ? startFault(what.slice(what.indexOf(" ") + 1)).then(start) : start(), ms, what);
    } catch (e) {
      if (k >= 3 || !/no answer in/.test(e instanceof Error ? e.message : String(e))) {   // (only an unanswered read is asked again)
        if (typeof e === "object" && e !== null && !(e instanceof Error && (e.name === "UnknownNameError" || /^the game is served no file /.test(e.message)))) notRead.add(e);
        throw e;
      }
      log.warn(`${e instanceof Error ? e.message : String(e)}: asked again`);
    }
  }
}

/** The questions of Dampe's race or of a lesson read back from its served flow, over frames (race.ts raceFlowHeld). */
async function raceOverFrames(rc: RacePlan): ReturnType<typeof raceFlowHeld> {
  return raceFlowHeld(await loadRetried(rc.flow), rc, MOD_ID, breathe);
}

/** The placements the check looks at, as the game has them: by map, the files it has placements of and the wanted ones by
 *  `file|id`. Read by check(), each map once. */
interface Placed { files: Set<string>; at: Map<string, { actor: string; position: number[]; params: Record<string, unknown> }> }
const placedIn = new Map<string, Placed>();
const placed = (file: string, id: string) => placedIn.get(mapOfFile(file))?.at.get(`${file}|${id}`);
/** a typed fix's placement id, as read.placements gives it */
const fixId = (hash: string): string => hash.replace(/^0x/, "").padStart(16, "0");

/** The numbers a new game of this seed starts with: the settings' own and the changed Great Fairy prices (from the plan:
 *  Low is rolled for each seed), those the list has; `lost`: the price names it has not. */
async function startNumbers(bytes: ArrayBuffer, s: Parameters<typeof startInts>[0], prices: ReadonlyMap<string, number>) {
  const ints = startInts(s), said = priceInts(prices), names = Object.keys(said);
  if (!names.length) return { ints, lost: names };
  const had = flagsHad(bytes, "Int", names);
  await nextFrame();
  return { ints: { ...ints, ...Object.fromEntries(names.filter((n) => had.has(n)).map((n) => [n, said[n]])) }, lost: names.filter((n) => !had.has(n)) };
}

async function startFlags(seedSettings: ReturnType<typeof cutSettings>, more: Readonly<Record<string, boolean>> = {}, shelves: readonly string[] = [],
    prices: ReadonlyMap<string, number> = new Map()): Promise<Plan["fl"]> {
  const path = flagList();
  if (!path) throw new Error("no flag list found (GameData/GameDataList.Product.<n>.byml.zs)");
  const bytes = await loadRetried(path);
  // (stage D: each shelf's "still for sale" flag true in a new game, shelf_flags; stage F's flags beside them)
  const bools = { ...startBools(seedSettings), ...Object.fromEntries(shelves.map((f) => [f, true])), ...more };
  // (Great Fairy prices: the number she says, bug 858, beside the starting rupees; a list without one costs no seed)
  const { ints, lost: unsaid } = await startNumbers(bytes, seedSettings, prices);
  if (unsaid.length) log.warn(`fairy prices: the flag list has no ${unsaid.join(", ")}: her words outside English keep the game's number`);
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
  if (!shelves.length) return { t: path, b, n, f, e };
  // (bug 1271: the shops' sold counts, that New Game is to set back. One the list lacks, or has another number than the
  //  game's or ours for, is left as it is, and costs no seed: shopsales.ts puts a wrong count back in play)
  await nextFrame();
  const counts = allCounts(), r = resetsAt(bytes, counts).filter((c) => c.reset === RESET_DAY || c.reset === RESET_NEW_GAME).map((c) => c.index).sort((x, y) => x - y);
  const words = `the shops' sold counts: New Game sets back ${r.length} of ${counts.length}`;
  if (r.length === counts.length) log.info(words); else log.warn(words);
  return { t: path, b, n, f, e, ...(r.length ? { r } : {}) };
}

// Longshot limits each mod to 100 lines per second. Group related file
// warnings so the seed result and the three verification counts stay visible
// (the log keeps 4,095 bytes of a line).
function warningBatch(prefix: string) {
  return lineBatch(prefix, (line) => log.warn(line));
}

/** How a make ended: stored for the next start; the maps to be read at the next start first; another seed or other
 *  settings wanted by its end (not stored); failed (told). */
type Made = "made" | "restart" | "changed" | "failed";

/** The making step, whole and on its own: the seed number wanted (picked now when the row says Random, written back, then
 *  made as a typed one is) and the settings wanted, made where Link or the title is and stored for the next start. */
function makeWanted(at: MakePlace): Promise<Made> {
  return make(wantedSeed() === RANDOM ? pickSeed() : wantedSeed(), at);
}

async function make(seed: number, at: MakePlace): Promise<Made> {
  const { maps } = at;
  const seedSettings = nextSettings();
  const noLogic = seedSettings.rando_no_logic === 1;
  const seedStamp = settingsStamp(seedSettings);
  log.info(`settings stamp: ${seedStamp}`);
  // (the Preset row as the rows show it, "Standard (changed)" when changed since it filled them in: the summary's line)
  const presetShown = presetLabel(readNext, settings.get("noLogic") === true);
  const id = ++makeId;
  makingFor = { seed, stamp: seedStamp, at };
  busy = true;
  titleWhy = "";
  makeBeat = time.now();
  makeQuiet = makeFault() === "stall" ? 2000 : MAKE_QUIET_MS;
  const mine = (): boolean => id === makeId;
  const dropped = (): boolean => {
    if (stillWanted(seed, seedStamp)) return false;
    log.info(`seed ${seed} not stored: the settings changed while it was made`);
    return true;
  };
  try {
    const t0 = time.now();
    const standIn = standInWanted();
    // (the stand-in shuffles the chests the entry reads in `maps`; the real maker has its own world: nothing read here)
    const chests = standIn ? await readChests(maps) : [];
    // (C1: the real maker's world is read from the player's own game, once for a game build, and kept: worldstore.ts)
    if (!standIn && !(await worldKept())) return "restart";
    if (dropped()) return "changed";
    const t1 = time.now();
    const gifts = giftsFor(seedSettings).map((g) => ({ key: g.key, item: g.item }));
    const req = { seed, settings: seedSettings, placement: NEW_PLACEMENT, standIn, chests: chests.map((c) => ({ id: c.id, actor: c.actor, item: c.item })), gifts,
      ...failTries(), ...(pins().length ? { dropPins: pins() } : {}) };
    // (a slow seed, place()'s tries past a message's time: asked again from where it stopped, the same seed)
    const { answer: result, calls } = await askSeed(req);
    await nextFrame();
    if (dropped()) return "changed";
    if (calls > 1) log.info(`seed maker: made in ${calls} calls of the worker`);
    const t2 = time.now();
    for (const note of result.notes) (/^(stamp|chest sizes|fairy prices|excluded checks): /.test(note) ? log.info : log.warn)(`seed maker: ${note}`);
    const gives = new Map(result.gives);
    const pinned = new Map(pins());
    for (const [id, item] of pinned) gives.set(id, item);
    const pb = new PlanBuilder(seed, seedStamp, result.maker);
    pb.nl = noLogic; pb.options = encodeOptions(seedSettings); pb.pn = presetShown;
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
    // (true: every lesson and fountain by a completion flag of ours, whatever it gives: any item may be there, placement 81)
    const events = songPlan(gives, seedSettings.rando_songs ? result.lessonSafe ?? null : null,
      true, seedSettings.rando_scrubs === 2, seedSettings.rando_magic ? result.lessonSafe : null, !standIn && !!seedSettings.rando_ocarinas,
      result.fairyPrices ? new Map(result.fairyPrices) : null);
    if (Object.keys(events).length) {
      pb.songs = events;
      if (result.lessonSafe) pb.lessonMarks = await lessonRoutes(events, result.giftIds ?? [],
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
    const shelvesPinned = shelfPins(), pinnedShops = pinShelves(result.shops, shelvesPinned);
    const shops = settings.get("noShops") === true ? undefined : pinnedShops;
    const unkeyed = new Set<string>();   // (the pinned shelves' check ids: no dungeon item of the seed's is sold there)
    const page = result.page ? pinPage({ ...result.page }, pinnedShops, shelvesPinned, unkeyed) : undefined;
    pb.fl = await startFlags(seedSettings, more, shelfStartFlags(shops), planPrices(pb.songs));
    if (Object.keys(more).length) log.info(`doors: a new game starts with ${Object.keys(more).join(", ")} set (Jabu-Jabu's mouth)`);
    if (makeFault() === "throw") throw new Error("a fault in the make step (the test setting makeFault)");
    if (makeFault() === "stall") await new Promise<never>(() => {});   // (as a job cut at 50 ms: nothing settles)
    if (shops) pb.sh = await shopPlan(shops, applied?.sh, nextFrame, loadRetried);
    await nextFrame();
    pb.fp = FP;
    pb.si = (result.start ?? []).map(([n, a, c]) => [n, a, c] as [string, string | null, number]);
    if (result.race) pb.rc = await racePlan(result.race, gives);
    // (tests only, `trust`: a fake game serves no map files nor every pouch; said, the seed made without those drops)
    const trusted = settings.get("trust") === true;
    if (result.drops) {
      // stage B (src/drops.ts): each Skulltula's position in its served file, each pick-up's pouch read from the game
      const warnings = warningBatch("drops: ");
      let r: Awaited<ReturnType<typeof planDrops>>;
      try {
        r = await planDrops(result.drops, {
          index: async (file) => {
            try { const s = slicer({ wait: nextFrame }, makeFault() === "crawl drops" ? 0 : undefined), at = await actorIndex(new Byml(await loadRetried(file)) as never, () => s.step()); await nextFrame(); return at; }
            catch (e) { warnings.add(`${file}: ${e instanceof Error ? e.message : String(e)}`); return null; }
          },
          component: async (a, name) => { const v = await read.component(a, name); await nextFrame(); return v; },
          moved: placementsMoved(), file: (f) => pb.file(f), item: (i) => pb.item(i),
        });
        for (const n of r.notes) warnings.add(n);
      } finally {
        warnings.flush();
      }
      if (r.lost.length && trusted) log.warn(`drops: ${r.lost.length} Skulltula drops not given (trust, tests only)`);
      else if (r.lost.length) throw new Error(`the Gold Skulltulas' drops can't all be given in this game, so their items would be lost: ${r.lost.slice(0, 3).join("; ")}${r.lost.length > 3 ? ` (and ${r.lost.length - 3} more)` : ""}`);
      pb.dp = r.dr;
      if (r.dr) log.info(`drops: ${r.dr.s.length} Skulltula placements drop the seed's item (${r.dr.k.length} pickup templates), ${r.dr.c.length} pieces show theirs (${r.dr.l.length} looks), ${r.dr.w.length} swaps`);
    }
    // (Pot shuffle, src/pots.ts: one pick-up a kind of item the pots hold, its pouch read from the game, as stage B's;
    //  each pot's drop by a reward at play, potplay.ts. A kind whose pouch can't be read would lose its items: refused)
    if (result.pots) {
      const r = await planPots(result.pots, {
        component: async (a, name) => { const v = await read.component(a, name); await nextFrame(); return v; },
        item: (i) => pb.item(i),
      });
      if (r.lost.length && trusted) log.warn(`pots: ${r.lost.length} kinds of pick-up not made (trust, tests only)`);
      else if (r.lost.length) throw new Error(`the pots' items can't all be given in this game, so they would be lost: ${r.lost.slice(0, 3).join("; ")}${r.lost.length > 3 ? ` (and ${r.lost.length - 3} more)` : ""}`);
      pb.pt = r.pt;
      if (r.pt) log.info(`pots: ${r.pt.p.length} pots drop the seed's item (${r.pt.k.length} pick-ups, one a kind of item)`);
    }
    // (dungeon items Anywhere, src/keys.ts: each spot's item by Longshot's name and the key rings)
    if (result.keys) pb.dk = unkeyed.size ? { ...result.keys, n: result.keys.n.filter(([, , , id]) => !id || !unkeyed.has(id)) } : result.keys;
    // (Shuffle the Master Sword: the pedestal's item, given at the first trip through time, src/pedestal.ts)
    //  (a test pin on its spot, gift_hash("master_sword"), is its item over the seed's: tests only)
    if (result.pedestal) pb.pd = pinned.get(giftHash(PEDESTAL_GIFT)) ?? result.pedestal;
    // (Triforce Hunt, first update: [required, in the seed], src/triforce.ts; the content module declares the piece, the
    //  arrival's check and the ending's rows from it)
    const hunt = huntOf(seedSettings);
    if (hunt) pb.tf = [hunt.need, hunt.total];
    // (which saves are this seed's: kept in its plan, so no later version of the mod can answer otherwise for it)
    await nextFrame();
    pb.ph = planHash(result, gives, pb.tf, beginsWith(seed, seedSettings));
    await nextFrame();
    // (stage F before the build: Talon's build takes the plan as it is then; a part set after it is left out)
    if (result.doors && !noDoors) pb.dr = await doorsFor(result.doors);
    // (stage G: Talon's two English lines, where his gift gives another item than the milk: read with their tags)
    let built = pb.build();
    // (our own models' rows count too, pouchcopies.ts pouchGrows: a Default seed's only added rows are the Boss Keys'
    //  models', and without its base kept the grown table was refused after the restart, 2026-12-22)
    if (seedSettings.rando_magic || built.tf || built.cp.length || built.sh?.S.length || dropsGrown(built).length ||
        pouchGrows(built, !!seedSettings.rando_magic, has("content.item.lateName"), has(MODEL_FEATURE))) {
      const path = Object.keys(FIXES_MADE.assets).find(key => key.startsWith(POUCH));
      if (!path) throw new Error("Missing pouch table in prepared files");
      const bytes = await loadRetried(path);
      // (each step in a frame of its own: in one they are about 9 ms on one PC, and more with the reads around them)
      await nextFrame();
      const rows = pouchRows(bytes), base = baseRows(rows);
      await nextFrame();
      const [len, hash] = FIXES_MADE.assets[path as keyof typeof FIXES_MADE.assets];
      const original = rows.length === base && bytes.byteLength === len &&
        fnvPart(FNV_START, new Uint8Array(bytes), 0, len) === hash;
      await nextFrame();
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
        const gift = forestMatches(graph) ? await flowOverFrames(await loadRetried(HANDOVER)) : null;
        if (gift && handoverMatches(gift, MOD_ID)) {
          const forestFade = bridgeFades(graph, gift);
          if (!forestFade) log.warn("forest: the bridge's fades are not as expected, its gift is told without a picture");
          const forestView = forestFade && bridgeView(gift);
          if (forestFade && !forestView) log.warn("forest: the camera step for the bridge's gift is not served, its gift is told from the player's camera");
          built = { ...built, forestSkip: true, ...(forestFade ? { forestFade } : {}), ...(forestView ? { forestView } : {}) };
        } else log.warn("forest: unknown scene layout, keeping the original scenes");
      } catch (e) { log.warn(`forest: keeping the original scenes: ${e}`); }
    }
    if (seedSettings.rando_skip_cutscenes) {
      let videos = 0;
      for (const group of VIDEOS) {
        try {
          if (romfs.size(group.file) === null) continue;
          if (videoMatches(await flowOverFrames(await loadRetried(group.file)), group, MOD_ID)) videos |= group.bit;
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
    // (stage D, Great Fairy prices: her lines naming a changed price, in the English archives, fairyprices.ts)
    const fairy = await withFairyWords(scrub.plan, planPrices(built.songs), archives,
      (language, label) => read.text(FAIRY_PRICE_TEXT, label, { language, tags: true }), applied);
    for (const w of fairy.why) log.warn(`fairy prices: ${w}: her words there keep the game's number`);
    if (fairy.plan !== scrub.plan) log.info(`fairy prices: her words in ${fairyWordWants(fairy.plan).length} lines`);
    const talon = await withTalon(fairy.plan, giftsOf(built), archives,
      (language, label) => read.text(TALON_TEXT, label, { language, tags: true }));
    for (const w of talon.why) log.warn(`talon: ${w}: his words there stay the game's`);
    if (talon.plan !== scrub.plan) log.info(`talon: his words in ${talonWants(talon.plan).length} lines (another item than his milk)`);
    // (bugs 592 and 590: the Potion Shop keeper's promise of a bottle, and the first token's words, linewords.ts)
    const line = (file: string, language: string, label: string) => read.text(file, label, { language, tags: true });
    const potion = await withPotionWords(talon.plan, giftsOf(built), archives, line);
    for (const w of potion.why) log.warn(`potion keeper: ${w}: his words there stay the game's`);
    // (every language the game has; one it lacks is no trouble to tell of)
    const every = built.I.includes(TOKEN) || keyKinds(potion.plan).length ? talonArchives(p => romfs.size(p), LANGUAGES) : archives;
    const slowly = async (...at: Parameters<typeof line>) => { await nextFrame(); return line(...at); };
    const token = await withTokenWords(potion.plan, built.I, [...every.keys()], every, slowly);
    for (const w of token.why) log.warn(`first token: ${w}: its words there stay the game's`);
    // (bug 623: a dungeon's item from a chest, a gift or a shelf says its name, not "this area")
    // (words 14 and 33: a chest's first stick or nut bag, and the Hookshot no person gives. Dropped with the keys' lines below)
    const drops = dropsByName(built);
    const found = await withFoundWords(token.plan, { chests: chestsOf(built).map((c) => c.item), given: [...giftsOf(built).values()], progressive: !!seedSettings.rando_progressive,
      places: [...(built.sh?.S ?? []).map((s) => s.item), ...drops.skulls.map((s) => s.item), ...drops.named.map((n) => drops.looks[n.look].item),
        ...drops.swaps.map((s) => s.gives), ...potsByName(built).pots.map((p) => p.item), ...(built.pd ? [built.pd] : [])] }, archives, slowly);
    for (const w of found.why) log.warn(`chests: ${w}: the words there stay the game's`);
    if (found.plan !== token.plan) log.info(`words: ${lineWants(found.plan).length - lineWants(token.plan).length} lines more for what chests hold (Deku Sticks, Deku Nuts, the Hookshot, Ruto's Letter)`);
    const keyed = await withKeyWords(found.plan, [...every.keys()], every, slowly);
    for (const w of keyed.why) log.warn(`dungeon items: ${w}: their words there stay the game's`);
    if (token.plan !== talon.plan) log.info(`words: ${lineWants(token.plan).length} lines made to fit the seed (the Potion Shop keeper, the first token)`);
    if (keyed.plan !== found.plan) log.info(`words: ${lineWants(keyed.plan).length - lineWants(found.plan).length} lines more for a dungeon's item found outside its dungeon (${keyKinds(keyed.plan).join(", ")})`);
    // (stage C: the hints' texts, read in each language; left out, the player told, when late or too big)
    // (the content module declares the typed fixes, a declaration a file, and the aliases, which fixDeclarations counts;
    //  Dampe's race's two flags are the plan's: plan.ts declarationParts)
    const incompatible = fixesMadeFor(FIXES_MADE, BASE_TYPED, seedSettings);
    if (incompatible) throw new Error(incompatible);
    const fixDecls = fixDeclarations(FIXES_MADE, doorMaps(FIXES_MADE, BASE_TYPED, seedSettings), seedSettings, patrolPatches(seedSettings).length);
    // (the plan's JSON made once and kept, its steps each in a frame of their own: w2b8, seed 6161's texts and the fit
    //  check in one frame took Longshot's 50 ms)
    let text = "", textOf: object | null = null;
    let fitted: string[] | null = null;
    const step = (name: string, t: number): void => log.info(`plan: ${name}: ${(time.now() - t).toFixed(1)} ms`);
    // (the packing over frames, plan.ts: in one go it was 11 to 26 ms of one frame, too near Longshot's 50 on a slow PC.
    //  Its parts are this make's own until storeParts below, which stores them all in one frame or none)
    const packed = async (whole: string): Promise<string[]> => {
      let t = time.now(), longest = 0, frames = 1;
      const share = (): void => { longest = Math.max(longest, time.now() - t); };
      const parts = await partsOverFrames(whole, async () => { share(); frames++; await nextFrame(); t = time.now(); });
      share();
      log.info(`plan: parts: over ${frames} frames, at most ${longest.toFixed(1)} ms in one`);
      return parts;
    };
    const fits = async (p: Plan): Promise<boolean> => {
      let t = time.now();
      const n = seedDeclarations(declarations(p), textDeclarations(p), fixDecls);
      step("declarations", t);
      await nextFrame();
      if (n > DECLARATIONS_MOST) {
        log.info(`plan: hints exceed declaration limit (${n}/${DECLARATIONS_MOST})`);
        unfit = true;
        return false;
      }
      t = time.now();
      text = JSON.stringify(p);
      textOf = p;
      step(`stringify (${text.length} bytes)`, t);
      await nextFrame();
      try {
        fitted = await packed(text);
        const bytes = fitted.reduce((sum, part) => sum + part.length, 0);
        log.info(`plan: hints fit ${bytes} stored bytes, ${n}/${DECLARATIONS_MOST} declarations`);
      } catch (error) {
        fitted = null;
        log.info(`plan: hints do not fit, ${n}/${DECLARATIONS_MOST} declarations, ${error}`);
      }
      await nextFrame();
      if (fitted === null) unfit = true;
      return fitted !== null;
    };
    // (the keys' lines go where the seed without them keeps more hints: linewords.ts keyLinesLast. A making's notices and
    //  its "made without its hints" are kept back until it is the one used: none is told of a making thrown away)
    let unfit = false;
    const { made: used } = await keyLinesLast(keyed.plan as Plan, token.plan as Plan, async (base) => {
      unfit = false; textOf = null; fitted = null;
      const notices: string[] = [], errors: string[] = [];
      const made = await withTexts(base, result.words, { active: applied, wait: nextFrame, tell: (t) => { notices.push(t); },
        error: (t) => { errors.push(t); }, now: () => time.now(), fits: (p) => fits(p as Plan) });
      // (`unfit`: a fit asked and refused, though a smaller plan may have fitted after: the making is not whole)
      let stored = true;
      // (made without texts: its own count and size, which `fits` did not see; a frame between the packing and the count)
      if (textOf !== made && base !== token.plan) {
        await nextFrame();
        if (declarations(made) + textDeclarations(made) + fixDecls > DECLARATIONS_MOST) stored = false;
        else {
          await nextFrame();
          const whole = JSON.stringify(made);
          await nextFrame();
          try { await packed(whole); } catch { stored = false; }
        }
      }
      return { made: { plan: made, notices, errors }, kept: stored ? textDeclarations(made) : -1, whole: stored && !unfit };
    }, (t) => log.warn(t));
    let plan = used.plan;
    for (const t of used.errors) log.error(t);
    for (const t of used.notices) tell(t);
    // (no texts, or left out: the plan as it is, checked here; withTexts's plan with texts was checked by `fits`)
    if (textOf !== plan) {
      const n = seedDeclarations(declarations(plan), textDeclarations(plan), fixDecls);
      if (n > DECLARATIONS_MOST) throw new Error(`${n} declarations: more than Longshot's ${DECLARATIONS_MOST}`);
      await nextFrame();
      text = JSON.stringify(plan);
      fitted = null;
      await nextFrame();
    }
    let parts = fitted ?? await packed(text);
    await nextFrame();
    // (bugs 1065, 1164: a blue rupee's pick-up beside each Skulltula's arrows or bombs, blueskulls.ts: last of all, so no hint
    //  and no line of the seed gives way to it)
    const blue = await blueRupeesIfRoom(plan, (p) => seedDeclarations(declarations(p), textDeclarations(p), fixDecls) <= DECLARATIONS_MOST,
      async (p) => { await nextFrame(); return packed(JSON.stringify(p)); });
    if (blue.parts) { plan = blue.plan; parts = blue.parts; text = JSON.stringify(plan); await nextFrame(); }
    if (blue.asked) log.info(`drops: ${blue.asked} Gold Skulltulas hold arrows or bombs: ${blue.parts ? "each has a blue rupee besides, for who has no bag" : "no room for their blue rupees, paid all the same"}`);
    log.info(`plan: ${text.length} code units stored as ${parts.join("").length} bytes in ${parts.filter((x) => x).length} of ${PARTS} parts (the doors ${plan.dr ? JSON.stringify(plan.dr).length : 0}, shops ${plan.sh ? JSON.stringify(plan.sh).length : 0}, drops ${plan.dp ? JSON.stringify(plan.dp).length : 0}, pots ${plan.pt ? JSON.stringify(plan.pt).length : 0}, texts ${plan.tx ? JSON.stringify(plan.tx).length : 0}) seed ${seed} ${seedStamp}`);
    await nextFrame();
    if (!mine()) return "failed";   // (the watch ended this make meanwhile: told then)
    if (dropped()) return "changed";
    // (its save folder first: with none to be had the seed is not stored, and told as not made. A crash between the two
    //  is found at the next start, `folder` above)
    const folderName = seedFolder(seedIdentity(seed, seedStamp, plan.ph));
    if (comfort && folderName !== startFolder) comfortOver(`made again it is another seed (its folder ${folderName}, not ${startFolder})`);
    try { chooseFolder(folderName); }
    catch (e) { log.error(`save folder: "${folderName}" could not be chosen for seed ${seed}: ${String(e)}`); throw new Error(FOLDER_REFUSED); }
    // (Pot shuffle's colour, src/potpairs.ts: found before the restart is asked for, so that the seed's first start has it. The seed
    //  never waits on its outcome)
    if (BLUE_POTS && plan.pt && !pairsNow()) {
      try { await notePairs(false); } catch (e) { log.warn(`${PAIRS_WORD}not found: ${wrong(e)}`); }
      if (!mine()) return "failed";
      if (dropped()) return "changed";
    }
    storeParts(parts);
    waiting = { seed, stamp: seedStamp, folder: folderName, parts: [...parts], stored: true, id: seedIdOf(seed, seedSettings) };
    keepOldId(true, waiting.id, waiting.folder);
    // (the settings the stored seed is made of are the ones dealt with: a change from them is the player's next change)
    keepSeen();
    keepRepick(0);
    keepNumber(PASTE_KEY, 0);
    RESTART_TEXT = SEED_RESTART_TEXT;
    keepPage(seed, seedStamp, FP, page);   // (the Checks page's, read at the next start)
    const t3 = time.now();
    log.info(`new seed: ${seed} (${plan.mk}), ${standIn ? `${chests.length} drops read in ${maps.length} maps` : `${spots} chests' spots of its world`}, ${plan.c.length} chest changes, ` +
      `${plan.g.length} gifts, ${plan.cp.length} copies, ${(plan.fl?.b.length ?? 0) + (plan.fl?.n.length ?? 0)} starting flags; ` +
      `read ${(t1 - t0).toFixed(1)} ms, maker ${(t2 - t1).toFixed(1)} ms (its own ${(result as { wall?: number }).wall ?? "?"} ms), plan and store ` +
      `${(t3 - t2).toFixed(1)} ms, ${parts.filter(Boolean).length} parts, gives ${fnv1a(JSON.stringify(result.gives))}`);
    if (replacedLines().length) {
      const old = !applied || applied.options === undefined ? "not kept" : seedIdOf(applied.seed, storedSettings, applied.pl ?? NEW_PLACEMENT);
      log.info(`seed ${seed} replaces seed ${applied ? applied.seed : appliedSeed} (the settings changed): Seed ID ${seedIdOf(seed, seedSettings)}, before ${old}`);
    }
    log.info(seedSource(seed, standIn ? null : keptWorld()?.hash ?? null, NEW_PLACEMENT, BUILD_VERSION));
    if (comfort) {
      log.info(`seed ${seed} is stored with the settings now for the next start, and played on`);
      if (state().mode !== "title") tell(COUNTS_NEXT);   // (the title's card says it there)
      return "made";
    }
    needRestart = true;
    if (held && !stoppedSaid) {   // (held while it was made: said now, as the game's frame may not run while held)
      stoppedSaid = true;
      log.info("play stopped: restart needed");
      notify(restartText(), { key: restartKey, seconds: 10 });
      lastNotice = time.now();
    }
    return "made";
  } catch (e) {
    if (mine()) makeFailed(e instanceof Error ? e.message : String(e), seed, seedStamp, at);
    return "failed";
  } finally {
    if (mine()) { busy = false; worldSaid = ""; }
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
    if (comfort) comfortOver("the maps are to be read again");
    // (the next start has no seed, so it is not to be in this one's saves: they would open with no watch over them)
    folderFor("");
    // (bugs 986 and 1061: the next start finds no seed, so the ID of the one replaced is kept now. A seed to be made again
    //  in its own save folder leaves no saves behind: keepOldId)
    keepOldId(true, "", startFolder);
    storeParts([]);
    putAway = true;
    RESTART_TEXT = MAPS_RESTART_TEXT;
    needRestart = true;
    log.warn(`world: ${again ? "to be read again (the setting readMaps)" : "not kept for this game"}, and seed ${applied.seed} is stored (the maps may be served with its changes): the stored seed put away, the maps are read at the next start`);
    return false;
  }
  let said = 0;
  const { head, stats } = await readAndKeep(nextFrame, () => Date.now(), (done, all) => {
    if (done === 1 || done - said >= 40) {
      said = done;
      worldSaid = `Reading the game's maps (once for this version of the game): ${done} of ${all}`;   // (the title's card says it there)
      if (state().mode !== "title") notify(worldSaid, { key: "world", seconds: 6 });
    }
  // (each read with loadRetried's time limit: one the game leaves unanswered fails, is asked for again by the reader, and ends the read)
  }, { load: (p, dictionary) => within(timers, time.now(), romfs.load(p, { zstd: true, ...(dictionary ? { dictionary } : {}) }), 20000, `romfs.load ${p}`) });
  log.info(`world: read from the game: ${stats.files} map files, ${stats.actors} actors kept, ${(stats.bytes / 1e6).toFixed(1)} MB decoded, ` +
    `${stats.ms.toFixed(0)} ms over ${stats.waits} frames (busiest slice ${stats.maxSliceMs.toFixed(1)} ms, ${stats.maxAt}); kept in ${head.parts} parts, hash ${head.hash}`);
  if (BLUE_POTS) await keepStood();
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
async function racePlan(race: NonNullable<SeedResult["race"]>, gives: ReadonlyMap<string, string>): Promise<RacePlan> {
  const prize = racePrize(race, gives, true);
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
  const warpFlow = want.warpFlow ? await flowOverFrames(await loadRetried(want.warpFlow)) : null;
  await nextFrame();
  const jabuFlow = want.jabuFlow ? await flowOverFrames(await loadRetried(want.jabuFlow)) : null;
  await nextFrame();
  let sub = false;
  if (want.bossFlow) {
    const row = await read.row(ds.k.tables[1].replace(/^RSDB\//, "").replace(/\..*$/, ""), ds.k.template);
    if (!row || typeof row !== "object") throw new Error(`Boss shuffle: the event table has no row ${ds.k.template}`);
    sub = "SubFlowList" in (row as Record<string, unknown>);
  }
  const plan = doorsPlan(ds, { places: unapplied(places, applied?.dr, ds.k), bossFlow, bossTwin, warpFlow, jabuFlow, templateHasSubFlows: sub }, `:${RACE_ON}`, own);
  if (plan) log.info(`doors: ${plan.dm.length} doors led elsewhere (${plan.p.length} placements), ${plan.bm.length} boss rooms (flag ${plan.bf ?? "none"}), ${(plan.b ? (plan.b.tw ? 2 : 1) + (plan.b.wf ? 1 : 0) : 0) + (plan.j ? 1 : 0)} flows patched, ${JSON.stringify(plan).length} bytes in the plan`);
  return plan;
}

/** Stage F read back after a restart: each door's Dynamic and each room's request as the plan set them, the rows there,
 *  and this mod's events in the flows. */
async function doorsHeld(part: DoorsPlan | undefined, once: Once): Promise<{ ok: boolean; why: string }> {
  if (!part) { log.info("check doors: none led elsewhere"); return { ok: true, why: "" }; }
  const dr = expandDoors(part);
  let good = 0, all = 0;
  for (const [file, id, dyn] of dr.p) {
    all++;
    const got = placed(file, id)?.params;
    const fine = !!got && Object.keys(got).length === Object.keys(dyn).length && Object.entries(dyn).every(([k, v]) => got[k] === v || same(got[k], v));
    if (fine) good++;
    else log.warn(`check doors: ${id} in ${file} is ${JSON.stringify(got)}, the seed says ${JSON.stringify(dyn)}`);
  }
  for (const [file, id, ev] of dr.r) {
    all++;
    const got = placed(file, id)?.params.RequestEventName;
    if (got === ev) good++;
    else log.warn(`check doors: the request ${id} in ${file} asks ${String(got)}, the seed says ${ev}`);
  }
  let rows = 0, rowsAll = 0;
  for (const [table, ops] of dr.w) {
    for (const op of ops as { key: string }[]) {
      rowsAll++;
      const name = table.replace(/^RSDB\//, "").replace(/\..*$/, "");
      try { if (await once(`the row ${op.key} of ${table}`, async () => !!(await asked(`read.row ${name} ${op.key}`, () => read.row(name, op.key))))) rows++; else log.warn(`check doors: no row ${op.key} in ${table}`); }
      catch (e) { log.warn(`check doors: ${table} ${op.key}: ${wrong(e)}`); }
    }
  }
  let events = 0, eventsAll = 0;
  for (const [k, [target, ops]] of dr.o.entries()) {
    const [found, of] = await once(`the doors' events ${k} in ${target}`, async () => {
      let ok = 0, n = 0;
      try {
        const names = new Set((await flowOverFrames(await loadRetried(target), breathe)).events.map((e) => e.name));
        for (const op of ops as { id: string }[]) {
          n++;
          if (names.has(`${MOD_ID}.${op.id}`) || names.has(`${modWord(MOD_ID)}.${op.id}`)) ok++;
          else log.warn(`check doors: no event ${op.id} in ${target}`);
        }
      } catch (e) { log.warn(`check doors: ${target}: ${wrong(e)}`); n += ops.length; }
      await breathe();
      return [ok, n] as const;
    });
    events += found;
    eventsAll += of;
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
  // (nothing is written into another seed's save, under a hold, or with no seed played: an unreadable seed, changed
  //  game files. seedplay.ts mayWrite: the frames after a pause is taken and a let-go for the game's menu read "play" too)
  if (!mayWrite()) return;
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
  const d = dropsByName(plan), n = d.pickups.length + d.looks.length + potsByName(plan).pickups.length;
  return n ? [{ tables: ["RSDB/PouchActorInfo"], why: `the drops' ${n} pick-ups' and looks' rows` }] : [];
}

/** `flowed`: files the seed's doors also patch with flow events (Get_StoneOfWater: the swallow): served bigger than
 *  make_fixes made them, their own events read back by doorsHeld. `grown`: the tables the seed's own patches add rows
 *  to, served bigger than make_fixes made them (grown.ts: the shops' shelves, the drops' pick-ups). */
async function fixesHeld(once: Once, flowed: ReadonlySet<string> = new Set(), grown: readonly Grown[] = []): Promise<{ ok: boolean; why: string }> {
  try {
    return await verifyFixes(once, flowed, grown, fixWarnings);
  } finally {
    fixWarnings.flush();
  }
}
/** (one for the session: what a step cut by a fault had to say is still told when the check goes on) */
const fixWarnings = warningBatch("check fixes: ");

async function verifyFixes(once: Once, flowed: ReadonlySet<string>, grown: readonly Grown[], warnings: ReturnType<typeof warningBatch>) {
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
  for (const [k, t] of typed.filter((x) => x.rows).entries()) {
    const table = /^RSDB\/(\w+)\./.exec(t.target)?.[1] ?? "";
    const r = await once(`the rows ${k} of ${t.target}`, async () => {
      const got = await rowsHeld(async (key) => {
        try { return (await asked(`read.row ${table} ${key}`, () => read.row(table, key), 10000)) as Record<string, unknown> | null; }
        catch (e) { wrong(e); return null; }   // (a table the game does not have holds no row; a read refused says nothing)
      }, t.rows!);
      for (const w of got.wrong) warnings.add(`${w} of ${table} not as the fix says`);
      await breathe();
      return got;
    });
    rowsGood += r.held;
    rowsAll += r.all;
  }
  warnings.flush();
  if (rowsAll) log.info(`check fixes: ${rowsGood} of ${rowsAll} table rows as the fixes say`);
  for (const [k, t] of typed.filter((x) => x.placements).entries()) {
    const [fineHere, here] = await once(`the placements ${k} of ${t.target}`, async () => {
      let good = 0, all = 0;
      const listed = !!placedIn.get(mapOfFile(t.target))?.files.has(t.target);
      let served: Map<string, unknown> | null = null;
      let bytes: Byml | null = null;
      for (const op of t.placements ?? []) {
        all++;
        const id = fixId(op.hash);
        const p = placed(t.target, id);
        let fine: boolean;
        if (!listed) fine = false;   // (a file not read proves no removal)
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
            if (!bytes) { bytes = new Byml(await loadRetried(t.target)); served = await bytes.placementsSliced(breathe) as Map<string, unknown>; }
            const node = (served as Map<string, never>).get(id);
            const at = node ? bytes.at(node, op.path ?? "") : null;
            fine = !!at && same(bytes.value(at), op.value);
          } catch (e) {
            warnings.add(`${t.target}: ${wrong(e)}`);
            fine = false;
          }
        }
        if (fine) good++;
        else warnings.add(`${op.op} ${id}${op.path ? ` ${op.path}` : ""} in ${t.target} not as the fix says${listed ? "" : " (the file's placements were not read)"}`);
      }
      await breathe();
      return [good, all] as const;
    });
    good += fineHere;
    all += here;
  }
  warnings.flush();
  log.info(`check fixes: ${good} of ${all} map placements as the fixes say`);
  // the asset patches: each file served as make_fixes made it (its length and FNV-1a 32)
  let same_ = 0, files = 0;
  const night = nightFiles(FIXES_MADE, storedSettings);
  const swords = swordPatch(FIXES_MADE, storedSettings);
  const scenes = scenePatches(applied ?? {}, !!storedSettings.rando_skip_cutscenes, version.gameBuild);
  // (A typed patch adds the gauge after the bottle edits. Check the joined flow once below.)
  const assets = Object.entries(made.assets).filter(([path]) => !(path === GAUGE_FLOW && applied?.sh));
  const loads = new Ahead(assets.length, (k) => {
    const path = assets[k][0];
    return path.endsWith(".zs") ? loadRetried(path) : asked(`romfs.load ${path}`, () => romfs.load(path));
  }, AHEAD, (k) => assets[k][1][0]);
  for (const [k, [path, [len, hash]]] of assets.entries()) {
    files++;
    if (await once(`the file ${path}`, async () => {
      try {
        const bytes = await loads.get(k);
        await breathe();
        if (swords && path === swords.target) {
          if (!restrictedSwordsServed(new Byml(bytes))) throw new Error("Sword age permissions or Letter slot incorrect");
          log.info("check fixes: age-specific swords and Letter slot verified");
          return true;
        }
        if (night && path === night.pack) {
          // The typed selector changes the pack hash. Check the selected
          // original tree, its component binding, and the stock logic alias.
          const tree = sarcFile(bytes, night.ai);
          const bsa = sarcFile(bytes, night.select.target);
          const logic = new Uint8Array(await asked(`romfs.load ${night.to}`, () => romfs.load(night.to)));
          if (!tree || fnvPart(FNV_START, tree, 0, tree.length) !== night.utilityHash ||
              !bsa || !checkNightPaths(new Byml(bsa.slice().buffer), night.select) ||
              fnvPart(FNV_START, logic, 0, logic.length) !== night.logicHash)
            throw new Error("Night Skulltula behavior not restored");
          for (const map of night.maps) {
            // (a step of its own: cuts at two maps are not one step cut twice)
            if (!await once(`the night map ${map.target}`, async () => {
              await startFault(`night:${map.target.split("/").pop()}`);
              const file = new Byml(await loadRetried(map.target));
              return checkNightMap(file, map, BASE_TYPED, await file.placementsSliced(breathe));
            }))
              throw new Error("Night Skulltula logic not selected in " + map.target);
            await breathe();
          }
          log.info("check fixes: night Skulltula AI and original logic verified on all 18 maps");
          return true;
        }
        const b = new Uint8Array(bytes);
        let h = FNV_START;
        // (16 KiB is some 1 ms on a fast PC)
        for (let at = 0; at < b.length; at += 1 << 14) {
          h = fnvPart(h, b, at, Math.min(b.length, at + (1 << 14)));
          await breathe();
        }
        const reason = await verifyFixAsset(path, [len, hash], [b.length, h], flowed, grown, scenes,
          async () => (await flowOverFrames(bytes, breathe)).byName,
          applied?.pouchBase === undefined ? undefined :
            () => verifyCopies(() => pouchRows(bytes), applied.cp, applied.pouchBase!, applied.pouchStamp,
              additions(applied, has("content.item.lateName"), has(MODEL_FEATURE)), !!storedSettings.rando_magic, nextFrame), !!storedSettings.rando_magic, !!applied?.tf);
        // (the bridge's file, bug 1240: told, and no reason to hold the seed back unless its words could not come)
        const anyway = reason === null && path === HANDOVER && giftToldAnyway(path, (await flowOverFrames(bytes, breathe)).byName, MOD_ID);
        if (anyway) log.warn(`forest: ${path} is not as made (${b.length} bytes, made with ${len}): the bridge's gift may be told without its picture`);
        else if (reason === null) warnings.add(`${path} served with ${b.length} bytes (hash ${h.toString(16)}), made with ${len} (${hash.toString(16)})`);
        else if (reason) log.info(`check fixes: ${path} served with ${b.length} bytes, made with ${len}: ${reason}`);
        return reason !== null || anyway;
      } catch (e) {
        warnings.add(`${path}: ${wrong(e)}`);
        return false;
      }
    })) same_++;
  }
  // the story flows written from typed ops (no asset patch, so no length and hash): each op's new event served
  const flows = (typed as { target: string; flow?: { op: string; id?: string }[] }[]).filter((x) => x.flow);
  const flowLoads = new Ahead(flows.length, (k) => loadRetried(flows[k].target), AHEAD, (k) => unpacked(flows[k].target));
  for (const [k, t] of flows.entries()) {
    files++;
    if (await once(`the flow ${k}, ${t.target}`, async () => {
      let whole = false;
      try {
        const names = new Set((await flowOverFrames(await flowLoads.get(k), breathe)).byName.keys());
        const missing = typedFlowMissing(t, names, MOD_ID);
        if (missing.length) warnings.add(`${t.target}: ${missing.length} of its ${t.flow!.length} typed flow ops not served (${missing.slice(0, 3).join(", ")})`);
        else { whole = true; log.info(`check fixes: ${t.target} served with its ${t.flow!.length} typed flow ops`); }
      } catch (e) {
        warnings.add(`${t.target}: ${wrong(e)}`);
      }
      await breathe();
      return whole;
    })) same_++;
  }
  // the Water Temple gate's ring: its hit zone's two numbers, a key patch of a file inside its pack (no length and
  // hash either): read from the pack as the game is served it
  const ring = ringFix(FIXES_MADE, typed);
  if (ring) {
    files++;
    if (await once("the Water Temple gate's ring", async () => {
      let whole = false;
      try {
        const shape = sarcFile(await loadRetried(ring.pack), ring.patch.target);
        if (shape && keyOpsServed(new Byml(shape.slice().buffer), ring.patch)) {
          whole = true;
          log.info(`check fixes: ${ring.pack} served with the ring's deeper hit zone (${ring.patch.ops.length} values)`);
        } else warnings.add(`${ring.pack}: ${shape ? "the ring's hit zone is not as the fix says" : `no ${ring.patch.target} in it`}`);
      } catch (e) {
        warnings.add(`${ring.pack}: ${wrong(e)}`);
      }
      await breathe();
      return whole;
    })) same_++;
  }
  // the catch over Lake Hylia's dead tree's vines: the mod's own actor's physics as Longshot made its pack, read
  // back for the log alone (its placements are among the map placements above, and those are held to). No game
  // starts by the vines: a read that fails or comes late is a warning, never the seed held.
  const vine = vineCatch(FIXES_MADE, typed, MOD_ID);
  if (vine) await once("the vine catch", async () => {
    try {
      const physics = await within(timers, time.now(), read.component(`:${vine.def.id}`, "Physics"), 10000, `read.component ${vine.def.id}`);
      if (catchServed(physics)) log.info(`check fixes: the vine catch ${vine.name} served solid for Link, of Grass/Vine the Hookshot sticks to`);
      else log.warn(`check fixes: the vine catch ${vine.name}: its physics is not as the fix says (${physics === null ? "no such actor or component" : "its body or its box differs"}): the Hookshot may not catch Lake Hylia's dead tree's vines`);
    } catch (e) {
      log.warn(`check fixes: the vine catch ${vine.name} was not read back (${e instanceof Error ? e.message : String(e)})`);
    }
    await breathe();
  });
  warnings.flush();
  await once("the patched files' count", () => log.info(`check fixes: ${same_} of ${files} patched files served as made`));
  // Dampe's race: the served flow has this mod's checks before each question the plan routes, each link as made
  let raceOk = true;
  const rc = applied?.rc;
  if (rc) raceOk = await once("Dampe's race", async () => {
    let held_ = 0;
    if (rc.q.length) {
      try {
        const r = await raceOverFrames(rc);
        held_ = r.held;
        for (const w of r.wrong) log.warn(`check race: ${w}`);
      } catch (e) { log.warn(`check race: ${wrong(e)}`); }
    }
    log.info(`check race: the prize is ${rc.f}; ${held_} of ${rc.q.length} questions of the flow ask for it, each link as made; the tomb reads RaceWon (patched files above)`);
    return held_ === rc.q.length;
  });
  // A missing or broken bottle check can make a shuffled reward impossible to buy.
  let shopOk = true;
  if (applied?.sh) shopOk = await once("the heart gauge", async () => {
    let whole = false;   // (a shelf may sell a filled bottle in any seed, placement 81)
    try {
      // (read over frames: the game's DisplayShop read in one go took 50 ms of a frame, a fault that stopped the check:
      //  w2qol1, w2ckt1)
      const g = await gaugeFlowHeld(await loadRetried(GAUGE_FLOW), MOD_ID, breathe, true);
      whole = g.ok;
      for (const w of g.wrong) log.warn(`check gauge: ${w}`);
      log.info(`check gauge: ${GAUGE_FLOW} ${g.ok ? "tells the heart gauge after a purchase, as made" : `not as made (${g.wrong.length} wrong)`}`);
    } catch (e) { log.warn(`check gauge: ${wrong(e)}`); }
    await breathe();
    return whole;
  });
  const ok = good === all && rowsGood === rowsAll && same_ === files && raceOk && shopOk;
  return { ok, why: ok ? "the fixes as made" : `map fixes ${good} of ${all}, patched files ${same_} of ${files}${raceOk ? "" : ", Dampe's race not as made"}${shopOk ? "" : ", shop flow not as made"}` };
}

/** Verify the served lesson rewards and their completion checks after restart. */
async function songsHeld(plan: Plan, once: Once): Promise<string> {
  if (!plan.songs) return "";
  const checks = songChecks(plan.songs, plan.cp);
  if (checks.error) return checks.error;
  let checked = 0;
  // (a step gives how many it checked, or what is wrong)
  if (needsLessonChecks(plan)) {
    if (!plan.lessonMarks) return "Missing lesson completion checks";
    for (const [k, rc] of plan.lessonMarks.routes.entries()) {
      const got = await once(`the lesson checks ${k} in ${rc.flow}`, async () => {
        await breathe();
        try {
          const r = await raceOverFrames(rc);
          if (r.held !== rc.q.length || r.wrong.length) return rc.flow + ": lesson checks did not hold " + r.wrong.join(", ");
          return r.held;
        } catch (e) { wrong(e); return rc.flow + ": cannot verify lesson checks " + String(e); }
      });
      if (typeof got === "string") return got;
      checked += got;
    }
  }
  const loads = new Ahead(checks.patches.length, (k) => {
    const p = checks.patches[k];
    return "flow" in p ? loadRetried(p.target) : asked(`romfs.load ${p.target}`, () => romfs.load(p.target));
  }, AHEAD, (k) => unpacked(checks.patches[k].target));
  for (const [k, p] of checks.patches.entries()) {
    const got = await once(`the songs' patch ${k} in ${p.target}`, async () => {
      let checked = 0;
      try {
        const bytes = await loads.get(k);
        await breathe();
        if ("flow" in p) {
          const f = await flowOverFrames(bytes, breathe);
          for (const op of p.flow) for (const [key, value] of Object.entries(op.set)) {
            const got = f.byName.get(op.event)?.params?.[key];
            if (!checks.matches(value, got)) {
              return `${p.target} ${op.event} ${key}: expected ${value}, got ${String(got)}`;
            }
            checked++;
          }
        } else {
          const b = new Byml(bytes);
          for (const op of p.ops) {
            const node = b.at(b.root, op.path);
            if (!node || b.value(node) !== op.value) return `${p.target} does not check ${op.value}`;
            checked++;
          }
        }
      } catch (e) { wrong(e); return `${p.target}: ${String(e)}`; }
      return checked;
    });
    if (typeof got === "string") return got;
    checked += got;
  }
  log.info(`check songs: ${checked} changes verified`);
  return "";
}

/** The check stopped without its end (startcheck.ts): a read refused or not answered, a step cut by a fault, each time it
 *  was asked. The seed may be whole, and is not played: held, with the words that ask for another start. */
function checkStopped(why: string): void {
  inForce = false;
  log.error(`seed ${applied!.seed} not in force: its check stopped: ${why}`);
  holdPlay(CHECK_STOPPED, null);
}

/** The stored seed read back from the game, whole: then it is in force, else play is held with the reason. Each part a
 *  step (`once`: startcheck.ts), so that a check that stopped goes on where it was. */
async function check(plan: Plan, once: Once): Promise<void> {
  crawlAt = /^crawl (\S+)$/.exec(makeFault())?.[1] ?? "";
  const byFile = new Map<string, Map<string, string>>();
  const kinds = new Map<string, string>();   // file|id -> the actor it became (Chest size matches contents)
  for (const c of chestsOf(plan)) {
    const m = byFile.get(c.file) ?? new Map<string, string>();
    m.set(c.id, chestDrop(true, c.item));
    byFile.set(c.file, m);
    if (c.kind) kinds.set(`${c.file}|${c.id}`, c.kind);
  }
  const copies = new Set(plan.cp.map((c) => c.item));
  const keyChests = has(MODEL_FEATURE) ? chestModels(plan.dk) : new Map<string, ChestModel>();
  let ok = 0, all = 0, sized = 0;
  // (each map is read once, a file or more of the game each time: what the fixes, the doors and the pieces want of it is
  //  kept for them, placedIn. A map only its chests are wanted of is asked for its placements with a drop alone)
  const wanted = new Set<string>(), whole = new Set<string>(), filesIn = new Map<string, Set<string>>();
  const want_ = (file: string, id: string): void => {
    const map = mapOfFile(file);
    wanted.add(`${file}|${id}`);
    whole.add(map);
    filesIn.set(map, (filesIn.get(map) ?? new Set()).add(file));
  };
  if (!pastLimit) {
    const dr = plan.dr ? expandDoors(plan.dr) : null;
    for (const t of (FIXES_TYPED ?? []) as { target: string; placements?: { hash: string }[] }[]) for (const op of t.placements ?? []) want_(t.target, fixId(op.hash));
    for (const [file, id] of dr ? [...dr.p, ...dr.r] : []) want_(file, id);
    for (const n of dropsByName(plan).named) want_(n.file, n.id);
  }
  const maps = [...new Set([...[...byFile.keys()].map(mapOfFile), ...whole])];
  const reads = new Ahead(maps.length, (k) => asked(`read.placements ${maps[k]}`, async () => {
    await startFault("chests");
    return read.placements(maps[k], whole.has(maps[k]) ? {} : { param: DROP_KEY });
  }), AHEAD, (k) => (whole.has(maps[k]) ? unpacked(...filesIn.get(maps[k])!) : 0));
  for (const [k, map] of maps.entries()) {
    const found = await once(`the placements of ${map}`, async () => {
      let ok = 0, all = 0, sized = 0;
      const places = await reads.get(k);
      await breathe();
      const kept: Placed = { files: new Set(), at: new Map() };
      let gone = 0;
      for (const p of places ?? []) {
        if (++gone % PLACED_STEP === 0) await breathe();
        kept.files.add(p.file);
        if (wanted.has(`${p.file}|${p.id}`)) kept.at.set(`${p.file}|${p.id}`, { actor: p.actor, position: p.position, params: (p.params ?? {}) as Record<string, unknown> });
        const want = byFile.get(p.file)?.get(p.id);
        if (want === undefined) continue;
        all++;
        const d = p.params && typeof p.params === "object" ? (p.params as Record<string, unknown>)[DROP_KEY] : null;
        const kind = kinds.get(`${p.file}|${p.id}`);
        const own = keyChests.get(p.id);
        const first = own ? d === modelGameName(own.model) : d === want || (copies.has(want) && typeof d === "string" && d.endsWith(COPIES[want].id)) ||
          (want === TRIFORCE_ITEM && !!plan.tf && typeof d === "string" && d.endsWith("_" + PIECE_ID));
        // (what it gives when Link owns the thing it asks for: the same, bug 785. A chest that keeps its own item, as a map's or
        //  compass's outside the shuffle does, is in the plan only for its size: its item is the game's, its actor `kind`)
        const second = (p.params as Record<string, unknown> | null | undefined)?.[STANDIN_KEY] ?? d;
        const held = first && second === d;
        if (kind !== undefined && p.actor === kind) sized++;
        if (held && (kind === undefined || p.actor === kind)) ok++;
        else if (!held) log.warn(`mismatch: ${p.id} in ${p.file} holds ${String(d)}${first ? `, and ${String(second)} for who owns what it asks for` : ""}, the seed says ${want}`);
        else log.warn(`mismatch: ${p.id} in ${p.file} is ${String(p.actor)}, the seed says ${kind} (chest size)`);
      }
      placedIn.set(map, kept);
      return { ok, all, sized };
    });
    ok += found.ok;
    all += found.all;
    sized += found.sized;
  }
  await once("the texts, the shops and the options", () => {
    // (stage G: Talon's words read back, a log line: words only, the seed is played either way)
    void checkTalon(plan).catch((e) => log.warn(`check talon: ${e instanceof Error ? e.message : String(e)}`));
    // (stage C: the hints' texts and the stones' flow read back, beside the checks below)
    void checkTexts(plan, nextFrame, loadRetried).catch((e) => log.warn(`check texts: ${e instanceof Error ? e.message : String(e)}`));
    // (stage D: the shops' shelves, goods lists and map files read back)
    if (plan.sh) void checkShops(shownShelves(plan, has(MODEL_FEATURE))!, nextFrame, loadRetried).catch((e) => log.warn(`check shops: ${e instanceof Error ? e.message : String(e)}`));
    if (plan.options) log.info(`check options: stored options for seed ${plan.seed} ${plan.st}`);
    log.info(`check: seed ${plan.seed} (${plan.mk}) kept, not made again; chests in the game: ${ok} of ${plan.c.length} as the seed says (${all} found)` +
      (kinds.size ? `; sizes ${sized} of ${kinds.size} as the seed says` : ""));
  });
  if (pastLimit) {
    // (known since the start: not left until every file is read back below, nor to the tests' trust)
    log.error(`seed ${plan.seed} not in force: it needs ${pastLimit} declarations, more than Longshot's ${DECLARATIONS_MOST} (${version.longshot}); it stays stored for a Longshot that takes them`);
    const newer = seedNeedsLongshot(pastLimit, version.longshot);
    if (newer) holdPlay(newer, TOO_OLD_WHAT);
    else holdPlay(`The seed is not in the game as it was made (chests ${ok} of ${plan.c.length}).`);
    return;
  }
  // step 6's map fixes read back (fixesHeld): each placement removed gone, each added there as the fix says, each value
  // set as it says; and each asset patch's file served as it was made
  const changedFlows = new Set(plan.dr ? expandDoors(plan.dr).o.map(([target]) => target) : []);
  for (const target of [...songFlows(plan), ...raceFlows(plan)]) changedFlows.add(target);
  const fixes0 = await fixesHeld(once, changedFlows,
    [...(plan.sh ? [{ tables: plan.sh.t, why: "the shops' rows (read back by check shops)" }] : []), ...dropsGrown(plan)]);
  const doorsOk = await doorsHeld(plan.dr, once);
  const songError = await songsHeld(plan, once);
  const fixes = { ok: fixes0.ok && doorsOk.ok && !songError, why: [fixes0.ok ? "" : fixes0.why, doorsOk.why, songError].filter(Boolean).join(", ") };
  const flagsOk = await once("the starting flags", async () => {
    await startFault("flags");
    if (!plan.fl) return true;
    try {
      // (romfs reads through the mods' layers: the served list, with this mod's patch)
      const bytes = await loadRetried(plan.fl.t);
      const bools = { ...startBools(storedSettings), ...Object.fromEntries((plan.sh?.S ?? []).map((s) => [shelfFlag(s), true])) };
      const { ints } = await startNumbers(bytes, storedSettings, planPrices(plan.songs));
      await nextFrame();
      const b = findFlags(bytes, "Bool", Object.keys(bools)).filter((f) => (f.now !== 0) === bools[f.name]).length;
      await nextFrame();
      // (a price's number only where the plan sets it: a seed made before bug 858's cure sets none)
      const set = new Set(plan.fl.n.map(([i]) => i));
      const numbers = findFlags(bytes, "Int", Object.keys(ints)).filter((f) => !f.name.startsWith(PRICE_NUMBER) || set.has(f.index));
      const n = numbers.filter((f) => (f.now | 0) === ints[f.name]).length;
      await nextFrame();
      // (values at the plan's own positions: a list whose order moved since would show here)
      const hereB = valuesAt(bytes, "Bool", plan.fl.b.map(([i]) => i)), hereN = valuesAt(bytes, "Int", plan.fl.n.map(([i]) => i));
      const posB = plan.fl.b.filter(([, v], k) => hereB[k] === v).length;
      const posN = plan.fl.n.filter(([, v], k) => hereN[k] === v).length;
      await nextFrame();
      const fx = formulasHeld(bytes, plan.fl.f ?? [], plan.fl.e ?? []);
      log.info(`check flags: a new game starts with ${b} of ${Object.keys(bools).length} truth values and ${n} of ${numbers.length} numbers as the seed says ` +
        `(${posB} of ${plan.fl.b.length} and ${posN} of ${plan.fl.n.length} at the plan's positions); ${fx.ok} of ${fx.all} formulas and enums as the seed says`);
      if (plan.sh) {
        await nextFrame();
        const held = new Set(resetsAt(bytes, allCounts()).filter((c) => c.reset === RESET_NEW_GAME).map((c) => c.index));
        log.info(`check flags: the shops' sold counts: New Game sets back ${held.size}, the plan names ${plan.fl.r?.length ?? 0}, ${(plan.fl.r ?? []).filter((i) => held.has(i)).length} of them at its positions`);
      }
      return posB === plan.fl.b.length && posN === plan.fl.n.length && fx.ok === fx.all;
    } catch (e) {
      log.warn(`check flags: ${wrong(e)}`);
      return false;
    }
  });
// @driver-begin play-log
  if (settings.get("play") === true) {
    // (tests only: the play test's realm cannot read settings; it reads the part of the plan it drives from here)
    // (a line each: a log line is cut short past its length)
    for (const c of chestsOf(plan)) if (c.file.includes("/KokiriForest_Child_")) log.info(`play chest: ${JSON.stringify([c.file, c.id, c.item, c.own])}`);
    for (const g of giftsOf(plan)) log.info(`play gift: ${JSON.stringify(g)}`);
    log.info(`play plan: ${JSON.stringify({ si: plan.si ?? [] })}`);
  }
// @driver-end play-log
  const drops = await dropsHeld(plan, once);
  // (a frame of its own: the seed's modules all start in it, and what is cut there is not done again)
  //  (two waits: a read's answer comes before the frame's own work, where the first ends)
  await once("the last read's frame", async () => { await nextFrame(); await nextFrame(); });
  placedIn.clear();
  startCheck.end();
  if (ok === plan.c.length && flagsOk && fixes.ok && drops.ok) {
    inForce = true; startUpgrades(plan); startHolders(String(plan.seed)); startDoor(String(plan.seed));
    startBossDoors(plan.dr); startWarp(plan.dr);
// @driver-begin buy-mode
    if (buying()) shopsInForce(undefined);
    else
// @driver-end buy-mode
    shopsInForce(plan.sh, String(plan.seed));
// @driver-begin play-start
    void playDrive(plan); void fixDrive(plan); void doorDrive(plan);
// @driver-end play-start
    startSwaps(plan); startPedestalOf(plan); startHunt(plan.tf); startHearts(heartSpots, spotDone);
// @driver-begin extra-start
    void dropsDrive(plan);
    if (buying()) void buyDrive(plan.sh);
    if (settings.get("cwDrive") === true) void cwDrive();
// @driver-end extra-start
  }
// @driver-begin trust-bypass
  else if (settings.get("trust") === true) {
    // (tests only: a fake game that applies no content shows none of it; the real game's run checks it)
    log.warn(`seed ${plan.seed}: ${ok} of ${plan.c.length} chests, flags ${flagsOk ? "as it says" : "not as it says"}; played anyway (trust, tests only)`);
    inForce = true;
    startUpgrades(plan);
    startHolders(String(plan.seed));
    startDoor(String(plan.seed));
    shopsInForce(plan.sh, String(plan.seed));
    startSwaps(plan);
    startPedestalOf(plan);
    startHunt(plan.tf);
    startHearts(heartSpots, spotDone);
    void playDrive(plan);
    void dropsDrive(plan);
  }
// @driver-end trust-bypass
  else {
    // (the content stage adds none of a mod's content when one placement is missing: the seed is not in the game)
    log.error(`seed ${plan.seed} not in force: ${ok} of ${plan.c.length} chests as it says, flags ${flagsOk ? "as it says" : "not as it says"}, ${fixes.why}${drops.ok ? "" : `, ${drops.why}`}`);
    holdPlay(`The seed is not in the game as it was made (chests ${ok} of ${plan.c.length}${flagsOk ? "" : ", flags differ"}${fixes.ok ? "" : `, ${fixes.why}`}${drops.told ? `, ${drops.told}` : ""}).`);
  }
}

/** Talon's words as the plan says, in each archive it changed (talon.ts). */
async function checkTalon(plan: Plan): Promise<void> {
  for (const [language, label, want] of scrubTextWants(plan)) {
    const got = await read.text(SCRUB_TEXT, label, { language, tags: true });
    if (got !== want) log.warn(`check scrubs: ${language} ${label} offer mismatch`);
  }
  for (const [language, label, want] of fairyWordWants(plan)) {
    const got = await read.text(FAIRY_PRICE_TEXT, label, { language, tags: true });
    if (got !== want) log.warn(`check fairy prices: ${language} ${label} words mismatch`);
  }
  const lines = lineWants(plan);
  if (lines.length) {
    let same = 0;
    for (const [language, file, label, want] of lines) {
      if (await read.text(file, label, { language, tags: true }) === want) same++;
      else log.warn(`check words: ${language} ${label} mismatch`);
    }
    log.info(`check words: ${same} of ${lines.length} lines as the seed says`);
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
  startAmmo(() => ammoWanted(live), seed);
  if (storedSettings.rando_magic) startMagic(applied?.si);
  const watch = doorWatches(storedSettings);
  if (watch.pull) startSwordPull(Number(storedSettings.rando_open_door) === 0, () => goingFolder() !== null);
  if (watch.door) startTimeDoor();
  // (Starting age, adultstart.ts: a new game of an adult start's seed turns Link an adult in the Temple of Time, once)
  const adultStart = startsAdult(Number(seed), storedSettings);
  // (a child start's Link made an adult without the pedestal, wayback.ts, bug 922)
  startWayBack(storedSettings, adultStart, everPulled);
  if (adultStart) {
    startAdultStart({ seed, sword: !storedSettings.rando_master_sword, keepDoor: Number(storedSettings.rando_open_door) === 2 });
  }
  // (Rauru's Light Medallion, rauru.ts: with these doors no scene of the game's gives it, so the first real trip does)
  if (rauruWanted(storedSettings)) startRauru(seed, adultStartBusy);
  // (what each age wears, put on at its arrival, worngear.ts, bugs 669 and 670: with any door)
  startWornGear();
  // (Ganon's bridge by medallions, bridge.ts, stage D: with the seed in force, as the door's; Open is a new game's flag)
  startBridge(storedSettings);
  // (the way to the Deku Tree when Mido has left his post, midoway.ts, bug 627: with the seed in force; never with
  //  Open Deku Tree, and Mido at his post is left to it)
  startMidoWay(storedSettings);
  // (the forest's exit when its Kokiri can no longer step aside, forestexit.ts, bug 635: with the seed in force; never
  //  with Open Forest, and until Zelda is met it is left to him)
  startForestExit(storedSettings);
  // (the carpenter's scene before Gerudo's Fortress never puts the Spirit quest back, carpenter.ts, bug 682: every seed)
  startCarpenterScene();
  // (Malon's lesson once the Epona quest left its step without it, malon.ts, bugs 886 and 908: every seed)
  startMalonLesson();
  // (the Boomerang chest's room in Jabu-Jabu once Princess Ruto is gone, jabudoor.ts, bug 767: every seed)
  startJabuDoor();
  // (Jabu-Jabu's two flags around an arrival at the fountain, in the log alone, mouthlog.ts, bug 291)
  startMouthLog();
  // (Link crawls faster, crawl.ts: with the seed in force, as the door's; a fix of play, never in a seed's logic)
  startCrawl(() => crawlWanted(live));
  // (the one usable item on the wheel's button, wheel.ts, bug 57: with the seed in force, as the door's; Willow Woods's
  //  wheel patch was on with the randomizer)
  startWheel();
}

/** Shuffle the Master Sword (src/pedestal.ts): a seed whose pedestal is a check gives its item at the first trip through
 *  time. Once a session (startPedestal's own). */
let heartSpots: string[] = [];
/** Pot shuffle's rules and their listeners (src/potplay.ts), once a session: with the mod's start, as a pot takes its
 *  reward while its map is loaded, and a save may be loaded while the start's check still runs. */
let potPay: PotPay | null | undefined;
function startPotsOf(plan: Plan): PotPay | null {
  if (potPay === undefined) potPay = startPots(plan, String(plan.seed));
  return potPay;
}
/** Whether the save has the check `id` done (the tracker's own reading). */
function spotDone(id: string): boolean {
  const c = tracked.all().find((x) => x.id === id);
  return !!c && isDone(c);
}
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
  onLevels(() => { if (giftMap && applied && mayWrite()) void giftsFor_(giftMap, applied); });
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
  const rows = voicedIn(version.gameBuild);
  for (const p of [...videoPatches(bits, rows), ...voicedAlone(rows)]) {
    try {
      const f = await flowOverFrames(await loadRetried(p.target));
      const missing = videoMissing(f.byName, p.flow, MOD_ID), [past, all] = voicedThere(f.byName, p.flow, MOD_ID);
      if (missing !== null) throw new Error("missing redirect " + missing);
      const movies = p.flow.filter(op => op.id.startsWith("Video")).length;
      if (movies) log.info(`videos: verified ${movies} in ${p.target}`);
      if (all) (past === all ? log.info : log.warn)(`voiced scenes: ${past} of ${all} skipped in ${p.target}`);
    } catch (e) { log.warn(`videos: cannot verify ${p.target}: ${e}`); }
  }
}

/** The scrubs' shields (scrubshield.ts): whether the served get scene has the patch's steps, said in the log alone. */
async function checkShields(): Promise<void> {
  try {
    const missing = shieldMissing(await flowOverFrames(await loadRetried(SHIELD_FLOW)), MOD_ID);
    if (missing.length) throw new Error("missing " + missing.join(", "));
    log.info(`scrub shields: verified in ${SHIELD_FLOW}`);
  } catch (e) { log.warn(`scrub shields: cannot verify ${SHIELD_FLOW}: ${e}`); }
}

async function checkForestScenes(fade: boolean | undefined, view: boolean | undefined): Promise<void> {
  try {
    for (const p of forestPatches(fade, view)) {
      const f = await flowOverFrames(await loadRetried(p.target));
      const missing = forestMissing(f, p.flow, MOD_ID);
      if (missing !== null) { log.warn(`forest: missing redirect ${missing}`); return; }
    }
  } catch (e) { log.warn(`forest: cannot read the scene checks: ${e}`); return; }
  log.info("forest: goodbye and owl skips verified");
}

function startForestScenes(): void {
  // Even if the file readback fails, a skipped goodbye must not send Link
  // out of the forest again. Only the game's own completion flags count.
  let frames = 0;
  seedUpdate.on(() => {
    if (++frames % 30) return;
    const s = state();
    if (s.mode !== "play" || s.loading) return;
    if (flags.has(GOODBYE) && flags.get(GOODBYE) === 0 && flags.has(GIFT) && flags.get(GIFT) === 1)
      flags.set(GOODBYE, 1);
    if (flags.has(OWL) && flags.get(OWL) === 0 && flags.has("Step_Goto_HyruleCastle") && pastOwl(flags.enumValue("Step_Goto_HyruleCastle")))
      flags.set(OWL, 1);
  });
}

/** The checks that only the log hears of, in play: each works SLICE_MS of its frames (flowOverFrames), so a frame has one
 *  of them alone (four side by side were 32 ms of Longshot's 50, bug 797). */
async function oneByOne(checks: readonly (() => Promise<void>)[]): Promise<void> {
  for (const check of checks) {
    try { await check(); } catch (e) { log.warn(`scene checks: ${e}`); }
    await nextFrame();
  }
}

/** Stage B's swaps (src/swaps.ts): the lying pieces, the containers, the sun's shot and Ruto's Letter of the plan give
 *  its item in their own's place. */
function startSwaps(plan: Plan): void {
  const skips = !!storedSettings.rando_skip_cutscenes, { videos, practice } = plan, scenes = [checkShields];
  if (plan.forestSkip && skips) { startForestScenes(); scenes.push(() => checkForestScenes(plan.forestFade, plan.forestView)); }
  if (skips) scenes.push(() => checkVideos(videos ?? 0));
  if (practice && skips) scenes.push(() => checkPractice(practice));
  void oneByOne(scenes);
  if (plan.sh) {
    try { startShelfPoses(shownShelves(plan, has(MODEL_FEATURE))!.S); }
    catch (e) { log.warn(`Shelf poses unavailable: ${e}`); }
  }
  // (dungeon items Anywhere first: the key rings' sizes the swaps' grants read, the chests' rewards by place, keyplay.ts:
  //  there since the start, before the save's first map was loaded, so nothing is done here then;
  //  a gift's or a shelf's counted after it, TEMPORARY until Longshot's gift by name)
  startKeys(String(plan.seed), plan.dk);
  giftTicks.push((id, map) => keyCheckDone(id, undefined, false, map));
  giftAgain.push(id => keyCheckDone(id, undefined, true));
  const lessons = plan.lessonMarks;
  if (lessons) {
    const pending = new Map<string, number>();
    let warned = false;
    const sync = () => {
      if (!pending.size || !mayWrite()) return;   // (called at a load too, not only by the frame: asked here. seedplay.ts)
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
    }, lessons.ids.map(([, page]) => page), lessons.ids.filter(([key]) => lessonTold(key)).map(([, page]) => page));
    seedUpdate.on(sync);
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
  // (Pot shuffle: each pot's rule, and its pick-up's take paying the pot broken before it, potplay.ts)
  const pots = startPotsOf(plan);
  pots?.again();
  // (the checks whose Heart Container the mod gives, hearts.ts: a pick-up's, a look's, a swap's, a pot's, the pedestal's)
  heartSpots = [...new Set([
    ...d.skulls.filter((x) => x.item === CONTAINER).map((x) => sources[x.pick]),
    ...d.named.filter((n) => d.looks[n.look].item === CONTAINER).map((n) => n.id),
    ...list.filter((w) => w.swap.gives === CONTAINER && w.swap.own !== "giftPiece").map((w) => w.id),
    ...potsByName(plan).pots.filter((p) => p.item === CONTAINER).map((p) => p.id),
    ...(storedSettings.rando_master_sword && plan.pd === CONTAINER ? [giftHash(PEDESTAL_GIFT)] : []),
  ])];
  startPickSwaps(d.pickups.map(p => p.item), d.looks.map(l => l.item), lookPlaces(d.named, d.swaps),
    String(plan.seed), guardHeal, undefined, undefined, sources, undefined, pots);
}

/** Stage B read back with the seed in force (check()): each Skulltula placement of the plan drops its pick-up in the
 *  served file, at the position the plan says (its Hash kept for the drive); each piece shows its look. A Skulltula not as
 *  the plan says holds the seed out of force (the key would be on another actor, or none: the item lost), and so does a
 *  look not shown (bug 716: the game's own piece is there, and neither swaps.ts, which leaves a look's place out, nor
 *  pickswap.ts, which pays our own look alone, gives the seed's item). `why` is the log's; `told` the player's part of
 *  it: a look has no words of its own there, the hold's sentence says enough. */
async function dropsHeld(plan: Plan, once: Once): Promise<{ ok: boolean; why: string; told: string }> {
  const d = dropsByName(plan);
  if (!d.skulls.length && !d.named.length) return { ok: true, why: "", told: "" };
  // (the served Skulltula files, each placement's drop as the plan says: read back)
  const byFile = new Map<string, typeof d.skulls>();
  for (const s of d.skulls) byFile.set(s.file, [...(byFile.get(s.file) ?? []), s]);
  let ok = 0;
  const filesOf = [...byFile];
  const loads = new Ahead(filesOf.length, (k) => loadRetried(filesOf[k][0]), AHEAD, (k) => unpacked(filesOf[k][0]));
  for (const [k, [file, rows]] of filesOf.entries()) {
    ok += await once(`the drops in ${file}`, async () => {
      let ok = 0;
      try {
        const b = new Byml(await loads.get(k));
        await breathe();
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
      } catch (e) { log.warn(`drops check: ${file}: ${wrong(e)}`); }
      await breathe();
      return ok;
    });
  }
  log.info(`drops check: ${ok} of ${d.skulls.length} Skulltula placements drop the plan's pick-up in the served files`);
  let looksOk = 0;
  for (const n of d.named) {
    const a = placed(n.file, n.id)?.actor ?? "none";
    if (a.endsWith(`_${d.looks[n.look].id}`)) looksOk++;
    else if (n.id === LAKE_SPOT) { const why = "Lake Hylia's replacement pickup is missing"; return { ok: false, why, told: why }; }
    else log.warn(`drops check: ${n.id} in ${n.file} is ${a}, the plan's look ${d.looks[n.look].id} (${d.looks[n.look].item})`);
  }
  log.info(`drops check: ${looksOk} of ${d.named.length} pieces show the plan's look`);
  const told = ok === d.skulls.length ? "" : `Gold Skulltulas' drops ${ok} of ${d.skulls.length}`;
  const looks = looksOk === d.named.length ? "" : `pieces' looks ${looksOk} of ${d.named.length}`;
  return { ok: !told && !looks, why: [told, looks].filter(Boolean).join(", "), told };
}

// @driver-begin drops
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
// @driver-end drops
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
    for (const r of rules) giftHandles.push(addReward(giftReward(r, map)));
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

/** The starting items (start_items.txt), given to a save that does not hold them, once a session and New Game each (as the Python
 *  build's oot_start_items and willow-woods' giveStartItems: an item used up since is given again at the next start). */
const startAsked = new Set<string>();
/** What a New Game was asked for since it began (bug 1134: the session's before it are another save's); null: a save's
 *  play, for which the session's count, as they do again when a title was none (standstill.ts, `back`). */
let newGameAsked: Set<string> | null = null;
seedLoaded.on((e) => { newGameAsked = e.slot === null && !e.back ? new Set() : null; });
const wasAsked = (key: string): boolean => (newGameAsked ?? startAsked).has(key);
const nowAsked = (key: string): void => { startAsked.add(key); newGameAsked?.add(key); };
function giveStart(plan: Plan): void {
  const s = state();
  if (s.mode !== "play" || s.loading || !plan.si?.length) return;
  for (const [name, ammo, count] of plan.si) {
    const key = `start:${plan.seed}:${name}`;
    if (wasAsked(key)) continue;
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
      if (!give) { nowAsked(key); continue; }
      const step = `${key}:${give}`;
      if (wasAsked(step)) continue;   // (the next tier once this one is held)
      nowAsked(step);
      log.info(`starting item ${name}: ${give} (tier ${lvl + 1} of the family)`);
      void grant(give, { key: step }).then((r) => log.info(`starting item ${give}: ${JSON.stringify(r)}`), (e) => log.warn(`starting item ${give}: ${e}`));
      continue;
    }
    nowAsked(key);
    if (has > 0) continue;
    log.info(`starting item ${name}${ammo ? ` with ${count} ${ammo}` : ""}`);
    grant(name, { key }).then((r) => log.info(`starting item ${name}: ${JSON.stringify(r)}`), (e) => log.warn(`starting item ${name}: ${e}`));
    if (ammo && count > 0) void grant(ammo, { count: Math.min(count, 999), key: `${key}:ammo` });
  }
}

let stepAt = 0;
update.on(() => {
  watchTitleLoad();
  frameAt = Date.now();
  startCheck.frame();
  if (timers.length) {
    const now = time.now();
    for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= now) timers.splice(i, 1)[0].fire();
  }
  raceMirror();
  rewardsFree();
  askRefusedKeys();
  due = false;
  if (changed) { changed = false; choiceChanged(); }
  // (the make step's watch: a make() cut by a fault, or stuck, ends as a failure, told. Time with no frame is not quiet)
  const now = time.now();
  if (now - stepAt > 2000) makeBeat = Math.min(now, makeBeat + now - stepAt);
  stepAt = now;
  if (busy && time.now() - makeBeat > makeQuiet && makingFor) {
    const { seed, stamp, at } = makingFor;
    makeId++;
    busy = false;
    worldSaid = "";   // (make()'s own end does it only for a make still wanted)
    makeFailed(`the seed maker stopped: nothing moved for ${Math.round(makeQuiet / 1000)} s (a fault in the mod's script cut it; ` +
      `the log's "fault in" line says where)`, seed, stamp, at);
  }
  // (while the first seed is made, seconds: play held, so nothing is played that the seed will change)
  // (and while the stored seed is checked: until it is in force a gift or a pot may give the game's own item, bug 642)
  if ((busy || startCheck.running) && !held && state().mode === "play" && !state().loading) {
    holdMain();
    heldForCheck = !busy;
    log.info(busy ? "play held: the seed is being made" : "play held: the seed is being checked");
  }
  // (both only while the seed checked is still the one wanted: with another number chosen meanwhile, play stays held until
  //  that one is made and the restart asked for, or this one is wanted again)
  if (heldForCheck && startCheck.running && sameSeed() && playHold.holding && time.now() - checkingSaidAt >= CHECKING_EVERY) {
    if (checkingSaidAt < 0) log.info(`told the player: ${CHECKING}`);
    checkingSaidAt = time.now();
    notify(CHECKING, { key: HOLD_WHY_KEY, seconds: CHECKING_SECONDS });   // (a hold's reason takes its place)
  }
  if (heldForCheck && !startCheck.running && sameSeed() && !busy && !holdWhy && !needRestart && !(inForce && comfortDue())) {
    freeMain();
    stoppedSaid = false;
    if (checkingSaidAt >= 0) notify(CHECKING, { key: HOLD_WHY_KEY, seconds: 1 });   // (gone at once, not at its own time's end)
    log.info("play goes on: the seed is checked");
  }
  // (New Game chosen while the seed is made: the title's card is gone, and Link stood still with no word why)
  if (busy && held && playHold.holding && !holdWhy && !needRestart && state().mode !== "title") {
    if (time.now() - makingSaidAt >= CHECKING_EVERY) {
      if (makingSaidAt < 0) log.info(`told the player: ${MAKING}`);
      makingSaidAt = time.now();
      restartKey = HOLD_WHY_KEY;
      notify(MAKING, { key: HOLD_WHY_KEY, seconds: CHECKING_SECONDS });   // (a hold's reason takes its place)
    }
  } else if (makingSaidAt >= 0) {
    makingSaidAt = -1e9;
    if (needRestart && state().mode !== "title") lastNotice = -1e9;   // (the restart asked for below, in their place)
    else if (!holdWhy) notify(MAKING, { key: HOLD_WHY_KEY, seconds: 1 });   // (gone at once, not at its own time's end)
  }
  if (holdWhy && !needRestart && !held && state().mode === "play") {
    holdMain();
    log.warn(`play held: ${holdWhy}`);
  }
  // (a hold with its reason: said again when the pause is taken for it, and at its pace while it holds: sayHold)
  const holdingNow = held && playHold.holding && !!holdWhy && !needRestart && !TOO_OLD;
  if (holdingNow && (!holdingWas || time.now() - holdSaidAt >= HOLD_SAY_EVERY)) sayHold();
  holdingWas = holdingNow;
  if (settingsError && !sameSeed()) {
    if (!holdWhy && state().mode === "play") holdRefused();
    return;
  }
  if (needRestart) {
    const s = state();
    if ((s.mode === "play" || heldForCheck) && !stoppedSaid) {
      if (!held) holdMain();   // (held already while the seed was made, or the one before it checked)
      heldForCheck = false;
      stoppedSaid = true;
      log.info("play stopped: restart needed");
    }
    const now = time.now();
    if (now - lastNotice > 9000 && s.mode !== "title") {   // (the title's card says it there, titleWords)
      notify(restartText(), { key: restartKey, seconds: 10 });
      lastNotice = now;
    }
    return;
  }
  // (the seed in force is not whole: made again, it is after a restart)
  if (comfort && sameSeed() && !inForce && !startCheck.running) comfortOver("it is not in the game as it was made");
  if (sameSeed()) {
    if (!inForce) return;   // (until check() says so, or never: told)
    if (comfortDue() && !busy && time.now() - changedAt >= QUIET_MS) {
      const at = makePlace();
      if (at) { comfortTried = true; void makeWanted(at); return; }
    }
    if (held && !holdWhy && !busy && !startCheck.running) {   // (held for a seed that is no longer wanted: the seed in force is played on)
      freeMain();
      stoppedSaid = false;
      log.info("play goes on: the seed in force is wanted again");
    }
    if (!mayWrite()) return;   // (nothing of this seed is given into another seed's save, or under a hold: seedplay.ts)
    watchPlayed();
    giveStart(applied!);
    const map = state().map ?? "";
    if (map !== giftMap) {
      giftMap = map;
      void giftsFor_(map, applied!);
    }
    return;
  }
  if (busy) return;
  // (a plan of this number another version of the mod made: told at the start; made when the player changed a setting)
  if (appliedSeed === wantedSeed() && !applied && !unreadReplace) return;
  const at = makePlace();
  if (!at) return;
  const failedWhy = failed.get(failKey(wantedSeed(), choiceStamp, at));
  if (failedWhy !== undefined) {
    if (at.title) titleWhy = failedWhy;
    else if (!holdWhy) { holdPlay(`No seed was made: ${failedWhy}`, failedHoldWhat(failedWhy, replacing())); holdChoice = true; }
    return;
  }
  // (a change this frame, before settings.changed tells of it)
  if (!stillWanted(choiceSeed, choiceStamp)) { changed = due = true; return; }
  // (on the title, and for a seed made again, not while the player is still changing the settings)
  due = (at.title || waiting !== null) && time.now() - changedAt < QUIET_MS;
  if (!due) void makeWanted(at);
});

const restartWords = (): string[] => [...restartLines(), ...replacedLines(), ...(rowWas !== null && !rowPasted ? [OLD_ID] : [])];
/** The words over the darkened picture while play stands still for a restart or a hold with its reason (holdpanel.tsx). Not
 *  while the seed is made or checked: play goes on by itself then. */
function holdWords(): string[] {
  if (!held || !playHold.holding) return [];
  if (needRestart) return [PAUSED, ...restartWords()];
  return holdWhy ? [PAUSED, holdWhy, ...(holdHow === null ? [] : [HELD + holdHow])] : [];
}
/** The title screen's words: the seed ready, refused settings, the seed being made, why none was, or the seed in force's
 *  changed settings. Nothing in play (its notices say it) and nothing when nothing is to be said. */
function titleWords(): string[] {
  if (state().mode !== "title" || (held && playHold.holding)) return [];   // (a game held for 90 s reads "title": holdWords)
  if (TOO_OLD) return [TOO_OLD];
  if (needRestart) return restartWords();
  // (a hold that is not of the choice now, which the lines below say: the files changed, a seed of another version, the
  //  seed not in the game as made, another randomizer. Its reason and what to do, as its notices have them: found at the
  //  start, they were gone before the player could read them, and nothing was said here)
  const hold = holdWhy && !holdChoice ? [holdWhy, ...(holdHow === null ? [] : [HELD + holdHow])] : [];
  // (refused settings: the reason, and that the seed is kept, unless it is not played: the game's files changed)
  if (sameSeed()) return settingsError ? [filesChanged ? settingsError : REFUSED_KEPT(settingsError)] : [...hold, ...(startCheck.running ? [CHECKING] : comfort && busy ? [MAKING] : []),
    ...(comfort && waiting?.stored ? [COUNTS_NEXT] : []), ...(staleSaid ? [staleSaid] : [])];
  if (settingsError) return [settingsError];
  if (busy || due) return worldSaid ? [MAKING, worldSaid] : [MAKING];
  return titleWhy ? [`No seed was made: ${titleWhy}`, FAILED_THEN, ...(replacing() ? [PUT_BACK] : [])] : hold;
}
update.on(() => { titlePanel(titleWords()); holdPanel(holdWords()); });
update.on(() => {
  if (!potsWanted || potsSeen || busy || startCheck.running || (!applied && !waiting?.stored)) return;
  potsSeen = true;
  void potsAtStart().catch((e) => log.warn(`${POTS_LATER}${wrong(e)}`));
});
let pairsSeen = false;
update.on(() => {
  if (!BLUE_POTS || pairsSeen || busy || startCheck.running || !applied?.pt || filesChanged) return;
  pairsSeen = true;
  void pairsAtStart(applied).catch((e) => log.warn(`${PAIRS_WORD}not in this session: ${wrong(e)}`));
});
startTitlePicture();

// @driver-begin drives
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
 *  asked then. */
function buying(): boolean { return settings.get("buyDrive") === true; }

/** Tests only (setting `doorDrive`): stage F in play (src/doordrive.ts). */
async function doorDrive(plan: Plan): Promise<void> {
  const want = String(settings.get("doorDrive") ?? "");
  if (want === "jabu" || want === "jabu-control") await jabuDrive(plan.dr, want === "jabu");   // (bug 298: Jabu-Jabu's mouth, src/jabudrive.ts)
  else if (want) await driveDoors(plan.dr, want);
}
// @driver-end drives

/** A line on screen for the player (and the log), at most once a session each. */
const told = new Set<string>();
function tell(text: string): void {
  if (told.has(text)) return;
  told.add(text);
  log.warn(`told the player: ${text}`);
  notify(text, { key: `way2-${told.size}`, seconds: 20 });
}

/** This Longshot is one known to be too old (longshotneed.ts): said on the title, and play held (said again while held,
 *  the first notice being gone by the time a save is loaded). */
const LACKS = longshotLacks(version.longshot);
const TOO_OLD = LACKS === null ? "" : `This Longshot (${LACKS}) is too old for this mod: it needs Longshot ${LONGSHOT_NEEDED}.`;
const TOO_OLD_WHAT = "update Longshot in the launcher, or turn the mod off.";
if (TOO_OLD) {
  log.error(`longshot: ${version.longshot} is too old (needed: ${LONGSHOT_NEEDED}): play is held`);
  let said = -1e9;
  update.on(() => {
    if (holdWhy !== TOO_OLD) holdPlay(TOO_OLD, TOO_OLD_WHAT);   // (first, and again when another hold or a new choice took its place)
    const now = time.now();
    // (in play, or held by this mod: the game's mode reads "paused" under a mod's pause, which is when this is for)
    if (!(state().mode === "play" || (held && playHold.holding)) || now - said < 15000) return;
    said = now;
    notify(`${TOO_OLD} Play is held: ${TOO_OLD_WHAT}`, { key: "way2-too-old", seconds: 14 });
  });
}

if (filesChanged) {
  log.error(`seed ${applied!.seed} was made from other game files or data (${applied!.fp ?? "none"}, now ${FP}): not played`);
  holdPlay("The game's files changed since this seed was made, so it may not fit: it is not played.");
} else if (sameSeed() && madeBeforeWarps(applied!.dr)) {
  // (bug 621: its boss rooms were planned without the blue warps' checks, so one boss of each ring is out of reach.
  //  Held as a seed of another version of the mod is, in the same words)
  log.error(`seed ${applied!.seed} was made before bug 621's fix (boss rooms moved, no blue warp of them planned): a boss of it is out of reach: not played`);
  holdPlay(OTHER_VERSION);
} else if (sameSeed() && !folder.here) {
  // (whole, but not in its own saves: nothing of it is started, and play is held)
  if (startChange.later) tell(STALE);   // (the mod turned on in a running game, its settings changed: a new seed comes)
  if (folder.refused) holdPlay(FOLDER_REFUSED, null);
  else {
    folderRestart = needRestart = true;
    RESTART_TEXT = movedWords(!!applied!.ph);
    log.info(`told the player (as the restart's notice): ${RESTART_TEXT}`);
  }
} else if (sameSeed()) {
  if (startChange.later) tell(STALE);
  else if (settingsError) {
    // (refused settings never cost the seed in force: it is played, and the player reads why no seed is made of them)
    log.warn(`seed ${applied!.seed} is kept: the seed maker refuses the menu's settings (${settingsError})`);
    tell(REFUSED_KEPT(settingsError));
  } else if (applied!.st !== STAMP && !comfort) {
    log.warn(`seed ${applied!.seed} was made with other settings (${applied!.st}, now ${STAMP}): kept`);
    // (KEPT only when a seed setting really differs from the seed's own: the stamp holds the mod's build version too,
    //  so by the stamp the first update told every player who had changed nothing to change a setting again, which
    //  costs them the seed they play. A plan that does not say its choice is known by its stamp alone, as atStart has it.)
    if (differsFromMade(startChoice, STAMP)) tell(KEPT);
  }
  // (Progressive items', the named dungeon items' and the pots' rewards before the save's map is loaded: a place's
  //  reward applies as its map loads, and check() puts the seed in force only after reading every patched file back,
  //  seconds after Link is in the map)
  let chestRewardsReady = true;
  try {
    if (!pastLimit) for (const [location, item] of bombChestRewards(chestsOf(applied!))) {
      addReward({ where: { location }, give: { item } });
    }
    if (!pastLimit) {
      startUpgrades(applied!);
      startKeys(String(applied!.seed), applied!.dk);
      startPotsOf(applied!);
      startBlueSkulls(blueRupees(applied!).map(([id, n, ammo]) => [id, pickupGameName(n, has("content.item.lateName")), ammo]));
      startBlueChests(chestsOf(applied!));   // (bug 1259: after every other rule for a chest)
      // (the first Deku Stick from the three pots of the game's stick table, bug 901: every seed. A pot of the seed is
      //  the seed's until its item is taken)
      const seedPots = new Set(potsByName(applied!).pots.map((p) => p.id));
      // (the ordinary pots in the places of emptied ones: src/potpairs.ts)
      const pairs = BLUE_POTS && PAIRS_SERVED && applied!.pt ? pairsOf(PAIRS_SERVED, seedPots) : [];
      if (pairs.length) pairsPlay = startPotPairs(pairs, (n) => pairsBad(`the game has no flag for ${n} pots`));
      startFirstStick((id) => seedPots.has(id) && !potDone(id));
    }
  } catch (e) {
    chestRewardsReady = false;
    log.error(`seed ${applied!.seed}: chest rewards unavailable: ${String(e)}`);
    holdPlay("The seed's chest rewards could not be set up.");
  }
  if (chestRewardsReady) startCheck.start((once) => check(applied!, once));
} else if (!applied && appliedSeed === wantedSeed() && !unreadReplace) {
  log.error(`seed ${appliedSeed} was kept by another version of the mod: not read, not made again`);
  holdPlay(OTHER_VERSION);
} else if (settingsError) {
  holdRefused();
} else log.info(applied ? `stored seed is ${applied.seed} (settings ${applied.st}), wanted ${wantedSeed()} (settings ${STAMP})` : "no seed stored yet");

// the health bars over enemies, a boss's at the foot of the screen, and the damage numbers (health.ts, damagenum.ts):
// with or without a seed in force, each turned off by its own setting
startHealth();
const playsSeed = sameSeed() && !filesChanged && folder.here;   // (a seed to play, in its own saves)
if (playsSeed) startVisited();   // (it writes flags)
startDamageNumbers();

// the Checks page and the spoiler (checkspage.tsx): the seed in force's, made again in a worker when it was not kept and
// its settings are this version's
// (elsewhere no page: it keeps the gifts' record)
summary = playsSeed ? seedSummary(applied!.seed, applied!.st, storedSettings, NEW_PLACEMENT, applied!.pn) : [];
putLiveLines(summary, live);
startChecks(playsSeed ? applied!.seed : null, applied?.st ?? STAMP, FP, null,
  playsSeed && applied!.st === settingsStamp(storedSettings, NEW_PLACEMENT) && applied!.mk === "makeSeed"
    ? { seed: applied!.seed, settings: storedSettings, placement: NEW_PLACEMENT, gifts: giftsFor(storedSettings).map((g) => ({ key: g.key, item: g.item })) } : null, summary,
  playsSeed && resized(chestsOf(applied!)));

// the tracker window (tracker.tsx): its key and the pause menu's button; it reads the Checks page's state
if (summary.length) {   // (after startChecks: the spoiler's head reads the summary's last line as the Seed ID)
  const world = applied!.mk === "makeSeed" ? keptWorld()?.hash ?? null : null;
  summary.push(dataCheckLine(world));
  log.info(seedSource(applied!.seed, world, NEW_PLACEMENT, BUILD_VERSION));
}
for (const line of summaryLog(summary)) log.info(line);
startTracker(summary, summary.length > 0 && storedSettings.rando_no_logic === 1, summary.length > 0 && storedSettings.rando_letter === 2);

function restoreNextSeed(): void {
  try { if (restoreDefaults()) { told.delete(PRESET_NOTICES.filled(PRESET_NAMES[4])); tell(PRESET_NOTICES.filled(PRESET_NAMES[4])); } }
  catch (error) { log.error(`Restore defaults: ${error instanceof Error ? error.message : String(error)}`); }
}
settings.changed.on("resetSeedOptions", restoreNextSeed);
// A preset the player chooses in the Mods tab fills in its rows at once (presetRows); Custom changes no row. Any change
// of the Preset row or a row it fills is kept (keepPresetSnapshot), so the next start fills in only a preset chosen
// since, in the launcher.
settings.changed.on("preset", ({ by }) => {
  try {
    const preset = settings.get("preset");
    // (only a new choice: a change the start already filled in, as one made in the launcher before it, fills nothing again)
    if (by === "player" && preset !== presetSeen && (preset === 1 || preset === 2 || preset === 3 || preset === 4)) {
      setRows(presetRows(preset));
      const said = PRESET_NOTICES.filled(PRESET_NAMES[preset]);
      told.delete(said);
      tell(said);
      log.info(`preset ${PRESET_NAMES[preset]} filled in`);
    }
    keepPresetSnapshot();
  } catch (error) { log.error(`Preset: ${error instanceof Error ? error.message : String(error)}`); }
});
const PRESET_ROWS = new Set(presetRowIds());
settings.changed.on(({ id }) => { if (PRESET_ROWS.has(id)) keepPresetSnapshot(); });

// A Seed ID pasted at the start (the launcher's) is said once the game can show it; one pasted in the Mods tab is used at
// once (only the player's change: the mod's own emptying of the row is not read again).
// A refusal in the Mods tab is said once the row has stayed as it is for PASTE_QUIET_MS (it may be told of each character
// typed): a text still being typed is not refused under the player's hands.
// (with a hold in force one of them at most, the paste's first: Longshot drops a mod's OLDEST notice for a fourth, which
//  at a start is the hold's reason. The too-old Longshot's hold is told at the first frame, after these.)
{
  const beside = besideHold(holdWhy !== null || !!TOO_OLD, pasteSaid, presetSaid);
  for (const said of [presetSaid, pasteSaid]) if (said && !beside.includes(said)) log.info(`not said beside the hold: ${said}`);
  for (const said of beside) tell(said);
}
const PASTE_QUIET_MS = 2500;
let pasteRefused: { text: string; at: number; said: string } | null = null;
settings.changed.on(PASTE_ROW as Row, ({ by }) => {
  if (by !== "player") return;
  pasteRefused = null;
  try {
    const got = pasteSeedId(false);
    if (got?.used) { pastedHere = rowPasted = changed = true; told.delete(got.said); tell(got.said); }
    else if (got) pasteRefused = { text: String(settings.get(PASTE_ROW as Row) ?? ""), at: time.now(), said: got.said };
  } catch (error) { log.error(`Seed ID paste: ${error instanceof Error ? error.message : String(error)}`); }
});
update.on(() => {
  if (!pasteRefused || time.now() - pasteRefused.at < PASTE_QUIET_MS) return;
  const { text, said } = pasteRefused;
  pasteRefused = null;
  if (String(settings.get(PASTE_ROW as Row) ?? "") !== text) return;
  told.delete(said);
  tell(said);
});
