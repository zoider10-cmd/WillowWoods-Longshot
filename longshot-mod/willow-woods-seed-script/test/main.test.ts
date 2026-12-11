// The seed mod's script's tests: `Longshot.exe mod test` runs them over Longshot's fake game (no game run). data/ here
// holds a made-up seed of two checks, and no qol.json. A test's own module may not read the mod's files, so part() is
// tried from the Willow Woods mod's tests, which run this mod beside it (willow-woods/test/main.test.ts).
import type { Tests } from "longshot/testing";
import { format, FORMAT, partName } from "../src/main.ts";
import { parsePlan, planOk } from "../src/plan.ts";
import { viewOk } from "../src/picture.tsx";

export default {
  "a part's name is a plain file name of data/, nothing else": (game, assert) => {
    assert.equal(partName("seed"), "seed");
    assert.equal(partName("checks-0"), "checks-0");
    assert.equal(partName("qol"), "qol");
    for (const bad of ["", "../mod", "data/seed", "seed.json", "Seed", "-x", "a b", 3, null, undefined, "x".repeat(41)])
      assert.equal(partName(bad), null, String(bad));
  },

  "the manifest lists the exports, and nothing runs at the start but the shelves' content (no fault)": async (game, assert) => {
    assert.deepEqual(game.manifest.exports, ["part", "format", "plan", "setPlan", "pictures", "showPictures"]);
    assert.equal(format(), FORMAT);
    assert.equal(FORMAT, 2);
    await game.frames(2);
    assert.deepEqual(game.faults, []);
    assert.ok(game.logs.every((l) => /^shelves: /.test(l.text)), game.logs.map((l) => l.text).join(" / "));
  },

  "the shelves' plan: this seed's rows only, a broken row left out, a plan handed over checked": (game, assert) => {
    const id = "0123456789abcdef";
    assert.deepEqual(parsePlan(`seed 7;f|${id}|Shop_W_0;g|nothex|Shop_X_1;h|${id}|bad actor`, "7"),
      [{ file: "f", id, actor: "Shop_W_0" }]);
    assert.deepEqual(parsePlan(`seed 8;f|${id}|Shop_W_0`, "7"), [], "another seed's plan");
    assert.deepEqual(parsePlan("", "7"), []);
    assert.equal(planOk(`seed 7;f|${id}|Shop_W_0`), `seed 7;f|${id}|Shop_W_0`);
    for (const bad of ["", "f|x|y", 3, null, "seed " + "x".repeat(16384)]) assert.equal(planOk(bad), null, String(bad));
  },

  "a view of map pictures: sizes in reason, each a PNG of maps/, else refused": (game, assert) => {
    const pic = { src: "maps/Field_Spot.png", x: -10, y: 4.5, w: 640, h: 380 };
    assert.deepEqual(viewOk({ width: 600, height: 380, pics: [pic] }), { width: 600, height: 380, pics: [pic] });
    assert.deepEqual(viewOk({ width: 600, height: 380, pics: [] }), { width: 600, height: 380, pics: [] });
    for (const src of ["../willow-woods/maps/a.png", "maps/a.jpg", "data/seed.json", "maps/../x.png", "icons/a.png"])
      assert.equal(viewOk({ width: 1, height: 1, pics: [{ ...pic, src }] }), null, src);
    assert.equal(viewOk({ width: NaN, height: 1, pics: [] }), null);
    assert.equal(viewOk({ width: 1, height: 1, pics: [{ ...pic, w: -1 }] }), null);
    assert.equal(viewOk({ width: 1, height: 1, pics: Array(17).fill(pic) }), null);
    assert.equal(viewOk(null), null);
  },
} satisfies Tests;
