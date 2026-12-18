import type { Tests } from "longshot/testing";
import { PlanBuilder, PARTS, toParts, declarations } from "../src/plan.ts";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { VIDEOS, videoMatches, videoPatches } from "../src/videos.ts";
import type { FlowEvent } from "../src/evflread.ts";

export default {
  "Story videos: an old plan, a changed destination and an unknown video keep the original": (_game, assert) => {
    assert.deepEqual(videoPatches(), []);
    for (const bits of [0, -1, 32, 1.5]) assert.deepEqual(videoPatches(bits), []);
    const step = (name: string, EventName: string, next: string | null): FlowEvent => ({
      name, next, kind: 0, actor: "EventSystemActor", does: "EventTransition",
      params: { EventName }, cases: new Map(), odd: [],
    });
    const first = step("Event23", "Dm_HrlCastle_0045", "Event31");
    const second = step("Event31", "Dm_HrlCastle_0050", null);
    const check = (...events: FlowEvent[]) => videoMatches({
      events, entries: new Map(), byName: new Map(events.map(e => [e.name, e] as const)),
    }, VIDEOS[0]);
    assert.ok(check(first, second));
    assert.equal(check(first), false);
    assert.equal(check({ ...first, next: null }, second), false);
    assert.equal(check({ ...first, params: { EventName: "Dm_Kakariko_0025" } }, second), false);
    assert.equal(check(first, { ...second, does: "EventWait" }), false);
    assert.equal(check(first, { ...second, params: { EventName: "Other" } }), false);
    assert.deepEqual(videoPatches(1)[0].flow, [
      { op: "branch", id: "Video23", before: "Event23", flag: ":RaceOn", then: "Event31" },
    ]);
  },
  "Story videos: all eight tomb routes keep their own clock change": (_game, assert) => {
    const patches = videoPatches(16);
    assert.equal(patches.length, 1);
    assert.ok(patches[0].target.endsWith("/GimmickFlow_RoyalFamilyTomb.bfevfl.zs"));
    assert.deepEqual(patches[0].flow.map(op => [op.before, op.then]), [
      ["Event56", "Event64"], ["Event5", "Event65"], ["Event59", "Event70"], ["Event60", "Event71"],
      ["Event21", "Event68"], ["Event34", "Event69"], ["Event46", "Event66"], ["Event48", "Event67"],
    ]);
    const names = VIDEOS.flatMap(g => g.movies.map(m => m.video));
    assert.equal(new Set(names).size, 14);
    assert.ok(!names.includes("Dm_Kakariko_0025") && !names.includes("Dm_MelodyGet_Sun_03"));
    assert.equal(videoPatches(15).length, 4);
  },
  "Story videos: restart only declares the verified groups and preserves the bridge": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(70568, settingsStamp(cutSettings()), "video test");
      pb.fp = FP;
      const base = { ...pb.build(), forestSkip: true };
      const plan = { ...base, videos: 31 };
      game.setSetting("seed", 70568);
      await game.start();
      const parts = toParts(plan);
      game.fresh();
      for (let i = 0; i < PARTS; i++) game.setSetting("plan" + i, parts[i]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      const output = JSON.stringify(game.content?.outputs ?? {});
      const castle = (Object.values(game.content?.outputs ?? {}) as { target?: string; flow?: { id?: string }[] }[])
        .filter(p => p.target === "Event/EventFlow/Goto_HyruleCastle.bfevfl.zs")
        .flatMap(p => p.flow ?? []);
      for (const [id, before, then] of [["Video23", "Event23", "Event31"], ["SkipGoodbye", "Event43", "Event188"]])
        assert.deepEqual(castle.filter(op => op.id === id), [{ op: "branch", id, before, flag: ":RaceOn", then }]);
      for (const flow of ["GimmickFlow_RoyalFamilyTomb", "Goto_HyruleCastle", "Dm_Kokiri_0155",
                          "AllSage", "SageOfForest", "Dm_SY_BancChange_EscapeDungeon"])
        assert.ok(output.includes(flow + ".bfevfl.zs"), "missing flow " + flow);
      assert.equal(declarations(plan), declarations(base) + 5);
    },
  },
} satisfies Tests;
