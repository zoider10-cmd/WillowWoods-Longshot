// Health bars (f6723712, src/health.ts): a Deku Baba made beside Link and hit by him (actors.damage, a quarter
// heart): a bar over it, said in the log; the picture at the end shows it.
// expect-log: health bars: a bar over Enemy_Dekubaba
// within: 120
import { damage, list, spawn } from "longshot/actors";
import player from "longshot/player";
import { state } from "longshot/game";
import { note, until, wait, type Step } from "./scn_lib.ts";

let key: string | null = null;
let asked = false;
const me = () => list({ type: "Player", limit: 1 })[0];
const baba = () => (key ? list({ key })[0] : undefined);

const steps: Step[] = [
  until("in play", () => state().mode === "play" && !state().loading, 30),
  { say: "a Deku Baba made 3 m before Link", done: () => {
      if (!asked) {
        asked = true;
        const p = player.state()?.position, y = ((me()?.rotation?.yaw ?? 0) * Math.PI) / 180;
        if (!p) return "no Link";
        void spawn({ type: "Enemy_Dekubaba", position: { x: p.x + Math.sin(y) * 3, y: p.y, z: p.z + Math.cos(y) * 3 } }).then((k) => { key = k ?? "none"; });
      }
      return key === "none" ? "the game did not make it" : key !== null; }, within: 25 },
  wait(2),
  note("its life", () => baba() ? `${baba()!.life} of ${baba()!.maxLife}` : "?"),
  { say: "hit by Link", done: () => { const b = baba(), m = me(); return !!b && !!m && damage(b.actor, 1, m.actor); } },
  wait(2),
  note("its life after", () => baba() ? `${baba()!.life} of ${baba()!.maxLife}` : "gone"),
];
export default steps;
