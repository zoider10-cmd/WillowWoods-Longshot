// The Checks page and the spoiler (plan step 7): the check list read from the seed's files as the willow-woods mod's
// seed builder reads Python's (checks.ts readChecks; seed_to_mod.py read_seed, checked seed by seed against Python by
// tools/diff_checks.py), the logic's marks, and the page in the fake game: kept with the profile when the real maker
// makes the seed, shown after the restart, a chest done by its flag, a gift by its item given near it, the spoiler behind
// its button; a seed whose page was not kept made again in a worker.

import { MOD_ID } from "../src/fixed.ts";
import { modWord } from "../src/race.ts";
import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { byArea, checkLabel, chestFlag, chestGives, giftFor, giftNotice, isGift, itemWords, listWords, pageFiles, progressiveSeed, progressiveSpoiler, readChecks, spoilerBlocks, spoilerParts, PAGE_FILES, SPOILER_LINES } from "../src/checks.ts";
import { placeOf } from "../src/goto.ts";
import { mapPlace } from "../src/trackview.ts";
import { FAMILIES } from "../src/families.ts";
import { inLogic, songsOf, type Have } from "../src/rules.ts";
import { areaMarks, bottleBySave, isDone as checkDone, preparePage, tracked, keptFits, mayBeGift, onGranted, remake, remakeCalls, setFiles, logicCount, shown, tokenThresholds, PAGE_KEY } from "../src/checkspage.tsx";
import { cutSettings, GIFTS_OUT } from "../src/fixed.ts";
import { giftsFor } from "../src/gifts.ts";
import { optionsText, tablesAt, type LocalData } from "../src/pipe.ts";
import { NEW_PLACEMENT, workerFile } from "../src/maker.ts";
import { FREE_FRAMES, ask, seedJob, seedJobs, setFrameWait } from "../src/seedjobs.ts";
import { makeSeed as portMakeSeed } from "../src/port/pipeline/src/seed.ts";
import { addRefGame, keepRefWorld, refLessonFlags, refWorld as world } from "./worldref.ts";
import { sendWorld } from "../src/worldstore.ts";
import tables from "../data/tables.json" with { type: "json" };
import { readTestVariants, rules65 } from "./rules.ts";
import { NEEDS_3835, readVariantText } from "../src/rulefiles.ts";
import { errorText } from "../src/maker.ts";

// Bug 903: Kokiri Forest's lines as the seed maker writes them, but for their items. The grotto chest's first place is its
// hole's and its last its own, with no hole named; every other check's first place is its own.
const FOREST = { storms: "cda7447b91ab4dba", saria: "07db33e50254c859", skull: "845ba51dc18c855e", plain: "0000000000009031" };
const FOREST_FILES = { "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "shelf_flags.txt": "", "pot_looks.txt": "",
  "start_items.txt": "", "rando_stamp.txt": "seed 7\n", "spoiler.txt": "seed 7\n", "checks.txt": [
    `Kokiri Forest|Chest (green rupee)|KokiriForest|CA|-49.5 103.6 -59.5|-|${FOREST.storms}|TBox_Rupee_Red|-69.5 103.6 -63.1`,
    `Kokiri Forest|Saria's gift, on the bridge|KokiriForest|C|-115.0 114.5 -38.2|-|${FOREST.saria}|TBox_Rupee_Red`,
    `Zora's Fountain|Gold Skulltula, night #2|ZoraFountain|A|80.0 133.4 12.9|-|${FOREST.skull}|Item_Bottle|82.7 126.5 9.5`,
    `Kokiri Forest|Chest (red rupee)|KokiriForest|CA|10.0 100.0 20.0|-|${FOREST.plain}|Item_Bottle|30.0 100.0 20.0`, ""].join("\n") };

/** Current rule tables with the variants loaded by readTestVariants. */
export const tablesOf = (placement: number): never =>
  tablesAt({ world, tables, placement: 65, rules: rules65 } as unknown as LocalData, placement) as never;
import { limits } from "longshot/worker";
import { ALWAYS_EXP, ALWAYS_FLAG, MASK_EXPS, MASK_TRADE, flagHash, murmur3, startBools, startInts } from "../src/flags.ts";
import { flagList } from "./byml.ts";
import { addLessonFlows, raceFlow, referencePool } from "./main.test.ts";
import type { ShopPlan } from "../src/shops.ts";
import { shopsInForce, soldHooks, watchShelves, type ShelfCheck } from "../src/shopsales.ts";

const MOD = "wollie/willow-woods";
const H = (n: number): string => n.toString(16).padStart(16, "0");

// a made-up seed's files, in the shapes makeSeed writes them (no game names but the kinds' words the reader keys on)
const FILES = {
  "checks.txt": [
    "# The checks of this seed, one by one, for the Tracker tab: <area>|<kind>|...",
    `Test Forest|Chest (blue rupee), room 1|TestForest|C|1.0 2.0 3.0|KS|${H(0xa1)}|Item_Hookshot|1.0 2.0 4.3`,
    `Test Forest|Big chest (Fairy Bow)|TestForest|CA|-0.0 2.5 -3.0|-|${H(0xa2)}|Item_Dungeon_SmallKey`,
    `Test Forest|Piece of Heart, on a ledge|TestForest|A|5.0 5.0 5.0|HS,K0|${H(0xa3)}|Item_Ocarina_Fairy`,
    `Test Forest|Gold Skulltula, in a tree|TestForest|C|7.0 1.0 2.0|T20|${H(0xa4)}|Item_TriforcePiece||9.0 1.0 2.0`,
    `Test Town|The cucco lady|TestTown|C|10.0 0.0 10.0|-|${H(0xb1)}|Item_Scale_Silver`,
    `Test Town|The rolling Goron|TestTown|C|20.0 0.0 20.0|BB|${H(0xb2)}|Item_Bottle`,
    `Test Town|The shop: shelf 1, 40 rupees|TestTown|CA|0.0 0.0 0.0|AW|-|Item_Bottle`,
    `Test Town|Pot|TestTown|C|3.0 3.0 3.0|-|${H(0xb4)}|Item_FairyBless_MPDouble`,
    `Test Town|The Master Sword's pedestal|TestTown|A|1.0 1.0 1.0|-|${H(0xb5)}|Item_Sword_Master`,
    `Test Town|Not a check|TestTown|C|1.0 1.0 1.0|-|not-a-hash|Item_X`,
    "",
  ].join("\n"),
  "check_after.txt": `${H(0xa1)}|ForestTemple,WaterTemple\n${H(0xb1)}|\n`,
  "check_ways.txt": `${H(0xa4)}|  Up the tree.  \n# a comment\n`,
  "dungeon_items.txt": `${H(0xa2)}|InsideTheDekuTree|Item_Dungeon_SmallKey\n${H(0xa3)}|InsideTheDekuTree|Item_Dungeon_Map\n`,
  "dungeon_shelves.txt": null,
  "shelf_flags.txt": "The shop: shelf 1, 40 rupees|0123abcd|Shop_Shelf_1_ForSale\n",
  "pot_looks.txt": `Obj_Pot_Own_1|${H(0xb4)}|Obj_Pot_A\n`,
  "start_items.txt": "# starting items\nWeapon_Sword_Master\n",
  "rando_stamp.txt": "seed 7, chests 3, progressive 1\r\nsecond line\r\n",
  "spoiler.txt": "seed 7\r\n(area: ...)\r\n\r\nthe gating items:\r\n  1. Item_Hookshot (TestForest)\r\n\r\n\r\nTestForest\r\n  Obj_TBox (1.0, 2.0, 3.0)\r\n",
};

/** A made-up flag list with the flags, formulas and enum the cut starts a new game with (main.test.ts's madeFlags). */
function madeFlags(): Uint8Array {
  const S = cutSettings();
  const bools = Object.keys(startBools(S)).map((n) => ({ hash: flagHash(n), value: 0 }));
  const ints = Object.keys(startInts(S)).map((n) => ({ hash: flagHash(n), value: 0 }));
  const exps = [{ hash: murmur3(ALWAYS_EXP), steps: [[12, 99], [2, murmur3("Ready")]] },
    ...MASK_EXPS.map((m, k) => ({ hash: murmur3(m), steps: [[10, k], [0, 1], [5], [3], [0, 100 + k]] }))];
  const enums = [{ hash: MASK_TRADE, value: murmur3("NotReady"), values: [murmur3("NotReady"), murmur3("Ready"), murmur3("Complete")] }];
  return flagList([{ hash: murmur3(ALWAYS_FLAG), value: 0 }, ...bools, ...refLessonFlags()], ints, exps, enums);
}

/** The real maker's seed made in the fake game (start 1): the page's files as kept with the profile. */
export async function madeSeed(game: FakeGame, seed: number): Promise<{ seed: number; files: Record<string, string | null> }> {
  game.romfs.add("GameData/GameDataList.Product.110.byml.zs", madeFlags());
  game.romfs.add("Event/EventFlow/MiniGame_DampeRace.bfevfl.zs", raceFlow()); addLessonFlows(game);   // (Dampe's race reads its flow, race.ts)
  addRefGame(game);   // (the real maker's world: read by the entry from the game's files, here the reference world's)
  game.setSetting("seed", seed);
  referencePool(game);
  game.setSetting("noShops", true);   // (no shops' files here: tests/shops.test.ts)
  game.setSetting("noDoors", true);   // (no doors' maps here: tests/doors.test.ts)
  game.setSetting("trust", true);
  await game.start();
  game.enterMap("KokiriForest_Child");
  await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 6000);
  if (texts(game, "no seed:").length) throw new Error(texts(game, "no seed:")[0]);
  return game.storedData("profile")?.[PAGE_KEY] as unknown as { seed: number; files: Record<string, string | null> };
}

const texts = (game: FakeGame, start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);

// Use fixed doors in the No Logic Spirit fixture to isolate the pedestal from mixed entrances.
function routeTests(free: boolean): Tests {
  const prefix = free ? "Review15 No Logic " : "";
  return {
    [prefix + "Adult Spirit chests require the pedestal even with Requiem and the Master Sword"]: {
      fake: true, timeout: 90000, run: async (game, assert) => {
        if (!world) { log.info("[skip] no local data on this PC"); return; }
        setFrameWait(() => game.frames(1));
        await readTestVariants();
        keepRefWorld();
        const settings = { ...cutSettings(69, free), ...(free ? { rando_entrances: 0, rando_boss_shuffle: 0 } : {}), rando_open_forest: 0, rando_open_door: 2 };
        const gifts = giftsFor(settings).map(({ key, item }) => ({ key, item }));
        for (const [seed, id] of [[85034, "d8f55e36a867fa76"], [85047, "3b5e6ea69d7d2458"]] as const) {
          const files = await remake({ seed, settings, gifts, placement: NEW_PLACEMENT });
          const rule = files["checks.txt"]!.split("\n").map(line => line.split("|")).find(r => r[6] === id)?.[5];
          assert.ok(rule && rule !== "?", "missing Spirit rule");
          const can = (...missing: string[]) => inLogic(rule, [], {
            count: i => Number(!missing.includes(i)), keys: () => ({ got: 9, all: 9 }),
          }, new Set()).state === "in";
          assert.ok(!can("Item_Melody_TimeSong"), "Requiem cannot open the Door of Time");
          const noTree = ["Weapon_Sword_Kokiri", "Item_Sword_Kokiri"];
          assert.ok(!can(...noTree, "Item_Scale_Silver", "Item_Scale_Gold", "Item_BombBag_Small",
            "Item_BombBag_Medium", "Item_BombBag_Large"), "strength alone cannot reach the Market");
          assert.ok(can(...noTree), "allow a route to the Market without the Tree");
        }
      },
    },

    [prefix + "Watchtower token needs a way out of a closed forest as well as a collection method"]: {
      fake: true, timeout: 90000, run: async (game, assert) => {
        if (!world) { log.info("[skip] no local data on this PC"); return; }
        setFrameWait(() => game.frames(1));
        await readTestVariants();
        keepRefWorld();
        for (const open of [0, 1]) {
          const settings = { ...cutSettings(69, free), rando_open_forest: open };
          const gifts = giftsFor(settings).map(({ key, item }) => ({ key, item }));
          const files = await remake({ seed: 85234, settings, gifts, placement: NEW_PLACEMENT });
          const rule = files["checks.txt"]?.split("\n").map(line => line.split("|")).find(r => r[6] === "d1cef51cf294fb86")?.[5];
          assert.ok(rule && rule !== "?", "watchtower rule missing");
          const reachable = (...items: string[]) => inLogic(rule, [], {
            count: i => Number(items.includes(i)), keys: () => ({ got: 0, all: 1 }),
          }, new Set()).state === "in";
          const boomerang = "Item_Boomerang", sword = "Weapon_Sword_Kokiri", sling = "Weapon_Range_SlingShot";
          assert.equal(reachable(boomerang), !!open, "Boomerang alone ignores the closed forest");
          assert.equal(reachable(sling), !!open, "Slingshot alone");
          assert.ok(reachable("Item_Scale_Silver", boomerang), "underwater passage with Boomerang");
          assert.ok(reachable("Item_BombBag_Small", boomerang), "bomb route with Boomerang");
          assert.ok(reachable(sword, boomerang), "Tree boss with Boomerang");
          assert.ok(reachable(sword, sling), "Tree boss with Slingshot");
          assert.ok(!reachable("Item_BombBag_Small"), "bombs alone do not collect the token");
        }
      },
    },
  };
}

export default {
  "Horseback archery labels explain the round without changing either song lookup": (_game, assert) => {
    for (const [points, prize] of [[1000, 1], [1500, 2]]) {
      const c = { folder: "GerudoFortress", name: `Horseback archery: ${points} points` };
      assert.equal(checkLabel(c), `Horseback archery — finish a round (prize ${prize})`);
      assert.deepEqual(songsOf(c.folder, c.name), ["EP"]);
      assert.equal(checkLabel({ ...c, folder: "Market" }), c.name);
    }
  },
  "Bug 723 horseback archery: with Easier archery off no round pays by itself, so its two checks keep the points in their names": (_game, assert) => {
    const row = (points: number, id: string): string => `Gerudo's Fortress|Horseback archery: ${points} points|GerudoFortress|A|1 2 3|-|${id}|Item_Bottle`;
    const page = (stamp: string | null) => readChecks({ ...FILES, "checks.txt": [row(1000, "00000000000000e1"), row(1500, "00000000000000e2")].join("\n"), "rando_stamp.txt": stamp });
    const rounds = ["Horseback archery \u2014 finish a round (prize 1)", "Horseback archery \u2014 finish a round (prize 2)"];
    assert.deepEqual(page("placement 82 seed 7 chests 3\nfixes 142 archery won fast push\n").map(checkLabel), rounds, "on");
    const off = page("placement 82 seed 7 chests 3\nfixes 142 fast push\n");
    assert.deepEqual(off.map(checkLabel), ["Horseback archery: 1000 points", "Horseback archery: 1500 points"], "off");
    for (const c of off) assert.deepEqual(songsOf(c.folder, c.name), ["EP"]);
    for (const c of off) assert.equal(placeOf(c)?.name, c.name, "Go there names it so too");
    assert.deepEqual(page(null).map(checkLabel), rounds, "a page without a stamp: as before");
  },
  "Bug 309 gift notices do not assume a chest bundle count": (_game, assert) => {
    assert.equal(itemWords("TBox_DekuNutBundle"), "Deku Nuts (3)", "chest label");
    assert.equal(giftNotice("TBox_DekuNutBundle", 0, 99), "Got: Deku Nuts", "gift label");
  },
  "Bugs 1079 and 1082: a bundle's words say what the game gives, and a Piece of Heart has one name": (_game, assert) => {
    // (the numbers are the game's own table's: mod/tools/check_bundles.py holds every one of ours to it)
    const bundles = [["TBox_ArrowBundle_Small", "Arrows (3)"], ["TBox_ArrowBundle_Medium", "Arrows (5)"], ["TBox_ArrowBundle_Large", "Arrows (10)"],
      ["TBox_DekuNutBundle", "Deku Nuts (3)"], ["Item_BombchuBundle_Small", "Bombchus (5)"], ["Item_BombchuBundle_Large", "Bombchus (20)"]] as const;
    for (const [item, words] of bundles) {
      assert.equal(itemWords(item), words, item);
      for (const progressive of [false, true]) assert.equal(listWords(item, progressive), words, item + ", in a list");
    }
    assert.equal(giftNotice("TBox_ArrowBundle_Large", 0, 99), "Got: Arrows (10)");
    assert.equal(itemWords("Obj_Heart_Piece"), "Piece of Heart");
    assert.equal(giftNotice("Obj_Heart_Piece", 0, 99), "Got: Piece of Heart");
    assert.equal(itemWords("Obj_Heart_Container"), "Heart Container");
  },
  "Gerudo Valley message chest explains the adult visit before the child pickup": {
    fake: true, run: async (_game, assert) => {
      const id = "292e3ed6acacbe44";
      const row = "Hyrule Field|Chest (Piece of Heart)|HyruleField|C|1 2 3|BB|" + id + "|Item_ZeldaLetter";
      for (const ways of ["", id + "|Open the chest as a child."]) {
        const [chest] = readChecks({ ...FILES, "checks.txt": row, "check_ways.txt": ways });
        assert.equal(chest.ages, "C");
        assert.equal(chest.rule, "BB");
        assert.equal(chest.way, "Near Gerudo Valley, read the wall message beside the chest as an adult. Return as a child to open it.");
      }
    },
  },
  "pure: the check list read as seed_to_mod.py reads it, the logic's marks, a gift's tick, the spoiler's blocks": {
    fake: true, run: async (_game, assert) => {
      const cs = readChecks(FILES);
      assert.deepEqual(cs.map((c) => c.id), [H(0xa1), H(0xa2), H(0xa3), H(0xa4), H(0xb1), H(0xb2), "shelf-0123abcd", H(0xb4), H(0xb5)]);
      const [a1, a2, a3, a4, b1, b2, shelf, pot, ped] = cs;
      assert.deepEqual(a1, { area: "Test Forest", name: "Chest (blue rupee), room 1", id: H(0xa1), folder: "TestForest", ages: "C",
        at: [1, 2, 4.3], face: [1, 2, 3], rule: "KS", upgrade: "Item_Hookshot", after: ["ForestTemple", "WaterTemple"] });
      assert.deepEqual(a2.key, { dungeon: "InsideTheDekuTree", boss: false });
      assert.deepEqual(a2.at, a2.face);   // (no place to put Link: the check's own)
      assert.deepEqual(a3.swap, { own: "piece", gives: "Item_Ocarina_Fairy", words: "Item_Ocarina_Fairy_InsideTheDekuTree" });
      assert.deepEqual(a3.dungeonItem, { dungeon: "InsideTheDekuTree", flag: "IsGetMap" });
      assert.equal(a4.piece, true);
      assert.equal(a4.way, "Up the tree.");
      assert.deepEqual(a4.at, a4.face);   // (an empty "where Link is put": the check's own)
      assert.equal(b1.gift, "Item_Scale_Silver");
      assert.equal(b1.giftOnce, undefined);   // (an upgrade: no giftOnce)
      assert.equal(b1.after, undefined);   // (no temples after its "|")
      assert.equal(b2.gift, "Item_Bottle");
      assert.equal(b2.giftOnce, undefined);   // (the shelf gives a bottle too)
      assert.deepEqual(shelf.shelf, { flag: "Shop_Shelf_1_ForSale", item: "Item_Bottle", price: 40 });
      assert.equal(isGift(shelf), false);
      assert.equal(pot.magic, true);
      assert.deepEqual([pot.pot, pot.potLook, pot.potActor], ["Item_FairyBless_MPDouble", "Obj_Pot_A", "Obj_Pot_Own_1"]);
      assert.equal(ped.pedestal, "Weapon_Sword_Master");
      assert.equal(ped.swap, undefined);
      // (not progressive: the upgrades are dropped)
      assert.equal(readChecks({ ...FILES, "rando_stamp.txt": "seed 7, chests 3\n" })[0].upgrade, undefined);
      assert.deepEqual(byArea(cs).map((a) => [a.name, a.checks.length]), [["Test Forest", 4], ["Test Town", 5]]);
      assert.equal(chestFlag(a1), `IsTreasureBoxOpen.${0xa1}`);
      assert.equal(chestFlag(a4), null);
      assert.equal(chestFlag({ name: "Chest", id: "ffffffffffffffff" }), "IsTreasureBoxOpen.18446744073709551615");
      // a mod's grant is no gift; the game's is, unless picked up or bought
      assert.equal(mayBeGift({ mod: null, reason: "given" }), true);
      assert.equal(mayBeGift({ mod: "local/other", reason: "given" }), false);
      assert.equal(mayBeGift({ mod: null, reason: "pickedUp" }), false);
      // bug 261: a bottle known from the save (Talon's milk, or Ruto's letter shown to King Zora), not the letter alone
      const save = (set: Record<string, number>) => (n: string): number | null => set[n] ?? 0;
      assert.equal(bottleBySave(save({ "IsGet.Item_Bottle_Milk": 1 })), true);
      assert.equal(bottleBySave(save({ "IsGet.Item_Bottle_Letter": 1, "HavePlayedEvent.Get_StoneOfWater_ShowLetter": 1 })), true);
      assert.equal(bottleBySave(save({ "IsGet.Item_Bottle_Letter": 1, "HavePlayedEvent.Dm_Zora_0020": 1 })), false);
      assert.equal(bottleBySave(save({ "IsGet.Item_Bottle_Letter": 1 })), false);
      // the page keeps the files the worker gives, and only those
      assert.deepEqual(Object.keys(pageFiles({ "checks.txt": "x", "tracker.txt": "y" })), [...PAGE_FILES]);
      assert.equal(keptFits({ seed: 7, st: "s", fp: "f", files: {} }, 7, "s", "f"), true);
      assert.equal(keptFits({ seed: 7, st: "s", fp: "g", files: {} }, 7, "s", "f"), false);
      assert.equal(keptFits(null, 7, "s", "f"), false);
      // the spoiler shown a part at a time, each at most SPOILER_PART_LINES lines (a lone longer block alone), and a
      // block cut at SPOILER_LINES: the page's height has a limit (longshot/ui), passed with the shops and drops on
      const many = Array.from({ length: 7 }, (_, i) => Array.from({ length: 60 }, (_, j) => `b${i} line ${j}`).join("\n"));
      assert.deepEqual(spoilerParts(many), [[0, 2], [2, 4], [4, 6], [6, 7]]);
      assert.deepEqual(spoilerParts([]), []);
      const long = spoilerBlocks(Array.from({ length: 250 }, (_, j) => `line ${j}`).join("\r\n"));
      assert.deepEqual(long.map((b) => b.split("\n").length), [SPOILER_LINES, SPOILER_LINES, 50]);
      // the spoiler cut at its blank lines (CRLF as Python writes it on Windows)
      assert.deepEqual(spoilerBlocks(FILES["spoiler.txt"]), ["seed 7\n(area: ...)", "the gating items:\n  1. Item_Hookshot (TestForest)",
        "TestForest\n  Obj_TBox (1.0, 2.0, 3.0)"]);
      // a gift's tick: the nearest of its item in Link's folder, else the only one left when giftOnce
      const g = cs.filter((c) => isGift(c) && c.gift);
      assert.deepEqual(g.map((c) => c.id), [H(0xb1), H(0xb2)]);
      assert.equal(giftFor(g, new Set(), "Item_Bottle", "TestTown_Child", { x: 21, y: 0, z: 20 })?.id, H(0xb2));
      assert.equal(giftFor(g, new Set(), "Item_Bottle", "TestTown_Child", { x: 200, y: 0, z: 20 }), null);
      assert.equal(giftFor(g, new Set(), "Item_Bottle", "Elsewhere_Child", { x: 21, y: 0, z: 20 }), null);
      assert.equal(giftFor([{ ...b2, giftOnce: true }], new Set(), "Item_Bottle", "Elsewhere_Child", null)?.id, H(0xb2));
      assert.equal(giftFor([{ ...b2, giftOnce: true }], new Set([H(0xb2)]), "Item_Bottle", "Elsewhere_Child", null), null);
      // the marks: done, in logic, after temples, out
      const has = new Set(["Weapon_Sword_Kokiri"]);
      const have: Have = { count: (i) => (has.has(i) ? 1 : 0), keys: () => ({ got: 0, all: 1 }) };
      const area = byArea(cs)[0];
      const logic = new Map(area.checks.map((c) => [c.id, inLogic(c.rule, c.after, have, new Set(["ForestTemple"]))] as const));
      const m = areaMarks(area, (id) => id === H(0xa2), (id) => logic.get(id));
      assert.equal(m.marks, "A100");
      assert.deepEqual(m.words.split("|"), ["In logic after the Water Temple", "", "Still asked for: Hookshot, the Deku Tree's small key (0 of 1)",
        "Still asked for: 20 Gold Skulltula tokens"]);
      assert.deepEqual([shown("1", 1), shown("L", 2), shown("A", 2), shown("0", 0)], [false, true, false, true]);
      assert.deepEqual(tokenThresholds(["T20", "KS/T10,HS", "T200x", undefined]), [20, 10]);
      assert.deepEqual([logicCount("Item_Token_Gold", 15, [20, 10]), logicCount("Item_Token_Gold", 5, [20, 10]), logicCount("Item_Hookshot", 3, [])], [10, 0, 1]);
    },
  },

  "the real maker's files: the page's list is checks.txt's, every chest and gift of the seed in it": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      setFrameWait(() => game.frames(1));   // (the runner's seed jobs wait for its game's frames)
      await readTestVariants();
      for (const [seed, placement] of [[11, NEW_PLACEMENT], [31, NEW_PLACEMENT]]) {
        const out = portMakeSeed(optionsText(cutSettings(placement)), world as never, tablesOf(placement), { seed, crlf: false, giftsOut: Object.keys(GIFTS_OUT), placement });
        assert.equal(out.outcome, "made");
        const files = pageFiles(out.files);
        const cs = readChecks(files);
        const rows = files["checks.txt"]!.split("\n").filter((l) => l && !l.startsWith("#"));
        assert.equal(cs.length, rows.length);
        const ids = new Set(cs.map((c) => c.id));
        // every chest makeSeed filled is on the page by its id; each gift by the item it gives
        const gives = out.decisions!.gives;
        // (AGE_NEVER's checks, where the age that has them never comes, are on no page: checks.txt leaves them out, as Python's)
        const never = new Set(((tables as { consts: { AGE_NEVER: { s: { h: string }[] } } }).consts.AGE_NEVER.s).map((x) => x.h));
        const chests = gives.filter(([h]) => !h.startsWith("f1f70000") && !never.has(h));
        const missing = chests.filter(([h]) => !ids.has(h)).map(([h]) => h);
        const giftItems = cs.filter((c) => isGift(c) && c.gift).map((c) => c.gift!).sort();
        log.info(`[measure] seed ${seed}: ${cs.length} checks in ${byArea(cs).length} areas, ${giftItems.length} gifts; ${chests.length} chest gives, ` +
          `${missing.length} not on the page; spoiler ${spoilerBlocks(files["spoiler.txt"]).length} blocks; page files ` +
          `${Object.values(files).reduce((n, t) => n + (t?.length ?? 0), 0)} bytes (a worker message: ${limits.messageBytes} bytes at most)`);
        // (one chest alone is on no page: Kokiri Forest's by the Hyrule Field exit is scenery, nobody can reach it (bug 829))
        assert.deepEqual(missing, ["3c5bb811b4cf54dd"]);
        assert.ok(giftItems.length >= 25, `${giftItems.length} gifts`);
        assert.ok(Object.values(files).reduce((n, t) => n + (t?.length ?? 0), 0) < limits.messageBytes / 2);
        assert.ok(cs.every((c) => c.rule && c.rule !== "?"), "every check has a rule");
      }
    },
  },

  "the large Bombchu bundle names the 20 received at the Skulltula House": {
    fake: true, run: async (_game, assert) => {
      assert.equal(itemWords("Item_BombchuBundle_Large"), "Bombchus (20)");
    },
  },

  // (the first is the game's own name since 12-23: it is no ammunition, it summons a Business Scrub. scrubseed.test.ts)
  "the four Skulltula fillers the owner named (12-20) read the same in the tracker and the \"Got:\" notice as on the pick-up": {
    fake: true, run: async (_game, assert) => {
      for (const [actor, name] of [["Item_ScrubBusinessSeed", "Business Scrub Seed"], ["Tbox_MagicJar_Large", "Large Magic Jar"],
        ["Obj_Armor_Goron", "Goron Tunic"], ["Obj_Armor_Zora", "Zora Tunic"]]) {
        assert.equal(itemWords(actor), name, actor);
        assert.equal(giftNotice(actor, null, null), `Got: ${name}`, actor);
      }
    },
  },

  "lists name a progressive item \"Progressive <Item>\" (owner 12-20): every tier and spelling of every family; the tier given keeps its own name": {
    fake: true, run: async (_game, assert) => {
      const want = ["Progressive Bomb Bag", "Progressive Bow", "Progressive Slingshot", "Progressive Hookshot",
        "Progressive Strength Upgrade", "Progressive Scale", "Progressive Wallet", "Progressive Deku Stick Capacity",
        "Progressive Deku Nut Capacity"];
      assert.equal(FAMILIES.length, want.length, "a name for every family");
      FAMILIES.forEach((f, i) => {
        for (const tier of f) for (const actor of tier) {
          assert.equal(listWords(actor, true), want[i], actor);
          assert.equal(listWords(actor, false), itemWords(actor), `${actor}, Progressive items off: the item itself`);
        }
      });
      // (magic: every find of the doubled magic gives the next of the meter, meter.ts, whatever the setting)
      for (const on of [true, false]) {
        assert.equal(listWords("Item_FairyBless_MPDouble", on), "Progressive Magic");
        assert.equal(listWords("Item_MagicMeter", on), "Progressive Magic");
      }
      assert.equal(listWords("Item_Boomerang", true), "Boomerang", "not a family: its own name");
      assert.equal(listWords("Item_Sword_Master", true), "Master Sword", "swords are not progressive");
      // the tier actually given: its own name, with its size
      assert.equal(giftNotice("Item_BombBag_Small", null, null), "Got: Bomb Bag (20)");
      assert.equal(giftNotice("Item_BombBag_Medium", null, null), "Got: Big Bomb Bag (30)");
      assert.equal(giftNotice("Item_BombBag_Large", null, null), "Got: Biggest Bomb Bag (40)");
      assert.equal(progressiveSeed(FILES), true);
      assert.equal(progressiveSeed({ ...FILES, "rando_stamp.txt": "seed 7, chests 3\n" }), false);
    },
  },

  "the spoiler names a progressive item \"Progressive <Item>\" where it is found, never in the vanilla item's column": {
    fake: true, run: async (_game, assert) => {
      const text = [
        "seed 7",
        "  1. Item_BombBag_Large (GerudoValley), Item_Hammer (KokiriForest), Item_Dungeon_SmallKey@ForestTemple#1 (its own chest)",
        "  2. Weapon_Range_Hookshot (BottomOfTheWell), Item_FairyBless_MPDouble (FireTemple)",
        "",
        "GoronCity",
        "  gift                   the rolling Goron          Item_BombBag_Medium        -> Obj_Heart_Piece",
        "  gift                   Darunia's gift             Item_Gauntlet_Goron        -> (the same)",
        "  shop                   the Goron shop: shelf 1, 140 rupees TBox_Rupee_Red             -> Item_Scale_Silver",
        "  Obj_TBox_A_02          (39.0, 115.7, -23.0)       TBox_Rupee_Red             -> Item_Wallet_Large   [event: Get_X]",
        "Gold Skulltulas (area, position -> what it drops)",
        "  GoronCity              (1.0, 2.0, 3.0)            -> Item_NutBag_Medium",
      ].join("\n");
      const out = progressiveSpoiler(text, true)!.split("\n");
      assert.equal(out[1], "  1. Progressive Bomb Bag (GerudoValley), Item_Hammer (KokiriForest), Item_Dungeon_SmallKey@ForestTemple#1 (its own chest)");
      assert.equal(out[2], "  2. Progressive Hookshot (BottomOfTheWell), Progressive Magic (FireTemple)");
      assert.equal(out[5], "  gift                   the rolling Goron          Item_BombBag_Medium        -> Obj_Heart_Piece", "the vanilla column kept");
      assert.equal(out[6], "  gift                   Darunia's gift             Item_Gauntlet_Goron        -> Progressive Strength Upgrade");
      assert.equal(out[7], "  shop                   the Goron shop: shelf 1, 140 rupees TBox_Rupee_Red             -> Progressive Scale");
      assert.equal(out[8], "  Obj_TBox_A_02          (39.0, 115.7, -23.0)       TBox_Rupee_Red             -> Progressive Wallet   [event: Get_X]");
      assert.equal(out[9], "Gold Skulltulas (area, position -> what it drops)");
      assert.equal(out[10], "  GoronCity              (1.0, 2.0, 3.0)            -> Progressive Deku Nut Capacity");
      // Progressive items off: the tiers as placed; magic still the next of the meter
      const off = progressiveSpoiler(text, false)!.split("\n");
      assert.equal(off[1], text.split("\n")[1]);
      assert.equal(off[2], "  2. Weapon_Range_Hookshot (BottomOfTheWell), Progressive Magic (FireTemple)");
      assert.equal(off[6], text.split("\n")[6]);
      assert.equal(progressiveSpoiler(null, true), null);
      assert.equal(progressiveSpoiler("a\r\nb -> Item_BombBag_Small\r\n", true), "a\r\nb -> Progressive Bomb Bag\r\n", "line ends kept");
    },
  },

  "a gift ticked names the seed's item in a notice: the game's grant of a red rupee at the Lost Woods target, the wallet full": {
    fake: true, run: async (game, assert) => {
      assert.equal(itemWords("TBox_Rupee_Red"), "Red Rupee");
      assert.equal(itemWords("Item_StickBag_Medium"), "Deku Stick Capacity (20)");
      assert.equal(itemWords("Item_Arrow_Light"), "Light Arrows", "the proper name (the owner: \"Arrow Light\" said for the Light Arrows)");
      assert.equal(itemWords("Item_SomethingNew"), "Something New", "an item not in the table: its words, capitals split");
      assert.equal(giftNotice("TBox_Rupee_Red", 200, 200), "Got: Red Rupee (wallet full)");
      assert.equal(giftNotice("TBox_Rupee_Red", 20, 200), "Got: Red Rupee");
      assert.equal(giftNotice("Item_Bottle", 200, 200), "Got: Bottle");
      assert.equal(giftNotice("TBox_Rupee_Red", null, null), "Got: Red Rupee");
      // the target's gift as this seed's page line names it (its id and place made up), Link beside it, 200 of 200
      const id = H(0x0b66);
      setFiles({ ...FILES, "checks.txt": `Lost Woods|The Lost Woods target|LostWood|C|50.0 0.0 50.0|-|${id}|TBox_Rupee_Red\n`,
        "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "shelf_flags.txt": "", "pot_looks.txt": "" });
      game.enterMap("LostWood_Child");
      game.setPlayer({ position: { x: 51, y: 0, z: 50 }, rupees: 200, maxRupees: 200 });
      await game.frames(2);
      log.info(`[measure] map ${game.state().map}, Link at ${JSON.stringify(game.player()?.position)}, rupees ${game.player()?.rupees} of ${game.player()?.maxRupees}`);
      // a mod's grant: no tick, no notice
      assert.equal(onGranted({ item: "TBox_Rupee_Red", count: 1, mod: "local/other", reason: "given" }), null);
      // another save's (one being loaded or left): no tick, no notice
      assert.equal(onGranted({ item: "TBox_Rupee_Red", count: 1, mod: null, reason: "given", currentSave: false }), null);
      // the game's own grant (as items.granted tells it; the fake game makes none of the game's): ticked, named
      assert.equal(onGranted({ item: "TBox_Rupee_Red", count: 1, mod: null, reason: "given" }), "Got: Red Rupee (wallet full)");
      await game.frames(2);
      // ticked once: a second red rupee there is no gift (and no notice)
      assert.equal(onGranted({ item: "TBox_Rupee_Red", count: 1, mod: null, reason: "given" }), null);
    },
  },

  "a gift given as our own copy of an item ticks its check: a held ocarina, a Triforce Piece (bug 599)": {
    fake: true, run: async (game, assert) => {
      const ids = [H(0x0d01), H(0x0d02), H(0x0d03)];
      setFiles({ ...FILES, "checks.txt": [
        `Lost Woods|The first gift|LostWood|C|50.0 0.0 50.0|-|${ids[0]}|Item_HeldOcarina_Time`,
        `Lost Woods|The second gift|LostWood|C|500.0 0.0 500.0|-|${ids[1]}|Item_HeldOcarina_Fairy`,
        `Lost Woods|The third gift|LostWood|C|1000.0 0.0 1000.0|-|${ids[2]}|Item_TriforcePiece`, ""].join("\n"),
        "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "shelf_flags.txt": "", "pot_looks.txt": "" });
      game.enterMap("LostWood_Child");
      const give = async (x: number, item: string): Promise<string | null> => {
        game.setPlayer({ position: { x: x + 1, y: 0, z: x }, rupees: 0, maxRupees: 99 });
        await game.frames(2);
        return onGranted({ item, count: 1, mod: null, reason: "event" });
      };
      const word = modWord(MOD_ID);
      assert.equal(await give(50, `Item_${word}_HeldOcarinaTime`), "Got: Ocarina of Time");
      assert.equal(await give(500, `Item_${word}_HeldOcarinaFairy`), "Got: Fairy Ocarina");
      // (bug 612: a scene can't hand over the piece, an item of ours the pouch holds none of: no grant came for it in
      //  the game. The gift's scene gives one green rupee in its place, songs.ts, and that grant ticks the gift)
      assert.equal(await give(50, "TBox_Rupee_Green"), null, "a green rupee far from the piece's gift is no gift");
      assert.equal(await give(1000, "TBox_Rupee_Green"), "Got: Triforce Piece");
      assert.equal(await give(1000, "TBox_Rupee_Green"), null, "once");
      assert.equal(await give(50, `Item_${word}_HeldOcarinaTime`), null, "once");
    },
  },

  "a Triforce Piece's green rupee ticks the piece's gift near Link, not the seed's only green rupee at a gift far away": {
    fake: true, run: async (game, assert) => {
      // (the seed's one green rupee sits at a gift far away: one of a kind, so "the only one left anywhere" took the
      //  piece's rupee for it and the piece was never counted)
      const ids = [H(0x0e01), H(0x0e02)];
      setFiles({ ...FILES, "checks.txt": [
        `Lost Woods|The far gift|LostWood|C|500.0 0.0 500.0|-|${ids[0]}|TBox_Rupee_Green`,
        `Lost Woods|The piece's gift|LostWood|C|50.0 0.0 50.0|-|${ids[1]}|Item_TriforcePiece`, ""].join("\n"),
        "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "shelf_flags.txt": "", "pot_looks.txt": "" });
      game.enterMap("LostWood_Child");
      const give = async (x: number): Promise<string | null> => {
        game.setPlayer({ position: { x: x + 1, y: 0, z: x }, rupees: 0, maxRupees: 200 });
        await game.frames(2);
        return onGranted({ item: "TBox_Rupee_Green", count: 1, mod: null, reason: "event" });
      };
      const isDone = (id: string): boolean => checkDone(tracked.all().find((c) => c.id === id)!);
      assert.equal(await give(50), "Got: Triforce Piece", "the piece's gift, beside Link");
      log.info(`[measure] far gift done ${isDone(ids[0])}, piece's gift done ${isDone(ids[1])}`);
      assert.equal(isDone(ids[1]), true, "the piece's gift is ticked");
      assert.equal(isDone(ids[0]), false, "the far green rupee's gift stays open");
      assert.equal(await give(500), "Got: Green Rupee", "the far gift's own rupee ticks it");
    },
  },

  // (bug 1153: the places as the game's map and tables.json have them: the first three losing chests hold a green rupee, the
  //  next two a blue one, the last a Piece of Heart and then a red rupee; Bowling's prizes are booked at its counter)
  ...Object.fromEntries(([["a green rupee", "TBox_Rupee_Green", "Green Rupee"], ["a Triforce Piece", "Item_TriforcePiece", "Triforce Piece"]] as const).map(([what, holds, words]) => [
    `Bug 1153 the Treasure Chest game's chests tick no gift, Bowling's or a far one, and Bowling's own prizes still do: ${what}`,
    { fake: true, run: async (game, assert) => {
      const ids = [H(0x1531), H(0x1532), H(0x1533), H(0x1534), H(0x1535)];
      setFiles({ ...FILES, "checks.txt": [
        `Market|Bombchu Bowling: the bag|Market|C|-25.1 100.0 9.5|-|${ids[0]}|${holds}`,
        `Market|Bombchu Bowling: the Piece of Heart|Market|C|-25.1 100.0 9.5|-|${ids[1]}|${holds}`,
        `Lost Woods|The seed's only blue rupee|LostWood|C|50.0 98.0 50.0|-|${ids[2]}|TBox_Rupee_Blue`,
        `Lost Woods|The seed's only Piece of Heart|LostWood|C|50.0 98.0 50.0|-|${ids[3]}|Obj_Heart_Piece`,
        `Lost Woods|The seed's only red rupee|LostWood|C|50.0 98.0 50.0|-|${ids[4]}|TBox_Rupee_Red`, ""].join("\n"),
        "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "shelf_flags.txt": "", "pot_looks.txt": "" });
      game.enterMap("Market_Child", { age: "child" });
      const give = async (x: number, z: number, item: string): Promise<string | null> => {
        game.setPlayer({ position: { x, y: 98, z }, rupees: 0, maxRupees: 99 });
        await game.frames(2);
        return onGranted({ item, count: 1, mod: null, reason: "event" });
      };
      const done = (): boolean[] => ids.map((id) => checkDone(tracked.all().find((c) => c.id === id)!));
      const said: (string | null)[] = [];
      for (const [x, item] of [[-73.9, "TBox_Rupee_Green"], [-84.9, "TBox_Rupee_Green"], [-95.9, "TBox_Rupee_Green"], [-106.9, "TBox_Rupee_Blue"],
        [-117.9, "TBox_Rupee_Blue"], [-130.6, "Obj_Heart_Piece"], [-130.6, "TBox_Rupee_Red"]] as const) said.push(await give(x, 15.7, item));
      assert.deepEqual([said, done()], [Array(7).fill(null), Array(5).fill(false)], `no notice and no tick at the chests: ${JSON.stringify([said, done()])}`);
      assert.equal(await give(-25.1, 8.5, "TBox_Rupee_Green"), `Got: ${words}`, "Bowling's first prize");
      assert.deepEqual(done(), [true, false, false, false, false]);
      assert.equal(await give(-25.1, 8.5, "TBox_Rupee_Green"), `Got: ${words}`, "Bowling's second prize");
      assert.deepEqual(done(), [true, true, false, false, false]);
      game.enterMap("LostWood_Child", { age: "child" });
      for (const item of ["TBox_Rupee_Blue", "Obj_Heart_Piece", "TBox_Rupee_Red"]) assert.ok(await give(50, 50, item), item);
      assert.deepEqual(done(), Array(5).fill(true), "the others where they are paid");
    } } satisfies Tests[string],
  ])),

  "what a chest gives, for telling its grant from a gift's: its item, its family with Progressive items, a bomb chest's neutral drop, a dungeon's item by Longshot's name": (_game, assert) => {
    assert.equal(chestGives("TBox_Rupee_Blue", "TBox_Rupee_Blue", false), true);
    assert.equal(chestGives("TBox_Rupee_Blue", "TBox_Rupee_Red", true), false);
    assert.equal(chestGives(undefined, "TBox_Rupee_Blue", true), false, "a chest the page does not know holds nothing");
    assert.equal(chestGives("Item_Longshot", "Item_Hookshot", true), true, "the family's next is given");
    assert.equal(chestGives("Item_Longshot", "Item_Hookshot", false), false);
    assert.equal(chestGives("Item_BombBundle_Small", "TBox_Rupee_Blue", false), true);
    for (const held of ["TBox_ArrowBundle_Small", "TBox_ArrowBundle_Medium", "TBox_ArrowBundle_Large", "Item_DekuSeed"]) {
      assert.equal(chestGives(held, "TBox_Rupee_Blue", false), true, `${held} with no bag for it: a blue rupee, no gift's (bug 1259)`);
      assert.equal(chestGives(held, "TBox_Rupee_Red", false), false);
    }
    for (const held of ["Item_BombchuBundle_Small", "TBox_DekuNutBundle", "Item_ScrubBusinessSeed", "Item_Quiver_Small"]) assert.equal(chestGives(held, "TBox_Rupee_Blue", true), false, held);
    assert.equal(chestGives("Item_Dungeon_SmallKey", "Item_Dungeon_SmallKey_ForestTemple", false), true);
    assert.equal(chestGives("Item_Dungeon_SmallKey", "Item_Dungeon_BossKey_ForestTemple", false), false);
  },

  "a chest's item is no gift: a chest opened beside a gift that holds the same item ticks nothing, and the gift's own grant then ticks it": {
    fake: true, run: async (game, assert) => {
      // (a chest's item is a game grant with the reason "event", as a scene's hand-over is: Longshot's
      //  docs/dev/reference/items.md, "granted 1 x Item_Dungeon_SmallKey (event)" from a Kokiri chest. The Ice Cavern's
      //  chest starts Sheik's lesson a few metres from it)
      const [chest, lesson, greens, piece, opened, red] = [1, 2, 3, 4, 5, 6].map((n) => H(0x0f00 + n));
      setFiles({ ...FILES, "checks.txt": [
        `Ice Cavern|Chest|IceCavern|A|50.0 0.0 50.0|-|${chest}|TBox_Rupee_Blue`,
        `Ice Cavern|The lesson|IceCavern|A|53.0 0.0 50.0|-|${lesson}|TBox_Rupee_Blue`,
        `Ice Cavern|Chest|IceCavern|A|300.0 0.0 300.0|-|${greens}|TBox_Rupee_Green`,
        `Ice Cavern|The piece's gift|IceCavern|A|310.0 0.0 300.0|-|${piece}|Item_TriforcePiece`,
        `Ice Cavern|Chest|IceCavern|A|600.0 0.0 600.0|-|${opened}|TBox_Rupee_Red`,
        `Ice Cavern|The red gift|IceCavern|A|602.0 0.0 600.0|-|${red}|TBox_Rupee_Red`, ""].join("\n"),
        "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "shelf_flags.txt": "", "pot_looks.txt": "" });
      game.enterMap("IceCavern_Adult");
      const give = async (x: number, item: string): Promise<string | null> => {
        game.setPlayer({ position: { x: x + 1, y: 0, z: x }, rupees: 0, maxRupees: 200 });
        await game.frames(2);
        return onGranted({ item, count: 1, mod: null, reason: "event" });
      };
      const isDone = (id: string): boolean => checkDone(tracked.all().find((c) => c.id === id)!);
      // Link opens the chest, the lesson's place three metres away: the chest's rupee
      const first = await give(50, "TBox_Rupee_Blue");
      log.info(`[measure] the chest's blue rupee: notice ${JSON.stringify(first)}, the lesson done ${isDone(lesson)}`);
      assert.equal(first, null, "the chest's own rupee is no gift");
      assert.equal(isDone(lesson), false, "the lesson stays open");
      // then the lesson gives its own: one chest explains one grant
      assert.equal(await give(50, "TBox_Rupee_Blue"), "Got: Blue Rupee", "the lesson's own rupee ticks it");
      // a chest of a green rupee beside a piece's gift: no piece counted for the chest
      assert.equal(await give(300, "TBox_Rupee_Green"), null, "the chest's green rupee counts no piece");
      assert.equal(isDone(piece), false, "the piece's gift stays open");
      assert.equal(await give(300, "TBox_Rupee_Green"), "Got: Triforce Piece");
      // a chest opened long ago (its flag set, no opening told now) explains nothing: the gift beside it is ticked
      game.setFlag(chestFlag({ name: "Chest", id: opened })!, 1);
      assert.equal(await give(600, "TBox_Rupee_Red"), "Got: Red Rupee", "a chest opened before takes no gift's grant");
    },
  },

  "Bug 903: the Song of Storms grotto's chest in Kokiri Forest is drawn at its hole; every other check's places keep their meaning": {
    run: (_game, assert) => {
      const { storms, skull, plain } = FOREST;
      const read = readChecks(FOREST_FILES), of = (id: string) => read.find((c) => c.id === id)!;
      const own = [-69.5, 103.6, -63.1];
      assert.deepEqual(mapPlace(of(storms)), [-49.5, 103.6, -59.5], "drawn at the hole");
      assert.deepEqual(of(storms).face, own, "its own place is the chest's, underground");
      assert.deepEqual(placeOf(of(storms))!.at, own, "Go there: beside the chest, as before");
      // (a Skulltula's real line, its places 8 m apart, and a made-up chest's 20 m apart)
      assert.deepEqual([of(skull).at, of(skull).face, of(skull).hole], [[82.7, 126.5, 9.5], [80, 133.4, 12.9], undefined]);
      assert.deepEqual([of(plain).at, of(plain).face, of(plain).hole], [[30, 100, 20], [10, 100, 20], undefined]);
    },
  },

  "Bug 903: the Song of Storms grotto's chest opened, 53 m from Saria's bridge, does not tick her gift of the same item": {
    fake: true, run: async (game, assert) => {
      const { saria } = FOREST;
      setFiles(FOREST_FILES);
      game.enterMap("KokiriForest_Child", { age: "child" });
      const give = async (x: number, y: number, z: number): Promise<string | null> => {
        game.setPlayer({ position: { x, y, z }, rupees: 0, maxRupees: 200 });
        await game.frames(2);
        return onGranted({ item: "TBox_Rupee_Red", count: 1, mod: null, reason: "event" });
      };
      const done = (): boolean => checkDone(tracked.all().find((c) => c.id === saria)!);
      assert.equal(await give(-68.5, 103.6, -63.1), null, "the chest's own rupee is no gift");
      assert.equal(done(), false, "Saria's gift stays open");
      assert.equal(await give(-114, 114.5, -38.2), "Got: Red Rupee", "her own ticks it");
      assert.equal(done(), true);
    },
  },

  "a progressive gift's \"Got:\" names the tier given: the first magic the Magic Meter, the second Double Magic; bomb bags by the bag given": {
    fake: true, run: async (game, assert) => {
      // two fairies' gifts of the doubled magic and two bomb bags (Progressive items on), Link beside each in turn
      const [m1, m2, b1, b2] = [H(0x0c01), H(0x0c02), H(0x0c03), H(0x0c04)];
      setFiles({ ...FILES, "checks.txt": [
        `Lost Woods|The first fairy's gift|LostWood|C|50.0 0.0 50.0|-|${m1}|Item_FairyBless_MPDouble`,
        `Lost Woods|The second fairy's gift|LostWood|C|500.0 0.0 500.0|-|${m2}|Item_FairyBless_MPDouble`,
        `Lost Woods|The first frog's gift|LostWood|C|1000.0 0.0 1000.0|-|${b1}|Item_BombBag_Large`,
        `Lost Woods|The second frog's gift|LostWood|C|1500.0 0.0 1500.0|-|${b2}|Item_BombBag_Small`, ""].join("\n"),
        "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "shelf_flags.txt": "", "pot_looks.txt": "",
        "start_items.txt": "" });
      game.enterMap("LostWood_Child");
      const at = async (x: number) => { game.setPlayer({ position: { x: x + 1, y: 0, z: x }, rupees: 0, maxRupees: 99 }); await game.frames(2); };
      // the meter's first step: no meter yet, so the Magic Meter (not "Double Magic", the seed's item)
      await at(50);
      assert.equal(onGranted({ item: "Item_FairyBless_MPDouble", count: 1, mod: null, reason: "given" }), "Got: Magic Meter");
      // the meter held: the second step is Double Magic
      await at(500);
      assert.equal(onGranted({ item: "Item_FairyBless_MPDouble", count: 1, mod: null, reason: "given" }), "Got: Double Magic");
      // a bag: the game's grant is the tier the rule gave (the family's next), named with its size
      await at(1000);
      assert.equal(onGranted({ item: "Item_BombBag_Small", count: 1, mod: null, reason: "given" }), "Got: Bomb Bag (20)");
      await at(1500);
      assert.equal(onGranted({ item: "Item_BombBag_Medium", count: 1, mod: null, reason: "given" }), "Got: Big Bomb Bag (30)");
      // the meter's notice names the step from the starting items too (meter.ts counts a starting doubled magic)
      assert.equal(giftNotice("Item_FairyBless_MPDouble", null, null, 1), "Got: Magic Meter");
      assert.equal(giftNotice("Item_FairyBless_MPDouble", null, null, 2), "Got: Double Magic");
      assert.equal(giftNotice("Item_FairyBless_MPDouble", null, null, 3), "Got: Double Magic");
    },
  },

  "Nocturne rewards count at the end of the scene, apart from the windmill": {
    fake: true, run: async (_game, assert) => {
      const rows = readChecks({ ...FILES, "checks.txt": [
        "Kakariko Village|Sheik, Kakariko: the Nocturne of Shadow|KakarikoVillage|A|-119.8 96.6 58.7|-|" + H(1) + "|TBox_Rupee_Blue",
        "Kakariko Village|The windmill man: the Song of Storms|KakarikoVillage|A|1.2 105.1 49.5|-|" + H(2) + "|TBox_Rupee_Blue",
      ].join("\n"), "dungeon_items.txt": "", "shelf_flags.txt": "" });
      const end = { x: -51.1, y: 96.6, z: 44.29 };
      const mill = { x: 1.2, y: 105.1, z: 49.5 };
      const pick = (at: typeof end, done: string[] = []) => giftFor(rows, new Set(done),
        "TBox_Rupee_Blue", "KakarikoVillage_Adult_Alternative", at, 60, "adult")?.id;
      assert.equal(pick(end), H(1));
      assert.equal(pick(mill), H(2));
      assert.equal(pick(mill, [H(1)]), H(2));
      assert.equal(pick(end, [H(2)]), H(1));
      assert.equal(rows[0].face[0], -119.8);
    },
  },

  "moat vision keeps the second grant when the player is away from the pickup": {
    fake: true, run: async (_game, assert) => {
      const rows = readChecks({ ...FILES, "checks.txt": [
        "Hyrule Field|Zelda's gift at the moat: the Ocarina of Time|HyruleField|C|0.2 150.2 56.8|-|" + H(1) + "|Item_Dungeon_BossKey",
        "Hyrule Field|The Ocarina of Time: the Song of Time|HyruleField|C|0.2 150.2 56.8|-|" + H(2) + "|TBox_Rupee_Red",
        "Lost Woods|Other gift|LostWood|C|0 0 0|-|" + H(3) + "|TBox_Rupee_Red",
      ].join("\n"), "dungeon_items.txt": "", "shelf_flags.txt": "" });
      const done = new Set<string>();
      const vision = () => giftFor(rows, done, "TBox_Rupee_Red", "HyruleField_Child", null, 60, "child", true);
      assert.equal(vision(), null);
      done.add(H(1));
      assert.equal(giftFor(rows, done, "TBox_Rupee_Red", "HyruleField_Child", null), null);
      assert.equal(vision()?.id, H(2));
      assert.equal(giftFor(rows, done, "TBox_Rupee_Red", "HyruleField_Adult", null, 60, "adult", true), null);
      done.add(H(2));
      assert.equal(vision(), null);
      const same = [{ ...rows[1] }, { ...rows[0], gift: "TBox_Rupee_Red" }];
      assert.equal(giftFor(same, new Set(), "TBox_Rupee_Red", "HyruleField_Child",
        { x: 0, y: 150, z: 57 }, 60, "child", true)?.id, H(1));
    },
  },

  "a staged page cannot replace the next seed's page": {
    fake: true, run: async (game, assert) => {
      await game.start();
      const large = { ...FILES, "checks.txt": FILES["checks.txt"].replaceAll("Test Forest", "Old Forest") + "\n#" + "x".repeat(60000) };
      // Control the scheduler directly. The test module's timers do not run on game.frames().
      const queue: (() => void)[] = [];
      const defer = (step: () => void) => { queue.push(step); };
      const drain = () => { while (queue.length) queue.shift()!(); };
      preparePage(large, undefined, defer);
      drain();
      assert.equal(tracked.all()[0]?.area, "Old Forest");
      preparePage(large, undefined, defer);
      assert.equal(queue.length, 1);
      queue.shift()!();
      assert.equal(queue.length, 1);
      setFiles(FILES);
      assert.equal(tracked.all()[0]?.area, "Test Forest");
      drain();
      assert.equal(tracked.all()[0]?.area, "Test Forest");
    },
  },

  "test pins on shelves: the check list has what is sold there and at what price, so the sale is seen": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      // (seen in the game, runs EBow682 and CPa1 of 12-24: pinned to 10 rupees, bought, and the sale was looked for at the
      //  seed's own prices: another shelf's in the one, none in the other, no check ticked)
      const PINS: Record<number, [string, number]> = { 0: ["TBox_DekuNutBundle", 10], 1: ["Item_BombBundle_Small", 10], 2: ["Item_Range_Bow", 10] };
      game.setSetting("shopPrices", 0); game.setSetting("everyShelf", true);
      game.setSetting("pins", Object.entries(PINS).map(([k, [item, price]]) => `kokiri_${k}=${item}@${price}`).join(";"));
      const checks = readChecks((await madeSeed(game, 610001)).files);
      const shop = checks.filter((c): c is ShelfCheck => !!c.shelf && c.name.startsWith("The Kokiri shop"));
      const order = [0, 1, 3, 5, 2, 4, 7, 6];   // (the list's order of the shop's places, streams/shops.ts)
      assert.equal(shop.length, order.length);
      game.enterMap("KokiriForest_Child");
      for (const s of shop) game.setFlag(s.shelf.flag, 1, { kind: "bool" });
      const at = { x: shop[0].at[0], y: shop[0].at[1], z: shop[0].at[2] };
      game.setPlayer({ rupees: 200, maxRupees: 500, position: at });
      shopsInForce({ S: shop.map((s, k) => ({ id: `kokiri_${order[k]}`, flag: s.shelf.flag })) } as unknown as ShopPlan);
      const said: string[] = [], sold: string[] = [];
      soldHooks.push((id) => sold.push(id));
      watchShelves(checks, { info: (t) => said.push(String(t)), warn: (t) => said.push(String(t)) });
      await game.frames(5);
      let rupees = 200;
      const want: string[] = [];
      for (const [place, told] of [[2, "Weapon_Range_Bow"], [1, "Item_BombBundle_Small"], [0, "TBox_DekuNutBundle"]] as const) {
        const s = shop[order.indexOf(place)];
        game.setFlag("Shop_SelectItemIndex", place, { kind: "int" }); game.setFlag("Shop_SelectItemPrice", 10, { kind: "int" });
        game.setPlayer({ rupees: rupees -= 10, position: at });
        await game.frames(2);
        game.takeItem(told, 1, "bought");   // (as the game names it at the counter: a pack by its own name, run CPa1)
        await game.frames(5);
        want.push(s.id);
        assert.deepEqual(sold, want, `kokiri_${place}: ` + said.join(" / "));
        assert.deepEqual([s.shelf.item, s.shelf.price], PINS[place]);
        assert.ok(s.name.endsWith(", 10 rupees"), s.name);
      }
      assert.ok(shop.filter((s) => s.shelf.price !== 10).length >= 4, "the others keep the seed's prices");
    },
  },

  "the page in the game: kept with the seed, shown after the restart, a chest ticked, a mod's grant not taken for a gift, the spoiler behind its button": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const kept = await madeSeed(game, 11);
      assert.equal(texts(game, "checks: the page of seed 11 kept").length, 1, texts(game, "checks:").join("; "));
      // the entry's worker stopped once the seed is made, and given its frames to be freed: none alive after start 1
      await game.waitFor(() => texts(game, "seed job: ").length > 0, 60);
      assert.deepEqual(texts(game, "seed job: "), [`seed job: src/worker.ts's worker stopped and given ${FREE_FRAMES} frames (0 alive, at most 1 at once)`]);
      assert.equal(kept.seed, 11);
      const want = readChecks(kept.files);
      const rows = kept.files["checks.txt"]!.split(/\r?\n/).filter(r => r.trim() && !r.startsWith("#"));
      assert.ok(rows.length > 0);
      assert.equal(want.length, rows.length);
      // before the restart: no seed in force, the page says so
      game.ui.host(MOD, "settings"); game.gfx.setRenderer({ menuOpen: true });
      await game.frames(2);
      assert.match(game.ui.text(), /No seed is in force yet/);
      game.fresh();
      game.enterMap("KokiriForest_Child");
      await game.waitFor(() => texts(game, "checks: ").some((t) => /^checks: \d+ checks in /.test(t)), 600);
      log.info(`[measure] ${texts(game, "checks: ").filter((t) => /^checks: \d+ checks in /.test(t))[0]}`);
      const areas = new Set(rows.map(r => r.split("|")[0])).size;
      assert.equal(texts(game, `checks: ${rows.length} checks in ${areas} areas `).length, 1);
      game.ui.host(MOD, "settings"); game.gfx.setRenderer({ menuOpen: true });
      await game.frames(5);
      assert.match(game.ui.text(), new RegExp(`Checks done 0 of ${want.length}`));
      // a chest of Kokiri Forest done by its flag. The cucco lady's item given near her by the test is a mod's grant
      // (game.give is items.grant), which is no gift: not ticked. (A game's own grant can't be made in the fake game:
      // the tick itself is the pure test's giftFor and mayBeGift, and the real game's play test.)
      const forest = want.find((c) => c.area === "Kokiri Forest" && chestFlag(c))!;
      game.setFlag(chestFlag(forest)!, 1);
      const cucco = want.find((c) => c.name === "The cucco lady")!;
      game.enterMap("KakarikoVillage_Child");
      game.setPlayer({ position: { x: cucco.face[0], y: cucco.face[1], z: cucco.face[2] } });
      await game.frames(2);
      await game.give(cucco.gift!);
      await game.frames(want.length / 8 + 30);
      assert.match(game.ui.text(), new RegExp(`Checks done 1 of ${want.length}`));
      assert.equal(texts(game, "checks: The cucco lady: done").length, 0, texts(game, "checks:").join("; "));
      // its area opened: the chest's row says Done
      game.ui.activate(game.ui.find({ focusKey: "area:Kokiri Forest" }));
      await game.frames(3);
      const row = game.ui.find({ focusKey: `check:${forest.id}` });
      assert.match(game.ui.text(row), /Done/);
      // the spoiler: not shown until asked for
      assert.doesNotMatch(game.ui.text(), /the gating items/);
      game.ui.activate("Spoiler");
      await game.frames(3);
      game.ui.activate(game.ui.find({ focusKey: "spoiler" }));
      await game.frames(3);
      assert.match(game.ui.text(), /the gating items, in the order the rules say they can be got/);
      log.info(`[measure] page draws so far: ${game.ui.lastBatch ? "drawn" : "none"}`);
    },
  },

  "a worker's error says its message first, and a Longshot whose workers cannot read the mod's files is named (#3835)": {
    fake: true, run: async (_game, assert) => {
      // (QuickJS's stack has no message line: the answer puts the message first, then the stack)
      const said = errorText(new Error("made to fail"));
      assert.match(said, /^made to fail/);
      assert.equal(errorText("plain"), "plain");
      // a Longshot before #3835: the worker's files.textSync throws ContextError
      const old = (): string => { const e = new Error("longshot/files textSync() cannot be called from here"); Object.defineProperty(e, "name", { value: "ContextError" }); throw e; };
      assert.throws(() => readVariantText(old, "data/rules65/open_zelda_s.json"),
        (e: unknown) => e instanceof Error && e.message.includes(NEEDS_3835) && /main b4287fe45 or later/.test(e.message) && e.message.startsWith("data/rules65/open_zelda_s.json"));
      // a copy installed without data/rules65/
      const missing = (): string => { const e = new Error("data/rules65/open_zelda_s.json: no such file in the mod's folder"); Object.defineProperty(e, "name", { value: "NotFoundError" }); throw e; };
      assert.throws(() => readVariantText(missing, "data/rules65/open_zelda_s.json"), /no such file.*must be installed with it/);
      assert.equal(readVariantText(() => "{}", "data/rules65/x.json"), "{}");
      // through a worker's answer as the entry reads it: the message first
      const answer = (() => { try { readVariantText(old, "data/rules65/open_zelda_s.json"); return ""; } catch (e) { return errorText(e); } })();
      assert.ok(answer.split("\n")[0].includes("needs a Longshot with #3835 (main b4287fe45 or later)"), answer);
    },
  },

  "seed jobs: a missing placement must not silently generate a new seed": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const gifts = giftsFor(cutSettings()).map((g) => ({ key: g.key, item: g.item }));
      setFrameWait(() => game.frames(1));   // (the runner's seed jobs wait for its game's frames)
      await game.frames(1);   // (the runner's storage is its game's: there from the first frame)
      keepRefWorld();   // (the runner's seed jobs hand over the world its storage keeps: the reference world)
      const answer = await seedJob(workerFile(NEW_PLACEMENT), async (w) => {
        await sendWorld(w);
        return ask(w, { seed: 31, settings: cutSettings(), standIn: false, chests: [], gifts, budgetMs: 9000 });
      });
      assert.ok(/Unsupported placement.*new seed/.test(String(answer.error)), "expected a missing placement to be refused");
    },
  },
  "seed jobs: a remake asked while a seed is being made waits for it, its worker started once the first is stopped and freed": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const gifts = giftsFor(cutSettings()).map((g) => ({ key: g.key, item: g.item }));
      setFrameWait(() => game.frames(1));   // (the runner's seed jobs wait for its game's frames)
      await game.frames(1);   // (the runner's storage is its game's: there from the first frame)
      keepRefWorld();   // (the runner's seed jobs hand over the world its storage keeps: the reference world)
      const start = seedJobs();
      const said: string[] = [];
      // the entry's make (main.ts askSeed): a new seed in a seed job; the Checks page's remake asked at once
      const made = seedJob(workerFile(NEW_PLACEMENT), async (w) => {
        said.push(`make starts (${seedJobs().alive} alive)`);
        await sendWorld(w);
        const r = await ask(w, { seed: 31, settings: cutSettings(), placement: NEW_PLACEMENT, standIn: false, chests: [], gifts, budgetMs: 9000 });
        said.push(`make made (${seedJobs().alive} alive)`);
        return r;
      });
      const page = remake({ seed: 31, settings: cutSettings(), gifts, placement: NEW_PLACEMENT });
      await Promise.resolve();
      assert.deepEqual([seedJobs().started - start.started, seedJobs().waiting], [1, 1], "the remake waits");
      const m = await made;
      // (the make's answer is its caller's at once; its worker is stopped, but still counted until its frames are given)
      assert.ok(!m.error && Array.isArray(m.gives), String(m.error));
      assert.deepEqual([seedJobs().started - start.started, seedJobs().alive], [1, 1], "the remake not started before the frames");
      const files = await page;
      said.push(`page made (${seedJobs().started - start.started} jobs)`);
      assert.deepEqual(said, ["make starts (1 alive)", "make made (1 alive)", "page made (2 jobs)"]);
      assert.match(files["rando_stamp.txt"] ?? "", new RegExp("\\bplacement " + NEW_PLACEMENT + "\\b"));
      assert.ok(readChecks(files).length > 150);
      await game.frames(FREE_FRAMES + 1);
      assert.deepEqual([seedJobs().alive, seedJobs().most, seedJobs().waiting], [0, 1, 0], "never two workers alive");
      // a job that fails stops its worker too, and the next goes on
      await assert.rejects(seedJob(workerFile(NEW_PLACEMENT), async () => { throw new Error("made to fail"); }), /made to fail/);
      const after = await seedJob(workerFile(NEW_PLACEMENT), async (w) => ask(w, { seed: 1, settings: {}, standIn: true, chests: [], gifts: [] }));
      assert.equal(after.maker, "stand-in");
      await game.frames(FREE_FRAMES + 1);
      assert.deepEqual([seedJobs().alive, seedJobs().most], [0, 1]);
    },
  },

  "Placement 68: castle gifts follow the forest exit and Zora shelves keep both child routes": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC"); return; }
      setFrameWait(() => game.frames(1));
      await readTestVariants();
      keepRefWorld();
      for (const [placement, open] of [[NEW_PLACEMENT, 1], [NEW_PLACEMENT, 0]]) {
        const settings = { ...cutSettings(placement), rando_open_forest: open };
        const gifts = giftsFor(settings).map(({ key, item }) => ({ key, item }));
        const files = await remake({ seed: 70467, settings, gifts, placement });
        const rows = files["checks.txt"]!.split("\n").map(line => line.split("|"));
        for (const name of ["Impa's lesson: Zelda's Lullaby", "Zelda's letter, in the courtyard"]) {
          const need = rows.find(r => r[1] === name)?.[5];
          assert.ok(need && need !== "?", name);
          assert.equal(need === "-", !!open, name + " asks for " + need);
        }
        if (!open) continue;
        const shelves = rows.filter(r => r[1]?.startsWith("The Zora shop:"));
        assert.equal(shelves.length, 8);
        for (const row of shelves) {
          const routes = row[5].split("/").map(w => w.split(","));
          const price = Number(row[1].match(/(\d+) rupee/)![1]);
          for (const route of [["SS"], ["BB", "ZL", "FO"]]) {
            assert.ok(routes.some(w => route.every(k => w.includes(k)) &&
              w.every(k => route.includes(k) || k === "AW" || k === "GW")), row[1] + " " + row[5]);
          }
          assert.ok(routes.every(w => w.includes("AW") === (price > 200) && w.includes("GW") === (price > 500)), row[1]);
        }
      }
    },
  },

  ...routeTests(false),
  ...routeTests(true),


  "Bug 344: the seed maker frees only the open forest bridge gift from placement 67": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC"); return; }
      setFrameWait(() => game.frames(1));
      await readTestVariants();
      keepRefWorld();
      for (const [placement, open] of [[NEW_PLACEMENT, 1], [NEW_PLACEMENT, 0]]) {
        const settings = { ...cutSettings(placement), rando_open_forest: open };
        const gifts = giftsFor(settings).map(({ key, item }) => ({ key, item }));
        const files = await remake({ seed: 9, settings, gifts, placement });
        const rule = (name: string) => files["checks.txt"]?.split("\n").map(line => line.split("|")).find(row => row[1] === name)?.[5];
        const bridge = rule("Saria's gift, on the bridge");
        assert.ok(bridge && bridge !== "?", "missing gift rule");
        assert.equal(bridge === "-", !!open, "only the open exit is free");
        assert.ok(rule("Saria's lesson: Saria's Song") && rule("Saria's lesson: Saria's Song") !== "-", "lesson still gated");
      }
    },
  },

  "a seed in force whose page was not kept (made before the page): made again in a worker, the same list": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      // (the fake game keeps the mod's profile store across fresh(), and a test cannot empty it: the page's remake is
      // called here as startChecks calls it when the kept page is not the seed's (keptFits, above))
      setFrameWait(() => game.frames(1));   // (the runner's seed jobs wait for its game's frames)
      await readTestVariants();
      keepRefWorld();   // (the remake hands over the world the storage keeps: here the runner's, the reference world)
      const gifts = giftsFor(cutSettings()).map((g) => ({ key: g.key, item: g.item }));
      const latestPage = await remake({ seed: 31, settings: cutSettings(), gifts, placement: NEW_PLACEMENT });
      assert.match(latestPage["rando_stamp.txt"] ?? "", new RegExp("\\bplacement " + NEW_PLACEMENT + "\\b"));
      assert.ok(readChecks(latestPage).length > 150);
      const made = latestPage;
      const out = portMakeSeed(optionsText(cutSettings(NEW_PLACEMENT)), world as never, tablesOf(NEW_PLACEMENT), { seed: 31, crlf: false, giftsOut: Object.keys(GIFTS_OUT), placement: NEW_PLACEMENT });
      assert.deepEqual(made, pageFiles(out.files));
      assert.ok(readChecks(made).length > 150);
      // a placement this mod does not make: refused, not made at another
      assert.throws(() => workerFile(63), /Unsupported placement 63/);
      await assert.rejects(remake({ seed: 31, settings: cutSettings(), gifts, placement: 63 }), /Unsupported placement 63/);
      // a slow seed (place()'s tries past a worker message) made over several messages: the same files. A 1 ms budget
      // makes each call one try of place() whatever the machine's speed (place.ts: the try a call starts with always
      // runs, the next one is past the deadline), so 4 failing tries take 5 calls, never fewer
      const slow = await remake({ seed: 31, settings: cutSettings(), gifts, placement: NEW_PLACEMENT, failTries: { 0: 4 }, budgetMs: 1 });
      assert.ok(remakeCalls >= 5, "four forced failures require at least five worker calls");
      const out1 = portMakeSeed(optionsText(cutSettings(NEW_PLACEMENT)), world as never, tablesOf(NEW_PLACEMENT), { seed: 31, crlf: false, giftsOut: Object.keys(GIFTS_OUT), placement: NEW_PLACEMENT, failTries: { 0: 4 } });
      assert.deepEqual(slow, pageFiles(out1.files));
    },
  },

  "real game: the Checks page: kept as the seed is made, read back at the next start with the seed in force": {
    game: true, timeout: 3600, run: async (game, assert) => {
      await game.waitFor(() => game.logs.some((l) => /^(checks: the page of seed \d+ kept|checks: \d+ checks in |no seed:|checks: This seed)/.test(l.text)), 1800);
      await game.frames(30);
      for (const l of game.logs) if (/^(checks:|new seed:|check:|no seed:)/.test(l.text)) log.info(`[game] ${l.text}`);
      assert.ok(!game.logs.some((l) => /^(no seed:|checks: This seed)/.test(l.text)));
      const read = game.logs.find((l) => /^checks: \d+ checks in /.test(l.text));
      if (!read) return;   // (start 1: the seed made and its page kept; start 2 reads it)
      assert.match(read.text, /^checks: (\d+) checks in (\d+) areas \((\d+) gifts\), spoiler (\d+) blocks/);
      try {
        game.ui.host(MOD, "settings");
        game.gfx.setRenderer({ menuOpen: true });
        await game.frames(10);
        log.info(`[game] the page: ${game.ui.text().slice(0, 400)}`);
      } catch (e) {
        log.info(`[game] the page's text is not read in the real game: ${e}`);
      }
    },
  },
} satisfies Tests;
