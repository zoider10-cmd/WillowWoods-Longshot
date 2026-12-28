// @way2-check suite=rules needs=data seconds=3 why="the watchtower check's rule in the accepted fill"
// Exercise the maker before F6 translates the accepted fill into tracker rows.
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { nextSeedDefaults } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";

const watch = "d1cef51cf294fb86";
for (const seed of [85234, 85058, 85074]) {
  for (const doors of [0, 1, 2, 3]) for (const open of [0, 1]) {
    const { made, sweep } = observe69(seed, {
      ...nextSeedDefaults(), rando_entrances: doors, rando_open_forest: open,
    });
    assert.ok(sweep, "expected an ordinary fill");
    const ways = waysOf(made.needs.get(watch)!);
    const can = (...items: string[]) => ways.some(w => w.a.every(i => items.includes(i)));
    const bm = "Item_Boomerang", sword = "Item_Sword_Kokiri", sling = "Item_Range_SlingShot";
    assert.equal(can(bm), !!open, `seed ${seed} doors ${doors}: watchtower Boomerang bypass`);
    assert.equal(can(sling), !!open);
    assert.ok(can(sword, bm) && can(sword, sling));
    for (const travel of ["Item_BombBag_Small", "Item_Scale_Silver"]) {
      assert.ok(can(travel, bm) && can(travel, sling));
    }
    assert.ok(!can("Item_BombBag_Small"));
    assert.ok(!can("Item_Scale_Silver"));
    console.log("PASS", seed, doors, open);
  }
}
