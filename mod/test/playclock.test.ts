// Waits that protect something last as long at 240 frames a second as at 60 (src/playclock.ts): the player may set 30 to
// 240 frames a second, or none at all, and `update` runs once a frame.
import type { FakeGame, Tests } from "longshot/testing";
import { AFTER, Pedestal, type PedestalIo } from "../src/pedestal.ts";
import { TRIFORCE_ITEM } from "../src/triforce.ts";
import { SAID, identityOf, keepSeed } from "./seedinforce.ts";

const SEED = 77, MAP = "InsideTheDekuTree_Boss", FOLDER = "InsideTheDekuTree", BOSS = "00000000000000b1", CHEST = "00000000000000a1";

async function begin(game: FakeGame): Promise<void> {
  game.seedStorage("save", { seedOf: { seed: identityOf(SEED) } } as never, { slot: 0 });
  await game.start(); await game.frames(SAID);
  game.loadSlot(0);
  game.setState({ mode: "loading" }); await game.frames(20);
  game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
  game.enterMap(MAP).setState({ mode: "play" });
}
/** The win asked for (the fake game has no flag of the content's, so it stops there). */
const WIN = /^triforce: (:TriforceWon: |the flag :TriforceWon|1 pieces found)/;
const said = (game: FakeGame, re: RegExp): boolean => game.logs.some((l) => re.test(l.text));
/** The seconds until the log says `re`, at the frames' own `dt`. */
async function secondsTo(game: FakeGame, re: RegExp, dt: number, most: number): Promise<number> {
  for (let s = 0; s < most; s += dt) { if (said(game, re)) return s; await game.frames(1, { dt }); }
  return most;
}

const both = (name: string, run: (game: FakeGame, assert: Parameters<NonNullable<Exclude<Tests[string], (...a: never[]) => unknown>["run"]>>[1], dt: number) => Promise<void>): Tests =>
  Object.fromEntries([60, 240].map((fps) => [`play clock: ${name}, at ${fps} frames a second`, { fake: true, timeout: 20000, run: (game: FakeGame, assert: never) => run(game, assert, 1 / fps) }])) as Tests;

export default {
  ...both("a boss's heart that came in three seconds before its check was told is still the game's extra one", async (game, assert, dt) => {
    keepSeed(game, SEED, (b) => { b.dp = { s: [], k: [], l: [], c: [], w: [[BOSS, 1, b.item("Item_GlassTruth"), FOLDER, [0, 0, 0]]] } as never; });
    await begin(game);
    await game.frames(Math.round(8 / dt), { dt });
    game.setPlayer({ life: 16, maxLife: 16 });
    await game.frames(Math.round(3 / dt), { dt });
    game.checkPlace(BOSS, { map: MAP });
    const at = await secondsTo(game, /^swaps: Item_GlassTruth for /, dt, 5);
    assert.ok(at >= 0.7 && at < 1.5, `put right ${at.toFixed(2)} s after the take`);
    assert.equal((game.storedData("save")?.heartDebt as { v?: unknown } | undefined)?.v, 4);
  }),
  ...both("the hunt's win leaves the last chest's autosave its time in play, the get scene not counted", async (game, assert, dt) => {
    // (the kept page's one row, a gift's, made a chest's that holds a piece)
    const page = (data: unknown): never => JSON.parse(JSON.stringify(data).replace("|A gift|", "|Chest 1|").replace("Item_Bottle", TRIFORCE_ITEM)) as never;
    keepSeed({ setSetting: (id: string, v: never) => game.setSetting(id, v),
      seedStorage: (scope: "profile", data: unknown) => game.seedStorage(scope, page(data)) } as unknown as FakeGame, SEED, (b) => { b.tf = [1, 1]; });
    await begin(game);
    await game.frames(Math.round(2 / dt), { dt });
    game.checkPlace(CHEST, { map: MAP }); game.setFlag(`IsTreasureBoxOpen.${BigInt("0x" + CHEST)}`, 1, { kind: "bool" });
    await game.frames(Math.round(0.6 / dt), { dt });
    game.setState({ mode: "movie" }); await game.frames(Math.round(2 / dt), { dt });
    assert.equal(said(game, WIN), false, "not in the scene");
    game.setState({ mode: "play" });
    const at = await secondsTo(game, WIN, dt, 5);
    assert.ok(at >= 0.9 && at < 2, `the win ${at.toFixed(2)} s after the scene`);
  }),
  "play clock: the pedestal's item waits three quarters of a second in play, whatever the frames": (_game, assert) => {
    for (const [t, frames] of [[1, AFTER], [0.25, AFTER * 4]] as const) {
      let st = { mode: "play", loading: false, map: "Market_Child", age: "child" };
      const gives: string[] = [];
      const io: PedestalIo = { state: () => st, load: () => false, keep: () => {}, give: (i) => { gives.push(i); return Promise.resolve("given"); } };
      const p = new Pedestal("7", "Item_Bottle", io);
      p.step(t);
      p.load(); p.step(t);
      st = { ...st, map: "Market_Adult", age: "adult", mode: "movie" }; p.step(t); st = { ...st, mode: "play" };
      for (let i = 1; i < frames; i++) p.step(t);
      assert.equal(gives.length, 0, `${frames} frames`);
      p.step(t);
      assert.equal(gives.length, 1, `${frames} frames`);
    }
  },
} satisfies Tests;
