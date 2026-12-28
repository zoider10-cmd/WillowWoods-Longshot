// Bug 635 (seen in play): with the forest closed, a child who met Zelda (out by the Lost Woods) before the Deku Tree was
// done is stopped at the forest's exit for good: the Kokiri there opens it only in his talk after the Tree, and once
// Zelda is met another talk takes its place. src/forestexit.ts clears his wall's flag then. Fake tests: no game data.

import type { FakeGame, Tests } from "longshot/testing";
import { cutSettings } from "../src/fixed.ts";
import { startBools } from "../src/flags.ts";
import { flags } from "longshot/game";
import * as F from "../src/forestexit.ts";
import { EXIT_WALL, ForestExit, exitOpens, exitWanted, type ExitIo, type ExitSeen } from "../src/forestexit.ts";
import { CASTLE_QUEST, MIDO_WALL, STONE_QUEST } from "../src/midoway.ts";

/** The save of the report (slot_54): the Emerald given, Zelda met, the wall still there. */
const STUCK: ExitSeen = { wall: 1, stone: "Complete", castle: "Complete" };
const STONE_STEPS = ["NotReady", "Ready", "GoInside", "MeetBoss", "GoToBossRoom", "DefeatBoss", "GoToWarpPoint", "Complete"];
const CASTLE_STEPS = ["NotReady", "Ready", "Step01", "Step02", "Step02_01", "Step03", "Step03_01", "Step03_02", "Step04", "Complete"];
/** Saria's scene on the bridge: her gift, and the goodbye before it, by which alone the game plays it or not. */
const BRIDGE = ["HavePlayedEvent.Dm_Kokiri_0150", "HavePlayedEvent.Dm_Kokiri_0155"];

function game(seen: ExitSeen, st = { mode: "play", loading: false }) {
  const g = { seen: { ...seen }, st: { ...st }, opened: 0, said: [] as string[], warned: [] as string[], takes: true, looks: 0 };
  const io: ExitIo = {
    state: () => g.st,
    seen: () => { g.looks++; return g.seen; },
    open: () => { if (!g.takes) return false; g.opened++; g.seen = { ...g.seen, wall: 0 }; return true; },
    say: (text: string) => { g.said.push(text); },
    warn: (text: string) => { g.warned.push(text); },
  };
  const way = new ForestExit(io);
  const frames = (n: number): void => { for (let i = 0; i < n; i++) way.step(); };
  return { g, frames };
}

export default {
  "Bug 635: the Deku Tree done and Zelda met: the forest's exit opens": (_game, assert) => {
    assert.equal(exitOpens(STUCK), true, "the report's save");
  },
  "Bug 635: a closed forest stays closed until the Deku Tree is done, Zelda met or not": (_game, assert) => {
    for (const stone of STONE_STEPS.slice(0, -1)) {
      for (const castle of CASTLE_STEPS)
        assert.equal(exitOpens({ ...STUCK, stone, castle }), false, `the Deku Tree's quest at ${stone}, the castle's at ${castle}`);
      const { g, frames } = game({ ...STUCK, stone });
      frames(300);
      assert.equal(g.opened, 0, `${stone}: the watch opens nothing`);
    }
  },
  "Bug 635: Zelda not met: the Kokiri still opens it himself in his talk, and nothing is done": (_game, assert) => {
    for (const castle of CASTLE_STEPS.slice(0, -1)) assert.equal(exitOpens({ ...STUCK, castle }), false, castle);
    assert.equal(exitOpens({ ...STUCK, wall: 0 }), false, "the exit already open: nothing to do");
  },
  "Bug 635: nothing known, nothing done; an unknown name is warned of once in the log": (_game, assert) => {
    for (const k of ["wall", "stone", "castle"] as const) {
      assert.equal(exitOpens({ ...STUCK, [k]: null }), false, `${k} not known`);
      const { g, frames } = game({ ...STUCK, [k]: null });
      frames(300);
      assert.equal(g.warned.length, 1, `${k}: once in ten looks`);
      const name = { wall: EXIT_WALL, stone: STONE_QUEST, castle: CASTLE_QUEST }[k];
      assert.ok(g.warned[0].startsWith("forest exit: ") && g.warned[0].includes(name), g.warned[0]);
      assert.equal(g.opened, 0);
      assert.equal(g.said.length, 0);
    }
  },
  "Bug 635: Open Forest is as it was, and never watched": (_game, assert) => {
    const S = cutSettings();
    assert.equal(exitWanted({ ...S, rando_open_forest: 1 }), false);
    assert.equal(exitWanted({ ...S, rando_open_forest: 0 }), true);
    assert.equal(exitWanted({}), true, "a seed with no word of it keeps the game's Kokiri");
    assert.equal(startBools({ ...S, rando_open_forest: 1 })[EXIT_WALL], false, "a new game without the wall");
    assert.ok(!(EXIT_WALL in startBools({ ...S, rando_open_forest: 0 })), "a new game with the game's own wall");
  },
  "Bug 635: a save already in that state is opened within a second of play, once": (_game, assert) => {
    const { g, frames } = game(STUCK);
    frames(29);
    assert.equal(g.opened, 0, "not every frame");
    frames(1);
    assert.equal(g.opened, 1, "the first look opens it");
    assert.equal(g.said.length, 1);
    assert.ok(g.said[0].startsWith("forest exit: ") && g.said[0].includes(EXIT_WALL), g.said[0]);
    frames(300);
    assert.equal(g.opened, 1, "once: the flag reads cleared after");
    assert.equal(g.warned.length, 0);
  },
  "Bug 635: the Tree done while playing opens it then; a refused write is warned of once and asked again": (_game, assert) => {
    const { g, frames } = game({ ...STUCK, stone: "GoToWarpPoint" });
    frames(90);
    assert.equal(g.opened, 0, "the boss beaten, her blue warp not ridden");
    g.seen = { ...g.seen, stone: "Complete" };
    g.takes = false;
    frames(300);
    assert.equal(g.opened, 0);
    assert.equal(g.warned.length, 1, "once in ten looks");
    assert.equal(g.said.length, 0, "nothing said of a write that was not taken");
    g.takes = true;
    frames(30);
    assert.equal(g.opened, 1);
  },
  "Bug 635: nothing is read or written out of play or while a map loads": (_game, assert) => {
    for (const st of [{ mode: "title", loading: false }, { mode: "play", loading: true }, { mode: "movie", loading: false }]) {
      const { g, frames } = game(STUCK, st);
      frames(120);
      assert.equal(g.opened, 0, JSON.stringify(st));
      assert.equal(g.looks, 0, JSON.stringify(st));
    }
    const { g, frames } = game(STUCK);
    frames(30);
    assert.equal(g.opened, 1, "and in play it is");
  },
  "Bug 635: the real reads and the write, in the fake game; Saria's scene on the bridge is left as it was": {
    fake: true, run: async (game: FakeGame, assert) => {
      const gameIo = (F as unknown as { gameIo?: () => ExitIo }).gameIo;
      assert.ok(gameIo, "the watch's reads and write are the game's own (gameIo)");
      const set = (castle: string, stone: string): void => {
        game.setGameDataList({ enums: { [CASTLE_QUEST]: CASTLE_STEPS, [STONE_QUEST]: STONE_STEPS } });
        game.setFlag(CASTLE_QUEST, castle as unknown as number, { kind: "enum" });
        game.setFlag(STONE_QUEST, stone as unknown as number, { kind: "enum" });
      };
      for (const had of [0, 1]) {   // (her gift not had yet; had already)
        game.enterMap("KokiriForest_Child", { age: "child" });
        game.setFlag(EXIT_WALL, 1, { kind: "bool" });
        game.setFlag(MIDO_WALL, 1, { kind: "bool" });
        for (const name of BRIDGE) game.setFlag(name, had, { kind: "bool" });
        set("Complete", "GoToWarpPoint");
        await game.frames(2);
        const io = gameIo!();
        assert.deepEqual({ ...io.seen() }, { wall: 1, stone: "GoToWarpPoint", castle: "Complete" });
        assert.equal(exitOpens(io.seen()), false, "the Tree not done");
        set("Complete", "Complete");
        await game.frames(2);
        assert.equal(exitOpens(io.seen()), true, "the report's save, read from the game");
        // (out of play the game takes no write, as test/midoway.test.ts says: that it takes it in play is the game's to show)
        if (io.state().mode === "play") {
          assert.equal(io.open(), true, "in play: taken");
          await game.frames(1);
          assert.equal(game.flag(EXIT_WALL), 0);
          assert.equal(io.seen().wall, 0);
        } else {
          assert.equal(io.open(), false, "out of play: not taken, asked again at the next look");
          assert.equal(game.flag(EXIT_WALL), 1);
        }
        assert.equal(flags.get(EXIT_WALL), game.flag(EXIT_WALL), "the wall's flag reads as a switch");
        for (const name of BRIDGE) assert.equal(game.flag(name), had, `${name} is not touched`);
        assert.equal(game.flag(MIDO_WALL), 1, "nor is Mido's wall");
      }
    },
  },
} satisfies Tests;
