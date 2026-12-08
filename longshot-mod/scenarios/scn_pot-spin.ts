// A pot's item turns as it lies (src/spin.ts, bug 211; the owner 2026-12-08: a skull token from a pot didn't move): Link
// taken to Kokiri Forest's Pot #2 (the test copy's seed: the Goron's Bracelet, a falling pick-up "<item>_Fall"), the pot
// hit until it breaks (actors.damage), and the pick-up's yaw looked at twice, a second apart: it has turned.
// expect-log: spin: a pot's item turns as it lies
// within: 120
import { damage, info, list } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { age, go, note, until, wait, type Step } from "./scn_lib.ts";

const C = ({{checks}} as { id: string; folder: string; at: [number, number, number]; potActor?: string }[]).find((c) => c.id === "1d421e6b5b0a8785")!;
const me = () => list({ type: "Player", limit: 1 })[0];
const nearLink = (within: number) => {
  const p = player.state()?.position;
  return p ? list({ near: { position: p, within }, nearest: true, limit: 128 }) : [];
};
const pot = () => nearLink(6).find((a) => a.file === C.potActor);
const fall = () => nearLink(12).find((a) => /_Fall$/.test(a.file));
let yaw: number | null = null;
const yawNow = (): number | null => { const f = fall(); return f ? info(f.actor)?.rotation?.yaw ?? null : null; };

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  go("Kokiri Forest, Pot #2", C.folder, C.at, "CA"),
  wait(2),
  until("its pot found", () => !!pot(), 10),
  { say: "the pot hit until it breaks", done: () => {
    const p = pot(), m = me();
    if (!p) return true;
    if (m) damage(p.actor, 10, m.actor);
    return false;
  }, within: 15 },
  until("its item lying (a falling pick-up)", () => !!fall(), 10),
  wait(3),
  note("what lies there", () => fall()?.file),
  { say: "its yaw read", done: () => { yaw = yawNow(); return yaw !== null; }, within: 5 },
  wait(1),
  until("it has turned", () => { const y = yawNow(); return y !== null && yaw !== null && Math.abs(((y - yaw + 540) % 360) - 180) > 20; }, 5),
];
export default steps;
