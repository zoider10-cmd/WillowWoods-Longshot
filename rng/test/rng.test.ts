// @way2-check suite=manual needs=longshot why="runs in Longshot's own engine: rng/test/run_quickjs.py makes the throwaway mod"
// The differential check in Longshot's own engine (QuickJS), as `mod test` runs it. run_quickjs.py puts this file
// in a throwaway mod beside random.ts, check.ts and fixture.ts (the fixture as a module) and runs it there.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { checkAll, bench, type Fixture } from "../rng/test/check.ts";
import fixture from "../rng/test/fixture.ts";

const now = (): number => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

export default {
  "PyRandom gives CPython's outputs for every seed and method of the fixture": {
    fake: true, run: async (_game, assert) => {
      const t = now();
      const res = checkAll(fixture as Fixture);
      log.info(`[rng] compared ${res.compared} outputs against Python ${(fixture as Fixture).python} in ${(now() - t).toFixed(0)} ms: ${res.bad.length ? "DIFFERENT" : "all the same"}`);
      for (const b of res.bad) log.info(`[rng] ${b}`);
      assert.deepEqual(res.bad, []);
      assert.ok(res.compared > 12000);
    },
  },
  "speed in QuickJS": {
    fake: true, run: async () => {
      for (const [what, ms] of bench(now)) log.info(`[rng-bench] ${what}: ${ms.toFixed(1)} ms`);
    },
  },
} satisfies Tests;
