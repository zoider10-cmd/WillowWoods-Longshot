// The tracker's logic pass works a rule out once a pass (checkspage.tsx logicOnce): what it answers is what inLogic
// answers for every check, whatever is held, on a made seed, a No Logic seed and seeds with shuffled entrances. (What
// the running page shows when the rules' inputs move in the middle of a pass: logicpass.test.ts.)

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { madeSeed } from "./checks.test.ts";
import { keepRefWorld, refWorld as world } from "./worldref.ts";
import { readTestVariants } from "./rules.ts";
import { readChecks, type Check } from "../src/checks.ts";
import { inLogic, LOGIC_ITEMS, type Have, type Logic } from "../src/rules.ts";
import { logicOnce, remake } from "../src/checkspage.tsx";
import { cutSettings } from "../src/fixed.ts";
import { giftsFor } from "../src/gifts.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";
import { setFrameWait } from "../src/seedjobs.ts";

// what is held: nothing, everything, and every second and every third of the rules' items; the keys none, some or all
const HOLDS: [string, Have][] = [
  ["nothing", { count: () => 0, keys: () => ({ got: 0, all: 2 }) }],
  ["everything", { count: () => 100, keys: () => ({ got: 2, all: 2 }) }],
  ["every second item", { count: (i) => (LOGIC_ITEMS.indexOf(i) % 2 ? 1 : 0), keys: () => ({ got: 1, all: 2 }) }],
  ["every third item", { count: (i) => (LOGIC_ITEMS.indexOf(i) % 3 ? 0 : 1), keys: () => ({ got: 2, all: 2 }) }],
];
const TEMPLES = [new Set<string>(), new Set(["ForestTemple", "ShadowTemple"])];
const PASSES = HOLDS.length * TEMPLES.length * 3;

/** Every check of a seed, in every state of what is held: logicOnce's answer is inLogic's, and inLogic ran once a rule
 *  (with its wait) a pass, and once each check that is worked out by itself. */
function same(seed: string, checks: readonly Check[], assert: { ok(v: unknown, m?: string): void; equal(a: unknown, b: unknown, m?: string): void; deepEqual(a: unknown, b: unknown, m?: string): void }): { rules: number; own: number } {
  let worked = 0, asked = 0;
  for (const [name, have] of HOLDS) for (const done of TEMPLES) for (const nocturne of [null, true, false]) {
    const seen = new Map<string, Logic>();
    for (const c of checks) {
      const want = inLogic(c.rule, c.after, have, done, c.folder, c.id, nocturne);
      const got = logicOnce(seen, c, () => { worked++; return inLogic(c.rule, c.after, have, done, c.folder, c.id, nocturne); });
      asked++;
      assert.deepEqual(got, want, `${seed}: ${c.area}: ${c.name} holding ${name}`);
    }
  }
  // (each pass: once a rule with its wait, and once each check of Kakariko's and each with no rule)
  const own = checks.filter((c) => !c.rule || c.folder === "KakarikoVillage");
  const rules = new Set(checks.filter((c) => !own.includes(c)).map((c) => `${c.rule}|${(c.after ?? []).join(",")}`)).size;
  log.info(`[measure] ${seed}: ${checks.length} checks: ${rules} rules with their waits, ${own.length} checks worked out each; inLogic ran ${worked} times for ${asked} answers in ${PASSES} passes`);
  assert.equal(worked, PASSES * (rules + own.length), `${seed}: once a rule a pass`);
  return { rules, own: own.length };
}

const tests: Tests = {
  "pure: a rule worked out once a pass answers as inLogic does for every check of a made seed, whatever is held": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const page = await madeSeed(game, 31);
      const checks: Check[] = readChecks(page.files);
      assert.ok(checks.length > 300, `${checks.length} checks`);
      const { rules, own } = same("the made seed 31", checks, assert);
      assert.ok(rules + own < checks.length * 0.6, `${rules + own} of ${checks.length} worked out a pass`);
      // Kakariko's two rain chests answer by their own id (bug 131): never another check's answer
      const kak = checks.filter((c) => c.folder === "KakarikoVillage");
      assert.ok(kak.length > 0, "Kakariko's checks");
      const seen = new Map<string, Logic>();
      let ran = 0;
      for (const c of kak) logicOnce(seen, c, () => { ran++; return { state: "in", words: "In logic" }; });
      assert.equal(ran, kak.length, "each of Kakariko's worked out");
    },
  },

  "pure: checks of one rule that wait for different temples are worked out apart (no made seed has two such)": {
    fake: true, run: async (_game, assert) => {
      // one rule's words, held; the waits: none, the Forest Temple, the Fire Temple, the Forest Temple again, both
      const rule = "-", waits: (string[] | undefined)[] = [undefined, ["ForestTemple"], ["FireTemple"], ["ForestTemple"], ["ForestTemple", "FireTemple"], []];
      const have: Have = { count: () => 1, keys: () => ({ got: 1, all: 1 }) };
      for (const done of [new Set<string>(), new Set(["ForestTemple"]), new Set(["ForestTemple", "FireTemple"])]) {
        const seen = new Map<string, Logic>();
        let worked = 0;
        const got = waits.map((after) => logicOnce(seen, { rule, after }, () => { worked++; return inLogic(rule, after, have, done); }));
        const want = waits.map((after) => inLogic(rule, after, have, done));
        assert.deepEqual(got, want, `with ${[...done].join(", ") || "no temple"} done`);
        assert.equal(worked, 4, "once each wait: none (said two ways), the Forest Temple, the Fire Temple, both");
      }
      assert.notDeepEqual(inLogic(rule, ["ForestTemple"], have, new Set()), inLogic(rule, ["FireTemple"], have, new Set()), "the two waits answer apart");
    },
  },

  "pure: a rule worked out once a pass answers as inLogic does on a No Logic seed and on seeds with shuffled entrances": {
    fake: true, timeout: 180000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      setFrameWait(() => game.frames(1));
      await readTestVariants();
      keepRefWorld();
      // (the dungeons' entrances: 3 child and adult each among their own, 4 all mixed; No Logic with its own mix)
      const seeds: [string, number, Record<string, number | string>][] = [
        ["No Logic, seed 85034", 85034, { ...cutSettings(NEW_PLACEMENT, true) }],
        ["No Logic with the doors as they were, seed 85047", 85047, { ...cutSettings(NEW_PLACEMENT, true), rando_entrances: 0, rando_boss_shuffle: 0 }],
        ["entrances shuffled (both ages, bosses too), seed 85234", 85234, { ...cutSettings(NEW_PLACEMENT, false), rando_entrances: 3, rando_boss_shuffle: 1 }],
        ["entrances mixed, seed 85235", 85235, { ...cutSettings(NEW_PLACEMENT, false), rando_entrances: 4, rando_boss_shuffle: 1 }],
      ];
      for (const [name, seed, settings] of seeds) {
        const gifts = giftsFor(settings).map(({ key, item }) => ({ key, item }));
        const files = await remake({ seed, settings, gifts, placement: NEW_PLACEMENT });
        const checks = readChecks(files);
        assert.ok(checks.length > 300, `${name}: ${checks.length} checks`);
        log.info(`[measure] ${name}: rando_no_logic ${settings.rando_no_logic}, rando_entrances ${settings.rando_entrances}; ${checks.filter((c) => c.rule && !c.rule.startsWith("?")).length} checks with a rule, ${new Set(checks.map((c) => c.rule)).size} rules' words`);
        same(name, checks, assert);
      }
    },
  },
};

export default tests;
