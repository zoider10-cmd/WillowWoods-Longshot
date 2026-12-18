// Bug 207 (share/research-2026-12-12/bug207-heart-gauge.md): the HUD's heart gauge keeps its own copy of Link's hearts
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
  if (bottles) result.wrong.push(...bottleRoutesWrong(flow));
  return { ok: result.wrong.length === 0, wrong: result.wrong };
}

/** DisplayShop is an asset patch followed by the gauge's typed patch. Verify both bottle
 *  decisions in the final flow, including the original route for potions and refills. */
export function bottleRoutesWrong(flow: Flow): string[] {
  const wrong: string[] = [];
  for (const [stage, root, ordinary, refill] of [
    ["available", "Event318", "Event310", "Event325"],
    ["sold", "Event27", "Event77", "Event47"],
  ]) {
    const kind = flow.byName.get(root);
    if (kind?.kind !== 1 || kind.actor !== "Npc_EventStarter" || kind.does !== "EventQueryCheckShopSelectItemName" ||
        kind.cases.get(0) !== ordinary) wrong.push(`${stage}: unexpected sale decision`);
    let to = kind?.cases.get(5);
    for (const suffix of ["", "_Letter", "_Milk"]) {
      const id = "WillowShopBottle_" + stage + suffix;
      const e = flow.byName.get(id);
      if (to !== id || e?.kind !== 1 || e.actor !== "GameDataActor" || e.does !== "EventQueryIsGameDataString64" ||
          e.params?.GameDataName !== "Shop_SelectItemName" || e.params.Index !== -1 ||
          e.params.Value !== "Item_Bottle" + suffix || e.cases.get(0) !== ordinary) wrong.push(`${id}: unexpected bottle route`);
      to = e?.cases.get(1);
    }
    if (to !== refill) wrong.push(`${stage}: unexpected refill route`);
  }
  return wrong;
}
