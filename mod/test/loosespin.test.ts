import type { Tests } from "longshot/testing";
import { pickupLabel } from "../src/drops.ts";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";
import { FP } from "../src/fp.ts";
import { MAP_A, setUp } from "./main.test.ts";
import { state } from "longshot/game";
import { info, list, type setPosition } from "longshot/actors";
import { startPickSwaps } from "../src/pickswap.ts";
import { looseWords } from "../src/loosewords.ts";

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
      startPickSwaps([], ["Item_Range_SlingShot", "Item_Range_Bow", "Weapon_Range_SlingShot"], [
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
      const result = JSON.stringify(game.content?.outputs);
      for (const prize of ["Slingshot gear", "Archery gear", "a Deku Nut capacity upgrade", "a wallet upgrade"]) {
        assert.ok(result.includes(`You got ${prize}!`), prize);
      }
    },
  },
  "Bug 306: only loose Slingshots inherit the piece graph with the Slingshot animation": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "loose pickup animations");
      pb.fp = FP;
      pb.dp = { s: [], k: [], l: [
        [0, pb.item("Item_Range_SlingShot")], [0, pb.item("Weapon_Range_SlingShot")],
        [0, pb.item("Item_Range_Bow")], [0, pb.item("Item_HeavyBoot")],
      ], c: [], w: [] };
      game.setSetting("seed", 5);
      await game.start();
      const parts = toParts(pb.build());
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      type Decl = { kind: string; def: { id: string; from: string; add?: unknown[]; remove?: string[] } };
      const plan = game.content?.outputs?.["plan.json"] as { decls: Decl[] };
      for (let i = 0; i < 4; i++) {
        const look = plan.decls.find(d => d.kind === "item" && d.def.id === `Look${i}`)?.def;
        assert.equal(look?.from, "Obj_Heart_Piece", `Look${i} keeps its pickup actor`);
        if (i < 2) {
          assert.deepEqual(look?.add, [
            { ref: "ASInfoRef", from: "Item_Range_SlingShot" },
            { ref: "AnimationRef", from: "Item_Range_SlingShot" },
          ], "borrow the Slingshot animation without copying its graph");
          assert.deepEqual(look?.remove ?? [], [], "keep the piece's graph");
        } else {
          assert.deepEqual(look?.add ?? [], []);
          assert.deepEqual(look?.remove, ["ASInfoRef", "ASRef", "AnimationRef"], "other prizes keep their existing look");
        }
      }
    },
  },
} satisfies Tests;
