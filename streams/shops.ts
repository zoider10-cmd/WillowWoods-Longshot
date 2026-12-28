// The shops' and the Great Fairies' price streams: rando_seed.py shop_price, shops, shop_slots, fairy_prices and the
// loop of main() that rolls the shelves' prices (ef7532a2, around line 14226). Each shelf's price is one shop_price()
// on ONE generator, "shop prices:<draw>:<Shops mode>", over shops(placement) and each shop's shop_slots() in order: the
// shelves' order is the draws' order. Each fairy has a generator of its own, "fairy price:<draw>:<flow>".

import { PyRandom } from "../rng/random.ts";
import { pyD, pyRound } from "./util.ts";
import { familyOf } from "../mod/src/families.ts";

export const SHOP_PRICE_MAX = 750;

// Mirror shopsales.gives even with progression disabled: a gain can match
// any tier in the family. A fourth Piece and a Container both add a heart.
export function saleGroup(item: string): string {
  const family = familyOf(item);
  if (family >= 0) return "family:" + family;
  if (item === "Obj_Heart_Piece" || item === "Obj_Heart_Container") return "heart";
  return item;
}

export const SHOP_CHILD = 200;
export const SHOP_CHILD_MORE = 0.15;
export const SHOP_LOW_POWER = 2;      // (shop_price squares: Python's x ** 2, written x * x in shopPrice)
export const SHOP_AFFORDABLE = 10;

/** a shelf: [its place in the goods list, the game's own actor there] */
export type Slot = [number, string];
export interface Shop { key: string; slots: Slot[]; rest: Slot[] }

/** SHOPS: the keys and shelves only (what the price stream and shop_slots read), in the table's order */
export const SHOPS: readonly Shop[] = [
  { key: "kokiri", slots: [[0, "Shop_Heart"], [1, "Shop_DekuSeedBundle_02"], [3, "Shop_DekuNutBundle_02"], [5, "Shop_DekuStickBundle_Medium"]],
    rest: [[2, "Shop_DekuNutBundle_01"], [4, "Shop_DekuSeedBundle_01"], [7, "Shop_DekuStick"]] },
  { key: "general", slots: [[0, "Shop_Heart"], [1, "Shop_MagicJar_Small"], [2, "Shop_DekuSeedBundle_02"], [7, "Shop_DekuStick"]],
    rest: [[3, "Shop_ArrowBundle_01"], [4, "Shop_BombBundle_01"], [5, "Shop_DekuNutBundle_01"], [6, "Shop_Weapon_Shield_Hylian"]] },
  { key: "medicine", slots: [[2, "Shop_Bottle_HalfMilk"], [5, "Shop_Bottle_Poe"], [6, "Shop_Bottle_Bug"], [7, "Shop_Bottle_Fish"]],
    rest: [[0, "Shop_Bottle_RedPotion"], [1, "Shop_Bottle_GreenPotion"], [3, "Shop_Bottle_Fairy"], [4, "Shop_Bottle_BlueFire"]] },
  { key: "bombchu", slots: [[4, "Shop_BombchuBundle_01"], [5, "Shop_BombchuBundle_07"], [6, "Shop_BombchuBundle_02"], [7, "Shop_BombchuBundle_08"]],
    rest: [[0, "Shop_BombchuBundle_03"], [1, "Shop_BombchuBundle_04"], [2, "Shop_BombchuBundle_05"], [3, "Shop_BombchuBundle_06"]] },
  { key: "goron", slots: [[0, "Shop_Heart"], [2, "Shop_Bottle_Bug"], [6, "Shop_BombBundle_03"], [7, "Shop_BombBundle_04"]],
    rest: [[1, "Shop_Bottle_RedPotion"], [3, "Shop_Armor_Goron"], [4, "Shop_BombBundle_01"], [5, "Shop_BombBundle_02"]] },
  { key: "zora", slots: [[2, "Shop_Bottle_Bug"], [5, "Shop_ArrowBundle_02"], [6, "Shop_Bottle_Fish"], [7, "Shop_ArrowBundle_03"]],
    rest: [[0, "Shop_Bottle_RedPotion"], [1, "Shop_Bottle_GreenPotion"], [3, "Shop_Armor_Zora"], [4, "Shop_ArrowBundle_01"]] },
  { key: "kgeneral", slots: [[0, "Shop_Heart"], [1, "Shop_MagicJar_Small"], [2, "Shop_DekuSeedBundle_02"], [7, "Shop_DekuStick"]],
    rest: [[3, "Shop_ArrowBundle_01"], [4, "Shop_BombBundle_01"], [5, "Shop_DekuNutBundle_01"], [6, "Shop_Weapon_Shield_Hylian"]] },
  { key: "kmedicine", slots: [[2, "Shop_Bottle_HalfMilk"], [5, "Shop_Bottle_Poe"], [6, "Shop_Bottle_Bug"], [7, "Shop_Bottle_Fish"]],
    rest: [[0, "Shop_Bottle_RedPotion"], [1, "Shop_Bottle_GreenPotion"], [3, "Shop_Bottle_Fairy"], [4, "Shop_Bottle_BlueFire"]] },
];
/** SHIELD_SHELF: (the shop, its place, its actor) of the Deku Shield's shelf */
export const SHIELD_SHELF: [string, number, string] = ["kokiri", 6, "Shop_Weapon_Shield_Deku"];

/** shops(placement): SHOPS; before SHOP_TOWNS the two Kakariko shops are not shops of their own (SHOPS_JOINT: the
 *  Market's "general" and "medicine" keep their shelves, which is all the stream reads) */
export function shops(placement: number): readonly Shop[] {
  return SHOPS;
}

/** shop_slots(shop, every, shield): its four; every: its other shelves too; shield: the Deku Shield's (Kokiri's) */
export function shopSlots(shop: Shop, every = false, shield = false): Slot[] {
  const slots: Slot[] = shop.slots.concat(every ? shop.rest : []);
  if (shield && shop.key === SHIELD_SHELF[0]) slots.push([SHIELD_SHELF[1], SHIELD_SHELF[2]]);
  return slots;
}

/** shop_price(rng, mode, placement): a shelf's price. The draws are rng.random() then rng.randint (mode 2) or
 *  rng.random() (else); mode 3 draws the same and returns SHOP_AFFORDABLE. Python's `x ** 2` is written `x * x`: `**`
 *  is the C library's pow() (Python's and QuickJS's alike), Windows' and Linux's are not the same in the last bit, and
 *  the same Seed ID must give the same price on both; a multiplication is the same everywhere. On Windows the two
 *  differ in the last bit for about 1 draw in 2,000, which changes no price (the truncation hides it: none in 20
 *  million tries, rng/README.md; tools/test_seed_pow.py keeps `**` out). round() is Python's, halves to even (from placement 12 every odd multiple of 5 is a half). */
export function shopPrice(rng: PyRandom, mode: number, placement: number): number {
  const most = rng.random() < SHOP_CHILD_MORE ? SHOP_CHILD : SHOP_PRICE_MAX;
  let price: number;
  if (mode === 2) {
    price = rng.randint(1, most) as number;
  } else {
    const x = rng.random();
    price = 1 + Math.trunc((most - 1) * (x * x));
    price = price < 10 ? price : Math.min(SHOP_PRICE_MAX, 5 * pyRound(price / 5));
  }
  if (mode === 3) return SHOP_AFFORDABLE;
  return Math.min(most, Math.max(10, 10 * pyRound(price / 10)));
}

/** one shelf's price as main() rolls them */
export interface ShelfPrice { shop: string; k: number; index: number; actor: string; price: number }

/** The sale watcher can lose the cursor. Keep the original wallet gate and
 *  every non-colliding price. Affordable shelves can only become cheaper. */
export function separatePrices(rows: readonly { shop: string; item: string; price: number }[],
                               affordable: boolean, limits: readonly number[]): number[] {
  const reserved = new Map<string, Set<number>>();
  const groups = rows.map(({ shop, item, price }) => {
    const key = shop + "/" + saleGroup(item);
    if (!reserved.has(key)) reserved.set(key, new Set());
    reserved.get(key)!.add(price);
    return key;
  });
  const seen = new Set<string>();
  return rows.map(({ price }, i) => {
    const group = groups[i], sale = group + "/" + price;
    if (!seen.has(sale)) { seen.add(sale); return price; }
    const used = reserved.get(group)!;
    const step = affordable ? 1 : 10;
    const tier = limits.findIndex(max => price <= max);
    const floor = tier > 0 ? limits[tier - 1] : 0;
    const ceiling = affordable ? SHOP_AFFORDABLE : limits[tier];
    for (let delta = step; delta <= ceiling - floor; delta += step) {
      for (const p of [price - delta, price + delta]) {
        if (p > floor && p <= ceiling && !used.has(p)) { used.add(p); return p; }
      }
    }
    throw new Error("No distinct shelf price in the same wallet tier");
  });
}

/** main()'s shop price stream: for each shop of shops(placement), each shelf of shop_slots(shop, every, shield), in
 *  order, one shopPrice() from random.Random("shop prices:<draw>:<mode>"). mode: Shops (a.shops, 1 to 3; main rolls
 *  nothing with 0); every: a.shop_shelves; shield: main's shield_shelf. The gift key is "shop_<key>_<index>". */
export function shopPrices(draw: number | bigint, mode: number, placement: number, every: boolean, shield: boolean): ShelfPrice[] {
  const roll = new PyRandom("shop prices:" + pyD(draw) + ":" + pyD(mode));
  const out: ShelfPrice[] = [];
  for (const shop of shops(placement)) {
    shopSlots(shop, every, shield).forEach(([index, actor], k) => {
      out.push({ shop: shop.key, k, index, actor, price: shopPrice(roll, mode, placement) });
    });
  }
  return out;
}

/** FAIRY_PRICES: the fountains' flows in the table's order: [flow, its tag's number, the game's price, its gift] */
export const FAIRY_PRICES: readonly [string, number, number, string][] = [
  ["Dm_FairyFountain_Din", 1, 25, "fairy_din"], ["Dm_FairyFountain_Power", 2, 50, "fairy_power"],
  ["Dm_FairyFountain_Frore", 3, 100, "fairy_farore"], ["Dm_FairyFountain_Wisdom", 4, 200, "fairy_wisdom"],
  ["Dm_FairyFountain_Nayru", 5, 300, "fairy_nayru"], ["Dm_FairyFountain_Courage", 6, 500, "fairy_courage"],
];
export const FAIRY_PRICE_MODES: Record<number, number> = { 1: 0, 2: 1, 3: 3 };

/** fairy_price_mode(setting, shops): shop_price's mode for the fairies (0: the game's own prices) */
export function fairyPriceMode(setting: number, shopsMode: number): number {
  return setting === 0 ? shopsMode : (FAIRY_PRICE_MODES[setting] ?? 0);
}

/** fairy_prices(seed, mode): {flow: price} (a Map, FAIRY_PRICES' order), one generator a fountain. main() calls it
 *  with draw only when fairyPriceMode() is not 0 and placement >= FAIRY_PRICES_FROM. Note the stream is the shops'
 *  shopPrice at today's PLACEMENT (fairy_prices passes no placement: the default, 63 at ef7532a2). */
export function fairyPrices(seed: number | bigint, mode: number, placement = 63): Map<string, number> {
  const out = new Map<string, number>();
  for (const [flow] of FAIRY_PRICES) out.set(flow, shopPrice(new PyRandom("fairy price:" + pyD(seed) + ":" + flow), mode, placement));
  return out;
}
