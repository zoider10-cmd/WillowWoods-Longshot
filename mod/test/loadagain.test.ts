// A save is read, and Longshot says title once more before Link moves (bug 921, seen in the game 2026-12-25: test YD73, the
// pause menu open 106 s, then Load, 3 of 3; bug 927, a load in which the game stands still). It empties the mods' save data
// and forgets the slot. The fake game has Longshot's own reading of the moment (game-core state.rs) and its own storage:
// where a check says so, the frames are the game's as logged and Longshot itself says what they are.
// Play is never held for it (bug 984, seen in the game 2026-12-25: 78 s at the real title, Continue, then a hold that
// one press of Start did not open the menu under): the records go back and play goes on.
import type { FakeGame, Tests } from "longshot/testing";
import { HELD_BY, SAID, identityOf, keepSeed } from "./seedinforce.ts";
import { state } from "longshot/game";
import { granted, held } from "longshot/items";
import { save } from "longshot/storage";
import { PIECE } from "../src/maxlife.ts";
import { putSave } from "../src/saveseed.ts";
import { mayWrite } from "../src/seedplay.ts";
import * as standstill from "../src/standstill.ts";
import { SAVE_SEED_LEAVE } from "../src/saveguard.ts";
import { texts } from "./main.test.ts";
import { LIGHT, SWORD, begin, given, go } from "./rauru.test.ts";

const SEED = 77, MAP = "DeathMountainTrail_Child", OTHER = "KokiriForest_Child", ID = identityOf(SEED);
const OPENED = "UI_Debug_IsOpenedTitle", COUNT = "PlayReport_PlaySecond";
const CHEST = "00000000000000a1", CHEST_FLAG = `IsTreasureBoxOpen.${BigInt("0x" + CHEST)}`;
const PLAYED = 5000;
/** What a save has: what YD73 saw go (the time played, paid and sold shelves, the other age's gear), and more. */
const RECORDS = {
  seedOf: { seed: ID, id: "X" }, playSecond: PLAYED,
  shelfPaid: { seed: ID, v: ["KakarikoShop_1"] }, shelvesSold: { seed: ID, v: ["KakarikoShop_1", "KakarikoShop_2"] },
  wornGear: { seed: ID, v: { age: "child", child: { weapon: "Weapon_Sword_Kokiri" }, adult: { shield: "Weapon_Shield_Hylian" } } },
  gifts: { seed: ID, v: [CHEST] }, keyChests: { seed: SEED, ids: ["00000000000000a2"] },
  pedestal: { seed: ID, v: true }, rauruTrip: { seed: ID, v: true }, potsDone: JSON.stringify({ seed: String(SEED), ids: ["1", "2", "3"] }), heartDebt: { seed: ID, v: 3 },
};
type Kept = Record<string, unknown> | null;
type Assert = Parameters<Extract<Tests[string], { run: unknown }>["run"]>[1];
const KEYS = Object.keys(RECORDS).filter((k) => k !== "playSecond");
const lost = (kept: Kept): string[] => KEYS.filter((k) => JSON.stringify(kept?.[k]) !== JSON.stringify(RECORDS[k as keyof typeof RECORDS]));
const now = (game: FakeGame): Kept => game.storedData("save") as Kept;
const lines = (game: FakeGame): string => game.logs.map((l) => l.text).filter((t) => /^(standstill|load):/.test(t)).join(" | ");
const card = (game: FakeGame): boolean => game.ui.text().includes(SAVE_SEED_LEAVE);
/** How often the mod itself (its own log: this file's start of standstill.ts tells no log) put a save's records back. */
const putBack = (game: FakeGame): number => texts(game, "load: ").filter((t) => /\d+ records of the save put back/.test(t)).length;
let backs = 0;
/** `frames` frames, each asked: play is not held, and no words ask anything of the player. */
async function free(game: FakeGame, assert: Assert, what: string, frames: number): Promise<void> {
  for (let k = 0; k < frames; k++) {
    await game.frames(1);
    if (game.paused || card(game)) assert.fail(`${what}: play is held${card(game) ? ", with words" : ""}, frame ${k}: ${lines(game)}`);
  }
}

/** `own`: standstill.ts started by this file too (below). */
async function start(game: FakeGame, own = false): Promise<void> {
  game.contentData({
    placements: { TestMapA_Child: [{ id: CHEST, actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" }, layer: "dynamic" }] },
    maps: { TestMapA_Child: "TestMapA" },
  });
  keepSeed(game, SEED, (plan) => plan.chest("Banc/TestMapA/TestMapA_Child_Dynamic.bcett.byml.zs", CHEST, "Item_TestOne", "Item_TestOne"));
  game.setFlag(CHEST_FLAG, 1, { kind: "bool" });
  game.setFlag(COUNT, PLAYED);
  // (up in play and in a false title alike, seen on another PC 2026-12-25: "title flag ? before, 1 in it, 1 now")
  game.setFlag(OPENED, 1, { kind: "bool" });
  game.seedStorage("save", RECORDS as never, { slot: 0 });
  await game.start(); await game.frames(SAID);
  game.loadSlot(0);
  game.setState({ mode: "loading" }); await game.frames(20);
  game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
  await play(game, 600);
  backs = 0;
  if (!own) return;
  // (a check has modules and a store of its own, apart from the mod's: standstill.ts runs here too, for what `mayWrite`
  //  says. Only for that: the two hold the game's pause apart, and the first to do so keeps the other waiting for play)
  standstill.startStandstill([CHEST_FLAG], undefined, () => {});
  for (const [key, v] of Object.entries(RECORDS)) putSave(key, v);
  game.saveGame(0); await play(game, 30);
}
async function play(game: FakeGame, frames = 300, map = MAP): Promise<void> {
  game.setState({ mode: "play", map });
  await game.frames(frames);
}
/** YD73's load from the pause menu, Longshot saying itself what each frame is: the menu up, the map's load begins, no map,
 *  and the save is read there; the map is back, the pause ends, and Link is not there yet for `wait` seconds (in the game he
 *  was after some 2.2). The fake game's own load moves Link at once, so the `menu` seconds in which he does not move pass
 *  after it, with no map, where Longshot says title in any case. `at`: just after the pause ended; `stand`: seconds with no
 *  frame after it. The modes Longshot said come back, each once. */
async function menuLoad(game: FakeGame, menu: number, { slot = 0, wait = 2.4, stand = 0, at = () => {} } = {}): Promise<string[]> {
  const said: string[] = [];
  const run = async (n: number, dt = 1 / 60): Promise<void> => { for (let k = 0; k < n; k++) { await game.frames(1, { dt }); if (said.at(-1) !== state().mode) said.push(state().mode); } };
  game.setGamePaused(true).setState({ mode: "paused" }); await run(10);
  game.setState({ loading: true }); await run(2);
  game.setState({ map: null }); await run(2);
  game.loadSlot(slot); game.setState({ mode: "paused", map: null, loading: true }); await run(1);
  await run(menu, 1);
  game.setState({ map: MAP, loading: false }); await run(2);
  game.setGamePaused(false); await run(3);
  at();
  if (stand) await run(1, stand);
  await run(Math.round(wait * 60));
  return said;
}
/** A title that is none, in the middle of a load, said by the test: `gap` seconds with no frame before it. */
async function falseTitle(game: FakeGame, gap = 1 / 60, frames = 8): Promise<void> {
  game.setState({ mode: "title", map: null }); await game.frames(1, { dt: gap }); await game.frames(frames);
}
/** A load, up to the map standing there and Link not yet; the save is read in the load (menuLoad has the title there). */
async function loadTo(game: FakeGame, slot = 0): Promise<void> {
  game.setState({ mode: "paused" }); await game.frames(10);
  game.setState({ mode: "loading" }); await game.frames(5);
  game.loadSlot(slot); game.setState({ mode: "loading" }); await game.frames(5);
  game.setState({ mode: "paused", map: MAP }); await game.frames(30);
}
/** The save's records are whole again and play goes on, no player asked for anything; and whole after the next load. */
async function playsOn(game: FakeGame, assert: Assert, what: string): Promise<void> {
  await free(game, assert, what, 300);
  assert.deepEqual(lost(now(game)), [], `${what}: every record is there: ${lines(game)}`);
  assert.equal(putBack(game), ++backs, `${what}: ${lines(game)}`);
  assert.equal(texts(game, "play hold: ").length, 0, `${what}: no hold was ever taken`);
  game.loadSlot(0); await play(game);
  assert.equal(save.slot(), 0);
  assert.deepEqual(lost(now(game)), [], `${what}: whole after the load`);
}
/** The real title for `seconds` since Link last moved, then Continue, as KP23 logged it (2026-12-25: movie 78 s, loading,
 *  title, paused, title 90 s after he last moved, play): Longshot says itself what each frame is. Link is away meanwhile. The
 *  fake game's own load moves him at once, so the seconds pass once more after it, in one frame with no map, a title in any
 *  case. Its title has no screen of the game's: in the real one that screen, seen since Link moved, makes Longshot's reading
 *  deaf to every pause (state.rs held_by), so here no pause is to be had, from then on for good (the fake
 *  game does not give it back). `slot`: one the fake game has
 *  not saved to itself (it would put Link in that save's map at once, and Longshot would say play in the middle). `up`: how
 *  many of the seconds the pause menu or the Game Over screen was up before the title (the fake game has one pause for both).
 *  `read`: as the save is read (its count of seconds played, which the fake game's load leaves). */
async function titleLoad(game: FakeGame, seconds: number, { slot = 0, load = 3.4, up = 0, read = () => {} } = {}): Promise<string[]> {
  const said: string[] = [];
  const run = async (n: number, dt = 1 / 60): Promise<void> => { for (let k = 0; k < n; k++) { await game.frames(1, { dt }); if (said.at(-1) !== state().mode) said.push(state().mode); } };
  game.setPlayer(null);
  if (up) { game.setGamePaused(true).setState({ mode: "paused" }); await run(up, 1); game.setGamePaused(false); }
  game.setState({ mode: "movie" }); await run(seconds - up, 1);
  game.setState({ mode: "loading" }); await run(5);
  game.setState({ map: null }); await run(5);
  game.allowPause(false);
  game.loadSlot(slot); read(); game.setPlayer(null).setState({ mode: "paused", map: null, loading: true }); await run(1);
  await run(1, seconds);
  game.setState({ map: MAP, loading: false }); await run(Math.round(load * 60));
  game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } }).setState({ mode: "play", map: MAP }); await run(1);
  return said;
}
/** The same title, then New Game: the count and the chests are a new game's before Link is there, or (`late`) a second after.
 *  `stand`: seconds the map stands there before he is, for the 90 s to run out in. */
async function titleNew(game: FakeGame, seconds: number, late = false, stand = 0): Promise<void> {
  const fresh = (): void => { game.setFlag(COUNT, 0); game.setFlag(CHEST_FLAG, 0, { kind: "bool" }); };
  game.setPlayer(null).setState({ mode: "movie" }); await game.frames(seconds, { dt: 1 });
  game.setState({ mode: "loading", map: null }); await game.frames(30);
  if (!late) fresh();
  await game.frames(30);
  if (stand) { game.setState({ mode: "paused", map: OTHER, loading: false }); await game.frames(stand * 60); }
  game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } }).setState({ mode: "play", map: OTHER }); await game.frames(1);
  if (late) { await game.frames(60); fresh(); }
}

const PLACE = "00000000000000b2", ITEM = "Item_GlassTruth", KEY = `swap:${SEED}:${PLACE}`;
/** A seed with one Piece of Heart that gives ITEM, in play in slot 0, saved there by the game. */
async function startSwap(game: FakeGame): Promise<void> {
  keepSeed(game, SEED, (b) => { b.dp = { s: [], k: [], l: [], c: [], w: [[PLACE, 0, b.item(ITEM), "KokiriForest", [0, 0, 0]]] } as never; });
  game.setFlag(COUNT, PLAYED);
  game.setFlag(OPENED, 1, { kind: "bool" });
  game.seedStorage("save", { seedOf: { seed: ID, id: "X" }, playSecond: PLAYED, swapsPaid: { seed: ID, v: [] } } as never, { slot: 0 });
  await game.start(); await game.frames(SAID);
  game.loadSlot(0);
  game.setState({ mode: "loading" }); await game.frames(20);
  game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
  game.setHeld(PIECE, 0);
  await play(game, 600, OTHER);
  game.saveGame(0); await play(game, 60, OTHER);
}

export default {
  // (loadagain.ts tells the load with its slot, holders.ts hands that on, leftgifts.ts gives nothing up for it. The bag has no
  //  room meanwhile, as Longshot gives nothing for some seconds after a load)
  ...Object.fromEntries([1, 0].map((to) => [`notes after a load, a second title, a gift on its way in slot 0: it comes once after the next save, into slot ${to} (1002)`, {
    fake: true, timeout: 20000, run: async (game: FakeGame, assert: Assert) => {
      await startSwap(game);
      const rows = (): string[] => game.grants.filter((g) => g.key === KEY).map((g) => `${g.state} in ${g.slot}`).sort();
      const all = (): string => `${rows().join(", ")} / ${lines(game)} / ${texts(game, "gifts: ").join(" | ")}`;
      let came = 0;
      granted.on((e) => { if (e.item === ITEM && e.mod) came += e.count; });
      game.setNoRoom(ITEM);
      game.checkPlace(PLACE, { map: OTHER }); game.setHeld(PIECE, 1);
      await game.waitFor(() => rows().length > 0, 1200);
      game.saveGame(0); await play(game, 5, OTHER);
      assert.deepEqual([rows(), came], [["queued in 0"], 0], all());
      await loadTo(game); await falseTitle(game); await play(game, 200, OTHER);
      assert.equal(putBack(game), 1, all());
      assert.equal(save.slot(), null, "Longshot knows no slot");
      game.saveGame(to); await play(game, 30, OTHER);
      assert.equal(save.slot(), to);
      game.setNoRoom(ITEM, false); await play(game, 600, OTHER);
      assert.equal(came, 1, all());
      game.saveGame(to); await play(game, 200, OTHER);
      game.loadSlot(to); await play(game, 600, OTHER);
      assert.equal(came, 1, `saved and loaded: ${all()}`);
      assert.deepEqual(game.faults, []);
    },
  }])) as Tests,
  "notes after a load from a long menu: Longshot's own reading of YD73's frames, 10 to 1000 s in the menu: the slot and every record stay": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await start(game);
      assert.deepEqual(lost(now(game)), [], "before");
      for (const [menu, wait] of [[10, 2.4], [87, 2.4], [106, 2.4], [106, 6], [1000, 20]] as const) {
        const modes = await menuLoad(game, menu, { wait });
        assert.deepEqual(modes, ["paused", "loading", "title", "paused"], `${menu} s: no second title: ${modes.join(" ")}: ${lines(game)}`);
        assert.equal(save.slot(), 0, `${menu} s: the slot is known, so what Longshot owes it comes`);
        await play(game);
        assert.equal(save.slot(), 0);
        assert.deepEqual(lost(now(game)), [], `${menu} s in the menu, Link there after ${wait} s`);
        assert.equal(game.paused, false);
        assert.equal(putBack(game), 0);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load: one after a short one is left alone": {
    fake: true, run: async (game, assert) => {
      await start(game);
      await menuLoad(game, 10); await play(game);
      assert.equal(lines(game).split(" | ").filter((t) => t.startsWith("load:")).length, 0, lines(game));
    },
  },
  "notes after a load, a second title before Link moves: the records are put back and play goes on": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await start(game);
      for (const out of ["paused", "movie"] as const) for (const into of ["play", "movie"] as const) {
        const what = `out of ${out} into ${into}`;
        await loadTo(game);
        if (out === "movie") { game.setState({ mode: "movie", map: MAP }); await game.frames(5); }
        await falseTitle(game);
        assert.equal(save.slot(), null, `${what}: Longshot forgot it`);
        game.setState({ mode: into, map: MAP }); await game.frames(200);
        if (into === "movie") await play(game, HELD_BY);   // (the hold waits for the picture, in play: playhold.ts)
        await playsOn(game, assert, what);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load, a second title: nothing may be given, taken or marked from its first frame until the records are surely the save's": {
    fake: true, run: async (game, assert) => {
      await start(game, true);
      assert.equal(mayWrite(), true);
      await loadTo(game);
      assert.equal(mayWrite(), true, "a load is none");
      await falseTitle(game, 1 / 60, 1);
      assert.equal(mayWrite(), false, "from the title on");
      for (const frames of [1, 30, 60]) { await play(game, frames); assert.equal(mayWrite(), false, `${frames} frames of play`); }
      await play(game, 60);
      assert.equal(mayWrite(), true, "two seconds of play: they are back, and no load is waited for");
      game.loadSlot(0); await play(game, 5);
      assert.equal(mayWrite(), true);
    },
  },
  "notes after a load, a second title: the pedestal and Rauru pay no second time, and a save the game makes by itself then has the notes": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game, 1);
      await go(game, "Market_Child", "child", 200); await go(game, "Market_Adult", "adult", 300);
      await game.frames(3600);   // (a minute played)
      const paid = [given(game, SWORD).length, given(game, LIGHT).length], keys = ["seedOf", "pedestal", "rauruTrip"];
      assert.deepEqual(paid, [1, 1]);
      game.saveGame(0); await game.frames(30);
      const was = game.storedData("save", 0) as Kept, of = (kept: Kept): unknown[] => keys.map((k) => kept?.[k]);
      assert.ok(of(was).every((v) => v !== undefined && v !== null), JSON.stringify(was));
      for (const early of [1, 30, 300]) {   // (frames of play after which the game saves, into another slot)
        game.setState({ mode: "paused" }); await game.frames(10);
        game.setState({ mode: "loading" }); await game.frames(5);
        game.loadSlot(0); game.setState({ mode: "loading" }); await game.frames(5);
        game.setState({ mode: "paused", map: "Market_Adult" }); await game.frames(30);
        await falseTitle(game);
        game.setState({ mode: "play", map: "Market_Adult" }); await game.frames(early);
        game.saveGame(3); await game.frames(5);
        assert.deepEqual(of(game.storedData("save", 3) as Kept), of(was), `the file of a save after ${early} frames: ${lines(game)}`);
        await go(game, "Market_Child", "child", 40); await go(game, "Market_Adult", "adult", 400);
        assert.deepEqual([given(game, SWORD).length, given(game, LIGHT).length], paid, `${early}: another trip there pays nothing`);
        game.loadSlot(0); await play(game, 200, "Market_Adult");
        assert.deepEqual(of(now(game)), of(was), "loaded again");
        assert.deepEqual([given(game, SWORD).length, given(game, LIGHT).length], paid);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load: a menu open for 100 s and closed again, with no load: nothing is done, nothing is lost": {
    fake: true, run: async (game, assert) => {
      await start(game);
      for (const seconds of [100, 1000]) {
        game.setGamePaused(true).setState({ mode: "paused" }); await game.frames(5);
        await game.frames(seconds, { dt: 1 });
        game.setGamePaused(false); await game.frames(30); await play(game);
        assert.equal(save.slot(), 0);
        assert.deepEqual(lost(now(game)), []);
        assert.equal(game.paused, false);
      }
      assert.ok(!lines(game).includes("load:"), lines(game));
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load, a second title: with Longshot's own reading where the game's pause is not to be had": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await start(game);
      const modes = await menuLoad(game, 106, { at: () => { game.allowPause(false); } });
      assert.deepEqual(modes, ["paused", "loading", "title", "paused", "title"], `as logged in the game: ${modes.join(" ")}`);
      await play(game);
      assert.deepEqual(lost(now(game)), [], lines(game));
      assert.equal(putBack(game), 1, lines(game));
      assert.ok(!card(game), "no words");
      game.loadSlot(0); await play(game);
      assert.equal(save.slot(), 0);
      assert.deepEqual(lost(now(game)), []);
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load, a second title: the save's own count comes some seconds late, as after a load from the pause menu": {
    fake: true, run: async (game, assert) => {
      await start(game);
      await loadTo(game);
      game.setFlag(COUNT, 100);   // (the game before's)
      await falseTitle(game); await play(game, 1);
      game.saveGame(3); await game.frames(5);
      assert.deepEqual(lost(game.storedData("save", 3) as Kept), [], "a save the game makes by itself in the first frame has the notes");
      await play(game, 120);
      assert.equal(putBack(game), 0);
      game.setFlag(COUNT, PLAYED); await play(game, 200);
      await playsOn(game, assert, "a count that was late");
    },
  },
  "notes after a load that stands still for 95 s (bug 927): after the save is read, and through a map's door, the records go back": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await start(game);
      await loadTo(game);
      await falseTitle(game, 95, 1); await play(game);
      await playsOn(game, assert, "after the read");
      // (before the read: the save is read after the title, as ever)
      game.setState({ mode: "loading" }); await game.frames(5);
      await falseTitle(game, 95, 5); game.loadSlot(0); await game.frames(3); await play(game);
      assert.deepEqual(lost(now(game)), [], "before the read");
      assert.equal(save.slot(), 0);
      assert.equal(game.paused, false);
      // (a map's door)
      game.setState({ mode: "loading" }); await game.frames(5);
      await falseTitle(game, 95, 1);
      assert.equal(save.slot(), null);
      await play(game, 300, OTHER);
      assert.deepEqual(lost(now(game)), [], `a door: ${lines(game)}`);
      assert.equal(game.paused, false, "played on, as after a standstill in play");
      game.loadSlot(0); await play(game);
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load that stands still for 95 s once the save is read, the menu short: Longshot's own reading of it": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const modes = await menuLoad(game, 10, { stand: 95 });
      assert.deepEqual(modes, ["paused", "loading", "title", "paused", "title"], modes.join(" "));
      await play(game);
      await playsOn(game, assert, "a stand of 95 s");
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load that stands still: another save read in it has its own records, and a new game none": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await start(game, true);
      game.seedStorage("save", { seedOf: { seed: ID }, heartDebt: { seed: ID, v: 1 } } as never, { slot: 1 });
      game.setState({ mode: "loading" }); await game.frames(5);
      await falseTitle(game, 95, 3); game.loadSlot(1); await play(game);
      assert.deepEqual((now(game)?.heartDebt as { v: number }).v, 1);
      assert.equal(now(game)?.shelfPaid, undefined);
      for (const go of [() => { game.setFlag(COUNT, 0); }, () => { game.setFlag(CHEST_FLAG, 0, { kind: "bool" }); }]) {
        game.setFlag(COUNT, PLAYED); game.setFlag(CHEST_FLAG, 1, { kind: "bool" });
        game.loadSlot(0); await play(game);
        game.setState({ mode: "loading" }); await game.frames(5);
        await falseTitle(game, 95, 60); go(); await play(game, 400);
        assert.deepEqual(lost(now(game)).includes("shelfPaid"), true, lines(game));
        assert.equal(mayWrite(), true, "and it is played");
      }
    },
  },
  "notes after a load: a real title, a load that failed, a new game, a save with no notes of ours: never held": {
    fake: true, timeout: 30000, run: async (game, assert) => {
      await start(game, true);
      const cases: [string, () => Promise<unknown>][] = [
        ["a title of a minute", async () => { await falseTitle(game, 1 / 60, 3600); }],
        ["a new game's count", async () => { await falseTitle(game, 1 / 60, 60); game.setFlag(COUNT, 3); }],
        ["a new game whose count is the old one at first", async () => { await falseTitle(game, 1 / 60, 60); await play(game, 40); game.setFlag(COUNT, 3); }],
        ["a new game's count after its opening", async () => { await falseTitle(game, 1 / 60, 60); game.setFlag(COUNT, 157); }],
      ];
      for (const [what, go] of cases) {
        game.setFlag(COUNT, PLAYED);
        await loadTo(game); await go(); await play(game, 420);
        assert.equal(mayWrite(), true, `${what}: ${lines(game)}`);
        assert.equal(game.paused, false, what);
        assert.ok(!card(game), what);
        assert.equal(now(game)?.shelfPaid, undefined, `${what}: nothing of the save read comes along`);
        game.setFlag(COUNT, PLAYED); game.loadSlot(0); await play(game);
      }
      // (played for a moment after the load, then the title: the player's own way to it)
      await loadTo(game); await play(game, 30);
      game.setState({ mode: "paused" }); await game.frames(10);
      await falseTitle(game, 1 / 60, 60); await play(game);
      assert.equal(mayWrite(), true, "a title by the menu");
      for (const slot of [2, 3]) {
        if (slot === 3) game.seedStorage("save", { seedOf: { seed: ID }, playSecond: 12 } as never, { slot });
        await loadTo(game, slot); await falseTitle(game); await play(game, 420);
        assert.equal(mayWrite(), true, slot === 2 ? "a save with no notes" : "one of 12 s, which a new game could be");
        assert.equal(game.paused, false);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load, a second title, the records back: a real title and a new game after it have nothing of them": {
    fake: true, run: async (game, assert) => {
      await start(game, true);
      await loadTo(game); await falseTitle(game); await play(game);
      assert.equal(game.paused, false, lines(game));
      assert.deepEqual(lost(now(game)), []);
      game.toTitle(); await game.frames(30);
      game.setFlag(COUNT, 0); await play(game);
      assert.equal(mayWrite(), true);
      assert.deepEqual(lost(now(game)).includes("shelfPaid"), true);
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load from the title, Continue 30 to 300 s after Link last moved: every record, play goes on, and the next save knows its slot": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      const kept = ["movie", "loading", "title", "paused", "play"], once = [...kept.slice(0, 4), "title", "play"], long = ["movie", "title", "play"];
      // (87 is KP23's own. Only a load during which Link's 90 s run out says title twice, so the slower the load the wider
      //  the window; with 90 or more at Continue the title is said all the way to his first move, and nothing is lost)
      const waits = [30, 60, 78, 80, 82, 84, 86, 87, 88, 89, 100, 300];
      for (const [seconds, load] of [...waits.map((s) => [s, 3.4]), ...waits.map((s) => [s, 10])] as [number, number][]) {
        const what = `${seconds} s at the title, a load of ${load} s`, order = seconds >= 90 ? long : seconds + load >= 90 ? once : kept;
        assert.deepEqual(await titleLoad(game, seconds, { load }), order, `${what}: as logged: ${lines(game)}`);
        assert.equal(save.slot(), order === once ? null : 0, `${what}: Longshot's slot`);
        await free(game, assert, what, 600);
        assert.deepEqual(lost(now(game)), [], `${what}: ${lines(game)}`);
        assert.equal(putBack(game), order === once ? ++backs : backs, `${what}: ${lines(game)}`);
        game.saveGame(9); await free(game, assert, what, 60);
        assert.equal(save.slot(), 9, `${what}: known again from the save on`);
        assert.deepEqual(lost(game.storedData("save", 9) as Kept), [], `${what}: the file`);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load from the title, the pause menu or Game Over up before it: the seconds since Link last moved count, all together": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      for (const seconds of [76, 78, 80, 82, 84, 86, 88, 89, 90, 92]) for (const up of [10, 60, seconds - 5]) {
        const what = `${up} s in the menu or at Game Over, ${seconds - up} s at the title, a load of 10 s`;
        const order = await titleLoad(game, seconds, { load: 10, up }), twice = order.join(" ").endsWith("paused title play");
        assert.equal(twice, seconds >= 80 && seconds < 90, `${what}: ${order.join(" ")}`);
        await free(game, assert, what, 300);
        assert.deepEqual(lost(now(game)), [], `${what}: ${lines(game)}`);
        assert.equal(putBack(game), twice ? ++backs : backs, `${what}: ${lines(game)}`);
        game.saveGame(9); await free(game, assert, what, 60);
        assert.deepEqual([save.slot(), lost(game.storedData("save", 9) as Kept)], [9, []], `${what}: the next save`);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load straight from the pause menu or from Game Over, Try Again, 76 to 92 s after Link last moved: no second title": {
    fake: true, timeout: 30000, run: async (game, assert) => {
      await start(game);
      // (no title's screen since he moved: the touch keeps the second title away)
      for (const seconds of [76, 78, 80, 82, 84, 86, 88, 89, 90, 92]) {
        const order = await menuLoad(game, seconds, { wait: 10 });
        assert.deepEqual(order, ["paused", "loading", "title", "paused"], `Try Again after ${seconds} s: ${lines(game)}`);
        assert.equal(save.slot(), 0, `Try Again after ${seconds} s`);
        await play(game);
        assert.deepEqual(lost(now(game)), [], `Try Again after ${seconds} s`);
        assert.equal(putBack(game), 0);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load from the title, 78 to 89 s after Link last moved, of another save than the one played: that save's own notes, and never the other's": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      const of = (id: string, playSecond: number, n: number) => ({ seedOf: { seed: id, id: `S${n}` }, playSecond, shelfPaid: { seed: id, v: [`KakarikoShop_${n}`] }, heartDebt: { seed: id, v: n } });
      const saves = [
        ["another slot", 4, of(ID, 7000, 4)], ["an older save of the same seed", 5, of(ID, 200, 5)], ["another seed's save", 6, of(identityOf(SEED + 1), 4000, 6)],
      ] as const;
      for (const [who, slot, rows] of saves) for (const seconds of [78, 82, 86, 89]) for (const late of [false, true]) {
        const what = `${who}, ${seconds} s${late ? ", its count of seconds played half a second late" : ""}`;
        game.seedStorage("save", rows as never, { slot });
        const count = (): void => { game.setFlag(COUNT, rows.playSecond); };
        const order = await titleLoad(game, seconds, { slot, load: 13, read: late ? () => {} : count });
        assert.ok(order.join(" ").endsWith("paused title play"), `${what}: a second title: ${order.join(" ")}`);
        for (let k = 0; k < 400; k++) {
          if (late && k === 30) count();
          await game.frames(1);
          const kept = now(game);
          for (const key of KEYS) if (kept?.[key] !== undefined && !lost(kept).includes(key)) assert.fail(`${what}, frame ${k}: ${key} is of the save played before: ${lines(game)}`);
        }
        const kept = now(game)!;
        for (const key of ["seedOf", "shelfPaid", "heartDebt"] as const) assert.deepEqual(kept[key], rows[key], `${what}: ${key}: ${lines(game)}`);
        assert.equal(putBack(game), ++backs, `${what}: ${lines(game)}`);
        // (another seed's save has saveguard.ts's own words and hold, as after any load of it; here with no pause to be had)
        assert.equal(card(game), slot === 6, `${what}: the words for another seed's save`);
        game.setFlag(COUNT, PLAYED); game.loadSlot(0); await play(game);
        assert.deepEqual([lost(now(game)), card(game)], [[], false], `${what}: the first save again`);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load, a second title, of another seed's save: its own hold and words come, once its picture is there": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const other = identityOf(SEED + 1);
      game.seedStorage("save", { seedOf: { seed: other, id: "S6" }, playSecond: PLAYED, heartDebt: { seed: other, v: 6 } } as never, { slot: 6 });
      await loadTo(game, 6); await falseTitle(game); await play(game, HELD_BY);   // (the hold waits for the picture, in play: playhold.ts)
      assert.deepEqual([game.paused, card(game)], [true, true], lines(game));
      await play(game, 600);
      assert.deepEqual([game.paused, card(game), (now(game)?.heartDebt as { v: number }).v], [true, true, 6], lines(game));
      game.loadSlot(0); await play(game);
      assert.deepEqual([game.paused, card(game), lost(now(game))], [false, false, []], "another save loaded: let go");
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load from the title: New Game 78 to 90 s after Link last moved, his 90 s run out as it begins: nothing of the save before": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game, true);
      for (const seconds of [78, 82, 86, 89, 90]) for (const late of [false, true]) {
        const what = `${seconds} s${late ? ", its first second with the old count and chests" : ""}`;
        await titleNew(game, seconds, late, 13);
        await free(game, assert, what, 400);
        assert.equal(mayWrite(), true, `${what}: the new game is played`);
        assert.equal(putBack(game), 0, `${what}: ${lines(game)}`);
        for (const key of ["shelfPaid", "gifts", "pedestal", "potsDone", "heartDebt"]) assert.equal(now(game)?.[key] ?? null, null, `${what}: ${key}: ${lines(game)}`);
        game.setFlag(COUNT, PLAYED); game.setFlag(CHEST_FLAG, 1, { kind: "bool" });
        game.loadSlot(0); await play(game);
        assert.deepEqual(lost(now(game)), [], `${what}: loaded again`);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  ...Object.fromEntries([[30, 60], [87, 1], [87, 30], [87, 60], [87, 110], [87, 125], [87, 140]].map(([seconds, at]) => [`notes after a load from the title, ${seconds} s after Link last moved: a check done ${at} frames after he is there is paid once, now and after a save and a load`, {
    fake: true as const, timeout: 30000, run: async (game: FakeGame, assert: Assert) => {
      await startSwap(game);
      game.seedStorage("save", game.storedData("save", 0) as never, { slot: 7 });   // (all its notes, the life Link had too)
      const order = await titleLoad(game, seconds!, { slot: 7 });
      assert.equal(order.join(" ").endsWith("paused title play"), seconds === 87, order.join(" "));
      await play(game, at, OTHER);
      game.checkPlace(PLACE, { map: OTHER }); game.setHeld(PIECE, 1);
      const is = (what: string): void => assert.deepEqual([(now(game)?.swapsPaid as { v?: string[] } | undefined)?.v, held(ITEM)], [[PLACE], 1], `${what}: ${texts(game, "swaps: ").join(" / ")} // ${lines(game)} // ${JSON.stringify(game.grants)}`);
      // (just after the notes are back swaps.ts has seen nothing yet of what he held before, as just after any load: the
      //  seed's item then comes after its 90 s of waiting for the game's own)
      await play(game, at === 125 ? 5700 : 900, OTHER); is("played on");
      game.saveGame(9); await play(game, 900, OTHER); is("saved");
      game.loadSlot(9); await play(game, 1200, OTHER); is("loaded");
      assert.deepEqual(game.faults, []);
    },
  }])),
  "notes after a load from the title: New Game there has nothing of the save before, after any wait and after a second title": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game, true);
      // (the game's title flag is up in play all through, as after every Continue in the game: standstill.ts then holds the
      //  records at a real title of 90 s too, and the count and the chests alone say that it is a new game)
      for (const first of [30, 87, 100]) for (const seconds of [30, 60, 89, 100, 300]) for (const late of [false, true]) {
        const what = `Continue after ${first} s, New Game after ${seconds} s${late ? ", its first second with the old count and chests" : ""}`;
        game.seedStorage("save", RECORDS as never, { slot: 7 });
        const order = await titleLoad(game, first, { slot: 7 });
        assert.equal(order.join(" ").endsWith("paused title play"), first === 87, `${what}: ${order.join(" ")}`);
        await free(game, assert, what, 300);
        assert.deepEqual(lost(now(game)), [], `${what}: ${lines(game)}`);
        assert.equal(mayWrite(), true, what);
        await titleNew(game, seconds, late);
        await free(game, assert, what, 400);
        assert.equal(mayWrite(), true, `${what}: the new game is played`);
        for (const key of ["shelfPaid", "gifts", "pedestal", "potsDone", "heartDebt"]) {
          assert.equal(now(game)?.[key] ?? null, null, `${what}: ${key}: ${lines(game)}`);
          assert.equal(save.get(key) ?? null, null, `${what}: ${key}, this file's own store`);
        }
        game.setFlag(COUNT, PLAYED); game.setFlag(CHEST_FLAG, 1, { kind: "bool" });
        game.loadSlot(7); await play(game);
        assert.deepEqual(lost(now(game)), [], `${what}: loaded again`);
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load: play is never held for it, whatever comes": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      const again = async (): Promise<void> => { game.setFlag(COUNT, PLAYED); game.loadSlot(0); await play(game); };
      const cases: [string, () => Promise<unknown>][] = [
        ["KP23's Continue", () => titleLoad(game, 87)],
        ["a long menu whose pause is not to be had", async () => { await menuLoad(game, 106, { at: () => { game.allowPause(false); } }); game.allowPause(true); }],
        ["a stand of 95 s", () => menuLoad(game, 10, { stand: 95 })],
        ["a third title before the records are sure", async () => { await loadTo(game); await falseTitle(game); await play(game, 30); await falseTitle(game); }],
        ["a count that never fits", async () => { await loadTo(game); await falseTitle(game); game.setFlag(COUNT, 157); }],
        ["a title of a minute", async () => { await loadTo(game); await falseTitle(game, 1 / 60, 3600); }],
        ["a save in the first frame", async () => { await loadTo(game); await falseTitle(game); await play(game, 1); game.saveGame(3); }],
        ["the pause menu at once, and closed", async () => { await loadTo(game); await falseTitle(game); await play(game, 10); game.setGamePaused(true).setState({ mode: "paused" }); await game.frames(600); game.setGamePaused(false); }],
        ["a scene at once", async () => { await loadTo(game); await falseTitle(game); game.setState({ mode: "movie", map: MAP }); await free(game, assert, "a scene", 600); }],
      ];
      for (const [what, go] of cases) {
        await go();
        game.setState({ mode: "play", map: MAP });
        await free(game, assert, what, 900);
        await again();
      }
      assert.equal(texts(game, "play hold: ").length, 0, texts(game, "play hold: ").join(" | "));
      assert.equal(texts(game, "told the player: ").filter((t) => t.includes(SAVE_SEED_LEAVE)).length, 0);
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load, a second title: what Link takes before the records are back is paid once, and a load of either save has it": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await startSwap(game);
      const paid = (): string[] => (now(game)?.swapsPaid as { v?: string[] } | undefined)?.v ?? [];
      const keys = (): number => game.grants.filter((g) => g.key === KEY && g.state !== "queued").length;
      const said = (): string => `${texts(game, "swaps: ").join(" / ")} // ${lines(game)} // ${JSON.stringify(game.grants)}`;
      assert.deepEqual([paid(), keys()], [[], 0]);
      await loadTo(game); await falseTitle(game); await play(game, 30, OTHER);
      game.checkPlace(PLACE, { map: OTHER }); game.setHeld(PIECE, 1);
      await play(game, 20, OTHER);
      game.saveGame(3);   // (a save the game makes by itself then: the place is done in it, and our notes have no word of it)
      await play(game, 20, OTHER);
      assert.deepEqual([paid(), keys()], [[], 0], "nothing is noted or given before the records are surely back");
      await play(game, 900, OTHER);
      assert.deepEqual([paid(), held(ITEM)], [[PLACE], 1], `played on: ${said()}`);
      game.saveGame(0); await play(game, 900, OTHER);
      assert.deepEqual([paid(), held(ITEM)], [[PLACE], 1], `saved: ${said()}`);
      game.loadSlot(0); await play(game, 1200, OTHER);
      assert.deepEqual([paid(), held(ITEM)], [[PLACE], 1], `loaded: ${said()}`);
      // (the fake game's load leaves the pouch as it is: what that save's has, by hand)
      game.loadSlot(3); game.setHeld(ITEM, 0).setHeld(PIECE, 1); await play(game, 1200, OTHER);
      assert.deepEqual([paid(), held(ITEM)], [[PLACE], 1], `the save made in those seconds, loaded: ${JSON.stringify([paid(), held(ITEM), held(PIECE)])} ${said()}`);
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load, a second title: a gift that Longshot still owes the slot comes once the game saves there": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await startSwap(game);
      const rows = (): string => JSON.stringify(game.grants.filter((g) => g.key === KEY).map((g) => [g.state, g.slot]));
      game.checkPlace(PLACE, { map: OTHER }); game.setHeld(PIECE, 1); await play(game, 300, OTHER);
      assert.equal(rows(), '[["given",0]]');
      await loadTo(game); game.setHeld(ITEM, 0); await falseTitle(game); await play(game, 600, OTHER);   // (loaded without a save since)
      assert.equal(rows(), '[["queued",0]]', "Longshot keeps it for a slot it does not know is played");
      game.saveGame(0); await play(game, 300, OTHER);
      assert.deepEqual([rows(), held(ITEM)], ['[["given",0]]', 1], "given at the next save, once");
      assert.deepEqual(game.faults, []);
    },
  },
  "notes after a load: a save whose notes were lost in a load before this was cured is said in the log": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const { playSecond: _, ...others } = RECORDS;
      const said = (): number => texts(game, "save notes: ").filter((t) => t.includes("no time played")).length;
      assert.equal(said(), 0, "a whole one");
      game.seedStorage("save", others as never, { slot: 4 });
      game.loadSlot(4); await play(game, 60);
      assert.equal(said(), 1);
    },
  },
} satisfies Tests;
