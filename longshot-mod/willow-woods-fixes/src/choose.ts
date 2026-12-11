// Which of the game fixes a seed wants: the seed mod's data/fixes.json, written by the seed maker
// (tools/longshot_seed.py fixes_of) from the seed's settings, handed over by the seed mod's part("fixes").

/** The fixes of one seed: each on or off; the pots' and the story steps' with their data. */
export interface Fixes {
  crawl: boolean;
  scarecrow: boolean;
  tunics: boolean;
  /** The pots of the shuffle, {folder: [pot ids]}; null: none (no pots shuffled). */
  pots: Record<string, string[]> | null;
  /** The story steps' settings ({bridge, medallions, gate}); null: neither is on. */
  steps: { bridge?: number; medallions?: number; gate?: boolean } | null;
}

export const NONE: Fixes = { crawl: false, scarecrow: false, tunics: false, pots: null, steps: null };

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A seed's data/fixes.json read as Fixes: anything it lacks, or not of its kind, off (an old seed mod has no such
 *  file: every fix off, as a profile with none of the mods of before on). */
export function fixesOf(v: unknown): Fixes {
  if (!record(v)) return NONE;
  let pots: Fixes["pots"] = null;
  if (record(v.pots)) {
    const ok = Object.entries(v.pots).filter(([, ids]) => Array.isArray(ids) && ids.every((i) => typeof i === "string"));
    if (ok.length) pots = Object.fromEntries(ok) as Record<string, string[]>;
  }
  let steps: Fixes["steps"] = null;
  if (record(v.steps)) {
    const s = v.steps;
    const bridge = s.bridge === 1 || s.bridge === 2 ? s.bridge : 0;
    const gate = s.gate === true;
    if (bridge || gate) steps = { bridge, medallions: typeof s.medallions === "number" ? s.medallions : 6, gate };
  }
  return { crawl: v.crawl === true, scarecrow: v.scarecrow === true, tunics: v.tunics === true, pots, steps };
}

/** The fixes on, by name, for the log: "crawl, pots", or "none". */
export function said(f: Fixes): string {
  const on = [f.crawl && "crawl faster", f.scarecrow && "free Scarecrow's Song", f.pots && "pots come back",
    f.steps && "story steps", f.tunics && "young Link's tunics"].filter(Boolean);
  return on.length ? on.join(", ") : "none";
}

/** Frames in play with no seed mod running before this mod stops waiting for one (as the Willow Woods mod's
 *  seedfiles.ts: the seed mod may wait at the title for the player's Allow). */
export const WAIT_IN_PLAY = 1;

/** Whether to stop waiting for the seed mod; null: wait on. */
export function waitVerdict(isRunning: boolean, inPlay: number): "running" | "gave up" | null {
  if (isRunning) return "running";
  return inPlay >= WAIT_IN_PLAY ? "gave up" : null;
}
