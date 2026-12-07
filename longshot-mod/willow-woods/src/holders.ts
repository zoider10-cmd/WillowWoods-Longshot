// Three things Willow Woods's game code put right that a seed brings back here (share/bugs.md 22, 42, 187; host/hos_main.c
// oot_fill_bags, oot_bombs_bagless, oot_bottle_got), done through Longshot's mod API (by the MagicBeanDev team and
// Longshot's contributors):
// - A bow or a Slingshot got with nothing to carry its ammunition in (bug 22): the game gives the first quiver and the
//   first Bullet Bag in its own bow's and Slingshot's scenes, not with the items, so a bow from a shelf or a chest shot
//   nothing. The smallest quiver or Bullet Bag is given, once (the game fills a first one itself).
// - Bombs with no Bomb Bag (bug 42): a seed's bombs got before the bag made an empty 0/0 slot. They are taken again.
// - A bottle got filled (bug 187): Talon's milk and Ruto's Letter never set IsGet.Item_Bottle, which the bean-soil Gold
//   Skulltulas wait for (Soil Skulltulas need a bottle) and the Business Scrubs' potion sale asks. Set once a bottle is held.

import { flags, state, update } from "longshot/game";
import { grant, held, remove } from "longshot/items";
import log from "longshot/log";

export const BOWS = ["Item_Range_Bow", "Weapon_Range_Bow"];
export const QUIVERS = ["Item_Quiver_Small", "Item_Quiver_Medium", "Item_Quiver_Large"];
export const SLINGSHOTS = ["Item_Range_SlingShot", "Weapon_Range_SlingShot"];
export const SEED_BAGS = ["Item_BulletBag_Small", "Item_BulletBag_Medium", "Item_BulletBag_Large"];
export const BOMB_BAGS = ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"];
export const BOTTLES = ["Item_Bottle", "Item_Bottle_BigPoe", "Item_Bottle_BlueFire", "Item_Bottle_BluePotion", "Item_Bottle_Bug",
  "Item_Bottle_Fairy", "Item_Bottle_Fish", "Item_Bottle_GreenPotion", "Item_Bottle_HalfMilk", "Item_Bottle_Letter",
  "Item_Bottle_Milk", "Item_Bottle_Poe", "Item_Bottle_RedPotion"];
export const BOTTLE_GOT = "IsGet.Item_Bottle";

/** What to put right from what Link holds: holders to give, bombs to take, whether a bottle is held. */
export function holderFix(have: (item: string) => number | null): { give: string[]; bombs: number; bottle: boolean } {
  const any = (names: readonly string[]) => names.some((n) => (have(n) ?? 0) > 0);
  const give: string[] = [];
  if (any(BOWS) && !any(QUIVERS)) give.push(QUIVERS[0]);
  if (any(SLINGSHOTS) && !any(SEED_BAGS)) give.push(SEED_BAGS[0]);
  return { give, bombs: any(BOMB_BAGS) ? 0 : have("Item_Bomb") ?? 0, bottle: any(BOTTLES) };
}

const EVERY = 30;   // (frames between two looks)
let seed = "";
let frame = 0;
const asked = new Set<string>();

function step(): void {
  if (++frame % EVERY) return;
  if (state().mode !== "play") return;
  let fix;
  try { fix = holderFix(held); } catch { return; }
  for (const item of fix.give) {
    if (asked.has(item)) continue;
    asked.add(item);
    void grant(item, { key: `holder:${seed}:${item}` }).then((r) => log.info(`holders: ${item} given (nothing carried its ammunition): ${r}`),
      (e) => { asked.delete(item); log.warn(`holders: ${item} not given: ${e}`); });
  }
  if (fix.bombs > 0 && remove("Item_Bomb", { count: fix.bombs })) log.info(`holders: ${fix.bombs} bombs taken (no Bomb Bag)`);
  try {
    if (fix.bottle && flags.has(BOTTLE_GOT) && flags.get(BOTTLE_GOT) === 0 && flags.set(BOTTLE_GOT, 1))
      log.info("holders: a bottle is held and IsGet.Item_Bottle was not set: set, for the bean-soil Gold Skulltulas");
  } catch { /* (next look) */ }
}

/** Starts it for a seed. */
export function startHolders(seedId: string): void {
  seed = seedId;
  update.on(step);
  log.info("holders: a bow or Slingshot comes with its holder, bombs wait for the Bomb Bag, a filled bottle counts as a bottle");
}
