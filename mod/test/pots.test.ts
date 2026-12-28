// Pot shuffle (src/pots.ts, potplay.ts, the pots' part of pickswap.ts, declare_drops.ts and fixed.ts): each pot's drop by
// its kind, one pick-up a kind of item shared by every pot, the declarations that costs, the plan's part, the take that
// pays the pot broken before it (its own key: given once), the record of pots done and the green rupee after, and the
// setting's row, Seed ID letter and summary. With the row Off nothing of a seed changes.

import { granted, held } from "longshot/items";
import { HELD_BY } from "./seedinforce.ts";
import type { FakeGame, Tests } from "longshot/testing";
import { POT_DONE_DROP, POT_RUPEES, PotGrants, PotOwed, isPotCheck, planPots, potDeclarations, potDropOf, potGameName, potKey, potPickOf,
  potRewards, potsByName, potsDoneText, potsOf, readPotsDone, type PotsFacts } from "../src/pots.ts";
import { actorPath, dropDeclarations, pickupGameName } from "../src/drops.ts";
import { POT_DETAIL, skullSceneDrop } from "../src/loosewords.ts";
import { pickOf } from "../src/pickswap.ts";
import { PARTS, PlanBuilder, declarations, fromParts, toParts } from "../src/plan.ts";
import { DEFAULT_CODE, NEW_PLACEMENT, POT_CHOICES, chosenSettings, cutSettings, encodeOptions, presetRowIds, presetRows, readPastedSeedId, rowsFromSettings, savedSettings,
  seedIdOf, seedSummary, settingsStamp, validOptions } from "../src/fixed.ts";
import { TRIFORCE_ITEM } from "../src/triforce.ts";
import { rowsOpen } from "./main.test.ts";
import { FLAG_FILE, MAP_A, MAP_B, restartFlagParts, setUp } from "./main.test.ts";
import { flagList, type MadeMark } from "./byml.ts";
import log from "longshot/log";
import { FP } from "../src/fp.ts";
import * as back from "../src/potsback.ts";
import { MOD_ID as OUR_ID } from "../src/fixed.ts";
import { SLICE_MS, slicer } from "../src/shops.ts";
import { countedAsDeclared } from "./served.ts";
import { WORLD_KEY, worldFrom, worldPartKey } from "../src/worldstore.ts";
import { cutWorld } from "../src/worldparts.ts";
import type { WorldFile } from "../src/port/pipeline/src/front.ts";
import { gameModels } from "../src/gamemodels.ts";

const BAGS = ["Bomb", "Bullet"].flatMap((k) => ["Small", "Medium", "Large"].map((s) => `Item_${k}Bag_${s}`)).concat(["Small", "Medium", "Large"].map((s) => `Item_Quiver_${s}`));
export const H = (n: number): string => n.toString(16).padStart(16, "0");
const C = {
  POT_AS: { m: [["Weapon_Sword_Master", "Item_Sword_Master"]] }, DUNGEON_ITEMS: ["Item_Dungeon_SmallKey"],
  POT_WORLD: { m: [["TBox_DekuNutBundle", "Obj_DekuNut"], ["Item_BombBundle_Small", "Obj_Bomb"], ["TBox_ArrowBundle_Large", "Obj_ArrowBundle_Large"], ["Item_ScrubBusinessSeed", "Obj_DekuSeed"]] },
  PROGRESSION: { s: ["Item_Hookshot"] }, MASTER_PICKUP: "Item_Sword_Master", PICKUP_SCALES: { m: [["Item_Hookshot", 1.5]] },
};
/** A seed's pots: two nut supplies, a blue rupee, two Hookshots (one kind), a token, a named key and the Master Sword. */
const DECISIONS = {
  potDrops: [[H(7), "Item_Hookshot"], [H(1), "TBox_DekuNutBundle"], [H(2), "TBox_Rupee_Blue"], [H(3), "Item_Hookshot"],
    [H(4), "Item_Token_Gold"], [H(5), "Item_Dungeon_SmallKey"], [H(6), "Weapon_Sword_Master"], [H(8), "TBox_DekuNutBundle"]] as [string, string][],
  owners: [[H(5), "ForestTemple"]] as [string, string][],
};
const pouch = async (a: string, n: string): Promise<unknown> =>
  n === "PouchContent" ? { PouchActor: actorPath(a === "Item_Sword_Biggoron" ? "Weapon_Sword_Biggoron" : a), DefaultAutoGet: a === "Obj_Token_Gold" } : n === "AS" ? { x: 1 } : null;

async function planned(): Promise<{ plan: ReturnType<PlanBuilder["build"]>; facts: PotsFacts }> {
  const facts = potsOf(C, DECISIONS)!;
  const pb = new PlanBuilder(5, settingsStamp({ ...cutSettings(), rando_pots: 1 }), "pots test");
  const r = await planPots(facts, { component: pouch, item: (i) => pb.item(i) });
  pb.pt = r.pt;
  return { plan: pb.build(), facts };
}

/** The fake game's seed in play with the pots of DECISIONS added to its plan (as keys.test.ts adds its dungeon items). */
export async function inPlay(game: FakeGame, more = 0, before: (game: FakeGame) => void = () => {}, also: [string, string][] = []): Promise<string> {
  before(game);
  setUp(game, 5);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  const parts0: string[] = [];
  for (let k = 0; k < PARTS; k++) parts0.push(String(game.setting(`plan${k}`) ?? ""));
  const made = fromParts(parts0);
  if (!made) throw new Error("the stand-in's plan");
  const I = [...made.I];
  // (`more`: that many more pots, each a nut supply, for a seed with several hundred reward rules)
  const decisions = { ...DECISIONS, potDrops: [...DECISIONS.potDrops, ...Array.from({ length: more }, (_, k) => [H(0x1000 + k), "TBox_DekuNutBundle"] as [string, string]), ...also] };
  const r = await planPots(potsOf(C, decisions), { component: pouch, item: (i) => (I.includes(i) ? I.indexOf(i) : I.push(i) - 1) });
  const parts = toParts({ ...made, I, pt: r.pt! });
  game.fresh();
  before(game);
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
  await game.frames(1);
  game.enterMap(MAP_B);
  await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
  await game.frames(3);
  return String(made.seed);
}

// ---- Comfort: Pots come back at once ----
// The game keeps one saved mark a pot, wiped by its number: 88 = after about a day, 89 = the same and at every change of
// map (the 1 its shop signs and fairies have). Made up here: ids, numbers and groups; no game data.
const SLOW = 88, AT_ONCE = 89;
/** Three pots that come back slowly, and what must stay as it is: a pot of no area (the Dream World's), a pot of another
 *  number, a thing that is no pot, a pot with no mark, a mark of no known thing. */
const SLOW_POTS = ["00112233445566aa", "7f00000000000001", "f000000000000003"];
const MARKS: readonly MadeMark[] = [
  { id: "0000000000000005", reset: 24, group: 0 }, { id: SLOW_POTS[0], reset: SLOW, group: 2 }, { id: "00112233445566ab", reset: SLOW, group: 0 },
  { id: "7f00000000000000", reset: 25, group: 3 }, { id: SLOW_POTS[1], reset: SLOW, group: 255 }, { id: "9000000000000002", reset: SLOW, group: 4 },
  { id: SLOW_POTS[2], reset: SLOW, group: 2 },
];
const pot = (h: string, g = "Obj_Pot_A_01") => ({ g, h, t: [0, 0, 0] });
const POT_WORLD: WorldFile[] = [
  { rel: "Banc/Made/Made_Static.bcett.byml.zs", actors: [pot(SLOW_POTS[2]), pot("00112233445566ab"), pot("7f00000000000000"), pot("9000000000000002", "Obj_Crate_A_01")] },
  { rel: "Banc/Made/Made_Dynamic.bcett.byml.zs", actors: [pot(SLOW_POTS[1], "Obj_Pot_A_08"), pot(SLOW_POTS[0]), pot("1234123412341234")] },
] as WorldFile[];
const served = (marks: readonly MadeMark[]): Uint8Array => { const f = restartFlagParts(); return flagList(f.bools, f.ints, f.exps, f.enums, marks); };
const sortedMarks = (marks: readonly MadeMark[]): MadeMark[] => [...marks].sort((p, q) => (p.id < q.id ? -1 : 1));
const wiped = (marks: readonly MadeMark[], ids: readonly string[]): MadeMark[] => marks.map((m) => (ids.includes(m.id) ? { ...m, reset: AT_ONCE } : m));
const potLines = (game: FakeGame): string => game.logs.filter((l) => /pots/.test(l.text)).map((l) => l.text).join(" | ");
const backLines = (game: FakeGame): string[] => game.logs.map((l) => l.text).filter((t) => t.startsWith("pots come back at once: "));
type Node = { [key: string]: Node } | Node[] | number | string;
/**
 * The marks as Longshot should serve them under this start's patches: a model written from reading its code
 * (game/crates/content/src/merge.rs read_patches; patch/apply.rs: apply_op, copy_at, edit_copy, apply_at, apply_place), not
 * that code (that one was run on the real list too: tools/pots_back_check.mjs says how): a mod's patches of a file in the order of their names as text, an op at a time, one that does not apply left
 * out, a copy whose change does not apply not made, a placement's op by the Hash of an entry of the file's "Actors".
 * `left`: the ops left out.
 */
const servedMarks = (game: FakeGame, marks: readonly MadeMark[]): { marks: MadeMark[]; left: number } => patchedMarks(markPatches(game), marks);
/** The same of any patches, in the order Longshot applies them: each its ops. */
function patchedMarks(patches: readonly (readonly unknown[])[], marks: readonly MadeMark[]): { marks: MadeMark[]; left: number } {
  const doc: Node = { Data: { Bool64bitKey: sortedMarks(marks).map((m) => ({ Hash: m.id, ResetTypeValue: m.reset, ...(m.group ? { ExtraByte: m.group } : {}) })) } };
  const key = (n: Node, part: string): string | number | null => {
    if (Array.isArray(n)) { const i = part === "-" ? n.length - 1 : Number(part); return Number.isInteger(i) && i >= 0 && i < n.length ? i : null; }
    return typeof n === "object" && part in n ? part : null;
  };
  const get = (n: Node, parts: string[]): Node => parts.reduce((at, part) => {
    const k = key(at, part);
    if (k === null) throw new Error("its path is not in the document");
    return (at as Record<string | number, Node>)[k];
  }, n);
  const put = (n: Node, parts: string[], value: Node, how: "add" | "set" | "remove"): void => {
    const last = parts[parts.length - 1], at = get(n, parts.slice(0, -1)), k = key(at, last);
    if (typeof at !== "object") throw new Error("its parent is not a container");
    if (how === "add") {
      if (Array.isArray(at)) { if (last !== "-") throw new Error("(only at the end, here)"); at.push(value); return; }
      if (k !== null) throw new Error("its key is in the document already");
      at[last] = value;
    } else if (k === null) throw new Error("its path is not in the document");
    else if (how === "set") (at as Record<string | number, Node>)[k] = value;
    else if (Array.isArray(at)) at.splice(Number(k), 1);
    else delete at[k];
  };
  let left = 0;
  for (const op of patches.flat() as { op: "add" | "set" | "remove"; path: string; hash?: string; value?: Node; from?: string; set?: Record<string, Node> }[]) {
    try {
      if (op.hash !== undefined) {
        const entry = (get(doc, ["Actors"]) as { [key: string]: Node }[]).find((e) => `0x${String(e.Hash)}` === op.hash);
        if (!entry) throw new Error("the file has no placement of that hash");
        put(entry, op.path.split("/"), op.value!, op.op);
        continue;
      }
      if (op.from === undefined) { put(doc, op.path.split("/"), JSON.parse(JSON.stringify(op.value ?? 0)) as Node, op.op); continue; }
      const copy = JSON.parse(JSON.stringify(get(doc, op.from.split("/")))) as Node;
      for (const [path, v] of Object.entries(op.set ?? {})) {
        const parts = path.split("/"), by = (v as { $add?: number }).$add;
        if (by !== undefined) put(copy, parts, (get(copy, parts) as number) + by, "set");
        else put(copy, parts, v, key(get(copy, parts.slice(0, -1)), parts[parts.length - 1]) === null ? "add" : "set");
      }
      put(doc, op.path.split("/"), copy, "add");
    } catch { left++; }
  }
  if (Object.keys(doc).join() !== "Data") throw new Error(`the list has ${Object.keys(doc).join()}`);
  const { Data } = doc as unknown as { Data: { Bool64bitKey: { Hash: string; ResetTypeValue: number; ExtraByte?: number }[] } };
  if (Object.keys(Data).join() !== "Bool64bitKey") throw new Error(`the list's Data has ${Object.keys(Data).join()}`);
  return { marks: Data.Bool64bitKey.map((m) => ({ id: m.Hash, reset: m.ResetTypeValue, group: m.ExtraByte ?? 0 })), left };
}
/** The seed of setUp made and stored with POT_WORLD the kept world, the row Off (so no places are looked for), then the
 *  game started again with the row On: the start that finds them. */
async function firstFound(game: FakeGame, above?: Above): Promise<void> {
  setUp(game, 5);
  keepPots(game);
  game.setSetting("potsBack", false);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  await game.frames(5);
  await again(game, MARKS, () => { game.setSetting("potsBack", true); }, above);
}
/** POT_WORLD kept as the entry keeps the world it read (before the first start). */
function keepPots(game: FakeGame): void {
  const { head, parts } = cutWorld({ files: POT_WORLD, stoneLabels: null, lessonFlagged: null });
  game.seedStorage("profile", { [WORLD_KEY]: { ...head, ...worldFrom() },
    ...Object.fromEntries(parts.map((p, i) => [worldPartKey(i), p])) } as never);
}
/** What a mod laid after ours makes of the marks ours left (Longshot applies the patches in the mods' order). */
type Above = (marks: MadeMark[]) => MadeMark[];
/** The game started again, its marks `marks` (the game's own, and those of the mods before ours), served under the content
 *  module's patches and then `above`: until the stored seed's check is over and the entry is quiet. */
async function again(game: FakeGame, marks: readonly MadeMark[], before: () => void = () => {}, above: Above = (m) => m): Promise<void> {
  game.fresh();
  before();
  game.romfs.add(FLAG_FILE, served(above([...marks])));
  await game.frames(1);
  game.romfs.add(FLAG_FILE, served(above(servedMarks(game, marks).marks)));   // (read by the entry later than this: past the seed's check)
  game.enterMap(MAP_B);
  await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
  await game.frames(40);
}
/** The seed's own check, as it said it. */
const verdict = (game: FakeGame): string => game.logs.map((l) => l.text).filter((t) => t.includes("played anyway (trust") || t.startsWith("play held: The seed is not")).join(" | ");
/** The patches of the flag list's marks this start declared (every one that names the marks or a copy of them), in the
 *  order Longshot applies them: each its ops. */
const markPatches = (game: FakeGame): unknown[][] => Object.entries(game.content?.outputs ?? {}).sort(([p], [q]) => (p < q ? -1 : 1))
  .map(([, o]) => o as { target?: string; ops?: { path?: string; from?: string }[]; placements?: unknown[] })
  .filter((o) => o.target === FLAG_FILE && (o.placements || o.ops?.some((op) => /Data\/Bool64bitKey|Data\/WillowPots|\|Actors/.test(`|${op.path}|${op.from}`)))).map((o) => (o.ops ?? o.placements)!);
const declared = (game: FakeGame): string => JSON.stringify([game.content?.results, game.content?.outputs, game.content?.names]);

/** The four pots of the child's world laid to give a Deku Stick (bug 901): Goron City's ledge names the stick itself, the
 *  others drop by the game's stick table, which gives a green rupee to a child with no stick bag. */
const LEDGE = "eb4b316000a26034", BY_TABLE = ["8f48717b5bdcac43", "7e08b60d0b042ab2", "bb6c8ddb84bed531"];
const STICK = "Obj_DekuStick", OWN = "the pot's own drop";
/** A seed without pots in play (Pot shuffle Off). `before`: with the mod started again and no map entered yet. */
async function inPlayOff(game: FakeGame, before: () => void | Promise<void> = () => {}): Promise<void> {
  setUp(game, 5);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  game.fresh();
  await game.frames(1);
  await before();
  game.enterMap(MAP_B);
  await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
  await game.frames(20);
}

export default {
  "pots come back at once: the row: its approved words, On (owner, 2026-12-26), applied at a start, no part of a seed": {
    fake: true, run: async (game, assert) => {
      await game.start();
      const row = (game.manifest as unknown as { settings: { id: string; label: string; help: string; default: unknown; group: string; restart?: boolean }[] }).settings.find((s) => s.id === "potsBack");
      if (!row) throw new Error("no row potsBack in mod.toml");
      assert.equal(row.label, "Pots come back at once");
      assert.equal(row.help, "On: broken pots are whole again as soon as you leave the area. Off: they come back after about a day in the game. Moves no item.");
      assert.equal(row.default, true, "for a new player, and for one who had the mod and never touched the row");
      assert.equal(row.group, "Comfort");
      assert.equal(row.restart, true, "the content module runs again when it changes");
      assert.equal(presetRowIds().includes("potsBack"), false, "not read into a seed's settings, its Seed ID or a preset");
    },
  },

  "pots come back at once: Pot shuffle's help says when a pot comes back, with the row and without it (owner approved 2026-12-26)": {
    fake: true, run: async (game, assert) => {
      await game.start();
      const row = (game.manifest as unknown as { settings: { id: string; help: string }[] }).settings.find((s) => s.id === "potShuffle");
      assert.equal(row?.help, "Pots hold items, which fall out when they break. A few pots stay as they are: flying pots, the big Goron City pot, and some in dungeons and Ganon's Castle. "
        + "A pot comes back when you leave the area (later, with Pots come back at once off): once its item is taken, it gives a green rupee, or a Deku Stick in the four pots that always held one. Experimental.");
    },
  },

  // (On by default since 0.0.4, owner 2026-12-26. The first start of all makes the seed and asks for the restart every new
  //  seed needs; the pots' places are found beside it, so the first start that is played has them)
  "pots come back at once: a new player who never touches the row: at the first start that is played, nothing more asked or said than with the row Off": {
    fake: true, timeout: 12000, run: async (game, assert) => {
      const said: string[][] = [];
      // (the row never set, so nothing is stored of it: Longshot gives the default and writes none; then the row Off)
      for (const off of [false, true]) {
        game.fresh();
        setUp(game, 5);
        keepPots(game);
        for (const row of [...Array.from({ length: PARTS }, (_, k) => `plan${k}`), "potPlaces", "potPlaces2"]) game.setSetting(row, "");
        if (off) game.setSetting("potsBack", false);
        const seen = new Set<string>(), look = (): void => { for (const t of game.ui.tree()) if (t.modId === "engine:notices" || t.modId === OUR_ID) { const x = game.ui.text(t.node).trim(); if (x) seen.add(x); } };
        game.romfs.add(FLAG_FILE, served(MARKS));
        await game.start();
        game.enterMap(MAP_A);
        for (let k = 0; k < 600 && !game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)); k++) { await game.frames(5); look(); }
        for (let k = 0; k < 40; k++) { await game.frames(5); look(); }
        assert.equal(game.setting("potsBack"), !off, "nothing stored: the default, On");
        assert.equal(markPatches(game).length, 0, "the start that makes the seed");
        assert.equal(String(game.setting("potPlaces")).length > 10, !off, potLines(game));
        await again(game, MARKS);
        for (let k = 0; k < 40; k++) { await game.frames(5); look(); }
        assert.equal(markPatches(game).length, off ? 0 : back.POTS_PATCHES, "the first start that is played");
        assert.deepEqual(servedMarks(game, MARKS).marks, off ? sortedMarks(MARKS) : wiped(sortedMarks(MARKS), SLOW_POTS));
        assert.deepEqual(backLines(game), off ? [] : ["pots come back at once: 3 of 3 pots"]);
        assert.equal(game.paused, false);
        said.push([...seen].sort());
      }
      assert.deepEqual(said[0], said[1], "the same words on the screen");
      assert.ok(said[0].length > 0, "some were seen");
    },
  },
  "pots come back at once: a player with a seed who never touched the row, the mod updated: the seed as it was, no word, quietly from the second start; one who chose Off keeps it": {
    fake: true, timeout: 12000, run: async (game, assert) => {
      setUp(game, 5);
      keepPots(game);
      // (the row is never set, so nothing is stored of it, as after a version whose default was Off)
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      await game.frames(200);
      const stored = (): string => JSON.stringify([...Array.from({ length: PARTS }, (_, k) => game.setting(`plan${k}`)), game.setting("seed")]), kept = stored();
      const nothingFound = (): void => { for (const row of back.NOTE_ROWS) game.setSetting(row, ""); };   // (nor were the pots' places: that version looked for none)
      const quiet = (what: string): void => {
        assert.equal(stored(), kept, `${what}: no new seed`);
        assert.match(verdict(game), /played anyway \(trust/, what);
        assert.equal(game.paused, false, what);
        assert.equal(game.logs.some((l) => /^new seed:|replaces seed|restart needed/.test(l.text)), false, what);
      };
      await again(game, MARKS, nothingFound);
      quiet("the first start of the new version");
      assert.equal(game.setting("potsBack"), true, "nothing stored: On");
      const first = declared(game), seedSaid = verdict(game);
      assert.match(backLines(game).join(), /^pots come back at once: not in this session: from the next start/);
      await again(game, MARKS);
      quiet("the second");
      assert.equal(verdict(game), seedSaid);
      assert.deepEqual(backLines(game), ["pots come back at once: 3 of 3 pots"]);
      for (const start of [1, 2]) {
        await again(game, MARKS, () => { if (start === 1) game.setSetting("potsBack", false); });
        quiet(`Off chosen, start ${start}`);
        assert.equal(game.setting("potsBack"), false);
        assert.equal(verdict(game), seedSaid);
        assert.equal(declared(game), first, "the first start of the new version declared what Off does, declaration for declaration");
        assert.deepEqual(backLines(game), []);
      }
    },
  },

  "pots come back at once: On, the marks of exactly the pots that come back slowly are wiped at a change of map, in patches of their own; Off nothing is declared": {
    fake: true, run: async (game, assert) => {
      await firstFound(game);   // (the places are found at this start, on this PC, by the pots' ids)
      assert.equal(markPatches(game).length, 0, "not known yet at the start that finds them");
      const plain = declared(game), n = game.content!.results.length;
      await again(game, MARKS);
      assert.ok(markPatches(game).length > 0, `patches of their own: ${potLines(game)}`);
      assert.deepEqual(servedMarks(game, MARKS), { marks: wiped(sortedMarks(MARKS), SLOW_POTS), left: 0 }, "those three marks and nothing else of the list");
      assert.deepEqual(backLines(game), ["pots come back at once: 3 of 3 pots"]);
      assert.equal(game.content!.results.length, n + markPatches(game).length, "and no other declaration more");
      countedAsDeclared(game, assert);
      assert.equal(game.content!.problems.join(), "");
      await again(game, MARKS, () => { game.setSetting("potsBack", false); });
      assert.equal(declared(game), plain, "Off, the places known: declaration for declaration as without them");
      assert.deepEqual(backLines(game), [], "and nothing read or said");
      countedAsDeclared(game, assert);
    },
  },

  "pots come back at once: marks another mod adds, before, between and after the pots', with a group or none, are never changed; the pots' are, at the very next start": {
    fake: true, run: async (game, assert) => {
      await firstFound(game);
      await again(game, MARKS);
      const seedSaid = verdict(game), note = String(game.setting("potPlaces"));
      assert.ok(seedSaid.includes("played anyway"), "(the fake game shows no content: trust)");
      // (a heart's or a token's mark wiped at every map would bring it back. A mark right before each pot's, and one right
      //  after it: each alone, and all of them)
      const near = SLOW_POTS.flatMap((h) => [-1, 1].map((d) => h.slice(0, 8) + (parseInt(h.slice(8), 16) + d).toString(16).padStart(8, "0"))).filter((h) => !MARKS.some((m) => m.id === h));
      const added = ["0000000000000001", "00000000000000ff", ...near, "ffffffffffffff00"].map((id) => ({ id, reset: 24 }));
      assert.ok(near.length >= 4, "some of them between two pots");
      for (const group of [0, 7]) for (const more of [...added.map((m) => [m]), added]) {
        const list = [...MARKS.filter((m) => !more.some((x) => x.id === m.id)), ...more.map((m) => ({ ...m, group }))], when = `${more.map((m) => m.id).join()} with group ${group}`;
        assert.deepEqual(servedMarks(game, list), { marks: wiped(sortedMarks(list), SLOW_POTS), left: 0 }, when);
      }
      const list = [...MARKS, ...added.filter((m) => !MARKS.some((x) => x.id === m.id)).map((m) => ({ ...m, group: 7 }))];
      await again(game, list);
      assert.deepEqual(servedMarks(game, list), { marks: wiped(sortedMarks(list), SLOW_POTS), left: 0 });
      assert.deepEqual(backLines(game), ["pots come back at once: 3 of 3 pots"]);
      assert.equal(String(game.setting("potPlaces")), note);
      assert.equal(verdict(game), seedSaid, "the seed's check says what it said");
      assert.equal(game.paused, false);
    },
  },

  "pots come back at once: a mod laid after ours that adds a mark between the pots': the pots' marks and no others, at every start": {
    fake: true, run: async (game, assert) => {
      const extra = { id: "0000000000000001", reset: 24, group: 7 }, above: Above = (m) => [extra, ...m];
      await firstFound(game, above);
      for (const start of [1, 2, 3]) {
        await again(game, MARKS, () => {}, above);
        assert.deepEqual(servedMarks(game, MARKS), { marks: wiped(sortedMarks(MARKS), SLOW_POTS), left: 0 }, `start ${start}`);
        assert.deepEqual(backLines(game), ["pots come back at once: 3 of 3 pots"], `start ${start}`);
      }
    },
  },

  // (what a start found amiss is never for good: a mod's doing goes with that mod, with nothing for the player to undo)
  "pots come back at once: some of the pots' marks put back by another mod: said at every start, the other pots are done, and all of them at the first start without that mod": {
    fake: true, run: async (game, assert) => {
      const above: Above = (m) => m.map((x) => (x.id === SLOW_POTS[1] ? { ...x, reset: SLOW } : x));
      await firstFound(game);
      const note = String(game.setting("potPlaces"));
      for (const start of [1, 2, 3]) {
        await again(game, MARKS, () => {}, above);
        assert.deepEqual(servedMarks(game, MARKS), { marks: wiped(sortedMarks(MARKS), SLOW_POTS), left: 0 }, `start ${start}: declared as ever`);
        assert.equal(backLines(game).length, 1, `start ${start}: ${potLines(game)}`);
        assert.match(backLines(game)[0], /2 of 3 pots/, `start ${start}`);
        assert.equal(String(game.setting("potPlaces")), note);
        assert.equal(game.paused, false);
        assert.ok(verdict(game).includes("played anyway"), "the seed is played");
      }
      await again(game, MARKS);
      assert.deepEqual(backLines(game), ["pots come back at once: 3 of 3 pots"], "that mod gone");
    },
  },

  "pots come back at once: another thing's mark at 89 that was not so without our patches: the next start declares nothing and looks again, and the one after works, that mod there or gone": {
    fake: true, timeout: 12000, run: async (game, assert) => {
      const thing = MARKS.find((y) => !SLOW_POTS.includes(y.id))!.id, above: Above = (m) => m.map((x) => (x.id === thing ? { ...x, reset: AT_ONCE } : x));
      for (const stays of [true, false]) {
        const what = stays ? "the mod stays" : "the mod goes", then: Above | undefined = stays ? above : undefined;
        game.fresh();
        game.setSetting("potsBack", false);
        for (const row of ["potPlaces", "potPlaces2", ...Array.from({ length: PARTS }, (_, k) => `plan${k}`)]) game.setSetting(row, "");
        await firstFound(game);
        await again(game, MARKS, () => {}, above);
        assert.equal(backLines(game).length, 1, `${what}: ${potLines(game)}`);
        assert.match(backLines(game)[0], /3 of 3 pots and 1 other things/, what);
        assert.equal(game.paused, false);
        await again(game, MARKS, () => {}, then);
        assert.equal(markPatches(game).length, 0, `${what}: nothing declared`);
        assert.equal(backLines(game).length, 1, potLines(game));
        assert.match(backLines(game)[0], /^pots come back at once: not in this session: from the next start \(3 of the maps' /, what);
        assert.ok(verdict(game).includes("played anyway"), "the seed is played");
        for (const start of [1, 2]) {
          await again(game, MARKS, () => {}, then);
          assert.deepEqual(servedMarks(game, MARKS), { marks: wiped(sortedMarks(MARKS), SLOW_POTS), left: 0 }, `${what}, start ${start}`);
          assert.deepEqual(backLines(game), ["pots come back at once: 3 of 3 pots"], `${what}, start ${start}`);
        }
        await again(game, MARKS);
        assert.deepEqual(backLines(game), ["pots come back at once: 3 of 3 pots"], `${what}, and none at last`);
      }
    },
  },

  // (so only our own patches can be its cause: were one start in two to declare them, it would come back for ever)
  "pots come back at once: another thing's mark at 89 at the starts that declare, and only those: after one clean recount stopped for good, until the row is Off for a start, or the list is another file": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const thing = MARKS.find((y) => !SLOW_POTS.includes(y.id))!.id;
      const above: Above = (m) => (m.some((x) => SLOW_POTS.includes(x.id) && x.reset === AT_ONCE) ? m.map((x) => (x.id === thing ? { ...x, reset: AT_ONCE } : x)) : m);
      const gone: Above = (m) => m;   // (that cause away)
      const start = async (what: string, patches: number, said: RegExp | null, with_: Above = above, before: () => void = () => {}): Promise<void> => {
        await again(game, MARKS, before, with_);
        assert.equal(markPatches(game).length, patches, `${what}: ${potLines(game)}`);
        assert.equal(backLines(game).length, said ? 1 : 0, `${what}: ${potLines(game)}`);
        if (said) assert.match(backLines(game)[0], said, what);
        assert.equal(game.paused, false);
        assert.ok(verdict(game).includes("played anyway"), "the seed is played");
      };
      const once = /stopped for the next start, .*3 of 3 pots and 1 other things/, later = /not in this session: from the next start/, stays = /not in this session: stopped/, works = /: 3 of 3 pots$/;
      await firstFound(game);
      await start("the first", 3, once);
      await start("the recount", 0, later);
      await start("again, after a clean recount", 3, /stopped until .*3 of 3 pots and 1 other things/);
      const note = String(game.setting("potPlaces"));
      for (const k of [1, 2, 3, 4]) await start(`stopped, ${k}`, 0, stays);
      assert.equal(String(game.setting("potPlaces")), note);
      // (Off and On with no start between them: still stopped)
      await start("Off and On", 0, stays, above, () => { game.setSetting("potsBack", false); game.setSetting("potsBack", true); });
      // (its cause gone, and the player tries again)
      await start("Off", 0, null, gone, () => { game.setSetting("potsBack", false); });
      await start("On again", 0, later, gone, () => { game.setSetting("potsBack", true); });
      await start("and it works", 3, works, gone);
      // (one that comes after a good start is a first one again: another mod's, most likely)
      await start("a later one", 3, once);
      await start("its recount", 0, later);
      await start("a good start", 3, works, gone);
      await start("one after a good start", 3, once);
      // (the stop is of one list file)
      await start("stopped in another file", 0, later, gone, () => { game.setSetting("potPlaces", note.replace(".110.", ".109.")); });
    },
  },

  "pots come back at once: a start whose list has none of the marks changed (no plan to declare beside, a list another mod serves whole) says so, and the next one works": {
    fake: true, run: async (game, assert) => {
      await firstFound(game);
      const note = String(game.setting("potPlaces"));
      await again(game, MARKS, () => {}, () => [...MARKS]);
      assert.deepEqual(backLines(game), ["pots come back at once: not in this session: none of the 3 pots' marks is changed"]);
      assert.equal(String(game.setting("potPlaces")), note, "not stopped");
      await again(game, MARKS);
      assert.deepEqual(backLines(game), ["pots come back at once: 3 of 3 pots"]);
    },
  },

  // (the content module's own count of its patches, patched.ts: with 98 or 99 before ours their numbers go from two digits
  //  to three, and Longshot's order is not the order declared. The plan's chests are one patch a map file: some more here)
  "pots come back at once: declared after 98 and after 99 other patches, they still do their work: the content module knows their numbers": {
    fake: true, timeout: 12000, run: async (game, assert) => {
      await firstFound(game);
      const kept = Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? "")), plan = fromParts(kept)!;
      const numbers = (): number[] => Object.keys(game.content!.outputs).map((n) => Number(/^patches\/patch-(\d+)\.json$/.exec(n)?.[1] ?? -1)).filter((n) => n >= 0);
      const start = async (more: number): Promise<number> => {
        const F = [...plan.F, ...Array.from({ length: more }, (_, k) => `Banc/Made/Made${k}_Static.bcett.byml.zs`)];
        const c = [...plan.c, ...Array.from({ length: more }, (_, k) => [plan.F.length + k, H(0x5000 + k), 0, 1] as const)];
        const parts = toParts({ ...plan, F, c } as never);
        game.fresh();
        for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
        game.romfs.add(FLAG_FILE, served(MARKS));
        await game.frames(1);
        assert.equal(game.content!.error, null);
        return numbers().length;   // (all of them, our three the last)
      };
      const few = await start(0);
      assert.ok(few > 3 && few < 98, `${few} patches`);
      for (const before of [98, 99]) {
        assert.equal(await start(before + 3 - few), before + 3);
        assert.equal(Math.max(...numbers()), before + 2);
        assert.deepEqual(servedMarks(game, MARKS), { marks: wiped(sortedMarks(MARKS), SLOW_POTS), left: 0 }, `after ${before} others`);
      }
    },
  },

  "pots come back at once: a patch of theirs Longshot refuses costs only this setting: said, the others keep their numbers, no mark changed": {
    run: async (_game, assert) => {
      const marks = { file: FLAG_FILE, ids: [H(1), H(2)] };
      for (let bad = 0; bad < 3; bad++) {
        const took: unknown[] = [];
        let asked = 0;
        const said = back.declarePots(marks, 98, (p) => { if (asked++ === bad) throw new Error("content.patch(): refused here"); took.push(p); });
        assert.match(String(said.refused), /refused here/, `the ${bad + 1}. refused`);
        assert.equal(took.length, 3, "one that does nothing stands in its place");
        assert.equal(said.declared, 3);
      }
      const all = back.declarePots(marks, 98, () => { throw new Error("no more"); });
      assert.deepEqual([all.declared, all.refused], [0, "no more"], "and nothing thrown");
      const good = back.declarePots(marks, 98, () => {});
      assert.deepEqual([good.declared, good.refused], [3, null]);
    },
  },

  // (each of the three refused, whatever their numbers: the list the game is served is its own, with no copy beside it.
  //  The same through the content module itself: tools/declaration_limit_check.mjs)
  "pots come back at once: whichever patch of theirs Longshot refuses, the served list is the game's own to the letter, with nothing left in it": {
    run: async (_game, assert) => {
      for (const first of [0, 8, 9, 98, 99, 998, 999]) for (let bad = 0; bad < 3; bad++) {
        const took: { ops?: unknown[]; placements?: unknown[] }[] = [];
        let asked = 0;
        back.declarePots({ file: FLAG_FILE, ids: SLOW_POTS } as never, first, (p) => { if (asked++ === bad) throw new Error("refused here"); took.push(p as never); });
        const named = took.map((p, k) => [`patch-${first + k}.json`, (p.ops ?? p.placements)!] as const).sort(([p], [q]) => (p < q ? -1 : 1));
        assert.deepEqual(patchedMarks(named.map(([, ops]) => ops), MARKS).marks, sortedMarks(MARKS), `from ${first}, the ${bad + 1}. refused`);
      }
    },
  },

  // (then the later ones get other numbers, so other places. Not here: the last of the three and what stands in for it,
  //  where there is no later one. Longshot refuses so only past its limit, which content.ts keeps room for)
  "pots come back at once: a patch of theirs and what stands in for it both refused, the later ones taken: the served list is the game's own": {
    run: async (_game, assert) => {
      for (const first of [0, 8, 9, 98, 99, 998, 999]) for (let bad = 0; bad < 2; bad++) {
        const took: { ops?: unknown[]; placements?: unknown[] }[] = [];
        let asked = 0;
        const said = back.declarePots({ file: FLAG_FILE, ids: SLOW_POTS } as never, first, (p) => { if ([bad, bad + 1].includes(asked++)) throw new Error("refused here"); took.push(p as never); });
        assert.equal(said.refused, "refused here");
        assert.equal(said.declared, took.length);
        const named = took.map((p, k) => [`patch-${first + k}.json`, (p.ops ?? p.placements)!] as const).sort(([p], [q]) => (p < q ? -1 : 1));
        assert.deepEqual(patchedMarks(named.map(([, ops]) => ops), MARKS).marks, sortedMarks(MARKS), `from ${first}, the ${bad + 1}. and its stand-in refused`);
      }
    },
  },

  // (Longshot names the patches patch-<k>.json, k a number without zeros before it, and sorts the names as text)
  "pots come back at once: whatever number the first of its patches gets, their names' order is the order they need": {
    run: async (_game, assert) => {
      const marks = { file: FLAG_FILE, ids: [H(1), H(2)] }, plain = JSON.stringify(back.potsBackPatches(marks, 0));
      for (let first = 0; first < 1024; first++) {
        const named = back.potsBackPatches(marks, first).map((p, k) => [`patch-${first + k}.json`, p] as const);
        assert.equal(JSON.stringify(named.sort(([p], [q]) => (p < q ? -1 : 1)).map(([, p]) => p)), plain, `from ${first}`);
      }
    },
  },

  "pots come back at once: every start it does not work in says so once in the log, and why": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);   // (no world kept)
      game.setSetting("potsBack", false);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      for (const start of [1, 2]) {
        await again(game, MARKS, () => { game.setSetting("potsBack", true); });
        assert.equal(backLines(game).length, 1, `start ${start}: ${potLines(game)}`);
        assert.match(backLines(game)[0], /^pots come back at once: not in this session: the game's maps are not kept/);
        assert.equal(String(game.setting("potPlaces")), "");
        assert.ok(verdict(game).includes("played anyway"), "the seed is played");
      }
    },
  },

  // (Longshot cuts a callback at 50 ms, uncatchably: the work goes to the next frame between two steps once SLICE_MS of
  //  the frame ran, shops.ts slicer, which the entry uses. The limit is on this PC's clock, with room: tools/clock_tests.json)
  "pots come back at once: the search and the read-back of a list as long as the game's: no frame of them over the slice": {
    run: async (_game, assert) => {
      const hex = (n: number): string => n.toString(16).padStart(8, "0");
      const id = (k: number): string => hex(Math.imul(k + 1, 2654435761) >>> 0) + hex(Math.imul(k + 7, 40503) >>> 0);
      const marks = Array.from({ length: 11657 }, (_, k) => ({ id: id(k), reset: k % 21 === 0 ? SLOW : 24, group: k % 21 === 0 ? 1 + k % 200 : 0 }));
      const bytes = served(marks).buffer as ArrayBuffer, pots = marks.filter((_, k) => k % 21 === 0).map((m) => m.id);
      const numbered = served(wiped(marks, pots)).buffer as ArrayBuffer;
      let steps = 0, last = Date.now(), longest = 0;
      const frame = (): void => { longest = Math.max(longest, Date.now() - last); last = Date.now(); };
      const s = slicer({ wait: async () => { frame(); } }), step = (): Promise<void> => { steps++; return s.step(); };
      const t = Date.now(), found = await back.findPotMarks(FLAG_FILE, bytes, pots, step), ms = Date.now() - t;
      frame();
      assert.deepEqual(found!.ids, [...pots].sort());
      assert.equal(steps, pots.length + 1 + Math.ceil(marks.length / 64), "a step a pot, and one 64 marks for the others at 89");
      const rows = back.marksNote("0".repeat(8), found!)!;
      assert.ok(rows.length === 2 && rows.every((x) => x.length <= 4096), rows.map((x) => x.length).join());
      assert.deepEqual(back.readNote("0".repeat(8), rows), { file: FLAG_FILE, marks: found });
      steps = 0;
      last = Date.now();
      const t2 = Date.now(), r = await back.readBack(bytes, found!.ids, step), ms2 = Date.now() - t2;
      frame();
      assert.deepEqual([r.held, r.others], [0, 0]);
      assert.equal(steps, Math.ceil(marks.length / 64), "a step 64 marks");
      assert.deepEqual(await back.readBack(numbered, pots, step), { held: pots.length, others: 0 });
      assert.deepEqual(await back.readBack(numbered, pots.slice(5), step), { held: pots.length - 5, others: 5 });
      const patch = Math.max(...back.potsBackPatches(found!, 0).map((x) => JSON.stringify(x).length));
      assert.ok(patch < 60000, `${patch} bytes: a declaration holds 64 KB`);
      log.info(`[clock] ${pots.length} pots among ${marks.length} marks: found in ${ms} ms, read back in ${ms2} ms, the longest frame ${longest} ms (limit ${SLICE_MS + 12}); the biggest patch ${patch} bytes`);
      assert.ok(longest <= SLICE_MS + 12, `[clock] no frame's work over the slice: the longest ${longest} ms (SLICE_MS ${SLICE_MS})`);
    },
  },

  "pots come back at once: a broken or foreign note of the places declares nothing, and the seed is played": {
    fake: true, run: async (game, assert) => {
      await firstFound(game);
      const good = String(game.setting("potPlaces"));
      assert.ok(good.length > 10, `the places kept: "${good}"`);
      for (const bad of ["x", good.slice(0, -1) + "!", good.replace(/^[^|]*\|[^|]*/, (h) => h + "0"), good + "0"]) {
        await again(game, MARKS, () => { game.setSetting("potPlaces", bad); });
        assert.equal(markPatches(game).length, 0, bad);
        assert.equal(game.content!.error, null, bad);
        assert.equal(String(game.setting("potPlaces")), good, `found again: ${bad}`);
      }
    },
  },

  "pots come back at once: On, a new seed has the places for its first start; Off nothing is looked for or kept; its plan is the same either way": {
    fake: true, run: async (game, assert) => {
      const plans: string[] = [];
      for (const on of [false, true]) {
        game.fresh();
        setUp(game, 5);
        keepPots(game);
        for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, "");
        game.setSetting("potPlaces", "");
        game.setSetting("potsBack", on);
        game.romfs.add(FLAG_FILE, served(MARKS));
        await game.start();
        game.enterMap(MAP_A);
        await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
        await game.frames(40);
        assert.equal(String(game.setting("potPlaces")).length > 10, on, `On ${on}: ${potLines(game)}`);
        assert.equal(backLines(game).length, on ? 1 : 0, potLines(game));
        plans.push(Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? "")).join("|"));
        if (on) continue;
        game.setSetting("potsBack", true);   // (turned On in the middle of a session: found for the next start)
        await game.frames(40);
        assert.ok(String(game.setting("potPlaces")).length > 10, potLines(game));
        assert.equal(backLines(game).length, 1, potLines(game));
      }
      assert.ok(plans[0].length > 100);
      assert.equal(plans[1], plans[0], "the seed's plan, its stamp in it, to the letter");
    },
  },

  "pots come back at once, with Pot shuffle: a taken pot gives a green rupee, one left lying its item once, one not broken its item, over a change of map, a load and a death": {
    fake: true, run: async (game, assert) => {
      // (a model of the game's side, as its code reads: a broken pot's mark is wiped at a change of map when its number has
      //  the 1; a load brings the save's marks back and wipes none. The numbers are the marks' under this start's patch,
      //  so without the setting's patch the pots stay broken here. Not seen in the game)
      const own: MadeMark[] = [1, 3, 7].map((k) => ({ id: H(k), reset: SLOW, group: 2 }));
      const seed = await inPlay(game, 0, (g) => { g.setSetting("potsBack", true); g.setSetting("potPlaces", back.marksNote(FP, { file: FLAG_FILE, ids: own.map((m) => m.id), others: 0 })![0]); });
      const number = new Map(servedMarks(game, own).marks.map((m) => [m.id, m.reset] as const));
      let broken = new Set<string>();
      const breaks = (h: string): void => { assert.equal(broken.has(h), false, `${h} is whole, to be broken`); broken.add(h); game.checkPlace(h, { resets: true }); };
      const goTo = (map: string): void => { broken = new Set([...broken].filter((h) => !(number.get(h)! & 1))); game.enterMap(map); };
      const pick = game.dropFor(H(7), "Obj_Rupee_Green"), said = (): string => potLines(game);
      const got = (): string[] => game.grants.filter((g) => /^Item_(Hook|Long)shot$/.test(g.item)).map((g) => String(g.key)).sort();
      game.saveGame(3);   // (no pot broken in it: the only way to a mark at 0 in the fake game, below)
      await game.frames(2);
      game.saveGame(1);
      await game.frames(2);
      // H(7) broken and taken; H(3) broken, its item left lying; H(1) not broken
      breaks(H(7));
      await game.frames(2);
      game.takeItem(pick, 1, "pickedUp");
      await game.frames(140);
      breaks(H(3));
      await game.frames(2);
      const all = (when: string): void => {
        assert.equal(game.dropFor(H(7), pick), "Obj_Rupee_Green", `${when}: the taken pot: ${said()}`);
        assert.equal(game.dropFor(H(3), "Obj_Rupee_Green"), pick, `${when}: the pot whose item was left lying`);
        assert.equal(game.dropFor(H(1), "Obj_Rupee_Green"), "Obj_DekuNut", `${when}: the pot not broken`);
      };
      goTo(MAP_A);   // (the area left: with the setting on, the pots are whole again)
      await game.frames(5);
      all("after a change of map");
      goTo(MAP_B);
      await game.frames(5);
      // H(3), whole again, broken again: its item is taken now, and given once
      breaks(H(3));
      await game.frames(2);
      game.takeItem(pick, 1, "pickedUp");
      await game.frames(140);
      assert.deepEqual(got(), [potKey(seed, H(3)), potKey(seed, H(7))], said());
      assert.equal(game.dropFor(H(3), pick), "Obj_Rupee_Green", "done now");
      // the taken pots, whole again and broken again: a green rupee falls, and nothing more is given. (The fake game never
      //  wipes a mark, so these breaks are not told to the mod; at the end one is)
      goTo(MAP_A);
      await game.frames(5);
      for (const h of [H(7), H(3)]) breaks(h);
      await game.frames(140);
      assert.equal(got().length, 2, said());
      // a death (the save from before is loaded again): Longshot gives the two again, once, and both pots are done
      game.loadSlot(1);
      broken = new Set();   // (that save had none broken)
      await game.frames(140);
      assert.deepEqual([...new Set(got())], [potKey(seed, H(3)), potKey(seed, H(7))], said());
      assert.equal(game.dropFor(H(7), pick), "Obj_Rupee_Green");
      assert.equal(game.dropFor(H(3), pick), "Obj_Rupee_Green");
      assert.equal(game.dropFor(H(1), "Obj_Rupee_Green"), "Obj_DekuNut", "never broken: its item still in it");
      // a save and a load of it: the record is the save's
      breaks(H(7));
      const saved = new Set(broken);
      game.saveGame(2);
      await game.frames(2);
      game.loadSlot(2);
      broken = new Set(saved);   // (still broken after the load, whole once the area is left)
      await game.frames(140);
      goTo(MAP_B);
      await game.frames(5);
      breaks(H(7));
      await game.frames(140);
      assert.deepEqual([...new Set(got())], [potKey(seed, H(3)), potKey(seed, H(7))], said());
      assert.equal(game.dropFor(H(7), pick), "Obj_Rupee_Green");
      assert.equal(game.dropFor(H(3), pick), "Obj_Rupee_Green");
      assert.equal(game.dropFor(H(1), "Obj_Rupee_Green"), "Obj_DekuNut");
      // the same pot broken twice, both breaks TOLD to the mod. Its mark is wiped here by loading slot 3 (no pot broken) with
      //  this save's record put in it, then a change of map: the game wipes it at the change of map itself
      const twice = `pots: ${H(7)} broken again: its item was given, a take after it pays no pot`;
      const told = (): number => game.logs.filter((l) => l.text === twice).length;
      game.seedStorage("save", game.storedData("save")! as never, { slot: 3 });
      game.loadSlot(3);
      broken = new Set();
      await game.frames(140);
      goTo(MAP_A);
      await game.frames(5);
      const paid = got().length, heard = told();
      breaks(H(7));
      await game.frames(140);
      assert.equal(told(), heard + 1, `the second break is heard: ${said()}`);
      assert.equal(got().length, paid, "and gives nothing more");
      assert.equal(game.dropFor(H(7), pick), "Obj_Rupee_Green");
      if (number.get(H(7)) !== AT_ONCE) throw new Error("(this start's patches did not make the pot come back)");
    },
  },

  "first stick (bug 901): with no stick bag the three pots of the stick table give the stick itself, from before the first map; with a bag, the game's own drop": {
    fake: true, run: async (game, assert) => {
      const drops = (): string[] => BY_TABLE.map((id) => game.dropFor(id, OWN));
      const all = (drop: string): string[] => BY_TABLE.map(() => drop);
      await inPlayOff(game, () => assert.deepEqual(drops(), all(STICK), "before the first map is loaded: a pot takes its drop as it is made"));
      assert.deepEqual(drops(), all(STICK), "a child who never held a stick");
      assert.equal(game.dropFor(LEDGE, OWN), OWN, "the ledge's pot names the stick itself: left alone");
      game.saveGame(1);
      await game.frames(2);
      // (each bag alone: with one, the table gives a stick where there is room and a green rupee where there is none)
      for (const bag of ["Item_StickBag_Small", "Item_StickBag_Medium", "Item_StickBag_Large"]) {
        game.setHeld(bag, 1);
        await game.frames(20);
        assert.deepEqual(drops(), all(OWN), `${bag}: as the game has it, a full bag's green rupee too`);
        game.setHeld(bag, 0);
        await game.frames(20);
        assert.deepEqual(drops(), all(STICK), `no ${bag} any more`);
      }
      // a load: a save with the bag, and one from before it, each right at its first frame
      game.setHeld("Item_StickBag_Small", 1);
      await game.frames(20);
      game.saveGame(2);
      await game.frames(2);
      game.setHeld("Item_StickBag_Small", 0);
      game.loadSlot(1);
      await game.frames(1);
      assert.deepEqual(drops(), all(STICK), "the save from before the bag");
      game.setHeld("Item_StickBag_Small", 1);
      game.loadSlot(2);
      await game.frames(1);
      assert.deepEqual(drops(), all(OWN), "the save with the bag");
    },
  },

  "first stick (bug 901): nothing of it in a game with no seed in play, nor in another seed's save": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      for (const id of BY_TABLE) assert.equal(game.dropFor(id, OWN), OWN, "no seed played yet");
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      await game.frames(20);
      for (const id of BY_TABLE) assert.equal(game.dropFor(id, OWN), STICK, "the seed's");
      game.saveGame(1);
      await game.frames(2);
      const data = { ...game.storedData("save")! } as Record<string, unknown>;
      const mine = data.seedOf as { seed: string };
      data.seedOf = { seed: mine.seed.slice(0, mine.seed.indexOf("|")) + "|other-settings" };
      game.seedStorage("save", data as never, { slot: 3 });
      game.loadSlot(3);
      await game.frames(30);
      for (const id of BY_TABLE) assert.equal(game.dropFor(id, OWN), OWN, "another seed's save");
    },
  },

  "first stick (bug 901), with Pot shuffle: a stick pot that holds an item of the seed gives that item, with and without a stick bag": {
    fake: true, run: async (game, assert) => {
      await inPlay(game, 0, undefined, [[BY_TABLE[0], "Item_Hookshot"], [BY_TABLE[1], "TBox_Rupee_Blue"], [LEDGE, "TBox_DekuNutBundle"]]);
      const right = (when: string): void => {
        assert.match(game.dropFor(BY_TABLE[0], OWN), /_Pot0$/, when);
        assert.equal(game.dropFor(BY_TABLE[1], OWN), "Obj_Rupee_Blue", when);
        assert.equal(game.dropFor(LEDGE, OWN), "Obj_DekuNut", when);
      };
      await game.frames(20);
      right("no bag");
      assert.equal(game.dropFor(BY_TABLE[2], OWN), STICK, "a stick pot the seed gives nothing: as with Pot shuffle Off");
      game.setHeld("Item_StickBag_Small", 1);
      await game.frames(20);
      right("a bag");
      assert.equal(game.dropFor(BY_TABLE[2], OWN), OWN);
      game.setHeld("Item_StickBag_Small", 0);
      await game.frames(20);
      right("no bag again");
    },
  },

  "stick pots with Pot shuffle: once the item is taken the pot gives a stick again, any other pot the green rupee; an item not taken is neither hidden nor doubled": {
    fake: true, run: async (game, assert) => {
      const [taken, lying, fell] = BY_TABLE;
      const seed = await inPlay(game, 0, undefined, [[taken, "Item_Hookshot"], [lying, "Item_Token_Gold"], [fell, "TBox_Rupee_Blue"], [LEDGE, "Item_Hookshot"]]);
      const pick = game.dropFor(LEDGE, OWN);
      const token = game.dropFor(lying, OWN);
      assert.match(pick, /_Pot0$/);
      assert.match(token, /_Pot1$/);
      const take = async (id: string, what = pick): Promise<void> => {
        game.checkPlace(id, { resets: true });
        await game.frames(2);
        game.takeItem(what, 1, "pickedUp");
        await game.frames(140);
      };
      const keys = (): string[] => game.grants.map((g) => String(g.key)).filter((k) => k.startsWith("pot:")).sort();
      const now = (): string[] => [taken, LEDGE, fell, lying, H(3)].map((id) => game.dropFor(id, OWN));
      await game.frames(20);
      game.saveGame(1);   // (nothing taken yet)
      await game.frames(2);
      const untouched = [pick, pick, "Obj_Rupee_Blue", token, pick];
      assert.deepEqual(now(), untouched);
      await take(taken);
      await take(LEDGE);
      game.checkPlace(fell, { resets: true });    // (a rupee: done as it falls)
      game.checkPlace(lying, { resets: true });   // (broken, its item left lying)
      await game.frames(20);
      game.checkPlace(H(1), { resets: true });
      await game.frames(20);
      const given = [potKey(seed, taken), potKey(seed, LEDGE)].sort();
      assert.deepEqual(keys(), given);
      // no stick bag: the stick itself from the two of the table; the ledge's own drop is the stick
      assert.deepEqual(now(), [STICK, OWN, STICK, token, pick], "no stick bag");
      assert.equal(game.dropFor(H(1), OWN), POT_DONE_DROP, "any other pot: the green rupee as before");
      game.setHeld("Item_StickBag_Small", 1);
      await game.frames(20);
      assert.deepEqual(now(), [OWN, OWN, OWN, token, pick], "a stick bag: each as the game has it");
      // (a full bag, and an adult: no rule of ours either way. What the game's table then drops only the game can show)
      game.setHeld("Item_DekuStick", 10);
      game.setMost("Item_DekuStick", 10);
      await game.frames(20);
      assert.deepEqual(now(), [OWN, OWN, OWN, token, pick], "a full stick bag");
      game.enterMap("GoronCity_Adult", { age: "adult" });
      await game.frames(20);
      assert.deepEqual(now(), [OWN, OWN, OWN, token, pick], "an adult with a full bag");
      game.setHeld("Item_StickBag_Small", 0);
      await game.frames(20);
      assert.deepEqual(now(), [STICK, OWN, STICK, token, pick], "an adult with no bag: the ledge's pot is left alone, as for a child");
      game.setHeld("Item_StickBag_Small", 1);
      game.enterMap(MAP_B, { age: "child" });
      await game.frames(20);
      // out and back, saved and loaded: the same
      game.enterMap(MAP_A);
      await game.frames(20);
      game.enterMap(MAP_B);
      await game.frames(20);
      game.saveGame(2);
      await game.frames(2);
      assert.deepEqual(now(), [OWN, OWN, OWN, token, pick], "after a change of map");
      // the save from before: every item is in its pot again at the first frame (what Longshot gives again is done again)
      game.setHeld("Item_StickBag_Small", 0);
      game.loadSlot(1);
      await game.frames(1);
      assert.deepEqual(now(), untouched, "an older save: every item in its pot, nothing hidden behind a stick");
      game.loadSlot(2);
      await game.frames(1);
      assert.deepEqual(now(), [STICK, OWN, STICK, token, pick], "the later save, no bag");
      // the one left lying: its item once, then its stick
      await take(lying, token);
      assert.deepEqual([...new Set(keys())], [...given, potKey(seed, lying)].sort());
      assert.equal(game.dropFor(lying, OWN), STICK);
      // (whole again on a later visit and broken again: a stick falls, and no pot of any kind is paid by it)
      const n = keys().length;
      game.enterMap(MAP_A);
      await game.frames(5);
      assert.equal(game.dropFor(lying, OWN), STICK);
      await take(lying, STICK);
      assert.equal(keys().length, n, "given once");
      // (the save from before once more, and time to play on: the fake game gives the first two items again, not the
      //  third, whose pot has it then: no item is lost behind a stick either way)
      game.loadSlot(1);
      await game.frames(1);
      assert.deepEqual(now(), untouched, "every item in its pot again");
      await game.frames(140);
      assert.deepEqual(now(), [STICK, OWN, "Obj_Rupee_Blue", token, pick], "the two given again are done again, and give sticks; every other pot holds its item");
    },
  },

  "stick pots with Pot shuffle and Pots come back at once: a song Link knows makes one done at its break and it gives a stick from then on; a supply's the same; one left lying keeps its item; a save from before has them all": {
    fake: true, run: async (game, assert) => {
      const KNOWN = "Item_Melody_FireBolero", [song, supply, lying] = BY_TABLE;
      const own: MadeMark[] = [LEDGE, ...BY_TABLE, H(0xd)].map((id) => ({ id, reset: SLOW, group: 2 }));
      await inPlay(game, 0, (g) => { g.setSetting("potsBack", true); g.setSetting("potPlaces", back.marksNote(FP, { file: FLAG_FILE, ids: own.map((m) => m.id).sort(), others: 0 })![0]); },
        [[song, KNOWN], [LEDGE, KNOWN], [H(0xd), KNOWN], [supply, "TBox_DekuNutBundle"], [lying, "Item_Hookshot"]]);
      assert.deepEqual(servedMarks(game, own).marks.map((m) => m.reset), own.map(() => AT_ONCE), "the pots come back at each change of map");
      const now = (): string[] => [song, LEDGE, supply, lying, H(0xd)].map((id) => game.dropFor(id, OWN));
      const doneLines = (): number => game.logs.filter((l) => /^pots: [0-9a-f]{16} done \(/.test(l.text)).length;
      const before = now(), bolero = before[0], hook = before[3];
      assert.deepEqual(before, [bolero, bolero, "Obj_DekuNut", hook, bolero]);
      await game.frames(20);
      game.saveGame(1);
      await game.frames(5);
      game.setHeld(KNOWN, 1);
      game.setHeld("Item_StickBag_Small", 1);
      await game.frames(20);
      const asked = game.grants.length;
      for (const id of [song, LEDGE, supply, lying, H(0xd)]) game.checkPlace(id, { resets: true });
      await game.frames(60);
      assert.equal(doneLines(), 4, "each told done once, the one left lying not");
      const bag = [OWN, OWN, OWN, hook, POT_DONE_DROP], none = [STICK, OWN, STICK, hook, POT_DONE_DROP];
      assert.deepEqual(now(), bag, "a bag, full or not: the game's own, which looks for room itself");
      for (const map of [MAP_A, MAP_B]) {   // (whole again each time)
        game.enterMap(map);
        await game.frames(20);
        assert.deepEqual(now(), bag, "whole again after the area is left");
      }
      assert.equal(game.grants.length, asked, "nothing given for a song he knows");
      game.saveGame(2);
      await game.frames(5);
      game.setHeld("Item_StickBag_Small", 0);
      await game.frames(20);
      assert.deepEqual(now(), none, "no bag: the stick itself");
      game.loadSlot(1);
      await game.frames(1);
      assert.deepEqual(now(), before, "a save from before: every item in its pot");
      game.loadSlot(2);
      await game.frames(1);
      const after = now();
      assert.deepEqual([after[1], after[3], after[4]], [OWN, hook, POT_DONE_DROP], "the later save");
      assert.ok([after[0], after[2]].every((d) => d === OWN || d === STICK), `a stick either way: ${after.join()}`);
      game.takeItem(hook, 1, "pickedUp");
      await game.frames(140);
      assert.equal(game.dropFor(lying, OWN), STICK, "its item taken at last: a stick from then on (no bag)");
      assert.deepEqual(game.faults, []);
    },
  },

  "pots: a pot's drop by its item: a supply the game's field drop, a green, blue or red rupee the game's, anything else a pick-up": {
    run: async (_game, assert) => {
      assert.deepEqual(potDropOf(C, "TBox_DekuNutBundle"), { kind: "supply", drop: "Obj_DekuNut" });
      assert.deepEqual(potDropOf(C, "TBox_Rupee_Red"), { kind: "rupee", drop: "Obj_Rupee_Red" });
      assert.deepEqual(Object.values(POT_RUPEES), ["Obj_Rupee_Green", "Obj_Rupee_Blue", "Obj_Rupee_Red"]);
      for (const item of ["Item_Hookshot", "Item_Token_Gold", "TBox_Rupee_Purple", "Item_Bottle"])
        assert.deepEqual(potDropOf(C, item), { kind: "pickup", drop: null }, item);
      assert.equal(POT_DONE_DROP, "Obj_Rupee_Green", "a done pot's green rupee (owner's yes 2026-12-20)");
    },
  },

  "pots: no pots in the decisions (Pot shuffle Off): no facts, no plan part, no declarations, the same plan": {
    run: async (_game, assert) => {
      assert.equal(potsOf(C, { potDrops: [], owners: [] }), null);
      assert.equal(potsOf(C, { owners: [] }), null);
      const r = await planPots(null, { component: pouch, item: () => 0 });
      assert.deepEqual(r, { pt: null, lost: [] });
      assert.equal(potDeclarations(undefined), 0);
      assert.equal(dropDeclarations(undefined), 0, "no Skulltulas and no pots: nothing, as before");
      const pb = new PlanBuilder(5, "st", "pots test");
      const plan = pb.build();
      assert.ok(!("pt" in plan), "no pots' field in the plan");
      assert.deepEqual(potsByName(plan), { pickups: [], pots: [] });
    },
  },

  "pots: the facts: sorted by id, the Master Sword's stand-in and a dungeon item by Longshot's name as a Skulltula's, one kind a pick-up": {
    run: async (_game, assert) => {
      const f = potsOf(C, DECISIONS)!;
      assert.deepEqual(f.pots.map(([h]) => h), [1, 2, 3, 4, 5, 6, 7, 8].map(H));
      const by = new Map(f.pots.map(([h, i, k, d]) => [h, [i, k, d]]));
      assert.deepEqual(by.get(H(1)), ["TBox_DekuNutBundle", "supply", "Obj_DekuNut"]);
      assert.deepEqual(by.get(H(2)), ["TBox_Rupee_Blue", "rupee", "Obj_Rupee_Blue"]);
      assert.deepEqual(by.get(H(5)), ["Item_Dungeon_SmallKey_ForestTemple", "pickup", null]);
      assert.deepEqual(by.get(H(6)), ["Item_Sword_Master", "pickup", null]);
      assert.deepEqual(f.kinds.map(([i]) => i), ["Item_Dungeon_SmallKey_ForestTemple", "Item_Hookshot", "Item_Sword_Master", "Item_Token_Gold"]);
      assert.deepEqual(f.kinds.find(([i]) => i === "Item_Hookshot"), ["Item_Hookshot", false, 1.5], "progression: its scene once; its scale");
    },
  },

  "pots: one pick-up a kind of item, shared by every pot holding it: its declarations and its plan part": {
    run: async (_game, assert) => {
      const { plan } = await planned();
      const named = potsByName(plan);
      assert.deepEqual(named.pickups.map((p) => p.item), ["Item_Hookshot", "Item_Token_Gold", "Item_Dungeon_SmallKey_ForestTemple", "Item_Sword_Master"]);
      assert.deepEqual(named.pickups.map((p) => p.id), ["Pot0", "Pot1", "Pot2", "Pot3"]);
      const hook = named.pots.filter((p) => p.item === "Item_Hookshot");
      assert.deepEqual(hook.map((p) => [p.id, p.pick]), [[H(3), 0], [H(7), 0]], "both Hookshot pots share pick-up 0");
      assert.deepEqual(named.pots.filter((p) => p.pick === null).map((p) => [p.id, p.drop]),
        [[H(1), "Obj_DekuNut"], [H(2), "Obj_Rupee_Blue"], [H(8), "Obj_DekuNut"]]);
      // (a named key and the stand-in: the pouch adds the pot's pick-up itself, whose take grants the real item)
      const own = (k: number): unknown => Object.fromEntries(named.pickups[k].components.PouchContent).PouchActor;
      assert.equal(own(2), actorPath(potGameName(2)));
      assert.equal(own(3), actorPath(potGameName(3)));
      assert.equal(own(0), actorPath("Item_Hookshot"));
      assert.equal(potDeclarations(plan.pt), 4, "4 kinds, 8 pots: one declaration a kind");
      // (the token's scene tree, declared once for Skulltulas and pots: counted once though only the pots need it)
      assert.equal(dropDeclarations(undefined, plan.I, undefined, plan.pt), 1);
      const without = new PlanBuilder(5, plan.st, "pots test").build();
      // (and the game model each pick-up names, a modelOf() each name: Longshot counts those too, src/gamemodels.ts)
      assert.deepEqual(gameModels(plan, false), ["Item_Hookshot", "Item_Token_Gold", "Item_Dungeon_SmallKey", "Weapon_Sword_Master"]);
      assert.equal(declarations(plan) - declarations(without), 5 + 4, "4 pick-ups, the tree, and their 4 game models");
      // (the plan kept in parts and read back the same)
      assert.deepEqual(fromParts(toParts({ ...plan, pl: NEW_PLACEMENT }))?.pt, plan.pt);
    },
  },

  "pots: a kind whose pouch can't be read is lost (the entry refuses the seed)": {
    run: async (_game, assert) => {
      const r = await planPots(potsOf(C, DECISIONS), { component: async (a, n) => (a === "Item_Hookshot" ? null : pouch(a, n)), item: () => 0 });
      assert.equal(r.lost.length, 1);
      assert.match(r.lost[0], /^Item_Hookshot: its pouch could not be read/);
      assert.ok(!r.pt!.p.some(([h]) => h === H(3) || h === H(7)), "no pot drops a pick-up that was not made");
    },
  },

  "pots: each pot's rule gives its drop, a done pot the green rupee; pick-up names never read as a Skulltula's": {
    run: async (_game, assert) => {
      const { plan } = await planned();
      const rules = new Map(potRewards(plan, new Set([H(3), H(1)])));
      assert.equal(rules.size, 8);
      assert.equal(rules.get(H(1)), "Obj_Rupee_Green");
      assert.equal(rules.get(H(3)), "Obj_Rupee_Green");
      assert.equal(rules.get(H(7)), potGameName(0));
      assert.equal(rules.get(H(8)), "Obj_DekuNut");
      assert.equal(potPickOf(potGameName(3)), 3);
      assert.equal(potPickOf(potGameName(3, false)), 3);
      assert.equal(pickOf(potGameName(3)), null, "a pot's pick-up is no Skulltula's");
      assert.equal(potPickOf(pickupGameName(3)), null);
      assert.equal(potKey("77", H(3)), "pot:77:0000000000000003");
      assert.ok(isPotCheck({ name: "Pot" }) && !isPotCheck({ name: "Potion shop" }) && !isPotCheck({ name: "Chest" }));
    },
  },

  "pots: the done record is the seed's: another seed's or a broken one reads as none": {
    run: async (_game, assert) => {
      const text = potsDoneText("77", new Set([H(9), H(2)]));
      assert.equal(text, JSON.stringify({ seed: "77", ids: [H(2), H(9)] }));
      assert.deepEqual([...readPotsDone(text, "77")], [H(2), H(9)]);
      assert.equal(readPotsDone(text, "78").size, 0);
      assert.equal(readPotsDone("{", "77").size, 0);
      assert.equal(readPotsDone(null, "77").size, 0);
      assert.deepEqual([...readPotsDone({ seed: "77", ids: [H(1), "x", 3] }, "77")], [H(1)]);
    },
  },

  "pots: a take pays the newest pot broken of its kind (bug 603); none broken, the first not done; a new map forgets the breaks": {
    run: async (_game, assert) => {
      const done = new Set<string>();
      const owed = new PotOwed([{ id: H(1), pick: null }, { id: H(3), pick: 0 }, { id: H(7), pick: 0 }, { id: H(4), pick: 1 }], (id) => done.has(id));
      assert.equal(owed.pickOf(H(1)), null);
      assert.equal(owed.pickOf(H(9)), undefined);
      assert.equal(owed.broke(H(1)), false, "a field drop is never owed");
      assert.equal(owed.broke(H(7)), true);
      assert.equal(owed.broke(H(7)), false, "owed once");
      assert.equal(owed.broke(H(4)), true);
      assert.equal(owed.take(0), H(7), "the pot broken, not the first of the kind");
      assert.equal(owed.take(1), H(4));
      assert.equal(owed.take(0), H(3), "none owed: the first not done");
      done.add(H(3));
      assert.equal(owed.broke(H(3)), false, "a done pot that came back owes nothing");
      assert.equal(owed.take(0), null, "its take pays no other pot (H(7) not broken)");
      assert.equal(owed.take(0), H(7), "no break told: the first not done");
      done.add(H(7));
      assert.equal(owed.take(0), null, "every pot of the kind done");
      // (bug 598: a load tells the pots broken before again, first; a new pot of the kind broken after them is still paid)
      done.delete(H(7));
      owed.newMap();
      assert.equal(owed.broke(H(3)), false, "told again at the load");
      assert.equal(owed.broke(H(7)), true, "a pot not done, broken after it");
      assert.equal(owed.take(0), H(7), "the pot that owes its item is paid, not the done one");
      done.add(H(7));
      assert.equal(owed.take(0), null, "the done pot's own drop still pays none");
      // (a pot done before this map was loaded gives the green rupee: told again at a load, it takes no pick-up's pay.
      //  A new pot whose break the game did not tell is still paid)
      done.delete(H(7));
      owed.newMap();
      assert.equal(owed.broke(H(3)), false, "told again at the load");
      assert.equal(owed.take(0), H(7), "the take is a new pot's, its break not told: paid");
      // (one done in this map and broken again still has its pick-up in it: that take pays none)
      done.add(H(7));
      done.delete(H(3));
      owed.newMap();
      done.add(H(3));
      assert.equal(owed.broke(H(3)), false);
      done.delete(H(7));
      assert.equal(owed.take(0), null, "the done pot's own pick-up");
      done.add(H(7));
      // (bug 603: one broken and left lying in another room, a second broken and taken: the second is the one paid)
      done.clear();
      owed.newMap();
      owed.broke(H(3)); owed.broke(H(7));
      assert.equal(owed.take(0), H(7), "the one just broken");
      done.add(H(7));
      assert.equal(owed.take(0), H(3), "then the one left");
      owed.newMap();
      owed.broke(H(4));
      owed.newMap();
      assert.deepEqual(owed.waiting, []);
    },
  },

  "pots: a pot's item given while another save is being loaded is that save's: kept for its load, never the outgoing save's": {
    run: async (_game, assert) => {
      const g = new PotGrants();
      // (the save played: now; an older Longshot tells neither field: now, as before)
      assert.equal(g.seen(H(1), { currentSave: true, pendingPlaythroughId: null }), true);
      assert.equal(g.seen(H(1), {}), true);
      // (a load not applied yet: kept for the load of that identity, and only that one)
      assert.equal(g.seen(H(2), { currentSave: false, pendingPlaythroughId: "B" }), false);
      assert.equal(g.seen(H(3), { currentSave: false, pendingPlaythroughId: "B" }), false);
      assert.deepEqual(g.loaded("B"), [H(2), H(3)]);
      assert.deepEqual(g.loaded("B"), [], "once");
      // (superseded: another load came instead; the kept one is an older playthrough's, dropped)
      assert.equal(g.seen(H(4), { currentSave: false, pendingPlaythroughId: "C" }), false);
      assert.deepEqual(g.loaded("D"), []);
      assert.deepEqual(g.loaded("C"), [], "dropped at the other load, not kept for later");
      // (a previous playthrough's, no load pending: nothing of ours)
      assert.equal(g.seen(H(5), { currentSave: false, pendingPlaythroughId: null }), false);
      assert.deepEqual(g.loaded("E"), []);
      // (a take's pay that arrives after another save was loaded is not this save's)
      // (a pay with no take told: allowed)
      assert.equal(g.mayPay(H(6)), true);
      g.took(H(7));
      g.loaded("F");
      assert.equal(g.mayPay(H(7)), false, "taken in the save before");
      g.took(H(7));
      assert.equal(g.mayPay(H(7)), true);
    },
  },

  "pots in play (fake game): the rules, a field drop's pot done at its break, a pick-up's take paying the pot broken before it, once": {
    fake: true, run: async (game, assert) => {
      const seed = await inPlay(game);
      const said = (): string => game.logs.filter((l) => /^(pots|pick-ups): /.test(l.text)).map((l) => l.text).join(" | ");
      // (the rules, from the frame after the start: a pot's own drop replaced by its rule's)
      assert.equal(game.dropFor(H(1), "Obj_Rupee_Green"), "Obj_DekuNut", said());
      assert.equal(game.dropFor(H(2), "Obj_Rupee_Green"), "Obj_Rupee_Blue");
      assert.match(game.dropFor(H(7), "Obj_Rupee_Green"), /_Pot0$/, "a Hookshot pot drops the Hookshots' pick-up");
      assert.equal(game.dropFor(H(3), "Obj_Rupee_Green"), game.dropFor(H(7), "Obj_Rupee_Green"), "one pick-up for both");
      // a field drop's pot: done at its break, kept in the save, its rule the green rupee
      game.checkPlace(H(1), { resets: true });
      await game.frames(3);
      assert.ok(game.logs.some((l) => l.text === `pots: ${H(1)} done (its drop fell)`), said());
      assert.equal(game.dropFor(H(1), "Obj_DekuNut"), "Obj_Rupee_Green", "a done pot gives a green rupee when it comes back");
      const pick = game.dropFor(H(7), "Obj_Rupee_Green");
      // a pick-up's pot: broken, then its kind's pick-up taken: the Hookshot granted once by the pot's own key
      game.checkPlace(H(7), { resets: true });
      await game.frames(2);
      game.takeItem(pick, 1, "pickedUp");
      await game.frames(140);
      // (Progressive items: the second Hookshot found gives the Longshot, progressive.ts)
      const keys = (): string[] => game.grants.filter((g) => /^Item_(Hook|Long)shot$/.test(g.item)).map((g) => String(g.key)).sort();
      assert.deepEqual(keys(), [potKey(seed, H(7))], said());
      assert.ok(game.logs.some((l) => l.text === `pots: ${H(7)} done (its item given)`), said());
      assert.equal(game.dropFor(H(7), "Obj_Rupee_Green"), "Obj_Rupee_Green");
      // (a done pot that comes back and is broken again pays no other pot: PotOwed's test above; the fake game tells a
      //  place's check once, so its coming back is not played here)
      // the other Hookshot pot, broken and taken: its own grant
      game.checkPlace(H(3), { resets: true });
      await game.frames(2);
      game.takeItem(pick, 1, "pickedUp");
      await game.frames(140);
      assert.deepEqual(keys(), [potKey(seed, H(3)), potKey(seed, H(7))], said());
      // every Hookshot pot done: one more copy taken (no break told) pays none and gives nothing
      const before = game.logs.filter((l) => l.text.includes("no pot of its kind left to pay")).length;
      game.takeItem(pick, 1, "pickedUp");
      await game.frames(140);
      assert.equal(keys().length, 2);
      assert.equal(game.logs.filter((l) => l.text.includes("no pot of its kind left to pay")).length, before + 1, said());
    },
  },

  "pots in play (fake game): a save of this seed's number with other settings is another seed's: its done pots are not read or written over": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      game.checkPlace(H(8), { resets: true });
      await game.frames(3);
      assert.equal(game.dropFor(H(8), "Obj_DekuNut"), "Obj_Rupee_Green", "done in this seed's save");
      game.saveGame(1);
      await game.frames(2);
      // (the same save as a seed of this number and other settings left it: its record names the number alone, potsDone)
      const data = { ...game.storedData("save")! } as Record<string, unknown>;
      const mine = data.seedOf as { seed: string };
      data.seedOf = { seed: mine.seed.slice(0, mine.seed.indexOf("|")) + "|other-settings" };
      game.seedStorage("save", data as never, { slot: 3 });
      const kept = JSON.stringify(data.potsDone);
      game.loadSlot(3);
      await game.frames(HELD_BY);
      assert.equal(game.paused, true, "held: another seed's save");
      // (until 2026-12-23 this seed's rule stood in that save and gave its own item there, Obj_DekuNut: "that seed's
      //  done pot is not this seed's". Now nothing of this seed is given into another seed's save, by a rule of the
      //  game's either: seedplay.ts addReward takes the rules out while the save is another seed's. The pot drops what
      //  the game gives it, and the other seed's record is still neither read nor written)
      assert.equal(game.dropFor(H(8), "Obj_Rupee_Green"), "Obj_Rupee_Green", "no rule of this seed in another seed's save");
      assert.equal(game.dropFor(H(8), "Obj_DekuNut"), "Obj_DekuNut", "nor its done pot's green rupee: that record is not read");
      assert.equal(JSON.stringify(game.storedData("save")!.potsDone), kept, "and its record is left as it was");
      // (this seed's own save again: its rules are back at the load, its done pot's among them)
      game.loadSlot(1);
      await game.frames(1);
      assert.equal(game.dropFor(H(8), "Obj_DekuNut"), "Obj_Rupee_Green", "this seed's save: its done pot gives the green rupee again");
      assert.equal(game.dropFor(H(1), "Obj_Rupee_Green"), "Obj_DekuNut", "and a pot not done its item");
      await game.frames(30);
      assert.equal(game.paused, false);
    },
  },
  // (bugs 1065 and 1164; owner approved 2026-12-26: a blue rupee in place of what Link has no bag for)
  "pots in play (fake game): bombs without a Bomb Bag are a blue rupee, from the next map with a bag bombs again; the pot is done as ever": {
    fake: true, run: async (game, assert) => {
      await inPlay(game, 0, (g) => { for (const b of BAGS) g.setHeld(b, 0); }, [[H(21), "Item_BombBundle_Small"], [H(22), "TBox_ArrowBundle_Large"], [H(23), "Item_BombBundle_Small"], [H(24), "Item_ScrubBusinessSeed"]]);
      await game.frames(20);
      assert.equal(game.dropFor(H(21), "Obj_Rupee_Green"), "Obj_Rupee_Blue", "no Bomb Bag");
      assert.equal(game.dropFor(H(22), "Obj_Rupee_Green"), "Obj_Rupee_Blue", "no Quiver");
      assert.equal(game.dropFor(H(24), "Obj_Rupee_Green"), "Obj_Rupee_Blue", "slingshot seeds, no Bullet Bag");
      assert.equal(game.dropFor(H(1), "Obj_Rupee_Green"), "Obj_DekuNut", "a nut brings its bag");
      game.checkPlace(H(23), { resets: true });
      await game.frames(3);
      assert.equal(game.dropFor(H(23), "Obj_Bomb"), "Obj_Rupee_Green", "broken: done, whatever fell");
      game.setHeld("Item_BombBag_Medium", 1);
      await game.frames(30);
      assert.equal(game.dropFor(H(21), "Obj_Rupee_Green"), "Obj_Bomb", "a Bomb Bag of any size");
      assert.equal(game.dropFor(H(22), "Obj_Rupee_Green"), "Obj_Rupee_Blue", "still no Quiver");
      game.setHeld("Item_BulletBag_Large", 1);
      await game.frames(30);
      assert.equal(game.dropFor(H(24), "Obj_Rupee_Green"), "Obj_DekuSeed", "with a Bullet Bag the seeds");
      assert.equal(game.dropFor(H(23), "Obj_Bomb"), "Obj_Rupee_Green", "a done pot stays done");
    },
  },
  // (several hundred reward rules, as a real seed has: all of them are back in the game at the load itself, so a pot
  //  broken or a chest opened in the first frame after a direct load of this seed's save gives the seed's item. Put
  //  back 40 a frame, the last of 400 came 10 frames late.)
  "pots in play (fake game): 400 rules are all out of the game in another seed's save and all back at the first frame of this seed's": {
    fake: true, run: async (game, assert) => {
      await inPlay(game, 400);
      const last = H(0x1000 + 399);
      assert.equal(game.dropFor(last, "Obj_Rupee_Green"), "Obj_DekuNut", "the last pot's rule");
      const all = Object.keys(game.rewards).length;
      assert.ok(all >= 400, `${all} rules`);
      game.saveGame(1);
      await game.frames(2);
      const data = { ...game.storedData("save")! } as Record<string, unknown>;
      const mine = data.seedOf as { seed: string };
      data.seedOf = { seed: mine.seed.slice(0, mine.seed.indexOf("|")) + "|other-settings" };
      game.seedStorage("save", data as never, { slot: 3 });
      game.loadSlot(3);
      await game.frames(1);
      assert.equal(Object.keys(game.rewards).length, 0, "another seed's save: no rule of this seed at its first frame");
      game.loadSlot(1);
      await game.frames(1);
      assert.equal(Object.keys(game.rewards).length, all, "this seed's save: every rule back at its first frame");
      assert.equal(game.dropFor(last, "Obj_Rupee_Green"), "Obj_DekuNut", "the last pot's too");
      assert.deepEqual(game.faults, [], "and no callback over its time");
    },
  },
  // (an event of this seed's own save under a hold is not lost: play is held because another seed is wanted, a pot
  //  breaks in the frames the game still plays, and the settings are put back. Before, granted and checked were not
  //  heard at all while a hold was wanted, in the seed's own save too, and the pot stayed not done for good.)
  "pots in play (fake game): a pot broken in this seed's own save while play is held is done all the same": {
    fake: true, run: async (game, assert) => {
      await inPlay(game, 0, rowsOpen);
      assert.equal(game.dropFor(H(8), "Obj_Rupee_Green"), "Obj_DekuNut");
      game.setSetting("seed", 4242);   // (another seed wanted: play is held)
      await game.frames(3);
      assert.equal(game.paused, true, "held");
      game.checkPlace(H(8), { resets: true });
      await game.frames(3);
      assert.equal(game.dropFor(H(8), "Obj_DekuNut"), "Obj_Rupee_Green", "the pot is done: its check was heard under the hold");
    },
  },
  "pots in play (fake game): the done pots are the save's: a save from before has them not done, its rules their items": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      game.saveGame(1);
      await game.frames(2);
      game.checkPlace(H(8), { resets: true });
      await game.frames(3);
      assert.equal(game.dropFor(H(8), "Obj_DekuNut"), "Obj_Rupee_Green");
      game.saveGame(2);
      await game.frames(2);
      game.loadSlot(1);
      await game.frames(60);
      assert.equal(game.dropFor(H(8), "Obj_Rupee_Green"), "Obj_DekuNut", "slot 1 never had that pot done");
      game.loadSlot(2);
      await game.frames(60);
      assert.equal(game.dropFor(H(8), "Obj_DekuNut"), "Obj_Rupee_Green", "slot 2 has it done");
    },
  },

  "pots in play (fake game): bug 1072: a pot with a song Link knows already is done at its break, in the save too; one he does not know waits for its take": {
    fake: true, run: async (game, assert) => {
      // (the game's own add tells of no pick-up for a song known: nothing came after the break, and the pot stayed open)
      const KNOWN = "Item_Melody_FireBolero", NEW = "Item_Melody_SunSong";
      await inPlay(game, 0, undefined, [[H(0xa), KNOWN], [H(0xb), NEW]]);
      const said = (): string => game.logs.filter((l) => /^(pots|pick-ups): /.test(l.text)).map((l) => l.text).slice(-12).join(" | ");
      const pick = game.dropFor(H(0xa), "Obj_Rupee_Green"), fresh = game.dropFor(H(0xb), "Obj_Rupee_Green"), hook = game.dropFor(H(7), "Obj_Rupee_Green");
      const isDone = (id: string): boolean => game.dropFor(id, "none") === "Obj_Rupee_Green";
      game.setHeld("Item_Hookshot", 1);
      await game.frames(200);
      game.saveGame(0); await game.frames(5);
      game.setHeld(KNOWN, 1);
      await game.frames(5);
      const asked = game.grants.length;
      for (const id of [H(0xa), H(0xb), H(7)]) game.checkPlace(id, { resets: true });
      await game.frames(60);
      assert.equal(isDone(H(0xa)), true, `the known song's: ${said()}`);
      assert.equal(isDone(H(0xb)), false, "a song he lacks waits for its take");
      assert.equal(isDone(H(7)), false, "so does an item he may find twice (Progressive items)");
      assert.equal(game.grants.length, asked, "nothing given for it");
      // (should the game tell of the take after all: taken back, nothing more, and no other pot pays)
      game.takeItem(pick, 1, "pickedUp"); await game.frames(140);
      assert.equal(game.grants.length, asked, said());
      assert.equal(held(pick) ?? 0, 0);
      assert.equal(held(KNOWN), 1, "the song stays");
      game.takeItem(fresh, 1, "pickedUp"); await game.frames(140);
      assert.equal(isDone(H(0xb)), true, said());
      assert.equal(game.grants.filter((g) => g.item === NEW && g.state === "given").length, 1);
      game.takeItem(hook, 1, "pickedUp"); await game.frames(140);
      assert.equal(isDone(H(7)), true, said());
      game.saveGame(1); await game.frames(5);
      game.loadSlot(1); await game.frames(100);
      assert.equal(isDone(H(0xa)), true, "in the save");
      game.loadSlot(0); await game.frames(100);
      assert.equal(isDone(H(0xa)), false, "not in one from before");
      assert.deepEqual(game.faults, []);
    },
  },

  "pots in play (fake game): bug 1072: a break told again at a load ticks no song's pot by the bag of before it": {
    fake: true, run: async (game, assert) => {
      // (a log of 2026-12-25: a start on a save, its record read, then "broken" of a pot broken the session before, then play)
      const SONG = "Item_Melody_FireBolero";
      await inPlay(game, 0, undefined, [[H(0xa), SONG], [H(0xb), SONG], [H(0xc), SONG]]);
      const pick = game.dropFor(H(0xa), "Obj_Rupee_Green");
      const isDone = (id: string): boolean => game.dropFor(id, "none") === "Obj_Rupee_Green";
      await game.frames(200);
      game.saveGame(0); await game.frames(5);
      // (the song learned after that save; the load brings the save's places before its bag)
      game.setHeld(SONG, 1); await game.frames(5);
      game.loadSlot(0);
      game.setState({ mode: "loading", loading: true });
      game.setHeld(SONG, 1);
      await game.frames(3);
      game.checkPlace(H(0xa), { resets: true });
      await game.frames(40);
      game.setHeld(SONG, 0);
      await game.frames(3);
      game.setState({ mode: "play", loading: false });
      await game.frames(200);
      assert.equal(isDone(H(0xa)), false, "the song is not his in this save: the pot still owes it");
      game.takeItem(pick, 1, "pickedUp"); await game.frames(140);
      assert.equal(isDone(H(0xa)), true, "its take pays it");
      assert.equal(held(SONG), 1);
      // (the bag a moment behind the first frames of play)
      game.saveGame(1); await game.frames(5);
      game.setState({ mode: "loading", loading: true }); await game.frames(3);
      game.checkPlace(H(0xb), { resets: true }); await game.frames(3);
      game.setState({ mode: "play", loading: false }); await game.frames(5);
      game.setHeld(SONG, 0); await game.frames(200);
      assert.equal(isDone(H(0xb)), false, "nor by the first frames' bag");
      // (broken just before a load of a save where it stands: that save's pot is as it was)
      game.setHeld(SONG, 1); await game.frames(5);
      game.saveGame(2); await game.frames(5);
      game.checkPlace(H(0xc), { resets: true }); await game.frames(5);
      game.loadSlot(2); game.setHeld(SONG, 1); await game.frames(200);
      assert.equal(isDone(H(0xc)), false, "not in the save loaded");
      assert.deepEqual(game.faults, []);
    },
  },

  "pots in play (fake game): after a death the item Longshot gives again has its pot done again (bug 601)": {
    fake: true, run: async (game, assert) => {
      const seed = await inPlay(game);
      const pick = game.dropFor(H(7), "Obj_Rupee_Green");
      game.saveGame(1);
      await game.frames(2);
      game.checkPlace(H(7), { resets: true });
      await game.frames(2);
      game.takeItem(pick, 1, "pickedUp");
      await game.frames(140);
      assert.equal(game.dropFor(H(7), pick), "Obj_Rupee_Green");
      game.loadSlot(1);
      await game.frames(140);
      assert.equal(game.grants.filter((g) => g.key === potKey(seed, H(7))).length > 0, true);
      assert.equal(game.dropFor(H(7), pick), "Obj_Rupee_Green", "its item is Link's again: the pot is done, not open");
      assert.match(game.dropFor(H(3), "Obj_Rupee_Green"), /_Pot0$/, "the other pot of the kind stays open");
    },
  },

  // (bug 959: what no grant of the pot's own key tells of. The take is in the save, its pay after it; then that save again)
  ...Object.fromEntries(([["a Triforce Piece", H(9), null], ["the Master Sword", H(6), "Weapon_Sword_Master"]] as const).flatMap(([what, pot, item]) =>
    [false, true].map((paid) => [`pots in play (fake game): ${what} from a pot, saved at the take, then a death ${paid ? "after" : "before"} it was paid: the pot is done there, its item given once`, {
    fake: true, run: async (game: FakeGame, assert: Parameters<Extract<Tests[string], { run: unknown }>["run"]>[1]) => {
      await inPlay(game, 0, undefined, [[H(9), TRIFORCE_ITEM]]);
      const said = (): string => game.logs.filter((l) => /^(pots|pick-ups|gifts): /.test(l.text)).map((l) => l.text).slice(-14).join(" | ");
      const isDone = (): boolean => game.dropFor(pot, pick) === "Obj_Rupee_Green";
      const given = (): number => game.grants.filter((g) => g.item === item && g.state !== "queued").length;
      const pick = game.dropFor(pot, "Obj_Rupee_Green");
      game.saveGame(0); await game.frames(200);
      game.checkPlace(pot, { resets: true }); await game.frames(2);
      game.takeItem(pick, 1, "pickedUp"); await game.frames(3);
      game.saveGame(1); await game.frames(paid ? 200 : 2);
      assert.equal(isDone(), paid, said());
      game.loadSlot(1); await game.frames(200);
      assert.equal(isDone(), true, said());
      assert.equal(held(pick) ?? 0, 0, "the pick-up's copy taken back");
      game.saveGame(1); await game.frames(5); game.loadSlot(1); await game.frames(200);
      assert.equal(isDone(), true, "and in the save after it");
      if (item) assert.equal(given(), 1, said());
      // (the save from before the take has the pot as it was)
      game.loadSlot(0); await game.frames(200);
      assert.equal(isDone(), false, said());
      assert.deepEqual(game.faults, []);
    },
  }]))) as Tests,

  // (bug 912; how Longshot ties a gift to its slot, and the Gold Skulltulas and pieces: waitingtakes.test.ts "left gift")
  ...Object.fromEntries(([["a pot's item", H(7), /^Item_Hookshot$/], ["a stand-in's item from a pot", H(6), /^Weapon_Sword_Master$/]] as const).flatMap(([what, pot, item]) =>
    [false, true].map((noted) => [`pots in play (fake game): ${what} asked for in one save slot, ${noted ? "saved after the asking" : "saved at the take"}, loaded, and the next autosave goes to another before it came: it comes there, once`, {
    fake: true, run: async (game: FakeGame, assert: Parameters<Extract<Tests[string], { run: unknown }>["run"]>[1]) => {
      await inPlay(game);
      let came = 0;
      granted.on((e) => { if (item.test(e.item) && e.mod) came += e.count; });
      const rows = (): string => game.grants.filter((g) => item.test(g.item)).map((g) => `${g.key} ${g.state} in ${g.slot}`).join(", ");
      const name = pot === H(6) ? "Weapon_Sword_Master" : "Item_Hookshot";
      game.setNoRoom(name);
      const pick = game.dropFor(pot, "Obj_Rupee_Green");
      game.saveGame(1); await game.frames(200);
      game.checkPlace(pot, { resets: true }); await game.frames(2);
      game.takeItem(pick, 1, "pickedUp"); await game.frames(3);
      if (!noted) game.saveGame(1);
      await game.frames(140);
      if (noted) { game.saveGame(1); await game.frames(3); }
      game.loadSlot(1); await game.frames(200);
      assert.match(rows(), /^\S+ queued in 1$/);
      assert.equal(came, 0);
      game.saveGame(2); await game.frames(5);
      game.setNoRoom(name, false); await game.frames(400);
      assert.equal(came, 1, rows());
      game.saveGame(3); await game.frames(200);
      game.loadSlot(3); await game.frames(200);
      assert.equal(came, 1, rows());
      assert.deepEqual(game.faults, []);
    },
  }]))) as Tests,

  "pots: a pot's pick-up speaks of pots, a Gold Skulltula's of Skulltulas (bug 600)": (_game, assert) => {
    assert.match(skullSceneDrop("Item_Melody_FireBolero", [], undefined, undefined, POT_DETAIL)!.description.en, /pots/);
    assert.match(skullSceneDrop("Item_Melody_FireBolero")!.description.en, /Skulltulas/);
  },

  "pots: Off (a plan with no pots): no pot rule, no listener's line": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      await game.frames(2);
      assert.equal(game.dropFor(H(1), "Obj_Rupee_Blue"), "Obj_Rupee_Blue");
      assert.ok(!game.logs.some((l) => /^pots: /.test(l.text)));
    },
  },

  "pots: the Pot shuffle row: Off changes no setting, stamp or Seed ID; All is rando_pots 1, letter Y (after Triforce Hunt's W and X), its summary line": {
    run: async (_game, assert) => {
      assert.deepEqual([...POT_CHOICES], ["Off", "All"]);
      // (Custom's rows as mod.toml's defaults give them, the Default preset's: tools/preset_check.mjs)
      const rows = rowsFromSettings(savedSettings(NEW_PLACEMENT, false, DEFAULT_CODE));
      const base = (extra: Record<string, unknown>) => (id: string) => (id === "preset" ? 0 : id in extra ? extra[id] : rows[id]);
      const off = chosenSettings(base({}), false);
      const off0 = chosenSettings(base({ potShuffle: 0 }), false);
      assert.equal(settingsStamp(off0), settingsStamp(off), "the row's first choice: every setting as before");
      assert.equal(off.rando_pots, 0);
      assert.equal(encodeOptions(off0), encodeOptions(off));
      assert.ok(!/^[WXY]/.test(encodeOptions(off)));
      const all = chosenSettings(base({ potShuffle: 1 }), false);
      assert.equal(all.rando_pots, 1);
      const code = encodeOptions(all);
      // (Y, the third letter after V: W and X are Triforce Hunt's hunt and need digits, code[45] and [46], here both 0)
      assert.equal(code[0], "Y");
      assert.equal(code.length, 48);
      assert.equal(code.slice(45), "001");
      assert.ok(!validOptions("W" + code.slice(1, 45) + "0"), "W ending in its default");
      assert.ok(!validOptions("X" + code.slice(1, 45) + "00"), "X ending in its default");
      const both = code.slice(0, 45) + "101";
      assert.ok(validOptions(both), "a hunt with the pots");
      assert.equal(encodeOptions(savedSettings(NEW_PLACEMENT, false, both)), both);
      assert.equal(encodeOptions(chosenSettings(base({ potShuffle: 1, triforceHunt: 1 }), false)), both);
      assert.ok(!validOptions(code.slice(0, 45) + "011"), "a need with no hunt");
      assert.ok(!validOptions(code.slice(0, 47) + "2"), "no third choice yet");
      assert.deepEqual(savedSettings(NEW_PLACEMENT, false, code), all, "the code read back");
      assert.equal(rowsFromSettings(all).potShuffle, 1);
      assert.equal(rowsFromSettings(off).potShuffle, 0);
      assert.ok(seedSummary(1, "x", all).includes("Pot shuffle — All"));
      assert.ok(!seedSummary(1, "x", off).some((l) => /^Pot shuffle/.test(l)));
      // (every named preset fills in Off; the row stays changeable under it, owner 2026-12-20)
      for (const preset of [1, 2, 3, 4] as const) {
        const filled: Record<string, unknown> = { ...rows, ...presetRows(preset), preset };
        assert.equal(filled.potShuffle, 0, `preset ${preset} fills in Off`);
        assert.equal(chosenSettings((id) => filled[id], false).rando_pots, 0, `preset ${preset}`);
        assert.equal(chosenSettings((id) => (id === "potShuffle" ? 1 : filled[id]), false).rando_pots, 1, `preset ${preset}, changed`);
      }
      assert.throws(() => chosenSettings(base({ potShuffle: 2 }), false), /Pot shuffle/);
      assert.throws(() => chosenSettings(base({ potShuffle: true }), false), /Pot shuffle/);
      // (a pasted Seed ID with Y: its rows give the same seed back; with No Logic too)
      for (const noLogic of [false, true]) {
        const s = chosenSettings(base({ potShuffle: 1, noLogic }), noLogic);
        const got = readPastedSeedId(seedIdOf(4242, s));
        assert.ok(got.ok, JSON.stringify(got));
        if (got.ok) {
          assert.equal(got.rows.potShuffle, 1);
          assert.equal(settingsStamp(got.settings), settingsStamp(s));
        }
      }
      // (a code of the wrong length or with a letter that does not fit its digits: refused, nothing changed)
      assert.equal(readPastedSeedId(`WW${NEW_PLACEMENT}-4242-0${code.slice(0, 45)}2`).ok, false, "a Y code two digits short");
      assert.equal(readPastedSeedId(`WW${NEW_PLACEMENT}-4242-0X${code.slice(1)}1`).ok, false, "an X code two digits long");
    },
  },
} satisfies Tests;
