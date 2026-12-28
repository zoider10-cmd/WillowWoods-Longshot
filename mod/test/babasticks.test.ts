// Bug 1276 (seen by the owner, 2026-12-27): a withered Deku Baba leaves a Deku Stick wherever it is hit; the ordinary kind stays as
// the game has it (the owner's word of the same day). In the game a hit on the head leaves the plant's own drop, a nut; one on the
// stem has that drop made invalid, and the stem falls as a stick. Both kinds name one drop table (read in the game's files).
//
// What is asked here needs no game: with a seed the content module gives the withered kind a table of its own with the stick in it,
// and declares nothing else of either kind; without a seed nothing. It is the last declaration of all, in the room that is left.
// What Longshot then makes of the player's own pack: mod/tools/test_baba_sticks.py. Whether the stick falls, only the game shows.
import type { FakeGame, Tests } from "longshot/testing";
import { FP } from "../src/fp.ts";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { MAX_DECLARATIONS, PARTS, PlanBuilder, declarations, toParts, type Plan } from "../src/plan.ts";
import { texts } from "./main.test.ts";
import { countedAsDeclared } from "./served.ts";

const KIND = "Enemy_Dekubaba_Withered", SPEC = `packs/${KIND}.txt`, DROP = `packs/${KIND}/Drop.json`;
/** What the content module makes that names a Deku Baba, but for Longshot's list of all declarations. */
const ours = (game: FakeGame): Record<string, unknown> => Object.fromEntries(Object.entries(game.content?.outputs ?? {})
  .filter(([path, v]) => path !== "plan.json" && (path + JSON.stringify(v)).includes("Dekubaba")).map(([path, v]) => {
    try { return [path, typeof v === "string" ? JSON.parse(v) : v]; } catch { return [path, v]; }
  }));

function seed(count = 0): Plan {
  const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "Deku Babas test");
  pb.fp = FP;
  pb.chest("Banc/InsideTheDekuTree/InsideTheDekuTree_Boss_Dynamic.bcett.byml.zs", "8".padStart(16, "0"), "Weapon_Range_Bow", "Obj_Rupee_Blue");
  for (let k = 0; k < count; k++) pb.cp.push({ id: `Pad${k}`, item: `Item_Pad${k}`, from: "Obj_Rupee_Blue", model: "Obj_Rupee_Blue", components: {} });
  return pb.build();
}
const started = new WeakSet<FakeGame>();
async function content(game: FakeGame, plan: Plan | null): Promise<void> {
  if (!started.has(game)) { game.setSetting("seed", 5); await game.start(); started.add(game); }
  const parts = plan ? toParts(plan) : null;
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts ? parts[k] : k ? "" : "none");
  await game.frames(1);
  if (game.content?.error) throw new Error(`the content module failed: ${game.content.error}`);
}

export default {
  "Deku Babas: with a seed the withered kind has a drop table of its own, with a Deku Stick in it, and nothing else changes of either kind (bug 1276)": {
    fake: true, run: async (game, assert) => {
      await content(game, seed());
      assert.equal(texts(game, "content: seed 5 ").length, 1, `the seed is declared: ${texts(game, "content").join(" | ")}`);
      const made = ours(game);
      assert.deepEqual(Object.keys(made).sort(), [SPEC, DROP].sort(), "a hit on a withered Deku Baba's head leaves the game's own drop, a Deku Nut");
      // (the withered kind's own pack, changed in place, its drops alone)
      assert.equal(made[SPEC], `longshot content pack 1\nname ${KIND}\nfrom ${KIND}\ncomponent Drop ${DROP}\n`);
      // (the list first: Longshot refuses a path through a list that only the parent's file has)
      assert.deepEqual(made[DROP], { target: "component", ops: [
        { op: "set", path: "DropTableResourceList", value: ["Work/Drop/DropTable/DropTable_Dekubaba_DekuNut.game__drop__DropTable.gyml"] },
        { op: "set", path: "DropTableResourceList/0/SubTableList/0/Items/0/DropActorName", value: "Work/Actor/Obj_DekuStick.engine__actor__ActorParam.gyml" }] });
      assert.deepEqual(game.content?.problems ?? [], []);
      countedAsDeclared(game, assert);
    },
  },
  "Deku Babas: with no seed both kinds are the game's own (bug 1276)": {
    fake: true, run: async (game, assert) => {
      await content(game, seed());
      assert.equal(Object.keys(ours(game)).length, 2, "with a seed there is a change: else this shows nothing");
      await content(game, null);
      assert.equal(texts(game, "content: no seed yet").length, 1);
      assert.deepEqual(ours(game), {}, "no seed");
    },
  },
  "Deku Babas: the drop takes the last of the room a seed leaves and none of the seed's own (bug 1276)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await content(game, seed(2));
      const fixes = Number(/ map fixes (\d+)/.exec(countedAsDeclared(game, assert))?.[1] ?? 0);
      const spare = MAX_DECLARATIONS - declarations(seed(2)) - fixes;
      // The Bow place and then the standalone voiced scene each take one before the plant.
      for (const [left, sticks] of [[0, 0], [1, 0], [2, 0], [3, 1], [4, 1]] as const) {
        await content(game, seed(2 + spare - left));
        assert.equal(texts(game, "content: seed 5 ").length, 1, `room for ${left}: the seed is declared`);
        assert.equal(Number(/^content: (\d+) /.exec(countedAsDeclared(game, assert))?.[1]), MAX_DECLARATIONS - left + Math.min(left, 2) + sticks, `room for ${left}`);
        assert.deepEqual([SPEC in ours(game) ? 1 : 0, texts(game, "content: the withered Deku Babas: left as they are").length], [sticks, sticks ? 0 : 1], `room for ${left}`);
      }
    },
  },
  // (with the pots' colour, which comes before it: potpairs.test.ts)
} satisfies Tests;
