import type { Flow } from "./evflread.ts";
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
  const original = (name: string | null | undefined, id: string) =>
    name === mod + "." + id ? f.byName.get(name)?.cases.get(1) : name;
  const message = f.byName.get("Event77"), give = f.byName.get("Event68");
  return original(f.entries.get("EntryPoint0"), "ShowGift") === "Event9" &&
    f.byName.get("Event9")?.kind === 4 && message?.kind === 4 &&
    typeof message.params?.ActorName === "string" && original(message.next, "GiveGift") === "Event78" &&
    f.byName.get("Event78")?.does === "EventWait" &&
    give?.actor === "PouchSystemActor" && give.does === "EventTriggerAddOrRemovePouchContent" &&
    give.params?.Num === 1 && typeof give.params.Actor === "string" && give.next === null;
}

export function forestPatches() {
  const branch = (id: string, before: string, then: string) =>
    ({ op: "branch", id, before, flag: ":" + RACE_ON, then });
  return [{ target: FOREST_FLOW, description: "Willow Woods: forest goodbye and owl", flow: [
    branch("SkipGoodbye", "Event43", "Event188"),
    branch("SkipOwlArrival", "Event3", "Event217"),
    branch("SkipOwlTalk", "Event12", "Event96"),
  ] }, { target: HANDOVER, description: "Willow Woods: short bridge gift", flow: [
    // The message and pouch action are the same nodes Songs Anywhere edits.
    branch("ShowGift", "Event9", "Event77"),
    branch("GiveGift", "Event78", "Event68"),
  ] }];
}

// The repeat triggers look for the skipped movies, not the reward or quest.
// Unknown steps must never advance the story.
export const GOODBYE = "HavePlayedEvent.Dm_Kokiri_0150";
export const GIFT = "HavePlayedEvent.Dm_Kokiri_0155";
export const OWL = "HavePlayedEvent.Dm_HrlField_0010";
export function pastOwl(step: string | null): boolean {
  return step !== null && ["Step02", "Step02_01", "Step03", "Step03_01", "Step03_02", "Step04", "Complete"].includes(step);
}
