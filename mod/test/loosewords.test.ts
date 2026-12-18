import type { Tests } from "longshot/testing";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { ITEM_NAMES } from "../src/checks.ts";
import { pickupLabel, bagPickup, dropDeclarations } from "../src/drops.ts";
import { looseWords, progressiveWords, skullSceneDrop } from "../src/loosewords.ts";
import { FAMILIES } from "../src/families.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";

export default {
  "Skulltula Slingshot keeps the held-up animation and the pickup physics": (_game, assert) => {
    for (const item of ["Item_Range_SlingShot", "Weapon_Range_SlingShot"]) {
      const scene = skullSceneDrop(item)!;
      assert.deepEqual(scene.add.filter(a => a.ref.endsWith("ASInfoRef") || a.ref === "AnimationRef"),
        ["ASInfoRef", "AnimationRef"].map(ref => ({ ref, from: "Item_Range_SlingShot" })));
      assert.ok(!scene.remove?.includes("ASRef"));
      assert.ok(scene.add.some(a => a.ref === "PhysicsRef"));
    }
    assert.ok(skullSceneDrop("Item_Range_Bow")!.remove?.includes("ASRef"));
  },
  "Skulltula captions cover every progressive reward and pouch alias": (_game, assert) => {
    const missing: string[] = [];
    for (const item of [...FAMILIES.flat(2), "Item_BulletBag_Small", "Item_Quiver_Small"]) {
      const scene = skullSceneDrop(item);
      const text = progressiveWords(item);
      assert.ok(text, item);
      if (!scene) { missing.push(item); continue; }
      assert.deepEqual(scene.getMessage, text!.getMessage, item);
      assert.deepEqual(scene.description, text!.description, item);
      assert.ok(scene.components.PouchContent.DefaultAutoGet);
      assert.equal(dropDeclarations({ k: [[0, {}, []]], s: [], c: [], l: [], w: [] }, [item]), 2);
    }
    assert.deepEqual(missing, []);
    for (const item of ["Item_Range_Bow", "Item_Range_SlingShot", "Item_Hookshot"])
      assert.equal(bagPickup(item), false, "do not delay weapon grants");
    assert.equal(skullSceneDrop("Item_Token_Gold"), undefined);
  },
  "Loose rewards share the same message across progressive tiers and aliases": (_game, assert) => {
    for (const tiers of FAMILIES) {
      const first = looseWords(tiers[0][0]);
      for (const tier of tiers) for (const actor of tier) assert.deepEqual(looseWords(actor), first, actor);
      assert.ok(!/\d/.test(first.getMessage.en), first.getMessage.en);
    }
  },
  "Pickup vocabulary uses the shared reward names": {
    fake: true, run: (_game, assert) => {
      for (const [actor, label] of Object.entries(ITEM_NAMES)) {
        assert.equal(pickupLabel(actor), label, actor);
      }
      assert.equal(pickupLabel("Item_BombBag_Medium"), "Big Bomb Bag");
    },
  },
  "Loose heart rewards describe the progressive item without promising a tier": {
    fake: true, run: (_game, assert) => {
      for (const [family, name, capacity] of [
        ["Quiver", "Archery gear", "arrow"],
        ["BulletBag", "Slingshot gear", "Deku Seed"],
        ["BombBag", "Bomb Bag", "bomb"],
      ]) {
        for (const size of ["Small", "Medium", "Large"]) {
          const item = `Item_${family}_${size}`;
          const words = looseWords(item);
          assert.equal(words.name.en, name, item);
          assert.equal(words.getMessage.en, `You got ${family === "BombBag" ? "a " : ""}${name}!`, item);
          assert.equal(words.description.en, `Check your inventory for your ${capacity} capacity.`, item);
        }
      }
    },
  },
  "Bug 320 loose rewards: name the prize first and explain rupee values second": {
    fake: true, run: (_game, assert) => {
      for (const [color, count] of [["Red", 20], ["Green", 1], ["Blue", 5], ["Purple", 50], ["Gold", 200]] as const) {
        const words = looseWords(`TBox_Rupee_${color}`);
        const label = `${color} Rupee`;
        assert.ok(words.getMessage.en.includes(label), words.getMessage.en);
        assert.equal(words.name.en, label);
        assert.equal(words.description.en, `Worth ${count} ${count === 1 ? "rupee" : "rupees"}.`);
      }
      const other = looseWords("Item_BombBag_Small");
      assert.ok(other.getMessage.en.includes("Bomb Bag!"), other.getMessage.en);
      assert.ok(other.description.en.length > 0 && !other.description.en.includes(other.name.en));
      assert.ok(!/tracker/i.test(other.description.en), "the plain mod has no tracker");
    },
  },
  "Bug 320 loose rewards: the Iron Boots get their own name and second page": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "loose reward text");
      pb.fp = FP;
      pb.dp = { s: [], k: [], l: [[0, pb.item("Item_HeavyBoot")]], c: [], w: [] };
      game.setSetting("seed", 5);
      await game.start();
      const parts = toParts(pb.build());
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      const result = JSON.stringify(game.content?.outputs);
      assert.match(result, /You got the Iron Boots!/, "the first page should name the Iron Boots");
      assert.match(result, /sink to the bottom/, "the second page should explain what they do");
      assert.ok(!result.includes("Heavy Boot"), "internal item name shown");
    },
  },
} satisfies Tests;
