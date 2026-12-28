// Seed check words: five item names made from the seed number and the seed's part of its settings stamp (settingsStamp:
// the placement and every setting; not the build version before them, or one seed had other words after each update of the
// mod, bug 1043), shown with the seed's summary so two players can tell at a glance that
// they have the same seed, as racers compare OoTR's file hash. Display only: nothing here reaches the placement.
//
// Same inputs, same words, forever: the list and the hash below are version 1. A change to either is a new version
// (a new list and a new label), never an edit of v1, so a seed's words never change under it.

/** v1's 64 names (6 bits each), short and distinct; our own plain names, no game text. Never reorder or edit. */
export const CHECK_WORDS_V1: readonly string[] = Object.freeze([
  "Deku Stick", "Deku Nut", "Bomb", "Fairy Bow", "Fire Arrow", "Ice Arrow", "Light Arrow", "Din's Fire",
  "Farore's Wind", "Nayru's Love", "Slingshot", "Fairy Ocarina", "Ocarina of Time", "Bombchu", "Hookshot", "Longshot",
  "Boomerang", "Lens of Truth", "Magic Bean", "Megaton Hammer", "Bottle", "Kokiri Sword", "Master Sword", "Biggoron Sword",
  "Deku Shield", "Hylian Shield", "Mirror Shield", "Kokiri Tunic", "Goron Tunic", "Zora Tunic", "Iron Boots", "Hover Boots",
  "Goron Bracelet", "Silver Gauntlets", "Golden Gauntlets", "Silver Scale", "Golden Scale", "Kokiri Emerald", "Goron Ruby", "Zora Sapphire",
  "Forest Medallion", "Fire Medallion", "Water Medallion", "Spirit Medallion", "Shadow Medallion", "Light Medallion", "Heart Container", "Piece of Heart",
  "Gold Skulltula", "Stone of Agony", "Gerudo Card", "Weird Egg", "Cucco", "Zelda's Letter", "Keaton Mask", "Skull Mask",
  "Bunny Hood", "Mask of Truth", "Poe", "Blue Fire", "Fish", "Bug", "Milk", "Boss Key",
]);

export const CHECK_WORDS_COUNT = 5;
/** The summary line's label: the Checks page finds the line by it. */
export const CHECK_WORDS_LABEL = "Check words";

/** FNV-1a 32 then murmur3's finalizer, so every input bit reaches every output bit. */
function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** What of a plan's stamp ("<build>-p<placement>-<hash>", fixed.ts settingsStamp) says which seed it is: the placement
 *  version and the settings' hash, not the build. A stamp of another shape is taken whole. (Here, where fixed.ts can take
 *  it: this file imports nothing. saveseed.ts gives it out too.) */
export function seedPart(st: string): string {
  const m = /(?:^|-)(p\d+-[0-9A-Za-z]+)$/.exec(st);
  return m ? m[1]! : st;
}

/** The seed's five check words (v1): 30 bits of hash32("ww-check-words-v1|<seed>|<the stamp's seed part>"), six to a word. */
export function seedWords(seed: number, stamp: string): string[] {
  const h = hash32(`ww-check-words-v1|${seed}|${seedPart(stamp)}`);
  const out: string[] = [];
  for (let i = 0; i < CHECK_WORDS_COUNT; i++) out.push(CHECK_WORDS_V1[(h >>> (6 * i)) & 63]);
  return out;
}

/** "Check words — Hookshot · Bombchu · ..." for the seed summary. */
export function seedWordsLine(seed: number, stamp: string): string {
  return CHECK_WORDS_LABEL + " — " + seedWords(seed, stamp).join(" · ");
}
