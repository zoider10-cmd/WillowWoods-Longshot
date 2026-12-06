// Willow Woods's tests: `Longshot.exe mod test` runs them over Longshot's fake game (no game run). Map names are made up.
import type { Tests } from "longshot/testing";
import { LIMIT, skipsFor } from "../src/skips.ts";

export default {
  "gives the seed's starting items once, and not one Link holds": { fake: true, run: async (game, assert) => {
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    game.setHeld("Item_Shield_Deku", 1);
    await game.waitFor(() => game.grants.length >= 3, 600);   // (the seed's file is read over a few frames)
    await game.frames(10);
    const given = game.grants.map((g) => g.item);
    assert.ok(given.includes("Item_Ocarina_Fairy"), `given: ${given.join(", ")}`);
    assert.ok(given.includes("Item_Bomb"), "the bag's bombs");
    assert.ok(!given.includes("Item_Shield_Deku"), "already held");
    const before = game.grants.length;
    game.enterMap("test-forest");
    await game.frames(30);
    assert.equal(game.grants.filter((g) => g.item === "Item_Ocarina_Fairy").length, 1, "once only");
    assert.ok(game.grants.length >= before);
  } },

  "a bigger bag counts as the small one": { fake: true, run: async (game, assert) => {
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    game.setHeld("Item_BombBag_Medium", 1);
    await game.waitFor(() => game.grants.length >= 1, 600);
    await game.frames(10);
    assert.ok(!game.grants.some((g) => g.item === "Item_BombBag_Small"), "the medium bag is held");
  } },
  "sets a setting's flag in a save made before it": { fake: true, run: async (game, assert) => {
    game.setFlag("Market_Child_TimeTempleDoor_Opened", 0, { kind: "bool" });
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.frames(10);
    assert.equal(game.flag("Market_Child_TimeTempleDoor_Opened"), 1);
  } },

  "a map's skip list is the longest key its name starts with": async (_game, assert) => {
    const t = { Ganon: ["a"], GanonCastle: ["b"], InsideGanonCastle: ["c"] };
    assert.equal(skipsFor("GanonCastle_Adult", t)?.key, "GanonCastle");
    assert.equal(skipsFor("InsideGanonCastle", t)?.key, "InsideGanonCastle");
    assert.equal(skipsFor("HyruleField_Child", t), null);
    assert.equal(skipsFor(null, t), null);
    const many = { M: Array.from({ length: 70 }, (_, i) => `Dm_M_${i}`) };
    assert.equal(skipsFor("M", many)?.events.length, LIMIT, "held to the limit");
  },

  "turns on the skips of the map Link enters, and changes them with the map": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest_Child").setPlayer({ life: 12, maxLife: 12 });
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("skips: map test-forest_Child")), 600);
    assert.ok(game.logs.some((l) => l.text.includes("skips: map test-forest_Child: 2 cutscenes (test-forest's list)")),
      game.logs.map((l) => l.text).join(" | "));
    game.enterMap("test-forest-temple");
    await game.waitFor(() => game.logs.some((l) => l.text.startsWith("skips: map test-forest-temple:")), 120);
    assert.ok(game.logs.some((l) => l.text.includes("1 cutscenes (test-forest-temple's list)")));
    game.enterMap("test-field");
    await game.frames(5);
    assert.ok(game.logs.some((l) => l.text.includes("skips: no list for map test-field")));
    assert.deepEqual(game.faults, [], "no fault");
  } },
} satisfies Tests;
