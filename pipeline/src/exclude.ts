// Exclude checks (Way 2's first update; not Python's): the spots a player names never hold anything needed. Each is
// given the fill's own `holds` (place/src/place.ts): the set of the seed's rupees and ammo the logic does not count on,
// exactly what a check that is there only for a while may hold (logic/src/needs.ts JUNK_ONLY, junk_holds 6369). The
// fill is aware of the logic, so the seed is as beatable as any other; nothing is moved afterwards.
// A spot is any spot of the fill: a chest, a gift, a shop's shelf, a Gold Skulltula, a pot, a lying heart (the joined
// spots are the fill's spots as the chests are). An id that is no spot of the seed, or whose spot cannot be kept to
// junk, is left out and told with its reason: nothing is excluded silently, and nothing here throws for an id.

import { FS, PyMap } from "../../logic/src/py.ts";
import { placeStays, type PlaceArgs, type PlaceState } from "../../place/src/place.ts";

/** what makeSeed says of Options.excludeChecks: the ids that took effect (sorted), and each id left out with its reason */
export interface Excluded { took: string[]; ignored: Array<[string, string]> }

export const EXCLUDE_NO_SPOT = "no check of this seed has this id";
export const EXCLUDE_STAYS = "this check does not take part in the shuffle with these settings";
export const EXCLUDE_OWN_KIND = "this check holds only its own kind of item (a song or a dungeon's reward) with these settings";
export const EXCLUDE_NO_JUNK = "nothing this check may hold is rupees or ammo";

/** Keeps the spots of `ids` to junk in args.holds (changed in place: a map of its own is made), and names them in
 *  args.excluded (No Logic's fill reads no `holds`: place() keeps these spots to theirs). `junk` is how many items of
 *  the fill are junk, `left` how many of them are left for these spots once every other spot that may hold nothing else
 *  has one (No Logic: the junkOnly chests alone): fewer than the spots that took effect cannot be filled. `leftAny` is
 *  the same without the spots in `byDoors`, which hold junk only because of where this arrangement's doors lead. */
export function excludeChecks(ids: readonly string[], args: PlaceArgs, st: PlaceState, byDoors: ReadonlySet<string>): Excluded & { junk: number; left: number; leftAny: number } {
  const PROG = st.progression;
  const [pool] = placeStays(args.spots, args.which, args.keysMode, args.loose, st.dungeonItems);
  const inPool = new Set(pool);
  // (junk_holds 6369, as needs.ts and prep.ts have it: the seed's progression, since Bombchus are named like ammo)
  const isJunk = (i: string): boolean => !PROG.has(i) && i !== st.token && (i.startsWith("TBox_Rupee_") || i.includes("Bundle"));
  const items = pool.map((h) => args.spots.get(h)![1]).filter(isJunk);
  const junk = new FS(items);
  const own = new Set<string>([...(args.only ?? new PyMap<[FS, FS]>()).keys()]);
  for (const [, hashes] of args.bound ?? []) for (const h of hashes.a) own.add(h);
  const holds = new PyMap<FS>(args.holds ?? []);
  const took: string[] = [], ignored: Array<[string, string]> = [];
  for (const id of [...new Set(ids.map((x) => String(x)))].sort()) {
    const now = holds.get(id);
    const may = now === undefined ? junk : now.and(junk);
    if (!args.spots.has(id)) ignored.push([id, EXCLUDE_NO_SPOT]);
    else if (!inPool.has(id)) ignored.push([id, EXCLUDE_STAYS]);
    else if (own.has(id)) ignored.push([id, EXCLUDE_OWN_KIND]);
    else if (!may.size) ignored.push([id, EXCLUDE_NO_JUNK]);
    else {
      holds.set(id, may);
      took.push(id);
    }
  }
  if (took.length) {
    args.holds = holds;
    args.excluded = new Set(took);
  }
  const kinds = new Set(pool.map((h) => args.spots.get(h)![1])), mine = new Set(took);
  const kept = (args.unrestricted ? args.junkOnly : args.holds) ?? new PyMap<FS>();
  // (a dungeon's item that is not loose goes to its own dungeon's spots alone, as the fill has it: No Logic's moves anywhere)
  const homes = (i: string): boolean => !args.unrestricted && st.dungeonItems.includes(i) && !args.loose.has(i);
  const comes = (i: string, h: string): boolean => kinds.has(i) && (!homes(i) || pool.some((p) => args.spots.get(p)![1] === i && args.spots.get(p)![0] === args.spots.get(h)![0]));
  const bound = pool.filter((h) => !mine.has(h) && kept.has(h) && kept.get(h)!.a.every((i) => isJunk(i) || !comes(i, h)));
  return { took, ignored, junk: items.length, left: items.length - bound.length, leftAny: items.length - bound.filter((h) => !byDoors.has(h)).length };
}
