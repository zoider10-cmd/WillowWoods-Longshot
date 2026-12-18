import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { markerPoint, TRACKER_TITLE } from "../src/tracker.tsx";
import { CAPTURE_FILE, MENU_FILE, KEEP, fieldFile } from "../src/mapload.ts";
import { madeSeed } from "./checks.test.ts";
import { bntx, bymlLE, voidBlock } from "./mapfiles.ts";
import { refWorld } from "./worldref.ts";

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
      const sample = () => [game.ui.nodes().length, game.ui.windows().length];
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
} satisfies Tests;
