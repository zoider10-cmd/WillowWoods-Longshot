// "Got: ..." and its like: the notices of an item given. Two given at nearly the same time (two dungeon keys bought in
// one talk are both given at the first frame out of it) had one key, and Longshot puts a notice in the place of the one of
// its key that still shows: only the last was seen (bugs 838, 1031). A key each is no cure: a mod has three on screen at
// most, and a fourth takes the oldest away (Longshot's notices.rs, the same file in nightly 1859 and after 1955).
//
// So they have two places of their own, and the third stays free for the mod's other notices. One comes at once where a
// place is free; else it waits until one is, or until the older of the two has been seen for LOOK. Those waiting come in
// play alone, never while the seed may not write, and are forgotten at a load.
// A hold has two notices of its own (main.ts holdPlay), and a sale or a gift is heard under a hold too: while its second
// one shows, they have one place.

import { state } from "longshot/game";
import log from "longshot/log";
import time from "longshot/time";
import { notify } from "longshot/ui";
import { seedLoaded, seedUpdate } from "./seedplay.ts";

const PLACES = ["way2-got-1", "way2-got-2"] as const;
/** How long one is seen at the least when others wait (ms) */
const LOOK = 4000;
const places: { at: number; until: number }[] = PLACES.map(() => ({ at: -Infinity, until: -Infinity }));
let waiting: { text: string; seconds: number; again?: number }[] = [];
let listening = false;
/** Its log (a test's own copy of this file has no other way to see a line of it). */
export const itsLog = { warn: (line: string): void => log.warn(line) };

let holdUntil = -Infinity;
/** Says a hold's second notice, what to do. */
export function tellHold(text: string, seconds: number): void {
  notify(text, { key: "way2-hold", seconds });
  holdUntil = time.now() + seconds * 1000;
}

/** The place the next one may take now: a free one, else the longest seen, once that is LOOK ago; -1: none. Beside a
 *  hold's two: a place where none shows, else the newest's (the older one made way for the hold's). */
function placeAt(now: number): number {
  const held = holdUntil > now, free = places.findIndex((p) => p.until <= now);
  if (free >= 0 && !(held && places.some((p) => p.until > now))) return free;
  const k = (places[0].at <= places[1].at) === held ? 1 : 0;
  return now - places[k].at >= LOOK ? k : -1;
}
function show(k: number, text: string, seconds: number, now: number): void {
  notify(text, { key: PLACES[k], seconds });
  places[k] = { at: now, until: now + seconds * 1000 };
}
function step(): void {
  if (!waiting.length) return;
  const st = state();
  if (st.mode !== "play" || st.loading) return;
  const now = time.now(), k = placeAt(now);
  const next = waiting[0];
  if (k < 0 || (next.again !== undefined && now < next.again)) return;
  try {
    show(k, next.text, next.seconds, now);
  } catch (e) {
    // (no HUD now: one more try, a second later)
    if (next.again === undefined) { next.again = now + 1000; return; }
    itsLog.warn(`notice not shown: ${next.text}: ${e instanceof Error ? e.message : String(e)}`);
  }
  waiting.shift();
}

/** Says `text`, an item given, for `seconds` (less, LOOK, where others wait). Throws as notify does. */
export function tellGot(text: string, seconds: number): void {
  const now = time.now(), k = waiting.length ? -1 : placeAt(now);
  if (k >= 0) return show(k, text, seconds, now);
  // (heard before the first one waits: seedLoaded tells the save already loaded at once. `back`: no load, the same game's
  //  records put back)
  if (!listening) {
    listening = true;
    seedUpdate.on(step);
    seedLoaded.on((e) => { if (!e.back) waiting = []; });
  }
  waiting.push({ text, seconds });
}
