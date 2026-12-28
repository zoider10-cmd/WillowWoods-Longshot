import { item } from "longshot/content";
import { SPECIAL_DEAL_NONE, actorPath } from "./drops.ts";
import { looseWords } from "./loosewords.ts";
import { HELD_LOW, KEY_MODEL, meshOf, modelGameName, modelItems } from "./models.ts";
import type { Plan } from "./plan.ts";
import { PIECE_POUCH } from "./triforce.ts";

/** Declares an item for each model the plan shows; their game names. */
export function declareModels(plan: Plan): string[] {
  return modelItems(plan).map(({ model, item: named, count }) => item({
    id: model.id, from: "Item_Dungeon_SmallKey", ...looseWords(named, count),
    // A copy of the small key adds one to whichever dungeon Link is in, by its pouch row. Ours adds nothing itself.
    pouch: { ...PIECE_POUCH },
    components: { PouchContent: { PouchActor: actorPath(modelGameName(model)), SpecialDeal: SPECIAL_DEAL_NONE, ...HELD_LOW } } as never,
    ...meshOf(model.file, KEY_MODEL),
  }));
}
