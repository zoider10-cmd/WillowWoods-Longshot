// Gohma, as young Link, from her room to the warp's way out (the owner, 2026-12-10: "automated tests for bosses";
// boss_lib.ts, share/design-boss-tests.md in Hookshot). Link taken into her room by the Checks page's boss Go there
// (bosses.ts: on the floor, where her room's first scene puts him), her fight started (her room's shut-in flag, the
// camera turned up at her: GUESS), she is hit by actors.damage until she dies, her Heart Container taken (in the test
// profile's seed it is her own: most life +4), the blue warp ridden, and judged: she died, the check is done and
// ticked, the item given, most life right (bug 284's debt), the Kokiri Emerald given (Dm_Kokiri_0130), Link out in
// Kokiri Forest as a child, then (warp.ts) the outside of the door he came in by: in the test profile's seed
// (1305684517, Dungeon entrances 3) Jabu-Jabu's door leads into the Deku Tree and her room is her own, so outside
// Jabu-Jabu in Zora's Fountain (DOOR_OUTSIDE); the scenario reads it from the seed's doors and boss rooms.
// Pictures: arrive, intro, kill, heart-container(-get), warp, warp-ride, warp-out, reward-scene, reward-after,
// after-warp. DRAFT 2026-12-10: never run; the first run settles the GUESSES (its notes
// and the run's game.log, "BOSS ..." and the game's "skips: ..." lines).
// A save that beat her already: the fight's steps pass by (noted), the Heart Container's too when taken, and the warp
// is still ridden (its later way out, WarpFromDekuTree_2).
// expect-log: warp: out of the dungeon into \S+ \(\w+\), after a ride
// within: 1500
import { bossFight, BOSSES, type BossSeed } from "./boss_lib.ts";
import type { Step } from "./scn_lib.ts";

const steps: Step[] = bossFight(BOSSES.Gohma, {
  check: {{check:Heart Container, Gohma}} as BossSeed["check"],
  bosses: {{seed:bosses}},
  doors: {{seed:doors}},
  bossFlag: {{seed:bossFlag}},
});
export default steps;
