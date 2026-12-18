// (bug 261, the willow-woods mod's holders.ts BOTTLE_BY_SAVE: an empty bottle reads held 0, and Ruto's letter is gone
//  from its bottle once King Zora has it. So a bottle is also known by the save: Talon's milk got, or the letter got and
//  shown to King Zora. The letter got alone is not enough: the lake's letter is taken back where the seed put another item.)
export const LETTER = "Item_Bottle_Letter";
export const SHOW_LETTER = "HavePlayedEvent.Get_StoneOfWater_ShowLetter";
export const BOTTLE_BY_SAVE: readonly (readonly string[])[] = [
  ["IsGet.Item_Bottle_Milk"], ["IsGet.Item_Bottle_Letter", SHOW_LETTER]];

/** Whether the save says a bottle was got: every flag of one of BOTTLE_BY_SAVE's lists set. */
export function bottleBySave(flag: (name: string) => number | null): boolean {
  return BOTTLE_BY_SAVE.some((all) => all.every((n) => flag(n) === 1));
}

export const BOTTLES = ["Item_Bottle", "Item_Bottle_BigPoe", "Item_Bottle_BlueFire", "Item_Bottle_BluePotion", "Item_Bottle_Bug",
  "Item_Bottle_Fairy", "Item_Bottle_Fish", "Item_Bottle_GreenPotion", "Item_Bottle_HalfMilk", "Item_Bottle_Letter",
  "Item_Bottle_Milk", "Item_Bottle_Poe", "Item_Bottle_RedPotion"];

// Longshot can return zero for every bottle even with one assigned. The wheel tells
// its contents by eligibility. Selection alone is shared by all bottle variants.
export function bottleState(flag: (key: string) => number | null, held: (item: string) => number | null,
                            eligible: (item: string) => boolean | null,
                            previous?: { letter: boolean; usable: boolean }) {
  const present = (item: string) => (held(item) ?? 0) > 0 || eligible(item) === true;
  const delivered = flag(SHOW_LETTER) === 1;
  const wheel = eligible(LETTER);
  const unknown = wheel === null && !delivered && flag("IsGet." + LETTER) === 1;
  const letter = (held(LETTER) ?? 0) > 0 || wheel === true || (unknown && !!previous?.letter);
  // Some older saves set the generic flag for the sealed letter itself.
  const usable = bottleBySave(flag) || (unknown ? !!previous?.usable : !letter && flag("IsGet.Item_Bottle") === 1)
    || BOTTLES.some(item => item !== LETTER && present(item));
  return { letter, delivered, usable };
}
