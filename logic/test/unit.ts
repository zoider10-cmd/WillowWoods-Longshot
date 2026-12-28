// @way2-check suite=rules needs=none seconds=1 why="the rule evaluator and the sweep on a made-up world"
// The evaluator and the sweep on a made-up world (no game data): `node --experimental-transform-types logic/test/unit.ts`. Each case states what
// rando_seed.py's own collect, reach, met and counted_as gave for the same input (run with these globals set).

import { strict as assert } from "node:assert";
import { compileTables, internWords, placedOf, world } from "../src/load.ts";
import { met, tokenCount, tokenWord, type WorldJson } from "../src/rules.ts";
import { collect, haveNames, reach } from "../src/sweep.ts";

const W: WorldJson = {
  progression: ["Sword", "Sling", "Bombs", "Milk", "Letter", "Hook"],
  token: "Token", tokenCounts: [1, 2], tokenWord: "Tokens:%d",
  countsAs: { Milk: "Item_Bottle" }, ruto: "Letter", bottle: "Item_Bottle", kingZora: 5,
};
// rules: 0 nothing, 1 Sword, 2 Sword+Sling, 3 a bottle or Hook, 4 Tokens:2, 5 Bombs (King Zora), 6 a bottle
const t = compileTables([{ all: [] }, { all: ["Sword"] }, { all: ["Sling", "Sword"] }, { any: [["Item_Bottle"], ["Hook"]] },
  { all: ["Tokens:2"] }, { all: ["Bombs"] }, { all: ["Item_Bottle"] }]);
internWords(t, ["Junk", "Token", "Tokens:1"]);
const w = world(t, W);

// met: a plain rule, an Either, nothing
const have = new Uint8Array(t.vocab.size);
assert.equal(met(t.rules[0], have), true);
assert.equal(met(t.rules[1], have), false);
have[t.vocab.id("Hook")] = 1;
assert.equal(met(t.rules[3], have), true);
assert.equal(tokenWord("Tokens:%d", 30), "Tokens:30");
assert.equal(tokenCount("Tokens:30"), 30);
assert.equal(tokenCount("Item_Bow"), null);

// collect: spheres sorted by name; the tokens' words come in the rounds, not the spheres; Milk counts as a bottle
const placed = placedOf(t, [[0, "Sword"], [0, "Token"], [1, "Sling"], [1, "Token"], [2, "Milk"], [6, "Junk"],
  [4, "Bombs"], [3, "Letter"]]);
const c = collect(w, placed);
assert.deepEqual(c.spheres, [["Sword"], ["Sling"], ["Bombs", "Milk"], ["Letter"]]);
assert.deepEqual(c.rounds.map((r) => r.marks), [["Tokens:1"], ["Tokens:2"], [], []]);
assert.deepEqual(c.rounds.map((r) => r.opened), [[0, 1], [2, 3], [4, 6], [5, 7]]);
assert.deepEqual(c.reachable, [0, 1, 2, 3, 4, 5, 6, 7]);

// reach: tokens in the start count; a non-gating item is held too; Ruto's Letter is a bottle once King Zora's rule is met
const r = reach(w, [t.vocab.id("Token"), t.vocab.id("Token")], placedOf(t, [[4, "Bombs"], [5, "Letter"], [6, "Junk"]]));
assert.deepEqual(haveNames(w, r), ["Bombs", "Item_Bottle", "Junk", "Letter", "Token", "Tokens:1", "Tokens:2"]);
const r2 = reach(w, [], placedOf(t, [[0, "Letter"], [6, "Junk"]]));   // (no Bombs: the letter is no bottle)
assert.deepEqual(haveNames(w, r2), ["Letter"]);
assert.deepEqual(haveNames(w, reach(w, [t.vocab.id("Token")], placedOf(t, [[4, "Bombs"]]))), ["Token", "Tokens:1"]);

// Three mistakes only made-up worlds catch (the cold check of 2026-12-12), each as rando_seed.py's reach and counted_as
// gave it with the same globals set:
const t2 = compileTables([{ all: [] }, { all: ["Item_Bottle"] }, { all: ["Bombs"] }, { all: ["Cow"] }]);
internWords(t2, ["Junk", "Milk", "Letter", "Token", "Tokens:1", "Tokens:2"]);
const ids = (...names: string[]): number[] => names.map((n) => t2.vocab.id(n));
const base = { token: "Token", tokenCounts: [1, 2], tokenWord: "Tokens:%d", ruto: "Letter", bottle: "Item_Bottle" };
// A: Milk not a gating item counts as no bottle (Python: ['Milk'])
const wA = world(t2, { ...base, progression: ["Sword", "Bombs", "Letter"], countsAs: { Milk: "Item_Bottle" }, kingZora: 2 });
assert.deepEqual(haveNames(wA, reach(wA, [], placedOf(t2, [[0, "Milk"], [1, "Junk"]]))), ["Milk"]);
// B: the letter held from the start is a bottle once King Zora's rule is met inside reach (the counting done again
//    after each item got; Python: ['Bombs', 'Item_Bottle', 'Junk', 'Letter'])
const wB = world(t2, { ...base, progression: ["Sword", "Bombs", "Milk", "Letter"], countsAs: { Milk: "Item_Bottle" }, kingZora: 2 });
assert.deepEqual(haveNames(wB, reach(wB, ids("Letter"), placedOf(t2, [[1, "Junk"], [0, "Bombs"]]))),
  ["Bombs", "Item_Bottle", "Junk", "Letter"]);
// C: King Zora's rule is asked of what the items count as, after COUNTS_AS (Milk -> Cow here), not of what is held
//    (Python: counted_as {Milk, Letter} = ['Cow', 'Item_Bottle', 'Letter', 'Milk']; reach adds Junk)
const wC = world(t2, { ...base, progression: ["Milk", "Letter"], countsAs: { Milk: "Cow" }, kingZora: 3 });
assert.deepEqual(haveNames(wC, reach(wC, ids("Milk", "Letter"), placedOf(t2, [[1, "Junk"]]))),
  ["Cow", "Item_Bottle", "Junk", "Letter", "Milk"]);

console.log("unit: every case as rando_seed.py gives it");
