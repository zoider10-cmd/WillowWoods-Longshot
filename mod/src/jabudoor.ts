// The Boomerang chest's room in Jabu-Jabu's belly (room 9, bug 767). Read in the game's files, not seen in the game.
//
// Its door opens by the switch in room 7, which wants Link and Princess Ruto; the door's only saved sign of it is
// ROOM_FLAGS' last. After Big Octo's lift she is gone from the belly for good, and a chest not yet had was shut away.
// So once she is gone the room is left as it is when its fight is done: both sides of its door open, the chest standing.
//   - The way out and the room done go before the way in: with the way in alone, Link would be shut in with the room's
//     fight, which with the game's saving off may have to be had again at each visit.
//   - She is gone once Big Octo is beaten; or once her scene on the lift was had, but only from the next load of the
//     belly on: in the visit of the scene itself she may still be there.
//   - Never with Link in the room, where its fight may be on, nor out of play (a scene, a menu, a load).
// The chest is not touched: its item is its own, the seed's. Room 9's flag marks that one room on the game's own map, and
// nothing of the mod's reads it. Every seed, new or running.
import { flags, state } from "longshot/game";
import log from "longshot/log";
import * as player from "longshot/player";
import { seedUpdate } from "./seedplay.ts";

const BELLY = "InsideJabuJabuBelly";
export const OCTO_BEATEN = "Get_StoneOfWater_BigOctoDefeat";
export const RUTO_LIFT = "HavePlayedEvent.Get_StoneOfWater_RutoGetStone";
/** The way out of the room, the room done, the way in: written in this order. */
export const ROOM_FLAGS: readonly string[] = ["InsideJabuJabuBelly_Room09Door", "Insidejabujabu_Room9_Cleared", "Insidejabujabu_Room7_Cleared"];
const EVERY = 15;    // (frames between two looks)
const TRIES = 3;     // (writes that did not take, before the next load of the belly is waited for)

interface Place { readonly x: number; readonly y: number; readonly z: number }
/** Whether Link is in the room, or in its doorway (the door stands at x -18.4); a place not known counts as in it. */
export function inChestRoom(p: Place | null | undefined): boolean {
  return !p || (p.x > -44 && p.x < -17.5 && p.y > 88 && p.y < 106 && p.z > -144 && p.z < -120);
}

/** The flags to set now, in order (pure); none while one of the three is not known. `lift`: RUTO_LIFT as this visit
 *  began and still now. */
export function doorCure(seen: { octo: number | null; lift: number | null; room: readonly (number | null)[]; inside: boolean }): string[] {
  if ((seen.octo !== 1 && seen.lift !== 1) || seen.inside || seen.room.includes(null)) return [];
  return ROOM_FLAGS.filter((_, i) => seen.room[i] === 0);
}

const quiet = <T>(read: () => T | null): T | null => { try { return read(); } catch { return null; } };
const bool = (name: string): number | null => quiet(() => (flags.has(name) ? (flags.get(name) ? 1 : 0) : null));

let started = false;
/** Starts the look, with a seed in force. Once a session. */
export function startJabuDoor(): void {
  if (started) return;
  started = true;
  let frame = 0, tries = 0;
  /** RUTO_LIFT as Link came into the belly; undefined: he is not there, or is coming */
  let lift: number | null | undefined;
  seedUpdate.on(() => {
    const s = quiet(state);
    if (!s || s.loading || s.mode === "loading" || s.map !== BELLY) { lift = undefined; tries = 0; return; }
    if (lift === undefined) lift = bool(RUTO_LIFT);
    if (++frame % EVERY || s.mode !== "play" || tries >= TRIES) return;
    const room = ROOM_FLAGS.map(bool);
    if (!room.includes(0)) { tries = 0; return; }
    // (the lift's scene asked again: another save may be loaded in the belly with no look in between)
    const set = doorCure({ octo: bool(OCTO_BEATEN), lift: lift === 1 ? bool(RUTO_LIFT) : lift, room, inside: inChestRoom(quiet(() => player.state()?.position ?? null)) });
    if (!set.length) return;
    // (all in one frame, so the game never sees nor saves a part; one refused stops those after it, the way in the last)
    const taken = set.every((name) => quiet(() => flags.set(name, 1)));
    tries++;
    if (taken) log.info(`jabu door: Princess Ruto is gone: the Boomerang chest's room opens (${set.join(", ")})`);
    else if (tries === TRIES) log.warn(`jabu door: the Boomerang chest's room could not be opened (${set.join(", ")}): tried again at the next visit`);
  });
}
