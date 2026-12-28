// The Business Scrub Seed's name (Item_ScrubBusinessSeed). The game names it "Business Scrub Seed" and it summons a
// scrub; our words called it "Deku Seeds (30)", "Ammunition for the Fairy Slingshot." (owner approved 2026-12-20 as a
// list, taking it for ammunition). What the player really gets, by place:
// - a chest, a gift, a scrub's sale, a shop's shelf, a Gold Skulltula's or a lying spot's pick-up: the item itself;
// - a pot: the game's own field drop of slingshot seeds (pots.ts potDropOf, the tables' POT_WORLD: Obj_DekuSeed, which
//   the game adds to Item_DekuSeed, ammo.ts PICKUPS).
// So the item is named by the game's name, and only a pot's "Holds" says Deku Seeds.
import type { Tests } from "longshot/testing";
import tables from "../data/tables.json" with { type: "json" };
import { ITEM_NAMES, giftNotice, itemWords, listWords } from "../src/checks.ts";
import { POT_DETAIL, looseWords } from "../src/loosewords.ts";
import { potDropOf } from "../src/pots.ts";
import { PICKUPS, pickupAmmo, pickupExtra } from "../src/ammo.ts";
import { setFiles } from "../src/checkspage.tsx";
import { holdsWords, reveal } from "../src/tracker.tsx";

const SEED = "Item_ScrubBusinessSeed", NAME = "Business Scrub Seed";
/** (a pot's words are asked by a third argument, which listWords lacks before the fix: the test must fail on the words,
 *  not fail to load) */
const listIn = listWords as (item: string, progressive: boolean, pot?: boolean) => string;
/** what a pot says of the bundles whose name has a number elsewhere */
const LOOSE: Readonly<Record<string, string>> = { TBox_ArrowBundle_Medium: "Arrows (a pot's number varies)", TBox_ArrowBundle_Large: "Arrows (a pot's number varies)", TBox_DekuNutBundle: "Deku Nuts" };
const H = (n: number): string => n.toString(16).padStart(16, "0");

export default {
  "scrub seed: the item is named as the game names it, in the tracker, the \"Got:\" notice and on a pick-up": async (_game, assert) => {
    assert.equal(itemWords(SEED), NAME);
    assert.equal(listWords(SEED, false), NAME);
    assert.equal(listWords(SEED, true), NAME);
    assert.equal(giftNotice(SEED, null, null), `Got: ${NAME}`);
    for (const fallback of [undefined, POT_DETAIL]) {
      const w = looseWords(SEED, undefined, fallback);
      assert.equal(w.name.en, NAME);
      assert.equal(w.getMessage.en, `You got a ${NAME}!`);
      assert.ok(!/slingshot|ammunition|Deku Seeds/i.test(JSON.stringify(w)), `it is no ammunition: ${JSON.stringify(w)}`);
    }
    // (its second line: the place's approved line, as any prize with none of its own; no sentence of ours is new)
    assert.equal(looseWords(SEED).description.en, looseWords("Item_Bomb").description.en);
    assert.equal(looseWords(SEED, undefined, POT_DETAIL).description.en, POT_DETAIL);
  },
  "scrub seed: a pot drops the game's slingshot seeds for it, and only a pot's \"Holds\" says Deku Seeds": async (_game, assert) => {
    // (what falls: the tables' own answer, and the item the game counts it as)
    const drop = potDropOf((tables as unknown as { consts: Record<string, unknown> }).consts, SEED);
    assert.deepEqual(drop, { kind: "supply", drop: "Obj_DekuSeed" });
    assert.deepEqual(PICKUPS.find(([start]) => drop.drop!.startsWith(start)), ["Obj_DekuSeed", "Item_DekuSeed"]);
    assert.equal(itemWords("Item_DekuSeed"), "Deku Seeds");
    assert.equal(listIn(SEED, false, true), "Deku Seeds");
    assert.equal(listIn(SEED, true, true), "Deku Seeds");
    assert.equal(listIn(SEED, false, false), NAME);
    // (every other item: a pot's words are the item's own, but for the arrows and nuts, whose number is a chest's: below)
    for (const item of Object.keys(ITEM_NAMES)) {
      if (item === SEED || item in LOOSE) continue;
      for (const progressive of [false, true]) assert.equal(listIn(item, progressive, true), listWords(item, progressive), item);
    }
  },
  "scrub seed: a pot lets the game's field drop fall, not the bundle, so a pot's \"Holds\" says no number (bug 1079)": async (_game, assert) => {
    // (a pot's Deku Nuts are one nut, not a chest's three; and the Ammo pickups setting makes any of these at least five, or a
    //  full bag, and can be changed in the game: no number is right for all. Every kind the tables have a pot drop)
    const C = (tables as unknown as { consts: Record<string, unknown> }).consts, falls = Object.keys(ITEM_NAMES).filter((i) => potDropOf(C, i).kind === "supply");
    for (const item of [...Object.keys(LOOSE), SEED]) assert.ok(falls.includes(item), `${item} falls as the game's own`);
    for (const item of falls) {
      const words = listIn(item, false, true);
      assert.ok(!/\d/.test(words), `a pot's ${item}: "${words}"`);
      if (item in LOOSE) assert.equal(words, LOOSE[item]);
    }
    // (what the setting does to them: its own words for the pick-ups, by the names they fall under)
    const raised = falls.map((i) => potDropOf(C, i).drop!).filter((d) => pickupAmmo(d));
    assert.ok(raised.length >= 6 && raised.every((d) => pickupExtra(1, 1) === 4 && pickupExtra(2, 1) > 4 && d.startsWith("Obj_")), raised.join(" "));
    // (elsewhere the mod or the game gives the bundle itself, which no setting raises: its number stays)
    for (const item of Object.keys(LOOSE)) {
      assert.equal(pickupAmmo(item), null, item);
      assert.ok(/\(\d+\)$/.test(listIn(item, false, false)), item);
    }
  },
  "scrub seed: the tracker's \"Holds\" for a pot and for a chest": {
    fake: true, run: async (_game, assert) => {
      const line = (name: string, n: number, item = SEED) => `Test Forest|${name}|TestForest|C|1.0 0.0 1.0|-|${H(n)}|${item}`;
      setFiles({
        "checks.txt": ["# The checks of this seed, one by one", line("Pot, left", 0xc1), line("Chest (red rupee), right", 0xc2),
          line("Pot, middle", 0xc3, "TBox_ArrowBundle_Medium"), line("Chest (red rupee), left", 0xc4, "TBox_ArrowBundle_Medium"), ""].join("\n"),
        "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "dungeon_shelves.txt": null, "shelf_flags.txt": "",
        "pot_looks.txt": "", "start_items.txt": "", "rando_stamp.txt": "seed 7\n", "spoiler.txt": "seed 7\n", "rando_hints.txt": "",
      });
      const all = [0xc1, 0xc2, 0xc3, 0xc4].map(H);
      for (const id of all) reveal(id);
      try {
        assert.equal(holdsWords(H(0xc2)), NAME, "a chest gives the item itself");
        assert.equal(holdsWords(H(0xc1)), "Deku Seeds", "a pot's is found by its check's name");
        assert.equal(holdsWords(H(0xc4)), "Arrows (5)", "a chest gives the bundle");
        assert.equal(holdsWords(H(0xc3)), "Arrows (a pot's number varies)", "a pot's number is the setting's: none said (bug 1079; the owner's words, 2026-12-26)");
      } finally { for (const id of all) reveal(id, false); }
    },
  },
} satisfies Tests;
