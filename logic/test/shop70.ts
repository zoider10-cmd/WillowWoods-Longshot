// @way2-check suite=rules needs=data seconds=1 why="shop shelves and prices at the wallet boundaries"
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { cutSettings, NEW_PLACEMENT } from "../../mod/src/fixed.ts";
import { familyOf } from "../../mod/src/families.ts";
import { separatePrices } from "../../streams/shops.ts";

const keys = [200, 200, 190, 210, 210, 500, 500, 510].map(price =>
  ({ shop: "same", item: "Item_Dungeon_SmallKey", price }));
assert.deepEqual(separatePrices(keys, false, [200, 500, 750]), [200, 180, 190, 210, 220, 500, 490, 510]);
assert.deepEqual(separatePrices(keys.map(row => ({ ...row, price: 10 })), true, [200, 500, 750]),
  [10, 9, 8, 7, 6, 5, 4, 3]);
const upgrades = ["Item_Hookshot","Weapon_Range_Longshot","Item_Scale_Silver","Item_Scale_Gold",
  "Obj_Heart_Container","Obj_Heart_Piece","Item_Quiver_Medium","Item_Range_Bow"];
const stock = upgrades.map(item => ({shop:"same", item, price:10}));
assert.deepEqual(separatePrices(stock, true, [200,500,750]), [10,9,10,9,10,9,10,9]);
assert.deepEqual(separatePrices(stock.map(r=>({...r,price:210})), false, [200,500,750]),
  [210,220,210,220,210,220,210,220]);
for (const mode of [3, 1, 2]) for (const free of [false, true]) {
  const opts = { ...cutSettings(NEW_PLACEMENT, free), rando_shops: mode };
  const { made, out, originalPrices, raw } = observe69(15, opts);
  const tier = (price: number) => (raw.WALLETS as [number, unknown][]).findIndex(([max]) => price <= max);
  assert.equal(originalPrices.length, made.place.shelves.size);
  let index = 0;
  const values = new Map(out.decisions.gives), prices = new Map(out.decisions.shelfPrices);
  const seen = new Set<string>();
  for (const [h, [shop]] of made.place.shelves) {
    const price = prices.get(h)!;
    const item = values.get(h)!, family = familyOf(item);
    const group = family >= 0 ? family : /^Obj_Heart_(Piece|Container)$/.test(item) ? "heart" : item;
    const sale = [shop.key, group, price].join("/");
    assert.ok(!seen.has(sale), "ambiguous " + sale);
    seen.add(sale);
    assert.equal(tier(price), tier(originalPrices[index++]), "wallet changed for " + h);
    assert.ok(price > 0 && price <= (mode === 3 ? 10 : 750));
    assert.ok(String(made.place.gifts.get(h)!.name).endsWith(", " + price + " rupees"));
    assert.ok(out.files["shelf_flags.txt"].toLowerCase().includes(String(made.place.gifts.get(h)!.name).toLowerCase()));
  }
  // Reuse a real conflicting pair at both edges of each wallet boundary.
  // This keeps the test meaningful even if the random prices move.
  if (mode === 3 && !free) {
    const rows = [...made.place.shelves].map(([id, [shop]]) =>
      ({ shop: String(shop.key), item: values.get(id)!, price: 10 }));
    const at = [...made.place.shelves.keys()].findIndex(id => prices.get(id)! < 10);
    assert.ok(at >= 0, "need two items with the same observed gain");
    for (const [price, expected] of [[200,190],[210,220],[500,490],[510,520]]) {
      const changed = separatePrices(rows.map(row => ({...row, price})), false,
        (raw.WALLETS as [number, unknown][]).map(([max]) => max));
      assert.equal(changed[at], expected);
      assert.ok(changed.every(p => tier(p) === tier(price)));
    }
  }
  console.log(mode, free, seen.size);
}
