// Triforce Hunt's win: the seed's own event WillowTriforceWin (the game's ending and credits, tools/rando/rando_seed.py
// triforce_win_flow). Willow Woods asked for it from host code (host/hos_main.c oot_triforce_hunt); a script mod has no
// call to start an event, so the mod's patches/ do it: a flag of the game's list (WillowTriforceWon, not saved) and, at
// the start of a map's plain arrival (Dm_SY_BancChangeArrive's EntryPoint0), a check of it that clears it and plays the
// event. The script sets the flag and takes Link to Hyrule Field, whose arrival is that plain one.

import { flags, state } from "longshot/game";
import { destinations, travel } from "longshot/world";
import log from "longshot/log";
import { mapFor } from "./goto.ts";

export const WON_FLAG = "WillowTriforceWon";
const WIN_MAP = "HyruleField";   // (its first entrance boots Dm_SY_BancChangeArrive's plain arrival, for both ages)

/** Starts the ending: the flag set, then a map change to Hyrule Field. False when the flag is not in the game. */
export function startWin(): boolean {
  let set = false;
  try { set = flags.has(WON_FLAG) && flags.set(WON_FLAG, 1); } catch (e) { log.warn(`triforce: ${WON_FLAG}: ${e}`); }
  if (!set) { log.warn(`triforce: the flag ${WON_FLAG} is not in the game (the mod's patches/ not applied?): no ending`); return false; }
  const age = state().age;
  const map = age ? mapFor(WIN_MAP, age, destinations()) : null;
  if (!map) { log.info("triforce: the ending plays at the next arrival in a map"); return true; }
  travel(map).then(
    (r) => log.info(`triforce: the ending: travel to ${map} ${r.done ? "asked" : `not taken (${r.why}): it plays at the next arrival`}`),
    (e) => log.info(`triforce: the ending: travel failed (${e}): it plays at the next arrival`));
  return true;
}
