// Bug 207 (share/research-2026-12-12/bug207-heart-gauge.md): a Heart Container bought while hurt showed a heart too few
// until a map change (w2shops14: 16/16 drawn as 3 hearts). The shops' flow (DisplayShop) tells the HUD's heart gauge only
// for the shop's own hearts; the mod's flow patch tells it after every purchase, with the game's own three actions of
// Dm_SY_Get. Here: the patch's ops, the served flow's read-back, the declarations. The game's own flow is made up (its
// events by the names the real DisplayShop has: the purchase's join Event518, its 1-frame wait Event261, the autosave
// Event294).

import type { Tests } from "longshot/testing";
import type { Flow, FlowEvent } from "../src/evflread.ts";
import { GAUGE_DECLARATIONS, GAUGE_FLOW, GAUGE_TELL, bottleRoutesWrong, gaugeHeld, gaugeOps } from "../src/gauge.ts";
import { PlanBuilder, declarations } from "../src/plan.ts";
import { modWord } from "../src/race.ts";
import { shopDeclarations } from "../src/shops.ts";

const MOD = "local/willow-woods-way2";
const ev = (name: string, o: Partial<FlowEvent> = {}): FlowEvent => ({ name, kind: 0, actor: null, does: null, params: null, next: null, cases: new Map(), odd: [], ...o });
const flow = (events: FlowEvent[]): Flow => ({ events, byName: new Map(events.map((e) => [e.name, e])), entries: new Map([["DisplayShop", "Event1"]]) });

/** the game's part: a purchase's fork joins at Event518, then a frame's wait, then the autosave */
const game = (joinTo: string): FlowEvent[] => [
  ev("Event1", { next: "Event518" }),
  ev("Event518", { kind: 3, next: joinTo }),
  ev("Event261", { actor: "EventSystemActor", does: "EventWait", params: { IsWaitEnd: true, Frames: 1 }, next: "Event294" }),
  ev("Event294", { actor: "GameSystemActor", does: "EventTriggerRequestAutoSave" }),
];
/** the served flow as Longshot's writer makes it from gaugeOps (`own`: the mod's prefix of its events) */
const served = (own: string, o: { start?: string; then0?: string; show?: boolean } = {}): Flow => flow([
  ...game(`${own}.GaugeTell`),
  ev(`${own}.GaugeStart`, { actor: "UISystemActor", does: "EventStartRecoverOrAddHeartGauge", params: { IsWaitEnd: true }, next: o.start ?? "Event294" }),
  ev(`${own}.GaugeShow`, { actor: "UISystemActor", does: "EventTriggerSetDisplayHeartGauge", params: { IsDisplayHeartGauge: o.show ?? true }, next: `${own}.GaugeStart` }),
  ev(`${own}.GaugeReserve`, { actor: "UISystemActor", does: "EventTriggerReserveRecoverOrAddHeartGauge", next: `${own}.GaugeShow` }),
  ev(`${own}.GaugeTell`, { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool", params: { GameDataName: "Mabc.GaugeTell" },
    cases: new Map([[0, o.then0 ?? `${own}.GaugeReserve`], [1, "Event261"]]) }),
]);

export default {
  "shops: buying a bottle, Letter or full Milk needs no empty bottle at either decision, refills still do": {
    fake: true, run: async (_game, assert) => {
      const events = [...served(MOD).events];
      for (const [stage, root, sale, refill] of [
        ["available", "Event318", "Event310", "Event325"],
        ["sold", "Event27", "Event77", "Event47"],
      ]) {
        const id = "WillowShopBottle_" + stage;
        events.push(ev(root, { kind: 1, actor: "Npc_EventStarter", does: "EventQueryCheckShopSelectItemName",
          cases: new Map([[0, sale], [5, id]]) }));
        for (const [suffix, next] of [["", id + "_Letter"], ["_Letter", id + "_Milk"], ["_Milk", refill]]) {
          events.push(ev(id + suffix, { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataString64",
            params: { GameDataName: "Shop_SelectItemName", Index: -1, Value: "Item_Bottle" + suffix },
            cases: new Map([[0, sale], [1, next]]) }));
        }
      }
      const shop = flow(events);
      assert.deepEqual(bottleRoutesWrong(shop), []);
      assert.equal(gaugeHeld(shop, MOD).ok, true);
      for (const [name, route, to] of [
        ["Event318", 5, "Event325"], ["Event27", 5, "Event47"],
        ["WillowShopBottle_available_Letter", 0, "Event325"], ["WillowShopBottle_sold_Milk", 1, "Event77"],
      ] as const) {
        const broken = events.map((e) => e.name !== name ? e : { ...e, cases: new Map(e.cases).set(route, to) });
        assert.equal(bottleRoutesWrong(flow(broken)).length > 0, true);
      }
    },
  },
  "bug 207: the shops' flow patch tells the heart gauge after a purchase, as Dm_SY_Get does (fails on mod: no such patch)": {
    fake: true, run: async (_game, assert) => {
      assert.equal(GAUGE_FLOW, "Event/EventFlow/DisplayShop.bfevfl.zs");
      assert.equal(GAUGE_TELL, "GaugeTell");
      // (an action's next must be there when it is added: the chain from its end; the check last, before the wait)
      assert.deepEqual(gaugeOps(), [
        { op: "action", id: "GaugeStart", actor: "UISystemActor", action: "EventStartRecoverOrAddHeartGauge", params: { IsWaitEnd: true }, next: "Event294" },
        { op: "action", id: "GaugeShow", actor: "UISystemActor", action: "EventTriggerSetDisplayHeartGauge", params: { IsDisplayHeartGauge: true }, next: "GaugeStart" },
        { op: "action", id: "GaugeReserve", actor: "UISystemActor", action: "EventTriggerReserveRecoverOrAddHeartGauge", next: "GaugeShow" },
        { op: "branch", id: "GaugeTell", before: "Event261", flag: ":GaugeTell", then: "GaugeReserve" },
      ]);
    },
  },
  "bug 207: the served DisplayShop read back: the check after the purchase's join, the three actions, then the autosave": {
    fake: true, run: async (_game, assert) => {
      // (as made, by the mod's id or by its older word)
      assert.deepEqual(gaugeHeld(served(MOD), MOD), { ok: true, wrong: [] });
      assert.deepEqual(gaugeHeld(served(modWord(MOD)), MOD), { ok: true, wrong: [] });
      // (the game's own flow: not patched)
      const plain = gaugeHeld(flow(game("Event261")), MOD);
      assert.equal(plain.ok, false);
      assert.ok(plain.wrong.some((w) => /GaugeTell is not in the flow/.test(w)), plain.wrong.join("; "));
      assert.ok(plain.wrong.some((w) => /Event518 goes on to Event261/.test(w)), plain.wrong.join("; "));
      // (a chain that ends elsewhere, a check whose "set" skips the gauge, the gauge left hidden)
      assert.ok(gaugeHeld(served(MOD, { start: "Event261" }), MOD).wrong.some((w) => /GaugeStart goes on to Event261, not Event294/.test(w)));
      assert.ok(gaugeHeld(served(MOD, { then0: "Event294" }), MOD).wrong.some((w) => /GaugeTell set goes to Event294/.test(w)));
      assert.ok(gaugeHeld(served(MOD, { show: false }), MOD).wrong.some((w) => /GaugeShow/.test(w)));
      // (another mod's events of those names are not ours)
      assert.equal(gaugeHeld(served("other/mod"), MOD).ok, false);
    },
  },
  "bug 207: a plan with shops declares the gauge's flag and patch (two declarations), one without none": {
    fake: true, run: async (_game, assert) => {
      assert.equal(GAUGE_DECLARATIONS, 2);
      const none = new PlanBuilder(101, "st", "mk").build();
      const sh = { t: "", h: [0, 0], S: [], F: [], P: [], B: [], G: [], K: [] };
      assert.equal(declarations({ ...none, sh } as never) - declarations(none), shopDeclarations(sh as never) + GAUGE_DECLARATIONS);
    },
  },
} satisfies Tests;
