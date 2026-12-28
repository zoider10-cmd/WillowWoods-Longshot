// node --experimental-transform-types mod/tools/rain68.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { inLogic } from "../src/rules.ts";

// The game's own condition for the rainy map (Sequence_IsAlternative_KakarikoAdult): an adult, and the Forest, Fire and
// Water Temples complete. The Shadow Temple and the Nocturne's scene are not in it.
test("The two windmill chests follow the Forest, Fire and Water Temples", () => {
  const rainy = "b588e3f93990af69", usual = "a58e4896b72a2f2a";
  const THREE = ["ForestTemple", "FireTemple", "WaterTemple"];
  const check = (played: boolean | null, done: string[], longshot = true) => {
    const have = {
      count: (i: string) => Number(i === "Item_Longshot" ? longshot : !played),
      keys: () => ({ got: 0, all: 0 }),
    };
    return [rainy, usual, "other"].map(id =>
      inLogic("LS", undefined, have, new Set(done), "KakarikoVillage", id, played).state);
  };
  assert.deepEqual(check(false, []), ["out", "in", "in"]);
  assert.deepEqual(check(false, ["ForestTemple", "WaterTemple", "ShadowTemple"]), ["out", "in", "in"], "two of the three, and the Shadow Temple");
  assert.deepEqual(check(true, []), ["out", "in", "in"], "the Nocturne's scene alone changes no map");
  assert.deepEqual(check(false, THREE), ["in", "out", "in"], "the three done, the scene not played yet");
  assert.deepEqual(check(true, THREE), ["in", "out", "in"]);
  assert.deepEqual(check(true, THREE, false), ["out", "out", "out"]);
  assert.deepEqual(check(true, [...THREE, "ShadowTemple"]), ["in", "out", "in"], "the village stays so after the Shadow Temple");
  assert.deepEqual(check(null, []), ["in", "in", "in"]);
});
