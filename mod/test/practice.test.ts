import type { Tests } from "longshot/testing";
import { PlanBuilder, PARTS, toParts, declarations } from "../src/plan.ts";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PRACTICE, practiceMatches, practicePatches } from "../src/practice.ts";
import type { FlowEvent } from "../src/evflread.ts";

export default {
  "Song practice: skip only matching exercises and preserve other layouts": (_game, assert) => {
    assert.deepEqual(practicePatches(), []);
    for (const n of [0, -1, 4096, 1.5]) assert.deepEqual(practicePatches(n), []);
    const shadow = PRACTICE[10];
    const call = (name: string, entry: string): FlowEvent => ({
      name, entry, subflow: "Dm_SY_Ocarina", kind: 4, next: null,
      actor: null, does: null, params: null, cases: new Map(), odd: [],
    });
    const events = [call("Event12", "LearningOcarinaPlayExample"), call("Event13", "LearningOcarinaFollowExample"),
      call("Event23", "LearningOcarinaPlayAutoForSeek")];
    const matches = (...events: FlowEvent[]) => practiceMatches({
      events, entries: new Map(), byName: new Map(events.map(e => [e.name, e] as const)),
    }, shadow, "test");
    assert.ok(matches(...events));
    for (const change of [{ subflow: "Other" }, { entry: "PlayOcarinaFree" }, { next: "Event13" }, { kind: 0 }])
      assert.equal(matches({ ...events[0], ...change }, events[1], events[2]), false);
    const only = practicePatches(1 << 10);
    assert.equal(only.length, 1);
    assert.ok(only[0].target.endsWith("/Dm_MelodyGet_Shadow.bfevfl.zs"));
    assert.deepEqual(only[0].flow[0], {
      op: "action", id: "PracticeEnd", actor: "EventSystemActor", action: "EventWait",
      params: { Frames: 1, IsWaitEnd: true },
    });
  },
  "Song practice: restart shortens the twelve lessons without replacing the gifts": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(70568, settingsStamp(cutSettings()), "lesson test");
      pb.fp = FP;
      const base = pb.build(), plan = { ...base, practice: 4095 };
      game.setSetting("seed", 70568);
      await game.start();
      const parts = toParts(plan);
      game.fresh();
      for (let i = 0; i < PARTS; i++) game.setSetting("plan" + i, parts[i]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      const patches = (Object.values(game.content?.outputs ?? {}) as { target?: string; flow?: {
        op: string; before?: string; id?: string; then?: string; next?: string; flag?: string;
      }[] }[]).filter(p => p.target?.includes("/Dm_MelodyGet_") && p.flow?.some(op => op.id === "PracticeEnd"));
      assert.equal(patches.length, 12);
      assert.equal(declarations(plan), declarations(base) + 12);
      const branches = patches.flatMap(p => p.flow!.filter(op => op.op === "branch"));
      assert.equal(branches.length, 43);
      assert.ok(branches.every(op => op.flag === ":RaceOn"));
      const impa = patches.find(p => p.target?.endsWith("/Dm_MelodyGet_Zelda.bfevfl.zs"))!;
      assert.deepEqual(impa.flow!.filter(op => op.op === "branch").map(op => [op.before, op.then]), [
        ["Event27", "PracticeEnd"], ["Event49", "PracticeEnd"], ["Event50", "PracticeEnd"], ["Event121", "Event122"],
      ]);
      assert.equal(impa.flow!.find(op => op.id === "PracticeEnd")?.next, undefined);
      assert.equal(patches.some(p => p.target?.endsWith("/Dm_MelodyGet_Sun_03.bfevfl.zs")), false);
    },
  },
} satisfies Tests;
