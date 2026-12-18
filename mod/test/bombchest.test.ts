import type { Tests } from "longshot/testing";
import { bombChestRewards, chestDrop } from "../src/bombchest.ts";

export default {
  "No Logic chest bombs use a neutral drop and one bundle reward per location": {
    fake: true, run: async (_game, assert) => {
      const bundle = "Item_BombBundle_Small", bag = "Item_BombBag_Small";
      assert.equal(chestDrop(false, bundle), bundle);
      assert.equal(chestDrop(true, bundle), "TBox_Rupee_Blue");
      assert.equal(chestDrop(true, bag), bag);
      const chest = { id: "a", item: bundle };
      assert.deepEqual([...bombChestRewards([chest, chest, { id: "b", item: bag }])], [["a", bundle]]);
    },
  },
} satisfies Tests;
