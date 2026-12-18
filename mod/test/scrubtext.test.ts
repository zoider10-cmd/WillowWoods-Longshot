import type { Tests } from "longshot/testing";
import { SCRUB_TEXT, scrubTextPatches, scrubTextWants, withScrubText } from "../src/scrubtext.ts";

const us = "Mals/USen.Product.110.sarc.zs", eu = "Mals/EUen.Product.112.sarc.zs";
const archives = new Map([["USen", us], ["EUen", eu], ["EUfr", "unused"]]);
const heart = "Enemy_Scrub_Business_Heart_01";
const sticks = ["Enemy_Scrub_Business_DekuStickPouch_01", "Enemy_Scrub_Business_DekuStickPouch_02"];
const nuts = "Enemy_Scrub_Business_DekuNutsPouch_01";
const tags = "{tag:1.0:0300}{tag:0.3:0000}";
const price = "It's {tag:2.2:0100} tokens… {{ok}}";
const offer = tags + "I've got something special for you.";

export default {
  "scrub dialogue leaves unchanged sales alone": async (_game, assert) => {
    const base = { v: 1 };
    const gifts = new Map([["scrub_heart_field", "Obj_Heart_Piece"], ["scrub_heart_secret", "Obj_Heart_Piece"],
      ["scrub_sticks", "Item_StickBag_Large"], ["scrub_nuts", "Item_NutBag_Large"], ["other", "new"]]);
    const result = await withScrubText(base, gifts, archives, async () => { throw new Error("unexpected read"); });
    assert.equal(result.plan, base);
    assert.deepEqual(result.why, []);
    assert.deepEqual(scrubTextPatches(base), []);
    assert.deepEqual(scrubTextWants(base), []);
  },
  "scrub dialogue keeps each English price and patches the shared heart line once": async (_game, assert) => {
    const gifts = new Map([["scrub_heart_field", "a"], ["scrub_heart_secret", "b"],
      ["scrub_sticks", "Item_StickBag_Medium"], ["scrub_nuts", "c"]]);
    const asked: string[] = [];
    const result = await withScrubText({ v: 1 }, gifts, archives, async (lang, label) => {
      asked.push(lang + label);
      return tags + "A fictional offer{tag:0.4}on two pages" + (lang === "USen" ? "\n" : " ") + price;
    });
    assert.deepEqual(result.why, []);
    assert.equal(asked.length, 8);
    assert.ok(!/[^\x00-\x7f]/.test(JSON.stringify(result.plan)));
    const patches = scrubTextPatches(result.plan);
    assert.deepEqual(patches.map(p => p.target), [us, eu]);
    assert.equal(SCRUB_TEXT, "EventFlowMsg/Enemy_Event.msbt");
    const labels = [nuts, ...sticks, heart];
    const wants: string[][] = [];
    for (const p of patches) {
      const text = offer + (p.target === us ? "\n" : " ") + price;
      assert.equal(p.file, SCRUB_TEXT);
      assert.deepEqual(p.texts, labels.map(label => ({ op: "set", label, text })));
      for (const label of labels) wants.push([p.target === us ? "USen" : "EUen", label, text]);
    }
    assert.deepEqual(scrubTextWants(result.plan), wants);
  },
  "scrub dialogue skips an incomplete archive and reports missing prices": async (_game, assert) => {
    const result = await withScrubText({}, new Map([["scrub_sticks", "a"]]), archives,
      async (lang, label) => lang === "EUen" && label === sticks[1] ? "No price" : "An offer " + price);
    assert.deepEqual(scrubTextPatches(result.plan).map(p => p.target), [us]);
    assert.deepEqual(result.why, ["EUen " + sticks[1] + ": no price"]);
    const missing = await withScrubText({}, new Map([["scrub_heart_secret", "a"]]),
      new Map([["USen", us]]), async () => null);
    assert.deepEqual(missing.why, ["USen " + heart + ": not read", "EUen: no archive"]);
    assert.deepEqual(scrubTextWants(missing.plan), []);
  },
} satisfies Tests;
