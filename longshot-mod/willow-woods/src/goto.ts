// Go there: Link taken to a check (Willow Woods's Tracker tab's Go there, host/hos_main.c: the check's map for his
// age, then the place the seed keeps for it, rando_seed.py's "where Link is put"). On Longshot it is the world's travel
// (the game's own map change, as Longshot's Debug tab's Teleport makes it) and then the player's setPosition, once he
// is in that map in play with no load for a moment. Then he is turned to face the check (Willow Woods's Go there did:
// a chest or a pedestal before him, not behind), by the actors' setRotation on his own actor, for half a second (the
// game's controller may turn him back once: the scenario runner's turn, scenarios/scn_lib.ts).

import { state, update } from "longshot/game";
import player, { setPosition } from "longshot/player";
import { destinations, travel } from "longshot/world";
import { list, setRotation } from "longshot/actors";
import { notify } from "longshot/ui";
import log from "longshot/log";

export interface Place {
  name: string; folder: string; ages: string;
  at: [number, number, number];
  face?: [number, number, number];   // (the check itself, which he is turned to: seed_to_mod.py)
}

/** The yaw (degrees) that turns Link at `from` to face `to`; null when they are the same spot on the ground. */
export function yawTo(from: readonly [number, number, number], to: readonly [number, number, number]): number | null {
  const dx = to[0] - from[0], dz = to[2] - from[2];
  if (Math.hypot(dx, dz) < 0.05) return null;
  return (Math.atan2(dx, dz) * 180) / Math.PI;
}
const TURN = 0.5;           // (seconds he is turned again each frame after he is put)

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

// (seconds in the map, in play, with no load, before he is put. In his own map: Willow Woods's second and a half. After
// a map change: five, as Willow Woods waited for a boss room, so a map's own first scene has begun and ended first: a
// dungeon's (Dodongo's Cavern's Dm_DodongoCave_0000, asked by a trigger past its door) began after the arrival, and
// Link put away from it at 0.75 s left the screen black in play (the owner, 2026-12-06). Any event meanwhile starts
// the count again: state().mode is "movie" while one plays.)
export const SETTLE_SAME = 1.5;
export const SETTLE_TRAVEL = 5;
const GIVE_UP = 60;         // (seconds: a travel not done in about a minute is said and dropped)
const TRACE = 6;            // (seconds after he is put that the log follows him, twice a second)

// (bug 279, 2026-12-09, scn_visit-all and scn_wasteland-out: young Link taken to the Haunted Wasteland by Go there could
// not travel out again: the game dropped every map change from HountedWasteland_Child ("request sent, result 0x0 ...
// dropped by the game"), and Go there then said "another teleport is still in progress" to every check. A child never
// comes there in the game. The adult travels in and out. So no child is taken there.)
export const NO_WAY_BACK: Readonly<Record<string, "child" | "adult">> = { HountedWasteland: "child" };

/** Whether Link of this age, taken to this folder's map, could not travel out of it again. */
export function strands(folder: string, age: "child" | "adult"): boolean {
  return NO_WAY_BACK[folder] === age;
}

let going: { place: Place; asked: number; settled: number; travelled: boolean; trying?: boolean; arrive?: () => void } | null = null;
let trace: { name: string; until: number; next: number } | null = null;
let facing: { yaw: number; until: number } | null = null;
let now = 0;                // (seconds of real time since the start, from the frames' dt)

function say(text: string): void {
  log.info(`go there: ${text}`);
  try { notify(text, { key: "willow-woods:go-there", seconds: 5 }); } catch { /* (no HUD now) */ }
}

/** Takes Link to the check: travel first when he is in another map (`opts.travel`: always, for a warp's map that is
 *  of the folder but not its own map). `opts.words`: what is said, instead of the check's "Going to". */
export function goThere(place: Place, opts: { words?: string; travel?: boolean; arrive?: () => void } = {}): void {
  const st = state();
  const age = st.age;
  if (!age) { say("Load a save first."); return; }
  if (!place.ages.includes(age === "child" ? "C" : "A")) {
    say(`${place.name}: not there for ${age === "child" ? "young" : "adult"} Link. Change age first.`);
    return;
  }
  if (strands(place.folder, age) && !inFolder(st.map, place.folder)) {
    say(`${place.name}: ${age === "child" ? "young" : "adult"} Link could not travel out of there again. Change age first.`);
    return;
  }
  going = { place, asked: now, settled: 0, travelled: false, arrive: opts.arrive };
  const words = opts.words ?? `Going to ${place.name}: close the menu.`;
  if (inFolder(st.map, place.folder) && !opts.travel) { say(words); return; }
  const map = mapFor(place.folder, age, destinations());
  if (!map) { going = null; say(`${place.name}: no way to travel to ${place.folder}.`); return; }
  going.travelled = true;
  say(words);
  travel(map).then((r) => {
    if (!r.done && going?.place === place) { going = null; say(`Could not travel: ${r.why ?? "the game said no"}.`); }
  }, (e) => { going = null; say(`Could not travel: ${e}`); });
}

/** Starts watching for Link's arrival (once, from the Checks page's start). */
export function startGoThere(): void {
  update.on(step);
}

function step(f: { dt: number }): void {
  now += f.dt;
  if (facing) {
    if (now > facing.until) facing = null;
    else {
      try {
        const me = list({ type: "Player", limit: 1 })[0];
        if (me) setRotation(me.actor, { yaw: facing.yaw, pitch: 0, roll: 0 });
      } catch (e) { log.warn(`go there: not turned: ${e}`); facing = null; }
    }
  }
  if (trace && now >= trace.next) {
    const st = state();
    const p = player.state()?.position;
    log.info(`go there: after ${trace.name}: ${st.mode}${st.loading ? ", loading" : ""} in ${st.map}, Link at ${p ? `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}` : "?"}`);
    trace.next = now + 0.5;
    if (now >= trace.until) trace = null;
  }
  if (!going) return;
  if (now - going.asked > GIVE_UP) { say(`${going.place.name}: Link did not get there (was the menu closed?).`); going = null; return; }
  const st = state();
  if (st.mode !== "play" || st.loading || !inFolder(st.map, going.place.folder)) { going.settled = 0; return; }
  if (!going.settled) { going.settled = now; return; }
  if (now - going.settled < (going.travelled ? SETTLE_TRAVEL : SETTLE_SAME)) return;
  const [x, y, z] = going.place.at;
  if (!going.trying) {   // (once: when the wait ended, against when he was taken, in the log)
    going.trying = true;
    try { going.arrive?.(); } catch (e) { log.warn(`go there: ${going.place.name}: ${e}`); }   // (once, as he is put: in play, the map settled)
    log.info(`go there: ${going.place.name}: in play ${(now - going.settled).toFixed(1)} s, putting Link`);
  }
  // (refused while the menu is open, his controller not the game's: asked again each frame until it is closed, up to
  // GIVE_UP from the press)
  if (setPosition({ x, y, z })) {
    log.info(`go there: ${going.place.name} at ${x} ${y} ${z}`);
    trace = { name: going.place.name, until: now + TRACE, next: now + 0.5 };
    const yaw = going.place.face ? yawTo([x, y, z], going.place.face) : null;
    if (yaw !== null) facing = { yaw, until: now + TURN };
    going = null;
  }
}
