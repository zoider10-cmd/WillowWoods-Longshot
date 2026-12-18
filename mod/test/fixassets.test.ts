import type { Tests } from "longshot/testing";
import { MOD_ID } from "../src/fixed.ts";
import { scenePatches, verifyFixAsset } from "../src/fixassets.ts";
import { forestPatches } from "../src/forest.ts";
import { videoPatches } from "../src/videos.ts";
import { PRACTICE } from "../src/practice.ts";

export default {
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
