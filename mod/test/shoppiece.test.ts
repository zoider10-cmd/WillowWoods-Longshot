// Bug 609 (seen in the game, 2026-12-22): a Triforce Piece bought from a shop shelf gives nothing the mod can see
// (the piece is counted by its check, not held), so its sale was only marked at the 60 s timeout: a save made before
// that kept the game's "sold out" and lost the piece. The cursor at the payment names the shelf: that is the sale.
import type { FakeGame, Tests } from "longshot/testing";
import { flags } from "longshot/game";
import type { ShopPlan } from "../src/shops.ts";
import { FAMILIES } from "../src/families.ts";
import { shopsInForce, showsGain, soldHooks, watchShelves, type ShelfCheck } from "../src/shopsales.ts";
import { TRIFORCE_ITEM } from "../src/triforce.ts";

/** `called`: what the bag calls the ware (the plan's `n`), where that is not the item's name; `key`: the shop's, as the plan names its shelves */
export async function shop(game: FakeGame, item: string, ids = [2, 5], called?: string, key = "adult_potion") {
  const rows = ids.map((i) => ({ id: `${key}_${i}`, flag: "~Sale" + i, price: 10, item, g: "Goods", ...(called ? { n: called } : {}) }));
  const checks = rows.map((r) => ({ id: r.id, name: r.id, folder: "Town", at: [1, 1, 1],
    shelf: { flag: "HavePlayedGetEvent." + r.flag.slice(1), item, price: 10 } } as unknown as ShelfCheck));
  await game.start();
  game.enterMap("Town_Adult");
  for (const s of checks) game.setFlag(s.shelf.flag, 1, { kind: "bool" });
  game.setPlayer({ rupees: 90, position: { x: 1, y: 1, z: 1 } });
  game.setFlag("Shop_SelectItemPrice", 10, { kind: "int" });
  const sold: string[] = [];
  soldHooks.push((id) => sold.push(id));
  shopsInForce({ S: rows } as unknown as ShopPlan);
  const messages: string[] = [];
  watchShelves(checks, { info: (t) => messages.push(String(t)), warn: (t) => messages.push(String(t)) });
  await game.frames(2);
  async function pay(index: number, rupees: number) {
    game.setFlag("Shop_SelectItemIndex", index, { kind: "int" });
    game.setPlayer({ rupees, position: { x: 1, y: 1, z: 1 } });
    await game.frames(1);
  }
  return { pay, sold, checks, messages };
}

export default {
  "bug 609: a Triforce Piece's shelf is marked at its payment by the cursor, not a minute later": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, checks, messages } = await shop(game, TRIFORCE_ITEM);
      await pay(2, 80);
      await game.frames(3);
      // (nothing is granted and nothing held changes: the sale is the payment with the cursor on that shelf)
      assert.deepEqual(sold, ["adult_potion_2"], messages.join(" | "));
      // (marked: its for-sale flag is put out by the same code as every sale's, as soon as Link is in play again, so a
      //  save made then has the piece counted. This test's game holds play, with no seed in force: the mark is what it sees)
      assert.ok(messages.some((m) => m.includes("adult_potion_2 bought (a Triforce Piece's shelf, by the cursor at its payment)")), messages.join(" | "));
      assert.equal(flags.get(checks[1].shelf.flag), 1, "the other shelf of the same price is still for sale");
      assert.ok(checks.length === 2);
      // the other, later: its own mark
      await pay(5, 70);
      await game.frames(3);
      assert.deepEqual(sold, ["adult_potion_2", "adult_potion_5"]);
    },
  },
  "bug 609: without the cursor a piece's shelf is not guessed at the payment": {
    fake: true, run: async (game, assert) => {
      const { pay, sold } = await shop(game, TRIFORCE_ITEM);
      await pay(-1, 80);
      await game.frames(3);
      assert.deepEqual(sold, [], "two shelves of one price and no cursor: not marked at once");
    },
  },
  "bug 855: a shield or tunic Link has already shows no gain when it is bought: its shelf is marked at the payment, by the cursor": {
    fake: true, run: async (game, assert) => {
      game.setHeld("Weapon_Shield_Deku", 1);
      const { pay, sold, messages } = await shop(game, "TBox_Shield_Deku", [2, 5], "Weapon_Shield_Deku");
      await pay(2, 80);
      await game.frames(3);
      assert.deepEqual(sold, ["adult_potion_2"], messages.join(" | "));
      await pay(-1, 70);
      await game.frames(3);
      assert.deepEqual(sold, ["adult_potion_2"], "without the cursor nothing is guessed at the payment");
    },
  },
  "a ware that can show no gain is marked at its payment by the cursor: a magic jar; ammunition with no bag or a full one; a heart at twenty": {
    fake: true, run: async (game, assert) => {
      for (const item of ["Tbox_MagicJar_Large", "Item_BombBundle_Small", "Obj_Heart_Container"]) assert.equal(showsGain(item, null, { maxLife: 80 }, () => 0), false, item);
      const bag = (n: string): number => ({ Item_BombBag_Small: 1, Item_Bomb: 20 } as Record<string, number>)[n] ?? 0;
      assert.equal(showsGain("Item_BombBundle_Small", null, { maxLife: 12 }, bag), false, "a full bag");
      for (const [item, called, have] of [["Item_BombBundle_Small", null, (n: string) => n === "Item_BombBag_Small" ? 1 : 0], ["Obj_Heart_Container", null, () => 0],
        ["TBox_DekuNutBundle", null, () => 0], ["Item_DekuStickBundle_Small", null, () => 0], ["TBox_Rupee_Red", "Obj_Rupee_Red", () => 1], ["Item_Token_Gold", null, () => 3],
        ["TBox_Shield_Deku", "Weapon_Shield_Deku", () => 0], ["Item_Bottle", null, () => 1], ["Item_Dungeon_SmallKey", null, () => 1], ["Item_BombBundle_Small", null, () => null]] as const)
        assert.equal(showsGain(item, called, { maxLife: 12 }, have), true, item);
      const { pay, sold, messages } = await shop(game, "Tbox_MagicJar_Large");
      await pay(2, 80);
      await game.frames(3);
      assert.deepEqual(sold, ["adult_potion_2"], messages.join(" | "));
    },
  },
  "bug 855: only a shield or a tunic is one the game keeps one of: no upgrade of a family, in either spelling, and no boots": {
    fake: true, run: (_game, assert) => {
      const has = () => 1, most = { maxLife: 12 };
      for (const n of ["Weapon_Shield_Deku", "Weapon_Shield_Hylian", "Weapon_Shield_Mirror", "Armor_Adult_Goron", "Armor_Adult_Zora"]) assert.equal(showsGain("TBox_" + n, n, most, has), false, n);
      const wrong = [...FAMILIES.flat(2), "Armor_Adult_HeavyBoot", "Armor_Adult_HoverBoot"].filter((n) => !showsGain(n, n, most, has) || !showsGain(n, null, most, has));
      assert.deepEqual(wrong, []);
    },
  },
  "bug 855: a shield Link has not is marked when it comes, by the name the bag has for it": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, messages } = await shop(game, "TBox_Shield_Hylian", [2, 5], "Weapon_Shield_Hylian");
      await pay(2, 80);
      await game.frames(3);
      assert.deepEqual(sold, [], "paid, and nothing come yet");
      game.setHeld("Weapon_Shield_Hylian", 1);
      await game.frames(3);
      assert.deepEqual(sold, ["adult_potion_2"], messages.join(" | "));
    },
  },
  "bug 609: another item's shelf still waits for its item": {
    fake: true, run: async (game, assert) => {
      const { pay, sold } = await shop(game, "Item_Dungeon_SmallKey");
      await pay(2, 80);
      await game.frames(3);
      assert.deepEqual(sold, [], "a key's shelf is marked when the key comes, as before");
      game.takeItem("Item_Dungeon_SmallKey", 1, "bought");
      await game.frames(3);
      assert.deepEqual(sold, ["adult_potion_2"]);
    },
  },
} satisfies Tests;
