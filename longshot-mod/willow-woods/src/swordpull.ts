// The Master Sword's pedestal as the way through time, before the story's own drawing. The sword answers its button
// only once the Door of Time quest is at its step Step06 (Logic/Market_Child_Prefab_e700: the story's drawing then, and
// the plain way through time, the flow Market_Child_Field_ChildToAdult, only after it); before that the "Grab" prompt
// takes the press and nothing happens (seen 2026-12-07 in the test copy, by the scenario runner and by the owner's own
// press). With the Door of Time opened by the seed (Open Door of Time, the door's flag) the quest never gets there.
// Willow Woods's game code asked for the plain way itself when the button was pressed at the sword and nothing of the
// game's answered (host/hos_main.c oot_time_door), in both directions. Longshot's mod API (by the MagicBeanDev team and
// Longshot's contributors) has no way to start an event's flow, so here the press with no answer is Longshot's own
// age switch (player.setAge, the Debug tab's Switch age: the map loaded again for the other age, no scene), and Link is
// put back at the sword, where the trip leaves him. The pedestal's check (pedestal.ts) sees the trip as any other.

import { state, update } from "longshot/game";
import { pad } from "longshot/input";
import player, { setAge, setPosition } from "longshot/player";
import log from "longshot/log";
import { SETTLE_TRAVEL } from "./goto.ts";

/** The sword in the Temple of Time, both ages' Market (Obj_TimeTemple_MasterSword_A_01, its x and z). */
export const SWORD = { x: 137.6, z: -34.0 };
/** Where the pull is made: the map's own marker for it, west of the sword (DestinationAnchor Dm_TimeTemple_Start). */
export const PULL_SPOT = { x: 136.8, y: 106.4, z: -34.0 };
export const REACH = 1.6;     // (metres from the sword, on the ground, where "Grab" shows: Link at 0.8 m saw it)
export const ANSWER = 1.0;    // (seconds the game is given to answer the press with its own scene)

/** Whether Link stands at the sword: in a Market map, within reach of it. */
export function atSword(map: string | null, x: number, z: number): boolean {
  return !!map && map.startsWith("Market") && Math.hypot(x - SWORD.x, z - SWORD.z) <= REACH;
}

/** What to do after a press at the sword: "wait" for the game's answer, "cancel" (it answered: its scene began, or
 *  Link left), or "switch" (no answer in ANSWER seconds: the age switched). */
export function afterPress(since: number, mode: string, near: boolean): "wait" | "cancel" | "switch" {
  if (mode !== "play" || !near) return "cancel";
  return since >= ANSWER ? "switch" : "wait";
}

let now = 0;
let wasDown = false;
let pressed: number | null = null;
let putBack: { age: string; asked: number; loaded: boolean; settled: number; next: number } | null = null;

/** Whether a map is the age's own (Market_Adult for "adult"): the age's flag is set before its map is loaded. */
export function ageMap(map: string | null, age: string): boolean {
  return !!map && map.includes(age === "adult" ? "_Adult" : "_Child");
}

function where(): { x: number; z: number } | null {
  try { const p = player.state()?.position; return p ? { x: p.x, z: p.z } : null; } catch { return null; }
}

function step(f: { dt: number }): void {
  now += f.dt;
  let st;
  try { st = state(); } catch { return; }
  if (putBack) {   // (after the switch: once the other age's map has settled in play, Link put at the sword)
    if (now - putBack.asked > 60) { log.warn("sword: Link not put back at the sword in a minute"); putBack = null; return; }
    if (st.loading) putBack.loaded = true;
    const settledIn = putBack.loaded && st.mode === "play" && !st.loading && ageMap(st.map, putBack.age) && !!st.map?.startsWith("Market");
    if (!settledIn) { putBack.settled = 0; return; }
    if (!putBack.settled) { putBack.settled = now; return; }
    // (the map's own arrival puts him at the Market's gate after the load: seen 2026-12-07, a put at once was undone.
    // So the map is given Go there's wait after a map change, then he is put, again each second until he stands there)
    if (now - putBack.settled < SETTLE_TRAVEL) return;
    const p = where();
    if (p && Math.hypot(p.x - PULL_SPOT.x, p.z - PULL_SPOT.z) < 1) {
      log.info(`sword: Link put back at the sword as ${putBack.age}`); putBack = null; return;
    }
    if (now >= putBack.next) { setPosition(PULL_SPOT); putBack.next = now + 1; }
    return;
  }
  let down = false;
  try { down = pad.state().buttons.a; } catch { /* (no controller read now) */ }
  const p = where();
  const near = !!p && atSword(st.map, p.x, p.z);
  if (down && !wasDown && pressed === null && st.mode === "play" && !st.loading && near) pressed = now;
  wasDown = down;
  if (pressed === null) return;
  const next = afterPress(now - pressed, st.mode, near);
  if (next === "wait") return;
  pressed = null;
  if (next === "cancel") return;
  const to = st.age === "adult" ? "child" : "adult";
  log.info(`sword: pressed at the sword with no answer from the game: ${to} by Longshot's age switch`);
  putBack = { age: to, asked: now, loaded: false, settled: 0, next: 0 };
  setAge(to).then((r) => { if (!r.done) { putBack = null; log.warn(`sword: the age switch was refused: ${r.why ?? "?"}`); } },
    (e) => { putBack = null; log.warn(`sword: the age switch was refused: ${e}`); });
}

/** Starts watching the sword (every seed: when the game answers the press itself, nothing is done). */
export function startSwordPull(): void {
  update.on(step);
  log.info("sword: a press at the Master Sword the game does not answer travels through time (Longshot's age switch)");
}
