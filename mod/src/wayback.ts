// The way back to childhood for an adult Link who did not come by the pedestal, and whom the Door of Time shuts out of it
// (bugs 919 and 922). The pedestal is the only way back, and it lies behind the door. A Link who grew up there holds what
// opens the door, or the story has opened it. But the game makes an adult of him elsewhere too:
//   - GerudoFortress_Adult is the one map that makes whoever comes an adult (its row's IsForceSwitchChildOrAdult), and the
//     Gerudo Training Ground's way out leads there for both ages. With doors and bosses moved a child can walk out by it,
//     and in any seed Go there (goto.ts) takes a child into the Training Ground.
//   - a boss's blue warp leads to the maps of the age the game made the dungeon for: an adult start's Link is a child for
//     some seconds (919), and a save made in a child's seconds as an adult stays an adult (warp.ts).
// No rule of a seed counts on an adult who cannot open the door, so what he may do here is more than its order asks, never
// less, and no seed is made otherwise.
//
// The door by the Song of Time (DoorAway): kept away from him in the Market, as timedoor.ts takes it once the song is held,
// and from the child who comes back from the pedestal until he is out of the Market. An adult start begins in that state
// (adultstart.ts, by its own record); a child start's save notes it (AWAY_KEY).
// The door Closed (ShutDoor): the pedestal answers nobody before the story's own first pull (swordpull.ts), and the story
// opens the door in a scene of the door's own actor, which so must stay. The adult who walks up to the shut door is made a
// child there (player.setAge, as the pedestal does it on a Longshot without the scene): he stands in the child's Market,
// outside the door, and everything of the story is as he left it. It heals a save made as such an adult too. An adult who
// pulled the sword stands in the same room, and when the quest reads Complete after the pull is not known for sure: so he
// is told by other signs (ShutDoor), and where they leave a doubt nothing is done.
// The door Open is no bar. Pure but for `startWayBack`.

import { flags, state } from "longshot/game";
import { held } from "longshot/items";
import { despawn, list } from "longshot/actors";
import player, { setAge } from "longshot/player";
import log from "longshot/log";
import { DOOR_ACTOR, DOOR_SONG, doorOpens } from "./timedoor.ts";
import { keepRecord, recordOf } from "./saveseed.ts";
import { saveOfAnotherSeed } from "./saveguard.ts";
import { seedLoaded, seedUpdate } from "./seedplay.ts";
import { ticks } from "./playclock.ts";

export interface WayState { mode: string; loading: boolean; map: string | null; age?: string | null }

/** Seconds in play as an adult before he is taken for one who stays so: longer than the age of a boss's warp lasts
 *  (warp.ts WAIT, 3 s; not imported: goto.ts, which warp.ts needs, needs adultstart.ts, which needs this). In the Market, where no such warp leads, IN_MARKET is enough: a save loaded beside the sword is put
 *  right before he can be the child behind the door. */
export const ADULT_AGAIN = 5;
export const IN_MARKET = 1;

export interface DoorAwayIo {
  /** whether the door is being kept away in this save, and the save's note of it (one it does not take is asked once) */
  away(): boolean;
  setAway(on: boolean, map: string): void;
  /** whether Link holds what opens the door by the song (timedoor.ts) */
  holdsSong(): boolean;
  /** takes the Door of Time's actor out of the map Link is in */
  takeDoor(): void;
}

/** The door by the song: kept away from an adult without the song, and until he has next been a child outside the Market. */
export class DoorAway {
  private adultFor = 0;
  private wait = 0;
  private untaken = false;   // (the save took no note: not asked again before a load)
  constructor(private readonly io: DoorAwayIo) {}

  /** A save read: the seconds as an adult were another game's. */
  loaded(): void { this.adultFor = 0; this.untaken = false; }

  step(dt: number, st: WayState): void {
    if (st.loading || st.mode !== "play" || !st.map) return;
    const market = st.map.startsWith("Market");
    if (!this.io.away()) {
      if (st.age !== "adult" || this.untaken) { this.adultFor = 0; return; }
      if ((this.adultFor += dt) < (market ? IN_MARKET : ADULT_AGAIN)) return;
      this.adultFor = 0;
      try { if (this.io.holdsSong()) return; } catch { return; }
      this.io.setAway(true, st.map);
      this.untaken = !this.io.away();
      return;
    }
    if (st.age === "child" && !market) { this.io.setAway(false, st.map); return; }
    if (!market || (this.wait -= dt) > 0) return;
    this.wait = 1;
    try { this.io.takeDoor(); } catch (e) { log.warn(`way back: the door: ${e}`); }
  }
}

/** The Door of Time's actor taken out of the map Link is in (`who`: the log's word). */
export function takeDoor(who: string): void {
  for (const a of list({ file: DOOR_ACTOR, limit: 4 })) if (despawn(a.actor)) log.info(`${who}: the Door of Time kept away`);
}

/** Where an adult stands at the shut door, or past it (Market_Adult's Obj_TimeTemple_Door_A_01, x 118.4, z -34; the sword's
 *  room lies behind it up to x 141). The altar, where the door's song is played, is at x 110.4: not in it. */
export function atShutDoor(map: string | null, p: { x: number; y: number; z: number } | null): boolean {
  return map === "Market_Adult" && !!p && p.x >= 115.4 && p.x <= 141 && Math.abs(p.z + 34) <= 9 && p.y >= 100 && p.y <= 112;
}
/** Seconds in play at the door before he is made a child, and before a refused switch is asked again (one map change every
 *  8 s). A save made as a trip arrived has its trip noted only once he has been in play for pedestal.ts AFTER, 45 ticks,
 *  which a slow PC counts by the frame (playclock.ts): so DOOR_TICKS of them have to pass here too. */
export const AT_DOOR = 3;
export const DOOR_TICKS = 90;
export const AGAIN = 9;

export interface ShutDoorIo {
  where(): { x: number; y: number; z: number } | null;
  /** the Door of Time's quest's step (Step_DoorOfTime); null: not known */
  storyStep(): string | null;
  /** whether the save has a sign that the sword was ever pulled (rauru.ts everPulled); null: not known */
  pulled(): boolean | null;
  setAge(age: "child"): Promise<{ done: boolean; why?: string | null }>;
}

/** The door Closed: an adult at it who never pulled the sword is made a child. Not one who has been a child or in the
 *  Chamber of Sages since he was last an adult outside the Market: he may come from the pedestal. Not one whose save has a
 *  sign of a pull. After a load it is not known where he came from, and the save's signs alone say it. */
export class ShutDoor {
  private stood = 0;
  private ticks = 0;
  private wait = 0;
  /** he may have become an adult in the Temple in this stay */
  private inside = false;
  constructor(private readonly io: ShutDoorIo) {}

  loaded(): void { this.stood = this.ticks = this.wait = 0; this.inside = false; }

  step(dt: number, st: WayState): void {
    if (st.map === "SageRoom" || (st.age === "child" && !st.loading && st.mode !== "title")) this.inside = true;
    else if (st.age === "adult" && st.mode === "play" && !st.loading && st.map && !st.map.startsWith("Market")) this.inside = false;
    if (this.wait > 0) { this.wait -= dt; return; }
    if (this.inside || st.loading || st.mode !== "play" || st.age !== "adult" || !atShutDoor(st.map, this.io.where())) { this.stood = this.ticks = 0; return; }
    this.stood += dt;
    this.ticks += ticks(dt);
    if (this.stood < AT_DOOR || this.ticks < DOOR_TICKS) return;
    this.stood = this.ticks = 0;
    let step: string | null = null, pulled: boolean | null = null;
    try { step = this.io.storyStep(); pulled = this.io.pulled(); } catch { return; }
    if (!step || step === "Complete" || pulled !== false) return;
    this.wait = AGAIN;
    log.info(`way back: an adult at the shut Door of Time (its quest at ${step}): a child again`);
    this.io.setAge("child").then((r) => { if (!r.done) log.warn(`way back: the age switch was refused: ${r.why ?? "?"}`); },
      (e) => log.warn(`way back: the age switch failed: ${e}`));
  }
}

/** The save's record of a child start: the door by the song is kept away (true). */
export const AWAY_KEY = "doorAway";

/** What a seed needs of this, by its door alone: Go there makes an adult of a child with no door or boss moved too. An
 *  adult start's door is adultstart.ts's. */
export function wayBackWanted(s: Readonly<Record<string, number | string>>, adultStart: boolean): "song" | "closed" | null {
  if (adultStart) return null;
  const door = Number(s.rando_open_door);
  return door === DOOR_SONG ? "song" : door === 0 ? "closed" : null;
}

let started = false;
/** Starts it for a child start's seed that needs it (once a session). `pulled`: ShutDoorIo's, of main.ts (import loop). */
export function startWayBack(s: Readonly<Record<string, number | string>>, adultStart: boolean, pulled: () => boolean | null): void {
  const kind = wayBackWanted(s, adultStart);
  if (started || !kind) return;
  started = true;
  let warned = false;
  const machine = kind === "closed"
    ? new ShutDoor({ where: () => player.state()?.position ?? null, storyStep: () => flags.enumValue("Step_DoorOfTime"), pulled, setAge: (age) => setAge(age) })
    : new DoorAway({
      away: () => recordOf(AWAY_KEY) === true,
      setAway: (on, map) => {
        keepRecord(AWAY_KEY, on);
        if ((recordOf(AWAY_KEY) === true) !== on) {
          if (!warned) log.warn(`way back: the save takes no note of Link's age in ${map}`);
          warned = true;
          return;
        }
        log.info(on ? `way back: Link an adult in ${map} without the Song of Time: the Door of Time will be kept away`
          : `way back: Link a child in ${map}: the Door of Time follows the Song of Time again`);
      },
      holdsSong: () => doorOpens(held),
      takeDoor: () => takeDoor("way back"),
    });
  seedLoaded.on(() => machine.loaded());
  seedUpdate.on(({ dt }) => {
    if (saveOfAnotherSeed()) return;
    let st;
    try { st = state(); } catch { return; }
    machine.step(dt, st);
  });
  log.info(`way back: an adult whom the Door of Time (${kind === "closed" ? "Closed" : "by the Song of Time"}) shuts out is let back to childhood`);
}
