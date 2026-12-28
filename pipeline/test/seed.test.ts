// @way2-check suite=manual needs=longshot why="runs in Longshot's own engine: pipeline/test/run_quickjs.py makes the throwaway mod"
// The whole-seed check in Longshot's own engine (QuickJS), as `mod test` runs it: run_quickjs.py puts this file in a
// throwaway mod beside rng/, logic/src/, place/src/, hints/src/, streams/, pipeline/src/, check.ts and one seed's
// fixture (slim.ts's, as a module). The seed is made twice (the first run warms the engine); both runs' times logged.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { checkRecord } from "../pipeline/test/check.ts";
import fixture from "../pipeline/test/fixture.ts";

const now = (): number => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

export default {
  "makeSeed gives Python's seed from the options file and the world": {
    fake: true, run: async (_game, assert) => {
      const fx = fixture as any;
      for (let run = 1; run <= 2; run++) {
        const r = checkRecord(fx.rec, fx.world, fx.tables, now, true);
        log.info(`[seed] run ${run}: ${r.line}`);
        log.info(`[seed-ms] ${JSON.stringify({ run, ...Object.fromEntries(Object.entries(r.ms).map(([k, v]) => [k, Math.round(v)])) })}`);
        for (const p of r.problems.slice(0, 10)) log.info(`[seed]   ${p}`);
        assert.ok(r.ok);
      }
    },
  },
} satisfies Tests;
