// The cutscenes Willow Woods skips (host/hos_main.c oot_skip_cutscene_locked skipped every Dm_ event but a few). Longshot
// lets a mod skip at most 64 events at once (rules.skips), and the game has about 300, so data/seed.json lists them by
// the map they play in (tools/skip_table.py) and main.ts turns on the list of the map Link is in.

/** The most events a mod may skip at once (rules.skips's limit). */
export const LIMIT = 64;

/** The list for a map: the one whose key the map's name starts with (the longest such key); null when none does. */
export function skipsFor(map: string | null, table: Record<string, string[]>): { key: string; events: string[] } | null {
  if (!map) return null;
  let best: string | null = null;
  for (const key of Object.keys(table))
    if (map.startsWith(key) && (best === null || key.length > best.length)) best = key;
  return best === null ? null : { key: best, events: table[best].slice(0, LIMIT) };
}
