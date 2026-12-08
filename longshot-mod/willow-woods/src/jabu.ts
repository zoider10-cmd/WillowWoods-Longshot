// Jabu-Jabu as an adult (rando_jabu_adult, Willow Woods's bug 200; the owner's ask 2026-12-03): the adult's Zora's
// Fountain has no Jabu-Jabu, so the seed maker leaves a mark where his mouth would be (tools/rando/rando_seed.py
// jabu_adult_door, a fountain pillar's copy at JABU_DOOR) and the tentacles inside take the Bow and the Hookshot. Willow
// Woods's game code sent an adult who stands on the mark into the belly, and an adult who walks back to the belly's
// entrance wall out to the adult's fountain, put by the mark (host/hos_main.c oot_jabu_adult). Here the same, by
// Longshot's world travel (the way in: InsideJabuJabuBelly's own start point, seen 2026-12-07 at -0.2 90.1 -1.5) and
// goto.ts's goThere (the way out: the adult's fountain, then Link put at JABU_OUT; tried by hand 2026-12-07, he stood at
// 10.0 103.2 -24.5). Looked at once a second, in play with no map loading. A child is never sent: his door is the mouth.
// Only for a seed with the setting (seed_to_mod.py: jabu_adult.txt beside the seed).

import { state, update } from "longshot/game";
import player from "longshot/player";
import { travel } from "longshot/world";
import log from "longshot/log";
import { goThere, inFolder } from "./goto.ts";

type V = readonly [number, number, number];
export const JABU_DOOR: V = [14.0, 103.25, -24.5];   // (rando_seed.py JABU_ADULT_DOOR)
export const JABU_OUT: V = [10.0, 103.3, -24.5];     // (rando_seed.py JABU_ADULT_OUT)
export const ARM = 3.5;      // (metres from the mark he stands before the door is armed: OOT_JABU_ARM)
export const NEAR = 1.5;     // (metres from the mark that send him: OOT_JABU_NEAR)
const BELLY = "InsideJabuJabuBelly";
const FOUNTAIN = "ZoraFountain";
const EVERY = 1;             // (seconds between two looks, as Willow Woods's)
const RESEND = 9;            // (seconds before another send: Longshot's travel allows one each 8 s)

/** What a look decides; the state carried from look to look. */
export interface Jabu { map: string | null; armed: boolean; inside: number; leaving: number }
export const fresh = (): Jabu => ({ map: null, armed: false, inside: 0, leaving: 0 });

/** One look at the adult's fountain: "in" when he stands on the mark, once armed by standing ARM away from it. */
export function fountainLook(s: Jabu, at: V): { s: Jabu; send?: "in" } {
  const away = Math.hypot(at[0] - JABU_DOOR[0], at[1] - JABU_DOOR[1], at[2] - JABU_DOOR[2]);
  const armed = s.armed || away > ARM;
  if (armed && away <= NEAR) return { s: { ...s, armed: false }, send: "in" };
  return { s: { ...s, armed } };
}

/** Whether Link is at the wall behind the belly's entrance (its start point is at z -1.5, the wall stops him at -7.6). */
export function atWall(at: V): boolean {
  return Math.abs(at[0] + 0.4) < 3 && Math.abs(at[1] - 90.2) < 3 && at[2] < -7 && at[2] > -12;
}

/** One look in the belly: armed once he has stood in from the wall (z above -4) three looks in a row (the belly's first
 *  scene leaves him at the wall: Willow Woods sent him out after it with one look, the owner 2026-12-03), and "out"
 *  after two looks in a row at the wall once armed. */
export function bellyLook(s: Jabu, at: V): { s: Jabu; send?: "out" } {
  const inside = at[2] > -4 ? s.inside + 1 : 0;
  const armed = s.armed || inside >= 3;
  const leaving = armed && atWall(at) ? s.leaving + 1 : 0;
  if (leaving >= 2) return { s: { ...s, inside, armed, leaving: 0 }, send: "out" };
  return { s: { ...s, inside, armed, leaving } };
}

/** One look anywhere: a new map starts it afresh; an adult in the adult's fountain or the belly is looked at. */
export function look(s: Jabu, map: string | null, age: string | null, at: V | null): { s: Jabu; send?: "in" | "out" } {
  if (map !== s.map) s = { ...fresh(), map };
  if (!map || age !== "adult" || !at) return { s };
  if (inFolder(map, FOUNTAIN) && map.includes("_Adult")) return fountainLook(s, at);
  if (inFolder(map, BELLY)) return bellyLook(s, at);
  return { s };
}

let s = fresh();
let since = 0;
let sent = -RESEND;
let now = 0;

function step(f: { dt: number }): void {
  now += f?.dt ?? 1 / 60;
  if (now - since < EVERY) return;
  since = now;
  let st;
  try { st = state(); } catch { return; }
  if (st.mode !== "play" || st.loading) return;
  const p = player.state()?.position;
  const r = look(s, st.map, st.age, p ? [p.x, p.y, p.z] : null);
  s = r.s;
  if (!r.send || now - sent < RESEND) return;
  sent = now;
  const where = p ? `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}` : "?";
  if (r.send === "in") {
    log.info(`jabu: an adult on the fountain's mark (${where}): sent into Jabu-Jabu's belly`);
    travel(BELLY).then((t) => { if (!t.done) log.warn(`jabu: not sent in: ${t.why ?? "the game said no"}`); },
      (e) => log.warn(`jabu: not sent in: ${e}`));
  } else {
    log.info(`jabu: an adult at the belly's entrance (${where}): sent out to the adult's fountain`);
    goThere({ name: "Jabu-Jabu's door", folder: FOUNTAIN, ages: "A", at: [...JABU_OUT] }, { travel: true, words: "Out of Jabu-Jabu's belly." });
  }
}

/** Starts it for a seed with Jabu-Jabu as an adult. */
export function startJabu(): void {
  update.on(step);
  log.info("jabu: an adult goes into Jabu-Jabu's belly by the mark on the fountain's ice");
}
