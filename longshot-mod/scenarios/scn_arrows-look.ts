// How the game's own arrows look as they lie (src/spin.ts WORLD; the owner 2026-12-08 in the Market guard house: a
// pot's arrows lay flat, hard to see, "i want them to stand up and rotate"). A pot's arrows are the game's own pick-up,
// Obj_ArrowBundle_Medium, and the game drops them only when it counts Link as able to use them (given the Bow, a quiver
// and no arrows in the test copy, a pot still gave a green rupee): so one is put down 2 m before Link here instead, and
// pictured twice, after it has landed.
// expect-log: spin: a pot's item turns as it lies
// within: 90
import { info, list, pose, spawn } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { age, look, note, release, shot, until, wait, type Step } from "./scn_lib.ts";

let err: string | null = null;
let spawned = false;
const found = () => { const p = player.state()?.position; return p ? list({ near: { position: p, within: 6 }, limit: 64 }).find((a) => a.file === "Obj_ArrowBundle_Medium") : undefined; };
const now = () => { const a = found(); return a ? info(a.actor) : null; };

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  wait(2),
  { say: "arrows put down 2 m before Link", start: () => {
    const p = player.state()?.position, y = player.state()?.rotation?.yaw ?? 0;
    if (!p) { err = "no Link"; return; }
    const r = (y * Math.PI) / 180;
    spawn({ type: "Obj_ArrowBundle_Medium", position: { x: p.x + Math.sin(r) * 2, y: p.y + 0.5, z: p.z + Math.cos(r) * 2 } })
      .then(() => { spawned = true; }, (e: unknown) => { err = `refused: ${e}`; });
  }, done: () => (err ? err : spawned && !!found()), within: 10 },
  wait(3),
  look(() => { const p = now()?.position; return p ? [p.x, p.y + 0.3, p.z] : null; }, "the arrows", 1.8, 0.8),   // (from the side, a little over)
  wait(0.7),
  shot("side-1"), wait(0.25), shot("side-2"), wait(0.25), shot("side-3"), wait(0.25), shot("side-4"),
  wait(0.7),
  release(),
  note("its model's root", () => { const a = found(); const b = a ? pose(a.actor) : null; return b && b[0] ? JSON.stringify(b[0]).slice(0, 220) : null; }),
  note("rotation", () => JSON.stringify(now()?.rotation ?? null)),
  note("near it", () => { const p = now()?.position; return p ? list({ near: { position: p, within: 0.5 }, limit: 8 }).map((a) => a.file).join(", ") : null; }),
];
export default steps;
