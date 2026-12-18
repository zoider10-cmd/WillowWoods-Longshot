// Stage F: Dungeon entrances and Boss shuffle made in the game from the seed's decisions (makeSeed's `behind` and
// `fights`, the TS port of rando_seed.py's entrance_shuffle/entrance_mixed and boss_shuffle, ef7532a2). Python writes
// files for them (entrance_files 8236, jabu_swallow 8176, boss_files 8495: map files, a flow of its own made from the
// game's, and rows of the two event tables); a mod ships no game file, so here each is a declaration of the content
// module, from what the entry read in the player's own game when it made the seed:
//
//  - **A door led to another dungeon** (entrance_point): its placement's whole `Dynamic` set by hash (a placements
//    patch), the door's own keys kept and ENTRANCE_DEST's those of the door of the dungeon behind it (a set of the
//    whole `Dynamic` adds and takes out keys, which change() cannot). The dungeon's way out the same way, to the door it
//    is behind.
//  - **Jabu-Jabu's swallow** (jabu_swallow): a flow patch on Get_StoneOfWater: before the swallow's map change, a check
//    of the mod's always-set flag RaceOn going to a new map change of the same params, led where the dungeon behind his
//    door is. (Python changes the event's params; a flow patch cannot, so the game's event is never reached.) A new game
//    starts with his mouth open (JABU_MOUTH, in the starting flags).
//  - **A boss's room led to another boss** (boss_room_request, boss_door_flow, boss_event_rows): the room's request asks
//    for Python's own event name, WillowBossDoor_<room> (change()); the two event tables get that row, copied from the
//    rematch's (BOSS_DOOR_TEMPLATE) as Python's, but its entry point is one of the game's rematches in the rematches' own
//    flow (DreamBossStage, HOSTS): a mod cannot add a flow file made from the game's, nor an entry point. Before that
//    entry's first event, two checks: the boss doors' flag (Python's) set: "sent here", as Python's flow (the flag put
//    out, and for BOSS_LATE the fight's own event); else the mod's flag BossRooms (set by the entry while Link is in a
//    dungeon whose boss room leads elsewhere): "walked in", as Python's (the flag set, the entry scene's played flag, the
//    map change to the boss's room). Neither: the game's own rematch, untouched.
//    The map change's params are the rematches' own (like Python's), less the two float arrays a flow patch cannot give
//    (NextPosition, NextStartRot, both [0, 0, 0] in the game's): NEEDS TRYING IN THE GAME.
//
// Pure: the entry, the content module, the tests and tools/diff_doors.ts.

import { linksTo, type Flow, type FlowEvent, type ParamValue } from "./evflread.ts";

/** What the seed maker's consts say of the doors and the bosses (rando_seed.py, read from tables.json by the worker). */
export interface DoorConsts {
  /** DUNGEON_DOORS: a dungeon -> [the overworld map stems with its door, the door's Name there, its way out's Name] */
  readonly doors: Readonly<Record<string, readonly [readonly string[], string, string]>>;
  readonly dest: readonly string[];                                   // ENTRANCE_DEST
  readonly first: Readonly<Record<string, readonly [string, string]>>; // ENTRANCE_FIRST
  readonly actor: string;                                             // ENTRANCE_ACTOR
  /** BOSS_ROOMS: a dungeon -> [its fight's event, the start point in its boss's room, its entry scene's played flag or null] */
  readonly rooms: Readonly<Record<string, readonly [string, string, string | null]>>;
  readonly late: Readonly<Record<string, string>>;                    // BOSS_LATE
  readonly arrive: string;                                            // BOSS_ARRIVE
  readonly request: string;                                           // BOSS_REQUEST
  readonly doorName: string;                                          // BOSS_DOOR_NAME
  readonly doorFrom: string;                                          // BOSS_DOOR_FROM (the rematches' flow)
  readonly template: string;                                          // BOSS_DOOR_TEMPLATE
  readonly tables: readonly string[];                                 // EVENT_TABLES
  readonly jabu: string;                                              // JABU
  readonly jabuFlow: string;                                          // JABU_FLOW
  readonly jabuMouth: readonly (readonly [string, boolean])[];        // JABU_MOUTH
}

/** The doors' and bosses' part of the worker's answer. */
export interface DoorsSeed {
  readonly behind: readonly (readonly [string, string])[];   // a door's dungeon -> the dungeon behind it (every door of the pools)
  readonly fights: readonly (readonly [string, string])[];   // a boss room's dungeon -> the dungeon whose boss is fought there
  readonly flag: string | null;                              // Python's boss_flag (null: no boss moved)
  readonly k: DoorConsts;
}

const pyMap = <T>(x: unknown): [string, T][] => ((x as { m?: [string, T][] })?.m ?? []);

/** The consts from the seed maker's (tables.json's `consts`, PyMaps as {m: [[k, v]...]}). */
export function doorConsts(C: Readonly<Record<string, unknown>>): DoorConsts {
  const need = (k: string): unknown => {
    if (!(k in C)) throw new Error(`the seed maker's consts have no ${k}`);
    return C[k];
  };
  return {
    doors: Object.fromEntries(pyMap<[string[], string, string]>(need("DUNGEON_DOORS"))),
    dest: need("ENTRANCE_DEST") as string[],
    first: Object.fromEntries(pyMap<[string, string]>(need("ENTRANCE_FIRST"))),
    actor: need("ENTRANCE_ACTOR") as string,
    rooms: Object.fromEntries(pyMap<[string, string, string | null]>(need("BOSS_ROOMS"))),
    late: Object.fromEntries(pyMap<string>(need("BOSS_LATE"))),
    arrive: need("BOSS_ARRIVE") as string,
    request: need("BOSS_REQUEST") as string,
    doorName: need("BOSS_DOOR_NAME") as string,
    doorFrom: need("BOSS_DOOR_FROM") as string,
    template: need("BOSS_DOOR_TEMPLATE") as string,
    tables: need("EVENT_TABLES") as string[],
    jabu: need("JABU") as string,
    jabuFlow: need("JABU_FLOW") as string,
    jabuMouth: pyMap<boolean>(need("JABU_MOUTH")),
  };
}

/** The game's rematch entry in DreamBossStage that stands in for each boss room's event of ours (the room's own boss's
 *  rematch; each entry's first event is reached by that entry alone, checked when the seed is made). */
export const HOSTS: Readonly<Record<string, string>> = {
  InsideTheDekuTree: "Rematch_Gohma", DodongoCavern: "Rematch_Dodongo", ForestTemple: "Rematch_PhantomGanon",
  FireTemple: "Rematch_Volvagia", WaterTemple: "Rematch_Morpha", ShadowTemple: "Rematch_Bongobongo", SpiritTemple: "Rematch_Twinrova",
};
/** The mod's flag the entry keeps set while Link is in a dungeon whose boss room leads elsewhere (see the top). */
export const BOSS_ROOMS_FLAG = "BossRooms";

export const mapFile = (stem: string): string => `Banc/${stem}_Static.bcett.byml.zs`;   // (entrance_file)
export const outFile = (dungeon: string): string => mapFile(`${dungeon}/${dungeon}`);   // (entrance_out_file)
/** read.placements' map name of a stem ("KokiriForest/KokiriForest_Child" -> "KokiriForest_Child") */
export const mapOf = (stem: string): string => stem.slice(stem.lastIndexOf("/") + 1);

export type Dyn = Readonly<Record<string, string | boolean>>;
/** A door as read in the game: its placement id and its Dynamic. */
export interface DoorRead { readonly id: string; readonly dyn: Dyn }

/** The doors to read for `behind` (every dungeon of it: its way in by its own door's first map, and its way out):
 *  [map, file, Name]. The first stem's door gives the way in, every stem's door is changed (entrance_files). */
export function doorsToRead(behind: ReadonlyMap<string, string>, k: DoorConsts): [string, string, string][] {
  const out = new Map<string, [string, string, string]>();
  for (const d of behind.keys()) {
    const spec = k.doors[d];
    if (!spec) throw new Error(`no door of ${d}`);
    for (const stem of spec[0]) out.set(`${mapFile(stem)}|${spec[1]}`, [mapOf(stem), mapFile(stem), spec[1]]);
    out.set(`${outFile(d)}|${spec[2]}`, [d, outFile(d), spec[2]]);
  }
  return [...out.values()];
}

/** entrance_dest: the door's ENTRANCE_DEST keys it has, in ENTRANCE_DEST's order. */
export function entranceDest(dyn: Dyn, k: DoorConsts): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (const key of k.dest) if (key in dyn) out[key] = dyn[key];
  return out;
}

/** entrance_way_in: what a door that leads to `dungeon` says (its own door's, and its first scene: ENTRANCE_FIRST). */
export function wayIn(dungeon: string, door: (file: string, name: string) => DoorRead, k: DoorConsts): Record<string, string | boolean> {
  const spec = k.doors[dungeon];
  const dest = entranceDest(door(mapFile(spec[0][0]), spec[1]).dyn, k);
  const first = k.first[dungeon];
  if (first && !("InitEventName" in dest)) { dest.InitEventName = first[0]; dest.InitEventFlag = first[1]; }
  return dest;
}

/** entrance_point: the door's Dynamic with its ENTRANCE_DEST keys `dest`'s (its other keys its own), keys sorted. */
export function entrancePoint(dyn: Dyn, dest: Readonly<Record<string, string | boolean>>, k: DoorConsts): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (const key of Object.keys(dyn)) if (!k.dest.includes(key)) out[key] = dyn[key];
  Object.assign(out, dest);
  return Object.fromEntries(Object.keys(out).sort().map((key) => [key, out[key]]));
}

/** entrance_files: [file, placement id, its new Dynamic] for the dungeons led elsewhere. `door(file, Name)`: the door
 *  as read (throws when not one). Throws on a change that is not one-to-one among DUNGEON_DOORS, as Python. */
export function entranceChanges(behind: ReadonlyMap<string, string>, door: (file: string, name: string) => DoorRead, k: DoorConsts): [string, string, Record<string, string | boolean>, Record<string, string | boolean>][] {
  const keys = [...behind.keys()], values = new Set(behind.values());
  if (keys.length !== values.size || !keys.every((d) => values.has(d)) || !keys.every((d) => k.doors[d])) {
    throw new Error(`not a one-to-one change among the dungeons with a door: ${JSON.stringify([...behind])}`);
  }
  const inn = new Map(keys.map((d) => [d, wayIn(d, door, k)] as const));
  const out = new Map(keys.map((d) => [d, entranceDest(door(outFile(d), k.doors[d][2]).dyn, k)] as const));
  // (by file and id: a later change of one door is on the earlier's; with the door's own ENTRANCE_DEST keys, `was`)
  const files = new Map<string, [string, string, Record<string, string | boolean>, Record<string, string | boolean>]>();
  const now = (file: string, name: string): DoorRead => {
    const was = door(file, name), got = files.get(`${file}|${was.id}`);
    return got ? { id: was.id, dyn: got[2] } : was;
  };
  for (const [d, dungeon] of behind) {
    if (d === dungeon) continue;
    for (const stem of k.doors[d][0]) {
      const at = now(mapFile(stem), k.doors[d][1]);
      files.set(`${mapFile(stem)}|${at.id}`, [mapFile(stem), at.id, entrancePoint(at.dyn, inn.get(dungeon)!, k), entranceDest(door(mapFile(stem), k.doors[d][1]).dyn, k)]);
    }
    const at = now(outFile(dungeon), k.doors[dungeon][2]);
    files.set(`${outFile(dungeon)}|${at.id}`, [outFile(dungeon), at.id, entrancePoint(at.dyn, out.get(d)!, k), entranceDest(door(outFile(dungeon), k.doors[dungeon][2]).dyn, k)]);
  }
  return [...files.values()];
}

/** The one door named `name` among a map file's placements of ENTRANCE_ACTOR, as read.placements gives them. */
export function pickDoor(places: readonly { id: string; actor: string; file: string; name?: string; params: unknown }[], file: string, name: string, k: DoorConsts): DoorRead {
  const found = places.filter((p) => p.file === file && p.actor === k.actor && p.name === name && p.params && typeof p.params === "object");
  if (found.length !== 1) throw new Error(`${found.length} doors named ${name} in ${file}, not 1`);
  const dyn: Record<string, string | boolean> = {};
  for (const [key, v] of Object.entries(found[0].params as Record<string, unknown>)) {
    if (typeof v !== "string" && typeof v !== "boolean") throw new Error(`${file} ${name}: its ${key} is ${JSON.stringify(v)}, not text or a truth value`);
    dyn[key] = v;
  }
  return { id: found[0].id, dyn };
}

// ---- Jabu-Jabu's swallow ----

/** The swallow's map change in Get_StoneOfWater (Python: exactly one EventReserveBancChange to his belly). */
export function swallowEvent(flow: Flow, k: DoorConsts): FlowEvent {
  const found = flow.events.filter((e) => e.kind === 0 && e.does === "EventReserveBancChange" && e.params?.NextBanc === k.jabu);
  if (found.length !== 1) throw new Error(`${found.length} map changes to Jabu-Jabu's belly in the flow, not 1`);
  if (found[0].odd.length) throw new Error(`the swallow's params ${found[0].odd.join(", ")} are of a kind not copied here`);
  return found[0];
}

/** A flow action's params as a flow patch takes them: bools, numbers and texts; an array, which it cannot give, left out
 *  (said in `dropped`). */
export function plainParams(p: Readonly<Record<string, ParamValue>>): { params: Record<string, string | number | boolean>; dropped: string[] } {
  const params: Record<string, string | number | boolean> = {}, dropped: string[] = [];
  for (const [key, v] of Object.entries(p)) {
    if (Array.isArray(v)) dropped.push(`${key}=${JSON.stringify(v)}`);
    else params[key] = v;
  }
  return { params, dropped };
}

/** jabu_swallow as a flow patch: before the swallow (`ev`), RaceOn (always set) going to a map change where `dest` (the
 *  dungeon behind his door's way in) says, then on to the swallow's own next. */
export function swallowOps(ev: FlowEvent, dest: Readonly<Record<string, string | boolean>>, alwaysOn: string): unknown[] {
  const boot = dest.InitEventName ?? dest.NextEventName;
  if (typeof boot !== "string" || typeof dest.NextBancParamNameChild !== "string" || typeof dest.NextStartPosName !== "string") {
    throw new Error("the door's fields name no map, start point or event");
  }
  const { params } = plainParams(ev.params ?? {});
  Object.assign(params, { NextBanc: dest.NextBancParamNameChild, NextStartPos: dest.NextStartPosName, BootEventName: boot });
  return [
    { op: "action", id: "JabuSwallow", actor: ev.actor, action: ev.does, params, ...(ev.next ? { next: ev.next } : {}) },
    { op: "branch", id: "JabuSwallowIf", before: ev.name, flag: alwaysOn, then: "JabuSwallow" },
  ];
}

// ---- the bosses ----

/** The consts the boss rooms' declarations need (kept in the plan, its rooms and late events only the moved rooms'). */
export type BossConsts = Pick<DoorConsts, "rooms" | "late" | "arrive" | "tables" | "template" | "doorName" | "doorFrom">;

export const bossEvent = (k: Pick<DoorConsts, "doorName">, room: string): string => `${k.doorName}_${room}`;   // (boss_door_event)

/** The moved rooms (boss_files' `moved`), sorted as Python's flow numbers them. Throws on a change that is not one-to-one
 *  among BOSS_ROOMS, or a room with no host. */
export function movedRooms(fights: ReadonlyMap<string, string>, k: DoorConsts): [string, string][] {
  const keys = [...fights.keys()], values = new Set(fights.values());
  if (keys.length !== values.size || !keys.every((d) => values.has(d)) || !keys.every((d) => k.rooms[d])) {
    throw new Error(`not a one-to-one change among the bosses with a room to lead to: ${JSON.stringify([...fights])}`);
  }
  const moved = [...fights].filter(([d, b]) => d !== b).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  for (const [d] of moved) if (!HOSTS[d]) throw new Error(`no rematch stands in for ${d}'s room`);
  return moved;
}

/** boss_room_request: the one request of the room's fight in the dungeon's _Static file. */
export function pickRequest(places: readonly { id: string; actor: string; file: string; params: unknown }[], room: string, k: DoorConsts): string {
  const fight = k.rooms[room][0];
  const found = places.filter((p) => p.file === outFile(room) && p.actor === k.request && (p.params as Record<string, unknown> | null)?.RequestEventName === fight);
  if (found.length !== 1) throw new Error(`${found.length} requests of ${fight} in ${room}'s map, not 1`);
  return found[0].id;
}

/** boss_event_rows as rows patches: [table, ops] (the analyzed table second, as EVENT_TABLES). The template's row has
 *  the rematches' flow already: only its entry point is the room's host. The analyzed row keeps the template's
 *  SubFlowList (`_templateHasSubFlows`, whether it has one, no longer changes the rows): Python empties it, its own flow
 *  having no subflow, but these rows play the whole rematches' flow, whose subflows' files the event needs. Emptied, the
 *  room's request played a one-frame scene over and over and never reached its checks (the game, w2d7-w2d10); kept,
 *  Link was sent on to the boss behind the room (w2d11). */
export function bossRows(moved: readonly (readonly [string, string])[], k: BossConsts, _templateHasSubFlows: boolean): [string, unknown[]][] {
  const names = moved.map(([d]) => d);
  return [
    [k.tables[0], names.map((d) => ({ op: "add", key: bossEvent(k, d), from: k.template, set: { EntryPointName: HOSTS[d] } }))],
    [k.tables[1], names.map((d) => {
      const set: Record<string, unknown> = {};
      if (k.late[d]) set.ChildEventList = [k.late[d]];
      return { op: "add", key: bossEvent(k, d), from: k.template, ...(Object.keys(set).length ? { set } : {}) };
    })],
  ];
}

/** The rematches' map change boss_door_flow copies (the first EventReserveBancChange with a BootEventName), and each host
 *  entry's first event (reached by that entry alone). */
export function bossFlowFacts(flow: Flow, moved: readonly (readonly [string, string])[], own: (name: string) => boolean = () => false): { like: Record<string, ParamValue>; firsts: Record<string, string> } {
  const like = flow.events.find((e) => e.kind === 0 && e.does === "EventReserveBancChange" && e.actor === "GameSystemActor" && e.params && "BootEventName" in e.params);
  if (!like?.params) throw new Error("the rematches' flow has no map change of the GameSystemActor");
  if (like.odd.length) throw new Error(`the rematches' map change's params ${like.odd.join(", ")} are of a kind not copied here`);
  if (!flow.events.some((e) => e.actor === "GameDataActor" && e.does === "EventQueryIsGameDataBool")) throw new Error("the rematches' flow has no GameDataActor that asks a flag");
  const firsts: Record<string, string> = {};
  for (const [d] of moved) {
    let first = flow.entries.get(HOSTS[d]);
    if (!first) throw new Error(`the rematches' flow has no entry ${HOSTS[d]}`);
    // (the served flow, with the seed in force's checks of this mod before it: their clear side, to the game's own)
    for (let n = 0; n < 8 && own(first); n++) first = flow.byName.get(first)?.cases.get(1) ?? first;
    if (own(first)) throw new Error(`${HOSTS[d]}'s first event is past this mod's own`);
    const from = linksTo(flow, first);
    if (from.length !== 1) throw new Error(`${HOSTS[d]}'s first event ${first} is reached from ${from.join(", ")}`);
    firsts[d] = first;
  }
  return { like: { ...like.params }, firsts };
}

/** boss_door_flow as a flow patch on the rematches' flow (see the top): per moved room, numbered as Python's. */
export function bossOps(moved: readonly (readonly [string, string])[], k: BossConsts, flag: string, like: Readonly<Record<string, ParamValue>>, firsts: Readonly<Record<string, string>>, roomsFlag: string): unknown[] {
  const ops: unknown[] = [];
  const put = (id: string, name: string, value: boolean, next?: string): unknown => ({
    op: "action", id, actor: "GameDataActor", action: "EventTriggerSetGameDataBool", params: { Value: value, Index: -1, GameDataName: name }, ...(next ? { next } : {}),
  });
  moved.forEach(([door, boss], n) => {
    const [fight, start, seen] = k.rooms[boss];
    const { params } = plainParams(like);
    Object.assign(params, { NextBanc: boss, NextStartPos: start, BootEventName: k.late[boss] ? k.arrive : fight });
    ops.push({ op: "action", id: `B${n}Go`, actor: "GameSystemActor", action: "EventReserveBancChange", params });
    let go = `B${n}Go`;
    if (seen) { ops.push(put(`B${n}Seen`, seen, true, go)); go = `B${n}Seen`; }
    ops.push(put(`B${n}Sent`, flag, true, go));                           // (walked in: off to the boss's room)
    let late: string | undefined;
    if (k.late[door]) {                                                    // (sent here: the room's fight's event)
      ops.push({ op: "action", id: `B${n}Fight`, actor: "EventSystemActor", action: "EventTransition",
        params: { IsWaitEnd: true, SpecialEventActionType: 1, FadeInTypeEventEnd: 2, EventName: k.late[door] } });
      late = `B${n}Fight`;
    }
    ops.push(put(`B${n}Here`, flag, false, late));                         // (just sent here: the fight is this room's)
    ops.push({ op: "branch", id: `B${n}IfHere`, before: firsts[door], flag, then: `B${n}Here` });
    ops.push({ op: "branch", id: `B${n}IfWalk`, before: firsts[door], flag: `:${roomsFlag}`, then: `B${n}Sent` });
  });
  return ops;
}

// ---- the plan's part, and what the content module declares from it ----

/** The plan's doors and bosses (plan.dr) as kept in the restart settings: as small as they go (the plan's parts are
 *  few), made whole again by `expandDoors`. */
export interface DoorsPlan {
  /** the doors moved, [door's dungeon, the dungeon behind it], and the boss rooms moved, [room's dungeon, boss's] */
  readonly dm: readonly (readonly [string, string])[];
  readonly bm: readonly (readonly [string, string])[];
  /** the map files named by `p`, as their stems (mapFile) */
  readonly f: readonly string[];
  /** ENTRANCE_DEST; the doors' values, each once (`v`); and each door's ENTRANCE_DEST values in its order, as indexes
   *  into `v` (-1: the door has no such key) */
  readonly dk: readonly string[];
  readonly v: readonly (string | boolean)[];
  readonly d: readonly (readonly number[])[];
  /** each door set: [file (in f), placement id, its keys not ENTRANCE_DEST's as pairs of indexes (the key in `ok`, its
   *  value in `v`), its new ENTRANCE_DEST (in d), its own (in d)] */
  readonly ok: readonly string[];
  readonly p: readonly (readonly [number, string, readonly number[], number, number])[];
  /** the boss rooms' requests' ids, as bm */
  readonly r: readonly string[];
  /** the boss doors' flag (Python's boss_flag) */
  readonly bf: string | null;
  /** the bosses' consts, the analyzed template row's SubFlowList, the rematches' map change's params (once), each moved
   *  room's host's first event (as bm); null: no boss room moved */
  readonly b: { readonly k: BossConsts; readonly sub: boolean; readonly like: Readonly<Record<string, string | number | boolean>>; readonly first: readonly string[]; readonly tw?: 1 } | null;
  /** Jabu-Jabu's swallow: [flow, ops] */
  readonly j: readonly [string, readonly unknown[]] | null;
}

/** The doors and bosses made whole: what the content module declares and the check reads back. */
export interface DoorsFull {
  readonly dm: readonly (readonly [string, string])[];
  readonly bm: readonly (readonly [string, string])[];
  /** placements' Dynamic set: [file, id, Dynamic, the door's own ENTRANCE_DEST keys] */
  readonly p: readonly (readonly [string, string, Dyn, Dyn])[];
  /** boss rooms' requests: [file, id, the event asked] */
  readonly r: readonly (readonly [string, string, string])[];
  /** rows patches [table, ops], flow patches [flow, ops] */
  readonly w: readonly (readonly [string, readonly unknown[]])[];
  readonly o: readonly (readonly [string, readonly unknown[]])[];
  readonly bf: string | null;
}

/** The plan's part made whole (the rows and the boss rooms' flow ops made again from what it keeps). */
export function expandDoors(dr: DoorsPlan): DoorsFull {
  const dest = (i: number): Dyn => {
    const out: Record<string, string | boolean> = {};
    dr.d[i].forEach((v, n) => { if (v >= 0) out[dr.dk[n]] = dr.v[v]; });
    return out;
  };
  const p = dr.p.map(([f, id, own, now, was]) => {
    const all: Record<string, string | boolean> = {};
    for (let n = 0; n < own.length; n += 2) all[dr.ok[own[n]]] = dr.v[own[n + 1]];
    Object.assign(all, dest(now));
    return [mapFile(dr.f[f]), id, Object.fromEntries(Object.keys(all).sort().map((x) => [x, all[x]])), dest(was)] as const;
  });
  const o: [string, readonly unknown[]][] = [];
  if (dr.j) o.push([dr.j[0], dr.j[1]]);
  let r: [string, string, string][] = [], w: [string, unknown[]][] = [];
  if (dr.b) {
    const b = dr.b;
    r = dr.bm.map(([room], n) => [outFile(room), dr.r[n], bossEvent(b.k, room)]);
    w = bossRows(dr.bm, b.k, b.sub);
    const firsts = Object.fromEntries(dr.bm.map(([room], n) => [room, b.first[n]]));
    const ops = bossOps(dr.bm, b.k, dr.bf!, b.like, firsts, BOSS_ROOMS_FLAG);
    o.push([b.k.doorFrom, ops]);
    if (b.tw) o.push([twinOf(b.k.doorFrom), ops]);   // (the twin, the file the game plays: the same checks)
  }
  return { dm: dr.dm, bm: dr.bm, p, r, w, o, bf: dr.bf };
}

/** How many declarations the content module makes for it: a placements patch a file, a change a request, a patch a table
 *  and a flow, and the BossRooms flag. */
export function doorDeclarations(dr: DoorsPlan | undefined): number {
  if (!dr) return 0;
  return new Set(dr.p.map(([f]) => f)).size + dr.r.length + (dr.b ? 2 + 1 + 1 + (dr.b.tw ? 1 : 0) : 0) + (dr.j ? 1 : 0);
}

/** The placements patches: one a file, each door's Dynamic set whole by its hash. */
export function placementPatches(dr: DoorsFull): { target: string; description: string; placements: unknown[] }[] {
  const by = new Map<string, unknown[]>();
  for (const [file, id, dyn] of dr.p) {
    const list = by.get(file) ?? [];
    list.push({ op: "set", hash: `0x${id}`, path: "Dynamic", value: dyn });
    by.set(file, list);
  }
  return [...by].map(([target, placements]) => ({ target, description: "Willow Woods: dungeon entrances", placements }));
}

// ---- in play: the boss doors' flag (as the willow-woods mod's bosses.ts keeps it) ----

/** Whether `map` (a map's name, as state().map) is in a dungeon's folder: the dungeon's own map or one named after it. */
export const inDungeon = (map: string | null, dungeon: string): boolean => !!map && (map === dungeon || map.startsWith(`${dungeon}_`));

/** Sent here by a boss room (its map changed with the flag set): the load came from a moved room's dungeon into the
 *  dungeon of the boss fought from it. */
export function sentHere(fromMap: string | null, map: string | null, flag: boolean, moved: readonly (readonly [string, string])[]): string | null {
  if (!flag) return null;
  const d = moved.find(([room, boss]) => inDungeon(fromMap, room) && inDungeon(map, boss));
  return d ? d[1] : null;
}

/** Gohma's room's shut-in flag, set when Link is sent there (bosses.ts SHUT_IN, bug 228). */
export const SHUT_IN: Readonly<Record<string, string>> = { InsideTheDekuTree: "InsideTheDekuTree_BossArea_ShutIn" };

/** A placement as read.placements gives it (the part used here). */
export interface Place { readonly id: string; readonly actor: string; readonly file: string; readonly name?: string; readonly params: unknown }

/** What the entry reads in the game for a seed's doors and bosses: the maps' placements of ENTRANCE_ACTOR and BOSS_REQUEST
 *  (`places`), the rematches' flow and Get_StoneOfWater (each only when needed), and whether the analyzed table's template
 *  row has a SubFlowList. */
export interface DoorFacts {
  readonly places: readonly Place[];
  readonly bossFlow: Flow | null;
  /** the rematches' flow's twin (twinOf) as served; null or left out: the game has none */
  readonly bossTwin?: Flow | null;
  readonly jabuFlow: Flow | null;
  readonly templateHasSubFlows: boolean;
}

/** A flow's twin, `<name>.110.bfevfl.zs`: the file a later version of the game added for some flows (the rematches'
 *  DreamBossStage among them), and the one the game plays (seen in the game, w2d7-w2d8: the first file patched alone,
 *  a moved boss room's request played the game's own rematch). Way 1 writes both with the same change (rando_seed.py
 *  FLOW_TWIN). */
export const twinOf = (flowFile: string): string => flowFile.replace(/\.bfevfl\.zs$/, ".110.bfevfl.zs");

/** The maps the entry reads for a seed (read.placements' names, with the actor kept), and the flows it loads (the
 *  rematches' twin when the game has it). */
export function factsToRead(ds: DoorsSeed): { maps: [string, string][]; bossFlow: string | null; bossTwin: string | null; jabuFlow: string | null } {
  const k = ds.k, behind = new Map(ds.behind.map(([a, b]) => [a, b] as [string, string]));
  const moving = [...behind].some(([a, b]) => a !== b);
  const maps = new Map<string, [string, string]>();
  if (moving) for (const [map] of doorsToRead(behind, k)) maps.set(`${map}|${k.actor}`, [map, k.actor]);
  const moved = movedRooms(new Map(ds.fights.map(([a, b]) => [a, b] as [string, string])), k);
  for (const [room] of moved) maps.set(`${room}|${k.request}`, [room, k.request]);
  return { maps: [...maps.values()], bossFlow: moved.length ? k.doorFrom : null, bossTwin: moved.length ? twinOf(k.doorFrom) : null, jabuFlow: (behind.get(k.jabu) ?? k.jabu) !== k.jabu ? k.jabuFlow : null };
}

/** The plan's doors and bosses from the seed's and what was read (null: nothing moved). `alwaysOn`: the branch flag that is
 *  always set (`:RaceOn`). Throws as Python's file-making stops ("Nothing written"). */
export function doorsPlan(ds: DoorsSeed, f: DoorFacts, alwaysOn: string, own: (name: string) => boolean = () => false): DoorsPlan | null {
  const k = ds.k, behind = new Map(ds.behind.map(([a, b]) => [a, b] as [string, string]));
  const dm = [...behind].filter(([a, b]) => a !== b);
  const moved = movedRooms(new Map(ds.fights.map(([a, b]) => [a, b] as [string, string])), k);
  if (!dm.length && !moved.length) return null;
  const door = (file: string, name: string): DoorRead => pickDoor(f.places, file, name, k);
  // the doors: their files and ENTRANCE_DEST values each once
  const files: string[] = [], keys: string[] = [], values: (string | boolean)[] = [], dests: number[][] = [], seen = new Map<string, number>();
  const fileAt = (file: string): number => {
    const stem = file.replace(/^Banc\//, "").replace(/_Static\.bcett\.byml\.zs$/, "");
    if (mapFile(stem) !== file) throw new Error(`not a map's _Static file: ${file}`);
    let i = files.indexOf(stem);
    if (i < 0) { i = files.length; files.push(stem); }
    return i;
  };
  const valueAt = (v: string | boolean): number => { let i = values.indexOf(v); if (i < 0) { i = values.length; values.push(v); } return i; };
  const destAt = (dyn: Dyn): number => {
    const row = k.dest.map((x) => (x in dyn ? valueAt(dyn[x]) : -1)), key = JSON.stringify(row);
    let i = seen.get(key);
    if (i === undefined) { i = dests.length; dests.push(row); seen.set(key, i); }
    return i;
  };
  const p = (dm.length ? entranceChanges(behind, door, k) : []).map(([file, id, dyn, was]) => {
    const mine: number[] = [];
    for (const [x, v] of Object.entries(dyn)) {
      if (k.dest.includes(x)) continue;
      let i = keys.indexOf(x);
      if (i < 0) { i = keys.length; keys.push(x); }
      mine.push(i, valueAt(v));
    }
    return [fileAt(file), id, mine, destAt(entranceDest(dyn, k)), destAt(was)] as const;
  });
  let j: [string, unknown[]] | null = null;
  if ((behind.get(k.jabu) ?? k.jabu) !== k.jabu) {
    if (!f.jabuFlow) throw new Error("Jabu-Jabu's flow was not read");
    j = [k.jabuFlow, swallowOps(swallowEvent(f.jabuFlow, k), wayIn(behind.get(k.jabu)!, door, k), alwaysOn)];
  }
  let b: DoorsPlan["b"] = null, r: string[] = [], bf: string | null = null;
  if (moved.length) {
    if (!ds.flag) throw new Error("no flag for the boss doors");
    if (!f.bossFlow) throw new Error("the rematches' flow was not read");
    bf = ds.flag;
    r = moved.map(([room]) => pickRequest(f.places, room, k));
    const { like, firsts } = bossFlowFacts(f.bossFlow, moved, own);
    if (f.bossTwin) {   // (its checks are the flow's: the same events must be there)
      const t = bossFlowFacts(f.bossTwin, moved, own);
      if (JSON.stringify(t.firsts) !== JSON.stringify(firsts) || JSON.stringify(plainParams(t.like).params) !== JSON.stringify(plainParams(like).params)) {
        throw new Error(`the rematches' flow's twin is not the flow: its hosts' first events ${JSON.stringify(t.firsts)}, the flow's ${JSON.stringify(firsts)}`);
      }
    }
    const bosses = new Set(moved.map(([, boss]) => boss)), rooms = new Set(moved.map(([room]) => room));
    const bk: BossConsts = {
      rooms: Object.fromEntries(Object.entries(k.rooms).filter(([d]) => bosses.has(d))),
      late: Object.fromEntries(Object.entries(k.late).filter(([d]) => bosses.has(d) || rooms.has(d))),
      arrive: k.arrive, tables: k.tables, template: k.template, doorName: k.doorName, doorFrom: k.doorFrom,
    };
    b = { k: bk, sub: f.templateHasSubFlows, like: plainParams(like).params, first: moved.map(([room]) => firsts[room]), ...(f.bossTwin ? { tw: 1 as const } : {}) };
  }
  return { dm, bm: moved, f: files, dk: k.dest, ok: keys, v: values, d: dests, p, r, bf, b, j };
}

/** The starting flags a seed adds (JABU_MOUTH: another dungeon behind Jabu-Jabu's door). */
export function doorStartFlags(ds: DoorsSeed | undefined): Record<string, boolean> {
  if (!ds) return {};
  const behind = new Map(ds.behind.map(([a, b]) => [a, b] as [string, string]));
  return (behind.get(ds.k.jabu) ?? ds.k.jabu) !== ds.k.jabu ? Object.fromEntries(ds.k.jabuMouth) : {};
}

/** The placements as the game has them, from those read with a seed in force (`applied`, its plan's doors and requests):
 *  a door it set has its own ENTRANCE_DEST keys again, a request asking its event the fight's (so a seed number makes the
 *  same seed whatever seed is in force). */
export function unapplied(places: readonly Place[], applied: DoorsPlan | undefined, k: DoorConsts): Place[] {
  if (!applied) return [...places];
  const full = expandDoors(applied);
  const was = new Map<string, Dyn>(full.p.map(([file, id, , w]) => [`${file}|${id}`, w]));
  const asked = new Map<string, string>(full.r.map(([file, id, ev]) => [`${file}|${id}`, ev]));
  return places.map((p) => {
    const key = `${p.file}|${p.id}`, w = was.get(key), ev = asked.get(key);
    const params = p.params as Record<string, unknown>;
    if (w) {
      const own: Record<string, unknown> = {};
      for (const [x, v] of Object.entries(params)) if (!k.dest.includes(x)) own[x] = v;
      return { ...p, params: { ...own, ...w } };
    }
    if (ev && params?.RequestEventName === ev) {
      const room = Object.keys(k.rooms).find((d) => bossEvent(k, d) === ev);
      if (room) return { ...p, params: { ...params, RequestEventName: k.rooms[room][0] } };
    }
    return p;
  });
}
