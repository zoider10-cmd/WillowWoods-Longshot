import { POUCH } from "./pouchcopies.ts";
import { grownBy, type Grown } from "./grown.ts";
import type { FlowEvent } from "./evflread.ts";
import { MOD_ID } from "./fixed.ts";
import { videoPatches } from "./videos.ts";
import { FOREST_FLOW, forestPatches } from "./forest.ts";
import { practicePatches } from "./practice.ts";

export function scenePatches(plan: { videos?: number; forestSkip?: boolean; practice?: number }, enabled: boolean): Scene[] {
  if (!enabled) return [];
  const lessons = practicePatches(plan.practice).map(p => ({
    target: p.target,
    flow: p.flow.flatMap(op => op.op === "branch"
      ? [{ ...op, then: op.then === "PracticeEnd" ? MOD_ID + ".PracticeEnd" : op.then }] : []),
  }));
  return [...videoPatches(plan.videos), ...(plan.forestSkip ? forestPatches() : []), ...lessons];
}

type Redirect = { id: string; before: string; then: string };
type Scene = { target: string; flow: readonly Redirect[] };
type Graph = ReadonlyMap<string, Pick<FlowEvent, "cases"> & Partial<Pick<FlowEvent, "params">>>;

// The two shared flows also carry door_story.py's order and counter guards.
// Match each protected request separately, including the two repeated flags.
function storyGuards(path: string, graph: Graph): boolean {
  const required = path === FOREST_FLOW ? ["DoorOfTime_IsAfter_Ready_Exp"]
    : path.endsWith("/Dm_SY_BancChange_EscapeDungeon.bfevfl.zs") ? [
      "Goto_HyruleCastle_IsAfter_Step01_Exp", "AllSage_IsAfter_Step01_00_Exp",
      "SageOfForest_IsCompleted_Exp", "SageOfWater_IsCompleted_Exp",
      "SageOfSpirit_IsCompleted_Exp", "Get_StoneOfForest_IsCompleted_Exp",
      "SageOfForest_IsCompleted_Exp", "SageOfWater_IsCompleted_Exp",
    ] : [];
  if (!required.length) return true;
  const targets = new Set<string>();
  for (const [name, e] of graph) {
    if (!/^WWDoor\d+$/.test(name)) continue;
    const flag = e.params?.GameDataName, target = e.cases.get(1);
    if (!target || targets.has(target) || typeof flag !== "string") return false;
    if (target === "Event251" && flag !== "SageOfForest_IsCompleted_Exp") return false;
    if (target === "Event252" && flag !== "SageOfWater_IsCompleted_Exp") return false;
    const at = required.indexOf(flag);
    if (at < 0) return false;
    required.splice(at, 1);
    targets.add(target);
  }
  return !required.length && (path === FOREST_FLOW || (targets.has("Event251") && targets.has("Event252")));
}

/** A null result rejects the served asset. An empty reason is a byte match. */
export async function verifyFixAsset(path: string, made: readonly [number, number], served: readonly [number, number],
  flowed: ReadonlySet<string>, grown: readonly Grown[], scenes: readonly Scene[], read: () => Promise<Graph>, copies?: () => string | null | Promise<string | null>, magic = false): Promise<string | null> {
  const [len, hash] = made, [size, actual] = served;
  if (copies && path.startsWith(POUCH)) return magic || size > len ? copies() : null;
  if (size === len && actual === hash) return "";
  if (size <= len) return null;
  const patches = scenes.filter(p => p.target === path);
  if (patches.length) {
    const graph = await read();
    if (!storyGuards(path, graph)) return null;
    for (const patch of patches) for (const op of patch.flow) {
      const e = graph.get(MOD_ID + "." + op.id);
      if (e?.cases.get(0) !== op.then || e.cases.get(1) !== op.before) return null;
    }
    return "cutscene redirects verified";
  }
  if (flowed.has(path)) return "patched events (read back below)";
  return grownBy(path, grown);
}
