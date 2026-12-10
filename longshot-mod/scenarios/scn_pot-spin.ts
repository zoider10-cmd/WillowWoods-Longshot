// (Written for the test seed 1790722969, whose Pot #37 held the Boss Key; since 2026-12-10 its pin makes a seed with the
//  Boomerang there, a unique item, so a falling pick-up: the overnight run found the pot holding sticks)
// pins: Dodongo's Cavern: Pot #37 = Item_Boomerang
// A pot's item turns as it lies (src/spin.ts, bug 211; the owner 2026-12-08: a skull token from a pot didn't move): Link
// taken to Dodongo's Cavern's Pot #37 (the test copy's seed: the Boss Key, a falling pick-up "<item>_Fall"; Kokiri
// Forest's Pot #2 put him on the bridge, whose way out to Hyrule Field took him away), the pot
// hit until it breaks (actors.damage), and the pick-up's yaw looked at twice, a second apart: it has turned.
// expect-log: spin: a pot's item turns as it lies
// within: 120
import { damage, info, list } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { age, go, look, note, pressUntil, put, release, shot, until, wait, type Step } from "./scn_lib.ts";

const C = ({{checks}} as { id: string; folder: string; at: [number, number, number]; potActor?: string }[]).find((c) => c.id === "1c62c44ebf9ada5e")!;
const me = () => list({ type: "Player", limit: 1 })[0];
const nearLink = (within: number) => {
  const p = player.state()?.position;
  return p ? list({ near: { position: p, within }, nearest: true, limit: 128 }) : [];
};
const pot = () => nearLink(6).find((a) => a.file === C.potActor);
const fall = () => nearLink(12).find((a) => /_Fall$/.test(a.file));
let yaw: number | null = null;
let was: { x: number; y: number; z: number } | null = null;
const where = () => { const f = fall(); return f ? info(f.actor)?.position ?? null : null; };
const yawNow = (): number | null => { const f = fall(); return f ? info(f.actor)?.rotation?.yaw ?? null : null; };

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  go("Dodongo's Cavern, Pot #37", C.folder, C.at, "CA"),
  wait(2),
  pressUntil("in play again (a scene on the way pressed through)", ["A"], () => state().mode === "play" && !state().loading, 1.5, 60),
  until("its pot found", () => !!pot(), 10),
  put([C.at[0] + 3.5, C.at[1] + 0.5, C.at[2] + 1], "Link stepped 3 m from the pot (its item falls where it broke, not on him)"),
  wait(1),
  { say: "the pot hit until it breaks", done: () => {
    const p = pot(), m = me();
    if (!p) return true;
    if (m) damage(p.actor, 10, m.actor);
    return false;
  }, within: 15 },
  until("its item lying (a falling pick-up)", () => !!fall(), 10),
  wait(3),
  note("what lies there", () => fall()?.file),
  { say: "its yaw and place read", done: () => { yaw = yawNow(); was = where(); return yaw !== null && was !== null; }, within: 5 },
  wait(1),
  look(() => { const f = fall(); return f ? [f.position!.x, f.position!.y, f.position!.z] : null; }, "the pot's item"),
  wait(1),
  shot("lying"),
  wait(0.5),
  shot("lying-later"),
  release(),
  until("it has turned", () => { const y = yawNow(); return y !== null && yaw !== null && Math.abs(((y - yaw + 540) % 360) - 180) > 20; }, 5),
  note("how far it moved meanwhile (m)", () => { const p = where(); return p && was ? +Math.hypot(p.x - was.x, p.z - was.z).toFixed(2) : null; }),
  until("it stayed where it lay (under 0.3 m)", () => { const p = where(); return !!p && !!was && Math.hypot(p.x - was.x, p.z - was.z) < 0.3; }, 2),
];
export default steps;
