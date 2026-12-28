import { inPlay } from "./pickwindow.test.ts";
import { startPickSwaps } from "../src/pickswap.ts";
import { isDone as checkDone } from "../src/checkspage.tsx";
import { meterCount, meterChange } from "../src/meter.ts";
// A Gold Skulltula's or a lying piece's item is paid by one event, `granted`; a boss's container's by `checked`. Longshot
// makes no call of a mod's whose 50 ms of the frame are spent, and tells the event no second time: the stand-in stayed in
// the pouch and the seed's item was lost until the save was loaded again (paidchecks.ts pays it then). The game marks the
// place as taken all the same, at the take or a second or two after it, never before (every take in the logs of
// 2026-12-22 and 23 whose place was watched), so a place seen to turn done with no take heard is paid: once, whatever
// comes later. The mod itself in the fake game: a lost event is a place done and nothing told.
import { lookGameName, pickupGameName } from "../src/drops.ts";
import { PaidChecks } from "../src/paidchecks.ts";
import type { FakeGame, Tests } from "longshot/testing";
import { SAID, identityOf, keepSeed } from "./seedinforce.ts";

const SEED = 77, MAP = "InsideTheDekuTree_Boss", FOLDER = "InsideTheDekuTree";
const id = (n: number): string => `00000000000000${n.toString(16)}`;
const SKULLS = [id(0xc1), id(0xc2), id(0xc3), id(0xc4), id(0xc5)], LOOK = id(0xd1), LOOK2 = id(0xd2);
const ITEMS = ["Item_Hookshot", "Item_Wallet_Medium", "Item_Wallet_Large", "Item_Boomerang", "Item_Dungeon_SmallKey"], HAMMER = "Item_Hammer";
const PLAIN_KEY = 4;
/** Frames of play within which a lost one is paid. */
const FOUND = 1200;
const skullKey = (k: number): string => `skull:${SEED}:${SKULLS[k]}`, lookKey = `${SEED}/${LOOK}`;

async function start(game: FakeGame): Promise<void> {
  keepSeed(game, SEED, (b) => {
    const file = b.file(`Banc/${FOLDER}/${MAP}_Dynamic.bcett.byml.zs`);
    b.dp = { s: SKULLS.map((h, k) => [file, k, k, 0, h]), k: ITEMS.map((n) => [b.item(n), {}, []]),
      l: [[0, b.item(HAMMER)]], c: [[file, LOOK, 0], [file, LOOK2, 0]],
      w: [[LOOK, 0, b.item(HAMMER), FOLDER, [0, 0, 0]], [LOOK2, 0, b.item(HAMMER), FOLDER, [50, 0, 0]]] } as never;
  });
  for (const slot of [0, 2]) game.seedStorage("save", { seedOf: { seed: identityOf(SEED) } } as never, { slot });
  await game.start();
  await game.frames(SAID);
  game.loadSlot(0);
  await arrive(game);
}
async function arrive(game: FakeGame): Promise<void> {
  game.setState({ mode: "loading" }); await game.frames(20);
  game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
  game.enterMap(MAP).setState({ mode: "play" });
  await game.frames(200);
}
/** Look 0 taken with Link at `x`, at no place of the plan. */
const far = async (game: FakeGame, x: number, frames = 120): Promise<void> => {
  game.setPlayer({ position: { x, y: 0, z: 90 } });
  game.takeItem(lookGameName(0), 1, "pickedUp"); await game.frames(frames);
};
/** Look 0 taken by hand at the place at `x` (LOOK's 0, LOOK2's 50). */
const hand = async (game: FakeGame, x: number): Promise<void> => {
  game.setPlayer({ position: { x, y: 0, z: 0 } });
  game.takeItem(lookGameName(0), 1, "pickedUp"); await game.frames(120);
};
const mark = (game: FakeGame, h: string): void => { game.checkPlace(h, { map: MAP }); };
const paid = (game: FakeGame, key: string): string[] => game.grants.filter((g) => g.key === key).map((g) => g.item);
const words = (game: FakeGame): string => game.logs.map((l) => l.text).filter((t) => /^(pick-ups|looks)/.test(t)).join(" / ");

/** The paid list alone, its places and what was asked of it. */
function list(unheard?: (id: string) => boolean) {
  const done = new Set<string>(), pending = new Set<string>(), lost: string[] = [];
  let store: unknown = [];
  const p: PaidChecks = new PaidChecks({ ids: ["a", "b", "c", "d", "e", "f"], done: (x) => done.has(x), pending: (x) => pending.has(x),
    load: () => store, keep: (v) => { store = v; }, lost: (x) => { lost.push(x); p.mark(x); }, log: () => {}, ...(unheard ? { unheard } : {}) });
  const run = (n: number): void => { for (let i = 0; i < n; i++) p.step(1); };
  run(200);
  return { done, pending, lost, p, run, forget: () => { store = []; p.loaded(); } };
}

// Keep the listeners and the direct tracker queries in the same module instance.
async function replayStart(game: FakeGame, item: string): Promise<void> {
  await inPlay(game);
  startPickSwaps([item], [HAMMER], [{ id: LOOK, look: 0, folder: FOLDER, at: [0, 0, 0] }],
    String(SEED), undefined, () => {}, undefined, [SKULLS[0]!]);
  await arrive(game);
  game.saveGame(2); await game.frames(5);
}

export default {
  "bug 1211: replayed loose and spider rewards count in this save only": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await replayStart(game, ITEMS[0]!);
      const done = (id: string) => checkDone({ id, name: "Pickup" } as Parameters<typeof checkDone>[0]);
      const state = () => [SKULLS[0]!, SKULLS[1]!, LOOK, LOOK2].map(done);
      game.saveGame(0); await game.frames(5);
      game.takeItem(pickupGameName(0), 1, "pickedUp"); await game.frames(400);
      await hand(game, 0);
      assert.ok(paid(game, skullKey(0)).length && paid(game, lookKey).length, words(game));
      game.loadSlot(0); await arrive(game);
      assert.deepEqual(state(), [true, false, true, false]);
      game.saveGame(0); await game.frames(5);
      game.loadSlot(2); await arrive(game);
      assert.deepEqual(state(), [false, false, false, false]);
      game.loadSlot(0); await arrive(game);
      assert.deepEqual(state(), [true, false, true, false]);
    },
  },
  "bug 1212: a replayed first magic pickup corrects the double meter": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await replayStart(game, "Item_FairyBless_MPDouble");
      game.saveGame(0); await game.frames(5);
      game.takeItem(pickupGameName(0), 1, "pickedUp"); await game.frames(400);
      game.loadSlot(0); await arrive(game);
      const checks = SKULLS.slice(0, 2).map(id => ({ id, name: "Pickup", magic: true }));
      const n = meterCount([], checks, c => checkDone(c as Parameters<typeof checkDone>[0]));
      assert.ok(paid(game, skullKey(0)).includes("Item_FairyBless_MPDouble"), words(game));
      assert.equal(meterChange(480, n), 240);
    },
  },
  "look again: pure: a check done in play that nobody told of is handed on once; told, waiting or paid ones never": (_game, assert) => {
    const l = list(() => true);
    for (const x of ["a", "b", "c"]) l.done.add(x);
    l.p.mark("b"); l.pending.add("c");
    l.run(250);
    assert.deepEqual(l.lost, [], "not in the first seconds: its event may still come");
    l.run(1000);
    assert.deepEqual(l.lost, ["a"]);
    l.pending.delete("c"); l.p.mark("c");
    l.run(2000);
    assert.deepEqual(l.lost, ["a"]);
    // (undone again before the verdict, as at a load under way)
    l.done.add("d"); l.run(100); l.done.delete("d"); l.run(2000);
    assert.deepEqual(l.lost, ["a"]);
  },
  "look again: pure: only where it is asked for": (_game, assert) => {
    const none = list();
    none.done.add("a"); none.run(3000);
    assert.deepEqual(none.lost, []);
    const some = list((x) => x === "b");
    some.done.add("a"); some.done.add("b"); some.run(3000);
    assert.deepEqual(some.lost, ["b"]);
  },
  "look again: a Gold Skulltula taken whose event never came is paid a few seconds later, once": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      mark(game, SKULLS[0]!);
      await game.frames(FOUND);
      assert.deepEqual(paid(game, skullKey(0)), [ITEMS[0]], words(game));
      await game.frames(3000);
      assert.equal(game.grants.length, 1, "once");
      assert.deepEqual(game.faults, []);
    },
  },
  "look again: a lying piece that shows the seed's item, its event lost, is paid once, and its place is kept as done": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      mark(game, LOOK);
      await game.frames(FOUND);
      assert.deepEqual(paid(game, lookKey), [HAMMER], words(game));
      assert.match(JSON.stringify(game.storedData("save")?.looksDone), new RegExp(LOOK));
      // (the piece back in its map, taken again)
      game.takeItem(lookGameName(0), 1, "pickedUp");
      await game.frames(3000);
      assert.equal(game.grants.length, 1, words(game));
    },
  },
  "look again: two finds of one family lost together are both paid, each once and by its own key": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      mark(game, SKULLS[1]!); mark(game, SKULLS[2]!);
      await game.frames(2 * FOUND);
      assert.deepEqual([paid(game, skullKey(1)), paid(game, skullKey(2))], [[ITEMS[1]], [ITEMS[2]]], words(game));
      await game.frames(3000);
      assert.equal(game.grants.length, 2);
    },
  },
  "look again: saved before it is paid, paid, loaded again: never twice": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      mark(game, SKULLS[0]!); await game.frames(60);
      game.saveGame(0); await game.frames(FOUND);
      assert.deepEqual(paid(game, skullKey(0)), [ITEMS[0]], words(game));
      game.loadSlot(0); await arrive(game); await game.frames(2 * FOUND);
      assert.equal(game.grants.length, 1, words(game));
    },
  },
  "look again: the event comes as it should, before the mark, with it, or seconds after it: paid once": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      const take = (k: number): void => { game.takeItem(pickupGameName(k), 1, "pickedUp"); };
      take(0); await game.frames(70); mark(game, SKULLS[0]!);
      await game.frames(FOUND);
      mark(game, SKULLS[1]!); take(1);
      await game.frames(FOUND);
      mark(game, SKULLS[3]!); await game.frames(150); take(3);
      await game.frames(3000);
      for (const k of [0, 1, 3]) assert.deepEqual(paid(game, skullKey(k)), [ITEMS[k]], words(game));
      assert.equal(game.grants.length, 3);
    },
  },
  "look again: the event comes long after all, the item paid already: nothing more is given": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      mark(game, SKULLS[0]!); await game.frames(FOUND);
      assert.equal(game.grants.length, 1, words(game));
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.frames(FOUND);
      assert.equal(game.grants.length, 1, words(game));
    },
  },
  "look again: a look taken away from every place of the plan, its place done after it was paid: not paid for its place too": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      // (another place of the same look, taken and paid as it should be before)
      game.setPlayer({ position: { x: 50, y: 0, z: 0 } });
      mark(game, LOOK2); game.takeItem(lookGameName(0), 1, "pickedUp"); await game.frames(120);
      game.setPlayer({ position: { x: 90, y: 0, z: 90 } });
      game.takeItem(lookGameName(0), 1, "pickedUp"); await game.frames(120); mark(game, LOOK);
      await game.frames(3000);
      assert.deepEqual(game.grants.map((g) => g.key), [`${SEED}/${LOOK2}`, `${SEED}/look0`], words(game));
    },
  },
  "look again: a look taken away from every place, paid and saved before the game marks its place: not paid for it after the load": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      await game.frames(300);
      game.setPlayer({ position: { x: 90, y: 0, z: 90 } });
      game.takeItem(lookGameName(0), 1, "pickedUp"); await game.frames(120);
      game.saveGame(0); await game.frames(2);
      game.loadSlot(0); await arrive(game);
      mark(game, LOOK);
      await game.frames(3000);
      assert.deepEqual(game.grants.map((g) => g.key), [`${SEED}/look0`], words(game));
      // (its place is known now, and so is the next one's: that is owed its own)
      mark(game, LOOK2); await game.frames(3000);
      assert.deepEqual(game.grants.map((g) => g.key), [`${SEED}/look0`, `${SEED}/${LOOK2}`], words(game));
    },
  },
  "look again: two takes of one look, both away from every place of the plan: both paid, their places not again, over a load": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      await game.frames(300);
      // (two pieces: one here, one over there)
      await far(game, 90); await far(game, -90);
      const given = (): string[] => game.grants.map((g) => g.item);
      assert.deepEqual(given(), [HAMMER, HAMMER], words(game));
      game.saveGame(0); await game.frames(2);
      game.loadSlot(0); await arrive(game);
      mark(game, LOOK); mark(game, LOOK2);
      await game.frames(3000);
      assert.deepEqual(given(), [HAMMER, HAMMER], words(game));
    },
  },
  "look again: one piece away from every place that still stands after its take: paid once, and another place's take is paid": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      await game.frames(300);
      await far(game, 90); await far(game, 90.5); await far(game, 90);
      assert.deepEqual(game.grants.map((g) => g.key), [`${SEED}/look0`], words(game));
      mark(game, LOOK); await game.frames(1500);
      assert.equal(game.grants.length, 1, words(game));
      mark(game, LOOK2); await game.frames(1500);
      assert.deepEqual(game.grants.map((g) => g.key), [`${SEED}/look0`, `${SEED}/${LOOK2}`], words(game));
    },
  },
  "look again: takes away from every place pay no more items than the look has places, and one paid so is not paid at its place": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      await game.frames(300);
      await far(game, 90); await far(game, -90); await far(game, 200); await far(game, -200);
      assert.equal(game.grants.length, 2, words(game));
      game.saveGame(0); await game.frames(2);
      game.loadSlot(0); await arrive(game); await game.frames(300);
      await far(game, 300);
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      game.takeItem(lookGameName(0), 1, "pickedUp"); await game.frames(120);
      mark(game, LOOK); mark(game, LOOK2); await game.frames(3000);
      assert.equal(game.grants.length, 2, words(game));
    },
  },
  "look again: saved while a second take away from every place waits: both paid, over load after load": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      await game.frames(300);
      await far(game, 90); await far(game, -90, 3);
      assert.equal(game.grants.length, 1, words(game));
      game.saveGame(0); await game.frames(1);
      for (let i = 0; i < 2; i++) {
        game.loadSlot(0); await arrive(game); await game.frames(400);
        assert.deepEqual([...new Set(game.grants.map((g) => g.key))], [`${SEED}/look0`, `${SEED}/look0.2`], words(game));
      }
      mark(game, LOOK); mark(game, LOOK2); await game.frames(3000);
      assert.equal(new Set(game.grants.map((g) => g.key)).size, 2, words(game));
    },
  },
  "look again: a piece paid from afar and marked by the game, still standing and then taken by hand: nothing more, the other place's paid": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      await game.frames(300);
      await far(game, 90); mark(game, LOOK); await game.frames(600);
      game.saveGame(0); await game.frames(2);
      for (let i = 0; i < 2; i++) {
        await hand(game, 0);
        assert.deepEqual(game.grants.map((g) => g.key), [`${SEED}/look0`], words(game));
        if (!i) { game.loadSlot(0); await arrive(game); await game.frames(300); }
      }
      await hand(game, 50);
      assert.deepEqual(game.grants.map((g) => g.key), [`${SEED}/look0`, `${SEED}/${LOOK2}`], words(game));
    },
  },
  "look again: paid from afar, not saved, an older save after a death: the piece taken by hand is that one again, the other place's paid": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      await game.frames(300);
      game.saveGame(0); await game.frames(2);
      await far(game, 90);
      const keys = (): (string | null)[] => [...new Set(game.grants.map((g) => g.key))];
      for (let i = 0; i < 2; i++) { game.loadSlot(0); await arrive(game); await game.frames(300); }
      // (saved now: Longshot gives it no third time, the note of it is the save's)
      game.saveGame(0); await game.frames(2); game.loadSlot(0); await arrive(game); await game.frames(300);
      await hand(game, 0);
      assert.deepEqual(keys(), [`${SEED}/look0`], words(game));
      mark(game, LOOK); await game.frames(1500);
      assert.deepEqual(keys(), [`${SEED}/look0`], words(game));
      await hand(game, 50); mark(game, LOOK2); await game.frames(1500);
      assert.deepEqual(keys(), [`${SEED}/look0`, `${SEED}/${LOOK2}`], words(game));
    },
  },
  "look again: paid by hand, not saved, an older save: the same piece taken from afar costs no other place its item": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      await game.frames(300);
      game.saveGame(0); await game.frames(2);
      await hand(game, 0);
      game.loadSlot(0); await arrive(game); await game.frames(300);
      await far(game, 90); mark(game, LOOK); await hand(game, 50); mark(game, LOOK2); await game.frames(1500);
      assert.equal(new Set(game.grants.map((g) => g.key)).size, 2, words(game));
    },
  },
  "look again: a take away from every place, then an older save and the same take again: its item once, its place not again": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      await game.frames(300);
      game.saveGame(0); await game.frames(2);
      for (let i = 0; i < 2; i++) {
        game.setPlayer({ position: { x: 90, y: 0, z: 90 } });
        game.takeItem(lookGameName(0), 1, "pickedUp"); await game.frames(120);
        if (!i) { game.loadSlot(0); await arrive(game); await game.frames(300); }
      }
      mark(game, LOOK); await game.frames(3000);
      assert.deepEqual([...new Set(game.grants.map((g) => g.key))], [`${SEED}/look0`], words(game));
    },
  },
  "look again: an earlier save of the same seed, with its own list of what was paid, is given nothing of the game before it": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      await game.frames(600);
      game.saveGame(2); await game.frames(3);
      assert.ok(Array.isArray((game.storedData("save", 2) as { picksPaid?: { v?: unknown } }).picksPaid?.v), "it has its list");
      mark(game, SKULLS[0]!); mark(game, LOOK);
      game.loadSlot(2); await arrive(game);
      await game.frames(3000);
      assert.equal(game.grants.length, 0, words(game));
      // (and the same places taken in it now are paid)
      mark(game, SKULLS[0]!); game.takeItem(pickupGameName(0), 1, "pickedUp"); await game.frames(400);
      assert.deepEqual(paid(game, skullKey(0)), [ITEMS[0]], words(game));
    },
  },
  "look again: another save loaded with the places done already gives nothing": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      mark(game, SKULLS[0]!); mark(game, LOOK);
      game.loadSlot(2); await arrive(game);
      await game.frames(3000);
      assert.equal(game.grants.length, 0, words(game));
    },
  },
  "look again: a drop the game itself may add to the pouch under its own name is left alone": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      mark(game, SKULLS[PLAIN_KEY]!);
      await game.frames(3000);
      assert.equal(game.grants.length, 0, words(game));
    },
  },
  "look again: a save whose notes are refused stops no listener of a seed with looks (693, 739)": {
    fake: true, run: async (game, assert) => {
      await start(game);
      game.seedStorage("save", { seedOf: { seed: identityOf(SEED) } } as never, { slot: 1, modVersion: "9.0.0" });
      game.loadSlot(1); await game.frames(5);
      assert.ok(game.logs.some((l) => /not (known|read).*NewerDataError|newer than the .* running/.test(l.text)), "refused");
      assert.deepEqual(game.faults, []);
    },
  },
  "look again: nothing is given while the game stands still": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      mark(game, SKULLS[0]!); await game.frames(2);
      game.setState({ mode: "paused" });
      await game.frames(3000);
      assert.equal(game.grants.length, 0, words(game));
    },
  },
} satisfies Tests;
