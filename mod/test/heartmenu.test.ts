// Bug 1041 (a player's game, 2026-12-25): the + menu's heart stayed empty with one to three Pieces of Heart held. The
// game picks "the Piece of Heart" once, at its start: it goes through RSDB/PouchActorInfo in the table's order, and the
// ActorName (RSDB/ActorInfo) of the LAST row whose PouchSpecialDeal is HeartPiece is what the menu counts from then on.
// Our looks and the pick-ups with the piece's scene are copies of the piece, named Zed_ so that they sort after the
// game's own rows (bug 317): the menu counted a copy, an item Link never holds.
//
// Their rows must stay the piece's all the same, every field: with the mark None (tried first, seen in the game
// 2026-12-25) the game no longer told the mod of a look taken, and a pot's prize never came. So one row more of ours goes
// after them all, a copy of the game's own Pouch_Heart_Piece with its ActorName, and nothing else changes.
//
// Bug 1059 (the second PC, 2026-12-25): the count is one more thing's: the window of an item marked HeartPiece asks it too
// (GetPouchContent.bfevfl) and says "Collect two more" on its second page. With the count right again every stand-in of
// ours said so while real pieces were held. So the row never comes without a patch of that flow, by which those pages are
// the item's own words, as they were while the count stayed 0.
//
// The tables here are made up (a few rows, the names the rule turns on); the rows added are what the content module
// declares, laid as Longshot lays them (game/crates/content/src/patch/apply.rs: a row copied, its ActorName renamed when
// it names the row copied, its fields set, put in its sorted place). That the game goes by that rule, and what the menu
// then draws, only the game shows.
import type { Assert, FakeGame, Tests } from "longshot/testing";
import { cutSettings, fnv1a, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import DATA_VERSION from "../data/version.json" with { type: "json" };
import PREPARED from "../data/fixes.json" with { type: "json" };
import { giftHash } from "../src/gifts.ts";
import * as heartrow from "../src/heartrow.ts";
import { HEART_ROW, HEART_ROW_FROM } from "../src/heartrow.ts";
import { HEART, LOOK_FROM, PICKUP_BASE, lookGameName, pickupGameName } from "../src/drops.ts";
import { MAX_DECLARATIONS, PARTS, PlanBuilder, declarations, toParts, type Plan } from "../src/plan.ts";
import { potGameName } from "../src/pots.ts";
import { additions, baseStamp, pouchRows, verifyCopies } from "../src/pouchcopies.ts";
import * as potsback from "../src/potsback.ts";
import { shelfNames, textsOf } from "../src/shelfnames.ts";
import type { ShelfPlan } from "../src/shops.ts";
import { PIECE_FROM, TRIFORCE_ITEM } from "../src/triforce.ts";
import { FLAG_FILE, MAP_A, setUp, texts } from "./main.test.ts";
import { countedAsDeclared } from "./served.ts";
import { POUCH_FILE, POUCH_ROWS, addPreparedPouch, canServe, pouchBytes, restartServed } from "./servedgame.ts";
import { keepSeed } from "./seedinforce.ts";

const FILE = "Banc/InsideTheDekuTree/InsideTheDekuTree_Boss_Dynamic.bcett.byml.zs", OURS = "_M8065adcf_";
const KEY = "Item_Dungeon_SmallKey", CONTAINER = "Obj_Heart_Container";
/** The row of ours that goes last, and the game's it copies (written out: heartrow.ts's own names are asked to be these). */
const ROW = `Zed${OURS}zHeart`, ROW_FROM = "Pouch_Heart_Piece";
const H = (n: number): string => n.toString(16).padStart(16, "0");

/** Some of the game's rows: [key, PouchSpecialDeal, its ActorInfo row's ActorName]. */
const GAME: readonly (readonly [string, string, string])[] = [
  ["Item_Bomb", "None", "Item_Bomb"], [KEY, "SmallKey", KEY], ["Item_Sword_Biggoron", "None", "Weapon_Sword_Biggoron"],
  [PIECE_FROM, "TokenGold", "Item_Token_Gold"], [PICKUP_BASE, "TokenGold", "Item_Token_Gold"], ["Pouch_Token_Gold", "TokenGold", "Item_Token_Gold"],
  ["Obj_GerudoValley_Heart_Piece", "HeartPiece", HEART], [HEART, "HeartPiece", HEART], ["Obj_Heart_Piece_Digging_Hole", "HeartPiece", HEART],
  ["Obj_Heart_Piece_MiniGame", "HeartPiece", HEART], ["Pouch_Heart_Piece", "HeartPiece", HEART], [CONTAINER, "HeartContainer", CONTAINER],
];
type Row = { key: string; [field: string]: unknown };
type RowOp = { op: string; key: string; from?: string; path?: string; value?: unknown; set?: Record<string, unknown> };
/** The two tables with every rows patch the content module declares. */
function served(game: FakeGame): Record<"PouchActorInfo" | "ActorInfo", Row[]> {
  const sorted = (rows: Row[]): Row[] => rows.sort((a, b) => (a.key < b.key ? -1 : 1));
  // (Mark: a field of each row's own, so a copy shows which row it was made from)
  const out = { PouchActorInfo: sorted(GAME.map(([key, deal]) => ({ key, PouchSpecialDeal: deal, Mark: `of ${key}` }))),
    ActorInfo: sorted(GAME.map(([key, , name]) => ({ key, ActorName: name }))) };
  const patches = Object.entries(game.content?.outputs ?? {}).filter(([p]) => p.startsWith("patches/")).sort(([a], [b]) => (a < b ? -1 : 1));
  for (const [, v] of patches) {
    const o = (typeof v === "string" ? JSON.parse(v) : v) as { target?: string; rows?: RowOp[] };
    const table = out[/^RSDB\/(\w+)\./.exec(o.target ?? "")?.[1] as keyof typeof out];
    if (table) for (const op of o.rows ?? []) {
      const row = table.find((r) => r.key === op.key);
      if (op.op === "set") { if (row) row[op.path!] = op.value; continue; }   // (else a row of the game's not made up here)
      if (op.op !== "add") throw new Error(`a row op not known here: ${op.op}`);
      const from = table.find((r) => r.key === op.from);
      if (!from && (table === out.ActorInfo || !op.key.includes(OURS))) continue;   // (no copy of an item: a vine's, a door's)
      if (!from || row) throw new Error(`${op.key}: ${from ? "there already" : `copied from ${op.from}, a row not made up here`}`);
      table.push({ ...from, ...(from.ActorName === op.from ? { ActorName: op.key } : {}), ...op.set, key: op.key });
      sorted(table);
    }
  }
  return out;
}
/** The get window of an item marked HeartPiece in the game's flow (its events by their names there; the words of a page:
 *  its MessageId), and what `count` pieces held make it say, page after page, with the mod's patches of it laid. */
const WINDOW = "Event/EventFlow/GetPouchContent.bfevfl.zs", OWN = "EventFlowMsg/Dm_SY_Get:";
const pagesOf = (game: FakeGame, count: number): string[] => {
  const piece = (nth: string): string => `ActorMsg/PouchContent:Obj_Heart_Piece_${nth}GetCaption`;
  const says: Record<string, [text: string, next: string | null]> = { Event16: [`${OWN}GetMessage`, "Event18"], Event18: [`${OWN}GetCaption`, null],
    Event48: [`${OWN}GetMessage`, "Event8"], Event39: [`${OWN}GetMessage`, "Event13"], Event47: [`${OWN}GetMessage`, "Event57"],
    Event8: [piece("Second"), null], Event13: [piece("Third"), null], Event57: [piece("Fourth"), null] };
  for (const { flow } of windowPatches(game)) for (const op of flow) {
    if (op.op !== "params" || !says[op.event] || Object.keys(op.set).join() !== "MessageId") throw new Error(`an op not known here: ${JSON.stringify(op)}`);
    says[op.event][0] = op.set.MessageId;
  }
  const out: string[] = [];
  for (let e: string | null = ["Event16", "Event48", "Event39", "Event47"][count]; e; e = says[e][1]) out.push(says[e][0]);   // (Event56's cases; 0: DefaultGetMessage)
  return out;
};
const VOICED_FLOW = "Event/EventFlow/Meet_DekuTree.bfevfl.zs";
const windowPatches = (game: FakeGame): { target: string; flow: { op: string; event: string; set: Record<string, string> }[] }[] => Object.entries(game.content?.outputs ?? {})
  .filter(([p]) => p.startsWith("patches/")).map(([, v]) => (typeof v === "string" ? JSON.parse(v) : v)).filter((o) => o.target === WINDOW);
/** What the game takes for the item of this mark: the last such row's ActorName. */
function takenFor(t: ReturnType<typeof served>, deal: string): unknown {
  const last = t.PouchActorInfo.filter((r) => r.PouchSpecialDeal === deal).at(-1);
  return t.ActorInfo.find((r) => r.key === last?.key)?.ActorName;
}

const shelf = (id: string, item: string, more: Partial<ShelfPlan> = {}): ShelfPlan => ({ id, item, price: 60, flag: `~${id}`, g: "Shop_Heart", ...more });
/** Every row the mod can add beside a Piece of Heart: looks of a piece and of a container, a Gold Skulltula's and a
 *  pot's pick-ups in the piece's scene and in the token's, an item copy, a hunt's piece, a dungeon's key of our own
 *  model, and shelves (a Piece of Heart's, a container's, a Triforce Piece's; `named`: a dungeon's key, by its own name). */
function everyCopy(looks = 2, pots = 2, named = false): Plan {
  const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "heart menu test");
  pb.fp = FP;
  const f = pb.file(FILE), i = (x: string): number => pb.item(x);
  pb.dp = { s: [[f, 0, 0, 0, H(1)], [f, 1, 1, 0, H(2)], [f, 2, 2, 0, H(3)]], k: [[i("Item_Bow"), {}, []], [i(HEART), {}, []], [i(KEY), {}, []]],
    l: Array.from({ length: looks }, (_, k) => [k % 2, i(k % 2 ? "Item_Bomb" : "Item_Hammer")]), c: [[f, H(4), 0], [f, H(5), 1]], w: [] };
  pb.pt = { k: Array.from({ length: pots }, (_, k) => [i(k % 2 ? KEY : "Item_BombBag_Medium"), {}, []]), p: [[H(6), 0], [H(7), 1]] } as never;
  pb.cp.push({ id: "MasterSwordGet", item: "Weapon_Sword_Master", from: "Item_Sword_Biggoron", model: "Weapon_Sword_Master", components: {} });
  pb.tf = [5, 10];
  pb.chest(FILE, H(8), KEY, "Obj_Rupee_Blue");
  pb.chest(FILE, H(9), TRIFORCE_ITEM, "Obj_Rupee_Blue");
  pb.dk = { n: [[H(8), `${KEY}_ForestTemple`, "c"], ...(named ? [[giftHash("shop_kokiri_3"), `${KEY}_WaterTemple`, "h"] as const] : [])], r: [["ForestTemple", 5]] };
  const S = [shelf("kokiri_0", HEART), shelf("kokiri_1", CONTAINER), shelf("kokiri_2", PIECE_FROM, { tp: 1 }), ...(named ? [shelf("kokiri_3", KEY)] : [])];
  pb.sh = { t: ["RSDB/ActorInfo.Product.111.rstbl.byml.zs", "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs"], h: [147096, 70824], S, F: [FILE],
    P: S.map((_, k) => [0, H(16 + k), k]) as never, B: [], G: [] };
  return pb.build();
}
/** The plan with `count` item copies more, each a declaration (the first two: they share a model). */
const pad = (plan: Plan, count: number): Plan => ({ ...plan, cp: [...plan.cp, ...Array.from({ length: count }, (_, k) =>
  ({ id: `Pad${k}`, item: `Item_Pad${k}`, from: "Obj_Rupee_Blue", model: "Obj_Rupee_Blue", components: {} }))] });
async function content(game: FakeGame, p: Plan, build?: string): Promise<void> {
  const parts = toParts(p);
  if (!game.content) {
    game.setSetting("seed", 5);
    await game.start();
  }
  game.fresh();
  if (build !== undefined) game.setVersion({ gameBuild: build });
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
  await game.frames(1);
}

let keptPlan: Plan;   // (seedOf's)
/** Before the first start: a seed of two looks and a pot's pick-up kept, with the pouch table's row count and stamp as
 *  the make keeps them. Returns its plan's parts, by the stamp. */
function seedOf(game: FakeGame, stamp: number): (stamp: number) => string[] {
  keepSeed(game, 1041, (b) => {
    const f = b.file(FILE), i = (x: string): number => b.item(x);
    b.dp = { s: [], k: [], l: [[0, i("Item_Hammer")], [0, i("Item_Bow")]], c: [[f, H(0xd1), 0], [f, H(0xd2), 1]],
      w: [[H(0xd1), 0, i("Item_Hammer"), "InsideTheDekuTree", [5, 0, 0]], [H(0xd2), 0, i("Item_Bow"), "InsideTheDekuTree", [9, 0, 0]]] } as never;
    b.pt = { k: [[i("Item_BombBag_Medium"), {}, []]], p: [[H(6), 0]] } as never;
    keptPlan = b.build();
  });
  const parts = (stamp: number): string[] => toParts({ ...keptPlan, pouchBase: POUCH_ROWS.length, pouchStamp: stamp });
  parts(stamp).forEach((part, k) => game.setSetting(`plan${k}`, part));
  game.setSetting("trust", false);
  return parts;
}
/** The stamp version 0.0.2 (43efaf5e) keeps with a seed made over test/servedgame.ts's made-up table: worked out by
 *  that version's own pouchcopies.ts. */
const STAMP_002 = 1676924069;

export default {
  "heart in the menu: beside looks and pick-ups in the piece's scene, few or over a hundred, the last row marked HeartPiece is one the game reads as its own Piece of Heart (bug 1041)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      for (const [looks, pots] of [[2, 2], [130, 120]] as const) {
        const why = `${looks} looks, ${pots} pots' pick-ups`;
        await content(game, everyCopy(looks, pots));
        assert.equal(game.content?.error ?? null, null, why);
        assert.deepEqual(game.content?.problems ?? [], [], why);
        const t = served(game), own = t.PouchActorInfo.filter((r) => r.key.includes(OURS)).map((r) => r.key);
        // (every kind of row is there, the copies of the piece after the game's own last one: else this would show nothing)
        const pieces = [pickupGameName(0), pickupGameName(1), ...Array.from({ length: looks }, (_, k) => lookGameName(k)),
          ...Array.from({ length: pots / 2 }, (_, k) => potGameName(2 * k))];
        const tokens = [pickupGameName(2), ...Array.from({ length: pots / 2 }, (_, k) => potGameName(2 * k + 1))];
        for (const name of [...pieces, ...tokens, `Item${OURS}MasterSwordGet`, `Item${OURS}TriPiece`, `Item${OURS}RgForest`])
          assert.ok(own.includes(name), `${name} among ${own.join(", ")}`);
        assert.equal(own.filter((k) => k.startsWith("Shop_")).length, 3, own.join(", "));
        for (const name of pieces) assert.ok(name > ROW_FROM && t.ActorInfo.find((r) => r.key === name)?.ActorName === name, name);
        // The looks' and pick-ups' rows are the ones they copy, field for field, as in 0.0.2: the game goes by them when
        // one is taken (with the mark None it told the mod nothing, and a pot's prize was lost: the game, 2026-12-25)
        const row = (key: string): Row => t.PouchActorInfo.find((r) => r.key === key)!;
        for (const [names, from] of [[pieces, LOOK_FROM], [tokens, PICKUP_BASE]] as const)
          for (const name of names) assert.deepEqual(row(name), { ...row(from), key: name }, `${why}: ${name} is ${from}'s row as it is`);
        // the heart
        assert.equal(takenFor(t, "HeartPiece"), HEART, `${why}: the menu counts ${String(takenFor(t, "HeartPiece"))} as Pieces of Heart`);
        const marked = t.PouchActorInfo.filter((r) => r.PouchSpecialDeal === "HeartPiece").map((r) => r.key);
        assert.equal(marked.at(-1), ROW, why);
        // (one row more in each of the two tables, and no other: its fields are the game's own piece's)
        assert.deepEqual(row(ROW), { ...row(ROW_FROM), key: ROW });
        assert.equal(t.ActorInfo.filter((r) => r.key === ROW).length, 1);
        const known = [...pieces, ...tokens, `Item${OURS}MasterSwordGet`, `Item${OURS}TriPiece`, `Item${OURS}RgForest`, ...own.filter((k) => k.startsWith("Shop_")), ROW];
        assert.deepEqual([...own].sort(), known.sort(), why);
        assert.equal(takenFor(t, "HeartContainer"), CONTAINER);
        // (bug 1059: whatever Link holds, the item's own line and words, as with none held)
        for (const held of [0, 1, 2, 3]) assert.deepEqual(pagesOf(game, held), [`${OWN}GetMessage`, `${OWN}GetCaption`], `${why}: a get window with ${held} pieces held`);
        assert.equal(windowPatches(game).length, 1, "one patch of the window's flow, and no other of ours");
        assert.equal(takenFor(t, "TokenGold"), "Item_Token_Gold");
        countedAsDeclared(game, assert);
      }
    },
  },
  "heart in the menu: without a copy of the piece no row is added (bug 1041)": {
    fake: true, run: async (game, assert) => {
      // (a hunt's piece, a model, a copy and shelves, a Piece of Heart's among them: none is a copy that hides the piece)
      const { dp: _dp, pt: _pt, ...rest } = everyCopy();
      await content(game, rest as Plan);
      assert.equal(game.content?.error ?? null, null);
      const t = served(game);
      assert.equal(t.PouchActorInfo.filter((r) => r.key.startsWith("Shop_")).length, 3);
      assert.deepEqual([...t.PouchActorInfo, ...t.ActorInfo].filter((r) => r.key === ROW), []);
      assert.deepEqual([windowPatches(game), pagesOf(game, 1)[1]], [[], "ActorMsg/PouchContent:Obj_Heart_Piece_SecondGetCaption"], "nor the window's flow touched: the game's own pages (bug 1059)");
      assert.equal(takenFor(t, "HeartPiece"), HEART);
      assert.equal(additions(rest as Plan, true, true).some((e) => e.key === ROW), false);
      countedAsDeclared(game, assert);
    },
  },
  "heart in the menu: a seed that leaves no room for the row is declared as before, without it (bug 1041)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const plan = everyCopy();
      await content(game, plan);
      const fixes = Number(/ map fixes (\d+)/.exec(countedAsDeclared(game, assert))?.[1] ?? 0);
      const spare = MAX_DECLARATIONS - declarations(pad(plan, 1)) - fixes + 1;
      // (three declarations: the row's two and the window's flow; beside them the tiers' fourteen words, bug 1249, all or none; the
      //  withered Deku Babas' one, bug 1276, in what is left after all these: babasticks.test.ts; and
      //  the child's Bow place, one, which the words leave free too: it cures more than they do: bowplace.test.ts)
      for (const [left, row, tiers, place] of [[0, 0, 0, 0], [1, 0, 0, 1], [2, 0, 0, 1], [3, 2, 0, 0], [4, 2, 0, 1], [5, 2, 0, 1], [6, 2, 0, 1], [16, 2, 0, 1], [17, 2, 0, 1], [18, 2, 14, 1], [20, 2, 14, 1]] as const) {
        const voiced = left - (row ? 3 : 0) - tiers - place > 0 ? 1 : 0;   // src/videos.ts
        const sticks = left - (row ? 3 : 0) - tiers - place - voiced > 0 ? 1 : 0;
        const parts = toParts(pad(plan, spare - left));
        game.fresh();
        for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
        await game.frames(1);
        assert.equal(game.content?.error ?? null, null);
        assert.equal(Number(/^content: (\d+) /.exec(countedAsDeclared(game, assert))?.[1]), MAX_DECLARATIONS - left + (row ? 3 : 0) + tiers + place + voiced + sticks, `room for ${left}: declared`);
        assert.equal(windowPatches(game).length, row ? 1 : 0, `room for ${left}: the row and the window's flow go together (bug 1059)`);
        assert.equal(Object.entries(game.content?.outputs ?? {}).filter(([path, v]) => path.startsWith("patches/") && JSON.stringify(v).includes(ROW)).length, row, `room for ${left}: the row in both tables, or in neither`);
        assert.equal(texts(game, "content: the menu's heart: left as it is").length, row ? 0 : 1, `room for ${left}`);
      }
    },
  },
  // Longshot changes an event by its name alone and asks nothing of what was there: in another version of the game the
  // same name may be any item's page. So the patches are for the game they were read from, and for no other.
  "heart in the menu: with another version of the game than the one its patches were read from, neither the window's flow nor the row is touched, all else as ever (bug 1059)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const plan = everyCopy(), READ_FROM = "e0f3ccfaf50065ae4ea01eb5aeb13b1a45da3348";
      const of = async (build: string): Promise<{ heart: string[]; rest: string[]; said: number }> => {
        await content(game, { ...plan, fp: fnv1a(`${build}|${JSON.stringify(DATA_VERSION)}`) }, build);   // (a seed made with that game: fp.ts)
        assert.equal(game.content?.error ?? null, null, build);
        assert.equal(texts(game, `content: seed ${plan.seed} `).length, 1, `${build}: the seed is declared`);
        const all = Object.entries(game.content?.outputs ?? {}).filter(([p]) => p.startsWith("patches/")).map(([p, v]) => {
          const text = JSON.stringify(v);
          // (the child's Bow place comes after the heart's, so its number alone goes by them: bowplace.test.ts)
          return `${text.includes("(bug 1055)") ? "after the heart's" : p} ${text}`;
        });
        const heart = all.filter((x) => x.includes(ROW) || x.includes(WINDOW));
        // (the voiced scenes are of this version alone too, and after all else: scenecuts.test.ts)
        return { heart, rest: all.filter((x) => !heart.includes(x) && !x.includes(VOICED_FLOW)).sort(), said: texts(game, "content: the menu's heart: left as it is").length };
      };
      const own = await of(READ_FROM);
      assert.deepEqual([own.heart.length, own.said], [3, 0]);
      // (one whose start Longshot knows it by: with one it does not know at all the entry finds no feature and cannot start)
      const other = await of("e0f3ccfa00000000000000000000000000000000");
      assert.deepEqual([other.heart, other.said], [[], 1]);
      assert.deepEqual(other.rest, own.rest);
    },
  },
  // Everything else that is declared only in the room a seed leaves comes first, as before the row was there: a dungeon
  // item's own name on its shelf (three texts, which leave the pots' three free whether they are On or not), then the pots.
  "heart in the menu: the row gives way to all else that needs the room, a dungeon item's name on its shelf and Pots come back at once (bug 1041)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const plan = everyCopy(2, 2, true), T = textsOf(shelfNames(plan)).length, P = potsback.POTS_PATCHES;
      assert.deepEqual([T, P], [3, 3], "this seed's names, the pots' patches");
      const note = potsback.marksNote(FP, { file: FLAG_FILE, ids: ["00112233445566aa", "7f00000000000001"], others: 0 })!;
      potsback.NOTE_ROWS.forEach((row, k) => game.setSetting(row, note[k]));
      await content(game, plan);
      const fixes = Number(/ map fixes (\d+)/.exec(countedAsDeclared(game, assert))?.[1] ?? 0);
      const spare = MAX_DECLARATIONS - declarations(pad(plan, 1)) - fixes + 1, wrong: string[] = [];
      for (const on of [false, true]) for (let left = 0; left <= T + P + 4; left++) {
        const parts = toParts(pad(plan, spare - left));
        game.fresh();
        game.setSetting(potsback.POTS_ROW, on);
        for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
        await game.frames(1);
        const why = `${on ? "On" : "Off"}, room for ${left}`;
        assert.equal(game.content?.error ?? null, null, why);
        const counted = Number(/^content: (\d+) /.exec(countedAsDeclared(game, assert))?.[1]);
        const patches = Object.entries(game.content?.outputs ?? {}).flatMap(([path, v]) => { const n = /^patches\/patch-(\d+)\./.exec(path); return n ? [[Number(n[1]), JSON.stringify(v)] as const] : []; })
          .sort(([a], [b]) => a - b);
        const names = Object.entries(game.content?.outputs ?? {}).some(([path, v]) => path.startsWith("patches/texts") && JSON.stringify(v).includes("Water Temple small key"));
        const pots = patches.filter(([, v]) => v.includes("pots come back at once")).length, row = patches.filter(([, v]) => v.includes(ROW) || v.includes(WINDOW)).length;
        const wantNames = left >= T + P, after = left - (wantNames ? T : 0), wantPots = on && after >= P ? P : 0, wantRow = after - wantPots >= 3 ? 3 : 0, wantPlace = after - wantPots - wantRow >= 1 ? 1 : 0;
        const wantVoiced = after - wantPots - wantRow - wantPlace >= 1 ? 1 : 0;   // src/videos.ts
        const wantSticks = after - wantPots - wantRow - wantPlace - wantVoiced >= 1 ? 1 : 0;
        const got = `name ${names}, pots ${pots}, heart ${row}`, want = `name ${wantNames}, pots ${wantPots}, heart ${wantRow}`;
        if (got !== want) { wrong.push(`${why}: ${got}, not ${want}`); continue; }
        assert.equal(counted, MAX_DECLARATIONS - left + (wantNames ? T : 0) + wantPots + wantRow + wantPlace + wantVoiced + wantSticks, why);
        if (wantVoiced) assert.ok(patches.pop()![1].includes(VOICED_FLOW), `${why}: the last patch`);
        // (last of all the patches but the child's Bow place, one of a file of its own: no other's number moves for it, and
        //  Longshot lays a file's patches by their numbers)
        assert.equal(patches.filter(([, v]) => v.includes("(bug 1055)")).length, wantPlace, why);
        if (wantPlace) assert.ok(patches.pop()![1].includes("(bug 1055)"), `${why}: the last`);
        if (row && !patches.slice(-3).every(([, v]) => v.includes(ROW) || v.includes(WINDOW))) wrong.push(`${why}: the heart's before another patch`);
      }
      assert.deepEqual(wrong, []);
    },
  },
  // (through the content module itself, the seed's declarations as without it: tools/declaration_limit_check.mjs)
  "heart in the menu: a patch of the row Longshot refuses is caught and said, and none comes after it (bug 1041)": (_game, assert) => {
    assert.deepEqual([HEART_ROW, HEART_ROW_FROM], [ROW, ROW_FROM]);
    const declareHeart = (heartrow as { declareHeart?: (declare: (def: unknown) => void) => { declared: number; refused: string | null } }).declareHeart;
    if (!declareHeart) throw new Error("heartrow.ts has no declareHeart: a refused patch leaves the content module, and takes the seed with it");
    for (const [bad, declared] of [[0, 0], [1, 1], [2, 2], [3, 3]] as const) {
      let asked = 0;
      const took: { target?: string }[] = [];
      const said = declareHeart((def) => { if (asked++ === bad) throw new Error("content.patch(): refused here"); took.push(def as { target?: string }); });
      assert.deepEqual([said.declared, said.refused === null, asked], [declared, bad === 3, Math.min(bad + 1, 3)], `the ${bad + 1}. refused`);
      // (the window's flow first: never the row without it (bug 1059), and alone it changes no page while the count is 0. The
      //  game passes over a row of the pouch table's that ActorInfo lacks, so that one goes last)
      assert.deepEqual(took.map((d) => /(\w+)\.[^/]*$/.exec(d.target ?? "")?.[1]), ["GetPouchContent", "ActorInfo", "PouchActorInfo"].slice(0, declared));
    }
  },
  "heart in the menu: the start's check asks every copy of the piece for its whole row, the mark too, and takes the one row more (bug 1041)": {
    fake: true, run: async (_game, assert) => {
      const row = (key: string, deal: string, price = 3) => ({ key, value: () => JSON.stringify([["BuyingPrice", [0xd1, price]], ["PouchSpecialDeal", [0xa0, deal]]]) });
      const plan = (n: number) => ({ F: [FILE], I: ["Item_Bow", KEY, "Item_BombBag_Medium"], cp: [],
        dp: { s: [[0, 0, 0, 0], [0, 1, 1, 0]], k: [[0, {}, []], [1, {}, []]], l: Array.from({ length: n }, () => [0, 0]), c: [], w: [] }, pt: { k: [[2, {}, []]], p: [] } }) as never;
      const base = [row(LOOK_FROM, "HeartPiece"), row(ROW_FROM, "HeartPiece", 5), row(PICKUP_BASE, "TokenGold")], stamp = await baseStamp(base);
      for (const late of [true, false]) {
        const p = plan(1), extra = additions(p, late);
        assert.deepEqual(extra.map((e) => [e.key, e.donor, !!e.piece]), [[pickupGameName(0, late), LOOK_FROM, false], [pickupGameName(1, late), PICKUP_BASE, false],
          [potGameName(0, late), LOOK_FROM, false], [lookGameName(0, late), LOOK_FROM, false], [ROW, ROW_FROM, false]]);
        const as = (donor: string) => [donor === PICKUP_BASE ? "TokenGold" : "HeartPiece", donor === ROW_FROM ? 5 : 3] as const;
        const good = extra.map((e) => row(e.key, ...as(e.donor)));
        const check = (rows: typeof good, kept: number | undefined = stamp) => verifyCopies([...base, ...rows], [], 3, kept, extra);
        assert.equal(await check(good), "5 verified item copies");
        const heart = extra.length - 1, other = (r: ReturnType<typeof row>, k: number) => good.map((g, n) => (n === k ? r : g));
        for (const [k, e] of extra.entries()) if (k !== heart) {
          const other = (r: ReturnType<typeof row>) => good.map((g, n) => (n === k ? r : g));
          assert.equal(await check(other(row(e.key, "None", as(e.donor)[1]))), null, `${e.key}: the mark None`);
          assert.equal(await check(other(row(e.key, as(e.donor)[0], 4))), null, `${e.key}: another field changed`);
        }
        // The row that goes last is looks alone, a picture in the menu: another one than the game's own, or none (a seed that
        // left no room for it, content.ts), is said in the check's one line and holds no seed. Every other row is asked for
        // as ever beside it, and none may stand in for it.
        const said = (held: string) => `4 verified item copies; the menu's heart may show wrong, the seed as ever: its row ${ROW} ${held}`;
        const altered = [row(ROW, "None", 5), row(ROW, "HeartPiece", 4), { key: ROW, value: () => "[]" }, { key: ROW, value: (): string => { throw new Error("a BYML node of type ff"); } }];
        for (const bad of altered) {
          assert.equal(await check(other(bad, heart)), said(`is not as ${ROW_FROM}`));
          for (const [k, e] of extra.entries()) if (k !== heart) {
            assert.equal(await check(other(bad, heart).map((g, n) => (n === k ? row(e.key, "None") : g))), null, `${e.key} changed beside it`);
            assert.equal(await check(other(bad, heart).filter((_, n) => n !== k)), null, `${e.key} missing beside it`);
          }
          assert.equal(await check([...other(bad, heart), row(`Zed${OURS}zOther`, "HeartPiece", 5)]), null, "a row that is not ours beside it");
          assert.equal(await check([...good, bad]), null, "a second one of its name");
          assert.equal(await check(other(bad, heart), stamp ^ 1), null, "another table of the game's");
        }
        assert.equal(await check(good.slice(0, -1)), said("is not there"));
        assert.equal(await check(good.slice(0, -1), stamp ^ 1), null, "without it, another table of the game's");
        for (const k of [0, 1, 2, 3]) {
          assert.equal(await check(good.filter((_, n) => n !== k)), null, `${extra[k].key} missing`);
          assert.equal(await check(good.slice(0, -1).filter((_, n) => n !== k)), null, `${extra[k].key} missing, the row too`);
        }
        assert.equal(await check([...good.slice(0, -1), row(`Zed${OURS}zOther`, "HeartPiece", 5)]), null, "another row in its place");
        // last of all by its name, in the game's order (by bytes), whatever and however many the others are
        const many = additions({ ...(plan(259) as object), tf: [5, 10], dk: { r: [["ForestTemple", 5]] },
          sh: { S: ["zz_9", "zora_1", "kokiri_0"].map((id) => ({ id, item: HEART, price: 60 })) } } as never, late, true).map((e) => e.key);
        assert.ok(many.length > 260 && many.filter((k) => k.startsWith("Shop_")).length === 3, `${many.length} rows`);
        assert.equal([...many, ...GAME.map(([k]) => k)].sort((a, b) => (a < b ? -1 : 1)).at(-1), ROW, late ? "late names" : "names that are not late");
      }
    },
  },
  // (the plan is this version's own; what it keeps of the table is 0.0.2's: STAMP_002)
  "heart in the menu: a seed kept with the table's stamp as 0.0.2 works it out is served and checked as whole, and stays as it was kept (bug 1041)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      if (!canServe()) { game.skip("no prepared data or reference world on this PC"); return; }
      setUp(game, 1041);
      addPreparedPouch(game);
      const partsOf = seedOf(game, STAMP_002);
      await game.start();
      // (the fake game cannot hold the few prepared files past 1 MiB: `refused` counts the others, defaultrestart.test.ts)
      const start = async (stamp: number, change?: (rows: [string, Record<string, string | number | boolean>][]) => typeof rows): Promise<{ pouch: string[]; refused: number; kept: boolean; line: string }> => {
        const parts = partsOf(stamp);
        const given = await restartServed(game, () => parts.forEach((part, k) => game.setSetting(`plan${k}`, part)));
        if (change) {   // (the same table with one row of ours another: its base rows, and each row of ours as the one it copies)
          const donors = new Map(additions(keptPlan, true).map((e) => [e.key, e.donor])), fields = new Map(POUCH_ROWS);
          const rows = pouchBytes(change([...POUCH_ROWS.map(([k, f]): [string, typeof f] => [k, f]), ...given.pouch.filter((k) => k.includes(OURS)).map((k): [string, never] => [k, fields.get(donors.get(k)!) as never])]));
          const file = new Uint8Array(PREPARED.assets[POUCH_FILE as keyof typeof PREPARED.assets][0] + 1000);   // (bigger than as made, as a table with rows more is)
          file.set(rows);
          game.romfs.add(POUCH_FILE, file);
        }
        game.enterMap(MAP_A);
        await game.waitFor(() => texts(game, "seed 1041 not in force: ").length > 0, 3000);
        await game.frames(10);
        const line = texts(game, "seed 1041 not in force: ")[0] ?? "", files = /patched files (\d+) of (\d+)/.exec(line);
        return { pouch: texts(game, `check fixes: ${POUCH_FILE} served with`), refused: files ? Number(files[2]) - Number(files[1]) - given.notGiven.length : -1,
          kept: parts.every((part, k) => game.setting(`plan${k}`) === part), line };
      };
      const r = await start(STAMP_002);
      assert.equal(r.refused, 0, r.line);
      assert.equal(r.pouch.length, 1, r.line);
      assert.ok(r.pouch[0].endsWith(": 4 verified item copies"), r.pouch[0]);
      assert.ok(r.kept, "the plan kept is the one given");
      assert.equal(await baseStamp(pouchRows(pouchBytes(POUCH_ROWS).slice().buffer as ArrayBuffer)), STAMP_002, "this version's own stamp of the same table");
      // the row that goes last another than the game's, or gone: one line, and the file counts as whole; a look's row so: refused
      const heart = `3 verified item copies; the menu's heart may show wrong, the seed as ever: its row ${ROW}`;
      for (const [why, change, want] of [
        ["as it is", (rows) => rows, "4 verified item copies"],
        ["changed", (rows) => rows.map(([k, f]) => [k, k === ROW ? { ...f, IsTest: true } : f]), `${heart} is not as ${ROW_FROM}`],
        ["gone", (rows) => rows.filter(([k]) => k !== ROW), `${heart} is not there`],
        ["a look's changed", (rows) => rows.map(([k, f]) => [k, k === lookGameName(0) ? { ...f, IsTest: true } : f]), null],
      ] as [string, NonNullable<Parameters<typeof start>[1]>, string | null][]) {
        const got = await start(STAMP_002, change);
        assert.deepEqual([got.refused, got.pouch.length], want === null ? [1, 0] : [0, 1], `${why}: ${got.line}`);
        if (want !== null) assert.ok(got.pouch[0].endsWith(`: ${want}`), `${why}: ${got.pouch[0]}`);
        assert.ok(got.kept, why);
      }
      // (the check has teeth: with the stamp of another table that one file is refused)
      const other = await start(STAMP_002 ^ 1);
      assert.deepEqual([other.refused, other.pouch.length], [1, 0], other.line);
    },
  },
} satisfies Tests;
