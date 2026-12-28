import type { Flow } from "./evflread.ts";
import { asServed, opMissing, stepHeld, type Events, type ForestOp, type ForestRedirect, type ForestStep } from "./forest.ts";
import { HEART_BUILD } from "./heartrow.ts";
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

// Voiced scenes the engine plays live ("timelines") are gone past the same way: a check before the step that starts one.
// All five below were read whole (2026-12-27, 1.1.1): voices, animations, cameras, light and fades. Scene 0140 also withers leaves
// and sets wind. The flows beside these scenes handle rewards, quest steps and moving Link. What the
// game itself adds is the mark that the scene was played, and other files ask it, so a skipped scene still leaves it, in the
// same place: set by the flow's own step for a flag (AllSage's Event153 sets a mark so).
//
// No part of a seed's plan, so a seed of 0.0.4 has the skips too. What stands for the look at the layout that a new seed's
// making takes: the known build of the game, and, where a file has a video, that this seed's making found it as known.
interface Voiced { file: string; before: number; scene: string; next: number }
const voiced = (file: string, before: number, scene: string, next: number): Voiced =>
  ({ file: "Event/EventFlow/" + file + ".bfevfl.zs", before, scene, next });

export const VOICED: readonly Voiced[] = [
  // The Deku Tree's talk before his dungeon (63 s): black before it, black after it, then the arrival in play.
  voiced("Meet_DekuTree", 3, "Kokiri_0070", 13),
  // After Gohma, outside: his farewell (44 s), and the last talk (208 s) once the Kokiri Emerald is given between them.
  voiced("Dm_SY_BancChange_EscapeDungeon", 245, "Kokiri_0090", 2), voiced("Dm_SY_BancChange_EscapeDungeon", 3, "Kokiri_0140", 83),
  // Zelda in the courtyard: her tale before the window (62 s) and what she asks after the letter (50 s).
  voiced("Goto_HyruleCastle", 216, "HrlCastle_0030", 53), voiced("Goto_HyruleCastle", 34, "HrlCastle_0060", 118),
];
const NONE: readonly Voiced[] = [];
interface ScenePatch<Op> { target: string; description: string; flow: Op[] }

/** The scenes to go past in this version of the game: a step's name says nothing of it in another. */
export const voicedIn = (gameBuild: string): readonly Voiced[] => gameBuild === HEART_BUILD ? VOICED : NONE;

const pastVoiced = (rows: readonly Voiced[]): ForestOp[] => rows.flatMap(({ before, scene, next }) => [
  { op: "action" as const, id: `Voiced${before}Seen`, actor: "GameDataActor", action: "EventTriggerSetGameDataBool",
    params: { GameDataName: "HavePlayedEvent.Dm_" + scene, Index: -1, Value: true }, next: "Event" + next },
  { op: "branch" as const, id: "Voiced" + before, before: "Event" + before, flag: ":" + RACE_ON, then: `Voiced${before}Seen` },
]);

/** `name`, or the game's event behind this mod's own checks: in a second seed the served file may have the first one's. */
function behind(f: Flow, name: string | null, mod: string): string | null {
  for (let n = 0; n < 8 && name?.startsWith(mod + "."); n++) name = f.byName.get(name)?.cases.get(1) ?? null;
  return name;
}

export function videoMatches(f: Flow, g: Group, mod = ""): boolean {
  return g.movies.every(({ before, video, next, resume }) => {
    const e = f.byName.get("Event" + before), n = f.byName.get("Event" + next);
    if (e?.kind !== 0 || e.actor !== "EventSystemActor" || e.does !== "EventTransition" ||
        e.params?.EventName !== video || n?.kind !== 0 || behind(f, e.next, mod) !== n.name) return false;
    if (typeof resume === "number") return n.actor === "EventWorldManagerController" &&
      n.does === "EventTrigger_SetTime" && n.params?.TimeHour === resume && n.params.TimeMin === 0;
    if (resume === "load") return n.actor === "GameSystemActor" && n.does === "EventTraverseAroundAndWaitCreateActor";
    return n.actor === "EventSystemActor" && n.does === "EventTransition" && n.params?.EventName === "Dm_" + resume;
  });
}

/** The patches of a seed's video groups, each with its file's voiced scenes (`rows`) after the videos: Longshot lays two
 *  patches of one file in the order of their names, and a video that leads to a voiced scene must be read first. */
export function videoPatches(bits?: number): ScenePatch<ForestRedirect>[];
export function videoPatches(bits: number | undefined, rows: readonly Voiced[]): ScenePatch<ForestOp>[];
export function videoPatches(bits = 0, rows: readonly Voiced[] = NONE): ScenePatch<ForestOp>[] {
  if (!Number.isInteger(bits) || bits < 1 || bits > 31) return [];
  return VIDEOS.filter(g => g.bit & bits).map(g => ({
    target: g.file, description: "Willow Woods: shorten story videos",
    flow: [...g.movies.map(({ before, next }) => ({
      op: "branch" as const, id: "Video" + before, before: "Event" + before,
      flag: ":" + RACE_ON, then: "Event" + next,
    })), ...pastVoiced(rows.filter(r => r.file === g.file))],
  }));
}

/** The voiced scenes in files without a video, a patch a file. No part of the seed's count of declarations: content.ts
 *  declares them in the room that all else leaves. */
export function voicedAlone(rows: readonly Voiced[]): ScenePatch<ForestOp>[] {
  return [...new Set(rows.map(r => r.file))].filter(file => !VIDEOS.some(g => g.file === file)).map(file => ({
    target: file, description: "Willow Woods: shorten voiced scenes", flow: pastVoiced(rows.filter(r => r.file === file)),
  }));
}

const isVoiced = (op: { id: string }) => /^Voiced\d/.test(op.id);
export const hasVideos = (ops: readonly { id: string }[]): boolean => ops.some(op => /^Video\d/.test(op.id));

/** The first video (or voiced scene) of a patch that the served flow does not hold as made, by id; null: none. A voiced
 *  skip that is not there at all is no fault: Longshot left it out, its scene plays, and a seed made before it goes on. One
 *  that is there must be whole, for what follows the scene hangs on it. */
export function videoMissing(events: Events, ops: readonly ForestOp[], mod: string): string | null {
  const there = ops.filter((op): op is ForestRedirect => op.op === "branch" && isVoiced(op) && events.has(mod + "." + op.id));
  for (const op of there) {
    const step = ops.find((o): o is ForestStep => o.op === "action" && o.id === op.then)!;
    if (opMissing(events, [{ ...op, then: mod + "." + op.then }], mod) !== null || !stepHeld(events.get(mod + "." + step.id), step)) return op.id;
  }
  return opMissing(events, asServed([...ops.filter(op => !isVoiced(op)), ...there], mod).filter(op => !isVoiced(op)), mod);
}
/** How many voiced scenes of a patch are gone past in the served flow, of how many. */
export function voicedThere(events: Events, ops: readonly ForestOp[], mod: string): readonly [number, number] {
  const all = ops.filter(op => op.op === "branch" && isVoiced(op));
  return [all.filter(op => events.has(mod + "." + op.id)).length, all.length];
}
