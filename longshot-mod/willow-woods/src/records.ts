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
// or a new game, forgets the copies.
// (2026-12-10, scn_save-restart: Longshot still writes none of them into the menu save's slot, so a game started again
// and that save loaded had none: the pot's check unticked, the pedestal's record gone, so either could give again. The
// owner: "Yes build it". So at each menu save the copies are also kept in storage.global, which Longshot writes to the
// disk by itself, under the slot's number with the save's mark (the seed's number, and what the game saved of Link:
// rupees, most life and magic). At a load through the title of that slot, if the mark is the same, each record the
// slot's data lacks is put back: the same save, so the same records. Another save in that slot since (another mark)
// puts back nothing. (The seed is in the mark since the review of 6a987f71, F2: two playthroughs of different seeds
// with the same rupees and hearts shared it. A new game of the same seed saved into that slot replaces its copy: a
// menu save goes to a slot of its own, the autosaves only ever to their six.)
// A menu save is seen by the game's save caption changing (its date, written with every save) with the pause menu
// open (an autosave, in play, has Longshot's own data). The copy is taken right then, as the save is seen: the mark
// and the records as the save has them, the game still paused in its menu, so nothing has changed since (the review
// of 6a987f71, F1: a copy read when it was filed could hold a pot taken after the save, put back at the load with its
// item not held). It is filed under the slot once save.slot() changes to it, seconds later (more than 2 s in the test
// copy), or after 20 s when the save went to the same slot. A copy filed at once went under the old slot (seen
// 2026-12-10), where an older save with the same mark could take it. The caption can't be the mark: after a restart
// the game holds another save's caption (seen in scn_save-restart's notes, 2026-12-10).)
import { flags, state, update } from "longshot/game";
import { global, save } from "longshot/storage";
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

/** Whether a save.loaded in `mode` hands back the game this session's copies are of (a menu Save on a Longshot that
 *  fires one): paused, unless both marks are read and differ (another save loaded from the menu). A mark unread at
 *  either end keeps the hand-over bug 282 was built for: the copies put back, the waiting copy kept (the review of
 *  7dbb904d, F1). Anything not paused is a load through the title. */
export function sameGameHandedOver(mode: string | null, copiesMark: string | null, markNow: string | null): boolean {
  if (mode !== "paused") return false;
  return !copiesMark || !markNow || markNow === copiesMark;
}

/** What a menu save leaves in storage.global for its slot: the save's mark and the records as of the save. */
export interface MenuSaveCopy { mark: string; records: Record<string, unknown> }
export const menuSaveKey = (slot: number): string => `menuSave:${slot}`;

/** The records to put back from a menu save's copy at a load through the title: only when the loaded save's mark is
 *  the copy's (the same save), each record the slot's data lacks. A copy from before the seed was in the mark (its
 *  field was `caption`) matches nothing. */
export function fromMenuSave(kept: unknown, mark: string | null, now: (key: string) => unknown): string[] {
  if (!mark || !kept || typeof kept !== "object") return [];
  const k = kept as Partial<MenuSaveCopy>;
  if (k.mark !== mark || !k.records || typeof k.records !== "object") return [];
  return Object.keys(k.records).filter((key) => RECORD_KEYS.includes(key) && k.records![key] !== null && k.records![key] !== undefined)
    .filter((key) => { const v = now(key); return v === null || v === undefined || (isEmpty(v) && !isEmpty(k.records![key])); });
}
// (a module may start its record empty at the load: pots.ts's [] read as kept, and the pot's record was not put back,
//  scn_save-restart 2026-12-10)
const isEmpty = (v: unknown): boolean => (Array.isArray(v) ? v.length === 0 : !!v && typeof v === "object" && Object.keys(v).length === 0);

// (no age: at the load Sequence_IsChildhood still reads the title's 1, the save's 0 set later; seen 2026-12-10)
const MARK = ["PlayerStatus.CurrentRupee", "PlayerStatus.MaxLife", "PlayerStatus.MPMax"];
const CAPTION = ["CaptionData.SerialNumber", "CaptionData.Date.Year", "CaptionData.Date.Month", "CaptionData.Date.Day",
  "CaptionData.Date.Hour", "CaptionData.Date.Minute", "CaptionData.Date.Second"];
/** The game's values of `names` as one text (null: one unread) */
function read(names: readonly string[]): string | null {
  const parts: number[] = [];
  for (const n of names) {
    let v: number | null = null;
    try { v = flags.has(n) ? Number(flags.get(n)) : null; } catch { v = null; }
    if (v === null || Number.isNaN(v)) return null;
    parts.push(v);
  }
  return parts.join(".");
}
/** The just-written save's caption (it changes with every save) */
const caption = (): string | null => read(CAPTION);
/** A save's mark from the seed's number and what the game saved of Link (null: either unknown) */
export const markOf = (seed: string | null, link: string | null): string | null => (seed && link ? `${seed}/${link}` : null);
let seedId: string | null = null;
/** The save's mark, the same at the save and at its load */
const mark = (): string | null => markOf(seedId, read(MARK));

const copies = new Map<string, unknown>();
let copiesMark: string | null = null;   // (the mark at the last copy)
let lastCaption: string | null | undefined;   // (undefined: not read since the last load)
let keepAt = -1;   // (the second (clock) a seen menu save's copy is filed at; -1: none waiting)
let waiting: MenuSaveCopy | null = null;   // (the seen menu save's copy, taken as it was seen, waiting to be filed)
let clock = 0;
let lastSlot: number | null | undefined;   // (the last slot save.slot() gave; undefined: not read since the last load)
let loadWaits: number | null = null;   // (a slot loaded through the title before the seed was known)

// (2026-12-10, the test copy on Longshot 4.1: a menu save fires no save.loaded any more, so the save is seen by its
//  caption: the game writes a new one with every save, a menu save's or an autosave's. Then the records as of now are
//  kept for that slot; an autosave's slot gets Longshot's own data too, and fromMenuSave fills only what is missing.)
function keepForRestart(kept: MenuSaveCopy): void {
  let slot: number | null = null;
  try { slot = save.slot(); } catch { slot = null; }
  if (slot === null) return;
  try {
    global.set(menuSaveKey(slot), kept as never);
    log.info(`records: a save to slot ${slot}: ${Object.keys(kept.records).length} records kept for a restart (mark ${kept.mark})`);
  } catch (e) { log.warn(`records: the save's copy not kept: ${e}`); }
}

/** A load through the title (or a new game): this session's copies forgotten, and the slot's menu-save copy used */
function loadedThroughTitle(slot: number | null): void {
  copies.clear(); copiesMark = null;
  lastCaption = undefined; keepAt = -1; waiting = null; lastSlot = undefined; loadWaits = null;
  if (slot === null) return;
  if (!seedId) { loadWaits = slot; return; }   // (put back once the seed is read: before the parts that read them start)
  let kept: unknown = null;
  try { kept = global.get(menuSaveKey(slot)); } catch { kept = null; }
  if (!kept) return;
  const m = mark();
  const back = fromMenuSave(kept, m, readRec);
  const recs = (kept as MenuSaveCopy).records ?? {};
  for (const k of back) {
    try { save.set(k, recs[k] as never); } catch (e) { log.warn(`records: ${k} not put back from the menu save's copy: ${e}`); }
  }
  const was = (kept as Partial<MenuSaveCopy>).mark;
  log.info(back.length
    ? `records: slot ${slot} was a menu save (Longshot #3718): ${back.length} records put back from its copy (${back.join(", ")})`
    : `records: slot ${slot}'s menu-save copy not used (its mark ${was}, the save's ${m}${m === was ? ", nothing missing" : ""})`);
}
const readRec = (k: string): unknown => { try { return save.get(k); } catch { return null; } };

/** The seed's number, once read: a part of every save's mark (main.ts, before the seed's other parts start) */
export function setRecordsSeed(seed: number | string): void {
  seedId = String(seed);
  if (loadWaits !== null) { const slot = loadWaits; loadWaits = null; loadedThroughTitle(slot); }
}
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
  copiesMark = mark();
}

/** Starts the copies; called before the seed's other parts start, so its save.loaded comes before theirs. */
export function startRecords(): void {
  save.loaded.on(() => {
    let mode: string | null = null;
    try { mode = state().mode; } catch { mode = null; }
    let slot: number | null = null;
    try { slot = save.slot(); } catch { slot = null; }
    // (paused: a menu Save on a Longshot that fires save.loaded for one, the same game handed over empty. Not when both
    //  marks are read and differ: a menu Load seen paused (it goes through the title on 4.1, seen 2026-12-10 in
    //  scn_save-keys: "slot 5 was a menu save") would be another save, given this session's records of checks done
    //  after it, the review of 6a987f71, F3. Such a load is one through the title. This paused path is not seen in the
    //  game on Longshot 4.1, which fires no save.loaded at a menu save)
    const now = mark();
    if (!sameGameHandedOver(mode, copiesMark, now)) { loadedThroughTitle(slot); return; }
    // (an unread mark taken as the same game, said, so a wrong save's hand-over can be told from a right one in the
    //  log if a Longshot fires this again: the review of 1a6aac1c)
    if (!copiesMark || !now) log.info(`records: a paused save.loaded with the mark unread (copies ${copiesMark}, now ${now}): taken as the same game`);
    const back = toRestore(mode, copies, readRec);
    for (const k of back) {
      try { save.set(k, copies.get(k) as never); } catch (e) { log.warn(`records: ${k} not put back: ${e}`); }
    }
    if (back.length) log.info(`records: a pause-menu save handed the records over empty (Longshot #3718): ${back.length} put back (${back.join(", ")})`);
  });
  update.on((f: { dt: number }) => {
    clock += f.dt;
    let st;
    try { st = state(); } catch { return; }
    // (in play and in the pause menu, and at once as the menu opens: a record written in the half second before a
    //  menu save was otherwise put back as it was before it, and a key counted again: the review of cd3a5eb1, F1)
    const opened = st.mode === "paused" && lastMode === "play";
    lastMode = st.mode;
    if (++frame % EVERY && !opened) return;
    if ((st.mode === "play" || st.mode === "paused") && !st.loading) {
      copy();
      const cap = caption();
      if (lastCaption === undefined) lastCaption = cap;
      else if (cap && cap !== lastCaption) {
        lastCaption = cap;
        if (st.mode === "paused") {   // (a menu save: its copy taken now, filed once its slot is known)
          const m = mark();
          if (m) { waiting = { mark: m, records: Object.fromEntries(copies) }; keepAt = clock + 20; }
          else log.warn("records: a menu save seen: no copy kept (its mark unread, or the seed not yet read)");
        }
      }
      let slot: number | null = null;
      try { slot = save.slot(); } catch { slot = null; }
      if (lastSlot === undefined) lastSlot = slot;
      else if (slot !== null && slot !== lastSlot) { lastSlot = slot; if (keepAt >= 0) keepAt = clock; }
    }
    if (keepAt >= 0 && clock >= keepAt && (st.mode === "play" || st.mode === "paused") && !st.loading) {
      keepAt = -1;
      if (waiting) keepForRestart(waiting);
      waiting = null;
    }
  });
  log.info("records: the playthrough's records are kept through a pause-menu save");
}
