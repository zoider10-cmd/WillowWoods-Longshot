// The seed mod's script's tests: `Longshot.exe mod test` runs them over Longshot's fake game (no game run). data/ here
// holds a made-up seed of two checks, and no qol.json. A test's own module may not read the mod's files, so part() is
// tried from the Willow Woods mod's tests, which run this mod beside it (willow-woods/test/main.test.ts).
import type { Tests } from "longshot/testing";
import { format, FORMAT, partName } from "../src/main.ts";

export default {
  "a part's name is a plain file name of data/, nothing else": (game, assert) => {
    assert.equal(partName("seed"), "seed");
    assert.equal(partName("checks-0"), "checks-0");
    assert.equal(partName("qol"), "qol");
    for (const bad of ["", "../mod", "data/seed", "seed.json", "Seed", "-x", "a b", 3, null, undefined, "x".repeat(41)])
      assert.equal(partName(bad), null, String(bad));
  },

  "the manifest lists the two exports, and nothing runs at the start (no fault, no log)": async (game, assert) => {
    assert.deepEqual(game.manifest.exports, ["part", "format"]);
    assert.equal(format(), FORMAT);
    await game.frames(2);
    assert.deepEqual(game.faults, []);
    assert.deepEqual(game.logs, []);
  },
} satisfies Tests;
