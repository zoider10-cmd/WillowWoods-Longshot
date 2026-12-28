// What makes a new seed is chosen in the launcher only (owner 2026-12-23). While the mod runs, every row that is part of
// a seed is locked in the game's menus (settings.setLocked: shown grey, with the reason; the player's change refused;
// the mod's own writes taken); the lock ends with the mod, so the launcher, with the game closed, offers the rows as
// ever. The live rows (fixed.ts isLiveRow), the Display rows and the tracker's key stay the player's in play.
// test/launcheronly.test.ts goes through mod.toml: a new player row is locked here or on that test's live list.

import { isLiveRow, presetRowIds } from "./fixed.ts";
import { KEEPS_SEED } from "./seedchange.ts";

/** Under a locked row's help. Wording approved by the owner 2026-12-23. */
export const LAUNCHER_ONLY = "Change this in the launcher, with the game closed. It makes a new seed.";
/** Under the twelve that keep the seed (seedchange.ts KEEPS_SEED), but where a change of any row can make another seed
 *  (lockLauncherRows' `anyMakesNew`). Wording approved by the owner 2026-12-26. */
export const LAUNCHER_KEEPS = "Change this in the launcher, with the game closed. Your seed and its saves stay.";

/**
 * The rows locked: the Seed tab's own (the number, a pasted Seed ID, Preset, Restore defaults) and every row a seed's
 * settings are read from (presetRowIds: No Logic and all a Seed ID carries) but the live ones. With them seedPicked, a
 * test row the mod writes: set to the number of a seed whose settings had changed, it would make the next start pick
 * another seed (seedpick.ts repickAtStart).
 */
export function launcherRowIds(): string[] {
  return ["seed", "seedIdPaste", "preset", "resetSeedOptions", "seedPicked", ...presetRowIds().filter((id) => !isLiveRow(id))];
}

/** Each of those rows locked; the ones that could not be, each with why (the others are locked all the same). `anyMakesNew`:
 *  Starting age is Random (a change can draw the other age), or the stored seed can't be made again as it is. */
export function lockLauncherRows(lock: (id: string, why: string) => void, anyMakesNew = false): string[] {
  const failed: string[] = [];
  for (const id of launcherRowIds()) {
    try { lock(id, !anyMakesNew && Object.hasOwn(KEEPS_SEED, id) ? LAUNCHER_KEEPS : LAUNCHER_ONLY); } catch (error) { failed.push(`${id}: ${String(error)}`); }
  }
  return failed;
}
