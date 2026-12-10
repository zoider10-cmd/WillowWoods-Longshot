// Phantom Ganon, as adult Link, from the boss room of the Forest Temple to the warp's way out (the owner, 2026-12-10: "Run the boss
// test on the other bosses"; boss_lib.ts bossFight, as scn_boss-gohma, which passes). Link taken to the room by the
// Checks page's boss Go there, the fight started, Phantom Ganon hit by actors.damage until dead, the Heart Container taken
// (Link put on its spot), the blue warp ridden, and judged: dead, the check done and ticked, the item given, most life
// right (bug 284's debt), the reward given, Link out where the warp should leave him. First run 2026-12-10: FAIL
// (share/design-boss-tests.md, "The other six"): damage alone does not finish this boss. A draft until then.
// expect-log: warp: out of the dungeon into \S+ \(\w+\), after a ride
// within: 1500
import { bossFight, BOSSES, type BossSeed } from "./boss_lib.ts";
import type { Step } from "./scn_lib.ts";

const steps: Step[] = bossFight(BOSSES["Phantom Ganon"], {
  check: {{check:Heart Container, Phantom Ganon}} as BossSeed["check"],
  bosses: {{seed:bosses}},
  doors: {{seed:doors}},
  bossFlag: {{seed:bossFlag}},
});
export default steps;
