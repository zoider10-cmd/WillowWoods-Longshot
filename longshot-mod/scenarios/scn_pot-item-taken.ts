// A pot's item Link picks up is not put back (src/keep.ts, bug 249: only one the game clears away is). A pot's falling
// pick-up (Item_Bottle_Fall) is put down 3 m before Link, Link put beside it, and it is taken away as a pick-up takes it
// (actors.despawn: the runner cannot walk Link into it); after the wait none lies there again.
// within: 120
import { despawn, list, spawn } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { age, put, shot, until, wait, type Step } from "./scn_lib.ts";

const FILE = "Item_Bottle_Fall";
let at: [number, number, number] | null = null, err: string | null = null, spawned = false;
const lying = () => (at ? list({ near: { position: { x: at[0], y: at[1], z: at[2] }, within: 4 }, limit: 64 }).filter((a) => a.file === FILE) : []);

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  wait(1),
  { say: "a pot's bottle put down 3 m before Link", start: () => {
    const p = player.state()?.position, y = player.state()?.rotation?.yaw ?? 0;
    if (!p) { err = "no Link"; return; }
    const r = (y * Math.PI) / 180;
    at = [p.x + Math.sin(r) * 3, p.y + 0.5, p.z + Math.cos(r) * 3];
    spawn({ type: FILE, position: { x: at[0], y: at[1], z: at[2] } })
      .then(() => { spawned = true; }, (e: unknown) => { err = `refused: ${e}`; });
  }, done: () => (err ? err : spawned && lying().length > 0), within: 10 },
  wait(3),
  put(() => { const p = lying()[0]?.position; return p ? [p.x + 1, p.y + 0.2, p.z] : null; }, "Link put beside the bottle"),
  { say: "taken away with Link at it", start: () => { const a = lying()[0]; if (!a || !despawn(a.actor)) err = "not taken"; },
    done: () => (err ? err : lying().length === 0), within: 5 },
  wait(8),
  shot("after"),
  { say: "none lies there again", done: () => lying().length === 0, within: 1 },
];
export default steps;
