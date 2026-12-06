// Go there: Link taken to a check (Willow Woods's Tracker tab's Go there, host/hos_main.c: the check's map for his
// age, then the place the seed keeps for it, rando_seed.py's "where Link is put"). On Longshot it is the world's travel
// (the game's own map change, as Longshot's Debug tab's Teleport makes it) and then the player's setPosition, once he
// is in that map in play with no load for a moment.

import { state, update } from "longshot/game";
import { setPosition } from "longshot/player";
import { destinations, travel } from "longshot/world";
import { notify } from "longshot/ui";
import log from "longshot/log";

export interface Place {
  name: string; folder: string; ages: string;
  at: [number, number, number];
}

/** Whether a map (KokiriForest_Child) is one of a folder's (KokiriForest). */
export function inFolder(map: string | null, folder: string): boolean {
  return !!map && (map === folder || map.startsWith(folder + "_"));
}

/** The map travel takes Link to for a folder at his age, from Longshot's destinations; null when it has none. */
export function mapFor(folder: string, age: "child" | "adult",
                       dests: readonly { child: string | null; adult: string | null }[]): string | null {
  for (const d of dests) {
    const m = age === "child" ? d.child : d.adult;
    if (m && inFolder(m, folder)) return m;
  }
  return null;
}

const SETTLE = 45;          // (frames in the map, in play, with no load, before he is put: Willow Woods waited 1.5 s)
const GIVE_UP = 60 * 60;    // (frames: a travel not done in about a minute is said and dropped)

let going: { place: Place; asked: number; settled: number } | null = null;
let frame = 0;

function say(text: string): void {
  log.info(`go there: ${text}`);
  try { notify(text, { key: "willow-woods:go-there", seconds: 5 }); } catch { /* (no HUD now) */ }
}

/** Takes Link to the check: travel first when he is in another map. */
export function goThere(place: Place): void {
  const st = state();
  const age = st.age;
  if (!age) { say("Load a save first."); return; }
  if (!place.ages.includes(age === "child" ? "C" : "A")) {
    say(`${place.name}: not there for ${age === "child" ? "young" : "adult"} Link. Change age first.`);
    return;
  }
  going = { place, asked: frame, settled: 0 };
  if (inFolder(st.map, place.folder)) { say(`Going to ${place.name}: close the menu.`); return; }
  const map = mapFor(place.folder, age, destinations());
  if (!map) { going = null; say(`${place.name}: no way to travel to ${place.folder}.`); return; }
  say(`Going to ${place.name}: close the menu.`);
  travel(map).then((r) => {
    if (!r.done && going?.place === place) { going = null; say(`Could not travel: ${r.why ?? "the game said no"}.`); }
  }, (e) => { going = null; say(`Could not travel: ${e}`); });
}

/** Starts watching for Link's arrival (once, from the Checks page's start). */
export function startGoThere(): void {
  update.on(step);
}

function step(): void {
  frame++;
  if (!going) return;
  if (frame - going.asked > GIVE_UP) { say(`${going.place.name}: Link did not get there (was the menu closed?).`); going = null; return; }
  const st = state();
  if (st.mode !== "play" || st.loading || !inFolder(st.map, going.place.folder)) { going.settled = 0; return; }
  if (!going.settled) { going.settled = frame; return; }
  if (frame - going.settled < SETTLE) return;
  const [x, y, z] = going.place.at;
  // (refused while the menu is open, his controller not the game's: asked again each frame until it is closed, up to
  // GIVE_UP from the press)
  if (setPosition({ x, y, z })) { log.info(`go there: ${going.place.name} at ${x} ${y} ${z}`); going = null; }
}
