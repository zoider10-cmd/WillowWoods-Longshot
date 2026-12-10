// Dungeon rewards (rando_dungeon_rewards=1: the eight stones and medallions shuffled among the eight dungeons' endings,
// tools/rando/rando_seed.py REWARDS; never seen in play before, the owner 2026-12-10): Gohma beaten as young Link and
// her warp ridden, as scn_boss-gohma.ts, on a seed made with the setting (--make-seed). Judged: exactly one stone or
// medallion is new after the Deku Tree's ending (Dm_Kokiri_0130, the scene the seed's flow names the reward in), and
// which one is noted ("the reward given"): compare it by hand with the made seed's spoiler (scenario-seeds/<key>/...
// spoiler.txt, "reward" line "the Great Deku Tree's ending"), as the seed's data for the mod (seed.json) does not
// carry the rewards yet. Boss shuffle and Dungeon entrances off, so the way in and out are the game's own and only the
// reward differs from scn_boss-gohma.
// The made seed's items are new, but the save is still the test profile's: a save that beat Gohma already gives no
// reward (the fight's steps pass by and the reward is not judged: start from a save before the Deku Tree, --saves).
// needs: rando_dungeon_rewards=1 rando_boss_shuffle=0 rando_entrances=0
// expect-log: warp: out of the dungeon into \S+ \(\w+\), after a ride
// within: 1200
import { bossFight, BOSSES, type BossSeed } from "./boss_lib.ts";
import type { Step } from "./scn_lib.ts";

const steps: Step[] = bossFight(BOSSES.Gohma, {
  check: {{check:Heart Container, Gohma}} as BossSeed["check"],
  bosses: {{seed:bosses}},
  doors: {{seed:doors}},
  bossFlag: {{seed:bossFlag}},
  rewardsShuffled: true,
});
export default steps;
