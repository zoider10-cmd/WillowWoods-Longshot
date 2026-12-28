import { ARRIVE_FLOW, ARRIVE_LAST, WON, winOps } from "./triforce.ts";
import { modWord } from "./race.ts";
import { POUCH } from "./pouchcopies.ts";
import { grownBy, type Grown } from "./grown.ts";
import type { FlowEvent } from "./evflread.ts";
import { MOD_ID } from "./fixed.ts";
import { hasVideos, videoMissing, videoPatches, voicedIn } from "./videos.ts";
import { asServed, FOREST_FLOW, forestPatches, opMissing, viewGone, type ForestOp, type ForestStep } from "./forest.ts";
import { practicePatches } from "./practice.ts";

export function scenePatches(plan: { videos?: number; forestSkip?: boolean; forestFade?: boolean; forestView?: boolean; practice?: number }, enabled: boolean, gameBuild = ""): Scene[] {
  if (!enabled) return [];
  const lessons = practicePatches(plan.practice).map(p => ({
    target: p.target,
    flow: p.flow.flatMap(op => op.op === "branch"
      ? [{ ...op, then: op.then === "PracticeEnd" ? MOD_ID + ".PracticeEnd" : op.then }] : []),
  }));
  const forest = (plan.forestSkip ? forestPatches(plan.forestFade, plan.forestView) : []).map(p => ({ ...p, flow: asServed(p.flow, MOD_ID) }));
  return [...videoPatches(plan.videos, voicedIn(gameBuild)), ...forest, ...lessons];
}

type Redirect = { op: "branch"; id: string; before: string; then: string };
type Scene = { target: string; flow: readonly (Redirect | ForestStep)[] };
type Graph = ReadonlyMap<string, Pick<FlowEvent, "cases"> & Partial<FlowEvent>>;

// The two shared flows also carry door_story.py's order and counter guards.
// Match each protected request separately, including the two repeated flags.
function storyGuards(path: string, graph: Graph): boolean {
  const required = path === FOREST_FLOW ? ["Goto_HyruleCastle_IsAfter_Step02_01_Exp", "DoorOfTime_IsAfter_Ready_Exp"]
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

/** The steps tools/quest_steps.py puts a question before: {flow: [the request's event, its quest, its step]}. */
const STEPS: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  "Event/EventFlow/SageOfWater.bfevfl.zs": [["Event280", "SageOfWater", "Step05"], ["Event282", "SageOfWater", "Step04"]],
  "Event/EventFlow/MiniGame_DampeRace.bfevfl.zs": [["Event97", "SageOfForest", "Step02"], ["Event132", "SageOfForest", "Step03"]],
  [ARRIVE_FLOW]: [["Event49", "SageOfShadow", "GoToDungeon"], ["Event176", "SageOfShadow", "GotGlassTruth"]],
  "Event/EventFlow/Get_StoneOfWater.bfevfl.zs": [["Event65", "Get_StoneOfWater", "Step07"]],
};

/** Each request still behind its question (`WWStep<n>`: past the step, on to what follows the request; not past it, the
 *  request), with no other way to it. True for a flow without such requests. */
function stepGuards(path: string, graph: Graph): boolean {
  return stepsAsked(graph, STEPS[path] ?? []);
}
function stepsAsked(graph: Graph, steps: readonly (readonly [string, string, string])[]): boolean {
  return steps.every(([request, quest, step]) => {
    const to = graph.get(request);
    const ways = [...graph].filter(([, e]) => e.next === request || [...e.cases.values()].includes(request));
    if (!to || ways.length !== 1) return false;
    const [name, ask] = ways[0];
    return /^WWStep\d+$/.test(name) && ask.kind === 1 && ask.actor === "GameDataActor" && ask.does === "EventQueryIsGameDataBoolExp" &&
      ask.params?.GameDataName === `${quest}_IsAfter_${step}_Exp` && ask.cases.get(1) === request && (ask.cases.get(0) ?? null) === (to.next ?? null);
  });
}

/** The last Sages' flow (tools/quest_steps.py asked_first, bug 975): the two requests that would set their quest back (the
 *  Prelude's scene, the first pull of the Master Sword), the two scenes asked for before each, the Forest quest's own step. */
const SAGES_FLOW = "Event/EventFlow/AllSage.bfevfl.zs", SAGES_BACK = ["Event34", "Event18"];
const SAGES_SEEN = ["HavePlayedEvent.Dm_Awake_Spirit", "HavePlayedEvent.Dm_Awake_Shadow"];
const SAGES_STEPS = [["Event19", "SageOfForest", "Step01"]] as const;

/** Each such request made only while one of the two scenes was not seen: the first question leads to the second, both seen
 *  on to what follows the request, with no other way to the request or past the first question. */
function sagesAsked(graph: Graph): boolean {
  const waysTo = (name: string) => [...graph].filter(([, e]) => e.next === name || [...e.cases.values()].includes(name)).map(([from]) => from);
  return stepsAsked(graph, SAGES_STEPS) && SAGES_BACK.every(request => {
    const to = graph.get(request), asks = waysTo(request);
    if (!to?.next || asks.length !== 2) return false;
    const first = asks.find(name => asks.includes(graph.get(name)!.cases.get(0) ?? "")), second = asks.find(name => name !== first);
    if (!first || !second || !waysTo(first).length || waysTo(second).join() !== first) return false;
    return graph.get(first)!.cases.get(0) === second && graph.get(second)!.cases.get(0) === to.next &&
      [first, second].every((name, i) => {
        const ask = graph.get(name)!;
        return /^WWStep\d+$/.test(name) && ask.kind === 1 && ask.actor === "GameDataActor" && ask.does === "EventQueryIsGameDataBool" &&
          ask.params?.GameDataName === SAGES_SEEN[i] && ask.params.Index === -1 && ask.cases.get(1) === request;
      });
  });
}

/** What the log says after a file's result when another mod rewired the last Sages' questions. No reason to hold the start:
 *  what is lost is the cure of a rare order of play, and the quest is then the game's own. */
const sagesLoose = (path: string, graph: Graph): string => path !== SAGES_FLOW || sagesAsked(graph) ? "" :
  ", but the last Sages' quest may be set back (bug 975): its questions are not as made, another mod may have changed them";

function huntArrival(graph: Graph): boolean {
  const prefix = MOD_ID + ".", won = modWord(MOD_ID) + "." + WON;
  const branch = prefix + "TriforceIfWon", guard = graph.get(branch);
  if (guard?.kind !== 1 || guard.actor !== "GameDataActor" || guard.does !== "EventQueryIsGameDataBool" ||
      guard.params?.GameDataName !== won || guard.params.Index !== -1 || guard.cases.size !== 2 ||
      guard.cases.get(0) !== prefix + "TriforceFade" || guard.cases.get(1) !== ARRIVE_LAST ||
      !graph.has(ARRIVE_LAST)) return false;
  if (![...graph].some(([name, e]) => !name.startsWith(prefix) && name !== ARRIVE_LAST && e.next === branch)) return false;
  for (const op of winOps(won)) {
    if (!op.params) continue;
    const e = graph.get(prefix + op.id);
    if (e?.kind !== 0 || e.actor !== op.actor || e.does !== op.action ||
        e.next !== (op.next ? prefix + op.next : null) ||
        !Object.entries(op.params).every(([key, value]) => e.params?.[key] === value)) return false;
  }
  return true;
}

/** A null result rejects the served asset. An empty reason is a byte match. */
export async function verifyFixAsset(path: string, made: readonly [number, number], served: readonly [number, number],
  flowed: ReadonlySet<string>, grown: readonly Grown[], scenes: readonly Scene[], read: () => Promise<Graph>, copies?: () => string | null | Promise<string | null>, magic = false, hunt = false): Promise<string | null> {
  const [len, hash] = made, [size, actual] = served;
  const arrival = hunt && path === ARRIVE_FLOW;
  if (hunt && path.startsWith(POUCH) && !copies) return null;
  if (copies && path.startsWith(POUCH)) return magic || size > len ? copies() : null;
  if (!arrival && size === len && actual === hash) return "";
  if (size <= len) return null;
  const patches = scenes.filter(p => p.target === path);
  if (patches.length || arrival) {
    const graph = await read();
    if (!storyGuards(path, graph) || !stepGuards(path, graph)) return null;
    if (patches.some(patch => (hasVideos(patch.flow) ? videoMissing(graph, patch.flow as readonly ForestOp[], MOD_ID) : opMissing(graph, patch.flow, MOD_ID)) !== null)) return null;
    if (arrival) return huntArrival(graph) ? "hunt arrival verified" : null;
    const plain = patches.some(patch => viewGone(graph, patch.flow));
    return "cutscene redirects verified" + (plain ? ", but the camera step is not served: the gift is told from the player's camera" : "") + sagesLoose(path, graph);
  }
  if (flowed.has(path)) {
    const graph: Graph = STEPS[path] || path === SAGES_FLOW ? await read() : new Map();
    return stepGuards(path, graph) ? "patched events (read back below)" + sagesLoose(path, graph) : null;
  }
  return grownBy(path, grown);
}

/** A story flow's fix as typed flow ops (tools/typed_flows.py; data/fixes_typed.json's `flow` patches, Longshot writes
 *  the flow from the game's own): the ops' ids whose new event (`<mod id>.<id>`) the served flow lacks. None missing:
 *  every op applied (Longshot leaves out an op that does not apply, and the flow plays as the game's there). */
export function typedFlowMissing(patch: { readonly flow?: readonly { readonly op: string; readonly id?: string }[] },
  names: ReadonlySet<string>, modId: string): string[] {
  return (patch.flow ?? []).filter(op => (op.op === "action" || op.op === "branch") && op.id && !names.has(modId + "." + op.id))
    .map(op => op.id!);
}
