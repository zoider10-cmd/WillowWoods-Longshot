// @way2-check suite=rules needs=none seconds=1 why="joining two table entries asks both: every joined way holds a way of each, by age too, and a child-only with an adult-only cannot be joined"
// both_ways and both_entries (logic/src/needs.ts) make the entry of a pot that asks two checks' rules at once.
import assert from "node:assert/strict";
import { both_entries, both_ways, type DEntry } from "../src/needs.ts";

type Way = Record<string, number>;
const holds = (w: Way, v: Way) => Object.entries(v).every(([k, l]) => w[k] >= l);
/** every way of `made` holds a way of x and a way of y, and each pair of ways is covered by some way of `made` */
function asksBoth(made: Way[], x: Way[], y: Way[], what: string) {
  for (const w of made) assert.ok(x.some(v => holds(w, v)) && y.some(v => holds(w, v)), `${what}: ${JSON.stringify(w)} holds no way of one of the two`);
  for (const p of x) for (const q of y) {
    const need: Way = { ...p };
    for (const [k, l] of Object.entries(q)) need[k] = Math.max(need[k] ?? 0, l);
    assert.ok(made.some(w => holds(need, w)), `${what}: ${JSON.stringify(p)} with ${JSON.stringify(q)} is lost`);
  }
}

// ways: both asked, the higher level kept, a covered way dropped, nothing asked joins to the other
const bow: Way = { Bow: 1 }, hook: Way = { "Progressive Hookshot": 1 }, long: Way = { "Progressive Hookshot": 2 }, bombs: Way = { "Bomb Bag": 1 };
assert.deepEqual(both_ways([bow], [hook]), [{ Bow: 1, "Progressive Hookshot": 1 }]);
assert.deepEqual(both_ways([hook], [long]), [long], "the higher level of an item");
assert.deepEqual(both_ways([long], [hook]), [long]);
assert.deepEqual(both_ways([{}], [bow, bombs]), [bow, bombs], "a check that asks nothing joins to the other's ways");
assert.deepEqual(both_ways([bow, bombs], [bow]), [bow], "a way another covers is dropped: Bow, and Bow with bombs");
assert.deepEqual(both_ways([], [bow]), [], "no way of one: no way of both");
assert.deepEqual(both_ways([bow], []), []);
asksBoth(both_ways([bow, bombs], [hook, { Bow: 1, "Dins Fire": 1 }]), [bow, bombs], [hook, { Bow: 1, "Dins Fire": 1 }], "two by two");
{   // an equal pair is kept once
  const twice = both_ways([bow, bow], [hook]);
  assert.equal(twice.length, 1);
}

// entries
const x: DEntry = [[bow], null, [{ Slingshot: 1 }], null], y: DEntry = [[hook], null, [], null];
const made = both_entries(x, y);
assert.ok(made);
assert.notDeepEqual(made, x, "the join is not the first entry alone");
assert.notDeepEqual(made, y);
asksBoth(made[0], x[0], y[0], "ways");
assert.deepEqual(made[2], [], "a child cannot do one of the two: not at that age");
assert.equal(made[1], null);
assert.equal(made[3], null);
assert.deepEqual(both_entries(y, x)![0], made[0]);
// a child's list on one side only: not joinable
assert.equal(both_entries([[bow], null, [bow], null], [[hook], null, null, null]), null);
assert.equal(both_entries([[bow], null, null, [bow]], [[hook], null, null, null]), null);
// an adult's list on both
assert.deepEqual(both_entries([[bow], null, null, [bow]], [[hook], null, null, [bombs]])![3], [{ Bow: 1, "Bomb Bag": 1 }]);
// no way at all left
assert.equal(both_entries([[], null, null, null], [[hook], null, null, null]), null);
// by age: each age joined with itself
const byAgeX: DEntry = [[bow], { child: [{ Slingshot: 1 }], adult: [bow], both: [{ Slingshot: 1, Bow: 1 }] }, null, null];
const byAgeY: DEntry = [[hook], { child: [], adult: [hook], both: [hook] }, null, null];
const aged = both_entries(byAgeX, byAgeY)!;
assert.deepEqual(aged[1], { child: [], adult: [{ Bow: 1, "Progressive Hookshot": 1 }], both: [{ Slingshot: 1, Bow: 1, "Progressive Hookshot": 1 }] });
// a child-only check with an adult-only check: no age is left
assert.equal(both_entries([[bow], { child: [bow], adult: [], both: [] }, null, null], [[hook], { child: [], adult: [hook], both: [] }, null, null]), null);
// by age on one side only: not joinable
assert.equal(both_entries(byAgeX, x), null);
console.log("pot_join: ok");
