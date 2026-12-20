// Willow Woods's bug 22 (the willow-woods mod's holders.ts): a Bow found with no quiver shot nothing, as the game gives
// the first quiver in its own Bow's scene, not with the item. Way 2 gives a Bow by a reward, a sale or a grant; and with
// Progressive items a quiver found first gives the Bow. Fake game: main.test.ts's made-up maps, the seed in force.

import type { FakeGame, Tests } from "longshot/testing";
import { MAP_A, MAP_B, setUp } from "./main.test.ts";
import { bagNeeded, grantPrize, grantResolved, holdersNeeded } from "../src/holders.ts";

async function inForce(game: FakeGame): Promise<void> {
  setUp(game, 5);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  game.fresh();
  await game.frames(1);
  game.enterMap(MAP_B);
  await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
}

import { startPickSwaps } from "../src/pickswap.ts";
import { pickupGameName } from "../src/drops.ts";

export default {
  "Bug 577 resolved rewards keep their tier and key": async (_game, assert) => {
    const seen: unknown[] = [];
    const options = { key: "look:7", count: 1 };
    const item = "Item_NutBag_Medium";
    const result = await grantResolved(item, options, async (name, opts) => {
      seen.push([name, opts]);
      return "given";
    });
    assert.equal(result, "given");
    assert.deepEqual(seen, [[item, { ...options, exact: true }]]);
    seen.length = 0;
    await grantResolved(item, options, async (name, opts) => {
      seen.push([name, opts]);
      if (opts && "exact" in opts) throw new Error('grant: its options have no field "exact" in API 0.1');
      return "given";
    });
    assert.deepEqual(seen, [[item, { ...options, exact: true }], [item, options]]);
    let attempts = 0;
    try {
      await grantResolved(item, options, async () => { attempts++; throw new Error("queue full for exact grant"); });
      assert.fail("grant should fail");
    } catch (e) { assert.ok(String(e).includes("queue full")); }
    assert.equal(attempts, 1);
  },
  "ammunition room: throwing inventory still sends the keyed prize": (_game, assert) => {
    const sent: string[] = [];
    void grantPrize("Item_DekuNut", { key: "skull", count: 5 }, (name, opts) => {
      sent.push(name + ":" + opts?.key + ":" + opts?.count);
      return new Promise<never>(() => {});
    }, () => { throw new Error("inventory unavailable"); });
    assert.deepEqual(sent, ["Item_DekuNut:skull:5"]);
  },
  "ammunition room: unknown bag count still sends only the prize": (_game, assert) => {
    const sent: string[] = [];
    void grantPrize("Item_DekuStick", { key: "skull" }, name => {
      sent.push(name);
      return new Promise<never>(() => {});
    }, name => name.endsWith("_Medium") ? null : 0);
    assert.deepEqual(sent, ["Item_DekuStick"]);
  },
  "ammunition room: no granted event or promise settlement needed": (_game, assert) => {
    for (const [ammo, bag] of [["Item_DekuNut", "Item_NutBag_Small"], ["Item_DekuStick", "Item_StickBag_Small"]]) {
      const calls: string[] = [];
      const send = (name: string, opts?: {count?: number}) => {
        calls.push(name + ":" + (opts?.count ?? 1));
        return new Promise<never>(() => {});
      };
      void grantPrize(ammo, { key: "test", count: 5 }, send, () => 0);
      assert.deepEqual(calls, [bag + ":1", ammo + ":5"]);
      calls.length = 0;
      void grantPrize(ammo, { key: "other" }, send, n => Number(n === bag));
      assert.deepEqual(calls, [ammo + ":1"]);
    }
  },
  "ammunition room: a pickup requests the first bag before a grant can wait": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      const prizes = ["Item_DekuNut", "Item_DekuStick"];
      startPickSwaps(prizes, [], [], "77", undefined, undefined, undefined, ["nut", "stick"]);
      for (let i = 0; i < prizes.length; i++) {
        const item = prizes[i], bag = i ? "Item_StickBag_Small" : "Item_NutBag_Small";
        game.takeItem(pickupGameName(i), 1, "pickedUp");
        await game.frames(60);
        const calls = game.grants.filter(g => g.item === bag || g.item === item);
        assert.deepEqual(calls.map(g => g.item), [bag, item], "only one ammo grant, after " + bag);
        assert.equal(calls[1].key, "skull:77:" + (i ? "stick" : "nut"));
      }
    },
  },

  "Bug 316: soil Skulltulas count an emptied letter bottle, milk and other bottles, never a temporary lake letter": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      const bottle = "IsGet.Item_Bottle";
      const letter = "IsGet.Item_Bottle_Letter";
      const king = "HavePlayedEvent.Get_StoneOfWater_ShowLetter";
      game.setFlag(bottle, 0, { kind: "bool" });
      game.setFlag(letter, 1, { kind: "bool" });
      game.setFlag(king, 0, { kind: "bool" });
      game.setHeld("Item_Bottle_Letter", 1);
      await game.frames(60);
      assert.equal(game.flag(bottle), 0, "the lake may take its letter back");
      game.setHeld("Item_Bottle_Letter", 0);
      await game.frames(60);
      assert.equal(game.flag(bottle), 0, "the letter flag alone can remain after a swap");
      game.setFlag(king, 1, { kind: "bool" });
      await game.frames(60);
      assert.equal(game.flag(bottle), 1, "King Zora took the letter and left an empty bottle");

      game.setFlag(bottle, 0, { kind: "bool" });
      game.setFlag(letter, 0, { kind: "bool" });
      game.setFlag(king, 0, { kind: "bool" });
      game.setFlag("IsGet.Item_Bottle_Milk", 1, { kind: "bool" });
      await game.frames(60);
      assert.equal(game.flag(bottle), 1, "Talon's milk was drunk");
      game.setFlag(bottle, 0, { kind: "bool" });
      game.setFlag("IsGet.Item_Bottle_Milk", 0, { kind: "bool" });
      game.setHeld("Item_Bottle_Fairy", 1);
      await game.frames(60);
      assert.equal(game.flag(bottle), 1, "a filled bottle in the pouch");
      assert.deepEqual(game.faults, []);
    },
  },

  "pure: the holders a Bow or a Slingshot needs; the first bag a mod's nuts or sticks need": (_game, assert) => {
    const holding = (...names: string[]) => (n: string): number => (names.includes(n) ? 1 : 0);
    assert.deepEqual(holdersNeeded(holding("Item_Range_Bow")), ["Item_Quiver_Small"]);
    assert.deepEqual(holdersNeeded(holding("Weapon_Range_Bow", "Item_Quiver_Medium")), []);
    assert.deepEqual(holdersNeeded(holding("Item_Quiver_Medium")), [], "a quiver with no Bow: nothing to carry");
    assert.deepEqual(holdersNeeded(holding("Item_Range_SlingShot", "Item_Range_Bow")), ["Item_Quiver_Small", "Item_BulletBag_Small"]);
    assert.equal(bagNeeded("Item_DekuNut_Bundle", holding()), "Item_NutBag_Small");
    assert.equal(bagNeeded("Item_DekuNut_Bundle", holding("Item_NutBag_Medium")), null);
    assert.equal(bagNeeded("Item_DekuStick", holding()), "Item_StickBag_Small");
    assert.equal(bagNeeded("Item_Bomb", holding()), null);
  },

  "a Bow held with no quiver brings the smallest quiver, once; a Slingshot its Bullet Bag (bug 22)": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      const holders = () => game.grants.filter((g) => g.key?.startsWith("holder:")).map((g) => g.item);
      game.setHeld("Item_Range_Bow", 1);
      await game.waitFor(() => holders().length > 0, 300);
      assert.deepEqual(holders(), ["Item_Quiver_Small"]);
      game.setHeld("Item_Quiver_Small", 1);
      game.setHeld("Weapon_Range_SlingShot", 1);
      await game.frames(120);
      assert.deepEqual(holders(), ["Item_Quiver_Small", "Item_BulletBag_Small"], "the quiver once, then the bag");
      assert.deepEqual(game.faults, []);
    },
  },
} satisfies Tests;
