// Bug 304. Run with node --experimental-transform-types hints/test/wording304.ts.
import { strict as assert } from "node:assert";
import { PyMap } from "../../logic/src/py.ts";
import { Consts } from "../src/consts.ts";
import { hintItem, hintText } from "../src/hints.ts";

const C = new Consts({
  HINT_NAMES: new PyMap<string>([["InsideTheDekuTree", "the Deku Tree"]]),
  AREA_NAMES: new PyMap<string>([["DodongoCavern", "Dodongo's Cavern"]]),
  HINT_THE: ["ShadowTemple", "ForestTemple", "Market"],
  HINT_PARTS: new PyMap<string>([["LakeHylia", "Lake Hylia"], ["LonLonRanch", "Lon Lon Ranch"]]),
  HINT_WORDS: new PyMap<string>([["Item_Bottle_Letter", "Ruto's Letter"]]),
  ITEM_WORDS: new PyMap<string>([["Item_ZeldaLetter", "Zelda's Letter"], ["Item_GlassTruth", "Lens of Truth"]]),
  SHELF_FAMILIES: [],
});

const item = (name: string, keyrings = false) =>
  hintText(C, { kind: "item", item: name, area: "HyruleField/LakeHylia" }, true, keyrings);
assert.equal(item("Item_Dungeon_BossKey@ShadowTemple"), "They say that the Shadow Temple's Boss Key can be found in Lake Hylia.");
assert.equal(item("Item_Dungeon_SmallKey@ForestTemple", true), "They say that the Forest Temple's Key Ring can be found in Lake Hylia.");
assert.equal(item("Item_Dungeon_SmallKey@ForestTemple"), "They say that the Forest Temple's Small Key can be found in Lake Hylia.");
assert.equal(item("Item_Dungeon_Map@InsideTheDekuTree"), "They say that the Deku Tree's Map can be found in Lake Hylia.");
assert.equal(item("Item_Dungeon_Compass@DodongoCavern"), "They say that the Compass for Dodongo's Cavern can be found in Lake Hylia.");
assert.equal(item("Item_ZeldaLetter"), "They say that Zelda's Letter can be found in Lake Hylia.");
assert.equal(hintItem(C, "Item_Bottle_Letter"), "Ruto's Letter");
assert.equal(hintItem(C, "Item_GlassTruth"), "the Lens of Truth");
assert.equal(hintText(C, { kind: "way", area: "HyruleField/LakeHylia" }), "They say that Lake Hylia is on the way of the hero.");
assert.equal(hintText(C, { kind: "foolish", area: "Market" }), "They say that it is foolish to look in the Market.");
assert.equal(hintText(C, { kind: "foolish", area: "Market" }, false, false, 70),
  "They say that it is foolish to look in the Market (including the Temple of Time).");
assert.equal(hintText(C, { kind: "foolish", area: "HyruleField" }, false, false, 70),
  "They say that it is foolish to look in Hyrule Field (including Lake Hylia and Lon Lon Ranch).");
console.log("Bug 304: dungeon items, letters and lake wording passed");
