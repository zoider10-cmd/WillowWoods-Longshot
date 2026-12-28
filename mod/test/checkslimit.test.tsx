// The settings page's check list and Longshot's limits (bugs 864 and 865): a mod that draws more than 2,000 parts in all
// its windows (nightly 1859 to 1861; 4,000 later), or gives a row a help text over 1,024 bytes, is refused each frame and
// stopped after three. The fake game counts as Longshot does, and its refusal fails the test's frames().
import type { Assert, FakeGame, Tests, UiTreeNode } from "longshot/testing";
import log from "longshot/log";
import { ModPage, Scroll, Window, mount } from "longshot/ui";
import { ROWS_MOST, areasToShut, cutBytes } from "../src/checkspage.tsx";
import { HEARD_FLAG } from "../src/heard.ts";
import { TAB_TITLES, TRACKER_TITLE } from "../src/tracker.tsx";
import { keepSeed } from "./seedinforce.ts";
import { pastCheck } from "./main.test.ts";

const MOD = "wollie/willow-woods";
/** The parts the whole mod may draw, at most: well below the 2,000. */
const PARTS_MOST = 1700;
/** The areas' checks, as many as a seed with every pot shuffled has. */
const SIZES = [24, 11, 30, 55, 79, 9, 8, 6, 29, 11, 13, 20, 10, 11, 5, 38, 13, 19, 12, 5, 8, 57, 79, 51, 43, 38, 45, 27, 22, 52, 1];
const idOf = (area: number, i: number): string => (0xabc0000 + area * 4096 + i).toString(16).padStart(16, "0");
const areaName = (area: number): string => `Area ${area + 1}`;

/** A made-up seed's page: these areas, three checks of each in logic, and a spoiler. */
function page(sizes: readonly number[], ways: Record<string, string> = {}): Record<string, string | null> {
  return {
    "checks.txt": sizes.flatMap((n, a) => Array.from({ length: n }, (_, i) =>
      `${areaName(a)}|Pot ${i + 1}|TestForest|CA|${i}.0 0.0 ${a}.0|${i < 3 ? "-" : "HS"}|${idOf(a, i)}|TBox_Rupee_Green`)).join("\n"),
    "check_ways.txt": Object.entries(ways).map(([id, way]) => `${id}|${way}`).join("\n"),
    "spoiler.txt": Array.from({ length: 60 }, (_, i) => `place ${i}\n  one thing\n  another`).join("\n\n"),
    "rando_hints.txt": "",
  };
}

const press = (game: FakeGame, focusKey: string): void => game.ui.activate(game.ui.find({ focusKey }));
/** The mod's parts in all its windows, as Longshot counts them (a test's own window is not the mod's). */
const partsOf = (game: FakeGame): number => {
  const nodes = game.ui.nodes(), mine = nodes.find((n) => n.surface === "settings")?.mod;
  return nodes.filter((n) => n.mod === mine).length;
};
/** The checks drawn, by area. */
function drawn(game: FakeGame): Map<number, number> {
  const out = new Map<number, number>();
  for (const n of game.ui.nodes("settings")) {
    const key = String(n.props?.focusKey ?? "");
    if (!key.startsWith("check:")) continue;
    const area = Math.floor((parseInt(key.slice(6), 16) - 0xabc0000) / 4096);
    out.set(area, (out.get(area) ?? 0) + 1);
  }
  return out;
}

/** The seed in force, its page read and shown in the Insert menu, over the tracker's window if asked; `frames` counts the mod's parts at each frame. */
async function shown(game: FakeGame, files: Record<string, string | null>, tracker = false): Promise<{ frames(n: number): Promise<void>; most(): number }> {
  keepSeed(game, 777, undefined, files);
  await game.start();
  game.enterMap("KokiriForest_Child");
  await pastCheck(game);
  if (tracker) { game.input.tapKey("F6"); await game.frames(20); }   // (before the menu, which takes the keys)
  game.ui.host(MOD, "settings");
  game.gfx.setRenderer({ menuOpen: true });
  for (let k = 0; k < 80 && !/Checks done/.test(game.ui.text()); k++) await game.frames(25);
  await game.frames(200);   // (the logic's marks)
  let most = 0;
  return {
    frames: async (n) => { for (let k = 0; k < n; k++) { await game.frames(1); most = Math.max(most, partsOf(game)); } },
    most: () => most,
  };
}

export default {
  "checkspage: pure: the areas to shut: the longest open first, no more than needed, never the last opened, none that draws nothing": (_game, assert) => {
    const shutOf = (rows: Record<string, number>, most = 10): string[] => areasToShut(Object.keys(rows), (a) => rows[a], most);
    assert.deepEqual(shutOf({}), []);
    assert.deepEqual(shutOf({ a: 4, b: 6 }), [], "exactly the limit");
    assert.deepEqual(shutOf({ a: 4, b: 6, c: 1 }), ["a"]);
    assert.deepEqual(shutOf({ a: 1, b: 6, c: 5 }), ["a", "b"]);
    assert.deepEqual(shutOf({ a: 0, b: 6, c: 5 }), ["b"], "a Show that hides all of an area's checks: shutting it gains nothing");
    assert.deepEqual(shutOf({ a: 3, b: 99 }), ["a"], "one alone over the limit stays open");
    assert.deepEqual(shutOf({ b: 99 }), []);
    assert.ok(ROWS_MOST >= Math.max(...SIZES), "the longest area of a seed is listed whole");
  },

  "checkspage: pure: a text cut by its UTF-8 bytes, never inside a letter": (_game, assert) => {
    assert.equal(cutBytes("", 10), "");
    assert.equal(cutBytes("0123456789", 10), "0123456789", "exactly the limit");
    assert.equal(cutBytes("0123456789a", 10), "0123456...");
    assert.equal(cutBytes("ééééé", 10), "ééééé");
    assert.equal(cutBytes("éééééé", 10), "ééé...", "seven bytes free: three letters of two");
    assert.equal(cutBytes("𝄞𝄞𝄞", 10), "𝄞...", "a letter of four bytes, two units long, whole or not there");
    assert.equal(cutBytes("word, and more", 11), "word, an...");
    assert.equal(cutBytes("words are cut", 9), "words...", "no space before the dots");
  },

  "checkspage: the most the mod can draw at once, the popped out tracker stretched as tall as its lists, every hint heard: under 1,850 parts (bug 864)": {
    fake: true, timeout: 240000, run: async (game, assert) => {
      // (checks of six kinds in each area, one in six done, a hint for each area)
      const kinds = ["Chest", "Gold Skulltula", "Piece of Heart", "Pot", "The lady", "Heart Container"], longest = 4;
      const files = page(SIZES);
      files["checks.txt"] = files["checks.txt"]!.replace(/Pot (\d+)/g, (_m, n) => `${kinds[Number(n) % kinds.length]} ${n}`);
      files["rando_hints.txt"] = SIZES.map((_n, a) => `S${a}|KokiriForest|${a * 50}.0 0.0 0.0|They say that ${areaName(a)} is on the way of the hero.`).join("\n");
      game.setSetting("trackerPopOut", true);   // (the game runs beside the open tracker)
      const at = await shown(game, files, true);
      game.gfx.setRenderer({ menuOpen: false });
      SIZES.forEach((n, a) => { for (let i = 5; i < n; i += 6) game.setFlag(`IsTreasureBoxOpen.${BigInt("0x" + idOf(a, i)).toString()}`, 1); });
      for (const a of SIZES.keys()) {
        game.setPlayer({ position: { x: a * 50 + 1, y: 0, z: 0 } });
        await game.frames(3);
        game.setFlag(HEARD_FLAG, 1);
        await game.frames(4);
      }
      await at.frames(300);
      game.gfx.setRenderer({ menuOpen: true });
      // the page: a part of the spoiler, and as many checks as it lists at once (these three areas have 120, two of them 90)
      game.ui.activate("Spoiler");
      await at.frames(20);
      press(game, "spoiler");
      await at.frames(20);
      for (const a of [2, 1, longest]) { press(game, `area:${areaName(a)}`); await at.frames(20); }
      // the tracker: each tab, the longest area chosen, every check shown, a question asked. The fake game can't stretch
      // a window, so each list's rows out of sight are counted by the largest one drawn. (A tracker 5,000 px tall, tried
      // once by hand, drew 918 parts; reckoned so, 920.)
      const size = (n: UiTreeNode): number => 1 + (n.children ?? []).reduce((t, c) => t + size(c), 0);
      const all: Record<string, number> = { areas: SIZES.length, "map:areas": SIZES.length, checks: SIZES[longest] + kinds.length,
        "map:checks": SIZES[longest], hints: SIZES.length + 1 };
      const stretched = (): number => partsOf(game) + game.ui.findAll({ kind: "List" }).reduce((t, l) => {
        const rows = l.children ?? [], total = all[String(l.props?.focusKey)] ?? rows.length;
        return t + Math.max(0, total - rows.length) * Math.max(0, ...rows.map(size));
      }, 0);
      const tab = async (t: number): Promise<void> => { game.ui.change(game.ui.find({ kind: "Tabs" }), t); await at.frames(30); };
      const found: string[] = [];
      let most = 0;
      const look = (what: string): void => { const n = stretched(); most = Math.max(most, n); found.push(`${what} ${n}`); };
      await tab(0);
      press(game, "show:all");
      game.ui.change(game.ui.find({ focusKey: "areas" }), longest);
      await at.frames(60);
      look("Checks");
      assert.match(game.ui.text(), /hero/, "the hints are heard");
      press(game, "reveal");
      await at.frames(10);
      press(game, "home");
      await at.frames(10);
      look("Checks, two questions");
      await tab(1);
      game.ui.change(game.ui.find({ focusKey: "map:areas" }), longest);
      await at.frames(60);
      look("Map");
      for (const t of [2, 3, 4]) { await tab(t); look(TAB_TITLES[t]); }
      const rows = [...drawn(game).values()].reduce((t, n) => t + n, 0);
      assert.ok(rows >= 90, `${rows} checks listed`);
      log.info(`[measure] ${rows} checks listed: ${found.join(", ")}`);
      assert.ok(most < 1850, `${most} parts at most, ${rows} checks listed (${found.join(", ")})`);
    },
  },

  // (a page of 400 checks at most is read at the start itself, a longer one over the first frames: startChecks)
  ...Object.fromEntries([["a small seed's page", SIZES.map((n) => Math.ceil(n / 3))], ["a large seed's", SIZES]].map(([which, sizes]) => [
  `checkspage: no area's row is drawn in a start's first frames behind the shut Mods menu, a few a frame after them; opened at any time the page is whole and right: ${which as string}`, {
    fake: true, timeout: 240000, run: async (game: FakeGame, assert: Assert) => {
      const of = sizes as number[], files = page(of), all = of.map((_n, a) => `area:${areaName(a)}`), total = of.reduce((x, y) => x + y, 0);
      assert.equal(total <= 400, of !== SIZES);
      files["checks.txt"] = files["checks.txt"]!.replace(/Pot (\d+)/g, "Chest $1");
      const rows = (): string[] => game.ui.nodes("settings").map((n) => String(n.props?.focusKey ?? "")).filter((k) => k.startsWith("area:"));
      // (the page alone: a start's own notice stands before it for a while)
      const words = (): string => { const s = game.ui.text(); return s.slice(Math.max(0, s.indexOf("Active seed"))); };
      // (Longshot adds 8 of a page's rows a frame: the 31 areas are there in the fifth, as a large seed's always were)
      const WHOLE = 6;
      keepSeed(game, 777, undefined, files);
      game.gfx.setRenderer({ menuOpen: false });
      await game.start();
      game.enterMap("KokiriForest_Child");
      game.ui.host(MOD, "settings");
      // never opened, or a renderer that has no status and so says "shut" for ever: the rows come all the same
      let first = -1, had = rows().length, most = 0;
      for (let k = 0; k < 600; k++) {
        await game.frames(1);
        const n = rows().length;
        if (n > 0 && first < 0) first = k;
        most = Math.max(most, n - had);
        had = n;
      }
      log.info(`[measure] ${total} checks, the menu shut: the first area's row in frame ${first}, ${most} in one frame at most`);
      await pastCheck(game);
      assert.deepEqual(rows(), all, "the menu never said open: every area all the same");
      assert.match(words(), new RegExp(`Checks done 0 of ${total}`));
      assert.match(words(), new RegExp(`In logic now ${of.reduce((n, x) => n + Math.min(3, x), 0)}\\b`), "with the first logic pass's marks");
      // opened late: what became known meanwhile is on it (a chest opened, by its flag)
      const chest = `IsTreasureBoxOpen.${BigInt("0x" + idOf(0, 1)).toString()}`;
      game.setFlag(chest, 1);
      await game.frames(400);
      game.gfx.setRenderer({ menuOpen: true });
      await game.frames(WHOLE);
      assert.deepEqual(rows(), all, `every area, ${WHOLE} frames after it is opened`);
      const late = words();
      assert.match(late, new RegExp(`Checks done 1 of ${total}`));
      assert.match(late, new RegExp(`In logic now ${of.reduce((n, x) => n + Math.min(3, x), 0) - 1}\\b`));
      await game.frames(200);
      assert.equal(words(), late, "nothing is added after: it was whole");
      press(game, `area:${areaName(3)}`);
      await game.frames(20);
      assert.equal(drawn(game).get(3), of[3], "an area opens to all its checks");
      press(game, `area:${areaName(3)}`);
      await game.frames(20);
      assert.equal(words(), late);
      game.gfx.setRenderer({ menuOpen: false });
      await game.frames(30);
      assert.deepEqual(rows(), all, "the menu shut again: left as it was");
      // opened so many frames after a start (null: open since before it): the page ends word for word as the one opened
      // late
      for (const wait of [null, 0, 1, 2, 5, 20, 45, 60, 110]) {
        game.gfx.setRenderer({ menuOpen: wait === null });
        game.fresh();
        game.setFlag(chest, 1);   // (fresh() starts the game's flags anew)
        await game.frames(1);
        game.enterMap("KokiriForest_Child");
        game.ui.host(MOD, "settings");
        await game.frames(wait ?? 0);
        game.gfx.setRenderer({ menuOpen: true });
        await game.frames(400);
        assert.deepEqual(rows(), all, `opened ${wait} frames after the start: every area`);
        const now = words(), at = now.split("").findIndex((c, k) => c !== late[k]);
        assert.ok(now === late, `opened ${wait} frames after the start: not word for word: "${now.slice(Math.max(0, at - 40), at + 80)}", not "${late.slice(Math.max(0, at - 40), at + 80)}"`);
      }
      assert.ok(first >= 20, `the menu shut: an area's row drawn behind it in frame ${first} of the start`);
      assert.ok(most <= 2, `the menu shut: ${most} areas' rows drawn behind it in one frame`);
    },
  }])),

  "checkspage: an area far longer than the page lists, shut by one opened below it: no fault, the row on the page's list (bug 864)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      const at = await shown(game, page([500, 4, 4]));
      press(game, `area:${areaName(0)}`);
      await at.frames(90);
      press(game, `area:${areaName(1)}`);
      await at.frames(90);
      assert.deepEqual([...drawn(game)], [[1, 4]], "the long one shut, the one below it open");
    },
  },

  "checkspage: every area opened in turn, the tracker open too: far below Longshot's limit of parts, the area opened last whole, the longest open shut first and no more than needed (bug 864)": {
    fake: true, timeout: 240000, run: async (game, assert) => {
      const at = await shown(game, page(SIZES), true);
      // the spoiler shown, and the tracker on each of its tabs: what the rest of the mod draws at most
      game.ui.activate("Spoiler");
      await at.frames(20);
      press(game, "spoiler");
      await at.frames(20);
      assert.ok(game.ui.window(TRACKER_TITLE)?.open, "the tracker is open");
      const tab = async (t: number): Promise<void> => { game.ui.change(game.ui.find({ kind: "Tabs" }), t); await at.frames(12); };
      for (let t = 0; t < TAB_TITLES.length; t++) await tab(t);
      log.info(`[measure] with every area shut: ${at.most()} parts at most`);
      const opened: number[] = [], shut: number[] = [];
      // (up from the last, then down again: an area opened above the one it shuts, and below it)
      const order = [...SIZES.keys()].reverse();
      for (const a of [...order, ...order.slice().reverse()]) {
        if (drawn(game).has(a)) continue;
        await tab(opened.length % 2);   // (the Checks tab and the Map tab, the two with the most parts)
        press(game, `area:${areaName(a)}`);
        await at.frames(8);
        opened.push(a);
        const now = drawn(game);
        assert.equal(now.get(a), SIZES[a], `${areaName(a)} just opened: every check of it`);
        const open = opened.filter((x, i) => now.has(x) && opened.lastIndexOf(x) === i);
        const since = opened.slice(opened.length - open.length);
        assert.deepEqual(open, since, "the areas shut are those opened longest ago");
        const gone = opened.slice(0, opened.length - open.length).pop();
        if (gone !== undefined) {
          shut.push(gone);
          const rows = open.reduce((n, x) => n + SIZES[x], 0);
          assert.ok(rows + SIZES[gone] > 90, `${areaName(gone)} shut though only ${rows} other checks are drawn`);
        }
      }
      log.info(`[measure] ${opened.length} areas opened: ${at.most()} parts at most`);
      assert.ok(shut.length > 0, "some were shut");
      assert.ok(at.most() <= PARTS_MOST, `${at.most()} parts at most, of Longshot's 2,000`);
    },
  },

  "checkspage: every area opened under Show In logic, then Show All: the limit is kept, and the focus stays on the button (bug 864)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      const at = await shown(game, page(SIZES));
      press(game, "show:2");
      await at.frames(10);
      for (const a of [...SIZES.keys()].slice(1)) { press(game, `area:${areaName(a)}`); await at.frames(4); }
      assert.equal(drawn(game).size, SIZES.length - 1, "three checks an area, 88 in all: every one of them stays open");
      const button = (): number => game.ui.find({ focusKey: "show:0" }).id;
      for (let k = 0; k < 9 && game.ui.focused().control !== button(); k++) { game.ui.nav(k < 4 ? "up" : "left"); await at.frames(3); }
      assert.equal(game.ui.focused().control, button(), "the pad is on Show: All");
      game.ui.nav("confirm");
      await at.frames(80);
      const now = drawn(game);
      assert.equal(now.get(SIZES.length - 1), 1, "the area opened last is open");
      assert.equal(now.get(SIZES.length - 2), 52, "and the one before it");
      assert.ok(at.most() <= PARTS_MOST, `${at.most()} parts at most`);
      assert.equal(game.ui.focused().control, button(), "the pad is where it was");
    },
  },

  "checkspage: an area opened below others, which are shut for it: the pad stays on its row, and the row on the screen (bug 864)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      const at = await shown(game, page(SIZES));
      // (as the Mods tab shows the page: in a scrolling page of another mod's window)
      game.ui.host(null);
      game.gfx.setRenderer({ menuOpen: false });
      const host = mount(<Window title="Host" width={1200} height={900}>
        <Scroll style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0 }}><ModPage of={MOD} /></Scroll></Window>, { open: true, focus: true });
      await at.frames(20);
      const row = (a: number) => game.ui.find({ focusKey: `area:${areaName(a)}` });
      const view = game.ui.layout(game.ui.find({ kind: "Scroll" }));
      const onScreen = (a: number): boolean => { const l = game.ui.layout(row(a)); return l.y >= view.y && l.y + l.height <= view.y + view.height; };
      const go = async (a: number): Promise<void> => {
        for (let k = 0; k < 400 && game.ui.focused().control !== row(a).id; k++) { game.ui.nav("down"); await at.frames(1); }
        await at.frames(40);
        assert.equal(game.ui.focused().control, row(a).id, `the pad reached ${areaName(a)}`);
      };
      let jumps = 0;
      for (const a of [2, 3, 6, 8, 19, 21, 22, 30]) {
        await go(a);
        const open = drawn(game).size;
        game.ui.nav("confirm");
        await at.frames(90);
        if (drawn(game).size <= open) jumps++;
        assert.equal(drawn(game).get(a), SIZES[a], `${areaName(a)} is open`);
        assert.equal(game.ui.focused().control, row(a).id, `${areaName(a)}: the pad is on its row`);
        assert.ok(onScreen(a), `${areaName(a)}: its row on the screen (${JSON.stringify(game.ui.layout(row(a)))} in ${JSON.stringify(view)})`);
      }
      assert.ok(jumps >= 2, "areas above were shut");
      // the mouse the same: the area beside, whose opening shuts the long one far above
      assert.deepEqual([...drawn(game).keys()], [22, 30]);
      assert.ok(onScreen(29));
      game.ui.click(row(29));
      await at.frames(90);
      assert.deepEqual([...drawn(game).keys()], [29, 30]);
      assert.ok(onScreen(29), `clicked: its row on the screen (${JSON.stringify(game.ui.layout(row(29)))})`);
      host.unmount();
    },
  },

  "checkspage: one area alone with more checks than the limit has room for: opened without a fault, and it says there are more (bug 864)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      const at = await shown(game, page([4, 500, 4]));
      for (const a of [0, 1]) { press(game, `area:${areaName(a)}`); await at.frames(90); }
      assert.ok((drawn(game).get(1) ?? 0) >= 90, "its first checks are listed");
      assert.ok(game.ui.query({ kind: "Text", text: "..." }), "and that there are more");
      assert.ok(at.most() <= PARTS_MOST, `${at.most()} parts at most`);
    },
  },

  "checkspage: a check's help past Longshot's 1,024 bytes is cut between two letters, a shorter one is whole (bug 865)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      // (letters of one, two, three and four bytes, each length of the text before them: the cut falls inside one somewhere)
      const long = Array.from({ length: 9 }, (_, i) => `${"x".repeat(i)}${"é—𝄞".repeat(200)}`);
      const short = "Up the tree, then left";
      const ways: Record<string, string> = { [idOf(1, 0)]: short };
      long.forEach((way, i) => { ways[idOf(0, i)] = way; });
      const at = await shown(game, page([9, 2], ways));
      const help = (area: number, i: number): string => String(game.ui.find({ focusKey: `check:${idOf(area, i)}` }).props?.help ?? "");
      press(game, `area:${areaName(1)}`);
      await at.frames(10);
      assert.ok(help(1, 0).endsWith(short), help(1, 0));
      press(game, `area:${areaName(0)}`);
      await at.frames(10);
      const bytes = (t: string): number => unescape(encodeURIComponent(t)).length;   // (encodeURIComponent throws on half a letter)
      long.forEach((way, i) => {
        const h = help(0, i), head = h.slice(0, -3);
        assert.ok(h.endsWith("..."), `cut: ${h.slice(-20)}`);
        assert.ok(bytes(h) > 900 && bytes(h) < 1024, `${bytes(h)} bytes`);
        assert.ok(head.endsWith(way.slice(0, 200)) || head.includes(way.slice(0, 200)), "its start is the text's");
      });
    },
  },

  "checkspage: a few areas open, as before: none is shut, every check of each is listed": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      const at = await shown(game, page(SIZES));
      const few = [0, 1, 2, 5, 6, 7];
      for (const a of few) { press(game, `area:${areaName(a)}`); await at.frames(6); }
      assert.deepEqual([...drawn(game)].sort((x, y) => x[0] - y[0]), few.map((a) => [a, SIZES[a]]));
      press(game, `area:${areaName(1)}`);
      await at.frames(6);
      assert.deepEqual([...drawn(game).keys()].sort((x, y) => x - y), [0, 2, 5, 6, 7], "one shut by the player");
      assert.ok(!game.ui.query({ kind: "Text", text: "..." }));
    },
  },
} satisfies Tests;
