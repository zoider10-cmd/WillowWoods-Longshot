// The flags of the pots' pairs at play (src/potpairs.ts): on for a pot whose item is taken in the save played, off for every
// other. The rule above all: a pot that may still hold its item is never hidden.
//   - A flag is put out at once wherever its pot is not known to be emptied: another save or seed loaded, the title, a
//     record that went back with Link's death. What the game holds is asked at each look, not remembered: a load may
//     put the flags back by itself.
//   - A flag is set only while Link is in another map than its pot, so no ordinary pot appears where one just broke (the first
//     port's bug 227); in its own map only for a pot that was emptied already in the first look after the load, however
//     late the start's check lets the flags be set: nothing was broken there yet.
//   - The game tells the pots broken before again at a load: nothing here listens to a break, only the save's own record counts.
//   - Only for the pots whose pair the start's check found as meant (`hold`). Until then every pot is blue.
// It listens to the game's own update and load, not the seed's (seedplay.ts), as it has to put flags out where no seed may
// write. It writes no save: the flags are the mod's own, of this session.

import { flags, state, update } from "longshot/game";
import log from "longshot/log";
import { potDone } from "./potplay.ts";
import { saveLoaded } from "./saveseed.ts";
import { pairFlag, placeOf } from "./potpairs.ts";

const EVERY = 10;   // (frames between two looks)

interface Pair { readonly id: string; readonly flag: string; readonly place: string; held: boolean }

/** Starts them, once a session. `lost`: some of the flags are not in the game's list. */
export function startPotPairs(pairs: readonly { id: string; file: string }[], lost: (n: number) => void): { hold(ids: Iterable<string>): void } {
  const all: Pair[] = pairs.map(({ id, file }) => ({ id, flag: pairFlag(id), place: placeOf(file), held: false }));
  const names = all.map((p) => p.flag);
  let frame = 0, asked = false, failed = 0;
  let before: ReadonlySet<string> | null = null;   // (the pots emptied in the save as it was loaded)
  const look = (): void => {
    const s = state();
    if (s.mode !== "play" || s.loading || !s.map) return;
    const here = placeOf(s.map), now = flags.getMany(names) as readonly (number | null)[];
    if (!asked) {
      asked = true;
      const none = now.filter((v) => v === null).length;
      if (none) lost(none);
    }
    let on = 0, off = 0;
    const old = before ??= new Set(all.filter((p) => potDone(p.id)).map((p) => p.id));
    all.forEach((p, k) => {
      if (now[k] === null) return;
      const want = p.held && potDone(p.id);
      if (want === (now[k] !== 0) || (want && p.place === here && !old.has(p.id))) return;
      // (one the game refuses, as while a load still runs, is made again at the next look: nothing here is remembered as done)
      if (flags.set(p.flag, want ? 1 : 0)) { if (want) on++; else off++; }
    });
    if (on || off) log.info(`pots' colour: ${on} emptied pots plain, ${off} blue again (${here})`);
  };
  const tried = (): void => {
    try { look(); } catch (e) { if (failed++ < 3) log.warn(`pots' colour: ${e instanceof Error ? e.message : String(e)}`); }
  };
  saveLoaded.on(() => { before = null; frame = 0; });
  update.on(() => { if (frame++ % EVERY === 0) tried(); });
  return { hold: (ids) => { const ok = new Set(ids); for (const p of all) if (ok.has(p.id)) p.held = true; } };
}
