// King Dodongo, as young Link, from his room to the warp's way out (the owner, 2026-12-10: "automated tests for
// bosses"; boss_lib.ts, share/design-boss-tests.md in Hookshot). Link taken to his room by the Checks page's boss Go
// there (bosses.ts: put 3 m over the trigger in the room's air, so he falls through it and the fight starts, as Willow
// Woods's drop did), King Dodongo hit by actors.damage until he dies (GUESS: whether a hit lands without the bomb in
// his mouth), his Heart Container taken: in the test profile's seed it holds another item (a purple rupee in seed
// 1305684517), so src/pieces.ts takes the game's heart back as a debt of four pieces (bug 284) and grants the seed's
// item; the blue warp ridden, and judged: he died, the check done and ticked, the seed's item given, most life right
// with the debt, the Goron's Ruby given (Darunia, Dm_DeathMtTrail_0025), Link out on Death Mountain Trail as a child
// (by the game's own way out: DodongoCavernFront, for the age he is; with Dungeon entrances moving Dodongo's door, the
// outside of the door he came in by, warp.ts). DRAFT 2026-12-10: never run.
// expect-log: warp: out of the dungeon into \S+ \(\w+\), after a ride
// within: 1200
import { bossFight, BOSSES, type BossSeed } from "./boss_lib.ts";
import type { Step } from "./scn_lib.ts";

const steps: Step[] = bossFight(BOSSES["King Dodongo"], {
  check: {{check:Heart Container, King Dodongo}} as BossSeed["check"],
  bosses: {{seed:bosses}},
  doors: {{seed:doors}},
  bossFlag: {{seed:bossFlag}},
});
export default steps;
