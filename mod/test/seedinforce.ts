// A seed in force in the fake game: a small plan kept as main.ts keeps it, made from these game files with the settings as
// they are, so that play goes on. With none the mod holds play from its start (no seed can be made of a fake game), and
// whatever does not act while play is held cannot be tested there.
import type { FakeGame } from "longshot/testing";
import { PAGE_KEY } from "../src/checkspage.tsx";
import { NEW_PLACEMENT, cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PlanBuilder, toParts } from "../src/plan.ts";
import * as hold from "../src/playhold.ts";
import { seedIdentity } from "../src/saveseed.ts";

/** Frames after `game.start()` before a test counts log lines: a start with a seed says so much that the fake game drops
 *  lines for a while, as Longshot does. */
export const SAID = 150;
/** The play a hold waits for after a load, the title or the game's menu, in milliseconds (playhold.ts). */
export const SETTLE_MS: number = (hold as { SETTLE_MS?: number }).SETTLE_MS ?? 2500;
/** Frames after a load, the title or the game's menu by which a hold that is wanted is taken: it waits for the picture. */
export const HELD_BY = Math.ceil(SETTLE_MS / 16) + 30;
const stamp = (): string => settingsStamp(cutSettings(NEW_PLACEMENT, true));
/** The identity the seed's saves and records name (saveseed.ts). */
export const identityOf = (seed: number): string => seedIdentity(seed, stamp());

/** Before `game.start()`: the seed `seed` kept with the profile and wanted; `more` adds to its plan, `files` is its page. */
export function keepSeed(game: FakeGame, seed: number, more: (plan: PlanBuilder) => void = () => {},
    files: Record<string, string | null> = { "checks.txt": "Test Town|A gift|TestTown|C|0 0 0|-|00000000000000a1|Item_Bottle\n" }): void {
  const plan = new PlanBuilder(seed, stamp(), "a test's seed in force");
  plan.fp = FP;
  plan.pl = NEW_PLACEMENT;
  plan.nl = true;
  more(plan);
  game.setSetting("seed", seed);
  game.setSetting("noLogic", true);
  game.setSetting("trust", true);   // (fake games do not apply asset patches)
  toParts(plan.build()).forEach((part, k) => game.setSetting("plan" + k, part));
  game.seedStorage("profile", { [PAGE_KEY]: { seed, st: stamp(), fp: FP, files } });
}
