// Starting items of a family and items Longshot's pouch does not count (src/main.ts giveStartItems).

import { FAMILIES, familyOf } from "./progressive.ts";

/** What to give now for a starting item of a family (its name, either spelling), Link having `have` of the family: the
 * next tier up to it, one at a time (Progressive items turns any tier given into the next: given in order, each is
 * itself), or null once he has it. Not of a family: null and `own` false. (Longshot gives the Silver and Golden
 * Gauntlets by their Item_ names, not the Armor_Adult_ ones the start file has: the test copy, 2026-12-07.) */
export function startTier(name: string, have: number): { own: boolean; give: string | null } {
  const f = familyOf(name);
  if (f < 0) return { own: false, give: null };
  const want = FAMILIES[f].findIndex((tier) => tier.includes(name)) + 1;
  return { own: true, give: have < want ? FAMILIES[f][have][0] : null };
}

/** Items whose count Longshot's pouch does not read (a bottle is in the menu and reads 0): given once a save, by the
 * save's record (storage.save "startGiven"). */
export const UNREAD = new Set(["Item_Bottle"]);
