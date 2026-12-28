// Rauru's item, the Light Medallion, with the Door of Time Open or by the Song of Time (found in a game run, 2026-12-21; both
// start ages, the owner 2026-12-21). The game gives it in the Chamber of Sages (DoorOfTime's SageRoom_MeetRauru), which only
// the story's own pull reaches, and the sword's logic asks for that pull only with Step_DoorOfTime at Step06, set by the
// Song of Time at the altar while the door's flag is still unset. With the door Open or by the song that flag is set without
// the altar, so the step never gets there: the trip is swordpull.ts's age switch and no scene plays.
// So here his item is given at the first real trip from child to adult, as pedestal.ts gives the pedestal's; never at a new
// game's start. With the door Closed the story's scene gives it and nothing here runs. Moving the quest to Step06 instead is
// not done: it would pass over Zelda's and Impa's own steps and gifts, and no mod may write it on Longshot 4.2.
// The save's record keeps that the trip was made, so a save made between the trip and the gift still gets it. A save from
// before this file tells it by the pedestal's own record (set at that same first trip): it gets the medallion once loaded. One
// from before that record too is given it at the next trip. A medallion already held gives nothing.
// What the loaded save holds decides, not the grant's key (bug 587): Longshot 4.2 calls a key known for ever as soon as a save
// is asked for, so a game closed before that save was written loses the item while the key stays known. So a known key with
// no medallion held is followed by a grant with no key. Before that the game is given time: a grant it gave since the last
// save it gives again itself after a load (one waiting grant a frame in play), and there must never be two.
// Pure but for `startRauru` (test/rauru.test.ts).

import { state, update } from "longshot/game";
import { held, pending } from "longshot/items";
import { keepRecord, recordOf } from "./saveseed.ts";
import log from "longshot/log";
import { grantResolved as grant } from "./holders.ts";
import { adultStartDue } from "./adultstart.ts";
import { AFTER, AGE_KEY, AgeSeen, PEDESTAL_KEY, TRIP_KEY, ageOfSave, isTrip } from "./pedestal.ts";
import { ticks } from "./playclock.ts";
import { banner } from "./swaps.ts";
import { seedLoaded, seedUpdate } from "./seedplay.ts";

/** The save's record: the first real trip from child to adult made. */
export const RAURU_KEY = "rauruTrip";
export const LIGHT_ITEM = "Item_Medal_Light";
/** Ticks (sixtieths of a second, playclock.ts) in play after a known key before the grant with no key, when others of the mod's grants still wait (for room, say:
 *  his own would have been given long before: Longshot holds every gift 10 to 12 s after a load, and at 600 he could get
 *  two). With none waiting, two looks' (pedestal.ts AFTER): one given in the very moment of a look is in the bag's count
 *  a frame later only. */
export const KNOWN_WAIT = 1320;

/** Whether the setting's door never comes to the story's pull: Open (1) or by the Song of Time (2). */
export const rauruWanted = (s: Readonly<Record<string, number | string>>): boolean =>
  Number(s.rando_open_door) === 1 || Number(s.rando_open_door) === 2;
/** Whether a save's records say its first real trip was made: this file's, or the pedestal's (an older save's). */
export const tripRecorded = (get: (key: string) => unknown): boolean => get(RAURU_KEY) === true || get(PEDESTAL_KEY) === true;
/** Whether the save has a sign that the sword was ever pulled (wayback.ts): the Light Medallion, which Rauru alone gives, or
 *  a record of a trip. null: not known now. */
export function everPulled(): boolean | null {
  const n = held(LIGHT_ITEM);
  return typeof n !== "number" ? null : n > 0 || tripRecorded(recordOf) || recordOf(TRIP_KEY) === true;
}

export interface RauruIo {
  state(): { mode: string; loading: boolean; map: string | null; age?: string | null };
  /** the save's record */
  tripMade(): boolean;
  keepTrip(): void;
  /** how many Light Medallions Link holds (null: unknown) */
  medals(): number | null;
  /** grants it by its key; `again`: with no key, the key known and none held */
  give(again: boolean): Promise<unknown>;
  /** how many of the mod's grants wait to be given */
  pending(): number;
  /** a new game's own age switch is under way: no trip */
  startSwitch(): boolean;
  /** as the pedestal's (pedestal.ts AgeSeen) */
  ageSeen?(): string | null;
  keepAge?(age: string): void;
  startDue?(): boolean;
}

export class Rauru {
  private age: string | null = null;
  private inPlay = 0;
  private asked = false;
  /** frames in play since the key was known with none held; null: not so */
  private known: number | null = null;
  /** the looks in a row at which none of the mod's grants waited */
  private idle = 0;
  /** the loads seen: an answer from before the last one is not this play's */
  private loads = 0;
  private readonly ages: AgeSeen;
  constructor(private readonly io: RauruIo) { this.ages = new AgeSeen(io); }

  /** A save read. */
  saveRead(): void { this.loaded(); this.ages.loaded(); }

  /** A save read, and each frame of the title: the age forgotten (a load is no trip). */
  loaded(): void { this.age = null; this.inPlay = 0; this.asked = false; this.known = null; this.loads++; }

  step(t = 1): void {
    let st;
    try { st = this.io.state(); } catch { return; }
    if (st.mode === "title") { this.loaded(); return; }
    const late = this.ages.step(st, t);
    if (st.loading) { this.inPlay = 0; return; }
    if (late) {
      try { if (!this.io.tripMade()) { this.io.keepTrip(); log.info("rauru: the first trip was made as this save was"); } } catch (e) { log.warn(`rauru: the trip not kept: ${e}`); }
    }
    const age = st.age ?? null;
    if (age && age !== this.age) {
      const trip = isTrip(this.age, age, st.map) && !this.io.startSwitch();
      this.age = age;
      if (trip) {
        this.inPlay = 0;   // (the game's own scene, should it play, first)
        try { if (!this.io.tripMade()) this.io.keepTrip(); } catch (e) { log.warn(`rauru: the trip not kept: ${e}`); }
      }
    }
    this.inPlay = st.mode === "play" ? this.inPlay + t : 0;
    if (this.asked || this.inPlay < AFTER) return;
    this.inPlay = 0;   // (looked at again after as many frames)
    try { if (!this.io.tripMade() || this.io.medals() !== 0) return; } catch { return; }
    const again = this.known !== null;
    if (this.known !== null) {
      this.known += AFTER;
      let waiting = 1;
      try { waiting = this.io.pending(); } catch { /* (as if one waited) */ }
      this.idle = waiting > 0 ? 0 : this.idle + 1;
      if (this.idle < 2 && this.known < KNOWN_WAIT) return;
    }
    this.asked = true;
    const load = this.loads;
    this.io.give(again).then((r) => {
      log.info(`rauru: ${LIGHT_ITEM} for the first trip through time${again ? ", again" : ""}: ${String(r)}`);
      if (r === "known" && load === this.loads) { this.asked = false; this.known = this.idle = 0; }
    }, (e) => {
      if (load === this.loads) this.asked = false;
      log.warn(`rauru: ${LIGHT_ITEM} not given: ${e}`);
    });
  }
}

let started = false;
/** Starts it for a seed whose door asks for it (rauruWanted), once a session. `startSwitch` says whether a new game's own age
 *  switch is under way. */
export function startRauru(seed: string, startSwitch: () => boolean = () => false): void {
  if (started) return;
  started = true;
  const me = new Rauru({
    state,
    tripMade: () => tripRecorded(recordOf),
    keepTrip: () => keepRecord(RAURU_KEY, true),
    medals: () => held(LIGHT_ITEM),
    pending,
    give: async (again) => {
      const r = await grant(LIGHT_ITEM, again ? {} : { key: `rauru:${seed}` });
      if (r === "given") void banner(LIGHT_ITEM);
      return r;
    },
    startSwitch,
    ageSeen: ageOfSave,
    keepAge: (age) => keepRecord(AGE_KEY, age),
    startDue: adultStartDue,
  });
  seedLoaded.on(() => me.saveRead());
  seedUpdate.on(({ dt }) => me.step(ticks(dt)));
}
