// Feed simulated gameplay events to the mod. These tests do not run dialogue or scene files.
import type { FakeGame, Tests } from "longshot/testing";
import { PAGE_KEY } from "../src/checkspage.tsx";
import { NEW_PLACEMENT, cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PlanBuilder, toParts } from "../src/plan.ts";
import { seedIdentity } from "../src/saveseed.ts";
import { racePrize } from "../src/race.ts";
import { namedItem } from "../src/keys.ts";

const child = "00000000000000a1", adult = "00000000000000a2";
const chest = "fedcba9876543210", item = "Item_Bottle";
const seed = 769, st = settingsStamp(cutSettings(NEW_PLACEMENT, true));
const prize = namedItem("Item_Dungeon_SmallKey", "ForestTemple");
const race = racePrize({ chest, flow: "Test", asks: [], named: [], hook: "Item_Hookshot" }, new Map([[chest, item]]), true);

async function start(game: FakeGame) {
  const b = new PlanBuilder(seed, st, "No Logic simulation");
  b.nl = true;
  b.fp = FP;
  b.pl = NEW_PLACEMENT;
  b.pd = prize;
  b.rc = { f: race.flag, flow: "Test", q: [] };
  b.lessonMarks = { ids: [["song_saria", child], ["song_minuet", adult]], routes: [] };
  game.setSetting("seed", seed);
  game.setSetting("noLogic", true);
  game.setSetting("trust", true); // fake games do not apply asset patches
  toParts(b.build()).forEach((part, index) => game.setSetting("plan" + index, part));
  const files = { "checks.txt": [
    `Meadow|Saria lesson|SacredForestMeadow|C|0 0 0|-|${child}|${item}`,
    `Meadow|Minuet lesson|SacredForestMeadow|A|1 0 0|-|${adult}|${item}`,
    `Graveyard|Chest race|Graveyard|A|0 0 0|-|${chest}|${item}`,
    "",
  ].join("\n") };
  game.seedStorage("profile", { [PAGE_KEY]: { seed, st, fp: FP, files } });
  for (const flag of [":RaceWon", ":Lessonsaria", ":Lessonminuet", race.flag])
    game.setFlag(flag, 0, { kind: "bool" });
  await game.start();
  game.setFlag("DungeonInfo.ForestTemple.SmallKeyNum", 0, { kind: "int" });
  for (const f of ["IsGetBossKey", "IsGetMap", "IsGetCompass"])
    game.setFlag("DungeonInfo.ForestTemple." + f, 0, { kind: "bool" });
  game.enterMap("SacredForestMeadow_Child", { age: "child" });
  game.loadSlot(0);
  await game.waitFor(() => game.logs.some(l => l.text.startsWith("pedestal: the first trip through time gives")), 600);
  await game.frames(3);
}

export default {
  "No Logic play: identical lessons at opposite ages restore independently": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const markers = () => [game.flag(":Lessonsaria"), game.flag(":Lessonminuet")];
      game.setPlayer({ position: { x: 1, y: 0, z: 0 } });
      game.takeItem(item, 1, "pickedUp");
      await game.frames(3);
      assert.deepEqual(markers(), [0, 0]);
      game.takeItem(item, 1, "event");
      await game.frames(3);
      game.saveGame(0);
      assert.deepEqual(game.storedData("save", 0)?.gifts, { seed: seedIdentity(seed, st), v: [child] });
      assert.deepEqual(markers(), [1, 0]);
      game.enterMap("SacredForestMeadow_Adult", { age: "adult" });
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      game.takeItem(item, 1, "event");
      await game.frames(3);
      game.saveGame(1);
      assert.deepEqual(game.storedData("save", 1)?.gifts, { seed: seedIdentity(seed, st), v: [child, adult] });
      game.reload();
      await game.frames(3);
      assert.deepEqual(markers(), [1, 1]);
      game.loadSlot(0);
      await game.frames(3);
      assert.deepEqual(markers(), [1, 0]);
      game.loadSlot(2);
      await game.frames(3);
      assert.deepEqual(markers(), [0, 0]);
      assert.deepEqual(game.faults, []);
    },
  },
  "No Logic play: the race follows its own chest rather than a duplicate item": {
    fake: true, run: async (game, assert) => {
      await start(game);
      game.setFlag("IsGet." + item, 1, { kind: "bool" });
      await game.frames(3);
      assert.equal(game.flag(":RaceWon"), 0);
      // The simulator does not run the chest actor. Supply the native chest state explicitly.
      game.setFlag("IsTreasureBoxOpen.18364758544493064720", 1, { kind: "bool" });
      game.checkPlace(chest).takeItem(item, 1, "pickedUp");
      await game.frames(3);
      assert.equal(game.flag(":RaceWon"), 1, "after opening the race chest");
      game.saveGame(0);
      game.reload();
      await game.frames(3);
      assert.equal(game.flag(":RaceWon"), 1, "after reload");
      game.loadSlot(2);
      game.setFlag(race.flag, 0, { kind: "bool" });
      await game.frames(3);
      assert.equal(game.flag(":RaceWon"), 0);
      assert.deepEqual(game.faults, []);
    },
  },
  "No Logic play: named pedestal key is granted once across a save and reload": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const trip = async () => {
        game.enterMap("Market_Child_Field", { age: "child" });
        await game.frames(5);
        game.enterMap("Market_Adult_Field", { age: "adult" });
        await game.frames(200);
      };
      const grants = () => game.grants.filter(x => x.key === "pedestal:" + seed).map(x => x.item);
      await trip();
      assert.deepEqual(grants(), ["Item_Dungeon_SmallKey_ForestTemple"]);
      game.saveGame(0);
      assert.deepEqual(game.storedData("save", 0)?.pedestal, { seed: seedIdentity(seed, st), v: true });
      game.reload();
      await game.frames(3);
      const saved = grants();
      await trip();
      assert.deepEqual(grants(), saved);
      assert.equal(game.logs.filter(l => l.text.startsWith("pedestal: the Master Sword's pedestal gives")).length, 1, game.logs.filter(x => x.text.includes("pedestal")).map(x => x.text).join(" | "));
      assert.deepEqual(game.faults, []);
    },
  },
} satisfies Tests;
