import type { Flow, FlowEvent } from "./evflread.ts";
import { RACE_ON } from "./race.ts";

export const FOREST_FLOW = "Event/EventFlow/Goto_HyruleCastle.bfevfl.zs";
export const HANDOVER = "Event/EventFlow/Dm_Kokiri_0155.bfevfl.zs";

// Only bypass the nested movies. Leave the gift, field travel, palette rebuild,
// pouch and quest actions in the parent flow. The first two owl movies are adjacent.
const transitions = [
  ["Event43", "Dm_Kokiri_0150", "Event188"],
  ["Event44", "Dm_Kokiri_0155", "Event218"],
  ["Event3", "Dm_HrlField_0000", "Event59"],
  ["Event59", "Dm_HrlField_0005", "Event217"],
  ["Event12", "Dm_HrlField_0010", "Event96"],
] as const;

export function forestMatches(f: Flow): boolean {
  if (f.entries.get("KokiriForest_ArriveLostWood") !== "Event56" ||
      f.entries.get("Goto_HyruleCastle_Kaepora_00") !== "Event196") return false;
  return transitions.every(([name, scene, next]) => {
    const e = f.byName.get(name);
    return e?.kind === 0 && e.actor === "EventSystemActor" && e.does === "EventTransition" &&
      e.params?.EventName === scene && e.next === next && f.byName.has(next);
  }) && f.byName.get("Event188")?.cases.get(1) === "Event115" &&
    f.byName.get("Event115")?.next === "Event44" &&
    f.byName.get("Event217")?.params?.GameDataName === "HyruleField_ChangeENV" &&
    f.byName.get("Event96")?.kind === 2 &&
    f.byName.get("Event14")?.params?.StepName === "Step02";
}

// In a second seed the served file may already have our branches. Follow
// their original (clear) sides to check the underlying game layout.
export function handoverMatches(f: Flow, mod: string): boolean {
  const original = (name: string | null | undefined, ...ids: string[]) =>
    ids.reduce((at, id) => at === mod + "." + id ? f.byName.get(at)?.cases.get(1) : at, name);
  const message = f.byName.get("Event77"), give = f.byName.get("Event68");
  return original(f.entries.get("EntryPoint0"), "ShowGift", "PlainGift") === "Event9" &&
    f.byName.get("Event9")?.kind === 4 && message?.kind === 4 &&
    typeof message.params?.ActorName === "string" && original(message.next, "GiveGift") === "Event78" &&
    f.byName.get("Event78")?.does === "EventWait" &&
    give?.actor === "PouchSystemActor" && give.does === "EventTriggerAddOrRemovePouchContent" &&
    give.params?.Num === 1 && typeof give.params.Actor === "string" && give.next === null;
}

export type Params = Readonly<Record<string, boolean | number | string>>;
export interface ForestRedirect { op: "branch"; id: string; before: string; flag: string; then: string }
export interface ForestStep { op: "action"; id: string; actor: string; action: string; params: Params; next: string }
export type ForestOp = ForestRedirect | ForestStep;

// Bug 837: the gift's words stood on a black screen until A. Read in the game's files on this PC (2026-12-25):
//   - Goto_HyruleCastle fades out as Link steps on the bridge: Event56 to Event19 (a fork), Event21 its fade-out;
//   - each of its two scenes fades in at its own start. Dm_Kokiri_0155, the gift's: entry "ready", Event0 (black at once),
//     the scene set up, Event17 (a join), then Event23, the fade-in whose values are GAME_FADE.
// The short way leaves both starts out, so nothing faded in. It now does so itself, by Event23's own step, but not waited
// for: nothing new can hold the gift back. The game waits for a fade-in or not as it needs (315 fade-outs and 192 fade-ins
// waited for, 23 and 50 not). No flow of it has an unwaited fade-in as the step before a message; the nearest is
// Dm_LostWood_0025 (entry C01: Event11, waited for by the fork's join alone, beside Mido's first words).
// No fade out after the gift: the parent's change of map (Event42, FadePattern 1) is the one of the plain exits
// (Dm_SY_BancChangeGo), which has no fade of its own before it.
const GAME_FADE: Params = { IsWaitEnd: true, IsNoPlayAnime: false, Color: 0, Length: 2 };
const FADER = "UISystemActor", FADE_IN = "EventEventFadeIn", FADE_OUT = "EventEventFadeOut";

const sameParams = (e: Partial<FlowEvent> | undefined, params: Params): boolean =>
  Object.keys(e?.params ?? {}).length === Object.keys(params).length &&
  Object.entries(params).every(([key, value]) => e?.params?.[key] === value);
const isStep = (e: Partial<FlowEvent> | undefined, does: string, params: Params): boolean =>
  e?.kind === 0 && e.actor === FADER && e.does === does && sameParams(e, params);

/** Whether the two flows, as the game serves them, fade out and in as said above, node by node. Only then does a new
 *  seed's plan ask for the fade-in (plan.forestFade): a step the game may not know could stop the scene, a black picture
 *  cannot. Asked after forestMatches and handoverMatches; anything else leaves the short way as it was. */
export function bridgeFades(parent: Flow, gift: Flow): boolean {
  let at = parent.entries.get("KokiriForest_ArriveLostWood");
  for (let n = 0; n < 16 && at && parent.byName.get(at)?.kind === 0; n++) {
    if (parent.byName.get(at)!.actor === FADER) return false;
    at = parent.byName.get(at)!.next ?? undefined;
  }
  const out = parent.byName.get("Event21"), join = gift.byName.get("Event17"), fade = gift.byName.get("Event23");
  return at === "Event19" && parent.byName.get(at)?.kind === 2 &&
    isStep(out, FADE_OUT, { IsWaitEnd: true, IsNoPlayAnime: false, Color: 0, Length: 3 }) && out!.next === null &&
    gift.entries.get("ready") === "Event0" &&
    isStep(gift.byName.get("Event0"), FADE_OUT, { IsWaitEnd: false, IsNoPlayAnime: true, Color: 0, Length: 1 }) &&
    join?.kind === 3 && join.next === "Event23" && isStep(fade, FADE_IN, GAME_FADE) && fade!.next === null;
}

// Bug 1240: the words stood over the player's own camera, behind Saria or in Link's head: the short way also leaves out the
// scene's cut to Link. tools/bridge_view.py puts that cut in the flow once more under this name, not waited for and leading
// to the words (a typed step takes no positions); the fade-in leads to it.
// The step is in a prepared file, and a later start may serve the flow without it (another mod's file in its place). Longshot
// then leaves out the fade-in that leads to it and the redirect that names it (evfl.rs op, the same in nightlies 1859 and
// 1992), so the way without it is declared after them, PlainGift: the words and the gift come either way.
const GIFT_VIEW = "WillowGiftCamera", WORDS = "Event77";
const VIEW_WAY: readonly string[] = ["ShowPicture", "ShowGift"];

/** A flow's events by their names, as far as the checks below read them. */
export type Events = ReadonlyMap<string, Pick<FlowEvent, "cases"> & Partial<FlowEvent>>;

/** Whether the served gift's flow holds that step as made. Only then does a new seed's plan ask for it (plan.forestView). */
export function bridgeView(gift: { readonly byName: Events }): boolean {
  const e = gift.byName.get(GIFT_VIEW);
  return e?.kind === 0 && e.actor === "EventCamera" && e.does === "EventMoveToTargetPosCamera" && e.next === WORDS &&
    e.params?.Actor1ActorName === "Player_Event" && e.params.IsWaitEnd === false && e.params.MoveTime === 0;
}

/** The two flows' patches. `fade`, `view`: the plan's forestFade and forestView (the second only with the first); without
 *  them (a seed made before them) the patches are the ones it was made with. */
export function forestPatches(): { target: string; description: string; flow: ForestRedirect[] }[];
export function forestPatches(fade: boolean | undefined, view?: boolean): { target: string; description: string; flow: ForestOp[] }[];
export function forestPatches(fade = false, view = false): { target: string; description: string; flow: ForestOp[] }[] {
  const branch = (id: string, before: string, then: string): ForestRedirect =>
    ({ op: "branch", id, before, flag: ":" + RACE_ON, then });
  const picture = (id: string, next: string): ForestStep => ({ op: "action", id, actor: FADER, action: FADE_IN,
    params: { ...GAME_FADE, IsWaitEnd: false }, next });
  return [{ target: FOREST_FLOW, description: "Willow Woods: forest goodbye and owl", flow: [
    branch("SkipGoodbye", "Event43", "Event188"),
    branch("SkipOwlArrival", "Event3", "Event217"),
    branch("SkipOwlTalk", "Event12", "Event96"),
  ] }, { target: HANDOVER, description: "Willow Woods: short bridge gift", flow: [
    // (Longshot leaves out an op it cannot apply, and then the redirect that names it: the game's whole scene plays)
    ...(fade ? [picture("ShowPicture", view ? GIFT_VIEW : WORDS)] : []),
    // The message and pouch action are the same nodes Songs Anywhere edits.
    branch("ShowGift", "Event9", fade ? "ShowPicture" : WORDS),
    branch("GiveGift", "Event78", "Event68"),
    // (after ShowGift, so on its other side: gone by only where the camera's way was left out)
    ...(fade && view ? [picture("PlainPicture", WORDS), branch("PlainGift", "Event9", "PlainPicture")] : []),
  ] }];
}

/** The ops with each step of the patch's own by the name it is served under (`<mod>.<id>`), and what leads to an event that a
 *  later op puts its redirect before leading to that redirect (of two redirects before one event, the first's other side). */
export function asServed(ops: readonly ForestOp[], mod: string): ForestOp[] {
  const to = (name: string, i: number) => {
    if (ops.some(o => o.op === "action" && o.id === name)) return mod + "." + name;
    const later = ops.slice(i + 1).find(o => o.op === "branch" && o.before === name);
    return later ? mod + "." + later.id : name;
  };
  return ops.map((op, i) => op.op === "branch" ? { ...op, before: to(op.before, i), then: to(op.then, i) } : { ...op, next: to(op.next, i) });
}
/** Whether a served step is the patch's own as made: its actor, action, params and what follows it. */
export function stepHeld(e: Partial<FlowEvent> | undefined, op: ForestStep): boolean {
  return e?.kind === 0 && e.actor === op.actor && e.does === op.action && e.next === op.next && sameParams(e, op.params);
}
/** Whether the ops ask for the bridge's camera step and the served flow has none: the gift is then told without it. */
export function viewGone(events: Events, ops: readonly { readonly op: string; readonly next?: string }[]): boolean {
  return ops.some(op => op.op === "action" && op.next === GIFT_VIEW) && !events.has(GIFT_VIEW);
}
/** The first of a patch's ops (asServed) that the served flow does not hold as made, by id; null: all there. The camera's
 *  way (bug 1240) is held with its step as made, or, with no such step, not there at all and the way without it whole. */
export function opMissing(events: Events, ops: readonly (ForestStep | { op: "branch"; id: string; before: string; then: string })[], mod: string): string | null {
  const gone = viewGone(events, ops);
  const asks = !gone && ops.some(op => op.op === "action" && op.next === GIFT_VIEW);
  if (asks && !bridgeView({ byName: events })) return GIFT_VIEW;
  return ops.find(op => {
    const e = events.get(mod + "." + op.id);
    if (gone && VIEW_WAY.includes(op.id)) return e !== undefined;
    return op.op === "action" ? !stepHeld(e, op) : e?.cases.get(0) !== op.then || e.cases.get(1) !== op.before;
  })?.id ?? null;
}
export function forestMissing(f: Flow, ops: readonly ForestOp[], mod: string): string | null {
  return opMissing(f.byName, asServed(ops, mod), mod);
}
/** Whether the bridge's file, not as made, is no reason to hold the seed back: it is prepared for a picture alone (before bug
 *  1240 no start looked at it), the gift's own changes are checked with the songs', and an op Longshot left out leaves the
 *  game's scene. The one fault that counts: our fade-in leading to a camera step that is not as made, the words may not come. */
export function giftToldAnyway(path: string, events: Events, mod: string): boolean {
  return path === HANDOVER && (events.get(mod + ".ShowPicture")?.next !== GIFT_VIEW || bridgeView({ byName: events }));
}

// The repeat triggers look for the skipped movies, not the reward or quest.
// Unknown steps must never advance the story.
export const GOODBYE = "HavePlayedEvent.Dm_Kokiri_0150";
export const GIFT = "HavePlayedEvent.Dm_Kokiri_0155";
export const OWL = "HavePlayedEvent.Dm_HrlField_0010";
export function pastOwl(step: string | null): boolean {
  return step !== null && ["Step02", "Step02_01", "Step03", "Step03_01", "Step03_02", "Step04", "Complete"].includes(step);
}
