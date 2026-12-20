// What a seed's items need beside them that the game gives only on its own way (the willow-woods mod's holders.ts, its
// words kept below; Willow Woods's bugs 22 and 87, host/hos_main.c oot_fill_bags):
// - A Bow or a Slingshot got with nothing to carry its ammunition in (bug 22): the game gives the first quiver and the
//   first Bullet Bag in its own Bow's and Slingshot's scenes, not with the items, so a Bow from a shelf or a chest shot
//   nothing. Way 2 gives a Bow by a chest's or a gift's reward, a shelf's sale or a mod's grant, none of them the game's
//   own scene; and with Progressive items a quiver or a bullet bag found first gives the Bow or the Slingshot
//   (families.ts WEAPON_FIRST). So the smallest quiver or Bullet Bag is given, once a save (the game fills a first one).
// - A mod's nuts or sticks with no bag of theirs (the willow-woods mod, 2026-12-07: Lon Lon Ranch's piece gave its
//   seed's Deku Nuts, and the Items page said Deku Nut 0/0): the game gives no first nut or stick bag, its own first nuts
//   and sticks make room for themselves (rando_seed.py FIRST_BAG_WORDS); a mod's grant does not. Way 2 grants a check's
//   item for a Gold Skulltula's pick-up, a piece's look and a swap (pickswap.ts, swaps.ts): such a grant of nuts or
//   sticks queues the first bag before the ammunition.
// No Logic handles chest bombs separately (bombchest.ts). Loose bundles with no bag
// are outside this helper (bugs 87, 244, 136: Way 2 has no pots yet).

import { flags, state, update } from "longshot/game";
import { grant, held, nativeItemEligible } from "longshot/items";
import { save } from "longshot/storage";
import log from "longshot/log";
import { bottleState } from "./bottles.ts";
import { familyOf } from "./families.ts";

export const BOWS = ["Item_Range_Bow", "Weapon_Range_Bow"];
export const QUIVERS = ["Item_Quiver_Small", "Item_Quiver_Medium", "Item_Quiver_Large"];
export const SLINGSHOTS = ["Item_Range_SlingShot", "Weapon_Range_SlingShot"];
export const SEED_BAGS = ["Item_BulletBag_Small", "Item_BulletBag_Medium", "Item_BulletBag_Large"];
export const NUT_BAGS = ["Item_NutBag_Small", "Item_NutBag_Medium", "Item_NutBag_Large"];
export const STICK_BAGS = ["Item_StickBag_Small", "Item_StickBag_Medium", "Item_StickBag_Large"];

/** The holders to give for what Link holds: the smallest quiver for a Bow with none, the smallest Bullet Bag for a
 *  Slingshot with none. */
export function holdersNeeded(have: (item: string) => number | null): string[] {
  const any = (names: readonly string[]) => names.some((n) => (have(n) ?? 0) > 0);
  const give: string[] = [];
  if (any(BOWS) && !any(QUIVERS)) give.push(QUIVERS[0]);
  if (any(SLINGSHOTS) && !any(SEED_BAGS)) give.push(SEED_BAGS[0]);
  return give;
}

/** The first bag a mod's grant of this item needs, or null (not nuts or sticks, or a bag of theirs is held). */
export function bagNeeded(item: string, have: (item: string) => number | null): string | null {
  const bags = /DekuNut/.test(item) ? NUT_BAGS : /DekuStick/.test(item) ? STICK_BAGS : null;
  // Only an explicit zero for every size proves that a first bag is needed.
  if (!bags || !bags.every(b => have(b) === 0)) return null;
  return bags[0];
}

const EVERY = 30;   // (frames between two looks)
let seed = "";
let frame = 0;
const asked = new Set<string>();

// Bug 316: soil Skulltulas read this flag when the area loads. The lake can give a letter briefly
// before swapping it for the seed's item, so only count that bottle permanently after King Zora.
const BOTTLE_GOT = "IsGet.Item_Bottle";
function markBottle(): void {
  if (!flags.has(BOTTLE_GOT) || flags.get(BOTTLE_GOT) !== 0) return;
  if (bottleState((n) => flags.has(n) ? flags.get(n) : null, held, nativeItemEligible).usable) {
    if (flags.set(BOTTLE_GOT, 1)) log.info("holders: bottle recorded for soil Skulltulas");
  }
}

function step(): void {
  if (++frame % EVERY) return;
  let st: { mode: string | null; loading?: boolean };
  try { st = state(); } catch { return; }
  if (st.mode !== "play" || st.loading) return;
  try { markBottle(); } catch { /* Retry on the next check without delaying other holders. */ }
  let give: string[];
  try { give = holdersNeeded(held); } catch { return; }
  for (const item of give) {
    if (asked.has(item)) continue;
    asked.add(item);
    void grant(item, { key: `holder:${seed}:${item}` }).then((r) => log.info(`holders: ${item} (nothing carried its ammunition): ${String(r)}`),
      (e) => { asked.delete(item); log.warn(`holders: ${item} not given: ${e}`); });
  }
}

/** Queue both requests together. Waiting for an ammo event cannot work with an
 * empty pouch, and waiting for the bag promise risks losing the prize on quit.
 * The holder key deduplicates concurrent first pickups and save replays. */
export function grantPrize(item: string, options: { key?: string; count?: number },
    send: typeof grant = grant, have: typeof held = held): ReturnType<typeof grant> {
  let bag: string | null = null;
  // The pickup may already be consumed. A failed inventory read must not lose its prize.
  try { bag = bagNeeded(item, have); } catch { /* Skip only the optional bag. */ }
  if (bag) {
    void send(bag, { key: `holder:${seed}:${bag}` }).then(
      r => log.info(`holders: ${bag} for ${item}: ${r}`),
      e => log.warn(`holders: ${bag} for ${item}: ${e}`));
  }
  return send(item, options);
}

/** A check already resolved to its tier. On older hosts only an option
 * rejection can be retried safely. Keep the original delivery key. */
export async function grantResolved(item: string, options: { key?: string; count?: number },
    send: typeof grant = grant): ReturnType<typeof grant> {
  if (familyOf(item) < 0) return grantPrize(item, options, send);
  const exact = { ...options, exact: true };
  try { return await grantPrize(item, exact, send); }
  catch (e) {
    const message = String(e);
    if (!message.includes('options have no field "exact" in API ') &&
        !message.includes('has a field "exact" that GrantOptions does not have in API ')) throw e;
    log.info("rewards: this runtime cannot preserve the selected tier on replay");
    return grantPrize(item, options, send);
  }
}

/** Starts it for the seed in force: a Bow or a Slingshot comes with its holder, a mod's nuts or sticks with their bag. */
let started = false;
export function startHolders(seedId: string): void {
  if (started) return;   // (once a session: its listeners are not added twice)
  started = true;
  seed = seedId;
  // (another save loaded: its own grants on their way, asked again; the willow-woods mod's review of 2026-12-11, finding 3)
  save.loaded.on(() => asked.clear());
  update.on(step);
  log.info("holders: a Bow or a Slingshot comes with its holder, a mod's nuts or sticks with their first bag");
}
