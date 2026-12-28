// Stage G: Open Door of Time "With the Song of Time" (rando_open_door 2, rando_seed.py at ef7532a2: DOOR_SONG 12568, the
// owner's setting). The door opens once Link holds the Song of Time and an ocarina, no stones. What Python changes for it:
//   - the seed's logic (door_need with song, 14285...): makeSeed's own (the port; diff-tested with the owner's settings);
//   - no OPEN_DOOR starting flags (15124: only with rando_open_door 1): flags.ts startBools;
//   - the Market's map files: Sheik aside, the door left where it is (door_away(door=False), 16038): tools/make_fixes.py;
//   - the adult's sword prompt (sword_prompt_open, 16751): tools/make_fixes.py, as with Open Door of Time.
// The door itself is the game's side's (Willow Woods's host code answered the door's name with an invisible marker, and set
// its flags). As the willow-woods mod does it (its src/timedoor.ts, the model of this file): once Link holds them, the
// door's flags are set, and the door's actor is taken out of the Market each time it is there. Pure but for `startTimeDoor`.

import { flags, state, update } from "longshot/game";
import { held } from "longshot/items";
import { despawn, list } from "longshot/actors";
import log from "longshot/log";
import { seedUpdate } from "./seedplay.ts";

export const DOOR_ACTOR = "Obj_TimeTemple_Door_A_01";
/** OPEN_DOOR's flags (rando_seed.py 202): the ones a new game with Open Door of Time starts with. */
export const DOOR_FLAGS = ["Market_Child_TimeTempleDoor_Opened", "HavePlayedEvent.Dm_TimeTemple_0065"] as const;
export const DOOR_SONG = 2;
const EVERY = 30;   // (frames between two looks)

/** Whether the setting asks for it: rando_open_door 2 (DOOR_SONG). Open Door of Time (1) has the door away already. */
export const doorBySong = (s: Readonly<Record<string, number | string>>): boolean => Number(s.rando_open_door) === DOOR_SONG;

/** Closed also needs return trips. Its watcher waits for the first story pull to complete. */
export function doorWatches(s: Readonly<Record<string, number | string>>): { pull: boolean; door: boolean } {
  const door = Number(s.rando_open_door);
  return { pull: door === 0 || door === 1 || door === DOOR_SONG, door: doorBySong(s) };
}

/** Whether Link holds what opens the door: the Song of Time and either ocarina. */
export function doorOpens(have: (item: string) => number | null): boolean {
  return (have("Item_Melody_TimeSong") ?? 0) > 0 && ((have("Item_Ocarina_Fairy") ?? 0) > 0 || (have("Item_Ocarina_Time") ?? 0) > 0);
}

/** What one look does (pure, for the tests): the flags to set (those not set yet), and whether to look for the door. */
export function doorLook(open: boolean, flagNow: (name: string) => number | null, map: string | null): { set: string[]; take: boolean } {
  if (!open) return { set: [], take: false };
  const set = DOOR_FLAGS.filter((n) => { const v = flagNow(n); return v !== null && v !== 1; });
  return { set, take: !!map && map.startsWith("Market") };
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
  let look: { set: string[]; take: boolean };
  try { look = doorLook(open, (n) => (flags.has(n) ? flags.get(n) as number : null), st.map ?? null); } catch { return; }
  for (const name of look.set) {
    try { if (flags.set(name, 1)) log.info(`time door: ${name} set`); } catch { /* (next look) */ }
  }
  if (!look.take) return;
  try {
    for (const a of list({ file: DOOR_ACTOR, limit: 4 })) {
      if (despawn(a.actor)) log.info(`time door: the door taken out of ${st.map}`);
    }
  } catch (e) { log.warn(`time door: ${e}`); }
}

let started = false;
/** Starts it for a seed whose Door of Time opens with the Song of Time (once a session). */
export function startTimeDoor(): void {
  if (started) return;
  started = true;
  seedUpdate.on(step);
  log.info("time door: it opens once Link holds the Song of Time and an ocarina");
}
