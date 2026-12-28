// A dungeon's item on a shop's shelf says whose it is (bugs 838, 1030: the owner's pictures of 2026-12-25: a Training
// Ground small key at 180 and a Water Temple Boss Key at 10 were "Small Key" and "Boss Key"). A shelf's name is its row's
// ActorName, whose texts the game shows. Through the real content module.
import type { FakeGame, Tests } from "longshot/testing";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { FAMILIES, UNSAID, giveFor, giveRules, keepsWords } from "../src/families.ts";
import { FP } from "../src/fp.ts";
import { GIFT_BY_KEY, giftHash, giftRules } from "../src/gifts.ts";
import * as gifts from "../src/gifts.ts";
import type { KeysPlan } from "../src/keys.ts";
import { PARTS, PlanBuilder, toParts, type Plan } from "../src/plan.ts";
import { shelfActorId, type ShelfPlan, type ShopPlan } from "../src/shops.ts";
import { namedShelves, shelfNames, shelfNamesIn, textsOf } from "../src/shelfnames.ts";
import { additions } from "../src/pouchcopies.ts";
import { tierTexts } from "../src/tierwords.ts";
import { shop } from "./shoppiece.test.ts";
import { shopsInForce } from "../src/shopsales.ts";
import { countedAsDeclared } from "./served.ts";

const KEY = "Item_Dungeon_SmallKey", BOSS = "Item_Dungeon_BossKey", MAP = "Item_Dungeon_Map", COMPASS = "Item_Dungeon_Compass";
const SHELF = (id: string) => `Shop_M8065adcf_${shelfActorId(id)}`;
/** The tiers' names the game has no "You got" words for, in any of its sixteen languages (tools/test_tier_words.py). */
const NO_WORDS = ["Item_StickBag_Small", "Item_NutBag_Small", "Item_Range_Bow", "Item_Range_SlingShot", "Item_Gauntlet_Goron", "Item_Gauntlet_Silver", "Item_Gauntlet_Gold"];
/** Theirs, word for word as the owner approved them (2026-12-26). */
const SAID = [["You got a Deku Stick capacity upgrade!", "Check your inventory for your Deku Stick capacity."],
  ["You got a Deku Nut capacity upgrade!", "Check your inventory for your Deku Nut capacity."],
  ["You got the Fairy Bow!", "Check your inventory for your arrow capacity."], ["You got the Fairy Slingshot!", "Check your inventory for your Deku Seed capacity."],
  ["You got the Goron's Bracelet!", "Check your inventory for your strength level."], ["You got the Silver Gauntlets!", "Check your inventory for your strength level."],
  ["You got the Golden Gauntlets!", "Check your inventory for your strength level."]];
const FILE = "Banc/TestWood/TestWood_Child_Static.bcett.byml.zs";
/** Every kind, one key twice, one of a dungeon with no model of ours, and a shelf of another item. */
const HELD: readonly (readonly [string, string, string | null, string])[] = [   // id, item, dungeon, the name to show
  ["kokiri_0", KEY, "GerudoTrainingGround", "Gerudo Training Ground small key"], ["kokiri_1", BOSS, "WaterTemple", "Water Temple Boss Key"],
  ["kokiri_2", KEY, "ForestTemple", "Forest Temple key ring (5 keys)"], ["kokiri_3", MAP, "InsideTheDekuTree", "Deku Tree Map"],
  ["kokiri_4", COMPASS, "IceCavern", "Ice Cavern Compass"], ["bazaar_1", KEY, "GerudoTrainingGround", "Gerudo Training Ground small key"],
  ["bazaar_2", "Item_Boomerang", null, ""]];

function planOf(named: boolean): Plan {
  const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "shelf names test");
  pb.fp = FP;
  const S: ShelfPlan[] = HELD.map(([id, item], k) => ({ id, item, price: 10 + k, flag: `~N${k}`, g: "Shop_Heart" }));
  pb.sh = { t: ["RSDB/ActorInfo.Product.111.rstbl.byml.zs", "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs"], h: [147096, 70824], S, F: [FILE],
    P: S.map((_, k) => [0, (k + 1).toString(16).padStart(16, "0"), k]) as unknown as ShopPlan["P"], B: [], G: [] };
  const dk: KeysPlan = { n: HELD.filter(([, , d]) => d).map(([id, item, d]) => [giftHash(`shop_${id}`), `${item}_${d}`, "h"] as const), r: [["ForestTemple", 5]] };
  if (named) pb.dk = dk;
  return pb.build();
}
type Assert = Parameters<Extract<Tests[string], { run: unknown }>["run"]>[1];
/** A named shelf's item given by the shop, as the game does it: told by the shelf's name, and nothing of it held. */
function came(game: FakeGame, id: string): void { game.takeItem(SHELF(id), 1, "bought"); game.setHeld(SHELF(id), 0); }
type Outs = [string, string][];
async function content(game: FakeGame, plan: Plan): Promise<Outs> {
  const parts = toParts(plan);
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
  await game.frames(1);
  return Object.entries(game.content?.outputs ?? {}).map(([p, v]) => [p, typeof v === "string" ? v : JSON.stringify(v)]);
}
type Row = { key?: string; from?: string; set?: Record<string, unknown> };
/** The rows that set `field` of `key` in a table, from the module's own patches. */
const rowOf = (outs: Outs, table: string, key: string, field: string): Row | undefined => outs.filter(([p, v]) => p.startsWith("patches/") && v.includes(key))
  .map(([, v]) => JSON.parse(v) as { target?: string; rows?: Row[] }).filter((o) => String(o.target).startsWith(`RSDB/${table}.`))
  .flatMap((o) => o.rows ?? []).find((r) => r.key === key && r.set && field in r.set);
const pack = (outs: Outs, name: string): string => outs.filter(([p]) => p === `packs/${name}` || p.startsWith(`packs/${name}.`) || p.startsWith(`packs/${name}/`)).map(([, v]) => v).join("\n");
/** What the game calls `name`: its text in each language's pouch file, or null. */
const said = (outs: Outs, name: string, line: string): (string | null)[] => outs.filter(([p]) => p.startsWith("patches/texts"))
  .map(([, v]) => JSON.parse(v) as { file?: string; texts?: { label: string; text: string }[] }).filter((o) => o.file === "ActorMsg/PouchContent.msbt")
  .map((o) => o.texts?.find((t) => t.label === `${name}_${line}`)?.text ?? null);
async function start(game: FakeGame): Promise<void> { game.setSetting("seed", 5); await game.start(); }

export default {
  "bug 1030: a small key, a key ring, a Boss Key, a map and a compass on a shelf are each called by their dungeon": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const outs = await content(game, planOf(true));
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      for (const [id, item, dungeon, words] of HELD) {
        const name = String(rowOf(outs, "ActorInfo", SHELF(id), "ActorName")?.set?.ActorName);
        if (!dungeon) { assert.equal(name, item, "another item's shelf keeps its name"); continue; }
        assert.equal(name, SHELF(id), "by its own name, which the sale's watcher goes by (bug 1040)");
        const names = said(outs, name, "Name");
        assert.ok(names.length > 0 && names.every((t) => t === words), `${id}: ${name} is called ${JSON.stringify(names)}, not ${words}`);
        // (the game waits for a text it has not: each the game's own shelves have is there)
        for (const line of ["GetCaption", "GetMessage"]) assert.ok(said(outs, name, line).every((t) => !!t), `${id}: no ${line}`);
      }
    },
  },
  "bug 1030 (a guard, green before too): what such a shelf sells is the game's plain item, at its price, by its flag and on its own bag row, as before": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const plan = planOf(true), outs = await content(game, plan);
      for (const [k, [id, item]] of HELD.entries()) {
        const p = pack(outs, SHELF(id));
        assert.ok(new RegExp(`(add|component)-from PouchContentRef ${item}( |\\n|$)`).test(p), p);
        const row = rowOf(outs, "PouchActorInfo", SHELF(id), "BuyingPrice");
        assert.deepEqual([row?.from, row?.set], [item, { BuyingPrice: 10 + k, SellingPrice: 1 }]);
      }
      // (the start's read-back counts the bag table's rows, pouchcopies.ts, and a row of a new item moves the arrows': old bug 317)
      const added = [...new Set(outs.filter(([, v]) => /"target": ?"RSDB\/PouchActorInfo/.test(v))
        .flatMap(([, v]) => ((JSON.parse(v) as { rows?: Row[] }).rows ?? []).filter((r) => r.from).map((r) => String(r.key))))];
      const ours = additions(plan, false, true).map((e) => e.key);
      assert.deepEqual(added.filter((k) => k.includes("_M8065adcf_")).sort(), ours.sort(), "no row in the bag table but those the read-back knows");
      assert.deepEqual(plan.sh!.S.map((s) => Object.keys(s).includes("w")), HELD.map(() => false), "nothing of it in the kept plan");
    },
  },
  "bug 1030: with less room than the names need none is declared, and the shelves are called as the game's; the seed is as whole": (_game, assert) => {
    const plan = planOf(true), all = textsOf(shelfNames(plan)).length;
    assert.equal(all, 18, "three texts a shelf");
    assert.equal(shelfNamesIn(plan, all).size, 6);
    const none = shelfNamesIn(plan, all - 1);
    assert.equal(none.size, 0);
    assert.equal(namedShelves(plan.sh!, none), plan.sh, "the plan's own shelves");
  },
  // Seen in the game (2026-12-25, three sales in the Bazaar, each known only a minute later or at the next): the save made
  // while the map's was open has it told by the shelf's name, "got":["Shop_M8065adcf_ShelfGeneral6"], and no save after them
  // has a trace of the item, by either name.
  ...Object.fromEntries([KEY, BOSS, MAP, COMPASS].map((item) => [`bug 1040: ${item} bought from a named shelf: the sale is known as its item comes, not a minute later`, {
    fake: true, run: async (game: FakeGame, assert: Assert) => {
      const { pay, sold, messages } = await shop(game, item, [2, 5], undefined, "general");
      await pay(2, 80);
      await game.frames(30);
      assert.deepEqual(sold, [], "not before its item comes");
      came(game, "general_2");
      await game.frames(3);
      assert.deepEqual(sold, ["general_2"], messages.join(" | "));
      assert.ok(messages.some((m) => m.includes("general_2 bought (its item came)")), messages.join(" | "));
      await pay(5, 70);
      came(game, "general_5");
      await game.frames(3);
      assert.deepEqual(sold, ["general_2", "general_5"], "each once");
      await game.frames(61 * 60);
      assert.deepEqual(sold, ["general_2", "general_5"], "and never again");
    }, timeout: 9000,
  }])),
  "bug 1040: with no cursor to read, the shelf's name tells which of two alike was bought": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, messages } = await shop(game, BOSS, [2, 5], undefined, "general");
      await pay(-1, 80);
      came(game, "general_5");
      await game.frames(3);
      assert.deepEqual(sold, ["general_5"], messages.join(" | "));
    },
  },
  "bug 1040 (a guard, green before too): the name of a shelf that was not paid for marks none": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, messages } = await shop(game, BOSS, [2, 5], undefined, "general");
      came(game, "general_5");
      await game.frames(3);
      await pay(2, 80);
      came(game, "general_7");
      await game.frames(30);
      assert.deepEqual(sold, [], messages.join(" | "));
    },
  },
  // (a stall at the payment, or both in one frame: the shelf's name can be told before the purse is seen to go down)
  ...Object.fromEntries((["the payment seen first", "both in one frame", "the name told first", "the name told first, the payment seen a second later"] as const).flatMap((order, o) =>
    ([["the cursor on it", 5], ["no cursor to read", -1]] as const).map(([what, cursor]) => [`bug 1040: ${order}, ${what}: the sale is known at once, and once`, {
      fake: true, run: async (game: FakeGame, assert: Assert) => {
        const { pay, sold, messages } = await shop(game, BOSS, [2, 5], undefined, "general");
        if (o === 0) { await pay(cursor, 80); await game.frames(30); }
        came(game, "general_5");
        if (o >= 2) { await game.frames(o === 3 ? 60 : 2); assert.deepEqual(sold, [], "never without a payment"); }
        if (o > 0) await pay(cursor, 80);
        await game.frames(3);
        assert.deepEqual(sold, ["general_5"], messages.join(" | "));
        assert.ok(messages.some((m) => m.includes("general_5 bought (its item came)")), messages.join(" | "));
        // (told again, and another payment of that price: the name was used up)
        came(game, "general_5");
        await game.frames(3);
        await pay(-1, 70);
        await game.frames(61 * 60);
        assert.deepEqual(sold, ["general_5"], messages.join(" | "));
      }, timeout: 9000,
    }]))),
  ...Object.fromEntries(([
    ["no payment within three seconds", async (game) => { await game.frames(200); }],
    ["another map", async (game) => { game.enterMap("Field"); await game.frames(5); game.enterMap("Town_Adult"); await game.frames(5); }],
    ["a load", async (game) => { game.setState({ mode: "loading" }); await game.frames(5); game.setState({ mode: "play" }); await game.frames(5); }],
    ["a save loaded with no loading seen", async (game) => { game.saveGame(1); game.loadSlot(1); await game.frames(1); }],
    ["the title", async (game) => { game.setState({ mode: "title" }); await game.frames(5); game.setState({ mode: "play" }); await game.frames(5); }],
    ["another seed", async (_game, again) => { again(); }],
  ] as [string, (game: FakeGame, again: () => void) => Promise<void>][]).map(([what, between]) => [`bug 1040: a shelf's name told, then ${what}: it is forgotten, with one line, and a payment after it marks nothing by it`, {
    fake: true, run: async (game: FakeGame, assert: Assert) => {
      const { pay, sold, checks, messages } = await shop(game, BOSS, [2, 5], undefined, "general");
      came(game, "general_5");
      await game.frames(2);
      await between(game, () => shopsInForce({ S: checks.map((c) => ({ id: c.id, flag: c.shelf.flag, price: 10, item: BOSS, g: "Goods" })) } as unknown as ShopPlan, "other"));
      for (const c of checks) game.setFlag(c.shelf.flag, 1, { kind: "bool" });
      await game.frames(20);
      const lines = (): number => messages.filter((m) => m.includes("general_5") && m.includes("forgotten")).length;
      assert.equal(lines(), 1, "at once, not by its time: " + messages.join(" | "));
      await pay(-1, 80);
      await game.frames(200);
      assert.deepEqual(sold, [], messages.join(" | "));
      assert.equal(lines(), 1, messages.join(" | "));
    },
  }])),
  "bug 1040: a shelf's name told, then a payment of another price: not taken for it": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, checks, messages } = await shop(game, BOSS, [2, 5], undefined, "general");
      (checks[1]!.shelf as { price: number }).price = 40;
      came(game, "general_5");
      await game.frames(2);
      await pay(-1, 80);
      await game.frames(200);
      assert.deepEqual(sold, [], messages.join(" | "));
      assert.ok(messages.some((m) => m.includes("general_5") && m.includes("forgotten")), messages.join(" | "));
    },
  },
  "bug 1040: a shelf's name told, then a payment with the cursor on another of that price: that one waits for its own item": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, messages } = await shop(game, BOSS, [2, 5], undefined, "general");
      came(game, "general_5");
      await game.frames(2);
      await pay(2, 80);
      await game.frames(30);
      assert.deepEqual(sold, [], messages.join(" | "));
      came(game, "general_2");
      await game.frames(3);
      assert.deepEqual(sold, ["general_2"], messages.join(" | "));
    },
  },
  "bug 1040: a second shelf's name told while the first sale is still open, its payment seen after: both are known, each once": {
    fake: true, run: async (game, assert) => {
      const { pay, sold, checks, messages } = await shop(game, BOSS, [2, 5], undefined, "general");
      (checks[1]!.shelf as { price: number }).price = 40;
      await pay(2, 80);
      came(game, "general_2");
      came(game, "general_5");
      await pay(-1, 40);
      await game.frames(3);
      assert.deepEqual(sold, ["general_2", "general_5"], messages.join(" | "));
    },
  },
  "bug 1030: a seed with no dungeon item on a shelf declares what it did, to the letter": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const outs = await content(game, planOf(false));
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      assert.ok(!outs.some(([p, v]) => /Shop_M8065adcf_\w+_(Name|GetMessage|GetCaption)"/.test(v)));
      for (const [id, item] of HELD) assert.equal(rowOf(outs, "ActorInfo", SHELF(id), "ActorName")?.set?.ActorName, item);
    },
  },
  // Seen in the game (2026-12-26): a shelf's Medium stick bag gave the first bag, rightly, told by the words of the bag
  // that holds 20; the log: "rewards: a gift's item has no item-get text label: Item_StickBag_Medium's shown".
  "bug 1249: every tier an event can give in place of the seed's has \"You got\" words, so the seed's tier's are not shown for it": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const outs = await content(game, planOf(false));
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      for (const [k, item] of NO_WORDS.entries()) for (const [n, line] of ["GetMessage", "GetCaption"].entries()) {
        const texts = said(outs, item, line);
        assert.ok(texts.length > 0 && texts.every((t) => t === SAID[k][n]), `${item}_${line}: ${JSON.stringify(texts)}`);
      }
      for (const item of NO_WORDS) assert.deepEqual(said(outs, item, "Name").filter((t) => t !== null), [], `${item}: its name in the menu is the game's`);
    },
  },
  // (Progressive items is no row of the menu, and a stored plan does not say it: it reads as on in every one, fixed.ts
  //  savedSettings. So Off is asked of what decides it.)
  "bug 1249 (a guard): with Progressive items Off no word is declared": (_game, assert) => {
    assert.deepEqual([tierTexts(false).length, tierTexts(true).length], [0, 14]);
    assert.deepEqual(UNSAID, NO_WORDS);
  },
  "bug 1249: a Bow, a Slingshot or gauntlets the game names by their second spelling, as a chest's, keep the game's own words, and no other does": (_game, assert) => {
    const kept = (level: number): string[] => giveRules(FAMILIES.map(() => level)).filter(([name, give]) => keepsWords(name, give)).map(([name]) => name).sort();
    assert.deepEqual(kept(0), ["Armor_Child_Gauntlet_Goron", "Weapon_Range_Bow", "Weapon_Range_SlingShot"]);
    assert.deepEqual([kept(1), kept(2)], [["Armor_Adult_Gauntlet_Silver"], ["Armor_Adult_Gauntlet_Gold"]]);
  },
  "bug 1249: Darunia, whose own prize is the Bracelet by its first spelling, giving it for the seed's gauntlets keeps the game's own words": (_game, assert) => {
    type Rule = { gives: string; item: string };
    /** The rule main.ts sets for a gift, with what Link holds (none: as before the cure, no word of the text). */
    const setFor = (r: Rule, map: string): { give: { item: string; text?: string } } =>
      (gifts as { giftReward?: (r: Rule, map: string) => { give: { item: string; text?: string } } }).giftReward?.(r, map) ?? { give: { item: r.item } };
    const darunia = (seeds: string, held: string[]): { item: string; text?: string } => {
      const [rule] = giftRules("GoronCity", new Map([["darunia", seeds]])).rules;
      return setFor({ ...rule, item: giveFor(rule.item, (item) => Number(held.includes(item))) }, "GoronCity").give;
    };
    for (const seeds of ["Item_Gauntlet_Silver", "Item_Gauntlet_Gold"])
      assert.deepEqual(darunia(seeds, []), { item: "Item_Gauntlet_Goron", text: "keep" }, `${seeds}, no Bracelet held`);
    // (another tier, or another thing: that item's words, never the Bracelet's)
    assert.deepEqual(darunia("Item_Gauntlet_Gold", ["Item_Gauntlet_Goron"]), { item: "Item_Gauntlet_Silver" });
    assert.deepEqual(darunia("Item_Quiver_Medium", []), { item: "Item_Range_Bow" });
    // (no other gift's own item is one the mod has words for, by either spelling)
    assert.deepEqual([...GIFT_BY_KEY.values()].filter((g) => g.olds.some((old) => UNSAID.includes(old) || UNSAID.some((item) => keepsWords(old, item)))).map((g) => g.key), ["darunia"]);
  },
} satisfies Tests;
