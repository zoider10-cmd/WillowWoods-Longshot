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
// - The tree's vine sheet (Land_LakeHrl_Tree_A_01): Link taken up to the tree's top, where the vines' climb ends (its Gold
//   Skulltula's place, as Go there puts him).
import { flags, state, update } from "longshot/game";
import { state as camera } from "longshot/camera";
import { animation, list } from "longshot/actors";
import player, { setPosition } from "longshot/player";
import log from "longshot/log";
import { goThere } from "./goto.ts";

type V = { x: number; y: number; z: number };

export const RING: V = { x: -183.79, y: 109.26, z: 497.06 };
export const TREE = { x: -195.08, z: 520.41, low: 131.3, high: 152.0 };   // (the trunk's axis, where the vines hang)
export const TREE_TOP: [number, number, number] = [-197.0, 150.3, 517.4];
export const GATE_FLAGS = ["HavePlayedEvent.Dm_WaterTemple_0000", "WaterTemple_EmitGatePillar"];
export const REACH: Record<string, number> = { Weapon_Range_Hookshot: 12, Weapon_Range_Longshot: 24 };
const RING_NEAR = 1.5;   // (metres between the aim's line and the ring's middle)
const TREE_NEAR = 3.0;
const SHOOT = "HookshotShoot";   // (Link's animation as the tip flies)   // (metres between the aim's line and the trunk's axis: the vines hang round it)

/** The distance from point p to the ray from o along d (d need not be unit); Infinity behind the ray's start. */
export function rayDistance(o: V, d: V, p: V): number {
  const len = Math.hypot(d.x, d.y, d.z);
  if (!len) return Infinity;
  const ux = d.x / len, uy = d.y / len, uz = d.z / len;
  const t = (p.x - o.x) * ux + (p.y - o.y) * uy + (p.z - o.z) * uz;
  if (t < 0) return Infinity;
  return Math.hypot(o.x + ux * t - p.x, o.y + uy * t - p.y, o.z + uz * t - p.z);
}

/** The distance from the ray to a vertical segment (x, z, from y low to high): the nearest of its points sampled. */
export function rayToUpright(o: V, d: V, x: number, z: number, low: number, high: number): number {
  let best = Infinity;
  for (let y = low; y <= high; y += 0.5) best = Math.min(best, rayDistance(o, d, { x, y, z }));
  return best;
}

/** What a shot along the aim hits of the two: "ring", "tree" or null. from: Link's place; reach: the weapon's. */
export function shotAt(o: V, d: V, from: V, reach: number): "ring" | "tree" | null {
  const far = (p: V) => Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z);
  if (far(RING) <= reach && rayDistance(o, d, RING) <= RING_NEAR) return "ring";
  const mid = { x: TREE.x, y: (TREE.low + TREE.high) / 2, z: TREE.z };
  if (far(mid) <= reach + 10 && rayToUpright(o, d, TREE.x, TREE.z, TREE.low, TREE.high) <= TREE_NEAR) return "tree";
  return null;
}

let out = false;     // (Link in a shot at the last look)
let frame = 0;
let climb = 0;       // (frames until Link is taken up the tree; 0: none)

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

function step(): void {
  frame++;
  if (climb && --climb === 0) {
    const ok = setPosition({ x: TREE_TOP[0], y: TREE_TOP[1], z: TREE_TOP[2] });
    log.info(`hookfix: the vines caught: Link taken up the tree${ok ? "" : " (refused)"}`);
  }
  const st = state();
  if (st.mode !== "play" || st.loading || !st.map?.startsWith("HyruleField")) { out = false; return; }
  const { weapon, shot } = shooting();
  const now = shot;
  if (now && !out && weapon) {
    const cam = camera(), p = player.state()?.position;
    if (cam && p) {
      const d = { x: cam.target.x - cam.position.x, y: cam.target.y - cam.position.y, z: cam.target.z - cam.position.z };
      const hit = shotAt(cam.position, d, p, REACH[weapon]);
      log.info(`hookfix: ${weapon} fired: the aim ${rayDistance(cam.position, d, RING).toFixed(1)} m from the ring, ${Math.hypot(RING.x - p.x, RING.y - p.y, RING.z - p.z).toFixed(1)} m away: ${hit ?? "neither"}`);
      if (hit === "ring") openGate();
      else if (hit === "tree" && st.age === "adult") climb = 20;   // (a third of a second: as the pull would take him)
    }
  }
  out = now;
}

/** Starts watching Link's shots at Lake Hylia. */
export function startHookfix(): void {
  update.on(step);
}
