// @way2-check suite=manual needs=longshot why="runs in Longshot's own engine: hints/test/run_quickjs.py --unit (no dump, no game data)"
// Unit checks that no real seed reaches, in Longshot's QuickJS (run_quickjs.py --unit: no dump, no game data).
//
// hint_part's tie-break: two parts at the same distance from a check (no seed of the 32 has one; the cold check of
// 9b846e6, point 3). The answers are Python's own: hint_part and HINT_PARTS cut out of the frozen rando_seed.py
// (ef7532a2) by ast and run on these made-up places (the positions and reaches below are made up, no game data).
// And the Tracker's rules stop, as Python does, on a shelf with no rule (Python: needs[h], a KeyError).

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { PyMap } from "../logic/src/py.ts";
import { Consts } from "../hints/src/consts.ts";
import { hintPart, type Part, type Pos } from "../hints/src/hints.ts";
import { trackerRules } from "../hints/src/tracker.ts";

const C = new Consts({
  HINT_PARTS: new PyMap<string>([["LakeHylia", "Lake Hylia"], ["LonLonRanch", "Lon Lon Ranch"], ["TimeTemple", "Temple of Time"]]),
  BOSS_KEY: "BossKey", BOTTLE: "Bottle", SUN_ARROWS: "0", CHECK_NEED: 64,
  STORY_GIFTS: new PyMap<string[]>(), SONGS: [], GIFTS: [], AFTER_WATER: [], DEKU_STORY: [],
  BOSS_HEARTS: new PyMap<[string, string]>(), AGE_NEVER: [], GIFT_PLACES: new PyMap<unknown>(),
});

// (the check's place, the area's parts, Python's hint_part("Area", pos, parts))
const PART_CASES: Array<[Pos, Part[], string]> = [
  [[0, 0, 0], [[[3, 0, 4], 10, "Zora"], [[-3, 0, -4], 10, "LakeHylia"]], "Area/LakeHylia"],         // (a tie: the smaller name)
  [[0, 0, 0], [[[4, 0, 3], 10, "TimeTemple"], [[-3, 0, 4], 10, "LonLonRanch"]], "Area/LonLonRanch"],
  [[0, 0, 0], [[[0, 0, 5], 10, "Alpha"], [[5, 0, 0], 10, "TimeTemple"]], "Area"],                   // (the smaller is no part of HINT_PARTS)
  [[102.0, 0, -24.0], [[[100.5, 0, -20.9], 60, "TimeTemple"], [[103.6, 0, -28.0], 60, "TimeTemple"]], "Area/TimeTemple"],   // (two of one name, as Market has)
  [[1.5, 9, -2.25], [[[2.2, 0, -2.15], 5, "TimeTemple"], [[0.8, 0, -2.35], 5, "LakeHylia"]], "Area/LakeHylia"],
  [[0, 0, 0], [[[0, 0, 10], 10, "LakeHylia"], [[0, 0, 11], 20, "Zed"]], "Area"],                    // (at its reach is outside)
  [[0, 0, 0], [[[6, 0, 8], 20, "LonLonRanch"], [[-8, 0, 6], 20, "LakeHylia"], [[10, 0, 0], 20, "Alpha"]], "Area"],   // (three tied)
];

export default {
  "hint_part: two parts at one distance, as Python": {
    fake: true, run: async (_game, assert) => {
      const got = PART_CASES.map(([pos, parts]) => hintPart(C, "Area", pos, parts));
      log.info(`[hints] unit: hint_part ${got.filter((g, i) => g === PART_CASES[i][2]).length} of ${PART_CASES.length} as Python`);
      assert.deepEqual(got, PART_CASES.map((c) => c[2]));
    },
  },
  "the Tracker's rules stop on a shelf with no rule, as Python (KeyError)": {
    fake: true, run: async (_game, assert) => {
      const none = new PyMap<string>();
      const x = {
        needs: new PyMap<null>(), gives: new PyMap<string>([["aa", "Item"]]), owners: none, skullDrops: none, potDrops: none,
        fights: none, bosses: none, gifts: new PyMap<string>([["aa", "shelf"]]), shelves: ["aa"], soil: new Set<string>(),
        took: [], pots: [], pieces: [], skullAsks: () => null, heartAsks: () => null,
      };
      let said = "";
      try {
        trackerRules(C, x);
      } catch (e) {
        said = (e as Error).message;
      }
      log.info(`[hints] unit: a shelf with no rule: ${said || "no error"}`);
      assert.ok(said.includes("shelf aa has no rule"));
    },
  },
} satisfies Tests;
