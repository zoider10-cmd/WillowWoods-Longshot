// Progressive items' families (src/families.ts), the gift's tick by family (src/checks.ts givesItem) and the tier a
// shelf sold (src/shopsales.ts tierSold): pure.

import type { Tests } from "longshot/testing";
import { FAMILIES, familyOf, foundFix, giveFor, giveRules, level, nextOf, sameGive, startTier, tierOf } from "../src/families.ts";
import { itemWords, giftFor, givesItem, type Check } from "../src/checks.ts";
import { tierSold, type Have } from "../src/shopsales.ts";
import { resolveFound, startProgressive } from "../src/progressive.ts";
import { held } from "longshot/items";

const holding = (...names: string[]) => (n: string): number => (names.includes(n) ? 1 : 0);
const f = (name: string): number => familyOf(name);

export default {
  "Bug 576 a chest that already supplied Small must not grant Small again after removing Medium": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.enterMap("KokiriForest_Child");
      startProgressive("95302", true, []);
      game.setHeld("Item_BombBag_Small", 1);
      game.setHeld("Item_BombBag_Medium", 1);
      const extra = resolveFound("Item_BombBag_Small", 0);
      await game.frames(3);
      assert.equal(held("Item_BombBag_Small"), 1);
      assert.equal(held("Item_BombBag_Medium"), 0);
      assert.equal(extra, null, "second grant would advance the bag again");
      game.setHeld("Item_BombBag_Small", 0);
      game.setHeld("Item_BombBag_Medium", 1);
      assert.equal(resolveFound("Item_BombBag_Small", 0), "Item_BombBag_Small",
        "replace the higher tier when Small really is missing");
    },
  },
  "Magic finds never substitute Improved Spin": (_game, assert) => {
    const magic = "Item_FairyBless_MPDouble", spin = "Item_FairyBless_MP";
    assert.equal(giveFor(magic, holding()), magic);
    assert.equal(giveFor(magic, holding("Item_MagicMeter")), magic);
    assert.equal(giveFor(spin, holding(magic)), spin);
    assert.equal(sameGive(spin, magic, true), false);
    assert.equal(itemWords(spin), "Improved Spin");
  },

  "every family Willow Woods had, smallest first (host/hos_main.c oot_families), both spellings": (_game, assert) => {
    assert.deepEqual(FAMILIES.map((x) => x[0][0]), ["Item_BombBag_Small", "Item_Range_Bow", "Item_Range_SlingShot", "Item_Hookshot",
      "Item_Gauntlet_Goron", "Item_Scale_Silver", "Item_Wallet_Medium", "Item_StickBag_Small", "Item_NutBag_Small"]);
    assert.equal(f("Item_FairyBless_MPDouble"), -1);
    assert.equal(f("Weapon_Range_Longshot"), f("Item_Hookshot"));
    assert.equal(f("Armor_Adult_Gauntlet_Gold"), f("Item_Gauntlet_Goron"));
    assert.equal(tierOf("Armor_Adult_Gauntlet_Silver"), 1);
    assert.equal(f("Item_Bomb"), -1);
    assert.equal(tierOf("Item_Sword_Master"), -1);
  },

  "the next tier: the first with nothing, then the one after the highest held; the last once whole": (_game, assert) => {
    const hook = f("Item_Hookshot"), str = f("Item_Gauntlet_Goron"), bag = f("Item_BombBag_Small");
    assert.equal(nextOf(hook, holding()), "Item_Hookshot");
    assert.equal(nextOf(hook, holding("Item_Hookshot")), "Item_Longshot");
    assert.equal(nextOf(hook, holding("Item_Longshot")), "Item_Longshot");   // (whole: nothing more to give)
    assert.equal(nextOf(str, holding("Armor_Child_Gauntlet_Goron")), "Item_Gauntlet_Silver");   // (the pouch's spelling)
    assert.equal(nextOf(str, holding("Item_Gauntlet_Silver")), "Item_Gauntlet_Gold");
    // (a bigger bag takes the smaller one's place in the pouch: the Medium alone held is level 2)
    assert.equal(level(bag, holding("Item_BombBag_Medium")), 2);
    assert.equal(nextOf(bag, holding("Item_BombBag_Medium")), "Item_BombBag_Large");
    assert.equal(giveFor("Item_Longshot", holding()), "Item_Hookshot");
    assert.equal(giveFor("Item_Gauntlet_Gold", holding()), "Item_Gauntlet_Goron");
    assert.equal(giveFor("Item_Longshot", holding(), false), "Item_Longshot", "Progressive items off");
    assert.equal(giveFor("Item_FairyBless_MPDouble", holding()), "Item_FairyBless_MPDouble", "magic is independent");
    assert.equal(giveFor("Item_Sword_Master", holding()), "Item_Sword_Master");
  },

  "the Bow and the Slingshot come first: a quiver or a bullet bag held without them is no step": (_game, assert) => {
    const bow = f("Item_Range_Bow"), sling = f("Item_Range_SlingShot");
    assert.equal(level(bow, holding("Item_Quiver_Medium")), 0);
    assert.equal(nextOf(bow, holding("Item_Quiver_Medium")), "Item_Range_Bow");
    assert.equal(nextOf(bow, holding("Weapon_Range_Bow")), "Item_Quiver_Medium");
    assert.equal(nextOf(bow, holding("Item_Range_Bow", "Item_Quiver_Medium")), "Item_Quiver_Large");
    // (the game's own first quiver is no tier: the Bow and its small quiver still ask for the Medium)
    assert.equal(nextOf(bow, holding("Item_Range_Bow", "Item_Quiver_Small")), "Item_Quiver_Medium");
    assert.equal(nextOf(sling, holding("Item_BulletBag_Large")), "Item_Range_SlingShot");
    assert.equal(giveFor("Item_Quiver_Large", holding()), "Item_Range_Bow");
  },

  "an event's gives: every name of a family not its next, as the next": (_game, assert) => {
    const levels = FAMILIES.map(() => 0);
    levels[f("Item_Hookshot")] = 1;
    const rules = new Map(giveRules(levels));
    assert.equal(rules.get("Item_Hookshot"), "Item_Longshot");
    assert.equal(rules.get("Weapon_Range_Hookshot"), "Item_Longshot");
    assert.equal(rules.has("Item_Longshot"), false, "the next needs no rule");
    assert.equal(rules.get("Item_Gauntlet_Gold"), "Item_Gauntlet_Goron");
    assert.equal(rules.get("Item_Quiver_Large"), "Item_Range_Bow");
    assert.equal(rules.has("Item_FairyBless_MPDouble"), false);
    assert.equal(rules.has("Item_FairyBless_MP"), false);
  },

  "a find the mod grants: the next for what Link had; a tier the game put in above it taken back first": (_game, assert) => {
    const hook = f("Item_Hookshot"), bag = f("Item_BombBag_Small");
    assert.deepEqual(foundFix(hook, 0, 0, null), { give: "Item_Hookshot", take: null }, "a piece's swap: the game gave none of it");
    assert.deepEqual(foundFix(hook, 0, 1, "Item_Hookshot"), { give: null, take: null }, "the find counted as its turn asked");
    assert.deepEqual(foundFix(hook, 0, 2, "Item_Longshot"), { give: "Item_Hookshot", take: "Item_Longshot" }, "the pick-up's pouch added the Longshot");
    assert.deepEqual(foundFix(bag, 1, 3, "Item_BombBag_Large"), { give: "Item_BombBag_Medium", take: "Item_BombBag_Large" });
    assert.deepEqual(foundFix(hook, 2, 2, "Item_Longshot"), { give: null, take: null }, "whole");
    assert.deepEqual(foundFix(hook, 1, 1, "Item_Hookshot"), { give: "Item_Longshot", take: null }, "the net: a chest that brought nothing");
  },

  "a starting item of a family: the tiers up to it, one at a time": (_game, assert) => {
    assert.equal(startTier("Item_Longshot", 0), "Item_Hookshot");
    assert.equal(startTier("Item_Longshot", 1), "Item_Longshot");
    assert.equal(startTier("Item_Longshot", 2), null);
    assert.equal(startTier("Armor_Adult_Gauntlet_Silver", 0), "Item_Gauntlet_Goron");
    assert.equal(startTier("Item_Sword_Master", 0), null);
  },

  "a gift holding an upgrade is ticked by the tier given; another item is not; without upgrade, only its own": (_game, assert) => {
    const gift = (id: string, item: string, upgrade: boolean): Check => ({ area: "A", name: `gift ${id}`, id, folder: "KakarikoVillage", ages: "",
      at: [], face: [0, 0, 0], rule: "", gift: item, giftOnce: false, ...(upgrade ? { upgrade: item } : {}) });
    const g = gift("1", "Item_Longshot", true);
    assert.ok(givesItem(g, "Item_Hookshot"));
    assert.ok(givesItem(g, "Item_Longshot"));
    assert.ok(!givesItem(g, "Item_Scale_Silver"));
    assert.ok(!givesItem(gift("2", "Item_Longshot", false), "Item_Hookshot"), "not progressive: the seed's item only");
    assert.equal(giftFor([g], new Set(), "Item_Hookshot", "KakarikoVillage_Child", { x: 1, y: 0, z: 0 })?.id, "1");
    assert.ok(sameGive("Item_Gauntlet_Gold", "Armor_Child_Gauntlet_Goron", true));
    assert.ok(!sameGive("Item_Gauntlet_Gold", "Item_Gauntlet_Goron", false));
  },

  "a shelf of a family names the tier it gave when not its own": (_game, assert) => {
    const after = (items: Record<string, number | null>): Have => ({ rupees: 0, maxLife: null, items });
    assert.equal(tierSold("Item_Longshot", after({ Item_Longshot: 1 }), ["Item_Hookshot"]), "Item_Hookshot");
    assert.equal(tierSold("Item_Longshot", after({ Item_Longshot: 2 }), []), null, "its own");
    assert.equal(tierSold("Item_Longshot", after({ Item_Longshot: 1 }), []), "Item_Hookshot", "by the level, no grant seen");
    assert.equal(tierSold("Obj_Heart_Container", after({}), []), null);
  },
} satisfies Tests;
