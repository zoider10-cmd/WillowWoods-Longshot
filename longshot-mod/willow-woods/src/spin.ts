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

function step(f: { dt: number }): void {
  frame++;
  let st;
  try { st = state(); } catch { return; }
  if (st.mode !== "play" || st.loading) { if (spinning.size) spinning = new Map(); return; }
  if (frame % LOOK === 0) {
    const at = player.state()?.position;
    if (at) {
      let near: readonly { actor: Actor; key: string; file: string }[] = [];
      try { near = list({ near: { position: at, within: NEAR }, limit: 256 }); } catch { near = []; }
      const now = new Map<string, { actor: Actor; yaw: number }>();
      for (const a of near) if (isFall(a.file)) now.set(a.key, spinning.get(a.key) ?? { actor: a.actor, yaw: 0 });
      if (now.size && !told) { told = true; log.info(`spin: a pot's item turns as it lies (${[...near].filter((a) => isFall(a.file)).map((a) => a.file).join(", ")})`); }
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
