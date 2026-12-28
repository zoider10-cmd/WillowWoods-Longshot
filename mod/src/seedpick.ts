// The Seed number row's Random (owner 2026-12-20, launcher-pr-f.md section 2): 0 in the row means "pick one for me".
// main.ts picks a number only when it is about to make a seed and the row says Random, writes it back into the row
// before making (so the launcher, the Mods tab, the tracker and the Seed ID show it), and remembers it in the hidden row
// seedPicked. A number the mod picked is picked again when the player's settings change (but for the ones that move nothing,
// seedchange.ts KEEPS_SEED); a typed one never is.

import { SEED_MAX } from "./fixed.ts";

/** The Seed number row's value that means Random (mod.toml's default, shown as "Random" by its defaultText). */
export const RANDOM = 0;

/** The notice after a pick (wording approved 2026-12-20). */
export const pickedNotice = (n: number): string =>
  `Seed number ${n} picked. Share it with the Seed ID in the tracker's Seed tab.`;

/**
 * A new seed number from 1 to SEED_MAX, never 0 (Random) and never one `avoid` refuses (the number of the seed stored
 * now: a pick equal to it would play that seed again). `random` is Math.random in the game; a draw outside [0, 1) is
 * not used. After 16 draws not used, the clock's milliseconds give the number.
 */
export function pickSeedNumber(random: () => number, avoid: (n: number) => boolean = () => false, now: () => number = Date.now): number {
  const ok = (n: number) => Number.isSafeInteger(n) && n >= 1 && n <= SEED_MAX && !avoid(n);
  for (let k = 0; k < 16; k++) {
    const r = random();
    if (!(r >= 0 && r < 1)) continue;
    const n = 1 + Math.floor(r * SEED_MAX);
    if (ok(n)) return n;
  }
  const t = Math.abs(Math.floor(now())) || 0;
  for (let k = 0; k < SEED_MAX; k++) {
    const n = 1 + ((t + k) % SEED_MAX);
    if (ok(n)) return n;
  }
  throw new Error("no seed number could be picked");
}

/** The tests-only row seedPickTest: draws (0 to 1, comma between) used in turn, then Math.random's. Empty: Math.random. */
export function drawsFrom(text: string, fallback: () => number = Math.random): () => number {
  const list = String(text ?? "").split(",").map((x) => x.trim()).filter(Boolean).map(Number);
  let i = 0;
  return () => (i < list.length ? list[i++] : fallback());
}

/** The player's choice a seed was made from: the Seed ID without its number (No Logic, then the options code). */
export const choiceOf = (noLogic: boolean | number, options: string): string => (noLogic ? "1" : "0") + options;

/**
 * At a start: whether the seed number in the row was picked by the mod for the seed in force, and the player's settings
 * changed since it was made. Then the row goes back to Random, and the next seed gets a new number. Never for a typed
 * number (the row differs from the pick), a number with no seed in force, or settings the seed maker refuses (the seed
 * in force is kept and played, as today). `madeChoice` undefined: a plan without its choice, compared by its stamp.
 * Since 2026-12-23 a typed number's seed is replaced too, by another path, and neither when the change may not be the
 * player's: seedchange.ts atStart, which asks this for a picked number.
 */
export function repickAtStart(o: {
  wanted: number; picked: number; appliedSeed: number | null; madeChoice: string | undefined; madeStamp: string;
  choice: string | null; stamp: string; settingsError: boolean;
}): boolean {
  if (o.settingsError || o.choice === null || o.wanted === RANDOM || o.appliedSeed === null) return false;
  if (o.wanted !== o.appliedSeed || o.picked !== o.wanted) return false;
  return o.madeChoice !== undefined ? o.madeChoice !== o.choice : o.madeStamp !== o.stamp;
}
