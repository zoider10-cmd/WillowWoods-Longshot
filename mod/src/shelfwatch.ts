// The buy drive's look at the counter (tests only; pure, so the fake suite checks it): each of a shop's shelves of the
// plan with its "still for sale" flag's live value and whether its actor stands in the map near the shelves. w2shops10
// (2026-12-12) found the Kokiri shelves empty in a new game with their flags true in its first save: this says which
// of the two a run lacks.

import { shelfActorId, shelfFlag, type ShopPlan } from "./shops.ts";

/** An actor near the shelves, as longshot/actors list() gives it (its file is the Gyaml it was placed by). */
export interface Near { readonly file: string; readonly type?: string }

/** The shelves of shop `key` (kokiri_0, kokiri_1...): `flag(name)` reads a flag live (undefined: not in the game's
 *  list); `near` the actors listed by the shelves. One line, and how many are for sale and stand there. */
export function shelfReport(sh: ShopPlan, key: string, flag: (name: string) => number | undefined, near: readonly Near[]):
    { line: string; forSale: number; standing: number; all: number } {
  const mine = sh.S.filter((s) => s.id.startsWith(`${key}_`));
  const files = near.map((a) => a.file);
  let forSale = 0, standing = 0;
  const parts = mine.map((s) => {
    const name = shelfFlag(s), v = flag(name), actor = shelfActorId(s.id);
    const there = files.some((f) => f.endsWith(`_${actor}`));
    if (v === 1) forSale++;
    if (there) standing++;
    return `${s.id}=${s.item} ${name}=${v === undefined ? "none" : v} ${there ? "standing" : "NOT standing"}`;
  });
  const others = [...new Set(files.filter((f) => /^Shop_/.test(f) && !mine.some((s) => f.endsWith(`_${shelfActorId(s.id)}`))))];
  const line = `${forSale} of ${mine.length} for sale, ${standing} of ${mine.length} standing; ${parts.join("; ")}` +
    (others.length ? `; other shop actors: ${others.join(", ")}` : "");
  return { line, forSale, standing, all: mine.length };
}
