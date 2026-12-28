// The tracker with its pop-out box on (the setting trackerPopOut): the owner, 2026-12-23: "keep it running when its
// popped out". Longshot tells a mod nothing of a window popped out (nightly 1859: no property, no event, and the fake
// game cannot pop one out), so the rule is the setting's: on, the open tracker takes no pause and leaves the game its
// input; off, it holds the game and takes the input back, as it always has.

import type { FakeGame, Tests, UiTreeNode } from "longshot/testing";
import log from "longshot/log";
import { measure } from "longshot/ui";
import { chestFlag, checkLabel, readChecks, type Check } from "../src/checks.ts";
import { PAGE_KEY } from "../src/checkspage.tsx";
import { NEW_PLACEMENT, cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";
import { seedIdentity } from "../src/saveseed.ts";
import { HOME_WORDS } from "../src/goto.ts";
import { SAVE_SEED_WORDS } from "../src/saveguard.ts";
import { LINK } from "../src/trackview.ts";
import * as tracker from "../src/tracker.tsx";
import { TAB_TITLES, TRACKER_TITLE } from "../src/tracker.tsx";
import { CAPTURE_FILE, MENU_FILE, fieldFile } from "../src/mapload.ts";
import { MENU_MS } from "../src/playhold.ts";
import { HELD_BY } from "./seedinforce.ts";
import { madeSeed } from "./checks.test.ts";
import { pastCheck } from "./main.test.ts";
import { bntx, bymlLE, voidBlock } from "./mapfiles.ts";
import { refWorld as world } from "./worldref.ts";

/** The owner's words, 2026-12-23 */
const LINE = "Click the game to control Link again.";
/** While the tracker has not the mouse. A PROPOSAL: the owner has not approved these words yet (2026-12-27) */
const USE = "Click here to use the tracker";
const TAKEN = "tracker: the game had the input again (a click outside it): taken back";
const open = (game: FakeGame): boolean => game.ui.windows().some((w) => w.open && w.title === TRACKER_TITLE);
const root = (game: FakeGame): number | undefined => game.ui.window(TRACKER_TITLE)?.root;
const winText = (game: FakeGame): string => {
  const t = game.ui.tree().find((x) => x.root === root(game));
  return t ? game.ui.text(t.node) : "";
};
const takenBack = (game: FakeGame): number => game.logs.filter((l) => l.text === TAKEN).length;
const key = async (game: FakeGame): Promise<void> => { game.input.tapKey("F6"); await game.frames(10); };
/** A click on the game, then a press of the pad: what the game reads, not the tracker */
const playOn = async (game: FakeGame): Promise<void> => {
  await game.frames(30);
  game.ui.clickOutside();
  await game.frames(2);
  game.input.setPad({ buttons: { a: true } });
  await game.frames(2);
  game.input.setPad({ buttons: { a: false } });
  await game.frames(4);
};

/** Where the last tab ends in the window: Longshot's own tabs, each its words at 24 px and 21.5 px either side, 5 px apart
 *  (checked against the picture of bug 815: 521 px); then the tab keys either side of them, the wider ones, a controller's
 *  (bug 1172; Longshot's crates/ui paint.rs: TAB_CAP_W 40 and TAB_CAP_GAP 10 each) */
const tabsEnd = (): number => TAB_TITLES.reduce((w, t) => w + measure(t, { fontSize: 24 }).width + 43, 5 * (TAB_TITLES.length - 1)) + 2 * (40 + 10);
/** How many lines `text` takes at `size` px in `room` px, broken at its spaces */
function linesIn(text: string, size: number, room: number): number {
  let lines = 1, line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, { fontSize: size }).width > room) { lines++; line = word; } else line = next;
  }
  return lines;
}
/** Whether the game has the controls now. (By the windows' focus, which the game asks: the fake game's pad read is
 *  the test's own, the focus or not.) */
const gamePlays = (game: FakeGame): boolean => game.ui.focused().window === null && game.ui.window(TRACKER_TITLE)?.focused === false;
/** The help bar: its prompts and their words (the fake game's tree keeps no prompt's action) */
const help = (game: FakeGame): string[] => {
  const nodes = game.ui.nodes(), byId = new Map(nodes.map((n) => [n.id, n]));
  return game.ui.findAll({ kind: "ButtonPrompt" }).map((n) => game.ui.text(byId.get(n.parent!)!).trim());
};

/** A seed of the real maker's in force, Link in Kokiri Forest, its checks read. */
async function seeded(game: FakeGame, popOut: boolean, files?: () => void): Promise<Check[]> {
  const kept = await madeSeed(game, 31);
  game.setSetting("trackerPopOut", popOut);
  game.fresh();
  files?.();
  game.enterMap("KokiriForest_Child");
  await game.waitFor(() => game.logs.some((l) => /^checks: \d+ checks in /.test(l.text)), 600);
  const cs = readChecks(kept.files);
  await game.frames(cs.length / 8 + 40);
  await pastCheck(game);
  return cs;
}

/** Seed 771's plan in force at the start, no maker run, with this page of checks kept. */
const PLAN_SEED = 771, PLAN_ST = settingsStamp(cutSettings(NEW_PLACEMENT, true));
function applyPlan(game: FakeGame, files: Record<string, string>): void {
  const b = new PlanBuilder(PLAN_SEED, PLAN_ST, "tracker out");
  b.nl = true; b.fp = FP; b.pl = NEW_PLACEMENT;
  game.setSetting("seed", PLAN_SEED);
  game.setSetting("noLogic", true);
  game.setSetting("trust", true);
  const parts = toParts(b.build());
  if (parts.length > PARTS) throw new Error("the plan does not fit");
  parts.forEach((part, i) => game.setSetting("plan" + i, part));
  game.seedStorage("profile", { [PAGE_KEY]: { seed: PLAN_SEED, st: PLAN_ST, fp: FP, files } });
}

/** A busy made-up picture of Kokiri Forest: thousands of rectangles, as the game's own pictures have */
function busyPicture(game: FakeGame): void {
  game.romfs.add(MENU_FILE, bymlLE({ MapMenuParamArray: [{ BancName: ["KokiriForest_Child"], TextureName: ["KokiriForest_Child_00"] }] }));
  game.romfs.add(CAPTURE_FILE, bymlLE({ MapCaptureParamArray: [{ CameraPos: { X: -5, Y: 0, Z: -12 }, Height: 300 }] }));
  const shade = (x: number, y: number): number => 40 + 30 * ((x * 7 + y * 13 + ((x * y) % 5)) % 6);
  game.romfs.add(fieldFile("KokiriForest_Child_00"), bntx(500, 350, (x, y) => voidBlock(shade(x, y), 140, 70, 255)));
}

/** The map's canvas: the one Link's triangle is drawn on; where, or null */
function linkDrawn(game: FakeGame): string | null {
  const want = JSON.stringify(game.ui.color(LINK));
  for (const c of game.ui.findAll({ kind: "Canvas" }) as UiTreeNode[])
    for (const d of game.ui.canvas(c) as { op: string; fill?: unknown; points?: unknown }[])
      if (d.op === "path" && JSON.stringify(d.fill) === want) return JSON.stringify(d.points);
  return null;
}

export default {
  "tracker out: with the pop-out box on, the game runs beside the open tracker and keeps its input": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, true);
      for (let i = 1; i <= 3; i++) {
        await key(game);
        assert.ok(open(game), `opened, time ${i}`);
        assert.equal(game.paused, false, `the game runs on, time ${i}`);
        const was = root(game);
        await playOn(game);
        assert.equal(takenBack(game), 0, "the input is left to the game");
        assert.equal(root(game), was, "and the window is not made again (one popped out would come back)");
        assert.equal(game.paused, false);
        await key(game);
        assert.ok(!open(game), "its key closes it");
        assert.equal(game.paused, false);
      }
      // its own close box
      await key(game);
      game.ui.close(game.ui.window(TRACKER_TITLE)!);
      await game.frames(5);
      assert.ok(!open(game));
      assert.equal(game.paused, false);
      assert.deepEqual(game.faults, []);
    },
  },

  "tracker out: with the pop-out box off, the open tracker holds the game and takes the input back, as ever": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, false);
      await key(game);
      assert.equal(game.paused, true, "held");
      const was = root(game);
      await playOn(game);
      assert.equal(takenBack(game), 1, "the input taken back");
      assert.notEqual(root(game), was);
      assert.equal(game.paused, true, "held through it");
      await key(game);
      assert.equal(game.paused, false, "let go");
    },
  },

  "tracker out: with the pop-out box on, the tracker opens without the controls: Link keeps the keys and the pad with nothing clicked, and its key closes it": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, true);
      await key(game);
      await game.frames(30);
      assert.ok(open(game));
      assert.ok(gamePlays(game), "opened without the controls");
      assert.match(winText(game), /Kokiri Forest/);
      // the help bar says only what works with nothing clicked: its key
      assert.deepEqual(help(game), ["Close"]);
      assert.doesNotMatch(winText(game), /Choose a check|Press a button|to the buttons/);
      // (the Map tab chosen, then opened anew on it: a tab is chosen with the controls, which its line then says)
      game.ui.change(game.ui.find({ kind: "Tabs" }), 1);
      await key(game);
      await key(game);
      assert.ok(gamePlays(game), "nor on another tab");
      assert.deepEqual(help(game), ["Close"], "the Map tab's too");
      await key(game);
      assert.ok(!open(game), "its key closes it, the game having the controls");
      // clicked, the controls are the tracker's (Longshot's own rule), and its key closes it as well
      await key(game);
      game.ui.click(game.ui.find({ focusKey: "map:areas" }));
      await game.frames(5);
      assert.equal(game.ui.window(TRACKER_TITLE)?.focused, true, "clicked");
      await key(game);
      assert.ok(!open(game), "its key closes it clicked");
      assert.deepEqual(game.faults, []);
    },
  },

  "tracker out: with the pop-out box on, the tracker clicked says how Link gets the controls back, on every tab, until he has them": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, true);
      const says = (): boolean => winText(game).includes(LINE);
      const mine = (): boolean => game.ui.window(TRACKER_TITLE)?.focused === true;
      const tab = async (i: number): Promise<void> => { game.ui.change(game.ui.find({ kind: "Tabs" }), i); await game.frames(5); };
      /** Every frame of these: the tracker has the controls and says so */
      const stays = async (n: number, what: string): Promise<void> => {
        for (let k = 0; k < n; k++) { await game.frames(1); assert.ok(mine() && says(), `${what}, frame ${k + 1}: the controls ${mine()}, the line ${says()}: ${winText(game).slice(-200)}`); }
      };
      await key(game);
      await game.frames(30);
      assert.ok(gamePlays(game) && !says(), "not as it opens");
      // a row clicked; then control to control, tab to tab, never gone between two
      game.ui.click(game.ui.find({ focusKey: "areas" }));
      await game.frames(4);
      await stays(2, "a click on the areas");
      assert.deepEqual(help(game), ["Close", "Choose a check", "Areas ← · → to the buttons", "Press a button"], "what works now");
      for (const to of ["right", "right", "left", "down", "down", "left"] as const) { game.ui.nav(to); await stays(4, to); }
      game.ui.click(game.ui.find({ focusKey: "show:all" }));
      await stays(6, "a button");
      for (let i = 1; i < 6; i++) { game.ui.nav("tabNext"); await stays(8, `the next tab, ${i}`); }
      // a click on the game: gone at once; pressing on with Link, it stays away
      game.ui.click(game.ui.find({ focusKey: "areas" }));
      await stays(4, "the areas again");
      game.ui.clickOutside();
      await game.frames(4);
      assert.ok(gamePlays(game) && !says(), "gone with the click on the game");
      // (the pointer over it, unclicked, is no focus)
      game.ui.hover(game.ui.find({ focusKey: "show:all" }));
      await game.frames(6);
      assert.ok(gamePlays(game) && !says(), "the pointer over a button");
      game.ui.hover(null);
      const step = async (): Promise<void> => {
        game.input.setPad({ buttons: { a: true } });
        await game.frames(3);
        assert.ok(!says(), "Link has the controls");
        game.input.setPad({ buttons: { a: false } });
        for (let k = 0; k < 40; k++) { await game.frames(1); assert.ok(!says(), "and keeps them"); }
        assert.deepEqual(help(game), ["Close"]);
      };
      await step();
      // clicked again where it was clicked last (the same row, no control's focus moves), and on its blank
      for (const what of ["the same row", "the same row once more"]) {
        game.ui.click(game.ui.find({ focusKey: "areas" }));
        await game.frames(4);
        await stays(2, what);
        game.ui.clickOutside();
        await step();
      }
      game.ui.click(game.ui.find({ kind: "Text", text: /Area: done/ }));
      await game.frames(4);
      await stays(2, "its blank");
      game.ui.clickOutside();
      await step();
      game.ui.move(TRACKER_TITLE, 6, 4);
      await game.frames(4);
      await stays(2, "its title bar dragged");
      // (the tabs' strip has no sign of its own: until Link's first press)
      game.ui.click(game.ui.find({ kind: "Tabs" }));
      await stays(6, "the tabs' strip");
      game.ui.clickOutside();
      await game.frames(4);
      await step();
      game.ui.click(game.ui.find({ focusKey: "areas" }));
      await game.frames(4);
      // each tab: the line whole, in the window, under all the tab shows, which is where it was
      const win = game.ui.window(TRACKER_TITLE)!, right = win.x + win.width, bottom = win.y + win.height;
      for (let i = 0; i < 5; i++) {
        await tab(i);
        await stays(1, `tab ${i}`);
        const at = game.ui.layout(game.ui.find(LINE)), bar = help(game).length ? game.ui.findAll({ kind: "ButtonPrompt" }).map((n) => game.ui.layout(n)) : [];
        assert.ok(at.x >= win.x && at.x + at.width <= right && at.y + at.height <= bottom && at.height < 40, `tab ${i}: on one line in the window: ${JSON.stringify([at, win])}`);
        for (const b of bar) assert.ok(Math.abs(b.y + b.height / 2 - at.y - at.height / 2) < 6 && b.x + b.width < right && b.x >= at.x + at.width, `tab ${i}: one bar`);
        // (a list's rows scrolled out of it are clipped by it: the list's own box counts, not theirs)
        const kin = new Map(game.ui.nodes().map((n) => [n.id, n]));
        const listed = (n: UiTreeNode | undefined): boolean => !!n && (n.kind === "List" || listed(kin.get(n.parent!)));
        const low = game.ui.nodes().filter((n) => n.root === root(game) && (n.kind === "List" || n.kind === "Text" || n.kind === "Pressable") && !listed(kin.get(n.parent!)))
          .map((n) => ({ what: `${n.kind} ${n.kind === "List" ? "" : game.ui.text(n).slice(0, 60)}`, b: game.ui.layout(n) }))
          .filter(({ what, b }) => !what.includes(LINE.slice(0, 40)) && Math.abs(b.y - at.y) > 3 && b.y + b.height > at.y - 9);
        log.info(`[measure] tab ${i}: the line ${JSON.stringify(at)}, the window's end ${bottom}`);
        assert.deepEqual(low, [], `tab ${i}: all it shows ends over the bar`);
        assert.ok(at.y + at.height + 9 <= bottom + 0.5, `tab ${i}: the whole bar in the window`);
      }
      // closed and opened: Link's again
      await key(game);
      await key(game);
      await game.frames(20);
      assert.ok(gamePlays(game) && !says(), "opened anew");
      // (its pop-out box gives the window the controls with no event of its own, and no test can press it: the areas list
      //  takes the focus with the window's, as its title bar's click shows, so its Focus tells it)
      await tab(0);
      await key(game);
      await key(game);
      await game.frames(20);
      assert.ok(gamePlays(game) && !says(), "opened anew on the Checks tab");
      game.ui.move(TRACKER_TITLE, 0, 1);
      await game.frames(4);
      await stays(3, "its title bar");
      assert.equal(game.ui.focused().control, game.ui.find({ focusKey: "areas" }).id, "the areas list has the focus");
      assert.deepEqual(game.faults, []);
    },
  },

  "tracker out: with the pop-out box on, a tab chosen or the tabs' strip in focus, then a click on the game: the line goes without the pad": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, true);
      const says = (): boolean => winText(game).includes(LINE);
      const stuck: string[] = [], blinked: string[] = [];
      let toItems = 0, fromList = 0;
      const tabs = (): UiTreeNode => game.ui.find({ kind: "Tabs" });
      /** These frames: the tracker has the controls all along, and says so */
      const stays = async (n: number, what: string): Promise<void> => {
        for (let k = 0; k < n; k++) {
          await game.frames(1);
          assert.equal(game.ui.window(TRACKER_TITLE)?.focused, true, what);
          if (!says() && !blinked.includes(what)) blinked.push(what);
        }
      };
      const gone = async (what: string): Promise<void> => {
        game.ui.clickOutside();
        await game.frames(6);
        assert.ok(gamePlays(game), what);
        if (says()) stuck.push(what);
      };
      await key(game);
      await game.frames(20);
      const back = async (): Promise<void> => { game.ui.click(tabs()); await game.frames(4); };
      for (let i = 0; i < 6; i++) {
        await back();
        await stays(20, `the strip clicked, ${i}`);
        game.ui.nav("tabNext");
        await stays(30, `the next tab by its key, ${i}`);
        await gone(`the next tab by its key, ${i}`);
        await back();
        // (from a list by the tabs' key to the Items tab, which has no control, Longshot tells nothing of the list gone:
        //  there the line may stay until the pad is read, and only there)
        const list = game.ui.findAll({ kind: "List" })[0];
        if (list) { game.ui.click(list); await stays(12, `a list, ${i}`); game.ui.nav("tabNext"); await stays(30, `the next tab from a list, ${i}`); if (/KEYS FOUND/.test(winText(game))) toItems++; else { fromList++; await gone(`the next tab from a list, ${i}`); } await back(); }
        game.ui.change(tabs(), i % 5);
        await stays(30, `the tab ${i % 5} chosen`);
        await gone(`the tab ${i % 5} chosen`);
        await back();
        await stays(20, `the strip clicked again, ${i}`);
        await gone(`the strip clicked again, ${i}`);
      }
      // the focus moved up to the strip by the keys, the pointer over a control and off it, a control again
      await back();
      game.ui.change(tabs(), 0);
      await stays(20, "Checks");
      game.ui.click(game.ui.find({ focusKey: "show:all" }));
      await stays(20, "a button");
      game.ui.nav("up");
      await stays(20, "up to the strip");
      game.ui.hover(game.ui.find({ focusKey: "areas" }));
      await stays(20, "the pointer over a list");
      game.ui.hover(game.ui.find({ kind: "Text", text: /Area: done/ }));
      await stays(20, "and on the blank");
      await gone("the strip by the keys");
      log.info(`[measure] from a list by the tabs' key: ${fromList} to a tab with a control, ${toItems} to the Items tab`);
      assert.ok(fromList > 0);
      assert.equal(stuck.join(" | "), "", "gone with the click on the game");
      assert.equal(blinked.join(" | "), "", "never gone while the tracker has the controls");
      assert.deepEqual(game.faults, []);
    },
  },

  "tracker out: with the pop-out box on, the tracker says how to use it, on every tab, only while it has not the mouse": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, true);
      const asks = (): boolean => winText(game).includes(USE), says = (): boolean => winText(game).includes(LINE);
      // (a tab is chosen by a click, which gives the window the focus: `change` alone would not)
      const tab = async (i: number): Promise<void> => {
        game.ui.click(game.ui.find({ kind: "Tabs" }));
        await game.frames(4);
        game.ui.change(game.ui.find({ kind: "Tabs" }), i);
        await game.frames(20);
      };
      await key(game);
      assert.ok(gamePlays(game) && asks() && !says(), `as it opens: ${winText(game).slice(-200)}`);
      for (let i = 0; i < 5; i++) {
        await tab(i);
        game.ui.clickOutside();
        await game.frames(6);
        assert.ok(gamePlays(game) && asks() && !says(), `tab ${i}, the game clicked`);
        // on one line in the window, under all the tab shows (a list's rows scrolled out of it are clipped by it)
        const win = game.ui.window(TRACKER_TITLE)!, at = game.ui.layout(game.ui.find(USE));
        assert.ok(at.x >= win.x && at.x + at.width <= win.x + win.width && at.y + at.height + 9 <= win.y + win.height + 0.5 && at.height < 40, `tab ${i}: ${JSON.stringify([at, win])}`);
        const kin = new Map(game.ui.nodes().map((n) => [n.id, n]));
        const listed = (n: UiTreeNode | undefined): boolean => !!n && (n.kind === "List" || listed(kin.get(n.parent!)));
        const low = game.ui.nodes().filter((n) => n.root === root(game) && (n.kind === "List" || n.kind === "Text" || n.kind === "Pressable") && !listed(kin.get(n.parent!)))
          .map((n) => ({ what: `${n.kind} ${n.kind === "List" ? "" : game.ui.text(n).slice(0, 60)}`, b: game.ui.layout(n) }))
          .filter(({ b }) => Math.abs(b.y - at.y) > 3 && b.y + b.height > at.y - 9);
        assert.deepEqual(low, [], `tab ${i}: it covers nothing`);
        // clicked (its title bar, on every tab the same): gone at once, and nothing moves as the other line takes its place
        game.ui.move(TRACKER_TITLE, 0, i % 2 ? -1 : 1);
        const heights = new Set<number>();
        for (let k = 0; k < 20; k++) {
          await game.frames(1);
          if (k > 2) assert.ok(!asks(), `tab ${i} clicked, frame ${k}`);
          if (says()) heights.add(game.ui.layout(game.ui.find(LINE)).y - game.ui.window(TRACKER_TITLE)!.y);
        }
        assert.deepEqual([...heights], [at.y - win.y], `tab ${i}: the other line stands where it stood`);
        // the pad in hand and the mouse in the tracker (popped out, the pad is Link's all along): not asked again
        game.input.setPad({ buttons: { a: true } });
        for (let k = 0; k < 30; k++) { await game.frames(1); assert.ok(!asks(), `tab ${i}, the pad pressed, frame ${k}`); }
        game.input.setPad({ buttons: { a: false } });
        await game.frames(4);
        assert.ok(!asks(), `tab ${i}, the pad let go`);
      }
      // closed and opened: the game has the mouse again
      await key(game);
      await key(game);
      assert.ok(gamePlays(game) && asks(), "opened anew");
      assert.equal(game.paused, false, "the game runs on");
      assert.deepEqual(game.faults, []);
    },
  },

  "tracker out: with the pop-out box off, the tracker never says how to use it, whoever has the controls": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, false);
      await key(game);
      for (let i = 0; i < 5; i++) {
        game.ui.change(game.ui.find({ kind: "Tabs" }), i);
        for (let k = 0; k < 12; k++) { await game.frames(1); assert.ok(!winText(game).includes(USE), `tab ${i}`); }
        game.ui.clickOutside();
        for (let k = 0; k < 12; k++) { await game.frames(1); assert.ok(!winText(game).includes(USE), `tab ${i}, the game clicked`); }
        await playOn(game);
      }
      assert.deepEqual(game.faults, []);
    },
  },

  "tracker out: with the pop-out box off, the tracker clicked says nothing of the controls": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, false);
      await key(game);
      for (let i = 0; i < 5; i++) {
        for (let k = 0; k < 12; k++) { await game.frames(1); assert.ok(!winText(game).includes(LINE), `tab ${i}`); }
        const list = game.ui.findAll({ kind: "List" })[0];
        if (list) game.ui.click(list);
        await game.frames(6);
        assert.ok(!winText(game).includes(LINE), `tab ${i} clicked`);
        game.ui.nav("tabNext");
      }
      assert.deepEqual(game.faults, []);
    },
  },

  "tracker out: with the pop-out box off, the tracker opens with the controls and says them all, as ever": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, false);
      await key(game);
      await game.frames(30);
      assert.equal(game.ui.window(TRACKER_TITLE)?.focused, true);
      assert.deepEqual(help(game), ["Choose a check", "Areas ← · → to the buttons", "Press a button", "Close"]);
      await key(game);
      assert.ok(!open(game));
    },
  },

  "tracker out: the Map tab open while the check list is still being made: the list arrives, no fault, the window stays": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      // (a long list, as with the pots shuffled: read a part a frame, checkspage.tsx preparePage)
      const rows = Array.from({ length: 1600 }, (_x, i) => `Meadow|Chest ${i}, by the long wall|SacredForestMeadow|CA|${i % 40} 0 ${i % 37}|-|${(0xa000 + i).toString(16).padStart(16, "0")}|Item_Bottle`);
      applyPlan(game, { "checks.txt": rows.join("\n") + "\n" });
      await game.start();
      game.enterMap("SacredForestMeadow_Child", { age: "child" });
      game.input.tapKey("F6");
      await game.frames(1);
      for (let k = 0; k < 5 && !open(game); k++) await game.frames(1);
      game.ui.change(game.ui.find({ kind: "Tabs" }), 1);
      // (seen by the window: the log's lines of a start's first second are over what Longshot keeps)
      const MAP = /Where the checks are, north up/, was = root(game), waiting = new Set<string>();
      for (let k = 0; k < 600 && !MAP.test(winText(game)); k++) { waiting.add(winText(game)); await game.frames(1); }
      log.info(`[measure] before the list: ${JSON.stringify([...waiting].map((t) => t.slice(-160)))}`);
      assert.ok([...waiting].some((t) => /No seed is in force yet/.test(t)), "the Map tab showed with no list");
      await game.frames(60);
      assert.deepEqual(game.faults.map((f) => `${f.name}: ${f.message} (${f.where})`), [], "no fault as the list arrives");
      assert.ok(open(game) && root(game) === was, "the same window");
      assert.match(winText(game), MAP, "the Map tab's own page");
    },
  },

  "tracker out: the setting changed while the tracker is open: the pause is let go, taken again, and never left behind": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, false);
      await key(game);
      assert.equal(game.paused, true);
      game.setSetting("trackerPopOut", true);
      await game.frames(3);
      assert.equal(game.paused, false, "on: the game runs");
      assert.ok(open(game));
      assert.ok(gamePlays(game), "and has the controls again");
      game.setSetting("trackerPopOut", false);
      await game.frames(3);
      assert.equal(game.paused, true, "off: held again");
      assert.equal(game.ui.window(TRACKER_TITLE)?.focused, true, "with the controls, as it opens");
      game.setSetting("trackerPopOut", true);
      await game.frames(3);
      await key(game);
      assert.ok(!open(game));
      assert.equal(game.paused, false);
      game.setSetting("trackerPopOut", false);
      await game.frames(30);
      assert.equal(game.paused, false, "closed: nothing held, whatever the setting");
    },
  },

  "tracker out: a map change, the title and another save go by beside the open tracker": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, true);
      await key(game);
      const was = root(game);
      game.setState({ mode: "loading" });
      await game.frames(20);
      game.enterMap("KakarikoVillage_Child");
      await game.frames(60);
      assert.ok(open(game));
      assert.equal(game.paused, false, "the new map plays");
      assert.match(winText(game), /Kakariko Village/, "and is followed");
      game.toTitle();
      await game.frames(60);
      assert.match(winText(game), /Load a save: the tracker shows/, "the title");
      game.enterMap("KokiriForest_Child");
      game.loadSlot(0);
      await game.frames(120);
      assert.doesNotMatch(winText(game), /Load a save: the tracker shows/);
      assert.equal(game.paused, false);
      assert.equal(root(game), was, "one window all along");
      assert.deepEqual(game.faults, []);
    },
  },

  "tracker out: on a save of another seed the hold of play stays, the tracker opened, closed and open through a load": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const seed = PLAN_SEED, st = PLAN_ST;
      game.setSetting("trackerPopOut", true);
      applyPlan(game, { "checks.txt": `Meadow|A chest|SacredForestMeadow|C|0 0 0|-|00000000000000a1|Item_Bottle\n` });
      game.seedStorage("save", { seedOf: { seed: "770|" + st } }, { slot: 0 });
      game.seedStorage("save", { seedOf: { seed: seedIdentity(seed, st) } }, { slot: 1 });
      await game.start();
      game.enterMap("SacredForestMeadow_Child", { age: "child" });
      game.loadSlot(0);
      await game.waitFor(() => game.paused, 600);
      await key(game);
      assert.ok(open(game));
      assert.equal(game.paused, true, "held with the tracker open");
      // (no way of the mod's for Link in it. Return home has no button there; the cheat, asked under the hold, waited for
      //  it, and Start's let-go of it took Link through the other seed's save: hunt38-our-holds.md D)
      const answers = (): string[] => game.logs.filter((l) => l.text.startsWith("go there: ")).map((l) => l.text.slice(10));
      const refused = async (why: string): Promise<void> => {
        const from = answers().length;
        game.ui.activate(game.ui.find({ focusKey: "warp" }));
        await game.frames(6);
        assert.deepEqual(answers().slice(from), [SAVE_SEED_WORDS.other], `Warp here, ${why}`);
      };
      game.ui.change(game.ui.find({ kind: "Tabs" }), 0);
      await game.frames(12);
      game.ui.activate(game.ui.find({ focusKey: "show:all" }));
      await game.frames(40);
      assert.equal(game.ui.query({ focusKey: "home" }), null);
      await refused("held");
      await key(game);
      assert.ok(!open(game));
      assert.equal(game.paused, true, "held with it closed");
      await key(game);
      game.loadSlot(1);
      await game.frames(30);
      await pastCheck(game);
      assert.equal(game.paused, false, "this seed's save plays, the tracker open");
      game.loadSlot(0);
      await game.frames(HELD_BY);
      assert.equal(game.paused, true, "the other seed's is held, the tracker open");
      // Start lets the hold go for the game's menu, the tracker open or not
      game.input.setPad({ buttons: { plus: true } });
      await game.frames(2);
      assert.equal(game.paused, false, "let go for the menu: the tracker holds nothing of its own");
      game.input.setPad({ buttons: { plus: false } });
      await refused("let go for the menu");
      await game.frames(Math.ceil(MENU_MS / 16) + 30);
      assert.equal(game.paused, true, "no menu came: held again");
      assert.deepEqual(game.faults, []);
    },
  },

  "tracker out: Link running, the Map tab draws its map again twice a second at most, and shows where he stopped, under the game's pause menu too": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, true, () => busyPicture(game));
      const made = (): boolean => game.logs.some((l) => /^map pictures: KokiriForest: kept on this PC/.test(l.text));
      for (let k = 0; k < 200 && !made(); k++) await game.frames(10);
      assert.ok(made(), game.logs.filter((l) => l.text.startsWith("map pictures")).map((l) => l.text).join(" | "));
      log.info(`[measure] ${game.logs.filter((l) => l.text.startsWith("map pictures: KokiriForest: ")).map((l) => l.text).join(" | ")}`);
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      await key(game);
      game.ui.change(game.ui.find({ kind: "Tabs" }), 1);   // (a click on the tab: the pad is the game's)
      await game.frames(60);
      assert.ok(linkDrawn(game), "Link's mark on the map");
      // (he runs 0.6 m a frame, a new half metre each: the read's own step)
      const from = game.scriptTime.frames.length, commits = game.ui.commits, FRAMES = 240, seconds = FRAMES / 60;
      let drawn = 0, last = linkDrawn(game);
      for (let i = 1; i <= FRAMES; i++) {
        game.setPlayer({ position: { x: (i % 80) * 0.6, y: 0, z: 0 } });
        await game.frames(1);
        const at = linkDrawn(game);
        if (at !== last) { drawn++; last = at; }
      }
      const ms = game.scriptTime.frames.slice(from), sum = ms.reduce((a, x) => a + x, 0);
      log.info(`[measure] Link running ${FRAMES} frames (${seconds.toFixed(2)} s): the map drawn again ${drawn} times, ${game.ui.commits - commits} batches; script ${(sum / FRAMES).toFixed(2)} ms a frame, most ${Math.max(...ms).toFixed(2)} ms`);
      assert.ok(drawn >= 1, "it follows him");
      assert.ok(drawn <= 2 * seconds + 1, `the map drawn again ${drawn} times in ${seconds.toFixed(2)} s`);
      // he stops: where he is, within half a second and a little
      game.setPlayer({ position: { x: 20, y: 0, z: 0 } });
      await game.frames(45);
      const stopped = linkDrawn(game);
      assert.notEqual(stopped, last, "where he stopped");
      const still = game.ui.commits;
      await game.frames(120);
      assert.equal(linkDrawn(game), stopped);
      assert.equal(game.ui.commits, still, "standing still, nothing is drawn again");
      // the game's own pause menu: Link may not be read under it, and his mark stays where he stands
      game.setGamePaused(true);
      game.setPlayer(null);
      await game.frames(90);
      assert.equal(linkDrawn(game), stopped, "still marked under the game's pause menu");
      game.setGamePaused(false);
      game.setPlayer({ position: { x: 5, y: 0, z: 0 } });
      await game.frames(45);
      const later = linkDrawn(game);
      assert.ok(later && later !== stopped, "followed again");
      game.enterMap("KakarikoVillage_Child");
      game.setPlayer(null);
      await game.frames(60);
      assert.equal(linkDrawn(game), null, "no mark left of another map's");
    },
  },

  "tracker out: many checks done one after another (a save loaded beside it) draw the Checks tab again twice a second at most, and the last count shows": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      const cs = await seeded(game, true);
      await key(game);
      await game.frames(30);
      const doneNow = (): string => /(\d+) done\s*·/.exec(winText(game))?.[1] ?? "none";
      const chests = cs.filter((c) => chestFlag(c) !== null).slice(0, 60);
      const had = Number(doneNow());
      let drawn = 0, last = doneNow(), after = 0;
      for (const c of chests) game.setFlag(chestFlag(c)!, 1);
      for (let i = 0; i < 240; i++) {
        await game.frames(1);
        const n = doneNow();
        if (n !== last) { drawn++; last = n; after = i + 1; }
      }
      log.info(`[measure] ${chests.length} chests done at once: the count drawn again ${drawn} times, the last ${after} frames on`);
      assert.equal(Number(last), had + chests.length, "every one counted");
      assert.ok(drawn >= 1 && drawn <= 2 * (after / 60) + 1, `drawn again ${drawn} times in ${after} frames`);
    },
  },

  "tracker out: Warp here with the game running sends Link and closes the tracker, as with it held": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, true);
      const said: string[][] = [];
      for (const popOut of [false, true]) {
        game.setSetting("trackerPopOut", popOut);
        game.toTitle();   // (a Go there on its way is let go at the title)
        await game.frames(10);
        game.enterMap("KokiriForest_Child");
        game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
        await game.frames(30);
        await key(game);
        assert.equal(game.paused, !popOut);
        game.ui.activate(game.ui.find({ focusKey: "show:all" }));
        await game.frames(40);
        // (the last Warp's lines: the fake game keeps only the newest of its log)
        const went = (): string[] => {
          const all = game.logs.map((l) => l.text).filter((t) => /^(tracker: Warp|go there: (Going|.*putting))/.test(t));
          return all.slice(Math.max(0, all.map((t) => t.startsWith("tracker: Warp")).lastIndexOf(true)));
        };
        game.ui.activate(game.ui.find({ focusKey: "warp" }));
        await game.frames(6);
        assert.ok(!open(game), "the tracker closed");
        assert.equal(game.paused, false, "the game runs");
        for (let k = 0; k < 60 && !/putting Link$/.test(went().at(-1) ?? ""); k++) await game.frames(10);
        assert.equal(went().length, 3, went().join(" | "));
        said.push(went());
      }
      log.info(`[measure] ${JSON.stringify(said)}`);
      assert.deepEqual(said[1], said[0], "the same said and done");
    },
  },
  "tracker out: Return home's question with the arrows or a pad: Left and Right go between its two buttons, on every tab; Reveal's three the same": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, false);
      const focus = (): string => { const f = game.ui.focused().control; const at = game.ui.nodes().find((n) => n.id === f); return String(at?.props?.focusKey ?? at?.kind ?? "none"); };
      const go = async (dir: "left" | "right" | "up" | "down"): Promise<string> => { game.ui.nav(dir); await game.frames(3); return focus(); };
      for (const [popOut, map] of [[false, "InsideTheDekuTree"], [false, "KokiriForest_Child"], [true, "InsideTheDekuTree"]] as const) {
        game.setSetting("trackerPopOut", popOut);
        game.enterMap(map, { age: "child" });
        game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
        await game.frames(30);
        await key(game);
        for (let t = 0; t < TAB_TITLES.length; t++) {
          const why = `${map}, ${TAB_TITLES[t]}, pop-out ${popOut}`;
          game.ui.change(game.ui.find({ kind: "Tabs" }), t);
          await game.frames(12);
          game.ui.activate(game.ui.find({ focusKey: "home" }));
          await game.frames(6);
          if (popOut) game.ui.click(game.ui.find({ kind: "Tabs" }));
          if (popOut) { for (let k = 0; k < 3 && focus() !== "home:stay"; k++) await go(k ? "right" : "up"); }
          assert.equal(focus(), "home:stay", `${why}: on Stay here`);
          const went = [await go("left"), await go("right"), await go("left")];
          assert.equal(went.join(" "), "home:go home:stay home:go", why);
          assert.equal(await go("left"), "Tabs", `${why}: past them, the tabs`);
          game.ui.activate(game.ui.find({ focusKey: "home:stay" }));
          await game.frames(6);
        }
        await key(game);
      }
      game.setSetting("trackerPopOut", false);
      await key(game);
      game.ui.change(game.ui.find({ kind: "Tabs" }), 0);
      await game.frames(12);
      game.ui.activate(game.ui.find({ focusKey: "show:all" }));
      await game.frames(40);
      game.ui.activate(game.ui.find({ focusKey: "reveal" }));
      await game.frames(6);
      assert.equal(focus(), "reveal:yes");
      assert.deepEqual([await go("right"), await go("right"), await go("left"), await go("left")], ["reveal:always", "reveal:no", "reveal:always", "reveal:yes"]);
      await key(game);
    },
  },
  "tracker out: a refused Return home or Warp here is said whole in the tracker, beside the tabs, not in a notice behind its window": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      const cs = await seeded(game, false);
      const notices = (): string => game.ui.tree().filter((t) => t.modId === "engine:notices").map((t) => game.ui.text(t.node)).join(" | ");
      const lineOf = (text: string): UiTreeNode | undefined => game.ui.nodes().find((n) => n.root === root(game) && n.text === text) as UiTreeNode | undefined;
      const list = (): string => JSON.stringify(game.ui.layout(game.ui.findAll({ kind: "List" })[0]));
      const TOMB = "Not from inside the tomb. Walk out first. If the room has shut you in, load your last save.";
      const FORT = "Not from inside the Gerudo Fortress. Walk out first.";
      const strip = (text: string, why: string): void => {
        const n = lineOf(text);
        assert.ok(n, `${why}: said in the tracker: ${winText(game).slice(0, 300)}`);
        const b = game.ui.layout(n!), w = game.ui.layout(game.ui.find({ kind: "Tabs" })), button = game.ui.query({ focusKey: "home" });
        assert.ok(b.x >= w.x + tabsEnd(), `${why}: right of the tabs: ${JSON.stringify(b)}`);
        assert.ok(b.x + b.width <= (button ? game.ui.layout(button).x : w.x + w.width), `${why}: left of the button`);
        assert.ok(b.y >= w.y && b.y + b.height <= w.y + 52, `${why}: on the tabs' strip, nothing under it covered: ${JSON.stringify(b)}`);
        const m = measure(text, { fontSize: 18 });   // (a laid out box is in whole px)
        assert.ok(b.height >= linesIn(text, 18, b.width + 1) * m.height - 1, `${why}: every line of it: ${JSON.stringify(b)}`);
        assert.ok(!n!.props?.maxLines, `${why}: never cut`);
      };
      for (const popOut of [false, true]) {
        game.setSetting("trackerPopOut", popOut);
        for (const [map, at, text] of [["GerudoFortress_Child", [0, 0, 0], FORT], ["Graveyard_Child", [102, 97, 2.5], TOMB]] as const) {
          game.enterMap(map, { age: "child" });
          game.setPlayer({ position: { x: at[0], y: at[1], z: at[2] } });
          await game.frames(700);   // (the notice before it is gone)
          await key(game);
          for (const t of [0, 4]) {
            const why = `${map}, ${TAB_TITLES[t]}, pop-out ${popOut}`;
            game.ui.change(game.ui.find({ kind: "Tabs" }), t);
            await game.frames(12);
            const was = list(), button = JSON.stringify(game.ui.layout(game.ui.find({ focusKey: "home" })));
            game.ui.activate(game.ui.find({ focusKey: "home" }));
            await game.frames(6);
            strip(text, why);
            assert.equal(list(), was, `${why}: the list where it was`);
            assert.equal(JSON.stringify(game.ui.layout(game.ui.find({ focusKey: "home" }))), button, `${why}: the button where it was`);
            assert.equal(notices().includes(text), popOut, `${why}: a notice only where the game's picture is clear of the window: ${notices()}`);
          }
          await key(game);
        }
      }
      // (Warp here's refusals stood behind the window too)
      game.setSetting("trackerPopOut", false);
      game.enterMap("FinalBattleField", { age: "adult" });
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      await game.frames(700);
      await key(game);
      game.ui.change(game.ui.find({ kind: "Tabs" }), 0);
      await game.frames(12);
      game.ui.activate(game.ui.find({ focusKey: "show:all" }));
      await game.frames(40);
      game.ui.activate(game.ui.find({ focusKey: "warp" }));
      await game.frames(6);
      const OFF = "No warp during the castle's escape or the last fight: the game could not save afterwards.";
      strip(OFF, "Warp here");
      assert.ok(!notices().includes(OFF), notices());
      // (it goes by itself, and with the tracker shut and opened again)
      await key(game);
      await key(game);
      assert.equal(lineOf(OFF), undefined, "not said again");
      // (Warp here names the check: the longest of every check's, whole on two lines)
      for (const end of ["not there for young Link. Change age first.", "adult Link could not travel out of there again. Change age first."]) {
        const long = cs.map((c) => `${checkLabel(c)}: ${end}`).filter((t) => linesIn(t, 18, tracker.HOME_REFUSED_W) > 2);
        assert.deepEqual(long, [], "more than two lines");
      }
      await key(game);
    },
  },
  "tracker out: Warp here refused while Return home asks: the question ends, never its two buttons without it": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      const cs = await seeded(game, false), young = new Set(cs.filter((c) => c.ages.includes("C")).map((c) => checkLabel(c)));
      const adults = new Set(cs.filter((c) => c.ages === "A" && !young.has(checkLabel(c))).map((c) => checkLabel(c)));
      const ASK = "Go home to the Kokiri Forest? Link keeps everything he has.";
      const at = (k: string): boolean => game.ui.query({ focusKey: k }) !== null;
      const text = (): string => winText(game);
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      await key(game);
      game.ui.activate(game.ui.find({ focusKey: "show:all" }));
      await game.frames(40);
      const warps = (): string => String(game.ui.find({ focusKey: "warp" }).props?.label ?? "");
      const barred = (): boolean => adults.has(warps().replace(/^Warp here \(cheat\): /, "").replace(/ \(not in logic yet\)$/, ""));
      for (let area = 0; area < 12 && !barred(); area++) {
        game.ui.change(game.ui.find({ focusKey: "areas" }), area);
        await game.frames(12);
        for (let i = 0; i < 60 && !barred(); i++) {
          try { game.ui.change(game.ui.find({ focusKey: "checks" }), i); } catch { break; }   // (past its end)
          await game.frames(8);   // (drawn some frames later)
        }
      }
      assert.ok(barred(), "an adult's check chosen: " + warps());
      await game.frames(20);
      assert.ok(barred(), "still chosen: " + warps());
      game.ui.activate(game.ui.find({ focusKey: "home" }));
      await game.frames(6);
      assert.ok(at("home:go") && at("home:stay") && text().includes(ASK));
      game.ui.activate(game.ui.find({ focusKey: "warp" }));
      assert.ok(open(game), "refused: the tracker stays");
      for (let k = 0; k < 8; k++) {   // (at every frame: both buttons and their question, or none of the three)
        await game.frames(1);
        const asks = text().includes(ASK);
        assert.deepEqual([at("home"), at("home:go"), at("home:stay")], [!asks, asks, asks], `frame ${k + 1}`);
      }
      for (const frames of [1, 700]) {   // (soon after, and once the refusal is gone)
        await game.frames(frames);
        assert.deepEqual([at("home"), at("home:go"), at("home:stay"), text().includes(ASK)], [true, false, false, false], `${frames} frames`);
        assert.equal(/Change age first\./.test(text()), frames === 1);
      }
      // (refused again, and Return home pressed while that still stands: it asks)
      game.ui.activate(game.ui.find({ focusKey: "warp" }));
      await game.frames(6);
      assert.match(text(), /Change age first\./);
      game.ui.activate(game.ui.find({ focusKey: "home" }));
      await game.frames(6);
      assert.ok(at("home:go") && text().includes(ASK) && !/Change age first\./.test(text()), "the question");
      await key(game);
    },
  },
  "tracker out: every refusal and question that can stand beside the tabs fits there, at the smallest picture's text too": async (_game, assert) => {
    // (no text is drawn under 11 px of the screen: 18 px on a picture 480 px high come out as 24.75)
    const asks = Object.values(HOME_WORDS.ask), no = [HOME_WORDS.moat, HOME_WORDS.shut, HOME_WORDS.tomb, HOME_WORDS.fortress, HOME_WORDS.minigame, HOME_WORDS.wasteland,
      SAVE_SEED_WORDS.other, "The game is loading: try again in a moment.", "Load a save first.", "A scene is playing: try again when it ends.",
      "No warp during the castle's escape or the last fight: the game could not save afterwards.", "No warp while this room is shut: clear it first, or load your save.",
      "No warp from here: step into the blue light first.", "Already on the way to Temple of Time: wait for it (up to a minute)."];
    const say = [...asks.map((t) => [t, tracker.HOME_ASK_W] as const), ...no.map((t) => [t, tracker.HOME_REFUSED_W] as const)].sort((a, b) => b[0].length - a[0].length);
    for (const size of [18, 24.75]) for (const [text, room] of say) {
      const lines = linesIn(text, size, room);
      assert.ok(lines <= 2, `${size} px: ${lines} lines: ${text}`);
      if (size === 18) assert.ok(lines * measure(text, { fontSize: size }).height <= 47, `inside the strip: ${text}`);
    }
    // (at 18 px the two longest refusals take the second line since the tab keys stand there, bug 1172: whole, inside the strip)
    const two = no.filter((t) => linesIn(t, 18, tracker.HOME_REFUSED_W) === 2);
    assert.deepEqual(two.map((t) => t === HOME_WORDS.tomb || /last fight/.test(t)), [true, true], two.join(" | "));
    for (const t of two) assert.ok(5 + 2 * measure(t, { fontSize: 18 }).height <= 52, `over the strip's edge: ${t}`);
    // (their room: from the last tab to the buttons, 22 px off the window's right edge; the question's with both of its buttons)
    assert.ok(1520 - 22 - 150 - 10 - tracker.HOME_REFUSED_W >= tabsEnd() + 8, "a refusal beside the button");
    assert.ok(1520 - 22 - 150 - (measure("Go home", { fontSize: 24.75 }).width + 32) - 10 - tracker.HOME_ASK_W >= tabsEnd() + 8, "a question beside its two buttons");
  },
  "tracker out: Return home on every tab: it asks once, on \"Stay here\"; Go home closes the tracker and sends Link; not at the title": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await seeded(game, false);
      const at = (key: string): UiTreeNode | null => game.ui.query({ focusKey: key }) as UiTreeNode | null;
      const focus = (): string => { const f = game.ui.focused().control; return String(game.ui.nodes().find((n) => n.id === f)?.props?.focusKey ?? "none"); };
      const ways = (): string[] => game.logs.filter((l) => /^go there: Going/.test(l.text)).map((l) => l.text);
      for (const popOut of [false, true]) {
        game.setSetting("trackerPopOut", popOut);
        game.toTitle();
        await game.frames(10);
        await key(game);
        assert.equal(at("home"), null, "not at the title");
        await key(game);
        game.enterMap("KokiriForest_Child", { age: "child" });
        game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
        await game.frames(30);
        await key(game);
        for (let t = 0; t < TAB_TITLES.length; t++) {
          game.ui.change(game.ui.find({ kind: "Tabs" }), t);
          await game.frames(12);
          assert.ok(at("home") && !at("home:go"), `${TAB_TITLES[t]}: the button, nothing asked`);
          assert.doesNotMatch(game.ui.text(game.ui.find({ focusKey: "home" })), /cheat/i);
          const b = game.ui.layout(game.ui.find({ focusKey: "home" })), strip = game.ui.layout(game.ui.find({ kind: "Tabs" }));
          assert.ok(b.y >= strip.y && b.y + b.height <= strip.y + 52 && b.x + b.width <= strip.x + strip.width, "on the tabs' own strip (52 high), not over the window's title bar");
          const from = ways().length;
          game.ui.activate(game.ui.find({ focusKey: "home" }));
          await game.frames(6);
          assert.equal(at("home"), null, "it asks in its place");
          assert.match(game.ui.nodes().map((n) => n.text ?? "").join("|"), /Go home to the Kokiri Forest\? Link keeps everything he has\./);
          if (!popOut) assert.equal(focus(), "home:stay", `${TAB_TITLES[t]}: the question starts on Stay here`);
          game.ui.activate(game.ui.find({ focusKey: "home:stay" }));
          await game.frames(6);
          assert.ok(at("home") && open(game) && ways().length === from, "Stay here: nothing done");
        }
        const from = ways().length;
        game.ui.activate(game.ui.find({ focusKey: "home" }));
        await game.frames(6);
        assert.equal(game.ui.text(game.ui.find({ focusKey: "home:go" })), "Go home");
        game.ui.activate(game.ui.find({ focusKey: "home:go" }));
        await game.frames(6);
        assert.ok(!open(game) && !game.paused, "on his way: the tracker closed, the game runs");
        assert.match(ways().slice(from).join("|"), /^go there: Going to Kokiri Forest/);
        game.toTitle();   // (let go)
        await game.frames(10);
        // (in a dungeon it asks for that dungeon's entrance)
        game.enterMap("InsideTheDekuTree", { age: "child" });
        await game.frames(30);
        await key(game);
        game.ui.activate(game.ui.find({ focusKey: "home" }));
        await game.frames(6);
        const asked = game.ui.nodes().map((n) => n.text ?? "").join("|");
        assert.match(asked, /Go back to the entrance of this dungeon\? Link keeps everything he has\./);
        assert.doesNotMatch(asked, /Go home to/);
        assert.equal(game.ui.text(game.ui.find({ focusKey: "home:go" })), "Go back");
        const there = ways().length;
        game.ui.activate(game.ui.find({ focusKey: "home:go" }));
        await game.frames(6);
        assert.match(ways().slice(there).join("|"), /^go there: Going to Deku Tree/);
        game.toTitle();
        await game.frames(10);
        // (refused: said at the first press, nothing asked, the tracker stays)
        game.enterMap("GerudoFortress_Child", { age: "child" });
        await game.frames(30);
        await key(game);
        game.ui.activate(game.ui.find({ focusKey: "home" }));
        await game.frames(6);
        assert.ok(open(game) && at("home") && !at("home:go"), "refused: no question");
        assert.ok(game.logs.some((l) => l.text === "go there: Not from inside the Gerudo Fortress. Walk out first."));
        await key(game);
      }
    },
  },

  // (bug 755: the fake game cannot press the pause menu's button: it is added to a menu of the test's own, and pressed there)
  "tracker out: the pause menu's button, all a controller has, closes the tracker open beside the running game; else it only opens it": {
    fake: true, run: async (game, assert) => {
      const { buttonCloses: closes } = tracker;
      assert.equal(closes(true, false), true, "open, the pop-out box on: nothing else on a controller closes it");
      assert.equal(closes(false, false), false, "not open: it opens");
      // (the box off: Back closes it, as ever, and the button does what it did)
      assert.deepEqual([closes(true, true), closes(false, true)], [false, false]);
      for (const holds of [false, true]) {
        const labels: string[] = [], did: string[] = [];
        let press = (): void => { throw new Error("nothing hears the button"); }, open = false;
        tracker.addTrackerButton({ addButton: ({ label }) => { labels.push(label); return { pressed: { on: (fn) => { press = fn; } } }; } },
          { isOpen: () => open, holds: () => holds, open: () => { did.push("open"); open = true; }, close: () => { did.push("close"); open = false; } });
        for (let k = 0; k < 3; k++) press();
        assert.deepEqual(labels, ["Tracker"]);
        assert.deepEqual(did, holds ? ["open", "open", "open"] : ["open", "close", "open"], `the pop-out box ${holds ? "off" : "on"}`);
      }
      // and the mod adds it to the game's own menu
      await game.start();
      await game.frames(5);
      assert.deepEqual(game.menu.pauseButtons.filter((b) => b === "Tracker"), ["Tracker"]);
    },
  },
} satisfies Tests;
