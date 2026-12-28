// The run-time world (C1): the map files' reader against made-up files in every shape the export's reader meets
// (src/mapfile.ts), the world's parts (src/worldparts.ts), and the world read from a made-up game through Longshot's
// romfs, kept in storage and handed to a worker (src/worldread.ts, src/worldstore.ts). No game data: the files are made
// up here (test/lebyml.ts, test/madegame.ts). The real game's world against this PC's reference: test/world.game.test.ts.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { profile } from "longshot/storage";
import * as romfs from "longshot/romfs";
import { bymlValue, msbtLabels, readMapFile, run, runNow, sarcFile } from "../src/mapfile.ts";
import { slimmer, slimWorld, type World, type WorldActor, type WorldFile } from "../src/port/pipeline/src/front.ts";
import { WorldJoin, cutWorld, joinWorld } from "../src/worldparts.ts";
import { lessonFlagged, mapFiles, readWorld, stoneLabels, type WorldIo, type WorldKeys } from "../src/worldread.ts";
import { WORLD_KEY, keptWorld, readAndKeep, sendWorld, worldFrom, worldPartKey } from "../src/worldstore.ts";
import { NEW_PLACEMENT, workerFile } from "../src/maker.ts";
import { ask, seedJob, setFrameWait } from "../src/seedjobs.ts";
import KEYS from "../data/worldkeys.json" with { type: "json" };
import tables from "../data/tables.json" with { type: "json" };
import { compareWorlds, diffText } from "./worldcmp.ts";
import { arr, bool, dict, f32, int, leByml, msbt, sarc, str, u32v, u64, vec3, type Node } from "./lebyml.ts";
import { FLAG_FILE, TABLE_FILE, TEXT_ARCHIVE, addGame, gameFiles, mapBytes } from "./madegame.ts";
import { cutOverFrames, readAndCompare } from "./worldgame.ts";

/** The constants the tests read with: the mod's own when this PC has them, else stand-ins of the same shape. */
const K: WorldKeys = (KEYS as WorldKeys | null) ?? {
  MARKS: ["LocationArea", "MapIconEntranceAnchor"], HEART_ACTORS: ["Obj_Heart_Piece"], KEEP_IF: ["GetEventName", "SpawnType"], SKULLTULA: "Enemy_Skulltula_Gold",
  CONTAINER: "Obj_Heart_Container", SUN_ACTOR: "Obj_Arrow_Fire", RUTO_ACTOR: "Obj_Bottle_Letter", HINT_STONE_ACTOR: "Obj_GossipStone", HOLE_ANCHOR: "DestinationAnchor",
  HINT_TEXT: "EventFlowMsg/GossipStone.msbt", HINT_PREFIX: "GOSSIP_", HINT_NOT: ["GOSSIP_RumorCommon_"], LESSON_FLAGS: ["Item_TestA", "Item_TestB"],
  LESSON_WORDS: ["IsGet.", "HavePlayedGetEvent."],
};
const NAMES = { stone: K.HINT_STONE_ACTOR, anchor: K.HOLE_ANCHOR };
const REL = "Banc/TestArea/TestArea_Child_Dynamic.bcett.byml.zs";
const fr = (x: number): number => Math.fround(x);

/** A made-up map file in every shape the reader meets, and the world form the export's reader gives of it. */
function oddMap(): { bytes: Uint8Array; want: WorldFile } {
  const turn = { shared: vec3([0, 0, 0]) } as Node;   // (one node named by two actors, as the game's files hold a repeated node)
  const stone = dict({ Gyaml: str(`${K.HINT_STONE_ACTOR}_A_01`), Hash: u64("00000000000000d1"), Name: str("GOSSIP_TEST_01"), Translate: vec3([1.5, -2.25, 3]) });
  const hidden = dict({ Gyaml: str(`${K.HINT_STONE_ACTOR}_B`), Name: str("GOSSIP_TEST_02"), Translate: arr(f32(7), int(1), u64("0000000040a00000")) });
  const actors: Node[] = [
    dict({ Gyaml: str("Obj_TBox_Test"), Hash: u64("fedcba9876543210"), Translate: vec3([10.05, 0, -0.04]), Rotate: turn, Scale: vec3([1, 2, 3]), Name: str("ChestName"),
      Dynamic: dict({ DefaultDungeonRoomIndex: int(4), Drop__DropActor: str("Item_TestOne"), GetEventName: str("Test_Event"), IsEnableRepeatOpen: bool(true), Unread: f32(0.5) }) }),
    dict({ Gyaml: str("Obj_Plain"), Hash: u32v(0x89abcdef), Translate: vec3([1, 2, 3]), Rotate: turn }),
    int(7),                                                                         // (not a dictionary: no actor)
    stone,
    dict({ Gyaml: str(K.HOLE_ANCHOR), Hash: u64("00000000000000e1"), Name: str("Hole_Landing_01"), Translate: arr(f32(1), f32(2)) }),   // (a place of two: none)
    dict({ Gyaml: str(K.SKULLTULA), Hash: u64("00000000000000f1"), Translate: vec3([0, -0, 5]), Dynamic: dict({ Enemy_Skulltula_Gold_Nocturnal: bool(true) }) }),
    dict({ Hash: u64("00000000000000f2"), Dynamic: dict({ Drop__DropActor: int(3) }) }),   // (no Gyaml; a drop that is no text)
    dict({ Gyaml: str("Obj_Pot_Test"), Hash: u64("00000000000000f3"), Translate: vec3([4, 5, 6]), Scale: vec3([2, 2, 2]) }),
  ];
  const bytes = leByml(dict({ Actors: arr(...actors), AiGroups: arr(dict({ Deep: arr(hidden, stone) })), RootText: str("x") }));
  const A = (a: WorldActor): WorldActor => a;
  const want: WorldFile = { rel: REL, actors: [
    A({ g: "Obj_TBox_Test", h: "fedcba9876543210", t: [fr(10.05), 0, fr(-0.04)], r: [0, 0, 0], s: [1, 2, 3],
      d: [["DefaultDungeonRoomIndex", 0xd1, 4], ["Drop__DropActor", 0xa0, "Item_TestOne"], ["GetEventName", 0xa0, "Test_Event"], ["IsEnableRepeatOpen", 0xd0, 1], ["Unread", 0xd2, 0x3f000000]] }),
    A({ g: "Obj_Plain", h: "0000000089abcdef", h32: true, t: [1, 2, 3], r: [0, 0, 0] }),
    A({ g: `${K.HINT_STONE_ACTOR}_A_01`, h: "00000000000000d1", n: "GOSSIP_TEST_01", t: [1.5, -2.25, 3] }),
    A({ g: K.HOLE_ANCHOR, h: "00000000000000e1", n: "Hole_Landing_01" }),
    A({ g: K.SKULLTULA, h: "00000000000000f1", t: [0, -0, 5], d: [["Enemy_Skulltula_Gold_Nocturnal", 0xd0, 1]] }),
    A({ h: "00000000000000f2", d: [["Drop__DropActor", 0xd1, 3]] }),
    A({ g: "Obj_Pot_Test", h: "00000000000000f3", t: [4, 5, 6], s: [2, 2, 2] }),
  ], dropKey: true, parses: true,
  // (the walk's order: the root's keys in the file's order, Actors then AiGroups; the stone the tree names twice, twice;
  //  a place's numbers read as float32 whatever their type: an int 1 is 1.4e-45, a 64-bit one its first four bytes)
  stones: [["GOSSIP_TEST_01", [1.5, -2.25, 3]], ["GOSSIP_TEST_02", [7, fr(1.401298464324817e-45), 5]], ["GOSSIP_TEST_01", [1.5, -2.25, 3]]] };
  return { bytes, want };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** A made-up world of a few maps (one file skipped, one that does not parse), its labels and lesson names. */
function madeWorld(): World {
  const chest = (h: string, item: string, at: number[]): WorldActor => ({ g: "Obj_TBox_Test", h, t: at.map(fr), r: [0, fr(1.5), 0], d: [["DefaultDungeonRoomIndex", 0xd1, 2], ["Drop__DropActor", 0xa0, item]] });
  const files: WorldFile[] = [
    { rel: "Banc/AreaB/AreaB_Static.bcett.byml.zs", actors: [{ g: `${K.HINT_STONE_ACTOR}_A`, h: "00000000000000b1", n: "GOSSIP_AREA_B_01", t: [1, 2, 3] }], dropKey: false, parses: true,
      stones: [["GOSSIP_AREA_B_01", [1, 2, 3]]] },
    { rel: "Banc/AreaA/AreaA_Child_Dynamic.bcett.byml.zs", actors: [chest("00000000000000a1", "Item_TestOne", [1.1, 2.2, 3.3]), chest("00000000000000a2", "Item_TestTwo", [4, 5, 6]),
      { g: K.MARKS[1], h: "00000000000000a3", t: [9, 9, 9], d: [["Location", 0xa0, "AreaB"]] }], dropKey: true, parses: true },
    { rel: "Banc/AreaA/AreaA_Child_Static.bcett.byml.zs", actors: [{ g: K.HOLE_ANCHOR, h: "00000000000000a4", n: "Hole_Landing_01", t: [0, 1, 0] }], dropKey: false, parses: false },
    { rel: "Banc/Deep/Folder/AreaC_Dynamic.bcett.byml.zs", actors: [chest("00000000000000c1", "Item_TestThree", [7, 8, 9])], dropKey: true, parses: true },
    { rel: "Banc/AreaB/AreaB_Dynamic.bcett.byml.zs", actors: [], skipped: "not a little-endian BYML" },
  ];
  return { files: files.sort((a, b) => (a.rel < b.rel ? -1 : 1)), stoneLabels: ["GOSSIP_AREA_B_01", "GOSSIP_OTHER_02", "GOSSIP_AREA_A_03"], lessonFlagged: K.LESSON_FLAGS.filter((_n, i) => i % 2 === 0) };
}

/** A reader's io over files held here (a tool's or a test's: the game's is romfs.size and romfs.load). */
function ioOf(files: Record<string, Uint8Array>, clock = { t: 0, waits: 0 }): WorldIo & { asked: string[] } {
  const asked: string[] = [];
  return { asked, size: (p) => files[p]?.length ?? null, wait: async () => { clock.waits++; }, now: () => (clock.t += 3), sliceMs: 5,
    load: async (p) => { asked.push(p); if (!files[p]) throw new Error(`no file ${p}`); const b = files[p]; return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; } };
}

export default {
  "a map file is read as the export reads it: every actor's hash, names, places and Dynamic entries, the stones anywhere in its tree": {
    fake: true, run: async (_game, assert) => {
      const { bytes, want } = oddMap();
      const got = runNow(readMapFile(REL, bytes, NAMES));
      assert.deepEqual(got, want);
      assert.ok(Object.is(got.actors[4].t![1], -0), "a -0 is read as the file has it");
      // slimmed as it is read: pipeline's slimWorld of the whole file, by the same code
      const slim = runNow(readMapFile(REL, bytes, NAMES, slimmer(K as never)));
      assert.deepEqual(slim, slimWorld(K as never, { files: [want], stoneLabels: null, lessonFlagged: null }).files[0]);
      assert.deepEqual(slim.actors.map((a) => a.g), ["Obj_TBox_Test", `${K.HINT_STONE_ACTOR}_A_01`, K.HOLE_ANCHOR, K.SKULLTULA, "Obj_Pot_Test"]);
      assert.deepEqual(slim.actors[0].d!.map((e) => e[0]), ["DefaultDungeonRoomIndex", "Drop__DropActor", "GetEventName", "IsEnableRepeatOpen"]);
      // a file in a folder of a folder, or holding no stone's name: no stones list
      assert.equal(runNow(readMapFile("Banc/A/B/C_Dynamic.bcett.byml.zs", bytes, NAMES)).stones, undefined);
      assert.equal(runNow(readMapFile(REL, leByml(dict({ Actors: arr() })), NAMES)).stones, undefined);
    },
  },

  "a map file main() skips, and one that does not read as a tree": {
    fake: true, run: async (_game, assert) => {
      const skipped = (b: Uint8Array): boolean => runNow(readMapFile(REL, b, NAMES)).skipped !== undefined;
      assert.ok(skipped(leByml(dict({ Actors: arr() }), [], "BY")), "not a little-endian BYML");
      assert.ok(skipped(new Uint8Array([0x59, 0x42, 7])), "too short");
      assert.ok(skipped(leByml(dict({ Actors: arr(dict({ Gyaml: { sPast: 1 } })) }))), "a Gyaml past the strings");
      const cut = leByml(dict({ Actors: arr(dict({ Gyaml: str("Obj_A"), Hash: u64("0000000000000001") })) }));
      assert.ok(skipped(cut.subarray(0, cut.length - 6)), "cut short inside its actors");
      // a value of a type byml_parse does not write again, outside the actors: read, but it does not parse
      const odd = runNow(readMapFile(REL, leByml(dict({ Actors: arr(dict({ Gyaml: str("Obj_TBox_A"), Hash: u64("0000000000000002") })), Odd: { t: 0xa1, v: 0 } })), NAMES));
      assert.deepEqual([odd.skipped, odd.parses, odd.actors.length], [undefined, false, 1]);
      const pastString = runNow(readMapFile(REL, leByml(dict({ Actors: arr(dict({ Gyaml: str("Obj_A"), Dynamic: dict({ Drop__DropActor: { sPast: 0 }, Past: { sPast: 2 } }) })) })), NAMES));
      assert.deepEqual([pastString.skipped, pastString.parses], [undefined, false]);
      assert.deepEqual(pastString.actors, [{ g: "Obj_A", d: [["Drop__DropActor", 0xa0, null], ["Past", 0xa0, null]] }]);
      // mapBytes writes each of these shapes back (the made-up game's files)
      for (const f of madeWorld().files) {
        const back = runNow(readMapFile(f.rel, mapBytes(f, K), NAMES));
        assert.deepEqual({ ...back, skipped: back.skipped === undefined ? undefined : "x" }, { ...f, skipped: f.skipped === undefined ? undefined : "x" }, f.rel);
      }
    },
  },

  "a big map file is read in slices: the same file, a wait whenever the slice's time is up": {
    fake: true, run: async (game, assert) => {
      const actors: Node[] = [];
      for (let i = 0; i < 3000; i++) {
        actors.push(dict({ Gyaml: str(i % 9 === 0 ? "Obj_TBox_Test" : `Obj_Thing_${i % 40}`), Hash: u64((0x1000 + i).toString(16).padStart(16, "0")), Translate: vec3([i, 1, 2]),
          Rotate: { shared: vec3([0, 0, 0]) } as Node, Scale: vec3([1, 1, 1]), Phive: dict({ Placement: dict({ ID: u64(i.toString(16).padStart(16, "0")) }) }),
          ...(i % 9 === 0 ? { Dynamic: dict({ Drop__DropActor: str(`Item_${i % 13}`), DefaultDungeonRoomIndex: int(i % 7) }) } : {}) }));
      }
      const bytes = leByml(dict({ Actors: arr(...actors) }));
      const t0 = Date.now();
      const whole = runNow(readMapFile(REL, bytes, NAMES, slimmer(K as never)));
      const ms = Date.now() - t0;
      assert.equal(whole.actors.length, 334);
      const clock = { t: 0, waits: 0 };
      const sliced = await run(readMapFile(REL, bytes, NAMES, slimmer(K as never)), async () => { clock.waits++; }, () => (clock.t += 1), 4);
      assert.deepEqual(sliced, whole);
      log.info(`[measure] a made-up map file of ${bytes.length} bytes, 3000 actors: read in ${ms} ms here (optimized build: ${game.optimized}), ${clock.waits} waits at 4 ticks a slice`);
      assert.ok(clock.waits >= 2, `${clock.waits} waits`);
    },
  },

  "the world's parts: cut for a stored value and a message, put together the same, a -0 kept as 0, a wrong part refused": {
    fake: true, run: async (_game, assert) => {
      const w = madeWorld();
      w.files[0].actors[0].t = [0, -0, 5];
      const { head, parts } = cutWorld(w, 640);
      assert.ok(parts.length >= 3, `${parts.length} parts`);
      for (const p of parts) assert.ok(JSON.stringify(p).length <= 640);
      assert.equal(head.parts, parts.length);
      assert.deepEqual([head.files, head.actors], [w.files.length, w.files.reduce((n, f) => n + f.actors.length, 0)]);
      // (as a store gives a value back: a copy, its objects' keys in another order)
      const reorder = (v: unknown): unknown => Array.isArray(v) ? v.map(reorder) : v && typeof v === "object"
        ? Object.fromEntries(Object.keys(v).sort().reverse().map((k) => [k, reorder((v as Record<string, unknown>)[k])])) : v;
      const back = joinWorld(JSON.parse(JSON.stringify(head)), parts.map((p) => reorder(JSON.parse(JSON.stringify(p))) as WorldFile[]));
      const d = compareWorlds(w, back);
      assert.ok(d.same, diffText(d).join("; "));
      assert.deepEqual(d.negZeros, [1, 0]);
      assert.ok(Object.is(back.files[0].actors[0].t![1], 0));
      // one head for one world, whatever the cut
      assert.equal(cutWorld(w).head.hash, head.hash);
      assert.equal(cutWorld(w).parts.length, 1);
      // a part changed, or missing
      const wrong = JSON.parse(JSON.stringify(parts)) as WorldFile[][];
      wrong[1][0].actors[0].h = "00000000000000ff";
      assert.throws(() => joinWorld(head, wrong), /are not its head's/);
      const j = new WorldJoin(head);
      j.add(0, parts[0]);
      assert.equal(j.whole, false);
      assert.throws(() => j.world(), /has 1 of its/);
      assert.throws(() => j.add(parts.length, []), /a world's part/);
      assert.throws(() => new WorldJoin({ ...head, v: 99 }), /another form/);
      assert.throws(() => cutWorld(w, 100), /more than a part holds/);
      // a place travels as its 32-bit float's bits (a stored fraction may come back a last digit off): the same float back,
      // and a number that is none refused
      const odd = madeWorld();
      odd.files[0].actors[0].t = [fr(-0.0123456789), fr(1e-40), fr(3.4e38)];
      const cut = cutWorld(odd);
      assert.deepEqual(cut.parts[0][0].actors[0].t, [0xbc4a4588, 71362, 0x7f7fc99e]);
      assert.deepEqual(joinWorld(cut.head, cut.parts).files[0].actors[0].t, odd.files[0].actors[0].t);
      odd.files[0].actors[0].t = [0, 0.1, 1];
      assert.throws(() => cutWorld(odd), /no 32-bit float/);
    },
  },

  "the game's own files name the maps, the stones' labels and the lesson names (a table, an archive, a text file, the flag list)": {
    fake: true, run: async (_game, assert) => {
      const w = madeWorld();
      const files = gameFiles(w, K);
      // the table: rows read as values; a map with one file, a row with no file, a folder in a folder
      const rows = bymlValue(files[TABLE_FILE]) as Array<Record<string, unknown>>;
      assert.deepEqual(rows.map((r) => r.__RowId).sort(), ["AreaA_Child", "AreaB", "AreaC"]);
      const io = ioOf(files);
      delete files["Banc/AreaA/AreaA_Child_Static.bcett.byml.zs"];
      assert.deepEqual(await mapFiles(io), ["Banc/AreaA/AreaA_Child_Dynamic.bcett.byml.zs", "Banc/AreaB/AreaB_Dynamic.bcett.byml.zs", "Banc/AreaB/AreaB_Static.bcett.byml.zs",
        "Banc/Deep/Folder/AreaC_Dynamic.bcett.byml.zs"]);
      await assert.rejects(mapFiles(ioOf({})), /no table of its maps/);
      await assert.rejects(mapFiles(ioOf({ [TABLE_FILE]: files[TABLE_FILE] })), /none of its 3 maps has a file/);
      // the archive: the first by name that has the stones' file; its labels in the file's order, the stones' alone
      assert.deepEqual(msbtLabels(sarcFile(files[TEXT_ARCHIVE], K.HINT_TEXT)!).filter((l) => !l.startsWith("GOSSIP_")), ["NotAStone_0"]);
      assert.equal(sarcFile(files[TEXT_ARCHIVE], "EventFlowMsg/Gossip"), null);
      assert.deepEqual(await stoneLabels(io, K), w.stoneLabels);
      const two = { ...files, "Mals/CNzh.Product.123.sarc.zs": sarc({ "Other.msbt": msbt([["X"]]) }), "Mals/USen.Product.110.sarc.zs": sarc({ [K.HINT_TEXT]: msbt([["GOSSIP_LATER"]]) }) };
      const io2 = ioOf(two);
      assert.deepEqual(await stoneLabels(io2, K), w.stoneLabels);
      assert.deepEqual(io2.asked, ["Mals/CNzh.Product.123.sarc.zs", TEXT_ARCHIVE]);
      assert.equal(await stoneLabels(ioOf({}), K), null);
      // the flag list: a name with both its flags; none of the list: null; a list that is no list: no name
      assert.deepEqual(await lessonFlagged(io, K), w.lessonFlagged);
      assert.equal(await lessonFlagged(ioOf({}), K), null);
      assert.deepEqual(await lessonFlagged(ioOf({ [FLAG_FILE]: new Uint8Array(64) }), K), []);
    },
  },

  "the world read from a made-up game's files: the same world, file by file, a file given only at the second asking read": {
    fake: true, run: async (_game, assert) => {
      const w = madeWorld();
      const files = gameFiles(w, K);
      const clock = { t: 0, waits: 0 };
      const seen: number[] = [];
      const { world, stats } = await readWorld(ioOf(files, clock), K, (done) => seen.push(done));
      const d = compareWorlds(w, world);
      assert.ok(d.same, diffText(d).join("; "));
      assert.deepEqual(world, w, "every field, the stones' labels and lesson names");
      assert.deepEqual(seen, [1, 2, 3, 4, 5]);
      assert.deepEqual([stats.files, stats.actors], [5, 6]);
      assert.ok(clock.waits >= 5, "a wait after each file at least");
      // a file the game is served but gives only when asked again: read, the world whole
      const io = ioOf(files);
      const load = io.load;
      let refusals = 1;
      io.load = (p, dictionary) => (p.includes("AreaC") && refusals-- > 0 ? Promise.reject(new Error("made to fail")) : load(p, dictionary));
      const r2 = await readWorld(io, K);
      assert.deepEqual(r2.world, w, "a file given at the second asking: the same world");
      // every map file is asked for with the map files' dictionary
      const dicts: (string | undefined)[] = [];
      const io3 = ioOf(files);
      const load3 = io3.load;
      io3.load = (p, dictionary) => { if (p.startsWith("Banc/")) dicts.push(dictionary); return load3(p, dictionary); };
      await readWorld(io3, K);
      assert.deepEqual([...new Set(dicts)], ["bcett.byml.zsdic"]);
    },
  },

  "a file the game never gives: asked for three times, then no world (never one that misses a file), the files named": {
    fake: true, run: async (_game, assert) => {
      const w = madeWorld();
      const files = gameFiles(w, K);
      const failing = (part: string): WorldIo & { asked: string[]; tries: number } => {
        const io = Object.assign(ioOf(files), { tries: 0 });
        const load = io.load;
        io.load = (p, dictionary) => (p.includes(part) ? (io.tries++, Promise.reject(new Error("made to fail"))) : load(p, dictionary));
        return io;
      };
      const caught = async (p: Promise<unknown>): Promise<{ name?: string; message: string; files?: { rel: string; why: string }[] } | null> =>
        p.then(() => null, (e) => e as never);
      // a map file: the read ends with an error that names it; no world comes back
      const io = failing("AreaC");
      const e = await caught(readWorld(io, K));
      assert.ok(e, "a world that misses a map file is no world: the read fails");
      assert.equal(e!.name, "WorldUnread");
      assert.deepEqual(e!.files, [{ rel: "Banc/Deep/Folder/AreaC_Dynamic.bcett.byml.zs", why: "made to fail" }]);
      assert.match(e!.message, /1 of 5 map files did not load/);
      assert.equal(io.tries, 3, "asked for three times");
      // the flag list (a file the game is served): the same, not a world with no lesson names
      const io2 = failing("GameDataList");
      const e2 = await caught(readWorld(io2, K));
      assert.equal(e2?.name, "WorldUnread", "a flag list that does not load is no world without lessons");
      assert.deepEqual([e2!.files, io2.tries], [[{ rel: FLAG_FILE, why: "made to fail" }], 3]);
      // the maps' table and the stones' text archive: asked for again too
      for (const part of ["GameBancInfo", "Mals/EUde"]) {
        const io3 = failing(part);
        const e3 = await caught(readWorld(io3, K));
        assert.deepEqual([e3?.name, io3.tries], ["WorldUnread", 3], part);
      }
      // many files failing: the read stops at the third
      const io4 = failing("Banc/");
      const e4 = await caught(readWorld(io4, K));
      // (11 askings: three files three times each, and the two files after them asked for once, ahead)
      assert.deepEqual([e4?.name, e4!.files!.length, io4.tries], ["WorldUnread", 3, 11]);
    },
  },

  "in the game: a world that misses a file is not kept, and the next read keeps the whole one": {
    fake: true, run: async (game, assert) => {
      const w = madeWorld();
      addGame(game, gameFiles(w, K));
      await game.start();
      const load = (p: string, dictionary?: string): Promise<ArrayBuffer> => romfs.load(p, { zstd: true, ...(dictionary ? { dictionary } : {}) });
      let failedRead = "";
      try {
        await readAndKeep(() => game.frames(1), () => Date.now(), undefined,
          { load: (p, dictionary) => (p.includes("AreaC") ? Promise.reject(new Error("made to fail")) : load(p, dictionary)) });
      } catch (e) { failedRead = e instanceof Error ? e.message : String(e); }
      assert.match(failedRead, /could not be read completely/, "the read fails: it is not kept as this game's world");
      assert.equal(keptWorld(), null);
      assert.equal(profile.has(WORLD_KEY), false);
      assert.equal(profile.has(worldPartKey(0)), false, "its parts are not left behind");
      const { head } = await readAndKeep(() => game.frames(1), () => Date.now());
      assert.deepEqual([head.files, head.hash], [5, cutWorld(w).head.hash]);
      assert.deepEqual(keptWorld(), head);
    },
  },

  "in the game: the world is read through romfs, kept in the profile's storage in parts, and handed to a seed worker": {
    fake: true, run: async (game, assert) => {
      const w = madeWorld();
      addGame(game, gameFiles(w, K));
      await game.start();
      assert.equal(keptWorld(), null);
      const { head, stats } = await readAndKeep(() => game.frames(1), () => Date.now());
      assert.deepEqual([head.files, head.actors, stats.files], [5, 6, 5]);
      assert.deepEqual([head.build, head.keys], [worldFrom().build, worldFrom().keys]);
      assert.deepEqual(keptWorld(), head);
      // (a test's runner has a store of its own: what it kept is read back from it)
      assert.deepEqual(profile.get(WORLD_KEY), head as never);
      const parts = [];
      for (let i = 0; i < head.parts; i++) parts.push(profile.get(worldPartKey(i)) as unknown as WorldFile[]);
      const d = compareWorlds(w, joinWorld(head, parts));
      assert.ok(d.same, diffText(d).join("; "));
      // a worker: a seed asked for before the world, the world in its messages, a part out of turn
      setFrameWait(() => game.frames(1));
      const said = await seedJob(workerFile(NEW_PLACEMENT), async (wk) => {
        const before = await ask(wk, { seed: 1, settings: {}, placement: NEW_PLACEMENT, standIn: false, chests: [], gifts: [] });
        const early = await ask(wk, { world: { i: 0, files: [] } });
        const sent = await sendWorld(wk);
        const again = await ask(wk, { world: { i: 99, files: [] } });
        return { before: String(before.error), early: String(early.error), sent, again: String(again.error) };
      });
      assert.match(said.before, /maps were not handed over/);
      assert.match(said.early, /before its head/);
      assert.deepEqual(said.sent, head);
      assert.match(said.again, /before its head/);   // (the world whole: its join is done with)
      // another game build, or a part gone: not this game's world
      profile.set(WORLD_KEY, { ...head, build: "another" } as never);
      assert.equal(keptWorld(), null);
      profile.set(WORLD_KEY, head as never);
      assert.deepEqual(keptWorld(), head);
      profile.remove(worldPartKey(0));
      assert.equal(keptWorld(), null);
      await assert.rejects(seedJob(workerFile(NEW_PLACEMENT), (wk) => sendWorld(wk)), /maps are not read yet/);
      void tables;
    },
  },

  "the real game's comparison, here on the made-up game: the runner's own read compared file by file over frames, a changed file named": {
    fake: true, run: async (game, assert) => {
      const w = madeWorld();
      const files = gameFiles(w, K);
      addGame(game, files);
      await game.start();
      const ref = await cutOverFrames(game, w);
      assert.equal(ref.head.hash, cutWorld(w).head.hash);
      const here = await readAndCompare(game, w, K);
      assert.ok(here.same, here.lines.join("; "));
      assert.equal(here.head.hash, ref.head.hash);
      assert.deepEqual(here.counts.actors, [6, 6]);
      // the reference another world's: a chest's item, a file more, a label less
      const other = madeWorld();
      other.files[0].actors[0].d![1][2] = "Item_Other";
      other.files.push({ rel: "Banc/Zed/Zed_Static.bcett.byml.zs", actors: [], dropKey: false, parses: true });
      other.stoneLabels = other.stoneLabels!.slice(1);
      const diff = await readAndCompare(game, other, K);
      assert.equal(diff.same, false);
      assert.match(diff.lines[0], /NOT the same: 3 differences/);
      assert.ok(diff.lines.some((l) => /actor 0 .*: d /.test(l)) && diff.lines.some((l) => /1 map files of the reference not read/.test(l)) && diff.lines.some((l) => /^stoneLabels/.test(l)), diff.lines.join("; "));
      assert.notEqual(diff.head.hash, (await cutOverFrames(game, other)).head.hash);
    },
  },
} satisfies Tests;
