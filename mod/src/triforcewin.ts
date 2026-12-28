// Triforce Hunt's run-time part (first update; src/triforce.ts says what the hunt is): the count of pieces found, said on
// screen as it moves and shown in the tracker, and the win once enough are found. A port of the first port's win.ts
// (worked in the game 12-06): our flag set, Link taken to Hyrule Field (Kokiri Forest as a second try), whose plain
// arrival checks the flag at its end and plays the ending (content.ts declares that check on a hunt seed). The save's
// storage keeps the win once it is asked for ("won", written with our flag: a reload in the middle of the ending does not
// play it again at every arrival); a save so marked never asks again, unless it says itself that its ending never started
// (ENDING_KEY). The count itself is the save's own record of each chest (checkspage.tsx), never kept here.

import { flags, state, update } from "longshot/game";
import { destinations, travel } from "longshot/world";
import { profile } from "longshot/storage";
import time from "longshot/time";
import { keepRecord, recordOf } from "./saveseed.ts";
import { saveOfAnotherSeed } from "./saveguard.ts";
import { notify } from "longshot/ui";
import { read } from "longshot/content";
import { rowsHeld } from "./rowcheck.ts";
import log from "longshot/log";
import { isDone, tracked } from "./checkspage.tsx";
import { mapFor } from "./goto.ts";
import { inFinale } from "./finale.ts";
import { WON, countWords, huntLook, piecesFound, winRowChecks } from "./triforce.ts";
import { seedLoaded, seedUpdate } from "./seedplay.ts";
import { roundOver, ticks } from "./playclock.ts";

/** The save's record: the win asked for in this save. */
export const WON_KEY = "triforceWon";
const TARGET_KEY = "triforceTarget";
/** The save's record of its ending, from the hunt's first look on: { id, started }. A save left between the last piece and
 *  the ending (its own autosave, then a death or the game closed) plays it after the load; one whose ending started does
 *  not play it again (bug 586). The ending is after the last save, so the started ones are kept with the profile too, by
 *  `id`, which every save of the same game shares. A save from before this has no record, and goes by WON_KEY. */
const ENDING_KEY = "triforceEnding";
const ENDED_KEY = "huntEndings", ENDED_MOST = 40;
// (all in ticks, sixtieths of a second: playclock.ts)
const EVERY = 30;   // (between two looks at the count)
/** In play, without a break, from the first look that finds the hunt won to the win: the chest's own autosave, which the
 *  travel would interrupt, takes 254 to 424 ms (Longshot's save_now.rs). It was one look later in frames: 125 ms at 240
 *  a second, and counted under the get scene too. */
const SAVE_ROOM = 60;
// (their first entrances play the plain arrival for both ages: Hyrule Field first; Link in play there 3 s after with the
//  flag still set says the arrival did not ask for it, so Kokiri Forest once more; then the next arrival anywhere)
const WIN_MAPS = ["HyruleField", "KokiriForest"];
const SETTLED = 180;

/** The hunt as the last look had it, for the finale (finale.ts), where a death empties the notes though the game goes on: it
 *  is this session's own play in any case, no save of the finale is ever loaded from a slot (bug 1038). */
let last: { ending: Ending | null; won: boolean; found: number } | null = null;
/** whether this load's putting back was said: notes that do not stick are put back at each look */
let backSaid = false;
const wonNote = (): boolean => { try { return recordOf(WON_KEY) === true; } catch { return false; } };
/** In the finale with the notes empty: what they said of the hunt put back. False: not known, and nothing is won on a guess. */
function notesBack(): boolean {
  if (endingOf() || wonNote()) return true;
  if (!last?.ending && !last?.won) return false;
  if (last.ending) keepEnding(last.ending);
  if (last.won) try { keepRecord(WON_KEY, true); } catch (e) { log.warn(`triforce: the win not kept in the save: ${e}`); }
  if (!backSaid) log.info("triforce: the finale's notes were empty: what the hunt had is put back");
  backSaid = true;
  return true;
}

let hunt: { need: number; total: number } | null = null;
let told = -1;
let clock = 0;
let tries = 0;
/** the ticks a win whose flag the game refused is left alone, longer after each refusal (0: none yet), and the clock's
 *  until which: any ticks, not the unbroken ones of `settle`, which no ordinary play has a minute of */
const FIRST_WAIT = 600, MOST_WAIT = 18000;
let refused = 0, notBefore = 0;
/** the win asked for in this play of the save; "set" once our flag was read up, "fell" once it went down
 *  again: the arrival did that just before the ending's scene, or the game left for the title */
let asked: null | "asked" | "set" | "fell" = null;
let fellAt = 0;
/** the ticks from there within which a scene is the ending */
const SCENE_BY = 600;
/** the ticks in play since the hunt was first seen won (null: it is not) */
let settle: number | null = null;
let watch: { from: string | null; ticks: number } | null = null;

/** The count as the tracker shows it ("" when no hunt is in force). */
export function huntLine(): string {
  if (!hunt) return "";
  return countWords(piecesFound(tracked.all(), (c) => tracked.isDone(c.id)), hunt.need, hunt.total);
}

interface Ending { id: string; started: boolean }
function endingOf(): Ending | null {
  try {
    const v = recordOf(ENDING_KEY) as Partial<Ending> | null | undefined;
    return v && typeof v === "object" && typeof v.id === "string" ? { id: v.id, started: v.started === true } : null;
  } catch { return null; }
}
function keepEnding(e: Ending): void {
  try { keepRecord(ENDING_KEY, { ...e }); } catch (x) { log.warn(`triforce: the ending's record not kept: ${x}`); }
}
function endings(): string[] {
  try { const v = profile.get(ENDED_KEY); return Array.isArray(v) ? (v as unknown[]).filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}
const won = (): boolean => {
  if (asked) return true;
  const e = endingOf();
  if (e) return e.started || endings().includes(e.id);
  try { return recordOf(WON_KEY) === true; } catch { return false; }
};
const wonFlag = (): number => { try { return Number(flags.get(`:${WON}`)); } catch { return -1; } };

/** Each frame while the win is asked for: our flag up, then down, then a scene, is the ending. Without the scene, or at
 *  the title, it is not held to have played, and the next load asks for it again: seen twice is better than never. */
function watchEnding(): void {
  if (!asked) return;
  const v = wonFlag(), { mode } = state();
  if (mode === "title") { if (asked !== "asked") asked = watch = null; return; }
  if (v === 1) { asked = "set"; return; }
  if (v === 0 && asked === "set") { asked = "fell"; fellAt = clock; }
  if (asked !== "fell" || mode !== "movie" || clock - fellAt > SCENE_BY) return;
  asked = null;
  const e = { id: endingOf()?.id ?? newId(), started: true };
  keepEnding(e);
  try { profile.set(ENDED_KEY, [...endings().filter((x) => x !== e.id), e.id].slice(-ENDED_MOST)); }
  catch (x) { log.warn(`triforce: the ending's start not kept with the profile: ${x}`); }
  log.info("triforce: the ending started: not played again in this game");
}
const newId = (): string => `${Math.floor(time.now())}-${Math.floor(Math.random() * 1e9)}`;

function look(t: number): void {
  if (!hunt) return;
  const was = clock;
  clock += t;
  if (settle !== null) {
    const { mode, loading } = state();
    settle = mode === "play" && !loading ? settle + t : 0;
  }
  if (!roundOver(was, clock, EVERY)) return;
  const st = state();
  if (st.mode !== "play" || st.loading) return;
  if (saveOfAnotherSeed()) return;   // (a save of another seed not held yet: no hunt of this seed is won in it. saveguard.ts)
  if (!tracked.all().length) return;   // (the page's checks not read yet)
  // (the save's own record of each piece's chest, read now: never the page's scan, which fills in over frames after a load)
  let found = piecesFound(tracked.all(), isDone);
  if (inFinale(st.map)) {
    if (!notesBack()) return;
    // (a piece of a gift or a pot is counted by the notes)
    found = Math.max(found, last?.found ?? 0);
  }
  // Record the target before the winning chest, never a piece count. A save
  // still one short must be able to win after reload. Older saves without
  // this key retain the original behaviour.
  let target: unknown;
  if (told < 0) {
    try {
      target = recordOf(TARGET_KEY);
      if (target !== hunt.need) keepRecord(TARGET_KEY, hunt.need);
    } catch (e) { log.warn("triforce: failed to record the target: " + e); }
    if (found < hunt.need && !endingOf() && !won()) keepEnding({ id: newId(), started: false });
    // (our flag is of the session, not of the save: up from another save's win, it would play here at the next arrival)
    if (endingOf() && (found < hunt.need || won()) && !asked && wonFlag() === 1) {
      try { flags.set(`:${WON}`, 0); log.info("triforce: a win left from another save put out"); } catch (e) { log.warn(`triforce: :${WON}: ${e}`); }
    }
  }
  last = { ending: endingOf(), won: wonNote(), found };
  const what = huntLook(found, hunt.need, told, won(), target, !!endingOf());
  if (what === "resume") {
    log.info("triforce: loaded a completed hunt, keeping the win");
    try { keepRecord(WON_KEY, true); } catch (e) { log.warn("triforce: failed to restore the win: " + e); }
  }
  if (what === "none") return;
  if (told >= 0 && found > told) {
    try { notify(countWords(found, hunt.need, hunt.total), { key: "triforce", seconds: 6 }); } catch { /* (the log has it) */ }
  }
  if (found !== told) log.info(`triforce: ${countWords(found, hunt.need, hunt.total)}`);
  told = found;
  // Starting travel on the pickup frame can interrupt the chest autosave.
  // Recheck the qualifying count after SAVE_ROOM in play.
  if (what !== "win") settle = null;
  else if (settle === null) settle = 0;
  else if (settle >= SAVE_ROOM && clock >= notBefore) {
    settle = null;
    startWin();
  }
}

/** The win: our flag set, the win kept in the save in the same frame (not for a flag refused: the save would never ask for
 *  its ending again; and one with no record of its ending, from before this, has it from here on), then Link taken to a
 *  map whose arrival plays the ending. */
function startWin(): void {
  if (!endingOf()) keepEnding({ id: newId(), started: false });
  let set = false, why = "";
  try { set = flags.set(`:${WON}`, 1); } catch (e) { why = `: ${e}`; }
  if (!set) {
    // (nothing a second try a moment later changes: asked again after 10 s, 1 minute and then every 5, said once)
    const first = !refused;
    refused = first ? FIRST_WAIT : Math.min(MOST_WAIT, refused * 6);
    notBefore = clock + refused;
    if (first) log.warn(`triforce: the flag :${WON} was not set: no ending (the seed's content not in the game?)${why}`);
    return;
  }
  try { keepRecord(WON_KEY, true); } catch (e) { log.warn(`triforce: the win not kept in the save: ${e}`); }
  refused = notBefore = 0;
  asked = "asked";
  log.info(`triforce: ${hunt!.need} pieces found: the ending plays at the next arrival`);
  tries = 0;
  goNext();
}

function goNext(): void {
  const age = state().age;
  const name = WIN_MAPS[tries++];
  const map = (age === "child" || age === "adult") && name ? mapFor(name, age, destinations()) : null;
  if (!map) { log.info("triforce: the ending plays at the next arrival in a map"); watch = null; return; }
  watch = { from: state().map, ticks: 0 };
  travel(map).then(
    (r) => log.info(`triforce: the ending: travel to ${map} ${r.done ? "asked" : `not taken (${r.why}): it plays at the next arrival`}`),
    (e) => log.info(`triforce: the ending: travel failed (${e}): it plays at the next arrival`));
}

// (after the map change, in play: the flag still set says the arrival did not play the ending)
function after(t: number): void {
  if (!watch) return;
  const st = state();
  if (st.map === watch.from || st.mode !== "play" || st.loading) { watch.ticks = 0; return; }
  if ((watch.ticks += t) < SETTLED) return;
  let v = -1;
  try { v = flags.get(`:${WON}`); } catch { /* (no game data) */ }
  log.info(`triforce: in ${st.map} after the arrival, ${WON} is ${v}${v === 1 ? ": the arrival did not ask for the ending" : ""}`);
  watch = null;
  if (v === 1) goNext();
}

let started = false;
/** Starts the hunt for a seed in force whose plan has one (once a session). */
export function startHunt(tf: readonly [number, number] | undefined): void {
  if (started || !tf) return;
  started = true;
  hunt = { need: tf[0], total: tf[1] };
  seedUpdate.on(({ dt }) => { const t = ticks(dt); watchEnding(); look(t); after(t); });
  seedLoaded.on(() => { told = -1; settle = null; watch = null; asked = null; refused = notBefore = 0; backSaid = false; });
  log.info(`triforce: Triforce Hunt, ${tf[0]} of ${tf[1]} pieces win`);
  void rowsBack();
}

/** The ending's rows read back as the game serves them (the log says; the game run checks the ending itself). */
async function rowsBack(): Promise<void> {
  let held = 0, all = 0;
  const wrong: string[] = [];
  for (const [table, ops] of winRowChecks()) {
    try {
      const r = await rowsHeld(async (key) => (await read.row(table, key)) as Record<string, unknown> | null, ops);
      held += r.held; all += r.all; wrong.push(...r.wrong.map((w) => `${w} of ${table}`));
    } catch (e) { wrong.push(`${table}: ${e}`); all += ops.length; }
  }
  if (wrong.length) log.warn(`triforce: the ending's rows: ${held} of ${all} as the seed says; not: ${wrong.join(", ")}`);
  else log.info(`triforce: the ending's rows: ${held} of ${all} as the seed says`);
}
