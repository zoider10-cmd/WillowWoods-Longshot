// Longshot says title once Link has not updated for 90 s with no pause of the game's (game-core state.rs mode_of): in a
// long scene (Gohma's warp: 28 s of it, w2d14; bug 711), or after a standstill (its "Pause in background", a PC asleep; bug
// 688). It empties the mods' save data as that title comes and as it goes (api storage.rs frame), each told by save.loaded
// with no slot. The real title can come the same way: any event or video there reads as a scene. So as that title comes the
// save's records are copied, in memory only (what is on the title may be saved into a new game's slot), and they go back
// only when Link is there again, in whatever map, and every sign has said for CONFIRM seconds that it is the same game (a
// new game's first frames may still show the count and the chests of the one before):
//   - no save was loaded: save.loaded tells its slot (save.slot() has one too when the game only saved meanwhile);
//   - the seconds played, read as play ended, have not fallen, and were more than have gone by since. That
//     is no sure sign for a young save: a new game's run in its opening too, 157 s by Link's first frame with all of it
//     watched and 4 with it skipped (seen 2026-12-24), so they need not have fallen, and then the chests tell;
//   - the seed's chests that were open are, one at least: a new game's are shut;
//   - the game's title flag did not turn on. (After a Continue it stays up in play, seen 2026-12-25, and says nothing: the
//     records are then held at a real title too, and go at the load's first count of 0, at its save.loaded, or by the count
//     and the chests of a new game.)
// Those seconds are counted in play and in a scene alike: a boss's is minutes long, and the game saves by itself a second or
// so after Link can move from it. Meanwhile nothing is given, marked or taken, what happens is told after them (seedplay.ts
// saveRecords, onceKnown), and then the modules read the save again.
// A load that stands still (bug 927) reads as the title in the same way: through a map's door the records are held as out of
// play; if another save is read in it, its own come. A title after a save was read and before Link moved is loadagain.ts's.
// Not cured here: Longshot forgot the slot (none until the game loads or saves), so rewards given since the last save come
// once more, and the next save drops what it kept of the slot's once-only grants (its items.rs, GrantChange::Loaded and
// New): one asked again by its key is given again. If the game saved during the title, Longshot deletes the records' file
// of that slot as the title goes: they are in none until the next save. So too a save the game makes in those seconds of
// CONFIRM: Longshot copies the records before a mod is told of it. Loaded again this session, that one is still known for
// this seed's own (saveseed.ts savedAway).

import { flags, frame, state } from "longshot/game";
import { save } from "longshot/storage";
import time from "longshot/time";
import log from "longshot/log";
import { LoadAgain } from "./loadagain.ts";
import { heldSave, ownerOf, putSave, readHeld, recordsAway, sameIdentity, savedAway, seedInForce } from "./saveseed.ts";
import { saveRecords } from "./seedplay.ts";

const GAP = 2, LONG = 60;   // (seconds: with no frame, the game stood still; a mode the log names)
/** Seconds of play or of a scene in which the signs must go on agreeing; the most one frame counts for. */
const CONFIRM = 2, FRAME_MOST = 0.25;

const TITLE = "UI_Debug_IsOpenedTitle";   // (the game's flag that its title's graph runs)

function flag(name: string): number | null {
  try { return flags.get(name); } catch { return null; }
}
type Rows = [string, unknown][];
type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => typeof v === "object" && v !== null && !Array.isArray(v);
const parsed = (text: string): unknown => { try { return JSON.parse(text); } catch { return null; } };
/** Whether two records name one seed, whatever stamp each was written under (saveseed.ts sameIdentity), or both none. */
const oneSeed = (a: unknown, b: unknown): boolean => (typeof a === "string" && typeof b === "string" ? sameIdentity(a, b) : a === b);
function join(was: unknown, add: unknown): unknown {
  if (typeof was === "string" && typeof add === "string") {   // (kept as text: the pick-ups waiting, the pots done)
    const a = parsed(was), b = parsed(add);
    return isBag(a) && isBag(b) ? JSON.stringify(join(a, b)) : was;
  }
  if (Array.isArray(was) && Array.isArray(add)) {
    const there = new Set(was.map((x) => JSON.stringify(x)));
    return [...was, ...add.filter((x) => !there.has(JSON.stringify(x)))];
  }
  if (!isBag(was) || !isBag(add) || !oneSeed(was.seed, add.seed)) return was;
  const out: Bag = { ...was };
  for (const [key, v] of Object.entries(add)) out[key] = key in was ? join(was[key], v) : v;
  return out;
}
/** The save's records with those the modules wrote on the title, where they took it for a new game's: lists joined, what is
 *  new added, the rest as it was. None of them if the save is not marked as this seed's. */
export function joined(was: Rows, add: Rows): Rows {
  const old = new Map(was), mark = new Map(add).get("seedOf");
  if (mark !== undefined && !oneSeed((mark as Bag).seed, (old.get("seedOf") as Bag | undefined)?.seed)) return was;
  for (const [key, v] of add) if (key !== "seedOf" || !old.has(key)) old.set(key, old.has(key) ? join(old.get(key), v) : v);
  return [...old];
}

/** Once, before any module reads the save's records. `chests`: the flags of the seed's chests. */
export function startStandstill(chests: string[], seconds = () => flag("PlayReport_PlaySecond"), tell = (text: string): void => log.info(text)): void {
  let at = time.now(), since = at, gap = 0, mode = "title", from = mode, map: string | null = null;
  /** The save's signs, last read when it was surely that save's: seconds played, the game's title flag, the chests open. */
  let left: { at: number; played: number | null; opened: boolean; chests: string[] } | null = null;
  /** `sure`: the seconds the signs have agreed since Link was there again; null: the title is still read. */
  let sure: number | null = null;
  let held: Rows | null = null, titles = 0, opened: number | null = null;   // (the title's: its frames, its flag seen on)
  const say = (text: string): void => tell(`standstill: ${text}`);
  const open = (names: string[]): string[] => {
    try { const v = flags.getMany(names); return names.filter((_, i) => v[i] === 1); } catch { return []; }
  };
  const read = (): void => { left = { at, played: seconds(), opened: flag(TITLE) === 1, chests: open(chests) }; };
  /** Why the game is not the one `left` was read in, as each frame of the title can tell; null: nothing says so. */
  const gone = (): string | null => {
    const p = seconds();
    return !left ? "whose they are is not known" : p !== null && left.played !== null && p < left.played ? `${left.played} s played, then ${p}: a new game, or a save being loaded`
      : opened === 1 && !left.opened ? "the game's own title is there" : null;
  };
  /** The same, with every sign: null only if all say it is that game. `after`: seconds in which the game ran, since. */
  const other = (after: number): string | null => {
    const no = gone();
    if (no || !left) return no;
    const shut = left.chests.length - open(left.chests).length;
    return left.played === null || seconds() === null ? "the seconds played can't be read"
      : left.played <= after + 2 ? `${left.played} s played, ${Math.round(after)} s ago: a new game could have as many`
      : !left.chests.length ? "no chest was open to know the save by" : shut ? `${shut} of its ${left.chests.length} open chests shut: a new game` : null;
  };
  const after = (): number => (left ? (at - left.at) / 1000 : 0);
  const drop = (why: string): void => { say(`${titles} title frames: ${held!.length} records not put back: ${why}`); held = left = sure = null; };
  /** Those written since, where the save looked like a new game's: none of this seed's belong in another seed's save. */
  const withNew = (was: Rows): Rows => {
    const seed = seedInForce();
    return seed !== null && ownerOf(new Map(was).get("seedOf"), seed) === "other" ? was : joined(was, heldSave());
  };
  const whole = (): Rows => withNew(held!);
  const again = new LoadAgain(seconds, withNew, at, tell);
  /** A frame with Link there again and the records not back yet. */
  const confirm = (): void => {
    if (gap > GAP) { const no = other(after() - gap); if (no) { drop(no); saveRecords("gone"); return; } read(); }
    opened = flag(TITLE);
    const no = gone();
    const was = sure!;
    sure = was + Math.min(gap, FRAME_MOST);
    // (every sign four times a second: the chests are many)
    const why = no ?? (Math.floor(sure * 4) > Math.floor(was * 4) ? other(after()) : null);
    if (why) { drop(why); saveRecords("gone"); return; }
    if (sure < CONFIRM) return;
    const rows = whole();
    for (const [key, v] of rows) putSave(key, v);
    say(`${rows.length} records of the save put back`);
    held = sure = null;
    read();
    savedAway();
    saveRecords("back");
  };
  frame.on(() => {
    const now = time.now(), st = state();
    gap = (now - at) / 1000;
    at = now;
    from = mode;
    mode = st.mode;
    again.frame(st, now, gap);
    if (mode === "title") {
      if (from !== "title") { titles = 0; opened = null; }
      titles++;
      opened = Math.max(opened ?? 0, flag(TITLE) ?? 0);
      const no = held ? gone() : null;
      if (no) drop(no);
    }
    if (sure !== null) { if ((mode === "play" || mode === "movie") && !st.loading) confirm(); }
    else if (from === "play" && mode !== "play") read();
    // (the game ran no more than a frame of the gap, and its count has not taken it in yet: read anew here, so that a long
    //  one is no time in which a new game could have come this far)
    else if (left && gap > GAP) { if (other(after() - gap)) left = null; else read(); }
    if (mode !== from) {
      const s = Math.round((now - since) / 1000);
      if (s > LONG && from !== "play") say(`${from} for ${s} s in ${map}, then ${mode}${st.map ? ` in ${st.map}` : ""}`);
      since = now;
    } else if (gap > LONG) say(`${Math.round(gap)} s with no frame in ${mode}: nothing lost`);
    map = st.map ?? map;
  });
  save.loaded.on((e) => {
    if (again.loaded(e.slot, mode, from)) { held = left = sure = null; readHeld(); return; }
    if (e.slot === null && mode === "title" && from !== "title") {
      let no = from === "movie" || ((from === "play" || from === "loading") && gap > GAP) ? gone() : "it may be the real one";
      if (sure !== null) {   // (once more before the records were back)
        no ??= other(after() - gap);
        held = no ? null : whole();
        if (!no) read();
        sure = null;
      } else held = no ? null : heldSave();
      if (no) left = null;
      say(`title out of ${from} in ${map}, ${gap.toFixed(1)} s after the last frame: ${held ? `${held.length} records held, ${left?.played} s played, ${left?.chests.length} chests open` : `the save's records are not held: ${no}`}`);
    } else if (e.slot === null && mode !== "title") {
      say(`${titles} title frames, then ${mode} in ${map}, no save loaded: ${seconds()} s played, title flag ${left ? Number(left.opened) : "?"} before, ${opened} in it, ${flag(TITLE)} now, ${open(chests).length} of ${chests.length} chests open`);
      const no = !held ? null : sure !== null ? "the save's data was emptied again" : other(after());
      if (no) drop(no);
      else if (held) { held = whole(); sure = 0; }   // (with what was written on the title: its data goes now)
      else left = null;
      if (held) saveRecords("away");
    } else {
      if (held) drop(e.slot === null ? "the title's data was emptied again" : `save ${e.slot} was loaded`);
      held = left = sure = null;
    }
    if (!held && recordsAway()) saveRecords("other");
    readHeld();
  });
  readHeld();
}
