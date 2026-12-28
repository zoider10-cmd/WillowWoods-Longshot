// How the tracker's words lie in the fake game's own layout, which measures the game's fonts: no name cut with "...",
// no row cut through its middle, nothing out of the window's edge.

import type { FakeGame, Tests, UiTreeNode } from "longshot/testing";
import log from "longshot/log";
import { measure } from "longshot/ui";
import { byArea, checkLabel, readChecks } from "../src/checks.ts";
import { BOTTLES, ITEM_ROWS, areaOrder } from "../src/trackview.ts";
import { SHOW_LETTER } from "../src/bottles.ts";
import { encodeOptions, nextSeedDefaults, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";
import { PAGE_KEY } from "../src/checkspage.tsx";
import { dungeonLevels } from "../src/floors.ts";
import { HEARD_FLAG } from "../src/heard.ts";
import * as tracker from "../src/tracker.tsx";
import { madeSeed } from "./checks.test.ts";
import { pastCheck } from "./main.test.ts";
import { keepSeed } from "./seedinforce.ts";
import { refWorld as world } from "./worldref.ts";

const { TRACKER_TITLE } = tracker;
type Rect = { x: number; y: number; width: number; height: number };
const walk = (n: UiTreeNode): UiTreeNode[] => [n, ...(n.children ?? []).flatMap(walk)];
/** The tracker's window as drawn now. */
const drawn = (game: FakeGame): UiTreeNode => game.ui.tree().find((x) => x.root === game.ui.window(TRACKER_TITLE)!.root)!.node;
const crosses = (a: Rect, b: Rect): boolean => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;
const within = (a: Rect, b: Rect): boolean => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;

/** The lines a text takes in a width, broken between its words as the game breaks it. */
export function linesIn(text: string, width: number, style: { fontSize: number; fontWeight?: "bold" }): number {
  let lines = 1, line = "";
  for (const word of text.split(" ")) {
    const next = line ? line + " " + word : word;
    if (line && measure(next, style).width > width + 0.01) { lines++; line = word; } else line = next;
  }
  return lines;
}
/** Whether a text drawn in its box is whole: the lines it takes there are lines it has. */
const whole = (text: string, box: Rect, room: number, style: { fontSize: number; fontWeight?: "bold" }): boolean =>
  linesIn(text, room, style) <= Math.round(box.height / measure("A", style).height) && text.split(" ").every((w) => measure(w, style).width <= room + 0.01);

/** A seed's window at a tab, once the seed's list is there. */
async function seedAt(game: FakeGame, tab: number): Promise<ReturnType<typeof byArea>> {
  const kept = await madeSeed(game, 31);
  game.fresh();
  game.enterMap("KokiriForest_Child");
  await game.waitFor(() => game.logs.some((l) => /^checks: \d+ checks in /.test(l.text)), 600);
  const areas = byArea(readChecks(kept.files));
  await game.frames(areas.length * 8);
  await openAt(game, tab);
  return areas;
}
/** A list's rows as drawn: each row's box and its texts. */
function rowsOf(game: FakeGame, focusKey: string): { list: Rect; rows: { box: Rect; texts: UiTreeNode[] }[] } {
  const list = game.ui.find({ focusKey });
  return { list: game.ui.layout(list.id), rows: (list.children ?? []).map((r) => ({ box: game.ui.layout(r.id), texts: walk(r).filter((n) => n.kind === "Text") })) };
}

async function openAt(game: FakeGame, tab: number): Promise<void> {
  game.input.tapKey("F6");
  await game.frames(10);
  game.ui.change(game.ui.find({ kind: "Tabs" }), tab);
  await game.frames(10);
}

/** Every area a seed's list names. */
const AREAS = ["Bottom of the Well", "Death Mountain Crater", "Death Mountain Trail", "Desert Colossus", "Dodongo's Cavern", "Fire Temple", "Forest Temple", "Ganon's Castle (outside)", "Gerudo Training Ground", "Gerudo Valley", "Gerudo's Fortress", "Goron City", "Graveyard", "Haunted Wasteland", "Hyrule Castle", "Hyrule Field", "Ice Cavern", "Inside Ganon's Castle", "Inside Jabu-Jabu's Belly", "Inside the Deku Tree", "Kakariko Village", "Kokiri Forest", "Lost Woods", "Market", "Sacred Forest Meadow", "Shadow Temple", "Spirit Temple", "Water Temple", "Zora's Domain", "Zora's Fountain", "Zora's River"];

const GATE = "Npc_Hylia_Soldier_003_GateOpen";
/** A seed in force made with Letter for Kakariko On (1) or Off (2), a child in play, the tracker at its Items tab. */
async function lettersSeed(game: FakeGame, letter: 1 | 2): Promise<void> {
  const values = { ...nextSeedDefaults(), rando_letter: letter }, pb = new PlanBuilder(6, settingsStamp(values), "test");
  pb.pl = NEW_PLACEMENT; pb.options = encodeOptions(values); pb.fp = FP;
  game.setSetting("seed", 6);
  game.setSetting("trust", true);
  toParts(pb.build()).slice(0, PARTS).forEach((part, k) => game.setSetting(`plan${k}`, part));
  const files = { "checks.txt": "Kokiri Forest|Chest|KokiriForest|C|0 0 0|-|000000000000f101|TBox_Rupee_Green\nKakariko Village|Behind the letter|KakarikoVillage|C|0 0 0|LE|000000000000f102|TBox_Rupee_Green\n", "rando_hints.txt": "" };
  game.seedStorage("profile", { [PAGE_KEY]: { seed: 6, st: settingsStamp(values), fp: FP, files } });
  await game.start();
  game.enterMap("KokiriForest_Child", { age: "child" });
  await pastCheck(game);
  await openAt(game, 2);
}
/** Whether the Items tab lights the cell of this name (one not held is drawn faint). */
async function lit(game: FakeGame, name: string): Promise<boolean> {
  let opacity = 0;
  await game.waitFor(() => {   // (not laid out in the frame a notice goes)
    const cell = walk(drawn(game)).find((n) => n.kind === "Box" && ["Icon", "Canvas"].includes(n.children?.[0]?.kind ?? "") &&
      n.children?.[1]?.kind === "Text" && game.ui.text(n.children[1]) === name);
    try { opacity = game.ui.look(cell!.id).opacity; return true; } catch { return false; }
  }, 600);
  return opacity === 1;
}

export default {
  "tracker: Ruto's Letter and Zelda's stay lit in the Items tab once handed over (bug 1207)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await lettersSeed(game, 1);
      const both = async (): Promise<boolean[]> => { await game.frames(150); return [await lit(game, "Ruto's Letter"), await lit(game, "Zelda's Letter")]; };
      assert.deepEqual(await both(), [false, false], "neither found");
      game.setHeld("Item_Bottle_Letter", 1);
      game.setHeld("Item_ZeldaLetter", 1);
      assert.deepEqual(await both(), [true, true], "both held");
      game.setHeld("Item_Bottle_Letter", 0);
      game.setHeld("Item_ZeldaLetter", 0);
      assert.deepEqual(await both(), [false, false], "an older save: neither held, neither shown");
      game.setFlag(SHOW_LETTER, 1, { kind: "bool" });
      game.setFlag(GATE, 1, { kind: "bool" });
      assert.deepEqual(await both(), [true, true], "King Zora has the one, the guard the other");
      // (another save, loaded: its own pouch and flags; and back)
      const load = async (slot: number, gone: 0 | 1): Promise<void> => {
        game.toTitle(); await game.frames(30);
        game.loadSlot(slot);
        for (const flag of [SHOW_LETTER, GATE]) game.setFlag(flag, gone, { kind: "bool" });
        game.enterMap("KokiriForest_Child", { age: "child" });
        await pastCheck(game);
      };
      await load(1, 0);
      assert.deepEqual(await both(), [false, false], "a save that never had either");
      await load(0, 1);
      assert.deepEqual(await both(), [true, true], "and the first save again");
    },
  },

  "tracker: with Letter for Kakariko Off the Items tab shows Zelda's Letter only when Link has it (bug 1209)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await lettersSeed(game, 2);
      const turn = async (tab: number): Promise<void> => { game.ui.change(game.ui.find({ kind: "Tabs" }), tab); await game.frames(150); };
      const inLogic = async (): Promise<string | undefined> => {
        await turn(0);
        const n = /(\d+) in logic\s+· 2 checks/.exec(game.ui.text(drawn(game)))?.[1];
        await turn(2);
        return n;
      };
      assert.equal(await inLogic(), "1", "a check past the gate, shut");
      game.setFlag(GATE, 1, { kind: "bool" });   // (as a new game of these settings starts: flags.ts startBools)
      await game.frames(150);
      assert.equal(await lit(game, "Zelda's Letter"), false, "the gate open from the start, the letter never had");
      assert.equal(await inLogic(), "2", "and the rules count what it opens all the same");
      assert.equal(await lit(game, "Zelda's Letter"), false, "still dark");
      game.setHeld("Item_ZeldaLetter", 1);
      await game.frames(150);
      assert.equal(await lit(game, "Zelda's Letter"), true, "had");
    },
  },

  "tracker: a dungeon's floors whose read fails once are asked for again later, not every frame (bug 1214)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await game.start();
      const id = "000000000000f100", folder = "InsideTheDekuTree";
      const checks = readChecks({ "checks.txt": `Inside the Deku Tree|Chest|${folder}|C|0 0 0|-|${id}|TBox_Rupee_Green\n` });
      const map = (Floor: unknown) => game.contentData({ mapParams: { [folder]: { Floor } }, mapFrames: { [folder]: { location: "Tree", picture: "TreeMap",
        left: -50, right: 50, top: -50, bottom: 50, floors: [{ name: "1F", main: "Lower", back: null, y: 0, places: [id] }] } } });
      map(7);   // (no list of floors: nothing can be made of it, as when a read is cut)
      const look = async (frames: number): Promise<string[]> => {
        let names: string[] = [];
        for (let k = 0; k < frames; k++) { names = dungeonLevels(folder, checks).map((l) => l.name); await game.frames(1); }
        return names;
      };
      assert.deepEqual(await look(10), []);
      map([]);
      assert.deepEqual(await look(60), [], "not asked for again at once");
      assert.deepEqual(await look(1200), ["1F"], "asked for again within twenty seconds");
      map(7);
      assert.deepEqual(await look(1200), ["1F"], "and it holds");
    },
  },

  "tracker: a dungeon's floors read as nothing, or without its rooms, are asked for again, and not for ever (bug 1214)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await game.start();
      const id = "000000000000f100", folder = "InsideTheDekuTree";
      const fresh = () => readChecks({ "checks.txt": `Inside the Deku Tree|Chest|${folder}|C|0 0 0|-|${id}|TBox_Rupee_Green\n` });
      const frame = (places: string[]) => ({ location: "Tree", picture: "TreeMap", left: -50, right: 50, top: -50, bottom: 50,
        floors: [{ name: "2F", main: "Upper", back: null, y: 100, places: [] }, { name: "1F", main: "Lower", back: null, y: 0, places }] });
      const page = { MinFloor: 0, Floor: [{ name: "1F" }, { name: "2F" }], Room: [{ Floor: [0] }] };
      const look = async (checks: ReturnType<typeof fresh>, frames: number, source?: unknown): Promise<string[]> => {
        let names: string[] = [];
        for (let k = 0; k < frames; k++) { names = dungeonLevels(folder, checks, source as never).filter((l) => l.checks.length).map((l) => l.name); await game.frames(1); }
        return names;
      };
      // (nothing at first: a file Longshot could not see is null, not an error)
      let checks = fresh();
      game.contentData({});
      assert.deepEqual(await look(checks, 10), []);
      game.contentData({ mapFrames: { [folder]: frame([id]) }, mapParams: { [folder]: page } });
      assert.deepEqual(await look(checks, 1500), ["1F"], "nothing read, then the floors");
      // (the rooms, which alone place this chest, fail)
      checks = fresh();
      let bad = true;
      const source = { mapFrame: async () => frame([]), mapParam: async () => page,
        placements: async (name: string) => { if (bad) throw new Error("cut"); return name === folder ? [{ id, params: { DefaultDungeonRoomIndex: 0 } }] : null; } };
      assert.deepEqual(await look(checks, 10, source), [], "no room read: on no floor");
      bad = false;
      assert.deepEqual(await look(checks, 1500, source), ["1F"], "the rooms read again");
      // (the floors' heights missing: the maps file cut in the one read and not in the other)
      let y: number | null = null;
      const flat = { ...source, mapFrame: async () => { const f = frame([id]); return { ...f, floors: f.floors.map((x) => ({ ...x, y: y === null ? null : x.y })) }; } };
      checks = fresh();
      await look(checks, 10, flat);
      assert.equal(dungeonLevels(folder, checks, flat as never)[0].from, undefined);
      y = 0;
      await look(checks, 1500, flat);
      assert.equal(dungeonLevels(folder, checks, flat as never).find((l) => l.name === "1F")?.from, -Infinity, "the heights read again");
      // (and the other way round: the floors read well and the rooms not, then as many checks placed and less of the floors)
      for (const less of ["heights", "pictures"]) {
        let cut = false;
        checks = fresh();
        const worse = { ...source, mapFrame: async () => { const f = frame([id]); return cut ? { ...f, floors: f.floors.map((x) => (less === "heights" ? { ...x, y: null } : { ...x, main: null })) } : f; },
          placements: async () => { throw new Error("cut"); } };
        await look(checks, 10, worse);
        cut = true;
        await look(checks, 1500, worse);
        const first = dungeonLevels(folder, checks, worse as never).find((l) => l.name === "1F");
        assert.ok(first?.checks.length === 1 && first.from === -Infinity && first.art, `a later read without its ${less} takes nothing away`);
      }
      // (a folder that has no floors: asked a few times, then left alone; one that fails always: seldomer and seldomer)
      let calls = 0;
      const none = { mapFrame: async () => { calls++; return null; }, mapParam: async () => null, placements: async () => null };
      checks = fresh();
      await look(checks, 9000, none);
      assert.equal(calls, 3, "none after three looks");
      let fails = 0;
      const broken = { ...none, mapFrame: async () => { fails++; throw new Error("broken"); } };
      checks = fresh();
      await look(checks, 9000, broken);
      assert.ok(fails >= 3 && fails <= 5, `a broken read asked ${fails} times in five minutes`);
    },
  },

  "tracker: a dungeon's floors are not asked for again while the tracker is closed (bug 1214)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const values = nextSeedDefaults(), pb = new PlanBuilder(6, settingsStamp(values), "test"), id = "000000000000f100", folder = "InsideTheDekuTree";
      pb.pl = NEW_PLACEMENT; pb.options = encodeOptions(values); pb.fp = FP;
      game.setSetting("seed", 6);
      game.setSetting("trust", true);
      toParts(pb.build()).slice(0, PARTS).forEach((part, k) => game.setSetting(`plan${k}`, part));
      game.seedStorage("profile", { [PAGE_KEY]: { seed: 6, st: settingsStamp(values), fp: FP,
        files: { "checks.txt": `Inside the Deku Tree|Chest|${folder}|C|0 0 0|-|${id}|TBox_Rupee_Green\n`, "rando_hints.txt": "" } } });
      await game.start();
      const map = (Floor: unknown) => game.contentData({ mapParams: { [folder]: { Floor } }, mapFrames: { [folder]: { location: "Tree", picture: "TreeMap",
        left: -50, right: 50, top: -50, bottom: 50, floors: [{ name: "1F", main: "Lower", back: null, y: 0, places: [id] }] } } });
      const floors = (): number => game.ui.findAll({ focusKey: "floor:1F" }).length;
      map(7);
      game.enterMap(folder, { age: "child" });
      await pastCheck(game);
      await openAt(game, 1);
      await game.frames(60);
      assert.equal(floors(), 0, "the read failed: no floors to choose");
      game.input.tapKey("F6");
      await game.frames(10);
      map([]);
      await game.frames(1800);   // (half a minute shut, in which a read would have done)
      map(7);
      await game.frames(10);
      game.input.tapKey("F6");
      await game.frames(60);
      assert.equal(floors(), 0, "nothing was read while it was shut");
      map([]);
      await game.frames(2400);
      assert.equal(floors(), 1, "open, it is asked for again");
    },
  },

  "tracker: every name of the Items tab is shown whole in its cell, at every level and with every bottle (bug 1091)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await game.start();
      game.enterMap("KokiriForest_Child");
      await openAt(game, 2);
      const NAME = { fontSize: 14 } as const, cut = new Set<string>(), out = new Set<string>(), seen = new Set<string>();
      const look = (): void => {
        const cells = walk(drawn(game)).filter((n) => n.kind === "Box" && ["Icon", "Canvas"].includes(n.children?.[0]?.kind ?? "") && n.children?.[1]?.kind === "Text");
        assert.equal(cells.length, ITEM_ROWS.flat().length, "a cell an item");
        const boxes = cells.map((c) => game.ui.layout(c.id));
        cells.forEach((cell, i) => {
          const [icon, name, level] = cell.children!.map((c) => game.ui.layout(c.id)), text = game.ui.text(cell.children![1]);
          seen.add(text);
          if (!whole(text, name, boxes[i].width - 8, NAME)) cut.add(text);   // (its paddings and edges: 4 a side)
          if (![icon, name, ...(level ? [level] : [])].every((b) => within(b, boxes[i])) || crosses(name, icon) || (level && (crosses(level, icon) || crosses(level, name)))) out.add(text + JSON.stringify([boxes[i], icon, name, level]));
        });
        // (the twelve songs stay on one line of cells)
        const row = boxes.slice(ITEM_ROWS.slice(0, 3).flat().length).slice(0, 12);
        assert.ok(row.every((b) => b.y === row[0].y), "the songs in one row");
      };
      look();
      for (let level = 0; level < 3; level++) {
        for (const f of ITEM_ROWS.flat()) if (f.levels[level]) game.setHeld(f.levels[level].item, f.count ? 100 : 1);
        await game.frames(90);   // (read again once a second)
        look();
      }
      let last: string | null = null;
      for (const [item] of BOTTLES) {
        if (last) game.setHeld(last, 0);
        game.setHeld(last = item, 1);
        await game.frames(90);
        look();
      }
      // (the levels the logic counts from a seed's own items, which none is here for: by their words alone)
      for (const f of ITEM_ROWS.flat()) for (const l of f.levels) if (!seen.has(l.name)) assert.ok(linesIn(l.name, 104, NAME) <= 2, l.name + ": two lines");
      log.info(`[measure] ${seen.size} names, ${cut.size} cut: ${[...cut].join(", ")}`);
      assert.deepEqual([...cut], []);
      assert.deepEqual([...out], []);
    },
  },

  "tracker: every check's name is whole in the Map tab's list, and in the box of the check chosen (bug 1092)": {
    fake: true, timeout: 240000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      const areas = await seedAt(game, 1), order = areaOrder(areas, "Kokiri Forest").map((a) => a.name);
      const wanted = new Set(areas.flatMap((a) => a.checks.map(checkLabel))), seen = new Set<string>(), cut = new Set<string>(), out = new Set<string>(), boxCut = new Set<string>();
      const long = [...wanted].filter((n) => measure(n, { fontSize: 21 }).width > 330);
      assert.ok(long.length > 15, `${long.length} long names: the seed has the names that were cut`);
      for (let a = 0; a < order.length; a++) {
        game.ui.change(game.ui.find({ focusKey: "map:areas" }), a);
        await game.frames(3);
        const names = areas.find((x) => x.name === order[a])!.checks.length;
        for (let at = 0; at < names; at++) {
          try { game.ui.change(game.ui.find({ focusKey: "map:checks" }), at); } catch { break; }   // (a dungeon's floor: fewer)
          await game.frames(1);
          const { rows } = rowsOf(game, "map:checks");
          for (const r of rows) for (const t of r.texts) {
            const text = game.ui.text(t);
            if (!wanted.has(text) || seen.has(text)) continue;
            seen.add(text);
            const b = game.ui.layout(t.id), size = game.ui.look(t.id).fontSize;
            assert.ok(size >= 14, `${text}: ${size} px`);
            if (!whole(text, b, r.box.x + r.box.width - 10 - b.x, { fontSize: size })) cut.add(text);
            if (!within(b, r.box)) out.add(text);
          }
          const reveal = game.ui.layout(game.ui.find({ focusKey: "reveal" }).id);
          const name = walk(drawn(game)).filter((n) => n.kind === "Text" && wanted.has(game.ui.text(n))).at(-1)!, b = game.ui.layout(name.id), k = game.ui.look(name.id);
          if (!whole(game.ui.text(name), b, reveal.x - 10 - b.x, { fontSize: k.fontSize, ...(k.fontWeight >= 700 ? { fontWeight: "bold" as const } : {}) })) boxCut.add(game.ui.text(name));
        }
      }
      log.info(`[measure] ${wanted.size} names, ${long.length} long, ${seen.size} seen; ${cut.size} cut in the list, ${boxCut.size} in the box`);
      assert.ok(long.filter((n) => seen.has(n)).length > 15, "the long names looked at");
      assert.deepEqual([[...cut], [...boxCut]], [[], []]);
      assert.deepEqual([...out], [], "inside its row");
    },
  },

  "tracker: the Map tab's list opens with whole rows and shows that more follow, until its end is reached (bug 1107)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      const areas = await seedAt(game, 1), order = areaOrder(areas, "Kokiri Forest").map((a) => a.name);
      /** the mark under the list: an Icon beside it in its room */
      const mark = (): Rect | null => {
        const list = game.ui.find({ focusKey: "map:checks" }), room = walk(drawn(game)).find((n) => (n.children ?? []).some((c) => c.id === list.id))!;
        const icon = room.children!.filter((c) => c.id !== list.id).flatMap(walk).find((n) => n.kind === "Icon");
        return icon ? game.ui.layout(icon.id) : null;
      };
      const show = async (name: string): Promise<number> => {
        game.ui.change(game.ui.find({ focusKey: "map:areas" }), order.indexOf(name));
        await game.frames(30);
        return areas.find((a) => a.name === name)!.checks.length;
      };
      const cutRows = (): number => {
        const { list, rows } = rowsOf(game, "map:checks");
        return rows.filter((r) => crosses(r.box, list) && !(r.box.y >= list.y - 0.5 && r.box.y + r.box.height <= list.y + list.height + 0.5)).length;
      };
      // (areas of one floor: a dungeon's list is its floor's)
      const long = ["Hyrule Field", "Kakariko Village", "Kokiri Forest", "Goron City"].filter((n) => (areas.find((a) => a.name === n)?.checks.length ?? 0) > 15);
      assert.ok(long.length >= 2, "areas with more checks than the list shows");
      for (const name of long) {
        const n = await show(name);
        assert.equal(cutRows(), 0, `${name}: no row cut where the list opens`);
        const at = mark(), { list } = rowsOf(game, "map:checks");
        assert.ok(at && at.y >= list.y + list.height - 0.5, `${name}: a mark under the list that more follow`);
        game.ui.change(game.ui.find({ focusKey: "map:checks" }), n - 1);
        await game.frames(60);
        assert.equal(mark(), null, `${name}: none at the end`);
        assert.equal(cutRows(), 0, `${name}: the last row whole`);
        game.ui.change(game.ui.find({ focusKey: "map:checks" }), 0);
        await game.frames(60);
        assert.ok(mark(), `${name}: back at the top`);
      }
      const short = areas.find((a) => a.checks.length < 6)!;
      await show(short.name);
      assert.equal(mark(), null, `${short.name}: all shown, no mark`);
    },
  },

  "tracker: the check chosen with the pad stays in view in the Map tab's list, however long its way is": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      const areas = await seedAt(game, 1), order = areaOrder(areas, "Kokiri Forest").map((a) => a.name);
      const fk = (): string => String(game.ui.nodes().find((x) => x.id === game.ui.focused().control)?.props?.focusKey ?? "");
      game.ui.change(game.ui.find({ focusKey: "map:areas" }), order.indexOf("Kakariko Village"));
      await game.frames(30);
      for (let k = 0; k < 8 && fk() !== "map:areas"; k++) { game.ui.nav(k < 3 ? "down" : "left"); await game.frames(2); }
      game.ui.nav("right");
      await game.frames(3);
      assert.equal(fk(), "map:checks");
      const hidden: string[] = [], n = areas.find((a) => a.name === "Kakariko Village")!.checks.length;
      for (const [dir, from, to] of [["down", 1, n - 1], ["up", n - 2, 0]] as const)
        for (let at = from; dir === "down" ? at <= to : at >= to; at += dir === "down" ? 1 : -1) {
          game.ui.nav(dir);
          await game.frames(40);
          const list = game.ui.find({ focusKey: "map:checks" }), top = game.ui.scroll(list).offset, high = game.ui.layout(list.id).height;
          assert.equal(list.props?.selected, at, "one row a press");
          if (at * 40 < top - 1 || at * 40 + 40 > top + high + 1) hidden.push(`${dir} ${at}`);
        }
      assert.deepEqual(hidden, []);
      // (Down held: a press every sixth frame, none lost to the list being lower or higher meanwhile)
      for (let at = 1; at < n; at++) { game.ui.nav("down"); await game.frames(6); }
      await game.frames(20);
      const sel = (): number => Number(game.ui.find({ focusKey: "map:checks" }).props?.selected);
      assert.equal(sel(), n - 1, "every press one row");
      for (let at = 1; at < n; at++) { game.ui.nav("up"); await game.frames(6); }
      await game.frames(20);
      assert.equal(sel(), 0, "every press up one row");
    },
  },

  "tracker: a second press on the Map tab's list, in any frame after the first, moves one row more: never two, never none": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      // (each check with a way of another length, so the list is lower or higher at every press)
      const N = 30, id = (i: number): string => (0xabc0 + i).toString(16).padStart(16, "0");
      keepSeed(game, 777, undefined, { "spoiler.txt": "", "rando_hints.txt": "",
        "checks.txt": Array.from({ length: N }, (_, i) => `Kokiri Forest|Chest ${String(i).padStart(2, "0")}|KokiriForest|CA|${i}.0 0.0 0.0|-|${id(i)}|TBox_Rupee_Green`).join("\n"),
        "check_ways.txt": Array.from({ length: N }, (_, i) => `${id(i)}|${"over the bridge and up the ladder ".repeat(1 + (i % 2) * 9)}`).join("\n") });
      await game.start();
      game.enterMap("KokiriForest_Child");
      await pastCheck(game);
      await game.frames(300);
      await openAt(game, 1);
      const sel = (): number => Number(game.ui.find({ focusKey: "map:checks" }).props?.selected);
      const high = new Set<number>(), wrong: string[] = [];
      const fk = (): string => String(game.ui.nodes().find((x) => x.id === game.ui.focused().control)?.props?.focusKey ?? "");
      for (let k = 0; k < 8 && fk() !== "map:areas"; k++) { game.ui.nav(k < 3 ? "down" : "left"); await game.frames(2); }
      game.ui.nav("right");
      await game.frames(3);
      assert.equal(fk(), "map:checks");
      for (let k = 0; k < 14; k++) { game.ui.nav("down"); await game.frames(12); }
      assert.equal(sel(), 14);
      for (const [dir, step] of [["down", 1], ["up", -1]] as const)
        for (let gap = 1; gap <= 8; gap++)
          for (const odd of [0, 1]) {   // (from a check with the short way, and from one with the long)
            const at = sel();
            game.ui.nav(dir);
            await game.frames(gap);
            game.ui.nav(dir);
            await game.frames(20);
            high.add(game.ui.layout(game.ui.find({ focusKey: "map:checks" }).id).height);
            if (sel() !== at + 2 * step) wrong.push(`${dir}, the second ${gap} frames later (${odd}): ${(sel() - at) * step} rows`);
            game.ui.nav(dir === "down" ? "up" : "down");
            await game.frames(20);
            if (odd) { game.ui.nav(dir === "down" ? "up" : "down"); await game.frames(20); }
          }
      log.info(`[measure] ${high.size} heights; ${wrong.join("; ") || "every press one row"}`);
      assert.ok(high.size > 1, "the list changes its height");
      assert.deepEqual(wrong, []);
    },
  },

  "tracker: every area's name is whole beside its counts when a stone called it foolish, and No Logic's sentence keeps off the window's edge (bug 1098)": {
    fake: true, timeout: 240000, run: async (game, assert) => {
      const names = AREAS;
      const id = (a: number, i: number): string => (0xabc0000 + a * 4096 + i).toString(16).padStart(16, "0");
      keepSeed(game, 777, undefined, {
        "checks.txt": names.flatMap((n, a) => Array.from({ length: 28 }, (_, i) => `${n}|Chest ${i}|TestForest|CA|${i}.0 0.0 ${a}.0|-|${id(a, i)}|TBox_Rupee_Green`)).join("\n"),
        "check_ways.txt": "", "spoiler.txt": "",
        "rando_hints.txt": names.map((n, a) => `S${a}|KokiriForest|${a * 50}.0 0.0 0.0|They say that it is foolish to look in ${n}.`).join("\n") });
      await game.start();
      game.enterMap("KokiriForest_Child");
      await pastCheck(game);
      await game.frames(400);
      names.forEach((_n, a) => { for (let i = 0; i < 14; i++) game.setFlag(`IsTreasureBoxOpen.${BigInt("0x" + id(a, i)).toString()}`, 1); });
      for (const a of names.keys()) {
        game.setPlayer({ position: { x: a * 50 + 1, y: 0, z: 0 } });
        await game.frames(3);
        game.setFlag(HEARD_FLAG, 1);
        await game.frames(4);
      }
      await game.frames(300);
      const cut = new Set<string>(), seen = new Set<string>(), foolish = new Set<string>();
      await openAt(game, 0);
      const sentence = walk(drawn(game)).find((n) => n.kind === "Text" && n.text?.startsWith("No Logic"))!, at = game.ui.layout(sentence.id), win = game.ui.window(TRACKER_TITLE)!;
      for (let k = 0; k < names.length; k += 5) {
        game.ui.change(game.ui.find({ focusKey: "areas" }), k);
        await game.frames(30);
        for (const r of rowsOf(game, "areas").rows) for (const t of r.texts) {
          const text = game.ui.text(t);
          if (!names.includes(text)) continue;
          seen.add(text);
          if (r.texts.some((x) => game.ui.text(x) === "foolish")) foolish.add(text);
          const look = game.ui.look(t.id);
          assert.ok(look.fontSize >= 14, text);
          if (measure(text, { fontSize: look.fontSize, fontWeight: "bold" }).width > game.ui.layout(t.id).width + 0.5) cut.add(text);
        }
      }
      assert.deepEqual([seen.size, foolish.size], [names.length, names.length], "every area looked at, each called foolish");
      assert.deepEqual([...cut], []);
      assert.ok(at.x >= win.x + 20 && at.x + at.width <= win.x + win.width - 20, `No Logic's sentence at ${at.x} to ${at.x + at.width} in ${win.x} to ${win.x + win.width}`);
    },
  },

  "tracker: Hyrule Field's row holds the longest part a hero's hint names, whole, beside counts of two digits (bug 1224)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const id = (i: number): string => (0xabc0000 + i).toString(16).padStart(16, "0"), WORD = "hero (Lon Lon Ranch)";
      keepSeed(game, 777, (plan) => { plan.nl = false; }, {
        "checks.txt": Array.from({ length: 88 }, (_, i) => `Hyrule Field|Chest ${i}|TestForest|CA|${i}.0 0.0 0.0|${i < 66 ? "-" : "HS"}|${id(i)}|TBox_Rupee_Green`).join("\n"),
        "check_ways.txt": "", "spoiler.txt": "", "rando_hints.txt": "S0|KokiriForest|0.0 0.0 0.0|They say that Hyrule Field (Lon Lon Ranch) is on the way of the hero." });
      await game.start();
      game.enterMap("KokiriForest_Child");
      await pastCheck(game);
      await game.frames(400);
      for (let i = 0; i < 22; i++) game.setFlag(`IsTreasureBoxOpen.${BigInt("0x" + id(i)).toString()}`, 1);
      game.setPlayer({ position: { x: 1, y: 0, z: 0 } });
      await game.frames(3);
      game.setFlag(HEARD_FLAG, 1);
      await game.frames(300);
      await openAt(game, 0);
      const texts = rowsOf(game, "areas").rows[0]!.texts;
      assert.equal(texts.map((t) => game.ui.text(t)).join("|"), `Hyrule Field|${WORD}|22|/|44|/88`);
      for (const t of texts.slice(0, 2)) {   // (the counts beside them never give way)
        const text = game.ui.text(t), { fontSize } = game.ui.look(t.id), box = game.ui.layout(t.id);
        const wants = measure(text, text === "Hyrule Field" ? { fontSize, fontWeight: "bold" } : { fontSize }).width;
        assert.ok(fontSize >= 17 && wants <= box.width + 0.5, `"${text}" is ${wants} wide at ${fontSize}, its place ${box.width}`);
      }
    },
  },

  "tracker: the Map tab's legend is whole over the map, with pots and with another floor (bug 1098)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const CASES = [["Inside the Deku Tree", "InsideTheDekuTree", "Pot", "another floor"], ["Kokiri Forest", "KokiriForest", "Pot", "done"], ["Dodongo's Cavern", "DodongoCavern", "Chest", "another floor"]] as const;
      const id = (a: number, i: number): string => (0xabc0 + a * 16 + i).toString(16).padStart(16, "0");
      const four = [0, 1, 2, 3];
      keepSeed(game, 777, undefined, { "check_ways.txt": "", "spoiler.txt": "", "rando_hints.txt": "",
        "checks.txt": CASES.flatMap(([area, folder, name], a) => four.map((i) => `${area}|${name} ${i}|${folder}|CA|${i * 5}.0 ${i * 20}.0 0.0|-|${id(a, i)}|TBox_Rupee_Green`)).join("\n"),
        "pot_looks.txt": CASES.flatMap(([, , name], a) => (name === "Pot" ? four.map((i) => `Obj_Pot_${a}${i}|${id(a, i)}|Obj_Pot_A`) : [])).join("\n") });
      await game.start();
      game.enterMap("KokiriForest_Child");
      await pastCheck(game);
      await game.frames(300);
      await openAt(game, 1);
      const shown = areaOrder([{ name: CASES[0][0] }, { name: CASES[1][0] }, { name: CASES[2][0] }], "Kokiri Forest").map((a) => a.name);
      for (const [area, , name, last] of CASES) {
        game.ui.change(game.ui.find({ focusKey: "map:areas" }), shown.indexOf(area));
        await game.frames(30);
        const legend = game.ui.findAll({ kind: "Canvas" }).map((c) => ({ id: c, draw: (game.ui.canvas(c) as { op: string; text?: string; size: number; x: number; y: number }[]) }))
          .find((c) => c.draw.some((d) => d.op === "text" && d.text === "Map: north is up"))!;
        const box = game.ui.layout(legend.id), words = legend.draw.filter((d) => d.op === "text").map((d) => ({ x: d.x, y: d.y, width: measure(d.text!, { fontSize: d.size }).width, height: measure(d.text!, { fontSize: d.size }).height, text: d.text! }));
        log.info(`[measure] ${area}, ${name}: the legend ends at ${Math.round(words.at(-1)!.x + words.at(-1)!.width)} of ${box.width}`);
        assert.equal(words.at(-1)!.text, last);
        assert.equal(words.some((w) => w.text === "pot"), name === "Pot");
        assert.deepEqual(words.filter((w) => w.x + w.width > box.width || w.y < -1 || w.y + w.height > box.height + 1).map((w) => w.text), [], `${area}, ${name}: inside its canvas`);
        // (a mark stands 14 before its word: with less than 20 between two words it touches the one before it)
        const near = words.slice(1).map((w, i) => Math.round(w.x - words[i].x - words[i].width));
        log.info(`[measure] gaps ${near.join(", ")}, type ${words[0] && legend.draw.find((d) => d.op === "text")!.size}`);
        assert.ok(near.every((g) => g >= 20), `${area}, ${name}: ${near.join(", ")} between the words`);
      }
    },
  },
} satisfies Tests;
