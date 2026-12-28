// What a check still needs, in the box under the tracker's lists: told whole where there is room (bug 1156); and the ground
// under the help line of a popped-out tracker (bug 1157).
import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { inLogic } from "../src/rules.ts";
import { CONTROLS_WORDS, TITLE_WORDS, TRACKER_TITLE } from "../src/tracker.tsx";
import { needsText, wholeChoices } from "../src/trackview.ts";
import { pastCheck } from "./main.test.ts";
import { keepSeed } from "./seedinforce.ts";
import { linesIn } from "./trackerlooks.test.ts";

/** Rules of real seeds, their "Still needs" from two lines to many. */
const RULES = [
  "HS",
  "BB,LS,ST,FO,HS/BB,EP,ST,FO,HS/BB,HB,EP,ST,FO/LS,ST,FO,MW,HS/EP,ST,FO,MW,HS/HB,EP,ST,FO,MW",
  "BB,BM,LS,ZL,ST,RQ,MI,FO,HS/BB,BM,LS,ZL,ST,RQ,NC,FO,HS/SL,BB,LS,ZL,ST,RQ,MI,FO,HS/SL,BB,LS,ZL,ST,RQ,NC,FO,HS",
  "BB,LS,ST,FO,HS/BB,EP,ST,FO,HS/BB,HB,EP,ST,FO/BB,BW,EP,ST,FO/LS,ST,FO,MW,HS/EP,ST,FO,MW,HS/HB,EP,ST,FO,MW/BW,EP,ST,FO,MW",
  "BB,RQ,MI,BO,FO/BB,RQ,NC,BO,FO/BM,RQ,MI,BO,FO/BM,RQ,NC,BO,FO/SL,RQ,MI,BO,FO/KS,RQ,MI,BO,FO/RQ,MI,BO,LE,FO/SL,RQ,NC,BO,FO/KS,RQ,NC,BO,FO/RQ,NC,BO,LE,FO",
];
const ID = (i: number): string => (0xabc0 + i).toString(16).padStart(16, "0");

function keep(game: FakeGame, noLogic = true): void {
  keepSeed(game, 777, (plan) => { plan.nl = noLogic; }, { "check_ways.txt": "", "spoiler.txt": "", "rando_hints.txt": "",
    "checks.txt": RULES.map((r, i) => `Kokiri Forest|Chest ${i}|KokiriForest|CA|${i * 5}.0 0.0 0.0|${r}|${ID(i)}|TBox_Rupee_Green`).join("\n") });
}
async function open(game: FakeGame, tab: number, noLogic = true): Promise<void> {
  keep(game, noLogic);
  await game.start();
  game.enterMap("KokiriForest_Child");
  await pastCheck(game);
  await game.frames(300);
  game.input.tapKey("F6");
  await game.frames(10);
  if (tab) game.ui.change(game.ui.find({ kind: "Tabs" }), tab);
  await game.frames(10);
}
/** The text of the tab on the screen that starts with these words (the tabs not shown are not laid out). */
const shown = (game: FakeGame, words: string): { text: string; size: number; box: { x: number; y: number; width: number; height: number } } => {
  for (const n of game.ui.findAll({ kind: "Text" })) {
    if (!n.text?.startsWith(words)) continue;
    try { const box = game.ui.layout(n); if (box.width > 600) return { text: n.text, size: game.ui.look(n).fontSize, box }; } catch { /* another tab's */ }
  }
  throw new Error(`"${words}" is not on the screen`);
};

const looks = (tab: number, focusKey: string, noLogic = true): Tests[string] => ({
  fake: true, timeout: 60000, run: async (game, assert) => {
    await open(game, tab, noLogic);
    assert.equal(game.ui.text().includes("No Logic —"), noLogic);
    if (tab === 0) { game.ui.activate(game.ui.find({ focusKey: "show:all" })); await game.frames(10); }
    for (let i = 0; i < RULES.length; i++) {
      // (the Checks tab's list has its kind's line first)
      game.ui.change(game.ui.find({ focusKey }), tab === 0 ? i + 1 : i);
      await game.frames(60);
      const full = needsText(inLogic(RULES[i], [], { count: () => 0, keys: () => ({ got: 0, all: 1 }) }, new Set()));
      assert.match(full, /^Still needs/);
      const at = shown(game, "Still needs"), text = at.text, box = at.box, size = at.size, rows = Math.round(box.height / (size * 1.28));
      const win = game.ui.window(TRACKER_TITLE)!, needs = linesIn(text, box.width, { fontSize: size });
      log.info(`[measure] tab ${tab}, ${full.length} letters: ${rows} rows of ${needs}, ${text === full ? "whole" : `cut to "...${text.slice(-30)}"`}`);
      assert.ok(rows >= needs, `${i}: ${needs} rows needed, ${rows} there: cut by the box`);
      if (text !== full) {
        assert.ok(tab === 1 && noLogic, "whole where there is room");
        assert.ok(text.endsWith(" ...") && full.startsWith(text.slice(0, -4)) && /^(; or|;|,)/.test(full.slice(text.length - 4)), `"${text.slice(-40)}" ends after a whole choice`);
      }
      const warp = shown(game, "Warp here (cheat) moves").box,
        top = Math.min(...game.ui.findAll({ focusKey: "warp" }).flatMap((n) => { try { return [game.ui.layout(n).y]; } catch { return []; } }));
      assert.ok(warp.y + warp.height <= win.y + win.height - 40, "the box ends inside the window");
      if (tab === 1) {
        const map = game.ui.findAll({ kind: "Canvas" }).map((c) => { try { return game.ui.layout(c); } catch { return null; } }).find((b) => b?.width === 600 && b.height > 300)!;
        assert.ok(map.y + map.height <= top, "the map is not run over");
      }
    }
  } });

export default {
  "tracker: what a check still needs is told whole under the Checks tab's list (bug 1156)": looks(0, "checks"),
  "tracker: what a check still needs is whole on the Map tab where there is room, and else ends after a whole choice (bug 1156)": looks(1, "map:checks"),
  "tracker: what a check still needs is whole on the Map tab with no sentence of No Logic under it (bug 1156)": looks(1, "map:checks", false),
  "tracker: pure: a text too long for its rows ends after a whole choice, one with no choice after a whole thing (bug 1156)": (_game, assert) => {
    const wide = (part: string): number => part.length, cut = (text: string, most: number): string => wholeChoices(text, most, 20, wide);
    assert.equal(cut("Needs: Bow", 1), "Needs: Bow");
    assert.equal(cut("Needs: Bow; or Hookshot", 2), "Needs: Bow; or Hookshot", "whole where it fits");
    assert.equal(cut("Needs: Bow; or Hookshot, Bombs", 1), "Needs: Bow ...", "never on '; or', nor inside a choice");
    assert.equal(cut("Needs: Bow, Hookshot, Bombs", 1), "Needs: Bow ...");
    assert.equal(cut("Needs: Bow, Bombs; or Hookshot, Bombs; or Boomerang, Bombs, Nuts", 3), "Needs: Bow, Bombs; or Hookshot, Bombs ...");
  },
  "tracker: pure: a word measured once is not measured again for the next check, till the type's size changes (bug 1156)": (_game, assert) => {
    let calls = 0, size = 1;
    const wide = (part: string): number => { calls++; return part.length * size; };
    const text = `Needs: ${Array.from({ length: 120 }, (_, i) => `word${i}`).join(", ")}`;
    const first = wholeChoices(text, 6, 100, wide), once = calls;
    for (let i = 0; i < 5; i++) assert.equal(wholeChoices(text, 6, 100, wide), first);
    log.info(`[measure] ${once} measured the first time, ${(calls - once) / 5} each time after`);
    assert.ok((calls - once) / 5 <= 3, `${(calls - once) / 5} measured again`);
    size = 2;
    assert.equal(wholeChoices(text, 6, 200, wide), first, "another size of type: the widths measured anew");
    size = 1;
    for (let i = 0; i < 20; i++) wholeChoices(Array.from({ length: 500 }, (_, k) => `w${i}x${k}`).join(", "), 6, 100, wide);
    assert.equal(wholeChoices(text, 6, 100, wide), first, "and after many others");
  },
  "tracker: beside the running game the help line and the title's line have the page's own ground (bug 1157)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const ground = (words: string): number => {
        const nodes = new Map(game.ui.nodes().map((n) => [n.id, n]));
        const t = game.ui.findAll({ kind: "Text" }).find((n) => n.text === words);
        assert.ok(t, `"${words}" is shown`);
        let most = 0;
        for (let n = nodes.get(t!.id); n && n.kind !== "Window"; n = nodes.get(n.parent!)) most = Math.max(most, game.ui.look(n).background[3] ?? 0);
        return most;
      };
      keep(game);
      game.setSetting("trackerPopOut", true);
      await game.start();
      await game.frames(60);
      game.input.tapKey("F6");
      await game.frames(10);
      assert.ok(ground(TITLE_WORDS) > 0.9, "the title screen's line");
      game.input.tapKey("F6");
      await game.frames(10);
      game.enterMap("KokiriForest_Child");
      await pastCheck(game);
      await game.frames(300);
      game.input.tapKey("F6");
      await game.frames(10);
      game.ui.press(game.ui.find({ focusKey: "checks" }));
      await game.frames(10);
      assert.ok(ground("Choose a check") > 0.9, `the help line's ground: ${ground("Choose a check")}`);
      assert.ok(ground(CONTROLS_WORDS) > 0.9, "the way back to the game's ground");
    },
  },
} satisfies Tests;
