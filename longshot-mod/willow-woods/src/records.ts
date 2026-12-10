// The mod's records of a playthrough kept through a pause-menu save (bug 282; Longshot issue #3718).
// Each record is the mod's own, kept with the save slot (storage.save): a key counted, the pedestal's item given, a pot
// taken, a gift ticked. Longshot writes them when it hears the game save, and it hears no save made from the pause menu:
// right after one it tells the mod that the slot's data is current again (save.loaded, the game paused) and hands it
// empty. Every module then read its record as new, and gave again: a small key counted again (1 -> 2 Forest Temple keys),
// the pedestal's Heart Container given at the next trip (12 -> 16 -> 20 most life), seen 2026-12-09 (scn_save-keys,
// scn_save-pedestal). A Load from the pause menu goes through the title (save.loaded's mode "title"), a Save does not
// (scn_save-modes).
// So the records are copied twice a second, and at a save.loaded with the game paused (a menu Save) each record the
// store no longer has is put back, before the other modules read theirs: this starts first. A load through the title,
// or a new game, forgets the copies. What it cannot mend: Longshot still writes none of them into the menu save's slot,
// so a game started again later and that save loaded has them as of the slot's last autosave, or none.
import { state, update } from "longshot/game";
import { save } from "longshot/storage";
import log from "longshot/log";

/** Every storage.save key the mod keeps (doors.ts, gifts.ts, hints.ts, holders.ts, junk.ts, keys.ts, main.ts,
 *  pedestal.ts, pieces.ts, pots.ts, staleguard.ts). */
export const RECORD_KEYS: readonly string[] = ["doors", "gifts", "hints", "skull-bombs", "junk", "keysGiven", "startGiven",
  "pedestal", "pots", "heldItems", "heartDebt"];
const EVERY = 30;   // (frames between two copies)

/** The records to put back at a save.loaded seen in `mode`: only after a menu Save (paused), each copied record the
 *  store reads as missing (null or undefined). */
export function toRestore(mode: string | null, copies: ReadonlyMap<string, unknown>, now: (key: string) => unknown): string[] {
  if (mode !== "paused") return [];
  return [...copies.keys()].filter((k) => { const v = now(k); return v === null || v === undefined; });
}

const copies = new Map<string, unknown>();
let frame = 0;
let lastMode: string | null = null;

// (a record is never cleared to null by the modules that keep one: each writes an array, an object or true. So a
//  missing value is the store's empty handover, never a record taken away, and a copy is only ever replaced by a newer
//  value: the review of cd3a5eb1, F2)
function copy(): void {
  for (const k of RECORD_KEYS) {
    let v: unknown;
    try { v = save.get(k); } catch { continue; }
    if (v !== null && v !== undefined) copies.set(k, v);
  }
}

/** Starts the copies; called before the seed's other parts start, so its save.loaded comes before theirs. */
export function startRecords(): void {
  save.loaded.on(() => {
    let mode: string | null = null;
    try { mode = state().mode; } catch { mode = null; }
    if (mode !== "paused") { copies.clear(); return; }   // (a load through the title, or a new game: another playthrough)
    const back = toRestore(mode, copies, (k) => { try { return save.get(k); } catch { return null; } });
    for (const k of back) {
      try { save.set(k, copies.get(k) as never); } catch (e) { log.warn(`records: ${k} not put back: ${e}`); }
    }
    if (back.length) log.info(`records: a pause-menu save handed the records over empty (Longshot #3718): ${back.length} put back (${back.join(", ")})`);
  });
  update.on(() => {
    let st;
    try { st = state(); } catch { return; }
    // (in play and in the pause menu, and at once as the menu opens: a record written in the half second before a
    //  menu save was otherwise put back as it was before it, and a key counted again: the review of cd3a5eb1, F1)
    const opened = st.mode === "paused" && lastMode === "play";
    lastMode = st.mode;
    if (++frame % EVERY && !opened) return;
    if ((st.mode === "play" || st.mode === "paused") && !st.loading) copy();
  });
  log.info("records: the playthrough's records are kept through a pause-menu save");
}
