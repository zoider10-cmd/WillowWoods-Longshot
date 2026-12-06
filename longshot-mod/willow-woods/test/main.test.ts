// Willow Woods's tests: `Longshot.exe mod test` runs them over Longshot's fake game (no game run). Map names are made up.
import type { Tests } from "longshot/testing";
import { LIMIT, skipsFor } from "../src/skips.ts";
import { byArea, chestFlag, marksOf, pieceWords, piecesHeld } from "../src/checklist.tsx";
import { inFolder, mapFor } from "../src/goto.ts";
import { startWin, WON_FLAG } from "../src/win.ts";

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

  "checks are grouped by area, in the seed's order": async (_game, assert) => {
    const a = byArea([{ area: "B", name: "1", id: "1" }, { area: "A", name: "2", id: "2" }, { area: "B", name: "3", id: "3" }]);
    assert.deepEqual(a.map((x) => [x.name, x.checks.map((c) => c.name)]), [["B", ["1", "3"]], ["A", ["2"]]]);
  },

  "a chest's done flag is IsTreasureBoxOpen and its hash in decimal; a heart has none": async (_game, assert) => {
    assert.equal(chestFlag({ area: "A", name: "Big chest (Lens of Truth)", id: "e721a50e0511d8be" }), "IsTreasureBoxOpen.16654774376625985726");
    assert.equal(chestFlag({ area: "A", name: "Piece of Heart", id: "00000000000000b1" }), null);
  },

  "an area's marks change when one of its checks is done": async (_game, assert) => {
    const [a] = byArea([{ area: "A", name: "1", id: "1" }, { area: "A", name: "2", id: "2" }]);
    assert.equal(marksOf(a, () => false), "00");
    assert.equal(marksOf(a, (id) => id === "2"), "01");
  },

  "the Checks page lists the areas and their counts (the fake game has no placement flags to mark one done)": { fake: true, run: async (game, assert) => {
    game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query("Test Forest") !== null, 600);
    await game.frames(40);
    const text = game.ui.text();
    assert.ok(text.includes("Test Forest") && text.includes("Test Field"), text);
    assert.ok(text.includes("0 of 3") && text.includes("0 / 2") && text.includes("0 / 1"), text);
    assert.deepEqual(game.ui.reachable().missed.map((n) => n.props?.focusKey ?? n.kind), [], "every area reached by the pad");
    assert.deepEqual(game.faults, [], "no fault");
  } },

  "Go there picks the folder's map for Link's age": async (_game, assert) => {
    const d = [{ child: "KokiriForest_Child", adult: "KokiriForest_Adult" }, { child: "InsideTheDekuTree", adult: "InsideTheDekuTree" },
      { child: null, adult: "GerudoFortress_Adult" }, { child: "GanonCastle", adult: "GanonCastle" }];
    assert.equal(mapFor("KokiriForest", "adult", d), "KokiriForest_Adult");
    assert.equal(mapFor("InsideTheDekuTree", "child", d), "InsideTheDekuTree");
    assert.equal(mapFor("GerudoFortress", "child", d), null, "no child map");
    assert.equal(mapFor("InsideGanonCastle", "child", d), null, "not GanonCastle's");
    assert.ok(inFolder("HyruleField_Child", "HyruleField") && !inFolder("InsideGanonCastle", "GanonCastle"));
  },

  "Go there in Link's own map asks to put him at the check's place (the fake game moves no Link while a page is open)": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest_Child", { age: "child" }).setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query({ label: "Test Forest" }) !== null, 600);
    game.ui.activate(game.ui.find({ label: "Test Forest" }));
    await game.frames(40);
    assert.ok(game.ui.query({ focusKey: "check:00000000000000a1" }) !== null, game.ui.text() + " || " + JSON.stringify(game.ui.findAll({ kind: "Link" }).map((n) => n.props)).slice(0, 600));
    game.ui.activate(game.ui.find({ focusKey: "check:00000000000000a1" }));
    await game.frames(5);
    assert.ok(game.logs.some((l) => l.text.includes("go there: Going to Chest by the tree")), game.logs.map((l) => l.text).join(" | "));
    assert.deepEqual(game.faults, [], "no fault");
  } },

  "Go there says when Link is the wrong age for a check": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest_Adult", { age: "adult" }).setPlayer({ life: 12, maxLife: 12 });
    game.ui.host("willowwoods/willow-woods");
    await game.waitFor(() => game.ui.query({ label: "Test Forest" }) !== null, 600);
    await game.frames(5);
    // (a section's open or shut is kept for the session: the test before may have opened it)
    if (game.ui.query({ focusKey: "check:00000000000000a2" }) === null) game.ui.activate(game.ui.find({ label: "Test Forest" }));
    await game.frames(60);
    assert.ok(game.ui.query({ focusKey: "check:00000000000000a2" }) !== null, game.ui.text());
    game.ui.activate(game.ui.find({ focusKey: "check:00000000000000a2" }));
    await game.frames(5);
    assert.ok(game.logs.some((l) => l.text.includes("not there for adult Link")), game.logs.map((l) => l.text).join(" | "));
  } },

  "Triforce Hunt counts the done checks holding a piece, and says each new one and the win": async (_game, assert) => {
    const checks = [{ area: "A", name: "1", id: "1", piece: true }, { area: "A", name: "2", id: "2" }, { area: "A", name: "3", id: "3", piece: true }];
    assert.equal(piecesHeld(checks, (id) => id !== "3"), 1);
    assert.equal(piecesHeld(checks, () => true), 2);
    const t = { need: 2, total: 3 };
    assert.equal(pieceWords(0, 1, t), "Triforce Piece 1 of 2");
    assert.ok(pieceWords(1, 2, t)!.includes("you found them all"));
    assert.equal(pieceWords(2, 2, t), null, "no news");
    assert.equal(pieceWords(2, 1, t), null, "a load of an older save");
  },
  "the win needs the arrival's flag in the game (the mod's patches/), and goes on with it there": { fake: true, run: async (game, assert) => {
    game.enterMap("test-forest_Child", { age: "child" }).setPlayer({ life: 12, maxLife: 12 });
    await game.frames(5);
    // (the test's own calls log apart from the mod's: what it says is not in game.logs)
    assert.equal(startWin(), false, "no flag yet");
    game.setFlag(WON_FLAG, 0, { kind: "bool" });
    assert.equal(startWin(), true, "the flag is there: set, and the travel asked");
    // (the test's own call's write and travel are not the mod's: the fake game shows neither; seen in play instead)
    await game.frames(30);
    assert.deepEqual(game.faults, [], "no fault");
  } },
} satisfies Tests;
