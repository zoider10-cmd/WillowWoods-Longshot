import type { Tests } from "longshot/testing";
import { fixesOf, NONE, said, waitVerdict, WAIT_IN_PLAY } from "../src/choose.ts";

export default {
  "a seed's fixes.json read as each fix on or off, the pots' and steps' with their data": (game, assert) => {
    assert.deepEqual(fixesOf(null), NONE, "no file: every fix off");
    assert.deepEqual(fixesOf([1]), NONE);
    const f = fixesOf({ crawl: true, scarecrow: false, tunics: true, pots: { Market: ["a", "b"], Bad: [1] }, steps: { bridge: 2, medallions: 4, gate: false } });
    assert.equal(f.crawl, true);
    assert.equal(f.tunics, true);
    assert.deepEqual(f.pots, { Market: ["a", "b"] }, "a folder whose ids are not text is left out");
    assert.deepEqual(f.steps, { bridge: 2, medallions: 4, gate: false });
    assert.equal(said(f), "crawl faster, pots come back, story steps, young Link's tunics");
  },
  "pots with none listed and steps with neither on are off": (game, assert) => {
    const f = fixesOf({ pots: {}, steps: { bridge: 0, gate: false }, crawl: "yes" });
    assert.equal(f.pots, null);
    assert.equal(f.steps, null);
    assert.equal(f.crawl, false, "only true is on");
    assert.equal(said(f), "none");
  },
  "the seed mod is waited for at the title, not once Link plays": (game, assert) => {
    assert.equal(waitVerdict(true, 0), "running");
    assert.equal(waitVerdict(false, 0), null);
    assert.equal(waitVerdict(false, WAIT_IN_PLAY), "gave up");
  },
} satisfies Tests;
