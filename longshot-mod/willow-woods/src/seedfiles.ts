// Where the seed's data files are read from (the owner's ask, 2026-12-10: this mod on Longshot's mod index, where an
// installed mod is locked by its files' hash, so a player's seed can no longer be written into this mod's folder).
// First the player's seed mod (willowwoods/seed, the profile's mods/willow-woods-seed, which the seed maker makes for each
// seed): its script hands its data files over (willow-woods-seed-script/src/main.ts part()), through Longshot's
// longshot/mods (by the MagicBeanDev team and Longshot's contributors, GPL-3.0-or-later). When that mod is not there, or
// has no script (a seed made before 2026-12-10, and the seed mods of every release until then), or does not have the
// seed, this mod's own data/ is read, as it always was. Both are kept working: the seed maker writes both for now.
// Since 2026-12-10 (step 2: the seed maker writes nothing into this mod's folder) a seed mod's script of format 2 also
// keeps the shop shelves' plan (shelves.ts hands it over; the seed mod's content module changes the shelves) and draws
// the Checks page's map pictures in this mod's slot (areamap.tsx): seedMod(). With a seed mod of before, both stay this
// mod's own, as they were (content.ts, maps/).
import { json } from "longshot/files";
import { load, running } from "longshot/mods";
import { state, update } from "longshot/game";
import log from "longshot/log";

export const SEED_MOD = "willowwoods/seed";

/** A data file by its name (seed, checks-0, qol): its value, or a rejection when there is none. */
export type Reader = (name: string) => Promise<unknown>;
/** The seed mod's exports, as load() gives them: each call a Promise. */
export interface SeedLib {
  part?: (name: string) => Promise<unknown>; format?: () => Promise<unknown>;
  plan?: () => Promise<unknown>; setPlan?: (text: string) => Promise<unknown>;
  pictures?: () => Promise<unknown>; showPictures?: (view: unknown) => Promise<unknown>;
}
export type From = "seed mod" | "own data";
export interface Source { from: From; seed: unknown; read: Reader; why: string; lib?: SeedLib }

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
        return { from: "seed mod", seed, read, why: "the seed mod's script handed it over", lib };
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

/** Frames in play with no seed mod running before this mod gives up waiting for one (a seed mod waiting for the
 *  player's grant, since it asks for permissions: 2026-12-10, the test copy's first run, where the player granted them at
 *  the title and this mod had read no seed by then). One: the game asks at the title, before play, and a seed read later
 *  than the first frame of play would miss what is done as Link arrives (the mod tests: a save's flags, a stone's talk). */
export const WAIT_IN_PLAY = 1;

/** Whether to stop waiting for the seed mod: it runs (true, "running"), or Link has been in play WAIT_IN_PLAY frames
 *  without it ("gave up"); null: wait on. `inPlay` the frames in play so far. */
export function waitVerdict(isRunning: boolean, inPlay: number): "running" | "gave up" | null {
  if (isRunning) return "running";
  return inPlay >= WAIT_IN_PLAY ? "gave up" : null;
}

/** The seed mod's exports: at once when it runs, else when it starts (after the player grants its permissions, at the
 *  title or the start of play), or null once Link has played WAIT_IN_PLAY frames without it (no seed mod, one off). */
function seedModLoaded(): Promise<SeedLib | null> {
  const loaded = () => load(SEED_MOD).catch((e) => { log.info(`seed files: ${SEED_MOD} not loaded (${e})`); return null; }) as Promise<SeedLib | null>;
  return loaded().then((lib) => lib ?? new Promise<SeedLib | null>((done) => {
    log.info(`seed files: ${SEED_MOD} is not running yet: waiting for it (it may wait for the player to allow it)`);
    let inPlay = 0;
    const sub = update.on(() => {
      if (state().mode === "play") inPlay++;
      const v = waitVerdict(running(SEED_MOD), inPlay);
      if (!v) return;
      sub.off();
      if (v === "running") loaded().then(done);
      else done(null);
    });
  }));
}

/** The seed's source, chosen once (the first caller's), and said in the log. */
export function seedSource(): Promise<Source> {
  if (!chosen) {
    chosen = seedModLoaded()
      .then((lib) => pickSource(lib, ownFile))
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

/** The seed mod's script when the seed is read from it and it keeps the shelves' plan and draws the map pictures (its
 *  format 2 or later, 2026-12-10); null else (a seed mod of before, or none): those stay this mod's own. */
export async function seedMod(): Promise<SeedLib | null> {
  try {
    return libOf(await seedSource());
  } catch {
    return null;
  }
}

/** A source's seed mod script, when it is of format 2 or later (seedMod). */
export async function libOf(s: Source): Promise<SeedLib | null> {
  const lib = s.from === "seed mod" ? s.lib : undefined;
  if (!lib || typeof lib.format !== "function") return null;
  try {
    const f = await lib.format();
    return typeof f === "number" && f >= 2 && typeof lib.setPlan === "function" && typeof lib.showPictures === "function" ? lib : null;
  } catch {
    return null;
  }
}

