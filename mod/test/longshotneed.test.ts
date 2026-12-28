// The Longshot this mod needs (src/longshotneed.ts): nightly 1992, the oldest it is played on (owner 2026-12-26), or
// release 4.4.0 (none before it has Longshot #4067: a gift given during a save is neither lost nor given twice). No
// feature names either, so the mod reads the Longshot's own name. On one known to lack it play is held and the player told; a name that says nothing (a build of a
// checkout, the fake game's 0.0.0) is let through.

import type { FakeGame, Tests } from "longshot/testing";
import { longshotLacks } from "../src/longshotneed.ts";
import { MAP_A, setUp, texts } from "./main.test.ts";
import { newlyLost } from "./noticefit.ts";

const TOLD = "told the player: This Longshot";

export default {
  "the Longshot needed: a release before 4.4.0 and a nightly before 1992 are too old; later ones and unknown names are not": (_game, assert) => {
    for (const name of ["4.2.0", "v4.2.0", "4.3.0", "v4.3.0", "4.3.1", "v4.3.9", "4.0.0", "3.0.0", "nightly-1855-19d54058", "nightly-1856-5299c7e9",
      "nightly-1748-0e5fdd4a", "nightly-1856-5299c7e9-dirty", "nightly-1857-7ca4de6b", "nightly-1859-38a2af96", "nightly-1959-0e5fdd4a", "nightly-1991-0e5fdd4a", "v4.3.0 (source 1a2b3c4d)"])
      assert.ok(longshotLacks(name) !== null, `${name} is too old`);
    assert.equal(longshotLacks("v4.3.0"), "4.3.0", "named without the v");
    assert.equal(longshotLacks("nightly-1855-19d54058"), "nightly-1855");
    for (const name of ["4.4.0", "v4.4.0", "4.10.0", "5.0.0", "v12.0.1", "nightly-1992-d7684033", "nightly-1992-d7684033-dirty", "nightly-1993-0e5fdd4a",
      "nightly-2400-0e5fdd4a", "v4.3.0-2-g7ca4de6bd", "v4.2.0-110-gd355801ca", "v4.4.0-rc.1", "unknown", "", "0.0.0", "1.0.0", "nightly-x-1", "nightly-1855"])
      assert.equal(longshotLacks(name), null, `${name} is let through`);
  },

  "on Longshot 4.3.0 and on nightly-1859 the player is told and play is held; on nightly-1992 nothing is said": {
    fake: true, run: async (game: FakeGame, assert) => {
      setUp(game, 5);
      game.setVersion({ longshot: "v4.3.0" });
      game.setSetting("saveFolderTest", "none");
      await game.start();
      await game.frames(3);
      // (on the title: the card says it)
      const card = game.ui.tree().filter((t) => t.surface === "hud" && !t.closed).map((t) => game.ui.text(t.node)).join(" ");
      assert.match(card, /This Longshot \(4\.3\.0\) is too old for this mod/);
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, TOLD).length > 0, 600);
      await game.waitFor(() => game.paused, 600);
      assert.match(texts(game, TOLD)[0]!, /4\.3\.0/);
      // (what to do is a notice of its own, whole within what Longshot shows, test/noticefit.ts: its reason is the one above)
      const how = texts(game, "told the player: This mod changes some of the game's files");
      assert.equal(how.length, 1);
      assert.match(how[0]!, /play is held: update Longshot in the launcher, or turn the mod off\.$/);
      assert.equal(newlyLost(how[0]!.slice("told the player: ".length)), "", how[0]);
      assert.equal(newlyLost(texts(game, TOLD)[0]!.slice("told the player: ".length)), "", texts(game, TOLD)[0]);
      game.fresh();
      setUp(game, 5);
      game.setVersion({ longshot: "nightly-1859-38a2af96" });
      game.setSetting("saveFolderTest", "none");
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, TOLD).length > 0, 600);
      await game.waitFor(() => game.paused, 600);
      const words = "This Longshot (nightly-1859) is too old for this mod: it needs Longshot nightly-1992 or newer, or release 4.4.0 or newer.";
      assert.ok(texts(game, TOLD)[0]!.includes(words), texts(game, TOLD)[0]);
      assert.equal(newlyLost(words), "", "whole in one notice");
      game.fresh();
      setUp(game, 5);
      game.setVersion({ longshot: "nightly-1992-d7684033" });
      game.setSetting("saveFolderTest", "none");
      await game.start();
      game.enterMap(MAP_A);
      await game.frames(60);
      assert.deepEqual(texts(game, TOLD), []);
    },
  },
} satisfies Tests;
