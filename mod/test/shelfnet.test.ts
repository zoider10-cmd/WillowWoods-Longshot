// Two upgrades of one family on one shop's shelves, bought in one visit. The game's shop is one event from the first look
// to the goodbye (DisplayShop: Root_Buy to Buy_End, UI_IsPlayingShopEvent true all the while; after a sale it opens the
// shelves again), so the rule that makes the second one the family's next is set while that event runs, and a rule set so
// did not always apply: the same Hookshot came twice, and the Longshot was lost for good. The net under the shelves
// (src/shelfnet.ts) gives what did not come, once.
import type { FakeGame, Tests } from "longshot/testing";
import { flags } from "longshot/game";
import { held } from "longshot/items";
import player from "longshot/player";
import { AMMO_PAID_KEY, ammoOf } from "../src/ammopaid.ts";
import { grantResolved } from "../src/holders.ts";
import { startProgressive } from "../src/progressive.ts";
import { recordOf } from "../src/saveseed.ts";
import type { ShopPlan } from "../src/shops.ts";
import { shopsInForce, soldHooks, watchShelves, type ShelfCheck } from "../src/shopsales.ts";
import { MAP_B } from "./main.test.ts";
import { inForce } from "./progressive.test.ts";

const HOOK = "Item_Hookshot", LONG = "Item_Longshot", AT = { x: 1, y: 1, z: 1 }, SHOP = "UI_IsPlayingShopEvent";

/** A shop with these items on its first shelves, ten rupees each, Link before it with the seed in force. */
async function shop(game: FakeGame, items: string[], progressive = true, called: Record<string, string> = {}, prices: number[] = []) {
  await inForce(game, "", MAP_B);
  const rows = items.map((item, i) => ({ id: "market_" + i, flag: "~Pair" + i, price: prices[i] ?? 10, item, g: "Goods", ...(called[item] ? { n: called[item] } : {}) }));
  const checks = rows.map((r) => ({ id: r.id, name: r.id, folder: "Town", at: [1, 1, 1],
    shelf: { flag: "HavePlayedGetEvent." + r.flag.slice(1), item: r.item, price: r.price } } as unknown as ShelfCheck));
  game.enterMap("Town_Adult");
  for (const s of checks) game.setFlag(s.shelf.flag, 1, { kind: "bool" });
  game.setPlayer({ rupees: 90, maxRupees: 99, position: AT });
  count(game, 100);
  game.setFlag("Shop_SelectItemPrice", 10, { kind: "int" }).setFlag(SHOP, 0, { kind: "bool" });
  startProgressive("5", progressive, []);
  shopsInForce({ S: rows } as unknown as ShopPlan);
  watchShelves(checks, { info: () => {}, warn: () => {} });
  await game.frames(120);
  const start = game.grants.length;
  return {
    enter: async () => { game.setState({ mode: "movie" }).setFlag(SHOP, 1, { kind: "bool" }); await game.frames(60); },
    leave: async (frames = 120) => { game.setFlag(SHOP, 0, { kind: "bool" }).setState({ mode: "play" }); await game.frames(frames); },
    /** The shelf paid for as the game does it: the rupees first, the item (null: nothing new) half a second later. */
    pay: async (index: number, came: string | null) => {
      game.setFlag("Shop_SelectItemIndex", index, { kind: "int" });
      game.setPlayer({ rupees: (player.state()?.rupees ?? 0) - 10, position: AT });
      await game.frames(30);
      if (came) game.setHeld(came, 1);
      await game.frames(60);
    },
    /** Ammunition paid for that comes: told by the shelf's own name, as the game tells a sale, `n` of it held then. */
    buy: async (index: number, ammo: string, n: number) => {
      game.setFlag("Shop_SelectItemIndex", index, { kind: "int" });
      game.setPlayer({ rupees: (player.state()?.rupees ?? 0) - 10, position: AT });
      await game.frames(30);
      game.takeItem(items[index]!, 1, "bought").setHeld(ammo, n);
      await game.frames(60);
    },
    given: () => game.grants.slice(start).filter((g) => /shelf/.test(String(g.key))).map((g) => [g.key, g.item]),
  };
}
const SILVER = "Armor_Adult_Gauntlet_Silver";
const BOMBS = "Item_BombBundle_Small";
/** Link's rupees, those a grant put in the fake's pouch too. */
const COUNT = "PlayReport_PlaySecond";   // (the game's own seconds played, saved with the purse)
const count = (game: FakeGame, seconds: number): FakeGame => game.setFlag(COUNT, seconds, { kind: "int" });
/** Seconds of play, the game's count going on with them. */
async function play(game: FakeGame, seconds: number): Promise<void> {
  for (let k = 0; k < seconds; k++) { await game.frames(60); count(game, (flags.get(COUNT) as number) + 1); }
}
/** Whether the save's record holds no debt: true from the frame the rupees are written in, which the purse shows later. */
const clear = (): boolean => ((recordOf(AMMO_PAID_KEY) as { owed?: unknown[] } | undefined)?.owed ?? []).length === 0;
const purse = (): number => (player.state()?.rupees ?? 0) + (held("Obj_Rupee_Green") ?? 0);
const paid = (id: number, item: string) => [`shelf:5:market_${id}`, item];

export default {
  "shelf net: two of one family in one visit, the second the first again: the family's next comes once the visit is over, and once only": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [HOOK, LONG]);
      await s.enter();
      await s.pay(0, HOOK);
      await s.pay(1, null);
      game.setState({ mode: "play" });   // (whatever the mode says between two talks, the visit is still on)
      await game.frames(2400);   // (he looks on for longer than any scene lasts)
      assert.deepEqual(s.given(), [], "not while the shop still sells");
      await s.leave();
      assert.deepEqual(s.given(), [paid(0, LONG)]);
      await game.frames(600);
      assert.equal(s.given().length, 1);
      await s.enter();
      await s.leave();
      assert.equal(s.given().length, 1);
    },
  },
  "shelf net: what came as it should is given nothing more, two of a family or one": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [HOOK, LONG, "Item_Scale_Silver"]);
      await s.enter();
      await s.pay(0, HOOK);
      await s.pay(1, LONG);
      await s.pay(2, "Item_Scale_Silver");
      await s.leave(600);
      assert.deepEqual(s.given(), []);
    },
  },
  "shelf net: a family Link has whole, an item of no family and a seed without Progressive items are given nothing": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [HOOK, "Item_Bomb"]);
      game.setHeld(HOOK, 1).setHeld(LONG, 1);
      await game.frames(120);
      await s.enter();
      await s.pay(0, null);
      await s.pay(1, null);
      await s.leave(600);
      assert.deepEqual(s.given(), []);
    },
  },
  "shelf net: without Progressive items a shelf's own item is all it gives": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [HOOK, LONG], false);
      await s.enter();
      await s.pay(0, null);
      await s.leave(600);
      assert.deepEqual(s.given(), []);
    },
  },
  "shelf net: the shop's own save, made before the item is made good, still has it owed after a load, and a load after it gives no second": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [HOOK, LONG]);
      await s.enter();
      await s.pay(0, HOOK);
      await s.pay(1, null);
      game.saveGame(1);   // (the game saves after every sale, the visit still on: the shop's flag is true in that save)
      await game.frames(5);
      game.loadSlot(1);
      await game.frames(5);
      game.enterMap("Town_Adult").setHeld(HOOK, 1).setPlayer({ rupees: 70, position: AT }).setFlag(SHOP, 1, { kind: "bool" });
      await game.frames(300);
      assert.deepEqual(s.given(), [paid(0, LONG)]);
      // (the same save again: the item asked for already comes back by Longshot's own queue)
      game.loadSlot(1);
      await game.frames(5);
      game.enterMap("Town_Adult").setHeld(HOOK, 1).setPlayer({ rupees: 70, position: AT });
      await game.frames(600);
      assert.equal(s.given().length, 1);
    },
  },
  "shelf net: an upgrade another check gives meanwhile is not taken for the shelf's": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, ["Item_BombBag_Small", "Item_Bomb"]);
      await s.enter();
      await s.pay(0, null);
      game.takeItem("Item_BombBag_Small", 1, "script");
      game.setHeld("Item_BombBag_Small", 1);
      await game.frames(30);
      await s.leave(600);
      assert.deepEqual(s.given(), [paid(0, "Item_BombBag_Medium")]);
    },
  },
  // (bug 797 a: the first Hookshot was a Skulltula's, asked before the talk; Longshot gives none in a scene. He had none at
  //  the payment, so the shelf gave the first too, and the gift that came after the goodbye was nothing new)
  "shelf net: an upgrade still on its way when the shelf is paid, come after the goodbye: the step it lost to the shelf is given": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [HOOK, "Item_Bomb"]);
      game.setState({ mode: "movie" });
      void grantResolved(HOOK, { key: "skull:5:one" });
      await s.enter();
      await s.pay(0, HOOK);
      assert.equal(game.grants.find((g) => g.key === "skull:5:one")?.state, "queued", "it waits for the talk's end");
      await s.leave(600);
      assert.equal(game.grants.find((g) => g.key === "skull:5:one")?.state, "given");
      assert.deepEqual(s.given(), [paid(0, LONG)]);
    },
  },
  // (what Longshot gives again after a load is not in that save's bag: the Skulltula's is a step of its own there too, and
  //  the net's own is not asked for twice)
  "shelf net: the same, and the shop's own save loaded after it: both come again, and nothing more is given": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const SMALL = "Item_BombBag_Small", s = await shop(game, [SMALL, "Item_Bomb"]);
      game.setState({ mode: "movie" });
      void grantResolved(SMALL, { key: "skull:5:one" });
      await s.enter();
      await s.pay(0, SMALL);
      game.saveGame(1);
      await s.leave(600);
      assert.deepEqual(s.given(), [paid(0, "Item_BombBag_Medium")]);
      for (let k = 0; k < 2; k++) {
        game.loadSlot(1);
        await game.frames(5);
        game.enterMap("Town_Adult").setHeld(SMALL, 1).setPlayer({ rupees: 80, position: AT });
        await game.frames(600);
        assert.ok(held("Item_BombBag_Medium") && !held("Item_BombBag_Large"), "the two steps he found, no third");
      }
      assert.deepEqual([...new Set(s.given().map((g) => g.join(" ")))], [paid(0, "Item_BombBag_Medium").join(" ")]);
    },
  },
  "shelf net: a family of three tiers: its own grant come back after a load is not taken for another check's": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, ["Item_BombBag_Small", "Item_BombBag_Medium"]);
      await s.enter();
      await s.pay(0, "Item_BombBag_Small");
      await s.pay(1, null);
      game.saveGame(1);
      await s.leave();
      assert.deepEqual(s.given(), [paid(0, "Item_BombBag_Medium")]);
      for (let k = 0; k < 2; k++) {
        game.loadSlot(1);
        await game.frames(5);
        game.enterMap("Town_Adult").setHeld("Item_BombBag_Small", 1).setPlayer({ rupees: 70, position: AT });
        await game.frames(600);
      }
      assert.deepEqual([...new Set(s.given().map((g) => g.join(" ")))], [paid(0, "Item_BombBag_Medium").join(" ")]);
    },
  },
  "shelf net: he had the first tier already, and the shelf gave it again: the next is given": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [HOOK, "Item_Bomb"]);
      game.setHeld(HOOK, 1);
      await game.frames(120);
      await s.enter();
      await s.pay(0, null);
      await s.leave();
      assert.deepEqual(s.given(), [paid(0, LONG)]);
    },
  },
  "shelf net: the cursor on an upgrade's shelf, another shelf's item come: nothing is owed": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [HOOK, "Item_Bomb"]);
      await s.enter();
      await s.pay(0, "Item_Bomb");
      await s.leave(600);
      assert.deepEqual(s.given(), []);
    },
  },
  // (bug 855's review: a tunic's names begin as the Gauntlets' do, and an upgrade he has is no ware that shows no gain)
  "bug 855: the Silver Gauntlets bought with the Silver ones held, Progressive items on: the Golden ones come, once": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, ["Item_Gauntlet_Silver"], true, { Item_Gauntlet_Silver: SILVER });
      game.setHeld("Item_Gauntlet_Silver", 1).setHeld(SILVER, 1);
      await game.frames(60);
      await s.enter();
      await s.pay(0, null);
      await s.leave(600);
      assert.deepEqual(s.given(), [paid(0, "Item_Gauntlet_Gold")]);
    },
  },
  "bug 855: the Silver Gauntlets bought with the Silver ones held, Progressive items off: a sale that waits for its item, as before": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const sold: string[] = [], s = await shop(game, ["Item_Gauntlet_Silver"], false, { Item_Gauntlet_Silver: SILVER });
      game.setHeld("Item_Gauntlet_Silver", 1).setHeld(SILVER, 1);
      await game.frames(60);
      soldHooks.push((id) => { sold.push(id); });
      await s.enter();
      await s.pay(0, null);
      assert.deepEqual(sold, []);
      game.takeItem("Item_Gauntlet_Silver", 1, "bought");
      await game.frames(3);
      assert.deepEqual(sold, ["market_0"]);
      await s.leave(600);
      assert.deepEqual(s.given(), []);
    },
  },
  // Bug 852 (seen in the game, 12-24: five bombs bought with no Bomb Bag, the rupees gone, no bomb)
  "bug 852: ammunition bought with no bag for it, nothing come: the rupees come back once, after the goodbye, and the shelf is bought": {
    fake: true, timeout: 12000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS, "TBox_ArrowBundle_Medium"]);
      await s.enter();
      await s.pay(0, null);
      await s.pay(1, null);
      assert.equal(purse(), 70, "nothing while the keeper talks");
      await s.leave(600);
      assert.equal(purse(), 90);
      assert.equal(flags.get("HavePlayedGetEvent.Pair0"), 0, "the shelf is bought: it cannot be paid for again");
      await game.frames(1200);
      assert.equal(purse(), 90, "and not again");
    },
  },
  "bug 852: with a bag for it nothing is given back, a full one too (the owner's yes was for no bag)": {
    fake: true, timeout: 12000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS, "TBox_DekuNutBundle", "TBox_ArrowBundle_Medium", "Item_BombchuBundle_Small"]);
      game.setHeld("Item_BombBag_Small", 1).setHeld("Item_Bomb", 20).setHeld("Item_Quiver_Small", 1).setHeld("Item_Arrow_Normal", 28);
      await s.enter();
      await s.pay(0, null);
      await s.buy(1, "Item_DekuNut", 5);   // (nuts bring their first bag)
      await s.buy(2, "Item_Arrow_Normal", 30);
      await s.buy(3, "Item_Bombchu", 5);
      await s.leave(600);
      assert.equal(purse(), 50, "four paid for");
    },
  },
  "bug 852: a wallet with less room than the price takes what fits, and the rest when there is room": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS]);
      await s.enter();
      await s.pay(0, null);
      game.setPlayer({ rupees: 95, maxRupees: 99, position: AT });
      await s.leave(600);
      assert.equal(purse(), 99);
      game.setPlayer({ rupees: 60, maxRupees: 99, position: AT });
      await game.frames(300);
      assert.equal(purse(), 66, "the rest once it fits");
      await game.frames(600);
      assert.equal(purse(), 66, "and no more");
    },
  },
  "bug 852: a bigger wallet bought in the same visit, nearly full after it: what fits, and the rest when there is room": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS, "Item_Wallet_Medium"]);
      await s.enter();
      await s.pay(0, null);
      await s.pay(1, "Item_Wallet_Medium");
      game.setPlayer({ rupees: 195, maxRupees: 200, position: AT });
      await s.leave(600);
      assert.equal(purse(), 200);
      game.setPlayer({ rupees: 100, maxRupees: 200, position: AT });
      await game.frames(600);
      assert.equal(purse(), 105);
    },
  },
  // (Longshot copies the mod's records at the request, and lets them wait up to ten seconds for the game's own file)
  ...Object.fromEntries([60, 240].map((fps) => [`bug 852: a save asked for just before the rupees come back, its purse written nine seconds later, holds the price once, at ${fps} frames a second`, {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS]), seconds = (n: number) => game.frames(Math.round(n * fps), { dt: 1 / fps });
      await s.enter();
      await s.pay(0, null);
      await s.leave(0);
      await seconds(0.5);
      game.saveGame(1);
      await seconds(9);
      const written = purse();
      count(game, 110);
      await seconds(6);
      assert.equal(purse(), 90, "it is not put off for ever");
      game.setHeld("Obj_Rupee_Green", 0).loadSlot(1).enterMap("Town_Adult").setState({ mode: "play" }).setPlayer({ rupees: written, maxRupees: 99, position: AT });
      count(game, 109);
      await seconds(15);
      assert.equal(purse(), 90);
    },
  }] satisfies [string, Tests[string]])),
  ...Object.fromEntries(([
    ["a third of a second after the goodbye", 20, 40],
    ["while a save holds the rupees up", 90, 0],
  ] as const).map(([when, before, more]) => [`bug 852: one free place in the bag, five bombs bought, one used ${when}: what came is paid for`, {
    fake: true, timeout: 12000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS]);
      game.setHeld("Item_BombBag_Small", 1).setHeld("Item_Bomb", 19);
      await s.enter();
      await s.buy(0, "Item_Bomb", 20);
      await s.leave(1);
      game.saveGame(1);
      await game.frames(before);
      game.setHeld("Item_Bomb", 19);
      await game.frames(more + 1200);
      assert.equal(purse(), 80);
    },
  }] satisfies [string, Tests[string]])),
  "bug 852: bombs with no bag, and the game brings both in the shop: paid for": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS]);
      await s.enter();
      await s.buy(0, "Item_Bomb", 5);
      game.setHeld("Item_BombBag_Small", 1);
      await s.leave(900);
      assert.equal(purse(), 80);
    },
  },
  // The purse may show what is written into it some frames late. What comes back for one payment is never more than was paid.
  ...Object.fromEntries([60, 240].flatMap((fps) => [1, 5, 30].flatMap((late) => ([[0, 0], [4, -1], [4, 0], [4, 1]] as const).map(([spent, when]) =>
    [`bug 852: the rupees back shown ${late} frames late at ${fps} frames a second${spent ? `, ${spent} spent ${when < 0 ? "before" : when ? "after" : "in the very frame"}` : ""}: the price once`, {
      fake: true, timeout: 12000, run: async (game, assert) => {
        const s = await shop(game, [BOMBS]), dt = 1 / fps, show = (rupees: number) => { game.setPlayer({ rupees, maxRupees: 500, position: AT }); };
        await s.enter();
        await s.pay(0, null);
        show(80);
        await s.leave(0);
        for (let k = 0; k < 20 * fps && !clear(); k++) await game.frames(1, { dt });
        assert.ok(clear());
        for (let k = 0; k < late; k++) { show(spent && when < 0 && k === late - 1 ? 80 - spent : 80); await game.frames(1, { dt }); }
        show(90 - (when <= 0 ? spent : 0));
        await game.frames(1, { dt });
        if (when > 0) show(90 - spent);
        await game.frames(20 * fps, { dt });
        assert.equal(purse(), 90 - spent);
      },
    }] satisfies [string, Tests[string]])))),
  ...Object.fromEntries([60, 240].map((fps) => [`bug 852: the rupees back never shown at all at ${fps} frames a second: written once more, and no more than that`, {
    fake: true, timeout: 12000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS]), dt = 1 / fps;
      await s.enter();
      await s.pay(0, null);
      await s.leave(0);
      for (let k = 0; k < 20 * fps && !clear(); k++) await game.frames(1, { dt });
      game.setPlayer({ rupees: 80, maxRupees: 500, position: AT });
      await game.frames(fps, { dt });
      assert.equal(purse(), 80, "not at once: it may only be late");
      await game.frames(9 * fps, { dt });
      assert.equal(purse(), 90);
      game.setPlayer({ rupees: 80, maxRupees: 500, position: AT });
      await game.frames(20 * fps, { dt });
      assert.equal(purse(), 80, "spent since");
    },
  }] satisfies [string, Tests[string]])),
  "bug 852: a rupee picked up just before: the game's own add, written late, does not take the rupees back": {
    fake: true, timeout: 12000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS]);
      await s.enter();
      await s.pay(0, null);
      await s.leave(50);
      game.takeItem("Obj_Rupee_Blue", 1);
      await game.frames(15);
      game.setPlayer({ rupees: 85, position: AT });
      await game.frames(900);
      assert.equal(purse(), 95);
    },
  },
  "bug 852: nothing is given back while the wallet's size is not known": {
    fake: true, timeout: 12000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS]);
      game.removeFeature("player.state.maxRupees");
      await s.enter();
      await s.pay(0, null);
      await s.leave(900);
      assert.equal(player.state()?.maxRupees, null);
      assert.equal(purse(), 80);
      assert.equal(clear(), false, "still due");
    },
  },
  // (bug 852's review: the notes read again, the purse and the seconds played going on as they were, or a file's own)
  ...Object.fromEntries(([
    ["a death that reads the notes again and keeps the purse", (game: FakeGame) => { game.loadSlot(1); }, 1],
    ["the last save gone back to with the purse kept", (game: FakeGame) => { game.reload(); }, 1],
    ["Try Again four times, the purse kept", (game: FakeGame) => { game.loadSlot(1); }, 4],
    ["a warp or Return home, a map loaded", (game: FakeGame) => { game.enterMap("KokiriForest_Child"); }, 2],
  ] as const).map(([what, how, times]) => [`bug 852: the rupees back, then ${what}: not a second time`, {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS]);
      await s.enter();
      await s.pay(0, null);
      game.saveGame(1);
      await game.frames(5);
      await s.leave(0);
      await play(game, 16);
      assert.equal(purse(), 90);
      for (let k = 0; k < times; k++) {
        const seconds = flags.get(COUNT) as number;
        how(game);
        // (the fake's load brings the save's purse and count: kept as they were here)
        count(game, seconds).setPlayer({ rupees: 90, maxRupees: 500, position: AT });
        await play(game, 20);
        assert.equal(purse(), 90, `time ${k + 1}`);
      }
      // (and kept so in a save made now)
      game.saveGame(1);
      await game.frames(5);
      assert.ok(clear());
    },
  }] satisfies [string, Tests[string]])),
  "bug 852: the rupees back, some spent, then a death that keeps the purse: not a second time": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS]);
      await s.enter();
      await s.pay(0, null);
      game.saveGame(1);
      await game.frames(5);
      await s.leave(0);
      await play(game, 16);
      assert.equal(purse(), 90);
      game.setPlayer({ rupees: 80, maxRupees: 99, position: AT });
      await play(game, 2);
      const seconds = flags.get(COUNT) as number;
      count(game.loadSlot(1), seconds).setPlayer({ rupees: 80, maxRupees: 99, position: AT });
      await play(game, 20);
      assert.equal(purse(), 80);
    },
  },
  "bug 852: the bag bought next in the same visit, with bombs of its own, does not hide that the first bombs never came": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS, "Item_BombBag_Small"]);
      await s.enter();
      await s.pay(0, null);
      await s.pay(1, "Item_BombBag_Small");
      game.setHeld("Item_Bomb", 20);
      await s.leave(600);
      assert.equal(purse(), 80);
    },
  },
  // (hunt 27, find A: holders.ts gives a Bow its first quiver, a full one, half a second after the goodbye)
  "bug 852: the first Bow bought, then arrows, which never came: the full quiver the mod gives the Bow after the goodbye does not hide it": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, ["Item_Range_Bow", "TBox_ArrowBundle_Medium"]);
      await s.enter();
      await s.pay(0, "Item_Range_Bow");
      await s.pay(1, null);
      await s.leave(10);
      game.setHeld("Item_Quiver_Small", 1).setHeld("Item_Arrow_Normal", 30);
      await game.frames(600);
      assert.equal(purse(), 80, "the Bow paid for, the arrows' price back");
    },
  },
  "bug 852: a Bow that brings its quiver in the shop: the arrows bought next come, and are paid for": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const s = await shop(game, ["Item_Range_Bow", "TBox_ArrowBundle_Medium"]);
      await s.enter();
      await s.pay(0, "Item_Range_Bow");
      game.setHeld("Item_Quiver_Small", 1);
      await s.buy(1, "Item_Arrow_Normal", 10);
      await s.leave(600);
      assert.equal(purse(), 70);
    },
  },
  "bug 852: a save made in the shop gives the rupees back at each load of it; one of before the payment gives none, and bought again they come back again": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS, "Item_Boomerang"]);
      count(game, 90).saveGame(2);   // (before the payment: 90 rupees, the shelf for sale)
      await game.frames(5);
      count(game, 100);
      await s.enter();
      await s.pay(0, null);
      game.saveGame(1);   // (in the shop: 80, the shelf bought)
      await game.frames(5);
      /** the save's own purse, bag and flags, as the game brings them */
      const load = async (slot: number): Promise<void> => {
        const before = slot === 2;
        count(game, before ? 90 : 101);
        game.setHeld("Obj_Rupee_Green", 0).loadSlot(slot).setFlag("HavePlayedGetEvent.Pair0", before ? 1 : 0, { kind: "bool" });
        game.enterMap("Town_Adult").setState({ mode: "play" }).setPlayer({ rupees: before ? 90 : 80, position: AT }).setFlag(SHOP, before ? 0 : 1, { kind: "bool" });
        await play(game, 15);
      };
      await load(1);
      assert.equal(purse(), 90, "left before the goodbye: they come after the load");
      await load(2);
      assert.equal(purse(), 90, "the save of before the payment: nothing paid, nothing back");
      await s.enter();
      await s.pay(0, null);
      await s.leave(900);
      assert.equal(purse(), 90, "bought again in it: back again");
      await load(2);
      assert.equal(purse(), 90, "and once more the save of before: nothing");
      await load(1);
      assert.equal(purse(), 90);
      game.saveGame(1);
      await game.frames(5);
      game.loadSlot(1).setFlag("HavePlayedGetEvent.Pair0", 0, { kind: "bool" }).enterMap("Town_Adult").setPlayer({ rupees: 90, position: AT });
      await game.frames(900);
      assert.equal(purse(), 90, "saved with them back: not a second time");
    },
  },
  // (bug 942: a sale saved before its item came is settled at the load, by the cursor at its payment. With the cursor on no
  //  shelf the price alone marks none (bug 1007: a scrub's payment at the door shut a shelf for good): the player is told
  //  (the keeper talks here; else the log alone), and the mod leaves the shelf as it was. No sale seen in the game had it so: 61 payments in the logs of 12-25)
  // (a full bag with the cursor on the bombs is no case: the game asks for room first and does not sell, ammopaid.ts)
  ...Object.fromEntries(([
    [true, "with no bag: the rupees come back, and no bombs wait for a bag", 0, 0, 90, []],
    [true, "with room for them: the bombs are given, and paid for", 1, 5, 80, [["shelf::market_0", BOMBS]]],
    [false, "with no bag, the cursor on no shelf: none is marked by its price, and the player is told", 0, 0, 80, []],
    [false, "with a full bag, the cursor on no shelf: none is marked by its price, and the player is told", 1, 20, 80, []],
    [false, "with room for them, the cursor on no shelf: none is marked by its price, and the player is told", 1, 5, 80, []],
  ] as const).map(([read, what, bag, bombs, rupees, given]) => [
    `bug 942: bombs paid for and a save made at once loaded, ${what}`, {
    fake: true, timeout: 12000, run: async (game, assert) => {
      const s = await shop(game, [BOMBS, ...Array.from({ length: 7 }, () => "Item_Boomerang")], true, {}, [10, 50, 51, 52, 53, 54, 55, 56]);
      game.setHeld("Item_BombBag_Small", bag).setHeld("Item_Bomb", bombs);
      await game.frames(10);
      await s.enter();
      await s.pay(read ? 0 : -1, null);
      game.saveGame(1);
      await game.frames(5);
      game.loadSlot(1).enterMap("Town_Adult").setState({ mode: "play" }).setPlayer({ rupees: 80, maxRupees: 99, position: AT }).setFlag(SHOP, 1, { kind: "bool" });
      let told = false;
      for (let k = 0; k < 50; k++) {
        await game.frames(30);
        told ||= game.ui.tree().some((n) => n.modId === "engine:notices" && !n.closed && /Could not identify the purchased shelf/.test(game.ui.text(n.node)));
      }
      assert.equal(purse(), rupees);
      assert.deepEqual(s.given(), given);
      assert.equal(flags.get("HavePlayedGetEvent.Pair0"), read ? 0 : 1, read ? "the shelf is bought" : "the shelf is still for sale");
      assert.equal(told, !read, "told only where the shelf is not known");
    },
  }] satisfies [string, Tests[string]])),
  "bug 852: a payment whose bag cannot be read gives nothing back": {
    fake: true, run: async (_game, assert) => {
      const shelf = { id: "x", shelf: { item: BOMBS, price: 10 } };
      assert.equal(ammoOf(shelf, () => null), null);
      assert.deepEqual(ammoOf(shelf, () => 3), { ammo: "Item_Bomb", had: 3 });
      assert.equal(ammoOf({ shelf: { item: "Tbox_MagicJar_Large" } }, () => 0), null);
    },
  },
} satisfies Tests;
