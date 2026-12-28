// @way2-check suite=rules needs=data seconds=2 why="Quest Rewards Off: the same rewards and routes, and rules never weaker than On's"
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { replay, parityCounts } from "./tracker_parity.ts";
import { cutSettings } from "../../mod/src/fixed.ts";
import { giftsFor, giftHash } from "../../mod/src/gifts.ts";
import { either, undominated, waysOf } from "../src/py.ts";

for (const rando_letter of [1, 2]) {
  const settings = { ...cutSettings(), rando_quests: 0, rando_frogs: 0, rando_light_arrows: 0, rando_magic: 0, rando_letter };
  const run = observe69(81123, settings);
  const { made, prep } = run;
  // Compare the whole reward and route multiset, including repeated items.
  const shuffled = observe69(81123, { ...settings, rando_quests: 1 }).made;
  const kept = [...shuffled.place.gifts].filter(([id]) => !made.place.gifts.has(id));
  assert.equal(kept.length, 29);
  const describe = ([rule, item]: (typeof made.fixedQuests)[number]) =>
    JSON.stringify([item, rule && waysOf(rule).map(w => w.key).sort()]);
  // King Zora's tunic waits for Blue Fire out of the Ice Cavern, past the Fountain (bug 702). Shuffled, Ruto's Letter lets
  // him by and is the bottle too. Kept, it lies in the Lake: the Scale takes it, and the bottle is asked by its own name.
  const letterKept = (id: string, rule: typeof run.made.fixedQuests[number][0]) => id !== giftHash("zora_tunic") ? rule :
    either(undominated(waysOf(rule!).map(w => w.has("Item_Bottle_Letter") ? w.minus(["Item_Bottle_Letter"]).or(["Item_Scale_Silver", "Item_Bottle"]) : w)));
  const expected = kept.map(([id, g]) => describe([letterKept(id, shuffled.needs.get(id)!), g.item as string])).sort();
  assert.deepEqual(made.fixedQuests.map(describe).sort(), expected);
  assert.deepEqual(prep.args.fixedMore.map(describe).sort(), [...made.keptTokens, ...made.fixedQuests].map(describe).sort());
  for (const [id, g] of kept) {
    assert.ok(!giftsFor(settings).some(entry => entry.key === g.key), String(g.key));
    assert.ok(!made.place.spots.has(id) && !made.needs.has(id), String(g.key));
  }
  const letter = giftHash("zelda_letter");
  const modLetter = giftsFor(settings).some(g => g.key === "zelda_letter");
  assert.equal(modLetter, made.place.gifts.has(letter), "Zelda's Letter differs between mod and maker");
  assert.equal(modLetter, rando_letter === 1);
  for (const [key, item] of [["diving", "Item_Scale_Silver"], ["cucco_lady", "Item_Bottle"],
    ["skulltula_house_10", "Item_Wallet_Medium"], ["skulltula_house_30", "Item_Wallet_Large"]]) {
    const id = giftHash(key);
    assert.ok(!made.place.spots.has(id) && !made.place.gifts.has(id) && !made.needs.has(id), key);
    const rules = prep.args.fixedMore.filter(([, reward]) => reward === item);
    assert.ok(rules.length && rules.every(([rule]) => rule), "missing fixed " + key);
    if (key.startsWith("skulltula_house_")) {
      const tokens = "Tokens:" + key.split("_").pop();
      assert.ok(rules.every(([rule]) => waysOf(rule!).every(w => w.has(tokens))), key + " lost its token gate");
    }
  }
  assert.ok(made.fixedLight, "Zelda still gives Light Arrows");
  replay(81123, settings, undefined, run);
  const { errors, unknown, late, early } = parityCounts();
  assert.equal(errors.size + unknown.size + late + early, 0, "tracker parity");
}

// No Logic still shows the real route requirements on the tracker.
{
  const settings = { ...cutSettings(), rando_quests: 0, rando_frogs: 0, rando_light_arrows: 0, rando_magic: 0 };
  const {made} = observe69(81123, {...settings, rando_skulltulas: 0});
  const fire = made.needs.get("3330422225a7368f");
  assert.ok(fire && waysOf(fire).every(w => w.has("Obj_Armor_Goron")), "Quest Off bypassed the Fire Temple tunic gate");
  const fallback = observe69(81123, {...settings, rando_no_logic: 1}, undefined, true);
  const soil = fallback.w.soil.a;
  assert.equal(soil.length, 10);
  for (const h of soil) {
    const rule = fallback.made.skullAsks(h, fallback.w.skulls.get(h)![0]);
    assert.ok(rule && waysOf(rule).every(w => w.has("Item_Bottle")), "Quest Off lost the fallback soil bottle at " + h);
  }
}
for (const seed of [81123, 500]) {
  const settings = { ...cutSettings(), rando_no_logic: 1, rando_frogs: 0, rando_light_arrows: 0, rando_magic: 0 };
  const on = observe69(seed, { ...settings, rando_quests: 1 }).made;
  const off = observe69(seed, { ...settings, rando_quests: 0 }).made;
  for (const word of ["Item_Bottle", "Item_Bottle_Milk"]) {
    assert.ok(on.progression.has(word) && off.progression.has(word), seed + " missing " + word);
  }
  // (the Ice Cavern's chests and Skulltulas past red ice (bug 702): On, the shuffled Letter a way there asks is the bottle)
  const iced = new Set(["165fc0bc0aca1f6c", "3949ee033ed95498", "5f311732ca6be0f4", "9f93f42b07b595af", "bbeee5ed57d3abd0", "cdb49f5d0a67fcf6"]);
  const soil = (m: typeof on) => [...m.needs].filter(([id, rule]) => rule && waysOf(rule).every(w => w.has("Item_Bottle") ||
    (iced.has(id) && w.has("Item_Bottle_Letter"))))
    .map(([id]) => id).filter(id => on.needs.has(id) && off.needs.has(id)).sort();
  assert.ok(soil(on).length > 0);
  assert.deepEqual(soil(off), soil(on), seed + " bottle routes");
}

// Off's rules are never weaker than On's (review S-3: M7, M8, M9). The same seed made twice, Quest Rewards Off and On
// with Light Arrows from Zelda both ways, draws the same doors and bosses; then every check both share, and every kept
// token, must ask at least what On asks. Ruto's Letter is read as the Silver Scale (Off keeps King Zora's dive). Logic
// seeds only: No Logic's length cut may shorten a rule (12-19 review, N-4).
{
  const RUTO = "Item_Bottle_Letter", SILVER = "Item_Scale_Silver";
  const ways = (r: Parameters<typeof waysOf>[0], letter = false) =>
    waysOf(r).map(w => new Set(letter ? w.a.map(x => (x === RUTO ? SILVER : x)) : w.a));
  // weaker: some Off way does not hold every word of any On way.
  const weaker = (off: Parameters<typeof waysOf>[0] | null, on: Parameters<typeof waysOf>[0] | null) => {
    if (!off || !on) return !!on && !off;
    const onWays = ways(on, true);
    return ways(off).some(x => !onWays.some(y => [...y].every(w => x.has(w))));
  };
  let compared = 0, tokens = 0;
  const fails: string[] = [];
  for (const seed of [81123, 500, 44000001]) {
    // Gold Skulltulas shuffled, then not (the House's tokens kept, each with a rule); entrances as the owner's, then none.
    for (const [rando_entrances, rando_skulltulas] of [[3, 3], [0, 0]]) {
      const settings = { ...cutSettings(), rando_quests: 0, rando_frogs: 0, rando_light_arrows: 0, rando_magic: 0, rando_entrances, rando_skulltulas };
      const offRun = observe69(seed, settings), onRun = observe69(seed, { ...settings, rando_quests: 1, rando_frogs: 1 });
      const d0 = offRun.out.decisions, d1 = onRun.out.decisions;
      assert.equal(JSON.stringify([d0.behind, d0.fights]), JSON.stringify([d1.behind, d1.fights]), seed + " twins drew other doors");
      const off = offRun.made, on = onRun.made;
      for (const [h, rule] of off.needs) {
        assert.ok(on.needs.has(h), seed + " " + h + " only with Off");
        compared++;
        if (weaker(rule, on.needs.get(h)!)) fails.push(seed + "/e" + rando_entrances + "g" + rando_skulltulas + " " + h);
      }
      assert.equal(off.keptTokens.length, on.keptTokens.length);
      off.keptTokens.forEach(([rule], k) => {
        tokens++;
        if (weaker(rule, on.keptTokens[k][0])) fails.push(seed + "/e" + rando_entrances + "g" + rando_skulltulas + " token " + k);
      });
    }
  }
  assert.ok(compared > 1000 && tokens > 0, "too few rules compared: " + compared + ", " + tokens);
  assert.deepEqual(fails.slice(0, 10), [], fails.length + " Off rules weaker than On's");
}
