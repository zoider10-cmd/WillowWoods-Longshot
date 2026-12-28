// Bug 207: a Heart Container bought while hurt showed a heart too few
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

const MOD = "wollie/willow-woods";
const ev = (name: string, o: Partial<FlowEvent> = {}): FlowEvent => ({ name, kind: 0, actor: null, does: null, params: null, next: null, cases: new Map(), odd: [], ...o });
const flow = (events: FlowEvent[]): Flow => ({ events, byName: new Map(events.map((e) => [e.name, e])), entries: new Map([["DisplayShop", "EventBuy"]]) });

/** the game's part: a purchase's fork joins at Event518, then a frame's wait, then the autosave */
const game = (joinTo: string): FlowEvent[] => [
  ev("EventBuy", { next: "Event518" }),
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

/** make_fixes' switch between a changed event of the shops' flow (Shops on) and the game's own (off: WWAlt<name>) */
const gate = (name: string, on: string, flag = modWord(MOD) + ".ShuffleShops"): FlowEvent => ev(name, { kind: 1, actor: "GameDataActor",
  does: "EventQueryIsGameDataBool", params: { GameDataName: flag, Index: -1 }, cases: new Map([[0, on], [1, "WWAlt" + on]]) });
const named = (name: string, item: string, yes: string, no: string): FlowEvent => ev(name, { kind: 1, actor: "GameDataActor",
  does: "EventQueryIsGameDataString64", params: { GameDataName: "Shop_SelectItemName", Index: -1, Value: item }, cases: new Map([[0, yes], [1, no]]) });
/** both of the flow's questions of an item's kind, as made: a whole bottle is sold as any other item */
const bottles = (): FlowEvent[] => {
  const events: FlowEvent[] = [];
  for (const [stage, root, sale, refill] of [
    ["available", "Event318", "Event310", "Event325"],
    ["sold", "Event27", "Event77", "Event47"],
  ]) {
    const id = "WillowShopBottle_" + stage;
    events.push(ev(root, { kind: 1, actor: "Npc_EventStarter", does: "EventQueryCheckShopSelectItemName",
      cases: new Map([[0, sale], [5, id], ...(stage === "available" ? [[2, "Event299"], [3, "Event320"], [4, "Event327"]] as const : [])]) }));
    for (const [suffix, next] of [["", id + "_Letter"], ["_Letter", id + "_Milk"], ["_Milk", refill]]) {
      events.push(ev(id + suffix, { kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataString64",
        params: { GameDataName: "Shop_SelectItemName", Index: -1, Value: "Item_Bottle" + suffix },
        cases: new Map([[0, sale], [1, next]]) }));
    }
  }
  return events;
};
/** the Goron and Zora shops' question of a tunic, as made: the sale (Event491) at either age */
const tunics = (): FlowEvent[] => [
  named("Event25", "Armor_Adult_Goron", "Event491", "WWChoice900"), gate("WWChoice900", "Event23"),
  named("Event23", "Armor_Adult_Zora", "Event491", "Event491"),
  named("WWAltEvent23", "Armor_Adult_Zora", "Event169", "Event491"),
  ev("Event169", { kind: 1, actor: "Player_Event", does: "EventQueryPlayerIsChild", cases: new Map([[0, "Event173"], [1, "Event491"]]) }),
];

/** what follows those questions of the next tier, as made (bug 855): a shield is sold where the seed has every shelf of it (its
 *  flag), else in any shop but those that keep a shelf of their own */
const shields = (stage: string, sale: string, full: string): FlowEvent[] => {
  const id = `WillowShield_${stage}_`, ask = (name: string, flag: string, yes: string, no: string): FlowEvent => ev(id + name, { kind: 1, actor: "GameDataActor",
    does: "EventQueryIsGameDataBool", params: { GameDataName: flag, Index: -1 }, cases: new Map([[0, yes], [1, no]]) });
  return [
    named(id + "Deku", "Weapon_Shield_Deku", id + "Deku_All", id + "Hylian"),
    ask("Deku_All", modWord(MOD) + ".SellDekuShield", sale, id + "Deku_Kokiri"),
    ask("Deku_Kokiri", "KokiriForest_Shop_Talking", full, sale),
    named(id + "Hylian", "Weapon_Shield_Hylian", id + "Hylian_All", id + "Goron"),
    ask("Hylian_All", modWord(MOD) + ".SellEveryShelf", sale, id + "Hylian_Market"),
    ask("Hylian_Market", "Market_Hylia_018_Shop_Talking", full, id + "Hylian_Kakariko"),
    ask("Hylian_Kakariko", "KakarikoVillage_Hylia_018_Shop_Talking", full, sale),
    named(id + "Goron", "Armor_Adult_Goron", id + "Goron_All", id + "Zora"),
    ask("Goron_All", modWord(MOD) + ".SellEveryShelf", sale, id + "Goron_City"),
    ask("Goron_City", "GoronCity_Shop_Talking", full, sale),
    named(id + "Zora", "Armor_Adult_Zora", id + "Zora_All", full),
    ask("Zora_All", modWord(MOD) + ".SellEveryShelf", sale, id + "Zora_Domain"),
    ask("Zora_Domain", "ZoraDomain_Shop_Talking", full, sale),
  ];
};

/** the game's two questions of room, before "Buy?" (Event303) and after its yes (Event77), as made: at each, 2 ("your bag's
 *  full") sells the first tier of these families until the last is held; 1 ("it overflows") stays the game's own */
const tiers = (): FlowEvent[] => {
  const events: FlowEvent[] = [];
  for (const [stage, root, room, over, sale, full] of [
    ["ask", "Event303", "Event124", "Event124", "Event124", "Event307"], ["buy", "Event77", "Event556", "Event265", "Event556", "Event20"]] as const) {
    const id = `WillowNextTier_${stage}_`;
    events.push(ev(root, { kind: 1, actor: "PouchSystemActor", does: "EventQueryCanAddToPorchByGameData",
      params: { GameDataForActorName: "Shop_SelectItemName" }, cases: new Map([[0, room], [1, over], [2, id + 0]]) }));
    for (const [k, item, whole] of [[0, "Item_Hookshot", "Item_Longshot"], [1, "Weapon_Range_Bow", "Item_Quiver_Large"], [2, "Item_Range_Bow", "Item_Quiver_Large"],
      [3, "Weapon_Range_SlingShot", "Item_BulletBag_Large"], [4, "Item_Range_SlingShot", "Item_BulletBag_Large"]] as const) {
      events.push(named(id + k, item, id + whole, k < 4 ? id + (k + 1) : `WillowShield_${stage}_Deku`));
      if (!events.some((e) => e.name === id + whole)) events.push(ev(id + whole, { kind: 1, actor: "PouchSystemActor",
        does: "EventQueryIsExistInPouch", params: { Actor: whole, Num: 1 }, cases: new Map([[0, full], [1, sale]]) }));
    }
    events.push(...shields(stage, sale, full));
  }
  return events;
};

/** what the game asks before it sells its own seeds, arrows and bombs, as made: a "no" refuses its own wares alone (Event333) */
const supplies = (): FlowEvent[] => {
  const events: FlowEvent[] = [];
  for (const [root, does, asked, ...wares] of [
    ["Event299", "EventQueryIsGameDataBool", "IsGet.Item_BulletBag_Small", "Shop_DekuSeedBundle_01", "Shop_DekuSeedBundle_02"],
    ["Event320", "EventQueryIsGameDataBool", "IsGet.Item_Quiver_Small", "Shop_ArrowBundle_01", "Shop_ArrowBundle_02", "Shop_ArrowBundle_03"],
    ["Event327", "EventQueryIsGameDataBoolExp", "Get_StoneOfFire_IsCompleted_Exp", "Shop_BombBundle_01", "Shop_BombBundle_02", "Shop_BombBundle_03", "Shop_BombBundle_04"],
  ]) {
    const id = (k: number): string => k < wares.length ? "WillowSupply_" + wares[k] : "Event310";
    events.push(ev(root, { kind: 1, actor: "GameDataActor", does, params: { GameDataName: asked }, cases: new Map([[0, "Event310"], [1, id(0)]]) }));
    wares.forEach((w, k) => events.push(named(id(k), w, "Event333", id(k + 1))));
  }
  // (and as soon as a ware is chosen: before the Goron's Ruby quest the Goron shop and the Market's Bazaar, from Event139, have no
  //  bombs; before a quiver both Bazaars and the Zora shop, from Event70, no arrows)
  for (const [kinds, kind, root, does, asked, ware, wares, sale, refused] of [
    ["Event67", 4, "Event372", "EventQueryIsGameDataBoolExp", "Get_StoneOfFire_IsCompleted_Exp", "Shop_BombBundle_0", 4, "Event10", "Event139"],
    ["Event1", 3, "Event298", "EventQueryIsGameDataBool", "IsGet.Item_Quiver_Small", "Shop_ArrowBundle_0", 3, "Event149", "Event70"]] as const) {
    const id = (k: number): string => k <= wares ? "WillowChosen_" + ware + k : sale;
    events.push(ev(kinds, { kind: 1, actor: "Npc_EventStarter", does: "EventQueryCheckShopSelectItemName", cases: new Map([[0, sale], [kind, root]]) }),
      ev(root, { kind: 1, actor: "GameDataActor", does, params: { GameDataName: asked }, cases: new Map([[0, sale], [1, id(1)]]) }));
    for (let k = 1; k <= wares; k++) events.push(named(id(k), ware + k, refused, id(k + 1)));
  }
  return events;
};

export default {
  "bug 802: a check's shelf of bombs, arrows or seeds the game refuses before its time is not the shops' flow as made; its own shelves are": {
    fake: true, run: async (_game, assert) => {
      const shop = [...served(MOD).events, ...bottles(), ...tunics(), ...tiers(), ...supplies()];
      assert.deepEqual(bottleRoutesWrong(flow(shop), MOD), []);
      const to = (name: string, answer: number, next: string): FlowEvent[] =>
        shop.map((e) => e.name === name ? { ...e, cases: new Map(e.cases).set(answer, next) } : e);
      for (const [broken, why] of [
        [to("Event327", 1, "Event333"), "the game's own refusal of bombs passes the start's check"],
        [to("Event320", 1, "Event333"), "of arrows"],
        [to("Event299", 1, "Event333"), "of seeds"],
        [to("Event327", 1, "Event310"), "the game's own bombs sold before its quest pass"],
        [to("WillowSupply_Shop_BombBundle_04", 1, "Event333"), "a check's bombs refused after the questions pass"],
        [to("WillowSupply_Shop_ArrowBundle_02", 0, "Event310"), "one of the game's own arrows sold passes"],
        [to("Event318", 4, "Event310"), "the game's own question of bombs left out passes"],
        [to("Event299", 0, "Event333"), "seeds refused to a Link with a bag pass"],
        [shop.filter((e) => e.name !== "Event320"), "a flow without the question passes"],
      ] as const) assert.ok(bottleRoutesWrong(flow(broken), MOD).some((w) => /supplies/i.test(w)), why);
    },
  },
  "bug 870: a check's shelf of bombs or arrows refused as soon as it is chosen, in the shops that have none before their time, is not the shops' flow as made": {
    fake: true, run: async (_game, assert) => {
      const shop = [...served(MOD).events, ...bottles(), ...tunics(), ...tiers(), ...supplies()];
      assert.deepEqual(bottleRoutesWrong(flow(shop), MOD), []);
      const to = (name: string, answer: number, next: string): FlowEvent[] =>
        shop.map((e) => e.name === name ? { ...e, cases: new Map(e.cases).set(answer, next) } : e);
      for (const [broken, why] of [
        [to("Event372", 1, "Event139"), "the game's own refusal of every bomb passes the start's check"],
        [to("Event372", 1, "Event10"), "the game's own bombs sold before its quest pass"],
        [to("WillowChosen_Shop_BombBundle_04", 1, "Event139"), "a check's bombs refused after the questions pass"],
        [to("WillowChosen_Shop_BombBundle_02", 0, "Event10"), "one of the game's own bundles sold passes"],
        [to("Event67", 4, "Event10"), "the game's own question left out passes"],
        [to("Event372", 0, "Event139"), "bombs refused after the quest pass"],
        [shop.filter((e) => e.name !== "Event372"), "a flow without the question passes"],
        [to("Event298", 1, "Event70"), "the game's own refusal of every arrow passes"],
        [to("Event298", 1, "Event149"), "the game's own arrows sold before a quiver pass"],
        [to("WillowChosen_Shop_ArrowBundle_03", 1, "Event70"), "a check's arrows refused after the questions pass"],
        [to("Event1", 3, "Event149"), "the game's own question of arrows left out passes"],
      ] as const) assert.ok(bottleRoutesWrong(flow(broken), MOD).some((w) => /chosen/i.test(w)), why);
    },
  },
  "bug 855: a check's shield or tunic refused to a Link who has one is not the shops' flow as made; the game's own shelves of one are": {
    fake: true, run: async (_game, assert) => {
      const shop = [...served(MOD).events, ...bottles(), ...tunics(), ...tiers(), ...supplies()];
      assert.deepEqual(bottleRoutesWrong(flow(shop), MOD), []);
      const to = (name: string, answer: number, next: string): FlowEvent[] =>
        shop.map((e) => e.name === name ? { ...e, cases: new Map(e.cases).set(answer, next) } : e);
      for (const [broken, why] of [
        [to("WillowNextTier_ask_4", 1, "Event307"), "the game's own refusal of every shield passes the start's check"],
        [to("WillowNextTier_buy_4", 1, "Event20"), "a sale that stops after the yes passes"],
        [to("WillowShield_ask_Deku_All", 0, "Event307"), "the Deku Shield refused passes"],
        [to("WillowShield_buy_Hylian_All", 0, "Event20"), "the Hylian Shield refused after the yes passes"],
        [to("WillowShield_ask_Deku_Kokiri", 0, "Event124"), "the Kokiri shop's own shield sold twice passes"],
        [to("WillowShield_ask_Hylian_Market", 0, "Event124"), "the Market's own shield sold twice passes"],
        [to("WillowShield_ask_Hylian_Kakariko", 0, "Event124"), "Kakariko's own shield sold twice passes"],
        [to("WillowShield_ask_Goron_All", 0, "Event307"), "a check's Goron Tunic refused passes"],
        [to("WillowShield_buy_Zora_All", 0, "Event20"), "a check's Zora Tunic refused after the yes passes"],
        [to("WillowShield_ask_Zora_Domain", 0, "Event124"), "the Zora shop's own tunic sold twice passes"],
        [to("WillowShield_ask_Zora", 1, "Event124"), "any other ware Link has no room for sold passes"],
      ] as const) assert.ok(bottleRoutesWrong(flow(broken), MOD).some((w) => /shield/i.test(w)), why);
    },
  },
  "bug 786: a shelf's Hookshot, Bow or Slingshot refused because Link holds one is not the shops' flow as made (the next tier never comes)": {
    fake: true, run: async (_game, assert) => {
      const shop = [...served(MOD).events, ...bottles(), ...tunics(), ...tiers(), ...supplies()];
      assert.deepEqual(bottleRoutesWrong(flow(shop), MOD), []);
      const to = (name: string, answer: number, next: string): FlowEvent[] =>
        shop.map((e) => e.name === name ? { ...e, cases: new Map(e.cases).set(answer, next) } : e);
      for (const [broken, why] of [
        [to("Event303", 2, "Event307"), "the game's own refusal before \"Buy?\" of a tier held passes the start's check"],
        [to("Event77", 2, "Event20"), "a sale that stops after the yes passes"],
        [to("Event303", 1, "WillowNextTier_ask_0"), "the questions put on the wrong answer (the first cure of this bug) pass"],
        [to("Event77", 1, "Event556"), "\"Still wanna make the purchase?\" left out passes"],
        [to("WillowNextTier_ask_0", 0, "Event307"), "the Hookshot refused passes"],
        [to("WillowNextTier_ask_2", 1, "Event307"), "the Slingshot refused passes"],
        [to("WillowNextTier_ask_Item_Longshot", 0, "Event124"), "rupees taken for nothing once the Longshot is held passes"],
        [to("WillowNextTier_buy_Item_Longshot", 0, "Event556"), "the same after the yes passes"],
        [to("WillowNextTier_ask_4", 1, "Event124"), "full arrows or a held shield sold passes"],
        [to("Event303", 0, "Event307"), "a sale the game allows refused passes"],
        [shop.filter((e) => e.name !== "Event303"), "a flow without the question passes"],
      ] as const) assert.ok(bottleRoutesWrong(flow(broken), MOD).some((w) => /tier/i.test(w)), why);
    },
  },
  "bug 787: a tunic's shelf that still asks Link's age is not the shops' flow as made (young Link is refused)": {
    fake: true, run: async (_game, assert) => {
      const shop = [...served(MOD).events, ...bottles(), ...tunics(), ...tiers(), ...supplies()];
      assert.deepEqual(bottleRoutesWrong(flow(shop), MOD), []);
      const swap = (name: string, e: FlowEvent): FlowEvent[] => shop.map((x) => x.name === name ? e : x);
      for (const broken of [
        // (the game's own: "it is that tunic" asks whether Link is a child)
        swap("Event25", named("Event25", "Armor_Adult_Goron", "Event169", "WWChoice900")),
        swap("Event23", named("Event23", "Armor_Adult_Zora", "Event169", "Event491")),
        // (the switch leads to the game's own event with Shops on, or asks another flag)
        swap("WWChoice900", { ...gate("WWChoice900", "Event23"), cases: new Map([[0, "WWAltEvent23"], [1, "Event23"]]) }),
        swap("WWChoice900", gate("WWChoice900", "Event23", modWord(MOD) + ".AnyFish")),
        shop.filter((e) => e.name !== "Event25"),
      ]) assert.ok(bottleRoutesWrong(flow(broken), MOD).some((w) => /tunic/i.test(w)), "a tunic refused to young Link passes the start's check");
    },
  },
  "shops: buying a bottle, Letter or full Milk needs no empty bottle at either decision, refills still do": {
    fake: true, run: async (_game, assert) => {
      const events = [...served(MOD).events, ...bottles(), ...tunics(), ...tiers(), ...supplies()];
      const shop = flow(events);
      assert.deepEqual(bottleRoutesWrong(shop, MOD), []);
      assert.equal(gaugeHeld(shop, MOD).ok, true);
      for (const [name, route, to] of [
        ["Event318", 5, "Event325"], ["Event27", 5, "Event47"],
        ["WillowShopBottle_available_Letter", 0, "Event325"], ["WillowShopBottle_sold_Milk", 1, "Event77"],
      ] as const) {
        const broken = events.map((e) => e.name !== name ? e : { ...e, cases: new Map(e.cases).set(route, to) });
        assert.equal(bottleRoutesWrong(flow(broken), MOD).length > 0, true);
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
