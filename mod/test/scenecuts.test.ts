// The game's scenes the mod cuts short: the forest's goodbye and the owl (bug 300), the song lessons' exercises, the story's videos.
import type { FakeGame, Tests } from "longshot/testing";
import { PlanBuilder, PARTS, toParts, declarations } from "../src/plan.ts";
import { cutSettings, MOD_ID, settingsStamp } from "../src/fixed.ts";
import DATA_VERSION from "../data/version.json" with { type: "json" };
import { FP } from "../src/fp.ts";
import { fnv1a } from "../src/fixed.ts";
import { bridgeFades, forestMissing, forestPatches, handoverMatches, forestMatches, pastOwl } from "../src/forest.ts";
import * as forest from "../src/forest.ts";
import { readFlow, type Flow, type FlowEvent } from "../src/evflread.ts";
import { countedAsDeclared } from "./served.ts";
import { flowBytes, patchFlow, type Ev } from "./servedgame.ts";
import { addLessonFlows, FLAG_FILE, madeFlags, MAP_A, plan, raceFlow, rowsOpen, setUp } from "./main.test.ts";
import { PRACTICE, practiceMatches, practicePatches } from "../src/practice.ts";
import { VIDEOS, videoMatches, videoPatches } from "../src/videos.ts";
import * as videos from "../src/videos.ts";
import { verifyFixAsset } from "../src/fixassets.ts";
import { HEART_BUILD } from "../src/heartrow.ts";

function chart(entries: [string, string][], events: Array<Partial<FlowEvent> & { name: string }>): Flow {
  const rows = events.map(e => ({
    actor: null, kind: 0, does: null, next: null, params: null, cases: new Map<number, string>(), odd: [], ...e,
  }));
  return { entries: new Map(entries), events: rows, byName: new Map(rows.map(e => [e.name, e])) };
}

/** The bridge's two flows, the parent and the gift's; `camera`: with the step tools/bridge_view.py adds; `color`: of the gift's fade-in. */
function bridgeFlows(camera = false, color = 0): [Ev[], Ev[]] {
  // the two flows by their steps' names, as read in the game's files (forest.ts); what the mod does not read is a wait
  const wait = (name: string, next: string | null = null): Ev => ({ name, kind: 0, actor: "EventSystemActor", does: "EventWait", params: { Frames: 1 }, next });
  const movie = (name: string, EventName: string, next: string): Ev => ({ name, kind: 0, actor: "EventSystemActor", does: "EventTransition", params: { EventName }, next });
  const fade = (name: string, does: string, IsWaitEnd: boolean, IsNoPlayAnime: boolean, Length: number, Color: number, next: string | null = null): Ev =>
    ({ name, kind: 0, actor: "UISystemActor", does, params: { IsWaitEnd, IsNoPlayAnime, Color, Length }, next });
  const parent: Ev[] = [
    wait("Event56", "Event135"), wait("Event135", "Event1"), wait("Event1", "Event18"), wait("Event18", "Event67"), wait("Event67", "Event19"),
    { name: "Event19", kind: 2 }, fade("Event21", "EventEventFadeOut", true, false, 3, 0), { name: "Event5", kind: 3, next: "Event58" },
    wait("Event58", "Event43"), movie("Event43", "Dm_Kokiri_0150", "Event188"),
    { name: "Event188", kind: 1, actor: "EventSystemActor", does: "EventQueryIsEventSkipedMostRecent", cases: [[1, "Event115"]] },
    wait("Event115", "Event44"), movie("Event44", "Dm_Kokiri_0155", "Event218"), wait("Event218"),
    wait("Event196"), movie("Event3", "Dm_HrlField_0000", "Event59"), movie("Event59", "Dm_HrlField_0005", "Event217"),
    { ...wait("Event217"), params: { GameDataName: "HyruleField_ChangeENV" } }, movie("Event12", "Dm_HrlField_0010", "Event96"),
    { name: "Event96", kind: 2 }, { ...wait("Event14"), params: { StepName: "Step02" } },
  ];
  const gift: Ev[] = [
    { name: "Event9", kind: 4, next: "Event69" }, { name: "Event69", kind: 2 }, fade("Event0", "EventEventFadeOut", false, true, 1, 0, "Event13"),
    { name: "Event13", kind: 2 }, { name: "Event17", kind: 3, next: "Event23" }, fade("Event23", "EventEventFadeIn", true, false, 2, color),
    { name: "Event77", kind: 4, params: { ActorName: "Item_Ocarina_Fairy" }, next: "Event78" }, wait("Event78", "Event26"), { name: "Event26", kind: 2 },
    { name: "Event68", kind: 0, actor: "PouchSystemActor", does: "EventTriggerAddOrRemovePouchContent", params: { Actor: "Item_Ocarina_Fairy", Num: 1 } },
  ];
  if (camera) gift.push({ name: "WillowGiftCamera", kind: 0, actor: "EventCamera", does: "EventMoveToTargetPosCamera",
    params: { Actor1ActorName: "Player_Event", IsWaitEnd: false, MoveTime: 0 }, next: "Event77" });
  return [parent, gift];
}

/** The voiced scenes' part of src/videos.ts, by its names (all of it is new since 0.0.4). */
type Rows = readonly { file: string; before: number; scene: string; next: number }[];
type Patch = { target: string; description: string; flow: readonly ({ id: string } & Record<string, unknown>)[] };
const voicedPart = videos as unknown as {
  VOICED?: Rows; videoPatches(bits: number, rows?: Rows): Patch[]; voicedAlone?(rows: Rows): Patch[];
  videoMissing?(events: ReadonlyMap<string, unknown>, ops: Patch["flow"], mod: string): string | null;
  videoMatches(f: Flow, g: typeof VIDEOS[number], mod: string): boolean;
};
const ESCAPE = "Event/EventFlow/Dm_SY_BancChange_EscapeDungeon.bfevfl.zs", MEETING = "Event/EventFlow/Goto_HyruleCastle.bfevfl.zs";
const DEKU_TALK = "Event/EventFlow/Meet_DekuTree.bfevfl.zs";
/** Two scenes in one file with a video, and one in a file of its own: made up, for the way they are skipped alone. */
const MADE_UP: Rows = [{ file: ESCAPE, before: 245, scene: "Kokiri_0090", next: 2 }, { file: ESCAPE, before: 3, scene: "Kokiri_0140", next: 83 },
  { file: "Event/EventFlow/Alone.bfevfl.zs", before: 5, scene: "Alone_0000", next: 6 }];
/** A flow of scenes one after another, `[step, scene]`, and what follows them. */
function sceneFlow(scenes: readonly (readonly [number, string])[], end: number): Ev[] {
  return [...scenes.map(([n, name], i): Ev => ({ name: "Event" + n, kind: 0, actor: "EventSystemActor", does: "EventTransition",
    params: { EventName: "Dm_" + name }, next: "Event" + (scenes[i + 1]?.[0] ?? end) })),
  { name: "Event" + end, kind: 0, actor: "EventSystemActor", does: "EventWait", params: { Frames: 1 }, next: null }];
}
const escapeFlow = () => sceneFlow([[8, "Kokiri_0080"], [315, "Kokiri_0095"], [245, "Kokiri_0090"], [2, "Kokiri_0130"], [3, "Kokiri_0140"]], 83)
  .concat(sceneFlow([[216, "Kokiri_0160"], [198, "Kokiri_0162"]], 199));
const asFlow = (events: Ev[]): Flow => readFlow(flowBytes(events).slice().buffer as ArrayBuffer);
/** What plays from a step on, with a seed in play or not: the scenes by name, and each played mark set on the way. */
function played(flow: Flow, from: string, raceOn = true): string[] {
  const out: string[] = [];
  for (let at: string | null | undefined = from, n = 0; at; n++) {
    const e: FlowEvent | undefined = flow.byName.get(at);
    if (!e || n > 40) throw new Error("the way is lost at " + at);
    if (e.does === "EventTransition") out.push(String(e.params?.EventName).slice(3));
    else if (e.does === "EventTriggerSetGameDataBool") out.push(`${e.params?.GameDataName}=${e.params?.Value} (${e.params?.Index})`);
    at = e.kind === 1 ? e.cases.get(raceOn ? 0 : 1) : e.next;
  }
  return out;
}
type Declared = { target?: string; description?: string; flow?: (Record<string, unknown> & { id?: string })[] };
/** What a seed made on `gameBuild`, kept as 0.0.4 keeps it (its plan says nothing of voiced scenes), declares at a start there. */
async function startOn(game: FakeGame, videos: number, gameBuild: string): Promise<Declared[]> {
  const pb = new PlanBuilder(1227, settingsStamp(cutSettings()), "voiced scenes test");
  pb.fp = fnv1a(`${gameBuild}|${JSON.stringify(DATA_VERSION)}`);   // (src/fp.ts)
  const parts = toParts({ ...pb.build(), forestSkip: true, ...(videos ? { videos } : {}) });
  if (!game.content) { game.setSetting("seed", 1227); await game.start(); }
  game.fresh();
  game.setVersion({ gameBuild });
  for (let i = 0; i < PARTS; i++) game.setSetting("plan" + i, parts[i]);
  await game.frames(1);
  if (game.content?.error) throw new Error(String(game.content.error));
  return (Object.values(game.content?.outputs ?? {}) as Declared[]).filter(p => p.target !== undefined);   // (the plan itself names its build)
}
/** `list` without what is of a voiced scene. */
const unvoiced = (list: Declared[]): Declared[] => list.filter(p => p.description !== "Willow Woods: shorten voiced scenes")
  .map(p => p.flow ? { ...p, flow: p.flow.filter(op => !op.id?.startsWith("Voiced")) } : p);
const flowOf = (list: Declared[], target: string) => list.filter(p => p.target === target).flatMap(p => p.flow ?? []);
const seen = (scene: string) => `HavePlayedEvent.Dm_${scene}=true (-1)`;

export default {
  "Bug 300: only the verified parent scene layout enables the shortcuts": (_game, assert) => {
    const route = (gift: string) => {
      const movie = (name: string, EventName: string, next: string) =>
        ({ name, actor: "EventSystemActor", does: "EventTransition", params: { EventName }, next });
      return chart([["KokiriForest_ArriveLostWood", "Event56"], ["Goto_HyruleCastle_Kaepora_00", "Event196"]], [
        { name: "Event56" }, { name: "Event196" },
        movie("Event43", "Dm_Kokiri_0150", "Event188"),
        { name: "Event188", kind: 1, cases: new Map([[1, "Event115"]]) },
        { name: "Event115", next: "Event44" },
        movie("Event44", gift, "Event218"), { name: "Event218" },
        movie("Event3", "Dm_HrlField_0000", "Event59"),
        movie("Event59", "Dm_HrlField_0005", "Event217"),
        { name: "Event217", params: { GameDataName: "HyruleField_ChangeENV" } },
        movie("Event12", "Dm_HrlField_0010", "Event96"),
        { name: "Event96", kind: 2 }, { name: "Event14", params: { StepName: "Step02" } },
      ]);
    };
    assert.ok(forestMatches(route("Dm_Kokiri_0155")));
    assert.equal(forestMatches(route("ChangedGift")), false);
  },
  "Bug 300: the shortcuts still display and grant the shuffled item once": (_game, assert) => {
    const [parent, gift] = forestPatches();
    assert.deepEqual(parent.flow.map(b => [b.before, b.then]), [
      ["Event43", "Event188"], ["Event3", "Event217"], ["Event12", "Event96"],
    ]);
    assert.deepEqual(gift.flow.map(b => [b.before, b.then]), [["Event9", "Event77"], ["Event78", "Event68"]]);
    assert.ok([...parent.flow, ...gift.flow].every(b => b.flag === ":RaceOn"));
    assert.equal(forestMatches(chart([], [])), false);
    const rows: Parameters<typeof chart>[1] = [
      { name: "Event9", kind: 4 },
      { name: "Event77", kind: 4, next: "Event78", params: { ActorName: "Item_Test" } },
      { name: "Event78", does: "EventWait" },
      { name: "Event68", actor: "PouchSystemActor", does: "EventTriggerAddOrRemovePouchContent",
        params: { Actor: "Item_Test", Num: 1 } },
    ];
    const check = () => handoverMatches(chart([["EntryPoint0", "Event9"]], rows), "test");
    assert.ok(check());
    rows[1] = { ...rows[1], next: "AnotherAction" };
    assert.equal(check(), false);
    rows[1] = { ...rows[1], next: "test.GiveGift" };
    assert.ok(handoverMatches(chart([["EntryPoint0", "test.ShowGift"]], [...rows,
      { name: "test.ShowGift", cases: new Map([[1, "Event9"]]) },
      { name: "test.GiveGift", cases: new Map([[1, "Event78"]]) },
    ]), "test"), "the next seed reads through the previous seed's checks");
  },
  "Bug 837: Saria's gift on the bridge is told over a picture, not on the black the skipped scene's start would have ended": (_game, assert) => {
    // The game's own steps, names only: Goto_HyruleCastle fades out before the two scenes, and the gift's scene fades in
    // at its start ("ready"), which the short way leaves out with the rest of the scene.
    const ops = forestPatches(true)[1].flow as readonly { op: string; id: string; before?: string; then?: string; next?: string;
      actor?: string; action?: string; params?: Record<string, unknown> }[];
    const seen: string[] = [];
    let black = true;
    for (let at: string | undefined = "Event9"; at !== undefined && at !== "Event77";) {
      const way = ops.find(o => o.op === "branch" && o.before === at), step = ops.find(o => o.op === "action" && o.id === at);
      assert.ok(!seen.includes(at) && !!(way ?? step), "the short way is lost at " + at);
      seen.push(at);
      if (step?.actor === "UISystemActor" && step.action === "EventEventFadeIn") black = false;
      // (nothing before the gift is waited for: a step that never ended would keep the gift from the player)
      if (step) assert.equal(step.params?.IsWaitEnd, false, at + " is waited for");
      at = way ? way.then : step!.next;
    }
    assert.equal(black, false, "the words of the gift stand on a black screen");
    // the gift itself as before: its words, the wait, then its step, and nothing else on that way
    assert.deepEqual(ops.filter(o => o.op === "branch" && o.before !== "Event9"),
      [{ op: "branch", id: "GiveGift", before: "Event78", flag: ":RaceOn", then: "Event68" }]);
    assert.ok(ops.every(o => o.op === "branch" || o.op === "action"), "the gift's own steps are not edited");
  },
  "Bug 837: the read-back of the bridge's gift knows a missing or changed fade-in, and the flow is as made without the flag": (_game, assert) => {
    const ops = forestPatches(true)[1].flow;
    type Events = Parameters<typeof patchFlow>[0];
    // (the fixture writes actions and questions alone: the calls and the join stand as waits)
    const wait = { kind: 0, actor: "EventSystemActor", does: "EventWait", params: { Frames: 1 } } as const;
    const game = (): Events => [
      { ...wait, name: "Before", next: "Event9" },
      { ...wait, name: "Event9", next: null },
      { name: "Event23", kind: 0, actor: "UISystemActor", does: "EventEventFadeIn", params: { IsWaitEnd: true, IsNoPlayAnime: false, Color: 0, Length: 2 }, next: null },
      { ...wait, name: "Event77", next: "Event78" },
      { name: "Event78", kind: 0, actor: "EventSystemActor", does: "EventWait", params: { Frames: 60 }, next: "Event26" },
      { name: "Event68", kind: 0, actor: "PouchSystemActor", does: "EventTriggerAddOrRemovePouchContent", params: { Num: 1 }, next: null },
      { ...wait, name: "Event26", next: null },
    ];
    const read = (events: Events) => readFlow(flowBytes(events).slice().buffer as ArrayBuffer);
    const served = () => patchFlow(game(), ops);
    const good = read(served());
    assert.equal(forestMissing(good, ops, MOD_ID), null);
    // with the flag clear (cases 1) the scene is the game's own, its words and its gift by the game's own way
    assert.equal(good.byName.get(MOD_ID + ".ShowGift")?.cases.get(1), "Event9");
    assert.equal(good.byName.get(MOD_ID + ".GiveGift")?.cases.get(1), "Event78");
    assert.equal(good.byName.get("Event68")?.next, null);
    // the short way as served: the fade, the words, the wait's question, the gift
    assert.equal(good.byName.get(MOD_ID + ".ShowGift")?.cases.get(0), MOD_ID + ".ShowPicture");
    assert.equal(good.byName.get(MOD_ID + ".ShowPicture")?.next, "Event77");
    assert.equal(good.byName.get(MOD_ID + ".GiveGift")?.cases.get(0), "Event68");
    assert.equal(forestMissing(read(game()), ops, MOD_ID), "ShowPicture");
    for (const [change, why] of [
      [{ next: null }, "the words no longer follow"], [{ does: "EventEventFadeOut" }, "another step"],
      [{ params: { IsWaitEnd: true, IsNoPlayAnime: false, Color: 0, Length: 2 } }, "waited for"],
    ] as const) assert.equal(forestMissing(read(served().map(e => e.name === MOD_ID + ".ShowPicture" ? { ...e, ...change } : e)), ops, MOD_ID), "ShowPicture", why);
    assert.equal(forestMissing(read(served().map(e => e.name === MOD_ID + ".ShowGift" ? { ...e, cases: [[0, "Event77"], [1, "Event9"]] } : e)), ops, MOD_ID), "ShowGift");
  },
  "Bug 837: a seed whose plan does not name the fade-in (made before it, or from a game file not as expected) is served as before it": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(70837, settingsStamp(cutSettings()), "bridge picture test");
      pb.fp = FP;
      const base = pb.build();
      game.setSetting("seed", 70837);
      await game.start();
      const served = async (plan: typeof base) => {
        const parts = toParts(plan);
        game.fresh();
        for (let i = 0; i < PARTS; i++) game.setSetting("plan" + i, parts[i]);
        await game.frames(1);
        assert.equal(game.content?.error ?? null, null);
        countedAsDeclared(game, assert);
        return (Object.values(game.content?.outputs ?? {}) as { target?: string; flow?: unknown[] }[])
          .filter(p => p.target === "Event/EventFlow/Dm_Kokiri_0155.bfevfl.zs").flatMap(p => p.flow ?? []);
      };
      const before = [
        { op: "branch", id: "ShowGift", before: "Event9", flag: ":RaceOn", then: "Event77" },
        { op: "branch", id: "GiveGift", before: "Event78", flag: ":RaceOn", then: "Event68" },
      ];
      assert.deepEqual(await served({ ...base, forestSkip: true }), before);
      assert.deepEqual(await served({ ...base, forestSkip: true, forestFade: true }), [
        { op: "action", id: "ShowPicture", actor: "UISystemActor", action: "EventEventFadeIn",
          params: { IsWaitEnd: false, IsNoPlayAnime: false, Color: 0, Length: 2 }, next: "Event77" },
        { op: "branch", id: "ShowGift", before: "Event9", flag: ":RaceOn", then: "ShowPicture" }, before[1],
      ]);
      assert.deepEqual(await served({ ...base, forestFade: true }), [], "no skip, no picture step");
    },
  },
  "Bug 837: the fade-in is asked for only where the game's own flows hold its fades, node by node": (_game, assert) => {
    type Rows = Parameters<typeof chart>[1];
    const out = { IsWaitEnd: true, IsNoPlayAnime: false, Color: 0, Length: 3 };
    const black = { IsWaitEnd: false, IsNoPlayAnime: true, Color: 0, Length: 1 };
    const fadeIn = { IsWaitEnd: true, IsNoPlayAnime: false, Color: 0, Length: 2 };
    const parent = (): Rows => [
      { name: "Event56", actor: "Player_Event", does: "EventTriggerPlayerEventStartWithDrawn", next: "Event67" },
      { name: "Event67", actor: "EventCamera", does: "EventChangeTemporarilyToPlayerCamera", next: "Event19" },
      { name: "Event19", kind: 2 }, { name: "Event21", actor: "UISystemActor", does: "EventEventFadeOut", params: out },
    ];
    const gift = (): Rows => [
      { name: "Event0", actor: "UISystemActor", does: "EventEventFadeOut", params: black, next: "Event13" }, { name: "Event13", kind: 2 },
      { name: "Event17", kind: 3, next: "Event23" }, { name: "Event23", actor: "UISystemActor", does: "EventEventFadeIn", params: fadeIn },
    ];
    const asked = (p: Rows, g: Rows, ready = "Event0") =>
      bridgeFades(chart([["KokiriForest_ArriveLostWood", "Event56"]], p), chart([["ready", ready]], g));
    assert.equal(asked(parent(), gift()), true);
    const changed = (rows: Rows, name: string, change: Partial<FlowEvent>): Rows => rows.map(e => e.name === name ? { ...e, ...change } : e);
    for (const change of [{ actor: "GameSystemActor" }, { does: "EventEventFadeOut" }, { kind: 1 }, { next: "Event0" }, { params: null },
      { params: { ...fadeIn, Color: 1 } }, { params: { ...fadeIn, Length: 1 } }, { params: { ...fadeIn, IsNoPlayAnime: true } },
      { params: { ...fadeIn, IsWaitEnd: false } }, { params: { ...fadeIn, Other: 0 } }])
      assert.equal(asked(parent(), changed(gift(), "Event23", change)), false, "Event23 " + JSON.stringify(change));
    for (const change of [{ does: "EventEventFadeIn" }, { params: { ...out, Color: 1 } }, { params: { ...out, IsWaitEnd: false } }, { actor: "Other" }])
      assert.equal(asked(changed(parent(), "Event21", change), gift()), false, "Event21 " + JSON.stringify(change));
    assert.equal(asked(changed(parent(), "Event19", { kind: 0 }), gift()), false, "the way to the fade-out");
    assert.equal(asked(changed(parent(), "Event67", { next: null }), gift()), false, "the way to the fade-out, cut");
    assert.equal(asked(parent(), changed(gift(), "Event17", { next: null })), false, "the way to the fade-in");
    assert.equal(asked(parent(), gift(), "Event13"), false, "the scene's start");
    for (const name of ["Event21", "Event19"]) assert.equal(asked(parent().filter(e => e.name !== name), gift()), false, name);
    for (const name of ["Event0", "Event17", "Event23"]) assert.equal(asked(parent(), gift().filter(e => e.name !== name)), false, name);
    assert.equal(bridgeFades(chart([], []), chart([], [])), false);
  },
  "Bug 837: making a seed stores the fade-in's mark: a first seed, one made while a seed before the mark or one with it is served; not where the game's fade-in is another": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const parent = (): Ev[] => bridgeFlows()[0], gift = (color = 0): Ev[] => bridgeFlows(false, color)[1];
      const [forest, handover] = forestPatches().map(p => p.target);
      /** The game's files; `over`: with the patches of the seed served, as Longshot writes them (without a mark, or with it). */
      const serve = (over?: { mark: boolean }, color = 0): void => {
        const ops = over ? forestPatches(over.mark).map(p => p.flow) : [[], []];
        const start = over ? MOD_ID + ".ShowGift" : "Event9";   // (patchFlow leaves the entry points to us)
        game.romfs.add(forest, flowBytes(patchFlow(parent(), ops[0]), [["KokiriForest_ArriveLostWood", "Event56"], ["Goto_HyruleCastle_Kaepora_00", "Event196"]]));
        game.romfs.add(handover, flowBytes(patchFlow(gift(color), ops[1]), [["EntryPoint0", start], ["ready", "Event0"]]));
        game.romfs.add("Event/EventFlow/MiniGame_DampeRace.bfevfl.zs", raceFlow()); addLessonFlows(game);
      };
      const made = async (seed: number) => {
        let n = 0;
        try { await game.waitFor(() => ++n % 20 === 0 && plan(game)?.seed === seed, 9000); }
        catch (e) { throw new Error(`no seed ${seed}: ${e}\n` + game.logs.slice(-14).map(l => l.text.slice(0, 200)).join("\n")); }
        const { forestSkip, forestFade } = plan(game)!;
        return { forestSkip, forestFade };
      };
      rowsOpen(game);
      setUp(game, 8371);
      serve();
      await game.start();
      game.enterMap(MAP_A);
      assert.deepEqual(await made(8371), { forestSkip: true, forestFade: true }, "the first seed");
      const next = async (seed: number, over: { mark: boolean }, color = 0) => {
        // (the seed served is the one stored: without the mark, as one made before it)
        const { forestFade: _, ...before } = plan(game)!;
        const parts = toParts(over.mark ? { ...before, forestFade: true } : before);
        game.fresh(); rowsOpen(game);
        for (let i = 0; i < PARTS; i++) game.setSetting("plan" + i, parts[i]);
        serve(over, color);
        game.romfs.add(FLAG_FILE, madeFlags());
        await game.frames(1);
        game.enterMap(MAP_A);
        await game.frames(5);
        game.setSetting("seed", seed);
        return made(seed);
      };
      assert.deepEqual(await next(8372, { mark: false }), { forestSkip: true, forestFade: true }, "over a seed made before the mark");
      assert.deepEqual(await next(8373, { mark: true }), { forestSkip: true, forestFade: true }, "over a seed with the mark");
      assert.deepEqual(await next(8374, { mark: true }, 1), { forestSkip: true, forestFade: undefined }, "a fade-in of another colour");
    },
  },
  "Bug 1240: Saria's gift on the bridge is told with the camera on Link, not from behind her or from inside his head": (_game, assert) => {
    const ops = forestPatches(true, true)[1].flow;
    const step = (id: string) => ops.find(o => o.op === "action" && o.id === id);
    assert.ok(ops.some(o => o.op === "branch" && o.before === "Event9" && o.then === "ShowPicture"));
    assert.deepEqual(step("ShowPicture"), { op: "action", id: "ShowPicture", actor: "UISystemActor", action: "EventEventFadeIn",
      params: { IsWaitEnd: false, IsNoPlayAnime: false, Color: 0, Length: 2 }, next: "WillowGiftCamera" }, "the fade-in leads to the camera");
    // nothing else differs but the way without the camera after it, and without the mark, or without the fade-in's, the
    // patches are the ones they were
    const same = (a: unknown, b: unknown) => assert.deepEqual(a, b);
    same(ops.slice(0, 3).map(o => o.op === "action" ? { ...o, next: "Event77" } : o), forestPatches(true)[1].flow);
    same(forestPatches(true, true)[0], forestPatches(true)[0]);
    same(forestPatches(true, false), forestPatches(true));
    same(forestPatches(false, true), forestPatches());
  },
  "Bug 1240: Saria's words and her gift come where the camera step is not served at a later start": (_game, assert) => {
    const ops = forestPatches(true, true)[1].flow, at = MOD_ID + ".";
    /** The flow as Longshot serves it (evfl.rs op, nightly 1859 and 1992 alike): an op that names an event the flow lacks is
     *  left out, the rest applied. The entry point starts at the first check put before its event. */
    const walk = (camera: boolean, raceOn: boolean): string[] => {
      const events = bridgeFlows(camera)[1], there = new Set(events.map(e => e.name)), applied: typeof ops = [];
      for (const op of ops) {
        if ((op.op === "action" ? [op.next] : [op.then, op.before]).every(n => there.has(n))) { applied.push(op); there.add(op.id); }
      }
      const served = new Map(patchFlow(events, applied).map(e => [e.name, e]));
      const first = applied.find(o => o.op === "branch" && o.before === "Event9");
      const seen: string[] = [];
      for (let name: string | null | undefined = first ? at + first.id : "Event9"; name;) {
        const e = served.get(name);
        if (!e) throw new Error(`the scene goes on to ${name}, which is not in it`);
        seen.push(name.replace(at, ""));
        if (seen.length > 20) throw new Error("the scene goes round: " + seen.join(" "));
        name = e.kind === 1 ? new Map(e.cases).get(raceOn ? 0 : 1) : e.next;
      }
      return seen;
    };
    assert.deepEqual(walk(true, true), ["ShowGift", "ShowPicture", "WillowGiftCamera", "Event77", "GiveGift", "Event68"]);
    assert.deepEqual(walk(false, true), ["PlainGift", "PlainPicture", "Event77", "GiveGift", "Event68"], "as without the camera's mark");
    // (no seed in play: the game's own scene, both ways)
    assert.deepEqual(walk(true, false), ["ShowGift", "PlainGift", "Event9", "Event69"]);
    assert.deepEqual(walk(false, false), ["PlainGift", "Event9", "Event69"]);
  },
  "Bug 1240: the log's own check of the gift takes either way, the camera's only with the camera there": (_game, assert) => {
    const ops = forestPatches(true, true)[1].flow;
    const served = (camera: boolean, left: readonly string[] = []): Flow => {
      const rows = patchFlow(bridgeFlows(camera)[1], ops).filter(e => !left.includes(e.name.replace(MOD_ID + ".", "")));
      return chart([], rows.map(e => ({ ...e, cases: new Map(e.cases) })) as Parameters<typeof chart>[1]);
    };
    assert.equal(forestMissing(served(true), ops, MOD_ID), null);
    assert.equal(forestMissing(served(false, ["ShowPicture", "ShowGift"]), ops, MOD_ID), null, "the way without it");
    assert.ok(forestMissing(served(false), ops, MOD_ID) !== null, "a fade-in that leads to no step");
    assert.ok(forestMissing(served(false, ["ShowPicture", "ShowGift", "PlainGift"]), ops, MOD_ID) !== null);
  },
  "Bug 1240: the camera step is asked for only where the served scene has it as made": (_game, assert) => {
    type Rows = Parameters<typeof chart>[1];
    const params = { Actor1ActorName: "Player_Event", IsWaitEnd: false, MoveTime: 0, TargetFovy: 22.6 };
    const cut = { name: "WillowGiftCamera", actor: "EventCamera", does: "EventMoveToTargetPosCamera", params, next: "Event77" };
    const asked = (...rows: Rows) => forest.bridgeView(chart([], rows));
    assert.equal(asked(cut), true);
    assert.equal(asked(), false, "the prepared file is not served");
    for (const change of [{ kind: 1 }, { actor: "GameSystemActor" }, { does: "EventWait" }, { next: null }, { next: "Event78" }, { params: null },
      { params: { ...params, IsWaitEnd: true } }, { params: { ...params, MoveTime: 30 } }, { params: { ...params, Actor1ActorName: "Npc_Kokiri_Saria_Child" } }])
      assert.equal(asked({ ...cut, ...change }), false, JSON.stringify(change));
  },
  "Bug 1240: making a seed stores the camera's mark only where the game serves the step, over a seed without it and with it": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const served = async (seed: number, camera: boolean, before?: { view: boolean }, color = 0) => {
        const [parent, gift] = bridgeFlows(camera, color), ops = before ? forestPatches(true, before.view).map(p => p.flow) : [[], []];
        const [forest, handover] = forestPatches().map(p => p.target);
        const serve = () => {
          game.romfs.add(forest, flowBytes(patchFlow(parent, ops[0]), [["KokiriForest_ArriveLostWood", "Event56"], ["Goto_HyruleCastle_Kaepora_00", "Event196"]]));
          game.romfs.add(handover, flowBytes(patchFlow(gift, ops[1]), [["EntryPoint0", before ? MOD_ID + ".ShowGift" : "Event9"], ["ready", "Event0"]]));
        };
        if (!before) return serve();
        const { forestView: _, ...rest } = plan(game)!;
        const parts = toParts(before.view ? { ...rest, forestView: true } : rest);
        game.fresh(); rowsOpen(game);
        for (let i = 0; i < PARTS; i++) game.setSetting("plan" + i, parts[i]);
        serve();
        game.romfs.add(FLAG_FILE, madeFlags());
        await game.frames(1);
        game.enterMap(MAP_A);
        await game.frames(5);
        game.setSetting("seed", seed);
      };
      const marks = async (seed: number) => {
        let n = 0;
        await game.waitFor(() => ++n % 20 === 0 && plan(game)?.seed === seed, 9000);
        const { forestSkip, forestFade, forestView } = plan(game)!;
        return { forestSkip, forestFade, forestView };
      };
      rowsOpen(game);
      setUp(game, 12401);
      await served(12401, true);
      game.romfs.add("Event/EventFlow/MiniGame_DampeRace.bfevfl.zs", raceFlow()); addLessonFlows(game);
      await game.start();
      game.enterMap(MAP_A);
      const all = { forestSkip: true, forestFade: true, forestView: true };
      assert.deepEqual(await marks(12401), all, "the first seed");
      await served(12402, true, { view: false });
      assert.deepEqual(await marks(12402), all, "over a seed without the mark");
      await served(12403, true, { view: true });
      assert.deepEqual(await marks(12403), all, "over a seed with it");
      await served(12404, false, { view: false });
      assert.deepEqual(await marks(12404), { ...all, forestView: undefined }, "the step is not served: the gift is told as before");
      await served(12405, true, { view: true }, 1);
      assert.deepEqual(await marks(12405), { forestSkip: true, forestFade: undefined, forestView: undefined }, "the step is served, the scene's fade-in is another: neither is asked for");
    },
  },
  "Bug 300: the owl cannot be marked played before the quest advances": (_game, assert) => {
    for (const s of [null, "Ready", "Step01", "Unknown"]) assert.equal(pastOwl(s), false);
    for (const s of ["Step02", "Step02_01", "Step03", "Step04", "Complete"]) assert.ok(pastOwl(s));
  },
  "Bug 300: bypass the forest goodbye and owl without bypassing the gift": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(70300, settingsStamp(cutSettings()), "bridge test");
      pb.fp = FP;
      pb.gift("fairy_ocarina", "Item_Boomerang");
      const base = pb.build();
      const plan = { ...base, forestSkip: true };
      game.setSetting("seed", 70300);
      await game.start();
      const parts = toParts(plan);
      game.fresh();
      for (let i = 0; i < PARTS; i++) game.setSetting("plan" + i, parts[i]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      const output = JSON.stringify(game.content?.outputs ?? {});
      assert.ok(output.includes("Goto_HyruleCastle.bfevfl.zs"), "missing forest scene patch");
      assert.ok(output.includes("Dm_Kokiri_0155.bfevfl.zs"), "missing short handover");
      assert.equal(declarations(plan), declarations(base) + 2);
    },
  },

  "Song practice: skip only matching exercises and preserve other layouts": (_game, assert) => {
    assert.deepEqual(practicePatches(), []);
    for (const n of [0, -1, 4096, 1.5]) assert.deepEqual(practicePatches(n), []);
    const shadow = PRACTICE[10];
    const call = (name: string, entry: string): FlowEvent => ({
      name, entry, subflow: "Dm_SY_Ocarina", kind: 4, next: null,
      actor: null, does: null, params: null, cases: new Map(), odd: [],
    });
    const events = [call("Event12", "LearningOcarinaPlayExample"), call("Event13", "LearningOcarinaFollowExample"),
      call("Event23", "LearningOcarinaPlayAutoForSeek")];
    const matches = (...events: FlowEvent[]) => practiceMatches({
      events, entries: new Map(), byName: new Map(events.map(e => [e.name, e] as const)),
    }, shadow, "test");
    assert.ok(matches(...events));
    for (const change of [{ subflow: "Other" }, { entry: "PlayOcarinaFree" }, { next: "Event13" }, { kind: 0 }])
      assert.equal(matches({ ...events[0], ...change }, events[1], events[2]), false);
    const only = practicePatches(1 << 10);
    assert.equal(only.length, 1);
    assert.ok(only[0].target.endsWith("/Dm_MelodyGet_Shadow.bfevfl.zs"));
    assert.deepEqual(only[0].flow[0], {
      op: "action", id: "PracticeEnd", actor: "EventSystemActor", action: "EventWait",
      params: { Frames: 1, IsWaitEnd: true },
    });
  },
  "Song practice: restart shortens the twelve lessons without replacing the gifts": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(70568, settingsStamp(cutSettings()), "lesson test");
      pb.fp = FP;
      const base = pb.build(), plan = { ...base, practice: 4095 };
      game.setSetting("seed", 70568);
      await game.start();
      const parts = toParts(plan);
      game.fresh();
      for (let i = 0; i < PARTS; i++) game.setSetting("plan" + i, parts[i]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      const patches = (Object.values(game.content?.outputs ?? {}) as { target?: string; flow?: {
        op: string; before?: string; id?: string; then?: string; next?: string; flag?: string;
      }[] }[]).filter(p => p.target?.includes("/Dm_MelodyGet_") && p.flow?.some(op => op.id === "PracticeEnd"));
      assert.equal(patches.length, 12);
      assert.equal(declarations(plan), declarations(base) + 12);
      const branches = patches.flatMap(p => p.flow!.filter(op => op.op === "branch"));
      assert.equal(branches.length, 43);
      assert.ok(branches.every(op => op.flag === ":RaceOn"));
      const impa = patches.find(p => p.target?.endsWith("/Dm_MelodyGet_Zelda.bfevfl.zs"))!;
      assert.deepEqual(impa.flow!.filter(op => op.op === "branch").map(op => [op.before, op.then]), [
        ["Event27", "PracticeEnd"], ["Event49", "PracticeEnd"], ["Event50", "PracticeEnd"], ["Event121", "Event122"],
      ]);
      assert.equal(impa.flow!.find(op => op.id === "PracticeEnd")?.next, undefined);
      assert.equal(patches.some(p => p.target?.endsWith("/Dm_MelodyGet_Sun_03.bfevfl.zs")), false);
    },
  },

  "Story videos: an old plan, a changed destination and an unknown video keep the original": (_game, assert) => {
    assert.deepEqual(videoPatches(), []);
    for (const bits of [0, -1, 32, 1.5]) assert.deepEqual(videoPatches(bits), []);
    const step = (name: string, EventName: string, next: string | null): FlowEvent => ({
      name, next, kind: 0, actor: "EventSystemActor", does: "EventTransition",
      params: { EventName }, cases: new Map(), odd: [],
    });
    const first = step("Event23", "Dm_HrlCastle_0045", "Event31");
    const second = step("Event31", "Dm_HrlCastle_0050", null);
    const check = (...events: FlowEvent[]) => videoMatches({
      events, entries: new Map(), byName: new Map(events.map(e => [e.name, e] as const)),
    }, VIDEOS[0]);
    assert.ok(check(first, second));
    assert.equal(check(first), false);
    assert.equal(check({ ...first, next: null }, second), false);
    assert.equal(check({ ...first, params: { EventName: "Dm_Kakariko_0025" } }, second), false);
    assert.equal(check(first, { ...second, does: "EventWait" }), false);
    assert.equal(check(first, { ...second, params: { EventName: "Other" } }), false);
    assert.deepEqual(videoPatches(1)[0].flow, [
      { op: "branch", id: "Video23", before: "Event23", flag: ":RaceOn", then: "Event31" },
    ]);
  },
  "Story videos: all eight tomb routes keep their own clock change": (_game, assert) => {
    const patches = videoPatches(16);
    assert.equal(patches.length, 1);
    assert.ok(patches[0].target.endsWith("/GimmickFlow_RoyalFamilyTomb.bfevfl.zs"));
    assert.deepEqual(patches[0].flow.map(op => [op.before, op.then]), [
      ["Event56", "Event64"], ["Event5", "Event65"], ["Event59", "Event70"], ["Event60", "Event71"],
      ["Event21", "Event68"], ["Event34", "Event69"], ["Event46", "Event66"], ["Event48", "Event67"],
    ]);
    const names = VIDEOS.flatMap(g => g.movies.map(m => m.video));
    assert.equal(new Set(names).size, 14);
    assert.ok(!names.includes("Dm_Kakariko_0025") && !names.includes("Dm_MelodyGet_Sun_03"));
    assert.equal(videoPatches(15).length, 4);
  },
  "Story videos: restart only declares the verified groups and preserves the bridge": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(70568, settingsStamp(cutSettings()), "video test");
      pb.fp = FP;
      const base = { ...pb.build(), forestSkip: true };
      const plan = { ...base, videos: 31 };
      game.setSetting("seed", 70568);
      await game.start();
      const parts = toParts(plan);
      game.fresh();
      for (let i = 0; i < PARTS; i++) game.setSetting("plan" + i, parts[i]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      const output = JSON.stringify(game.content?.outputs ?? {});
      const castle = (Object.values(game.content?.outputs ?? {}) as { target?: string; flow?: { id?: string }[] }[])
        .filter(p => p.target === "Event/EventFlow/Goto_HyruleCastle.bfevfl.zs")
        .flatMap(p => p.flow ?? []);
      for (const [id, before, then] of [["Video23", "Event23", "Event31"], ["SkipGoodbye", "Event43", "Event188"]])
        assert.deepEqual(castle.filter(op => op.id === id), [{ op: "branch", id, before, flag: ":RaceOn", then }]);
      for (const flow of ["GimmickFlow_RoyalFamilyTomb", "Goto_HyruleCastle", "Dm_Kokiri_0155",
                          "AllSage", "SageOfForest", "Dm_SY_BancChange_EscapeDungeon"])
        assert.ok(output.includes(flow + ".bfevfl.zs"), "missing flow " + flow);
      assert.equal(declarations(plan), declarations(base) + 5);
    },
  },

  "Voiced scenes: a skipped one leaves the mark that it was played, in its own place, and the scenes beside it play": (_game, assert) => {
    const ops = voicedPart.videoPatches(2, MADE_UP);
    assert.deepEqual(ops.map(p => p.target), [ESCAPE], "in the videos' own patch: two patches of a file have no order of their own");
    const flow = asFlow(patchFlow(escapeFlow(), ops[0].flow as never));
    assert.deepEqual(played(flow, "Event8"), ["Kokiri_0080", seen("Kokiri_0090"), "Kokiri_0130", seen("Kokiri_0140")]);
    assert.deepEqual(played(flow, "Event8", false), ["Kokiri_0080", "Kokiri_0095", "Kokiri_0090", "Kokiri_0130", "Kokiri_0140"], "no seed in play");
    const alone = voicedPart.voicedAlone?.(MADE_UP) ?? [];
    assert.deepEqual(alone.map(p => p.target), ["Event/EventFlow/Alone.bfevfl.zs"]);
    assert.deepEqual(alone[0].flow, [
      { op: "action", id: "Voiced5Seen", actor: "GameDataActor", action: "EventTriggerSetGameDataBool",
        params: { GameDataName: "HavePlayedEvent.Dm_Alone_0000", Index: -1, Value: true }, next: "Event6" },
      { op: "branch", id: "Voiced5", before: "Event5", flag: ":RaceOn", then: "Voiced5Seen" }]);
    // (a file whose videos the seed has not: its layout was not the one known when the seed was made)
    assert.deepEqual(voicedPart.videoPatches(1, MADE_UP), videoPatches(1));
    assert.deepEqual(voicedPart.videoPatches(0, MADE_UP), []);
    assert.deepEqual(voicedPart.videoPatches(31, []), videoPatches(31), "none to skip: as 0.0.4");
  },
  "Voiced scenes: a second seed made over a served one still finds its videos": (_game, assert) => {
    // (the branch before the scene after the video, as the first seed's patch leaves it: the video's step goes on to it)
    const group = VIDEOS.find(g => g.file === ESCAPE)!, matches = voicedPart.videoMatches;
    const served = patchFlow(escapeFlow(), [...videoPatches(2)[0].flow,
      { op: "action", id: "Voiced245Seen", actor: "GameDataActor", action: "EventTriggerSetGameDataBool", params: {}, next: "Event2" },
      { op: "branch", id: "Voiced245", before: "Event245", flag: ":RaceOn", then: "Voiced245Seen" }]);
    assert.equal(served.find(e => e.name === "Event315")?.next, MOD_ID + ".Voiced245");
    assert.ok(matches(asFlow(escapeFlow()), group, MOD_ID));
    assert.ok(matches(asFlow(served), group, MOD_ID), "the first seed's branch hides the video's known way on");
    const to = (next: string) => asFlow(served.map(e => e.name === "Event315" ? { ...e, next } : e));
    assert.equal(matches(to("Event2"), group, MOD_ID), false, "another way on");
    assert.equal(matches(asFlow(served), group, "another/mod"), false, "another mod's branch is not ours to look past");
  },
  "Voiced scenes: the start check holds a seed for its videos alone, and for a voiced scene only one that is not as made": {
    fake: true, run: async (_game, assert) => {
      const ops = voicedPart.videoPatches(2, MADE_UP)[0].flow, plain = videoPatches(2)[0].flow;
      const events = (these: readonly unknown[]) => patchFlow(escapeFlow(), these as never);
      const missing = (list: Ev[]) => voicedPart.videoMissing!(asFlow(list).byName, ops, MOD_ID);
      assert.equal(missing(events(ops)), null);
      assert.equal(missing(events(plain)), null, "no voiced skip served: the scene plays, the seed goes on");
      assert.equal(missing(events(ops.filter(o => !o.id.startsWith("Voiced3")))), null);
      assert.equal(missing(escapeFlow()), "Video216");
      const at = MOD_ID + ".";
      for (const [name, change] of [["Voiced245Seen", { next: null }], ["Voiced245Seen", { next: "Event3" }], ["Voiced3Seen", { does: "EventOther" }],
        ["Voiced3", { cases: [[0, "Event3"], [1, "Event3"]] }], ["Video315", { cases: [[0, "Event3"], [1, "Event315"]] }]] as [string, Partial<Ev>][])
        assert.equal(missing(events(ops).map(e => e.name === at + name ? { ...e, ...change } : e)), name.replace("Seen", ""), name);
      // (and in the check of a prepared file, among the story's questions)
      const guards = ["Goto_HyruleCastle_IsAfter_Step01_Exp", "AllSage_IsAfter_Step01_00_Exp", "SageOfForest_IsCompleted_Exp", "SageOfWater_IsCompleted_Exp",
        "SageOfSpirit_IsCompleted_Exp", "Get_StoneOfForest_IsCompleted_Exp", "SageOfForest_IsCompleted_Exp", "SageOfWater_IsCompleted_Exp"];
      const to = ["Event4", "Event5", "Event251", "Event252", "Event6", "Event1", "Event7", "Event9"];
      const check = (list: Ev[]) => verifyFixAsset(ESCAPE, [100, 1], [150, 2], new Set(), [], voicedPart.videoPatches(2, MADE_UP) as never,
        async () => new Map([...asFlow(list).byName, ...guards.map((flag, i) => ["WWDoor" + i, { cases: new Map([[1, to[i]]]), params: { GameDataName: flag } }])] as never) as never);
      assert.equal(await check(events(ops)), "cutscene redirects verified");
      assert.equal(await check(events(plain)), "cutscene redirects verified");
      assert.equal(await check(escapeFlow()), null);
    },
  },
  "Voiced scenes: the Deku Tree's talk is gone past, with its mark, in every seed; on another version of the game nothing changes": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const known = await startOn(game, 31, HEART_BUILD);
      countedAsDeclared(game, assert);
      const ops = flowOf(known, DEKU_TALK);
      // (as read in the game: the talk, black, the arrival in play. Its question asks the mark: 0 played, 1 not)
      const talk: Ev[] = [{ name: "Event17", kind: 0, actor: "SoundSystemActor", does: "EventTriggerStopInGameBgm", next: "Event1" },
        { name: "Event1", kind: 1, actor: "GameDataActor", does: "EventQueryHavePlayedEvent", params: { EventName: "Dm_Kokiri_0070" }, cases: [[0, "Event0"], [1, "Event3"]] },
        { name: "Event3", kind: 0, actor: "EventSystemActor", does: "EventTransition", params: { EventName: "Dm_Kokiri_0070" }, next: "Event13" },
        { name: "Event13", kind: 0, actor: "UISystemActor", does: "EventEventFadeOut", params: { Length: 1 }, next: "Event0" },
        { name: "Event0", kind: 0, actor: "EventSystemActor", does: "EventTransition", params: { EventName: "Dm_Kokiri_0075" }, next: null }];
      const first = asFlow(patchFlow(talk, ops as never));
      assert.deepEqual(played(first, first.byName.get("Event1")!.cases.get(1)!), [seen("Kokiri_0070"), "Kokiri_0075"]);
      assert.equal(first.byName.get("Event1")!.cases.get(0), "Event0", "played already: straight on, as in the game");
      const other = await startOn(game, 31, "e0f3ccfa00000000000000000000000000000000");
      assert.deepEqual(flowOf(other, DEKU_TALK), []);
      assert.ok(flowOf(other, MEETING).length > 2, "the seed itself is in force there");
      assert.deepEqual(unvoiced(known), other, "nothing else of the seed is declared otherwise, nor in another order");
    },
  },
  "Voiced scenes: after Gohma the two talks are gone past and the Emerald between them, its window and the way out stay": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const known = await startOn(game, 31, HEART_BUILD);
      countedAsDeclared(game, assert);
      assert.equal(known.filter(p => p.target === ESCAPE && p.flow?.some(op => /^(Video|Voiced)/.test(op.id ?? ""))).length, 1, "one patch: the video leads to the first talk");
      const ops = flowOf(known, ESCAPE), served = asFlow(patchFlow(escapeFlow(), ops as never));
      assert.deepEqual(played(served, "Event8"), ["Kokiri_0080", seen("Kokiri_0090"), "Kokiri_0130", seen("Kokiri_0140")]);
      assert.equal(served.byName.get("Event2")?.next, MOD_ID + ".Voiced3");
      assert.equal(served.byName.get(MOD_ID + ".Voiced3Seen")?.next, "Event83", "Link's place and the quests' steps follow, as after the talk");
      assert.deepEqual(played(served, MOD_ID + ".Video216"), ["Kokiri_0162"], "the adult's way out is as it was");
      assert.equal(voicedPart.videoMissing!(served.byName, ops as never, MOD_ID), null, "the start check takes it");
      assert.ok(voicedPart.videoMatches(served, VIDEOS.find(g => g.file === ESCAPE)!, MOD_ID), "a second seed made over this one keeps its videos");
      // (the making of the seed did not know this file: nothing of it is touched)
      const unknown = await startOn(game, 29, HEART_BUILD);
      assert.deepEqual(flowOf(unknown, ESCAPE), []);
      const other = await startOn(game, 31, "e0f3ccfa00000000000000000000000000000000");
      assert.deepEqual(flowOf(other, ESCAPE), videoPatches(2)[0].flow);
      assert.deepEqual(unvoiced(known), other, "nothing else of the seed is declared otherwise, nor in another order");
    },
  },
  "Voiced scenes: Zelda's two talks are gone past; the scenes with her words in play, her letter and the way out stay": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const known = await startOn(game, 31, HEART_BUILD);
      countedAsDeclared(game, assert);
      const ops = flowOf(known, MEETING).filter(op => /^(Video|Voiced)/.test(op.id ?? ""));
      const step = (name: string, actor: string, does: string, params: Ev["params"], next: string | null): Ev => ({ name, kind: 0, actor, does, params, next });
      const scene = (name: string, of: string, next: string) => step(name, "EventSystemActor", "EventTransition", { EventName: "Dm_HrlCastle_" + of }, next);
      const meeting: Ev[] = [scene("Event216", "0030", "Event53"), step("Event53", "Npc_Hylia_Zelda_Child", "EventTriggerSetHaveTalked", { value: true }, "Event54"),
        scene("Event54", "0035", "Event23"), scene("Event23", "0045", "Event31"), scene("Event31", "0050", "Event137"),
        step("Event137", "EventWorldManagerController", "Event_ResetEnvPaletteForFlowchart", { IsWaitEnd: true }, "Event34"),
        scene("Event34", "0060", "Event118"), step("Event118", "UISystemActor", "EventEventFadeOut", { Length: 0 }, null)];
      // (something leads to the first one, as in the game: a branch stands before a step for what goes to it)
      const flow = asFlow(patchFlow([step("Event29", "EventSystemActor", "EventWait", { Frames: 1 }, "Event216"), ...meeting], ops as never));
      assert.deepEqual(played(flow, "Event29"), [seen("HrlCastle_0030"), "HrlCastle_0035", "HrlCastle_0050", seen("HrlCastle_0060")]);
      assert.equal(flow.byName.get(MOD_ID + ".Voiced216Seen")?.next, "Event53", "she is marked as talked to");
      assert.equal(flow.byName.get(MOD_ID + ".Voiced34Seen")?.next, "Event118", "the way out goes on from its own black");
      assert.deepEqual(played(asFlow(patchFlow([step("Event29", "EventSystemActor", "EventWait", { Frames: 1 }, "Event216"), ...meeting], ops as never)), "Event29", false),
        ["0030", "0035", "0045", "0050", "0060"].map(n => "HrlCastle_" + n), "no seed in play");
      assert.equal(voicedPart.videoMissing!(flow.byName, ops as never, MOD_ID), null, "the start check takes it");
      assert.ok(voicedPart.videoMatches(flow, VIDEOS.find(g => g.file === MEETING)!, MOD_ID), "a second seed made over this one keeps its video");
      const other = await startOn(game, 31, "e0f3ccfa00000000000000000000000000000000");
      assert.deepEqual(unvoiced(known), other, "the forest's own redirects in this file are as they were, and all else");
      assert.equal(flowOf(other, MEETING).some(op => op.id?.startsWith("Voiced")), false);
    },
  },
} satisfies Tests;
