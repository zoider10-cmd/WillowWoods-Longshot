// The game checks the chest's native drop before reward rules run. A bomb bundle in that
// field also awards a free Bomb Bag. Keep the bundle as the seed's reward and use a neutral
// native drop instead. Content and read-back must agree on that field.
// Seen in the game (bug 610): the bag comes with the reward too. So no seed puts bombs in a chest any more, No Logic
// included (hints/src/after.ts); only a test pin still can, and its chest gives the bag.
export function chestDrop(noLogic: boolean, item: string): string {
  return noLogic && item === "Item_BombBundle_Small" ? "TBox_Rupee_Blue" : item;
}

/** A placement can appear in several map files. Install one reward for the location. */
export function bombChestRewards(chests: readonly { id: string; item: string }[]): Map<string, string> {
  const rules = new Map<string, string>();
  for (const c of chests) if (chestDrop(true, c.item) !== c.item) rules.set(c.id, c.item);
  return rules;
}
