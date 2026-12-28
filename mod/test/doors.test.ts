// Stage F's tests in the fake game: Dungeon entrances and Boss shuffle (src/doors.ts) from made-up doors, requests and
// flows (no game data: the seed maker's consts name the maps and doors, their Dynamics and the flows' events are made
// up here). What the real game's files give is tools/diff_doors.py's (the plan against Python's files, 22 seeds).

import type { FakeGame, Tests } from "longshot/testing";
import { SAID, keepSeed } from "./seedinforce.ts";
import { PARTS, PlanBuilder, declarations, fromParts, toParts, type Plan } from "../src/plan.ts";
import { FP } from "../src/fp.ts";
import log from "longshot/log";
import tables from "../data/tables.json" with { type: "json" };
import type { Flow, FlowEvent } from "../src/evflread.ts";
import {
  BOSS_ROOMS_FLAG, HOSTS, WARPS, bossEvent, doorConsts, doorDeclarations, doorStartFlags, doorsPlan, expandDoors, doorsToRead, factsToRead, inDungeon,
  mapOf, outFile, placementPatches, sentHere, unapplied, type DoorsPlan, type DoorsSeed, type Place,
} from "../src/doors.ts";
import { countedAsDeclared } from "./served.ts";

const K = doorConsts((tables as { consts: Record<string, unknown> }).consts);
const DUNGEONS = Object.keys(K.doors).sort();
const ROOMS = Object.keys(HOSTS).filter((d) => K.rooms[d]).sort();

/** a made-up door's Dynamic: where it leads (`to`), and a key of its own */
const dyn = (to: string, own: string): Record<string, string | boolean> => ({
  FirstEventName: `Go_${own}`, NextBancParamNameAdult: to, NextBancParamNameChild: to, NextStartPosName: `${to}_From_${own}`,
  NextEventName: `Arrive_${to}`, ...(own.length % 2 ? { IsNoDisplayMapIcon: true } : {}),
});

/** every door of every dungeon, and every room's request (with another request beside it, of another event) */
function places(): Place[] {
  const all = new Map(DUNGEONS.map((d) => [d, d] as const));
  const out: Place[] = [];
  let n = 0;
  const id = (): string => (++n).toString(16).padStart(16, "0");
  for (const [map, file, name] of doorsToRead(all, K)) {
    const d = DUNGEONS.find((x) => K.doors[x][0].some((s) => s.endsWith(`/${map}`)) && K.doors[x][1] === name) ?? map;
    const to = file === outFile(map) && K.doors[map]?.[2] === name ? `Outside_${map}` : d;
    out.push({ id: id(), actor: K.actor, file, name, params: dyn(to, map) });
    out.push({ id: id(), actor: K.actor, file, name: `${name}_Other`, params: dyn("Elsewhere", map) });
  }
  for (const room of Object.keys(K.rooms)) {
    out.push({ id: id(), actor: K.request, file: outFile(room), params: { RequestEventName: K.rooms[room][0] } });
    out.push({ id: id(), actor: K.request, file: outFile(room), params: { RequestEventName: "Something_Else" } });
  }
  return out;
}

const ev = (name: string, o: Partial<FlowEvent> = {}): FlowEvent => ({ name, kind: 0, actor: null, does: null, params: null, next: null, cases: new Map(), odd: [], ...o });
function flow(events: FlowEvent[], entries: [string, string][]): Flow {
  return { events, byName: new Map(events.map((e) => [e.name, e])), entries: new Map(entries) };
}
/** the rematches' flow: each host entry's first event, and one map change with a BootEventName and its arrays */
const bossFlow = (): Flow => flow([
  ...Object.values(HOSTS).map((h) => ev(`First_${h}`, { actor: "EventSystemActor", does: "Wait", next: "Change" })),
  ev("Change", { actor: "GameSystemActor", does: "EventReserveBancChange",
    params: { NextBanc: "GohmaStage", NextStartPos: "Start", IsWaitEnd: true, NextPosition: [0, 0, 0], NextStartRot: [0, 0, 0], FadePattern: 0, BootEventName: "Rematch" } }),
  ev("Asked", { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool", cases: new Map([[0, "Change"], [1, "Change"]]) }),
], [...Object.values(HOSTS).map((h) => [h, `First_${h}`] as [string, string]), ["Other", "Asked"]]);
/** the blue warps' flow: each room's warp's entry and first event (the game's entries: written out in bossrooms.test.ts) */
const warpFlow = (): Flow => flow([
  ...Object.keys(WARPS).map((d) => ev(`Warp_${d}`, { actor: "EventSystemActor", does: "Wait" })),
  ev("Out", { actor: "GameSystemActor", does: "EventReserveBancChange", params: { NextBanc: "Outside", NextStartPos: "Front", BootEventName: "Complete" } }),
  ev("Told", { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool", cases: new Map([[0, "Out"], [1, "Out"]]) }),
], [...Object.keys(WARPS).map((d) => [WARPS[d][0], `Warp_${d}`] as [string, string]), ["Elsewhere", "Told"]]);
/** the same as served with a seed in force: this mod's two checks before each host's first event */
function servedBossFlow(): Flow {
  const f = bossFlow(), events = [...f.events], entries = new Map(f.entries);
  for (const h of Object.values(HOSTS)) {
    const first = f.entries.get(h)!;
    events.push(ev(`willow-woods.If1_${h}`, { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool", cases: new Map([[0, "Change"], [1, `willow-woods.If2_${h}`]]) }));
    events.push(ev(`willow-woods.If2_${h}`, { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool", cases: new Map([[0, "Change"], [1, first]]) }));
    entries.set(h, `willow-woods.If1_${h}`);
  }
  return flow(events, [...entries]);
}
/** Get_StoneOfWater: the swallow's map change */
const jabuFlow = (): Flow => flow([
  ev("Before", { actor: "EventSystemActor", does: "Wait", next: "Swallow" }),
  ev("Swallow", { actor: "GameSystemActor", does: "EventReserveBancChange", next: "After",
    params: { NextBanc: K.jabu, NextStartPos: "Belly", IsWaitEnd: false, NextPosition: [0, 0, 0], NextStartRot: [0, 0, 0], FadePattern: 0, BootEventName: "Get_StoneOfWater_ArriveJabuJabuBelly", IsItemWarp: false } }),
  ev("After", { actor: "EventSystemActor", does: "Wait" }),
], [["Get_StoneOfWater", "Before"]]);

/** a seed: three dungeons' doors turned round (Jabu-Jabu's among them), three boss rooms turned round */
function seed(): DoorsSeed {
  const three = [K.jabu, ...DUNGEONS.filter((d) => d !== K.jabu).slice(0, 2)];
  const behind = DUNGEONS.map((d) => [d, three.includes(d) ? three[(three.indexOf(d) + 1) % 3] : d] as const);
  const r3 = ROOMS.slice(0, 3);
  const fights = Object.keys(K.rooms).map((d) => [d, r3.includes(d) ? r3[(r3.indexOf(d) + 1) % 3] : d] as const);
  return { behind, fights, flag: "HavePlayedGetEvent.Test_Flag", k: K };
}

// Bug 291: the game's table of start points, by map (Banc/BancBasedResource/StartPos): the names are the game's, read
// 2026-12-24, the numbers made up. A way out names the map for Link's age and one point for both ages; at a point the map
// lacks he stands at the map's unnamed one.
const STARTS = "Banc/BancBasedResource/StartPos.byml.zs";
const FROM_DOMAIN = "ZoraFountain_FromZoraDomain", MOUTH = "ZoraFountain_FromInsideJabuJabuBelly", ICE = "ZoraFountain_FromIceCavern";
const ICE_BACK = `${ICE}_Backdoor`, FOUNTAIN = { child: "ZoraFountain_Child", adult: "ZoraFountain_Adult" } as const;
type Starts = Record<string, Record<string, { Rot: number[]; Trans: number[] }>>;
function starts(): Starts {
  let n = 0;
  const of = (...names: string[]) => Object.fromEntries(names.map((name) => [name, { Rot: [0, ++n + 0.5, 0], Trans: [n + 0.25, 100.5, -n - 0.25] }]));
  return {
    IceCavern: of("", "EntrancePos", "IceCavern_FromZoraFountain", "IceCavern_FromZoraFountain_Backdoor"),
    [FOUNTAIN.adult]: of("", "EntrancePos", ICE, ICE_BACK, `${ICE_BACK}_Air`, FROM_DOMAIN),
    [FOUNTAIN.child]: of("", "ClearJabuJabu", "EntrancePos", MOUTH, FROM_DOMAIN),
  };
}
/** The table with the content module's patches of it, applied as Longshot does (a copy of what is there to a new key);
 *  an op Longshot would leave out, or any other kind, fails the test. */
function startsServed(game: FakeGame): Starts {
  const table = starts();
  for (const o of Object.values(game.content?.outputs ?? {}) as { target?: string; ops?: { op: string; path: string; from?: string }[] }[]) {
    if (typeof o !== "object" || o.target !== STARTS) continue;
    for (const { op, path, from, ...rest } of o.ops ?? []) {
      const [map, name, ...deeper] = path.split("/"), [fromMap, fromName] = (from ?? "").split("/");
      const copied = table[fromMap]?.[fromName];
      if (op !== "add" || deeper.length || !table[map] || table[map][name] || !copied || Object.keys(rest).length) throw new Error(`not applied: ${JSON.stringify({ op, path, from, ...rest })}`);
      table[map][name] = { Rot: [...copied.Rot], Trans: [...copied.Trans] };
    }
  }
  return table;
}
// What brings the picture back is the way out's arrival scene, and the game's flow for leaving (Dm_SY_BancChangeGo) asks for
// it with a STARTER: the actor named like the arrival point (EventStarterName = NextStartPos), one of the kind below. With
// none there the scene never plays: black, and Link frozen (seen in the game 2026-12-25, with the points above served:
// adult out of the mouth, child out of the Ice Cavern, child out of a mouth never opened; good with the mouth's flag set).
// WHAT THESE TESTS CANNOT SHOW: they count actors by name and share the cure's belief that a bare actor of this kind, kept by a
// condition, starts the scene. How the game picks the starter is in its code, not in a file: only a run in the game shows it.
// (mod/tools/test_door_landings.py asks the game's files for the nearest: bare ones that its own flows name as starter.)
const STARTER = "FieldAndDungeonEntranceEventRequestActor", MOUTH_OPEN = "JabJabOpenedMouth", FISH = "GaveFishToJabJab";
/** The two flags as Link leaves the belly. The swallow sets the fish's alone, just before its own map change; the mouth's
 *  is set by Jabu-Jabu himself, with the fish's on and Link before his mouth: out in the fountain. In the run of 2026-12-25
 *  the save made in the belly had 0 and 1, and his first way out was good: the game's door came a moment after Link. */
const LEAVING = [{ said: "never swallowed", opened: false, fish: false }, { said: "swallowed, the first way out", opened: false, fish: true },
  { said: "swallowed and out before", opened: true, fish: true }] as const;
type Leaving = { opened: boolean; fish: boolean };
interface Starter { name: string; there: (f: Leaving) => boolean; own: boolean }
const always = (): boolean => true;
/** The fountain's own starters: its doors, the names the game's. The mouth's is made by his logic under the mouth's flag,
 *  which he sets himself at once where the fish's is on. */
const ownStarters = (): Record<"child" | "adult", Starter[]> => ({
  child: [{ name: FROM_DOMAIN, there: always, own: true }, { name: MOUTH, there: (f) => f.opened || f.fish, own: true }],
  adult: [FROM_DOMAIN, ICE, ICE_BACK].map((name) => ({ name, there: always, own: true })),
});
interface Added { Gyaml?: string; Name?: string; Translate?: number[]; Dynamic?: Record<string, unknown>; Presence?: { FlagName: string; IsNegation: boolean; IsCheckLazy: boolean } }
/** What the content module adds of that kind to the fountain's maps, by age */
function addedStarters(game: FakeGame): { age: "child" | "adult"; hash: string; at: Added }[] {
  const out: { age: "child" | "adult"; hash: string; at: Added }[] = [];
  for (const o of Object.values(game.content?.outputs ?? {}) as { target?: string; placements?: { op: string; hash?: string; value?: Added }[] }[])
    if (typeof o === "object") for (const op of o.placements ?? []) {
      if (op.op !== "add" || op.value?.Gyaml !== STARTER) continue;
      const m = /^Banc\/ZoraFountain\/ZoraFountain_(Child|Adult)_Dynamic\.bcett\.byml\.zs$/.exec(o.target ?? "");
      if (!m) throw new Error(`a starter in another file: ${o.target}`);
      out.push({ age: m[1] === "Child" ? "child" : "adult", hash: op.hash!, at: op.value });
    }
  return out;
}
/** A start of the game with `plan` in force (null: with no seed). */
async function startWith(game: FakeGame, plan: Plan | null): Promise<void> {
  const parts = plan ? toParts(plan) : [];
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? (k ? "" : "none"));
  await game.frames(1);
  if (game.content?.error) throw new Error(`the content module failed: ${game.content.error}`);
  const said = plan ? "content: seed 101" : "content: no seed yet";
  if (!game.logs.some((l) => l.text.startsWith(said))) throw new Error(`not said: ${said}: ${game.logs.map((l) => l.text).filter((t) => t.startsWith("content")).join(" // ")}`);
}
const madeWith = (dr: DoorsPlan | null): Plan => {
  const pb = new PlanBuilder(101, "st", "mk");
  pb.fp = FP;
  pb.dr = dr;
  return pb.build();
};
/** The seeds of the tests of bug 291: every dungeon behind its own door, and three moved (Jabu-Jabu's among them) */
const seedsOut = (): [string, Plan][] => [["no door moved", madeWith(null)],
  ["doors moved", madeWith(doorsPlan(seed(), { places: places(), bossFlow: bossFlow(), warpFlow: warpFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn"))]];

export default {
  "bug 291: out of Jabu-Jabu's mouth and out of the Ice Cavern there is an arrival point for either age: the wrong age's is the door to Zora's Domain": {
    fake: true, run: async (game, assert) => {
      const own = starts();
      await game.start();
      for (const [seedName, plan] of seedsOut()) {
        await startWith(game, plan);
        const table = startsServed(game), black: string[] = [];
        // (whatever dungeon stands behind the door: its way out has the door's own fields, the map by age and this point)
        for (const age of ["child", "adult"] as const) for (const point of [MOUTH, ICE, ICE_BACK, `${ICE_BACK}_Air`]) {
          const at = table[FOUNTAIN[age]][point], was = own[FOUNTAIN[age]][point];
          if (!at) { black.push(`${age} at ${point}`); continue; }
          assert.deepEqual(at, was ?? own[FOUNTAIN[age]][FROM_DOMAIN], `${seedName}: ${age} at ${point}: ${was ? "where he always arrived" : "at the door to Zora's Domain"}`);
        }
        assert.equal(black.length, 0, `${seedName}: no arrival point, a black screen: ${black.join(", ")}`);
      }
    },
  },
  "bug 291: out of Jabu-Jabu's mouth and out of the Ice Cavern the arrival scene has its one starter for either age: never swallowed, just swallowed, or out before": {
    fake: true, run: async (game, assert) => {
      await game.start();
      for (const [seedName, plan] of seedsOut()) {
        await startWith(game, plan);
        const all = ownStarters(), added = addedStarters(game), black: string[] = [];
        for (const { age, at } of added) {
          const cond = at.Presence;
          if (cond) assert.ok([MOUTH_OPEN, FISH].includes(cond.FlagName) && cond.IsCheckLazy === false, "under no other flag than Jabu-Jabu's two");
          all[age].push({ name: at.Name ?? "", own: false, there: (f) => !cond || (cond.FlagName === FISH ? f.fish : f.opened) !== cond.IsNegation });
        }
        for (const age of ["child", "adult"] as const) for (const f of LEAVING) for (const point of [MOUTH, ICE, ICE_BACK, FROM_DOMAIN]) {
          const there = all[age].filter((x) => x.name === point && x.there(f)), who = `${age} at ${point}, ${f.said}`;
          if (!there.length) { black.push(who); continue; }
          // (two: ours would start the scene and be taken away in the middle of it, as the mouth's flag comes on)
          assert.equal(there.length, 1, `${seedName}: ${who}: one starter, no doubt which`);
          // (where the game has its own, that one: nothing changes for the arrivals that were good)
          assert.equal(there[0].own, ownStarters()[age].some((x) => x.name === point && x.there(f)), `${seedName}: ${who}: the game's own where it has one`);
        }
        assert.equal(black.length, 0, `${seedName}: no starter, no arrival scene, a black screen: ${black.join("; ")}`);
      }
    },
  },
  "bug 291: a run can read both flags of Jabu-Jabu in the log: as Link left, as he arrived, and each change after it": {
    fake: true, run: async (game, assert) => {
      keepSeed(game, 5);
      await game.start();
      const said = (): string[] => game.logs.map((l) => l.text).filter((t) => t.startsWith("fountain: "));
      const set = (f: string, v: number): void => { game.setFlag(f, v, { kind: "bool" }); };
      set(MOUTH_OPEN, 0); set(FISH, 0);
      game.enterMap("InsideJabuJabuBelly", { age: "child" }); await game.frames(SAID);
      set(FISH, 1); await game.frames(5);
      assert.deepEqual(said(), [], "nothing outside the fountain");
      game.setState({ mode: "loading" }); await game.frames(5);
      game.enterMap(FOUNTAIN.child, { age: "child" }); await game.frames(5);
      assert.equal(said().length, 1, "one line an arrival");
      assert.ok(said()[0].includes(`left InsideJabuJabuBelly with ${MOUTH_OPEN}=0 ${FISH}=1`) && said()[0].includes(`arrived in ${FOUNTAIN.child} (child) with ${MOUTH_OPEN}=0 ${FISH}=1`), said()[0]);
      set(MOUTH_OPEN, 1); await game.frames(5);
      assert.equal(said().length, 2, "the change, once");
      assert.ok(said()[1].includes(`now ${MOUTH_OPEN}=1 ${FISH}=1`), said()[1]);
      await game.frames(60 * 40); set(MOUTH_OPEN, 0); await game.frames(5);
      assert.equal(said().length, 2, "read for a short while alone");
      game.setState({ mode: "loading" }); await game.frames(5);
      game.enterMap(FOUNTAIN.adult, { age: "adult" }); await game.frames(5);
      assert.equal(said().length, 3, "each arrival");
      // (a save loaded where he stands is an arrival too, and the frames of a boss dream, when nothing may write, are read)
      game.setState({ mode: "loading" }); await game.frames(5);
      game.enterMap(FOUNTAIN.adult, { age: "adult" }); await game.frames(5);
      assert.ok(said().length === 4 && said()[3].includes(`left ${FOUNTAIN.adult} with ${MOUTH_OPEN}=0 ${FISH}=1`), said().at(-1));
      game.enterMap("DodongoStage", { age: "adult" }); await game.frames(5);
      game.setState({ mode: "loading" }); await game.frames(5);
      game.enterMap(FOUNTAIN.adult, { age: "adult" }); await game.frames(5);
      assert.ok(said().length === 5 && said()[4].includes(`left DodongoStage with ${MOUTH_OPEN}=0 ${FISH}=1`), said().at(-1));
      assert.deepEqual([game.flag(MOUTH_OPEN), game.flag(FISH)], [0, 1], "read, never written");
      assert.deepEqual(game.faults, []);
    },
  },
  "bug 291: the starters added lead nowhere, show on no map, each has a hash of its own, and are in no game without a seed": {
    fake: true, run: async (game, assert) => {
      await game.start();
      for (const [seedName, plan] of seedsOut()) {
        await startWith(game, plan);
        const added = addedStarters(game);
        assert.equal(added.length, 4, `${seedName}: the adult's one, the child's three`);
        assert.equal(new Set(added.map((x) => x.hash)).size, 4);
        for (const { hash, at } of added) {
          assert.match(hash, /^0x[0-9a-f]{16}$/);
          assert.deepEqual(at.Dynamic, { IsNoDisplayMapIcon: true }, "no way out of its own: the game's own bare starter, the last battle's, has this alone");
          assert.equal(at.Translate?.length, 3);
        }
        const files = Object.values(game.content?.outputs ?? {}).filter((o) => typeof o === "object" && (o as { target?: string }).target && JSON.stringify(o).includes(STARTER));
        assert.equal(files.length, 2, `${seedName}: one patch a map file`);
        countedAsDeclared(game, assert);
      }
      await startWith(game, null);
      assert.equal(JSON.stringify(game.content?.outputs ?? {}).includes(STARTER), false, "no seed: none added");
    },
  },
  "bug 291: no point the game has is changed, one declaration, counted; with no seed the game's table is its own": {
    fake: true, run: async (game, assert) => {
      await game.start();
      for (const [seedName, plan] of seedsOut()) {
        await startWith(game, plan);
        const table = startsServed(game), own = starts();
        for (const [map, points] of Object.entries(own)) for (const [name, at] of Object.entries(points)) assert.deepEqual(table[map][name], at, `${seedName}: ${map} ${name}`);
        assert.deepEqual(table.IceCavern, own.IceCavern, "no other map has a new point");
        const ours = Object.values(game.content?.outputs ?? {}).filter((o) => typeof o === "object" && (o as { target?: string }).target === STARTS);
        assert.equal(ours.length, 1, `${seedName}: one patch of the table`);
        countedAsDeclared(game, assert);
      }
      await startWith(game, null);
      assert.equal(JSON.stringify(game.content?.outputs ?? {}).includes(STARTS), false, "no seed: not patched");
    },
  },
  "pure: the doors led elsewhere: each moved door's Dynamic, its own keys kept; Jabu-Jabu's swallow; the boss rooms' requests, rows and checks": {
    fake: true, run: async (_game, assert) => {
      const ds = seed(), all = places();
      const want = factsToRead(ds);
      assert.ok(want.bossFlow === K.doorFrom && want.jabuFlow === K.jabuFlow, "both flows read");
      const part = doorsPlan(ds, { places: all, bossFlow: bossFlow(), warpFlow: warpFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn");
      assert.ok(part);
      const dr = expandDoors(part!);
      // (kept small: each file and each door's ENTRANCE_DEST values once)
      assert.ok(part!.f.length <= part!.p.length && part!.d.length <= 2 * part!.p.length, "files and values kept once");
      assert.equal(dr.dm.length, 3);
      assert.equal(dr.bm.length, 3);
      const byId = new Map(all.map((p) => [p.id, p] as const));
      // the way in: each moved dungeon's door (every map of it) leads where the dungeon behind it is entered; its own keys kept
      for (const [door, to] of dr.dm) {
        for (const stem of K.doors[door][0]) {
          const p = all.find((x) => x.file === `Banc/${stem}_Static.bcett.byml.zs` && x.name === K.doors[door][1])!;
          const set = dr.p.find(([f, i]) => f === p.file && i === p.id);
          assert.ok(set, `${door}'s door in ${stem} set`);
          assert.equal(set![2].NextBancParamNameChild, to, `${door}'s door leads to ${to}`);
          assert.equal(set![2].FirstEventName, (p.params as Record<string, unknown>).FirstEventName, "its own FirstEventName kept");
          assert.equal(Object.keys(set![2]).join(), Object.keys(set![2]).sort().join(), "keys sorted");
        }
        // the way out of the dungeon behind it: out where this door is
        const out = all.find((x) => x.file === outFile(to) && x.name === K.doors[to][2])!;
        const set = dr.p.find(([f, i]) => f === out.file && i === out.id);
        assert.equal(set?.[2].NextBancParamNameChild, `Outside_${door}`, `${to}'s way out leads out of ${door}'s door`);
      }
      // no other door, nor any _Other placement, changed
      for (const [, id] of dr.p) assert.ok(!byId.get(id)!.name!.endsWith("_Other"));
      // Jabu-Jabu's swallow: before it, RaceOn to a map change where his door now leads; the arrays left out
      const ops = new Map(dr.o.map(([t, o]) => [t, o as Record<string, unknown>[]]));
      const sw = ops.get(K.jabuFlow)!;
      const go = sw.find((o) => o.id === "JabuSwallow")!, iff = sw.find((o) => o.id === "JabuSwallowIf")!;
      const behindJabu = new Map(ds.behind).get(K.jabu)!;
      assert.equal((go.params as Record<string, unknown>).NextBanc, behindJabu);
      assert.ok(!("NextPosition" in (go.params as object)) && !("NextStartRot" in (go.params as object)));
      assert.equal(go.next, "After");
      assert.deepEqual([iff.before, iff.flag, iff.then], ["Swallow", ":RaceOn", "JabuSwallow"]);
      assert.deepEqual(Object.keys(doorStartFlags(ds)).sort(), K.jabuMouth.map(([n]) => n).sort());
      // the boss rooms: each moved room's request asks our event; its rows; its checks before its host's first event
      for (const [room] of dr.bm) {
        const req = dr.r.find(([f]) => f === outFile(room))!;
        assert.equal(req[2], bossEvent(K, room));
        assert.equal((byId.get(req[1])!.params as Record<string, unknown>).RequestEventName, K.rooms[room][0], "the fight's request, not the other");
      }
      const [t0, rows0] = dr.w[0], [t1, rows1] = dr.w[1];
      assert.deepEqual([t0, t1], [K.tables[0], K.tables[1]]);
      assert.equal(rows0.length, 3);
      // (the analyzed rows keep the template's SubFlowList: their flow is the whole rematches' flow, whose subflows' files
      //  the event needs. Emptied as Python's (whose flow of its own had no subflow), the room's request played a
      //  one-frame scene over and over and never ran its checks, w2d7-w2d10; kept, Link was sent on, w2d11)
      for (const r of rows1 as { set?: Record<string, unknown> }[]) assert.ok(!r.set || !("SubFlowList" in r.set), `the template's SubFlowList kept: ${JSON.stringify(r)}`);
      // each row's entry point: the room's own boss's rematch (written out here, not HOSTS)
      const REMATCH: Record<string, string> = { InsideTheDekuTree: "Rematch_Gohma", DodongoCavern: "Rematch_Dodongo", ForestTemple: "Rematch_PhantomGanon",
        FireTemple: "Rematch_Volvagia", WaterTemple: "Rematch_Morpha", ShadowTemple: "Rematch_Bongobongo", SpiritTemple: "Rematch_Twinrova" };
      for (const r of rows0 as { key: string; set: { EntryPointName: string } }[]) {
        const room = dr.bm.find(([d]) => bossEvent(K, d) === r.key)![0];
        assert.equal(r.set.EntryPointName, REMATCH[room], r.key);
      }
      const boss = ops.get(K.doorFrom)!;
      dr.bm.forEach(([room, to], n) => {
        const here = boss.find((o) => o.id === `B${n}IfHere`)!, walk = boss.find((o) => o.id === `B${n}IfWalk`)!;
        assert.equal(here.before, `First_${HOSTS[room]}`);
        assert.equal(here.flag, ds.flag);
        assert.equal(walk.flag, `:${BOSS_ROOMS_FLAG}`);
        assert.equal(walk.before, here.before);
        // (the boss flag asked first: put in first, the second check goes on its clear side; swapped, Link sent here goes on)
        assert.ok(boss.indexOf(here) < boss.indexOf(walk), "IfHere before IfWalk");
        const g = boss.find((o) => o.id === `B${n}Go`)!.params as Record<string, unknown>;
        assert.equal(g.NextBanc, to);
        assert.equal(g.NextStartPos, K.rooms[to][1]);
        assert.ok(!("NextPosition" in g));
      });
      // what the content module declares
      const files = new Set(dr.p.map(([f]) => f));
      assert.equal(placementPatches(dr!).length, files.size);
      // (three requests, two tables, the rematches' flow, the warps' flow and the boss rooms' six flags (bug 621: the
      //  warps' flow and five of the flags are new), Jabu-Jabu's flow)
      assert.equal(doorDeclarations(part!), files.size + 3 + 2 + 1 + 1 + 6 + 1);
      // the served maps read with this seed in force: the game's own again, so the next seed is made from them
      const served = all.map((p) => {
        const set = dr.p.find(([f, i]) => f === p.file && i === p.id), req = dr.r.find(([f, i]) => f === p.file && i === p.id);
        return set ? { ...p, params: set[2] } : req ? { ...p, params: { RequestEventName: req[2] } } : p;
      });
      const back = unapplied(served, part!, K);
      for (const p of back) {
        const o = byId.get(p.id)!.params as Record<string, unknown>, now = p.params as Record<string, unknown>;
        assert.deepEqual(Object.keys(now).sort().map((x) => [x, now[x]]), Object.keys(o).sort().map((x) => [x, o[x]]), `${p.file} ${p.id} the game's again`);
      }
      const own = (name: string): boolean => name.startsWith("willow-woods.");
      const again = doorsPlan(ds, { places: back, bossFlow: servedBossFlow(), warpFlow: warpFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn", own);
      assert.deepEqual(JSON.stringify(again), JSON.stringify(part), "the same plan from the served files");
    },
  },
  "pure: the rematches' flow's twin (DreamBossStage.110, the one the game plays) gets the same checks: a moved boss room led on (w2d7-w2d8: only the first file had them, the room's request played the game's own rematch, a one-frame scene over and over)": {
    fake: true, run: async (_game, assert) => {
      const ds = seed(), all = places();
      const twin = "Event/EventFlow/DreamBossStage.110.bfevfl.zs";
      assert.equal(factsToRead(ds).bossTwin, twin, "the twin read with the flow");
      const part = doorsPlan(ds, { places: all, bossFlow: bossFlow(), bossTwin: bossFlow(), warpFlow: warpFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn")!;
      const o = expandDoors(part).o;
      const first = o.find(([t]) => t === K.doorFrom), second = o.find(([t]) => t === twin);
      assert.ok(first && second, `both flows patched: ${o.map(([t]) => t).join(", ")}`);
      assert.equal(JSON.stringify(second![1]), JSON.stringify(first![1]), "the same checks in both");
      assert.ok(declarations(fromParts(toParts((() => { const pb = new PlanBuilder(101, "st", "mk"); pb.dr = part; return pb.build(); })()))!) >= doorDeclarations(part));
      // a twin whose hosts' first events are not the flow's: the seed stops (its checks would go to the wrong events)
      const odd = bossFlow();
      const moved = flow(odd.events.map((e) => (e.name === `First_${HOSTS[part.bm[0][0]]}` ? { ...e, name: "Elsewhere" } : e)),
        [...odd.entries].map(([h, f]) => [h, f === `First_${HOSTS[part.bm[0][0]]}` ? "Elsewhere" : f] as [string, string]));
      assert.throws(() => doorsPlan(ds, { places: all, bossFlow: bossFlow(), bossTwin: moved, warpFlow: warpFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn"));
      // a game with no twin: the one flow
      const one = expandDoors(doorsPlan(ds, { places: all, bossFlow: bossFlow(), bossTwin: null, warpFlow: warpFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn")!).o;
      assert.deepEqual(one.filter(([t]) => t.includes("DreamBossStage")).map(([t]) => t), [K.doorFrom]);
    },
  },
  "pure: nothing moved: no plan; a door with an odd value or two doors of one name stop the seed": {
    fake: true, run: async (_game, assert) => {
      const still: DoorsSeed = { behind: DUNGEONS.map((d) => [d, d] as const), fights: Object.keys(K.rooms).map((d) => [d, d] as const), flag: null, k: K };
      assert.equal(doorsPlan(still, { places: [], bossFlow: null, jabuFlow: null, templateHasSubFlows: false }, ":RaceOn"), null);
      assert.deepEqual(factsToRead(still), { maps: [], bossFlow: null, bossTwin: null, warpFlow: null, jabuFlow: null });
      const ds = seed(), all = places();
      const door = all.find((p) => p.actor === K.actor && !p.name!.endsWith("_Other") && p.file.includes(K.doors[ds.behind.find(([a, b]) => a !== b)![0]][0][0]))!;
      const odd = all.map((p) => (p === door ? { ...p, params: { ...(p.params as object), Number: 3 } } : p));
      assert.throws(() => doorsPlan(ds, { places: odd, bossFlow: bossFlow(), warpFlow: warpFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: false }, ":RaceOn"));
      assert.throws(() => doorsPlan(ds, { places: [...all, { ...door, id: "ffffffffffffffff" }], bossFlow: bossFlow(), warpFlow: warpFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: false }, ":RaceOn"));
      assert.throws(() => doorsPlan({ ...ds, flag: null }, { places: all, bossFlow: bossFlow(), warpFlow: warpFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: false }, ":RaceOn"));
    },
  },
  "pure: a door seed with another dungeon behind Jabu-Jabu's door starts with his mouth open and the fish given (bug 298)": {
    fake: true, run: async (_game, assert) => {
      // his AI opens the mouth only under GaveFishToJabJab; JabJabOpenedMouth alone takes the air wall out of a shut mouth
      const start = doorStartFlags(seed());
      assert.equal(start.JabJabOpenedMouth, true, "his mouth's flag");
      assert.equal(start.GaveFishToJabJab, true, "the fish's flag with his mouth's (the seed maker's JABU_MOUTH, Hookshot-next-seed 34d1f89f)");
      assert.equal(start["HavePlayedEvent.Dm_Zora_0010"], true, "King Zora's scene's flag");
      const still: DoorsSeed = { behind: DUNGEONS.map((d) => [d, d] as const), fights: Object.keys(K.rooms).map((d) => [d, d] as const), flag: null, k: K };
      assert.deepEqual(doorStartFlags(still), {}, "his belly behind his own door: no starting flags");
    },
  },
  "the plan keeps the doors: set before the build they are in it, made whole again from its parts; set after, refused": {
    fake: true, run: async (_game, assert) => {
      const part = doorsPlan(seed(), { places: places(), bossFlow: bossFlow(), warpFlow: warpFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn")!;
      const pb = new PlanBuilder(101, "st", "mk");
      pb.dr = part;
      const plan = pb.build();
      assert.ok(plan.dr, "the doors in the built plan");
      const back = fromParts(toParts(plan));
      assert.ok(back && back.dr, "the doors through the restart settings");
      assert.equal(JSON.stringify(expandDoors(back!.dr!)), JSON.stringify(expandDoors(part)));
      assert.ok(declarations(plan) >= doorDeclarations(part) && doorDeclarations(part) > 0);
      const late = new PlanBuilder(101, "st", "mk");
      late.build();
      assert.throws(() => { late.dr = part; });
    },
  },
  "pure: in play: a dungeon's maps, sent to a boss's room": {
    fake: true, run: async (_game, assert) => {
      assert.ok(inDungeon("ForestTemple", "ForestTemple") && inDungeon("ForestTemple_Boss", "ForestTemple"));
      assert.ok(!inDungeon("ForestTempleX", "ForestTemple") && !inDungeon(null, "ForestTemple"));
      const moved = [["FireTemple", "ShadowTemple"], ["ShadowTemple", "FireTemple"]] as const;
      assert.equal(sentHere("FireTemple", "ShadowTemple", true, moved), "ShadowTemple");
      assert.equal(sentHere("FireTemple", "ShadowTemple", false, moved), null);
      assert.equal(sentHere("ShadowTemple", "ShadowTemple", true, moved), null);
      assert.equal(mapOf("KokiriForest/KokiriForest_Child"), "KokiriForest_Child");
    },
  },
  "real game: the doors and boss rooms read back as the seed says, and in play a door and a boss room lead where the seed says": {
    game: true, timeout: 60 * 60 * 12, run: async (game, assert) => {
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|check:|no seed:)/.test(l.text)), 1800);
      if (!game.logs.some((l) => l.text.startsWith("check:"))) game.skip("this start made the seed: the next start plays it");
      await game.waitFor(() => game.logs.some((l) => l.text.startsWith("check doors: ")), 3600);
      const back = game.logs.find((l) => l.text.startsWith("check doors: "))!.text;
      log.info(`[doors] ${back}`);
      if (back.includes("none led elsewhere")) game.skip("this seed leads no door elsewhere");
      const m = /^check doors: (\d+) of (\d+) placements.*?, (\d+) of (\d+) rows, (\d+) of (\d+) flow events/.exec(back);
      assert.ok(m && m[1] === m[2] && m[3] === m[4] && m[5] === m[6], back);
      if (!game.logs.some((l) => l.text.startsWith("door drive: "))) game.skip("the setting doorDrive is not set");
      await game.waitFor(() => game.logs.some((l) => l.text === "door drive: end"), 60 * 60 * 10);
      for (const l of game.logs.filter((x) => x.text.startsWith("door drive: ") || x.text.startsWith("boss doors: "))) log.info(`[doors] ${l.text}`);
      const ends = game.logs.filter((l) => /^door drive: \w+: ended in /.test(l.text)).map((l) => l.text);
      assert.ok(ends.length > 0, "no step ended");
      for (const e of ends) assert.ok(e.endsWith(",true]"), e);
    },
  },
} satisfies Tests;
