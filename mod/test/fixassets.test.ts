import { potGameName } from "../src/pots.ts";
import type { Tests } from "longshot/testing";
import { LOOK_FROM, PICKUP_BASE } from "../src/drops.ts";
import { additions, baseStamp, baseRows, verifyCopies } from "../src/pouchcopies.ts";
import * as raceSource from "../src/race.ts";
import { modWord } from "../src/race.ts";
import { MOD_ID } from "../src/fixed.ts";
import { scenePatches, typedFlowMissing, verifyFixAsset } from "../src/fixassets.ts";
import { forestPatches } from "../src/forest.ts";
import * as forest from "../src/forest.ts";
import { videoPatches } from "../src/videos.ts";
import { PRACTICE } from "../src/practice.ts";
import { songFlows } from "../src/songs.ts";
import { ARRIVE_FLOW, winOps, WON } from "../src/triforce.ts";
import { readFlow } from "../src/evflread.ts";
import { flowBytes, patchFlow, SAGES_FLOW, STEP_REQUESTS, withSteps } from "./servedgame.ts";

/** The bridge's gift (bug 1240) as served for a seed with the camera's mark, by its new events' names. */
const BRIDGE = "Event/EventFlow/Dm_Kokiri_0155.bfevfl.zs", AT = "wollie/willow-woods.";
const CAMERA = { cases: new Map<number, string>(), kind: 0, actor: "EventCamera", does: "EventMoveToTargetPosCamera",
  params: { Actor1ActorName: "Player_Event", IsWaitEnd: false, MoveTime: 0 }, next: "Event77" as string | null };
/** `next`: where the fade-in leads; `camera`: the step (null: not served); `view`: whether the way with it is served. */
function bridgeGraph({ next = "WillowGiftCamera", camera = CAMERA as Partial<typeof CAMERA> | null, view = true }): Map<string, unknown> {
  const fade = (to: string) => ({ cases: new Map(), kind: 0, actor: "UISystemActor", does: "EventEventFadeIn",
    params: { IsWaitEnd: false, IsNoPlayAnime: false, Color: 0, Length: 2 }, next: to });
  const plain = next === "Event77";
  return new Map<string, unknown>([
    ...(view ? [[AT + "ShowGift", { cases: new Map([[0, AT + "ShowPicture"], [1, plain ? "Event9" : AT + "PlainGift"]]) }],
      [AT + "ShowPicture", fade(next)]] as [string, unknown][] : []),
    [AT + "GiveGift", { cases: new Map([[0, "Event68"], [1, "Event78"]]) }],
    ...(plain ? [] : [[AT + "PlainPicture", fade("Event77")], [AT + "PlainGift", { cases: new Map([[0, AT + "PlainPicture"], [1, "Event9"]]) }]] as [string, unknown][]),
    ...(camera ? [["WillowGiftCamera", camera]] as [string, unknown][] : []),
  ]);
}
const bridgeCheck = (view: boolean, graph: Map<string, unknown>) => verifyFixAsset(BRIDGE, [100, 1], [150, 2], new Set(), [],
  scenePatches({ forestSkip: true, forestFade: true, ...(view ? { forestView: true } : {}) }, true), async () => graph as never);

export default {
  "A lesson's query is verified even in a file without a prize edit, with the logic or without": {
    fake: true, run: async (_game, assert) => {
      const flow = "Event/EventFlow/fixture.bfevfl.zs";
      const songs = { mark_song_saria: "marker" };
      const lessonMarks = { ids: [], routes: [{ f: "marker", flow, q: [["Ask", "Yes", "No"] as const] }] };
      assert.equal(songFlows({ songs, lessonMarks }).has(flow), true, "with the logic too (placement 81)");
      assert.equal(songFlows({ songs: {}, lessonMarks }).has(flow), false);
      const empty = { ids: [], routes: [{ f: "marker", flow, q: [] }] };
      assert.equal(songFlows({ songs, lessonMarks: empty }).has(flow), false);
      assert.equal(songFlows({ songs, lessonMarks }).has("other"), false);
    },
  },
  "Dampe's race: a seed that writes its flow has the flow read back, not held to the prepared file's length and hash": {
    fake: true, run: async (_game, assert) => {
      const flow = "Event/EventFlow/MiniGame_DampeRace.bfevfl.zs";
      const { raceFlows } = raceSource as { raceFlows?: (plan: object) => Set<string> };
      const q = [["Ask", "Yes", "No"]];
      // (the flow is a prepared file since its quest steps only go forward; a seed's own events make it bigger)
      const taken = (rc?: object) => verifyFixAsset(flow, [100, 1], [160, 2], raceFlows?.({ rc }) ?? new Set(), [], [], async () => readFlow(flowBytes(withSteps(flow, [])).buffer as ArrayBuffer).byName);
      assert.equal(await taken({ f: "IsGet.Item_Bomb", flow, q }), "patched events (read back below)");
      assert.equal(await taken({ f: "IsGet.Item_Hookshot", flow, q: [] }), null, "the race left alone: any other file is refused");
      assert.equal(await taken(), null);
    },
  },
  "A flow a seed writes still asks before it sets a quest's step": {
    fake: true, run: async (_game, assert) => {
      const wonName = modWord(MOD_ID) + "." + WON;
      const win = winOps(wonName).map(op => op.op === "branch" ? { ...op, flag: `:${WON}` } : op) as Parameters<typeof patchFlow>[1];
      const lead = [{ name: "Start", kind: 0 as const, actor: "TestActor", does: "TestAction", next: "Event4" },
        { name: "Event4", kind: 0 as const, actor: "UISystemActor", does: "EventWaitCloseLoadingFade" }];
      for (const [path, requests] of Object.entries(STEP_REQUESTS)) {
        const hunt = path === ARRIVE_FLOW, good = hunt ? "hunt arrival verified" : "patched events (read back below)";
        const events = () => hunt ? patchFlow(withSteps(path, lead), win) : withSteps(path, []);
        const check = (list: ReturnType<typeof events>) => verifyFixAsset(path, [100, 1], [160, 2], new Set(hunt ? [] : [path]), [], [],
          async () => readFlow(flowBytes(list).buffer as ArrayBuffer).byName, undefined, false, hunt);
        assert.equal(await check(events()), good, path);
        assert.equal(await verifyFixAsset(path, [100, 1], [100, 1], new Set([path]), [], [], async () => { throw new Error("read"); }), "", "as made: not read");
        requests.forEach(([request, , , then], i) => {
          assert.ok(events().some(e => e.name === `WWStep${900 + i}` && e.cases!.some(c => c[0] === 1 && c[1] === request) && (then === null || e.cases![0][1] === then)));
        });
        for (const [i, [request, quest]] of requests.entries()) {
          const id = `WWStep${900 + i}`;
          const spoiled = (change: (e: ReturnType<typeof events>[number]) => void, at = id) => { const list = events(); change(list.find(e => e.name === at)!); return check(list); };
          const why = `${path} ${request}: `;
          assert.equal(await check(events().filter(e => e.name !== id).map(e => e.next === id ? { ...e, next: request } : e)), null, why + "its question gone (the game's own flow)");
          assert.equal(await spoiled(e => { e.next = request; }, `Lead_Step${i}`), null, why + "a way round its question");
          assert.equal(await spoiled(e => { e.params = { GameDataName: `${quest}_IsAfter_Other_Exp` }; }), null, why + "another step asked");
          assert.equal(await spoiled(e => { e.cases = e.cases!.map(([k, to]) => [1 - k, to]); }), null, why + "its answers turned round");
          assert.equal(await spoiled(e => { e.does = "EventQueryIsGameDataBool"; }), null, why + "another question");
        }
      }
    },
  },
  "The last Sages' flow another mod rewired lets the seed go on, and the log says so (bug 975)": {
    fake: true, run: async (_game, assert) => {
      // (Skip cutscenes writes two videos' branches into it; without them the file is held to its length and hash)
      const videos = videoPatches(8);
      assert.deepEqual(videos.map(p => p.target), [SAGES_FLOW]);
      const branch = videos[0].flow.map(op => ({ op: "branch" as const, id: op.id, before: op.before, flag: ":RaceOn", then: op.then }));
      const lead = [...new Set(branch.flatMap(op => [op.before, op.then]))].map(name => ({ name, kind: 0 as const, actor: "TestActor", does: "TestAction" }));
      const starts = branch.map(op => ({ name: `Lead_${op.before}`, kind: 0 as const, actor: "TestActor", does: "TestAction", next: op.before }));
      const events = () => patchFlow(withSteps(SAGES_FLOW, [...lead, ...starts]), branch);
      type List = ReturnType<typeof events>;
      const read = (list: List) => async () => readFlow(flowBytes(list).buffer as ArrayBuffer).byName;
      const check = (list: List) => verifyFixAsset(SAGES_FLOW, [100, 1], [160, 2], new Set(), [], videos, read(list));
      const flowed = (list: List) => verifyFixAsset(SAGES_FLOW, [100, 1], [160, 2], new Set([SAGES_FLOW]), [], [], read(list));
      const as = "cutscene redirects verified", written = "patched events (read back below)";
      assert.equal(await check(events()), as);
      assert.equal(await flowed(events()), written);
      assert.equal(await verifyFixAsset(SAGES_FLOW, [100, 1], [100, 1], new Set(), [], [], async () => { throw new Error("read"); }), "", "as made: not read");
      const spoiled = (change: (at: (name: string) => List[number]) => void): List => {
        const list = events();
        change(name => list.find(e => e.name === name)!);
        return list;
      };
      const plain = { WWStep900: "Event34", WWStep902: "Event18", WWStep904: "Event19" } as Record<string, string>;
      const own = events().filter(e => !/^WWStep/.test(e.name)).map(e => e.next && plain[e.next] ? { ...e, next: plain[e.next] } : e);
      const turned = (e: List[number]) => { e.cases = e.cases!.map(([k, to]) => [1 - k, to]); };
      // (the fault left is the plain game's own, and rare: no reason to hold the start)
      for (const [why, list] of [
        ["the game's own flow, no question", own],
        ...([["WWStep900", "WWStep901", "Event34", "Event37"], ["WWStep902", "WWStep903", "Event18", "Event1"]].flatMap(([first, second, request, before]) => [
          ["a way round both questions", spoiled(at => { at(before).next = request; })],
          ["a way round the first question", spoiled(at => { at(before).next = second; })],
          ["nothing leads to the questions", spoiled(at => { at(before).next = null; })],
          ["the first question's answers turned round", spoiled(at => turned(at(first)))],
          ["the second question's answers turned round", spoiled(at => turned(at(second)))],
          ["one scene asked twice", spoiled(at => { at(second).params = { ...at(first).params }; })],
          ["another flag asked", spoiled(at => { at(first).params = { GameDataName: "HavePlayedEvent.Dm_Awake_Fire", Index: -1 }; })],
          ["another kind of question", spoiled(at => { at(first).does = "EventQueryIsGameDataBoolExp"; })],
          ["one scene seen is enough", spoiled(at => { at(first).cases = [[0, at(request).next!], [1, request]]; })],
          ["both seen leads elsewhere", spoiled(at => { at(second).cases = [[0, before], [1, request]]; })],
        ].map(([why, list]) => [`${request}: ${why as string}`, list]))),
        ["the Forest quest's step asked for with no question", spoiled(at => { at("Event18").next = "Event19"; })],
        ["the Forest quest's question about another step", spoiled(at => { at("WWStep904").params = { GameDataName: "SageOfForest_IsAfter_Step02_Exp" }; })],
      ] as [string, List][]) {
        for (const [said, start] of [[await check(list), as], [await flowed(list), written]] as const)
          assert.ok(said?.startsWith(start + ", ") && said.includes("bug 975"), `${why}: ${said}`);
      }
      // (what a wrong file could do worse stays refused: the videos' own branches)
      assert.equal(await check(spoiled(at => { at(`${MOD_ID}.Video13`).cases = [[0, "Event13"], [1, "Event13"]]; })), null);
    },
  },
  "Pot pouch checks one row per pickup kind across both naming modes": {
    fake: true, run: async (_game, assert) => {
      for (const late of [true, false]) {
        const extra = additions({ F: [], I: ["Item_Bomb", "Item_Dungeon_SmallKey"], cp: [],
          pt: { k: [[0,{},[]],[1,{},[]]], p: [["a",0],["b",0],["c",1],["d","Item_Rupee"]] } } as never, late);
        // (one a kind of pick-up, and after them the menu's Piece of Heart: heartmenu.test.ts, bug 1041)
        assert.equal(extra.length, 3);
        assert.equal(extra[2].donor, "Pouch_Heart_Piece");
        assert.equal(extra[0].key, potGameName(0, late));
        assert.equal(extra[1].key, potGameName(1, late));
        assert.equal(extra[0].donor, LOOK_FROM);
        assert.equal(extra[1].donor, PICKUP_BASE);
      }
    },
  },
  "Magic pouch keeps shelf prices and both pickup donors": {
    fake: true, run: async (_game, assert) => {
      const extra = additions({
        F: ["fixture"], I: ["Item_Bomb", "Item_Dungeon_SmallKey"], cp: [],
        dp: { s: [[0,0,0,0]], k: [[1,{},[]]], l: [[0,0]], c: [], w: [] },
        sh: { S: [{ id: "kokiri_1", item: "Item_DinFire", price: 70 }] },
      } as never, true);
      // (the fourth: the menu's Piece of Heart, after every other row, heartmenu.test.ts, bug 1041)
      assert.equal(extra.length, 4);
      assert.equal(extra[3].donor, "Pouch_Heart_Piece");
      // (a key naming no dungeon keeps the token's copy; bugs 307, 602: every other prize the piece's scene)
      assert.equal(extra[0].donor, PICKUP_BASE);
      assert.equal(extra[1].donor, LOOK_FROM);
      assert.equal(extra[2].donor, "Item_DinFire");
      assert.equal(extra[2].price, 70);
      const bombs = additions({ F: ["fixture"], I: ["Item_Bomb"], cp: [],
        dp: { s: [[0,0,0,0]], k: [[0,{},[]]], l: [], c: [], w: [] } } as never, true);
      assert.equal(bombs[0].donor, LOOK_FROM);
    },
  },
  "Magic pouch yields between batches without losing late changes": {
    fake: true, run: async (_game, assert) => {
      const rows = Array.from({ length: 260 }, (_, i) => ({ key: String(i), value: (): string => "same" }));
      let pauses = 0;
      const stamp = await baseStamp(rows, false, async () => { pauses++; });
      assert.ok(pauses >= 2, "pouch hashing monopolized a frame");
      assert.equal(stamp, await baseStamp(rows));
      rows[259].value = () => "different";
      assert.ok(stamp !== await baseStamp(rows));
    },
  },
  "Magic pouch restores only the expected capacities before checking the original stamp": {
    fake: true, run: async (_game, assert) => {
      const row = (key: string, mp: number, other = 3) => ({key, value: () => JSON.stringify([
        ["ExpansionAvility", [0xa0, "MPMaxUP"]], ["MPMax", [0xd1, mp]], ["Other", [0xd1, other]],
      ])});
      const rows = (mp: number) => [...Array.from({length:23}, (_,i) => row("single"+i,mp)),
        row("Item_FairyBless_MPDouble",48), row("Pouch_FairyBless_MPDouble",48)];
      const stamp = await baseStamp(rows(24));
      // Preparing again can follow a changed installation or an unapplied seed.
      assert.equal(await baseStamp(rows(24), "prepare"), stamp);
      assert.equal(await baseStamp(rows(0), "prepare"), stamp);
      for (const broken of [[row("single0",24), ...rows(0).slice(1)], [...rows(0),row("extra",0)]]) {
        let rejected = false;
        try { await baseStamp(broken, "prepare"); } catch { rejected = true; }
        assert.ok(rejected, "partial or unexpected Magic table accepted");
      }
      assert.equal(await verifyCopies(rows(0), [], 25, undefined, [], true),null);
      const verify = (table: ReturnType<typeof rows>) => verifyCopies(table, [], 25, stamp, [], true);
      assert.equal(await verify(rows(0)), "0 verified item copies");
      const changed = rows(0);
      changed[0] = row("single0",0,4);
      assert.equal(await verify(changed),null);
      const wrong = rows(0);
      wrong[23] = row("Item_FairyBless_MPDouble",0);
      for (const bad of [wrong, rows(24)]) {
        let refused = false;
        try { refused = await verify(bad) === null; } catch { refused = true; }
        assert.ok(refused);
      }
      const key = "Item_" + modWord(MOD_ID) + "_shelf";
      const extra = [{key,donor:"single0",price:70}];
      const withPrice = (price: number) => [...rows(0),{key,value:()=>JSON.stringify([
        ["BuyingPrice",[0xd1,price]], ...JSON.parse(rows(0)[0].value()), ["SellingPrice",[0xd1,1]],
      ])}];
      assert.equal(await verifyCopies(withPrice(70),[],25,stamp,extra,true),"1 verified item copies");
      assert.equal(await verifyCopies(withPrice(69),[],25,stamp,extra,true),null);
    },
  },
  "Magic pouch accepts verified same-size edits only on Magic seeds": {
    fake: true, run: async (_game, assert) => {
      const path = "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs";
      const test = (magic: boolean, ok: boolean) => verifyFixAsset(path, [80,1], [80,2], new Set(), [], [], async () => new Map(),
        () => ok ? "verified meter rows" : null, magic);
      assert.equal(await test(true,true), "verified meter rows");
      assert.equal(await test(true,false), null);
      assert.equal(await test(false,true), null);
    },
  },
  "Default 78501 verifies the exact copied pouch rows": {
    fake: true, run: async (_game, assert) => {
      const path = "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs";
      const copies = ["Fairy", "Time"].map(x => ({
        item: "Item_Ocarina_" + x, id: "HeldOcarina" + x, from: "Item_Melody_SunSong", model: "", components: {},
      }));
      // (each copy's row is its donor's but for its item button, which is the seed's own alone, bug 1056, and for what makes
      //  it an ocarina, bug 1267. The fields in the table's order, by name)
      const SEED = "ScrubBusinessSeed";
      const row = (key: string, value = key === "Item_ScrubBusinessSeed" ? SEED : "", more = 1, but: Record<string, [number, unknown] | null> = {}) => {
        const type: Record<string, [number, unknown]> = key.endsWith("HeldOcarinaFairy") ? { OcarinaTypeValue: [0xd1, 1] } : key.endsWith("HeldOcarinaTime") ? { OcarinaTypeValue: [0xd1, 2] } : {};
        const own = !!type.OcarinaTypeValue;
        const path = [0xa0, `Work/Actor/Item_Ocarina_${key.endsWith("Fairy") ? "Fairy" : "Time"}.engine__actor__ActorParam.gyml`];
        const fields = { ...(own ? { AdultEquipment: path } : {}), AssignableItem: [0xa0, value], BundleActorNum: [0xd1, more], ...(own ? { ChildEquipment: path } : {}), ...type, PouchCategory: [0xa0, own ? "KeyItem" : "Material"],
          PouchGetType: [0xa0, "Small"], PouchSpecialDeal: [0xa0, own ? "Ocarina" : "None"], PouchStockable: [0xd0, !own], PouchTabCategory: [0xa0, own ? "KeyItem" : "Item"], ...but };
        return { key, value: () => JSON.stringify(Object.entries(fields).filter(([, v]) => v)) };
      };
      const rows = [row("Item_ScrubBusinessSeed"), ...copies.map(cp => row("Item_" + modWord(MOD_ID) + "_" + cp.id))];
      const check = (served = rows, size = 49608, target = path) =>
        verifyFixAsset(target, [49372, 1], [size, 2], new Set(), [], [], async () => new Map(),
          async () => verifyCopies(served, copies, 1, await baseStamp(rows)));
      assert.equal(baseRows(rows), 1);
      assert.equal(await check(), "2 verified item copies");
      assert.equal(await check(rows.map(r => row(r.key, undefined, 2))), null, "donor and both copies changed");
      assert.equal(await check(rows.map(r => row(r.key, SEED))), null, "the seed's button on both copies, as 0.0.3 had them (bug 1056)");
      assert.equal(await check([rows[0], rows[1], row(rows[2].key, SEED)]), null, "on one of them");
      assert.equal(await check([rows[0], rows[1], row(rows[2].key, undefined, 2)]), null, "another field of a copy");
      const FAIRY = "Work/Actor/Item_Ocarina_Fairy.engine__actor__ActorParam.gyml";   // (the wrong one for rows[2], Time's)
      // (each of an ocarina's own fields: the donor's value, another's, or none is no ocarina, as 0.0.3 and on had them, bug 1267)
      for (const [field, ...wrong] of [["OcarinaTypeValue", null, [0xd1, 1], [0xa0, "2"]], ["PouchCategory", null, [0xa0, "Material"]], ["PouchSpecialDeal", null, [0xa0, "None"]],
        ["AdultEquipment", null, [0xa0, ""], [0xa0, FAIRY]], ["ChildEquipment", null, [0xa0, ""], [0xa0, FAIRY]],
        ["PouchStockable", null, [0xd0, true]], ["PouchTabCategory", null, [0xa0, "Item"]], ["PouchGetType", null, [0xa0, "Large"]]] as [string, ...([number, unknown] | null)[]][])
        for (const v of wrong) assert.equal(await check([rows[0], rows[1], row(rows[2].key, undefined, undefined, { [field]: v })]), null, `${field} ${JSON.stringify(v)}`);
      // (each ocarina with the other's type, both ways)
      for (const [at, type] of [[1, 2], [2, 1]]) assert.equal(await check(rows.map((r, i) => i === at ? row(r.key, undefined, undefined, { OcarinaTypeValue: [0xd1, type] }) : r)), null, `type ${type} on ${rows[at].key}`);
      // (what a kept seed holds of the table is the game's own rows' alone: the same for 0.0.3's copies and these)
      assert.equal(await baseStamp(rows.map(r => row(r.key, SEED))), await baseStamp(rows));
      assert.equal(await check([row("wrong"), ...rows.slice(1)]), null);
      assert.equal(await check([...rows, row(rows[1].key + "Leftover")]), null);
      assert.equal(await check(rows.slice(1)), null);
      assert.equal(await check([...rows, row("extra")]), null);
      assert.equal(await check([rows[0], rows[1], rows[1]]), null);
      assert.equal(await check([rows[0], rows[1], row(rows[2].key, "wrong")]), null);
      assert.equal(await check(rows, 49372), null);
      assert.equal(await check(rows, 49608, "RSDB/ActorInfo.Product.111.rstbl.byml.zs"), null);
    },
  },
  "the start's check knows the Master Sword's row by the sword it holds for each age (bug 1268)": {
    fake: true, run: async (_game, assert) => {
      const path = (weapon: string) => `Work/Actor/${weapon}.engine__actor__ActorParam.gyml`;
      const MASTER = path("Weapon_Sword_Master"), OLD = path("Weapon_Sword_Biggoron");
      const row = (key: string, adult: string, child: string, more = 1) => ({ key, value: () => JSON.stringify([
        ["AdultEquipment", [0xa0, adult]], ["BundleActorNum", [0xd1, more]], ["ChildEquipment", [0xa0, child]], ["PouchCategory", [0xa0, "Weapon"]]]) });
      const donor = row("Item_Sword_Biggoron", OLD, OLD), key = "Item_" + modWord(MOD_ID) + "_MasterSwordGet";
      const copies = [{ item: "Weapon_Sword_Master", id: "MasterSwordGet", from: "Item_Sword_Biggoron", model: "", components: {} }];
      const check = async (copy: typeof donor) => verifyCopies([donor, copy], copies, 1, await baseStamp([donor]));
      assert.equal(await check(row(key, MASTER, MASTER)), "1 verified item copies");
      for (const [adult, child] of [[OLD, OLD], [MASTER, OLD], [OLD, MASTER]]) assert.equal(await check(row(key, adult, child)), null, `${adult} ${child}`);
      assert.equal(await check(row(key, MASTER, MASTER, 2)), null, "another field than the donor's");
    },
  },
  "quiet lessons still require all the live practice redirects": {
    fake: true, run: async (_game, assert) => {
      const patches = scenePatches({practice: 4095}, true);
      assert.equal(patches.length, 12);
      for (const lesson of PRACTICE) {
        const patch = patches.find(p => p.target === lesson.file)!;
        assert.equal(patch.flow.length, lesson.steps.length);
        const graph = new Map(patch.flow.flatMap(op => op.op !== "branch" ? [] :
          [[MOD_ID + "." + op.id, { cases: new Map([[0, op.then], [1, op.before]]) }] as const]));
        const check = () => verifyFixAsset(lesson.file, [100, 1], [150, 2], new Set([lesson.file]), [], patches, async () => graph);
        assert.equal(await check(), "cutscene redirects verified");
        graph.delete(MOD_ID + "." + patch.flow[0].id);
        assert.equal(await check(), null);
      }
    },
  },
  "Bug 837: the bridge's fade-in is checked itself, not its name in the redirect alone": {
    fake: true, run: async (_game, assert) => {
      const path = "Event/EventFlow/Dm_Kokiri_0155.bfevfl.zs", step = "wollie/willow-woods.ShowPicture";
      const scenes = scenePatches({ forestSkip: true, forestFade: true }, true);
      assert.deepEqual(scenes.filter(p => p.target === path).map(p => p.flow), [[
        { op: "action", id: "ShowPicture", actor: "UISystemActor", action: "EventEventFadeIn",
          params: { IsWaitEnd: false, IsNoPlayAnime: false, Color: 0, Length: 2 }, next: "Event77" },
        { op: "branch", id: "ShowGift", before: "Event9", flag: ":RaceOn", then: "wollie/willow-woods.ShowPicture" },
        { op: "branch", id: "GiveGift", before: "Event78", flag: ":RaceOn", then: "Event68" },
      ]]);
      const fade = { cases: new Map<number, string>(), kind: 0, actor: "UISystemActor", does: "EventEventFadeIn",
        params: { IsWaitEnd: false, IsNoPlayAnime: false, Color: 0, Length: 2 }, next: "Event77" };
      const graph = new Map<string, Partial<typeof fade> & { cases: Map<number, string> }>([
        ["wollie/willow-woods.ShowGift", { cases: new Map([[0, step], [1, "Event9"]]) }],
        ["wollie/willow-woods.GiveGift", { cases: new Map([[0, "Event68"], [1, "Event78"]]) }],
        [step, fade],
      ]);
      const check = () => verifyFixAsset(path, [100, 1], [150, 2], new Set(), [], scenes, async () => graph as never);
      assert.equal(await check(), "cutscene redirects verified");
      graph.delete(step);
      assert.equal(await check(), null, "the step is not there");
      for (const change of [{ actor: "GameSystemActor" }, { does: "EventEventFadeOut" }, { next: "Event78" }, { kind: 1 },
        { params: { ...fade.params, IsWaitEnd: true } }, { params: { ...fade.params, Color: 1 } }, { params: { ...fade.params, Other: 1 } }]) {
        graph.set(step, { ...fade, ...change });
        assert.equal(await check(), null, JSON.stringify(change));
      }
      graph.set(step, fade);
      assert.equal(await check(), "cutscene redirects verified");
    },
  },
  "Bug 1240: the start check of a seed with the camera's mark asks that the fade-in leads to it, without the mark that it does not": {
    fake: true, run: async (_game, assert) => {
      const path = BRIDGE;
      const graph = (next: string) => bridgeGraph({ next });
      const check = (view: boolean, next: string) => bridgeCheck(view, graph(next));
      assert.equal(await check(true, "WillowGiftCamera"), "cutscene redirects verified");
      assert.equal(await check(true, "Event77"), null);
      assert.equal(await check(false, "Event77"), "cutscene redirects verified");
      assert.equal(await check(false, "WillowGiftCamera"), null);
      // (Skip cutscenes off: the file as made, or with the seed's own item in the gift's steps alone)
      const off = (size: number, hash: number, flowed: string[]) => verifyFixAsset(path, [100, 1], [size, hash], new Set(flowed), [],
        scenePatches({ forestSkip: true, forestFade: true, forestView: true }, false), async () => graph("Event77") as never);
      assert.equal(await off(100, 1, []), "");
      assert.equal(await off(150, 2, [path]), "patched events (read back below)");
      assert.equal(await off(150, 2, []), null);
    },
  },
  "Bug 1240: the start check of a seed with the camera's mark looks for the camera step itself, not for its name in the fade-in alone": {
    fake: true, run: async (_game, assert) => {
      const bare = bridgeGraph({ camera: null });
      bare.set(AT + "ShowGift", { cases: new Map([[0, AT + "ShowPicture"], [1, "Event9"]]) });
      assert.equal(await bridgeCheck(true, bare), null, "a fade-in that leads to a step the game does not serve");
      assert.equal(await bridgeCheck(true, bridgeGraph({})), "cutscene redirects verified");
      // (the step not there, and still the fade-in that leads to it: the words would never come)
      assert.equal(await bridgeCheck(true, bridgeGraph({ camera: null })), null, "no such step");
      for (const change of [{ next: null }, { next: "Event78" }, { kind: 1 }, { does: "EventWait" }, { params: { ...CAMERA.params, IsWaitEnd: true } }])
        assert.equal(await bridgeCheck(true, bridgeGraph({ camera: { ...CAMERA, ...change } })), null, JSON.stringify(change));
    },
  },
  "Bug 1240: a start whose game serves no camera step plays the seed on, the gift told as it was without one": {
    fake: true, run: async (_game, assert) => {
      // (what Longshot serves then: the fade-in that leads to the step left out, and the redirect that names it)
      const told = bridgeGraph({ camera: null, view: false });
      assert.match(await bridgeCheck(true, told) ?? "refused", /^cutscene redirects verified, .*camera/);
      for (const id of ["PlainPicture", "PlainGift", "GiveGift"]) {
        const less = new Map(told);
        less.delete(AT + id);
        assert.equal(await bridgeCheck(true, less), null, id);
      }
      assert.equal(await bridgeCheck(true, bridgeGraph({ view: false })), null, "the step is served and nothing leads to it");
    },
  },
  "Bug 1240: the bridge's file, prepared only for a picture, holds no seed back unless the gift's words could not come": (_game, assert) => {
    // (before it was prepared the start check did not look at it at all; the gift's own changes are checked by "check songs")
    const kept = (path: string, graph: Map<string, unknown>) => (forest as unknown as { giftToldAnyway(path: string, graph: unknown, mod: string): boolean }).giftToldAnyway(path, graph, MOD_ID);
    assert.equal(kept(BRIDGE, new Map()), true, "another mod's file, with none of ours in it: the game's whole scene");
    assert.equal(kept(BRIDGE, bridgeGraph({})), true);
    assert.equal(kept(BRIDGE, bridgeGraph({ camera: null, view: false })), true);
    assert.equal(kept(BRIDGE, bridgeGraph({ camera: null, next: "Event77" })), true, "the fade-in leads to the words");
    assert.equal(kept(BRIDGE, bridgeGraph({ camera: null })), false, "the fade-in leads to a step that is not there");
    assert.equal(kept(BRIDGE, bridgeGraph({ camera: { ...CAMERA, next: null } })), false, "the step leads nowhere");
    assert.equal(kept("Event/EventFlow/Goto_HyruleCastle.bfevfl.zs", new Map()), false, "any other file is held to as it was");
  },
  "fresh door_story assets accept only the planned cutscene redirects": {
    fake: true, run: async (_game, assert) => {
      const scenes = [...videoPatches(3), ...forestPatches()];
      const plan = { videos: 3, forestSkip: true };
      assert.deepEqual(scenePatches(plan, true), scenes);
      assert.deepEqual(scenePatches(plan, false), []);
      assert.deepEqual(scenePatches({}, true), []);
      for (const [name, length, hash, size, actual] of [
        ["Dm_SY_BancChange_EscapeDungeon", 97464, 0x4503d1a6, 111016, 0xb45f73e],
        ["Goto_HyruleCastle", 98672, 0x49990f00, 120888, 0x6e118841],
      ] as const) {
        const path = "Event/EventFlow/" + name + ".bfevfl.zs";
        const graph = new Map<string, { cases: Map<number, string>; params?: {GameDataName: string} }>();
        for (const p of scenes) if (p.target === path) for (const op of p.flow)
          graph.set(MOD_ID + "." + op.id, { cases: new Map([[0, op.then], [1, op.before]]) });
        const check = (enabled = true, bytes = Number(size), digest = Number(actual)) =>
          verifyFixAsset(path, [length, hash], [bytes, digest], new Set(), [], enabled ? scenes : [], async () => graph);
        assert.ok(graph.size > 0);
        assert.equal(await check(), null, "redirects alone do not protect story progression");
        const redirects = [...graph];
        const guards = name === "Goto_HyruleCastle" ? ["Goto_HyruleCastle_IsAfter_Step02_01_Exp", "DoorOfTime_IsAfter_Ready_Exp"] : [
          "Goto_HyruleCastle_IsAfter_Step01_Exp", "AllSage_IsAfter_Step01_00_Exp",
          ...["SageOfForest", "SageOfWater", "SageOfSpirit", "Get_StoneOfForest", "SageOfForest", "SageOfWater"]
            .map(q => q + "_IsCompleted_Exp"),
        ];
        guards.forEach((flag, i) => graph.set("WWDoor" + i, {
          cases: new Map([[1, "Event" + (245 + i)]]), params: {GameDataName: flag},
        }));
        assert.ok(await check(), name + " rejected after valid redirects");
        for (const i of guards.keys()) {
          const id = "WWDoor" + i, saved = graph.get(id)!;
          graph.delete(id);
          assert.equal(await check(), null, id);
          graph.set(id, {...saved, cases: new Map()});
          assert.equal(await check(), null, "disconnected " + id);
          graph.set(id, saved);
        }
        assert.equal(await check(false), null);
        assert.equal(await check(false, length, hash), "");
        assert.equal(await check(true, length, actual), null);
        for (const [key, node] of redirects) {
          graph.delete(key);
          assert.equal(await check(), null, key);
          graph.set(key, { cases: new Map([[0, "Wrong"], [1, node.cases.get(1)!]]) });
          assert.equal(await check(), null, key);
          graph.set(key, node);
        }
      }
    },
  },
  "A typed story flow is served when each of its ops' new events is in the flow": {
    fake: true, run: async (_game, assert) => {
      const patch = { flow: [
        { op: "action", id: "CEvent16" }, { op: "branch", id: "WWChoice227" }, { op: "params", event: "Event9" },
      ] };
      const names = new Set(["Event16", `${MOD_ID}.CEvent16`, `${MOD_ID}.WWChoice227`]);
      assert.equal(typedFlowMissing(patch, names, MOD_ID).length, 0);
      names.delete(`${MOD_ID}.WWChoice227`);
      assert.equal(typedFlowMissing(patch, names, MOD_ID).join(), "WWChoice227");
      assert.equal(typedFlowMissing({}, names, MOD_ID).length, 0);
      assert.equal(typedFlowMissing(patch, new Set(["CEvent16", "WWChoice227"]), MOD_ID).length, 2);
    },
  },
} satisfies Tests;
