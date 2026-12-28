import type { Tests } from "longshot/testing";
import { pickupLabel } from "../src/drops.ts";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";
import { FP } from "../src/fp.ts";
import { MAP_A, setUp } from "./main.test.ts";
import { state } from "longshot/game";
import { info, list, type setPosition } from "longshot/actors";
import { startPickSwaps } from "../src/pickswap.ts";
import { looseWords, skullSceneDrop } from "../src/loosewords.ts";
import { countedAsDeclared } from "./served.ts";

export default {
  "Bug 306: lift the loose Slingshot once and leave its own animation in control": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap("HyruleField_Child");
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      const at = { x: 5, y: 2, z: 1 };
      game.setPlayer({ position: { x: 3, y: 2, z: 1 } });
      const prefix = game.hasFeature("content.item.lateName") ? "Zed" : "Obj";
      const file = prefix + "_M8065adcf_Look0";
      game.setActor("ranch", { file, position: { ...at, y: 2.08 } });
      game.setActor("alias", { file: prefix + "_M8065adcf_Look2", position: { ...at, x: 8 } });
      game.setActor("other", { file: prefix + "_M8065adcf_Look1", position: at });
      game.setActor("foreign", { file: prefix + "_M12345678_Look0", position: at });
      game.setActor("away", { file, position: { ...at, x: 10 } });
      game.setActor("held", { file: "Item_Range_SlingShot", position: at });
      await game.frames(2);
      assert.equal(state().mode, "play");
      assert.equal(state().map, "HyruleField_Child");
      assert.equal(list({ file, near: { position: at, within: 1 } }).length, 1);
      const before = game.actorWrites.length;
      let rotations = 0;
      const lifts: [string, Parameters<typeof setPosition>[1]][] = [];
      const writes = {
        setPosition(actor: Parameters<typeof setPosition>[0], position: Parameters<typeof setPosition>[1]) {
          lifts.push([info(actor)!.file, position]);
          return true;
        },
        setRotation() { rotations++; return true; },
      };
      startPickSwaps([], ["Item_Range_SlingShot", "Item_Boomerang", "Weapon_Range_SlingShot"], [
        { id: "88358af5b5300aa9", look: 0, at: [5, 2, 1], folder: "HyruleField" },
        { id: "0000000000000002", look: 2, at: [8, 2, 1], folder: "HyruleField" },
        { id: "0000000000000001", look: 1, at: [5, 2, 1], folder: "HyruleField" },
      ], "306", undefined, undefined, writes);
      await game.frames(65);
      const alias = prefix + "_M8065adcf_Look2";
      assert.deepEqual(lifts, [
        [file, { x: 5, y: 2.45, z: 1 }], [alias, { x: 8, y: 2.45, z: 1 }],
      ], "one physical lift per Slingshot from its seed height, even across repeated searches");
      assert.equal(rotations, 0, "the native animation already stands the Slingshot upright");
      game.setState({ mode: "movie" });
      game.removeActor("ranch");
      game.setActor("reloaded", { file, position: at });
      await game.frames(32);
      assert.equal(lifts.length, 2, "leave the get scene alone");
      game.setActor("reloaded", { file, position: { ...at, y: 2.45 } });
      game.setActor("alias", { file: alias, position: { ...at, x: 15 } });
      await game.frames(2);  // actor snapshots refresh on the next frame
      game.setState({ mode: "play" });
      await game.frames(32);
      assert.equal(lifts.length, 2, "do not lift an already upright pickup again");
      game.removeActor("reloaded");
      game.enterMap("KokiriForest_Child");
      game.setActor("copy", { file, position: at });
      await game.frames(32);
      assert.equal(lifts.length, 2, "same coordinates in another map");
      game.removeActor("copy");
      game.enterMap("HyruleField_Child");
      game.setActor("new", { file, position: at });
      await game.frames(65);
      assert.equal(lifts.length, 3, "lift a fresh instance after returning once");
      // Catch direct host writes as well as rotations through the injected writer.
      assert.deepEqual(game.actorWrites.slice(before).filter(w => w.rotation != null), [],
        "the native animation must not be turned again by the mod");
    },
  },
  "Bug 306: known ranged rewards have shared loose and Skulltula names": (_game, assert) => {
    for (const [item, alias, name, family] of [
      ["Item_Range_SlingShot", "Weapon_Range_SlingShot", "Fairy Slingshot", "Slingshot gear"],
      ["Item_Range_Bow", "Weapon_Range_Bow", "Fairy Bow", "Archery gear"],
      ["Item_Hookshot", "Weapon_Range_Hookshot", "Hookshot", "Hookshot gear"],
      ["Item_Longshot", "Weapon_Range_Longshot", "Longshot", "Hookshot gear"],
    ]) {
      assert.deepEqual(looseWords(item), looseWords(alias), item);
      for (const actor of [item, alias]) {
        assert.equal(pickupLabel(actor), name, actor);
        assert.equal(looseWords(actor).getMessage.en, `You got ${family}!`, actor);
      }
    }
    assert.equal(pickupLabel("Weapon_Range_BowExtra"), "Range Bow Extra");
  },
  "Bug 306: progressive Skulltula pickups name the family before the actual grant": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "ranged reward text");
      pb.fp = FP;
      pb.dp = { s: [], k: [[pb.item("Item_Range_SlingShot"), {}, []], [pb.item("Item_Range_Bow"), {}, []],
        [pb.item("Item_NutBag_Large"), {}, []], [pb.item("Item_Wallet_Large"), {}, []]], l: [], c: [], w: [] };
      game.setSetting("seed", 5);
      await game.start();
      const parts = toParts(pb.build());
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      const result = JSON.stringify(game.content?.outputs);
      for (const prize of ["Slingshot gear", "Archery gear", "a Deku Nut capacity upgrade", "a wallet upgrade"]) {
        assert.ok(result.includes(`You got ${prize}!`), prize);
      }
    },
  },
  "Lying prizes turn as the piece does: its graph kept, each with its own pose": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "loose pickup animations");
      pb.fp = FP;
      pb.dp = { s: [], k: [], l: [
        [0, pb.item("Item_Range_SlingShot")], [0, pb.item("Weapon_Range_SlingShot")],
        [0, pb.item("Item_Range_Bow")], [0, pb.item("Item_HeavyBoot")], [0, pb.item("Item_Melody_SunSong")],
        [0, pb.item("TBox_Rupee_Red")],
      ], c: [], w: [] };
      game.setSetting("seed", 5);
      await game.start();
      const parts = toParts(pb.build());
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      type Decl = { kind: string; def: { id: string; from: string; add?: unknown[]; remove?: string[] } };
      const plan = game.content?.outputs?.["plan.json"] as { decls: Decl[] };
      const red = plan.decls.find(d => d.kind === "item" && d.def.id === "Look5")?.def;
      assert.ok(red && !("model" in red), "only one source of ModelInfo on 4.2");
      assert.deepEqual(red?.add?.filter(a => (a as { ref: string }).ref === "ModelInfoRef"),
        [{ ref: "ModelInfoRef", from: "TBox_Rupee_Red" }]);
      for (const [i, pose] of ["Item_Range_SlingShot", "Item_Range_SlingShot", "Item_Range_Bow", "Item_HeavyBoot", null].entries()) {
        const look = plan.decls.find(d => d.kind === "item" && d.def.id === `Look${i}`)?.def;
        assert.equal(look?.from, "Obj_Heart_Piece", `Look${i} keeps its pickup actor`);
        assert.deepEqual(look?.add ?? [], pose === null ? [] : [
          { ref: "ASInfoRef", from: "Item_Range_SlingShot" },
          { ref: "AnimationRef", from: pose },
        ], `Look${i}: the item's own pose, none for a song`);
        assert.deepEqual(look?.remove ?? [], [], `Look${i} keeps the piece's graph, which turns it`);
      }
    },
  },
  "A Skulltula's, a pot's or a lying prize shows its own colour and parts: Farore's Wind green, Nayru's Love blue, the Longshot long, the small Bomb Bag full": {
    fake: true, run: async (game, assert) => {
      // (each shares a model with another item, or hides a part of its own: which colour and which parts are its
      //  ModelInfo's own animation, which modelOf, the model's name alone, leaves out. That each is the game's own row's
      //  is asked of the game's files: tools/check_item_parts.py)
      const WHOLE = ["Item_FaroreWind", "Item_NayruLove", "Item_Longshot", "Weapon_Range_Longshot", "Item_BombBag_Small"];
      const items = [...WHOLE, "Item_DinFire", "Item_Hookshot", "Item_BombBag_Medium", "Item_HeavyBoot"];
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "whole looks");
      pb.fp = FP;
      const picks = items.map((i) => [pb.item(i), {}, ["ASInfoRef", "AnimationRef"]] as const);
      pb.dp = { s: [], k: picks, l: items.map((i) => [0, pb.item(i)] as const), c: [], w: [] };
      game.setSetting("seed", 5);
      await game.start();
      const parts = toParts(pb.build());
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      type Decl = { kind: string; def: { id: string; model?: unknown; add?: { ref: string; from: string }[]; rows?: { ActorInfo?: Record<string, unknown> } } };
      const plan = game.content?.outputs?.["plan.json"] as { decls: Decl[] };
      for (const kind of ["Pick", "Look"]) {
        const of = (item: string) => plan.decls.find((d) => d.kind === "item" && d.def.id === `${kind}${items.indexOf(item)}`)!.def;
        const own = (item: string) => (of(item).add ?? []).filter((a) => a.ref === "ModelInfoRef").map((a) => a.from);
        for (const item of items) {
          assert.equal("model" in of(item), !WHOLE.includes(item), `${kind} of ${item}: one source of its model, never two`);
          // (the weapon's own ModelInfo shows the Hookshot: the item's is asked in both spellings)
          assert.deepEqual(own(item), WHOLE.includes(item) ? [item.replace("Weapon_Range_", "Item_")] : [], `${kind} of ${item}`);
        }
        const colour = (item: string) => of(item).rows?.ActorInfo?.ModelVariationFmabFrame ?? 0;
        assert.deepEqual(["Item_DinFire", "Item_FaroreWind", "Item_NayruLove"].map(colour), [0, 1, 2], `${kind}: red, green and blue`);
      }
    },
  },
  "Bug 1277: as declared, a Skulltula's prize is taken by touch and a pot's by the button, as before": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "touch or button");
      pb.fp = FP;
      pb.dp = { s: [], k: [[pb.item("Item_Hookshot"), {}, []]], l: [], c: [], w: [] };
      pb.pt = { p: [["00000000000000a1", 0]], k: [[pb.item("Item_Hookshot"), {}, []]] } as never;
      game.setSetting("seed", 5);
      await game.start();
      const parts = toParts(pb.build());
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      type Def = { id: string; from: string; add?: { ref: string; from: string }[]; components?: { PouchContent?: { DefaultAutoGet?: boolean } } };
      const defs = (game.content?.outputs?.["plan.json"] as { decls: { kind: string; def: Def }[] }).decls.filter(d => d.kind === "item").map(d => d.def);
      const skull = defs.find(d => /^Pick\d+$/.test(d.id))!, pot = defs.find(d => /^Pot\d+$/.test(d.id))!;
      assert.ok(skull && pot, `declared: ${defs.map(d => d.id).join(" ")}`);
      const sender = (d: Def) => d.add?.filter(a => a.ref === "AttentionSenderRef");
      // (a touch needs both, seen in the first mod's play: with the token's sender but no DefaultAutoGet the Boomerang asked for A)
      assert.deepEqual(sender(skull), [{ ref: "AttentionSenderRef", from: "Obj_Token_Gold" }]);
      assert.equal(skull.components?.PouchContent?.DefaultAutoGet, true);
      assert.deepEqual(sender(pot), [], "a pot's keeps the piece's");
    },
  },
  "A Skulltula's piece and container take the piece's scene, which turns them, and nothing of the token's (bug 602)": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "token copies");
      pb.fp = FP;
      const refs = ["ASInfoRef", "AnimationRef"];
      pb.dp = { s: [], k: ["Obj_Heart_Piece", "Obj_Heart_Container", "Item_Dungeon_SmallKey"]
        .map(i => [pb.item(i), {}, refs] as const), l: [], c: [], w: [] };
      game.setSetting("seed", 5);
      await game.start();
      const parts = toParts(pb.build());
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      const plan = game.content?.outputs?.["plan.json"] as { decls: { kind: string; def: { id: string; from: string; add?: unknown[] } }[] };
      const pick = (k: number) => plan.decls.find(d => d.kind === "item" && d.def.id === `Pick${k}`)!.def;
      for (let k = 0; k < 2; k++) assert.equal(pick(k).from, "Obj_Heart_Piece");
      assert.deepEqual(pick(2).add, refs.map(ref => ({ ref, from: "Item_Dungeon_SmallKey" })), "a key naming no dungeon as before");
    },
  },
  "Lying prizes posed about their middle are lifted clear of the ground, those posed to stand on it are not": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      // (the game's own Boss Key, as without static meshes: ours stands on its base, modelsplay.test.ts)
      try { game.removeFeature("content.prop" as never); } catch { /* (this builder knows none) */ }
      await game.frames(1);
      game.enterMap("HyruleField_Child");
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      game.setPlayer({ position: { x: 3, y: 2, z: 1 } });
      const prefix = game.hasFeature("content.item.lateName") ? "Zed" : "Obj";
      const want: [string, number][] = [["Item_Range_SlingShot", 0.45], ["Item_Range_Bow", 0.5], ["Weapon_Range_Bow", 0.5],
        ["Item_HeavyBoot", 0.35], ["Item_Wallet_Large", 0.35], ["Item_Dungeon_BossKey_FireTemple", 0.35], ["Item_Token_Gold", 0.35],
        ["Weapon_Sword_Master", 0.35], ["Item_Dungeon_SmallKey_FireTemple", 0], ["Item_Bottle", 0], ["TBox_Shield_Deku", 0],
        ["TBox_Rupee_Red", 0], ["Item_Boomerang", 0], ["Item_Melody_SunSong", 0], ["Item_Ocarina_Time", 0], ["Item_BombBundle_Small", 0]];
      want.forEach((_, k) => game.setActor("look" + k, { file: `${prefix}_M8065adcf_Look${k}`, position: { x: 5 * k, y: 2, z: 1 } }));
      await game.frames(2);
      const lifts: Record<string, number> = {};
      startPickSwaps([], want.map(([item]) => item),
        want.map((_, k) => ({ id: String(k).padStart(16, "0"), look: k, at: [5 * k, 2, 1], folder: "HyruleField" })), "turn", undefined, undefined,
        { setPosition: (actor, position) => { lifts[want[position.x / 5][0]] = Math.round((position.y - 2) * 100) / 100; return true; } });
      await game.frames(65);
      assert.deepEqual(lifts, Object.fromEntries(want.filter(([, y]) => y)));
    },
  },
  "A drop that takes an item's whole ModelInfo and has a size of its own names it once, the size set in it": (_game, assert) => {
    // (no such item has a size today, PICKUP_SCALES; a component both added and changed is refused, the seed with it)
    const SIZE = { "DebugModelScale/X": 1.5, "DebugModelScale/Y": 1.5, "DebugModelScale/Z": 1.5 };
    // (whole: these files hold no such value to set a part of)
    const set = { DebugModelScale: { X: 1.5, Y: 1.5, Z: 1.5 } };
    for (const item of ["Item_BombBag_Small", "Item_FaroreWind", "TBox_Rupee_Red"]) {
      const drop = skullSceneDrop(item, undefined, SIZE)!;
      assert.ok(!("ModelInfo" in drop.components), item);
      assert.deepEqual(drop.add.filter((a) => a.ref === "ModelInfoRef"), [{ ref: "ModelInfoRef", from: item, set }], item);
      assert.deepEqual(skullSceneDrop(item)!.add.filter((a) => a.ref === "ModelInfoRef"), [{ ref: "ModelInfoRef", from: item }], item);
    }
    const plain = skullSceneDrop("Item_Gauntlet_Goron", undefined, SIZE)!;
    assert.deepEqual(plain.components.ModelInfo, SIZE, "the others as before");
    assert.ok(!plain.add.some((a) => a.ref === "ModelInfoRef"));
  },
} satisfies Tests;
