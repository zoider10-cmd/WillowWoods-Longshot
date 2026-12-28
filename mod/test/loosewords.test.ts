import type { Tests } from "longshot/testing";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { ITEM_NAMES } from "../src/checks.ts";
import { pickupLabel, bagPickup, dropDeclarations } from "../src/drops.ts";
import { looseWords, progressiveWords, skullSceneDrop } from "../src/loosewords.ts";
import { FAMILIES } from "../src/families.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";
import { countedAsDeclared } from "./served.ts";

export default {
  "Pickup words: no article before a person's name, every shuffled item": (_game, assert) => {
    const got = (item: string) => looseWords(item).getMessage.en;
    const owned = Object.entries(ITEM_NAMES).filter(([, name]) => /^(Zelda|Epona|Saria|Sun|Din|Farore|Nayru|Biggoron|Ruto)'s /.test(name));
    assert.ok(owned.length >= 10, "songs, spells, the letter and the sword");
    for (const [item, name] of owned) assert.equal(got(item), `You got ${name}!`, item);
    // (a people's or a kind's, not a person's, keeps it)
    assert.equal(got("Item_Sword_Giant"), "You got the Giant's Knife!");
    assert.equal(got("Item_Stone_Fire"), "You got the Goron's Ruby!");
    assert.equal(got("Item_Melody_TimeSong"), "You got the Song of Time!");
    for (const item of Object.keys(ITEM_NAMES)) assert.ok(!/\bthe (Zelda|Epona|Saria|Sun|Din|Farore|Nayru|Biggoron|Ruto)'s/.test(got(item)), item);
  },
  "Bug 1083: what comes by the handful is told by its number or as some, a single one as one; all else as before": (_game, assert) => {
    const got = (item: string) => looseWords(item).getMessage.en;
    for (const [item, words] of [["Item_BombchuBundle_Small", "5 Bombchus"], ["Item_BombchuBundle_Large", "20 Bombchus"], ["TBox_ArrowBundle_Small", "3 Arrows"],
      ["TBox_ArrowBundle_Medium", "5 Arrows"], ["TBox_ArrowBundle_Large", "10 Arrows"], ["TBox_DekuNutBundle", "3 Deku Nuts"], ["Item_BombBundle_Small", "some Bombs"],
      ["Item_Bomb", "some Bombs"], ["Item_Bombchu", "some Bombchus"], ["Item_Arrow_Normal", "some Arrows"], ["Item_DekuSeed", "some Deku Seeds"],
      ["Item_DekuStickBundle_Small", "some Deku Sticks"], ["Item_DekuNut", "a Deku Nut"], ["Item_DekuStick", "a Deku Stick"]] as const) {
      assert.equal(got(item), `You got ${words}!`, item);
      assert.equal(looseWords(item).name.en, ITEM_NAMES[item], item + ": its name is not changed");
    }
    // (kinds of arrows that are one thing each, and what only looks like a number)
    for (const item of ["Item_Arrow_Fire", "Item_Arrow_Ice", "Item_Arrow_Light", "Item_Hammer", "Item_HeavyBoot"])
      assert.equal(got(item), `You got the ${ITEM_NAMES[item]}!`, item);
    // (what a seed can hold several of: owner approved 2026-12-26)
    for (const [item, words] of [["TBox_Shield_Deku", "a Deku Shield"], ["TBox_Shield_Hylian", "a Hylian Shield"], ["Item_ScrubBusinessSeed", "a Business Scrub Seed"],
      ["Tbox_MagicJar_Large", "a Large Magic Jar"], ["Item_Bottle", "a Bottle"]]) assert.equal(got(item), `You got ${words}!`, item);
    assert.equal(got("Item_Shield_Mirror"), "You got the Mirror Shield!");
  },
  "Bug 1080: a dungeon item's second line is of its own dungeon, not of the one Link stands in": (_game, assert) => {
    const said = (kind: string) => looseWords(`Item_Dungeon_${kind}_ShadowTemple`).description.en;
    assert.equal(said("SmallKey"), "Each key opens one locked door in that dungeon.");
    assert.equal(said("Map"), "Shows the layout of that dungeon's rooms on the map.");
    assert.equal(said("Compass"), "Check the map to find treasure in that dungeon.");
    assert.equal(said("BossKey"), "Fits the big lock on the boss's door.", "names no place");
    for (const kind of ["SmallKey", "BossKey", "Map", "Compass"]) assert.ok(!/this dungeon/.test(JSON.stringify(looseWords(`Item_Dungeon_${kind}_FireTemple`, 5))), kind);
  },
  "Pickup appearance: rotating prizes use the quieter pickup effect without changing the sound": (_game, assert) => {
    for (const item of ["Item_Bottle_Letter", "Item_Dungeon_SmallKey_SpiritTemple", "TBox_Shield_Hylian"]) {
      const drop = skullSceneDrop(item)!;
      assert.equal(drop.components.ELink?.UserName, "Obj_Shield_Deku", item);
      assert.equal(drop.rows.ActorInfo?.ELinkUserName, "Obj_Shield_Deku");
      assert.ok(!("SLink" in drop.components));
      assert.ok(drop.add.some(a => a.ref === "PhysicsRef"));
    }
  },
  "Pickup appearance: a rupee keeps its color in the world and over Link": (_game, assert) => {
    for (const color of ["Green", "Blue", "Red", "Purple"]) {
      const item = "TBox_Rupee_" + color;
      const drop = skullSceneDrop(item)!;
      assert.ok(drop.add.some(a => a.ref === "ModelInfoRef" && a.from === item), item);
      assert.ok(drop.add.some(a => a.ref === "AnimationRef" && a.from === item));
    }
    assert.ok(!skullSceneDrop("Item_Bottle")!.add.some(a => a.ref === "ModelInfoRef"));
  },
  "Skulltula Slingshot keeps the held-up animation and the pickup physics": (_game, assert) => {
    for (const item of ["Item_Range_SlingShot", "Weapon_Range_SlingShot"]) {
      const scene = skullSceneDrop(item)!;
      assert.deepEqual(scene.add.filter(a => a.ref.endsWith("ASInfoRef") || a.ref === "AnimationRef"),
        ["ASInfoRef", "AnimationRef"].map(ref => ({ ref, from: "Item_Range_SlingShot" })));
      assert.ok(!(scene as { remove?: readonly string[] }).remove?.includes("ASRef"));
      assert.ok(scene.add.some(a => a.ref === "PhysicsRef"));
    }
  },
  "Skulltula prizes keep the piece's turn: the graph stays, with the item's own pose where it has one": (_game, assert) => {
    // (the piece's behaviour tree plays Rotate_Obj; without the graph it plays nothing and the prize hangs still)
    for (const [item, pose] of [
      ["Item_Range_Bow", "Item_Range_Bow"], ["Weapon_Range_Bow", "Item_Range_Bow"], ["Weapon_Range_Longshot", "Item_Longshot"],
      ["TBox_Shield_Deku", "TBox_Shield_Deku"], ["Item_Bottle", "Item_Bottle"], ["Item_Bottle_Milk", "Item_Bottle_Milk"],
      ["Item_HeavyBoot", "Item_HeavyBoot"], ["Item_BombBag_Large", "Item_BombBag_Large"], ["TBox_Rupee_Red", "TBox_Rupee_Red"],
      ["Item_Dungeon_SmallKey_FireTemple", "Item_Dungeon_SmallKey"], ["Item_Dungeon_BossKey_FireTemple", "Item_Dungeon_BossKey"],
      // the sword has no item of its own: its stand-in's pose
      ["Item_Sword_Master", "Item_Sword_Biggoron"],
      // no pose file of their own (an add of it would be refused, and the seed with it): the piece's
      ["Item_Melody_SunSong", null], ["Item_Ocarina_Fairy", null], ["Item_Ocarina_Time", null], ["Item_BulletBag_Small", null],
      ["Item_Quiver_Small", null], ["Item_NutBag_Small", null], ["Item_StickBag_Small", null], ["Item_Unknown", null],
    ] as const) {
      const scene = skullSceneDrop(item) as { remove?: string[]; add: { ref: string; from: string }[] };
      assert.deepEqual(scene.remove ?? [], [], item + " keeps the piece's graph");
      assert.deepEqual(scene.add.filter(a => ["ASRef", "ASInfoRef", "AnimationRef"].includes(a.ref)), pose === null ? [] :
        [{ ref: "ASInfoRef", from: "Item_Range_SlingShot" }, { ref: "AnimationRef", from: pose }], item);
      assert.deepEqual(scene.add.slice(0, 3).map(a => a.ref), ["LiftableRef", "PhysicsRef", "BlackboardRef"], item);
    }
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
    assert.equal(skullSceneDrop("Item_Dungeon_SmallKey"), undefined);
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
      assert.equal(pickupLabel("Item_BombBag_Medium"), "Big Bomb Bag (30)");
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
        // (the sentence as the game writes it at a chest, owner approved 2026-12-26; the name stays a name)
        assert.equal(words.getMessage.en, `You got a ${color.toLowerCase()} rupee!`);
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
      countedAsDeclared(game, assert);
      const result = JSON.stringify(game.content?.outputs);
      assert.match(result, /You got the Iron Boots!/, "the first page should name the Iron Boots");
      assert.match(result, /lake or river floor/, "the second page should explain what they do");
      assert.ok(!result.includes("Heavy Boot"), "internal item name shown");
    },
  },
} satisfies Tests;
