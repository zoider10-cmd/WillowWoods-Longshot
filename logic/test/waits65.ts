// @way2-check suite=rules needs=none seconds=1 why="placement 65's two waits, as Python gave them; also in mod/test/rules66.test.ts"
// Placement 65's two waits on made-up words (no game data, no seed maker): `node --experimental-transform-types logic/test/waits65.ts`. Each case
// states what rando_seed.py's own door_waits and song_waits_out (Hookshot songs-off-loop 4ded3132) gave for the same
// input, with fit_rule as Python's for words the Tracker has no letters for (each way kept, fewest words first).

import { strict as assert } from "node:assert";
import { doorWaits, songWaitsOut, WaitsLoop } from "../src/needs.ts";
import { cmpList, Either, either, FS, PyMap, type Rule } from "../src/py.ts";

const f = (...w: string[]): FS => new FS(w);
const E = (...ws: FS[]): Rule => either(ws);
const show = (r: Rule | null): string =>
  r === null ? "None" : r instanceof Either ? "E[" + r.ways.map((w) => w.a.join(",")).join("/") + "]" : "{" + r.a.join(",") + "}";
const shown = (m: PyMap<Rule | null>): Record<string, string> => Object.fromEntries([...m].map(([h, r]) => [h, show(r)]));
// (fit_rule with no letters: every way is "-", 2 of CHECK_NEED's 191; sorted by (len, sorted words))
const fit = (r: Rule | null): Rule | null => (r instanceof Either ? either([...r.ways].sort((x, y) => x.size - y.size || cmpList(x.a, y.a))) : r);
const NW = ["ForestTemple", "FireTemple", "WaterTemple"];
const map = <V>(o: Record<string, V>): PyMap<V> => new PyMap(Object.entries(o));
const throwsLoop = (g: () => unknown, words: string): void =>
  assert.throws(g, (e: unknown) => e instanceof WaitsLoop && e.message === words);

// ---- door_waits (DOOR_WAITS_FROM, bug 292) ----
const needs = map<Rule | null>({ h1: f("A"), h2: E(f("B"), f("C")), h3: null, h4: f("D"), h5: f(), h6: f("E") });
const gate = E(f("G1"), f("G2", "G3"));
const areas = map({ h1: "ShadowTemple", h2: "Kak", h3: "ShadowTemple", h4: "Kak", h5: "ShadowTemple", h6: "Kak" });
const waits = map({ h2: ["WaterTemple"], h4: ["SpiritTemple"], h6: ["ShadowTemple", "FireTemple"] });
// 1: the door's own dungeon's checks, a check waiting for its boss, and one waiting for a boss fought in its room
{
  const [out, held] = doorWaits(needs, gate, areas, "ShadowTemple", waits, map({ SpiritTemple: "ShadowTemple" }), NW, fit);
  assert.deepEqual(shown(out), { h1: "E[A,G1/A,G2,G3]", h2: "E[B/C]", h3: "None", h4: "E[D,G1/D,G2,G3]", h5: "E[G1/G2,G3]", h6: "E[E,G1/E,G2,G3]" });
  assert.deepEqual([...held].sort(), ["h1", "h3", "h4", "h5", "h6"]);
  assert.deepEqual([...out.keys()], [...needs.keys()]);   // (the order kept)
}
// 2, 3: a temple the door waits for, done behind it (its boss fought in the room of the dungeon behind it)
throwsLoop(() => doorWaits(needs, gate, areas, "SpiritTemple", waits, map({ WaterTemple: "SpiritTemple" }), NW, fit),
  "WaterTemple is done behind the Shadow Temple's door, which waits for it");
throwsLoop(() => doorWaits(needs, gate, areas, "BottomOfTheWell", waits, map({ WaterTemple: "BottomOfTheWell", FireTemple: "BottomOfTheWell" }), NW, fit),
  "FireTemple, WaterTemple is done behind the Shadow Temple's door, which waits for it");
// 4: nothing behind the door
{
  const [out, held] = doorWaits(needs, f("G"), areas, "BottomOfTheWell", waits, new PyMap(), NW, fit);
  assert.deepEqual(shown(out), { h1: "{A}", h2: "E[B/C]", h3: "None", h4: "{D}", h5: "{}", h6: "{E}" });
  assert.equal(held.size, 0);
}

// ---- song_waits_out (SONG_WAITS_FROM, bug 294) ----
const M = "M";
const sneeds = map<Rule | null>({ a: f("X", M), b: E(f(M, "Y"), f("Z")), c: f("Q"), d: null, e: E(f(M), f("S")), f: E(f(M, "K"), f(M, "S", "T")) });
// 1: a way of the stand-in that carries the mark itself is no way to the song
{
  const [out, asked] = songWaitsOut(sneeds, E(f("C1", M), f("S", "K")), M, fit);
  assert.deepEqual(shown(out), { a: "{K,S,X}", b: "E[Z/K,S,Y]", c: "{Q}", d: "None", e: "{S}", f: "{K,S}" });
  assert.deepEqual([...asked].sort(), ["a", "b", "e", "f"]);
}
// 2: two ways in: each marked way becomes one per way, the dominated left out
{
  const [out] = songWaitsOut(sneeds, E(f("S"), f("C1", "C2")), M, fit);
  assert.deepEqual(shown(out), { a: "E[S,X/C1,C2,X]", b: "E[Z/S,Y/C1,C2,Y]", c: "{Q}", d: "None", e: "E[S/C1,C2]", f: "E[K,S/S,T/C1,C2,K]" });
}
// 3: every way to the Deku Tree takes one of the songs
throwsLoop(() => songWaitsOut(sneeds, f("X", M), M, fit),
  "Zelda's Lullaby and Saria's Song wait for the Deku Tree, and every way to finish it takes one of them");

console.log("waits65: 9 cases the same as Python's door_waits and song_waits_out");
