// Link crawls faster (rando_fast_crawl, src/crawl.ts): ported from Way 1's game-fixes mod (
// willow-woods-fixes/src/crawl.ts, crawl-run.ts), with Longshot's player.setSpeedRate (state.write, which
// this mod holds already) in place of Way 1's rules.toml at player.speedMove (hooks.change, a permission more to ask for).
// Its own file, so branches that change test/main.test.ts merge with it.
import type { FakeGame, Tests } from "longshot/testing";
import { cutSettings, OWNER } from "../src/fixed.ts";
import { ANCHOR, FASTER, PLAYER_RATE, between, crawlWanted, holdNext, isCrawl, startCrawl } from "../src/crawl.ts";
import { clearSpeedRate, setSpeedRate } from "longshot/player";

// (Kokiri Forest's crawlspace, as Way 1's test has it: its two CrawlAnchors, 8 m apart, and a place half way through)
const ENDS = [{ x: -68.7, y: 118.6, z: 8.2 }, { x: -75.3, y: 118.6, z: 13.9 }];
const HALF_WAY = { x: -72.15, y: 118.56, z: 11.16 };
const ELSEWHERE = { x: -60, y: 118.6, z: 8 };
/** 2 m out of the crawlspace past its far end (along its line) */
const PAST_END = { x: -75.3 - 2 * 0.75, y: 118.6, z: 13.9 + 2 * 0.66 };

/** Link (the Player actor) at `at`, his body (slot 0) playing `body`. */
function link(game: FakeGame, at: { x: number; y: number; z: number }, body: string): void {
  game.setPlayer({ position: at });
  game.setActor("link", { type: "Player", file: "GameROMPlayer", position: at });
  game.setFaces("link", ["CrouchLockOnMove", "CrouchLockOnMoveEnd", "CrouchWait"]);
  game.playAnimation("link", 0, body);
}

export default {
  "crawl: pure: a crawl is the crouched walk between a crawlspace's two anchors; the owner's setting turns it on": (_game, assert) => {
    assert.ok(isCrawl("CrouchLockOnMove") && isCrawl("CrouchLockOnMoveEnd"), "the game's names, seen in Kokiri Forest's crawlspace");
    assert.ok(!isCrawl("Move") && !isCrawl("Wait") && !isCrawl("CrouchWait") && !isCrawl(null) && !isCrawl(undefined));
    assert.ok(between(HALF_WAY, ENDS), "half way through");
    assert.ok(between({ x: -68.77, y: 118.56, z: 8.2 }, ENDS), "at an end");
    assert.ok(!between(ELSEWHERE, ENDS), "a crouched walk elsewhere in the forest");
    assert.ok(!between(HALF_WAY, [ENDS[0]]), "one anchor is no crawlspace");
    assert.ok(!between({ x: 0, y: 0, z: 50 }, [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 100 }]), "two anchors too far apart are two crawlspaces'");
    assert.equal(FASTER, 2, "Willow Woods's OOT_CRAWL_FASTER");
    assert.equal(OWNER.rando_fast_crawl, 1, "the owner has it on");
    assert.ok(crawlWanted(cutSettings()), "the cut keeps it on (it needs no file the mod cannot make)");
    assert.ok(!crawlWanted({ ...cutSettings(), rando_fast_crawl: 0 }), "off: not started");
    // (held, crawling, in the span, the map changed)
    assert.deepEqual([holdNext(false, true, true, false), holdNext(true, false, true, false), holdNext(false, false, true, false),
      holdNext(true, true, false, false), holdNext(true, true, true, true)], [true, true, false, false, false],
      "taken crawling in the span, kept there stopped, never standing, let go out of it or at a map change");
    assert.ok(PLAYER_RATE.set === setSpeedRate && PLAYER_RATE.clear === clearSpeedRate, "the game's own speed rate by default (state.write)");
  },

  "crawl: in play, Link's speed rate is 2 from his first crawl in a crawlspace until he leaves the anchors' span or the map, and his own at any other time": {
    fake: true, run: async (game, assert) => {
      // (the fake game's play is held by the entry without a seed in force: the rate is the test's, as the game keeps it)
      let rate = 1, sets = 0;
      const holder = { set: (r: number) => { rate = r; sets++; return true; }, clear: () => { rate = 1; return true; } };
      game.enterMap("KokiriForest_Child");
      ENDS.forEach((p, i) => game.setActor(`anchor${i}`, { file: ANCHOR, position: p }));
      link(game, ELSEWHERE, "Wait");
      await game.frames(2);
      startCrawl(() => true, holder);
      await game.frames(3);
      assert.equal(rate, 1, "standing: his own speed");

      link(game, ELSEWHERE, "CrouchLockOnMove");
      await game.frames(3);
      assert.equal(rate, 1, "a crouched walk outside a crawlspace: his own speed");

      link(game, HALF_WAY, "CrouchLockOnMove");
      await game.frames(3);
      assert.equal(rate, FASTER, "in the crawlspace: twice as fast");

      // (a stop and a start inside the crawlspace: held all along, not let go and taken again: w2crawl1c's crawl, steered
      //  in chunks, held and let go 57 times, a line of Longshot's log each)
      for (const body of ["CrouchWait", "Wait", "CrouchLockOnMove", "CrouchWait", "CrouchLockOnMove"]) {
        link(game, HALF_WAY, body);
        await game.frames(3);
        assert.equal(rate, FASTER, `stopped and started in the crawlspace (${body}): still twice as fast`);
      }

      link(game, ENDS[1], "CrouchLockOnMoveEnd");
      await game.frames(3);
      assert.equal(rate, FASTER, "coming out at its end: still the crawl's");

      link(game, PAST_END, "Wait");
      await game.frames(3);
      assert.equal(rate, 1, "out of the anchors' span: his own speed again, at once");
      assert.equal(sets, 1, "held once for the whole crawl");

      link(game, HALF_WAY, "Wait");
      await game.frames(3);
      assert.equal(rate, 1, "back between the anchors standing (not crawling): his own speed");

      link(game, HALF_WAY, "CrouchLockOnMove");
      await game.frames(3);
      assert.equal(rate, FASTER, "a second crawl");
      game.enterMap("LostWood_Child");
      link(game, HALF_WAY, "Wait");   // (another map, Link standing at the same place: in the anchors' span, not crawling)
      await game.frames(3);
      assert.equal(rate, 1, "a map change mid-crawl: let go, though he stands between the anchors");
      link(game, HALF_WAY, "CrouchLockOnMove");
      await game.frames(3);
      assert.equal(rate, FASTER, "crawling again between the anchors");
      game.removeActor("anchor0"); game.removeActor("anchor1");
      link(game, HALF_WAY, "Move");
      await game.frames(3);
      assert.equal(rate, 1, "no anchors (another map): his own speed");
      assert.equal(sets, 3, "held once a crawl, not every frame");
    },
  },

  "crawl: turned on and off during a game: at once, and let go in the middle of a crawl": {
    fake: true, run: async (game, assert) => {
      let rate = 1, on = false;
      const holder = { set: (r: number) => { rate = r; return true; }, clear: () => { rate = 1; return true; } };
      game.enterMap("KokiriForest_Child");
      ENDS.forEach((p, i) => game.setActor(`anchor${i}`, { file: ANCHOR, position: p }));
      link(game, HALF_WAY, "CrouchLockOnMove");
      await game.frames(2);
      startCrawl(() => on, holder);
      await game.frames(3);
      assert.equal(rate, 1, "off: his own speed");
      on = true; await game.frames(3);
      assert.equal(rate, FASTER, "on, in the middle of a crawl");
      on = false; await game.frames(3);
      assert.equal(rate, 1, "off again: let go");
      assert.deepEqual(game.faults, []);
    },
  },
} satisfies Tests;
