// Starting age, Adult: a new game of a seed whose start is
// an adult's (fixed.ts startsAdult: Adult, or Random's adult, with Open Forest and the Door of Time Open or by the Song of
// Time) turns Link an adult at its first moments in play (Longshot 4.2's player.setAge: the age's flag by the game's
// own setter, and the map loaded again for the other age), and puts him in the Temple of Time's front room, before the
// Door of Time (the anchor where the game puts him after he plays the song there). Then the Master Sword is given when it
// is not shuffled (shuffled, he has no sword until he finds it, as a child start's adult), and nothing else. The
// pedestal's check still comes at his first trip from child to adult (pedestal.ts, which does not count this switch as
// that trip, adultStartBusy), and so does Rauru's item, the Light Medallion: not given at the start (the owner,
// 2026-12-21) but by rauru.ts at that trip, since no Chamber of Sages plays with these doors.
// The save's own record (storage.save, ADULT_START_KEY) keeps how far it went, so it is done once per playthrough: a save
// made as the adult loads as the adult, and nothing is done again.
//
// The seed itself is made as a child start's (pipe.ts): every rule as made, nothing turned. That holds because an adult
// start can be a child start's Link at once: he walks to the pedestal and is a child with nothing in the Temple of Time,
// and with Open Forest the forest is open to him both ways. With the door Open that is the door's own state. With the
// door by the Song of Time the door is kept away (as timedoor.ts takes it away once the song and an ocarina are held)
// until he has first been a child outside the Market, so he can always get back to child that first time. An adult without
// the song after that did not get there by the door: Gohma's and Barinade's blue warps lead to the child's maps, so Link
// is a child there until warp.ts makes him an adult again (bug 919). For him the door is kept away once more. Why not rules
// of their own for an adult start: the rule tables fold a child's steps into the adult's ways where they ask for no item
// (a Magic Bean planted as a child: the Kokiri Forest stump chest's way asks for nothing but becoming adult), so a rule
// turned for an adult could not tell those steps; a seed of such rules could need what Link can never do (Build notes).
// Link's house: its door is opened by the opening's scene there, which an adult start leaves a second into play (with Skip
// the opening its flags are up from the start, flags.ts), so for an adult who is not asked for that scene the door's own
// flag is put up, once it is seen down (bug 665; a save of an adult start from before this too).
// Pure but for `startAdultStart` (test/adultstart.test.ts drives the machine on a game of its own).

import { flags, state, update } from "longshot/game";
import { held } from "longshot/items";
import player, { setAge, setPosition } from "longshot/player";
import { travel } from "longshot/world";
import { keepRecord, recordOf } from "./saveseed.ts";
import { saveOfAnotherSeed } from "./saveguard.ts";
import log from "longshot/log";
import { grantResolved as grant } from "./holders.ts";
import { grantCount } from "./keys.ts";
import { resolveFound } from "./progressive.ts";
import { SETTLE_TRAVEL } from "./swordpull.ts";
import { doorOpens } from "./timedoor.ts";
import { DoorAway, takeDoor } from "./wayback.ts";
import { seedLoaded, seedUpdate } from "./seedplay.ts";
import { HOUSE_DOOR } from "./flags.ts";
import { inFinale } from "./finale.ts";

/** The save's record: 0 (none) a new game, 1 the age switched, 2 put in the Temple and given, 3 been a child outside the
 *  Market since (the door by the song is no longer kept away). */
export const ADULT_START_KEY = "adultStart";
export const SWITCHED = 1, PLACED = 2, RETURNED = 3;
/** The Temple of Time's front room, before the Door of Time (Market_*_Static's DestinationAnchor
 *  HyruleField_DoorOfTime_PlayedTimeSong: where the game puts Link who played the song there). The sword is at x 137.6. */
export const FRONT_ROOM = { x: 100.6, y: 104.0, z: -34.0 };
export const ADULT_MARKET = "Market_Adult";
export const SWORD_ITEM = "Weapon_Sword_Master";
/** Seconds in play before the switch is asked (a new game's first frames: the opening's own work done). */
export const BEFORE = 1.0;
/** Seconds after a refused switch or travel before it is asked again (Longshot takes one map change every 8 s). */
export const AGAIN = 9;
/** Seconds of play on the adult's Market to put him in the room before giving up the move (the sword is still given). */
export const PUT_MOST = 60;

export interface AdultStartIo {
  state(): { mode: string; loading: boolean; map: string | null; age?: string | null };
  /** the save's record (ADULT_START_KEY), 0 when none */
  mark(): number;
  setMark(n: number): void;
  setAge(age: "adult"): Promise<{ done: boolean; why?: string | null }>;
  travel(map: string): Promise<{ done: boolean; why?: string | null }>;
  where(): { x: number; z: number } | null;
  put(spot: { x: number; y: number; z: number }): void;
  /** grants an item once by its key; the answer is logged */
  give(item: string, key: string): Promise<unknown>;
  /** how many Master Swords Link holds (null: unknown) */
  swords(): number | null;
  /** takes the Door of Time's actor out of the map Link is in (the door by the song kept away) */
  takeDoor(): void;
  /** whether Link holds what opens the door by the song (timedoor.ts) */
  holdsSong(): boolean;
  /** whether the door of Link's house is still shut to the game (HOUSE_DOOR), and its flag put up */
  houseShut?(): boolean;
  openHouse?(): void;
}

/** The door of Link's house, asked and opened by the game's flags: by HOUSE_DOOR alone. The opening's other flag
 *  (LINK_HOUSE) is a signal the house's logic answers with a scene of young Saria's and puts out at once: waited for, it
 *  was put up again every second an adult stood in Kokiri Forest (bug 850, read in the game's files). */
export function houseDoor(f: { has(n: string): boolean; get(n: string): unknown; set(n: string, v: number): boolean }): { houseShut(): boolean; openHouse(): void } {
  const down = (): string[] => [HOUSE_DOOR].filter((n) => f.has(n) && f.get(n) !== 1);
  return {
    houseShut: () => down().length > 0,
    openHouse: () => { for (const n of down()) log.info(`adult start: Link's house: ${n} ${f.set(n, 1) ? "set" : "not set"}`); },
  };
}

export interface AdultStartOptions {
  /** the seed's id, for the grants' keys */
  seed: string;
  /** the Master Sword is given (it is not shuffled) */
  sword: boolean;
  /** the Door of Time by the Song of Time: kept away until he has first been a child outside the Market */
  keepDoor: boolean;
}

type Phase = "idle" | "asked" | "arriving" | "travelling" | "putting" | "done";

/** The adult start's machine: one step a frame, with the frame's seconds. */
export class AdultStart {
  phase: Phase = "idle";
  private inPlay = 0;
  private wait = 0;
  private settled = 0;
  private putFor = 0;
  private nextPut = 0;
  private house = 0;   // (seconds to the next look at Link's house; -1: open in this save)
  constructor(private readonly io: AdultStartIo, readonly opts: AdultStartOptions) {}

  /** Whether the start's own switch is under way (the pedestal counts no trip then). */
  busy(): boolean { return this.phase !== "idle" && this.phase !== "done"; }

  /** Whether the save says the start is made: Link put in the Temple. */
  over(): boolean { return this.mark() >= PLACED; }

  /** A save read (or the title): whatever was under way is dropped; the record says what is left. */
  loaded(): void {
    this.phase = "idle";
    this.inPlay = this.wait = this.settled = this.putFor = this.nextPut = this.house = 0;
    this.door.loaded();
  }

  private mark(): number { try { return this.io.mark(); } catch { return -1; } }
  private setMark(n: number): void {
    try { this.io.setMark(n); } catch (e) { log.warn(`adult start: the record not kept: ${e}`); }
  }

  private giveAll(): void {
    const key = `adultstart:${this.opts.seed}`;
    const gift = (item: string, what: string) => {
      void this.io.give(item, `${key}:${what}`).then((r) => log.info(`adult start: ${item}: ${String(r)}`),
        (e) => log.warn(`adult start: ${item} not granted: ${e}`));
    };
    if (this.opts.sword) {
      let n: number | null = null;
      try { n = this.io.swords(); } catch { n = null; }
      if (!n) gift(SWORD_ITEM, "sword");
    }
  }

  step(dt: number): void {
    let st;
    try { st = this.io.state(); } catch { return; }
    if (st.mode === "title") { this.loaded(); return; }
    const mark = this.mark();
    if (mark < 0) return;
    if (this.opts.keepDoor) this.door.step(dt, st);
    this.openHouse(dt, st, mark);
    if (this.phase === "done") return;
    if (this.wait > 0) { this.wait -= dt; return; }
    const playing = st.mode === "play" && !st.loading;
    switch (this.phase) {
      case "idle": {
        if (mark >= PLACED) { this.phase = "done"; return; }
        if (!playing || (st.age !== "child" && st.age !== "adult")) { this.inPlay = 0; return; }
        // (no record there is no new game: a death in the finale empties the notes. finale.ts, bug 1035)
        if (inFinale(st.map)) { this.inPlay = 0; return; }
        if (mark === SWITCHED) {   // (a save made between the switch and the room: given, not moved)
          this.giveAll(); this.setMark(PLACED); this.phase = "done";
          return;
        }
        this.inPlay += dt;
        if (this.inPlay < BEFORE) return;
        if (st.age === "adult") { this.setMark(SWITCHED); this.phase = "arriving"; return; }
        this.phase = "asked";
        log.info(`adult start: a new game: Link turned an adult (from ${st.map})`);
        this.io.setAge("adult").then((r) => {
          if (this.phase !== "asked") return;
          if (r.done) { this.setMark(SWITCHED); this.phase = "arriving"; this.settled = 0; return; }
          log.warn(`adult start: the age switch was refused: ${r.why ?? "?"}`);
          this.phase = "idle"; this.wait = AGAIN;
        }, (e) => {
          if (this.phase !== "asked") return;
          log.warn(`adult start: the age switch failed: ${e}`);
          this.phase = "idle"; this.wait = AGAIN;
        });
        return;
      }
      case "asked": return;
      case "travelling": return;
      case "arriving": {
        if (!playing || st.age !== "adult" || !st.map) { this.settled = 0; return; }
        this.settled += dt;
        if (this.settled < SETTLE_TRAVEL) return;
        if (st.map !== ADULT_MARKET) {
          this.phase = "travelling";
          log.info(`adult start: the switch left Link in ${st.map}: to the Temple of Time`);
          this.io.travel(ADULT_MARKET).then((r) => {
            if (this.phase !== "travelling") return;
            if (!r.done) { log.warn(`adult start: travel refused: ${r.why ?? "?"}`); this.wait = AGAIN; }
            this.phase = "arriving"; this.settled = 0;
          }, (e) => {
            if (this.phase !== "travelling") return;
            log.warn(`adult start: travel failed: ${e}`);
            this.phase = "arriving"; this.settled = 0; this.wait = AGAIN;
          });
          return;
        }
        this.phase = "putting"; this.putFor = this.nextPut = 0;
        return;
      }
      case "putting": {
        if (!playing) return;
        if (st.map !== ADULT_MARKET) { this.phase = "arriving"; this.settled = 0; return; }
        this.putFor += dt;
        const p = this.io.where();
        const there = !!p && Math.hypot(p.x - FRONT_ROOM.x, p.z - FRONT_ROOM.z) < 1;
        if (!there && this.putFor <= PUT_MOST) {
          if (this.putFor >= this.nextPut) { this.io.put(FRONT_ROOM); this.nextPut = this.putFor + 1; }
          return;
        }
        if (there) log.info("adult start: Link put in the Temple of Time's front room");
        else log.warn("adult start: Link not put in the Temple of Time's front room in a minute");
        this.giveAll();
        this.setMark(PLACED);
        this.phase = "done";
        return;
      }
    }
  }

  /** Link's house opened, once the switch is made: looked at once a second until its flag reads up. */
  private openHouse(dt: number, st: ReturnType<AdultStartIo["state"]>, mark: number): void {
    if (this.house < 0 || mark < SWITCHED || st.age !== "adult" || st.loading || st.mode !== "play" || !this.io.houseShut) return;
    if ((this.house = Math.max(0, this.house - dt)) > 0) return;
    this.house = 1;
    try { if (this.io.houseShut()) this.io.openHouse?.(); else this.house = -1; }
    catch (e) { log.warn(`adult start: Link's house: ${e}`); }
  }

  /** The door by the song kept away until he has first been a child outside the Market (then the record says so), and
   *  again for an adult without the song after it (bug 919, wayback.ts DoorAway): the record goes back to PLACED, so the
   *  child who comes back from the pedestal finds the door away too. */
  private readonly door = new DoorAway({
    away: () => this.mark() < RETURNED,
    setAway: (on, map) => {
      if (!on && this.mark() < PLACED) return;   // (the start's own switch is not over)
      this.setMark(on ? PLACED : RETURNED);
      log.info(on ? `adult start: Link an adult in ${map} without the Song of Time: the Door of Time kept away again`
        : `adult start: Link a child in ${map}: the Door of Time follows the Song of Time from now`);
    },
    holdsSong: () => this.io.holdsSong(),
    takeDoor: () => this.io.takeDoor(),
  });
}

let current: AdultStart | null = null;
/** Whether an adult start's own switch is under way (pedestal.ts: no trip then). */
export function adultStartBusy(): boolean { return !!current?.busy(); }

/** Whether an adult start's own switch is still to be made or under way in this save (pedestal.ts AgeSeen). */
export function adultStartDue(): boolean { return !!current && !current.over(); }

/** Starts it for a seed whose new game starts Link an adult (once a session). */
export function startAdultStart(opts: AdultStartOptions): void {
  if (current) return;
  current = new AdultStart({
    state,
    // (a save of another seed is no new game: -1, the step does nothing with it. saveguard.ts)
    mark: () => { if (saveOfAnotherSeed()) return -1; const v = recordOf(ADULT_START_KEY); return typeof v === "number" ? v : 0; },
    setMark: (n) => keepRecord(ADULT_START_KEY, n),
    setAge: (age) => setAge(age),
    travel: (map) => travel(map),
    where: () => { const p = player.state()?.position; return p ? { x: p.x, z: p.z } : null; },
    put: (spot) => setPosition(spot),
    give: async (want, key) => {
      const give = resolveFound(want);
      if (!give) return "nothing (the family was whole)";
      const count = grantCount(give);
      return `${give} ${String(await grant(give, { key, ...(count > 1 ? { count } : {}) }))}`;
    },
    swords: () => held(SWORD_ITEM),
    holdsSong: () => doorOpens(held),
    ...houseDoor(flags),
    takeDoor: () => takeDoor("adult start"),
  }, opts);
  const me = current;
  seedLoaded.on(() => me.loaded());
  seedUpdate.on(({ dt }) => me.step(dt));
  log.info(`adult start: a new game starts Link an adult${opts.sword ? " with the Master Sword" : ""}` +
    `${opts.keepDoor ? "; the Door of Time kept away until he is first a child outside the Market" : ""}`);
}
