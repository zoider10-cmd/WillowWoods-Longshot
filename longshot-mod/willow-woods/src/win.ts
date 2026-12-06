// Triforce Hunt's win: the seed's own event WillowTriforceWin (the game's ending and credits, tools/rando/rando_seed.py
// triforce_win_flow). Willow Woods asked for it from host code (host/hos_main.c oot_triforce_hunt); a script mod has no
// call to start an event, so the mod's patches/ do it (written there by tools/seed_to_mod.py from triforce-patches/ for a Triforce
// Hunt seed alone: a seed without WillowTriforceWin left every plain arrival black): a flag of the game's list (WillowTriforceWon, not saved) and, at
// the start of a map's plain arrival (Dm_SY_BancChangeArrive's EntryPoint0), a check of it that clears it and plays the
// event. The script sets the flag and takes Link to Hyrule Field, whose arrival is that plain one.

import { flags, state, update } from "longshot/game";
import { destinations, travel } from "longshot/world";
import log from "longshot/log";
import { mapFor } from "./goto.ts";

export const WON_FLAG = "WillowTriforceWon";
// (their first entrances boot Dm_SY_BancChangeArrive's plain arrival, for both ages: Hyrule Field first; when Link is
// in play there 3 s after with the flag still set, the arrival did not ask it (2026-12-06's first try: the field, the
// flag set, no ending), so Kokiri Forest once more)
const WIN_MAPS = ["HyruleField", "KokiriForest"];
const SETTLED = 180;   // (frames in play after the map change before the flag is read)

let tries = 0;
let watch: { from: string | null; frames: number } | null = null;
let hooked = false;

/** Starts the ending: the flag set, then a map change to Hyrule Field. False when the flag is not in the game. */
export function startWin(): boolean {
  let set = false;
  try { set = flags.has(WON_FLAG) && flags.set(WON_FLAG, 1); } catch (e) { log.warn(`triforce: ${WON_FLAG}: ${e}`); }
  if (!set) { log.warn(`triforce: the flag ${WON_FLAG} is not in the game (the mod's patches/ not applied?): no ending`); return false; }
  tries = 0;
  goNext();
  return true;
}

function goNext(): void {
  const age = state().age;
  const name = WIN_MAPS[tries++];
  const map = age && name ? mapFor(name, age, destinations()) : null;
  if (!map) { log.info("triforce: the ending plays at the next arrival in a map"); watch = null; return; }
  if (!hooked) { hooked = true; update.on(step); }
  watch = { from: state().map, frames: 0 };
  travel(map).then(
    (r) => log.info(`triforce: the ending: travel to ${map} ${r.done ? "asked" : `not taken (${r.why}): it plays at the next arrival`}`),
    (e) => log.info(`triforce: the ending: travel failed (${e}): it plays at the next arrival`));
}

// (after the map change, in play: the flag still set says the arrival did not play the ending)
function step(): void {
  if (!watch) return;
  const st = state();
  if (st.map === watch.from || st.mode !== "play" || st.loading) { watch.frames = 0; return; }
  if (++watch.frames < SETTLED) return;
  let v = -1;
  try { v = flags.get(WON_FLAG); } catch { /* (no game data) */ }
  log.info(`triforce: in ${st.map} after the arrival, ${WON_FLAG} is ${v}${v === 1 ? ": the arrival did not ask for the ending" : ""}`);
  watch = null;
  if (v === 1) goNext();
}
