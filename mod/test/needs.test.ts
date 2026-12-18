// "Still needs" (rules.ts inLogic): the seed's rule (checks.txt, the seed maker's own) less what Link holds, said in the
// parts the seed maker builds it from. The owner, 2026-12-12: the Colossus soil Skulltula said "Fairy Slingshot, Bomb
// Bag, Boomerang, Lens of Truth, Hover Boots, Longshot, a bottle, Hookshot, Ruto's Letter": the seed maker's way to grow
// up (its ADULT: the three Spiritual Stones' dungeons' items, and Ruto's Letter for Jabu-Jabu) and to reach the desert
// (its DESERT: Lens, Hover Boots and Longshot, all three), spelled out as items. Here they are said as those parts, the
// words marked "about". Only the seed can say which ways are alternatives.

import type { Tests } from "longshot/testing";
import { inLogic, type Have } from "../src/rules.ts";
import { needsText } from "../src/trackview.ts";

const holding = (...items: string[]): Have => ({ count: (i) => (items.includes(i) ? 1 : 0), keys: () => ({ got: 0, all: 1 }) });
const COLOSSUS_SOIL = "SL,BB,BM,LT,HB,LS,BO,HS,RL";   // (seed 70412's checks.txt, Desert Colossus, Gold Skulltula, bean soil)
const FOREST_BOW = "SL,BB,BM,BW,HB,LS,GB,HS,RL,K4";  // (seed 70412's Forest Temple Big chest, room 17)
const STONES = ["Item_Stone_Forest", "Item_Stone_Fire", "Item_Stone_Water"];

export default {
  "needs: the Colossus soil Skulltula with nothing: a bottle, then the desert's way and growing up, as parts, about": async (_game, assert) => {
    const l = inLogic(COLOSSUS_SOIL, [], holding(), new Set(), "DesertColossus");
    assert.equal(l.state, "out");
    assert.equal(needsText(l), "Still needs (about): a bottle; desert route: Lens of Truth, Hover Boots, Longshot, Hookshot; stone dungeons: Fairy Slingshot, Bomb Bag, Boomerang, Ruto's Letter");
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
  "needs: a rule with no part of the seed maker's in it is said as before, not about": async (_game, assert) => {
    assert.equal(needsText(inLogic("HS", [], holding(), new Set(), "KokiriForest")), "Still needs: Hookshot");
    assert.equal(needsText(inLogic("BB/SL", [], holding(), new Set(), "KokiriForest")), "Still needs: one of Bomb Bag or Fairy Slingshot");
    // (the desert's items in a check away from the desert: no Requiem shortcut)
    assert.match(needsText(inLogic(COLOSSUS_SOIL, [], holding("Item_Melody_SpiritRequiem"), new Set(), "HyruleField")), /Lens of Truth, Hover Boots, Longshot/);
  },
} satisfies Tests;
