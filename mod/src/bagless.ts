// Ammunition that needs a bag Link lacks (bugs 1065 and 1164): the game says "You got ...", and nothing comes. A chest's
// bombs are a blue rupee when the seed is made (hints/src/after.ts); its arrows and seeds (bluechests.ts), a Gold Skulltula's, a lying item's and a pot's are one
// while Link has no bag for them (owner approved 2026-12-26). Nuts and sticks bring their first bag, and Bombchus need
// none: they stay (ammo.ts noBagFor). Slingshot seeds without a Bullet Bag are one too (owner, 2026-12-26). The Business Scrub Seed is no ammunition, but its pot drops slingshot seeds.
//   What he sees is made as the map is loaded, so there a reward by place decides: a chest's item, a pot's drop (potplay.ts), a Skulltula's
// pick-up (its blue rupee is a second pick-up of the same place, drops.ts blueRupees). A bag got in the area counts from the
// next map load. A lying item's look cannot be changed at play: it shows the arrows, and the notice says the rupee.
//   What he gets is decided once, as it is paid (pickswap.ts, swaps.ts, pedestal.ts: ammo.ts givable), by the place's one key.
// Pure: no Longshot import.

/** What is given in its place, and what a pot drops of it. */
export const BLUE = "TBox_Rupee_Blue", BLUE_DROP = "Obj_Rupee_Blue";
/** The ammunition of an item or a field drop, of the kinds that need a bag; null: another thing. */
export function bagAmmo(item: string): string | null {
  const m = /^(?:Item|TBox|Obj)_(?:(Bomb|Arrow|DekuSeed)Bundle(?:_|$)|(Bomb|DekuSeed|Arrow_Normal)$)/.exec(item);
  const kind = m?.[1] ?? m?.[2];
  return !kind ? null : kind.startsWith("Arrow") ? "Item_Arrow_Normal" : `Item_${kind}`;
}
