// node --experimental-transform-types mod/tools/rain68.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { inLogic } from "../src/rules.ts";

test("The two windmill chests follow the Nocturne scene and the Shadow clear", () => {
  const rainy = "b588e3f93990af69", usual = "a58e4896b72a2f2a";
  const check = (played: boolean | null, clear: boolean, longshot = true) => {
    const have = {
      count: (i: string) => Number(i === "Item_Longshot" ? longshot : !played),
      keys: () => ({ got: 0, all: 0 }),
    };
    const done = new Set(clear ? ["ShadowTemple"] : []);
    return [rainy, usual, "other"].map(id =>
      inLogic("LS", undefined, have, done, "KakarikoVillage", id, played).state);
  };
  // Owning the shuffled song before the cutscene cannot start the rain.
  assert.deepEqual(check(false, false), ["out", "in", "in"]);
  assert.deepEqual(check(true, false), ["in", "out", "in"]);
  assert.deepEqual(check(true, false, false), ["out", "out", "out"]);
  assert.deepEqual(check(true, true), ["out", "in", "in"]);
  assert.deepEqual(check(false, true), ["out", "in", "in"]);
  assert.deepEqual(check(null, false), ["in", "in", "in"]);
});
