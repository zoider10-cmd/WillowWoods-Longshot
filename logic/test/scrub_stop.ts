// @way2-check suite=rules needs=data seconds=2 why="every shuffled Business Scrub sale asks for something known to stop a scrub (the Bomb Bag), also with the forest open"
// A Business Scrub sells only once it is stopped. What is known to stop one in this game:
//  - bombs: the owner's word (the scrub research of 2026-12-23);
//  - Deku Nuts: seen once, two nuts with no shield (game run Hunt-358177179). But nuts are no
//    item to the logic, and a child has none at a seed's start (game run Logic667, section C), so a rule cannot ask them.
// Not seen in this game, so not accepted: the Deku Shield (the original game's way), sticks, a sword, the Slingshot.
// Seen NOT to work: a child with no sword, shield, nuts, sticks, Slingshot or bombs could not make the Lost Woods
// scrub with the Deku Stick upgrade talk or sell (seen in the game on b6fc19a, run Logic667, section C), while its rule asked
// for nothing once the forest is open. The same sale is the Kokiri Forest scrub's (scrubs.md, F2): a scrub too.
// (A No Logic seed's Tracker shows neither this nor the nut scrub's Bomb Bag, as before: the rules' late steps are
// the logic's alone. Not looked at here.)
// The other three sales ask for the Bomb Bag already, each for a reason of its own (a blasted grotto).
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { nextSeedDefaults, presetSettings } from "../../mod/src/fixed.ts";
import { giftHash } from "../../mod/src/gifts.ts";
import { waysOf } from "../src/py.ts";

const SALES = ["scrub_sticks", "scrub_nuts", "scrub_heart_field", "scrub_heart_secret"];
const cases: Array<[string, Record<string, number | string>, number[]]> = [
  ["Standard", presetSettings(2, false), [1, 2, 3]],
  ["Everything", presetSettings(3, false), [1, 2, 3]],
  ["forest closed", { ...nextSeedDefaults(), rando_scrubs: 1, rando_open_forest: 0 }, [1, 2]],
  ["forest open, Cheap", { ...nextSeedDefaults(), rando_scrubs: 2, rando_open_forest: 1 }, [1, 2]],
];
const problems: string[] = [];
let looked = 0;
for (const [name, settings, seeds] of cases) for (const seed of seeds) {
  const run = observe69(seed, settings) as any;
  const BB = run.raw.BB as string;
  for (const key of SALES) for (const [who, rules] of [["seed maker", run.made.needs], ["Tracker", run.tr.tneeds]] as const) {
    const rule = rules.get(giftHash(key));
    assert.ok(rule != null, `${name} ${seed}: ${key} has no rule (${who})`);
    const ways = waysOf(rule) as { has(w: string): boolean; a: string[] }[];
    looked++;
    const loose = ways.filter(w => !w.has(BB));
    if (loose.length) problems.push(`${name} ${seed}: ${key} (${who}) has a way with no Bomb Bag: ${loose[0].a.join(", ") || "nothing asked"}`);
  }
}
assert.deepEqual(problems, []);
assert.equal(looked, 10 * 4 * 2);
console.log("scrub_stop: ok", looked);
