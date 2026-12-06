// Willow Woods's content module: run once as the game starts (no game, no save), it changes each shop shelf of a
// family to the tier the plan names (shelfplan.ts; written by the running mod, shelves.ts, from Link's levels when he
// last played). The seed's id comes from data/seed.json: a plan of another seed changes nothing.
import { change } from "longshot/content";
import { get } from "longshot/settings";
import log from "longshot/log";
import seed from "../data/seed.json" with { type: "json" };
import { parsePlan, PLAN_SETTING } from "./shelfplan.ts";

const changes = parsePlan(String(get(PLAN_SETTING) ?? ""), String((seed as { seed: string }).seed));
for (const c of changes) change({ file: c.file, placement: c.id, actor: c.actor });
log.info(`shelves: ${changes.length} shelves changed to their tier at this start`);
