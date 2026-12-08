// Health bars from Link's own sword (the owner, 2026-12-07: "health bars dont seem to work"): a Deku Baba and a
// Skulltula made before him, B pressed (his sword) a few times; each hit the mod sees is in the log (health bars: ...
// hit for), and a bar's line when one is made. A picture at the end.
// within: 120
import { list, spawn } from "longshot/actors";
import player from "longshot/player";
import { state } from "longshot/game";
import { note, press, until, wait, type Step } from "./scn_lib.ts";

const keys: string[] = [];
let asked = false;
const me = () => list({ type: "Player", limit: 1 })[0];
const lives = (): string => keys.map((k) => { const a = list({ key: k })[0]; return a ? `${a.type} ${a.life} of ${a.maxLife}` : `${k} gone`; }).join("; ");

const steps: Step[] = [
  until("in play", () => state().mode === "play" && !state().loading, 30),
  { say: "a Deku Baba and a Skulltula made before Link", done: () => {
      if (!asked) {
        asked = true;
        const p = player.state()?.position, y = ((me()?.rotation?.yaw ?? 0) * Math.PI) / 180;
        if (!p) return "no Link";
        for (const [type, d] of [["Enemy_Dekubaba", 3.5], ["Enemy_Skulltula", 5.5]] as const)
          void spawn({ type, position: { x: p.x + Math.sin(y) * d, y: p.y, z: p.z + Math.cos(y) * d } }).then((k) => { keys.push(k ?? `${type}: not made`); });
      }
      return keys.length === 2; }, within: 25 },
  wait(3),
  note("their lives", lives),
  press("B"), wait(1), press("B"), wait(1), press("B"), wait(1),
  note("their lives after three swings", lives),
  press("B"), wait(1), press("B"), wait(2),
  note("their lives after five", lives),
];
export default steps;
