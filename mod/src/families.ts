// Progressive items' families (rando_progressive; Willow Woods's host/hos_main.c oot_families and the willow-woods
// mod's progressive.ts FAMILIES): an upgrade found, whichever of its family the seed put there, gives the next of the
// family Link does not have yet. Pure (no Longshot import): the entry's progressive.ts, the Checks page (checks.ts),
// the shops' sales (shopsales.ts) and the tests share it.

/** The families, smallest first; a tier may have a second spelling (the pouch's name of the same thing). The first is
 *  the item's own actor: what a chest drops and a reward or a grant gives. Both magic upgrades use the same reward.
 *  Improved Spin is independent. Neither needs a progressive substitution. */
export const FAMILIES: readonly (readonly (readonly string[])[])[] = [
  [["Item_BombBag_Small"], ["Item_BombBag_Medium"], ["Item_BombBag_Large"]],
  [["Item_Range_Bow", "Weapon_Range_Bow"], ["Item_Quiver_Medium"], ["Item_Quiver_Large"]],
  [["Item_Range_SlingShot", "Weapon_Range_SlingShot"], ["Item_BulletBag_Medium"], ["Item_BulletBag_Large"]],
  [["Item_Hookshot", "Weapon_Range_Hookshot"], ["Item_Longshot", "Weapon_Range_Longshot"]],
  [["Item_Gauntlet_Goron", "Armor_Child_Gauntlet_Goron"], ["Item_Gauntlet_Silver", "Armor_Adult_Gauntlet_Silver"],
   ["Item_Gauntlet_Gold", "Armor_Adult_Gauntlet_Gold"]],
  [["Item_Scale_Silver"], ["Item_Scale_Gold"]],
  [["Item_Wallet_Medium"], ["Item_Wallet_Large"]],
  [["Item_StickBag_Small"], ["Item_StickBag_Medium"], ["Item_StickBag_Large"]],
  [["Item_NutBag_Small"], ["Item_NutBag_Medium"], ["Item_NutBag_Large"]],
];

/** The families whose first tier is a weapon of its own and whose others only carry its ammunition (the Bow and the
 *  quivers, the Slingshot and the bullet bags): a quiver held with no Bow is no step of the family, so the Bow comes
 *  first whatever is held. (The other families' tiers stand side by side in the pouch as the mod grants them: Bomb Bags,
 *  Small 1 and Medium 1, seen 2026-12-17.) */
export const WEAPON_FIRST: ReadonlySet<number> = new Set([1, 2]);

/** The tiers' names the game has no "You got" words for, in any language: it gives no first bag of sticks or nuts itself, and
 *  the others' words are their second spelling's. The mod declares words for them (tierwords.ts, bug 1249). */
export const UNSAID: readonly string[] = ["Item_StickBag_Small", "Item_NutBag_Small", "Item_Range_Bow", "Item_Range_SlingShot",
  "Item_Gauntlet_Goron", "Item_Gauntlet_Silver", "Item_Gauntlet_Gold"];
/** Whether an event's give of `name` made `give` keeps the words the game has for `name`: the same thing by its other
 *  spelling, whose own words are the game's, in the player's language. */
export const keepsWords = (name: string, give: string): boolean =>
  name !== give && UNSAID.includes(give) && familyOf(name) === familyOf(give) && tierOf(name) === tierOf(give);

/** Something of a family the game gave: its tier, the name it was told by, and the game's frame it was given in. */
export interface Give { tier: number; name: string; at: number }
/** One give told twice: an item's add may add its other name inside it, in the very same frame. The same name again, another
 *  tier or another moment is another give (what was held back is told all in one frame, seedplay.ts). */
export const toldTwice = (a: Give | undefined, b: Give): boolean => !!a && a.at === b.at && a.tier === b.tier && a.name !== b.name;

/** The family a name is of (its index, either spelling), or -1. */
export function familyOf(name: string): number {
  return FAMILIES.findIndex((f) => f.some((tier) => tier.includes(name)));
}

/** A name's tier in its family (0 the smallest), or -1. */
export function tierOf(name: string): number {
  const f = familyOf(name);
  return f < 0 ? -1 : FAMILIES[f].findIndex((tier) => tier.includes(name));
}

/** How far Link is in a family: the highest tier he carries (1 the first), in either spelling; 0 for a family whose
 *  weapon comes first (WEAPON_FIRST) while he has not the weapon. */
export function level(family: number, count: (item: string) => number): number {
  const f = FAMILIES[family];
  const has = (k: number): boolean => f[k].some((n) => count(n) > 0);
  if (WEAPON_FIRST.has(family) && !has(0)) return 0;
  for (let t = f.length - 1; t >= 0; t--) if (has(t)) return t + 1;
  return 0;
}

/** The tier a find of a family gives at `lvl`: the next he has not, the last when he has the family whole (as Willow
 *  Woods gave it: nothing more to give). */
export function tierAt(family: number, lvl: number): string {
  const f = FAMILIES[family];
  return f[Math.min(Math.max(lvl, 0), f.length - 1)][0];
}

/** What an upgrade gives now: the next of its family Link has not. */
export function nextOf(family: number, count: (item: string) => number): string {
  return tierAt(family, level(family, count));
}

/** Substitute the next tier only for progressive upgrades. */
export function giveFor(item: string, count: (item: string) => number, on = true): string {
  const f = familyOf(item);
  return !on || f < 0 ? item : nextOf(f, count);
}

/** Whether an item given is what a check of `want` gives: the same, or with Progressive items one of its family. */
export function sameGive(want: string, given: string, on: boolean): boolean {
  if (want === given) return true;
  if (!on) return false;
  const f = familyOf(want);
  return f >= 0 && f === familyOf(given);
}

/** The reward rules of the family's event gives for these levels: each name of a family that is not its next, given as
 *  the next ([gives, item]). An event that gives the next already needs none. */
export function giveRules(levels: readonly number[]): [string, string][] {
  const out: [string, string][] = [];
  FAMILIES.forEach((f, i) => {
    const next = tierAt(i, levels[i] ?? 0);
    for (const tier of f) for (const name of tier) if (name !== next) out.push([name, next]);
  });
  return out;
}

/** A find of a family put right after the game's own add (a mod's grant of a check's item: a Skulltula's pick-up, a
 *  piece's look, a swap), Link at `before` of the family before the find and at `now` after it; `above` the name of
 *  the highest tier he holds now. give: the tier to grant (null: the find counted, or the family was whole); take: a
 *  tier the game's own add put in above the find's (the seed's item itself, ahead of its turn), to take back before
 *  the find's tier is granted. */
export function foundFix(family: number, before: number, now: number, above: string | null): { give: string | null; take: string | null } {
  const f = FAMILIES[family];
  if (before >= f.length) return { give: null, take: null };
  if (now === before + 1) return { give: null, take: null };   // (the find counted, as its turn asked)
  if (now > before + 1) return { give: tierAt(family, before), take: above };
  return { give: tierAt(family, before), take: null };
}

/** A starting item of a family: what to give now, Link at `have` of it, the tiers up to it one at a time (a tier given
 *  in order is itself); null once he has it. The willow-woods mod's starttiers.ts startTier. */
export function startTier(name: string, have: number): string | null {
  const f = familyOf(name);
  if (f < 0) return null;
  const want = tierOf(name) + 1;
  return have < want ? tierAt(f, have) : null;
}
