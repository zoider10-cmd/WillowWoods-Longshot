import type { Tests } from "longshot/testing";
import { LOOK_FROM, PICKUP_BASE } from "../src/drops.ts";
import { additions, baseStamp, baseRows, verifyCopies } from "../src/pouchcopies.ts";
import { modWord } from "../src/race.ts";
import { MOD_ID } from "../src/fixed.ts";
import { scenePatches, verifyFixAsset } from "../src/fixassets.ts";
import { forestPatches } from "../src/forest.ts";
import { videoPatches } from "../src/videos.ts";
import { PRACTICE } from "../src/practice.ts";
import { songFlows } from "../src/songs.ts";

export default {
  "No Logic verifies a lesson query even in a file without a prize edit": {
    fake: true, run: async (_game, assert) => {
      const flow = "Event/EventFlow/fixture.bfevfl.zs";
      const songs = { mark_song_saria: "marker" };
      const lessonMarks = { ids: [], routes: [{ f: "marker", flow, q: [["Ask", "Yes", "No"] as const] }] };
      assert.equal(songFlows({ songs, lessonMarks, nl: true }).has(flow), true);
      assert.equal(songFlows({ songs, lessonMarks }).has(flow), false);
      assert.equal(songFlows({ songs: {}, lessonMarks, nl: true }).has(flow), false);
      const empty = { ids: [], routes: [{ f: "marker", flow, q: [] }] };
      assert.equal(songFlows({ songs, lessonMarks: empty, nl: true }).has(flow), false);
      assert.equal(songFlows({ songs, lessonMarks, nl: true }).has("other"), false);
    },
  },
  "Magic pouch keeps shelf prices and both pickup donors": {
    fake: true, run: async (_game, assert) => {
      const extra = additions({
        F: ["fixture"], I: ["Item_Bomb"], cp: [],
        dp: { s: [[0,0,0,0]], k: [[0,{},[]]], l: [[0,0]], c: [], w: [] },
        sh: { S: [{ id: "kokiri_1", item: "Item_DinFire", price: 70 }] },
      } as never, true);
      assert.equal(extra.length, 3);
      assert.equal(extra[0].donor, PICKUP_BASE);
      assert.equal(extra[1].donor, LOOK_FROM);
      assert.equal(extra[2].donor, "Item_DinFire");
      assert.equal(extra[2].price, 70);
    },
  },
  "Magic pouch yields between batches without losing late changes": {
    fake: true, run: async (_game, assert) => {
      const rows = Array.from({ length: 260 }, (_, i) => ({ key: String(i), value: (): string => "same" }));
      let pauses = 0;
      const stamp = await baseStamp(rows, false, async () => { pauses++; });
      assert.ok(pauses >= 2, "pouch hashing monopolized a frame");
      assert.equal(stamp, await baseStamp(rows));
      rows[259].value = () => "different";
      assert.ok(stamp !== await baseStamp(rows));
    },
  },
  "Magic pouch restores only the expected capacities before checking the original stamp": {
    fake: true, run: async (_game, assert) => {
      const row = (key: string, mp: number, other = 3) => ({key, value: () => JSON.stringify([
        ["ExpansionAvility", [0xa0, "MPMaxUP"]], ["MPMax", [0xd1, mp]], ["Other", [0xd1, other]],
      ])});
      const rows = (mp: number) => [...Array.from({length:23}, (_,i) => row("single"+i,mp)),
        row("Item_FairyBless_MPDouble",48), row("Pouch_FairyBless_MPDouble",48)];
      const stamp = await baseStamp(rows(24));
      // Preparing again can follow a changed installation or an unapplied seed.
      assert.equal(await baseStamp(rows(24), "prepare"), stamp);
      assert.equal(await baseStamp(rows(0), "prepare"), stamp);
      for (const broken of [[row("single0",24), ...rows(0).slice(1)], [...rows(0),row("extra",0)]]) {
        let rejected = false;
        try { await baseStamp(broken, "prepare"); } catch { rejected = true; }
        assert.ok(rejected, "partial or unexpected Magic table accepted");
      }
      assert.equal(await verifyCopies(rows(0), [], 25, undefined, [], true),null);
      const verify = (table: ReturnType<typeof rows>) => verifyCopies(table, [], 25, stamp, [], true);
      assert.equal(await verify(rows(0)), "0 verified item copies");
      const changed = rows(0);
      changed[0] = row("single0",0,4);
      assert.equal(await verify(changed),null);
      const wrong = rows(0);
      wrong[23] = row("Item_FairyBless_MPDouble",0);
      for (const bad of [wrong, rows(24)]) {
        let refused = false;
        try { refused = await verify(bad) === null; } catch { refused = true; }
        assert.ok(refused);
      }
      const key = "Item_" + modWord(MOD_ID) + "_shelf";
      const extra = [{key,donor:"single0",price:70}];
      const withPrice = (price: number) => [...rows(0),{key,value:()=>JSON.stringify([
        ["BuyingPrice",[0xd1,price]], ...JSON.parse(rows(0)[0].value()), ["SellingPrice",[0xd1,1]],
      ])}];
      assert.equal(await verifyCopies(withPrice(70),[],25,stamp,extra,true),"1 verified item copies");
      assert.equal(await verifyCopies(withPrice(69),[],25,stamp,extra,true),null);
    },
  },
  "Magic pouch accepts verified same-size edits only on Magic seeds": {
    fake: true, run: async (_game, assert) => {
      const path = "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs";
      const test = (magic: boolean, ok: boolean) => verifyFixAsset(path, [80,1], [80,2], new Set(), [], [], async () => new Map(),
        () => ok ? "verified meter rows" : null, magic);
      assert.equal(await test(true,true), "verified meter rows");
      assert.equal(await test(true,false), null);
      assert.equal(await test(false,true), null);
    },
  },
  "Default 78501 verifies the exact copied pouch rows": {
    fake: true, run: async (_game, assert) => {
      const path = "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs";
      const copies = ["Fairy", "Time"].map(x => ({
        item: "Item_Ocarina_" + x, id: "HeldOcarina" + x, from: "Item_Melody_SunSong", model: "", components: {},
      }));
      const row = (key: string, value = "same") => ({ key, value: () => value });
      const rows = [row("Item_ScrubBusinessSeed"), ...copies.map(cp => row("Item_" + modWord(MOD_ID) + "_" + cp.id))];
      const check = (served = rows, size = 49608, target = path) =>
        verifyFixAsset(target, [49372, 1], [size, 2], new Set(), [], [], async () => new Map(),
          async () => verifyCopies(served, copies, 1, await baseStamp(rows)));
      assert.equal(baseRows(rows), 1);
      assert.equal(await check(), "2 verified item copies");
      assert.equal(await check(rows.map(r => row(r.key, "changed"))), null, "donor and both copies changed");
      assert.equal(await check([row("wrong"), ...rows.slice(1)]), null);
      assert.equal(await check([...rows, row(rows[1].key + "Leftover")]), null);
      assert.equal(await check(rows.slice(1)), null);
      assert.equal(await check([...rows, row("extra")]), null);
      assert.equal(await check([rows[0], rows[1], rows[1]]), null);
      assert.equal(await check([rows[0], rows[1], row(rows[2].key, "wrong")]), null);
      assert.equal(await check(rows, 49372), null);
      assert.equal(await check(rows, 49608, "RSDB/ActorInfo.Product.111.rstbl.byml.zs"), null);
    },
  },
  "quiet lessons still require all the live practice redirects": {
    fake: true, run: async (_game, assert) => {
      const patches = scenePatches({practice: 4095}, true);
      assert.equal(patches.length, 12);
      for (const lesson of PRACTICE) {
        const patch = patches.find(p => p.target === lesson.file)!;
        assert.equal(patch.flow.length, lesson.steps.length);
        const graph = new Map(patch.flow.map(op =>
          [MOD_ID + "." + op.id, { cases: new Map([[0, op.then], [1, op.before]]) }] as const));
        const check = () => verifyFixAsset(lesson.file, [100, 1], [150, 2], new Set([lesson.file]), [], patches, async () => graph);
        assert.equal(await check(), "cutscene redirects verified");
        graph.delete(MOD_ID + "." + patch.flow[0].id);
        assert.equal(await check(), null);
      }
    },
  },
  "fresh door_story assets accept only the planned cutscene redirects": {
    fake: true, run: async (_game, assert) => {
      const scenes = [...videoPatches(3), ...forestPatches()];
      const plan = { videos: 3, forestSkip: true };
      assert.deepEqual(scenePatches(plan, true), scenes);
      assert.deepEqual(scenePatches(plan, false), []);
      assert.deepEqual(scenePatches({}, true), []);
      for (const [name, length, hash, size, actual] of [
        ["Dm_SY_BancChange_EscapeDungeon", 97464, 0x4503d1a6, 111016, 0xb45f73e],
        ["Goto_HyruleCastle", 98672, 0x49990f00, 120888, 0x6e118841],
      ] as const) {
        const path = "Event/EventFlow/" + name + ".bfevfl.zs";
        const graph = new Map<string, { cases: Map<number, string>; params?: {GameDataName: string} }>();
        for (const p of scenes) if (p.target === path) for (const op of p.flow)
          graph.set(MOD_ID + "." + op.id, { cases: new Map([[0, op.then], [1, op.before]]) });
        const check = (enabled = true, bytes = Number(size), digest = Number(actual)) =>
          verifyFixAsset(path, [length, hash], [bytes, digest], new Set(), [], enabled ? scenes : [], async () => graph);
        assert.ok(graph.size > 0);
        assert.equal(await check(), null, "redirects alone do not protect story progression");
        const redirects = [...graph];
        const guards = name === "Goto_HyruleCastle" ? ["DoorOfTime_IsAfter_Ready_Exp"] : [
          "Goto_HyruleCastle_IsAfter_Step01_Exp", "AllSage_IsAfter_Step01_00_Exp",
          ...["SageOfForest", "SageOfWater", "SageOfSpirit", "Get_StoneOfForest", "SageOfForest", "SageOfWater"]
            .map(q => q + "_IsCompleted_Exp"),
        ];
        guards.forEach((flag, i) => graph.set("WWDoor" + i, {
          cases: new Map([[1, "Event" + (245 + i)]]), params: {GameDataName: flag},
        }));
        assert.ok(await check(), name + " rejected after valid redirects");
        for (const i of guards.keys()) {
          const id = "WWDoor" + i, saved = graph.get(id)!;
          graph.delete(id);
          assert.equal(await check(), null, id);
          graph.set(id, {...saved, cases: new Map()});
          assert.equal(await check(), null, "disconnected " + id);
          graph.set(id, saved);
        }
        assert.equal(await check(false), null);
        assert.equal(await check(false, length, hash), "");
        assert.equal(await check(true, length, actual), null);
        for (const [key, node] of redirects) {
          graph.delete(key);
          assert.equal(await check(), null, key);
          graph.set(key, { cases: new Map([[0, "Wrong"], [1, node.cases.get(1)!]]) });
          assert.equal(await check(), null, key);
          graph.set(key, node);
        }
      }
    },
  },
} satisfies Tests;
