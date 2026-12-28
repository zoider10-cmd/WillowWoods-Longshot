// The tracker's Seed tab with its longest lines, in the fake game: the rows of its list are of one height (tracker.tsx
// ROW), so a line that wraps inside a row is drawn over its neighbours.

import type { FakeGame, Tests, UiTreeNode } from "longshot/testing";
import log from "longshot/log";
import { measure } from "longshot/ui";
import { MAP_A, pastCheck, plan, setUp, texts } from "./main.test.ts";
import { EXCLUDE_ROWS, NEW_PLACEMENT, chosenSettings, presetRows, savedSettings, seedSummary, settingsStamp } from "../src/fixed.ts";
import { TAB_TITLES } from "../src/tracker.tsx";

type Value = boolean | number;
const M = 2147483647;
const summaryOf = (rows: Record<string, Value>, nl = false): string[] => {
  const s = chosenSettings((id) => rows[id], nl);
  return seedSummary(M, settingsStamp(s), s, NEW_PLACEMENT, "Everything (changed)");
};
/** all eleven Excluded checks, with Quest Rewards and the frogs' row they count with */
const eleven = (): Record<string, Value> => ({ ...presetRows(3), shuffleQuests: true, frogChecks: true,
  ...Object.fromEntries(EXCLUDE_ROWS.map((r) => [r.id, true])) });

const walk = (n: UiTreeNode): UiTreeNode[] => [n, ...(n.children ?? []).flatMap(walk)];
const list = (game: FakeGame): UiTreeNode => game.ui.find({ focusKey: "seedOptions" });

/** The Seed tab: every row's box and its text's, the list walked to its end. */
async function rowsShown(game: FakeGame): Promise<{ text: string; row: number; height: number; width: number; room: number }[]> {
  game.input.tapKey("F6");
  await game.frames(10);
  game.ui.change(game.ui.find({ kind: "Tabs" }), 4);
  await game.frames(10);
  const seen = new Map<string, { text: string; row: number; height: number; width: number; room: number }>();
  for (let at = 0; at < 90; at += 6) {
    try { game.ui.change(list(game), at); } catch { break; }   // (past its end)
    await game.frames(20);
    for (const t of walk(list(game)).filter((n) => n.kind === "Text")) {
      const text = game.ui.text(t), box = walk(list(game)).find((n) => n.kind === "Box" && (n.children ?? []).includes(t));
      if (!box) continue;
      const a = game.ui.layout(t.id), b = game.ui.layout(box.id);
      seen.set(text, { text, row: b.height, height: a.height, width: a.width, room: b.width });
    }
  }
  game.input.tapKey("F6");
  await game.frames(10);
  return [...seen.values()];
}

export default {
  "tracker: the Seed tab with all eleven Excluded checks on: no line runs out of its row, no word is lost": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      assert.equal(TAB_TITLES[4], "Seed");
      const menu = (): void => {
        setUp(game, M);
        for (const r of EXCLUDE_ROWS) game.setSetting(r.id, true);
        game.setSetting("shuffleQuests", true);
        game.setSetting("frogChecks", true);
      };
      menu();
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
      assert.deepEqual(texts(game, "no seed:"), []);
      game.fresh();
      menu();
      await game.frames(1);
      game.enterMap(MAP_A);
      await game.frames(40);
      await pastCheck(game);
      const made = plan(game)!;
      const lines = seedSummary(M, made.st, savedSettings(NEW_PLACEMENT, false, made.options), NEW_PLACEMENT, made.pn);
      const long = lines.find((l) => l.startsWith("Excluded checks — "))!;
      for (const r of EXCLUDE_ROWS) assert.ok(long.includes(r.name), r.name);
      const rows = await rowsShown(game);
      const tall = rows.filter((r) => r.height > r.row);
      log.info(`[measure] ${long.length} characters, ${Math.round(measure(long, { fontSize: 21 }).width)} px in one line; ${rows.length} rows; ` +
        `one line's height ${measure("A", { fontSize: 21 }).height}; out of their row: ${JSON.stringify(tall)}`);
      assert.deepEqual(tall.map((r) => `${r.text.slice(0, 40)}: ${Math.round(r.height)} px in a row of ${r.row}`), []);
      const parts = rows.map((r) => r.text).filter((t) => EXCLUDE_ROWS.some((e) => t.includes(e.name)) && !t.startsWith("Frogs'")
        && !lines.some((l) => l !== long && l.includes(t)));   // (another line's words: "Faster Skull Kid game")
      for (const t of parts) assert.ok(EXCLUDE_ROWS.some((e) => t.replace(/,$/, "").endsWith(e.name)), "broken between two checks: " + t);
      const all = rows.map((r) => r.text).join(" ").replace(/\s+/g, " ");
      assert.ok(all.includes(long), "the line's words as they are, in their order: " + all.slice(0, 900));
      for (const l of lines.slice(2)) if (!l.startsWith("Seed ID — ")) assert.ok(all.includes(l), l);
    },
  },

  "tracker: the Seed tab's lines at their longest, measured": (_game, assert) => {
    // (every value of every row, in Everything's and Default's company, No Logic on and off; the pairs that word the
    //  entrances' line, the longest but Excluded checks)
    const widest = new Map<string, { w: number; line: string }>();
    const take = (rows: Record<string, Value>, nl: boolean): void => {
      let lines: string[];
      try { lines = summaryOf(rows, nl); } catch { return; }   // (a pair the seed maker refuses)
      for (const line of lines) {
        const key = line.slice(0, Math.max(line.indexOf("—"), 6)), w = measure(line, { fontSize: 21 }).width;
        if (w > (widest.get(key)?.w ?? 0)) widest.set(key, { w, line });
      }
    };
    for (const nl of [false, true]) for (const base of [presetRows(3), presetRows(4), eleven()]) {
      for (const id of Object.keys(presetRows(4))) for (const v of typeof presetRows(4)[id] === "boolean" ? [false, true] : [0, 1, 2, 3, 4, 5, 6, 7])
        take({ ...base, [id]: v }, nl);
      for (const dungeonEntrances of [0, 1, 2, 3, 4]) for (const doorOfTime of [0, 1, 2]) for (const openForest of [false, true])
        for (const shuffleSongs of [false, true]) for (const adultDoors of [false, true])
          take({ ...base, dungeonEntrances, doorOfTime, openForest, shuffleSongs, adultDoors }, nl);
    }
    const order = [...widest.values()].sort((a, b) => b.w - a.w);
    log.info("[measure] " + order.slice(0, 8).map((x) => `${Math.round(x.w)} px: ${x.line}`).join("\n"));
    assert.ok(order.length > 40, `${order.length} lines`);
    // (a row's text has 1438 px. No text is drawn under 11 px of the screen, so on a picture 480 px high the row's 21 px
    //  come out a sixth wider: with that room to spare every line but Excluded checks fits its row)
    const over = order.filter((x) => x.w * 1.18 > 1438);
    assert.deepEqual(over.map((x) => x.line.slice(0, 15)), ["Excluded checks"], over.map((x) => `${Math.round(x.w)} px: ${x.line}`).join("\n"));
  },
} satisfies Tests;
