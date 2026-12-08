// A pot's item turns as it lies (bug 211; the owner 2026-12-08 on the Longshot port: "skull token from a pot doesnt move").
// A pot of the seed drops a falling pick-up of its own (tools/rando/rando_seed.py POT_FALL_AS, "<item>_Fall"): the
// token's pick-up on the green rupee's falling body, so it lands where the pot broke. It loses the token's own turn (its
// pose plays where the body stays put), and lies still, a bottle on its side. Here each such actor near Link is stood up
// and turned about the up axis each frame (actors.setRotation: a physics object's body takes it), as a Gold Skulltula's
// drop turns. Looked for every LOOK frames, near Link only.

import { list, setRotation, type Actor } from "longshot/actors";
import { state, update } from "longshot/game";
import player from "longshot/player";
import log from "longshot/log";

export const FALL = /_Fall$/;
export const TURN = 120;        // (degrees a second: about a Gold Skulltula drop's)
const LOOK = 30;                // (frames between two looks for them)
const NEAR = 30;                // (metres around Link)

export const SKULL = /^Enemy_Skulltula_Gold/;
export const ITEM = /^(Item|Weapon|Armor|TBox)_/;
const DROP_NEAR = 3;            // (metres from where the Skulltula was)
const DROP_FOR = 10;            // (seconds after it went)
const LINK_NEAR = 1.2;          // (metres: what Link holds is this close)

type V = { x: number; y: number; z: number };
const dist = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Whether an actor first seen at `at` is a Skulltula's drop: an item by its file, near a spot a Skulltula left (each
 *  with the frames since), not at Link's hands, and new (never seen before this look). */
export function isSkullDrop(file: string, at: V | null, link: V | null, spots: readonly { at: V; ago: number }[], isNew: boolean): boolean {
  if (!isNew || !at || !ITEM.test(file)) return false;
  if (link && dist(at, link) < LINK_NEAR) return false;
  return spots.some((s) => s.ago <= DROP_FOR * 60 && dist(at, s.at) <= DROP_NEAR);
}

/** Whether an actor's file is a pot's falling pick-up. */
export function isFall(file: string | null | undefined): boolean {
  return FALL.test(file ?? "");
}

/** Its yaw after dt seconds: turned TURN a second, kept within 0..360. */
export function nextYaw(yaw: number, dt: number): number {
  return (yaw + TURN * dt) % 360;
}

let spinning = new Map<string, { actor: Actor; yaw: number }>();
let frame = 0;
let told = false;
let toldSkull = false;
let skulls = new Map<string, V>();                 // (Gold Skulltulas seen at the last look: where)
let spots: { at: V; frame: number }[] = [];        // (where one went, and when)
let seen = new Set<string>();                      // (every actor seen near Link since the map was entered)

function step(f: { dt: number }): void {
  frame++;
  let st;
  try { st = state(); } catch { return; }
  if (st.mode !== "play" || st.loading) {
    if (spinning.size) spinning = new Map();
    if (st.loading) { skulls = new Map(); spots = []; seen = new Set(); }
    return;
  }
  if (frame % LOOK === 0) {
    const at = player.state()?.position;
    if (at) {
      let near: readonly { actor: Actor; key: string; file: string; position?: V | null }[] = [];
      try { near = list({ near: { position: at, within: NEAR }, limit: 256 }); } catch { near = []; }
      const first = seen.size === 0;   // (the first look in a map: everything there is old)
      const skullsNow = new Map<string, V>();
      for (const a of near) if (SKULL.test(a.file) && a.position) skullsNow.set(a.key, a.position);
      for (const [key, where] of skulls) if (!skullsNow.has(key)) spots.push({ at: where, frame });
      skulls = skullsNow;
      spots = spots.filter((s) => frame - s.frame <= DROP_FOR * 60);
      const ago = spots.map((s) => ({ at: s.at, ago: frame - s.frame }));
      const now = new Map<string, { actor: Actor; yaw: number }>();
      for (const a of near) {
        const kept = spinning.get(a.key);
        if (isFall(a.file) || kept) { now.set(a.key, kept ?? { actor: a.actor, yaw: 0 }); continue; }
        if (isSkullDrop(a.file, a.position ?? null, at, ago, !first && !seen.has(a.key))) {
          now.set(a.key, { actor: a.actor, yaw: 0 });
          if (!toldSkull) { toldSkull = true; log.info(`spin: a Gold Skulltula's item turns as it hangs (${a.file})`); }
        }
      }
      for (const a of near) seen.add(a.key);
      const falls = near.filter((a) => isFall(a.file)).map((a) => a.file);
      if (falls.length && !told) { told = true; log.info(`spin: a pot's item turns as it lies (${falls.join(", ")})`); }
      spinning = now;
    }
  }
  const dt = f?.dt ?? 1 / 60;
  for (const [key, s] of spinning) {
    s.yaw = nextYaw(s.yaw, dt);
    let ok = false;
    try { ok = setRotation(s.actor, { yaw: s.yaw, pitch: 0, roll: 0 }); } catch { ok = false; }
    if (!ok) spinning.delete(key);   // (gone: taken, or out of play)
  }
}

/** Starts it (every seed: a pot's item is a falling pick-up whatever the settings). */
export function startSpin(): void {
  update.on(step);
}
