// The Longshot this mod needs. Longshot #4067 ("record mod rewards when the game publishes a save", commit 7ca4de6bd)
// is what keeps a gift given around a save from being lost or given twice; the mod's saves lean on it. It is the 1857th
// commit of Longshot's main, so nightly-1857 and every later nightly has it. No release up to 4.3.0 does, and the first release
// from main after it is 4.4.0 at least (a feat merged since 4.3.0; a 4.3.x patch comes from the 4.3 line and need not
// carry it). Of the nightlies the mod asks for more: 1992, the oldest it is played on (owner 2026-12-26). It added no API feature, so has() cannot ask for it: the mod reads the Longshot's own name
// (`version.longshot`: what the loader judges `longshot >= ...` and `minNightly` by, resolve.rs release_of, nightly_of).
// mod.toml's `dependencies` and `minNightly` are the first guard; this is the second, for a manifest or a Longshot
// that lets the mod through anyway.

/** The oldest nightly the mod runs on: mod.toml's minNightly and tools/target.json's manifest say the same. */
export const OLDEST_NIGHTLY = 1992;
/** The first release that can have it: [major, minor]. */
export const RELEASE_WITH_4067: readonly [number, number] = [4, 4];
/** What the player is told to get (mod.toml's lines; wording approved 2026-12-26). */
export const LONGSHOT_NEEDED = "nightly-1992 or newer, or release 4.4.0 or newer";

/** The first Longshots with a change: a nightly's number, and the first release cut from main after it ([major, minor];
 *  null while there is none). */
export interface LongshotSince { readonly nightly: number; readonly release: readonly [number, number] | null }
/**
 * The first Longshot that takes 4,096 declarations from a mod instead of 1,024 (Longshot #3801, commit 153d77e5e, merged
 * 2026-12-24 UTC). THE ONE LINE TO SET, once a nightly with it is out and a seed was played on it:
 * `{ nightly: <its number>, release: null }`, and the release's [major, minor] when one was cut from it or later.
 * (Counted as nightlies 1542, 1587, 1857 and 1859 were, its commit is main's 1905th: no nightly before 1905 has it.)
 * null: none known, every Longshot is taken for one of 1,024 (plan.ts declarationLimit).
 */
export const LONGSHOT_WITH_3801: LongshotSince | null = null;

/** What a Longshot's name says: a nightly's number, or a release's three; null for a name that does not say (a build of
 *  a checkout "v4.3.0-2-g7ca4de6bd", "unknown", the fake game's "0.0.0": numbers below 3 are not Longshot's releases). */
function named(name: string): { nightly: number } | { release: readonly [number, number, number] } | null {
  const n = String(name ?? "").split(" (")[0]!.trim();
  const nightly = /^nightly-(\d{1,9})-[0-9a-fA-F]{7,}(?:-dirty)?$/.exec(n);
  if (nightly) return { nightly: Number(nightly[1]) };
  const release = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})$/.exec(n);
  if (!release || Number(release[1]) < 3) return null;
  return { release: [Number(release[1]), Number(release[2]), Number(release[3])] };
}
const before = ([major, minor]: readonly [number, number, number], since: readonly [number, number]): boolean =>
  major < since[0] || (major === since[0] && minor < since[1]);

/** Whether a Longshot of this name is known to have a change that came with `since` (null: no Longshot is). A name that
 *  does not say is not known to. */
export function longshotHas(name: string, since: LongshotSince | null): boolean {
  const at = named(name);
  if (since === null || at === null) return false;
  return "nightly" in at ? at.nightly >= since.nightly : since.release !== null && !before(at.release, since.release);
}
/** Whether a Longshot of this name is known to be from before `since`: not the opposite of longshotHas, as a name that
 *  does not say is known to be neither. */
export const longshotWithout = (name: string, since: LongshotSince): boolean => named(name) !== null && !longshotHas(name, since);

/**
 * The Longshot's name when it is one known to be too old (a release from 3.0.0 to before 4.4.0, as "4.3.0"; a nightly
 * before 1992, as "nightly-1859"), else null: a Longshot that will do, and every name that does not say (a build of a
 * checkout "v4.3.0-2-g7ca4de6bd", "unknown", the fake game's "0.0.0": numbers below 3 are not Longshot's releases).
 */
export function longshotLacks(name: string): string | null {
  const at = named(name);
  if (at === null) return null;
  if ("nightly" in at) return at.nightly < OLDEST_NIGHTLY ? `nightly-${at.nightly}` : null;
  return before(at.release, RELEASE_WITH_4067) ? at.release.join(".") : null;
}
