// @way2-check suite=rules needs=data seconds=9 why="bug 782: Ruto's Letter is an empty bottle only once King Zora has read it: no rule behind the Ice Cavern's red ice takes the Letter itself for one"
// The fill's own count turns the Letter into a bottle as soon as King Zora can be reached (rules.ts, countedAs, by the rule
// of the diving game in his room: a child, the river, the waterfall, the seed's own doors and songs). The Cavern's rules
// had a short cut beside it: a way that names the Letter asked no bottle. Behind the Forest Temple's door that let the
// Letter do for a child who has neither bombs nor a Scale to come to the King (Everything with pots, seed 30354).
import assert from "node:assert/strict";
import { countedAs } from "../src/rules.ts";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";

const BOTTLE = "Item_Bottle", RUTO = "Item_Bottle_Letter", MAP = "9f93f42b07b595af";
const ICED = [MAP, "2b18e360e66bd5f1", "bbfa6d537e9da9b0", "bbeee5ed57d3abd0", "5f311732ca6be0f4"];
const problems: string[] = [], seen = { ways: 0, letter: 0, read: 0, unread: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_pots: 1, rando_entrances: 4 }, { rando_entrances: 3, rando_open_door: 0 }, { rando_open_door: 0, rando_open_forest: 0 }, { rando_songs: 0, rando_entrances: 4 }, { rando_no_logic: 1 }]) for (const seed of [1, 2, 3]) {
  const run = observe69(seed, { ...presetSettings(g, false), ...more } as any) as any, { needs, progression: prog, kingZora } = run.made, who = `preset ${g} ${JSON.stringify(more)} seed ${seed}`;
  if (!prog.has(BOTTLE)) continue;
  for (const h of ICED) for (const w of needs.get(h) == null ? [] : waysOf(needs.get(h)) as any[]) {
    seen.ways++;
    if (w.has(RUTO)) seen.letter++;
    if (!w.has(BOTTLE)) problems.push(`${who}: ${h} with no bottle: ${w.a.join(" + ")}`);
  }
  // the Letter in hand and no bottle: one as soon as the way to King Zora is there, and not before
  if (!run.sweep || !prog.has(RUTO)) continue;
  const world = run.sweep.world, ids = new Map<string, number>(world.vocab.names.map((n: string, i: number) => [n, i]));
  const asBottle = (gone: string[]) => {
    const have = new Uint8Array(world.vocab.names.length).fill(0);
    for (const i of prog.a) if (![BOTTLE, "Item_Bottle_Milk", ...gone].includes(i) && ids.has(i)) have[ids.get(i)!] = 1;
    return countedAs(world, have as any, new Uint8Array(have.length) as any)[ids.get(BOTTLE)!] === 1;
  };
  assert.ok(kingZora !== null, who);
  assert.ok(asBottle([]), who + ": read by King Zora the Letter is a bottle"); seen.read++;
  assert.ok(!asBottle(["Item_BombBag_Small", "Item_Scale_Silver", "Item_Scale_Gold"]), who + ": no way up the river, and the Letter a bottle"); seen.unread++;
}
assert.deepEqual(problems.slice(0, 6), [], problems.length + " problems");
assert.ok(seen.ways > 300 && seen.letter > 100 && seen.read > 30, JSON.stringify(seen));
console.log("letter_bottle: ok", JSON.stringify(seen));
