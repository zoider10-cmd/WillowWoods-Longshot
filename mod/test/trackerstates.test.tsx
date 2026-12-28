// The tracker's states and words through a seed: a finished area, the keys' order, the stone heard, an area's hint word, a
// part a hint names, when a gift, a shelf and a pot turn Done, the pots gone for good
// (bugs 1218, 1219, 1222, 1223, 1224, 1225 and 1226).
import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import time from "longshot/time";
import { Window, mount } from "longshot/ui";
import { hintShort, hintsFor, readHints, type Check } from "../src/checks.ts";
import { onGranted, setFiles, startChecks, tracked } from "../src/checkspage.tsx";
import { actorPath } from "../src/drops.ts";
import { EARLIER_MAP } from "../src/earliermap.ts";
import { HEARD_FLAG, heardStones } from "../src/heard.ts";
import { potDone, startPots } from "../src/potplay.ts";
import { planPots, potsOf } from "../src/pots.ts";
import { KEY_DUNGEONS, STORY_TEMPLES, inLogic, type Have } from "../src/rules.ts";
import type { ShopPlan } from "../src/shops.ts";
import { keepRecord } from "../src/saveseed.ts";
import { shopsInForce } from "../src/shopsales.ts";
import * as tracker from "../src/tracker.tsx";
import { NONE_IN_LOGIC, keyRows, needsText, noneInLogic, stoneArea, trackState } from "../src/trackview.ts";
import { pastCheck } from "./main.test.ts";
import { keepSeed } from "./seedinforce.ts";

const { ChecksTab, keysFoundLine } = tracker;
const ID = (i: number): string => (0xabe000 + i).toString(16).padStart(16, "0");
const chest = (area: string, folder: string, i: number, rule = "-"): string => `${area}|Chest ${i}|${folder}|CA|${i} 0 0|${rule}|${ID(i)}|TBox_Rupee_Green`;
const NONE = { "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "shelf_flags.txt": "", "pot_looks.txt": "", "rando_hints.txt": "" };

/** A seed in force (no maker run), so that play goes on, with Link in `map`; and the page of this test's own copy of the
 *  mod started, its files set by the test. */
async function inForce(game: FakeGame, map: string): Promise<void> {
  keepSeed(game, 1218, (plan) => { plan.nl = false; });
  await game.start();
  game.enterMap(map);
  game.setPlayer({ position: { x: 500, y: 0, z: 0 } });
  await pastCheck(game);
  await game.frames(300);
  startChecks(null, "", "", null, null);
}
/** The page of these files; the Checks tab in a window; its words. */
async function shown(game: FakeGame, files: Record<string, string>): Promise<() => string> {
  setFiles({ ...NONE, ...files });
  await game.frames(60);
  mount(<Window title="States" width={1520} height={880}><ChecksTab /></Window>, { open: true });
  await game.frames(20);
  return () => game.ui.findAll({ kind: "Text" }).map((n) => n.text ?? "").join("\n");
}
/** The area list's word for an area's hints; "" none. */
const wordOf = (text: string, area: string): string => {
  const lines = text.slice(text.indexOf("Area: done / in logic")).split("\n"), at = lines.indexOf(area);
  return at >= 0 && /^(hero|hint|foolish)( \(.*\))?$/.test(lines[at + 1] ?? "") ? lines[at + 1]! : "";
};
async function hear(game: FakeGame, map: string, x: number): Promise<void> {
  game.enterMap(map).setPlayer({ position: { x, y: 0, z: 0 } });
  await game.frames(5);
  game.setFlag(HEARD_FLAG, 1, { kind: "bool" });
  await game.frames(10);
}

// ---- 1225: a page so long that the paced round takes a hundred frames; the check looked at is its last ----
const LONG = 900;
const long = (last: string, files: Record<string, string> = {}): void =>
  setFiles({ ...NONE, "checks.txt": [...Array.from({ length: LONG }, (_, i) => chest("Goron City", "GoronCity", i)), last].join("\n"), ...files });
/** Frames until the page has the check done, `most` at the most. */
async function framesTo(game: FakeGame, id: string, most = 1500): Promise<number> {
  let n = 0;
  while (!tracked.isDone(id) && n < most) { await game.frames(1); n++; }
  return n;
}

export default {
  "tracker states: a finished area says it is done, one with checks left and none in logic says so as before (bug 1218)": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      await inForce(game, "KokiriForest_Child");
      const text = await shown(game, { "checks.txt": [0, 1, 2].map((i) => chest("Kokiri Forest", "KokiriForest", i, "HS").replace("Chest", "Piece of Heart")).join("\n") });
      assert.match(text(), /None in logic here yet; showing all 3/);
      for (const i of [0, 1]) game.checkPlace(ID(i));
      await game.frames(90);
      assert.match(text(), /2 done · 0 in logic · 1 not yet/);
      assert.match(text(), /None in logic here yet; showing all 3/, "one is left");
      game.checkPlace(ID(2));
      await game.frames(90);
      assert.match(text(), /3 done · 0 in logic · 0 not yet/);
      assert.doesNotMatch(text(), /None in logic here yet/, "nothing is left to come into logic");
      assert.match(text(), /All 3 done\./);
      assert.ok(game.ui.query({ focusKey: "checks" }), "its checks are listed still");
    },
  },

  "tracker states: KEYS FOUND has the dungeons in the game's order, wherever their keys lie (bug 1219)": (_game, assert) => {
    const keyIn = (dungeon: string, i: number, boss = false): Check => ({ id: ID(i), key: { dungeon, boss } }) as unknown as Check;
    const cs = KEY_DUNGEONS.flatMap((d, i) => [keyIn(d, 2 * i), keyIn(d, 2 * i + 1, true)]);
    const done = (id: string): boolean => id === ID(0);
    const one = keyRows(cs, done);
    assert.deepEqual(one.map((r) => r.dungeon), KEY_DUNGEONS);
    assert.deepEqual(keyRows([...cs].reverse(), done), one, "the other way round in the list");
    assert.deepEqual(keyRows(["WaterTemple", "BottomOfTheWell", "ForestTemple"].map((d, i) => keyIn(d, i)), done).map((r) => r.dungeon),
      ["BottomOfTheWell", "ForestTemple", "WaterTemple"], "only those with a key in the seed");
  },

  "tracker states: one key is said as one, more as before": (_game, assert) => {
    const say = (got: number, all: number): string => needsText(inLogic("K5", [], { count: () => 0, keys: () => ({ got, all }) }, new Set()));
    assert.equal(say(0, 1), "Still needs: the Fire Temple's small key (0 of 1)");
    assert.equal(say(0, 5), "Still needs: the Fire Temple's small keys (0 of 5)");
    assert.equal(say(1, 5), "Still needs: the Fire Temple's small keys (1 of 5)");
  },

  "tracker states: with Key rings on what is missing, and what is had, is the dungeon's key ring, as KEYS FOUND calls it": (_game, assert) => {
    const say = (rule: string, got: number, rings: boolean | undefined): string =>
      needsText(inLogic(rule, [], { count: () => 0, keys: (_d, boss) => ({ got: boss ? 0 : got, all: 1 }), ...(rings === undefined ? {} : { keyRings: rings }) }, new Set()));
    assert.equal(say("K5", 0, true), "Still needs: the Fire Temple's key ring");
    assert.equal(say("K5,B5", 1, true), "Still needs: the Fire Temple's Boss Key (has: the Fire Temple's key ring)");
    for (const off of [false, undefined]) assert.equal(say("K5", 0, off), "Still needs: the Fire Temple's small key (0 of 1)", "off: as before");
  },

  "tracker states: a wait for the story names the bosses with Shuffle bosses on, the temples without": (_game, assert) => {
    const say = (after: string[], moved: boolean | undefined, done: string[] = []): string => {
      const have: Have = { count: () => 1, keys: () => ({ got: 1, all: 1 }), ...(moved === undefined ? {} : { bossesMoved: moved }) };
      const l = inLogic("-", after, have, new Set(done));
      assert.equal(l.state, "after");
      return needsText(l);
    };
    assert.deepEqual(STORY_TEMPLES.map((t) => say([t], true)), ["Phantom Ganon", "Volvagia", "Morpha", "Bongo Bongo", "Twinrova"].map((b) => `After ${b} is beaten`));
    assert.equal(say(["ForestTemple", "FireTemple"], true), "After Phantom Ganon and Volvagia are beaten");
    assert.equal(say(["ForestTemple", "FireTemple", "WaterTemple"], true), "After Phantom Ganon, Volvagia and Morpha are beaten");
    assert.equal(say(["ForestTemple", "FireTemple"], true, ["ForestTemple"]), "After Volvagia is beaten");
    for (const moved of [false, undefined]) {
      assert.equal(say(["ForestTemple"], moved), "After the Forest Temple");
      assert.equal(say(["ForestTemple", "FireTemple", "WaterTemple"], moved), "After the Forest, Fire and Water Temples");
    }
  },

  "tracker states: the page tells by the seed's stamp that the bosses moved": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      await inForce(game, "KokiriForest_Child");
      const page = async (stamp: string): Promise<string> => {
        setFiles({ ...NONE, "checks.txt": chest("Kokiri Forest", "KokiriForest", 0), "check_after.txt": `${ID(0)}|ForestTemple`, "rando_stamp.txt": stamp });
        await game.frames(90);
        return needsText(tracked.logicOf(ID(0)));
      };
      assert.equal(await page("seed 7 keyrings 1 bosses 1 checks 10\n"), "After Phantom Ganon is beaten");
      assert.equal(await page("seed 7 keyrings 1 checks 10\n"), "After the Forest Temple");
    },
  },

  "tracker states: KEYS FOUND says of a key ring whether it is found, of single keys how many": (_game, assert) => {
    const row = (small: [number, number], boss: [number, number]) => ({ dungeon: "ForestTemple", small, boss });
    assert.equal(keysFoundLine(row([0, 1], [0, 0]), true), "Forest Temple: key ring: not yet");
    assert.equal(keysFoundLine(row([1, 1], [0, 1]), true), "Forest Temple: key ring: found, Boss Key not yet");
    assert.equal(keysFoundLine(row([0, 0], [1, 1]), true), "Forest Temple: Boss Key found", "a dungeon with no ring says none");
    assert.equal(keysFoundLine(row([0, 1], [0, 0]), false), "Forest Temple: 0/1 small");
    assert.equal(keysFoundLine(row([2, 5], [1, 1]), false), "Forest Temple: 2/5 small, Boss Key found");
  },

  "tracker states: a hint names the stone Link heard it from; of two heard, the first (bug 1222)": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      await inForce(game, "KokiriForest_Child");
      const says = "They say that Gerudo's Fortress is on the way of the hero.";
      setFiles({ ...NONE, "checks.txt": [chest("Kokiri Forest", "KokiriForest", 0), chest("Lost Woods", "LostWoods", 1)].join("\n"),
        "rando_hints.txt": `STONE_A|KokiriForest|0 0 0|${says}\nSTONE_B|LostWoods|0 0 0|${says}\n` });
      const from = (): string[] => tracked.hints().map((h) => stoneArea(tracked.areas(), h.folder));
      assert.deepEqual(from(), []);
      await hear(game, "LostWoods_Child", 1);
      assert.ok(heardStones().has("STONE_B"));
      assert.deepEqual(from(), ["Lost Woods"]);
      await hear(game, "KokiriForest_Child", 1);
      assert.ok(heardStones().has("STONE_A"));
      assert.deepEqual(from(), ["Lost Woods"], "one hint, its stone as before");
      assert.equal(tracked.allHints().length, 1);
    },
  },

  "tracker states: a hint's stone after a load is one the loaded save has heard; a stone of another seed in the record names nothing (bug 1222)": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      await inForce(game, "KokiriForest_Child");
      const says = "They say that Gerudo's Fortress is on the way of the hero.";
      setFiles({ ...NONE, "checks.txt": [chest("Kokiri Forest", "KokiriForest", 0), chest("Lost Woods", "LostWoods", 1), chest("Goron City", "GoronCity", 2)].join("\n"),
        "rando_hints.txt": `STONE_A|KokiriForest|0 0 0|${says}\nSTONE_B|LostWoods|0 0 0|${says}\nSTONE_C|GoronCity|0 0 0|They say that it is foolish to look in the Lost Woods.\n` });
      const from = (): string[] => tracked.hints().map((h) => `${h.stone} ${stoneArea(tracked.areas(), h.folder)}`);
      const load = async (slot: number): Promise<void> => { game.loadSlot(slot); await game.frames(30); };
      game.saveGame(1);
      await hear(game, "LostWoods_Child", 1);
      game.saveGame(2);
      await hear(game, "KokiriForest_Child", 1);
      await hear(game, "GoronCity_Child", 1);
      game.saveGame(3);
      assert.deepEqual(from(), ["STONE_B Lost Woods", "STONE_C Goron City"]);
      await load(1);
      assert.deepEqual([[...heardStones()], from()], [[], []], "a save from before any");
      await load(2);
      assert.deepEqual([[...heardStones()], from()], [["STONE_B"], ["STONE_B Lost Woods"]]);
      await load(3);
      assert.deepEqual([[...heardStones()], from()], [["STONE_B", "STONE_A", "STONE_C"], ["STONE_B Lost Woods", "STONE_C Goron City"]], "in the order they were heard");
      keepRecord("heard", ["STONE_OF_ANOTHER_SEED", "STONE_A"]);
      game.saveGame(2);
      await load(2);
      assert.deepEqual(from(), ["STONE_A Kokiri Forest"]);
      keepRecord("heard", ["STONE_OF_ANOTHER_SEED"]);
      game.saveGame(2);
      await load(2);
      assert.deepEqual(from(), []);
    },
  },

  "tracker states: a hero's hint of a part alone names the part in the area's row, and no foolish hint before it hides it (bugs 1223 and 1224)": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      await inForce(game, "KokiriForest_Child");
      const lines = ["it is foolish to look in Hyrule Field (including Lake Hylia and Lon Lon Ranch)", "Hyrule Field (Lon Lon Ranch) is on the way of the hero",
        "Hyrule Field is on the way of the hero", "the Bow can be found in the Market", "the Market (Temple of Time) is on the way of the hero"];
      const field = Array.from({ length: 60 }, (_, i) => chest("Hyrule Field", "HyruleField", i, i < 40 ? "-" : "HS").replace("Chest", "Piece of Heart"));
      const text = await shown(game, { "checks.txt": [...field, chest("Market", "Market", 60)].join("\n"),
        "rando_hints.txt": lines.map((l, i) => `STONE_${i}|KokiriForest|${i * 100} 0 0|They say that ${l}.`).join("\n") });
      for (let i = 0; i < 20; i++) game.checkPlace(ID(i));
      const heard = async (i: number): Promise<void> => { await hear(game, "KokiriForest_Child", i * 100); await game.frames(60); };
      await heard(0);
      assert.equal(wordOf(text(), "Hyrule Field"), "foolish");
      await heard(1);
      assert.equal(wordOf(text(), "Hyrule Field"), "hero (Lon Lon Ranch)");
      await heard(2);
      assert.equal(wordOf(text(), "Hyrule Field"), "hero", "the whole area is, too");
      await heard(3);
      assert.equal(wordOf(text(), "Market"), "hint");
      await heard(4);
      assert.equal(wordOf(text(), "Market"), "hero (Temple of Time)");
    },
  },

  "tracker states: an area's line is the done one only when every check is done: not with checks of a rule not known, nor with those gone for good (bug 1218)": (_game, assert) => {
    const have = { count: () => 1, keys: () => ({ got: 1, all: 1 }) }, THREE = new Set(["ForestTemple", "FireTemple", "WaterTemple"]);
    const cs = [ID(1), ...EARLIER_MAP.slice(1)].map((id) => ({ id }) as unknown as Check);
    const line = (list: readonly Check[], done: readonly string[], rule = "-"): string => {
      const logicAt = (c: Check) => inLogic(rule, [], have, THREE, "KakarikoVillage", c.id, false);
      return noneInLogic(list, (c) => trackState(done.includes(c.id), logicAt(c)), logicAt);
    };
    assert.equal(line(cs, cs.map((c) => c.id)), NONE_IN_LOGIC.done(11));
    assert.equal(line(cs.slice(0, 2), [], "?"), NONE_IN_LOGIC.waits(2), "rules not known");
    assert.equal(line(cs, [ID(1)]), "Nothing in logic here now.", "only the ten gone pots left: nothing comes any more");
    assert.equal(line(cs.slice(1), []), "Nothing in logic here now.", "nor with none done");
    assert.equal(line(cs, [], "?"), NONE_IN_LOGIC.waits(11), "a check that can still come is waited for");
  },

  "tracker states: an area's word is \"hero\" where one of its hints says so, \"foolish\" and \"hint\" as before (bug 1223)": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      await inForce(game, "KokiriForest_Child");
      const lines = ["the Hookshot can be found in the Market", "the Market is on the way of the hero", "it is foolish to look in the Lost Woods",
        "the Boomerang can be found in Kokiri Forest"];
      const text = await shown(game, { "checks.txt": [chest("Market", "Market", 0), chest("Lost Woods", "LostWoods", 1), chest("Kokiri Forest", "KokiriForest", 2), chest("Goron City", "GoronCity", 3)].join("\n"),
        "rando_hints.txt": lines.map((l, i) => `STONE_${i}|KokiriForest|${i * 100} 0 0|They say that ${l}.`).join("\n") });
      assert.equal(wordOf(text(), "Market"), "");
      await hear(game, "KokiriForest_Child", 0);
      await game.frames(60);
      assert.equal(wordOf(text(), "Market"), "hint");
      for (const i of [1, 2, 3]) await hear(game, "KokiriForest_Child", i * 100);
      await game.frames(60);
      assert.deepEqual(["Market", "Lost Woods", "Kokiri Forest", "Goron City"].map((a) => wordOf(text(), a)), ["hero", "foolish", "hint", ""]);
    },
  },

  "tracker states: a hint that names a part of an area keeps the part in a check's Hint line, whatever it says (bug 1224)": (_game, assert) => {
    const short = (area: string, ...said: string[]): string[] =>
      hintsFor(readHints(said.map((x, i) => `S${i}|KokiriForest|0 0 0|They say that ${x}.`).join("\n")), area).map(hintShort);
    assert.deepEqual(short("Hyrule Field", "Lake Hylia is on the way of the hero", "Hyrule Field (Lon Lon Ranch) is on the way of the hero",
      "Hyrule Field is on the way of the hero", "it is foolish to look in Lake Hylia", "the Bow can be found in Lake Hylia"),
    ["On the way of the hero (Lake Hylia)", "On the way of the hero (Lon Lon Ranch)", "On the way of the hero", "Foolish to look here (Lake Hylia)", "Has: the Bow (Lake Hylia)"]);
    // (no part: the whole area, with what it takes in, and a place whose own name has the brackets)
    assert.deepEqual(short("Hyrule Field", "it is foolish to look in Hyrule Field (including Lake Hylia and Lon Lon Ranch)"), ["Foolish to look here"]);
    assert.deepEqual(short("Market", "it is foolish to look in the Market (including the Temple of Time)"), ["Foolish to look here"]);
    assert.deepEqual(short("Inside Ganon's Castle", "Ganon's Castle (inside) is on the way of the hero"), ["On the way of the hero"]);
    assert.deepEqual(short("Ganon's Castle (outside)", "Ganon's Castle (outside) is on the way of the hero"), ["On the way of the hero"]);
  },

  "tracker states: a gift is Done as it is given, not when the paced round comes to it (bug 1225)": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      const id = ID(LONG);
      await inForce(game, "LostWood_Child");
      long(`Lost Woods|The Lost Woods target|LostWood|C|50.0 0.0 50.0|-|${id}|TBox_Rupee_Red`);
      game.setPlayer({ position: { x: 51, y: 0, z: 50 }, rupees: 0, maxRupees: 200 });
      await game.frames(2);
      // (another save's, one being loaded or left: no gift of this one, now or when the round comes by)
      assert.equal(onGranted({ item: "TBox_Rupee_Red", count: 1, mod: null, reason: "given", currentSave: false }), null);
      assert.ok(!tracked.isDone(id));
      await game.frames(300);
      assert.ok(!tracked.isDone(id), "nor after a whole round");
      const before = tracked.version();
      assert.equal(onGranted({ item: "TBox_Rupee_Red", count: 1, mod: null, reason: "given" }), "Got: Red Rupee");
      const now = tracked.isDone(id), n = await framesTo(game, id);
      log.info(`[measure] gift: Done ${n} frames after it was given`);
      const t0 = time.now();
      await game.frames(600);
      log.info(`[measure] 600 frames of ${LONG + 1} checks: ${Math.round(time.now() - t0)} ms`);
      assert.ok(now, `Done ${n} frames late`);
      assert.ok(tracked.version() > before, "the window is told");
    },
  },

  "tracker states: a shelf bought is Done as its flag goes out (bug 1225)": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      const id = "shelf-0123abcd", flag = "HavePlayedGetEvent.Shelf_1", at = { x: 1, y: 1, z: 1 };
      await inForce(game, "Town_Adult");
      game.setFlag("Shop_SelectItemIndex", 0, { kind: "int" }).setFlag("Shop_SelectItemPrice", 10, { kind: "int" });
      game.setPlayer({ rupees: 90, maxRupees: 99, position: at });
      long("Town|The shop: shelf 1, 10 rupees|Town|CA|1.0 1.0 1.0|-|-|Weapon_Range_Bow", { "shelf_flags.txt": `The shop: shelf 1, 10 rupees|0123abcd|${flag}\n` });
      const shelf = tracked.all().find((c) => c.id === id)?.shelf;
      assert.ok(shelf, "the shelf is on the page");
      game.setFlag(shelf!.flag, 1, { kind: "bool" });
      shopsInForce({ S: [{ id: "town_0", flag }] } as unknown as ShopPlan);
      await game.frames(240);
      assert.ok(!tracked.isDone(id), "for sale");
      game.setPlayer({ rupees: 80, position: at });
      await game.frames(2);
      game.takeItem("Weapon_Range_Bow", 1, "bought");
      const n = await framesTo(game, id);
      log.info(`[measure] shelf: Done ${n} frames after its item came`);
      assert.ok(n <= 5, `Done ${n} frames after its item came`);
    },
  },

  "tracker states: a pot is Done as its item comes (bug 1225)": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      const id = ID(LONG), I: string[] = [];
      const consts = { POT_AS: { m: [] }, DUNGEON_ITEMS: [], POT_WORLD: { m: [["TBox_DekuNutBundle", "Obj_DekuNut"]] }, PROGRESSION: { s: [] },
        MASTER_PICKUP: "Item_Sword_Master", PICKUP_SCALES: { m: [] } };
      const facts = potsOf(consts, { potDrops: [[id, "TBox_DekuNutBundle"]], owners: [] })!;
      const { pt } = await planPots(facts, { component: async (a: string, n: string) => (n === "PouchContent" ? { PouchActor: actorPath(a) } : null),
        item: (i: string) => (I.includes(i) ? I.indexOf(i) : I.push(i) - 1) });
      await inForce(game, "KokiriForest_Child");
      long(`Kokiri Forest|Pot #1|KokiriForest|CA|0 0 0|-|${id}|TBox_DekuNutBundle`);
      startPots({ I, pt: pt! }, "5");
      await game.frames(240);
      assert.ok(!tracked.isDone(id));
      game.checkPlace(id, { resets: true });
      const n = await framesTo(game, id);
      assert.ok(potDone(id));
      log.info(`[measure] pot: Done ${n} frames after its drop fell`);
      assert.ok(n <= 3, `Done ${n} frames after its drop fell`);
    },
  },

  "tracker states: the pots gone for good with Kakariko's first adult village have words, and its windmill chest the same (bugs 1226 and 1115)": (_game, assert) => {
    const have = { count: () => 1, keys: () => ({ got: 1, all: 1 }) };
    const ask = (id: string, temples: string[]) => inLogic("-", [], have, new Set(temples), "KakarikoVillage", id, false);
    const THREE = ["ForestTemple", "FireTemple", "WaterTemple"], pots = EARLIER_MAP.slice(1);
    assert.equal(pots.length, 10);
    for (const id of pots) {
      assert.equal(needsText(ask(id, THREE)), "Gone for good (the village has changed)");
      assert.equal(ask(id, THREE).state, "out");
      assert.equal(ask(id, THREE.slice(1)).state, "in", "there before the rain");
    }
    // (bug 1115: the windmill's chest of that village goes with it, and the Shadow Temple brings neither back)
    for (const temples of [THREE, [...THREE, "ShadowTemple"]])
      assert.equal(needsText(ask(EARLIER_MAP[0]!, temples)), "Gone for good (the village has changed)");
    assert.equal(ask(ID(1), THREE).state, "in", "any other pot of the village");
  },
} satisfies Tests;
