// "Still needs" (rules.ts inLogic): the seed's rule (checks.txt, the seed maker's own) less what Link holds, said in the
// parts the seed maker builds it from. Before, the Colossus soil Skulltula said "Fairy Slingshot, Bomb
// Bag, Boomerang, Lens of Truth, Hover Boots, Longshot, a bottle, Hookshot, Ruto's Letter": the seed maker's way to grow
// up (its ADULT: the three Spiritual Stones' dungeons' items, and Ruto's Letter for Jabu-Jabu) and to reach the desert
// (its DESERT: Lens, Hover Boots and Longshot, all three), spelled out as items. Here they are said as those parts, the
// words marked "about". Only the seed can say which ways are alternatives.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { inLogic, LOGIC_ITEMS, type Have, type Logic } from "../src/rules.ts";
import { needsText } from "../src/trackview.ts";
import { readChecks } from "../src/checks.ts";
import { setFiles, startChecks, tracked } from "../src/checkspage.tsx";
import { SHOW_LETTER } from "../src/bottles.ts";

const holding = (...items: string[]): Have => ({ count: (i) => (items.includes(i) ? 1 : 0), keys: () => ({ got: 0, all: 1 }) });
const COLOSSUS_SOIL = "SL,BB,BM,LT,HB,LS,BO,HS,RL";   // (seed 70412's checks.txt, Desert Colossus, Gold Skulltula, bean soil)
const FOREST_BOW = "SL,BB,BM,BW,HB,LS,GB,HS,RL,K4";  // (seed 70412's Forest Temple Big chest, room 17)
const STONES = ["Item_Stone_Forest", "Item_Stone_Fire", "Item_Stone_Water"];

export default {
  "needs: the Colossus soil Skulltula with nothing: a bottle, then the desert's way and growing up, as parts, about": async (_game, assert) => {
    const l = inLogic(COLOSSUS_SOIL, [], holding(), new Set(), "DesertColossus");
    assert.equal(l.state, "out");
    assert.equal(needsText(l), "Still needs (about): an empty bottle; desert route: Lens of Truth, Hover Boots, Longshot; stone dungeons: Fairy Slingshot, Bomb Bag, Boomerang, Ruto's Letter");
  },
  "needs: an item and its own later step are named once, by the later step (bug 1106)": async (_game, assert) => {
    const say = (rule: string, ...items: string[]): string => needsText(inLogic(rule, [], holding(...items), new Set(), "Nowhere"));
    assert.equal(say("LS,HS"), "Still needs: Longshot");
    assert.equal(say("HS,BB,LS"), "Still needs: Bomb Bag, Longshot");
    assert.equal(say("GB,SG,GG,AW,GW,SS,GS"), "Still needs: Golden Gauntlets, Giant's Wallet, Golden Scale");
    assert.equal(say("LS,HS", "Item_Hookshot"), "Still needs: Longshot (has: Hookshot)", "the step held is had, the next needed");
    assert.equal(say("LS,HS,BB", "Item_Longshot"), "Still needs: Bomb Bag (has: Longshot)");
    // (ways: the steps count as before in which way is nearest; what is said of the nearest is each thing once)
    assert.equal(say("LS,HS,BB/LS,HS,BM"), "Still needs: Longshot, and one of Bomb Bag or Boomerang");
    assert.equal(say("LS,HS/LS,BM"), "Still needs: Longshot", "a way that asks for nothing more leaves no other to name");
    assert.equal(say("LS,HS/BB,BM"), "Still needs: Longshot; or Bomb Bag, Boomerang");
    assert.equal(say("HS,BB/LS,BB"), "Still needs: Hookshot, Bomb Bag", "the later step is no other choice where the item itself will do");
    assert.equal(say("HS/BB/LS"), "Still needs: one of Hookshot or Bomb Bag");
    assert.equal(say("LT,HB,LS,HS"), "Still needs (about): desert route: Lens of Truth, Hover Boots, Longshot");
    // (no pair: word for word as before)
    assert.equal(say("SL,BB/SL,LE"), "Still needs: Fairy Slingshot, and one of Bomb Bag or Zelda's Letter");
    assert.equal(say("HS,GB,SS,AW"), "Still needs: Hookshot, Goron's Bracelet, Silver Scale, Adult's Wallet");
  },
  "needs: the answers to 10,000 made-up rules are those of the old, plain working out (bug 1151's quicker one)": async (_game, assert) => {
    // (the old forms, frozen here as they were at e913f49f with the words they read: nothing of rules.ts but inLogic itself
    //  and LOGIC_ITEMS, so a slip in its table, its patterns or its order shows. A word or an item changed on purpose is changed here too)
    const WORDS = new Map([
      "DS|Deku Shield|Weapon_Shield_Deku; ML|the milk bottle|Item_Bottle_Milk; KS|Kokiri Sword|Weapon_Sword_Kokiri",
      "SL|Fairy Slingshot|Weapon_Range_SlingShot; BB|Bomb Bag|Item_BombBag_Small Item_BombBag_Medium Item_BombBag_Large",
      "BM|Boomerang|Item_Boomerang; LT|Lens of Truth|Item_GlassTruth; BW|Fairy Bow|Weapon_Range_Bow",
      "HM|Megaton Hammer|Item_Hammer; IB|Iron Boots|Armor_Adult_HeavyBoot; HB|Hover Boots|Armor_Adult_HoverBoot",
      "LS|Longshot|Item_Longshot; SG|Silver Gauntlets|Armor_Adult_Gauntlet_Silver Armor_Adult_Gauntlet_Gold",
      "MS|Mirror Shield|Weapon_Shield_Mirror; GG|Golden Gauntlets|Armor_Adult_Gauntlet_Gold",
      "GB|Goron's Bracelet|Item_Gauntlet_Goron Armor_Adult_Gauntlet_Silver Armor_Adult_Gauntlet_Gold",
      "SS|Silver Scale|Item_Scale_Silver Item_Scale_Gold; AW|Adult's Wallet|Item_Wallet_Medium Item_Wallet_Large",
      "GW|Giant's Wallet|Item_Wallet_Large; ZL|Zelda's Lullaby|Item_Melody_ZeldaLullaby",
      "EP|Epona's Song|Item_Melody_EponaSong; SR|Saria's Song|Item_Melody_SariaSong; ST|Song of Time|Item_Melody_TimeSong",
      "SO|Song of Storms|Item_Melody_StormSong; RQ|Requiem of Spirit|Item_Melody_SpiritRequiem",
      "NC|Nocturne of Shadow|Item_Melody_ShadowNocturne; SU|Sun's Song|Item_Melody_SunSong",
      "MI|Minuet of Forest|Item_Melody_ForestMinuet; BF|Bolero of Fire|Item_Melody_FireBolero",
      "GT|Goron Tunic|Armor_Adult_Goron; ZT|Zora Tunic|Armor_Adult_Zora; BO|an empty bottle|Item_Bottle",
      "LE|Zelda's Letter|Item_ZeldaLetter; FO|an ocarina|Item_Ocarina_Fairy Item_Ocarina_Time",
      "MG|magic|Item_MagicMeter Item_FairyBless_MPDouble; MW|Master Sword|Weapon_Sword_Master",
      "HS|Hookshot|Item_Hookshot Item_Longshot; DF|Din's Fire|Item_DinFire; GS|Golden Scale|Item_Scale_Gold",
      "FA|Fire Arrows|Item_Arrow_Fire; LA|Light Arrows|Item_Arrow_Light; RL|Ruto's Letter|Item_Bottle_Letter",
      "BC|Bombchus|Item_Bombchu"
    ].flatMap((row) => row.split("; ")).map((x) => { const [code, name, items] = x.split("|"); return [code, { name, items: items.split(" ") }] as const; }));
    const DUNGEONS: Record<string, [folder: string, name: string]> = { 0: ["InsideTheDekuTree", "the Deku Tree's"], 4: ["ForestTemple", "the Forest Temple's"], 5: ["FireTemple", "the Fire Temple's"], 11: ["InsideGanonCastle", "Ganon's Castle's"] };
    const TOKEN = "Item_Token_Gold", MEDALS = ["Forest", "Fire", "Water", "Shadow", "Spirit", "Light"].map((x) => `Item_Medal_${x}`), UNKNOWN = "an item this page does not know";
    const medals = (n: string): string => `${n} medallion${n === "1" ? "" : "s"}`;
    const lacks = (codes: string[], have: Have): string[] => codes.flatMap((w) => {
      if (!w || w === "-") return [];
      const [, kind, n] = /^([KBTM])(\d+)$/.exec(w) ?? [];
      if (kind === "K" || kind === "B") {
        if (!DUNGEONS[n]) return [];
        const { got, all } = have.keys(DUNGEONS[n][0], kind === "B");
        return all === 0 || got >= all ? [] : [`${DUNGEONS[n][1]} ${kind === "B" ? "Boss Key" : `small keys (${got} of ${all})`}`];
      }
      if (kind === "T") return have.count(TOKEN) >= Number(n) ? [] : [`${n} Gold Skulltula tokens`];
      if (kind === "M") return MEDALS.filter((m) => have.count(m) > 0).length >= Number(n) ? [] : [medals(n)];
      const item = WORDS.get(w);
      if (item?.items.some((x) => have.count(x) > 0)) return [];
      return [w === "BO" && have.letterBottle ? "an empty bottle (show Ruto's Letter to King Zora)" : item?.name ?? UNKNOWN];
    });
    const nameOf = (w: string): string => {
      const [, kind, n] = /^([KBTM])(\d+)$/.exec(w) ?? [];
      if (kind === "K" || kind === "B") return `${DUNGEONS[n]?.[1] ?? "a dungeon's"} ${kind === "B" ? "Boss Key" : "small keys"}`;
      return kind === "T" ? `${n} Gold Skulltula tokens` : kind === "M" ? medals(n) : WORDS.get(w)?.name ?? UNKNOWN;
    };
    const GROUPS = [{ label: "desert route", sign: ["LT", "HB", "LS"], codes: ["LT", "HB", "LS", "HS"] }, { label: "stone dungeons", sign: ["SL", "BB", "BM"], codes: ["KS", "SL", "BB", "BM", "RL"] }];
    const EARLIER = new Map([...WORDS.values()].map((l) => [l.name, [...WORDS.values()].filter((e) => e.items.length > l.items.length && l.items.every((i) => e.items.includes(i))).map((e) => e.name)]));
    const once = (names: string[]): string[] => names.filter((n) => !names.some((o) => EARLIER.get(o)?.includes(n)));
    const choice = (ways: string[]): string => {
      const each = [...new Set(ways)];
      if (each.length < 2) return each[0] ?? "";
      if (each.some((w) => w.includes(","))) return each.join("; or ");
      const shown = each.length > 7 ? 6 : each.length;
      return "one of " + each.slice(0, shown).map((w, i) => (i === 0 ? "" : i + 1 === each.length ? " or " : ", ") + w).join("") + (shown < each.length ? ` or ${each.length - shown} others` : "");
    };
    let stepsOut = 0, repeats = 0;
    const plain = (rule: string, after: string[], have: Have, done: Set<string>): Logic => {
      if (!rule || rule.startsWith("?")) return { state: "unknown", words: "" };
      const ways = rule.split("/").map((w) => ({ codes: w.split(",").filter((x) => x && x !== "-"), miss: lacks(w.split(","), have) }));
      if (ways.some((w) => !w.miss.length)) {
        const left = ["Forest", "Fire", "Water", "Shadow", "Spirit"].filter((t) => after.includes(`${t}Temple`) && !done.has(`${t}Temple`));
        if (!left.length) return { state: "in", words: "In logic" };
        return { state: "after", words: `In logic after the ${left.length === 1 ? `${left[0]} Temple` : `${left.slice(0, -1).join(", ")} and ${left[left.length - 1]} Temples`}` };
      }
      const partsOf = (codes: string[]) => GROUPS.filter((p) => p.sign.every((x) => codes.includes(x)));
      const best = Math.min(...ways.map((w) => w.miss.length));
      const nearest = ways.filter((w) => w.miss.length === best).map((w) => ({ codes: w.codes, names: once(w.miss), parts: partsOf(w.codes) }));
      const about = nearest.some((w) => w.parts.length > 0);
      const least = nearest.filter(({ names: x }) => !nearest.some(({ names: o }) => o.join() !== x.join()
        && o.every((v) => x.includes(v) || x.some((w) => EARLIER.get(w)?.includes(v))) && (o.length < x.length || o.some((v) => !x.includes(v)))));
      if (least.length < nearest.length) stepsOut++;
      const bare = nearest.filter((w) => !w.parts.length).map((w) => w.names.join());
      if (new Set(bare).size < bare.length) repeats++;
      const lacking = (codes: string[]): string => once(lacks(codes, have)).join(", ");
      const texts = least.map(({ codes, parts }) => {
        const inPart = (c: string) => parts.find((p) => p.codes.includes(c));
        return [lacking(codes.filter((c) => !inPart(c))), ...parts.map((p) => [p.label, lacking(codes.filter((c) => inPart(c) === p))]).filter((g) => g[1]).map((g) => g.join(": "))].filter(Boolean).join("; ");
      });
      const has = once(ways[0].codes.filter((c) => ways.every((w) => w.codes.includes(c)) && !lacks([c], have).length).map(nameOf));
      const start = `Still asked for${about ? " (about)" : ""}: `;
      const told = [...new Set(least.map((w) => w.names.join(", ")))].map((w) => w.split(", "));
      const shared = told.length > 1 ? told[0].filter((x) => told.every((w) => w.includes(x))) : [];
      const words = new Set(texts).size === 1 ? texts[0]
        : shared.length ? `${shared.join(", ")}, and ${choice(told.map((w) => w.filter((x) => !shared.includes(x)).join(", ")))}` : choice(told.map((w) => w.join(", ")));
      return { state: "out", words: start + words, ...(has.length ? { has } : {}) };
    };
    // (two ways that lack the same, one of them by the desert's part: neither is left out for the other)
    for (const rule of ["LT,HB,LS/HB,LS", "HB,LS/LT,HB,LS"]) {
      const have = holding("Item_GlassTruth"), said = inLogic(rule, [], have, new Set());
      assert.deepEqual(said, plain(rule, [], have, new Set()), rule);
      assert.equal(said.words, "Still asked for (about): Hover Boots, Longshot", rule);
    }
    // (every word alone, held and not, and beside a word that is lacked: its name both ways)
    const NOTHING: Have = { count: () => 0, keys: () => ({ got: 0, all: 2 }) }, ALL: Have = { count: () => 100, keys: () => ({ got: 2, all: 2 }) };
    const every = [...WORDS.keys(), "K0", "K4", "B5", "K11", "K12", "T30", "M1", "M3", "XX"];
    for (const code of every) for (const have of [NOTHING, ALL, { ...ALL, count: (i: string) => (WORDS.get(code)?.items.includes(i) || /Token|Medal/.test(i) ? 100 : 0) }])
      for (const rule of [code, `${code},DS`, `${code},LA`]) assert.deepEqual(inLogic(rule, [], have, new Set()), plain(rule, [], have, new Set()), rule);
    let seed = 1151;
    const below = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    // (the items with steps three times as often: they alone make one way say another's)
    const steps = ["HS", "LS", "GB", "SG", "GG", "AW", "GW", "SS", "GS"], codes = [...every, ...steps, ...steps];
    const some = (n: number): string[] => Array.from({ length: n }, () => codes[below(codes.length)]);
    const states: Record<string, number> = { in: 0, after: 0, out: 0, unknown: 0 }, kinds = { choices: 0, has: 0, empty: 0, dash: 0, keysPart: 0, tokensHeld: 0, medalsHeld: 0 };
    for (let i = 0; i < 10000; i++) {   // (20,000 are more than a test's memory holds)
      const base = some(below(3)), desert = i % 10 === 0 ? ["LT", "HB", "LS", "HS"] : [], stone = i % 15 === 0 ? ["SL", "BB", "BM"] : [];
      const ways = Array.from({ length: 1 + below(6) }, () => [...new Set([...base, ...(below(2) ? desert : stone), ...some(1 + below(4))])].join(","));
      if (below(3) === 0) ways.push(`${ways[0]},${some(1)[0]}`);   // (often the same way again, less what is held)
      if (below(6) === 0) {   // (an item, or its later step: beside one other way at most, so that both are often nearest)
        const [now, later] = [["HS", "LS"], ["GB", "SG"], ["SG", "GG"], ["AW", "GW"], ["SS", "GS"]][below(5)];
        ways.splice(0, Math.max(1, ways.length - below(2)), `${ways[0]},${now}`, `${ways[0]},${later}`);
      }
      if (below(25) === 0) { ways.splice(below(ways.length + 1), 0, ""); kinds.empty++; }
      if (below(25) === 0) { ways.splice(below(ways.length + 1), 0, "-"); kinds.dash++; }
      const rule = (below(50) === 0 ? "?" : "") + ways.join("/");
      const held = new Set([...LOGIC_ITEMS, ...MEDALS].filter(() => below(10) < i % 5)), tokens = below(2) * (29 + below(2)), keys = below(4), counts = new Map<string, number>();
      const have: Have = { count: (x) => (x === TOKEN ? tokens : held.has(x) ? 1 : 0), letterBottle: i % 7 === 0,
        keys: (d, boss) => { const k = d + boss; if (!counts.has(k)) counts.set(k, keys); return keys === 3 ? { got: 0, all: 0 } : { got: counts.get(k)!, all: 2 }; } };
      const temples = ["Forest", "Fire", "Water", "Shadow", "Spirit"].map((t) => `${t}Temple`);
      const after = below(2) ? temples.filter(() => below(2)) : [], done = new Set(temples.filter(() => below(3) === 0));
      const said = inLogic(rule, after, have, done);
      assert.deepEqual(said, plain(rule, after, have, done), `${rule} after ${after.join(" ")} holding ${[...held].join(" ")}, ${tokens} tokens, keys ${keys}`);
      states[said.state]++;
      if (/; or |one of /.test(said.words)) kinds.choices++;
      if (said.has) kinds.has++;
      if (/\(1 of 2\)/.test(said.words)) kinds.keysPart++;
      if (said.has?.includes("30 Gold Skulltula tokens")) kinds.tokensHeld++;
      if (said.has?.some((x) => /medallion/.test(x))) kinds.medalsHeld++;
    }
    // (each of these really happened, and often: else the comparison above says nothing of it)
    const counted = JSON.stringify({ ...states, ...kinds, stepsOut, repeats });
    log.info(`[measure] made-up rules: ${counted}`);
    assert.ok(states.out > 5000 && states.in > 500 && states.after > 500 && states.unknown > 100 && kinds.choices > 1500 && kinds.has > 1500, counted);
    assert.ok(kinds.empty > 200 && kinds.dash > 200 && kinds.keysPart > 200 && kinds.tokensHeld > 25 && kinds.medalsHeld > 50, counted);
    assert.ok(stepsOut > 400 && repeats > 400, `a later step takes a way out ${stepsOut} times, the same way twice ${repeats}`);
  },
  "needs: Requiem only helps on a route the seed lists": async (_game, assert) => {
    const have = holding("Item_Melody_SpiritRequiem", "Item_Bottle");
    assert.match(needsText(inLogic(COLOSSUS_SOIL, [], have, new Set(), "DesertColossus")), /Lens of Truth/);
    assert.equal(inLogic(COLOSSUS_SOIL + "/RQ,BO", [], have, new Set(), "DesertColossus").state, "in");
    assert.equal(inLogic("LT,HB,LS,HS/RQ,LT", [], have, new Set(), "SpiritTemple").state, "out");
  },
  "needs: holding the stones cannot fill in missing items": async (_game, assert) => {
    const l = inLogic(FOREST_BOW, [], holding(...STONES), new Set(), "ForestTemple");
    assert.match(needsText(l), /stone dungeons: Fairy Slingshot, Bomb Bag, Boomerang, Ruto's Letter$/);
  },
  "needs: Kakariko's windmill has one chest in each of the village's two maps: the map goes by the Forest, Fire and Water Temples": async (_game, assert) => {
    const THREE = ["ForestTemple", "FireTemple", "WaterTemple"];
    const state = (id: string, done: string[], played: boolean) => inLogic("LS", [], holding("Item_Longshot"), new Set(done), "KakarikoVillage", id, played).state;
    for (const played of [false, true]) {
      for (const done of [[], ["ShadowTemple"], ["ForestTemple", "WaterTemple"]]) {
        assert.equal(state("a58e4896b72a2f2a", done, played), "in", `the first village's chest, done: ${done.join(", ") || "none"}, the Nocturne's scene ${played ? "" : "not "}played`);
        assert.equal(state("b588e3f93990af69", done, played), "out", `the later village's chest, done: ${done.join(", ") || "none"}`);
      }
      for (const done of [THREE, [...THREE, "ShadowTemple"]]) {
        assert.equal(state("a58e4896b72a2f2a", done, played), "out", "the three done: the first village is gone");
        assert.equal(state("b588e3f93990af69", done, played), "in", "the three done: the later village, also after the Shadow Temple");
        assert.equal(state("641cb89abbda74c4", done, played), "out", "the three done: the first village's pots are gone with it");
      }
    }
  },
  "needs: a rule with no part of the seed maker's in it is said as before, not about": async (_game, assert) => {
    assert.equal(needsText(inLogic("HS", [], holding(), new Set(), "KokiriForest")), "Still needs: Hookshot");
    assert.equal(needsText(inLogic("BB/SL", [], holding(), new Set(), "KokiriForest")), "Still needs: one of Bomb Bag or Fairy Slingshot");
    // (the desert's items in a check away from the desert: no Requiem shortcut)
    assert.match(needsText(inLogic(COLOSSUS_SOIL, [], holding("Item_Melody_SpiritRequiem"), new Set(), "HyruleField")), /Lens of Truth, Hover Boots, Longshot/);
  },

  "Bug 902: with Ruto's Letter not shown yet, a missing bottle's words say to show it to King Zora once he can be reached; words only": {
    fake: true, run: async (game, assert) => {
      const PLAIN = "Still needs: an empty bottle", SHOW = "Still needs: an empty bottle (show Ruto's Letter to King Zora)";
      const LETTER = "Item_Bottle_Letter", SCALE = "Item_Scale_Silver", id = "00000000000090a1", two = "00000000000090a2";
      const rows = [
        `Zora's Domain|The Zoras' diving game|ZoraDomain|C|0 0 0|SS/BB,ZL,FO|00000000000090a0|Item_Scale_Gold`,
        `Test Field|Gold Skulltula, bean soil|TestField|C|0 0 0|BO|${id}|Item_Token_Gold`,
        `Test Field|Gold Skulltula, the other soil|TestField|C|0 0 0|BO,HM/BO,BW|${two}|Item_Token_Gold`];
      const page = (lines: string[]) => setFiles({ "checks.txt": lines.join("\n"), "rando_stamp.txt": "seed 7\n" });
      await game.start();
      startChecks(null, "", "", null, null);
      page(rows);
      game.setFlag(SHOW_LETTER, 0, { kind: "bool" });
      const says = async (check = id): Promise<string> => { await game.frames(60); return needsText(tracked.logicOf(check)); };
      game.setHeld(SCALE, 1);
      assert.equal(await says(), PLAIN, "no Letter");
      game.setHeld(SCALE, 0);
      game.setHeld(LETTER, 1);
      assert.equal(await says(), PLAIN, "the Letter, and no way to King Zora");
      game.setHeld(SCALE, 1);
      assert.equal(await says(), SHOW, "the Letter, and King Zora can be reached");
      assert.equal(tracked.logicOf(id)?.state, "out", "not in logic by it");
      assert.equal(await says(two), "Still needs: an empty bottle (show Ruto's Letter to King Zora), and one of Megaton Hammer or Fairy Bow");
      // an empty bottle beside the Letter: in logic, as before
      game.setHeld("Item_Bottle_Fairy", 1);
      assert.equal(await says(), "In logic");
      assert.equal(await says(two), "Still needs: one of Megaton Hammer or Fairy Bow (has: an empty bottle)");
      game.setHeld("Item_Bottle_Fairy", 0);
      assert.equal(await says(), SHOW, "that bottle gone again");
      // shown to King Zora: his flag alone (the bottle not read yet) says nothing more of the Letter
      game.setFlag(SHOW_LETTER, 1, { kind: "bool" });
      assert.equal(await says(), PLAIN, "after it was shown");
      game.setFlag(SHOW_LETTER, 0, { kind: "bool" });
      // a page without the diving game (Quest Rewards off) cannot tell whether he can be reached
      page(rows.slice(1));
      assert.equal(await says(), PLAIN, "no diving game on the page");
      assert.deepEqual(game.faults, []);
    },
  },

  "Bug 344: Open Forest frees only Saria's bridge gift on saved seeds": (_game, assert) => {
    const bridge = "07db33e50254c859";
    const empty = { count: () => 0, keys: () => ({ got: 0, all: 1 }) };
    for (const flags of ["11", "01", "10", ""]) {
      const checks = readChecks({
        "rando_stamp.txt": "placement 66 seed 9" + (flags ? " open " + flags + " flags" : ""),
        "checks.txt": [
          "Kokiri Forest|Saria's gift, on the bridge|KokiriForest|C|-115 114 -38|SL,BB,GB,SO,FO|" + bridge,
          "Sacred Forest Meadow|Saria's lesson|SacredForestMeadow|C|1 2 3|SL,FO|" + "0123456789abcdef",
        ].join("\n"),
      });
      const states = checks.map(c => inLogic(c.rule, c.after, empty, new Set()).state);
      assert.deepEqual(states, [flags.endsWith("1") ? "in" : "out", "out"], "forest flags " + flags);
    }
  },
} satisfies Tests;
