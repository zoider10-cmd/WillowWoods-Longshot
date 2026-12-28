// The characters' gifts of the first cut (Quest rewards): the seed maker's GIFTS table (rando_seed.py 1844, frozen at
// ef7532a2), only what the mod needs: each gift's key (its name in the seed), the items its scene names (olds: each is
// made the gift's new item), the item it puts into the pool, and the Banc folder it is in. Item and folder names are
// the game's names, as the willow-woods mod already carries them; no placement id.
//
// At play each gift's own scene gives its seed's item: the seed renames the item in the gift's handover call (songs.ts
// addPrizeEvents, Longshot 4.2's flow op params), so Link holds up the seed's item and the "You got" window names it (the
// owner, 2026-12-20, in place of 12-11's "the scene shows the old item"). The giver's prop and spoken lines stay the
// game's. A plan saved before that still gives its gifts with rules.rewards by `gives` + `map` (giftRules, below; rules.md,
// Rewards): a gift of an event flow is given by the game's system actor, so no `giver` matches it.

import { UNSAID, keepsWords } from "./families.ts";
import { excludedGifts } from "./fixed.ts";

export interface Gift {
  readonly key: string;
  readonly olds: readonly string[];
  readonly item: string;
  readonly area: string;
}

const g = (key: string, olds: string[], item: string, area: string): Gift => ({ key, olds, item, area });

const upgrades: readonly Gift[] = [
  g("fairy_power", ["Item_FairyBless_MP"], "Item_FairyBless_MP", "HyruleCastle"),
  g("fairy_wisdom", ["Item_FairyBless_MPDouble"], "Item_FairyBless_MPDouble", "DeathMountainCrater"),
  g("fairy_courage", ["Item_FairyBless_DefenseDouble"], "Item_FairyBless_DefenseDouble", "GanonCastle"),
];

export const GIFTS: readonly Gift[] = [
  g("darunia", ["Item_Gauntlet_Goron"], "Item_Gauntlet_Goron", "GoronCity"),
  g("lostwood_target", ["Item_BulletBag_Medium", "Item_BulletBag_Large"], "Item_BulletBag_Medium", "LostWood"),
  g("skulltula_house_10", ["Item_Wallet_Medium"], "Item_Wallet_Medium", "KakarikoVillage"),
  g("skulltula_house_20", ["Item_AgonyStone"], "Item_AgonyStone", "KakarikoVillage"),
  g("skulltula_house_30", ["Item_Wallet_Large"], "Item_Wallet_Large", "KakarikoVillage"),
  g("skulltula_house_40", ["Item_BombchuBundle_Large"], "Item_BombchuBundle_Large", "KakarikoVillage"),
  g("skulltula_house_50", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "KakarikoVillage"),
  g("forest_stage_skull", ["Item_StickBag_Medium", "Item_StickBag_Large"], "Item_StickBag_Medium", "LostWood"),
  g("forest_stage_truth", ["Item_NutBag_Medium", "Item_NutBag_Large"], "Item_NutBag_Medium", "LostWood"),
  g("bowling_bag", ["Item_BombBag_Medium", "Item_BombBag_Large"], "Item_BombBag_Large", "Market"),
  g("bowling_heart", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "Market"),
  g("diving", ["Item_Scale_Silver"], "Item_Scale_Silver", "ZoraDomain"),
  g("fishing_child", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "HyruleField"),
  g("fishing_adult", ["Item_Scale_Gold"], "Item_Scale_Gold", "HyruleField"),
  g("frogs", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "ZoraRiver"),
  g("frogs_game", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "ZoraRiver"),
  g("gallery_market", ["Item_BulletBag_Medium", "Item_BulletBag_Large"], "Item_BulletBag_Large", "Market"),
  g("gallery_kakariko", ["Item_Quiver_Medium", "Item_Quiver_Large"], "Item_Quiver_Medium", "KakarikoVillage"),
  g("cucco_lady", ["Item_Bottle"], "Item_Bottle", "KakarikoVillage"),
  g("talon_bottle", ["Item_Bottle_Milk"], "Item_Bottle_Milk", "HyruleField"),
  g("archery_heart", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "GerudoFortress"),
  g("archery_quiver", ["Item_Quiver_Medium", "Item_Quiver_Large"], "Item_Quiver_Large", "GerudoFortress"),
  g("goron_tunic", ["Obj_Armor_Goron"], "Obj_Armor_Goron", "GoronCity"),
  g("zora_tunic", ["Obj_Armor_Zora"], "Obj_Armor_Zora", "ZoraDomain"),
  g("rolling_goron", ["Item_BombBag_Medium", "Item_BombBag_Large"], "Item_BombBag_Medium", "GoronCity"),
  g("roof_man", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "KakarikoVillage"),
  g("skull_kid_song", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "LostWood"),
  g("skull_kid_game", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "LostWood"),
  g("dog_lady", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "Market"),
  g("lab_dive", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "HyruleField"),
  g("potion_bottle", ["Item_Bottle"], "Item_Bottle", "Market"),
  g("light_arrows", ["Item_Arrow_Light"], "Item_Arrow_Light", "Market"),
  g("fairy_din", ["Item_DinFire"], "Item_DinFire", "DeathMountainTrail"),
  g("fairy_farore", ["Item_FaroreWind"], "Item_FaroreWind", "ZoraFountain"),
  g("fairy_nayru", ["Item_NayruLove"], "Item_NayruLove", "DesertColossus"),
  // (Zelda's Letter shuffled, rando_letter 1: Python's LETTER_GIFT, Dm_HrlCastle_0050 in the courtyard)
  g("zelda_letter", ["Item_ZeldaLetter"], "Item_ZeldaLetter", "HyruleCastle"),
];

// Sale locations follow the actual entries, not the two historical heart IDs.
export const SCRUBS: readonly Gift[] = [
  g("scrub_heart_field", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "DeathMountainCrater"),
  g("scrub_heart_secret", ["Obj_Heart_Piece"], "Obj_Heart_Piece", "HyruleField"),
  g("scrub_sticks", ["Item_StickBag_Medium", "Item_StickBag_Large"], "Item_StickBag_Large", "LostWood"),
  g("scrub_nuts", ["Item_NutBag_Medium", "Item_NutBag_Large"], "Item_NutBag_Large", "LostWood"),
];

/** The gifts a seed of these settings shuffles: all of GIFTS with Quest rewards (frogs too: no longer a choice), the
 *  Light Arrows only with their setting, less the cut's GIFTS_OUT. */
export function giftsFor(s: Readonly<Record<string, number | string>>, out: readonly string[] = excludedGifts(s)): Gift[] {
  const sales = s.rando_scrubs ? [...SCRUBS] : [];
  return (s.rando_magic ? [...GIFTS, ...upgrades] : GIFTS).filter((x) => (x.key === "zelda_letter" ? s.rando_letter === 1 : !!s.rando_quests) &&
    (x.key !== "light_arrows" || !!s.rando_light_arrows) && !out.includes(x.key)).concat(sales);
}

/** The Master Sword's pedestal's key (Python's MASTER_GIFT, Shuffle the Master Sword): a gift of no scene's, given by
 *  the mod at the first trip through time (pedestal.ts), so not in GIFTS (no reward rule gives it). */
export const PEDESTAL_GIFT = "master_sword";

export const GIFT_BY_KEY: ReadonlyMap<string, Gift> = new Map([...GIFTS, ...upgrades, ...SCRUBS].map((x) => [x.key, x]));

/** A gift's spot in the seed maker's tables: gift_hash(key) (3315), 0xF1F7000000000000 | crc32(key), as 16 hex digits. */
export function giftHash(key: string): string {
  let c = 0xffffffff;
  for (let i = 0; i < key.length; i++) {
    const b = key.charCodeAt(i);
    if (b > 0x7f) throw new Error("giftHash: a key not ASCII");
    c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  }
  return "f1f70000" + ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** A gift's rule as rules.rewards takes it (giftRules' `gives`, and what it gives now). Its own item, or that by its other
 *  spelling, given again after all (Darunia's Bracelet for the seed's gauntlets, with none held) keeps the game's own
 *  words, where the mod has some of its own for that name (tierwords.ts, bug 1249). */
export function giftReward(r: { readonly gives: string; readonly item: string }, map: string):
    { where: { gives: string; map: string }; give: { item: string; text?: "keep" } } {
  const own = UNSAID.includes(r.item) && (r.item === r.gives || keepsWords(r.gives, r.item));
  return { where: { gives: r.gives, map }, give: { item: r.item, ...(own ? { text: "keep" as const } : {}) } };
}

/**
 * The reward rules for the gifts of one Banc folder: for each gift there, each of its olds given as its seed's item.
 * Two gifts of the same old item in one folder cannot be told apart by rules.rewards (no entry point: verified plan 2):
 * the first in GIFTS order wins, and the other is named in `conflicts`.
 */
export function giftRules(folder: string, items: ReadonlyMap<string, string>, direct?: Readonly<Record<string, string>>, map?: string):
    { rules: { gives: string; item: string; key: string }[]; conflicts: string[] } {
  const rules: { gives: string; item: string; key: string }[] = [];
  const conflicts: string[] = [];
  const taken = new Map<string, string>();
  for (const gift of GIFTS) {
    if (gift.area !== folder || direct?.[gift.key]) continue;
    // Older saved plans still use a map rule for adult fishing (bug 571).
    if (gift.key === "fishing_adult" && map === "HyruleField_Child") continue;
    const item = items.get(gift.key);
    if (item === undefined) continue;
    for (const old of gift.olds) {
      const first = taken.get(old);
      if (first !== undefined) {
        // (two that both keep the game's item need no rule: no clash)
        if (item !== old || items.get(first) !== old) conflicts.push(`${gift.key} (${old}, as ${first}'s)`);
        continue;
      }
      taken.set(old, gift.key);
      if (item !== old) rules.push({ gives: old, item, key: gift.key });
    }
  }
  return { rules, conflicts };
}
