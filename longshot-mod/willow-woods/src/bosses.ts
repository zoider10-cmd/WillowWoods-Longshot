// Go there to each boss (Willow Woods's Debug tab, Teleport, Bosses: host/hos_main.c oot_boss_rooms; asked for by the
// owner, to reach a boss without its dungeon). Willow Woods put Link in the room and asked the game for the fight's
// event itself; a Longshot mod cannot ask for an event. So Link is taken where the game starts the fight on its own:
// most bosses' fights are started by a trigger in the air of the room (an EventRequestActor naming the fight's event,
// found in the dungeon's map files 2026-12-06), which Link passes through as he drops into the room: he is put a few
// metres above it and falls through. Barinade's fight is started by his door's shutter, Ganondorf's by his door's chain
// lock (the Boss Key), Phantom Ganon's as Link comes through his door: Link is put outside the door (Ganondorf's
// and Phantom Ganon's are Boss Key doors). (Willow Woods also marked three dungeons' entry scenes played,
// as it put Link straight in the room and the scene then walked him back. Here he arrives at the dungeon's entrance and
// its scenes end before he is put (goto.ts SETTLE_TRAVEL): no mark. Set during the travel's load, the Fire Temple's froze
// the game as it arrived, the test copy, 2026-12-06.)
import { flags, state, update } from "longshot/game";
import log from "longshot/log";
import { goThere, inFolder, type Place } from "./goto.ts";
import type { Door } from "./doors.ts";

export interface BossGo { boss: string; folder: string; at: [number, number, number] }

const ABOVE = 3;   // (metres above the trigger Link is put at)

/** The trigger's place in each room (RequestEventName = the fight's event; the shutter's or the lock's for the two by a
 *  door), and where Link is put. */
export const BOSS_GO: readonly BossGo[] = [
  // (Gohma: on the floor where her room's opening scene puts Link (Dm_Deku_0003_Pos), not dropped through the trigger:
  //  dropped, the game took him straight out of the Deku Tree, with Boss shuffle on or off (the test copy, 2026-12-07);
  //  on the floor her fight starts as the game's own does, once he looks up at her (the owner, 2026-12-07))
  { boss: "Gohma", folder: "InsideTheDekuTree", at: [6.5, 47.3, 67.6] },
  { boss: "King Dodongo", folder: "DodongoCavern", at: [24.0, 80.2 + ABOVE, -77.1] },
  { boss: "Barinade", folder: "InsideJabuJabuBelly", at: [41.9, 102.2, -88.0] },   // (outside the shutter at z -92.7)
  // (Phantom Ganon's room: its trigger fires as Link comes in through his door (it names the room's arrival point), and
  //  a drop through it did nothing, in either seed, 2026-12-06. Link is put in the corridor before his door, the Boss Key
  //  door (Obj_DoorChainLock_A_02 at z -40.86, the corridor at z above it). A door at the room's top, tried first, led
  //  to a Stalfos's room)
  { boss: "Phantom Ganon", folder: "ForestTemple", at: [0.0, 59.6, -37.0] },
  { boss: "Volvagia", folder: "FireTemple", at: [-64.8, 108.5 + ABOVE, 0.1] },
  { boss: "Morpha", folder: "WaterTemple", at: [-0.5, 139.5 + ABOVE, -90.0] },
  // (Bongo Bongo: on the ledge past his door, the game's own start point there (StartPos_SageOfShadow_BeforeBossRoom),
  //  to drop onto the drum: put above his trigger, Link went through it and fell on past the drum while its scene
  //  played, and was voided out (the owner, 2026-12-06))
  { boss: "Bongo Bongo", folder: "ShadowTemple", at: [-138.5, 42.0, 21.2] },
  { boss: "Twinrova", folder: "SpiritTemple", at: [0.0, 155.5 + ABOVE, -157.9] },
  { boss: "Ganondorf", folder: "InsideGanonCastle", at: [0.1, 171.1, -3.0] },   // (outside his door at z -7.0: its lock asks for the Boss Key)
];

// (Boss shuffle: the seed's boss rooms, each {from: the room's dungeon, to: the dungeon whose boss is fought from it}.
// A room's trigger takes Link on to the boss the seed put behind it (the seed's own event), so a boss is gone to by the
// room that holds it: the test copy, 2026-12-06, the Fire Temple's room gave Gohma in a seed with the shuffle on)
let rooms: readonly Door[] = [];
// (and the flag the shuffle's room doors share, tools/rando/rando_seed.py boss_door_flow: put out, a room's trigger sends
// Link on to its boss; set, it only puts it out (the room he was just sent to). Left set in a save, the first drop did
// nothing: Morpha by the Forest Temple's room, and in the Deku Tree's Gohma's blue warp took Link out, 2026-12-06. So
// it is put out as he is put)
let doorFlag: string | null = null;

/** The seed's boss rooms (none: every boss in its own room), and their doors' flag. */
export function setBossRooms(bosses: readonly Door[], flag: string | null = null): void {
  rooms = bosses;
  doorFlag = bosses.length ? flag : null;
}

/** Sent here by a boss room's door (its map changed with the flag set): the load came from a door's room's dungeon
 *  (`from`) into the dungeon whose boss is fought behind it (`to`). */
export function sentHere(fromMap: string | null, map: string | null, flag: number | null, doors: readonly Door[]): string | null {
  if (flag !== 1) return null;
  const d = doors.find((x) => inFolder(fromMap, x.from) && inFolder(map, x.to));
  return d ? d.to : null;
}

// (bug 228, the owner 2026-12-07: Gohma by Dodongo's Cavern's room. Sent to her room, the room's request asked our event
// as Link landed: the flag set, it was put out and her shut-in asked, which did not play (her eye shut, the way out
// open). Looking up at her asked again: the flag out, the event sent him on to King Dodongo, and walking to the way out
// did the same and hung the load. So while he stays in the room he was sent to, the flag is kept set: every ask there
// is "here", her fight's event asked again. Any other load puts a set flag out: a save loaded or the room left.)
// (and the room's own shut-in flag, which the scene that did not play sets at its end (Dm_Deku_0003's last step): set,
// the room's logic puts its trap in for its request (the way out shut) and her look-up scene (Dm_Deku_BossIn) is the
// next; plain Longshot, the owner 2026-12-07: dropped in, the scene played, looking up began her fight)
export const SHUT_IN: Readonly<Record<string, string>> = { InsideTheDekuTree: "InsideTheDekuTree_BossArea_ShutIn" };
let kept: string | null = null;      // (the dungeon he was sent to, while he stays: its flag kept set)
let lastMap: string | null = null;   // (the map before the load)
let loading = false;

function watchDoor(): void {
  if (!doorFlag) return;
  const st = state();
  if (st.loading || st.mode !== "play") { if (st.loading) loading = true; return; }
  let flag: number | null = null;
  try { flag = flags.has(doorFlag) ? (flags.get(doorFlag) as number) : null; } catch { return; }
  if (loading || lastMap === null) {
    loading = false;
    // (a load in the room he was sent to, the flag still set: a Try Again there, Link died in her fight: still sent)
    kept = sentHere(lastMap, st.map, flag, rooms) ?? (kept && flag === 1 && inFolder(st.map, kept) ? kept : null);
    if (kept) log.info(`bosses: sent to ${kept}'s boss from ${lastMap}: ${doorFlag} kept set while Link is there`);
    else if (flag === 1 && flags.set(doorFlag, 0)) log.info(`bosses: ${doorFlag} put out (left set, in ${st.map})`);
  } else if (kept && flag === 0 && inFolder(st.map, kept) && flags.set(doorFlag, 1)) {
    log.info(`bosses: ${doorFlag} set again in ${kept}'s boss room (its request put it out)`);
  }
  const shut = kept ? SHUT_IN[kept] : undefined;
  if (shut && inFolder(st.map, kept!)) {
    try {
      if (flags.has(shut) && flags.get(shut) === 0 && flags.set(shut, 1)) log.info(`bosses: ${shut} set (its scene did not play)`);
    } catch (e) { log.warn(`bosses: ${shut}: ${e}`); kept = null; }
  }
  lastMap = st.map;
}

/** The boss doors' flag while it is kept set (Link in the boss room he was sent to), or while a load is not yet decided
 *  (the first frame in play after it: arrows.ts may run before watchDoor; the review of be2633c8), else null: arrows.ts
 *  leaves it. watchDoor puts it out once decided when it should not stay. */
export function keptDoorFlag(): string | null { return kept || loading || lastMap === null ? doorFlag : null; }

/** Starts keeping the boss doors' flag (a seed with Boss shuffle). */
export function startBossDoors(): void {
  update.on(watchDoor);
}

function readyDoor(): void {
  if (!doorFlag) return;
  try {
    if (flags.has(doorFlag) && flags.get(doorFlag) !== 0) { flags.set(doorFlag, 0); log.info(`bosses: ${doorFlag} put out`); }
  } catch (e) { log.warn(`bosses: ${doorFlag}: ${e}`); }
}

/** The dungeon whose boss room holds the boss of `folder` in this seed. */
export function roomOf(folder: string, shuffled: readonly Door[] = rooms): string {
  return shuffled.find((d) => d.to === folder)?.from ?? folder;
}

/** A boss's Go there place: its room's trigger, in this seed. */
export function bossPlace(b: BossGo, shuffled: readonly Door[] = rooms): Place {
  const room = roomOf(b.folder, shuffled);
  const entry = BOSS_GO.find((x) => x.folder === room) ?? b;
  // (the Deku Tree's room for young Link alone: the adult's Deku Tree is the tree after its death, its boss's room with its
  //  blue warp and no fight, which took adult Link out to Kokiri Forest, 2026-12-06)
  return { name: b.boss, folder: entry.folder, ages: entry.folder === "InsideTheDekuTree" ? "C" : "CA", at: entry.at };
}

/** Takes Link to a boss. */
export function goToBoss(b: BossGo): void {
  goThere(bossPlace(b), { words: `Going to ${b.boss}: close the menu.`, arrive: readyDoor });
}
