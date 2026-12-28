// Two wrong names. (1) A chest's check is named by the item the game keeps in it, and the seed maker's words for the
// Business Scrub Seed are "Deku Seeds": "Chest (Deku Seeds), room 3". That name is also a KEY (the check rules' lines
// find their check by area and name, pipeline/src/names.ts; ties and the list's order go by it), so the seed's files
// keep it and only the words shown change, where the mod reads them (checks.ts shownName). (2) Jabu-Jabu's folder is
// InsideJabuJabuBelly, and keys.ts knew only "InsideJabuJabu": its map was announced as "Inside Jabu Jabu Belly".
import type { Tests } from "longshot/testing";
import * as checks from "../src/checks.ts";
import { chestFlag, progressiveSpoiler, readChecks, spoilerBlocks } from "../src/checks.ts";
import * as tracker from "../src/tracker.tsx";
import { KEY_DUNGEONS } from "../src/rules.ts";
import { withTexts } from "../src/stones.ts";
import { dungeonWords, keyLabel, keyNotice, keyWords } from "../src/keys.ts";

const shown = (assert: { ok(v: unknown, m?: string): void }): ((text: string) => string) => {
  const f = (checks as unknown as { shownName?: (text: string) => string }).shownName;
  assert.ok(typeof f === "function", "a chest that holds a Business Scrub Seed in the game is still shown as \"Chest (Deku Seeds)\": checks.ts has no shownName");
  return f!;
};
const H = (n: number): string => n.toString(16).padStart(16, "0");
const FILES = {
  "checks.txt": [
    "# The checks of this seed, one by one",
    `Test Forest|Chest (Deku Seeds), room 3|TestForest|C|1.0 0.0 1.0|-|${H(0xa1)}|Item_Hookshot`,
    `Test Forest|Big chest (Deku Seeds)|TestForest|C|2.0 0.0 2.0|-|${H(0xa2)}|TBox_Rupee_Red`,
    `Test Forest|Chest (Deku Seeds), room 3|TestForest|C|3.0 0.0 3.0|-|${H(0xa3)}|TBox_Rupee_Red`,
    `Test Forest|Chest (Deku Nuts), room 1|TestForest|C|4.0 0.0 4.0|-|${H(0xa4)}|Item_ScrubBusinessSeed`,
    `Test Forest|The Deku Seeds man|TestForest|C|5.0 0.0 5.0|-|${H(0xa5)}|TBox_Rupee_Red`,
    "",
  ].join("\n"),
  "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "dungeon_shelves.txt": null, "shelf_flags.txt": "",
  "pot_looks.txt": "", "start_items.txt": "", "rando_stamp.txt": "seed 7\n", "spoiler.txt": "", "rando_hints.txt": "",
};

export default {
  "chest names: a chest of the game's Business Scrub Seed is shown by that name, its key in the seed's files kept": async (_game, assert) => {
    const f = shown(assert);
    assert.equal(f("Chest (Deku Seeds), room 3"), "Chest (Business Scrub Seed), room 3");
    assert.equal(f("Big chest (Deku Seeds)"), "Big chest (Business Scrub Seed)");
    assert.equal(f("Test Forest: Chest (Deku Seeds), by the Lost Woods exit -> Item_Hookshot"), "Test Forest: Chest (Business Scrub Seed), by the Lost Woods exit -> Item_Hookshot");
    for (const other of ["Chest (Deku Nuts), room 1", "The Deku Seeds man", "Pot", "Chest (red rupee)", "Shelf 2: Deku Seeds (30), 20 rupees", ""]) assert.equal(f(other), other);
  },
  "chest names: the Checks list and the spoiler show the new name; ids, flags and two of a name as before": async (_game, assert) => {
    shown(assert);
    const list = readChecks(FILES);
    assert.deepEqual(list.map((c) => c.name), ["Chest (Business Scrub Seed), room 3 #1", "Big chest (Business Scrub Seed)",
      "Chest (Business Scrub Seed), room 3 #2", "Chest (Deku Nuts), room 1", "The Deku Seeds man"]);
    assert.deepEqual(list.map((c) => c.id), [0xa1, 0xa2, 0xa3, 0xa4, 0xa5].map(H));
    assert.ok(list.slice(0, 4).every((c) => chestFlag(c) !== null), "still chests to the flags");
    const before = readChecks({ ...FILES, "checks.txt": FILES["checks.txt"].replace(/Deku Seeds\)/g, "Deku Nuts X)") });
    assert.deepEqual(list.map((c) => [c.id, c.rule, c.at, c.ages]), before.map((c) => [c.id, c.rule, c.at, c.ages]), "nothing but the words");
    // (review 12-23: the spoiler names a chest by its actor, its place and its items, never by its check's name, so its
    //  page needs no new words and gets none: a line of the real shape, and one with the old words in it, as written)
    const spoiler = "seed 7\n\nTest Forest\n  Obj_TBox_A_01          (1.0, 0.0, 1.0)            Item_ScrubBusinessSeed     -> Item_Hookshot\n  Chest (Deku Seeds) -> Item_Bomb";
    assert.equal(progressiveSpoiler(spoiler, false), spoiler);
    // (Progressive items on: only the items' names change, as before; this test's first form compared the whole text and
    //  was wrong about that)
    const on = progressiveSpoiler(spoiler, true)!;
    assert.equal(on, spoiler.replace("-> Item_Hookshot", "-> Progressive Hookshot"));
    assert.ok(spoilerBlocks(on).join("\n").includes("Chest (Deku Seeds) -> Item_Bomb"));
  },
  "KEYS FOUND in the tracker's Items tab names each dungeon as the keys' notices do, not by its folder's letters": async (_game, assert) => {
    const name = (tracker as unknown as { keyDungeonName?: (folder: string) => string }).keyDungeonName;
    assert.ok(typeof name === "function", "the Items tab writes \"Inside Ganon Castle\", \"Bottom Of The Well\", \"Inside Jabu Jabu Belly\" from the folders' names");
    assert.deepEqual(KEY_DUNGEONS.map((d) => name!(d)), KEY_DUNGEONS.map((d) => keyNotice(`Item_Dungeon_BossKey_${d}`).replace(/^Got: | Boss Key$/g, "")));
    assert.equal(name!("InsideGanonCastle"), "Ganon's Castle");
    assert.equal(name!("BottomOfTheWell"), "Bottom of the Well");
    assert.equal(name!("InsideJabuJabuBelly"), "Jabu-Jabu's Belly");
    assert.equal(name!("InsideTheDekuTree"), "Deku Tree");
    for (const d of KEY_DUNGEONS) assert.ok(!/^Inside |[a-z][A-Z]| Of | The /.test(name!(d)), `${d}: ${name!(d)}`);
  },
  "hints: a making's \"made without its hints\" goes where the entry asks, so one thrown away says nothing": async (_game, assert) => {
    const errors: string[] = [], told: string[] = [];
    const never = () => new Promise<string | null>(() => { /* never answers */ });
    const base = { v: 1 };
    const out = await withTexts(base, { stones: [["GOSSIP_TEST_01", "They say nothing."]], house: null },
      { wait: async () => { /* a frame */ }, fits: () => true, tell: (t: string) => told.push(t), read: never, error: (t: string) => errors.push(t) } as never);
    assert.equal(out, base);
    assert.equal(told.length, 1);
    assert.equal(errors.length, 1, "the error line handed over, not written");
    assert.match(errors[0], /^texts: .*: the seed is made without its hints$/);
  },
  "Jabu-Jabu's map, compass and keys are announced by the game's name, as every dungeon's": async (_game, assert) => {
    const J = "InsideJabuJabuBelly";
    assert.equal(dungeonWords(J), "Jabu-Jabu's Belly");
    assert.equal(keyWords(`Item_Dungeon_Map_${J}`), "You got the map of Jabu-Jabu's Belly!");
    assert.equal(keyWords(`Item_Dungeon_Compass_${J}`), "You got the compass of Jabu-Jabu's Belly!");
    assert.equal(keyLabel(`Item_Dungeon_Map_${J}`), "Jabu-Jabu's Belly Map");
    assert.equal(keyNotice(`Item_Dungeon_Compass_${J}`), "Got: Jabu-Jabu's Belly Compass");
    // (every dungeon folder the game has: flags.ts DUNGEON_FOLDERS; none said by its folder's letters)
    for (const d of ["InsideTheDekuTree", "DodongoCavern", J, "BottomOfTheWell", "ForestTemple", "FireTemple", "IceCavern", "WaterTemple", "ShadowTemple",
      "SpiritTemple", "GerudoTrainingGround", "InsideGanonCastle"]) {
      assert.ok(!/^Inside |[a-z][A-Z]/.test(dungeonWords(d)) && dungeonWords(d) !== d.replace(/([a-z])([A-Z])/g, "$1 $2"), `${d}: ${dungeonWords(d)}`);
    }
  },
} satisfies Tests;
