// Open Door of Time "With the Song of Time" (rando_open_door 2, tools/rando/rando_seed.py DOOR_SONG): the door opens once
// Link holds the Song of Time and an ocarina, no stones. The door's flag alone does not open it (rando_seed.py, before
// OPEN_DOOR: reported from play 2026-11-14), and the seed leaves its actor in the map for this setting (the game reads a
// map once a session). Willow Woods's game code answered the door's name with an invisible marker as the Market was read
// (host/hos_main.c oot_door_answer) and set the door's flags (oot_time_door). Here: once he holds them, the flags are
// set (as Open Door of Time's are, main.ts), and the door's actor is taken out of the Market each time it is there.

import { flags, state, update } from "longshot/game";
import { held } from "longshot/items";
import { despawn, list } from "longshot/actors";
import log from "longshot/log";

export const DOOR_ACTOR = "Obj_TimeTemple_Door_A_01";
export const DOOR_FLAGS = ["Market_Child_TimeTempleDoor_Opened", "HavePlayedEvent.Dm_TimeTemple_0065"];
const EVERY = 30;   // (frames between two looks)

/** Whether Link holds what opens the door: the Song of Time and either ocarina. */
export function doorOpens(have: (item: string) => number | null): boolean {
  return (have("Item_Melody_TimeSong") ?? 0) > 0 && ((have("Item_Ocarina_Fairy") ?? 0) > 0 || (have("Item_Ocarina_Time") ?? 0) > 0);
}

let frame = 0;
let open = false;

function step(): void {
  if (++frame % EVERY) return;
  const st = state();
  if (st.mode !== "play") return;
  let now = false;
  try { now = doorOpens(held); } catch { return; }
  if (now !== open) { open = now; log.info(`time door: Link ${now ? "holds" : "no longer holds"} the Song of Time and an ocarina`); }
  if (!open) return;
  for (const name of DOOR_FLAGS) {
    try { if (flags.has(name) && flags.get(name) !== 1 && flags.set(name, 1)) log.info(`time door: ${name} set`); } catch { /* (next look) */ }
  }
  if (!st.map || !st.map.startsWith("Market")) return;
  try {
    for (const a of list({ file: DOOR_ACTOR, limit: 4 })) {
      if (despawn(a.actor)) log.info(`time door: the door taken out of ${st.map}`);
    }
  } catch (e) { log.warn(`time door: ${e}`); }
}

/** Starts it for a seed whose Door of Time opens with the Song of Time. */
export function startTimeDoor(): void {
  update.on(step);
  log.info("time door: it opens once Link holds the Song of Time and an ocarina");
}
