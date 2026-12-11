// The script of a player's seed mod (willowwoods/seed: the profile's mods/willow-woods-seed, made by the seed maker for
// each seed). The seed's data files are this mod's own (data/seed.json, data/checks-<n>.json, data/qol.json), and a
// mod's longshot/files reads only its own folder, so this hands them over to the Willow Woods mod, one file a call:
// Longshot's longshot/mods (by the MagicBeanDev team and Longshot's contributors, GPL-3.0-or-later) copies a call's
// answer as JSON of at most 256 KB, which each of these files is kept under (tools/seed_to_mod.py JSON_LIMIT).
// The Willow Woods mod asks for it with load("willowwoods/seed"), an optional dependency: without this mod, or with a
// seed mod of before that has no script, it reads its own data/ as it always did (willow-woods/src/seedfiles.ts).
import { json } from "longshot/files";

/** What this script hands over, so the Willow Woods mod can tell a later one apart: 1, the files by name. */
export const FORMAT = 1;

/** A data file's name as part() takes it: seed, qol, checks-0 ... (no folder, no ".json"). */
export function partName(name: unknown): string | null {
  return typeof name === "string" && /^[a-z][a-z0-9-]{0,39}$/.test(name) ? name : null;
}

/** The seed's data file data/<name>.json, read now; null when this seed has no such file (or the name is not one).
 *  (A file that is there but not read, not JSON, rejects: the Willow Woods mod then says why and reads its own.) */
export async function part(name: string): Promise<unknown> {
  const ok = partName(name);
  if (!ok) return null;
  try {
    return await json(`data/${ok}.json`);
  } catch (e) {
    if (e instanceof Error && e.name === "NotFoundError") return null;
    throw e;
  }
}

/** This script's format (FORMAT). */
export function format(): number {
  return FORMAT;
}
