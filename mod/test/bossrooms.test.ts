// Bug 621: with Shuffle bosses a boss room must go on leading to the boss behind it after its OWN boss is beaten. In the
// fake game: made-up requests and flows (no game data), the plan's flow ops applied to them and PLAYED, on a model of
// what the game's own files do with a boss room (read 2026-12-23 in the room's logic files, names only):
//  - a room's fight request is an actor its room's logic drives, and the logic takes it away by the room's OWN boss:
//    when he is beaten (the Deku Tree, Dodongo's Cavern), as soon as he was met (the Forest, Fire, Shadow and Spirit
//    Temples), never (the Water Temple);
//  - a room whose boss is beaten has its blue warp, whose request nothing takes away; all seven warps are entries of one
//    flow, and each asks one question of its own to tell its first ride (the reward's scenes) from a later one;
//  - a room whose boss was met and not beaten starts his fight by itself when Link walks in (no request).
// What this cannot show: that the game's files are as the model says, that the game takes the flow patch, and anything
// of the fights, scenes and loads themselves. Those are the game's to show (bug 621's notes have the steps).

import type { FakeGame, Tests } from "longshot/testing";
import { startBossDoors } from "../src/bossdoors.ts";
import { goHome, goingFolder, startGoThere } from "../src/goto.ts";
import { inForce } from "./progressive.test.ts";
import tables from "../data/tables.json" with { type: "json" };
import type { Flow, FlowEvent } from "../src/evflread.ts";
import * as doors from "../src/doors.ts";
import {
  BOSS_FLAGS, BOSS_WON, HOSTS, WARPS, WARP_FLOW as MOD_WARP_FLOW, bossEvent, doorConsts, doorDeclarations, doorsPlan, expandDoors, factsToRead, outFile,
  roomFlags, type DoorsPlan, type DoorsSeed, type Place,
} from "../src/doors.ts";

const K = doorConsts((tables as { consts: Record<string, unknown> }).consts);
const ROOMS = Object.keys(HOSTS).filter((d) => K.rooms[d]);

// ---- the game's side of the model, written out here (not the mod's tables) ----

/** each room's blue warp: its entry in the warps' flow, and the question that entry asks to know its first ride is over */
const WARP: Record<string, [string, string]> = {
  InsideTheDekuTree: ["BossArea_WarpIn", "Get_StoneOfForest_IsCompleted_Exp"],
  DodongoCavern: ["Get_StoneOfFire_EscapeDungeon", "Get_StoneOfFire_IsAfter_EscapeDungeon_Exp"],
  ForestTemple: ["ForestTemple_SageOfForest_EscapeFromTemple", "SageOfForest_IsCompleted_Exp"],
  FireTemple: ["SageOfFire_ClearEvent", "SageOfFire_IsCompleted_Exp"],
  WaterTemple: ["SageOfWater_ClearEvent", "SageOfWater_IsCompleted_Exp"],
  ShadowTemple: ["ShadowTemple_BossArea_WarpIn", "SageOfShadow_IsCompleted_Exp"],
  SpiritTemple: ["SageOfSpirit_Clear", "SageOfSpirit_IsCompleted_Exp"],
};
/** what each room's logic makes its Heart Container by: its boss is beaten */
const WON: Record<string, string> = {
  InsideTheDekuTree: "Gohma_DefeatBoss", DodongoCavern: "DodongoCavern_BossGroundChange", ForestTemple: "SageOfForest_IsAfter_Step08_Exp",
  FireTemple: "FireTemple_BossGroundChange", WaterTemple: "SageOfWater_IsAfter_Step07_2_Exp",
  ShadowTemple: "SageOfShadow_IsAfter_DefeatBoss_Exp", SpiritTemple: "SageOfSpirit_IsAfter_Step09_01_Exp",
};
/** when each room's logic takes its fight request away */
const REQUEST_GONE: Record<string, "beaten" | "met" | "never"> = {
  InsideTheDekuTree: "beaten", DodongoCavern: "beaten", ForestTemple: "met", FireTemple: "met", WaterTemple: "never",
  ShadowTemple: "met", SpiritTemple: "met",
};
const WARP_FLOW = "Event/EventFlow/Dm_SY_BancChange_EscapeDungeon.bfevfl.zs";
const FLAG = "HavePlayedGetEvent.Test_Flag";

const ev = (name: string, o: Partial<FlowEvent> = {}): FlowEvent => ({ name, kind: 0, actor: null, does: null, params: null, next: null, cases: new Map(), odd: [], ...o });
const flow = (events: FlowEvent[], entries: [string, string][]): Flow => ({ events, byName: new Map(events.map((e) => [e.name, e])), entries: new Map(entries) });
/** the rematches' flow: each host entry's first event (the game's own rematch), one map change to copy */
const bossFlow = (): Flow => flow([
  ...Object.values(HOSTS).map((h) => ev(`First_${h}`, { actor: "EventSystemActor", does: "Wait" })),
  ev("Change", { actor: "GameSystemActor", does: "EventReserveBancChange",
    params: { NextBanc: "GohmaStage", NextStartPos: "Start", IsWaitEnd: true, NextPosition: [0, 0, 0], NextStartRot: [0, 0, 0], FadePattern: 0, BootEventName: "Rematch" } }),
  ev("Asked", { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool", cases: new Map([[0, "Change"], [1, "Change"]]) }),
], [...Object.values(HOSTS).map((h) => [h, `First_${h}`] as [string, string]), ["Other", "Asked"]]);
/** the warps' flow: each room's warp's entry and its first event (the game's own warp), and what the rematches' has */
const warpFlow = (): Flow => flow([
  ...ROOMS.map((d) => ev(`Warp_${d}`, { actor: "EventSystemActor", does: "Wait" })),
  ev("Out", { actor: "GameSystemActor", does: "EventReserveBancChange", params: { NextBanc: "Outside", NextStartPos: "Front", BootEventName: "Complete" } }),
  ev("Told", { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool", cases: new Map([[0, "Out"], [1, "Out"]]) }),
], [...ROOMS.map((d) => [WARP[d][0], `Warp_${d}`] as [string, string]), ["Elsewhere", "Told"]]);

function places(): Place[] {
  let n = 0;
  return Object.keys(K.rooms).map((room) => ({ id: (++n).toString(16).padStart(16, "0"), actor: K.request, file: outFile(room), params: { RequestEventName: K.rooms[room][0] } }));
}
/** a seed whose boss rooms lead round `ring` (each to the next), every other room and every door its own */
function seed(ring: readonly string[]): DoorsSeed {
  const fights = Object.keys(K.rooms).map((d) => [d, ring.includes(d) ? ring[(ring.indexOf(d) + 1) % ring.length] : d] as const);
  return { behind: Object.keys(K.doors).map((d) => [d, d] as const), fights, flag: ring.length > 1 ? FLAG : null, k: K };
}
function planOf(ds: DoorsSeed): DoorsPlan | null {
  return doorsPlan(ds, { places: places(), bossFlow: bossFlow(), warpFlow: warpFlow(), jabuFlow: null, templateHasSubFlows: true }, ":RaceOn");
}

// ---- a flow with a patch's ops applied, and played ----

type Op = { op: string; id: string; actor?: string; action?: string; params?: Record<string, unknown>; next?: string; before?: string; flag?: string; then?: string };
/** `f` with `ops` as Longshot applies them: an action a new event; a branch a new check, what went to `before` going to it */
function patched(f: Flow, ops: readonly unknown[]): Flow {
  const events = f.events.map((e) => ({ ...e, cases: new Map(e.cases) })), entries = new Map(f.entries);
  for (const op of ops as Op[]) {
    if (op.op === "action") events.push({ ...ev(op.id, { actor: op.actor!, does: op.action!, params: (op.params ?? {}) as FlowEvent["params"], next: op.next ?? null }), cases: new Map() });
    else if (op.op === "branch") {
      if (!events.some((e) => e.name === op.before)) throw new Error(`no event ${op.before} to check before`);
      for (const e of events) {
        if (e.next === op.before) e.next = op.id;
        for (const [c, to] of e.cases) if (to === op.before) e.cases.set(c, op.id);
      }
      for (const [name, first] of entries) if (first === op.before) entries.set(name, op.id);
      events.push({ ...ev(op.id, { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool", params: { GameDataName: op.flag! } }), cases: new Map([[0, op.then!], [1, op.before!]]) });
    } else throw new Error(`an op of a kind not played here: ${op.op}`);
  }
  return flow(events, [...entries]);
}
type Played = { go: string; start: unknown; boot: unknown } | { play: string } | { game: string } | { end: true };
/** an entry played: the flags it sets are set in `flags`; it ends at a map change, another event, one of the game's own
 *  events, or with nothing more to do */
function play(f: Flow, own: ReadonlySet<string>, entry: string, flags: Map<string, boolean>): Played {
  let at = f.entries.get(entry);
  for (let n = 0; n < 50 && at; n++) {
    if (!own.has(at)) return { game: at };
    const e = f.byName.get(at)!;
    if (e.kind === 1) { at = e.cases.get(flags.get(String(e.params!.GameDataName)) ? 0 : 1); continue; }
    if (e.does === "EventTriggerSetGameDataBool") flags.set(String(e.params!.GameDataName), e.params!.Value === true);
    else if (e.does === "EventReserveBancChange") return { go: String(e.params!.NextBanc), start: e.params!.NextStartPos, boot: e.params!.BootEventName };
    else if (e.does === "EventTransition") return { play: String(e.params!.EventName) };
    else throw new Error(`an action not played here: ${e.does}`);
    if (!e.next) return { end: true };
    at = e.next;
  }
  throw new Error(`${entry} did not end`);
}

// ---- the model of a save ----

class Save {
  readonly beaten = new Set<string>();
  readonly met = new Set<string>();
  readonly rode = new Set<string>();        // (each boss's warp's first ride, the reward's scenes: once)
  readonly log: string[] = [];
  private readonly flags = new Map<string, boolean>();
  private readonly boss: Flow; private readonly warps: Flow; private readonly bossOwn: Set<string>; private readonly warpOwn: Set<string>;
  private readonly moved: readonly (readonly [string, string])[];
  constructor(private readonly ds: DoorsSeed, private readonly unknown = false) {
    const part = planOf(ds);
    const dr = part ? expandDoors(part) : null;
    const ops = new Map((dr?.o ?? []).map(([t, o]) => [t, o] as const));
    this.moved = dr?.bm ?? [];
    this.boss = patched(bossFlow(), ops.get(K.doorFrom) ?? []);
    this.warps = patched(warpFlow(), ops.get(WARP_FLOW) ?? []);
    this.bossOwn = new Set((ops.get(K.doorFrom) ?? []).map((o) => (o as Op).id));
    this.warpOwn = new Set((ops.get(WARP_FLOW) ?? []).map((o) => (o as Op).id));
    this.asks = new Map((dr?.r ?? []).map(([file, , event]) => [file, event] as const));
  }
  private readonly asks: Map<string, string>;
  /** a game's flag or question, as flags.get and flags.evaluate would answer */
  private is = (name: string): boolean | null => {
    if (this.unknown) return null;
    for (const d of ROOMS) { if (name === WON[d]) return this.beaten.has(d); if (name === WARP[d][1]) return this.rode.has(d); }
    throw new Error(`the mod asks ${name}, which this model does not know`);
  };
  /** the entry's frame in `map`: the mod's flags kept (src/bossdoors.ts) */
  private frame(map: string): void {
    const now: Record<string, boolean> = { ...roomFlags(map, this.moved, this.is) };
    for (const [flag, key] of [["BossRooms", "rooms"], ["BossBack", "back"], ["BossOwn", "own"], ["BossQuiet", "quiet"], ["BossWarps", "warps"], ["BossWarpBack", "warpBack"]]) {
      this.flags.set(`:${flag}`, now[key] === true);
    }
  }
  private requestGone(room: string): boolean {
    return REQUEST_GONE[room] === "beaten" ? this.beaten.has(room) : REQUEST_GONE[room] === "met" ? this.met.has(room) : false;
  }
  /** Link walks into `room`'s boss's room. `leave`: after a fight he leaves the room another way, its warp not ridden.
   *  Returns what happened, in words. */
  enter(room: string, leave = false): string {
    this.frame(room);
    this.flags.set(FLAG, false);                   // (bossdoors: a set flag is put out after any other load)
    if (!this.requestGone(room)) {
      const asked = this.asks.get(outFile(room));
      // (a room not moved asks its own fight; a moved one the mod's event, whose row's entry is the room's host)
      const r: Played = asked && asked !== K.rooms[room][0] ? play(this.boss, this.bossOwn, HOSTS[room], this.flags) : { play: K.rooms[room][0] };
      if ("game" in r) throw new Error(`${room}'s request played the game's own rematch (${r.game})`);
      if ("go" in r) return this.sendTo(room, r, leave);
      if ("end" in r) {
        // (a request the game never takes away, in a room whose own boss is beaten: it must do nothing, and the room's
        //  own warp is there to step into)
        if (!this.beaten.has(room)) throw new Error(`${room}'s request did nothing, its own boss not beaten`);
        if (this.flags.get(FLAG)) throw new Error(`${room}'s request ended with the boss doors' flag set`);
        return `${room}: quiet (its request ended); ${this.warp(room, leave)}`;
      }
      if (r.play !== K.rooms[room][0]) throw new Error(`${room}'s request played ${r.play}, not its own fight`);
      if (this.beaten.has(room)) throw new Error(`${room}'s request played its own fight's event, its boss beaten`);
      return this.fight(room, `${room}: its own boss fought in his own room (asked by its request)`, leave);
    }
    if (!this.beaten.has(room)) return this.fight(room, `${room}: its own boss, met before, fought in his own room`, leave);
    return this.warp(room, leave);
  }
  /** Link steps on `room`'s blue warp (its boss beaten) */
  private warp(room: string, leave = false): string {
    this.frame(room);
    const r = play(this.warps, this.warpOwn, WARP[room][0], this.flags);
    if ("go" in r) {
      if (!this.rode.has(room)) throw new Error(`${room}'s warp sent Link on before its own first ride: its reward's scenes lost`);
      return this.sendTo(room, r, leave);
    }
    if (!("game" in r) || r.game !== `Warp_${room}`) throw new Error(`${room}'s warp played ${JSON.stringify(r)}`);
    const first = !this.rode.has(room);
    this.rode.add(room);
    return `${room}: its own warp${first ? ", the first ride" : ""}`;
  }
  private sendTo(room: string, r: { go: string; start: unknown; boot: unknown }, leave: boolean): string {
    const boss = r.go, want = new Map(this.ds.fights).get(room);
    if (boss !== want) throw new Error(`${room}'s room sent Link to ${boss}, the seed says ${want}`);
    if (r.start !== K.rooms[boss][1]) throw new Error(`sent to ${boss} at ${String(r.start)}`);
    if (this.rode.has(boss)) throw new Error(`${room}'s room sent Link to ${boss}'s boss, who is finished (beaten, his warp ridden)`);
    if (this.flags.get(FLAG) !== true) throw new Error("sent on without the boss doors' flag set");
    const back = this.beaten.has(boss);
    // (a boss already beaten: no fight's event may be booted in his room)
    if (back && r.boot !== K.arrive) throw new Error(`${room}'s room sent Link to ${boss}'s boss, who is beaten, booting ${String(r.boot)}`);
    if (!back && r.boot !== (K.late[boss] ? K.arrive : K.rooms[boss][0])) throw new Error(`sent to ${boss}'s fight booting ${String(r.boot)}`);
    // (in the boss's room, "sent here": the flag kept set there; his room's request, if it is there, must not send him on)
    this.frame(boss);
    if (!this.requestGone(boss)) {
      const here = play(this.boss, this.bossOwn, HOSTS[boss], this.flags);
      // (the fight comes by the map change's own event; where that event is late, by the request's)
      const fine = K.late[boss] && !back ? "play" in here && here.play === K.late[boss] : "end" in here;
      if (!fine) throw new Error(`sent to ${boss}'s room${back ? ", his boss beaten" : ""}, its request then did ${JSON.stringify(here)}`);
      this.flags.set(FLAG, true);                  // (bossdoors: set again while he stays)
    }
    if (!back) this.fight(boss, "", true);
    if (leave) return `${room}: sent to ${boss}'s ${back ? "room" : "boss, beaten"}, left without his warp`;
    const out = this.warp(boss);
    if (!out.endsWith("the first ride")) throw new Error(`in ${boss}'s room: ${out}`);
    return back ? `${room}: sent to ${boss}'s room, no fight, his warp ridden` : `${room}: sent to ${boss}'s boss, beaten, his warp ridden`;
  }
  private fight(boss: string, said: string, leave: boolean): string {
    this.met.add(boss);
    if (this.beaten.has(boss)) throw new Error(`${boss}'s boss fought twice`);
    this.beaten.add(boss);
    if (leave) return said ? `${said}, left without his warp` : said;
    const out = this.warp(boss);
    if (!out.endsWith("the first ride")) throw new Error(`after ${boss}'s fight: ${out}`);
    return said;
  }
}

function orders<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((x, i) => orders([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [x, ...rest]));
}
const RINGS: string[][] = [
  ["InsideTheDekuTree", "DodongoCavern"],                                   // (the seed of bug 621)
  ["ForestTemple", "ShadowTemple"],
  ["FireTemple", "WaterTemple"],
  ["ForestTemple", "FireTemple", "WaterTemple"],
  ["ForestTemple", "FireTemple", "WaterTemple", "ShadowTemple", "SpiritTemple"],
  ["InsideTheDekuTree", "SpiritTemple", "DodongoCavern", "WaterTemple"],   // (the child's and the adult's mixed)
];

export default {
  "bug 621: every boss of a ring is fought, whatever the order the rooms are walked into, and no room sends Link to a beaten boss": {
    fake: true, run: async (_game, assert) => {
      for (const ring of RINGS) {
        for (const visit of orders(ring)) {
          const save = new Save(seed(ring));
          // (each room walked into in turn, three times round: a throw is a room that did what it must not)
          for (let round = 0; round < 3; round++) for (const room of visit) save.log.push(save.enter(room));
          assert.deepEqual([...save.beaten].sort(), [...ring].sort(), `ring ${ring.join(" > ")}, rooms walked into as ${visit.join(", ")}: beaten ${[...save.beaten].join(", ") || "none"}\n${save.log.join("\n")}`);
          assert.deepEqual([...save.rode].sort(), [...ring].sort(), `each boss's own warp ridden: ${ring.join(" > ")}`);
          // afterwards every room is quiet: its request, if the game still has it, ends at once; its warp the game's own
          for (const room of visit) {
            const said = save.enter(room);
            assert.ok(/its own warp$/.test(said), `all beaten, ${room} must be quiet: ${said}`);
          }
        }
      }
    },
  },
  "bug 621: the seed's own steps: King Dodongo beaten from the Deku Tree's room, then Dodongo's Cavern's room leads to Gohma": {
    fake: true, run: async (_game, assert) => {
      const save = new Save(seed(["InsideTheDekuTree", "DodongoCavern"]));
      assert.equal(save.enter("InsideTheDekuTree"), "InsideTheDekuTree: sent to DodongoCavern's boss, beaten, his warp ridden");
      assert.equal(save.enter("DodongoCavern"), "DodongoCavern: sent to InsideTheDekuTree's boss, beaten, his warp ridden", "the cleared room leads on");
      assert.equal(save.enter("DodongoCavern"), "DodongoCavern: its own warp", "and is quiet afterwards");
      assert.equal(save.enter("InsideTheDekuTree"), "InsideTheDekuTree: its own warp");
    },
  },
  "bug 621 (review): a boss beaten whose own warp was never ridden is still led to, with no fight, until that ride is done: by the request, and by a cleared room's warp": {
    fake: true, run: async (_game, assert) => {
      // King Dodongo beaten from the Deku Tree's room; Link leaves his room another way (a warp song, a reload)
      const save = new Save(seed(["InsideTheDekuTree", "DodongoCavern"]));
      assert.equal(save.enter("InsideTheDekuTree", true), "InsideTheDekuTree: sent to DodongoCavern's boss, beaten, left without his warp");
      assert.ok(!save.rode.has("DodongoCavern"));
      assert.equal(save.enter("InsideTheDekuTree"), "InsideTheDekuTree: sent to DodongoCavern's room, no fight, his warp ridden", "the stone's scenes are still reached through the Deku Tree's room");
      // then Gohma, from Dodongo's Cavern's cleared room's warp; left again; that warp leads back to her room
      assert.equal(save.enter("DodongoCavern", true), "DodongoCavern: sent to InsideTheDekuTree's boss, beaten, left without his warp");
      assert.equal(save.enter("DodongoCavern"), "DodongoCavern: sent to InsideTheDekuTree's room, no fight, his warp ridden");
      assert.equal(save.enter("DodongoCavern"), "DodongoCavern: its own warp");
      assert.equal(save.enter("InsideTheDekuTree"), "InsideTheDekuTree: its own warp");
      // every ring, every order, each boss left once without his warp: all beaten and every warp ridden in the end
      for (const ring of RINGS.filter((r) => r.length <= 4)) {
        for (const visit of orders(ring)) {
          const s = new Save(seed(ring));
          for (const room of visit) s.log.push(s.enter(room, true));
          for (let round = 0; round < 4; round++) for (const room of visit) s.log.push(s.enter(room));
          assert.deepEqual([[...s.beaten].sort(), [...s.rode].sort()], [[...ring].sort(), [...ring].sort()], `${ring.join(" > ")} as ${visit.join(", ")}\n${s.log.join("\n")}`);
        }
      }
    },
  },
  "bug 621 (review): the Water Temple's request, which the game never takes away, does nothing once nothing is left to lead to; and leads on while there is": {
    fake: true, run: async (_game, assert) => {
      const save = new Save(seed(["FireTemple", "WaterTemple"]));
      assert.equal(save.enter("FireTemple"), "FireTemple: sent to WaterTemple's boss, beaten, his warp ridden");
      assert.equal(save.enter("WaterTemple"), "WaterTemple: sent to FireTemple's boss, beaten, his warp ridden", "Morpha beaten, her room's request still sends Link on");
      assert.equal(save.enter("WaterTemple"), "WaterTemple: quiet (its request ended); WaterTemple: its own warp", "both done: no event of Morpha's in an empty room");
      assert.equal(save.enter("FireTemple"), "FireTemple: its own warp");
    },
  },
  "bug 621 (review): a seed made before the fix is told apart (the entry holds it), and the warp's notice has the owner's words, shown only where the warp leads on": {
    fake: true, run: async (_game, assert) => {
      const made = (doors as { madeBeforeWarps?: (dr: unknown) => boolean }).madeBeforeWarps;
      const words = (doors as { warpLeadsWords?: (boss: string) => string }).warpLeadsWords;
      assert.ok(made && words, "doors.ts tells such a seed apart and has the notice's words");
      const part = planOf(seed(["InsideTheDekuTree", "DodongoCavern"]))!;
      const { wf: _wf, ...b } = part.b!;
      assert.equal(made!(part), false, "made with the fix");
      assert.equal(made!({ ...part, b }), true, "boss rooms moved, no blue warp planned: held");
      assert.equal(made!(undefined), false);
      assert.equal(made!({ ...part, b: null, bm: [] }), false, "no boss room moved: nothing to hold");
      assert.equal(words!("InsideTheDekuTree"), "This warp leads to another boss: Gohma.");
      for (const d of ROOMS) assert.ok(!words!(d).includes(d), `${d}'s boss has a name`);
      assert.deepEqual(ROOMS.map((d) => words!(d).replace("This warp leads to another boss: ", "")),
        ["Gohma.", "King Dodongo.", "Phantom Ganon.", "Volvagia.", "Morpha.", "Bongo Bongo.", "Twinrova."], "the names as the checks write them");
      const leads = (doors as { warpLeadsOn?: (now: { warps: boolean; warpBack: boolean }) => boolean }).warpLeadsOn!;
      assert.deepEqual([leads({ warps: true, warpBack: false }), leads({ warps: false, warpBack: true }), leads({ warps: false, warpBack: false })], [true, true, false],
        "never where the warp is the game's own");
    },
  },
  "a room that leads to itself, and a seed without Shuffle bosses, are the game's own: no request, row, flow or flag of the mod's": {
    fake: true, run: async (_game, assert) => {
      const still = seed([]);
      assert.equal(planOf(still), null, "no plan");
      assert.deepEqual(factsToRead(still), { maps: [], bossFlow: null, bossTwin: null, warpFlow: null, jabuFlow: null }, "nothing read");
      assert.equal(doorDeclarations(undefined), 0);
      const save = new Save(still);
      for (const room of ROOMS) assert.equal(save.enter(room), `${room}: its own boss fought in his own room (asked by its request)`);
      // one ring of two: the other five rooms are not in the plan at all
      const part = planOf(seed(["FireTemple", "WaterTemple"]))!;
      const dr = expandDoors(part);
      assert.deepEqual(dr.bm.map(([d]) => d).sort(), ["FireTemple", "WaterTemple"]);
      const rows = dr.w.flatMap(([, ops]) => ops as { key: string }[]).map((o) => o.key);
      const before = dr.o.flatMap(([, ops]) => ops as Op[]).map((o) => o.before).filter(Boolean);
      for (const d of ROOMS.filter((x) => x !== "FireTemple" && x !== "WaterTemple")) {
        assert.ok(!dr.r.some(([file]) => file === outFile(d)), `${d}'s request untouched`);
        assert.ok(!rows.includes(bossEvent(K, d)), `no row for ${d}'s room`);
        assert.ok(!before.includes(`First_${HOSTS[d]}`) && !before.includes(`Warp_${d}`), `no check before ${d}'s rematch or warp`);
      }
    },
  },
  "what cannot be told is never acted on: a game that answers no question keeps every warp its own, and rooms lead on as before": {
    fake: true, run: async (_game, assert) => {
      const save = new Save(seed(["InsideTheDekuTree", "DodongoCavern"]), true);
      assert.equal(save.enter("InsideTheDekuTree"), "InsideTheDekuTree: sent to DodongoCavern's boss, beaten, his warp ridden");
      assert.equal(save.enter("DodongoCavern"), "DodongoCavern: its own warp", "no question answered: the warp stays the game's");
      // (and the request leads on as before the fix, whatever is beaten: the model stops it at a finished boss)
      assert.throws(() => save.enter("InsideTheDekuTree"), /who is finished/);
    },
  },
  "the mod's tables are the game's as read 2026-12-23, and the plan's cost is counted: one flow and five flags more a seed with boss rooms moved": {
    fake: true, run: async (_game, assert) => {
      assert.deepEqual(WARPS, WARP, "each room's warp's entry and question");
      assert.deepEqual(BOSS_WON, WON, "what says each boss is beaten");
      assert.equal(MOD_WARP_FLOW, WARP_FLOW);
      assert.deepEqual(BOSS_FLAGS, [["BossRooms", true], ["BossOwn", false], ["BossWarps", false], ["BossBack", false], ["BossWarpBack", false], ["BossQuiet", false]]);
      const ring = ["InsideTheDekuTree", "DodongoCavern"];
      const part = planOf(seed(ring))!;
      // two requests, two tables, the rematches' flow, the warps' flow, six flags (the warps' flow and five of the flags
      // are the fix's: six declarations more a seed with boss rooms moved, of the 1,024)
      assert.equal(doorDeclarations(part), 2 + 2 + 1 + 1 + 6);
      const ops = new Map(expandDoors(part).o.map(([t, o]) => [t, o as Op[]] as const));
      const warp = ops.get(WARP_FLOW)!;
      part.bm.forEach(([room, boss], n) => {
        const iff = warp.find((o) => o.id === `P${n}If`)!;
        assert.deepEqual([iff.before, iff.flag, iff.then], [`Warp_${room}`, ":BossWarps", `P${n}Sent`], `${room}'s warp's check`);
        const go = warp.find((o) => o.id === `P${n}Go`)!.params!, same = ops.get(K.doorFrom)!.find((o) => o.id === `B${n}Go`)!.params!;
        assert.deepEqual(go, same, "the warp's map change is the request's");
        assert.equal(go.NextBanc, boss);
        assert.ok(!("NextPosition" in go) && !("NextStartRot" in go), "no array a flow patch cannot give");
        // the room's own fight's event: a child event of its row, and what BossOwn plays, asked after the other two
        const row = (expandDoors(part).w[1][1] as { key: string; set?: { ChildEventList?: string[] } }[]).find((r) => r.key === bossEvent(K, room))!;
        assert.deepEqual(row.set?.ChildEventList, [K.rooms[room][0]]);
        const b = ops.get(K.doorFrom)!, ids = b.map((o) => o.id);
        const own = b.find((o) => o.id === `B${n}IfOwn`)!;
        assert.equal(own.flag, ":BossOwn");
        assert.equal(b.find((o) => o.id === own.then)!.params!.EventName, K.rooms[room][0]);
        const order = ["IfHere", "IfWalk", "IfBack", "IfOwn", "IfQuiet"].map((x) => ids.indexOf(`B${n}${x}`));
        assert.ok(order.every((x, i) => x >= 0 && (i === 0 || order[i - 1] < x)), "Here first, then Walk, Back, Own, Quiet");
        // to a beaten boss's room: the same map change, booting the plain arrival and never his fight
        const back = b.find((o) => o.id === `B${n}BackGo`)!.params!, pback = warp.find((o) => o.id === `P${n}BackGo`)!.params!;
        assert.deepEqual(back, { ...same, BootEventName: K.arrive });
        assert.deepEqual(pback, back);
        const iffBack = warp.find((o) => o.id === `P${n}IfBack`)!;
        assert.deepEqual([iffBack.before, iffBack.flag, iffBack.then], [`Warp_${room}`, ":BossWarpBack", `P${n}BackSent`]);
      });
      assert.deepEqual(expandDoors(part).fl, BOSS_FLAGS, "the three flags declared");
    },
  },
  "a seed kept from before the fix (its plan has no warps' first events) is made whole as it was made: no check, row, flag or count of the fix": {
    fake: true, run: async (_game, assert) => {
      const part = planOf(seed(["InsideTheDekuTree", "DodongoCavern", "FireTemple"]))!;
      const { wf: _wf, ...b } = part.b!;
      const old: DoorsPlan = JSON.parse(JSON.stringify({ ...part, b }));
      assert.ok(part.b!.wf && !old.b!.wf);
      const dr = expandDoors(old), now = expandDoors(part);
      assert.deepEqual(dr.o.map(([t]) => t), [K.doorFrom], "the rematches' flow alone");
      const ops = dr.o[0][1] as Op[];
      const added = /Own$|Quiet$|Back/;
      assert.ok(!ops.some((o) => added.test(o.id)), "none of the fix's checks");
      // (every op of the old plan is the new plan's, in order: the fix only adds)
      assert.deepEqual(ops, (now.o.find(([t]) => t === K.doorFrom)![1] as Op[]).filter((o) => !added.test(o.id)));
      for (const r of dr.w[1][1] as { key: string; set?: { ChildEventList?: string[] } }[]) {
        const room = old.bm.find(([d]) => bossEvent(K, d) === r.key)![0];
        assert.deepEqual(r.set?.ChildEventList, K.late[room] ? [K.late[room]] : undefined, `${room}'s row as before`);
      }
      assert.deepEqual([dr.r, dr.w[0], dr.p, dr.bf], [now.r, now.w[0], now.p, now.bf]);
      assert.deepEqual(dr.fl, [["BossRooms", true]], "BossRooms alone declared");
      assert.equal(doorDeclarations(old), 3 + 2 + 1 + 1, "three requests, two tables, one flow, one flag: as before the fix");
      assert.equal(doorDeclarations(part), doorDeclarations(old) + 6);
      // and in play its one flag is kept as before: set in a moved room's dungeon whatever the game says
      const all = (): boolean => true;
      const none = { rooms: false, back: false, own: false, quiet: false, warps: false, warpBack: false };
      assert.deepEqual(roomFlags("DodongoCavern", old.bm, all, false), { ...none, rooms: true });
      assert.deepEqual(roomFlags("KokiriForest_Child", old.bm, all, false), none);
    },
  },
  "the warps' flow read: an entry that is missing, a first event reached from elsewhere, or no actor to ask and to change map stops the seed; the seed in force's own checks are skipped": {
    fake: true, run: async (_game, assert) => {
      const ds = seed(["InsideTheDekuTree", "DodongoCavern"]);
      const facts = (w: Flow | null) => ({ places: places(), bossFlow: bossFlow(), warpFlow: w, jabuFlow: null, templateHasSubFlows: true });
      assert.throws(() => doorsPlan(ds, facts(null), ":RaceOn"), /the blue warps' flow was not read/);
      const f = warpFlow();
      assert.throws(() => doorsPlan(ds, facts(flow([...f.events], [...f.entries].filter(([n]) => n !== WARP.DodongoCavern[0]))), ":RaceOn"), /has no entry Get_StoneOfFire_EscapeDungeon/);
      assert.throws(() => doorsPlan(ds, facts(flow([...f.events, ev("Loop", { next: "Warp_DodongoCavern" })], [...f.entries])), ":RaceOn"), /first event Warp_DodongoCavern is reached from/);
      assert.throws(() => doorsPlan(ds, facts(flow(f.events.filter((e) => e.name !== "Told"), [...f.entries].filter(([n]) => n !== "Elsewhere"))), ":RaceOn"), /no GameDataActor that asks a flag/);
      assert.throws(() => doorsPlan(ds, facts(flow(f.events.filter((e) => e.name !== "Out").map((e) => ({ ...e, cases: new Map() })), [...f.entries])), ":RaceOn"), /no map change of the GameSystemActor/);
      // served with this seed in force: the same plan again
      const part = doorsPlan(ds, facts(f), ":RaceOn")!;
      const ops = new Map(expandDoors(part).o.map(([t, o]) => [t, o] as const));
      const name = (o: unknown): unknown => { const x = { ...(o as Op) }; for (const k of ["id", "next", "then"] as const) if (x[k] && /^[BP]\d/.test(x[k]!)) x[k] = `willow-woods.${x[k]}`; return x; };
      const served = (g: Flow, target: string): Flow => patched(g, (ops.get(target) ?? []).map(name));
      const own = (n: string): boolean => n.startsWith("willow-woods.");
      const again = doorsPlan(ds, { places: places(), bossFlow: served(bossFlow(), K.doorFrom), warpFlow: served(f, WARP_FLOW), jabuFlow: null, templateHasSubFlows: true }, ":RaceOn", own);
      assert.equal(JSON.stringify(again), JSON.stringify(part));
    },
  },
  "in play: the flags by where Link is and what the game says (doors.ts roomFlags)": {
    fake: true, run: async (_game, assert) => {
      const moved = [["DodongoCavern", "InsideTheDekuTree"], ["InsideTheDekuTree", "DodongoCavern"]] as const;
      const off = { rooms: false, back: false, own: false, quiet: false, warps: false, warpBack: false };
      // (in Dodongo's Cavern, whose room leads to Gohma: what the game says of Gohma (beaten, her warp ridden) and of
      //  King Dodongo, the room's own (beaten, his warp ridden); "-" a question it does not answer)
      const at = (gohma: string, dodongo: string) => roomFlags("DodongoCavern", moved, (name) => {
        const [who, i] = name === WON.InsideTheDekuTree ? [gohma, 0] : name === WARP.InsideTheDekuTree[1] ? [gohma, 1]
          : name === WON.DodongoCavern ? [dodongo, 0] : name === WARP.DodongoCavern[1] ? [dodongo, 1] : ["--", 0];
        return who[i] === "-" ? null : who[i] === "y";
      });
      assert.deepEqual(roomFlags("KokiriForest_Child", moved, () => true), off, "outside");
      assert.deepEqual(roomFlags(null, moved, () => true), off, "no map");
      assert.deepEqual(roomFlags("ForestTemple", moved, () => true), off, "a dungeon whose room is its own");
      assert.deepEqual(at("nn", "nn"), { ...off, rooms: true }, "nobody beaten: the request leads to Gohma's fight");
      assert.deepEqual(at("nn", "yn"), { ...off, quiet: true }, "the room's own boss just beaten here, his warp not ridden: its warp its own, a request quiet");
      assert.deepEqual(at("nn", "yy"), { ...off, rooms: true, warps: true }, "the cleared room leads on, by its warp (bug 621)");
      assert.deepEqual(at("yn", "nn"), { ...off, back: true }, "Gohma beaten, her warp not ridden: to her room, no fight");
      assert.deepEqual(at("yn", "yy"), { ...off, back: true, warpBack: true }, "the same from the cleared room: by its warp too");
      assert.deepEqual(at("yn", "yn"), { ...off, quiet: true }, "never before the room's own warp's first ride");
      assert.deepEqual(at("yy", "nn"), { ...off, own: true }, "Gohma finished: the room is King Dodongo's own");
      assert.deepEqual(at("yy", "yy"), { ...off, quiet: true }, "both finished: quiet");
      // what the game does not say is never acted on
      assert.deepEqual(at("--", "--"), { ...off, rooms: true }, "nothing told: as before the fix");
      assert.deepEqual(at("--", "yy"), { ...off, rooms: true }, "the boss behind not told: the warp its own");
      assert.deepEqual(at("n-", "y-"), { ...off, quiet: true }, "the room's own ride not told: the warp its own");
      assert.deepEqual(at("y-", "nn"), { ...off, own: true }, "her ride not told: taken as done (no map change on a guess)");
      assert.deepEqual(at("y-", "yy"), { ...off, quiet: true });
    },
  },
  "bug 621 (second review): a full restart in the room Link was sent to: the saved flag says he was sent; and a question the game leaves unanswered is named": {
    fake: true, run: async (_game, assert) => {
      const moved = [["DodongoCavern", "InsideTheDekuTree"], ["InsideTheDekuTree", "DodongoCavern"]] as const;
      const start = (doors as { sentAtStart?: (map: string | null, flag: boolean, moved: readonly (readonly [string, string])[]) => string | null }).sentAtStart;
      assert.ok(start, "doors.ts tells a start with Link already sent");
      assert.equal(start!("InsideTheDekuTree", true, moved), "InsideTheDekuTree", "the flag set, in a moved boss's dungeon: still sent to her");
      assert.equal(start!("InsideTheDekuTree", false, moved), null, "the flag out: walked in");
      assert.equal(start!("KokiriForest_Child", true, moved), null, "outside: the flag is put out");
      assert.equal(start!("ForestTemple", true, moved), null, "a dungeon no room leads to");
      assert.equal(start!(null, true, moved), null);
      const untold = (doors as { untold?: (map: string | null, moved: readonly (readonly [string, string])[], is: (name: string) => boolean | null) => string[] }).untold;
      assert.ok(untold, "doors.ts names the questions left unanswered");
      const says = (o: Record<string, boolean>) => (name: string): boolean | null => (name in o ? o[name] : null);
      const all = { [WON.InsideTheDekuTree]: true, [WARP.InsideTheDekuTree[1]]: true, [WON.DodongoCavern]: true, [WARP.DodongoCavern[1]]: true };
      assert.deepEqual(untold!("DodongoCavern", moved, says(all)), []);
      assert.deepEqual(untold!("KokiriForest_Child", moved, says({})), [], "outside: nothing is asked");
      assert.deepEqual(untold!("DodongoCavern", moved, says({})).sort(), [WON.InsideTheDekuTree, WON.DodongoCavern, WARP.InsideTheDekuTree[1], WARP.DodongoCavern[1]].sort());
      const { [WARP.InsideTheDekuTree[1]]: _a, ...noRide } = all;
      assert.deepEqual(untold!("DodongoCavern", moved, says(noRide)), [WARP.InsideTheDekuTree[1]], "the ride's question alone");
    },
  },

  // ---- bug 712: a save where Link was sent to a boss, loaded in a session last played elsewhere ----
  "Bug 712: the boss doors' flag after a slot's load is judged once it has settled: sent stays sent, walked in stays walked in": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const doors712 = await bossDoorsOn(game);
      const { play, load, flag, on } = doors712;
      const words = (): string => game.logs.map((l) => l.text).filter((t) => t.startsWith("boss doors:")).slice(-6).join(" | ");
      for (const from of ["HyruleField_Adult", "FireTemple"]) for (const late of [0, 30, 120]) {
        // played walked in (or elsewhere), then the save where he was sent: the flag's 1 comes in play
        await play(from); flag(0); await play(from);
        await load("ShadowTemple", late, 1);
        assert.equal(on(), 1, `sent, from ${from}, ${late} frames late: ${words()}`);
        // (its request puts it out: set again while he stays)
        flag(0); await game.frames(5);
        assert.equal(on(), 1, `kept there: ${words()}`);
        // sent in this play, then the save where he walked in: the game before's 1 for a while
        await load("ShadowTemple", late, 0);
        assert.equal(on(), 0, `walked in, ${late} frames late: ${words()}`);
        flag(1); await play("GraveyardHut_Adult");
        assert.equal(on(), 0, `put out in another map as ever: ${words()}`);
      }
      // (walked in, the flag never touched: nothing is forced on)
      await load("ShadowTemple", 0, 0); await game.frames(300);
      assert.equal(on(), 0, words());
    },
  },
  "Bug 712: a scene in the first seconds after the load: what the flag said before it stands, its request puts it out": {
    fake: true, run: async (game, assert) => {
      const { play, flag, on, begin } = await bossDoorsOn(game);
      await play("HyruleField_Adult"); flag(0); await play("HyruleField_Adult");
      await begin("ShadowTemple"); flag(1); await game.frames(60);
      game.setState({ mode: "movie" }); flag(0); await game.frames(60);
      game.setState({ mode: "play" }); await game.frames(10);
      assert.equal(on(), 1, "sent: his room's request did not send him on before his fight");
    },
  },
  "Bug 712: sent on within seconds of a load is sent, as ever; a flag left set outside every boss's dungeon is put out at once": {
    fake: true, run: async (game, assert) => {
      const { play, flag, on, begin } = await bossDoorsOn(game);
      await play("HyruleField_Adult");
      await begin("ForestTemple"); flag(0); await game.frames(60);
      flag(1); game.setState({ mode: "loading", loading: true }); await game.frames(20);
      game.setState({ loading: false }); game.enterMap("ShadowTemple"); await game.frames(300);
      assert.equal(on(), 1, "from the Forest Temple's room into the Shadow Temple");
      await begin("KakarikoVillage_Adult"); flag(1); await game.frames(5);
      assert.equal(on(), 0);
    },
  },
  // (goto.ts Return home: the boss's own dungeon may never have been reached. Each boss behind the next one's door)
  "Return home: from a moved boss, for each of the seven, to the dungeon whose boss door leads to him; walked in by his own door, to his own": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const next = (d: string): string => ROOMS[(ROOMS.indexOf(d) + 1) % ROOMS.length];
      const { play, flag, on, begin } = await bossDoorsOn(game, ROOMS.map((d) => [next(d), d] as const));
      startGoThere();
      assert.equal(ROOMS.length, 7);
      for (const boss of ROOMS) {
        // (Try Again, or a save loaded, in his room: the save's own flag says he was sent)
        await play("HyruleField_Adult");
        await begin(boss); flag(1); await game.frames(300);
        assert.equal(on(), 1, `${boss}: sent`);
        assert.equal(goHome(), true, boss);
        assert.equal(goingFolder(), next(boss), `${boss}'s boss: behind the door of ${next(boss)}`);
        for (let k = 0; k < 5; k++) { await game.frames(1); assert.equal(on(), 1, "in the boss's room still: his room's request must find him sent"); }
        await play(next(boss));
        assert.equal(on(), 0, "he is not sent there");
        // (on foot through his own dungeon)
        game.toTitle(); await game.frames(10);
        await play("HyruleField_Adult"); await play(boss);
        assert.equal(goHome(), true, `${boss}, walked in`);
        assert.equal(goingFolder(), boss);
        game.toTitle(); await game.frames(10);
      }
    },
  },
  // (the review of b53da80f: the flag put out before the travel left it out for as long as the travel took, or for good)
  "Return home: the travel dropped in silence, he is still the one sent there, all the while; so is he in a save made meanwhile": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const { play, flag, on, begin } = await bossDoorsOn(game);
      startGoThere();
      await play("HyruleField_Adult");
      await begin("ShadowTemple"); flag(1); await game.frames(300);
      assert.equal(goHome(), true);
      assert.equal(goingFolder(), "ForestTemple");
      for (let k = 0; k < 120; k++) { await game.frames(1); assert.equal(on(), 1, `frame ${k + 1} after he asked`); }
      flag(0); await game.frames(2);
      assert.equal(on(), 1, "his room's request put it out: set again, as ever");
      const had = on()!;
      game.saveGame(1); await game.frames(5);
      for (let k = 0; k < 62 && goingFolder(); k++) await game.frames(60);
      assert.equal(goingFolder(), null, "let go");
      await game.frames(5);
      assert.equal(on(), 1, "and after it is let go");
      // (that save loaded: sent there, by its own flag)
      await play("HyruleField_Adult");
      await begin("ShadowTemple"); flag(had); await game.frames(300);
      assert.equal(on(), 1, "the save made meanwhile");
    },
  },
  // (the flag can be written in play alone: a save the game makes while the map still loads has it set, in a moved boss's dungeon)
  "Return home: a save made as he arrives, its flag still set, is not taken for one sent to that dungeon's boss": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const { play, flag, on, begin } = await bossDoorsOn(game);
      startGoThere();
      await play("HyruleField_Adult");
      await begin("ShadowTemple"); flag(1); await game.frames(300);
      assert.equal(goHome(), true);
      await game.frames(5);
      game.setState({ mode: "loading", loading: true }); await game.frames(20);
      game.saveGame(1);
      game.setState({ loading: false }); game.enterMap("ForestTemple"); await game.frames(3);
      assert.equal(on(), 0, "out in his first frames there");
      await game.frames(300);
      assert.equal(on(), 0, "and stays out");
      await play("HyruleField_Adult");
      await begin("ForestTemple"); flag(1); await game.frames(300);
      assert.equal(on(), 0, "the save made as he arrived: he walks");
      // (nothing of the trip is left in the save: sent there later by the Shadow Temple's door, he is sent)
      await play("ShadowTemple"); flag(1); await play("ForestTemple");
      assert.equal(on(), 1, "sent there now");
      game.saveGame(1); await game.frames(5);
      await play("HyruleField_Adult");
      await begin("ForestTemple"); flag(1); await game.frames(300);
      assert.equal(on(), 1, "and in a save of it");
    },
  },
  // ---- bug 1023: Gohma's shut-in mark, set by us as Link is sent to her, and he gives her up ----
  "Bug 1023: sent to Gohma from King Dodongo's room and given up, her shut-in mark goes out outside the Deku Tree: its boss room sends him on again": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const { play, begin, flag, on, mark, shut } = await gohmaMoved(game);
      startGoThere();
      // (his fight lost, Try Again puts him back in her room, still sent; there the mark must stay)
      await play("DodongoCavern"); flag(1); await play("InsideTheDekuTree");
      assert.deepEqual([on(), shut()], [1, 1], "sent: her fight hangs on the mark");
      await begin("InsideTheDekuTree"); flag(1); mark(1); await game.frames(300);
      assert.deepEqual([on(), shut()], [1, 1], "Try Again: still sent");
      assert.equal(goHome(), true);
      assert.equal(goingFolder(), "DodongoCavern");
      for (let k = 0; k < 5; k++) { await game.frames(1); assert.equal(shut(), 1, "in her room still"); }
      await play("DodongoCavern");
      assert.equal(shut(), 0, "given up: out at the first map outside the Tree");
      await play("KokiriForest_Child"); await play("InsideTheDekuTree");
      assert.deepEqual([on(), shut()], [0, 0], "walked in by the Tree's own door: its request asks, and sends him to King Dodongo");
      await play("DodongoCavern"); flag(1); await play("InsideTheDekuTree");
      assert.deepEqual([on(), shut()], [1, 1], "sent to her once more: set again");
      assert.deepEqual(game.faults, []);
    },
  },
  "Bug 1023: a save that has the mark from before, loaded outside the Deku Tree: out once its flags are its own": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const { play, begin, mark, shut } = await gohmaMoved(game);
      await play("HyruleField_Child");
      await begin("KakarikoVillage_Child"); mark(1); await game.frames(120);
      assert.equal(shut(), 1, "not yet: the flags may be the game before's");
      await game.frames(180);
      assert.equal(shut(), 0);
    },
  },
  "Bug 1023: her mark stays inside the Deku Tree, and once she is beaten": {
    fake: true, timeout: 40000, run: async (game, assert) => {
      const { play, begin, flag, mark, shut, beaten } = await gohmaMoved(game);
      await play("HyruleField_Child"); await play("InsideTheDekuTree"); mark(1); await game.frames(300);
      assert.equal(shut(), 1, "walked in, by the Tree's own door");
      // (a save in her room, loaded from one outside: the map before the load is not the Tree)
      await play("HyruleField_Child"); await begin("InsideTheDekuTree"); flag(1); mark(1); await game.frames(300);
      assert.equal(shut(), 1, "loaded in her room");
      beaten(1); await play("DodongoCavern"); await play("HyruleField_Child");
      assert.equal(shut(), 1, "beaten: the game's own to put out");
    },
  },
  "Bug 1023: the game refuses the write of her mark: warned of once a start, and the boss doors' own flag is kept as ever": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const warned: string[] = [], SHUT = "InsideTheDekuTree_BossArea_ShutIn";
      const { play, flag, on, shut } = await gohmaMoved(game, undefined, (text) => { warned.push(text); }, "enum");
      await play("HyruleField_Child");
      // (a flag the game refuses our write of, thrown each time. In the game the mark is a switch, which is taken. Longshot up to
      //  nightly 1964 refuses every enum; since its #4683 one whose values the flag list does not name, as here.)
      game.setFlag(SHUT, 1, { kind: "enum" });
      for (const map of ["KakarikoVillage_Child", "HyruleField_Child"]) {
        flag(1); await play(map);
        assert.deepEqual([on(), shut()], [0, 1], `${map}: the doors' flag left set is put out: ${warned.join(" / ")}`);
      }
      assert.equal(warned.length, 1, warned.join(" / "));
      assert.ok(warned[0]!.includes(SHUT) && /is a flag of a kind no mod writes|is an enum whose values the game's flag list does not name/.test(warned[0]!), `Longshot's own refusal: ${warned[0]}`);
    },
  },
  "Bug 1023: a seed whose moved bosses are others touches no mark of Gohma's": {
    fake: true, run: async (game, assert) => {
      const { play, mark, shut } = await gohmaMoved(game, [["ForestTemple", "ShadowTemple"], ["ShadowTemple", "ForestTemple"]]);
      await play("InsideTheDekuTree"); mark(1); await play("HyruleField_Child"); await play("ForestTemple");
      assert.equal(shut(), 1);
    },
  },
} satisfies Tests;

/** bossDoorsOn with Gohma and King Dodongo changed about (or `bm`), her shut-in mark and her defeat, both out. */
async function gohmaMoved(game: FakeGame, bm: readonly (readonly [string, string])[] = [["DodongoCavern", "InsideTheDekuTree"], ["InsideTheDekuTree", "DodongoCavern"]],
  warn?: (text: string) => void, kind: "bool" | "enum" = "bool") {
  const SHUT = "InsideTheDekuTree_BossArea_ShutIn", b = await bossDoorsOn(game, bm, warn);
  const mark = (v: number): void => { game.setFlag(SHUT, v, { kind }); }, beaten = (v: number): void => { game.setFlag(WON.InsideTheDekuTree, v, { kind: "bool" }); };
  mark(0); beaten(0);
  game.saveGame(1); await game.frames(5);   // (slot 1 knows both flags: a load gives them back out)
  return { ...b, mark, beaten, shut: () => game.flag(SHUT) };
}

/** The entry's boss doors in the fake game: the Forest Temple's room and the Shadow Temple's lead to each other's boss. */
async function bossDoorsOn(game: FakeGame, bm: readonly (readonly [string, string])[] = [["ForestTemple", "ShadowTemple"], ["ShadowTemple", "ForestTemple"]], warn?: (text: string) => void) {
  const FLAG712 = "Way2Test_BossDoors";
  const flag = (v: number): void => { game.setFlag(FLAG712, v, { kind: "bool" }); };
  await inForce(game, "00000000000000b2=Item_Longshot", "HyruleField_Adult");   // (a seed played: the entry's frames run in play)
  flag(0);
  await game.frames(5);
  startBossDoors({ bf: FLAG712, dm: [], bm } as never, warn);
  game.saveGame(1); await game.frames(5);
  /** a map walked into, some seconds in play */
  const play = async (map: string): Promise<void> => {
    game.setState({ mode: "loading", loading: true }); await game.frames(20);
    game.setState({ loading: false }); game.enterMap(map); await game.frames(240);
  };
  /** the slot loaded, its map just come into play (the flag is as the fake game's save has it: the caller sets it) */
  const begin = async (map: string): Promise<void> => {
    const was = game.flag(FLAG712)!;
    game.loadSlot(1); flag(was);
    game.setState({ mode: "loading", loading: true }); await game.frames(20);
    game.setState({ loading: false }); game.enterMap(map); flag(was);
  };
  /** the slot loaded, its own flag `v` in the game `late` frames into play; then until it is judged */
  const load = async (map: string, late: number, v: number): Promise<void> => {
    await begin(map);
    if (late) await game.frames(late);
    flag(v); await game.frames(300);
  };
  return { play, begin, load, flag, on: () => game.flag(FLAG712) };
}
