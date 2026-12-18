// The drops drive on at this start or not (setting `dropsDrive`, src/main.ts dropsDrive): with the seed in force its
// plan's lines come at once ("drops plan: ", then src/dropsdrive.ts's "drops drive: "); none within a short wait after
// the seed's check is a start with the drive off, which the game test skips rather than waiting out its 24000 frames.

import type { FakeGame } from "longshot/testing";

/** Frames waited for the drive's first line after the seed's check (10 s; its lines come within a few frames). */
export const DRIVE_WAIT = 600;

/** true for a line of the drops drive (its plan's or its own) */
export function isDropsDriveLine(text: string): boolean {
  return /^drops (drive|plan): /.test(text);
}

/** true once a drive line is in the log, false when none came within `frames` (the wait's timeout is not thrown) */
export async function dropsDriveSeen(game: FakeGame, frames: number = DRIVE_WAIT): Promise<boolean> {
  try {
    await game.waitFor(() => game.logs.some((l) => isDropsDriveLine(l.text)), frames);
    return true;
  } catch {
    return false;
  }
}
