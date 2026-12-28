// The "You got" words of the tiers the game has none for (families.ts UNSAID). With Progressive items an event that gives an
// upgrade, as a shop, a scrub or a person does, gives the family's next (progressive.ts), and Longshot then shows that item's
// own words; where it has none the words stay those of the item the seed put there: the second bag's, which tell of 20, for
// the first bag, which holds 10 (bug 1249, seen in the game). Texts alone: nothing given, no place and no price is touched.
// None of the game's own is under these labels, in any language (tools/test_tier_words.py). A chest's or a person's Bow is
// named by the game by its second spelling, whose words are the game's and stay (families.ts keepsWords).
// Not in a seed and never counted against one: declared in the room all else leaves, all or none. Pure.

import { itemWords } from "./checks.ts";
import { UNSAID } from "./families.ts";
import { gotWords } from "./loosewords.ts";
import { progressiveWords } from "./progressivewords.ts";

/** Each text: its label in the items' texts, and its words, a pick-up's: the first bags' their family's, the others their
 *  own name; the second line is the family's. */
const TIER_TEXTS: readonly (readonly [label: string, words: string])[] = UNSAID.flatMap((item) => {
  const family = progressiveWords(item)!, bag = /Bag_Small$/.test(item);
  return [[`${item}_GetMessage`, bag ? family.getMessage.en : `You got ${gotWords(itemWords(item))}!`],
    [`${item}_GetCaption`, family.description.en]] as const;
});
/** Those to declare: none without Progressive items, whose events give the seed's own tier. */
export const tierTexts = (progressive: boolean): typeof TIER_TEXTS => progressive ? TIER_TEXTS : [];
