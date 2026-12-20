import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { replay, parityCounts } from "./tracker_parity.ts";
import { cutSettings } from "../../mod/src/fixed.ts";
import { giftsFor, giftHash } from "../../mod/src/gifts.ts";
import { waysOf } from "../src/py.ts";

for (const rando_letter of [1, 2]) {
  const settings = { ...cutSettings(), rando_quests: 0, rando_frogs: 0, rando_light_arrows: 0, rando_magic: 0, rando_letter };
  const run = observe69(81123, settings);
  const { made, prep } = run;
  // Compare the whole reward and route multiset, including repeated items.
  const shuffled = observe69(81123, { ...settings, rando_quests: 1 }).made;
  const kept = [...shuffled.place.gifts].filter(([id]) => !made.place.gifts.has(id));
  assert.equal(kept.length, 25);
  const describe = ([rule, item]: (typeof made.fixedQuests)[number]) =>
    JSON.stringify([item, rule && waysOf(rule).map(w => w.key).sort()]);
  const expected = kept.map(([id, g]) => describe([shuffled.needs.get(id)!, g.item as string])).sort();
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
  const soil = (m: typeof on) => [...m.needs].filter(([, rule]) => rule && waysOf(rule).every(w => w.has("Item_Bottle")))
    .map(([id]) => id).filter(id => on.needs.has(id) && off.needs.has(id)).sort();
  assert.ok(soil(on).length > 0);
  assert.deepEqual(soil(off), soil(on), seed + " bottle routes");
}
