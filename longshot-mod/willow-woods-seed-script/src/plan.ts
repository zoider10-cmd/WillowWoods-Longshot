// The shop shelves' plan, as the seed mod keeps it (2026-12-10, step 2 of putting the Willow Woods mod on Longshot's mod
// index: the main mod's folder is locked by its hash, so its content module can no longer read the seed from its own
// data/seed.json; this mod's can, the seed being this mod's own). The text is the main mod's (willow-woods/src/shelfplan.ts
// planText): "seed <seed>" then each change "<file>|<id>|<actor>", by ";". Pure: the content module imports it.

/** The setting keeping the plan (this mod's mod.toml, written by the seed maker: tools/seed_to_mod.py SEED_SETTINGS). */
export const PLAN_SETTING = "shelf_plan";

/** One shelf changed: its map file, its placement id and the tier's actor (the seed's `<shelf>_<k>`). */
export interface ShelfChange { file: string; id: string; actor: string }

/** The changes a plan names for this seed: none for another seed's plan (its ids are another seed's maps'), an empty
 *  one or a broken row. (The same rule as willow-woods/src/shelfplan.ts parsePlan.) */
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

/** A plan text the main mod may hand over: a string of at most 16 KB that starts "seed "; null else. */
export function planOk(text: unknown): string | null {
  return typeof text === "string" && text.length <= 16384 && text.startsWith("seed ") ? text : null;
}
