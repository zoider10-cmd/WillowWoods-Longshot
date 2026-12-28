// The save's list of the checks paid, and what it finds after a load (src/paidchecks.ts): pure.
import type { Tests } from "longshot/testing";
import { PaidChecks } from "../src/paidchecks.ts";

export default {
  "paid checks: pure: a check of this very moment is no lost one; one list written a load, and one a payment": (_game, assert) => {
    const done = new Set(["a", "b"]), kept: string[][] = [], lost: string[] = [];
    let store: unknown = ["a"];
    const p = new PaidChecks({ ids: ["a", "b", "c", "d"], done: (id) => done.has(id), pending: () => false, load: () => store,
      keep: (v) => { kept.push(v); store = v; }, lost: (id) => lost.push(id), log: () => {} });
    done.add("c");            // (taken now: its flag is up a moment before `checked`)
    p.step(1); p.checked("c");
    for (let i = 0; i < 300; i++) p.step(1);
    assert.deepEqual([lost, kept], [["b"], []]);
    p.mark("b"); p.mark("b"); p.mark("c"); p.mark("not followed");
    assert.deepEqual(kept.map((v) => v.join("")), ["ab", "abc"]);
    p.loaded();
    for (let i = 0; i < 300; i++) p.step(1);
    assert.deepEqual([lost, kept.length], [["b"], 2]);
    // (a save without the list: what is done is paid, one write; a take before the first look is not lost to it)
    // (not at once: the marks may be the game before's still; the list has it a few seconds later)
    store = null; p.loaded(); p.mark("d");
    assert.deepEqual([store, p.isPaid("d")], [null, true]);
    for (let i = 0; i < 300; i++) p.step(1);
    assert.deepEqual([...(store as unknown as string[])].sort(), ["a", "b", "c", "d"]);
    store = null; p.loaded();
    for (let i = 0; i < 300; i++) p.step(1);
    assert.deepEqual([lost, store, kept.length], [["b"], ["a", "b", "c"], 4]);
  },
  "paid checks: pure: a load with the game before's marks still up for a while: only this save's own are looked at, list or none": (_game, assert) => {
    for (const how of ["with a list", "without one"]) for (const late of [1, 60, 170]) {
      let marks = new Set(["a", "b", "c"]);   // (the game before's: a and b are done in it alone)
      let store: unknown = how === "with a list" ? [] : null;
      const lost: string[] = [];
      const p: PaidChecks = new PaidChecks({ ids: ["a", "b", "c", "d"], done: (id) => marks.has(id), pending: () => false, load: () => store,
        keep: (v) => { store = v; }, lost: (id) => { lost.push(id); p.mark(id); }, unheard: () => true, log: () => {} });
      p.loaded();
      for (let i = 0; i < late; i++) p.step(1);
      marks = new Set(["c"]);
      for (let i = 0; i < 1500; i++) p.step(1);
      assert.deepEqual([lost, store], [how === "with a list" ? ["c"] : [], ["c"]], `${how}, ${late} frames`);
      marks.add("a"); p.checked("a");   // (the real take: not written down as paid before it)
      assert.equal(p.isPaid("a"), false);
    }
  },
  "paid checks: pure: marks put back later than that are told as a reset, and the look starts again": (_game, assert) => {
    let marks = new Set(["a", "c"]), store: unknown = [];
    const lost: string[] = [];
    const p: PaidChecks = new PaidChecks({ ids: ["a", "b", "c"], done: (id) => marks.has(id), pending: () => false, load: () => store,
      keep: (v) => { store = v; }, lost: (id) => { lost.push(id); p.mark(id); }, log: () => {} });
    for (let i = 0; i < 215; i++) p.step(1);
    marks = new Set(["b"]); p.reset();
    for (let i = 0; i < 1500; i++) p.step(1);
    assert.deepEqual(lost, ["b"]);
    // (time under a load screen is no time in play)
    p.loaded(); store = [];
    p.loaded(); marks = new Set(["a"]);
    for (let i = 0; i < 100; i++) p.step(1);
    p.loading(); marks = new Set(["b"]);
    for (let i = 0; i < 1500; i++) p.step(1);
    assert.deepEqual(lost, ["b", "b"]);
  },
  "paid checks: pure: the marks are read many at a time": (_game, assert) => {
    const ids = Array.from({ length: 200 }, (_, i) => `id${i}`), calls: number[] = [], lost: string[] = [];
    let single = 0;
    const p: PaidChecks = new PaidChecks({ ids, done: () => { single++; return false; }, many: (l) => { calls.push(l.length); return l.map((x) => x === "id150"); },
      pending: () => false, load: () => [], keep: () => {}, lost: (id) => { lost.push(id); p.mark(id); }, unheard: () => true, log: () => {} });
    for (let i = 0; i < 600; i++) p.step(1);
    assert.deepEqual([single, lost], [0, ["id150"]]);
    assert.ok(Math.max(...calls) <= 64 && calls.length < 40, String(calls.length));
  },
  "paid checks: pure: a check told by a load whose save was played on after its notes: in doubt for three seconds, sure if the list has it (684, 696)": (_game, assert) => {
    let behind = true;
    const p = new PaidChecks({ ids: ["a", "b"], done: () => false, pending: () => false, load: () => ["a"], keep: () => {}, lost: () => {}, behind: () => behind, log: () => {} });
    assert.equal(p.toldByLoad("b"), null, "the mod's start: no load");
    p.loaded(true);
    behind = false;   // (asked as the save is loaded: the notes go on from there)
    assert.deepEqual([p.toldByLoad("a"), p.toldByLoad("b")], ["sure", "doubt"]);
    for (let i = 0; i < 179; i++) p.step(1);
    assert.equal(p.toldByLoad("b"), "doubt");
    p.step(1);
    assert.equal(p.toldByLoad("b"), null);
    p.loaded(true);
    assert.equal(p.toldByLoad("b"), null, "a save as old as its notes: an opening");
  },
  "paid checks: pure: a check told by a load: sure with the save's list, in doubt for three seconds without one, however many maps load, never at the mod's start": (_game, assert) => {
    let store: unknown = ["a"];
    const p = new PaidChecks({ ids: ["a", "b", "c"], done: () => false, pending: () => false, load: () => store, keep: (v) => { store = v; }, lost: () => {}, log: () => {} });
    const told = (id: string): unknown => p.toldByLoad(id);
    const play = (n: number): void => { for (let i = 0; i < n; i++) p.step(1); };
    p.loaded(true);
    assert.deepEqual([told("a"), told("b")], ["sure", null]);
    play(599); assert.equal(told("a"), "sure");
    play(1); assert.equal(told("a"), null, "ten seconds on: an opening like any");
    // (a slot's save with no list)
    store = null; p.loaded(true);
    assert.deepEqual([told("a"), told("b")], ["doubt", "doubt"]);
    p.mark("a");
    play(100); p.loading(); play(79); assert.equal(told("b"), "doubt");
    p.loading(); play(1);
    assert.deepEqual([told("a"), told("b")], ["doubt", null], "three seconds of play in all: another map's load gives no more");
    p.loading(); play(150); assert.equal(told("b"), null);
    // (the title, a new game, the mod's start: no save's)
    store = null; p.loaded(); assert.equal(told("b"), null);
    store = null;
    assert.equal(new PaidChecks({ ids: ["b"], done: () => false, pending: () => false, load: () => null, keep: () => {}, lost: () => {}, log: () => {} }).toldByLoad("b"), null);
  },
} satisfies Tests;
