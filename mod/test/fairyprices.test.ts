// Stage D, Great Fairy prices (src/fairyprices.ts, src/songs.ts): the fountains' price events and the fairy's words.
// Synthetic lines only: no game text here (the tag is written by its numbers, the words are made up).
import type { Tests } from "longshot/testing";
import { FAIRY_PRICE_TEXT, FAIRY_TAG, fairyLabels, fairyWordPatches, fairyWordWants, priceLine, withFairyWords } from "../src/fairyprices.ts";
import { FOUNTAINS } from "../src/lessonEvents.ts";
import { giftHash } from "../src/gifts.ts";
import { PRICE, planPrices, pricesOf, songChecks, songPatches, songPlan } from "../src/songs.ts";
import { PlanBuilder, declarations } from "../src/plan.ts";

const hex = (s: string) => [...s].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
const tag = (n: number, upper = false) => {
  const h = "1100" + hex("GreatFairy_Price" + n) + "ffff00";
  return `{tag:2.1:${upper ? h.toUpperCase() : h}}`;
};
const line = (n: number) => `{tag:0.3:0000}Made-up words: {tag:0.3:0100}${tag(n)} coins{/tag:0.3}, {{ok}}?`;
const us = "Mals/USen.Product.110.sarc.zs", eu = "Mals/EUen.Product.110.sarc.zs";
const archives = new Map([["USen", us], ["EUen", eu], ["EUfr", "unused"]]);
const frore = "Dm_FairyFountain_Frore";

export default {
  "Fairy prices: a line's price tag becomes the number, and a line without it (or another fountain's) is refused": (_game, assert) => {
    assert.equal(priceLine(line(3), 3, 120), "{tag:0.3:0000}Made-up words: {tag:0.3:0100}120 coins{/tag:0.3}, {{ok}}?");
    assert.equal(priceLine(`a ${tag(6, true)} b`, 6, 10), "a 10 b");
    assert.throws(() => priceLine("{tag:0.3:0000}no price here", 3, 120));
    assert.throws(() => priceLine(line(2), 3, 120));
    assert.throws(() => priceLine(`${tag(3)} ${tag(4)}`, 3, 120));
    const labels = [1, 2, 3, 4, 5, 6].flatMap(fairyLabels);
    assert.equal(new Set(labels).size, 30);
    assert.deepEqual(fairyLabels(1), ["Dm_FairyFountain_0009_01", "Dm_FairyFountain_0304_01", "Dm_FairyFountain_0304_02",
      "Dm_FairyFountain_0304_03", "Dm_FairyFountain_0601"]);
    assert.deepEqual(fairyLabels(6), ["Dm_FairyFountain_0014", "Dm_FairyFountain_0309_01", "Dm_FairyFountain_0309_02",
      "Dm_FairyFountain_0309_03", "Dm_FairyFountain_0606"]);
    assert.deepEqual(Object.values(FAIRY_TAG).sort(), [1, 2, 3, 4, 5, 6]);
  },
  "Fairy prices: the game's own prices read nothing and change no plan": async (_game, assert) => {
    const base = { v: 1 };
    const r = await withFairyWords(base, new Map(), archives, async () => { throw new Error("unexpected read"); });
    assert.equal(r.plan, base);
    assert.deepEqual(r.why, []);
    assert.deepEqual(fairyWordPatches(base), []);
    assert.deepEqual(fairyWordWants(base), []);
  },
  "Fairy prices: the changed fountain's five lines, in both English archives, one row each when the same": async (_game, assert) => {
    const asked: string[] = [];
    const r = await withFairyWords({ v: 1 }, new Map([["fairy_farore", 120]]), archives, async (language, label) => {
      asked.push(language + " " + label);
      return line(3) + "é";
    });
    assert.deepEqual(r.why, []);
    assert.equal(asked.length, 10);
    assert.ok(!asked.some((a) => a.startsWith("EUfr")), "English only");
    assert.ok(!/[^\x00-\x7f]/.test(JSON.stringify(r.plan)), "ASCII in the plan");
    assert.equal(r.plan.fw!.length, 5, "the same line in both archives: one row");
    const patches = fairyWordPatches(r.plan);
    assert.deepEqual(patches.map((p) => p.target), [us, eu]);
    for (const p of patches) {
      assert.equal(p.file, FAIRY_PRICE_TEXT);
      assert.deepEqual(p.texts.map((t) => t.label), fairyLabels(3));
      for (const t of p.texts) assert.ok(t.text.includes("120 coins") && t.text.endsWith("é") && !t.text.includes("tag:2.1"));
    }
    assert.equal(fairyWordWants(r.plan).length, 10);
  },
  "Fairy prices: an archive whose line is not read or not as expected keeps the game's words": async (_game, assert) => {
    const r = await withFairyWords({ v: 1 }, new Map([["fairy_din", 30], ["fairy_courage", 10]]), archives,
      async (language, label) => language === "EUen" && label === "Dm_FairyFountain_0606" ? "{tag:0.3:0000}no tag" : label.endsWith("06") || label.endsWith("0014") || label.startsWith("Dm_FairyFountain_0309") ? line(6) : line(1));
    assert.equal(r.why.length, 1);
    assert.ok(r.why[0].startsWith("EUen Dm_FairyFountain_0606: no price tag"));
    const patches = fairyWordPatches(r.plan);
    assert.deepEqual(patches.map((p) => p.target), [us]);
    assert.equal(patches[0].texts.length, 10);
    const none = await withFairyWords({ v: 1 }, new Map([["fairy_din", 30]]), archives, async () => null);
    assert.deepEqual(fairyWordPatches(none.plan), []);
    assert.equal(none.why.length, 2);
  },
  "Fairy prices: a seed made while another's words are in force names its own prices, in both English files (bug 717)": async (_game, assert) => {
    // (made-up lines, the two files' not the same; a tag's own digits and a doubled brace beside the price)
    const own = (language: string, n: number) => `{tag:0.3:0010}${language}, {{ok}} made up: ${tag(n)} coins{/tag:0.3}`;
    const read = (force: object | null) => async (language: string, label: string) => {
      const said = fairyWordWants(force ?? {}).find(([l, k]) => l === language && k === label);
      return said ? said[2] : own(language, [1, 2, 3, 4, 5, 6].find((n) => fairyLabels(n).includes(label))!);
    };
    const all = (price: number) => new Map(Object.keys(FAIRY_TAG).map((k) => [k, price]));
    const seeds: [string, Map<string, number>][] = [
      ["Affordable", all(10)], ["Affordable again", all(10)], ["Affordable a third time", all(10)],
      ["Low", new Map([["fairy_din", 620], ["fairy_farore", 90]])], ["Low, one the same, one new", new Map([["fairy_farore", 90], ["fairy_courage", 750]])],
      ["Low, the same fountains", new Map([["fairy_farore", 300], ["fairy_courage", 20]])],
      ["the game's own", new Map()], ["Affordable after the game's own", all(10)],
    ];
    let force: object | null = null;
    for (const [name, prices] of seeds) {
      const r: { plan: object; why: string[] } = await withFairyWords({ v: 1 }, prices, archives, read(force), force);
      assert.deepEqual(r.why, [], name);
      const wants = fairyWordWants(r.plan);
      assert.equal(wants.length, prices.size * 10, name);
      for (const [key, price] of prices) for (const label of fairyLabels(FAIRY_TAG[key])) for (const language of ["USen", "EUen"])
        assert.deepEqual(wants.filter(([l, k]) => l === language && k === label).map((w) => w[2]),
          [`{tag:0.3:0010}${language}, {{ok}} made up: ${price} coins{/tag:0.3}`], `${name}: ${language} ${label}`);
      force = r.plan;
    }
  },
  "Fairy prices: over the words in force, only the one number between the tags is written; another mod's line, or a second number, keeps that file's words": async (_game, assert) => {
    const prices = new Map([["fairy_farore", 40]]), n = 3, first = fairyLabels(n)[0];
    const made = async (own: string, force: object | null, now?: string) => withFairyWords({ v: 1 }, prices, archives, async (language, label) => {
      const said = fairyWordWants(force ?? {}).find(([l, k]) => l === language && k === label);
      return now !== undefined && language === "EUen" && label === first ? now : said ? said[2] : own;
    }, force);
    // (a seed of price 10 in force, its lines with a second number the player reads: which one is the price is not known)
    const ten = async (own: string) => (await withFairyWords({ v: 1 }, new Map([["fairy_farore", 10]]), archives, async () => own, null)).plan;
    const two = `For 1 gift: ${tag(n)} coins`;
    const second = await made(two, await ten(two));
    assert.deepEqual(fairyWordPatches(second.plan), []);
    assert.equal(second.why.length, 2);
    // (a line another mod wrote over the seed's: not the seed's any more, so its number is not taken for the price)
    const own = `{tag:0.3:1010}${tag(n)} coins`, force = await ten(own);
    const other = await made(own, force, "Another mod's 10 coins");
    assert.deepEqual(fairyWordPatches(other.plan).map((p) => p.target), [us]);
    assert.deepEqual(other.why, [`EUen ${first}: no price tag`]);
    assert.ok(fairyWordWants(other.plan).every((w) => w[2] === "{tag:0.3:1010}40 coins"));
    // (the plan in force not in the game, as when the content module refused it: the game's own lines, as with none)
    const bare = await withFairyWords({ v: 1 }, prices, archives, async () => own, force);
    assert.deepEqual([bare.why, bare.plan], [[], (await made(own, null)).plan]);
  },
  "Fairy prices: each fountain's prepared row names one price question and one Pay call of minus the game's price": (_game, assert) => {
    assert.equal(FOUNTAINS.length, 6);
    const game: Record<string, number> = { fairy_din: 25, fairy_power: 50, fairy_farore: 100, fairy_wisdom: 200, fairy_nayru: 300, fairy_courage: 500 };
    for (const row of FOUNTAINS) {
      const p = pricesOf(row);
      assert.ok(p, "prepared data has the price events: " + row.key);
      assert.deepEqual(p!.map((e) => [e[2], e[3], e[4]]), [["Value", game[row.key], "ask"], ["Value", -game[row.key], "pay"]], row.key);
      assert.ok(p!.every((e) => e[0] === row.targets[0][0]), "in the fountain's own flow");
    }
  },
  "Fairy prices: the plan's price ops, beside Magic's in the same flow patch, and none for the game's own": (_game, assert) => {
    const none = songPlan(new Map(), null);
    assert.deepEqual(none, {});
    assert.deepEqual(songPlan(new Map(), null, false, false, null, false, new Map()), {});
    const plan = songPlan(new Map(), null, false, false, null, false, new Map([[frore, 120]]));
    assert.deepEqual(plan, { [PRICE + "fairy_farore"]: "120" });
    assert.deepEqual([...planPrices(plan)], [["fairy_farore", 120]]);
    const row = FOUNTAINS.find((f) => f.key === "fairy_farore")!;
    const [ask, pay] = pricesOf(row)!;
    const patches = songPatches(plan);
    assert.equal(patches.length, 1);
    assert.equal(patches[0].target, `Event/EventFlow/${frore}.bfevfl.zs`);
    assert.deepEqual("flow" in patches[0] ? patches[0].flow : null, [
      { op: "params", event: ask[1], set: { Value: 120 } }, { op: "params", event: pay[1], set: { Value: -120 } }]);
    // With Magic the fountain's question and handover are in the same patch
    const items = FOUNTAINS.map((f) => [giftHash(f.key), "Item_Bomb"] as const);
    const magic = songPlan(new Map(items), null, false, false, ["Item_Bomb"], false, new Map([[frore, 120]]));
    const both = songPatches(magic).filter((p) => p.target.includes(frore));
    assert.equal(both.length, 1, "one patch a flow");
    assert.equal("flow" in both[0] ? both[0].flow.length : 0, 4);
    assert.equal(new Set("flow" in both[0] ? both[0].flow.map((o) => o.event) : []).size, 4, "no event changed twice");
    // the restart check compares each value
    const checks = songChecks(plan, []);
    assert.equal(checks.error, "");
    assert.deepEqual(checks.patches, patches);
    assert.throws(() => songPlan(new Map(), null, false, false, null, false, new Map([["Dm_Other", 10]])));
    assert.throws(() => songPlan(new Map(), null, false, false, null, false, new Map([[frore, 0]])));
  },
  "Fairy prices: declarations count the flow patches and one texts patch an archive": async (_game, assert) => {
    const pb = new PlanBuilder(1, "s", "test");
    const bare = pb.build();
    pb.songs = songPlan(new Map(), null, false, false, null, false, new Map([[frore, 120], ["Dm_FairyFountain_Din", 1]]));
    const priced = pb.build();
    assert.equal(declarations(priced), declarations(bare) + 2);
    const words = await withFairyWords(priced, planPrices(priced.songs), archives, async (_l, label) =>
      line(fairyLabels(1).includes(label) ? 1 : 3));
    assert.equal(declarations(words.plan as typeof priced), declarations(priced) + 2);
  },
} satisfies Tests;
