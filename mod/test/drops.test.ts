import { held } from "longshot/items";
// Stage B (src/drops.ts, declare_drops.ts, swaps.ts): the Gold Skulltulas' drops and the lying pieces' looks and swaps,
// planned from makeSeed's decisions as the frozen Python's main() makes their files (checked seed by seed against
// Python by tools/diff_drops.py), each Skulltula found in its served file by its hash, each pick-up's pouch read from
// the game; declared by the content module (a copy of the token per dropped item, one key patch per map file, a look
// per piece's item and the change naming it).

import type { Tests } from "longshot/testing";
import * as loose from "../src/loosewords.ts";
import * as drops from "../src/drops.ts";
import { startProgressive } from "../src/progressive.ts";
import { lookPlaceOf } from "../src/lookswap.ts";
import log from "longshot/log";
import { settingsStamp, cutSettings } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PlanBuilder, declarations, fromParts, toParts } from "../src/plan.ts";
import { DROP_KEY, SPECIAL_DEAL_NONE, actorIndex, actorPath, dropDeclarations, dropsByName, dropsOf, eachTime, pickupActor, pickupGameName, pickupLabel, pickupModel, piecesSwapped, planDrops, pouchSets, skullOps, standInNotice, type DropsFacts } from "../src/drops.ts";
import { lookOf, owedFor, pickOf, standInKey, startPickSwaps } from "../src/pickswap.ts";
import { NEW_PLACEMENT, workerFile } from "../src/maker.ts";
import { ask, seedJob } from "../src/seedjobs.ts";
import { keepRefWorld } from "./worldref.ts";
import { sendWorld } from "../src/worldstore.ts";
import { MAP_A, MAP_B, setUp } from "./main.test.ts";
import { undoOf, toPay, guardLife, pieceCounted } from "../src/swaps.ts";
import { PIECE_BACK_GIFTS, giftSwapOf, type WorldLike } from "../src/drops.ts";
import { GIFT_BY_KEY, giftsFor } from "../src/gifts.ts";
import { Byml } from "../src/fixcheck.ts";
import { optionsText, tablesAt, type LocalData } from "../src/pipe.ts";
import { makeSeed as portMakeSeed } from "../src/port/pipeline/src/seed.ts";
import { refWorld as world } from "./worldref.ts";   // (this PC's reference world, null where none: the mod carries none since runtime-world)
import tables from "../data/tables.json" with { type: "json" };
import { readTestVariants, rules65 } from "./rules.ts";
import { setFrameWait } from "../src/seedjobs.ts";
import { DRIVE_WAIT, dropsDriveSeen, isDropsDriveLine } from "./drivewait.ts";
import { countedAsDeclared } from "./served.ts";

/** A seed whose Master Sword the real maker puts on a Gold Skulltula (the cut's settings, placement 65, this PC's
 *  local data). w2rel1's, refused in the game, was 4242; placements 80 and 81 moved that seed's sword. */
// because: the door-Hookshot fix (2026-12-23): the Water Temple's own checks ask for the Hookshot now (the lake gate),
// which moved seed 4247's sword off its Gold Skulltula (before: 4247); 4251 has it there before the fix and after.
// because: the Spirit Temple's hand chests ask the temple's small keys (2026-12-23), which moves nearly every seed's
// placement: 4251 lost it, 4261 has it.
const SWORD_SEED = 4261;
const H = (n: number): string => n.toString(16).padStart(16, "0");
const C = {
  POT_AS: { m: [["Weapon_Sword_Master", "Item_Sword_Master"]] }, DUNGEON_ITEMS: ["Item_Dungeon_SmallKey"],
  PIECE_PLAIN: { s: ["Item_GlassTruth"] }, HEART_ACTORS: ["Obj_Heart_Piece", "Obj_GerudoValley_Heart_Piece"], CONTAINER: "Obj_Heart_Container",
  SUN_ACTOR: "Obj_Arrow_Fire", RUTO_ACTOR: "Obj_Bottle_Letter", PROGRESSION: { s: ["Item_Hookshot"] }, MASTER_PICKUP: "Item_Sword_Master",
  PICKUP_SCALES: { m: [["Item_GlassTruth", 1.5]] },
};
const F1 = "Banc/TestWood/TestWood_Child_Static.bcett.byml.zs", F2 = "Banc/TestWood/TestWood_Adult_Static.bcett.byml.zs";
const F3 = "Banc/TestCave/TestCave_Static.bcett.byml.zs";
// a made-up world: Skulltulas with and without a Dynamic and the key, one in two files; pieces and a container
const WORLD: WorldLike = { files: [
  { rel: F1, actors: [
    { h: H(1), g: "Enemy_Skulltula_Gold", t: [1, 2, 3] },
    { h: H(2), g: "Enemy_Skulltula_Gold", d: [["Other", 1, 0]] },
    { h: H(3), g: "Enemy_Skulltula_Gold", d: [[DROP_KEY, 2, "Obj_Token_Gold"]] },
    { h: H(9), g: "Enemy_Skulltula_Gold" },
    { h: H(0x10), g: "Obj_Heart_Piece", t: [5.04, 6, 7] },
    { h: H(0x11), g: "Obj_Heart_Piece" },
    { h: H(0x12), g: "Obj_GerudoValley_Heart_Piece" },
  ] },
  { rel: F2, actors: [{ h: H(1), g: "Enemy_Skulltula_Gold" }, { h: H(0x10), g: "Obj_Heart_Piece" }] },
  { rel: F3, actors: [{ h: H(0x20), g: "Obj_Heart_Container" }, { h: H(0x21), g: "Obj_Arrow_Fire" }, { h: H(0x22), g: "Obj_Bottle_Letter" }] },
] };
const DEC = {
  skullDrops: [[H(1), "Item_Hookshot"], [H(2), "Weapon_Sword_Master"], [H(3), "Item_GlassTruth"], [H(4), "Item_Dungeon_SmallKey"]] as [string, string][],
  heartDrops: [[H(0x10), "Item_Hookshot"], [H(0x11), "Item_GlassTruth"], [H(0x12), "Item_Bomb_10"], [H(0x20), "Item_HeldOcarina_Fairy"],
    [H(0x21), "Item_Arrow_Fire"], [H(0x22), "TBox_Rupee_Red"]] as [string, string][],
  owners: [[H(4), "TestCave"]] as [string, string][],
};

/** A BYML of a map file: Actors, each { Gyaml, Hash } (u64), as the game's (version 7, little-endian). */
function mapFile(actors: readonly [string, bigint][]): ArrayBuffer {
  const keys = ["Actors", "Gyaml", "Hash"].sort(), strings = [...new Set(actors.map(([g]) => g))].sort();
  const out: number[] = [];
  const u32 = (v: number): void => { out.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255); };
  const at = (pos: number, v: number): void => { out[pos] = v & 255; out[pos + 1] = (v >>> 8) & 255; out[pos + 2] = (v >>> 16) & 255; out[pos + 3] = (v >>> 24) & 255; };
  const table = (list: string[]): number => {
    const start = out.length;
    u32(0xc2 | (list.length << 8));
    const offs = out.length;
    for (let i = 0; i <= list.length; i++) u32(0);
    list.forEach((s, i) => { at(offs + 4 * i, out.length - start); for (const c of s) out.push(c.charCodeAt(0)); out.push(0); });
    at(offs + 4 * list.length, out.length - start);
    while (out.length % 4) out.push(0);
    return start;
  };
  out.push(0x59, 0x42, 7, 0); u32(0); u32(0); u32(0);
  at(4, table(keys)); at(8, table(strings));
  const u64s = actors.map(([, h]) => { const p = out.length; u32(Number(h & 0xffffffffn)); u32(Number(h >> 32n)); return p; });
  const dicts = actors.map(([g], i) => {
    const p = out.length;
    u32(0xc1 | (2 << 8));
    u32(keys.indexOf("Gyaml") | (0xa0 << 24)); u32(strings.indexOf(g));
    u32(keys.indexOf("Hash") | (0xd5 << 24)); u32(u64s[i]);
    return p;
  });
  const arr = out.length;
  u32(0xc0 | (actors.length << 8));
  for (let i = 0; i < actors.length; i++) out.push(0xc1);
  while (out.length % 4) out.push(0);
  for (const d of dicts) u32(d);
  const root = out.length;
  u32(0xc1 | (1 << 8)); u32(keys.indexOf("Actors") | (0xc0 << 24)); u32(arr);
  at(12, root);
  return new Uint8Array(out).buffer;
}

export default {
  "Skulltula key ring names the dungeon and count without using token dialogue": (_game, assert) => {
    const item = "Item_Dungeon_SmallKey_GerudoTrainingGround";
    const rings = [["GerudoTrainingGround", 5]] as const;
    const plan = { k: [[0, {}, []]], s: [], c: [], l: [], w: [] } as const;
    const model = Object.fromEntries(drops.scaleSets(1.5));
    const pickup = loose.skullSceneDrop(item, rings, model);
    assert.ok(pickup, "the ring needs the loose pickup scene");
    assert.equal(pickup!.from, drops.LOOK_FROM);
    assert.deepEqual(pickup!.components.ModelInfo, model);
    assert.equal(pickup!.getMessage.en, "You got the key ring of the Gerudo Training Ground (5 keys)!");
    assert.equal(pickup!.components.PouchContent.DefaultAutoGet, true);
    assert.equal(drops.dropDeclarations(plan, [item], rings), 2);
    assert.equal(drops.dropDeclarations(plan, [item], []), 2);
    assert.ok(loose.skullSceneDrop(item, [["ForestTemple", 5]])?.getMessage.en.includes("small key"));
    assert.ok(loose.skullSceneDrop(item, [["GerudoTrainingGround", 1]])?.getMessage.en.includes("small key"));
  },
  "Bug 318: Skulltula rewards use their own text and plain pickup effects (307, 313)": (_game, assert) => {
    const bag = "Item_BombBag_Medium";
    assert.equal(pickupModel(bag), bag);
    for (const item of [bag, "Item_BulletBag_Medium", "Item_Dungeon_BossKey"]) {
      const pickup = drops.pickupOptions(item, { PouchContent: [["PouchActor", actorPath(item)]] });
      assert.ok(!("ActorName" in pickup.rows!.ActorInfo), "a fixed bag actor would promise a specific capacity");
      for (const link of ["ELink", "SLink"] as const) {
        assert.equal(pickup.components[link].UserName, "Obj_Shield_Deku");
        assert.equal(pickup.rows?.ActorInfo[`${link}UserName`], "Obj_Shield_Deku");
      }
      assert.equal(pickup.components.PouchContent.PouchActor, actorPath(item));
      assert.equal(pickup.components.PouchContent.IsNeedThirdGetCaption, false);
      assert.equal(pickup.components.PouchContent.PickedUpEmitXlinkKey, "Item_PickedUp_General_Sphere");
    }
    const token = drops.pickupOptions("Item_Token_Gold", { PouchContent: [] });
    assert.equal(token.rows, undefined);
    assert.deepEqual(token.components, { PouchContent: {} });
  },
  "Bug 318: a dungeon's Boss Key uses its own words and keeps the token's retrieval physics": (_game, assert) => {
    const key = "Item_Dungeon_BossKey_FireTemple";
    const pickup = loose.skullSceneDrop(key);
    assert.ok(pickup);
    assert.ok(pickup!.getMessage.en.includes("Fire Temple"));
    assert.ok(pickup!.description.en.includes("boss"));
    assert.equal(pickup!.from, drops.LOOK_FROM);
    assert.equal(Reflect.get(pickup!.components.PouchContent, "SpecialDeal"), SPECIAL_DEAL_NONE);
    assert.equal(pickup!.components.PouchContent.DefaultAutoGet, true);
    assert.deepEqual(pickup!.add.slice(0, 3), ["LiftableRef", "PhysicsRef", "BlackboardRef"].map(ref => ({ ref, from: drops.PICKUP_BASE })));
    const tree = loose.skullDeathTree();
    assert.equal(tree.from, "AI/Obj_Heart_Piece.root.ainb");
    assert.equal(tree.add[0].class, "OneShotGoldTokenDeadAfter");
    assert.deepEqual(tree.patch, [{ op: "link", node: 6, link: 0, to: tree.add[0].id }]);
    const plan = { k: [[0, {}, []], [1, {}, []]], s: [], c: [], l: [], w: [] } as const;
    assert.equal(drops.dropDeclarations(plan, [key, "Item_Dungeon_BossKey_WaterTemple"]), 3, "one shared tree");
    assert.equal(drops.dropDeclarations(plan, ["Item_Token_Gold", "Item_BombBag_Medium"]), 3);
    assert.equal(pickup!.rows.GameActorInfo.MainRigidBodyLayer, "SmallObject");
    assert.equal(loose.skullSceneDrop("Item_Dungeon_BossKey"), undefined);
    assert.equal(loose.skullSceneDrop("Item_Dungeon_SmallKey"), undefined);
  },
  "Bug 602: a token's and a heart's pick-up count nothing by themselves (the game saves at the take, before the mod's grant)": (_game, assert) => {
    for (const item of ["Item_Token_Gold", "Obj_Heart_Piece", "Obj_Heart_Container"]) {
      const pickup = loose.skullSceneDrop(item);
      assert.equal(pickup?.from, drops.LOOK_FROM, item);
      assert.equal(Reflect.get(pickup!.components.PouchContent, "SpecialDeal"), SPECIAL_DEAL_NONE, item);
      assert.match(pickup!.getMessage.en, /^You got a (Gold Skulltula token|Piece of Heart|Heart Container)!$/);
    }
  },
  "Skulltula scales wallets and strength use the progressive pickup scene": (_game, assert) => {
    const items = ["Item_Scale_Gold", "Item_Scale_Silver", "Item_Wallet_Medium", "Item_Wallet_Large",
      "Item_Gauntlet_Goron", "Item_Gauntlet_Silver", "Item_Gauntlet_Gold"];
    for (const item of items) {
      const scene = loose.skullSceneDrop(item);
      assert.equal(scene?.from, drops.LOOK_FROM, item);
      assert.equal(scene!.getMessage.en, loose.progressiveWords(item)!.getMessage.en);
      assert.equal(scene!.components.PouchContent.DefaultAutoGet, true);
      assert.equal(drops.bagPickup(item), false);
      assert.equal(drops.dropDeclarations({ k: [[0, {}, []]], s: [], c: [], l: [], w: [] }, [item]), 2);
    }
  },
  "Skulltula single dungeon prizes use the named scene and share one death tree": (_game, assert) => {
    const items = ["SmallKey", "Map", "Compass"].map(kind => "Item_Dungeon_" + kind + "_FireTemple");
    const plan = { k: [[0, {}, []], [1, {}, []], [2, {}, []]], s: [], c: [], l: [], w: [] } as const;
    for (const [i, item] of items.entries()) {
      const scene = loose.skullSceneDrop(item, []);
      assert.equal(scene?.from, drops.LOOK_FROM, item);
      assert.equal(scene!.getMessage.en, "You got " + ["a small key", "the map", "the compass"][i] + " of the Fire Temple!");
      assert.ok(scene!.description.en.includes("dungeon"));
      assert.equal(scene!.components.PouchContent.DefaultAutoGet, true);
    }
    assert.equal(drops.dropDeclarations(plan, items), 4);
  },
  "Bug 1277: a Gold Skulltula's prize is taken by touch, as its token is: on vines the button's prompt is never shown": (_game, assert) => {
    // (which way a pick-up is taken is its AttentionSender's: the piece's, PickUpItem, waits for the button; the token's,
    //  AutoPickUpItemLockOn_Token_Gold, takes it at a touch, and asks for IsEnableAttention, which is in its Blackboard)
    for (const item of ["Item_Hookshot", "Item_Dungeon_BossKey_FireTemple", "Item_Dungeon_SmallKey_FireTemple", "Item_BombBag_Medium", "Item_Token_Gold",
      "Obj_Heart_Piece", "Item_Sword_Master", "Item_Bottle", "Item_Melody_ZeldaLullaby"]) {
      const scene = loose.skullSceneDrop(item)!;
      assert.equal(scene.from, drops.LOOK_FROM, item);
      const sender = scene.add.filter(a => a.ref === "AttentionSenderRef");
      assert.deepEqual(sender, [{ ref: "AttentionSenderRef", from: drops.PICKUP_BASE }], item + ": the piece's sender waits for a button");
      assert.ok(scene.add.some(a => a.ref === "BlackboardRef" && a.from === drops.PICKUP_BASE), item);
      assert.equal(new Set(scene.add.map(a => a.ref)).size, scene.add.length, item + ": no reference added twice");
    }
    // (the caller says how it is taken; the words it is given do not)
    for (const detail of [undefined, loose.POT_DETAIL]) for (const taken of ["touch", "button"] as const) {
      const drop = loose.skullSceneDrop("Item_Hookshot", undefined, undefined, undefined, detail, taken)!;
      assert.equal(drop.add.some(a => a.ref === "AttentionSenderRef"), taken === "touch", `${taken}, ${detail ?? "a Skulltula's words"}`);
    }
  },
  "Bug 307: every other Skulltula prize shows its own words in the piece's scene, not the token's": (_game, assert) => {
    // (each kind a Gold Skulltula dropped in 200 seeds of the release line's menus, beside the upgrade families and the
    //  named dungeon items above: skull-words-out/skullitems.log)
    const items = ["Item_Boomerang", "Item_HeavyBoot", "Item_HoverBoot", "Item_GlassTruth", "Item_Hammer", "Item_AgonyStone",
      "Item_FairyBless_MP", "Item_FairyBless_MPDouble", "Item_FairyBless_DefenseDouble", "Item_DinFire", "Item_FaroreWind",
      "Item_NayruLove", "Item_Arrow_Fire", "Item_Arrow_Ice", "Item_Arrow_Light", "Item_BombchuBundle_Small",
      "Item_BombchuBundle_Large", "Item_BombBundle_Small", "Item_DekuStickBundle_Small", "TBox_DekuNutBundle",
      "TBox_ArrowBundle_Medium", "TBox_ArrowBundle_Large", "Item_ScrubBusinessSeed", "Tbox_MagicJar_Large", "Item_Bottle",
      "Item_Bottle_Milk", "Item_Bottle_Letter", "Item_ZeldaLetter", "Item_Melody_ZeldaLullaby", "Item_Melody_LightPrelude",
      "Item_Ocarina_Fairy", "Item_Ocarina_Time", "Item_Sword_Kokiri", "Item_Sword_Master", "Item_Shield_Mirror",
      "TBox_Shield_Deku", "TBox_Shield_Hylian", "Obj_Armor_Goron", "Obj_Armor_Zora", "TBox_Rupee_Green", "TBox_Rupee_Blue",
      "TBox_Rupee_Red", "TBox_Rupee_Purple"];
    const plan = { k: [[0, {}, []]], s: [], c: [], l: [], w: [] } as const;
    const left: string[] = [];
    for (const item of items) {
      const scene = loose.skullSceneDrop(item);
      if (!scene) { left.push(item); continue; }
      assert.equal(scene.from, drops.LOOK_FROM, item);
      assert.deepEqual(scene.getMessage, loose.looseWords(item).getMessage, item + ": a lying piece's words for it");
      assert.doesNotMatch(scene.getMessage.en + scene.name.en, /token|Tbox|Armor |Scrub Business/i, item);
      // (its second page: never a lying piece's "where you usually find Pieces of Heart" over a Skulltula)
      assert.doesNotMatch(scene.description.en, /Pieces? of Heart/, item);
      assert.equal(scene.components.PouchContent.DefaultAutoGet, true, item);
      assert.equal(drops.dropDeclarations(plan, [item]), 2, item + ": its pick-up and the shared death tree");
    }
    assert.deepEqual(left, [], `these still say "You got a Gold Skulltula token!": ${left.join(" ")}`);
    // the model it shows: the item's, a song's the harp, the Master Sword's the sword (not its stand-in's), a bottle's
    // the bottle (not the piece its pouch is copied from)
    const shown = Reflect.get(loose, "skullModel") as ((item: string) => string) | undefined;
    assert.ok(shown, "loosewords.ts names the model a Skulltula's prize shows");
    assert.equal(shown!("Item_Melody_ZeldaLullaby"), "Item_Harp_Sheik");
    assert.equal(shown!("Item_Sword_Master"), "Weapon_Sword_Master");
    assert.equal(shown!("Item_Bottle_Milk"), "Item_Bottle_Milk");
    assert.equal(shown!("Item_Dungeon_BossKey_FireTemple"), "Item_Dungeon_BossKey");
    assert.equal(shown!("Item_Boomerang"), "Item_Boomerang");
    // (a dungeon item naming no dungeon keeps the token's scene; the token and the hearts do not: bug 602's test)
    for (const item of ["Item_Dungeon_SmallKey", "Item_Dungeon_Map"])
      assert.equal(loose.skullSceneDrop(item), undefined, item);
  },
  "Lake 315: replace the bottle before the pouch receives it, except when the seed left the letter there": (_game, assert) => {
    const id = "069478be843d2c62", file = "Banc/HyruleField/HyruleField_Child_Static.bcett.byml.zs";
    const world = { files: [{ rel: file, actors: [{ h: id, g: "Obj_Bottle_Letter", t: [-151.6, 125, 461] }] }] };
    const lake = (item: string) => dropsOf(C, world, { ...DEC, heartDrops: [[id, item]] });
    assert.deepEqual(lake("Item_Bottle_Letter").looks, []);
    for (const prize of ["TBox_Rupee_Red", "Item_GlassTruth"]) {
      assert.deepEqual(lake(prize).looks, [[file, id, "Obj_Bottle_Letter", prize]]);
    }
  },
  "Lake 315: surfacing after a dive still credits the underwater spot": (_game, assert) => {
    const place = { id: "069478be843d2c62", look: 9, folder: "HyruleField", at: [-151.6, 125, 461] };
    const link = { x: -151.6, y: 129.85, z: 461 };
    assert.equal(lookPlaceOf(9, [place], "HyruleField_Child", link)?.id, place.id);
    assert.equal(lookPlaceOf(9, [{ ...place, id: H(10) }], "HyruleField_Child", link), null);
    assert.equal(lookPlaceOf(9, [place], "KokiriForest_Child", link), null);
  },
  "pure: the drops as Python's main() makes them (POT_AS, the Dynamic each Skulltula has, the looks, the swaps)": {
    fake: true, run: async (_game, assert) => {
      const f = dropsOf(C, WORLD, DEC);
      // every file placing a Skulltula of the shuffle; its Dynamic: none, without the key, with it
      assert.deepEqual(f.skulls, [[F1, H(1), "Item_Hookshot", 0], [F1, H(2), "Item_Sword_Master", 1], [F1, H(3), "Item_GlassTruth", 2],
        [F2, H(1), "Item_Hookshot", 0]]);
      // (H(4)'s key is a dungeon's: Python's DUNGEON_PICKUP, made by Longshot's name since keys Anywhere (keys.test.ts); no
      //  placement of it in this world, and no note)
      assert.ok(!f.notes.some((n) => n.includes("dungeon-named pick-ups are not made yet")));
      // the looks: the piece's and the container's own actors (not the Gerudo Valley's, nor PIECE_PLAIN's item)
      assert.deepEqual(f.looks, [[F1, H(0x10), "Obj_Heart_Piece", "Item_Hookshot"], [F2, H(0x10), "Obj_Heart_Piece", "Item_Hookshot"],
        [F3, H(0x20), "Obj_Heart_Container", "Item_HeldOcarina_Fairy"]]);
      // the swaps: each once, the real item (REAL_ITEM), none where the item is the actor's own (the sun's Fire Arrows)
      // (none for the Master Sword's Skulltula: its pick-up, a stand-in's, is swapped for the sword once, pickswap.ts)
      assert.deepEqual(f.swaps.map(([h, own, item, folder]) => [h, own, item, folder]), [
        [H(0x10), 0, "Item_Hookshot", "TestWood"], [H(0x11), 0, "Item_GlassTruth", "TestWood"], [H(0x12), 0, "Item_Bomb_10", "TestWood"],
        [H(0x20), 1, "Item_Ocarina_Fairy", "TestCave"], [H(0x22), 3, "TBox_Rupee_Red", "TestCave"]]);
      assert.deepEqual(f.swaps[0][4], [5, 6, 7]);
      // each pick-up: each_time (not PROGRESSION, not the Master Sword's), its scale
      assert.deepEqual(f.kinds, [["Item_GlassTruth", true, 1.5], ["Item_Hookshot", false, 1], ["Item_Sword_Master", false, 1]]);
      assert.equal(eachTime(C, "Item_Bomb_10"), true);
      // pins (tests): a Skulltula the seed kept, and a piece
      const pinned = dropsOf(C, WORLD, DEC, new Map([[H(9), "Item_Bomb_10"], [H(0x11), "Item_Range_Bow"], [H(0x99), "Item_X"]]));
      assert.ok(pinned.skulls.some(([, h, i]) => h === H(9) && i === "Item_Bomb_10"));
      assert.ok(pinned.looks.some(([, h, , i]) => h === H(0x11) && i === "Item_Range_Bow"));
      assert.ok(pinned.notes.some((n) => n.startsWith(`pin ${H(0x99)}`)));
      // the key ops: by the placement's position; the Dynamic added whole where it has none, the key set where it has it
      assert.deepEqual(skullOps([[4, 0, 0], [7, 1, 1], [9, 0, 2]], ["Pick_A", "Pick_B"]), [
        { op: "add", path: "Actors/4/Dynamic", value: { [DROP_KEY]: "Pick_A" } },
        { op: "add", path: `Actors/7/Dynamic/${DROP_KEY}`, value: "Pick_B" },
        { op: "set", path: `Actors/9/Dynamic/${DROP_KEY}`, value: "Pick_A" }]);
      // the pick-up's pouch: the token's file with the item's values, got by touch, its scene each time or not
      const token = { PouchActor: "Work/Actor/Obj_Token_Gold.engine__actor__ActorParam.gyml", DefaultAutoGet: true, PlayGetEventManyTimes: true, Count: 1 };
      const item = { PouchActor: "Work/Actor/Item_Hookshot.engine__actor__ActorParam.gyml", Count: 1, Extra: 3 };
      assert.deepEqual(pouchSets(item, token, false), [["PlayGetEventManyTimes", false], ["PouchActor", item.PouchActor]]);
      assert.deepEqual(pouchSets(item, token, true), [["PouchActor", item.PouchActor]]);
      assert.deepEqual(pouchSets(item, { ...token, DefaultAutoGet: false }, true), [["DefaultAutoGet", true], ["PouchActor", item.PouchActor]]);
      // an item whose pouch names no PouchActor: the pick-up's names the item, never the token's (w2b4: Pick15 served
      // Item_Token_Gold and granted nothing); without the name, as before
      const bare = { Count: 1 };
      assert.deepEqual(pouchSets(bare, token, true, "Item_Wallet_Medium"), [["PouchActor", "Work/Actor/Item_Wallet_Medium.engine__actor__ActorParam.gyml"]]);
      assert.deepEqual(pouchSets(bare, token, true), []);
      assert.equal(actorPath("Item_Boomerang"), "Work/Actor/Item_Boomerang.engine__actor__ActorParam.gyml");
      // the pick-up's texts, and its number back from its game name (the swap, pickswap.ts)
      assert.equal(pickupLabel("Item_BombBag_Small"), "Bomb Bag (20)");
      assert.equal(pickupLabel("Item_Wallet_Medium"), "Adult's Wallet");
      assert.equal(pickOf("Obj_M8065adcf_Pick15"), 15);
      assert.equal(pickOf("Obj_M8065adcf_Look3"), null);
      assert.equal(pickOf("Item_Boomerang"), null);
      // a piece's look taken: its item owed as a pick-up's (w2b6b: the look an actor(), Link stood on it, nothing came)
      assert.equal(lookOf("Obj_M8065adcf_Look3"), 3);
      assert.equal(lookOf("Obj_M8065adcf_Pick3"), null);
      assert.equal(owedFor("Obj_M8065adcf_Look1", ["Item_Wallet_Medium"], ["Item_Boomerang", "Item_Longshot"]), "Item_Longshot");
      assert.equal(owedFor("Obj_M8065adcf_Pick0", ["Item_Wallet_Medium"], ["Item_Boomerang"]), "Item_Wallet_Medium");
      assert.equal(owedFor("Obj_M8065adcf_Look5", [], ["Item_Boomerang"]), null);
      assert.equal(owedFor("Obj_Heart_Piece", ["Item_Wallet_Medium"], ["Item_Boomerang"]), undefined);
      // the looks' placements left out of swaps.ts's list (else granted again at WAIT_MAX); the others kept
      assert.deepEqual(piecesSwapped([{ id: "a" }, { id: "b" }, { id: "c" }], [{ id: "b" }]).map((w) => w.id), ["a", "c"]);
      // a map file's placements by hash, in its Actors' order (the served file, read with fixcheck.ts' reader)
      const idx = await actorIndex(new Byml(mapFile([["Obj_A", 5n], ["Enemy_Skulltula_Gold", 0xfedcba9876543210n], ["Obj_B", 7n]])) as never, async () => {});
      assert.deepEqual([...idx], [[H(5), 0], ["fedcba9876543210", 1], [H(7), 2]]);
      // the swaps' undo, as the willow-woods mod's (its own tests there): a piece taken back, a heart owed
      assert.deepEqual(undoOf("piece", { pieces: 1, maxLife: 12, fire: 0, letter: 0 }, { pieces: 2, maxLife: 12, fire: 0, letter: 0 }), { remove: "Obj_Heart_Piece" });
      assert.deepEqual(undoOf("container", { pieces: 0, maxLife: 12, fire: 0, letter: 0 }, { pieces: 0, maxLife: 16, fire: 0, letter: 0 }), { owe: 4 });
      assert.equal(toPay(4, 2), 2);
      assert.deepEqual(guardLife(10, 14), { set: 10, held: 10 });
    },
  },

  "a gift's Piece of Heart (the flow's CheckHeart): taken back when the seed's item is another, owed when it made a heart; the reverse given when not counted": {
    fake: true, run: async (_game, assert) => {
      const P = (pieces: number, maxLife: number) => ({ pieces, maxLife, fire: 0, letter: 0 });
      // the cut's gifts whose game prize is a piece (each runs CheckHeart: tools/check_gift_hearts.py): all on the list
      const cut = giftsFor(cutSettings()).filter((g) => g.olds.includes("Obj_Heart_Piece")).map((g) => g.key).sort();
      assert.deepEqual(cut, ["archery_heart", "bowling_heart", "dog_lady", "fishing_child", "lab_dive", "roof_man", "skull_kid_game", "skull_kid_song", "skulltula_house_50"]);
      for (const k of cut) assert.ok(PIECE_BACK_GIFTS.includes(k), k);
      assert.equal(giftSwapOf("bowling_heart", GIFT_BY_KEY.get("bowling_heart")!.olds, "TBox_ArrowBundle_Medium"), "giftPiece");
      assert.equal(giftSwapOf("bowling_heart", GIFT_BY_KEY.get("bowling_heart")!.olds, "Obj_Heart_Piece"), null);
      assert.equal(giftSwapOf("skulltula_house_40", GIFT_BY_KEY.get("skulltula_house_40")!.olds, "Obj_Heart_Piece"), "giftGetsPiece");
      assert.equal(giftSwapOf("darunia", GIFT_BY_KEY.get("darunia")!.olds, "TBox_Rupee_Red"), null);
      // the bowling heart with the seed's arrows: pieces 0 -> 1, one taken back; three held and a heart made: one owed
      assert.deepEqual(undoOf("giftPiece", P(0, 12), P(1, 12)), { remove: "Obj_Heart_Piece" });
      assert.deepEqual(undoOf("giftPiece", P(3, 12), P(0, 16)), { owe: 1 });
      assert.equal(undoOf("giftPiece", P(1, 12), P(1, 12)), null);   // (nothing yet: waits)
      // the reverse (Skulltula house 40 with the seed's piece): counted when the pieces rose or a heart was made
      assert.ok(pieceCounted(P(1, 12), P(2, 12)));
      assert.ok(pieceCounted(P(3, 12), P(0, 16)));
      assert.ok(!pieceCounted(P(1, 12), P(1, 12)));
      // (the tick itself, a game's own grant near the gift, can't be made in the fake game (game.give is a mod's grant,
      //  never a gift: checks.test.ts); the real game's run drives it)
    },
  },

  "the plan's drops: each Skulltula found in its served file, each pick-up's pouch read; a moved file kept out": {
    fake: true, run: async (_game, assert) => {
      const f = dropsOf(C, WORLD, DEC);
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "drops test");
      const comps: Record<string, Record<string, unknown>> = {
        Obj_Token_Gold: { PouchContent: { PouchActor: "Work/Actor/Obj_Token_Gold.engine__actor__ActorParam.gyml", DefaultAutoGet: true, PlayGetEventManyTimes: true } },
        Item_Hookshot: { PouchContent: { PouchActor: "Work/Actor/Item_Hookshot.engine__actor__ActorParam.gyml" }, AS: { x: 1 } },
        Item_GlassTruth: { PouchContent: { PouchActor: "Work/Actor/Item_GlassTruth.engine__actor__ActorParam.gyml" }, AS: { x: 1 }, ASInfo: { x: 1 }, Animation: { x: 1 } },
      };
      const at = new Map([[F1, new Map([[H(1), 3], [H(2), 4], [H(3), 8]])]]);
      const r = await planDrops(f, {
        index: async (file) => at.get(file) ?? null,
        component: async (a, n) => comps[a]?.[n] ?? null,
        moved: new Set([F2]), file: (x) => pb.file(x), item: (x) => pb.item(x),
      });
      pb.dp = r.dr;
      const p = pb.build();
      const d = dropsByName(p);
      // F2 moved by a map fix, the sword's stand-in's pouch not read (Item_Sword_Biggoron, not in comps): those
      // Skulltulas can't be given their drops, so the seed's items there would be lost: said as lost (the entry refuses
      // such a seed, never only a warning)
      assert.deepEqual(d.skulls.map((s) => [s.file, s.at, s.item, s.dyn]), [[F1, 3, "Item_Hookshot", 0], [F1, 8, "Item_GlassTruth", 2]]);
      assert.equal(r.lost.length, 2, JSON.stringify(r.lost));
      // (both stages' parts kept by build(): stage F's doors `dr`, stage B's drops `dp`; neither set after the build)
      const both = new PlanBuilder(5, settingsStamp(cutSettings()), "drops test");
      const doors = { marker: 1 } as never;
      both.dr = doors;
      both.dp = r.dr;
      const bp = both.build();
      assert.equal(bp.dr, doors);
      assert.deepEqual(bp.dp, r.dr);
      assert.throws(() => { both.dp = null; });
      assert.ok(r.lost.some((n) => n.startsWith(F2)));
      assert.ok(r.lost.some((n) => n.startsWith("Item_Sword_Master: its pouch could not be read (Item_Sword_Biggoron's)")), JSON.stringify(r.lost));
      assert.deepEqual(d.pickups.map((k) => [k.item, k.add]), [["Item_Hookshot", ["ASRef"]], ["Item_GlassTruth", ["ASRef", "ASInfoRef", "AnimationRef"]]]);
      assert.deepEqual(d.pickups[0].components.PouchContent, [["PlayGetEventManyTimes", false], ["PouchActor", "Work/Actor/Item_Hookshot.engine__actor__ActorParam.gyml"]]);
      assert.deepEqual(d.pickups[1].components.ModelInfo, [["DebugModelScale/X", 1.5], ["DebugModelScale/Y", 1.5], ["DebugModelScale/Z", 1.5]]);
      assert.deepEqual(d.looks.map((l) => [l.base, l.item]), [["Obj_Heart_Piece", "Item_Hookshot"], ["Obj_Heart_Container", "Item_HeldOcarina_Fairy"]]);
      assert.equal(d.named.length, 3);
      assert.equal(d.swaps.length, 5);
      // its declarations: 2 pick-ups, 2 looks, 1 file's patch, 3 changes
      assert.equal(dropDeclarations(p.dp), 8);
      assert.deepEqual(fromParts(toParts(p)), JSON.parse(JSON.stringify(p)));
    },
  },

  "the Master Sword on a Gold Skulltula (a real seed, this PC's local data): its pick-up a stand-in's, nothing lost": {
    fake: true, timeout: 600000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no reference world on this PC (tools/make_local.ts <world.json>)"); return; }
      // (seed SWORD_SEED at placement 65 with the cut's settings: the real maker (its worker, as the entry asks) puts the
      //  Master Sword on a Gold Skulltula. w2rel1's seed 4242 in the game: "no seed: ... Item_Sword_Master: its pouch
      //  could not be read", the game having no Item_Sword_Master: refused, the player sent to another seed number)
      setFrameWait(() => game.frames(1));
      await game.frames(1);
      keepRefWorld();
      const gifts = giftsFor(cutSettings()).map((g) => ({ key: g.key, item: g.item }));
      const res = await seedJob(workerFile(NEW_PLACEMENT), async (w) => {
        await sendWorld(w);
        const req = { seed: SWORD_SEED, settings: cutSettings(), placement: NEW_PLACEMENT,
          standIn: false, chests: [], gifts };
        let a = await ask(w, req) as Record<string, unknown>;
        for (let calls = 1; a.slow && calls < 30; calls++) a = await ask(w, { ...req, resume: a.slow }) as Record<string, unknown>;
        return a;
      }) as { error?: unknown; drops?: DropsFacts };
      assert.ok(!res.error && res.drops, String(res.error));
      const f = res.drops!;
      const sword = f.skulls.filter(([, , i]) => i === "Item_Sword_Master");
      assert.ok(sword.length > 0, `seed ${SWORD_SEED}: the Master Sword on no Gold Skulltula (${[...new Set(f.skulls.map(([, , i]) => i))].join(", ")})`);
      // (the game as w2rel1 read it: Item_Sword_Master's pack can't be read; every other actor's pouch is there)
      const read: string[] = [];
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "drops test");
      const r = await planDrops(f, {
        index: async (file) => new Map(f.skulls.filter(([x]) => x === file).map(([, h], i) => [h, i] as [string, number])),
        component: async (a, n) => {
          read.push(`${a}/${n}`);
          if (a === "Item_Sword_Master") return null;
          return n === "PouchContent" ? { PouchActor: actorPath(a), DefaultAutoGet: a === "Obj_Token_Gold" } : n === "AS" ? { x: 1 } : null;
        },
        moved: new Set(), file: (x) => pb.file(x), item: (x) => pb.item(x),
      });
      assert.deepEqual(r.lost, [], "the seed refused for its drops");
      pb.dp = r.dr;
      const d = dropsByName(pb.build());
      const k = d.pickups.findIndex((p) => p.item === "Item_Sword_Master");
      assert.ok(k >= 0, "the sword's pick-up");
      const pouch = Object.fromEntries(d.pickups[k].components.PouchContent);
      // (the pouch adds the pick-up itself, never the Biggoron's Sword whose pouch and pose it takes: pickswap.ts grants
      //  the Master Sword)
      assert.equal(pouch.PouchActor, actorPath(pickupGameName(k)));
      assert.deepEqual(d.pickups[k].add, ["ASRef"], "the stand-in's pose");
      assert.ok(read.includes("Item_Sword_Biggoron/PouchContent"), read.filter((x) => /Sword/.test(x)).join(", "));
      // (Way 1's look: the Biggoron item's pouch and pose, the sword's model; declare_drops.ts declares it so)
      assert.equal(pickupActor("Item_Sword_Master"), "Item_Sword_Biggoron");
      assert.equal(pickupModel("Item_Sword_Master"), "Weapon_Sword_Master");
      assert.equal(pickupActor("Item_Dungeon_SmallKey_ForestTemple"), "Item_Dungeon_SmallKey");
      assert.equal(pickupModel("Item_Hookshot"), "Item_Hookshot");
      assert.equal(d.skulls.filter((s) => s.item === "Item_Sword_Master").length, sword.length);
      // (no swap of the Skulltula's besides: one grant, the pick-up's)
      const hashes = new Set(sword.map(([, h]) => h));
      assert.ok(!f.swaps.some(([h]) => hashes.has(h)), "a second grant of the sword, swaps.ts's");
    },
  },

  "Bug 313: a Skulltula giving the planned bigger Bomb Bag announces it once": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      const bag = "Item_BombBag_Medium";
      startProgressive("77", true, []);
      game.setHeld("Item_BombBag_Small", 1);
      await game.frames(120);
      // The fake game has no HUD. Record requests to the same banner used for other swaps.
      const notices: string[] = [];
      startPickSwaps([bag], [], [], "77", undefined, (item) => notices.push(item));
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      // The live pouch still includes the temporary bag on the frame remove() succeeds.
      await game.frames(25);
      assert.equal(game.grants.filter((g) => g.item === bag).length, 0, "wait for the pouch to reflect removal");
      await game.frames(120);
      assert.equal(game.grants.filter((g) => g.item === bag).length, 1, "one bigger Bomb Bag");
      assert.deepEqual(notices, [bag], "one notice for the unchanged reward");
    },
  },

  "Bullet Bag on a Skulltula can give a first Slingshot without promising a capacity": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some(l => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some(l => l.text.includes("played anyway (trust")), 1800);
      const bag = "Item_BulletBag_Medium";
      const first = "Item_Range_SlingShot";
      startProgressive("77", true, []);
      game.setHeld(first, 0);
      await game.frames(120);
      const notices: string[] = [];
      startPickSwaps([bag], [], [], "77", undefined, item => notices.push(item));
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.frames(145);
      assert.equal(game.grants.filter(g => g.item === first).length, 1, "one Slingshot");
      assert.deepEqual(notices, [first]);
      for (const tier of [bag, "Item_BulletBag_Large"]) {
        const scene = loose.skullSceneDrop(tier);
        assert.equal(scene?.getMessage.en, "You got Slingshot gear!");
        assert.equal(scene?.from, drops.LOOK_FROM);
        assert.ok(!/\d/.test(scene!.description.en));
      }
    },
  },
  "Held pickup survives its own save without crossing slots": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some(l => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some(l => l.text.includes("played anyway (trust")), 1800);
      const small = "Item_NutBag_Small", medium = "Item_NutBag_Medium";
      const requests: string[] = [];
      startProgressive("77", true, []);
      startPickSwaps(["Item_NutBag_Large", medium], [], [], "77", undefined, () => {}, undefined, ["one", "two"], (item, options) => {
        requests.push(item + ":" + options.key);
        return new Promise(() => {});
      });
      // (the first bag stays on its way in Longshot: the save's own list asks Longshot itself for a gift nothing waits for
      //  (leftgifts.ts), and with room the bag came so before the save, and the second pick-up rightly had no more to wait for)
      game.setNoRoom(small);
      game.saveGame(0);
      game.saveGame(1);
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.frames(120);
      game.takeItem(pickupGameName(1), 1, "pickedUp");
      await game.frames(120);
      game.saveGame(1);
      game.loadSlot(0);
      await game.frames(120);
      assert.deepEqual(requests, [small + ":skull:77:one"], "other slot must not pay the second pickup");
      game.loadSlot(1);
      await game.frames(120);
      assert.deepEqual([held(small) ?? 0, game.grants.filter((g) => g.key === "skull:77:one").map((g) => `${g.state} in ${g.slot}`)],
        [0, ["queued in 1"]], "the first is asked for and has not come");
      assert.equal(requests.length, 1, "wait for replay of the first grant");
      game.setHeld(small, 1);
      await game.frames(120);
      assert.deepEqual(requests, [small + ":skull:77:one", medium + ":skull:77:two"], "lost waiting pickup");
      game.saveGame(1);
      game.loadSlot(1);
      await game.frames(120);
      assert.equal(requests.length, 2, "a handed-off pickup belongs to the host journal now");
    },
  },
  // (the same with room for it: the first bag comes before the save, by the save's own list asking Longshot itself (leftgifts.ts))
  "Held pickup survives its own save with room for it: the first bag came before the save and comes no second time after the loads, and the second is asked for as the next": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some(l => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some(l => l.text.includes("played anyway (trust")), 1800);
      const small = "Item_NutBag_Small", medium = "Item_NutBag_Medium";
      const requests: string[] = [];
      startProgressive("77", true, []);
      startPickSwaps(["Item_NutBag_Large", medium], [], [], "77", undefined, () => {}, undefined, ["one", "two"], (item, options) => {
        requests.push(item + ":" + options.key);
        return new Promise(() => {});
      });
      // (how often it came: a row of Longshot's list is "given", and "saved" by the save after; a load may ask it again)
      let came = 0, last = "";
      const frames = async (n: number): Promise<void> => {
        for (let i = 0; i < n; i++) {
          await game.frames(1);
          const state = game.grants.find((g) => g.key === "skull:77:one")?.state ?? "";
          if (state === "given" && last !== "given") came++;
          last = state;
        }
      };
      game.saveGame(0);
      game.saveGame(1);
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await frames(120);
      game.takeItem(pickupGameName(1), 1, "pickedUp");
      await frames(120);
      assert.deepEqual([came, held(small)], [1, 1], "it came before the save");
      game.saveGame(1);
      game.loadSlot(0);
      await frames(120);
      assert.deepEqual(requests, [small + ":skull:77:one"], "other slot must not pay the second pickup");
      game.loadSlot(1);
      await frames(600);
      assert.deepEqual([came, game.grants.filter((g) => g.key === "skull:77:one").length, held(small)], [1, 1, 1], `the first came once in all: ${JSON.stringify(game.grants)}`);
      assert.deepEqual(requests, [small + ":skull:77:one", medium + ":skull:77:two"], "each asked for once, the second as the next tier");
      assert.deepEqual(game.faults, []);
    },
  },
  "Slot follow: two rapid Nut Bag pickups resolve after the preceding delivery": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some(l => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some(l => l.text.includes("played anyway (trust")), 1800);
      const small = "Item_NutBag_Small", medium = "Item_NutBag_Medium";
      const requests: string[] = [];
      const exact: boolean[] = [];
      const deliveries: (() => void)[] = [];
      startProgressive("77", true, []);
      startPickSwaps(["Item_NutBag_Large", medium], [], [], "77", undefined, () => {}, undefined, [], (item, options) => {
        requests.push(item);
        exact.push((options as {exact?: boolean}).exact === true);
        return new Promise(resolve => deliveries.push(() => {
          game.setHeld(item, 1);
          resolve("given");
        }));
      });
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.frames(120);
      game.takeItem(pickupGameName(1), 1, "pickedUp");
      await game.frames(120);
      assert.deepEqual(requests, [small], "the second pickup must wait");
      deliveries.shift()!();
      await game.frames(120);
      assert.deepEqual(requests, [small, medium]);
      assert.deepEqual(exact, [true, true], "bug 577: both resolved tiers must survive replay");
      deliveries.shift()!();
      await game.frames(2);
    },
  },
  "Skulltula weapons grant one Bow and progress Hookshot to Longshot": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some(l => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some(l => l.text.includes("played anyway (trust")), 1800);
      const bow = "Item_Range_Bow", hook = "Item_Hookshot", long = "Item_Longshot";
      startProgressive("77", true, []);
      const bracelet = "Item_Gauntlet_Goron", silver = "Item_Gauntlet_Silver";
      const expected = [bow, "Item_Quiver_Medium", "Item_Quiver_Large", hook, long, bracelet, silver,
        "Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large",
        "Item_Range_SlingShot", "Item_BulletBag_Medium", "Item_BulletBag_Large"];
      for (const name of expected) game.setHeld(name, 0);
      await game.frames(120);
      const notices: string[] = [];
      startPickSwaps(expected, [], [], "77", undefined, item => notices.push(item));
      const before = game.grants.length;
      for (let i = 0; i < expected.length; i++) {
        game.takeItem(pickupGameName(i), 1, "pickedUp");
        await game.frames(145);
      }
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.frames(145);
      assert.deepEqual(game.grants.slice(before).filter(g => g.key?.startsWith("skull:77:") && g.state === "given").map(g => g.item), expected);
      assert.deepEqual(notices, expected);
    },
  },
  "Quiver on a Skulltula can give a first Bow without promising a capacity": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some(l => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some(l => l.text.includes("played anyway (trust")), 1800);
      const bag = "Item_Quiver_Medium";
      const first = "Item_Range_Bow";
      startProgressive("77", true, []);
      game.setHeld(first, 0);
      await game.frames(120);
      const notices: string[] = [];
      startPickSwaps([bag], [], [], "77", undefined, item => notices.push(item));
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.frames(145);
      assert.equal(game.grants.filter(g => g.item === first).length, 1, "one Bow");
      assert.deepEqual(notices, [first]);
      for (const tier of [bag, "Item_Quiver_Large"]) {
        const scene = loose.skullSceneDrop(tier);
        assert.equal(scene?.getMessage.en, "You got Archery gear!");
        assert.equal(scene?.from, drops.LOOK_FROM);
        assert.ok(!/\d/.test(scene!.description.en));
      }
    },
  },
  "Bug 313: a first Bomb Bag from a Skulltula must not promise 30 bombs": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      const bag = "Item_BombBag_Medium";
      startProgressive("77", true, []);
      game.setHeld("Item_BombBag_Small", 0);
      await game.frames(120);
      // The fake game has no HUD. Record requests to the same banner used for other swaps.
      const notices: string[] = [];
      startPickSwaps([bag], [], [], "77", undefined, (item) => notices.push(item));
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      const first = "Item_BombBag_Small";
      await game.frames(25);
      assert.equal(game.grants.filter((g) => g.item === first).length, 0, "wait for the pouch to reflect removal");
      await game.frames(120);
      assert.equal(game.grants.filter((g) => g.item === first).length, 1, "first tier granted once");
      assert.deepEqual(notices, [first], "the banner reports the actual grant");
      const pickup = drops.pickupOptions(bag, { PouchContent: [] });
      const scene = loose.skullSceneDrop(bag);
      assert.equal(scene?.getMessage.en, "You got a Bomb Bag!");
      assert.equal(scene?.from, drops.LOOK_FROM);
      assert.ok(!("ActorName" in pickup.rows!.ActorInfo), "the fixed medium actor plays the 30-bomb caption even for the first bag");
    },
  },

  "beta replay: identical prizes use different actors, aliases reuse the actor": (_game, assert) => {
    const dp = { k: [[0, {}, []]], s: [[0, 1, 0, 0, "a"], [0, 2, 0, 0, "b"], [1, 1, 0, 0, "a"]], l: [], c: [], w: [] } as const;
    const d = dropsByName({ F: ["a", "b"], I: ["Item_Hookshot"], dp });
    assert.deepEqual(d.skulls.map(p => p.pick), [0, 1, 0]);
    assert.deepEqual(d.pickups.map(p => p.source), ["a", "b"]);
    assert.equal(dropDeclarations(dp), 4);
  },
  "beta replay: one reward per Skulltula even when two drop the same item": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      const item = "Item_Hookshot";
      startPickSwaps([item, item], [], [], "77", undefined, undefined, undefined, ["abc", "def"]);
      game.saveGame(1);
      const take = async (i: number) => {
        game.takeItem(pickupGameName(i), 1, "pickedUp");
        await game.frames(60);
      };
      const paid = () => game.grants.filter(g => g.item === item);
      const initial = held(item);
      if (initial === null) throw new Error("missing initial count for " + item);
      await take(0);
      const after = held(item);
      assert.equal(paid().length, 1, "first drop");
      assert.equal(paid()[0].key, "skull:77:abc");
      assert.equal(after, initial + 1);
      // Fake World::saved snapshots dungeon flags but not the separate POUCH.
      // Restore the saved pouch before letting the real grant queue replay.
      game.setHeld(item, initial);
      game.reload();
      await game.frames(15);
      const replayed = paid().length;
      assert.equal(held(item), initial + 1, `reward restored on reload, before ${initial}, first ${after}, reloaded ${held(item)}`);
      await take(0);
      assert.equal(paid().length, replayed, "a second pickup after reload must not pay again");
      assert.equal(held(item), initial + 1);
      await take(1);
      assert.equal(paid().length, replayed + 1, "a different source pays independently");
    },
  },
  "the Master Sword's pick-up taken: the sword granted once, by its key, and the notice names it": {
    fake: true, run: async (game, assert) => {
      // (a seed in force, the stand-in's, so play is not held: the swap pays in play only)
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      startPickSwaps(["Item_Hookshot", "Item_Sword_Master"], [], [], "77");
      const swords = (): { key: string | null }[] => game.grants.filter((g) => g.item === "Weapon_Sword_Master");
      game.takeItem(pickupGameName(1), 1, "pickedUp");
      await game.waitFor(() => swords().length > 0, 120);
      await game.frames(30);
      assert.deepEqual(swords().map((g) => g.key), ["pick:77:Item_Sword_Master"], "the sword granted once, by the seed's key for it");
      assert.equal(standInKey("77", "Item_Sword_Master"), "pick:77:Item_Sword_Master");
      // (the notice, "Got: " as a gift's and a sale's: the fake game shows no notices, so its words here)
      assert.equal(standInNotice("Item_Sword_Master"), "Got: Master Sword");
      assert.equal(game.grants.filter((g) => g.item === "Item_Sword_Master").length, 0, "the made-up name granted");
      // (taken again, a reload before a save: the key gives nothing more)
      game.takeItem(pickupGameName(1), 1, "pickedUp");
      await game.frames(60);
      assert.equal(swords().length, 1, "granted twice");
      // (ordinary pickup: independent of the stand-in)
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.waitFor(() => game.grants.some((g) => g.item === "Item_Hookshot"), 120);
      assert.equal(game.grants.find((g) => g.item === "Item_Hookshot")!.key, "skull:77:0");
    },
  },

  "pure: a look's pouch has no heart: SpecialDeal None is murmur3 of the name, the bases' are the hearts' (as read in the game)": {
    run: (_game, assert) => {
      // (the game's enum values are murmur3 (seed 0) of their names: the bases' read in w2b12/w2b13 were these)
      const mm3 = (str: string): number => {
        const b = [...str].map((c) => c.charCodeAt(0));   // (the names are ASCII; no TextEncoder in the test runtime)
        let h = 0;
        const mix = (k: number): number => Math.imul(((k = Math.imul(k, 0xcc9e2d51)) << 15) | (k >>> 17), 0x1b873593);
        const n = b.length >> 2;
        for (let i = 0; i < n; i++) {
          h ^= mix(b[4 * i] | (b[4 * i + 1] << 8) | (b[4 * i + 2] << 16) | (b[4 * i + 3] << 24));
          h = (Math.imul((h << 13) | (h >>> 19), 5) + 0xe6546b64) | 0;
        }
        let k = 0;
        for (let i = b.length & 3; i > 0; i--) k = (k << 8) | b[4 * n + i - 1];
        if (b.length & 3) h ^= mix(k);
        h ^= b.length;
        h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
        return (h ^ (h >>> 16)) >>> 0;
      };
      assert.equal(mm3("HeartContainer"), 126160492);   // (Obj_Heart_Container's pouch, w2b13's Look3)
      assert.equal(mm3("HeartPiece"), 170197082);       // (Obj_Heart_Piece's, w2b12's Look4)
      assert.equal(mm3("None"), SPECIAL_DEAL_NONE);
      assert.equal(mm3("Heart"), 3333041785);           // (the container's GetType, as read in w2b13: KeyItemGetableManyTimes)
    },
  },

  "the content module declares the drops: a token copy per item, a key patch per file, the looks and their changes": {
    fake: true, run: async (game, assert) => {
      const f = dropsOf(C, WORLD, DEC);
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "drops test");
      pb.fp = FP;
      const r = await planDrops(f, {
        index: async (file) => (file === F1 ? new Map([[H(1), 3], [H(2), 4], [H(3), 8]]) : file === F2 ? new Map([[H(1), 0]]) : null),
        component: async (a, n) => (n === "PouchContent" ? { PouchActor: `Work/Actor/${a}.engine__actor__ActorParam.gyml`, DefaultAutoGet: a === "Obj_Token_Gold" } : null),
        moved: new Set(), file: (x) => pb.file(x), item: (x) => pb.item(x),
      });
      assert.deepEqual(r.lost, []);
      pb.dp = r.dr;
      const p = pb.build();
      game.setSetting("seed", 5);
      await game.start();
      const parts = toParts(p);
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      const lines = game.logs.filter((l) => l.text.startsWith("content:")).map((l) => l.text);
      for (const l of lines) log.info(`[measure] ${l}`);
      const said = lines.find((l) => l.startsWith("content: drops "));
      if (!said) { log.info(`[gap] this fake game did not run the content module again: ${lines.join("; ")}`); return; }
      assert.deepEqual(JSON.parse(said.slice("content: drops ".length)), { pickups: 3, files: 2, looks: 2, named: 3, pots: 0 });   // (pots: Pot shuffle's pick-ups, none here)
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      // (each look an item(), its rows the pouch's among them: an actor() copy was not taken in w2b6b)
      const lookKinds = (game.content?.results ?? []).filter((x) => /^Look\d+$/.test(x.id)).map((x) => x.kind);
      log.info(`[measure] looks declared as: ${lookKinds.join(", ")}`);
      assert.equal(lookKinds.length, 2);
      assert.ok(lookKinds.every((k) => k === "item"), `looks declared as ${lookKinds.join(", ")}`);
      // (and taken as the game's piece is, with a button: nothing of the look's makes it got on touch, DefaultAutoGet or
      //  the token's AutoPickUpItem; the owner: "Standing piece of hearts require a button press to collect")
      const lookOut = Object.entries(game.content?.outputs ?? {}).filter(([path]) => /_Look\d+/.test(path));
      for (const [path, v] of lookOut) log.info(`[measure] look output ${path}: ${(typeof v === "string" ? v : JSON.stringify(v)).slice(0, 400)}`);
      assert.ok(lookOut.length > 0, "the looks' outputs");
      assert.ok(lookOut.every(([, v]) => !/DefaultAutoGet"?\s*[:=]\s*true|AutoPickUpItem/.test(typeof v === "string" ? v : JSON.stringify(v))), "a look got on touch");
      // (and no heart of its own: a look keeps its base's pouch, whose SpecialDeal is the heart's, HeartContainer or
      //  HeartPiece. w2b13: the container's look gave the Longshot AND raised max life 12 -> 16. Each look's pouch has
      //  SpecialDeal None, as a key item's (KeyItemDefault))
      for (const l of ["Look0", "Look1"]) {
        const pouch = lookOut.find(([path]) => path.endsWith(`_${l}/PouchContent.json`))?.[1];
        const ops = (typeof pouch === "string" ? JSON.parse(pouch) : pouch) as { ops?: { path: string; value: unknown }[] } | undefined;
        log.info(`[measure] ${l} pouch: ${JSON.stringify(ops ?? null)}`);
        assert.equal(ops?.ops?.find((o) => o.path === "SpecialDeal")?.value, SPECIAL_DEAL_NONE, `${l}: its pouch's SpecialDeal (the base's heart, not None)`);
        // (w2b14 and w2b15: SpecialDeal None and then a key item's GetType served, and the container's look still
        //  raised max life 12 -> 16. A piece's look raised nothing (w2b11, w2b12, w2b15). So every look, the
        //  container's too, is a copy of the piece, its GetType the piece's: it shows the seed item's model anyway)
        assert.equal(ops?.ops?.find((o) => o.path === "GetType")?.value, undefined, `${l}: its GetType changed`);
        const pack = lookOut.find(([path]) => path.endsWith(`_${l}.txt`))?.[1];
        assert.ok(typeof pack === "string" && /(^|\s)from\s+Obj_Heart_Piece(\s|$)/.test(pack), `${l}: not a copy of Obj_Heart_Piece: ${String(pack).replace(/\s+/g, " ").slice(0, 120)}`);
      }
      const outs = Object.values(game.content?.outputs ?? {}) as { target?: string; ops?: { op: string; path: string; value: unknown }[] }[];
      const f1 = outs.find((o) => o?.target === F1 && o.ops);
      assert.ok(f1, "the Skulltulas' key patch of the child's file");
      const names = Object.values(game.content?.names ?? {});
      log.info(`[measure] names: ${names.join(", ")}; problems: ${(game.content?.problems ?? []).join("; ")}`);
      assert.equal(f1!.ops!.length, 3);
      assert.ok(f1!.ops!.every((o) => typeof (o.value === null || typeof o.value !== "object" ? o.value : (o.value as Record<string, unknown>)[DROP_KEY]) === "string"));
      assert.ok(declarations(p) >= 8);
    },
  },

  "the real seed maker's drops with the Skulltulas and the lying pieces on (this PC's local data)": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no reference world on this PC (tools/make_local.ts <world.json>)"); return; }
      setFrameWait(() => game.frames(1));   // (the runner's seed jobs wait for its game's frames)
      await readTestVariants();
      for (const seed of [11, 31]) {
        const s = { ...cutSettings(), rando_skulltulas: 3, rando_heart_pieces: 1 };
        // (placement 64's tables alone: 65's beside them are more than a mod's 64 MB here, as checks.test.ts)
        const t64 = tablesAt({ world, tables, placement: 65, rules: rules65 } as unknown as LocalData, NEW_PLACEMENT);
        const out = portMakeSeed(optionsText(s), world as never, t64 as never, { seed, crlf: false, placement: NEW_PLACEMENT });
        assert.equal(out.outcome, "made");
        const f: DropsFacts = dropsOf((tables as { consts: Record<string, unknown> }).consts, world as never, out.decisions!);
        log.info(`[measure] seed ${seed}: ${f.skulls.length} Skulltula placements, ${f.kinds.length} pick-ups, ${f.looks.length} looks, ${f.swaps.length} swaps; notes ${f.notes.length}`);
        assert.ok(f.skulls.length >= out.decisions!.skullDrops.length);
        // (the declarations it would take, at most: a pick-up each, a patch a file, a look and a change each)
        const most = new Set(f.skulls.map(([, h]) => h)).size + new Set(f.skulls.map(([file]) => file)).size + new Set(f.looks.map(([, , b, i]) => `${b}|${i}`)).size + f.looks.length;
        log.info(`[measure] seed ${seed}: at most ${most} declarations for the drops`);
        assert.ok(most < 300);
      }
    },
  },
  "a start with the drops drive off is told apart after a short wait (the game test skips it, not waiting 24000 frames)": {
    fake: true, run: async (game, assert) => {
      // (the drive's first lines are its plan's, src/main.ts dropsDrive: "drops plan: ", then src/dropsdrive.ts's "drops drive: ")
      assert.equal(isDropsDriveLine("drops plan: 57 skulls, 28 looks, 22 swaps"), true);
      assert.equal(isDropsDriveLine("drops drive: end"), true);
      assert.equal(isDropsDriveLine("drops check: 57 of 57 Skulltula placements drop the plan's pick-up in the served files"), false);
      assert.equal(isDropsDriveLine("swaps: 8 checks give the seed's item in their own's place"), false);
      // (no seed in force here and the setting off: no drive line comes, and the wait ends at its frames)
      const from = game.frame;
      assert.equal(await dropsDriveSeen(game, 60), false);
      assert.ok(game.frame - from <= 61, `waited ${game.frame - from} frames`);
      assert.ok(DRIVE_WAIT <= 1200, `the wait is short: ${DRIVE_WAIT} frames`);
    },
  },
  // The real game (setting dropsDrive on, the seed in force, start 2): the served Skulltula files and pieces read back,
  // then a Skulltula killed and its drop taken, and a piece taken (src/dropsdrive.ts drives; its lines read here).
  "real game: a Gold Skulltula drops the seed's pick-up, a lying piece shows and gives the seed's item": {
    game: true, timeout: 36000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|check:|no seed:)/.test(l.text)), 1800);
      if (!game.logs.some((l) => l.text.startsWith("check:"))) game.skip("this start made the seed: the next start plays it");
      if (!(await dropsDriveSeen(game))) { game.skip(`no drops drive at this start (the setting dropsDrive): no "drops plan: " or "drops drive: " line in ${DRIVE_WAIT} frames`); return; }
      // (the drive says "waiting in <mode>" once a second while a get-item message is up: A pressed on each, at most 120)
      // (a piece not taken with Link put on it: the drive puts him 3 m back along the camera, "stick up 2 s", and the
      //  stick is held up here; then beside it, "A now", and A pressed three times: the game's piece is taken with A,
      //  its AttentionSender PickUpItem, w2b9)
      let pressed = 0, answered = 0, walked = 0, besides = 0;
      for (let f = 0; f < 24000; f += 30) {
        if (game.logs.some((l) => l.text === "drops drive: end" || l.text.startsWith("seed "))) break;
        const waits = game.logs.filter((l) => l.text.startsWith("drops drive: waiting in ")).length;
        const walks = game.logs.filter((l) => /^drops drive: (piece|container) \S+: .*stick up 2 s$/.test(l.text)).length;
        const nexts = game.logs.filter((l) => /^drops drive: (piece|container) \S+: beside it, A now$/.test(l.text)).length;
        if (waits > answered && pressed < 120) { answered = waits; pressed++; await game.press("a", 6); }
        else if (walks > walked) { walked = walks; await game.replay([{ at: 0, frames: 120, left: { x: 0, y: 1 } }]); }
        else if (nexts > besides) { besides = nexts; for (let k = 0; k < 3; k++) { await game.press("a", 6); await game.frames(30); } }
        else await game.frames(30);
      }
      log.info(`[drops] A pressed ${pressed} times for get-item messages; the stick held for ${walked} walks, A beside ${besides} pieces`);
      const lines = game.logs.filter((l) => /^(drops |swaps: |pick-ups: |looks: |content: drops|content: Item_|told the player)/.test(l.text)).map((l) => l.text);
      for (const l of lines) log.info(`[drops] ${l}`);
      const count = (re: RegExp): [number, number] | null => { const m = lines.map((l) => re.exec(l)).find(Boolean); return m ? [Number(m[1]), Number(m[2])] : null; };
      const skulls = count(/^drops check: (\d+) of (\d+) Skulltula/), looks = count(/^drops check: (\d+) of (\d+) pieces/);
      assert.ok(skulls && skulls[1] > 0 && skulls[0] === skulls[1], `the served Skulltula files: ${skulls}`);
      assert.ok(looks && looks[0] === looks[1], `the looks: ${looks}`);
      assert.ok(lines.includes("drops drive: end"), "the drive ended");
      // (the first Skulltula that dropped something: one pinned may be gone in the save, w2b5b's a6a4)
      const dropped = lines.find((l) => /^drops drive: skull [0-9a-f]+: dropped (?!nothing)/.test(l)) ?? lines.find((l) => /^drops drive: skull [0-9a-f]+: dropped /.test(l)) ?? "";
      const want = /the plan's pick-up (\S+)\)/.exec(dropped)?.[1] ?? "?";
      assert.ok(dropped.includes(`_${want} `) || dropped.includes(`dropped ${want} `) || lines.some((l) => /taken as it fell/.test(l)), `the Skulltula's drop: ${dropped}`);
      // (a skull's pick-up taken: the item itself granted, said by the drive's take line: the mod's pick-up alone
      //  granted is not enough, its swap, pickswap.ts, must give the item)
      const items = (l: string): string[] => (/^drops drive: skull [0-9a-f]+: (?:granted|taken as it fell:) ([^;]+)/.exec(l)?.[1] ?? "").split(", ").filter((x) => x && x !== "nothing");
      assert.ok(lines.some((l) => items(l).some((x) => pickOf(x) === null)), "a Skulltula's pick-up granted its item");
    },
  },
} satisfies Tests;
