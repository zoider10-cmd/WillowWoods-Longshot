// Our own words in data/tables.json (src/ownwords.ts): the seed maker's constants that were the game's sentences
// are ours in the shipped tables, every other sentence-long constant is on the reviewed list, and ownWords() refuses a
// constant whose shape is no longer the one our words were written for.

import type { Tests } from "longshot/testing";
import { OWN_WORDS, RANDO_OWN, ownWords } from "../src/ownwords.ts";
import tables from "../data/tables.json" with { type: "json" };

const consts = (tables as unknown as { consts: Record<string, unknown> }).consts;
const words = (s: string): number => (s.match(/\w+/g) ?? []).length;
/** every string in v */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) strings(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) strings(x, out);
  return out;
}
const SENTENCE = 6;   // (words: a name of an item, a place or a check is shorter, or on the reviewed list)

export default {
  "Own words: the shipped tables hold our words, not the seed maker's, for each constant of OWN_WORDS": (_game, assert) => {
    // (compared as text, the old words never printed: they were the game's; stale tables: run tools/make_local.ts again)
    for (const [name, ours] of Object.entries(OWN_WORDS))
      assert.ok(JSON.stringify(consts[name]) === JSON.stringify(ours), `${name} in data/tables.json is not our words: make the tables again`);
  },

  "Own words: every sentence-long constant in the shipped tables is ours or on the reviewed list": (_game, assert) => {
    const unknown: string[] = [];
    for (const [name, v] of Object.entries(consts)) {
      if (name in OWN_WORDS || RANDO_OWN.includes(name)) continue;
      if (strings(v).some((s) => /\s/.test(s.trim()) && words(s) >= SENTENCE)) unknown.push(name);
    }
    assert.deepEqual(unknown, [], "new constants of sentences: if they are the game's words, write ours in src/ownwords.ts; " +
      "if they are the seed maker's own, add them to RANDO_OWN after a look");
  },

  "Own words: our words keep the seed maker's labels, missing lines and {} for the dungeon's name": (_game, assert) => {
    const d = OWN_WORDS.DUNGEON_WORDS.m;
    assert.deepEqual(d.map(([l]) => l), ["Item_Dungeon_SmallKey", "Item_Dungeon_BossKey", "Item_Dungeon_Map", "Item_Dungeon_Compass"]);
    for (const [label, lines] of d) {
      const [first, second] = lines as [string, string | null];
      assert.equal((first.match(/\{\}/g) ?? []).length, 1, label);
      if (second !== null) assert.equal((second.match(/\{\}/g) ?? []).length, 1, label);
    }
    assert.equal((d[2][1] as unknown[])[1], null, "the map has one line");
    assert.equal((d[3][1] as unknown[])[1], null, "the compass has one line");
    assert.deepEqual(OWN_WORDS.MAGIC_WORDS.m.map(([l]) => l), ["_Name", "_Caption", "_GetMessage", "_GetCaption"]);
    for (const s of strings(OWN_WORDS)) assert.ok(words(s) <= 14, `short: ${s}`);
  },

  "Own words: ownWords puts ours in place and leaves every other constant": (_game, assert) => {
    const theirs = {
      DUNGEON_WORDS: { m: OWN_WORDS.DUNGEON_WORDS.m.map(([l, v]) => [l, (v as (string | null)[]).map((x) => x && "x {} y")]) },
      MAGIC_WORDS: { m: OWN_WORDS.MAGIC_WORDS.m.map(([l]) => [l, "made-up words"]) },
      OTHER: { m: [["a", "b"]] }, N: 3,
    };
    const out = ownWords(theirs);
    assert.deepEqual(out.DUNGEON_WORDS, OWN_WORDS.DUNGEON_WORDS);
    assert.deepEqual(out.MAGIC_WORDS, OWN_WORDS.MAGIC_WORDS);
    assert.deepEqual(out.OTHER, { m: [["a", "b"]] });
    assert.equal(out.N, 3);
    assert.notDeepEqual(theirs.MAGIC_WORDS, OWN_WORDS.MAGIC_WORDS, "the input is not changed");
  },

  "Own words: ownWords refuses a constant that is missing or shaped otherwise": (_game, assert) => {
    const good = (): Record<string, any> => JSON.parse(JSON.stringify(OWN_WORDS));
    const cases: [string, (c: Record<string, any>) => void][] = [
      ["missing", (c) => { delete c.MAGIC_WORDS; }],
      ["not a dict", (c) => { c.DUNGEON_WORDS = ["a"]; }],
      ["a label more", (c) => { c.MAGIC_WORDS.m.push(["_More", "x"]); }],
      ["a label renamed", (c) => { c.DUNGEON_WORDS.m[0][0] = "Item_Dungeon_Key"; }],
      ["labels reordered", (c) => { c.MAGIC_WORDS.m.reverse(); }],
      ["a second line added", (c) => { c.DUNGEON_WORDS.m[2][1][1] = "of {}"; }],
      ["a second line gone", (c) => { c.DUNGEON_WORDS.m[0][1][1] = null; }],
      ["no {} for the dungeon", (c) => { c.DUNGEON_WORDS.m[1][1][0] = "a key"; }],
      ["{} twice", (c) => { c.DUNGEON_WORDS.m[1][1][0] = "{} {}"; }],
      ["a string made a list", (c) => { c.MAGIC_WORDS.m[0][1] = ["Magic"]; }],
    ];
    for (const [what, change] of cases) {
      const c = good();
      change(c);
      assert.throws(() => ownWords(c), /own_words: the seed maker's (DUNGEON|MAGIC)_WORDS/, what);
    }
    assert.doesNotThrow(() => ownWords(good()));
  },
} satisfies Tests;
