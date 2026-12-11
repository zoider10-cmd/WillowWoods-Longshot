// The seed mod's content module: run once as the game starts (no game, no save), it changes each shop shelf of a family
// to the tier the plan names (plan.ts; the Willow Woods mod's running script works the plan out from Link's levels and
// hands it over with setPlan, main.ts). The seed's id is this mod's own data/seed.json: a plan of another seed changes
// nothing. (Until 2026-12-10 the Willow Woods mod's own content module did this, from its own data/seed.json.)
import { change } from "longshot/content";
import { get } from "longshot/settings";
import log from "longshot/log";
import { exists, textSync } from "longshot/files";
import { parsePlan, PLAN_SETTING } from "./plan.ts";

/** The seed's id in this mod's data/seed.json, or null without one (or one not read). */
export function seedId(): string | null {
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

const id = seedId();
if (id === null) log.info("shelves: this seed mod has no data/seed.json: no shelf changed at this start");
const changes = id === null ? [] : parsePlan(String(get(PLAN_SETTING) ?? ""), id);
for (const c of changes) change({ file: c.file, placement: c.id, actor: c.actor });
log.info(`shelves: ${changes.length} shelves changed to their tier at this start`);
