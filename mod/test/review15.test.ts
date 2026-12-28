import type { FakeGame, Tests } from "longshot/testing";
import { flags } from "longshot/game";
import { loadFloors } from "../src/floors.ts";
import type { Check } from "../src/checks.ts";
import type { ShopPlan } from "../src/shops.ts";
import { gives, shopsInForce, soldHooks, watchShelves, type ShelfCheck } from "../src/shopsales.ts";
import * as pickups from "../src/pickswap.ts";
import { seedSummary, nextSeedDefaults } from "../src/fixed.ts";
import { TRIFORCE_ITEM } from "../src/triforce.ts";

async function shop(game: FakeGame, ids = [2, 5], item = "Item_Dungeon_SmallKey", items: readonly string[] = []) {
  const rows = ids.map((i, k) => ({ id: "adult_potion_" + i, flag: "~Sale" + i, price: 10, item: items[k] ?? item, g: "Goods" }));
  const checks = rows.map(r => ({ id: r.id, name: r.id, folder: "Town", at: [1, 1, 1],
    shelf: { flag: "HavePlayedGetEvent." + r.flag.slice(1), item: r.item, price: 10 } } as unknown as ShelfCheck));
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

/** Longshot's notices on screen, as the player reads them. */
const notices = (game: FakeGame): string => game.ui.tree().filter((t) => t.modId === "engine:notices" && !t.closed).map((t) => game.ui.text(t.node)).join(" / ");
const MINUTE = 61 * 60;   // (frames: longer than a payment waits for its item)
/** A shop with all eight shelves shuffled, of which only the first `open` are still for sale. */
async function fullShop(game: FakeGame, open: number, item?: string) {
  const s = await shop(game, [2, 5, 0, 1, 3, 4, 6, 7], item);
  for (const c of s.checks.slice(open)) game.setFlag(c.shelf.flag, 0, { kind: "bool" });
  await game.frames(2);
  return s;
}

export default {
  // ---- bug 1007: rupees that leave the purse near a shop and are no purchase there (a scrub's ware, bought at its door) ----
  // (at a payment the game leaves the cursor on the ware until the buy screen opens again, after the item's scene: 47 of 47
  //  sales in the kept logs. Off every shelf, or on one of another price, nothing says that a shelf was paid for)
  ...Object.fromEntries(([["off every shelf", -1, 10], ["still on a shelf of another price", 2, 440]] as const).flatMap(([what, index, price]) => [
    [`bug 1007: a payment of the only shelf's price, the cursor ${what}: a minute later it is still for sale, and nothing is said`, {
      fake: true, timeout: 9000, run: async (game, assert) => {
        const { pay, sold, item, checks, messages } = await fullShop(game, 1);
        game.setFlag("Shop_SelectItemPrice", price, { kind: "int" });
        await pay(index, 80);
        await game.frames(MINUTE);
        assert.deepEqual(sold, [], messages.join(" | "));
        assert.equal(flags.get(checks[0]!.shelf.flag), 1, "still for sale");
        assert.doesNotMatch(notices(game), /purchase/, "a wrong notice: " + notices(game));
        // (and it can be bought: the cursor on it, then its item)
        game.setFlag("Shop_SelectItemPrice", 10, { kind: "int" });
        await pay(2, 70);
        game.takeItem(item, 1, "bought");
        await game.frames(3);
        assert.deepEqual(sold, ["adult_potion_2"], messages.join(" | "));
      },
    }],
    [`bug 1007: such a payment, the cursor ${what}, then a real one a moment later: the shelf is sold once, by the real one`, {
      fake: true, timeout: 9000, run: async (game, assert) => {
        const { pay, sold, item, messages } = await fullShop(game, 1);
        game.setFlag("Shop_SelectItemPrice", price, { kind: "int" });
        await pay(index, 80);
        await game.frames(60);
        game.setFlag("Shop_SelectItemPrice", 10, { kind: "int" });
        await pay(2, 70);
        assert.deepEqual(sold, [], "nothing came yet: " + messages.join(" | "));
        game.takeItem(item, 1, "bought");
        await game.frames(3);
        assert.deepEqual(sold, ["adult_potion_2"], messages.join(" | "));
      },
    }],
  ] as [string, Tests[string]][])),
  "bug 1007: a payment off every shelf, two shelves at its price: no word of a purchase that was none": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const { pay, sold, messages } = await fullShop(game, 2);
      await pay(-1, 80);
      await game.frames(MINUTE);
      assert.deepEqual(sold, []);
      assert.ok(messages.some((m) => m.includes("unresolved purchase")), "the log has it");
      assert.doesNotMatch(notices(game), /purchase/, "a wrong notice: " + notices(game));
    },
  },
  // (rupees paid while the shop's keeper talks are a purchase at one of its shelves, whichever: the player is told)
  ...Object.fromEntries(([["the keeper talking: the player is told", 1, 0, true], ["a scrub talking at its door: nothing is said", 0, 0, false],
    ["a scrub talking, in a save made as a keeper talked: nothing is said", 1, 1, false]] as const).map(([what, visit, saved, told]) => [
    `bug 1007: a payment off every shelf for a Triforce Piece's price, ${what}, and nothing is marked`, {
      fake: true, timeout: 9000, run: async (game, assert) => {
        const VISIT = "UI_IsPlayingShopEvent";
        game.setFlag(VISIT, saved, { kind: "bool" });
        const { pay, sold, checks, messages } = await fullShop(game, 1, TRIFORCE_ITEM);
        game.setState({ mode: "movie" }).setFlag(VISIT, visit, { kind: "bool" }); await game.frames(30);
        await pay(-1, 80); await game.frames(120);
        game.setState({ mode: "play" }).setFlag(VISIT, 0, { kind: "bool" });
        await game.frames(MINUTE);
        assert.deepEqual([sold, flags.get(checks[0]!.shelf.flag)], [[], 1], messages.join(" | "));
        assert.ok(messages.some((m) => m.includes("unresolved purchase")), "the log has it");
        if (told) assert.match(notices(game), /Could not identify the purchased shelf/);
        else assert.doesNotMatch(notices(game), /purchase/, "a wrong notice: " + notices(game));
      },
    } satisfies Tests[string]] as const)),
  "bug 1007: a sale by the cursor whose item is never seen is marked after a minute, as before": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const { pay, sold, messages } = await fullShop(game, 1);
      await pay(2, 80);
      await game.frames(MINUTE);
      assert.deepEqual(sold, ["adult_potion_2"], messages.join(" | "));
    },
  },
  "bug 1007: a payment whose shelf the cursor names wrongly is still told to the player": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      // (seven shelves of the shop are not the seed's: the cursor on a place, at the price paid, that no shelf here has)
      const { pay, sold } = await shop(game, [2]);
      await pay(9, 80);
      await game.frames(MINUTE);
      assert.deepEqual(sold, []);
      assert.match(notices(game), /Could not identify the purchased shelf/);
    },
  },
  // (Affordable prices, purse 190 of 200: the Red and the Purple Rupee both cost 10 and both fill the wallet)
  "bug 1088: with a nearly full wallet the rupee shelf bought is ticked, the other stays for sale, and nothing is asked": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const { sold, checks, messages } = await shop(game, [2, 5], undefined, ["TBox_Rupee_Red", "TBox_Rupee_Purple"]);
      const purse = async (rupees: number): Promise<void> => { game.setPlayer({ rupees, maxRupees: 200, position: { x: 1, y: 1, z: 1 } }); await game.frames(2); };
      await purse(190);
      game.setFlag("Shop_SelectItemIndex", 5, { kind: "int" });
      await purse(180);
      await purse(200);
      await game.frames(MINUTE);
      assert.deepEqual(sold, ["adult_potion_5"], messages.join(" | "));
      assert.deepEqual(checks.map((c) => flags.get(c.shelf.flag)), [1, 0], "the Purple Rupee's shelf alone");
      assert.doesNotMatch(notices(game), /purchase/, notices(game));
    },
  },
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
