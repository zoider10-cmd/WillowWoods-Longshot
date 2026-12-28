// Stage C, the worker's half: the hints' words from makeSeed's decisions (the stones' lines wrapped, the Skulltula
// House's pages), as rando_seed.py (Hookshot ef7532a2) makes them. English, no tags: the entry adds each language's own
// tags (stones.ts), the content module declares them (texts.ts). Pure.

import { Consts } from "./port/hints/src/consts.ts";
import { decode } from "./port/logic/src/py.ts";
import { hintItem } from "./port/hints/src/hints.ts";
import { GIFTS, giftHash } from "./gifts.ts";
import { PLAIN_KINDS } from "./keys.ts";
import { TRIFORCE_ITEM } from "./triforce.ts";
import { hintWrap, type SeedWords } from "./texts.ts";

/** The house's own words where the rule tables' would be wrong: a hunt has several pieces (owner approved 2026-12-26). */
const OWN_WORDS: ReadonlyMap<string, string> = new Map([[TRIFORCE_ITEM, "a Triforce Piece"]]);

/** house_hint_pages(rewards, progressive) (11132): the head and one line a reward, no reward's line split between
 *  pages. `rewards`: [tokens, item], any order; a dungeon's item as item@dungeon says its dungeon as the hints do, a
 *  small key as the key ring with Key rings (`keyrings`). */
export function housePages(C: Consts, rewards: readonly (readonly [number, string])[], progressive: boolean, keyrings = false): string[] {
  const words = C.map<string>("HOUSE_WORDS");
  const name = (item: string): string => {
    const w = OWN_WORDS.get(item) || words.get(item) || hintItem(C, item, progressive, item.includes("@") && keyrings);
    return w.endsWith(" rupee") && !["a ", "an ", "the "].some((p) => w.startsWith(p)) ? "a " + w : w;
  };
  const width = C.num("HOUSE_HINT_WIDTH"), rows = C.num("HOUSE_HINT_ROWS");
  const entries = [C.str("HOUSE_HINT_HEAD"), ...[...rewards].sort((a, b) => a[0] - b[0]).map(([n, item]) => `${n} tokens: ${name(item)}`)];
  const pages: string[][] = [[]];
  for (const e of entries) {
    const lines = hintWrap(e, width).split("\n");
    const last = pages[pages.length - 1];
    if (last.length && last.length + lines.length > rows) pages.push([]);
    pages[pages.length - 1].push(...lines);
  }
  return pages.map((p) => p.join("\n"));
}

/** main 15851-15855: each house reward's item, [tokens, item]: the seed's for a gift that took part (in `gives`, by
 *  gift_hash), else the game's own. `owners`: each check's dungeon, for a key, a map or a compass (item@dungeon) */
export function houseRewards(C: Consts, gives: ReadonlyMap<string, string>, owners: ReadonlyMap<string, string> = new Map()): [number, string][] {
  const tokens = C.map<number>("HOUSE_TOKENS");
  return GIFTS.filter((g) => tokens.has(g.key)).map((g) => {
    const h = giftHash(g.key), item = gives.get(h) ?? g.item, dungeon = owners.get(h);
    return [tokens.get(g.key)!, dungeon && (PLAIN_KINDS as readonly string[]).includes(item) ? `${item}@${dungeon}` : item];
  });
}

/** The worker's part: the stones' words wrapped (HINT_WIDTH), and the house's pages, from makeSeed's decisions and its
 *  settings (`a`: main's, as makeSeed's front gives them; `owners`: the decisions' dungeon of each dungeon item). */
export function seedWords(C: Consts, hints: readonly (readonly [string, string])[], gives: ReadonlyMap<string, string>,
                          a: Readonly<Record<string, unknown>>, owners: ReadonlyMap<string, string> = new Map()): SeedWords {
  const width = C.num("HINT_WIDTH");
  return {
    stones: a.hints ? hints.map(([label, words]) => [label, hintWrap(words, width)] as const) : [],
    house: a.house_hints ? housePages(C, houseRewards(C, gives, owners), !!a.progressive, !!a.keyrings) : null,
  };
}

/** The constants the words read (hint_item's and hint_area's, the house's), decoded from the rule tables' export. */
const NEEDED = ["HINT_WIDTH", "HOUSE_WORDS", "HOUSE_TOKENS", "HOUSE_HINT_HEAD", "HOUSE_HINT_ROWS", "HOUSE_HINT_WIDTH", "SHELF_FAMILIES",
  "HINT_FAMILIES", "HINT_WORDS", "ITEM_WORDS", "HINT_NAMES", "AREA_NAMES", "HINT_THE", "HINT_PARTS"];
export function wordsConsts(consts: Readonly<Record<string, unknown>>): Consts {
  return new Consts(Object.fromEntries(NEEDED.map((k) => [k, decode(consts[k])])));
}
