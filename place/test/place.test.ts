// @way2-check suite=manual needs=longshot why="runs in Longshot's own engine: place/test/run_quickjs.py makes the throwaway mod"
// The check in Longshot's own engine (QuickJS), as `mod test` runs it: run_quickjs.py puts this file in a throwaway mod
// beside rng/, logic/src/, place/src/, check.ts and one seed's fixture (slim.ts's, as a module) and runs it there.
// The seed is checked twice (the first run warms the engine), and both runs' times are logged.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { decode } from "../logic/src/py.ts";
import { checkSeed } from "../place/test/check.ts";
import fixture from "../place/test/fixture.ts";

const now = (): number => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

export default {
  "makeNeeds, prepare and place give Python's placement": {
    fake: true, run: async (_game, assert) => {
      const fx = fixture as any;
      const consts: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(fx.consts as Record<string, unknown>)) consts[k] = decode(v);
      for (let run = 1; run <= 2; run++) {
        const r = checkSeed(consts, fx.tables, fx.dump, now);
        log.info(`[place] run ${run}: ${r.line}`);
        log.info(`[place-ms] ${JSON.stringify({ run, ...r.ms })}`);
        for (const p of r.problems) log.info(`[place]   ${p}`);
        assert.ok(r.ok);
      }
    },
  },
} satisfies Tests;
