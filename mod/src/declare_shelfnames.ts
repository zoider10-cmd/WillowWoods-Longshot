import { text } from "longshot/content";
import log from "longshot/log";
import type { Plan } from "./plan.ts";
import { ITEM_TEXTS, type ShelfName, shelfNames, shelfNamesIn, textsOf } from "./shelfnames.ts";
import { tierTexts } from "./tierwords.ts";

/** Declares the names of the dungeon items on the plan's shelves, all their texts within `room` declarations or none; the
 *  shelves named. */
export function declareShelfNames(plan: Plan, room: number): Map<string, ShelfName> {
  const names = shelfNamesIn(plan, room);
  for (const [label, words] of textsOf(names)) text({ file: ITEM_TEXTS, label, text: { en: words } });
  if (!names.size && shelfNames(plan).size) log.warn(`content: the seed leaves room for ${room} declarations: the dungeon items on shelves are called as the game's`);
  return names;
}

/** The "You got" words of the tiers the game has none for (tierwords.ts), all or none; how many were declared. */
export function declareTierWords(progressive: boolean, room: number): number {
  const texts = tierTexts(progressive);
  if (texts.length > room) {
    log.warn(`content: the seed leaves room for ${Math.max(room, 0)} declarations: a first bag from a person or a shop may be told by the seed's words`);
    return 0;
  }
  for (const [label, words] of texts) text({ file: ITEM_TEXTS, label, text: { en: words } });
  return texts.length;
}
