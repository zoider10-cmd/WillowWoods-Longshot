// Maps and compasses: Anywhere: rando_seed.py dungeon_owners (ef7532a2), drawn from random.Random("dungeon items:<draw>")
// after place() (main() calls it only when loose & MAPS_LOOSE is not empty, with loose & MAPS_LOOSE).

import { PyRandom } from "../rng/random.ts";
import { type Hash, cmpText, pyD, sortedHashes, sortedTexts } from "./util.ts";

/** dungeon_owners(rng, spots, gives, loose): {a chest's hash: the dungeon its dungeon item belongs to}. spots: hash ->
 *  [area, the item it held, ...] (only [0] and [1] are read); gives: hash -> item, in place()'s order; loose: the
 *  items. Hashes sort as ints (cmpHash), areas and items as texts. Throws as Python's ValueError. */
export function dungeonOwners(rng: PyRandom, spots: Map<Hash, readonly unknown[]>, gives: Map<Hash, string>, loose: Iterable<string>): Map<Hash, string> {
  const out = new Map<Hash, string>();
  for (const item of sortedTexts(new Set(loose))) {
    const was: string[] = [];
    const nowList: Hash[] = [];
    for (const [h, given] of gives) {
      const s = spots.get(h);
      if (s === undefined) throw new Error("KeyError: " + h);   // (Python: spots[h] for every h of gives)
      if (s[1] === item) was.push(s[0] as string);
      if (given === item) nowList.push(h);
    }
    was.sort(cmpText);
    const now = sortedHashes(nowList);
    if (was.length !== now.length) throw new Error(item + ": " + was.length + " were in the shuffle and " + now.length + " are given");
    rng.shuffle(was);
    now.forEach((h, i) => out.set(h, was[i]));
  }
  return out;
}

/** main()'s call: dungeon_owners(random.Random("dungeon items:%d" % draw), spots, gives, loose & MAPS_LOOSE) */
export function dungeonOwnersOf(draw: number | bigint, spots: Map<Hash, readonly unknown[]>, gives: Map<Hash, string>, looseMaps: Iterable<string>): Map<Hash, string> {
  return dungeonOwners(new PyRandom("dungeon items:" + pyD(draw)), spots, gives, looseMaps);
}
