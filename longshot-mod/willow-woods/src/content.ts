// Willow Woods's content module: run once as the game starts (no game, no save), it changes each shop shelf of a
// family to the tier the plan names (shelfplan.ts; written by the running mod, shelves.ts, from Link's levels when he
// last played). The seed's id comes from this mod's own data/seed.json: a plan of another seed changes nothing.
// (Kept for a seed mod of before 2026-12-10, whose seed is this mod's own data/. Since then the seed mod keeps the plan
// and changes the shelves in its own content module (willow-woods-seed-script/src/content.ts), and this mod's data/ holds
// no seed: this changes nothing. Read at the call, not imported, so the mod still starts when the file is not there:
// then no shelf is changed, the safe way, as a plan can't be told to be this seed's.)
import { change } from "longshot/content";
import { get } from "longshot/settings";
import log from "longshot/log";
import { exists, textSync } from "longshot/files";
import { parsePlan, PLAN_SETTING } from "./shelfplan.ts";

/** The seed's id in this mod's own data/seed.json, or null without one (or one not read). */
export function ownSeedId(): string | null {
  const path = "data/seed.json";
  if (!exists(path)) return null;
  try {
    const id = (JSON.parse(textSync(path)) as { seed?: unknown }).seed;
    return id === undefined || id === null ? null : String(id);
  } catch (e) {
    log.warn(`shelves: data/seed.json not read (${e}): no shelf changed at this start`);
    return null;
  }
}

const seedId = ownSeedId();
if (seedId === null) log.info("shelves: this mod has no data/seed.json: no shelf changed at this start");
const changes = seedId === null ? [] : parsePlan(String(get(PLAN_SETTING) ?? ""), seedId);
for (const c of changes) change({ file: c.file, placement: c.id, actor: c.actor });
log.info(`shelves: ${changes.length} shelves changed to their tier at this start`);
