// The Checks page's Spoiler (bug 1097): every line whole, going on in the next where the page is too narrow for it, and
// the page never higher than Longshot lays out (16,384), which wrapped lines come nearer to.

import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { measure } from "longshot/ui";
import { madeSeed } from "./checks.test.ts";
import { SPOILER_PART_LINES, spoilerBlocks, spoilerParts } from "../src/checks.ts";
import { linesIn } from "./trackerlooks.test.ts";
import { refWorld as world } from "./worldref.ts";

const MOD = "wollie/willow-woods";
/** A line's room on the page of the Insert menu, and its type (held below to the page itself). */
const PAGE_W = 710, PAGE_TYPE = 27;
const press = (game: FakeGame, focusKey: string): void => game.ui.activate(game.ui.find({ focusKey }));

/** The page opened on its Spoiler; `at` for each part shown, after the frames it needs. */
async function parts(game: FakeGame, at: (part: number) => void): Promise<number> {
  game.ui.host(MOD, "settings");
  game.gfx.setRenderer({ menuOpen: true });
  for (let k = 0; k < 80 && !/Checks done/.test(game.ui.text()); k++) await game.frames(25);
  await game.frames(200);
  game.ui.activate("Spoiler");
  await game.frames(20);
  if (!game.ui.query({ focusKey: "spoiler" })) throw new Error("no spoiler: " + game.ui.text().slice(0, 500));
  press(game, "spoiler");
  await game.frames(20);
  for (let n = 1; ; n++) {
    at(n);
    const next = game.ui.query({ focusKey: "spoiler:next" });
    if (!next || next.props?.disabled) return n;
    press(game, "spoiler:next");
    await game.frames(10);
  }
}
/** From the page's top to its lowest part laid out. */
function pageHeight(game: FakeGame): number {
  let top = Infinity, end = -Infinity;
  for (const n of game.ui.nodes("settings")) {
    try { const l = game.ui.layout(n.id); top = Math.min(top, l.y); end = Math.max(end, l.y + l.height); } catch { /* (not shown) */ }
  }
  return end - top;
}

export default {
  "checkspage: no line of a seed's spoiler is cut at the page's edge: a long one goes on below (bug 1097)": {
    fake: true, timeout: 240000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      const kept = await madeSeed(game, 31), told = new Set<string>(), cut: string[] = [];
      game.fresh();
      game.enterMap("KokiriForest_Child");
      let most = 0;
      const n = await parts(game, () => {
        most = Math.max(most, pageHeight(game));
        for (const t of game.ui.nodes("settings").filter((x) => x.kind === "Text" && /\n  |->/.test(x.text ?? ""))) {
          const text = t.text!, l = game.ui.layout(t.id), card = game.ui.menu().card, size = game.ui.look(t.id).fontSize, one = measure("A", { fontSize: size }).height;
          const lines = text.split("\n");
          lines.forEach((x) => told.add(x));
          assert.deepEqual([Math.round(card.x + card.width - 29 - l.x), size], [PAGE_W, PAGE_TYPE], JSON.stringify([l, card, size]));
          // (at least the lines its widths ask for, were every word as short as one letter)
          const rows = lines.reduce((sum, x) => sum + Math.max(1, Math.ceil(measure(x.trimEnd(), { fontSize: size }).width / PAGE_W - 0.001)), 0);
          if (l.height < rows * one - 1) cut.push(`${lines[0].slice(0, 40)}: ${Math.round(l.height / one)} rows for ${rows}`);
        }
      });
      log.info(`[measure] ${n} parts, ${told.size} lines, the page ${Math.round(most)} high at most, ${cut.length} cut`);
      for (const word of ["the gating items", "KokiriForest"]) assert.ok([...told].some((x) => x.includes(word)), word);
      assert.ok(told.size > 200 && kept.files["spoiler.txt"]!.length > 10000, "the spoiler was read to its end");
      assert.deepEqual(cut, []);
      // (an area opened below adds up to 90 rows)
      assert.ok(most < 9500, `${most} high of 16,384`);
    },
  },
  "checkspage: pure: a part of a spoiler whose lines all wrap is no higher than one whose lines are short (bug 1097)": (_game, assert) => {
    const long = `  Obj_TBox_A_02_NoBake   (-1000.0, 1092.4, -1110.3)       Item_GlassTruth            -> Item_BombchuBundle_Small   [event: BottomOfTheWell_GetGlassTruth]`;
    const step = `  1. ${"Item_Melody_ShadowNocturne (ForestTemple, where a Piece of Heart lay), ".repeat(14)}`;
    const text = Array.from({ length: 6 }, (_, i) => [`place ${i}`, ...Array.from({ length: 70 }, (_x, k) => (k % 9 ? long : step))].join("\n")).join("\n\n");
    const blocks = spoilerBlocks(text), parts = spoilerParts(blocks);
    assert.equal(blocks.join("\n"), text.replace(/\n\n/g, "\n"), "no line lost");
    const high = parts.map(([from, to]) => blocks.slice(from, to).join("\n").split("\n").reduce((n, l) => n + linesIn(l, PAGE_W, { fontSize: PAGE_TYPE }), 0));
    log.info(`[measure] ${parts.length} parts of ${high.join(", ")} rows`);
    assert.ok(high.every((n) => n <= SPOILER_PART_LINES), `${Math.max(...high)} rows of ${SPOILER_PART_LINES}`);
  },
} satisfies Tests;
