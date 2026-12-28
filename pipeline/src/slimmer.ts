// What the seed maker reads of a map file's actor (front.ts slimWorld), in a file of its own with no import that loads:
// the mod's entry takes it at every start, on the game's main thread (mod/src/worldread.ts), and must not load the
// rule maker with it (tools/test_start_loads.py).

import type { Consts } from "../../logic/src/needs.ts";
import type { WorldActor } from "./front.ts";

/** slimWorld's two steps for one actor, for a reader that keeps only what the seed maker reads as it goes (the mod's
 *  run-time world, mod/src/mapfile.ts): `wanted` says whether the actor is kept, `slim` gives it with only the Dynamic
 *  entries, the Name and the turn and scale that are read. C: the constants by name (MARKS, HEART_ACTORS, KEEP_IF,
 *  SKULLTULA, CONTAINER, SUN_ACTOR, RUTO_ACTOR, HINT_STONE_ACTOR, HOLE_ANCHOR) */
export function slimmer(C: Consts): { wanted: (x: WorldActor) => boolean; slim: (x: WorldActor) => WorldActor } {
  const MARKS = C.MARKS as string[], HEART_ACTORS = C.HEART_ACTORS as string[];
  const words = new Set([...(C.KEEP_IF as string[]), "Drop__DropActor", "GetEventName", "DefaultDungeonRoomIndex", "Location",
    "Enemy_Skulltula_Gold_Nocturnal", "Enemy_Skulltula_Gold_IsMagicBeanSoil"]);
  const stone = C.HINT_STONE_ACTOR as string, anchor = C.HOLE_ANCHOR as string;
  const wanted = (x: WorldActor): boolean => {
    const g = x.g ?? "";
    return MARKS.includes(g) || g === C.SKULLTULA || g.startsWith("Obj_TBox") || HEART_ACTORS.includes(g) || g === C.CONTAINER ||
      g === C.SUN_ACTOR || g === C.RUTO_ACTOR || g.startsWith("Obj_Pot") || g.startsWith(stone) || g === anchor ||
      !!x.d?.some(([k, t]) => k === "Drop__DropActor" && t === 0xa0);
  };
  const slim = (x: WorldActor): WorldActor => {
    const y: WorldActor & { n?: string } = { ...x };
    if (x.d) y.d = x.d.filter(([k]) => words.has(k));
    if (!(x.g ?? "").startsWith(stone) && x.g !== anchor) delete y.n;
    if (!(x.g ?? "").startsWith("Obj_TBox") && !MARKS.includes(x.g ?? "") && x.g !== C.SKULLTULA && !HEART_ACTORS.includes(x.g ?? "") &&
      x.g !== C.CONTAINER && x.g !== C.SUN_ACTOR && x.g !== C.RUTO_ACTOR && !(x.g ?? "").startsWith("Obj_Pot")) {
      delete y.r;
      delete y.s;
    }
    return y;
  };
  return { wanted, slim };
}
