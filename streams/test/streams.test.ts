// @way2-check suite=manual needs=longshot why="runs in Longshot's own engine: streams/test/run_quickjs.py makes the throwaway mod"
// The differential check in Longshot's own engine (QuickJS), as `mod test` runs it. run_quickjs.py puts this file in a
// throwaway mod beside rng/, streams/ and the fixtures (each as a module) and runs it there.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { checkAll } from "../streams/test/check.ts";
import fixtures from "../streams/test/fixtures.ts";

const now = (): number => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

export default {
  "the streams give Python's outputs for every case of the fixtures": {
    fake: true, run: async (_game, assert) => {
      let all = 0;
      for (const [name, fx] of fixtures as [string, any][]) {
        const t = now();
        const res = checkAll(fx);
        all += res.compared;
        log.info(`[streams] ${name}: compared ${res.compared} against Python ${fx.python} in ${(now() - t).toFixed(0)} ms: ${res.bad.length ? "DIFFERENT" : "all the same"}`);
        log.info(`[streams] ${name}: ${JSON.stringify(res.by)}`);
        for (const b of res.bad) log.info(`[streams] ${b}`);
        assert.deepEqual(res.bad, []);
        if (name === "fixture.json") assert.ok(res.compared > 1000);
      }
      assert.ok(all > 0);
    },
  },
} satisfies Tests;
