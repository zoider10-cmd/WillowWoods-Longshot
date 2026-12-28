import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { PAUSED } from "../src/titleseed.ts";
import { markerPoint, TRACKER_TITLE } from "../src/tracker.tsx";
import { CAPTURE_FILE, MENU_FILE, KEEP, fieldFile } from "../src/mapload.ts";
import { madeSeed } from "./checks.test.ts";
import { bntx, bymlLE, voidBlock } from "./mapfiles.ts";
import { refWorld } from "./worldref.ts";
import { viewDuringPause } from "../src/trackerpause.ts";

export default {
  "tracker life bug 336 live marker wins after a teleport": (_game, assert) => {
    const old = { map: "A", x: 1, z: 2 }, marker = { paused: old };
    assert.equal(markerPoint(marker, "A", null), old);
    const live = { x: 20, z: 2 };
    assert.equal(markerPoint(marker, "A", live), live);
  },

  "tracker life bug 342 a missing player sample cannot revive the pre-teleport point": (_game, assert) => {
    const old = { map: "A", x: 1, z: 2 }, marker = { paused: old };
    markerPoint(marker, "A", { x: 1, z: 2 });
    assert.equal(markerPoint(marker, "A", null), old);
    markerPoint(marker, "A", { x: 1, z: 20 });
    assert.equal(markerPoint(marker, "A", null), null);
    marker.paused = old;
    assert.equal(markerPoint(marker, "B", null), null);
    assert.equal(markerPoint(marker, "A", null), null);
  },

  "tracker life bug 322 closing 300 times leaves no extra UI nodes or windows": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      await game.start();
      game.enterMap("KokiriForest_Child");
      await game.frames(600);
      const open = () => game.ui.windows().some(w => w.open && w.title === TRACKER_TITLE);
      // (this game has no seed and none can be made of it: play is held, and the hold says itself again every 15 s
      //  while it holds, since 2026-12-23. Its notices are HUD nodes while they show, and none of the tracker's: left
      //  out of the count, every other node in it as before)
      const noticeRoots = () => game.ui.tree().filter(t => t.surface === "hud" && !game.ui.text(t.node).includes(PAUSED) && /No seed was made: |so play is held: /.test(game.ui.text(t.node)));
      const inNotices = (n: { mod?: number; root?: number; surface?: string }, roots: { mod: number; root: number }[]) =>
        n.surface === "hud" && roots.some(r => r.mod === n.mod && r.root === n.root);
      /** the hold's notices showing: its reason and what to do, each once however often they are said again */
      const holdNotices = () => { const roots = noticeRoots(); return game.ui.nodes().filter(n => inNotices(n, roots) && n.kind === "Text").length; };
      const sample = () => { const roots = noticeRoots(); return [game.ui.nodes().filter(n => !inNotices(n, roots)).length, game.ui.windows().length]; };
      let baseline: number[] = [];
      for (let i = 1; i <= 300; i++) {
        game.input.tapKey("F6");
        await game.frames(6);
        assert.ok(open(), "opened on cycle " + i);
        game.input.tapKey("F6");
        await game.frames(6);
        assert.ok(!open(), "closed on cycle " + i);
        if (i === 1) baseline = sample();
        if (i % 50 === 0) {
          log.info("[measure] tracker cycle " + i + " closed nodes/windows " + sample().join("/"));
          assert.deepEqual(sample(), baseline);
          // The persistent panel stays in the baseline. Only the two short-lived notices may come and go.
          const panels = game.ui.tree().filter(t => t.surface === "hud" && game.ui.text(t.node).includes(PAUSED));
          assert.equal(panels.length, 1, "one persistent hold panel");
          assert.equal(game.ui.nodes().filter(n => inNotices(n, panels) && n.kind === "Text").length, 3, "heading, reason and action");
          assert.ok(holdNotices() <= 2, `${holdNotices()} hold notices showing: said again, they take each other's place`);
        }
      }
    },
  },

  "tracker life bug 322 background eviction releases the closed map and zoom": {
    fake: true, timeout: 90000, run: async (game, assert) => {
      if (!refWorld) game.skip("local test world unavailable");
      game.setSetting("trackerShots", "background");
      await madeSeed(game, 31);
      game.fresh();
      // Leave room for background work during the first draw. Loading
      // another full cache after closing evicts the displayed picture.
      const folders = ["KokiriForest", ...Array.from({ length: KEEP + 6 }, (_, i) => "TestField" + i)];
      game.romfs.add(MENU_FILE, bymlLE({ MapMenuParamArray: folders.map(f => ({
        BancName: [f + "_Child"], TextureName: [f + "_Child_00"],
      })) }));
      game.romfs.add(CAPTURE_FILE, bymlLE({ MapCaptureParamArray: folders.map(() => ({
        CameraPos: { X: -5, Y: 0, Z: -12 }, Height: 300,
      })) }));
      for (const f of folders) game.romfs.add(fieldFile(f + "_Child_00"), bntx(100, 70, () => voidBlock(60, 140, 70, 255)));
      game.enterMap("KokiriForest_Child");
      await game.waitFor(() => game.logs.some(l => /^checks: \d+ checks in /.test(l.text)), 600);
      game.input.tapKey("F6");
      await game.frames(10);
      game.ui.nav("tabNext");
      const drawn = () => {
        const tree = game.ui.tree().find(t => t.root === game.ui.window(TRACKER_TITLE)?.root);
        return !!tree && game.ui.text(tree.node).includes("close by the check chosen");
      };
      for (let i = 0; i < 300 && !drawn(); i++) await game.frames(5);
      assert.ok(drawn(), game.logs.filter(l => /^tracker:|^map pictures: KokiriForest/.test(l.text)).map(l => l.text).join("\n"));
      game.input.tapKey("F6");
      await game.frames(10);
      assert.ok(!game.ui.windows().some(w => w.open && w.title === TRACKER_TITLE));
      const cache = () => game.logs.find(l => l.text.startsWith("tracker: background cache "))?.text;
      await game.waitFor(() => !!cache(), 12000);
      assert.equal(game.logs.filter(l => /^map pictures: \w+: \w+ decoded,/.test(l.text)).length, folders.length);
      assert.equal(cache(), "tracker: background cache ready=false maps=0 zooms=0");
    },
  },

  "Bug 337: a long tracker pause keeps the map and age only for the held game": (_game, assert) => {
    const playing: { mode: string; map: string | null; age: string | null; loading: boolean } = { mode: "play", map: "KokiriForest_Child", age: "child", loading: false };
    const title: typeof playing = { mode: "title", map: null, age: null, loading: false };
    const showing = viewDuringPause(title, playing);
    assert.equal(showing.mode, "paused", "90 seconds without a player update hid the tracker");
    assert.equal(showing.map, playing.map);
    assert.equal(showing.age, "child");
    assert.equal(viewDuringPause(title, null, playing).mode, "paused", "Bug 340: Warp here closes before the player updates");
    assert.equal(viewDuringPause(title, null).mode, "title");
    assert.equal(viewDuringPause({ ...title, loading: true }, playing).map, null);
    assert.equal(viewDuringPause(playing, null).mode, "play");
  },
} satisfies Tests;
