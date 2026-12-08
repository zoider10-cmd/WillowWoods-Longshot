// The run's stats on the Checks page (Willow Woods's Tracker's first row, host/hos_main.c oot_stats_*): the time played
// (counted while Link is in the world: in play or a scene, not on the title, in a pause or a load), the deaths (his life
// at 0 when the game pauses for its game over screen: a fairy's revival is no pause) and the time Ganon fell (the first
// second the quest Step_Defeat_Ganon is at Complete, which the last Ganon's fall sets). Kept for the seed in the
// profile's store, as Willow Woods kept rando/run_stats.txt for it: a save loaded again does not undo a death.

import { flags, paused, state, update } from "longshot/game";
import player from "longshot/player";
import { profile } from "longshot/storage";
import log from "longshot/log";

export interface Stats { seconds: number; deaths: number; finished: number }
const SAVE_EVERY = 15;   // (seconds played between writes; and at each death and at Ganon's fall)
export const GANON_QUEST = "Step_Defeat_Ganon";
export const GANON_DONE = "Complete";

/** Whether a mode counts as time played: Link in the world (play, or a scene of it). */
export function counts(mode: string | null, loading: boolean): boolean {
  return !loading && (mode === "play" || mode === "movie");
}

/** "1 h 05 min", "12 min 30 s", "40 s": a time played in words. */
export function played(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  if (h) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m) return `${m} min ${String(r).padStart(2, "0")} s`;
  return `${r} s`;
}

/** The stats as kept (anything else: none yet). */
export function readStats(v: unknown): Stats {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const n = (x: unknown) => (typeof x === "number" && isFinite(x) && x >= 0 ? x : 0);
  return { seconds: n(o.seconds), deaths: n(o.deaths), finished: n(o.finished) };
}

let key = "";
let stats: Stats = { seconds: 0, deaths: 0, finished: 0 };
let lastWrite = 0;
let deadCounted = false;
let version = 0;

/** A number that changes when the stats shown change (the page's redraw). */
export function statsVersion(): number { return version; }
/** The run's stats now. */
export function runStats(): Stats { return stats; }

function keep(): void {
  try { profile.set(key, stats); lastWrite = stats.seconds; } catch (e) { log.warn(`stats: not kept: ${e}`); }
}

function step(f: { dt: number }): void {
  let st;
  try { st = state(); } catch { return; }
  if (!counts(st.mode, st.loading)) return;
  const was = Math.floor(stats.seconds);
  stats.seconds += f.dt;
  if (Math.floor(stats.seconds) === was) return;
  version++;
  let life: number | null = null;
  try { life = player.state()?.life ?? null; } catch { life = null; }
  if (life !== null && life > 0) deadCounted = false;
  else if (life === 0) died();   // (a real death: the game over's pause was not always told, 2026-12-07)
  if (!stats.finished) {
    let step: string | null = null;
    try { step = flags.enumValue(GANON_QUEST); } catch { step = null; }
    if (step === GANON_DONE) {
      stats.finished = Math.floor(stats.seconds);
      log.info(`stats: Ganon defeated (${played(stats.finished)} played, ${stats.deaths} deaths)`);
      keep();
      return;
    }
  }
  if (stats.seconds - lastWrite >= SAVE_EVERY) keep();
}

function onPaused(e: { game: boolean }): void {
  if (!e.game || deadCounted) return;
  let life: number | null = null;
  try { life = player.state()?.life ?? null; } catch { life = null; }
  if (life !== 0) return;   // (the pause menu: no death)
  died();
}

function died(): void {
  if (deadCounted) return;
  deadCounted = true;
  stats.deaths++;
  version++;
  log.info(`stats: a death (${played(stats.seconds)} played, ${stats.deaths} deaths)`);
  keep();
}

/** Starts counting for the seed (its id: another seed's stats are its own). */
export function startStats(seedId: string): void {
  key = `stats:${seedId}`;
  try { stats = readStats(profile.get(key)); } catch { stats = readStats(null); }
  lastWrite = stats.seconds;
  // (started while Link lies dead: that death is not this start's to count. The mod reloaded at a game over counted
  // it again, the test copy 2026-12-07)
  try { if (player.state()?.life === 0) deadCounted = true; } catch { /* (no Link yet) */ }
  update.on(step);
  paused.on(onPaused);
  log.info(`stats: ${played(stats.seconds)} played, ${stats.deaths} deaths${stats.finished ? `, Ganon at ${played(stats.finished)}` : ""}`);
}
