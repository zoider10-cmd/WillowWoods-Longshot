import { itemWords, RUPEES } from "./checks.ts";
import { progressiveWords } from "./progressivewords.ts";
export { progressiveWords };
import { LOOK_FROM, LOOK_POUCH, PICKUP_BASE, usesSkullScene, skullKeyCount, pickupLabel, rangedPrize, standInOf } from "./drops.ts";
import { type KeysPlan, isNamed, keyLabel, keyWords, plainOf } from "./keys.ts";

// Longshot fills a missing GetCaption with the name. The game's second
// page waits for input even when empty, so give it useful text of its own.
const equipment: Readonly<Record<string, readonly [string, string]>> = {
  Item_HeavyBoot: ["Iron Boots", "Wear these to sink to the bottom and walk underwater."],
  Item_HoverBoot: ["Hover Boots", "These let you step out over a gap for a moment."],
  Item_Boomerang: ["Boomerang", "Use it to bring distant items within reach."],
  Item_GlassTruth: ["Lens of Truth", "Use magic to see through illusions."],
};
const dungeon: Readonly<Record<string, string>> = {
  Item_Dungeon_SmallKey: "Each key opens one locked door in this dungeon.",
  Item_Dungeon_BossKey: "This unlocks the way to the dungeon's boss.",
  Item_Dungeon_Map: "Check the map to see the rooms in this dungeon.",
  Item_Dungeon_Compass: "Check the map to find treasure in this dungeon.",
};

// A token with the Boss Key's actor name plays the right scene but loses
// the grant. Use the loose pickup's own grant and the token's hook physics.
export function skullSceneDrop(item: string, rings?: KeysPlan["r"], model?: Record<string, string | number | boolean>) {
  const count = skullKeyCount(item, rings);
  if (!usesSkullScene(item, rings)) return;
  const sling = rangedPrize(item)?.slingshot;
  const add = ["LiftableRef", "PhysicsRef", "BlackboardRef"].map(ref => ({ ref, from: PICKUP_BASE }));
  // Match loose Slingshots. The inherited graph drives the weapon's pose.
  if (sling) for (const ref of ["ASInfoRef", "AnimationRef"]) add.push({ ref, from: "Item_Range_SlingShot" });
  return {
    from: LOOK_FROM,
    ...(sling ? {} : { remove: ["ASInfoRef", "ASRef", "AnimationRef"] }),
    // Rings and bags carry over the seed's model scale.
    components: { ...(count !== 1 && model ? { ModelInfo: model } : {}), PouchContent: { ...LOOK_POUCH, DefaultAutoGet: true } },
    rows: { GameActorInfo: { MainRigidBodyLayer: "SmallObject" } },
    add,
    ...looseWords(item, count),
  };
}

// The Skulltula passes its save flag via the token's blackboard. In the
// piece's death sequence replace only the action that marks it collected.
export function skullDeathTree() {
  return {
    id: "BossSkullDeath", from: "AI/Obj_Heart_Piece.root.ainb",
    add: [{ id: "MarkSkull", class: "OneShotGoldTokenDeadAfter", params: { ExecuteEveryFrame: false } }],
    patch: [{ op: "link" as const, node: 6, link: 0, to: "MarkSkull" }],
  };
}

export function looseWords(item: string, count?: number) {
  const progressive = progressiveWords(item);
  if (progressive) return progressive;
  const named = isNamed(item);
  const info = equipment[item];
  const value = RUPEES[item];
  if (value) {
    const label = itemWords(item);
    return { name: { en: label }, getMessage: { en: `You got a ${label}!` },
      description: { en: `Worth ${value} ${value === 1 ? "rupee" : "rupees"}.` } };
  }
  const label = named ? keyLabel(item) : info?.[0] ?? standInOf(item)?.words ?? pickupLabel(item);
  const detail = named ? dungeon[plainOf(item)] : info?.[1] ?? rangedPrize(item)?.detail;
  const message = named ? keyWords(item, count) : `You got the ${label}!`;
  return { name: { en: label }, getMessage: { en: message },
    description: { en: detail ?? "Look for more prizes where you usually find Pieces of Heart." } };
}
