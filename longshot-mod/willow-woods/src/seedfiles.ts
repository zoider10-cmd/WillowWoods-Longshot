// Where the seed's data files are read from (the owner's ask, 2026-12-10: this mod on Longshot's mod index, where an
// installed mod is locked by its files' hash, so a player's seed can no longer be written into this mod's folder).
// First the player's seed mod (willowwoods/seed, the profile's mods/willow-woods-seed, which the seed maker makes for each
// seed): its script hands its data files over (willow-woods-seed-script/src/main.ts part()), through Longshot's
// longshot/mods (by the MagicBeanDev team and Longshot's contributors, GPL-3.0-or-later). When that mod is not there, or
// has no script (a seed made before 2026-12-10, and the seed mods of every release until then), or does not have the
// seed, this mod's own data/ is read, as it always was. Both are kept working: the seed maker writes both for now.
// Still read from this mod's own folder alone: the map pictures (areamap.tsx: an <Image> or d.image draws a PNG of the
// mod's own folder only) and the shelf plan's seed id (content.ts: the content module runs before any mod's script).
import { json } from "longshot/files";
import { load } from "longshot/mods";
import log from "longshot/log";

export const SEED_MOD = "willowwoods/seed";

/** A data file by its name (seed, checks-0, qol): its value, or a rejection when there is none. */
export type Reader = (name: string) => Promise<unknown>;
/** The seed mod's exports, as load() gives them: each call a Promise. */
export interface SeedLib { part?: (name: string) => Promise<unknown>; format?: () => Promise<unknown> }
export type From = "seed mod" | "own data";
export interface Source { from: From; seed: unknown; read: Reader; why: string }

/** Those of the seed's files this mod's own may stand in for: the settings, read even with no seed at all, as before. */
export const ALSO_OWN: readonly string[] = ["qol"];

/** This mod's own data file, data/<name>.json (the name built, not written out: mod check asks a written path to be in
 *  the folder). */
export const ownFile: Reader = (name) => json(`data/${name}.json`);

/** Where the seed comes from: the seed mod when it runs, has part() and answers the seed with an object, else own's.
 *  A file the seed's source lacks: the seed mod's other files are its own alone (seed and checks are one seed), but
 *  `alsoOwn` names those this mod's own may stand in for (qol: the settings, written to both). Rejects when neither
 *  has a seed. */
export async function pickSource(lib: SeedLib | null, own: Reader, alsoOwn: readonly string[] = ALSO_OWN): Promise<Source> {
  let why = "no seed mod running";
  if (lib && typeof lib.part === "function") {
    const part = lib.part;
    try {
      const seed = await part("seed");
      if (seed && typeof seed === "object" && !Array.isArray(seed)) {
        const read: Reader = async (name) => {
          const v = await part(name);
          if (v !== null && v !== undefined) return v;
          if (alsoOwn.includes(name)) return own(name);
          throw new Error(`the seed mod has no data/${name}.json`);
        };
        return { from: "seed mod", seed, read, why: "the seed mod's script handed it over" };
      }
      why = "the seed mod has no data/seed.json";
    } catch (e) {
      why = `the seed mod did not answer (${e})`;
    }
  } else if (lib) {
    why = "the seed mod has no part() (a script of another kind)";
  }
  const seed = await own("seed");
  return { from: "own data", seed, read: own, why };
}

let chosen: Promise<Source> | null = null;

/** The seed's source, chosen once (the first caller's), and said in the log. */
export function seedSource(): Promise<Source> {
  if (!chosen) {
    chosen = load(SEED_MOD).catch((e) => { log.info(`seed files: ${SEED_MOD} not loaded (${e})`); return null; })
      .then((lib) => pickSource(lib as SeedLib | null, ownFile))
      .then((s) => {
        log.info(`seed files: read from ${s.from === "seed mod" ? `the seed mod (${SEED_MOD})` : "this mod's own data/"}: ${s.why}`);
        return s;
      });
  }
  return chosen;
}

/** One of the seed's data files from the seed's source (seed, checks-<n>, qol). */
export function seedFile(name: string): Promise<unknown> {
  return seedSource().then((s) => name === "seed" ? s.seed : s.read(name),
    (e) => ALSO_OWN.includes(name) ? ownFile(name) : Promise.reject(e));
}
