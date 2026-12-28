// @way2-check suite=rules needs=none seconds=1 why="the Tracker's rule lines for keys, tokens and long routes"
// node --experimental-transform-types hints/test/tracker68.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { Either, FS, PyMap } from "../../logic/src/py.ts";
import { giftHash } from "../../logic/src/needs.ts";
import { Consts } from "../src/consts.ts";
import { fitRule, ruleLine, trackerRules } from "../src/tracker.ts";

test("Shuffled hearts and ending gifts use the actual door's Boss Key", () => {
  const fire = "FireTemple", water = "WaterTemple", forest = "ForestTemple";
  const ending = giftHash("fire"), key = (d: string) => "BK@" + d;
  const C = new Consts({
    BOSS_KEY: "BK", BOTTLE: "bottle", STORY_GIFTS: new Map(), SONGS: [], GIFTS: [], AFTER_WATER: [],
    SUN_ARROWS: "sun", BOSS_HEARTS: new Map([[fire, ["fire", ""]]]), AGE_NEVER: [], GIFT_PLACES: new Map(),
  });
  const base = new FS(["other"]);
  const { rows, tneeds } = trackerRules(C, {
    needs: new PyMap([["volvagia", base.or([key(water)])], ["morpha", base.or([key(fire)])],
      ["phantom", base], [ending, base], ["sun", base]]),
    gives: new PyMap(), owners: new PyMap([["a", fire], ["b", water], ["c", forest]]),
    skullDrops: new PyMap([["a", "BK"], ["b", "BK"], ["c", "BK"]]), potDrops: new PyMap(),
    fights: new PyMap([[fire, water], [water, fire], [forest, forest]]),
    bosses: new PyMap([["volvagia", fire], ["morpha", water], ["phantom", forest]]),
    gifts: new PyMap(), shelves: [], soil: new Set(), took: [], pots: [], pieces: ["volvagia", "morpha", "phantom"],
    skullAsks: () => null, heartAsks: () => null,
  });
  const actual = [...rows.piece.map(([, r]) => r), tneeds.get(ending), tneeds.get("sun")];
  assert.deepEqual(actual.map(r => (r as FS).a), [water, fire, forest, water, fire].map(d => base.or([key(d)]).a));
});

test("Spirit chests keep the Hookshot option when longer variants crowd it out", () => {
  const ways = ("BB,BM,RQ,FO,K9/SL,BB,RQ,FO,K9/BB,BM,RQ,FO,MW,K9/SL,BB,RQ,FO,MW,K9/" +
    "BB,BM,BW,RQ,FO,FA,K9/SL,BB,BW,RQ,FO,FA,K9/BB,BM,BW,RQ,FO,MW,FA,K9/SL,BB,BW,RQ,FO,MW,FA,K9/" +
    "BB,SG,GB,RQ,FO,MW,BC,K9/BB,SG,GB,RQ,FO,MW,HS,K9").split("/").map(w => new FS(w.split(",")));
  const codes = new Map(ways.flatMap(w => w.a.map(k => [k, k] as const)));
  const C = new Consts({ CHECK_CODES: codes, CHECK_NEED: 191, DUNGEON_FOLDERS: [], SMALL_KEY: "SK", BOSS_KEY: "BK" });
  const result = fitRule(C, new Either(ways));
  assert.ok(result instanceof Either);
  assert.ok(ruleLine(C, result).length <= 191);
  for (const w of ways) assert.ok(result.ways.some(k => w.sup(k)), "lost route " + w.a.join(","));
});

test("An overflowing line keeps its existing shortcut when only a redundant route was lost", () => {
  // The tracker recognizes LT + HB + LS as a shortcut group. Keep it even
  // when a shorter route exists, if the original export lost no distinct way.
  const ways = ["BB,HS,RQ", "BB,HS,RQ,LT,HB,LS", "BB,HS,RQ,LT,HB,LS,MW"].map(w => new FS(w.split(",")));
  const codes = new Map(ways.flatMap(w => w.a.map(k => [k, k] as const)));
  const C = new Consts({ CHECK_CODES: codes, CHECK_NEED: 26, DUNGEON_FOLDERS: [], SMALL_KEY: "SK", BOSS_KEY: "BK" });
  const result = fitRule(C, new Either(ways));
  assert.deepEqual(result instanceof Either ? result.ways : [result], ways.slice(0, 2));
});
