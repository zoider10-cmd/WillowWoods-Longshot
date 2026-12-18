import type { Flow } from "./evflread.ts";
import { RACE_ON } from "./race.ts";

// Only the video transition is bypassed. The original continuation handles
// time, travel, quest progress and the shuffled reward. Bits survive restart.
interface Movie {
  before: number;
  video: string;
  next: number;
  resume: string | number;
}
interface Group { bit: number; file: string; movies: Movie[] }
const group = (bit: number, file: string, ...movies: Movie[]): Group =>
  ({ bit, file: "Event/EventFlow/" + file + ".bfevfl.zs", movies });
const movie = (before: number, video: string, next: number, resume: string | number): Movie =>
  ({ before, video: "Dm_" + video, next, resume });

export const VIDEOS = [
  group(1, "Goto_HyruleCastle", movie(23, "HrlCastle_0045", 31, "HrlCastle_0050")),
  // Never skip Kakariko after Volvagia. That transition leads to the sages.
  group(2, "Dm_SY_BancChange_EscapeDungeon",
    movie(216, "Kokiri_0160", 198, "Kokiri_0162"), movie(315, "Kokiri_0095", 245, "Kokiri_0090")),
  group(4, "SageOfForest", movie(170, "LostWood_0021", 171, "LostWood_0025")),
  group(8, "AllSage",
    movie(13, "TimeTemple_0095", 81, "load"), movie(16, "TimeTemple_0115", 63, "TimeTemple_0125")),
  group(16, "GimmickFlow_RoyalFamilyTomb",
    movie(56, "MelodyGet_Sun_01", 64, 20), movie(5, "MelodyGet_Sun_04", 65, 6),
    movie(59, "MelodyGet_Sun_05", 70, 20), movie(60, "MelodyGet_Sun_06", 71, 6),
    movie(21, "MelodyGet_Sun_07", 68, 20), movie(34, "MelodyGet_Sun_08", 69, 6),
    movie(46, "MelodyGet_Sun_09", 66, 20), movie(48, "MelodyGet_Sun_10", 67, 6)),
];

export function videoMatches(f: Flow, g: Group): boolean {
  return g.movies.every(({ before, video, next, resume }) => {
    const e = f.byName.get("Event" + before), n = f.byName.get("Event" + next);
    if (e?.kind !== 0 || e.actor !== "EventSystemActor" || e.does !== "EventTransition" ||
        e.params?.EventName !== video || n?.kind !== 0 || e.next !== n.name) return false;
    if (typeof resume === "number") return n.actor === "EventWorldManagerController" &&
      n.does === "EventTrigger_SetTime" && n.params?.TimeHour === resume && n.params.TimeMin === 0;
    if (resume === "load") return n.actor === "GameSystemActor" && n.does === "EventTraverseAroundAndWaitCreateActor";
    return n.actor === "EventSystemActor" && n.does === "EventTransition" && n.params?.EventName === "Dm_" + resume;
  });
}

export function videoPatches(bits = 0) {
  if (!Number.isInteger(bits) || bits < 1 || bits > 31) return [];
  return VIDEOS.filter(g => g.bit & bits).map(g => ({
    target: g.file, description: "Willow Woods: shorten story videos",
    flow: g.movies.map(({ before, next }) => ({
      op: "branch" as const, id: "Video" + before, before: "Event" + before,
      flag: ":" + RACE_ON, then: "Event" + next,
    })),
  }));
}
