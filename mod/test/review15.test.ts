import type { FakeGame, Tests } from "longshot/testing";
import { flags } from "longshot/game";
import { loadFloors } from "../src/floors.ts";
import type { Check } from "../src/checks.ts";
import type { ShopPlan } from "../src/shops.ts";
import { gives, shopsInForce, soldHooks, watchShelves, type ShelfCheck } from "../src/shopsales.ts";
import * as pickups from "../src/pickswap.ts";
import { seedSummary, nextSeedDefaults } from "../src/fixed.ts";

async function shop(game: FakeGame, ids = [2, 5]) {
  const item = "Item_Dungeon_SmallKey";
  const rows = ids.map(i => ({ id: "adult_potion_" + i, flag: "~Sale" + i, price: 10, item, g: "Goods" }));
  const checks = rows.map(r => ({ id: r.id, name: r.id, folder: "Town", at: [1, 1, 1],
    shelf: { flag: "HavePlayedGetEvent." + r.flag.slice(1), item, price: 10 } } as unknown as ShelfCheck));
  await game.start();
  game.enterMap("Town_Adult");
  for (const s of checks) game.setFlag(s.shelf.flag, 1, { kind: "bool" });
  game.setPlayer({ rupees: 90, position: { x: 1, y: 1, z: 1 } });
  game.setFlag("Shop_SelectItemPrice", 10, { kind: "int" });
  const sold: string[] = [];
  soldHooks.push(id => sold.push(id));
  shopsInForce({ S: rows } as unknown as ShopPlan);
  const messages: string[] = [];
  watchShelves(checks, { info: text => messages.push(String(text)), warn: text => messages.push(String(text)) });
  await game.frames(2);
  async function pay(index: number, rupees: number) {
    game.setFlag("Shop_SelectItemIndex", index, { kind: "int" });
    game.setPlayer({ rupees, position: { x: 1, y: 1, z: 1 } });
    await game.frames(1);
  }
  return { pay, sold, item, checks, messages };
}

export default {
  "B-S1 partial shop cannot identify a kept purchase by price and item alone": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, item, messages } = await shop(game, [2]);
      await pay(-1, 80);
      game.takeItem(item, 1, "bought");
      await game.frames(3);
      await pay(2, 70);
      assert.deepEqual(sold, [], "matching gain closed a shuffled shelf without a cursor");
      assert.ok(messages.some(m => m.includes("unresolved purchase")));
    },
  },
  "B-S1 missing cursor and no gain cannot sell a partial shop's only price match": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, item } = await shop(game, [2]);
      await pay(-1, 80);
      await pay(2, 70); // a second payment forces the same final decision as a timeout
      assert.deepEqual(sold, [], "price alone closed a shuffled shelf");
      game.takeItem(item, 1, "bought");
      await game.frames(3);
      assert.deepEqual(sold, ["adult_potion_2"]);
    },
  },
  "B-S1 a known kept purchase cannot claim a later gain": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, item } = await shop(game, [2]);
      await pay(7, 80);
      game.takeItem(item, 1, "bought");
      await game.frames(3);
      assert.deepEqual(sold, [], "kept purchase closed a shuffled shelf");
    },
  },
  "B-S1 consuming an empty bottle does not buy a bottle": (_game, assert) => {
    const before = { rupees: 80, maxLife: 12, items: { Item_Bottle: 1 } };
    assert.equal(gives("Item_Bottle", before, { ...before, items: { Item_Bottle: 0 } }, []), false);
    assert.equal(gives("Item_Bottle", before, { ...before, items: { Item_Bottle: 2 } }, []), true);
  },
  "Review15 ordinary purchase at a tied price stays quiet": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, messages } = await shop(game);
      await pay(3, 80);
      await pay(2, 70);
      assert.deepEqual(sold, []);
      assert.ok(!messages.some(m => m.includes("unresolved purchase")), JSON.stringify(messages));
      assert.ok(messages.some(m => m.includes("not a shuffled shelf")));
    },
  },
  "Review15 floor reads request only indexed rooms and survive one failed layer": {
    fake: true, run: async (game, assert) => {
      await game.start();
      const calls: string[] = [];
      const source = {
        mapFrame: async () => null,
        mapParam: async () => ({ Floor: [{ name: "1F" }, { name: "2F" }], Room: [{ Floor: [1] }] }),
        placements: async (name: string, filter: {param?:string}) => {
          calls.push(name + "/" + filter?.param);
          if (name === "Temple") throw Error("limit");
          return name === "Temple_Adult" ? [{ id: "x", params: { DefaultDungeonRoomIndex: 0 } }] : [];
        },
      };
      const found = await loadFloors("Temple", [{ id: "x", name: "test" } as Check], source as never);
      assert.deepEqual(calls, ["", "_Child", "_Adult", "_01"].map(s => "Temple" + s + "/DefaultDungeonRoomIndex"));
      assert.deepEqual(found.map(f => f.name), ["2F"]);
    },
  },
  "Review15 two fast purchases cannot rule out a kept shelf on the second payment": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, item, messages } = await shop(game);
      await pay(5, 80);
      await pay(-1, 70);
      game.takeItem(item, 1, "bought");
      await game.frames(3);
      await pay(2, 60);
      assert.deepEqual(sold, ["adult_potion_5"]);
      assert.ok(messages.some(m => m.includes("unresolved purchase")));
    },
  },
  "Review15 two fast purchases drop the previously resolved shelf in a fully shuffled shop": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, item, checks } = await shop(game, [2, 5, 0, 1, 3, 4, 6, 7]);
      for (const s of checks.slice(2)) game.setFlag(s.shelf.flag, 0, { kind: "bool" });
      await pay(5, 80);
      await pay(-1, 70);
      game.takeItem(item, 1, "bought");
      await game.frames(3);
      assert.deepEqual(sold, ["adult_potion_5", "adult_potion_2"]);
    },
  },
  "Review15 unresolved ties report the cursor and warn without guessing": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, messages } = await shop(game);
      await pay(-1, 80);
      await pay(5, 70);
      assert.deepEqual(sold, []);
      assert.ok(messages.some(m => m.includes("index=-1 price=10 shelf=none")), JSON.stringify(messages));
      assert.ok(messages.some(m => m.includes("unresolved purchase")), "no warning");
    },
  },
  "Review15 load drops pending sales and unwritten flags": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, checks } = await shop(game);
      game.saveGame(2);
      await game.frames(2);
      game.setState({ mode: "movie" });
      await pay(5, 80);
      await pay(2, 70);
      assert.deepEqual(sold, ["adult_potion_5"]);
      game.loadSlot(2);
      game.enterMap("Town_Adult");
      game.setPlayer({ rupees: 90, position: { x: 1, y: 1, z: 1 } });
      game.setState({ mode: "play" });
      await game.frames(3);
      assert.equal(flags.get(checks[1].shelf.flag), 1, "previous save wrote its mark");
      await pay(2, 80);
      assert.deepEqual(sold, ["adult_potion_5"], "previous save granted its pending key");
    },
  },
  "Review15 title cancels pending sales before another playthrough": {
    fake: true, run: async (game, assert) => {
      const { pay, sold } = await shop(game);
      await pay(5, 80);
      game.setState({ mode: "title" });
      await game.frames(2);
      game.enterMap("Town_Adult");
      await game.frames(2);
      await pay(2, 70);
      assert.deepEqual(sold, [], "the earlier game left an unresolved sale");
    },
  },
  "Review15 conflicting cursor vetoes a lone shelf with no gain": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, messages } = await shop(game, [2]);
      await pay(5, 80);
      await pay(2, 70);
      assert.deepEqual(sold, []);
      assert.ok(!messages.some(m => m.includes("unresolved purchase")), JSON.stringify(messages));
      assert.ok(messages.some(m => m.includes("not a shuffled shelf")));
    },
  },
  "Review15 naming mode is stored once and a changed host warns without overwriting": (_game, assert) => {
    const state = new Map<string, string>();
    const check = pickups.checkPickupNames;
    assert.ok(typeof check === "function", "no save naming guard");
    assert.equal(check(state, true), null);
    assert.equal(check(state, true), null);
    assert.ok(check(state, false)?.includes("different"));
    assert.equal(check(state, true), null);
    const legacy = new Map<string, string>();
    assert.ok(check(legacy, false)?.includes("Ice Arrows"));
    assert.ok(check(legacy, true)?.includes("different"));
  },
  "Review15 show fixed child entrances": (_game, assert) => {
    const values = { ...nextSeedDefaults(), rando_entrances: 2 };
    assert.ok(seedSummary(1, "test", values).some(s => s.includes("Dodongo") && s.includes("Spirit Temple")));
  },
} satisfies Tests;
