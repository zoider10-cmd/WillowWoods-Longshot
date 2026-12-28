// A save loaded while the start's check still runs. Most of the seed's modules start only when it has ended (main.ts
// check), so they were never told of that load: each case here is played with the save loaded while the check runs, and
// with it loaded after, and must end the same. The mod itself in the fake game, with the check held up by the tests-only
// setting makeFault (150 frames at the starting flags).

import { save } from "longshot/storage";
import type { FakeGame, Tests } from "longshot/testing";
import { lookGameName } from "../src/drops.ts";
import { LOOKS_DONE, lookKey } from "../src/lookswap.ts";
import { POT_DONE_DROP, POTS_DONE, potGameName, potsDoneText, type PotPlan } from "../src/pots.ts";
import { SAVE_SEED_KEY, stamped } from "../src/saveseed.ts";
import { seedLoaded } from "../src/seedplay.ts";
import { SOLD_KEY, shopsInForce, watchShelves, type ShelfCheck } from "../src/shopsales.ts";
import { WAITING_KEY } from "../src/swaps.ts";
import { SAID, identityOf, keepSeed } from "./seedinforce.ts";

type Assert = Parameters<Extract<Tests[string], { run: unknown }>["run"]>[1];
const SEED = 77, MAP = "InsideTheDekuTree_Boss", FOLDER = "InsideTheDekuTree";
const BOSS = "00000000000000b1", LOOK = "00000000000000d1", POT = "00000000000000e1", POT2 = "00000000000000e2";
const MASTER = "Weapon_Sword_Master", HAMMER = "Item_Hammer", GLASS = "Item_GlassTruth";

interface Case {
  /** what the save has beside its mark */
  save?: Record<string, unknown>;
  /** the game before the load, and once the save's map is there */
  before?: (game: FakeGame) => void;
  map?: string;
  age?: "child" | "adult";
  arrived?: (game: FakeGame) => void;
  /** the seed's modules have started and the save is played */
  then: (game: FakeGame, assert: Assert, when: string) => Promise<void>;
}

async function play(game: FakeGame, assert: Assert, during: boolean, c: Case): Promise<void> {
  keepSeed(game, SEED, (b) => {
    const file = b.file(`Banc/${FOLDER}/${MAP}_Dynamic.bcett.byml.zs`);
    b.dp = { s: [], k: [], l: [[0, b.item(HAMMER)]], c: [[file, LOOK, 0]],
      w: [[BOSS, 1, b.item(GLASS), FOLDER, [0, 0, 0]], [LOOK, 0, b.item(HAMMER), FOLDER, [5, 0, 0]]] } as never;
    b.pt = { p: [[POT, 0], [POT2, 0]], k: [[b.item(HAMMER), {}, []]] } as never as PotPlan;
  });
  game.seedStorage("save", { [SAVE_SEED_KEY]: { seed: identityOf(SEED) }, ...c.save } as never, { slot: 0 });
  if (during) game.setSetting("makeFault", "slow flags");
  await game.start();
  await game.frames(during ? 10 : SAID);
  c.before?.(game);
  game.loadSlot(0);
  game.setState({ mode: "loading" }); await game.frames(5);
  game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
  c.arrived?.(game);
  game.enterMap(c.map ?? MAP, { age: c.age ?? "child" }).setState({ mode: "play" });
  await game.frames(20);
  assert.equal(game.paused, during, during ? "the check still runs, and holds play" : "no check runs");
  if (during) {
    for (let k = 0; k < 600 && game.paused; k++) await game.frames(1);
    assert.equal(game.paused, false, "the check has ended");
  }
  await c.then(game, assert, during ? "loaded while the check ran" : "loaded after it");
  assert.deepEqual(game.faults, []);
}

const shelf = { id: "shop_2", area: "Town", name: "Shop: shop_2", folder: "Town", at: [0, 0, 0],
  shelf: { flag: "ShelfTest_2", item: GLASS, price: 40 } } as unknown as ShelfCheck;

const lateNames = (game: FakeGame): boolean => game.hasFeature("content.item.lateName");

const CASES: Record<string, Case> = {
  "an old save's adult with an empty hand gets his sword": {
    map: "Market_Adult_Field", age: "adult",
    arrived: (g) => { g.setHeld(MASTER, 1); g.setEquipment("weapon", null); },
    then: async (game, assert, when) => {
      await game.frames(400);
      assert.equal(game.logs.filter((l) => l.text.startsWith(`worn gear: the adult puts on ${MASTER}`)).length, 1, when);
    },
  },
  "a check the save has as taken and not put right is paid soon, not after a minute and a half": {
    save: { [WAITING_KEY]: stamped(identityOf(SEED), [{ id: BOSS, before: { pieces: 0, maxLife: 12, fire: null, letter: null, life: 12 } }]) },
    then: async (game, assert, when) => {
      await game.frames(400);
      assert.deepEqual(game.grants.filter((g) => g.key === `swap:${SEED}:${BOSS}`).map((g) => g.item), [GLASS], when);
    },
  },
  "a piece's look whose place is done in the save is taken out of the map it was loaded in": {
    save: { [LOOKS_DONE]: [lookKey(String(SEED), LOOK)] },
    arrived: (g) => { g.setActor("look", { file: lookGameName(0, lateNames(g)), position: { x: 5, y: 0, z: 0 } }); },
    then: async (game, assert, when) => {
      await game.frames(60);
      assert.equal(game.logs.filter((l) => l.text.startsWith(`looks: the look at ${LOOK} is done in this save`)).length, 1, when);
    },
  },
};

const tests: Tests = {};
for (const [name, c] of Object.entries(CASES)) for (const during of [true, false]) {
  tests[`late start: ${name} (loaded ${during ? "while the start's check runs" : "after the start's check"})`] = {
    fake: true, timeout: 20000, run: (game, assert) => play(game, assert, during, c),
  };
}

// (the shelves by the test's own copy of shopsales.ts and its own store, as waitingtakes.test.ts has them: a plan with
//  shops wants the game's own tables)
for (const late of [true, false]) {
  tests[`late start: a shelf the save has as sold stays sold, though the game before's flags show it out as its load ends (the shops started ${late ? "after" : "before"} the load)`] = {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const said: string[] = [];
      const shops = (): void => {
        shopsInForce({ S: [{ id: shelf.id, flag: "ShelfTest_2" }] } as never, String(SEED));
        watchShelves([shelf], { info: (...t: unknown[]) => { said.push(t.join(" ")); }, warn: (...t: unknown[]) => { said.push(t.join(" ")); } });
      };
      const flag = (n: number): void => { game.setFlag("ShelfTest_2", n, { kind: "bool" }); };
      keepSeed(game, SEED);
      await game.start();
      await game.frames(SAID);
      flag(0);
      save.set(SOLD_KEY, [shelf.id]);
      game.saveGame(0); await game.frames(2);
      if (!late) shops();
      game.loadSlot(0);
      game.setState({ mode: "loading" }); await game.frames(5);
      game.setPlayer({ life: 12, maxLife: 12, rupees: 10, maxRupees: 99, position: { x: 0, y: 0, z: 0 } });
      game.enterMap("Town_Child").setState({ mode: "play" });
      await game.frames(20);
      if (late) shops();
      await game.frames(30);
      flag(1);   // (the save's own, written in play: for sale, as it was saved)
      await game.frames(30);
      assert.equal(game.flag("ShelfTest_2"), 0, said.join(" / "));
      assert.deepEqual(save.get(SOLD_KEY), [shelf.id], "asked again until its flag is out for good: " + said.join(" / "));
      await game.frames(700);
      assert.deepEqual(save.get(SOLD_KEY), [], said.join(" / "));
    },
  };
}

export default {
  ...tests,
  "late start: a module that starts with no save loaded is told nothing until one is; one that starts later is told of it once": {
    fake: true, run: async (game, assert) => {
      const told: string[] = [];
      const start = (name: string): void => { seedLoaded.on((e) => { told.push(`${name} ${e.slot}`); }); };
      const since = (): string[] => told.splice(0);
      await game.start();
      await game.frames(5);
      start("a");
      await game.frames(5);
      assert.deepEqual(since(), [], "on the title, as before");
      game.saveGame(1); await game.frames(2);
      game.loadSlot(1); await game.frames(5);
      assert.deepEqual(since(), ["a 1"]);
      start("b");
      assert.deepEqual(since(), ["b 1"], "at its start");
      await game.frames(5);
      assert.deepEqual(since(), [], "once");
      game.loadSlot(1); await game.frames(5);
      assert.deepEqual(since(), ["a 1", "b 1"], "and of each load after it");
    },
  },
  "late start: a pot's reward is there before the first map is, and follows the save loaded while the start's check runs": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      let first: (string | undefined)[] = [], inMap: (string | undefined)[] = [];
      const now = (): (string | undefined)[] => [game.rewards[POT], game.rewards[POT2]];
      await play(game, assert, true, {
        save: { [POTS_DONE]: potsDoneText(String(SEED), new Set([POT2])) },
        before: () => { first = now(); }, arrived: () => { inMap = now(); },
        then: async (game) => { await game.frames(5); },
      });
      const pot = potGameName(0, lateNames(game));
      assert.deepEqual(first, [pot, pot], "a pot takes its reward as its map is loaded");
      assert.deepEqual(inMap, [pot, POT_DONE_DROP], "the pot done in this save gives the green rupee");
      assert.deepEqual(now(), [pot, POT_DONE_DROP], "and so it stays once the seed is in force");
      assert.equal(game.logs.filter((l) => l.text.startsWith("pots: 2 rules")).length, 1, "put in once");
    },
  },
} satisfies Tests;
