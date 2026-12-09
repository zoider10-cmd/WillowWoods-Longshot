// Health bars on a boss (the owner, 2026-12-07: "lets try bosses"): Link taken to Gohma by the Debug tab's own Go there
// (bosses.ts goToBoss: her room in this seed), the boss's actor found, hit once by Link (actors.damage): its bar made,
// and it stays (a boss's). Left running after (--keep) for the owner to fight her.
// expect-log: health bars: Queen Gohma's bar
// within: 200
// skip: it has never passed: the trip to Gohma stops at the boss door, which a script can't walk through (the owner walks in: scn_gohma-look.ts, --keep)
import { damage, list } from "longshot/actors";
import { state } from "longshot/game";
import { BOSS_GO, goToBoss } from "./src/bosses.ts";
import { age, note, until, wait, type Step } from "./scn_lib.ts";

const GOHMA = BOSS_GO.find((b) => b.boss === "Gohma")!;
let asked = false;
const me = () => list({ type: "Player", limit: 1 })[0];
const boss = () => list({ limit: 400 }).find((a) => a.type === "Enemy_DungeonBoss_Gohma");

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  { say: "Go there: Gohma", done: () => { if (!asked) { asked = true; goToBoss(GOHMA); } return true; } },
  until("the boss in the room", () => !!boss(), 150, true),
  wait(3),
  note("the boss", () => { const b = boss(); return b ? `${b.type} ${b.life} of ${b.maxLife}` : "?"; }),
  { say: "hit by Link", done: () => { const b = boss(), m = me(); return !!b && !!m && damage(b.actor, 1, m.actor); } },
  wait(10),
  note("the boss after (its bar should stay)", () => { const b = boss(); return b ? `${b.type} ${b.life} of ${b.maxLife}` : "?"; }),
];
export default steps;
