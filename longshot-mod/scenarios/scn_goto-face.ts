// Go there turns Link to face the check (365b81d6, src/goto.ts): the Checks page's own goThere, for a check of Kokiri
// Forest whose thing (its chest, its pot) stands away from where Link is put; once put, his facing is the check's way.
// within: 120
import { list } from "longshot/actors";
import { state } from "longshot/game";
import { goThere, yawTo } from "./src/goto.ts";
import { age, note, skipIf, until, wait, type Step } from "./scn_lib.ts";

type Check = { name: string; folder: string; ages: string; at: [number, number, number]; face?: [number, number, number] };
const ALL = {{checks}} as Check[];
const C = ALL.find((c) => c.folder === "KokiriForest" && c.ages.includes("C") && c.face && Math.hypot(c.face[0] - c.at[0], c.face[2] - c.at[2]) > 1);
const want = C ? yawTo(C.at, C.face!) : null;
const yaw = (): number | null => list({ type: "Player", limit: 1 })[0]?.rotation?.yaw ?? null;
const off = (): number => { const y = yaw(); if (y === null || want === null) return 999; return Math.abs((((y - want) % 360) + 540) % 360 - 180); };
let started = false;

const steps: Step[] = C ? [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  wait(9),   // (one teleport each 8 s: a scenario before it in the same game may have just made one, the overnight run 2026-12-09)
  note("the check", () => C.name),
  note("the facing wanted", () => want),
  { say: "Go there (the Checks page's)", done: () => {
      if (!started) { started = true; goThere({ name: C.name, folder: C.folder, ages: C.ages, at: C.at, face: C.face }); }
      return true; } },
  until("Link put at the check", () => { const p = list({ type: "Player", limit: 1 })[0]?.position; return !!p && Math.hypot(p.x - C.at[0], p.z - C.at[2]) < 1.5; }, 40),
  wait(1),
  note("his facing", () => yaw()),
  until("facing the check (within 25 degrees)", () => off() <= 25 || `off by ${off().toFixed(0)}`, 5),
] : [skipIf("no Kokiri Forest check with a place to face", () => true)];
export default steps;
