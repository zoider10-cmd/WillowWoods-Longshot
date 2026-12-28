// The Seed number's Random pick (src/seedpick.ts), with no game: the number made, the tests' draws, and when a number is
// picked again at a start. The pick in the game's flow is in test/seedrandom.test.ts.

import type { Tests } from "longshot/testing";
import { SEED_MAX } from "../src/fixed.ts";
import { RANDOM, choiceOf, drawsFrom, pickSeedNumber, pickedNotice, repickAtStart } from "../src/seedpick.ts";

const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };

export default {
  "Random pick: 1 to the row's max, never 0, from any draw": async (_game, assert) => {
    assert.equal(RANDOM, 0);
    assert.equal(pickSeedNumber(seq(0)), 1, "the lowest draw is 1, not 0 (Random)");
    assert.equal(pickSeedNumber(seq(1 - 2 ** -53)), SEED_MAX, "the highest draw is the row's max");
    assert.equal(pickSeedNumber(seq(0.5)), 1 + Math.floor(0.5 * SEED_MAX));
    // (a draw outside [0, 1) is not used: the next one is)
    assert.equal(pickSeedNumber(seq(1, -0.1, NaN, Infinity, 0.25)), 1 + Math.floor(0.25 * SEED_MAX));
    // (no usable draw: the clock's milliseconds, still 1 to max and never 0)
    assert.equal(pickSeedNumber(seq(NaN), undefined, () => 0), 1);
    assert.equal(pickSeedNumber(seq(2), undefined, () => SEED_MAX), 1);
    let x = 7;
    const lcg = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32; };
    for (let k = 0; k < 20000; k++) {
      const n = pickSeedNumber(lcg);
      if (!(Number.isSafeInteger(n) && n >= 1 && n <= SEED_MAX)) assert.ok(false, `picked ${n}`);
    }
  },

  "Random pick: a number refused (the stored seed's) is drawn again": async (_game, assert) => {
    const stored = 1 + Math.floor(0.5 * SEED_MAX);
    assert.equal(pickSeedNumber(seq(0.5, 0.5, 0.75), (n) => n === stored), 1 + Math.floor(0.75 * SEED_MAX));
    assert.equal(pickSeedNumber(seq(NaN), (n) => n === 5, () => 4), 6);
  },

  "Random pick: the tests' draws are used in turn, then the fallback": async (_game, assert) => {
    const d = drawsFrom(" 0.5, 0 ,0.75", () => 0.125);
    assert.deepEqual([d(), d(), d(), d(), d()], [0.5, 0, 0.75, 0.125, 0.125]);
    const e = drawsFrom("", () => 0.3);
    assert.equal(e(), 0.3);
  },

  "Random pick: the notice is the approved wording": async (_game, assert) => {
    assert.equal(pickedNotice(123456789), "Seed number 123456789 picked. Share it with the Seed ID in the tracker's Seed tab.");
  },

  "Random pick: at a start, only a number the mod picked, with the player's settings changed, goes back to Random": async (_game, assert) => {
    const base = { wanted: 900, picked: 900, appliedSeed: 900, madeChoice: choiceOf(false, "7111"), madeStamp: "s1",
      choice: choiceOf(false, "7111"), stamp: "s1", settingsError: false };
    assert.equal(repickAtStart(base), false, "nothing changed: restart + New Game keeps the number, a save keeps its seed");
    assert.equal(repickAtStart({ ...base, choice: choiceOf(false, "7112"), stamp: "s2" }), true, "a picked number, settings changed");
    assert.equal(repickAtStart({ ...base, choice: choiceOf(true, "7111"), stamp: "s2" }), true, "No Logic turned on is a change");
    assert.equal(repickAtStart({ ...base, stamp: "s2" }), false, "the stamp alone (a mod update's fixed settings): kept");
    assert.equal(repickAtStart({ ...base, picked: 0, choice: choiceOf(false, "7112"), stamp: "s2" }), false, "a typed number is never re-picked");
    assert.equal(repickAtStart({ ...base, picked: 901, wanted: 900, choice: choiceOf(false, "7112") }), false, "a typed number is never re-picked");
    assert.equal(repickAtStart({ ...base, wanted: 5, choice: choiceOf(false, "7112") }), false, "another number wanted: not the seed in force's");
    assert.equal(repickAtStart({ ...base, appliedSeed: null, choice: choiceOf(false, "7112") }), false, "no seed in force");
    assert.equal(repickAtStart({ ...base, wanted: 0, picked: 0, appliedSeed: 900 }), false, "already Random");
    assert.equal(repickAtStart({ ...base, choice: null, settingsError: true, stamp: "" }), false, "settings the maker refuses: the seed in force kept");
    assert.equal(repickAtStart({ ...base, madeChoice: undefined, stamp: "s2" }), true, "a plan without its choice: by its stamp");
    assert.equal(repickAtStart({ ...base, madeChoice: undefined }), false);
  },
} satisfies Tests;
