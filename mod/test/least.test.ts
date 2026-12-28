// The cost tests' way of measuring on a loaded PC (test/least.ts): the least of a few runs, the limits unchanged.
import type { Tests } from "longshot/testing";
import { leastCost, leastOf, withNeighbours } from "./least.ts";

export default {
  "pure: a cost limit on a loaded PC is asked of the least of a few runs of the same step: runs under the limit settle it, work over the limit in every run stays over, each number has its own least, every run is told": {
    fake: true, run: async (_game, assert) => {
      const said: string[] = [];
      const play = async (samples: { a: number; b: number }[], limits = { a: 4, b: 3 }, most?: number) => {
        let ran = 0;
        const got = await leastOf("a step", limits, async (run) => { assert.equal(run, ran); return samples[ran++]; }, most, (t) => said.push(t));
        return { ...got, ran };
      };
      // under every limit at once: one run, no more
      let r = await play([{ a: 3.9, b: 2 }, { a: 1, b: 1 }]);
      assert.deepEqual([r.ran, r.cost], [1, { a: 3.9, b: 2 }]);
      // the PC's load on the first run only: the second settles it
      r = await play([{ a: 8.34, b: 2 }, { a: 3.5, b: 2 }, { a: 1, b: 1 }]);
      assert.deepEqual([r.ran, r.cost], [2, { a: 3.5, b: 2 }]);
      assert.deepEqual(r.runs, [{ a: 8.34, b: 2 }, { a: 3.5, b: 2 }], "every sample kept");
      // work that really grew: over in all three, the least is over, and no fourth run is made
      r = await play([{ a: 7.1, b: 2 }, { a: 6.8, b: 2 }, { a: 7.4, b: 2 }, { a: 1, b: 1 }]);
      assert.deepEqual([r.ran, r.cost], [3, { a: 6.8, b: 2 }]);
      assert.ok(!(r.cost.a < 4), "the caller's assertion fails");
      // the limit itself is not under the limit (the callers assert `<`)
      r = await play([{ a: 4, b: 3 }, { a: 4, b: 2 }, { a: 4, b: 2 }]);
      assert.deepEqual([r.ran, r.cost], [3, { a: 4, b: 2 }]);
      // each number its own least: one over in the first run, the other in the second
      r = await play([{ a: 9, b: 2 }, { a: 3, b: 16 }, { a: 1, b: 1 }]);
      assert.deepEqual([r.ran, r.cost], [2, { a: 3, b: 2 }]);
      // a number that is no number is never under a limit
      r = await play([{ a: NaN, b: 2 }, { a: 1, b: 2 }, { a: 1, b: 2 }]);
      assert.equal(r.ran, 3);
      assert.ok(Number.isNaN(r.cost.a) && !(r.cost.a < 4));
      // no limit (a debug build's engine: the number is only logged): never run again for it
      r = await play([{ a: 50, b: 2 }, { a: 1, b: 1 }], { a: Infinity, b: 3 });
      assert.deepEqual([r.ran, r.cost], [1, { a: 50, b: 2 }]);
      // the number of runs is the caller's
      r = await play([{ a: 9, b: 2 }, { a: 9, b: 2 }, { a: 9, b: 2 }, { a: 9, b: 2 }, { a: 9, b: 2 }, { a: 1, b: 1 }], { a: 4, b: 3 }, 5);
      assert.equal(r.ran, 5);
      // a limit that comes down with the runs (the PC's speed measured beside each): asked after every run
      let ran = 0, scale = 1.8;
      const down = await leastOf("a step", () => ({ a: 4 * scale }), async () => { scale = [1.2, 1.0, 1.0][ran]; return { a: [5.5, 4.4, 3.9][ran++] }; }, 3, () => undefined);
      assert.deepEqual([ran, down.cost], [3, { a: 3.9 }], "4.4 is under the first run's limit (4.8) and not under the second's (4.0): not settled by it");
      // every run said, with its sample, the least so far and the limit
      assert.equal(said.length, 1 + 2 + 3 + 3 + 2 + 3 + 1 + 5);
      assert.match(said[1], /^\[measure\] a step, run 1 of at most 3: a 8\.34 \(least of the runs 8\.34, limit 4\.00\), b 2\.00 \(least of the runs 2\.00, limit 3\.00\); not under its limit: a: run again$/);
      assert.match(said[2], /run 2 of at most 3: a 3\.50 \(least of the runs 3\.50, limit 4\.00\).*; under every limit$/);
      assert.match(said[5], /run 3 of at most 3: a 7\.40 \(least of the runs 6\.80, limit 4\.00\).*not under its limit: a: no run left$/);
    },
  },

  "pure: a row of frame times over a few runs: each frame's least, its busiest frame held to the limit; one run alone is its busiest frame; a frame busy in every run is never lost, a place earlier or later in another run either": {
    fake: true, run: async (_game, assert) => {
      // one run: the row's busiest place, as a single sample was always held
      assert.equal(leastCost([[1, 3.5, 2, 1]]), 3.5);
      assert.equal(leastCost([7]), 7);
      assert.ok(Number.isNaN(leastCost([])));
      // the PC's load on another frame in each run: no frame is busy in both, the work's own busiest is left
      assert.equal(leastCost([[3, 1, 1, 1, 9, 1, 1, 1, 2], [3, 1, 1, 1, 1, 1, 1, 8, 2]]), 3);
      // a frame busy in every run: its least
      assert.equal(leastCost([[3, 1, 1, 1, 9, 1, 1, 1, 2], [3, 1, 1, 1, 8.5, 1, 1, 1, 2], [3, 1, 1, 1, 8.7, 1, 1, 1, 2]]), 8.5);
      // the work doubled in every run: twice the cost, whatever the load did elsewhere
      const runs = [[3, 1, 2.5, 1, 6, 1], [3.4, 1, 2.9, 5, 1, 1], [3.1, 4, 2.5, 1, 1, 1]];
      assert.equal(leastCost(runs), 3);
      assert.equal(leastCost(runs.map((r) => r.map((v) => 2 * v))), 6);
      // the same busy frame one place later in another run, or two: not lost (each place counts with its neighbours)
      assert.deepEqual(withNeighbours([1, 9, 1, 1, 2]), [9, 9, 9, 2, 2]);
      assert.equal(leastCost([[1, 1, 9, 1, 1, 1], [1, 1, 1, 9, 1, 1]]), 9);
      assert.equal(leastCost([[1, 1, 9, 1, 1, 1], [1, 1, 1, 1, 9, 1]]), 9);
      assert.equal(leastCost([[1, 9, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 9, 1]]), 1, "four places apart: two events, each the load's");
      // a run with more places than the others: the places only it has count as they are
      assert.equal(leastCost([[1, 1, 1], [1, 1, 1, 1, 7]]), 7);
      // a row through leastOf: run again while its busiest least is not under the limit
      let ran = 0;
      const rows = [[3, 1, 9, 1, 1, 1, 1], [3.2, 1, 1, 1, 1, 6, 1], [9, 9, 9, 9, 9, 9, 9]];
      const r = await leastOf("rows", { frames: 4, slice: 3 }, async () => ({ frames: rows[ran++], slice: 2 }), 3, () => undefined);
      assert.deepEqual([ran, r.cost], [2, { frames: 3.2, slice: 2 }], "(the first frame with its neighbour: 3 and 3.2, the least; its neighbour with it: 9 and 3.2)");
    },
  },
} satisfies Tests;
