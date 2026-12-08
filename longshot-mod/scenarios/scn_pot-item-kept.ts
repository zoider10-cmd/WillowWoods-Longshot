// A pot's item the game clears from the ground is put back where it lay (src/keep.ts, bug 249; the owner 2026-12-08, the
// Market's pot room: "Boss keys and other important items despawned"). A pot's falling pick-up (Item_Bottle_Fall, in the
// test copy's seed) is put down 8 m before Link, then taken away as the game would (actors.despawn), Link far from it;
// within a few seconds one lies there again.
// expect-log: keep: Item_Bottle_Fall put back where it lay
// within: 90
import { despawn, list, spawn } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { age, note, shot, until, wait, type Step } from "./scn_lib.ts";

const FILE = "Item_Bottle_Fall";
let at: [number, number, number] | null = null, err: string | null = null, spawned = false, firstKey: string | null = null;
const lying = () => (at ? list({ near: { position: { x: at[0], y: at[1], z: at[2] }, within: 3 }, limit: 64 }).filter((a) => a.file === FILE) : []);

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  wait(1),
  { say: "a pot's bottle put down 8 m before Link", start: () => {
    const p = player.state()?.position, y = player.state()?.rotation?.yaw ?? 0;
    if (!p) { err = "no Link"; return; }
    const r = (y * Math.PI) / 180;
    at = [p.x + Math.sin(r) * 8, p.y + 0.5, p.z + Math.cos(r) * 8];
    spawn({ type: FILE, position: { x: at[0], y: at[1], z: at[2] } })
      .then(() => { spawned = true; }, (e: unknown) => { err = `refused: ${e}`; });
  }, done: () => (err ? err : spawned && lying().length > 0), within: 10 },
  wait(3),
  shot("lying"),
  { say: "taken away as the game would", start: () => {
    const a = lying()[0];
    if (!a) { err = "not there"; return; }
    firstKey = a.key;
    if (!despawn(a.actor)) err = "despawn refused";
  }, done: () => (err ? err : !lying().some((a) => a.key === firstKey)), within: 5 },
  note("lying right after", () => lying().length),
  until("one lies there again", () => lying().some((a) => a.key !== firstKey), 15),
  wait(2),
  shot("put back"),
  note("lying after", () => lying().length),
];
export default steps;
