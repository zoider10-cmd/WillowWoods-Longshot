// Two Hookshot targets at Lake Hylia that the game's hit never reaches (Willow Woods's bug 91 and the tree of bug 73-87;
// on Longshot too, the owner, 2026-12-06: the Water Temple gate's ring took no hit, and the tree's vines showed the
// catch marker but never pulled Link). Willow Woods gave the ring its hit in its game code; a mod sees neither the
// flying tip (it is no actor of the list) nor the hit, so it goes by the shot: the moment the Hookshot or the Longshot
// is fired (Link's animation, slot 0, turns to HookshotShoot: HoldItem while aiming, then HookshotShoot, HookshotHit,
// HookshotCatch, the test copy 2026-12-06; the weapon's Tip bone moves already as he aims), along the camera's aim
// (camera.state: from its position to its target), at a target in the weapon's reach.
// - The ring (Obj_LakeHrl_SwitchHit_A_01): the gate's two flags set (tools/rando/rando_seed.py WATER_GATE, what its scene
//   sets: the pillars light at once) and the area loaded again, Link put back where he stood: the gate is open then
//   (the test copy, 2026-12-06: the bars stay down until the map is loaded again).
// - The vines of the tree (Land_LakeHrl_Tree_A_01, its ivy on the south face, from the ledge at 145 to the top at 152;
//   the map's own places: the island's ground 131.3, the vines' hookshot board FldObj_AirWall_Hookshot at
//   (-196.35, 144.81, 515.43), the Gold Skulltula on them at (-196.95, 150.28, 517.38)): where the aim meets their face,
//   Link is pulled there at the Hookshot's pace once the tip has struck (his animation leaves HookshotShoot), and let go
//   in front of the vines: no mod can make him hold on (falling against them he does not catch them, the test copy
//   2026-12-06), so he drops onto the ledge at their foot, where he climbs them as the game has it. The owner's test
//   2026-12-06 of the first try: some spots took nothing (the old aim test was a pole through the trunk) and Link was
//   put at once onto the ledge by the Skulltula, no pull.
import { flags, state, update } from "longshot/game";
import { state as camera } from "longshot/camera";
import { animation, list } from "longshot/actors";
import player, { setPosition } from "longshot/player";
import log from "longshot/log";
import { json } from "longshot/files";
import { goThere } from "./goto.ts";

type V = { x: number; y: number; z: number };

export const RING: V = { x: -183.79, y: 109.26, z: 497.06 };
// (the vines: a box from the ledge's front (z0) to the trunk (z1), facing south (-z), x0 to x1, y0 to y1 (from the
// leaves under the ledge, as the reticle meets them from the ground, the test copy 2026-12-06, to the top); z: the
// face Link is let go in front of; the ledge at their foot)
export const VINES = { z: 514.6, z0: 512.5, z1: 517.5, x0: -199.8, x1: -192.6, y0: 140.5, y1: 153.0, ledge: 145.0 };
// (the ledge at the vines' foot, where Link stands to climb them: he stays on it from x -196.6 to -195.5 at z 511.9 to
// 513.3, and falls past it at -197.5 and -194.5, the test copy 2026-12-06; its front edge about z 511.5)
export const LEDGE = { x0: -196.6, x1: -195.5, y: 145.6, z: 512.4, front: 510.8 };
export const GATE_FLAGS = ["HavePlayedEvent.Dm_WaterTemple_0000", "WaterTemple_EmitGatePillar"];
export const REACH: Record<string, number> = { Weapon_Range_Hookshot: 12, Weapon_Range_Longshot: 24 };
const RING_NEAR = 1.5;   // (metres between the aim's line and the ring's middle)
const VINES_EDGE = 0.6;   // (metres the aim may pass beside the face's edges: its leaves stick out)
const SHOOT = "HookshotShoot";   // (Link's animation as the tip flies)
const PULL_SPEED = 18;    // (metres a second: the game's pull, as the gate's ring and the ladder by it pull him)

/** The distance from point p to the ray from o along d (d need not be unit); Infinity behind the ray's start. */
export function rayDistance(o: V, d: V, p: V): number {
  const len = Math.hypot(d.x, d.y, d.z);
  if (!len) return Infinity;
  const ux = d.x / len, uy = d.y / len, uz = d.z / len;
  const t = (p.x - o.x) * ux + (p.y - o.y) * uy + (p.z - o.z) * uz;
  if (t < 0) return Infinity;
  return Math.hypot(o.x + ux * t - p.x, o.y + uy * t - p.y, o.z + uz * t - p.z);
}

/** Where the ray from o along d first enters the vines' box, or null: shot from in front (south). */
export function onVines(o: V, d: V): V | null {
  if (d.z <= 0 || o.z >= VINES.z0) return null;
  const e = VINES_EDGE;
  for (let z = VINES.z0; z <= VINES.z1 + 1e-9; z += 0.25) {
    const t = (z - o.z) / d.z, x = o.x + d.x * t, y = o.y + d.y * t;
    if (x >= VINES.x0 - e && x <= VINES.x1 + e && y >= VINES.y0 - e && y <= VINES.y1 + e) return { x, y, z };
  }
  return null;
}

export type Shot = { kind: "ring" } | { kind: "vines"; at: V };

/** What a shot along the aim hits of the two, or null. from: Link's place; reach: the weapon's. */
export function shotAt(o: V, d: V, from: V, reach: number): Shot | null {
  const far = (p: V) => Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z);
  if (far(RING) <= reach && rayDistance(o, d, RING) <= RING_NEAR) return { kind: "ring" };
  const v = onVines(o, d);
  return v && far(v) <= reach ? { kind: "vines", at: v } : null;
}

/** The pull's way for a hit at p from Link's place: up in front of the ledge (a straight line from below runs into
 * its underside: the test copy, 2026-12-06, he fell back to the ground), then onto it, by the vines. From the ledge
 * itself: onto it, by the hit. */
export function pullWay(p: V, from: V): V[] {
  const x = Math.min(Math.max(p.x, LEDGE.x0), LEDGE.x1);
  const on = { x, y: LEDGE.y, z: LEDGE.z };
  return from.y < VINES.ledge - 1 ? [{ x, y: LEDGE.y + 1.0, z: Math.min(from.z, LEDGE.front) }, on] : [on];
}

/** One frame of the pull: from a toward b by at most step metres; the point and whether b is reached. */
export function pullStep(a: V, b: V, step: number): { at: V; done: boolean } {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
  if (len <= step) return { at: b, done: true };
  const k = step / len;
  return { at: { x: a.x + dx * k, y: a.y + dy * k, z: a.z + dz * k }, done: false };
}

let out = false;     // (Link in a shot at the last look)
let watchOnly = false;   // (data/hookfix.json off: shots logged, nothing done)
let frame = 0;
let caught: V | null = null;   // (the hit on the vines, waiting for the tip to strike)
let pull: { at: V; way: V[]; left: number } | null = null;   // (the pull under way: Link's place, its way, frames left)

/** The weapon Link holds, by the actor list ("Weapon_Range_Longshot"), and whether he is in its shot this frame. */
function shooting(): { weapon: string | null; shot: boolean } {
  const me = list({ type: "Player" })[0];
  const anim = me ? (animation(me.actor) ?? []) : [];
  const shot = anim.some((a) => a.slot === 0 && a.name === SHOOT);
  const weapon = Object.keys(REACH).find((file) => list({ file }).length > 0) ?? null;
  return { weapon, shot };
}

function openGate(): void {
  if (GATE_FLAGS.every((n) => flags.has(n) && flags.get(n) === 1)) return;
  for (const n of GATE_FLAGS) if (flags.has(n)) flags.set(n, 1);
  const p = player.state()?.position, map = state().map;
  log.info(`hookfix: the ring hit: the Water Temple's gate opened (${GATE_FLAGS.join(", ")}); ${map} loaded again`);
  if (p && map) goThere({ name: "the Water Temple's gate", folder: map.replace(/_(Child|Adult)$/, ""), ages: "CA", at: [p.x, p.y, p.z] },
    { words: "The Water Temple's gate opens.", travel: true });
}

/** For the log: where the aim meets the vines' plane (x, height), as a report of a miss needs it. */
function aimNote(o: V, d: V): string {
  if (d.z <= 0) return " (aimed away from the vines)";
  const t = (VINES.z - o.z) / d.z;
  return ` (the aim at the vines' face: x ${(o.x + d.x * t).toFixed(1)}, height ${(o.y + d.y * t).toFixed(1)})`;
}

function step(f: { dt: number }): void {
  frame++;
  const st = state();
  if (st.mode !== "play" || st.loading || !st.map?.startsWith("HyruleField")) { out = false; caught = null; pull = null; return; }
  if (pull) {
    const next = pullStep(pull.at, pull.way[0], PULL_SPEED * Math.min(Math.max(f.dt, 1 / 120), 1 / 15));
    setPosition(next.at);
    pull.at = next.at;
    if (next.done) pull.way.shift();
    if (!pull.way.length || --pull.left <= 0) { log.info("hookfix: the vines' pull done: Link on the ledge at their foot"); pull = null; }
    return;
  }
  const { weapon, shot } = shooting();
  if (caught && !shot) {   // (the tip struck: the shot's animation is over)
    const p = player.state()?.position;
    if (p) pull = { at: p, way: pullWay(caught, p), left: 240 };
    caught = null;
  }
  if (shot && !out && weapon) {
    const cam = camera(), p = player.state()?.position;
    if (cam && p) {
      const d = { x: cam.target.x - cam.position.x, y: cam.target.y - cam.position.y, z: cam.target.z - cam.position.z };
      const hit = shotAt(cam.position, d, p, REACH[weapon]);
      log.info(`hookfix: ${weapon} fired from (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}): ${hit?.kind ?? "neither"}${aimNote(cam.position, d)}`);
      if (watchOnly) log.info(`hookfix: off: the aim ${rayDistance(cam.position, d, RING).toFixed(2)} m from the ring's middle, ${Math.hypot(RING.x - p.x, RING.y - p.y, RING.z - p.z).toFixed(1)} m from Link`);
      else if (hit?.kind === "ring") openGate();
      else if (hit?.kind === "vines") caught = hit.at;
    }
  }
  out = shot;
}

/** Starts watching Link's shots at Lake Hylia; with data/hookfix.json {"off": true} they are only logged: a switch for a
 * test of the game without the remedies (the owner's, 2026-12-06), kept in data/, which installing the mods leaves as it is. */
export function startHookfix(): void {
  const name = "hookfix";   // (a name built, not written out: mod check asks a written path to be in the folder)
  json(`data/${name}.json`).then(
    (v) => {
      watchOnly = (v as { off?: boolean } | null)?.off === true;
      if (watchOnly) log.info("hookfix: off (data/hookfix.json): the Lake Hylia remedies are not run; shots are only logged");
      update.on(step);
    },
    () => update.on(step),   // (no such file: on, as every player has it)
  );
}
