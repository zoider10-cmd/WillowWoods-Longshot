// A dungeon's item on a shop's shelf by its own name (bugs 838, 1030): "Water Temple Boss Key" over the counter and in the
// keeper's words, where the game's plain item is "Boss Key" for every dungeon. A shelf is named by its ActorInfo row's
// ActorName: the game's texts are that name's, and the shop's talk asks its few questions of it (Shop_SelectItemName: is
// there room, is it one of these wares), which the game answers by the name's row in its bag table. The game's own wares
// that differ from the item sold are named by themselves (Shop_BombBundle_02, whose row's ActorName is its own key, with
// a _Name, a _GetMessage and a _GetCaption of its own): so are these, and only their
// three texts are new. Their row in the bag table is the one each shelf of ours has already, the sold item's with the price.
// (Not an item() of ours for each name: its row more in the bag table is one the start's read-back would refuse
//  (pouchcopies.ts verifyCopies), and it sorts before the arrows' rows: old bug 317's empty squares and early Ice Arrows.)
// What the shop puts in the bag is the shelf's name too, not the plain item (seen in the game 2026-12-25: a save's record of
// a map's sale has "Shop_M8065adcf_ShelfGeneral6" as what came; the plain Boss Key's IsGet and HavePlayedGetEvent stay 0,
// which are 1 after a sale without the names). By their rows (PouchSpecialDeal NotPushToPouch, SmallKey) the bag keeps none
// of the four, and the saves made after three sales have no trace of one. The sale is known by that name (shopsales.ts, bug
// 1040), which says the very shelf; its tick, the grant (keyplay.ts) and the "sold" flag follow it as before.
// Nothing of this is in a seed, and it is never counted against one: each start declares the texts in the room the seed
// leaves, all or none (declare_shelfnames.ts). Pure: the content module and the tests share it.

import { MOD_ID } from "./fixed.ts";
import { giftHash } from "./gifts.ts";
import { grantCountIn, keyNotice, plainOf } from "./keys.ts";
import { looseWords } from "./loosewords.ts";
import type { Plan } from "./plan.ts";
import { modWord } from "./race.ts";
import { type ShopPlan, shelfGameName } from "./shops.ts";

/** The game's message file of its items' texts. */
export const ITEM_TEXTS = "ActorMsg/PouchContent.msbt";
/** A shelf's name, and its texts' labels and words. */
export interface ShelfName { readonly name: string; readonly texts: readonly (readonly [label: string, words: string])[] }

/** The shelves that sell a dungeon's item, each with its name, by the shelf's id ("kokiri_0"). */
export function shelfNames(plan: Pick<Plan, "sh" | "dk">): Map<string, ShelfName> {
  const out = new Map<string, ShelfName>();
  const spots = new Map((plan.dk?.n ?? []).filter(([, , k]) => k === "h").map(([h, named]) => [h, named] as const));
  if (spots.size) for (const s of plan.sh?.S ?? []) {
    const named = spots.get(giftHash(`shop_${s.id}`));
    // (a test's pinned shelf sells another item than the seed's)
    if (!named || plainOf(named) !== s.item) continue;
    const name = shelfGameName(modWord(MOD_ID), s.id), count = grantCountIn(named, plan.dk!.r), words = looseWords(named, count);
    // (its name as the notice of it says: "Fire Temple key ring (8 keys)"; the others a pick-up's)
    out.set(s.id, { name, texts: [[`${name}_Name`, keyNotice(named, count).replace(/^Got: /, "")],
      [`${name}_GetMessage`, words.getMessage.en], [`${name}_GetCaption`, words.description.en]] });
  }
  return out;
}

/** The texts to declare. */
export const textsOf = (names: ReadonlyMap<string, ShelfName>) => [...names.values()].flatMap((n) => n.texts);

/** shelfNames where all their texts fit in `room` declarations; else none. */
export function shelfNamesIn(plan: Pick<Plan, "sh" | "dk">, room: number): Map<string, ShelfName> {
  const names = shelfNames(plan);
  return textsOf(names).length <= room ? names : new Map();
}

/** The plan's shops with those shelves named; the same object where there is none. */
export function namedShelves(sh: ShopPlan | undefined, names: ReadonlyMap<string, ShelfName>): ShopPlan | undefined {
  if (!sh || !names.size) return sh;
  return { ...sh, S: sh.S.map((s) => { const n = names.get(s.id); return n ? { ...s, w: n.name } : s; }) };
}
