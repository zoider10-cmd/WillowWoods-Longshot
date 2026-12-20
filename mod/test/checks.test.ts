// The Checks page and the spoiler (plan step 7): the check list read from the seed's files as the willow-woods mod's
// seed builder reads Python's (checks.ts readChecks; seed_to_mod.py read_seed, checked seed by seed against Python by
// tools/diff_checks.py), the logic's marks, and the page in the fake game: kept with the profile when the real maker
// makes the seed, shown after the restart, a chest done by its flag, a gift by its item given near it, the spoiler behind
// its button; a seed whose page was not kept made again in a worker.

import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { byArea, chestFlag, giftFor, giftNotice, isGift, itemWords, pageFiles, readChecks, spoilerBlocks, spoilerParts, PAGE_FILES, SPOILER_LINES } from "../src/checks.ts";
import { inLogic, type Have } from "../src/rules.ts";
import { areaMarks, bottleBySave, keptFits, mayBeGift, onGranted, remake, remakeCalls, setFiles, logicCount, shown, tokenThresholds, PAGE_KEY } from "../src/checkspage.tsx";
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

/** Current rule tables with the variants loaded by readTestVariants. */
export const tablesOf = (placement: number): never =>
  tablesAt({ world, tables, placement: 65, rules: rules65 } as unknown as LocalData, placement) as never;
import { limits } from "longshot/worker";
import { ALWAYS_EXP, ALWAYS_FLAG, MASK_EXPS, MASK_TRADE, flagHash, murmur3, startBools, startInts } from "../src/flags.ts";
import { flagList } from "./byml.ts";
import { raceFlow, referencePool } from "./main.test.ts";

const MOD = "local/willow-woods-way2";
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
  game.romfs.add("Event/EventFlow/MiniGame_DampeRace.bfevfl.zs", raceFlow());   // (Dampe's race reads its flow, race.ts)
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
  "Bug 309 gift notices do not assume a chest bundle count": (_game, assert) => {
    assert.equal(itemWords("TBox_DekuNutBundle"), "Deku Nuts (5)", "chest label");
    assert.equal(giftNotice("TBox_DekuNutBundle", 0, 99), "Got: Deku Nuts", "gift label");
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
      assert.deepEqual(m.words.split("|"), ["In logic after the Water Temple", "", "Still asked for: Hookshot, the Deku Tree's small keys (0 of 1)",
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
        assert.deepEqual(missing, []);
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
      // the game's own grant (as items.granted tells it; the fake game makes none of the game's): ticked, named
      assert.equal(onGranted({ item: "TBox_Rupee_Red", count: 1, mod: null, reason: "given" }), "Got: Red Rupee (wallet full)");
      await game.frames(2);
      // ticked once: a second red rupee there is no gift (and no notice)
      assert.equal(onGranted({ item: "TBox_Rupee_Red", count: 1, mod: null, reason: "given" }), null);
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
      await game.waitFor(() => texts(game, "checks: ").some((t) => / checks in /.test(t)), 600);
      log.info(`[measure] ${texts(game, "checks: ").filter((t) => / checks in /.test(t))[0]}`);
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
