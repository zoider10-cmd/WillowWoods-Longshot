// May the seed write now? One answer for every module that writes flags, items, Link's place or the save for the seed
// (review of 2026-12-23): `mayWrite()`. Before, each giver asked "is the save another seed's" for itself or not at
// all, and nothing asked about a hold: but the game's mode still reads "play" for about a quarter of a second after
// the mod's pause is taken (Longshot's state goes by Link's last update), at every load and re-hold, and for the whole
// let-go for the game's menu (playhold.ts). In those frames a listener that only looked at the mode wrote this seed's
// state into another seed's save, or into a game whose seed is not played.
//
// mayWrite: a seed is played (main.ts says: its plan read, made from these game files), the save's mark is not another
// seed's WHATEVER seed is wanted now (saveseed.ts saveIsOthers), and no hold of play is wanted (main.ts's and the
// mod's one hold's, playhold.ts: wanted, not only taken).
//
// And not while Link is in a boss dream (dream.ts): the bag he holds there is the game's, lent, and goes back with
// whatever was put in it. What is owed waits until he wakes, and nothing is learned from the lent things. The few steps
// that only follow the maps go on asleep too (seedUpdateAsleepToo).
//
// The seed's modules listen through seedUpdate, seedGranted and seedChecked in place of update, granted and checked, and
// through seedLoaded in place of save.loaded (tools/test_late_starts.py).
// seedUpdate's listener is not called in a frame that may not write: the steps that pay wait there. granted and
// checked are things that HAPPENED in the save: they are heard whenever a seed is played and the save is not another
// seed's (mayHear), under a hold too, or a Skulltula's swap, a pot or a sale of the seed's own save were lost for good;
// what an event's listener gives at once (a key ring's other keys, a bag's fill) is that save's own thing made whole.
// What the game itself lends, gives back or hands over in a dream did not happen in the save: not heard.
// The game's own reward rules (rules.rewards) give by themselves, with no listener of ours: they go through
// addReward (seedrules.ts), which takes them out of the game while the save is another seed's and puts them back at
// the load of one that is not. tools/test_seed_writers.py walks the source: a module that writes goes
// through here, or stands on its list with the reason.

//
// What this cannot stop: a grant already asked. Longshot keeps a mod's grants in its own queue, saved on the PC, and
// gives each at the first frame the game can take an item: in play, and not while a save waits or is being written,
// which can be ten seconds more (its grant_save_pending; items.grant's doc does not say it). So "given" may come up to
// some 12 s after the asking, and a test that waits less can fail on a sound build. longshot/items has grant, pending, held
// and remove, and nothing that takes a queued grant back. So a grant asked in a new game that has no slot yet can
// still be given into the next save loaded. The givers here ask mayWrite at the moment they ask Longshot, which is all
// a mod can do; `granted` then says whose it was (currentSave, pendingPlaythroughId), after the fact. The same for a
// boss dream: a grant asked awake and still in that queue (ammunition waits there until its bag has room) can be given into
// the lent bag, and goes back with it.

import { state, update } from "longshot/game";
import { checked, granted } from "longshot/items";
import { rewards } from "longshot/rules";
import { save } from "longshot/storage";
import log from "longshot/log";
import time from "longshot/time";
import { fromDream, inDream } from "./dream.ts";
import { playHold } from "./holdgame.ts";
import { notesRefused, recordsAway, saveIsOthers, saveLoaded, setRecordsAway, tellReaders, type Loaded } from "./saveseed.ts";
import { SeedRules } from "./seedrules.ts";

let played: (() => boolean) | null = null;
let held: () => boolean = () => false;
/** main.ts, once: whether a seed is played at all, and whether it wants play held (a hold not taken yet too). Until
 *  then (a test of one module alone) everything may write, as before. */
export function setSeedPlay(o: { played(): boolean; held(): boolean }): void { played = o.played; held = o.held; startSeedPlay(); }

/** Whose save it is, remembered for the frame: it is asked some 25 times a frame, and each asking read the save's
 *  mark and matched it. A load forgets it (startSeedPlay's save.loaded, the first of the mod's). */
let othersFrame = -1, othersNow = false;
function others(asked?: number): boolean {
  let frame = -2;
  try { frame = asked ?? state().frame; } catch { frame = -2; }
  if (frame !== othersFrame || frame < 0) { othersNow = saveIsOthers(); othersFrame = frame; }
  return othersNow;
}

/** Whether a seed is played at all, whosever save it is: its map fixes are in the game then. Not known (no main.ts): no. */
export function seedPlayed(): boolean {
  try { return played !== null && played(); } catch { return false; }
}

/** A seed is played and the save is not another seed's: what happened in it is this seed's to hear. */
export function mayHear(frame?: number): boolean {
  if (played === null) return true;
  try { return played() && !others(frame); } catch { return false; }
}
/** `frame`: the game's frame, where the asker knows it (an event's own): what one answer a frame does for is asked once. */
export function mayWrite(frame?: number): boolean {
  if (inDream(frame)) return false;
  if (recordsAway()) return false;
  if (played === null) return true;
  try { return played() && !others(frame) && !held() && !playHold.wanted; } catch { return false; }
}
/** mayWrite's answer awake, asked in a boss dream too: for what neither gives, takes nor learns from what Link holds. */
function mayWriteAsleepToo(frame?: number): boolean {
  if (recordsAway()) return false;
  if (played === null) return true;
  try { return mayHear(frame) && !held() && !playHold.wanted; } catch { return false; }
}

/** `gaveIn`: the game's frame `e` happened in, for one held back and told later (`later`); left out, it is now. */
type Listener<E> = (e: E, gaveIn?: number) => void;
const gated = <E>(event: { on(fn: Listener<E>): unknown }, may: (frame?: number) => boolean) => ({
  /** As the event's own `on`, the listener called only where `may` says so. */
  on: (fn: Listener<E>): void => { event.on((e, gaveIn) => { if (may((e as { frame?: number }).frame)) fn(e, gaveIn); }); },
});
/** Each frame that may write (mayWrite): the steps that give, take or set. */
export const seedUpdate = gated<Parameters<Parameters<typeof update.on>[0]>[0]>(update as never, mayWrite);
/** seedUpdate, in a boss dream too: for the steps that have to see the dream's maps go by (tools/test_seed_writers.py
 *  lists them). */
export const seedUpdateAsleepToo = gated<Parameters<Parameters<typeof update.on>[0]>[0]>(update as never, mayWriteAsleepToo);
type Granted = Parameters<Parameters<typeof granted.on>[0]>[0];
/** items.granted without what is a boss dream's (dream.ts). */
const grantedAwake = { on: (fn: Listener<Granted>): unknown => granted.on((e) => { if (!fromDream(e)) fn(e); }) };
/** What happened while the save's records were away (standstill.ts), told once they are back or given up in play. */
let later: (() => void)[] = [];
/** What was held before a second title came: the save's own if its records come back, and nobody's in any other game. */
let earlier: (() => void)[] = [];
/** `fn` now; while the save's records are away, once they are back or given up. Not if the title or a load came first, but
 *  for the records' own game back after a second title. */
export function onceKnown(fn: () => void): void { if (recordsAway()) later.push(fn); else fn(); }
const patient = <E>(event: { on(fn: Listener<E>): unknown }) => ({
  on: (fn: Listener<E>): unknown => event.on((e) => {
    const gaveIn = recordsAway() ? state().frame : undefined;
    onceKnown(() => { if (mayHear()) fn(e, gaveIn); });
  }),
});
/** What was given or checked in this seed's save (mayHear): heard under a hold too. */
export const seedGranted = gated<Granted>(patient(grantedAwake), mayHear);
export const seedChecked = gated<Parameters<Parameters<typeof checked.on>[0]>[0]>(patient(checked as never), mayHear);
/** standstill.ts: the save's records are `away`; or "back", and every module reads them again; or "gone", the save is a new
 *  game's, and so is what happened since Link was there; or the title came, or another save was loaded ("other"), and what
 *  happened before is not told: what is played next may be another game, and a key asked for then would be given in it.
 *  `slot`: they are back in a save just read from it (loadagain.ts), and the modules take it for that load. */
export function saveRecords(are: "away" | "back" | "gone" | "other", slot: number | null = null): void {
  setRecordsAway(are === "away");
  // (away once more: a second title came between, and that it is the same game is only a guess until the signs have agreed)
  if (are === "away") { earlier.push(...later); later = []; return; }
  const told = are === "back" ? [...earlier, ...later] : are === "gone" ? later : [];
  earlier = []; later = [];
  if (are === "back") tellReaders(slot);
  for (const tell of told) try { tell(); } catch (e) { log.warn(`seed play: ${e instanceof Error ? e.message : String(e)}`); }
}

/** The last load told, the title's and a new game's (no slot) too; the playthrough is known only of one this session saw. */
let lastLoad: Loaded | null = null;
/** save.loaded for the seed's modules. Most start only when the start's check has ended (main.ts check), and a save may
 *  be loaded while it runs: that one is told to them at once, as if it were loaded now. None is when no save is loaded.
 *  A listener that is told so runs inside its module's start: what it touches is made before it. */
export const seedLoaded = {
  on: (fn: (e: Loaded) => void): void => {
    saveLoaded.on(fn);
    try {
      const e = lastLoad ?? { slot: save.slot() };
      // (no slot but records: the save after a standstill, standstill.ts, or a new game begun meanwhile)
      if (e.slot !== null || save.keys().length > 0) fn(e);
    } catch (e) { log.warn(`seed play: the save loaded already is not told: ${e instanceof Error ? e.message : String(e)}`); }
  },
};

// ---- the game's reward rules ----

type Spec = Parameters<typeof rewards.add>[0];
const seedRules = new SeedRules<Spec>((spec) => rewards.add(spec), () => time.now(), (text, warn) => (warn ? log.warn(text) : log.info(text)));

/** rules.rewards.add for the seed: the rule is in the game while the save is not another seed's (seedrules.ts).
 *  `awake`: and while Link is not in a boss dream, for a rule on any event's give. */
export function addReward(spec: Spec, awake = false): { remove(): boolean } {
  startSeedPlay();
  return seedRules.add(spec, awake);
}
function rulesStand(frame?: number): void {
  let on = true;
  // (notes that Longshot refuses: the save is about to be held, saveguard.ts, and nothing of the seed is given in it)
  try { on = !others(frame); } catch (e) { on = !notesRefused(e); }
  seedRules.stand(on, inDream(frame));
}

let started = false;
/** Once, before any module of the seed listens: at a load the remembered answer is forgotten and the rules are put
 *  back or taken out at once, before the modules' own save.loaded listeners and the load's first frame. */
function startSeedPlay(): void {
  if (started) return;
  started = true;
  try { saveLoaded.on((e) => { lastLoad = e; othersFrame = -1; rulesStand(); }); } catch (e) { log.warn(`seed rules: loads are not told: ${e instanceof Error ? e.message : String(e)}`); }
  update.on((e) => rulesStand(e.frame));
}
