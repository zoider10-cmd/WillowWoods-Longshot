// The Checks tab in a window made small: the popped-out tracker may be dragged to any size (the review of bug 1156).
import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { Window, mount } from "longshot/ui";
import { setFiles, startChecks } from "../src/checkspage.tsx";
import { ChecksTab, MapTab } from "../src/tracker.tsx";

/** A real seed's rule whose "Still needs" is four rows long in the usual window, and a way of three. */
const RULE = "BB,RQ,MI,BO,FO/BB,RQ,NC,BO,FO/BM,RQ,MI,BO,FO/BM,RQ,NC,BO,FO/SL,RQ,MI,BO,FO/KS,RQ,MI,BO,FO/RQ,MI,BO,LE,FO/SL,RQ,NC,BO,FO/KS,RQ,NC,BO,FO/RQ,NC,BO,LE,FO";
const ID = (i: number): string => (0xabc0 + i).toString(16).padStart(16, "0");
const N = 30, ROW = 40;

export default {
  "tracker: in a small window the Checks tab's list keeps five rows and the chosen one in view, however much a check needs (bug 1156)": {
    fake: true, timeout: 120000, run: async (game: FakeGame, assert) => {
      await game.start();
      game.enterMap("KokiriForest_Child");
      await game.frames(30);
      startChecks(null, "", "", null, null);
      setFiles({ "checks.txt": Array.from({ length: N }, (_, i) => `Kokiri Forest|Chest ${i}|KokiriForest|CA|${i}.0 0.0 0.0|${RULE}|${ID(i)}|TBox_Rupee_Green`).join("\n"),
        "check_ways.txt": "" });
      await game.frames(60);
      for (const [width, height] of [[1520, 880], [1520, 760], [1520, 700], [1520, 660], [1000, 700], [1520, 600]]) {
        const w = mount(<Window title="Small" width={width} height={height}><ChecksTab /></Window>, { open: true });
        await game.frames(20);
        for (const at of [1, 12, N]) {
          game.ui.change(game.ui.find({ focusKey: "checks" }), at);
          await game.frames(40);
          const box = game.ui.layout(game.ui.find({ focusKey: "checks" })), top = game.ui.scroll(game.ui.find({ focusKey: "checks" })).offset;
          const needs = game.ui.findAll({ kind: "Text" }).filter((n) => n.text?.startsWith("Still needs")).flatMap((n) => { try { const l = game.ui.layout(n); return l.width > width / 3 ? [l.height] : []; } catch { return []; } });
          log.info(`[measure] ${width} x ${height}, row ${at}: the list ${Math.round(box.height)} high from ${Math.round(top)}, the needs ${Math.max(...needs)}`);
          assert.ok(needs.length > 0, "its needs are told");
          // (where even the two rows of needs it always had leave less, it is those two; in a narrow one the buttons beside
          //  the name take a second line, half a row of the list)
          const least = height <= 660 ? 3 : width < 1200 ? 4.5 : 5;
          assert.ok(box.height >= least * ROW, `${width} x ${height}: the list is ${box.height} high`);
          assert.ok(box.height >= 5 * ROW || width < 1200 || Math.max(...needs) < 3 * 23, `${width} x ${height}: no more than two rows of needs`);
          assert.ok(at * ROW >= top - 1 && at * ROW + ROW <= top + box.height + 1, `${width} x ${height}: row ${at} is in view`);
        }
        w.unmount();
        await game.frames(5);
      }
    },
  },
  "tracker: in a small window a dungeon's row of floor buttons fits, with as many as any dungeon has (the review of bug 1215)": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      await game.start();
      const names = ["3F", "2F", "1F", "B1", "B2"];
      game.contentData({ mapFrames: { InsideTheDekuTree: { location: "Tree", picture: "TreeMap", left: -50, right: 50, top: -50, bottom: 50,
        floors: names.map((name, i) => ({ name, main: `Floor${name}`, back: null, y: 100 - i * 50, places: i ? [ID(i)] : [] })) } } });
      game.enterMap("InsideTheDekuTree", { age: "child" });
      await game.frames(30);
      startChecks(null, "", "", null, null);
      setFiles({ "checks.txt": names.map((_, i) => `Inside the Deku Tree|Chest ${i}|InsideTheDekuTree|CA|${i}.0 0.0 0.0|-|${ID(i)}|TBox_Rupee_Green`).join("\n"),
        "check_ways.txt": "" });
      await game.frames(60);
      for (const [width, height] of [[1520, 880], [1520, 600], [1000, 700]]) {
        const w = mount(<Window title="Small" width={width} height={height}><MapTab /></Window>, { open: true });
        await game.frames(90);
        const boxes = ["all", ...names].map((n) => game.ui.layout(game.ui.find({ focusKey: `floor:${n}` }))), last = boxes[boxes.length - 1];
        const areas = game.ui.layout(game.ui.find({ focusKey: "map:areas" }));
        log.info(`[measure] ${width} x ${height}: the areas to ${Math.round(areas.x + areas.width)}, the buttons ${boxes.map((b) => Math.round(b.x)).join(" ")} to ${Math.round(last.x + last.width)}`);
        assert.ok(boxes[0].x >= areas.x + areas.width, `${width}: right of the areas`);
        assert.ok(last.x + last.width <= areas.x + width - 28, `${width}: inside the window`);
        assert.ok(boxes.every((b, i) => b.y === boxes[0].y && b.width > 20 && (!i || b.x >= boxes[i - 1].x + boxes[i - 1].width)), `${width}: one row, none over another`);
        w.unmount();
        await game.frames(5);
      }
    },
  },
} satisfies Tests;
