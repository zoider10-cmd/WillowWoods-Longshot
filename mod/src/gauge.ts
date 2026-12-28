// Bug 207: the HUD's heart gauge keeps its own copy of Link's hearts
// and takes the flags only when a flow tells it (ExecuteStartRecoverOrAddHeartGauge). The shops' flow, DisplayShop,
// tells it only for the shop's own hearts (EventQueryCheckShopSelectItemName's cases 0 and 1: Dm_SY_Get's
// CheckHeart_Shop); every other item, a seed's Heart Container on a shelf too, goes Event543 (EventTriggerGetItemAtShop)
// and nothing tells it: bought while hurt, the container's heart was not drawn until a map change (w2shops14: 16/16
// drawn as 3 hearts). So after every purchase the flow plays the game's own three actions of Dm_SY_Get (reserve, show,
// start), as a chest's get does.
//
// Where: the purchase's fork joins at Event518, then a frame's wait (Event261), then the autosave (Event294) and the
// keeper's thanks. Longshot's flow patch (content/src/evfl.rs) adds actions and flag checks, not an action after an
// event: so a check of this mod's own flag (true from the start) is put before the wait, its "set" going to the three
// actions and they on to the autosave. Only the frame's wait is passed over; nothing leads back to the check.

import { readFlowSliced, type Flow, type FlowEvent } from "./evflread.ts";
import { modWord } from "./race.ts";

/** The shops' browse-and-buy flow (every keeper's purchases) */
export const GAUGE_FLOW = "Event/EventFlow/DisplayShop.bfevfl.zs";
/** This mod's flag the check asks for, declared true: the patch's switch (false: the flow as the game's) */
export const GAUGE_TELL = "GaugeTell";
/** The flag and the flow patch */
export const GAUGE_DECLARATIONS = 2;
/** The game's events: the 1-frame wait after the purchase's join, and the autosave after it */
const WAIT = "Event261", JOIN = "Event518", AFTER = "Event294";
/** What the Goron and Zora shops' question of a tunic goes on to when it is sold */
const TUNIC_SALE = "Event491";
/** The shops' two questions of room and where each answer goes: 0 there is, 1 it overflows but can be got (after the yes
 *  "Still wanna make the purchase?", and a yes to that pays), 2 there is none. First when the item is chosen, before "Buy?"
 *  (2: "your bag's full"), then after the yes (2: the game's error, never reached: the first question refused already). */
const ROOMS = [["ask", "Event303", "Event124", "Event124", "Event307"], ["buy", "Event77", "Event556", "Event265", "Event20"]] as const;
/** What a shelf may be named that the game refuses once Link holds one, though it sells the family's next tier, and the
 *  family's last tier (make_fixes.py NEXT_TIERS, in its order) */
const NEXT_TIERS = [["Item_Hookshot", "Item_Longshot"], ["Weapon_Range_Bow", "Item_Quiver_Large"], ["Item_Range_Bow", "Item_Quiver_Large"],
  ["Weapon_Range_SlingShot", "Item_BulletBag_Large"], ["Item_Range_SlingShot", "Item_BulletBag_Large"]] as const;
/** The shields and tunics of which the game sells one alone, the mod's flag that every shelf of one is the seed's, and the
 *  shops that keep a shelf of their own until then (make_fixes.py SHOP_SHIELDS, in its order; bug 855) */
const SHIELDS = [["Deku", "Weapon_Shield_Deku", "SellDekuShield", [["Kokiri", "KokiriForest_Shop_Talking"]]],
  ["Hylian", "Weapon_Shield_Hylian", "SellEveryShelf", [["Market", "Market_Hylia_018_Shop_Talking"], ["Kakariko", "KakarikoVillage_Hylia_018_Shop_Talking"]]],
  ["Goron", "Armor_Adult_Goron", "SellEveryShelf", [["City", "GoronCity_Shop_Talking"]]],
  ["Zora", "Armor_Adult_Zora", "SellEveryShelf", [["Domain", "ZoraDomain_Shop_Talking"]]]] as const;
/** What the game asks before it sells its seeds, arrows and bombs (the mod's events, the question of the ware's kind, the
 *  sale, the refusal; the kind, the question, its flag), and its own wares of the kind, which a "no" still refuses
 *  (make_fixes.py SHOP_SUPPLIES, in its order; the last two: what some shops ask as soon as one is chosen) */
const ARROWS = ["Shop_ArrowBundle_01", "Shop_ArrowBundle_02", "Shop_ArrowBundle_03"] as const;
const BOMBS = ["Shop_BombBundle_01", "Shop_BombBundle_02", "Shop_BombBundle_03", "Shop_BombBundle_04"] as const;
const SUPPLIES = [
  ["WillowSupply_", "Event318", "Event310", "Event333", 2, "Event299", "EventQueryIsGameDataBool", "IsGet.Item_BulletBag_Small", ["Shop_DekuSeedBundle_01", "Shop_DekuSeedBundle_02"]],
  ["WillowSupply_", "Event318", "Event310", "Event333", 3, "Event320", "EventQueryIsGameDataBool", "IsGet.Item_Quiver_Small", ARROWS],
  ["WillowSupply_", "Event318", "Event310", "Event333", 4, "Event327", "EventQueryIsGameDataBoolExp", "Get_StoneOfFire_IsCompleted_Exp", BOMBS],
  ["WillowChosen_", "Event1", "Event149", "Event70", 3, "Event298", "EventQueryIsGameDataBool", "IsGet.Item_Quiver_Small", ARROWS],
  ["WillowChosen_", "Event67", "Event10", "Event139", 4, "Event372", "EventQueryIsGameDataBoolExp", "Get_StoneOfFire_IsCompleted_Exp", BOMBS],
] as const;
const UI = "UISystemActor";
const RESERVE = "EventTriggerReserveRecoverOrAddHeartGauge", SHOW = "EventTriggerSetDisplayHeartGauge", START = "EventStartRecoverOrAddHeartGauge";

/** The flow patch's ops: the chain from its end (an action's next is there when it is added), the check last. */
export function gaugeOps(): unknown[] {
  return [
    { op: "action", id: "GaugeStart", actor: UI, action: START, params: { IsWaitEnd: true }, next: AFTER },
    { op: "action", id: "GaugeShow", actor: UI, action: SHOW, params: { IsDisplayHeartGauge: true }, next: "GaugeStart" },
    { op: "action", id: "GaugeReserve", actor: UI, action: RESERVE, next: "GaugeShow" },
    { op: "branch", id: "GaugeTell", before: WAIT, flag: `:${GAUGE_TELL}`, then: "GaugeReserve" },
  ];
}

/** The served DisplayShop read back: this mod's check after the join, its "set" through the three actions to the
 *  autosave, its "clear" to the wait, and nothing else leading to the bare wait. `ok` with nothing `wrong`. */
export function gaugeHeld(flow: Flow, modId: string): { ok: boolean; wrong: string[] } {
  const mine = new Set([modId, modWord(modId)]);
  const own = new Map<string, FlowEvent>();
  for (const e of flow.events) {
    const dot = e.name.lastIndexOf(".");
    if (dot > 0 && mine.has(e.name.slice(0, dot)) && e.name.slice(dot + 1).startsWith("Gauge")) own.set(e.name.slice(dot + 1), e);
  }
  const short = (n: string | null | undefined): string => {
    if (!n) return String(n);
    const dot = n.lastIndexOf(".");
    return dot > 0 && mine.has(n.slice(0, dot)) ? n.slice(dot + 1) : n;
  };
  const wrong: string[] = [];
  const tell = own.get("GaugeTell");
  if (!tell) wrong.push("GaugeTell is not in the flow");
  else {
    if (tell.kind !== 1) wrong.push("GaugeTell is not a check");
    if (short(tell.cases.get(0)) !== "GaugeReserve") wrong.push(`GaugeTell set goes to ${short(tell.cases.get(0))}, not GaugeReserve`);
    if (tell.cases.get(1) !== WAIT) wrong.push(`GaugeTell clear goes to ${tell.cases.get(1)}, not ${WAIT}`);
  }
  const chain: [string, string, Record<string, unknown> | null, string][] = [
    ["GaugeReserve", RESERVE, null, "GaugeShow"],
    ["GaugeShow", SHOW, { IsDisplayHeartGauge: true }, "GaugeStart"],
    ["GaugeStart", START, { IsWaitEnd: true }, AFTER],
  ];
  for (const [id, does, params, next] of chain) {
    const e = own.get(id);
    if (!e) { wrong.push(`${id} is not in the flow`); continue; }
    if (e.kind !== 0 || e.actor !== UI || e.does !== does) wrong.push(`${id} is ${e.actor}.${e.does}, not ${UI}.${does}`);
    for (const [k, v] of Object.entries(params ?? {})) if (e.params?.[k] !== v) wrong.push(`${id}'s ${k} is ${String(e.params?.[k])}, not ${String(v)}`);
    if (short(e.next) !== next) wrong.push(`${id} goes on to ${short(e.next)}, not ${next}`);
  }
  // every way to the wait goes through the check (the purchase's join among them)
  for (const e of flow.events) {
    if (e === tell) continue;
    if (e.next === WAIT) wrong.push(`${short(e.name)} goes on to ${WAIT}${e.name === JOIN ? " (the purchase's join: not patched)" : ""}`);
    for (const [c, to] of e.cases) if (to === WAIT) wrong.push(`${short(e.name)}[${c}] goes to ${WAIT}`);
  }
  return { ok: !wrong.length, wrong };
}

/** The served flow's bytes read over frames (readFlowSliced: `step()` between its steps, then once before the check),
 *  then held against the patch: the entry's read-back after a restart (check fixes). Read in one go, the game's
 *  DisplayShop took 50 ms of a frame: a fault that stopped the check (w2qol1, w2ckt1). */
export async function gaugeFlowHeld(buf: ArrayBuffer, modId: string, step: () => Promise<void>, bottles = false): Promise<{ ok: boolean; wrong: string[] }> {
  const flow = await readFlowSliced(buf, step);
  await step();
  const result = gaugeHeld(flow, modId);
  if (bottles) result.wrong.push(...bottleRoutesWrong(flow, modId));
  return { ok: result.wrong.length === 0, wrong: result.wrong };
}

/** DisplayShop is an asset patch followed by the gauge's typed patch. Verify both bottle
 *  decisions in the final flow, including the original route for potions and refills, that a
 *  tunic is sold at either age (bug 787), that a shelf's first tier Link already holds is
 *  sold until he holds the family's last (bug 786), that a shield or tunic he has is sold but where the
 *  game keeps a shelf of its own (bug 855), and that what the game asks before it sells
 *  seeds, arrows and bombs refuses its own wares alone (bugs 802, 870). */
export function bottleRoutesWrong(flow: Flow, modId: string): string[] {
  const wrong: string[] = [];
  // Where a changed event is led to, the asset patch puts a check of ShuffleShops: its "set" is the way with Shops on.
  const shuffled = `${modWord(modId)}.ShuffleShops`;
  const on = (name: string | null | undefined): string | null | undefined => {
    const e = name && /^WWChoice\d+$/.test(name) ? flow.byName.get(name) : undefined;
    return e?.kind === 1 && e.actor === "GameDataActor" && e.does === "EventQueryIsGameDataBool" && e.params?.GameDataName === shuffled
      ? e.cases.get(0) : name;
  };
  for (const [id, item, other] of [["Event25", "Armor_Adult_Goron", "Event23"], ["Event23", "Armor_Adult_Zora", TUNIC_SALE]]) {
    const e = flow.byName.get(id);
    if (e?.kind !== 1 || e.actor !== "GameDataActor" || e.does !== "EventQueryIsGameDataString64" ||
        e.params?.GameDataName !== "Shop_SelectItemName" || e.params.Value !== item ||
        on(e.cases.get(0)) !== TUNIC_SALE || on(e.cases.get(1)) !== other) wrong.push(`${id}: unexpected tunic route`);
  }
  for (const [stage, root, sale, over, refused] of ROOMS) {
    const room = flow.byName.get(root), chain = `WillowNextTier_${stage}_`;
    if (room?.kind !== 1 || room.actor !== "PouchSystemActor" || room.does !== "EventQueryCanAddToPorchByGameData" ||
        on(room.cases.get(0)) !== sale || on(room.cases.get(1)) !== over) wrong.push(`${root}: unexpected sale before the next tier's questions`);
    let next = on(room?.cases.get(2));
    for (const [k, [item, last]] of NEXT_TIERS.entries()) {
      const id = chain + k, whole = chain + last;
      const e = flow.byName.get(id), h = flow.byName.get(whole);
      if (next !== id || e?.kind !== 1 || e.actor !== "GameDataActor" || e.does !== "EventQueryIsGameDataString64" ||
          e.params?.GameDataName !== "Shop_SelectItemName" || e.params.Value !== item || on(e.cases.get(0)) !== whole ||
          h?.kind !== 1 || h.actor !== "PouchSystemActor" || h.does !== "EventQueryIsExistInPouch" ||
          h.params?.Actor !== last || h.params.Num !== 1 || on(h.cases.get(0)) !== refused || on(h.cases.get(1)) !== sale) wrong.push(`${id}: unexpected next tier's route`);
      next = on(e?.cases.get(1));
    }
    const ask = (id: string, does: string, params: Record<string, unknown>, yes: string, no: string): void => {
      const e = flow.byName.get(id);
      if (e?.kind !== 1 || e.actor !== "GameDataActor" || e.does !== does || Object.entries(params).some(([k, v]) => e.params?.[k] !== v) ||
          on(e.cases.get(0)) !== yes || on(e.cases.get(1)) !== no) wrong.push(`${id}: unexpected shield's route`);
    };
    const shield = (k: number): string => k < SHIELDS.length ? `WillowShield_${stage}_${SHIELDS[k][0]}` : refused;
    if (next !== shield(0)) wrong.push(`${root}: the next tier's questions do not go on to the shield's`);
    for (const [k, [, item, flag, homes]] of SHIELDS.entries()) {
      const id = shield(k), own = (n: number): string => n < homes.length ? `${id}_${homes[n][0]}` : sale;
      ask(id, "EventQueryIsGameDataString64", { GameDataName: "Shop_SelectItemName", Value: item }, id + "_All", shield(k + 1));
      ask(id + "_All", "EventQueryIsGameDataBool", { GameDataName: `${modWord(modId)}.${flag}` }, sale, own(0));
      for (const [n, [, talking]] of homes.entries()) ask(own(n), "EventQueryIsGameDataBool", { GameDataName: talking }, refused, own(n + 1));
    }
  }
  for (const [chain, kinds, sale, refused, kind, root, does, asked, wares] of SUPPLIES) {
    const e = flow.byName.get(root);
    if (on(flow.byName.get(kinds)?.cases.get(kind)) !== root || e?.kind !== 1 || e.actor !== "GameDataActor" || e.does !== does ||
        e.params?.GameDataName !== asked || on(e.cases.get(0)) !== sale) wrong.push(`${root}: unexpected question before the sale of supplies (${chain})`);
    let next = on(e?.cases.get(1));
    for (const ware of wares) {
      const id = chain + ware, w = flow.byName.get(id);
      if (next !== id || w?.kind !== 1 || w.actor !== "GameDataActor" || w.does !== "EventQueryIsGameDataString64" ||
          w.params?.GameDataName !== "Shop_SelectItemName" || w.params.Value !== ware || on(w.cases.get(0)) !== refused) wrong.push(`${id}: unexpected supplies' route`);
      next = on(w?.cases.get(1));
    }
    if (next !== sale) wrong.push(`${root}: a seed's supplies are not sold as any other ware (${chain})`);
  }
  for (const [stage, root, ordinary, refill] of [
    ["available", "Event318", "Event310", "Event325"],
    ["sold", "Event27", "Event77", "Event47"],
  ]) {
    const kind = flow.byName.get(root);
    if (kind?.kind !== 1 || kind.actor !== "Npc_EventStarter" || kind.does !== "EventQueryCheckShopSelectItemName" ||
        on(kind.cases.get(0)) !== ordinary) wrong.push(`${stage}: unexpected sale decision`);
    let to = kind?.cases.get(5);
    for (const suffix of ["", "_Letter", "_Milk"]) {
      const id = "WillowShopBottle_" + stage + suffix;
      const e = flow.byName.get(id);
      if (to !== id || e?.kind !== 1 || e.actor !== "GameDataActor" || e.does !== "EventQueryIsGameDataString64" ||
          e.params?.GameDataName !== "Shop_SelectItemName" || e.params.Index !== -1 ||
          e.params.Value !== "Item_Bottle" + suffix || on(e.cases.get(0)) !== ordinary) wrong.push(`${id}: unexpected bottle route`);
      to = e?.cases.get(1);
    }
    if (to !== refill) wrong.push(`${stage}: unexpected refill route`);
  }
  return wrong;
}
