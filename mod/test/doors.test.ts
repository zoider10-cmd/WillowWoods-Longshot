// Stage F's tests in the fake game: Dungeon entrances and Boss shuffle (src/doors.ts) from made-up doors, requests and
// flows (no game data: the seed maker's consts name the maps and doors, their Dynamics and the flows' events are made
// up here). What the real game's files give is tools/diff_doors.py's (the plan against Python's files, 22 seeds).

import type { Tests } from "longshot/testing";
import { PlanBuilder, declarations, fromParts, toParts } from "../src/plan.ts";
import log from "longshot/log";
import tables from "../data/tables.json" with { type: "json" };
import type { Flow, FlowEvent } from "../src/evflread.ts";
import {
  BOSS_ROOMS_FLAG, HOSTS, bossEvent, doorConsts, doorDeclarations, doorStartFlags, doorsPlan, expandDoors, doorsToRead, factsToRead, inDungeon,
  mapOf, outFile, placementPatches, sentHere, unapplied, type DoorsSeed, type Place,
} from "../src/doors.ts";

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
/** the same as served with a seed in force: this mod's two checks before each host's first event */
function servedBossFlow(): Flow {
  const f = bossFlow(), events = [...f.events], entries = new Map(f.entries);
  for (const h of Object.values(HOSTS)) {
    const first = f.entries.get(h)!;
    events.push(ev(`willow-woods-way2.If1_${h}`, { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool", cases: new Map([[0, "Change"], [1, `willow-woods-way2.If2_${h}`]]) }));
    events.push(ev(`willow-woods-way2.If2_${h}`, { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool", cases: new Map([[0, "Change"], [1, first]]) }));
    entries.set(h, `willow-woods-way2.If1_${h}`);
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

export default {
  "pure: the doors led elsewhere: each moved door's Dynamic, its own keys kept; Jabu-Jabu's swallow; the boss rooms' requests, rows and checks": {
    fake: true, run: async (_game, assert) => {
      const ds = seed(), all = places();
      const want = factsToRead(ds);
      assert.ok(want.bossFlow === K.doorFrom && want.jabuFlow === K.jabuFlow, "both flows read");
      const part = doorsPlan(ds, { places: all, bossFlow: bossFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn");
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
      assert.equal(doorDeclarations(part!), files.size + 3 + 2 + 2 + 1);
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
      const own = (name: string): boolean => name.startsWith("willow-woods-way2.");
      const again = doorsPlan(ds, { places: back, bossFlow: servedBossFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn", own);
      assert.deepEqual(JSON.stringify(again), JSON.stringify(part), "the same plan from the served files");
    },
  },
  "pure: the rematches' flow's twin (DreamBossStage.110, the one the game plays) gets the same checks: a moved boss room led on (w2d7-w2d8: only the first file had them, the room's request played the game's own rematch, a one-frame scene over and over)": {
    fake: true, run: async (_game, assert) => {
      const ds = seed(), all = places();
      const twin = "Event/EventFlow/DreamBossStage.110.bfevfl.zs";
      assert.equal(factsToRead(ds).bossTwin, twin, "the twin read with the flow");
      const part = doorsPlan(ds, { places: all, bossFlow: bossFlow(), bossTwin: bossFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn")!;
      const o = expandDoors(part).o;
      const first = o.find(([t]) => t === K.doorFrom), second = o.find(([t]) => t === twin);
      assert.ok(first && second, `both flows patched: ${o.map(([t]) => t).join(", ")}`);
      assert.equal(JSON.stringify(second![1]), JSON.stringify(first![1]), "the same checks in both");
      assert.ok(declarations(fromParts(toParts((() => { const pb = new PlanBuilder(101, "st", "mk"); pb.dr = part; return pb.build(); })()))!) >= doorDeclarations(part));
      // a twin whose hosts' first events are not the flow's: the seed stops (its checks would go to the wrong events)
      const odd = bossFlow();
      const moved = flow(odd.events.map((e) => (e.name === `First_${HOSTS[part.bm[0][0]]}` ? { ...e, name: "Elsewhere" } : e)),
        [...odd.entries].map(([h, f]) => [h, f === `First_${HOSTS[part.bm[0][0]]}` ? "Elsewhere" : f] as [string, string]));
      assert.throws(() => doorsPlan(ds, { places: all, bossFlow: bossFlow(), bossTwin: moved, jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn"));
      // a game with no twin: the one flow
      const one = expandDoors(doorsPlan(ds, { places: all, bossFlow: bossFlow(), bossTwin: null, jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn")!).o;
      assert.deepEqual(one.filter(([t]) => t.includes("DreamBossStage")).map(([t]) => t), [K.doorFrom]);
    },
  },
  "pure: nothing moved: no plan; a door with an odd value or two doors of one name stop the seed": {
    fake: true, run: async (_game, assert) => {
      const still: DoorsSeed = { behind: DUNGEONS.map((d) => [d, d] as const), fights: Object.keys(K.rooms).map((d) => [d, d] as const), flag: null, k: K };
      assert.equal(doorsPlan(still, { places: [], bossFlow: null, jabuFlow: null, templateHasSubFlows: false }, ":RaceOn"), null);
      assert.deepEqual(factsToRead(still), { maps: [], bossFlow: null, bossTwin: null, jabuFlow: null });
      const ds = seed(), all = places();
      const door = all.find((p) => p.actor === K.actor && !p.name!.endsWith("_Other") && p.file.includes(K.doors[ds.behind.find(([a, b]) => a !== b)![0]][0][0]))!;
      const odd = all.map((p) => (p === door ? { ...p, params: { ...(p.params as object), Number: 3 } } : p));
      assert.throws(() => doorsPlan(ds, { places: odd, bossFlow: bossFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: false }, ":RaceOn"));
      assert.throws(() => doorsPlan(ds, { places: [...all, { ...door, id: "ffffffffffffffff" }], bossFlow: bossFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: false }, ":RaceOn"));
      assert.throws(() => doorsPlan({ ...ds, flag: null }, { places: all, bossFlow: bossFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: false }, ":RaceOn"));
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
      const part = doorsPlan(seed(), { places: places(), bossFlow: bossFlow(), jabuFlow: jabuFlow(), templateHasSubFlows: true }, ":RaceOn")!;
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
