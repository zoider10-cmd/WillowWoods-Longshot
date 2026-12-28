// The tracker in the player's hands: the question of Reveal, the tabs' keys shown, our page's words for its key
// (bugs 1174, 1172 and 1179).
import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { PAGE_KEY } from "../src/checkspage.tsx";
import { NEW_PLACEMENT, cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";
import { seedIdentity } from "../src/saveseed.ts";
import * as tracker from "../src/tracker.tsx";
import { TAB_TITLES, TRACKER_TITLE } from "../src/tracker.tsx";
import { pastCheck } from "./main.test.ts";
import { keepSeed } from "./seedinforce.ts";

const SEED = 771, ST = settingsStamp(cutSettings(NEW_PLACEMENT, true));
const ID = (i: number): string => (0xabd0 + i).toString(16).padStart(16, "0");
const N = 6;
const ASK = "Reveal the item? This is a spoiler for this check.";

const open = (game: FakeGame): boolean => game.ui.windows().some((w) => w.open && w.title === TRACKER_TITLE);
const at = (game: FakeGame, focusKey: string): boolean => game.ui.query({ focusKey }) !== null;
const asked = (game: FakeGame): boolean => at(game, "reveal:yes") || game.ui.query({ text: ASK }) !== null;
const focus = (game: FakeGame): string => {
  const f = game.ui.focused().control, n = game.ui.nodes().find((x) => x.id === f);
  return String(n?.props?.focusKey ?? n?.kind ?? "none");
};
const tabs = (game: FakeGame) => game.ui.find({ kind: "Tabs" });

const key = async (game: FakeGame): Promise<void> => { game.input.tapKey("F6"); await game.frames(20); };

/** A seed in force with this page of checks kept, no maker run: one area of `n`, the tracker open on its Checks tab */
async function listed(game: FakeGame, popOut = false, n = N): Promise<void> {
  const b = new PlanBuilder(SEED, ST, "tracker hands");
  b.nl = true; b.fp = FP; b.pl = NEW_PLACEMENT;
  for (const [id, v] of [["seed", SEED], ["noLogic", true], ["trust", true], ["trackerPopOut", popOut]] as const) game.setSetting(id, v);
  toParts(b.build()).slice(0, PARTS).forEach((part, i) => game.setSetting("plan" + i, part));
  const files = { "checks.txt": Array.from({ length: n }, (_, i) => `Kokiri Forest|Chest ${i}|KokiriForest|CA|${i} 0 0|-|${ID(i)}|TBox_Rupee_Green`).join("\n") + "\n" };
  game.seedStorage("profile", { [PAGE_KEY]: { seed: SEED, st: ST, fp: FP, files } });
  game.seedStorage("save", { seedOf: { seed: seedIdentity(SEED, ST) } }, { slot: 1 });
  await game.start();
  game.enterMap("KokiriForest_Child", { age: "child" });
  game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
  game.loadSlot(1);
  await pastCheck(game);
  await game.frames(60);
  await key(game);
  game.ui.change(tabs(game), 0);
  await game.frames(12);
}
const choose = async (game: FakeGame, row: number): Promise<void> => { game.ui.change(game.ui.find({ focusKey: "checks" }), row); await game.frames(12); };
/** Reveal pressed on the row's check: it asks, the cursor on Yes (as ever: the owner's choice) */
async function ask(game: FakeGame, assert: { ok(v: unknown, m?: string): void; equal(a: unknown, b: unknown, m?: string): void }, row = 2): Promise<void> {
  await choose(game, row);
  game.ui.activate(game.ui.find({ focusKey: "reveal" }));
  await game.frames(6);
  assert.ok(asked(game), "it asks");
  assert.equal(focus(game), "reveal:yes", "the cursor where it was before this change");
}

/** Two areas and a dungeon of two floors, some checks locked (HS): [area, name, folder, place, rule], in the seed's order.
 *  In the lists the chests come first, then the hearts, then the gifts. */
const PLACES = [
  ["Kokiri Forest", "Chest (locked), 1", "KokiriForest", "0.0 0.0 0.0", "HS"], ["Kokiri Forest", "Chest (locked), 2", "KokiriForest", "30.0 0.0 0.0", "HS"],
  ["Kokiri Forest", "Piece of Heart, 1", "KokiriForest", "0.0 0.0 30.0", "HS"], ["Kokiri Forest", "Piece of Heart, 2", "KokiriForest", "30.0 0.0 30.0", "-"],
  ["Kokiri Forest", "The lady of no place", "KokiriForest", "", "-"], ["Kokiri Forest", "The lady of the wood", "KokiriForest", "15.0 0.0 15.0", "-"],
  ["Lost Woods", "Chest (locked), 3", "LostWoods", "0.0 0.0 0.0", "HS"], ["Lost Woods", "Chest (locked), 4", "LostWoods", "9.0 0.0 0.0", "HS"],
  ["Inside the Deku Tree", "Chest (locked), 5", "InsideTheDekuTree", "0.0 0.0 0.0", "HS"], ["Inside the Deku Tree", "Chest, 6", "InsideTheDekuTree", "9.0 0.0 0.0", "-"],
  ["Inside the Deku Tree", "Chest, 7", "InsideTheDekuTree", "0.0 101.0 9.0", "-"], ["Inside the Deku Tree", "Chest, 8", "InsideTheDekuTree", "9.0 101.0 9.0", "-"],
  ["Inside the Deku Tree", "Chest, 9 of a floor with no picture", "InsideTheDekuTree", "0.0 -49.0 0.0", "-"],
] as const;
const PID = (i: number): string => (0xace0 + i).toString(16).padStart(16, "0");
/** That seed in force, Link in `map`, the tracker open on its Checks tab with everything shown. `more`: checks added on
 *  the tree's 1F. */
async function mixed(game: FakeGame, map = "KokiriForest_Child", more: readonly (readonly string[])[] = []): Promise<void> {
  keepSeed(game, 777, (plan) => { plan.nl = false; }, { "check_ways.txt": "", "spoiler.txt": "", "rando_hints.txt": "",
    "checks.txt": [...PLACES, ...more].map(([area, name, folder, at, rule], i) => `${area}|${name}|${folder}|CA|${at}|${rule}|${PID(i)}|TBox_Rupee_Green`).join("\n") });
  await game.start();
  game.contentData({ mapFrames: { InsideTheDekuTree: { location: "Tree", picture: "TreeMap", left: -50, right: 50, top: -50, bottom: 50,
    floors: [{ name: "3F", main: "Attic", back: null, y: 200, places: [] }, { name: "2F", main: "Upper", back: null, y: 100, places: [PID(10), PID(11)] }, { name: "1F", main: "Lower", back: null, y: 0, places: [PID(8), PID(9), ...more.map((_, i) => PID(PLACES.length + i))] },
      { name: "B1", main: null, back: null, y: -50, places: [PID(12)] }] } } });
  game.enterMap(map, { age: "child" });
  game.setPlayer({ position: { x: 0, y: 1, z: 0 } });
  await pastCheck(game);
  await game.frames(300);
  await key(game);
  await turn(game, 0);
  await press(game, "show:all");
}
const turn = async (game: FakeGame, tab: number): Promise<void> => { game.ui.change(tabs(game), tab); await game.frames(30); };
const press = async (game: FakeGame, focusKey: string): Promise<void> => { game.ui.activate(game.ui.find({ focusKey })); await game.frames(12); };
const pick = async (game: FakeGame, list: string, row: number): Promise<void> => { game.ui.change(game.ui.find({ focusKey: list }), row); await game.frames(12); };
/** The check shown in full under the lists: the one Reveal asks for (answered No). */
async function full(game: FakeGame): Promise<string> {
  const from = game.logs.length;
  await press(game, "reveal");
  const said = game.logs.slice(from).map((l) => /^tracker: (.*): Reveal asks first$/.exec(l.text)?.[1]).filter(Boolean);
  await press(game, "reveal:no");
  return said.join(" and ") || "none";
}
const MAP = 1, CHECKS = 0;
/** The Deku Tree in the list of areas: after Link's Kokiri Forest, before the Lost Woods, as D (the owner, 2026-12-26) */
const TREE = 1;

export default {
  "tracker hands: a click on the same row number in another area picks the new check (bug 1287)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const rows = (name: string, area: string, start: number) => Array.from({ length: 6 }, (_, i) =>
        [name, "Chest, " + (start + i), area, i + ".0 0.0 0.0", "-"]);
      await mixed(game, "KokiriForest_Child", [...rows("Kakariko Village", "KakarikoVillage", 30), ...rows("Graveyard", "Graveyard", 40)]);
      await turn(game, MAP);
      const list = () => game.ui.find({ focusKey: "map:checks" });
      const click = async (key: string, name: string): Promise<void> => {
        const within = game.ui.find({ focusKey: key });
        const row = game.ui.findAll({ text: name }, { within })[0];
        assert.ok(row, name);
        game.ui.click(row);
        await game.frames(12);
      };
      for (const [area, name] of [["Kakariko Village", "Chest, 34"], ["Graveyard", "Chest, 44"], ["Kakariko Village", "Chest, 34"]]) {
        await click("map:areas", area);
        assert.equal(list().props?.selected, 0, area);
        await click("map:checks", name);
        assert.ok(String(game.ui.find({ focusKey: "warp" }).props?.label).includes(name), area + " should show " + name);
      }
    },
  },
  "tracker hands: a repeated row click after changing floors picks that floor's check (bug 1287)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game, "InsideTheDekuTree");
      await turn(game, MAP);
      for (const [floor, name] of [["1F", "Chest (locked), 5"], ["2F", "Chest, 8"]]) {
        await press(game, "floor:" + floor);
        const within = game.ui.find({ focusKey: "map:checks" });
        assert.equal(within.props?.selected, 0, floor);
        game.ui.click(game.ui.findAll({ text: name }, { within })[0]);
        await game.frames(12);
        assert.ok(String(game.ui.find({ focusKey: "warp" }).props?.label).includes(name), floor + " should show " + name);
      }
    },
  },
  "tracker hands: the check chosen in one tab is the one the other shows, and the area too (bug 1189)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game);
      // (rows of the Checks tab: the chests' line, two chests, the hearts' line, two hearts (in logic first), the gifts' line, two)
      for (const [row, name] of [[5, "Piece of Heart, 1"], [8, "The lady of the wood"], [2, "Chest (locked), 2"]] as const) {
        await turn(game, CHECKS);
        await pick(game, "checks", row);
        assert.equal(await full(game), name, `row ${row}`);
        await turn(game, MAP);
        assert.equal(await full(game), name, `${name}: on the Map tab`);
      }
      for (const [row, name] of [[4, "The lady of no place"], [0, "Chest (locked), 1"], [3, "Piece of Heart, 1"]] as const) {
        await turn(game, MAP);
        await pick(game, "map:checks", row);
        assert.equal(await full(game), name, `the Map tab's row ${row}`);
        await turn(game, CHECKS);
        assert.equal(await full(game), name, `${name}: on the Checks tab`);
      }
      // (a kind's line chosen: its first check is shown, on both)
      await pick(game, "checks", 3);
      assert.equal(await full(game), "Piece of Heart, 2");
      await turn(game, MAP);
      assert.equal(await full(game), "Piece of Heart, 2", "the hearts' line: on the Map tab");
      // (another area chosen, in either: the other tab is there too, and nothing of the old one is chosen)
      const names = (): string => String(game.ui.find({ focusKey: "map:areas" }).props?.selected);
      for (let k = 0; k < 3; k++) {
        await turn(game, MAP);
        await pick(game, "map:areas", k);
        const there = await full(game), at = names();
        await turn(game, CHECKS);
        assert.equal(String(game.ui.find({ focusKey: "areas" }).props?.selected), at, `area ${k}`);
        assert.equal(await full(game), there, `area ${k}: the same check`);
      }
      await pick(game, "areas", 0);
      await turn(game, MAP);
      assert.equal(names(), "0", "chosen on the Checks tab");
    },
  },
  "tracker hands: with nothing chosen both tabs open on the area's first check in logic, else on its first (bug 1189)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game);
      assert.equal(await full(game), "Piece of Heart, 2", "the Checks tab: two chests before it are locked");
      await turn(game, MAP);
      assert.equal(await full(game), "Piece of Heart, 2", "the Map tab");
      await key(game);
      game.setState({ mode: "loading" });
      await game.frames(2);
      game.enterMap("LostWoods_Child", { age: "child" });
      await game.frames(30);
      await key(game);
      assert.equal(await full(game), "Chest (locked), 3", "none in logic there: the Map tab");
      await turn(game, CHECKS);
      assert.equal(await full(game), "Chest (locked), 3", "the Checks tab");
    },
  },
  "tracker hands: the window made again shows the check chosen, on both tabs, and asks nothing (bugs 1189, 1174)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game);
      await turn(game, MAP);
      await pick(game, "map:checks", 1);
      await press(game, "reveal");
      assert.ok(asked(game), "it asks");
      await key(game);
      await key(game);
      assert.ok(open(game) && !asked(game), "nothing asked any more");
      assert.equal(await full(game), "Chest (locked), 2", "the Map tab");
      await press(game, "reveal");
      await turn(game, CHECKS);
      assert.ok(!asked(game), "nor on the other tab, where the same check is shown");
      assert.equal(await full(game), "Chest (locked), 2", "the Checks tab");
    },
  },
  "tracker hands: opened again after Link went to another area it shows his, a choice made since stays; one in the open window stays (the owner, 2026-12-26)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game);
      const go = async (map: string): Promise<void> => {
        game.setState({ mode: "loading" });
        await game.frames(2);
        game.enterMap(map, { age: "child" });
        await game.frames(60);
      };
      const area = (): string => { const l = game.ui.find({ focusKey: "areas" }); return game.ui.text(l.children![Number(l.props?.selected)]).split(/\d/)[0].trim(); };
      const choose = async (name: string): Promise<void> => {
        const l = game.ui.find({ focusKey: "areas" });
        await pick(game, "areas", l.children!.findIndex((r) => game.ui.text(r).startsWith(name)));
        assert.equal(area(), name);
      };
      await choose("Inside the Deku Tree");
      await key(game);
      await key(game);
      assert.equal(area(), "Inside the Deku Tree", "Link has not moved: as it was");
      await key(game);
      await go("Nowhere_Child");
      await go("KokiriForest_Child");
      await key(game);
      assert.equal(area(), "Inside the Deku Tree", "a map with no checks is no other area");
      await key(game);
      await go("LostWoods_Child");
      await key(game);
      assert.equal(area(), "Lost Woods", "he is somewhere else: there");
      assert.equal(await full(game), "Chest (locked), 3", "and nothing of the old choice");
      await choose("Kokiri Forest");
      await pick(game, "checks", 5);
      await key(game);
      await key(game);
      assert.equal(area(), "Kokiri Forest", "chosen since he came");
      assert.equal(await full(game), "Piece of Heart, 1");
      await key(game);
      await go("KokiriForest_Child");
      await go("LostWoods_Child");
      await key(game);
      assert.equal(area(), "Lost Woods", "away and back counts too");
    },
  },
  "tracker hands: a check the Show filter hides, or with no place on the map, stays the one chosen on the Map tab (bug 1189)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game);
      const faults = game.logs.filter((l) => l.level === "error").length;
      await pick(game, "checks", 2);
      await press(game, "show:in");
      const other = await full(game);
      assert.ok(["Piece of Heart, 2", "The lady of no place", "The lady of the wood"].includes(other), `the Checks tab shows one it lists: ${other}`);
      await turn(game, MAP);
      assert.equal(await full(game), "Chest (locked), 2", "the Map tab lists every check, whatever Show says");
      // (chosen on the Map tab, never listed on the Checks tab: the first in logic there, and the choice is kept)
      await pick(game, "map:checks", 0);
      await turn(game, CHECKS);
      assert.equal(await full(game), "Piece of Heart, 2");
      await press(game, "show:all");
      assert.equal(await full(game), "Chest (locked), 1", "shown again: it is still the one chosen");
      await pick(game, "checks", 7);
      assert.equal(await full(game), "The lady of no place");
      await turn(game, MAP);
      assert.equal(await full(game), "The lady of no place", "listed and shown in full, no mark on the map");
      assert.match(game.ui.text(), /Where the checks are, north up/, "the whole area's map");
      const canvases = game.ui.findAll({ kind: "Canvas" }).filter((c) => { try { return game.ui.layout(c).width === 600; } catch { return false; } });
      const rings = canvases.flatMap((c) => game.ui.canvas(c) as { op: string; r?: number }[]).filter((c) => c.op === "circle" && c.r === 13).length;
      assert.deepEqual([canvases.length, rings], [2, 0], "the map and its legend, no ring");
      assert.equal(game.logs.filter((l) => l.level === "error").length, faults, "no fault");
    },
  },
  "tracker hands: in a dungeon the Map tab opens on the floor of the check chosen, on Link's with none chosen (bug 1189)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game, "InsideTheDekuTree");
      const floor = (): string => /(\S+) · \d+ checks?\b/.exec(game.ui.text())?.[1] ?? "all";
      await turn(game, MAP);
      await game.frames(60);
      assert.deepEqual([floor(), await full(game)], ["1F", "Chest, 6"], "none chosen: Link's floor, as ever");
      await turn(game, CHECKS);
      await pick(game, "checks", 2);
      assert.equal(await full(game), "Chest, 7");
      await turn(game, MAP);
      assert.deepEqual([floor(), await full(game)], ["2F", "Chest, 7"], "its floor, not Link's");
      // (a floor chosen on the Map tab shows a check of its own: the Checks tab shows that one)
      await press(game, "floor:1F");
      assert.deepEqual([floor(), await full(game)], ["1F", "Chest, 6"]);
      await turn(game, CHECKS);
      assert.equal(await full(game), "Chest, 6");
      // (All floors: the check chosen is there too and stays, and so does the view when another is chosen)
      await turn(game, MAP);
      await press(game, "floor:all");
      assert.deepEqual([floor(), await full(game)], ["all", "Chest, 6"]);
      await pick(game, "map:checks", 1);
      assert.deepEqual([floor(), await full(game)], ["all", "Chest, 7"]);
      // (a check of a floor with no picture: the whole view, no floor of bare marks)
      await turn(game, CHECKS);
      await pick(game, "checks", 4);
      assert.equal(await full(game), "Chest, 9 of a floor with no picture");
      await turn(game, MAP);
      assert.deepEqual([floor(), await full(game)], ["all", "Chest, 9 of a floor with no picture"]);
    },
  },
  "tracker hands: in a dungeon the map's floor follows Link and the check chosen stays chosen, on both tabs, wherever he goes (bug 1189)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game);
      const floor = (): string => /(\S+) · \d+ checks?\b/.exec(game.ui.text())?.[1] ?? "all";
      const ringed = (): boolean => game.ui.findAll({ kind: "Canvas" }).some((c) => { try { return (game.ui.canvas(c) as { op: string; r?: number }[]).some((x) => x.op === "circle" && x.r === 13); } catch { return false; } });
      const walk = async (y: number): Promise<void> => { game.setPlayer({ position: { x: 0, y, z: 0 } }); await game.frames(90); };
      const NINE = "Chest, 8", faults = game.logs.filter((l) => l.level === "error").length;
      /** The map's floor, the check in full on it, whether it is ringed; then the check on the other tab */
      const both = async (want: string, name: string, ring: boolean, why: string): Promise<void> => {
        await turn(game, MAP);
        assert.deepEqual([floor(), await full(game), ringed()], [want, name, ring], why);
        await turn(game, CHECKS);
        assert.equal(await full(game), name, `${why}: the Checks tab`);
      };
      // looked up outside: its floor; he walks in, the tracker closed: the map is on his floor, the check still chosen
      await pick(game, "areas", TREE);
      await pick(game, "checks", 3);
      await both("2F", NINE, true, "chosen outside");
      await key(game);
      game.setState({ mode: "loading" });
      await game.frames(2);
      game.enterMap("InsideTheDekuTree", { age: "child" });
      await walk(1);
      await key(game);
      await both("1F", NINE, false, "walked in");
      // up to its floor: the ring is back; and down again
      await walk(101);
      await both("2F", NINE, true, "on its floor");
      await walk(1);
      await both("1F", NINE, false, "down again");
      // (on a floor with no picture: as with none, its own floor)
      await walk(-49);
      await both("2F", NINE, true, "on a floor with no picture");
      // chosen anew where he stands: its floor, until he is on another; Reveal's question goes on through it
      await walk(1);
      await pick(game, "checks", 2);
      await both("2F", "Chest, 7", true, "chosen on 1F");
      await pick(game, "checks", 1);
      await both("1F", "Chest, 6", true, "one of his own floor");
      await turn(game, MAP);
      await press(game, "reveal");
      const was = focus(game);
      await walk(101);
      assert.deepEqual([floor(), asked(game), focus(game), ringed()], ["2F", true, was, false], "he walks beside the question: it stays, and the cursor on it");
      await press(game, "reveal:no");
      // (with the ring on no row, each row of the floor can be chosen, the first too)
      await pick(game, "map:checks", 0);
      assert.deepEqual([floor(), await full(game), ringed()], ["2F", "Chest, 7", true]);
      // Warp here keeps it
      await walk(1);
      await turn(game, CHECKS);
      await pick(game, "checks", 3);
      await game.frames(60);
      await press(game, "warp");
      await game.frames(240);
      assert.ok(game.logs.some((l) => l.text === "go there: Chest, 8: in play 1.5 s, putting Link"), "Warp here went");
      await walk(101);   // (the fake game does not put him there itself)
      if (!open(game)) await key(game);
      await both("2F", NINE, true, "after Warp here");
      // a floor he pressed stays till the tab is left
      await turn(game, MAP);
      await press(game, "floor:1F");
      await walk(101);
      await walk(1);
      await walk(101);
      assert.deepEqual([floor(), await full(game)], ["1F", "Chest, 6"], "the floor pressed stays");
      assert.equal(game.logs.filter((l) => l.level === "error").length, faults, "no fault");
    },
  },
  "tracker hands: with the check chosen on another floor, the Map tab's list chooses only the row the player points at or steps to (bug 1189)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game, "InsideTheDekuTree", [["Inside the Deku Tree", "Chest, 6b", "InsideTheDekuTree", "18.0 0.0 0.0", "-"]]);
      const walk = async (y: number): Promise<void> => { game.setPlayer({ position: { x: 0, y, z: 0 } }); await game.frames(90); };
      const list = () => game.ui.find({ focusKey: "map:checks" });
      const click = async (row?: string): Promise<void> => { game.ui.click(row ? game.ui.findAll({ text: row }, { within: list() })[0] : list()); await game.frames(12); };
      const faults = (): number => game.logs.filter((l) => l.level === "error").length, before = faults();
      /** The check in full, read off a button's words: the cursor is not moved, as full() does */
      const shown = (): string => /^Warp here \(cheat\): (.*?)(?: \(not in logic yet\))?$/.exec(String(game.ui.find({ focusKey: "warp" }).props?.label))?.[1] ?? "";
      const nav = async (to: "confirm" | "down"): Promise<void> => {
        assert.equal(focus(game), "map:checks", `${to}: the cursor is in the list`);
        game.ui.nav(to);
        await game.frames(12);
      };
      const LAST = "Chest (locked), 5";   // (1F's third row; 2F has two)
      // a check of 2F chosen, he stands on 1F; a click on the blank, or confirm, chooses none
      await walk(101);
      await turn(game, MAP);
      await pick(game, "map:checks", 1);
      await walk(1);
      await click();
      await nav("confirm");
      assert.equal(shown(), "Chest, 8", "no row yet: the blank and confirm");
      // a row clicked is chosen; up on 2F, where the List's own row is past the end: the same
      assert.match(game.ui.text(list()), /Chest, 6 .*Chest, 6b.*Chest \(locked\), 5/, "1F: three rows");
      await click(LAST);
      assert.equal(shown(), LAST, "the row clicked");
      await walk(101);
      await nav("confirm");
      assert.deepEqual([shown(), faults()], [LAST, before], "a row past the end: confirm");
      await click();
      assert.deepEqual([shown(), faults()], [LAST, before], "a row past the end: the blank");
      // the same with a row that is there: the second of 2F, then of 1F
      await click("Chest, 8");
      await walk(1);
      await nav("confirm");
      assert.equal(shown(), "Chest, 8", "a row that is there: confirm");
      await click();
      assert.equal(shown(), "Chest, 8", "a row that is there: the blank");
      // (that very row can still be chosen by a click)
      await click("Chest, 6b");
      assert.equal(shown(), "Chest, 6b", "the row the List had by itself, clicked");
      // the pad: from no row Down goes to the first, then on, the cursor in the list all the while
      await walk(101);
      await nav("down");
      assert.equal(shown(), "Chest, 7", "Down: the first row");
      await nav("down");
      assert.equal(shown(), "Chest, 8", "and the next");
      // the cursor on Reveal's question is left there
      await press(game, "reveal");
      await walk(1);
      assert.deepEqual([asked(game), focus(game), faults()], [true, "reveal:yes", before], "the question, the cursor on it, no fault");
    },
  },
  "tracker hands: a dungeon's floor with a picture and no check has its button and opens when Link stands on it, with his mark (bug 1215)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game, "InsideTheDekuTree");
      const walk = async (y: number): Promise<void> => { game.setPlayer({ position: { x: 0, y, z: 0 } }); await game.frames(90); };
      const floor = (): string => /(\S+ · \d+ checks?)\b/.exec(game.ui.text())?.[1] ?? "all";
      const drawn = (op: string): number => game.ui.findAll({ kind: "Canvas" }).flatMap((c) => { try { return game.ui.canvas(c) as { op: string; points?: unknown[]; closed?: boolean; r?: number }[]; } catch { return []; } })
        .filter((x) => (op === "link" ? x.op === "path" && x.closed && x.points?.length === 3 : x.op === "circle" && x.r === 13)).length;
      const NOTHING = "Nothing to show here with this choice.", faults = (): number => game.logs.filter((l) => l.level === "error").length, before = faults();
      await turn(game, MAP);
      const links = drawn("link");
      assert.equal(floor(), "1F · 2 checks");
      // his floor, none chosen: his mark, a line for the list, no check in full
      await walk(201);
      assert.deepEqual([floor(), drawn("link"), drawn("ring")], ["3F · 0 checks", links, 0]);
      assert.ok(game.ui.query({ text: NOTHING }), "the list says so");
      // (no other floor's check under the empty list: the owner, 2026-12-28)
      const boxed = (): number => game.ui.findAll({ focusKey: "warp" }).length;
      assert.equal(boxed(), 0, "no check in full on a floor without one");
      await turn(game, CHECKS);
      // a check chosen on another floor stays, as ever
      await walk(1);
      await pick(game, "checks", 1);
      await turn(game, MAP);
      assert.deepEqual([floor(), await full(game), drawn("ring") > 0], ["1F · 2 checks", "Chest, 6", true], "its own floor");
      await walk(201);
      assert.deepEqual([floor(), boxed(), drawn("ring")], ["3F · 0 checks", 0, 0]);
      // (pressed: the choice is left as it was)
      await walk(101);
      await press(game, "floor:3F");
      assert.deepEqual([floor(), boxed()], ["3F · 0 checks", 0]);
      await turn(game, CHECKS);
      assert.equal(await full(game), "Chest, 6", "the one chosen stays chosen");
      await turn(game, MAP);
      await press(game, "floor:1F");
      assert.ok(floor().startsWith("1F") && !game.ui.query({ text: NOTHING }));
      // the cursor in the list as its rows go: it is on something, and the list is there again after
      await turn(game, CHECKS);
      await turn(game, MAP);
      await walk(1);
      game.ui.click(game.ui.find({ focusKey: "map:checks" }));
      await game.frames(6);
      await walk(201);
      assert.notEqual(focus(game), "none", "the cursor is not lost");
      await walk(1);
      assert.ok(at(game, "map:checks"));
      assert.equal(faults(), before, "no fault");
    },
  },
  "tracker hands: the pad goes off a floor with an empty list and back into the next one's (the review of bug 1215)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game, "InsideTheDekuTree");
      const nav = async (to: "up" | "down" | "left" | "right" | "confirm"): Promise<string> => { game.ui.nav(to); await game.frames(12); return focus(game); };
      const faults = (): number => game.logs.filter((l) => l.level === "error").length, before = faults();
      await turn(game, MAP);
      game.ui.click(game.ui.find({ focusKey: "floor:3F" }));
      await game.frames(12);
      assert.equal(focus(game), "floor:3F");
      assert.ok(game.ui.query({ text: "Nothing to show here with this choice." }) && !at(game, "map:checks"), "an empty list");
      const on: string[] = [];
      for (const to of ["down", "up", "left", "right"] as const) {
        game.ui.click(game.ui.find({ focusKey: "floor:3F" }));
        await game.frames(12);
        on.push(`${to} ${await nav(to)}`);
      }
      log.info(`[measure] off the empty floor's button: ${on.join(", ")}`);
      assert.ok(!on.some((o) => o.endsWith(" none")), on.join(", "));
      // the next floor by the pad alone, and down into its list
      game.ui.click(game.ui.find({ focusKey: "floor:3F" }));
      await game.frames(12);
      assert.equal(await nav("right"), "floor:2F");
      assert.equal(await nav("confirm"), "floor:2F", "the cursor stays on the button pressed");
      assert.ok(at(game, "map:checks"), "the next floor's list");
// (down of these buttons are the chosen check's own, as before this change; the list is up of those, on the left)
      const way: string[] = [];
      for (const to of ["down", "left", "up"] as const) way.push(await nav(to));
      assert.deepEqual(way, ["warp", "reveal", "map:checks"]);
      assert.equal(faults(), before);
    },
  },
  "tracker hands: a dungeon seen from outside never opens on a floor without a check (bug 1215)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game);
      for (const i of [8, 9, 10, 11, 12]) game.checkPlace(PID(i), { map: "InsideTheDekuTree" });
      await game.frames(60);
      await turn(game, MAP);
      await pick(game, "map:areas", TREE);
      await game.frames(30);
      assert.ok(at(game, "floor:3F"), "its button is there");
      assert.doesNotMatch(game.ui.text(), /· 0 checks/);
    },
  },
  "tracker hands: Reveal's question does not come back when the check shown with none chosen changes and changes back (bug 1174)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game, "InsideTheDekuTree");
      const walk = async (y: number): Promise<void> => { game.setPlayer({ position: { x: 0, y, z: 0 } }); await game.frames(90); };
      for (const tab of [CHECKS, MAP]) {
        await walk(1);
        await turn(game, tab);
        await press(game, "reveal");
        assert.ok(asked(game), "it asks");
        await walk(101);
        assert.ok(!asked(game), "another check shown");
        await walk(1);
        assert.ok(!asked(game), `${TAB_TITLES[tab]}: back again, nothing asked`);
      }
    },
  },
  "tracker hands: a dungeon seen from outside whose first check in logic is on no floor with a picture: the same check on both tabs (bug 1189)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await mixed(game);
      for (const i of [9, 10, 11]) game.checkPlace(PID(i), { map: "InsideTheDekuTree" });
      await game.frames(60);
      await pick(game, "areas", TREE);
      assert.equal(await full(game), "Chest, 9 of a floor with no picture");
      await turn(game, MAP);
      await game.frames(30);
      assert.equal(await full(game), "Chest, 9 of a floor with no picture", "the Map tab");
      assert.ok(!/\S+ · \d+ checks?\b/.test(game.ui.text()), "the whole view");
    },
  },
  "tracker hands: Reveal's question goes when the tracker closes, however it closes (bug 1174)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await listed(game);
      const ways: [string, () => void][] = [
        ["B or Esc", () => game.ui.nav("back")],
        ["its close box", () => game.ui.close(TRACKER_TITLE)],
        ["its key or the pause menu", () => game.input.tapKey("F6")],
      ];
      for (const [how, shut] of ways) {
        await ask(game, assert);
        shut();
        await game.frames(10);
        assert.ok(!open(game), `${how}: closed`);
        await key(game);
        assert.ok(open(game) && at(game, "reveal"), `${how}: open again on a check`);
        assert.ok(!asked(game), `${how}: nothing asked any more`);
        assert.ok(focus(game) !== "reveal:yes", `${how}: the cursor on ${focus(game)}`);
      }
      // (made anew without a closing: a click beside it, then a press the game reads)
      const TAKEN = "tracker: the game had the input again (a click outside it): taken back";
      const taken = (): number => game.logs.filter((l) => l.text === TAKEN).length;
      await ask(game, assert);
      await game.frames(30);
      const was = taken();
      game.ui.clickOutside();
      await game.frames(2);
      game.input.setPad({ buttons: { a: true } });
      await game.frames(2);
      game.input.setPad({ buttons: { a: false } });
      await game.frames(20);
      assert.equal(taken(), was + 1, "taken back");
      assert.ok(open(game) && at(game, "reveal") && !asked(game), "made anew: nothing asked");
    },
  },
  "tracker hands: Reveal's question goes when another check, a heading or another tab is chosen (bug 1174)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await listed(game);
      for (const [why, away] of [["another check", 4], ["the heading over them", 0]] as const) {
        await ask(game, assert);
        await choose(game, away);
        await choose(game, 2);
        assert.ok(at(game, "reveal") && !asked(game), `${why} and back: nothing asked`);
      }
      // (the first check, row 1, is the one the Map tab has chosen too: the question must not go on there, where it stood
      //  with the cursor on Yes)
      for (const [t, row] of [[1, 1], [1, 2], [2, 1], [2, 2]]) {
        await ask(game, assert, row);
        game.ui.change(tabs(game), t);
        await game.frames(12);
        assert.ok(!asked(game) && focus(game) !== "reveal:yes", `row ${row}, ${TAB_TITLES[t]}: nothing asked`);
        if (t === 1) assert.ok(at(game, "reveal"), "a check chosen on the Map tab");
        game.ui.change(tabs(game), 0);
        await game.frames(12);
        assert.ok(at(game, "reveal") && !asked(game), `row ${row}, ${TAB_TITLES[t]} and back: nothing asked`);
      }
      // (while it stays, it waits; and its answers do what they did)
      await ask(game, assert);
      await game.frames(120);
      assert.ok(asked(game), "left alone it waits");
      game.ui.activate(game.ui.find({ focusKey: "reveal:no" }));
      await game.frames(6);
      assert.ok(!asked(game) && !/Holds: /.test(game.ui.text()), "No: not shown");
      await ask(game, assert);
      game.ui.activate(game.ui.find({ focusKey: "reveal:yes" }));
      await game.frames(6);
      assert.ok(!asked(game) && /Holds: /.test(game.ui.text()), "Yes: shown");
    },
  },
  "tracker hands: Reveal's question does not go on from one tab to the next with the same check chosen there (bug 1174)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      // (one check, so that the new tab is drawn whole in the frame the old one goes, as in the game: with more the fake
      //  game draws the chosen check's box a frame later, and the question was gone by then)
      await listed(game, false, 1);
      for (const [turn, [from, to]] of [[0, 1], [1, 0], [0, 1], [1, 0]].entries()) {
        const why = `turn ${turn + 1}, ${TAB_TITLES[from]} to ${TAB_TITLES[to]}`;
        game.ui.change(tabs(game), from);
        await game.frames(60);
        game.ui.activate(game.ui.find({ focusKey: "reveal" }));
        await game.frames(6);
        assert.ok(asked(game), `${why}: it asks`);
        game.ui.change(tabs(game), to);
        for (let k = 1; k <= 12; k++) {
          await game.frames(1);
          assert.ok(!asked(game) && focus(game) !== "reveal:yes", `${why}, frame ${k}: nothing asked`);
        }
        assert.ok(at(game, "reveal"), `${why}: the check chosen there too`);
      }
    },
  },
  "tracker hands: the tabs show their keys while the tracker has the controls, and Q and R turn them (bug 1172)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await listed(game);
      const now = (): number => Number(tabs(game).props?.selected ?? -1);
      const list = JSON.stringify(game.ui.layout(game.ui.find({ focusKey: "checks" })));
      log.info(`[measure] the list ${list}, the tabs ${JSON.stringify(game.ui.layout(tabs(game)))}`);
      for (const [vk, to] of [[0x52, 1], [0x52, 2], [0x51, 1], [0x51, 0]]) {
        game.ui.key(vk);
        await game.frames(12);
        assert.equal(now(), to, `${String.fromCharCode(vk)}: ${TAB_TITLES[to]}`);
      }
      assert.equal(JSON.stringify(game.ui.layout(game.ui.find({ focusKey: "checks" }))), list, "the list as high as before");
      await key(game);
      // beside the running game: Link has the keys until the tracker is clicked, so none are shown till then
      game.setSetting("trackerPopOut", true);
      await key(game);
      const high = JSON.stringify(game.ui.layout(tabs(game)));
      game.ui.key(0x52);
      await game.frames(12);
      assert.ok(open(game) && now() === 0, "R is Link's");
      game.ui.click(game.ui.find({ focusKey: "areas" }));
      await game.frames(30);
      assert.ok(game.ui.query({ text: "Click the game to control Link again." }), "clicked: the tracker has the controls");
      log.info(`[measure] the tabs ${high}, then ${JSON.stringify(game.ui.layout(tabs(game)))}`);
      game.ui.key(0x52);
      await game.frames(12);
      assert.equal(now(), 1, "R turns them");
      game.ui.key(0x51);
      await game.frames(12);
      assert.equal(now(), 0, "Q turns them back");
      game.ui.clickOutside();
      await game.frames(30);
      game.ui.key(0x52);
      await game.frames(12);
      assert.equal(now(), 0, "the game clicked: R is Link's again");
      // (the fake game tells no `prompts` of a Tabs: the rule by itself, and by Q and R, which turn a window's tabs only
      //  where their keys are shown)
      assert.deepEqual([tracker.showsTabKeys(true, false), tracker.showsTabKeys(false, false), tracker.showsTabKeys(false, true)], [true, false, true]);
      await key(game);
    },
  },
  "tracker hands: our page names the tracker's own key, the one the player chose (bug 1179)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await game.start();
      const said = (): string => /Open the tracker with .*? menu\./.exec(game.ui.text())?.[0] ?? "";   // (the page in the Mods tab)
      await game.frames(5);
      assert.equal(said(), "Open the tracker with F6 or the pause menu.", "as ever");
      game.setSetting("tracker_open", { key: "F7", pad: null });
      await game.frames(5);
      assert.equal(said(), "Open the tracker with F7 or the pause menu.");
      game.setSetting("tracker_open", { key: null, pad: "ls+rs" });
      await game.frames(5);
      assert.equal(said(), "Open the tracker with the pause menu.", "no key: none named");
    },
  },
} satisfies Tests;
