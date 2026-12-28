// @way2-check suite=rules needs=none seconds=1 why="bug 319: a child's way into Dodongo's Cavern asks for the bracelet; also run in the mod's tests through mod/test/rules66.test.ts"
// Placement 66 (bug 319, the owner 2026-12-13: Link's bombs don't break the rock; only the ledge's bomb flower does, and
// a child lifts it with the Goron's Bracelet): a child's way into Dodongo's Cavern asks for the bracelet, bombs alone
// not. `node --experimental-transform-types logic/test/dodongo66.ts`. Made-up words, no game data.

import { strict as assert } from "node:assert";
import { flowerEntries } from "../src/needs.ts";
import { FS } from "../src/py.ts";

const own = new FS(["Bomb", "Slingshot", "Sword"]);
const show = (r: FS[] | null): string[] | null => (r === null ? null : r.map((x) => [...x.a].sort().join("+")));
// from 66, the bracelet a gating item: the one way in names the bracelet, not the bombs
assert.deepEqual(show(flowerEntries(own, "Bomb", "Bracelet", true)), ["Bracelet+Slingshot+Sword"]);
// the bracelet not a gating item (Quest rewards off): as before
assert.equal(flowerEntries(own, "Bomb", "Bracelet", false), null);
console.log("dodongo66: ok");
