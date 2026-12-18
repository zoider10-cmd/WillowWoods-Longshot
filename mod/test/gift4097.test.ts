// Test the mod's own map rule, not a rule registered by the test context.
// CLI fake games run the room check but not the final gift-action hook
// (modtool testing_game/world.rs, cfg(test)). Do not infer live delivery.
import type { FakeGame, Tests } from "longshot/testing";
import { held } from "longshot/items";
import { grantPrize } from "../src/holders.ts";
import { MAP_A, MAP_B, setUp, plan } from "./main.test.ts";
import { PARTS, toParts } from "../src/plan.ts";
import { GIFTS } from "../src/gifts.ts";

const stone = "Item_AgonyStone", nuts = "Item_DekuNut", bag = "Item_NutBag_Small";

async function setup(game: FakeGame, mapped: boolean) {
  const host = game as FakeGame & { setMost?: (name: string, count: number) => void };
  if (!host.setMost) game.skip("fake inventory limits require a newer builder");
  setUp(game, 5);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some(l => l.text.startsWith("new seed:")), 3000);
  const p = plan(game)!;
  const parts = toParts({ ...p, I: [...p.I, nuts], g: [["skulltula_house_20", p.I.length]] });
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting("plan" + k, parts[k] ?? "");
  if (mapped) game.setSetting("giftsHere", "skulltula_house_20");
  await game.frames(1);
  game.enterMap(MAP_B);
  await game.waitFor(() => game.logs.some(l => l.text.startsWith("check:")), 3000);
  if (mapped) {
    await game.waitFor(() => game.logs.some(l =>
      l.text.includes("gift: skulltula_house_20 Item_AgonyStone -> Item_DekuNut")), 3000);
  }
  await game.frames(3);
  game.setHeld(nuts, 0);
  host.setMost(nuts, 0);
  void grantPrize(stone, { key: "original" });
  await game.frames(400);
}

export default {
  "Gift 4097 no current map gift replaces loose nuts or sticks": (_game, assert) => {
    assert.deepEqual(GIFTS.filter(g => g.olds.some(name => /DekuNut|DekuStick/.test(name))), []);
  },
  "Gift 4097 a grant outside the gift map ignores the full nut pouch": {
    fake: true, run: async (game, assert) => {
      await setup(game, false);
      assert.equal(held(stone), 1);
      assert.equal(game.grants.find(g => g.key === "original")?.state, "given");
    },
  },
  // Characterization of the unresolved interaction. If the mod starts supplying
  // the replacement's bag, update this test to expect that grant and delivery.
  "Gift 4097 map replacement waits without a bag for the original grant": {
    fake: true, run: async (game, assert) => {
      await setup(game, true);
      assert.equal(held(stone), 0);
      assert.equal(held(nuts), 0);
      assert.equal(held(bag), 0);
      assert.ok(!game.grants.some(g => g.item === bag));
      assert.equal(game.grants.find(g => g.key === "original")?.state, "queued");
      assert.ok(game.hostLogs.some(l => l.text.includes("no room for " + nuts + " (given for 1 " + stone + ")")));
    },
  },
} satisfies Tests;
