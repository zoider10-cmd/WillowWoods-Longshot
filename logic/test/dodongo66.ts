// Placement 66 (bug 319, the owner 2026-12-13: Link's bombs don't break the rock; only the ledge's bomb flower does, and
// a child lifts it with the Goron's Bracelet): a child's way into Dodongo's Cavern asks for the bracelet, bombs alone
// not. `node --experimental-transform-types logic/test/dodongo66.ts`. Made-up words, no game data.

import { strict as assert } from "node:assert";
import { BRACELET_ENTRY_FROM, flowerEntries, PLACEMENTS } from "../src/needs.ts";
import { FS } from "../src/py.ts";

const own = new FS(["Bomb", "Slingshot", "Sword"]);
const show = (r: FS[] | null): string[] | null => (r === null ? null : r.map((x) => [...x.a].sort().join("+")));
assert.equal(BRACELET_ENTRY_FROM, 66);
assert.ok(PLACEMENTS.includes(BRACELET_ENTRY_FROM));
// from 66, the bracelet a gating item: the one way in names the bracelet, not the bombs
assert.deepEqual(show(flowerEntries(own, "Bomb", "Bracelet", 66, true)), ["Bracelet+Slingshot+Sword"]);
// before 66: as made (null: the old entries stand)
assert.equal(flowerEntries(own, "Bomb", "Bracelet", 65, true), null);
// the bracelet not a gating item (Quest rewards off): as before
assert.equal(flowerEntries(own, "Bomb", "Bracelet", 66, false), null);
console.log("dodongo66: ok");
