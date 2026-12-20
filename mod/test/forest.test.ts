import type { Tests } from "longshot/testing";
import { PlanBuilder, PARTS, toParts, declarations } from "../src/plan.ts";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { forestPatches, handoverMatches, forestMatches, pastOwl } from "../src/forest.ts";
import type { Flow, FlowEvent } from "../src/evflread.ts";

function chart(entries: [string, string][], events: Array<Partial<FlowEvent> & { name: string }>): Flow {
  const rows = events.map(e => ({
    actor: null, kind: 0, does: null, next: null, params: null, cases: new Map<number, string>(), odd: [], ...e,
  }));
  return { entries: new Map(entries), events: rows, byName: new Map(rows.map(e => [e.name, e])) };
}

export default {
  "Bug 300: only the verified parent scene layout enables the shortcuts": (_game, assert) => {
    const route = (gift: string) => {
      const movie = (name: string, EventName: string, next: string) =>
        ({ name, actor: "EventSystemActor", does: "EventTransition", params: { EventName }, next });
      return chart([["KokiriForest_ArriveLostWood", "Event56"], ["Goto_HyruleCastle_Kaepora_00", "Event196"]], [
        { name: "Event56" }, { name: "Event196" },
        movie("Event43", "Dm_Kokiri_0150", "Event188"),
        { name: "Event188", kind: 1, cases: new Map([[1, "Event115"]]) },
        { name: "Event115", next: "Event44" },
        movie("Event44", gift, "Event218"), { name: "Event218" },
        movie("Event3", "Dm_HrlField_0000", "Event59"),
        movie("Event59", "Dm_HrlField_0005", "Event217"),
        { name: "Event217", params: { GameDataName: "HyruleField_ChangeENV" } },
        movie("Event12", "Dm_HrlField_0010", "Event96"),
        { name: "Event96", kind: 2 }, { name: "Event14", params: { StepName: "Step02" } },
      ]);
    };
    assert.ok(forestMatches(route("Dm_Kokiri_0155")));
    assert.equal(forestMatches(route("ChangedGift")), false);
  },
  "Bug 300: the shortcuts still display and grant the shuffled item once": (_game, assert) => {
    const [parent, gift] = forestPatches();
    assert.deepEqual(parent.flow.map(b => [b.before, b.then]), [
      ["Event43", "Event188"], ["Event3", "Event217"], ["Event12", "Event96"],
    ]);
    assert.deepEqual(gift.flow.map(b => [b.before, b.then]), [["Event9", "Event77"], ["Event78", "Event68"]]);
    assert.ok([...parent.flow, ...gift.flow].every(b => b.flag === ":RaceOn"));
    assert.equal(forestMatches(chart([], [])), false);
    const rows: Parameters<typeof chart>[1] = [
      { name: "Event9", kind: 4 },
      { name: "Event77", kind: 4, next: "Event78", params: { ActorName: "Item_Test" } },
      { name: "Event78", does: "EventWait" },
      { name: "Event68", actor: "PouchSystemActor", does: "EventTriggerAddOrRemovePouchContent",
        params: { Actor: "Item_Test", Num: 1 } },
    ];
    const check = () => handoverMatches(chart([["EntryPoint0", "Event9"]], rows), "test");
    assert.ok(check());
    rows[1] = { ...rows[1], next: "AnotherAction" };
    assert.equal(check(), false);
    rows[1] = { ...rows[1], next: "test.GiveGift" };
    assert.ok(handoverMatches(chart([["EntryPoint0", "test.ShowGift"]], [...rows,
      { name: "test.ShowGift", cases: new Map([[1, "Event9"]]) },
      { name: "test.GiveGift", cases: new Map([[1, "Event78"]]) },
    ]), "test"), "the next seed reads through the previous seed's checks");
  },
  "Bug 300: the owl cannot be marked played before the quest advances": (_game, assert) => {
    for (const s of [null, "Ready", "Step01", "Unknown"]) assert.equal(pastOwl(s), false);
    for (const s of ["Step02", "Step02_01", "Step03", "Step04", "Complete"]) assert.ok(pastOwl(s));
  },
  "Bug 300: bypass the forest goodbye and owl without bypassing the gift": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(70300, settingsStamp(cutSettings()), "bridge test");
      pb.fp = FP;
      pb.gift("fairy_ocarina", "Item_Boomerang");
      const base = pb.build();
      const plan = { ...base, forestSkip: true };
      game.setSetting("seed", 70300);
      await game.start();
      const parts = toParts(plan);
      game.fresh();
      for (let i = 0; i < PARTS; i++) game.setSetting("plan" + i, parts[i]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      const output = JSON.stringify(game.content?.outputs ?? {});
      assert.ok(output.includes("Goto_HyruleCastle.bfevfl.zs"), "missing forest scene patch");
      assert.ok(output.includes("Dm_Kokiri_0155.bfevfl.zs"), "missing short handover");
      assert.equal(declarations(plan), declarations(base) + 2);
    },
  },
} satisfies Tests;
