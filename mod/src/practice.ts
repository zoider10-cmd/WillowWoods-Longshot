import type { Flow } from "./evflread.ts";
import { RACE_ON } from "./race.ts";

// An exercise can be a whole branch of a fork. End only that branch so the
// game's other actors and the join run normally. Each step is [event, exercise,
// next event or end]. The shared ocarina flow and the reward calls stay intact.
type Step = readonly [number, "PlayExample" | "FollowExample" | "PlayAuto" | "PlayAutoForSeek" | "Free", number?];
const lesson = (name: string, ...steps: Step[]) =>
  ({ file: "Event/EventFlow/Dm_MelodyGet_" + name + ".bfevfl.zs", steps });

// Order is the bit order in a saved plan. Sun has separate child and adult paths.
export const PRACTICE = [
  lesson("Zelda", [27, "PlayExample"], [49, "FollowExample", 50], [50, "PlayAuto"], [121, "Free", 122]),
  lesson("Epona", [2, "PlayExample"], [7, "FollowExample"], [3, "PlayAuto", 53], [110, "Free"]),
  lesson("Saria", [135, "PlayExample"], [85, "FollowExample", 86], [86, "PlayAuto"]),
  lesson("Sun", [0, "PlayExample"], [106, "FollowExample"], [107, "PlayAuto"],
    [3, "PlayExample"], [145, "FollowExample"], [146, "PlayAuto"]),
  lesson("Time", [83, "PlayExample"], [92, "FollowExample"], [93, "PlayAuto", 96], [76, "Free"]),
  lesson("Storm", [6, "PlayExample"], [9, "FollowExample", 13], [13, "PlayAuto"], [36, "Free"]),
  lesson("Forest", [7, "PlayExample"], [9, "FollowExample", 299], [32, "PlayAutoForSeek"]),
  lesson("Fire", [2, "PlayExample"], [3, "FollowExample", 92], [91, "PlayAutoForSeek", 64]),
  lesson("Water", [16, "PlayExample"], [2, "FollowExample"], [14, "PlayAutoForSeek"]),
  lesson("Spilit", [8, "PlayExample", 10], [9, "FollowExample"], [19, "PlayAutoForSeek"]),
  lesson("Shadow", [12, "PlayExample"], [13, "FollowExample"], [23, "PlayAutoForSeek"]),
  lesson("Shine", [12, "PlayExample"], [13, "FollowExample"], [23, "PlayAutoForSeek"]),
];

export function practiceMatches(f: Flow, group: typeof PRACTICE[number], mod: string): boolean {
  return group.steps.every(([id, exercise, next]) => {
    const e = f.byName.get("Event" + id);
    if (!e) return false;
    if (exercise === "Free") {
      if (e.kind !== 0 || e.actor !== "Player_Event" || e.does !== "EventPlayerPlayOcarinaFree") return false;
    } else if (e.kind !== 4 || e.subflow !== "Dm_SY_Ocarina" || e.entry !== "LearningOcarina" + exercise) return false;
    if (next === undefined) return e.next === null;
    const n = f.byName.get("Event" + next);
    if (!n) return false;
    // A previous seed can already have our branch before the next exercise.
    if (group.steps.some(([id]) => id === next))
      return e.next === n.name || (e.next === mod + ".Practice" + next && f.byName.get(e.next)?.cases.get(1) === n.name);
    if (e.next !== n.name) return false;
    if (exercise === "PlayExample") return n.kind === 2;
    if (n.kind !== 0) return false;
    if (exercise === "FollowExample") return n.does === "EventCloseMessageDialog";
    if (exercise === "PlayAutoForSeek") return n.does === "EventWait";
    return n.does === "EventPlayerPlayASForFlowchart";
  });
}

export function practicePatches(bits = 0) {
  if (!Number.isInteger(bits) || bits < 1 || bits >= (1 << PRACTICE.length)) return [];
  return PRACTICE.filter((_, i) => bits & (1 << i)).map(({ file, steps }) => ({
    target: file, description: "Willow Woods: skip song practice",
    flow: [
      { op: "action" as const, id: "PracticeEnd", actor: "EventSystemActor", action: "EventWait",
        params: { Frames: 1, IsWaitEnd: true } },
      ...steps.map(([id, , next]) => ({
        op: "branch" as const, id: "Practice" + id, before: "Event" + id, flag: ":" + RACE_ON,
        // FollowExample leads directly to PlayAuto in three lessons. Both end together.
        then: next === undefined || steps.some(([i]) => i === next) ? "PracticeEnd" : "Event" + next,
      })),
    ],
  }));
}
