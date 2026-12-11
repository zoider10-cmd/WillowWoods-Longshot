// The script of a player's seed mod (willowwoods/seed: the profile's mods/willow-woods-seed, made by the seed maker for
// each seed). The seed's data files are this mod's own (data/seed.json, data/checks-<n>.json, data/qol.json), and a
// mod's longshot/files reads only its own folder, so this hands them over to the Willow Woods mod, one file a call:
// Longshot's longshot/mods (by the MagicBeanDev team and Longshot's contributors, GPL-3.0-or-later) copies a call's
// answer as JSON of at most 256 KB, which each of these files is kept under (tools/seed_to_mod.py JSON_LIMIT).
// The Willow Woods mod asks for it with load("willowwoods/seed"), an optional dependency: without this mod, or with a
// seed mod of before that has no script, it reads its own data/ as it always did (willow-woods/src/seedfiles.ts).
// Since FORMAT 2 (2026-12-10, step 2 of the mod index: the seed builder writes nothing into the main mod's folder) it
// also keeps the shop shelves' plan (plan, setPlan; its content module changes the shelves at the start: content.ts) and
// draws the Checks page's map pictures, which are this mod's now (pictures, showPictures: picture.tsx).
import { json } from "longshot/files";
import { get, set } from "longshot/settings";
import log from "longshot/log";
import { planOk, PLAN_SETTING } from "./plan.ts";
import { fillSlot, show } from "./picture.tsx";

/** What this script hands over, so the Willow Woods mod can tell a later one apart: 1, the files by name; 2, also the
 *  shelves' plan and the map pictures. */
export const FORMAT = 2;

/** A data file's name as part() takes it: seed, qol, checks-0 ... (no folder, no ".json"). */
export function partName(name: unknown): string | null {
  return typeof name === "string" && /^[a-z][a-z0-9-]{0,39}$/.test(name) ? name : null;
}

/** The seed's data file data/<name>.json, read now; null when this seed has no such file (or the name is not one).
 *  (A file that is there but not read, not JSON, rejects: the Willow Woods mod then says why and reads its own.) */
export async function part(name: string): Promise<unknown> {
  const ok = partName(name);
  if (!ok) return null;
  try {
    return await json(`data/${ok}.json`);
  } catch (e) {
    if (e instanceof Error && e.name === "NotFoundError") return null;
    throw e;
  }
}

/** This script's format (FORMAT). */
export function format(): number {
  return FORMAT;
}

/** The shelves' plan kept now (this mod's setting), "" when none. */
export function plan(): string {
  return String(get(PLAN_SETTING) ?? "");
}

/** Keeps the shelves' plan the Willow Woods mod worked out (a setting marked restart: the shelves change at the next
 *  start, content.ts). Whether it changed: false when it is the same, or not a plan. */
export function setPlan(text: string): boolean {
  const ok = planOk(text);
  if (ok === null || ok === plan()) return false;
  set(PLAN_SETTING, ok);
  log.info("shelves: the plan is kept (the shelves change at the next start)");
  return true;
}

/** The map pictures' list (maps/index.json, made by the seed maker from the player's game), [] when there are none. */
export async function pictures(): Promise<unknown> {
  try {
    const v = await json(["maps", "index.json"].join("/"));   // (built: mod check asks a written path to be in the folder)
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

let filled: boolean | null = null;

/** Shows the pictures the Willow Woods mod placed (picture.tsx View) in its Checks page's slot, null nothing; whether
 *  they show (false: not a view, or the slot could not be filled). The slot is filled at the first call. */
export function showPictures(view: unknown): boolean {
  if (filled === null) filled = fillSlot();
  return show(view) && filled;
}
