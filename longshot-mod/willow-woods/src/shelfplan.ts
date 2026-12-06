// The shop shelves' plan (Progressive items with shelves of a family's tier, Willow Woods's rando_shop_shelves): which
// shelf shows which tier. Willow Woods's game code swapped a shop's map for a version with the tier's actors as the map
// was read (host/hos_main.c hos_oot_shelf_actor); Longshot cannot change a map file during play, but a mod's content
// module may change a placement's actor at the game's start (content.change). So the running mod (shelves.ts) writes
// what Link's levels ask for into a setting marked restart, and the content module (content.ts) changes each shelf at the
// next start. Pure: the content module imports it, which may not import the game.

/** The setting keeping the plan (mod.toml). */
export const PLAN_SETTING = "shelf_plan";

/** One shelf changed: its map file, its placement id and the tier's actor (the seed's `<shelf>_<k>`). */
export interface ShelfChange { file: string; id: string; actor: string }

/** The plan's text: "seed <seed>" then each change "<file>|<id>|<actor>", by ";", sorted (the same levels, the same
 *  text: an unchanged plan runs no content again). */
export function planText(seed: string, changes: readonly ShelfChange[]): string {
  const rows = changes.map((c) => `${c.file}|${c.id}|${c.actor}`).sort();
  return [`seed ${seed}`, ...rows].join(";");
}

/** The changes a plan names for this seed: none for another seed's plan (its ids are another seed's maps'), an empty
 *  one or a broken row. */
export function parsePlan(text: string, seed: string): ShelfChange[] {
  const [head, ...rows] = (text ?? "").split(";");
  if (head !== `seed ${seed}`) return [];
  const out: ShelfChange[] = [];
  for (const row of rows) {
    const [file, id, actor] = row.split("|");
    if (file && /^[0-9a-f]{16}$/.test(id ?? "") && /^[A-Za-z0-9_]{1,63}$/.test(actor ?? "")) out.push({ file, id, actor });
  }
  return out;
}

/** The map a map file is of, as read.placements takes it: Banc/Market/Market_Child_Static.bcett.byml.zs: Market_Child. */
export function mapOfFile(file: string): string {
  const base = file.slice(file.lastIndexOf("/") + 1).replace(/\.bcett\.byml(\.zs)?$/, "");
  return base.replace(/_(Static|Dynamic)$/, "");
}

/** The actor a shelf shows: its own (the seed's shelf actor, the item the seed put there) when the family's next is
 *  that item, else the tier's (`<shelf>_<k>`, k the family's next: Link's level, the last tier when he has it all, as
 *  Willow Woods's shelf showed). family: the tiers' names (each tier's spellings); level: how many of it Link has. */
export function shelfActor(actor: string, item: string, family: readonly (readonly string[])[], level: number): string {
  const own = family.findIndex((t) => t.includes(item));
  const next = Math.min(level, family.length - 1);
  return own < 0 || next === own ? actor : `${actor}_${next}`;
}
