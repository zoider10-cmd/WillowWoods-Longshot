import { held } from "longshot/items";
// Dungeon keys, Boss Keys, maps and compasses Anywhere, with key rings (src/keys.ts, src/keyplay.ts; the owner's
// rando_keys 2, rando_boss_keys 1, rando_keyrings 1, out of CUT_OFF): each spot's dungeon item by Longshot's name
// (Item_Dungeon_SmallKey_ForestTemple), given so it counts for its own dungeon: a chest by a reward by place (Longshot
// #3862), a lying piece's swap, a look and a Gold Skulltula's pick-up by the mod's grant, a key ring's keys at once (a
// chest's after the game's one), a gift's and a shelf's by a fix-up once ticked (TEMPORARY until Longshot's gift by name).

import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { CUT_OFF, OWNER, cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PlanBuilder, fromParts, toParts } from "../src/plan.ts";
import { SMALL_KEY, keyNotice, dungeonOf, dungeonWords, flagOf, grantCount, isNamed, keyLabel, keyWords, namedBy, namedItem, pageIds, plainOf,
  ringsOfText, setRings, type KeysPlan } from "../src/keys.ts";
import { chestRewards, fixUp, keyCheckDone, ringRest, startKeys } from "../src/keyplay.ts";
import { giftTicks, onGranted, setFiles } from "../src/checkspage.tsx";
import { giftNotice, itemWords } from "../src/checks.ts";
import { keysOf, optionsText, pipelineSeed, type LocalData } from "../src/pipe.ts";
import { LOOK_FROM, SPECIAL_DEAL_NONE, actorPath, dropsByName, dropsOf, pickupGameName, planDrops, type WorldLike } from "../src/drops.ts";
import { pickOf } from "../src/pickswap.ts";
import { MAP_A, MAP_B, madeFlags, setUp } from "./main.test.ts";
import { findFlags, murmur3, startBools } from "../src/flags.ts";
import { SCRUBS, giftsFor } from "../src/gifts.ts";
import { isGift, readChecks } from "../src/checks.ts";
import { refWorld as world } from "./worldref.ts";
import tables from "../data/tables.json" with { type: "json" };
import { readTestVariants, rules65 } from "./rules.ts";
import { setFrameWait } from "../src/seedjobs.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";

const H = (n: number): string => n.toString(16).padStart(16, "0");
const FT_KEY = "Item_Dungeon_SmallKey_ForestTemple", FI_BOSS = "Item_Dungeon_BossKey_FireTemple";

import { pictureSource } from "../src/mapload.ts";
import type { FieldMap } from "../src/mappic.ts";

import { lookGameName } from "../src/drops.ts";
import { countedAsDeclared } from "./served.ts";

/** The game started again with a stored seed 5 whose dungeon items are a real seed's kind: the plan's (KeysPlan). */
export async function keyedSeed(game: FakeGame): Promise<void> {
  setUp(game, 5);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  // (the stand-in's plan, with the dungeon items of a real seed's kind put in: a chest's, a gift's)
  const parts0: string[] = [];
  for (let k = 0; k < PARTS; k++) parts0.push(String(game.setting(`plan${k}`) ?? ""));
  const made = fromParts(parts0);
  if (!made) throw new Error("no stand-in's plan");
  const dk: KeysPlan = { n: [["00000000000000b1", FT_KEY, "c"], ["00000000000000b2", FI_BOSS, "c"],
    ["f1f70000aaaaaaaa", "Item_Dungeon_SmallKey_FireTemple", "g", "1111222233334444"]], r: [["ForestTemple", 5], ["FireTemple", 8]] };
  const parts = toParts({ ...made, dk });
  game.fresh();
  // (as a Longshot without static meshes: with them a ring's and a Boss Key's chest is modelsplay.test.ts's)
  try { game.removeFeature("content.prop" as never); } catch { /* (this builder knows none) */ }
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
}
const dungeonFlags = (game: FakeGame, d: string): void => {
  game.setFlag(`DungeonInfo.${d}.SmallKeyNum`, 0, { kind: "int" });
  for (const b of ["IsGetBossKey", "IsGetMap", "IsGetCompass"]) game.setFlag(`DungeonInfo.${d}.${b}`, 0, { kind: "bool" });
};

export default {
  "Bug 698: keys in their original chests: a new game starts with the two doors unlocked that can take a key too early, and no other": (_game, assert) => {
    // (the game's list has one saved switch a chain lock, named by the door's own number in the map files: read there
    //  2026-12-24, with the switch's hash)
    const FIRE = "IsChainLockDoorOpen.4189300454150217955";    // Fire Temple, the first room's side door, at (6, 100, 4)
    const WATER = "IsChainLockDoorOpen.8936252369722474095";   // Water Temple, the north door of the ground floor, at (-4.5, 100, -54)
    assert.deepEqual([murmur3(FIRE), murmur3(WATER)], [749909151, 1880282700], "the game's own names");
    const base = cutSettings(), home = { ...base, rando_keys: 0, rando_keyrings: 0 };
    const on = startBools(home), off = startBools(base);
    assert.deepEqual([on[FIRE], on[WATER]], [true, true]);
    const { [FIRE]: _fire, [WATER]: _water, ...rest } = on;
    assert.deepEqual(rest, off, "nothing else of a new game changes");
    const locks = (s: Readonly<Record<string, number | string>>): string[] => Object.keys(startBools(s)).filter((n) => n.startsWith("IsChainLock"));
    assert.equal(base.rando_keys, 2);
    for (const rando_keyrings of [0, 1]) for (const rando_boss_keys of [0, 1])
      assert.deepEqual(locks({ ...base, rando_keyrings, rando_boss_keys }), [], "keys Anywhere: every door as the game has it");
    assert.deepEqual(locks({}), [], "a seed with no word of its keys");
    // (that the game's own list has both, off, is asked of that list: tools/gate_check.mjs. A made-up one has whatever name
    //  startBools gives it; here only that one without them is refused, and one with them is not)
    assert.throws(() => findFlags(madeFlags(base).buffer as ArrayBuffer, "Bool", [FIRE, WATER]), /has no flag/);
    assert.deepEqual(findFlags(madeFlags(home).buffer as ArrayBuffer, "Bool", [FIRE, WATER]).map((f) => f.name), [FIRE, WATER]);
  },
  "nightly 1542: old pickup and loose item names work alongside late names": (_game, assert) => {
    for (const late of [false, true]) {
      const prefix = late ? "Zed" : "Obj";
      assert.equal(pickupGameName(7, late), prefix + "_M8065adcf_Pick7");
      assert.equal(lookGameName(5, late), prefix + "_M8065adcf_Look5");
      assert.equal(pickOf(pickupGameName(7, late)), 7);
    }
  },
  "overnight quick: missing child picture uses the complete adult map": async (_game, assert) => {
    const child = { texture: "child" } as FieldMap;
    const floor = { texture: "floor" } as FieldMap;
    const adult = { texture: "adult", under: [floor] } as FieldMap;
    const got = await pictureSource(child, adult, async maps => {
      if (maps.includes(child)) throw new Error("the game is served no file");
      return maps.map(m => m.texture).join("/");
    });
    assert.equal(got.id, "floor/adult");
    assert.deepEqual(got.maps, [floor, adult]);
  },
  "overnight quick: chest messages include every dungeon item": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some(l => /^(new seed:|no seed:)/.test(l.text)), 3000);
      // (as without static meshes: with them a Boss Key's own item says its dungeon in the get scene)
      try { game.removeFeature("content.prop" as never); } catch { /* (this builder knows none) */ }
      const names = [FI_BOSS, FT_KEY, "Item_Dungeon_Map_FireTemple", "Item_Dungeon_Compass_FireTemple"];
      const notices: string[] = [];
      startKeys("9", { n: names.map((n, i) => [H(i + 1), n, "c"]), r: [] }, text => notices.push(text));
      // Stock 4.2 emits a named event followed by its plain counterpart for the same chest.
      for (const reason of ["pickedUp", "event"] as const) {
        notices.length = 0;
        for (const name of names) {
          game.takeItem(name, 1, reason);
          game.takeItem(name.slice(0, name.lastIndexOf("_")), 1, reason);
        }
        game.takeItem("Item_Dungeon_Map_WaterTemple", 1, reason);
        await game.frames(10);
        assert.deepEqual(notices, names.map(n => keyWords(n, 1)));
      }
    },
  },
  "overnight quick: rings scale up only the owning dungeon's small key": (_game, assert) => {
    const w = { files: [{ rel: "Banc/Test/Test_Static.bcett.byml.zs", actors: [{ h: H(1), g: "Enemy_Skulltula_Gold" }] }] };
    const d = { skullDrops: [[H(1), SMALL_KEY] as const], heartDrops: [], owners: [[H(1), "ForestTemple"] as const] };
    const size = (n: number) => dropsOf(tables.consts, w, d, new Map(), [["ForestTemple", n]]).kinds[0][2];
    assert.equal(size(5), 1.5 * size(1));
  },
  "beta replay: key ring remainder paid once after an unsaved reload": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some(l => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.setFlag("DungeonInfo.ForestTemple.SmallKeyNum", 0, { kind: "int" });
      for (const b of ["IsGetBossKey", "IsGetMap", "IsGetCompass"]) game.setFlag(`DungeonInfo.ForestTemple.${b}`, 0, { kind: "bool" });
      startKeys("9", { n: [["f1f70000aaaaaaaa", FT_KEY, "c"]], r: [["ForestTemple", 5]] });
      game.saveGame(1);
      const paid = () => game.grants.filter(g => g.item === FT_KEY && g.count === 4).length;
      game.takeItem(FT_KEY, 1, "event");
      await game.frames(30);
      assert.equal(paid(), 1, "four extra keys received");
      game.reload();
      await game.frames(15);
      const replayed = paid();
      assert.equal(held(FT_KEY), 4, "ring remainder restored on reload");
      game.takeItem(FT_KEY, 1, "event");
      await game.frames(30);
      assert.equal(paid(), replayed, "the same ring must not pay another four keys");
    },
  },
  "keys: pure: Longshot's names of a dungeon's items, the plain item of each, the flag it sets, the words": (_game, assert) => {
    assert.equal(namedItem("Item_Dungeon_SmallKey", "ForestTemple"), FT_KEY);
    assert.equal(namedItem("Item_Dungeon_BossKey", "FireTemple"), FI_BOSS);
    assert.equal(namedItem("Item_Dungeon_Map", "WaterTemple"), "Item_Dungeon_Map_WaterTemple");
    assert.equal(namedItem("Item_Hookshot", "ForestTemple"), "Item_Hookshot", "not a dungeon item: as it is");
    assert.equal(namedItem("Item_Dungeon_SmallKey", null), "Item_Dungeon_SmallKey", "no owner: the plain item");
    assert.equal(namedItem("Item_Dungeon_SmallKey", "Bad Name"), "Item_Dungeon_SmallKey", "a folder Longshot can't name");
    assert.ok(isNamed(FT_KEY) && !isNamed("Item_Dungeon_SmallKey") && !isNamed("Item_Hookshot") && !isNamed("Item_Dungeon_Sword_X"));
    assert.equal(plainOf(FT_KEY), SMALL_KEY);
    assert.equal(plainOf(FI_BOSS), "Item_Dungeon_BossKey");
    assert.equal(plainOf("Item_Hookshot"), "Item_Hookshot");
    assert.equal(dungeonOf(FI_BOSS), "FireTemple");
    assert.equal(dungeonOf("Item_Dungeon_SmallKey"), null);
    assert.equal(flagOf(FT_KEY), "DungeonInfo.ForestTemple.SmallKeyNum");
    assert.equal(flagOf(FI_BOSS), "DungeonInfo.FireTemple.IsGetBossKey");
    assert.equal(flagOf("Item_Dungeon_Compass_ShadowTemple"), "DungeonInfo.ShadowTemple.IsGetCompass");
    assert.equal(dungeonWords("InsideGanonCastle"), "Ganon's Castle");
    assert.equal(dungeonWords("SomeNewPlace"), "Some New Place", "a folder not in the list: its words");
    setRings([]);
    assert.equal(keyWords(FT_KEY), "You got a small key of the Forest Temple!");
    assert.equal(keyWords(FT_KEY, 5), "You got the key ring of the Forest Temple (5 keys)!");
    assert.equal(keyWords(FI_BOSS), "You got the Boss Key of the Fire Temple!");
    assert.equal(keyLabel(FI_BOSS), "Fire Temple Boss Key");
    assert.equal(keyLabel("Item_Dungeon_SmallKey_InsideGanonCastle"), "Ganon's Castle Small Key");
  },

  "keys: pure: key rings (keyrings.txt) give all their keys; a chest's one key leaves the rest owed; a gift's fix-up": (_game, assert) => {
    assert.deepEqual(ringsOfText("BottomOfTheWell|1\nFireTemple|8\r\nForestTemple|5\n\nbad line\nX|y\n"),
      [["BottomOfTheWell", 1], ["FireTemple", 8], ["ForestTemple", 5]]);
    setRings(ringsOfText("FireTemple|8\nForestTemple|5\n"));
    assert.equal(grantCount(FT_KEY), 5, "a ring: all its keys");
    assert.equal(grantCount("Item_Dungeon_SmallKey_WaterTemple"), 1, "no ring for it: one key");
    assert.equal(grantCount(FI_BOSS), 1, "a Boss Key is one");
    assert.equal(grantCount("Item_Hookshot"), 1);
    assert.equal(keyWords(FT_KEY), "You got the key ring of the Forest Temple (5 keys)!");
    // (a chest's reward by place gives one key, #3862: the ring's other four are granted after the game reports it)
    assert.equal(ringRest(FT_KEY, 1), 4);
    assert.equal(ringRest(FT_KEY, 5), 0, "a give of the whole ring owes nothing");
    assert.equal(ringRest(FI_BOSS, 1), 0);
    assert.equal(ringRest("Item_Dungeon_SmallKey", 1), 0, "the game's plain key is no ring's");
    // (a gift's fix-up: the named item granted, a ring's count; the plain key the game counted for the dungeon Link is in
    //  taken back, only in a dungeon of the seed's)
    const ds = new Set(["ForestTemple", "FireTemple"]);
    assert.deepEqual(fixUp(FT_KEY, "KakarikoVillage", ds), { grant: FT_KEY, count: 5, takeBack: null });
    assert.deepEqual(fixUp(FT_KEY, "FireTemple", ds), { grant: FT_KEY, count: 5, takeBack: "Item_Dungeon_SmallKey_FireTemple" });
    assert.deepEqual(fixUp(FI_BOSS, "FireTemple", ds), { grant: FI_BOSS, count: 1, takeBack: null }, "a Boss Key's Bool: left (said)");
    setRings([]);
  },

  "keys: the worker's part: each spot's named item, its kind, the gifts' and shelves' ids as the Checks page has them": (_game, assert) => {
    const d = {
      gives: [[H(1), "Item_Dungeon_SmallKey"], [H(2), "Item_Hookshot"], [H(3), "Item_Dungeon_BossKey"], [H(4), "Item_Dungeon_BossKey"],
        [H(5), "Item_Dungeon_SmallKey"], [H(6), "Item_Dungeon_SmallKey"], [H(9), "Item_Dungeon_SmallKey"]] as [string, string][],
      skullDrops: [[H(7), "Item_Dungeon_SmallKey"]] as [string, string][],
      heartDrops: [[H(8), "Item_Dungeon_BossKey"]] as [string, string][],
      owners: [[H(1), "ForestTemple"], [H(3), "FireTemple"], [H(4), "WaterTemple"], [H(5), "ShadowTemple"], [H(6), "SpiritTemple"],
        [H(7), "WaterTemple"], [H(8), "SpiritTemple"]] as [string, string][],
    };
    const is = { chest: (h: string) => h === H(1) || h === H(3), gift: (h: string) => h === H(4), shelf: (h: string) => h === H(5) };
    // (dungeon_items.txt: one line per owner, in the owners' hashes' order; the gift's first field its check's id)
    const items = [H(1), H(3), "aaaaaaaaaaaaaaaa", H(5), H(6), H(7), H(8)].map((id, i) => `${id}|x|y${i}`).join("\n") + "\n";
    const k = keysOf(d, { "dungeon_items.txt": items, "dungeon_shelves.txt": "1234abcd|ShadowTemple|Item_Dungeon_SmallKey\n", "keyrings.txt": "ForestTemple|5\n" }, is)!;
    assert.deepEqual(k.n, [
      [H(1), FT_KEY, "c"], [H(3), FI_BOSS, "c"], [H(4), "Item_Dungeon_BossKey_WaterTemple", "g", "aaaaaaaaaaaaaaaa"],
      [H(5), "Item_Dungeon_SmallKey_ShadowTemple", "h", "shelf-1234abcd"], [H(6), "Item_Dungeon_SmallKey_SpiritTemple", "x"],
      [H(7), "Item_Dungeon_SmallKey_WaterTemple", "s"], [H(8), "Item_Dungeon_BossKey_SpiritTemple", "p"],
    ]);
    assert.deepEqual(k.r, [["ForestTemple", 5]]);
    assert.equal(namedBy(k, "c").get(H(3)), FI_BOSS);
    assert.deepEqual(chestRewards(k), [[H(1), FT_KEY], [H(3), FI_BOSS]]);
    assert.equal(keysOf({ ...d, owners: [] }, {}, is), null, "keys in their own dungeon: none named");
    // (a dungeon_items.txt that doesn't line up with the owners: no ids guessed)
    assert.equal(pageIds([H(1), H(2)], "a|x|y\n", [], null).size, 0);
  },

  "keys: drops: a Gold Skulltula's and a lying piece's dungeon item by name; its pick-up's pouch adds the pick-up itself": {
    fake: true, run: async (_game, assert) => {
      const F1 = "Banc/TestWood/TestWood_Child_Static.bcett.byml.zs";
      const W: WorldLike = { files: [{ rel: F1, actors: [
        { h: H(1), g: "Enemy_Skulltula_Gold", t: [1, 2, 3] }, { h: H(2), g: "Enemy_Skulltula_Gold" },
        { h: H(3), g: "Obj_Heart_Piece", t: [4, 5, 6] }] }] };
      const C = { DUNGEON_ITEMS: ["Item_Dungeon_SmallKey", "Item_Dungeon_BossKey"], PIECE_PLAIN: { s: [] }, HEART_ACTORS: ["Obj_Heart_Piece"],
        CONTAINER: "Obj_Heart_Container", PROGRESSION: { s: [] }, PICKUP_SCALES: { m: [["Item_Dungeon_SmallKey", 1.5]] } };
      const f = dropsOf(C, W, { skullDrops: [[H(1), "Item_Dungeon_SmallKey"], [H(2), "Item_Dungeon_SmallKey"]], heartDrops: [[H(3), "Item_Dungeon_BossKey"]],
        owners: [[H(1), "ForestTemple"], [H(3), "FireTemple"]] });
      assert.deepEqual(f.skulls.map(([, h, i]) => [h, i]), [[H(1), FT_KEY], [H(2), "Item_Dungeon_SmallKey"]], "an owner: the named item; none: the plain");
      assert.deepEqual(f.notes, [], "no note: the named pick-up is made");
      assert.deepEqual(f.swaps.map(([h, , i]) => [h, i]), [[H(3), FI_BOSS]], "the piece's swap grants the named Boss Key");
      assert.deepEqual(f.looks.map(([, h, , i]) => [h, i]), [[H(3), FI_BOSS]], "its look shows the named item (the plain model)");
      assert.deepEqual(f.kinds.find(([i]) => i === FT_KEY), [FT_KEY, true, 1.5], "the plain item's scale");
      const pb = new PlanBuilder(5, "x", "keys test");
      const read: string[] = [];
      const r = await planDrops(f, {
        index: async () => new Map([[H(1), 3], [H(2), 4]]),
        component: async (a, n) => {
          read.push(`${a}/${n}`);
          return n === "PouchContent" ? { PouchActor: actorPath(a === "Obj_Token_Gold" ? "Item_Token_Gold" : a), DefaultAutoGet: a === "Obj_Token_Gold" } : null;
        },
        moved: new Set(), file: (x) => pb.file(x), item: (x) => pb.item(x),
      });
      assert.deepEqual(r.lost, []);
      assert.ok(!read.some((x) => x.startsWith(FT_KEY)), `a named item read as an actor: ${read.join(", ")}`);
      pb.dp = r.dr;
      const d = dropsByName(pb.build());
      const named = d.pickups.find((p) => p.item === FT_KEY)!, plain = d.pickups.find((p) => p.item === "Item_Dungeon_SmallKey")!;
      const pouch = (p: typeof named): unknown => Object.fromEntries(p.components.PouchContent)["PouchActor"];
      assert.equal(pouch(named), actorPath(pickupGameName(d.pickups.indexOf(named))), "the named key's pick-up adds itself: pickswap.ts owes the named key");
      assert.equal(pickOf(pickupGameName(7)), 7, "its game name read back by pickswap.ts");
      assert.match(pickupGameName(7), /^Zed_M[0-9a-f]{8}_Pick7$/);
      assert.equal(pouch(plain), actorPath("Item_Dungeon_SmallKey"), "the plain key's: the item's own, as before");
    },
  },

  "keys: the content module declares a named pick-up and look with the plain item's model and the dungeon's words": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "keys test");
      pb.fp = FP;
      const F1 = "Banc/TestWood/TestWood_Child_Static.bcett.byml.zs";
      const W: WorldLike = { files: [{ rel: F1, actors: [{ h: H(1), g: "Enemy_Skulltula_Gold" }, { h: H(3), g: "Obj_Heart_Piece", t: [4, 5, 6] }] }] };
      const f = dropsOf({ DUNGEON_ITEMS: ["Item_Dungeon_SmallKey", "Item_Dungeon_BossKey"], HEART_ACTORS: ["Obj_Heart_Piece"] }, W,
        { skullDrops: [[H(1), "Item_Dungeon_SmallKey"]], heartDrops: [[H(3), "Item_Dungeon_BossKey"]], owners: [[H(1), "ForestTemple"], [H(3), "FireTemple"]] });
      const r = await planDrops(f, {
        index: async () => new Map([[H(1), 0]]),
        component: async (a, n) => (n === "PouchContent" ? { PouchActor: actorPath(a), DefaultAutoGet: a === "Obj_Token_Gold" } : null),
        moved: new Set(), file: (x) => pb.file(x), item: (x) => pb.item(x),
      });
      pb.dp = r.dr;
      const p = pb.build();
      game.setSetting("seed", 5);
      await game.start();
      const parts = toParts(p);
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      const said = game.logs.map((l) => l.text).find((l) => l.startsWith("content: drops "));
      assert.ok(said, "the content module must declare the drops after restart");
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      const outs = Object.entries(game.content?.outputs ?? {});
      const text = (v: unknown): string => (typeof v === "string" ? v : JSON.stringify(v));
      const of = (id: string): string => outs.filter(([path]) => path.includes(`_${id}`)).map(([path, v]) => `${path}: ${text(v)}`).join("\n");
      log.info(`[measure] Pick0: ${of("Pick0").slice(0, 600)}`);
      log.info(`[measure] Look0: ${of("Look0").slice(0, 600)}`);
      assert.ok(!/Item_Dungeon_SmallKey_ForestTemple\.engine|model[^\n]*SmallKey_ForestTemple/.test(of("Pick0")), "the named key used as an actor's model or file");
      const all = outs.map(([, v]) => text(v)).join("\n");
      const words = outs.filter(([, v]) => /Forest Temple|Fire Temple/.test(text(v))).map(([path]) => path);
      log.info(`[measure] the dungeons' words in: ${words.join(", ")}`);
      assert.match(all, /small key of the Forest Temple/, "the pick-up's get message names the dungeon");
      assert.match(all, /Boss Key of the Fire Temple/, "the look's get message names the dungeon");
      // Named keys use the loose scene with token physics. An explicit
      // pouch actor here would bypass the scene's own grant.
      const pick = of("Pick0");
      assert.ok(pick.includes("from " + LOOK_FROM));
      assert.ok(pick.includes("game-model Item_Dungeon_SmallKey "));
      assert.ok(pick.includes("add-from PhysicsRef Obj_Token_Gold"));
      const pouch = outs.find(([path]) => path.endsWith("_Pick0/PouchContent.json"));
      assert.ok(pouch);
      const ops = JSON.parse(text(pouch![1])).ops as { path: string; value: unknown }[];
      assert.equal(ops.find(op => op.path === "SpecialDeal")?.value, SPECIAL_DEAL_NONE);
      assert.equal(ops.find(op => op.path === "DefaultAutoGet")?.value, true);
      assert.ok(!ops.some(op => op.path === "PouchActor"));
    },
  },

  "keys: a chest's reward refused at the start (the game has no flags of its dungeon yet) is there once the seed is in force": {
    fake: true, run: async (game, assert) => {
      await keyedSeed(game);
      game.setSetting("makeFault", "slow chests");
      dungeonFlags(game, "ForestTemple");
      await game.frames(1);
      assert.equal(game.rewards["00000000000000b1"], FT_KEY);
      assert.notEqual(game.rewards["00000000000000b2"], FI_BOSS, "refused: no flags of the Fire Temple");
      game.enterMap(MAP_B);
      dungeonFlags(game, "FireTemple");
      // (asked for all along, not only at the check's end: a map loaded meanwhile has it)
      await game.frames(35);
      assert.ok(!game.logs.some((l) => l.text.includes("played anyway (trust")), "the start's check still runs");
      assert.equal(game.rewards["00000000000000b2"], FI_BOSS, "taken while the check runs");
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      await game.frames(1);
      assert.equal(game.rewards["00000000000000b2"], FI_BOSS, "asked for again");
      assert.equal(game.logs.filter((l) => l.text === "keys: 1 of 1 chests' rewards refused at the start are there now").length, 1);
    },
  },

  "keys: a chest another mod holds the reward of is not asked for again and again: once more when the seed is in force": {
    fake: true, run: async (game, assert) => {
      // (the chest with the key alone: the stand-in's other one holds an upgrade as well, whose own rule is asked for again too)
      await keyedSeed(game);
      game.setSetting("makeFault", "slow chests");
      for (const d of ["ForestTemple", "FireTemple"]) dungeonFlags(game, d);
      game.claimHeldBy("items.rewards", "other/mod");
      await game.frames(65);
      assert.equal(game.rewards["00000000000000b1"], undefined, "the other mod's");
      // (the place free again: whoever still asks for it every half second would have it now)
      game.claimHeldBy("items.rewards", null);
      await game.frames(65);
      assert.ok(!game.logs.some((l) => l.text.includes("played anyway (trust")), "the start's check still runs");
      assert.notEqual(game.rewards["00000000000000b1"], FT_KEY, "asked for on and on: a warning of Longshot's each time");
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      await game.frames(1);
      assert.equal(game.rewards["00000000000000b1"], FT_KEY, "asked for once more");
    },
  },

  "keys: with the seed in force: each chest's reward names its dungeon, a chest's key ring gets its other keys, a gift's key counted after its tick": {
    fake: true, run: async (game, assert) => {
      await keyedSeed(game);
      // (the game's DungeonInfo flags: Longshot refuses a dungeon's name it has no flags of, #3862)
      for (const d of ["ForestTemple", "FireTemple"]) {
        game.setFlag(`DungeonInfo.${d}.SmallKeyNum`, 0, { kind: "int" });
        for (const b of ["IsGetBossKey", "IsGetMap", "IsGetCompass"]) game.setFlag(`DungeonInfo.${d}.${b}`, 0, { kind: "bool" });
      }
      await game.frames(1);
      // (a chest's reward applies as its map loads: there before the save's first map is, long before the start's check
      //  has ended, else the chests of the map the save was made in give the game's plain key)
      assert.ok(!game.logs.some((l) => l.text.includes("played anyway (trust")), "the start's check still runs");
      assert.equal(game.rewards["00000000000000b1"], FT_KEY, "the chest's reward is there before a map is loaded");
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      const keys = game.logs.map((l) => l.text).filter((t) => t.startsWith("keys: "));
      for (const t of keys) log.info(`[measure] ${t}`);
      assert.ok(keys.some((t) => /^keys: seed 5: 3 dungeon items by name \(c 2, g 1\), 2 chests' rewards, rings ForestTemple 5, FireTemple 8$/.test(t)), keys.join(" | "));
      assert.equal(game.rewards["00000000000000b1"], FT_KEY, "the chest's reward by place: the Forest Temple's key");
      assert.equal(game.rewards["00000000000000b2"], FI_BOSS);
      // (the chest gives the game's key and Longshot reports the named one given, #3862: the ring's other four granted)
      game.takeItem(FT_KEY, 1, "event");
      await game.waitFor(() => game.grants.some((g) => g.item === FT_KEY), 120);
      assert.deepEqual(game.grants.filter((g) => g.item === FT_KEY).map((g) => g.count), [4], "the ring's other keys");
      // (a Boss Key: nothing more)
      game.takeItem(FI_BOSS, 1, "event");
      await game.frames(10);
      assert.equal(game.grants.filter((g) => g.item === FI_BOSS).length, 0);
      log.info(`[measure] grants: ${JSON.stringify(game.grants.map((g) => [g.item, g.count]))}`);
    },
  },

  "keys: a gift's or a shelf's dungeon item, once its check is ticked: the named item given, a ring whole (TEMPORARY)": {
    fake: true, run: async (game, assert) => {
      // (this test's own copy of keyplay.ts, started here: the mod's copy is the entry's, its stand-in seed holding none)
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      const before = game.grants.length;
      for (const d of ["FireTemple", "WaterTemple"]) {
        game.setFlag(`DungeonInfo.${d}.SmallKeyNum`, 0, { kind: "int" });
        for (const b of ["IsGetBossKey", "IsGetMap", "IsGetCompass"]) game.setFlag(`DungeonInfo.${d}.${b}`, 0, { kind: "bool" });
      }
      startKeys("9", { n: [["f1f70000aaaaaaaa", "Item_Dungeon_SmallKey_FireTemple", "g", "1111222233334444"],
        ["0000000000000099", "Item_Dungeon_BossKey_WaterTemple", "h", "shelf-12345678"]], r: [["FireTemple", 8]] });
      keyCheckDone("1111222233334444");
      keyCheckDone("shelf-12345678");
      keyCheckDone("ffffffffffffffff");   // (a check holding none: nothing)
      await game.waitFor(() => game.grants.length >= before + 2, 120);
      await game.frames(5);
      assert.deepEqual(game.grants.slice(before).map((g) => [g.item, g.count, g.key]), [["Item_Dungeon_SmallKey_FireTemple", 8, "keys:9:1111222233334444"],
        ["Item_Dungeon_BossKey_WaterTemple", 1, "keys:9:shelf-12345678"]]);
      keyCheckDone("1111222233334444");   // (ticked again, as after a reload: given once, by its key)
      await game.frames(5);
      assert.equal(game.grants.filter((g) => g.item === "Item_Dungeon_SmallKey_FireTemple").length, 1);
    },
  },

  // (bug 912; the other askers of a gift, and how Longshot ties one to its slot: waitingtakes.test.ts "left gift")
  "keys: a gift's key ring still on its way when the save slot changes after a load: all its keys come in the slot played on, once": {
    fake: true, run: async (game, assert) => {
      await keyedSeed(game);   // (a seed in force, so that the mod holds no play; the gift is this test's own copy's)
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      const KEY = "Item_Dungeon_SmallKey_FireTemple", id = "1111222233334444";
      dungeonFlags(game, "FireTemple");
      startKeys("9", { n: [["f1f70000aaaaaaaa", KEY, "g", id]], r: [["FireTemple", 8]] });
      game.saveGame(1); await game.frames(5);
      const rows = (): string[] => game.grants.filter((g) => g.key === `keys:9:${id}`).map((g) => `${g.count} ${g.state} in ${g.slot}`).sort();
      game.setState({ mode: "movie" });   // (the gift's talk: Longshot gives in play alone)
      keyCheckDone(id); await game.frames(30);
      game.saveGame(1); await game.frames(5);
      game.loadSlot(1); game.setState({ mode: "movie" }); await game.frames(120);
      assert.deepEqual(rows(), ["8 queued in 1"]);
      game.saveGame(2); await game.frames(5);
      game.setState({ mode: "play" }); await game.frames(400);
      assert.equal(held(KEY), 8, rows().join(", "));
      game.saveGame(3); await game.frames(200);
      assert.equal(held(KEY), 8, rows().join(", "));
    },
  },
  "keys: the notices name the dungeon's item: \"Got: Fire Temple key ring (8 keys)\", never \"Dungeon SmallKey\"": (_game, assert) => {
    setRings([["FireTemple", 8]]);
    assert.equal(keyNotice("Item_Dungeon_SmallKey_FireTemple"), "Got: Fire Temple key ring (8 keys)");
    assert.equal(keyNotice("Item_Dungeon_SmallKey_FireTemple", 1), "Got: Fire Temple small key");
    assert.equal(keyNotice("Item_Dungeon_SmallKey_WaterTemple"), "Got: Water Temple small key");
    assert.equal(keyNotice("Item_Dungeon_BossKey_FireTemple"), "Got: Fire Temple Boss Key");
    assert.equal(keyNotice("Item_Dungeon_Map_InsideGanonCastle"), "Got: Ganon's Castle Map");
    assert.equal(keyNotice("Item_Dungeon_Compass_ShadowTemple"), "Got: Shadow Temple Compass");
    // (the Checks page's words of any item: a dungeon's by name, the plain one as the game names it)
    assert.equal(itemWords("Item_Dungeon_SmallKey"), "Small Key");
    assert.equal(itemWords("Item_Dungeon_BossKey"), "Boss Key");
    assert.equal(itemWords("Item_Dungeon_BossKey_FireTemple"), "Fire Temple Boss Key");
    assert.equal(giftNotice("Item_Dungeon_SmallKey", 0, 99), "Got: Small Key");
    setRings([]);
  },

  "keys: a gift's dungeon item ticked on the Checks page: one notice, the named item's, and its grant queued at the tick (given once out of the event)": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.setFlag("DungeonInfo.FireTemple.SmallKeyNum", 0, { kind: "int" });
      for (const b of ["IsGetBossKey", "IsGetMap", "IsGetCompass"]) game.setFlag(`DungeonInfo.FireTemple.${b}`, 0, { kind: "bool" });
      // (this test's own copies of the page and keyplay.ts: the Skulltula house's 20 tokens holding the Fire Temple's ring,
      //  as seed 59 had it in w2keys2b; the game reported its give as "Item_Dungeon_SmallKey x1 reason event")
      const id = "14d5a5e50bd51ac5";
      startKeys("59", { n: [["f1f70000b23ed791", "Item_Dungeon_SmallKey_FireTemple", "g", id]], r: [["FireTemple", 8]] });
      const notices: string[] = [];
      const tick = (check: string) => keyCheckDone(check, text => notices.push(text));
      giftTicks.push(tick);
      setFiles({ "checks.txt": `Kakariko Village|The Skulltula house: 20 tokens|KakarikoVillage|CA|-26.5 109.9 74.5|-|${id}|Item_Dungeon_SmallKey\n`,
        "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": `${id}|FireTemple|Item_Dungeon_SmallKey\n`, "shelf_flags.txt": "", "pot_looks.txt": "" });
      game.enterMap("KakarikoVillage_Child");
      game.setPlayer({ position: { x: -26.5, y: 109.9, z: 74.5 }, rupees: 0, maxRupees: 99 });
      await game.frames(2);
      // (in the gift's talk: the grant waits in the queue, made at the tick)
      game.setState({ mode: "movie" });   // (the fake game's event: a cutscene, where no grant is given)
      const before = game.grants.length;
      const text = onGranted({ item: "Item_Dungeon_SmallKey", count: 1, mod: null, reason: "event" });
      assert.equal(text, null, "no success notice while the ring is still queued");
      await game.frames(10);
      const made = game.grants.slice(before);
      log.info(`[measure] in the event: ${JSON.stringify(made.map((g) => [g.item, g.count, g.state]))}`);
      assert.deepEqual(made.map((g) => [g.item, g.count, g.key]), [["Item_Dungeon_SmallKey_FireTemple", 8, `keys:59:${id}`]], "queued at the tick");
      assert.equal(made[0].state, "queued", "not given in the event");
      // (the talk over: given at the next frame of play)
      game.setState({ mode: "play" });
      await game.waitFor(() => game.grants.slice(before).some((g) => g.state !== "queued"), 30);
      assert.notEqual(game.grants.slice(before)[0].state, "queued");
      await game.frames(3);
      assert.deepEqual(notices, ["Got: Fire Temple key ring (8 keys)"]);
      tick(id);
      await game.frames(5);
      assert.equal(notices.length, 1, "no second notice on replay");
      assert.equal(game.grants.slice(before).length, 1);
    },
  },

  "keys: the owner's settings make seeds with dungeon items Anywhere and key rings (no longer cut off)": (_game, assert) => {
    assert.equal(CUT_OFF.rando_keys, undefined);
    assert.equal(CUT_OFF.rando_boss_keys, undefined);
    assert.equal(CUT_OFF.rando_keyrings, undefined);
    const s = cutSettings();
    assert.equal(s.rando_keys, OWNER.rando_keys);
    assert.equal(s.rando_keys, 2, "Anywhere");
    assert.equal(s.rando_boss_keys, 1, "Anywhere");
    assert.equal(s.rando_keyrings, 1, "key rings");
    assert.match(optionsText(s), /rando_keyrings=1\nrando_keys=2\n/);
  },

  "keys: the real seed maker (this PC's local data): every dungeon item named, each spot's kind, the gifts' ids the Checks page's": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no reference world on this PC (tools/make_local.ts <world.json>)"); return; }
      setFrameWait(() => game.frames(1));
      await readTestVariants();
      const s = cutSettings();
      const gifts = giftsFor(s).map((g) => ({ key: g.key, item: g.item }));
      const kinds: Record<string, number> = {};
      for (const seed of [11, 31]) {
        const r = pipelineSeed({ seed, settings: s, placement: NEW_PLACEMENT, chests: [], gifts }, { world, tables, placement: 65, rules: rules65 } as unknown as LocalData);
        assert.ok(!("slow" in r), "made");
        const res = r as Exclude<typeof r, { slow: unknown }>;
        const k = res.keys!;
        assert.ok(k && k.n.length > 0, "dungeon items by name");
        for (const [, , kind] of k.n) kinds[kind] = (kinds[kind] ?? 0) + 1;
        assert.ok(k.n.every(([, n]) => isNamed(n)), "every one named");
        assert.ok(k.r.length > 0 && k.r.every(([, n]) => n >= 1), "the key rings");
        assert.equal(k.n.filter(([, , x]) => x === "x").length, 0, "none on a spot the mod gives nothing at");
        // (each chest's plan item the plain one: Drop__DropActor and the read-back)
        const chests = new Map((res.chests ?? []).map(([, id, item]) => [id, item] as const));
        for (const [h, n, kind] of k.n) if (kind === "c") assert.equal(chests.get(h), plainOf(n), `chest ${h}`);
        // (each Skulltula's drop and piece's swap the named item, from the same owners)
        const skulls = new Set((res.drops?.skulls ?? []).map(([, h, i]) => `${h}|${i}`));
        for (const [h, n, kind] of k.n) if (kind === "s") assert.ok(skulls.has(`${h}|${n}`), `skull ${h} drops ${n}`);
        const swaps = new Set((res.drops?.swaps ?? []).map(([h, , i]) => `${h}|${i}`));
        for (const [h, n, kind] of k.n) if (kind === "p") assert.ok(swaps.has(`${h}|${n}`), `piece ${h} gives ${n}`);
        // (a gift's id is its check's on the Checks page: its tick starts the fix-up)
        const page = new Set(readChecks(res.page as never).map((c) => c.id));
        for (const [h, , kind, id] of k.n) if (kind === "g") assert.ok(id && page.has(id), `gift ${h}: its check ${id} on the page`);
      }
      log.info(`[measure] keys over seeds 11, 31: ${JSON.stringify(kinds)}`);
    },
  },
  // (bug 961: keyplay.ts asks for the game's plain key back once, at the tick, in the scene, where Longshot takes nothing. That
  //  leaves a key too many only in a dungeon with small keys of its own: no gift, Business Scrub or shelf stands in one. The
  //  medallions' scenes do, and trade places with the stones alone, so none of them holds a key)
  "keys: no gift, Business Scrub or shelf that can hold a dungeon item stands in a dungeon with small keys of its own (961)": {
    fake: true, run: async (game, assert) => {
      assert.deepEqual(SCRUBS.map((g) => g.area), ["DeathMountainCrater", "HyruleField", "LostWood", "LostWood"]);
      if (!world) { log.info("[skip] no reference world on this PC (tools/make_local.ts <world.json>)"); return; }
      setFrameWait(() => game.frames(1));
      await readTestVariants();
      const s = { ...cutSettings(), rando_scrubs: 1, rando_quests: 1, rando_magic: 1, rando_letter: 1, rando_light_arrows: 1 };
      const r = pipelineSeed({ seed: 11, settings: s, placement: NEW_PLACEMENT, chests: [], gifts: giftsFor(s).map((g) => ({ key: g.key, item: g.item })) },
        { world, tables, placement: 65, rules: rules65 } as unknown as LocalData);
      assert.ok(!("slow" in r), "made");
      const res = r as Exclude<typeof r, { slow: unknown }>;
      const keyed = new Set(res.keys!.r.map(([d]) => d));
      assert.ok(["ForestTemple", "InsideGanonCastle", "BottomOfTheWell"].every((d) => keyed.has(d)), [...keyed].join(", "));
      const spots = readChecks(res.page as never).filter((c) => c.shelf || isGift(c));
      log.info(`[measure] ${spots.length} gifts and shelves; dungeons with keys: ${[...keyed].join(", ")}`);
      assert.ok(spots.some((c) => c.shelf) && spots.length > 40, `${spots.length}`);
      assert.deepEqual(spots.filter((c) => keyed.has(c.folder)).map((c) => `${c.folder}: ${c.name}`), []);
    },
  },
} satisfies Tests;
