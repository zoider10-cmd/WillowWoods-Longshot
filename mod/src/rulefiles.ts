// A placement's rule tables as tools/make_local.ts writes them (share/research-2026-12-12/way2-limits-and-pots.md, 3b):
// data/rules<p>.json holds the dungeon table and the overworld's variant names, and each of its 24 overworld variants
// is a file of its own, data/rules<p>/<name>.json. A seed reads one variant (logic/src/needs.ts: its variantKey, from
// the forest, the gate, the door and the Master Sword), so a worker reads only that one, when the seed maker asks for
// it: about 11 MB less of a mod's 64 MB than all 24 held as a JSON module, and every file far under Longshot's 4 MB a
// JSON module. The seed is the same: the variant asked for is the same object as before, read from its own file.
// Pure: the reader is the caller's (a worker's files.textSync).

import type { PlacementRules } from "./pipe.ts";

/** What a worker that cannot read the mod's files is told (a Longshot before #3835 gives a worker no folder). */
export const NEEDS_3835 = "needs a Longshot with #3835 (main b4287fe45 or later): a worker of this one cannot read the mod's files";

/**
 * A variant file's text by `read` (a worker's files.textSync), its failure said plainly: a Longshot before #3835
 * (ContextError: the worker has no folder) or a copy installed without data/rules<p>/.
 */
export function readVariantText(read: (path: string) => string, path: string): string {
  try {
    return read(path);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (/cannot be called from here|has no folder/.test(why) || (e instanceof Error && e.name === "ContextError")) {
      throw new Error(`${path}: ${NEEDS_3835} (${why})`);
    }
    throw new Error(`${path}: ${why} (the mod's data/rules<p>/ folders, tools/make_local.ts's, must be installed with it)`);
  }
}

/** data/rules<p>.json as make_local.ts writes it: the overworld's variants named, not held. */
export interface SplitRules {
  dungeon: unknown;
  overworld: { source?: unknown; keys: string[] };
}

/** A variant's file, in the mod's folder: data/rules65/open_zelda_s.json for "open,zelda,s". */
export function variantPath(placement: number, key: string): string {
  return `data/rules${placement}/${key.replace(/,/g, "_")}.json`;
}

/**
 * The placement's rules with each overworld variant read from its file the first time it is asked for (`load` gives
 * a file's value). `read`, when given, is told each variant read. Rules made before the split (the variants held
 * in data/rules<p>.json) are given as they are.
 */
export function withVariants(placement: number, rules: SplitRules | PlacementRules, load: (path: string) => unknown,
  read?: (key: string) => void): PlacementRules {
  const over = (rules as { overworld?: { variants?: unknown } }).overworld;
  if (over && over.variants) return rules as PlacementRules;
  const split = rules as SplitRules;
  if (!split.overworld || !Array.isArray(split.overworld.keys)) throw new Error(`data/rules${placement}.json: no overworld variants named (tools/make_local.ts makes it)`);
  const variants: Record<string, unknown> = {};
  for (const key of split.overworld.keys) {
    let value: unknown, have = false;
    Object.defineProperty(variants, key, {
      enumerable: true,
      get: () => {
        if (!have) {
          value = load(variantPath(placement, key));
          have = true;
          read?.(key);
        }
        return value;
      },
    });
  }
  const { keys: _keys, ...rest } = split.overworld;
  return { dungeon: split.dungeon, overworld: { ...rest, variants } } as unknown as PlacementRules;
}
