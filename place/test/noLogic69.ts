import { strict as assert } from "node:assert";
import { FS, PyMap } from "../../logic/src/py.ts";
import { PyRandom } from "../../rng/random.ts";
import { place, type PlaceArgs, type PlaceState } from "../src/place.ts";

const empty = new FS([]), song = new FS(["song"]);
const state: PlaceState = {
  progression: song, masterShuffled: false, kingZora: null, token: "token", triforceItem: "piece",
  dungeonItems: ["key"], tokenCounts: [], tokenWord: "tokens:%d", countsAs: new Map(), ruto: "letter",
};
const args: PlaceArgs = {
  spots: new PyMap([
    ["lesson", ["field", "song", null, null]],
    ["shop", ["town", "coin", null, null]],
    ["drop", ["field", "coin", null, null]],
    ["chest", ["cave", "key", true, null]],
    ["disabled", ["town", "fixed", null, "disabled"]],
  ]),
  which: 3, keysMode: 1, needs: null, bound: [[song, new FS(["lesson"])]],
  only: new PyMap([["lesson", [song, empty]]]), apart: new FS(["lesson"]),
  holds: new PyMap([["drop", new FS(["coin"])]]), counted: false, fixedMore: [],
  loose: empty, even: empty, onlyMisses: true,
};
const seen = new Map<string, Set<string>>();
for (let seed = 1; seed <= 64; seed++) {
  const shuffled = { ...args, unrestricted: true };
  const result = place(new PyRandom(seed), shuffled, state);
  assert.equal(result.spheres, null);
  assert.deepEqual([...result.gives.values()].sort(), ["coin", "coin", "key", "song"]);
  assert.deepEqual([...result.gives], [...place(new PyRandom(seed), shuffled, state).gives]);
  assert.ok(!result.gives.has("disabled"));
  for (const [h, item] of result.gives) {
    if (!seen.has(h)) seen.set(h, new Set());
    seen.get(h)!.add(item);
  }
}
for (const h of ["lesson", "shop", "drop", "chest"]) {
  assert.deepEqual(seen.get(h), new Set(["coin", "key", "song"]), "No Logic still restricts " + h);
}
const legacy = place(new PyRandom(1), args, state);
assert.equal(legacy.gives.get("lesson"), "song");
assert.equal(legacy.gives.get("chest"), "key");
const off = place(new PyRandom(1), { ...args, keysMode: 0, unrestricted: true }, state);
assert.ok(!off.gives.has("chest"));
console.log("No Logic: every item type reached every eligible slot, counts and fixed slots preserved.");
