// The jobs that look at the game every 30th frame (share/code-handbook 07, fault 2) counted from the same frame, so all
// of a seed's looks fell on one. Those whose moment does not matter look on frames of their own now; the ones that give
// items, keep the hunt's win or show what they do (holders, keys, the hunt, the Door of Time) keep the 30th.
// Seen by what each writes at its first look, in a save where every one of them has its write to make.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { state } from "longshot/game";
import { MEDALLIONS, startBridge } from "../src/bridge.ts";
import { RAINBOW } from "../src/flags.ts";
import { EXIT_WALL, startForestExit } from "../src/forestexit.ts";
import { CASTLE_QUEST, MIDO_WALL, STONE_QUEST, startMidoWay } from "../src/midoway.ts";
import { MAP_A, setUp } from "./main.test.ts";

/** Each job's write: the flag, its value before and after. */
const WRITES: readonly [string, string, number, number][] = [["bridge", RAINBOW, 0, 1], ["mido", MIDO_WALL, 1, 0], ["exit", EXIT_WALL, 1, 0]];
const SHARED = 30;   // (the frame of the first look of the jobs that keep their count: `++frame % 30`)

export default {
  "looks: the bridge's, Mido's and the forest exit's fall on frames of their own, none on the 30th the others share": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      setUp(game, 5);
      game.setSetting("openForest", true);
      game.setSetting("openDeku", true);
      await game.start();
      game.enterMap(MAP_A, { age: "child" });
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();   // (the restart a new seed asks for: play is held until then)
      await game.frames(1);
      game.enterMap("HyruleField_Child", { age: "child" });
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      const own = game.logs.filter((l) => /^(mido way|forest exit|ganon bridge): /.test(l.text)).map((l) => l.text);
      assert.deepEqual(own, [], "the seed's own start runs none of the three (Open Forest, Open Deku Tree, the bridge as the game has it)");
      game.setGameDataList({ enums: { [CASTLE_QUEST]: ["Ready", "Complete"], [STONE_QUEST]: ["Ready", "Complete"] } });
      for (const quest of [CASTLE_QUEST, STONE_QUEST]) game.setFlag(quest, "Complete" as unknown as number, { kind: "enum" });
      for (const [, flag, before] of WRITES) game.setFlag(flag, before, { kind: "bool" });
      game.setEquipment("weapon", "Weapon_Sword_Kokiri");
      game.setEquipment("shield", "Weapon_Shield_Deku");
      for (const item of MEDALLIONS) game.setHeld(item, 1);
      await game.frames(5);
      assert.equal(state().mode, "play", "in play");
      assert.deepEqual(WRITES.map(([job, flag]) => [job, game.flag(flag)]), WRITES.map(([job, , before]) => [job, before]), "nothing written yet");
      // (started in one frame, as main.ts starts them with the seed)
      startBridge({ rando_ganon_bridge: 2, rando_bridge_medallions: 0 });
      startMidoWay({});
      startForestExit({});
      const at = new Map<string, number>();
      for (let f = 1; f <= 60; f++) {
        await game.frames(1);
        for (const [job, flag, , after] of WRITES) if (!at.has(job) && game.flag(flag) === after) at.set(job, f);
      }
      const said = [...at].map(([job, f]) => `${job} ${f}`).join(", ");
      log.info(`[measure] the frame of each one's first look: ${said}`);
      assert.equal(at.size, WRITES.length, `every job looked: ${said}`);
      assert.equal(new Set(at.values()).size, at.size, `no two looks on one frame: ${said}`);
      for (const [job, f] of at) assert.ok(f < SHARED, `${job}'s first look comes before the ${SHARED}th frame, not on it and not later: ${said}`);
    },
  },
} satisfies Tests;
