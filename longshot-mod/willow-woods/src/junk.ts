// Junk marks: a check the player marks as not worth going for (Willow Woods's Tracker tab, 2026-11-18: Y on a check's
// row, kept in rando\junk.txt). A junk check is left out of the checks in logic and of the Show row's shorter lists; again,
// and it counts again. Here the marks are kept with the save slot (storage.save, committed when the game saves), so each
// playthrough has its own; a new game starts with none.

import { save } from "longshot/storage";
import log from "longshot/log";

const KEY = "junk";
const marks = new Set<string>();
let changed = 0;   // (bumped at each change: the page draws again)

/** The Show row's lists. */
export const FILTERS = ["Every check", "Not done", "In logic only"] as const;

/** Whether a check of this mark ("1" done, "L" in logic, "A" after temples, "J" junk, "0" else) is in the list. */
export function shown(mark: string, filter: number): boolean {
  if (filter === 1) return mark !== "1" && mark !== "J";
  if (filter === 2) return mark === "L";
  return true;
}

export function isJunk(id: string): boolean { return marks.has(id); }
export function junkVersion(): number { return changed; }

/** The marks of the slot now (at the start and each time a slot's data becomes current). */
export function loadJunk(): void {
  marks.clear();
  try {
    const v = save.get(KEY);
    if (Array.isArray(v)) for (const id of v) if (typeof id === "string") marks.add(id);
  } catch (e) { log.warn(`junk: the slot's marks could not be read: ${e}`); }
  changed++;
}

/** Marks a check junk, or not again; kept with the slot at its next save. */
export function toggleJunk(id: string): boolean {
  if (marks.has(id)) marks.delete(id); else marks.add(id);
  changed++;
  try { save.set(KEY, [...marks]); } catch (e) { log.warn(`junk: not kept: ${e}`); }
  return marks.has(id);
}

export function startJunk(): void {
  loadJunk();
  save.loaded.on(() => loadJunk());
}
