// A check taken whose item is not paid yet when the save is left (bug 663): swaps.ts, pickswap.ts, lookswap.ts,
// pedestal.ts, shopsales.ts. The mod itself in the fake game, whose
// saves keep the game's own flags of the places taken, and copy the mod's data as Longshot does: at the start of the frame
// after the asking, before the take of that frame is told (docs/modding/storage.md, "Save timing").
import { pickupGameName, lookGameName } from "../src/drops.ts";
import { Pedestal, type PedestalIo } from "../src/pedestal.ts";
import { pickTold } from "../src/pickswap.ts";
import type { PlanBuilder } from "../src/plan.ts";
import { progressiveOn, startProgressive } from "../src/progressive.ts";
import { shopsInForce, soldHooks, watchShelves, type ShelfCheck } from "../src/shopsales.ts";
import { chestFlag } from "../src/checks.ts";
import { isDone } from "../src/checkspage.tsx";
import { recordOf, saveTaken } from "../src/saveseed.ts";
import { shelfGameName } from "../src/shops.ts";
import { MOD_ID } from "../src/fixed.ts";
import { modWord } from "../src/race.ts";
import { pieceCounted, undoOf } from "../src/swaps.ts";
import { checksReset, grant, granted, held } from "longshot/items";
import { save } from "longshot/storage";
import type { FakeGame, Tests } from "longshot/testing";
import { rowsOpen } from "./main.test.ts";
import { SAID, identityOf, keepSeed } from "./seedinforce.ts";

type Assert = Parameters<Extract<Tests[string], { run: unknown }>["run"]>[1];
const SEED = 77, MAP = "InsideTheDekuTree_Boss", FOLDER = "InsideTheDekuTree";
const BOSS = "00000000000000b1", SKULL = "00000000000000c1", SKULL2 = "00000000000000c2", LOOK = "00000000000000d1";
const ITEM = "Item_GlassTruth", HOOK = "Item_Hookshot", BOOM = "Item_Boomerang", HAMMER = "Item_Hammer";
/** Frames within which an item is given when all is well. */
const SOON = 400;

/** How each kind of check is taken in the fake game (its flag set and its give told), and its grant's key. */
const KINDS: Record<string, { id: string; item: string; key: string; take(game: FakeGame): void }> = {
  "a boss's container": { id: BOSS, item: ITEM, key: `swap:${SEED}:${BOSS}`, take: (g) => {
    g.checkPlace(BOSS, { map: MAP });
    const most = g.player()!.maxLife!;
    g.setPlayer({ life: most + 4, maxLife: most + 4 });
  } },
  "a Gold Skulltula": { id: SKULL, item: HOOK, key: `skull:${SEED}:${SKULL}`, take: (g) => { g.checkPlace(SKULL, { map: MAP }); g.takeItem(pickupGameName(0), 1, "pickedUp"); } },
  "a piece's look": { id: LOOK, item: HAMMER, key: `${SEED}/${LOOK}`, take: (g) => { g.checkPlace(LOOK, { map: MAP }); g.takeItem(lookGameName(0), 1, "pickedUp"); } },
};
/** A shelf of `item` paid for, its item not there yet; slot 1 has the save before it. The sales' own words. */
async function paidShelf(game: FakeGame, item: string, more: readonly (readonly [string, string, number])[] = [], first?: () => void, cursor = 2): Promise<() => string> {
  await start(game);
  first?.();
  // (`more`: other shelves of the shop, each its check, its item and its price; `cursor`: the place it is on at the payment)
  const others = more.map(([id, gives, price]) => {
    const o = shelfCheck(id, `ShelfTest_${id.slice(5)}`);
    Object.assign(o.shelf, { item: gives, price });
    game.setFlag(o.shelf.flag, 1, { kind: "bool" });
    return o;
  });
  const s = shelfCheck("shop_2", "ShelfTest_2");
  (s.shelf as { item: string }).item = item;
  game.setFlag("ShelfTest_2", 1, { kind: "bool" });
  game.setPlayer({ rupees: 100, maxRupees: 500 });
  game.enterMap("Town_Child");
  shopsInForce({ S: [s, ...others].map((c) => ({ id: c.id, flag: c.shelf.flag })) } as never, String(SEED));
  watchShelves([s, ...others]);
  game.setFlag("Shop_SelectItemIndex", cursor, { kind: "int" }); game.setFlag("Shop_SelectItemPrice", 40, { kind: "int" });
  await game.frames(10);
  game.saveGame(1); await game.frames(2);
  game.setPlayer({ rupees: 60 }); await game.frames(5);
  if (game.flag("ShelfTest_2") !== 1) throw new Error("its item is not there yet, the shelf is out");
  return () => `flag ${game.flag("ShelfTest_2")} / ` + game.logs.map((l) => l.text).filter((t) => /sales|shel/.test(t)).slice(-12).join(" / ");
}
/** The shelf of paidShelf and a whole sale at its counter, its flag out at the end; slot 1 has the save before any.
 *  `raise`: the game says its ware was got, as when a Business Scrub sells the same. */
async function boughtShelf(game: FakeGame): Promise<{ s: ShelfCheck; said: () => string; buy(): Promise<void>; raise(): void }> {
  const said = await paidShelf(game, BOOM);
  let bag = 0;
  const comes = async (): Promise<void> => { game.setHeld(BOOM, ++bag); await game.frames(60); };
  await comes();   // (paidShelf's own payment)
  game.loadSlot(1); game.setFlag("ShelfTest_2", 1, { kind: "bool" });
  await arrive(game); await game.frames(700);
  if (game.flag("ShelfTest_2") !== 1) throw new Error("the save before the sale has the shelf out: " + said());
  const s = shelfCheck("shop_2", "ShelfTest_2");
  return { s, said, raise: () => { game.setFlag("ShelfTest_2", 1, { kind: "bool" }); }, buy: async () => {
    game.enterMap("Town_Child"); game.setPlayer({ rupees: 100, maxRupees: 500 }); await game.frames(200);
    game.setFlag("Shop_SelectItemIndex", 2, { kind: "int" }); game.setFlag("Shop_SelectItemPrice", 40, { kind: "int" });
    game.setPlayer({ rupees: 60 }); await game.frames(5);
    await comes();
  } };
}
/** The records of what waits and what was paid. */
const KEPT = ["swapsWaiting", "swapsPaid", "swapsLife", "picksPaid", "waitingPickups", "looksWaiting", "pedestalTrip", "shelvesSold", "shelfPaid", "ageSeen", "triforceEnding", "looksStray"];
const OLD = { seedOf: { seed: identityOf(SEED) } };

/** `slot2`: what slot 2 has of the mod's. The game never saved it in the fake game, so its places are as they are at its
 *  load: a save with places taken and no record of ours, or another seed's. `dp`: the seed's drops, the tests' own left out. */
async function start(game: FakeGame, slot2: Record<string, unknown> = OLD, dp?: (item: (name: string) => number, file: number) => unknown, more?: (b: PlanBuilder) => void): Promise<void> {
  keepSeed(game, SEED, (b) => {
    more?.(b);
    const file = b.file(`Banc/${FOLDER}/${MAP}_Dynamic.bcett.byml.zs`);
    b.dp = {
      s: [[file, 0, 0, 0, SKULL], [file, 1, 1, 0, SKULL2]], k: [[b.item(HOOK), {}, []], [b.item(BOOM), {}, []]],
      l: [[0, b.item(HAMMER)]], c: [[file, LOOK, 0]],
      w: [[BOSS, 1, b.item(ITEM), FOLDER, [0, 0, 0]], [LOOK, 0, b.item(HAMMER), FOLDER, [0, 0, 0]]],
    } as never;
    if (dp) b.dp = dp((name) => b.item(name), file) as never;
  });
  game.seedStorage("save", OLD as never, { slot: 0 });
  game.seedStorage("save", slot2 as never, { slot: 2 });
  await game.start();
  await game.frames(SAID);
  game.loadSlot(0);
  await arrive(game);
  await game.frames(200);   // (the save's first list of what is paid: read once its marks are its own for sure, paidchecks.ts SETTLE)
}
async function arrive(game: FakeGame, quarters = 12): Promise<void> {
  game.setState({ mode: "loading" }); await game.frames(20);
  game.setPlayer({ life: quarters, maxLife: quarters, position: { x: 0, y: 0, z: 0 } });
  game.enterMap(MAP).setState({ mode: "play" });
  await game.frames(120);
}
/** Back to a slot's last save: from play as a death's Try Again does, or by way of the title. */
async function load(game: FakeGame, slot = 0, quarters = 16, title = false): Promise<void> {
  if (title) { game.toTitle(); await game.frames(30); }
  game.loadSlot(slot);
  await arrive(game, quarters);
  await game.frames(SOON);
}
const paidFor = (game: FakeGame, key: string): string[] => game.grants.filter((g) => g.key === key).map((g) => g.item);
const words = (game: FakeGame): string => game.logs.map((l) => l.text).filter((t) => /^(swaps|pick-ups|looks|save seed)/.test(t)).join(" / ");

const orders: Tests = {};
// Ammunition in the place of a boss's heart, of a lying Piece of Heart that has no look, of the sun's shot, of Ruto's Letter:
// swaps.ts pays those, and it did not ask for the bag as pickswap.ts does (bug 1258).
const BLUE = "TBox_Rupee_Blue", PIECE_AT = "00000000000000e1", SUN_AT = "00000000000000e2", LETTER_AT = "00000000000000e3";
for (const [ammo, bag, other] of [["TBox_ArrowBundle_Large", "Item_Quiver_Small", "Item_BombBag_Small"], ["Item_BombBundle_Small", "Item_BombBag_Large", "Item_Quiver_Small"],
  ["Item_DekuSeed", "Item_BulletBag_Medium", "Item_Quiver_Large"]] as const) for (const [place, own, id] of [["a boss's container", 1, BOSS], ["a lying piece", 0, PIECE_AT], ["the sun's shot", 2, SUN_AT], ["Ruto's Letter", 3, LETTER_AT]] as const) {
  const key = `swap:${SEED}:${id}`;
  const begin = async (game: FakeGame): Promise<void> => {
    await start(game, OLD, (item, file) => ({ s: [], k: [], l: [], c: [], w: [[id, own, item(ammo), FOLDER, [0, 0, 0]]] }));
    for (const s of ["Small", "Medium", "Large"]) for (const b of ["Item_Quiver_", "Item_BombBag_", "Item_BulletBag_"]) game.setHeld(b + s, 0);
    game.setHeld(other, 1);
    await game.frames(20);
  };
  const take = (game: FakeGame): void => {
    // (the game tells of no take of the sun's or the letter's: swaps.ts sees its item come into the pouch there)
    if (own === 2 || own === 3) { game.setHeld(own === 2 ? "Item_Arrow_Fire" : "Item_Bottle_Letter", 1); return; }
    game.checkPlace(id, { map: MAP });
    const most = game.player()!.maxLife!;
    if (own === 1) game.setPlayer({ life: most + 4, maxLife: most + 4 }); else game.setHeld("Obj_Heart_Piece", 1);
  };
  orders[`bug 1258: ${ammo} in the place of ${place}: with no bag for it a blue rupee by its key, once, whatever is loaded; and said`] = {
    fake: true, run: async (game, assert) => {
      await begin(game);
      take(game); await game.frames(3);
      game.saveGame(0); await game.frames(SOON);   // (saved while it waits, then paid in play: each load below is of that save)
      assert.deepEqual(paidFor(game, key), [BLUE], words(game));
      assert.deepEqual(game.logs.map((l) => l.text).filter((t) => t.startsWith("swaps: banner")), ['swaps: banner "You got a blue rupee!"']);
      await load(game);
      await load(game, 0, 16, true);
      assert.deepEqual([...new Set(paidFor(game, key))], [BLUE], words(game));
      assert.equal(game.grants.filter((g) => g.key === key && g.state === "given").length, 1, "one in this save");
      // (a bag found since changes nothing: the place is paid)
      game.setHeld(bag, 1); game.saveGame(0); await game.frames(3);
      await load(game);
      assert.equal(paidFor(game, key).includes(ammo), false, words(game));
    },
  };
  orders[`bug 1258: ${ammo} in the place of ${place}: with a bag of any size itself`] = {
    fake: true, run: async (game, assert) => {
      await begin(game);
      game.setHeld(bag, 1);
      take(game); await game.frames(SOON);
      assert.deepEqual(paidFor(game, key), [ammo], words(game));
    },
  };
}
for (const [name, k] of Object.entries(KINDS)) {
  orders[`waiting takes: ${name}: saved while its item waits, then left: paid at the next load, once`] = {
    fake: true, run: async (game, assert) => {
      await start(game);
      k.take(game); await game.frames(3);
      game.saveGame(0); await game.frames(2);
      assert.deepEqual(paidFor(game, k.key), [], "left before its item was asked for");
      await load(game);
      assert.deepEqual(paidFor(game, k.key), [k.item], words(game));
      await load(game);
      await load(game, 0, 16, true);
      assert.deepEqual(paidFor(game, k.key), [k.item], "the same save loaded again and again: once");
      game.saveGame(0); await game.frames(3);
      await load(game);
      assert.deepEqual(paidFor(game, k.key), [k.item], "and once it is saved paid");
      assert.deepEqual(game.faults, []);
    },
  };
  orders[`waiting takes: ${name}: saved in the very moment of the take: found at the load and paid once`] = {
    fake: true, run: async (game, assert) => {
      await start(game);
      k.take(game); game.saveGame(0);
      await game.frames(4);
      assert.equal(JSON.stringify(game.storedData("save", 0)).includes(k.id), false, "Longshot's copy was made before the take was told");
      await load(game);
      assert.deepEqual(paidFor(game, k.key), [k.item], words(game));
      await load(game, 0, 16, true);
      await load(game);
      assert.deepEqual(paidFor(game, k.key), [k.item], "once");
      assert.deepEqual(game.faults, []);
    },
  };
  orders[`waiting takes: ${name}: that save played on, paid, then a death takes it back to it: the item is not asked for twice`] = {
    fake: true, run: async (game, assert) => {
      await start(game);
      k.take(game); game.saveGame(0);
      await game.frames(SOON);
      assert.deepEqual(paidFor(game, k.key), [k.item], words(game));
      await load(game);
      assert.deepEqual(paidFor(game, k.key), [k.item], words(game));
      assert.deepEqual(game.faults, []);
    },
  };
  orders[`waiting takes: ${name}: taken after the last save: an older save gives nothing until it is taken again`] = {
    fake: true, run: async (game, assert) => {
      await start(game);
      game.saveGame(0); await game.frames(3);
      k.take(game); await game.frames(3);
      await load(game, 0, 12);
      assert.deepEqual(paidFor(game, k.key), [], words(game));
      k.take(game); await game.frames(SOON);
      assert.deepEqual(paidFor(game, k.key), [k.item], words(game));
    },
  };
  orders[`waiting takes: ${name}: waiting in one slot, nothing is given into another; back in its own it is`] = {
    fake: true, run: async (game, assert) => {
      await start(game);
      game.saveGame(1); await game.frames(3);   // (slot 1: nothing taken)
      game.loadSlot(0); await arrive(game);
      k.take(game); await game.frames(3);
      game.saveGame(0); await game.frames(2);
      await load(game, 1, 12);
      assert.deepEqual(paidFor(game, k.key), [], "slot 1 did not take it");
      await load(game, 0);
      assert.deepEqual(paidFor(game, k.key), [k.item], words(game));
    },
  };
  orders[`waiting takes: ${name}: a save from before this, the place done in it, loads as before: nothing given, and it is written down`] = {
    fake: true, run: async (game, assert) => {
      await start(game);
      // (the places done and nothing of the new records: what an older mod's save looks like)
      game.checkPlace(k.id, { map: MAP });
      const before = game.grants.length;
      await load(game, 2);
      assert.deepEqual(paidFor(game, k.key), [], words(game));
      assert.equal(game.grants.length, before);
      game.saveGame(2); await game.frames(3);
      assert.equal(JSON.stringify(game.storedData("save", 2)).includes(k.id), true, "known as paid from now on");
      await load(game, 2);
      assert.deepEqual(paidFor(game, k.key), []);
    },
  };
}

// ---- a gift left in the save slot it was asked in (bug 912) ----
// Longshot gives a mod's gift only while the slot it is tied to is played. One asked for before the load stays with the
// slot loaded, and is held for some seconds (10 to 12 s after a load; here the bag takes none of it for a while, which
// holds it in the same queue); an autosave in that time goes to another slot, and play goes on there.
const LEFT: Record<string, { take(game: FakeGame): void; item: string; key: string }> = {
  "a Gold Skulltula": KINDS["a Gold Skulltula"]!, "a piece's look": KINDS["a piece's look"]!,
};
const rows = (game: FakeGame, key: string): string[] => game.grants.filter((g) => g.key === key).map((g) => `${g.item} ${g.state} in ${g.slot}`).sort();
/** Every arrival of `item` in the bag, counted. (The fake game's bag is one for all its slots: only what comes counts.) */
function arrivals(item: string): () => number {
  let n = 0;
  granted.on((e) => { if (e.item === item && e.mod) n += e.count; });
  return () => n;
}
/** The gift asked for in slot 0 is still on its way there, the play in slot 0 being one loaded; how many came since. `noted`: that save was made
 *  when the mod had asked already, so nothing is asked at its load; else its place is done there and nothing more. */
async function onItsWay(game: FakeGame, assert: Assert, k: typeof LEFT[string], noted: boolean): Promise<() => number> {
  await start(game);
  const came = arrivals(k.item);
  game.setNoRoom(k.item);
  k.take(game);
  if (!noted) game.saveGame(0);
  await game.frames(SOON);
  if (noted) { game.saveGame(0); await game.frames(3); }
  await load(game);
  assert.deepEqual(rows(game, k.key), [`${k.item} queued in 0`], words(game));
  return came;
}
const left: Tests = {};
for (const [name, k] of Object.entries(LEFT)) for (const noted of [false, true]) {
  const how = `${name}, ${noted ? "saved once its item was asked for" : "saved at its take"}`;
  left[`left gift: ${how}: loaded, and the next autosave goes to another slot before the item came: it comes there, once`] = {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const came = await onItsWay(game, assert, k, noted);
      game.saveGame(1); await game.frames(5);
      game.setNoRoom(k.item, false);
      await game.frames(SOON);
      assert.equal(came(), 1, `in the save played on: ${rows(game, k.key).join(", ")} / ${words(game)}`);
      game.saveGame(2); await game.frames(SOON);
      game.saveGame(1); await game.frames(SOON);
      assert.equal(came(), 1, `its slot changed twice more, the item there: ${rows(game, k.key).join(", ")}`);
      await load(game, 1);
      assert.equal(came(), 1, "that save has it");
      // (the old slot's own game never had it: it comes there too, once, and to no other)
      await load(game, 0);
      assert.equal(came(), 2, rows(game, k.key).join(", "));
      game.saveGame(3); await game.frames(SOON);
      game.saveGame(0); await game.frames(SOON);
      assert.equal(came(), 2, rows(game, k.key).join(", "));
      assert.deepEqual(game.faults, []);
    },
  };
  left[`left gift: ${how}: the slot changes twice before the item came: it comes in the last one, once`] = {
    fake: true, run: async (game, assert) => {
      const came = await onItsWay(game, assert, k, noted);
      game.saveGame(1); await game.frames(40);
      game.saveGame(2); await game.frames(40);
      game.setNoRoom(k.item, false);
      await game.frames(SOON);
      assert.equal(came(), 1, `${rows(game, k.key).join(", ")} / ${words(game)}`);
      game.saveGame(3); await game.frames(SOON);
      await load(game, 3);
      assert.equal(came(), 1, rows(game, k.key).join(", "));
    },
  };
  left[`left gift: ${how}: left again at once in the new slot, before the item came: it comes at that slot's load, once`] = {
    fake: true, run: async (game, assert) => {
      const came = await onItsWay(game, assert, k, noted);
      game.saveGame(1);
      await load(game, 1);
      game.setNoRoom(k.item, false);
      await game.frames(SOON);
      assert.equal(came(), 1, `${rows(game, k.key).join(", ")} / ${words(game)}`);
    },
  };
  left[`left gift: ${how}: the item came just before the slot changed: nothing more is given`] = {
    fake: true, run: async (game, assert) => {
      const came = await onItsWay(game, assert, k, noted);
      game.setNoRoom(k.item, false);
      for (let i = 0; i < SOON && !came(); i++) await game.frames(1);
      assert.equal(came(), 1);
      game.saveGame(1); await game.frames(SOON);
      game.saveGame(2); await game.frames(SOON);
      await load(game, 2);
      assert.equal(came(), 1, rows(game, k.key).join(", "));
    },
  };
}
for (const [name, k] of Object.entries(LEFT)) left[`left gift: ${name}: its item came with no load between: a save into another slot gives nothing, and no note stays`] = {
  fake: true, run: async (game, assert) => {
    await start(game);
    const came = arrivals(k.item);
    k.take(game); await game.frames(SOON);
    assert.equal(came(), 1, words(game));
    game.saveGame(1); await game.frames(SOON);
    game.saveGame(2); await game.frames(SOON);
    assert.equal(came(), 1, words(game));
    assert.deepEqual(rows(game, k.key).filter((r) => r.endsWith("in 2")), [`${k.item} saved in 2`]);
    assert.deepEqual((game.storedData("save", 2)?.giftsOnWay as { v?: unknown } | undefined)?.v ?? [], []);
  },
};

for (const [name, k] of Object.entries(LEFT)) {
  left[`left gift: ${name}: the other slot's older file had the item: written over by a play still without it, it comes there`] = {
    fake: true, run: async (game, assert) => {
      await start(game);
      const came = arrivals(k.item);
      k.take(game); game.saveGame(2);
      await game.frames(SOON);
      game.saveGame(1); await game.frames(5);
      assert.equal(came(), 1, words(game));
      game.setNoRoom(k.item);
      game.setHeld(k.item, 0);   // (that save's own bag)
      await load(game, 2);
      game.saveGame(1); await game.frames(5);
      game.setNoRoom(k.item, false); await game.frames(SOON);
      assert.equal(came(), 2, `once in each play: ${rows(game, k.key).join(", ")}`);
      game.saveGame(3); await game.frames(SOON);
      assert.equal(came(), 2, rows(game, k.key).join(", "));
    },
  };
  left[`left gift: ${name}: no load at all, its item kept back while the slot changes: it comes in the slot played on, once`] = {
    fake: true, run: async (game, assert) => {
      await start(game);
      const came = arrivals(k.item);
      game.setNoRoom(k.item);
      k.take(game); await game.frames(SOON);
      game.saveGame(1); await game.frames(5);
      game.setNoRoom(k.item, false); await game.frames(SOON);
      assert.equal(came(), 1, rows(game, k.key).join(", "));
      game.saveGame(2); await game.frames(SOON);
      assert.equal(came(), 1, rows(game, k.key).join(", "));
    },
  };
}

left["left gift: two steps of one upgrade, both on their way when the slot changes: Link ends two steps up, no more"] = {
  fake: true, run: async (game, assert) => {
    const LONG = "Item_Longshot";
    await start(game, OLD, (item, file) => ({ s: [[file, 0, 0, 0, SKULL], [file, 1, 1, 0, SKULL2]], k: [[item(HOOK), {}, []], [item(HOOK), {}, []]], l: [], c: [], w: [] }));
    const longs = arrivals(LONG);
    game.setNoRoom(HOOK); game.setNoRoom(LONG);
    game.checkPlace(SKULL, { map: MAP }); game.takeItem(pickupGameName(0), 1, "pickedUp");
    game.checkPlace(SKULL2, { map: MAP }); game.takeItem(pickupGameName(1), 1, "pickedUp");
    game.saveGame(0);
    await game.frames(SOON);
    await load(game);
    game.saveGame(1); await game.frames(5);
    game.setNoRoom(HOOK, false); game.setNoRoom(LONG, false);
    await game.frames(3 * SOON);
    // (as in a slot that never changed: the steps lost between two finds given together are progressive.ts's to put right)
    const all = (): string => game.grants.map((g) => `${g.key} ${g.item} ${g.state} in ${g.slot}`).join(", ") + " / " + words(game);
    for (const id of [SKULL, SKULL2]) assert.equal(rows(game, `skull:${SEED}:${id}`).filter((r) => r.endsWith("in 1")).length, 1, all());
    assert.equal(longs(), 1, all());
    game.saveGame(2); await game.frames(SOON);
    assert.equal(longs(), 1, all());
  },
};

// (the note of the upgrade chests not settled, progressive.ts, bug 906: a chest open in the save loaded, whose step never came)
const BAGS = ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"];
for (const asked of [false, true])
  left[`left gift: a Gold Skulltula's Bomb Bag left in the old slot beside an upgrade chest still owed its step, ${asked ? "asked for and left there too" : "not asked for yet"}: Link ends two steps up, each paid once`] = {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const chest = "00000000000000b9", skull = `skull:${SEED}:${SKULL}`, net = `progressive:${SEED}:${chest}`;
      await start(game, OLD, (item, file) => ({ s: [[file, 0, 0, 0, SKULL]], k: [[item(BAGS[1]!), {}, []]], l: [], c: [], w: [] }),
        (b) => b.chest(`Banc/${FOLDER}/${MAP}_Dynamic.bcett.byml.zs`, chest, BAGS[1]!, "TBox_Rupee_Red"));
      await game.frames(500);
      const bag = (): number[] => BAGS.map((i) => (held(i) ?? 0) > 0 ? 1 : 0);
      const hold = (on: boolean): void => { for (const i of BAGS) game.setNoRoom(i, on); };
      const all = (): string => `${bag()} ${game.grants.map((g) => `${g.key} ${g.item} ${g.state} in ${g.slot}`).join(", ")} / ${game.logs.map((l) => l.text).filter((t) => /^(gifts|progressive|pick-ups)/.test(t)).filter((t) => !/ an event's /.test(t)).slice(-14).join(" / ")}`;
      const paid = (key: string, slot: number): number => game.grants.filter((g) => g.key === key && g.slot === slot && g.state !== "queued").length;
      const open = (): void => { game.checkPlace(chest, { map: MAP }).setFlag(chestFlag({ name: "chest", id: chest })!, 1, { kind: "bool" }); };
      const take = (): void => { game.checkPlace(SKULL, { map: MAP }); game.takeItem(pickupGameName(0), 1, "pickedUp"); };
      hold(true);
      take(); await game.waitFor(() => rows(game, skull).length > 0, 300);
      open(); await game.frames(asked ? 700 : 5);
      game.saveGame(0); await game.frames(3);
      if (game.storedData("save", 0)?.upgradesUnpaid === undefined) game.skip("this build keeps no note of the upgrade chests not settled (bug 906)");
      assert.deepEqual([rows(game, skull).length, rows(game, net).length], [1, asked ? 1 : 0], all());
      await load(game);
      game.saveGame(1); await game.frames(5);
      hold(false); await game.frames(1500);
      assert.deepEqual([paid(skull, 1), paid(net, 1)], [1, 1], all());
      // (the Skulltula's comes first and is counted as a find, so the chest's is asked for as the next bag, bug 906: no step is
      //  lost between them, and none is given anew after a save and a load: a Large bag would be one too many)
      for (const slot of [2, 3]) {
        game.saveGame(slot); await game.frames(SOON);
        game.loadSlot(slot); await arrive(game); await game.frames(1500);
        assert.deepEqual(bag(), [1, 1, 0], all());
        assert.deepEqual([paid(skull, slot), paid(net, slot), paid(`again:${skull}`, slot)], [1, 1, 0], all());
        assert.deepEqual(BAGS.map((i) => game.grants.filter((g) => g.item === i && g.slot === slot && g.state !== "queued").length), [1, 1, 0], all());
      }
      assert.deepEqual(game.faults, []);
    },
  };

// (the other askers by the same road: swaps.ts, pedestal.ts, keyplay.ts, holders.ts)
const RING_KEY = "Item_Dungeon_SmallKey_ForestTemple", BOSS_KEY = "Item_Dungeon_BossKey_FireTemple", CHEST = "00000000000000b7", RING = "00000000000000b8";
const dungeonFlags = (game: FakeGame): void => {
  for (const d of ["ForestTemple", "FireTemple"]) {
    for (const n of ["SmallKeyNum", "SmallKeyTotalNum"]) game.setFlag(`DungeonInfo.${d}.${n}`, 0, { kind: "int" });
    for (const b of ["IsGetBossKey", "IsGetMap", "IsGetCompass"]) game.setFlag(`DungeonInfo.${d}.${b}`, 0, { kind: "bool" });
  }
};
const withKeys = { scene: true, before: dungeonFlags, more: (b: PlanBuilder): void => { b.dk = { n: [[CHEST, BOSS_KEY, "c"], [RING, RING_KEY, "c"]], r: [["ForestTemple", 5]] }; } };
/** `noted`: whether the save can be one made before the asking too (else: made once it was asked for alone; a take in the
 *  very moment of a save has no note of the game's or ours there). `scene`: a dungeon's item is no bag's, so it is held
 *  back by a scene: Longshot gives in play alone. */
const OTHERS: Record<string, { item: string; key: string; early: boolean; scene?: boolean; before?(game: FakeGame): void; more?(b: PlanBuilder): void; take(game: FakeGame): void | Promise<void> }> = {
  "a boss's container (or a lying piece with no look)": { ...KINDS["a boss's container"]!, early: true },
  "the pedestal's item": { item: BOOM, key: `pedestal:${SEED}`, early: true, more: (b) => { b.pd = BOOM; }, take: async (g) => {
    for (const [map, age] of [["Market_Child_Field", "child"], ["Market_Adult_Field", "adult"]] as const) {
      g.setState({ mode: "loading" }); await g.frames(5);
      g.enterMap(map, { age }); await g.frames(3);
    }
  } },
  "a key chest showing our model": { item: BOSS_KEY, key: `chest:${SEED}:${CHEST}`, early: true, ...withKeys, take: (g) => { g.setFlag(chestFlag({ name: "chest", id: CHEST })!, 1, { kind: "bool" }); } },
  "a key ring's other keys": { item: RING_KEY, key: `ring:${SEED}:${RING_KEY}`, early: false, ...withKeys, take: (g) => { g.takeItem(RING_KEY, 1, "event"); } },
  "a first quiver": { item: "Item_Quiver_Small", key: `holder:${SEED}:Item_Quiver_Small`, early: false, take: (g) => { g.setHeld("Item_Range_Bow", 1); } },
};
for (const [name, k] of Object.entries(OTHERS)) for (const noted of k.early ? [false, true] : [true])
  left[`left gift: ${name}, ${noted ? "saved once its item was asked for" : "saved at its take"}: loaded, and the next autosave goes to another slot before the item came: it comes there, once`] = {
    fake: true, timeout: 20000, run: async (game, assert) => {
      k.before?.(game);
      await start(game, OLD, undefined, k.more);
      let came = 0;
      granted.on((e) => { if (e.item === k.item && e.mod) came++; });
      const all = (): string => `${rows(game, k.key).join(", ")} / ${game.logs.map((l) => l.text).filter((t) => /^(gifts|pedestal|keys|holders|swaps)/.test(t)).slice(-14).join(" / ")}`;
      const count = (slot: number): number | undefined => game.grants.find((g) => g.key === k.key && g.slot === slot)?.count;
      const hold = (on: boolean): void => { if (k.scene) game.setState({ mode: on ? "movie" : "play" }); else game.setNoRoom(k.item, on); };
      hold(true);
      await k.take(game);
      if (!noted) game.saveGame(0);
      await game.frames(SOON);
      if (noted) { game.saveGame(0); await game.frames(3); }
      if (k.scene) { game.loadSlot(0); hold(true); await game.frames(SOON); } else await load(game);
      assert.deepEqual(rows(game, k.key), [`${k.item} queued in 0`], all());
      const asked = count(0);
      game.saveGame(1); await game.frames(5);
      hold(false); await game.frames(SOON);
      assert.equal(came, 1, all());
      assert.equal(count(1), asked, "as many as were asked for first");
      game.saveGame(2); await game.frames(SOON);
      await load(game, 2);
      assert.equal(came, 1, all());
      await load(game, 0);
      assert.equal(came, 2, `the old slot's own game: once there too: ${all()}`);
      game.saveGame(1); await game.frames(SOON);
      assert.equal(came, 2, all());
      assert.deepEqual(game.faults, []);
    },
  };

// ---- a lower step asked for again after a bigger one came: the pouch holds each size beside the others ----
// The autosaves going round: the old slot, where the first asking still waits, is saved over by the play that has the gift.
// (Longshot's items.rs, Copied, Committed and bind: the waiting row meets its own key there and goes. The fake game runs that same code)
for (const way of ["came", "came and saved", "still waiting"] as const) for (const noted of [false, true])
  left[`left gift: round trip: ${way} in slot 1, ${noted ? "noted" : "not noted"} in slot 0, then saved back into slot 0: once, also loaded there`] = {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const k = LEFT["a Gold Skulltula"]!;
      const came = await onItsWay(game, assert, k, noted);
      game.saveGame(1); await game.frames(60);
      assert.deepEqual(rows(game, k.key), [`${k.item} queued in 0`, `${k.item} queued in 1`], "asked for again beside the old one");
      if (way !== "still waiting") {
        game.setNoRoom(k.item, false); await game.frames(SOON);
        assert.deepEqual([came(), rows(game, k.key)], [1, [`${k.item} given in 1`, `${k.item} queued in 0`]]);
        if (way === "came and saved") { game.saveGame(1); await game.frames(5); }
      }
      game.saveGame(0); await game.frames(5);
      assert.equal(rows(game, k.key).filter((r) => r.endsWith("in 0")).length, 1, `one row there: ${rows(game, k.key).join(", ")}`);
      game.setNoRoom(k.item, false); await game.frames(2 * SOON);
      assert.equal(came(), 1, `saved back: ${rows(game, k.key).join(", ")} / ${words(game)}`);
      game.saveGame(0); await game.frames(5);
      await load(game, 0); await game.frames(SOON);
      assert.equal(came(), 1, `loaded: ${rows(game, k.key).join(", ")} / ${words(game)}`);
      assert.deepEqual(game.faults, []);
    },
  };
// (a note is marked as forgotten where no slot is known at the load: it must not be at a real one, or nothing is asked for again)
left["left gift: at a load save.slot() is the slot loaded already, and no note is marked: from play, the title, and with a save in the same frame"] = {
  fake: true, timeout: 20000, run: async (game, assert) => {
    const k = LEFT["a Gold Skulltula"]!;
    const came = await onItsWay(game, assert, k, true);
    const told: unknown[] = [];
    save.loaded.on((e) => { told.push([e.slot, save.slot()]); });
    const notes = (): string => JSON.stringify((game.storedData("save") as Record<string, unknown> | null)?.giftsOnWay ?? null);
    for (const title of [false, true]) {
      told.length = 0;
      await load(game, 0, 16, title);
      assert.deepEqual(told.at(-1), [0, 0], `title ${title}: ${JSON.stringify(told)}`);
      assert.ok(notes().includes(k.key) && !notes().includes("was"), `title ${title}: ${notes()}`);
    }
    told.length = 0;
    game.loadSlot(0); game.saveGame(1); await arrive(game);
    assert.deepEqual(told, [[0, 1]], "the event's is the older one");
    assert.ok(notes().includes(k.key) && !notes().includes("was"), notes());
    game.setNoRoom(k.item, false); await game.frames(2 * SOON);
    assert.equal(came(), 1, `asked for again in slot 1: ${rows(game, k.key).join(", ")}`);
    assert.deepEqual(game.faults, []);
  },
};
left["left gift: a first quiver left in the old slot, a bigger one found before it is asked for again: no quiver more"] = {
  fake: true, run: async (game, assert) => {
    const SMALL = "Item_Quiver_Small", MID = "Item_Quiver_Medium", key = `holder:${SEED}:${SMALL}`;
    await start(game);
    game.setNoRoom(SMALL); game.setHeld("Item_Range_Bow", 1); await game.frames(SOON);
    game.saveGame(0); await game.frames(3);
    await load(game);
    assert.deepEqual(rows(game, key), [`${SMALL} queued in 0`]);
    game.setHeld(MID, 1);
    game.saveGame(1); await game.frames(5); game.setNoRoom(SMALL, false); await game.frames(2 * SOON);
    assert.deepEqual([held(MID), held(SMALL) ?? 0], [1, 0], rows(game, key).join(", "));
    await load(game, 1);
    assert.deepEqual([held(MID), held(SMALL) ?? 0], [1, 0], rows(game, key).join(", "));
    assert.deepEqual(game.faults, []);
  },
};
left["left gift: a find's Small Bomb Bag left in the old slot, the Medium one got before it is asked for again: one of each"] = {
  fake: true, run: async (game, assert) => {
    const SMALL = "Item_BombBag_Small", MID = "Item_BombBag_Medium", key = `skull:${SEED}:${SKULL}`;
    await start(game, OLD, (item, file) => ({ s: [[file, 0, 0, 0, SKULL]], k: [[item(SMALL), {}, []]], l: [], c: [], w: [] }));
    game.setNoRoom(SMALL); game.checkPlace(SKULL, { map: MAP }); game.takeItem(pickupGameName(0), 1, "pickedUp");
    await game.waitFor(() => rows(game, key).length > 0, 300);
    game.saveGame(0); await game.frames(3);
    await load(game);
    game.setHeld(MID, 1);
    game.saveGame(1); await game.frames(5); game.setNoRoom(SMALL, false); await game.frames(3 * SOON);
    assert.deepEqual([held(MID), held(SMALL)], [1, 1], rows(game, key).join(", "));
    game.saveGame(1); await game.frames(5); await load(game, 1); await game.frames(SOON);
    assert.deepEqual([held(MID), held(SMALL)], [1, 1], rows(game, key).join(", "));
    assert.deepEqual(game.faults, []);
  },
};

// ---- a gift refused (bugs 833, 930): its place is noted as paid all the same, so the gift itself is asked for again ----
for (const [name, k] of Object.entries(OTHERS)) if (!["a first quiver"].includes(name)) for (const saved of [false, true])
  left[`refused gift: ${name}${saved ? ", then saved and loaded" : ""}: it is asked for again by its key and comes, once`] = {
    fake: true, timeout: 20000, run: async (game, assert) => {
      k.before?.(game);
      await start(game, OLD, undefined, k.more);
      let came = 0;
      granted.on((e) => { if (e.item === k.item && e.mod) came++; });
      const all = (): string => `${rows(game, k.key).join(", ")} / ${game.logs.map((l) => l.text).filter((t) => /^(gifts|pedestal|keys|holders|swaps)/.test(t)).slice(-14).join(" / ")}`;
      game.revoke("items.grant");
      await k.take(game); await game.frames(SOON);
      assert.deepEqual([came, rows(game, k.key)], [0, []], `refused: ${all()}`);
      if (saved) { game.saveGame(0); await game.frames(5); }
      game.grant("items.grant");
      if (saved) await load(game);
      await game.frames(700);
      assert.equal(came, 1, all());
      game.saveGame(1); await game.frames(SOON);
      await load(game, 1); await game.frames(700);
      assert.equal(came, 1, all());
    },
  };

// ---- bug 988: the mod's own gate, and a standstill, beside a gift refused ----
for (const [where, shut] of [
  ["in a boss dream", async (g: FakeGame, on: boolean): Promise<void> => { g.enterMap(on ? "GohmaStage" : MAP); await g.frames(2); }],
  ["while play is held", async (g: FakeGame, on: boolean): Promise<void> => { g.setSetting("seed", on ? 4242 : SEED); await g.frames(5); }],
] as const) left[`left gift: refused, then a minute ${where}: it is not asked for there, no try is used up, and it comes after it, once`] = {
  fake: true, timeout: 20000, run: async (game, assert) => {
    const k = LEFT["a Gold Skulltula"]!;
    rowsOpen(game);
    await start(game);
    const came = arrivals(k.item);
    const asks = (): number => game.logs.filter((l) => /^gifts: .* was refused: asked for again/.test(l.text)).length;
    game.revoke("items.grant");
    k.take(game); await game.waitFor(() => game.logs.some((l) => l.text.includes(`${k.item} for `) && l.text.includes("not granted")), 400);
    await shut(game, true);
    const before = asks();
    await game.frames(3600);
    assert.equal(asks(), before, "asked for with the gate shut");
    assert.equal(came(), 0);
    game.grant("items.grant");
    await shut(game, false); game.setState({ mode: "play" }); await game.frames(700);
    assert.equal(came(), 1, `${rows(game, k.key).join(", ")} / ${game.logs.map((l) => l.text).filter((t) => /^(gifts|pick-ups|play hold)/.test(t)).slice(-12).join(" / ")}`);
  },
};
left["left gift: refused, then a standstill in which Longshot forgets the slot: it is still owed, and comes after the next save, once"] = {
  fake: true, timeout: 20000, run: async (game, assert) => {
    const k = LEFT["a Gold Skulltula"]!, chest = "00000000000000a1", open = `IsTreasureBoxOpen.${BigInt("0x" + chest)}`;
    game.setFlag(open, 1, { kind: "bool" });
    await start(game, OLD, undefined, (b) => { b.chest("Banc/TestMapA/TestMapA_Child_Dynamic.bcett.byml.zs", chest, "Item_TestOne", "Item_TestOne"); });
    await game.frames(600);
    const came = arrivals(k.item);
    const all = (): string => `${rows(game, k.key).join(", ")} / ${game.logs.map((l) => l.text).filter((t) => /^(gifts|pick-ups|standstill)/.test(t)).slice(-12).join(" / ")}`;
    game.revoke("items.grant");
    k.take(game); await game.waitFor(() => game.logs.some((l) => l.text.includes(`${k.item} for `) && l.text.includes("not granted")), 400);
    game.setState({ mode: "title", map: null }); await game.frames(1, { dt: 95 });
    game.setState({ mode: "play", map: MAP }); await game.frames(300);
    assert.ok(game.logs.some((l) => /^standstill: \d+ records of the save put back/.test(l.text)), all());
    assert.equal(save.slot(), null);
    game.grant("items.grant"); await game.frames(100);
    game.saveGame(0); await game.frames(700);
    assert.equal(came(), 1, all());
    // (each slot saved with the item in it: neither gives it again)
    game.saveGame(0); await game.frames(5); game.saveGame(1); await game.frames(SOON); await load(game, 1); await load(game, 0);
    assert.equal(came(), 1, all());
  },
};

// ---- two hearts close together (bug 796) ----
const HC = "Obj_Heart_Container", HP = "Obj_Heart_Piece", LIE = "00000000000000e1";
const SPOT = { container: BOSS, piece: LIE } as const;
type HeartSpot = keyof typeof SPOT;
/** Link's hearts as the game keeps them: a Heart Container or a fourth Piece of Heart that reaches the bag is made a heart
 *  by the game itself, a mod's too (seen in the game, bug 604). No heart past `top`: nobody has seen what the game does
 *  with a heart at 20, so a test that comes there is run both ways. */
class HeartPlay {
  /** what the seed gave, in pieces; Link starts with three hearts */
  seeds = 12;
  private saved = { max: 12, pieces: 0 };
  /** seed's hearts that nobody told of, since the last save: a load takes them away for good */
  private untold = 0;
  /** `tells`: Longshot tells of Heart Containers as of any item. Its items.md says it does not ("Not items here"); its
   *  source tells of every add to the bag, and one game run saw a boss's told. So both are played: with `tells` false
   *  neither the game's own nor the seed's is told. */
  constructor(readonly game: FakeGame, readonly top = 80, readonly tells = true) {}
  has(item: string): number { return held(item) ?? 0; }
  most(): number { return this.game.player()!.maxLife!; }
  /** hearts won that the game shows with its next frame (this fake game keeps the last write of a frame alone) */
  private due = 0;
  heart(): void { this.due++; }
  async frames(n: number): Promise<void> {
    for (let i = 0; i < n; i++) {
      await this.game.frames(1);
      while (this.has(HC) > 0) { this.game.setHeld(HC, this.has(HC) - 1); this.heart(); }
      while (this.has(HP) >= 4) { this.game.setHeld(HP, this.has(HP) - 4); this.heart(); }
      if (!this.due) continue;
      const m = Math.min(this.top, this.most() + 4 * this.due);
      this.due = 0;
      this.game.setPlayer({ life: m, maxLife: m });
    }
  }
  async begin(prize: string, lying = BOOM): Promise<void> {
    await start(this.game, OLD, (item, file) => ({ s: [[file, 0, 0, 0, SKULL]], k: [[item(prize), {}, []]], l: [], c: [],
      w: [[BOSS, 1, item(ITEM), FOLDER, [0, 0, 0]], [LIE, 0, item(lying), FOLDER, [0, 0, 0]]] }));
  }
  /** Link has these hearts, all of them the seed's, long ago. */
  async with(max: number, pieces = 0): Promise<void> {
    this.game.setHeld(HP, pieces).setPlayer({ life: max, maxLife: max });
    this.seeds = max + pieces;
    await this.frames(500);
  }
  /** The seed's heart taken at another spot (the mod gives it). */
  other(prize: string): void {
    if (prize === HC && !this.tells) { this.heart(); this.seeds += 4; this.untold += 4; return; }
    this.game.checkPlace(SKULL, { map: MAP }); this.game.takeItem(pickupGameName(0), 1, "pickedUp");
    this.seeds += prize === HC ? 4 : 1;
  }
  touch(spot: HeartSpot): void { this.game.checkPlace(SPOT[spot], { map: MAP }); }
  /** The game's own heart of the spot; `told`: by items.granted too, as in the game. */
  own(spot: HeartSpot, told = true): void {
    const item = spot === "container" ? HC : HP;
    if (told && (this.tells || item !== HC)) this.game.takeItem(item, 1, "pickedUp");
    else if (spot === "container") this.heart();
    else this.game.setHeld(HP, this.has(HP) + 1);
  }
  save(): void { this.game.saveGame(0); this.untold = 0; this.saved = { max: this.most(), pieces: this.has(HP) }; }
  async load(title = true): Promise<void> {
    const { max, pieces } = this.saved;
    this.seeds -= this.untold; this.untold = 0;
    if (title) { this.game.toTitle(); await this.game.frames(30); }
    this.game.loadSlot(0);
    this.game.setState({ mode: "loading" }); await this.game.frames(20);
    this.game.setHeld(HC, 0).setHeld(HP, pieces).setPlayer({ life: max, maxLife: max, position: { x: 0, y: 0, z: 0 } });
    this.game.enterMap(MAP).setState({ mode: "play" });
  }
  debt(): number { return Number((this.game.storedData("save")?.heartDebt as { v?: unknown } | undefined)?.v ?? 0); }
  /** All he has, less what he owes: what the seed gave him. */
  say(): string { return `most life ${this.most()}, ${this.has(HP)} pieces, ${this.debt()} owed: ${this.most() + this.has(HP) - this.debt()} for ${this.seeds} / ${words(this.game)}`; }
  right(assert: Assert, spot: HeartSpot): void {
    assert.deepEqual(paidFor(this.game, `swap:${SEED}:${SPOT[spot]}`), [spot === "container" ? ITEM : BOOM], `its item, once: ${this.say()}`);
    assert.equal(this.most() + this.has(HP) - this.debt(), this.seeds, this.say());
    assert.deepEqual(this.game.faults, []);
  }
}
const heartPlay = (name: string, run: (p: HeartPlay, assert: Assert) => Promise<void>, top?: number, both = true): Tests =>
  Object.fromEntries((both ? [true, false] : [true]).map((tells) => [`two hearts: ${name}${tells ? "" : " (no container told)"}`,
    { fake: true, timeout: 20000, run: (game: FakeGame, assert: Assert) => run(new HeartPlay(game, top, tells), assert) }])) as Tests;

/** The seven short plays of the hunt that found it, and what else can come between. */
const hearts: Tests = {
  ...heartPlay("a Heart Container from another spot, 2 s, a boss's heart", async (p, assert) => {
    await p.begin(HC);
    p.other(HC); await p.frames(120);
    p.touch("container"); p.own("container"); await p.frames(SOON);
    p.right(assert, "container");
    await p.frames(97 * 60);
    p.right(assert, "container");
  }),
  ...heartPlay("the same with 12 s between", async (p, assert) => {
    await p.begin(HC);
    p.other(HC); await p.frames(720);
    p.touch("container"); p.own("container"); await p.frames(SOON);
    p.right(assert, "container");
  }),
  ...Object.fromEntries([0, 20, 180].flatMap((gap) => Object.entries(heartPlay(`a boss's heart, ${gap} frames, a Heart Container from another spot`, async (p, assert) => {
    await p.begin(HC);
    p.touch("container"); p.own("container"); await p.frames(gap);
    p.other(HC); await p.frames(SOON);
    p.right(assert, "container");
  })))),
  ...heartPlay("the Piece that makes a heart from another spot, 2 s, a lying Piece", async (p, assert) => {
    await p.begin(HP); await p.with(12, 3);
    p.other(HP); await p.frames(120);
    p.touch("piece"); p.own("piece"); await p.frames(SOON);
    p.right(assert, "piece");
  }),
  ...heartPlay("a Heart Container from another spot, 2 s, the lying Piece that makes a heart", async (p, assert) => {
    await p.begin(HC); await p.with(12, 3);
    p.other(HC); await p.frames(120);
    p.touch("piece"); p.own("piece"); await p.frames(SOON);
    p.right(assert, "piece");
  }),
  ...heartPlay("the lying Piece that makes a heart, then at once a Piece from another spot", async (p, assert) => {
    await p.begin(HP); await p.with(12, 3);
    p.touch("piece"); p.own("piece"); await p.frames(10);
    p.other(HP); await p.frames(SOON);
    p.right(assert, "piece");
  }),
  ...heartPlay("a Heart Container from another spot, 2 s, a boss's heart, saved at once, the title, loaded", async (p, assert) => {
    await p.begin(HC);
    p.other(HC); await p.frames(120);
    p.touch("container"); p.own("container"); await p.frames(3);
    p.save(); await p.frames(2);
    await p.load(); await p.frames(SOON);
    p.right(assert, "container");
    await p.load(false); await p.frames(SOON);
    p.right(assert, "container");
  }),
  // (told or not, the game's own heart may come a moment after the place is told: the other's is not taken for it)
  ...Object.fromEntries((["container", "piece"] as const).flatMap((spot) => [HC, HP].flatMap((prize) => [true, false].flatMap((told) =>
    Object.entries(heartPlay(`${prize} from another spot, 2 s, a ${spot} whose own heart comes 1 s after it is touched (${told ? "told" : "not told"})`, async (p, assert) => {
      await p.begin(prize); await p.with(12, prize === HP ? 3 : 0);
      p.other(prize); await p.frames(120);
      p.touch(spot); await p.frames(60);
      p.own(spot, told); await p.frames(SOON);
      p.right(assert, spot);
    })))))),
  // (the save made between the touch and the game's own heart: there is none in it to take back, only the seed's)
  ...Object.fromEntries((["container", "piece"] as const).flatMap((spot) => [HC, HP].flatMap((prize) =>
    Object.entries(heartPlay(`${prize} from another spot, 2 s, a ${spot} saved before its own heart came, the title, loaded: the seed's heart is his`, async (p, assert) => {
      await p.begin(prize); await p.with(12, prize === HP ? 3 : 0);
      p.other(prize); await p.frames(120);
      p.touch(spot); await p.frames(3);
      p.save(); await p.frames(2);
      await p.load(); await p.frames(SOON);
      p.right(assert, spot);
    // (the seed's container told alone: untold, nobody can know it from the boss's own, and it is owed for as it always was.
    //  A grant of the mod's is told: Longshot answers "given" only for an add it saw)
    }, undefined, prize !== HC || spot === "piece"))))),
  // (Longshot gives again, at a load, what was given since that save: it comes while the spot still waits)
  ...Object.fromEntries((["container", "piece"] as const).flatMap((spot) => [HC, HP].flatMap((prize) =>
    Object.entries(heartPlay(`a ${spot} saved while its item waits, ${prize} from another spot after the save, loaded`, async (p, assert) => {
      await p.begin(prize); await p.with(12, prize === HP ? 3 : 0);
      p.touch(spot); p.own(spot); await p.frames(3);
      p.save(); await p.frames(2);
      p.other(prize); await p.frames(20);
      await p.load(false); await p.frames(SOON);
      p.right(assert, spot);
    }))))),
  // (the looks begin anew once a place is put right, and its item comes in those very frames: a heart told beside the first
  //  look is in it or not, nobody can say)
  ...Object.fromEntries([0, 4, 9, 14, 24, 60, 200].flatMap((gap) => Object.entries(heartPlay(`a lying Piece whose item is a Heart Container, ${gap} frames after it is given a boss's heart`, async (p, assert) => {
    await p.begin(HC, HC);
    p.touch("piece"); p.own("piece"); p.seeds += 4;
    for (let i = 0; i < SOON && p.game.grants.every((g) => g.state !== "given"); i++) await p.frames(1);
    await p.frames(gap);
    p.touch("container"); p.own("container"); await p.frames(SOON);
    p.right(assert, "container");
  })))),
  // (no two such places are nearer than 34 m: played for the sums' sake)
  ...Object.fromEntries((["container", "piece"] as const).flatMap((first) => [0, 3].flatMap((pieces) =>
    Object.entries(heartPlay(`a ${first} and the other heart's place 20 frames after it, with ${pieces} pieces`, async (p, assert) => {
      await p.begin(HC); await p.with(12, pieces);
      const second = first === "container" ? "piece" : "container";
      p.touch(first); p.own(first); await p.frames(20);
      p.touch(second); p.own(second); await p.frames(SOON);
      p.right(assert, first); p.right(assert, second);
    }))))),
  // (a boss's heart with 20 full hearts, and with the 20th come seconds before or after it: the game may stop at 20, or not)
  ...Object.fromEntries([80, 88].flatMap((top) => [
    ...Object.entries(heartPlay(`a boss's heart with 20 full hearts already (the game's top ${top / 4})`, async (p, assert) => {
      await p.begin(HC); await p.with(80);
      p.touch("container"); p.own("container"); await p.frames(SOON);
      p.right(assert, "container");
    }, top)),
    ...Object.entries(heartPlay(`the 20th heart from another spot, 2 s, a boss's heart (the game's top ${top / 4})`, async (p, assert) => {
      await p.begin(HC); await p.with(76);
      p.other(HC); await p.frames(120);
      p.touch("container"); p.own("container"); await p.frames(SOON);
      p.right(assert, "container");
    // (at the game's top the seed's own is the only heart that shows: known by its telling alone, as above)
    }, top, top > 80)),
  ])),
  "two hearts: pure: a gift's own Piece of Heart is known beside a heart from elsewhere, and a heart alone is not taken for it": (_game, assert) => {
    const P = (pieces: number, maxLife: number) => ({ pieces, maxLife, fire: 0, letter: 0 });
    assert.deepEqual(undoOf("giftPiece", P(3, 12), P(0, 20)), { owe: 1 }, "the seed's Heart Container and the flow's fourth piece");
    assert.equal(undoOf("giftPiece", P(3, 12), P(3, 16)), null, "the Heart Container alone");
    assert.equal(undoOf("giftPiece", P(0, 12), P(0, 16)), null);
    assert.equal(pieceCounted(P(0, 12), P(0, 16)), false, "a Heart Container is no piece: the seed's piece is still to be given");
    assert.equal(pieceCounted(P(3, 12), P(0, 20)), true);
  },
};

// ---- a save of the stable version, which keeps no list of what was put right ----
// A later save loaded from the pause menu has every place told that the play before had not done, as if Link had just made
// it, and its hearts come in some frames after the first look (Longshot's items.md, "Checks"; bug 696).
const BOSSES = [["00000000000000b1", FOLDER], ["00000000000000b2", "DodongosCavern"], ["00000000000000b3", "FireTemple"], ["00000000000000b4", "WaterTemple"]] as const;
const swapGrants = (game: FakeGame): string[] => game.grants.slice(paidBefore).filter((g) => g.key?.startsWith("swap:") && g.state === "given").map((g) => g.key!.split(":")[2]!);
/** the grants made before the play that is looked at */
let paidBefore = 0;
/** Slot 2: a stable's save with the first `done` bosses' hearts, their debt noted, and nothing else; slot 1 has none. */
async function stableSave(p: HeartPlay, done: number): Promise<void> {
  await start(p.game, { ...OLD, heartDebt: { seed: identityOf(SEED), v: 4 * done } },
    (item) => ({ s: [], k: [], l: [], c: [], w: BOSSES.map(([id, folder]) => [id, 1, item(ITEM), folder, [0, 0, 0]]) }));
  await given(p, BOSSES.slice(0, done).map(([id]) => id));
}
/** Slot 1 saved, then the items of `ids` given and slot 2 saved with their keys known, its records as a stable's; slot 1
 *  loaded. */
async function given(p: HeartPlay, ids: readonly string[]): Promise<void> {
  paidBefore = 0;
  const { game } = p, kept = game.storedData("save", 2)!;
  game.saveGame(1); await p.frames(5);
  // (asked for by the mod itself: Longshot knows a key in its slot, and a test's own grant makes none of the mod's known)
  const before = { pieces: null, maxLife: null, fire: null, letter: null };
  game.seedStorage("save", { ...kept, swapsWaiting: { seed: identityOf(SEED), v: ids.map((id) => ({ id, before })) } }, { slot: 2 });
  await load(game, 2);
  if (swapGrants(game).length !== ids.length) throw new Error("the items of that save were not given");
  game.saveGame(2); await p.frames(5);
  game.seedStorage("save", kept, { slot: 2 });
  game.loadSlot(1); game.setPlayer({ life: 12, maxLife: 12 }); await p.frames(60);
  paidBefore = game.grants.length;
}
/** Slot 2 loaded over that play: the marks `at` frames into play, the hearts `late` frames after them. */
async function laterSave(p: HeartPlay, done: number, map: string, at: number, late: number, apart = 0): Promise<void> {
  const { game } = p;
  game.loadSlot(2);
  game.setState({ mode: "loading" }); await p.frames(20);
  game.enterMap(map).setState({ mode: "play" });
  await p.frames(at);
  for (const [id] of BOSSES.slice(0, done)) { game.checkPlace(id, { map }); await p.frames(apart); }
  await p.frames(late);
  game.setPlayer({ life: 12 + 4 * done, maxLife: 12 + 4 * done });
}
const stable: Tests = {
  ...Object.fromEntries(([[40, 0], [40, 60], [1, 200], [170, 30], [400, 20]] as const).flatMap(([at, late]) => [0, 25].map((apart) =>
    [`stable save: an older slot, then a later one with three bosses done, told ${at} frames into play${apart ? ", one after another" : ""}, its hearts ${late} frames after: nothing owed, taken or given`, {
      fake: true, timeout: 20000, run: async (game: FakeGame, assert: Assert) => {
        const p = new HeartPlay(game);
        await stableSave(p, 3);
        await laterSave(p, 3, "Town_Child", at, late, apart);
        await p.frames(1200);
        assert.deepEqual([p.most(), p.has(HP), p.debt(), swapGrants(game)], [24, 0, 12, []], p.say());
        // (written down as put right: the same save loaded again tells nothing new, and a boss beaten then is a take)
        game.enterMap("WaterTemple_Boss"); game.checkPlace(BOSSES[3][0], { map: "WaterTemple_Boss" }); p.own("container");
        await p.frames(900);
        assert.deepEqual([p.most(), p.has(HP), p.debt(), swapGrants(game)], [28, 0, 16, [BOSSES[3][0]]], p.say());
        assert.deepEqual(game.faults, []);
      } }]))),
  "stable save: a later slot loaded in the very room of a boss done in it: nothing is owed": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const p = new HeartPlay(game);
      await stableSave(p, 3);
      await laterSave(p, 3, MAP, 40, 60);
      await p.frames(1200);
      assert.deepEqual([p.most(), p.has(HP), p.debt()], [24, 0, 12], p.say());
      assert.deepEqual(swapGrants(game), [], p.say());
    },
  },
  "stable save: a later slot with a lying Piece's place done and a Piece held: nothing is taken back or given": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const p = new HeartPlay(game);
      await p.begin(HC);
      await given(p, [LIE]);
      game.loadSlot(2); game.setState({ mode: "loading" }); await p.frames(20);
      game.enterMap("Town_Child").setState({ mode: "play" }); await p.frames(40);
      game.checkPlace(LIE, { map: "Town_Child" }); await p.frames(30);
      game.setHeld(HP, 1); await p.frames(1200);
      assert.deepEqual([p.most(), p.has(HP), p.debt(), swapGrants(game)], [12, 1, 0, []], p.say());
    },
  },
  "stable save: a boss's heart told only in the next map, long after a load, has its item, and nothing is owed for it": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const p = new HeartPlay(game);
      await stableSave(p, 0);
      await laterSave(p, 0, MAP, 900, 0);
      p.own("container"); await p.frames(1);
      game.enterMap("KokiriForest"); game.checkPlace(BOSS, { map: "KokiriForest" }); await p.frames(SOON);
      assert.deepEqual([p.most(), p.debt(), swapGrants(game)], [16, 0, [BOSS]], p.say());
    },
  },
  // (the game may mark a place a second or two after its take, and Link is in the next area by then)
  ...Object.fromEntries((["with a list", "without one"] as const).flatMap((how) => (["piece", "container"] as const).map((spot) =>
    [`stable save: a ${spot} taken by an exit two seconds after a load, told in the next area, ${how}: its item comes, and no heart or piece is lost`, {
      fake: true, timeout: 20000, run: async (game: FakeGame, assert: Assert) => {
        const p = new HeartPlay(game);
        await p.begin(HC);
        paidBefore = game.grants.length;
        game.seedStorage("save", { ...OLD, ...(how === "with a list" ? { swapsPaid: { seed: identityOf(SEED), v: [] } } : {}) } as never, { slot: 2 });
        game.loadSlot(2); game.setState({ mode: "loading" }); await p.frames(20);
        game.setHeld(HP, 0).setPlayer({ life: 12, maxLife: 12 }); game.enterMap(MAP).setState({ mode: "play" }); await p.frames(120);
        p.own(spot); await p.frames(20);
        game.setState({ mode: "loading" }); await p.frames(30);
        game.enterMap("KokiriForest").setState({ mode: "play" }); await p.frames(10);
        game.checkPlace(SPOT[spot], { map: "KokiriForest" }); await p.frames(1200);
        assert.deepEqual(swapGrants(game), [SPOT[spot]], p.say());
        assert.equal(p.debt(), 0, p.say());
        assert.equal(p.most() + p.has(HP) >= 12, true, p.say());
      },
    }]))),
  // (past 64 in one frame Longshot tells no check, only that its places were taken anew)
  ...Object.fromEntries([230, 400, 1500].map((at) => [`stable save: a later slot with 80 places done told at once, ${at} frames into play, its hearts later still: nothing is owed or given`, {
    fake: true, timeout: 20000, run: async (game: FakeGame, assert: Assert) => {
      const p = new HeartPlay(game);
      await stableSave(p, 4);
      let resets = 0;
      checksReset.on(() => { resets++; });
      game.loadSlot(2);
      game.setState({ mode: "loading" }); await p.frames(20);
      game.enterMap("Town_Child").setState({ mode: "play" }); await p.frames(at);
      const before = resets;
      for (const [id] of BOSSES) game.checkPlace(id, { map: "Town_Child" });
      for (let i = 0; i < 80; i++) game.checkPlace(`0000000000001${(100 + i).toString()}`, { map: "Town_Child" });
      await p.frames(2);
      assert.equal(resets > before, true, "told as one reset");
      assert.equal(p.say().includes("taken: it gives"), false, p.say());
      await p.frames(60);
      game.setPlayer({ life: 28, maxLife: 28 });
      await p.frames(3000);
      assert.deepEqual([p.most(), p.has(HP), p.debt(), swapGrants(game)], [28, 0, 16, []], p.say());
      assert.deepEqual(game.faults, []);
    },
  }])),
  "stable save: a boss's heart taken in its own room, long after a load, is owed for as ever": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const p = new HeartPlay(game);
      await p.begin(HC); await p.with(12);
      p.touch("container"); p.own("container"); await p.frames(SOON);
      p.right(assert, "container");
      assert.equal(p.debt(), 4, p.say());
    },
  },
  "stable save: a boss's heart really taken a second after such a load has its item": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const p = new HeartPlay(game);
      await stableSave(p, 0);
      await laterSave(p, 0, MAP, 60, 0);
      game.checkPlace(BOSS, { map: MAP }); p.own("container");
      await p.frames(SOON);
      assert.deepEqual(swapGrants(game), [BOSS], p.say());
    },
  },
  "stable save: loaded once from the title, its places done in it: hearts, pieces and debt are as they were": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const p = new HeartPlay(game);
      await stableSave(p, 3);
      for (const [id] of BOSSES.slice(0, 3)) game.checkPlace(id, { map: "Town_Child" });
      game.toTitle(); await game.frames(30);
      game.loadSlot(2);
      game.setState({ mode: "loading" }); await game.frames(20);
      game.setHeld(HP, 0).setPlayer({ life: 24, maxLife: 24 }); game.enterMap("Town_Child").setState({ mode: "play" });
      const had = swapGrants(game).length;
      await p.frames(2400);
      assert.deepEqual([p.most(), p.has(HP), p.debt(), swapGrants(game).length], [24, 0, 12, had], p.say());
      assert.deepEqual(game.faults, []);
    },
  },
};

// ---- the lake's sun spot and Ruto's Letter (bug 804) ----
// (seen in the game, YD7: with Fire Arrows held the pick-up's text comes and their number stays 1; after every load the
//  sun's place is told of again)
const SUN = "00000000000000f1", LETTER = "00000000000000f2", FIRE = "Item_Arrow_Fire", RUTO = "Item_Bottle_Letter";
const POUCH = { sun: { id: SUN, own: FIRE, as: 2 }, letter: { id: LETTER, own: RUTO, as: 3 } } as const;
type PouchSpot = keyof typeof POUCH;
const TEXT = 240;   // (frames of the pick-up's text)
async function byTheLake(game: FakeGame, slot2?: Record<string, unknown>, more: unknown[] = []): Promise<void> {
  await start(game, slot2, (item) => ({ s: [], k: [], l: [], c: [],
    w: [...Object.values(POUCH).map((p) => [p.id, p.as, item(BOOM), FOLDER, [0, 0, 0]]), ...more] }));
}
const has = (item: string): number => held(item) ?? 0;
/** He has it from elsewhere, long before. */
async function ownedBefore(game: FakeGame, item: string, n = 1): Promise<void> {
  game.setPlayer({ position: { x: 90, y: 0, z: 90 } });
  game.setHeld(item, n); await game.frames(600);
  game.setPlayer({ position: { x: 0, y: 0, z: 0 } }); await game.frames(30);
}
/** The pick-up: the place done and told, the game's own item in the bag (one at the most), its text. */
async function pickUp(game: FakeGame, spot: PouchSpot, text = TEXT): Promise<void> {
  const p = POUCH[spot];
  game.setState({ mode: "movie" });
  game.checkPlace(p.id, { map: MAP });
  game.setHeld(p.own, 1);
  await game.frames(text);
  game.setState({ mode: "play" });
}
const asks = (game: FakeGame, spot: PouchSpot): number =>
  game.logs.filter((l) => l.text.startsWith("swaps: ") && l.text.includes(POUCH[spot].id) && l.text.includes("requested")).length;
const pouchPaid = (game: FakeGame, spot: PouchSpot): string[] => paidFor(game, `swap:${SEED}:${POUCH[spot].id}`);
/** Seconds of play in which it is there when all is well: two. */
const TWO = 120;
const listed = (v: unknown): Record<string, unknown> => ({ ...OLD, swapsPaid: { seed: identityOf(SEED), v } });

const pouch: Tests = {
  ...Object.fromEntries((["sun", "letter"] as const).flatMap((spot) => [
    [`bug 804: ${spot}: its own item held already: the seed's item comes within two seconds of the text, and his own stays`, {
      fake: true, timeout: 20000, run: async (game: FakeGame, assert: Assert) => {
        await byTheLake(game);
        await ownedBefore(game, POUCH[spot].own);
        await pickUp(game, spot);
        await game.frames(TWO);
        assert.deepEqual([pouchPaid(game, spot), has(POUCH[spot].own)], [[BOOM], 1], words(game));
        await game.frames(6000);
        assert.deepEqual([asks(game, spot), has(POUCH[spot].own)], [1, 1], words(game));
        assert.deepEqual(game.faults, []);
      },
    }],
    [`bug 804: ${spot}: its own item not held: taken back, the seed's item given, as ever`, {
      fake: true, run: async (game: FakeGame, assert: Assert) => {
        await byTheLake(game); await game.frames(600);
        await pickUp(game, spot);
        await game.frames(TWO);
        assert.deepEqual([pouchPaid(game, spot), has(POUCH[spot].own)], [[BOOM], 0], words(game));
      },
    }],
    [`bug 804: ${spot}: put right and saved: a load that tells of it again asks for nothing, and its own item found in the seconds after stays`, {
      fake: true, timeout: 40000, run: async (game: FakeGame, assert: Assert) => {
        await byTheLake(game); await game.frames(600);
        game.saveGame(1); await game.frames(3);   // (nothing taken: loaded between)
        await pickUp(game, spot); await game.frames(SOON);
        assert.equal(asks(game, spot), 1, words(game));
        game.saveGame(0); await game.frames(3);
        // (slot 2: that save's records; its place is told of a moment after its load, as Longshot does)
        game.seedStorage("save", game.storedData("save", 0) as never, { slot: 2 });
        for (const found of [false, true]) {
          await load(game, 1, 12, true);
          game.loadSlot(2); game.setHeld(POUCH[spot].own, 0); await arrive(game);
          game.checkPlace(POUCH[spot].id, { map: MAP }); await game.frames(30);
          if (found) {
            game.setPlayer({ position: { x: 90, y: 0, z: 90 } });
            game.setHeld(POUCH[spot].own, 1);   // (a chest's, away from the spot)
          }
          await game.frames(6000);
          assert.deepEqual([asks(game, spot), has(POUCH[spot].own)], [1, found ? 1 : 0], words(game));
        }
        assert.deepEqual(game.faults, []);
      },
    }],
  ])),
  // (the mod gives Fire Arrows of another spot shortly before the shot's or after it: one is the most the bag shows)
  ...Object.fromEntries([-340, -120, -9, -8, -7, -6, -5, -4, -3, -2, -1, 0, 5, 30, 60].map((when) => [`bug 804: sun: Fire Arrows found elsewhere ${when} frames from the pick-up are his and stay`, {
    fake: true, run: async (game: FakeGame, assert: Assert) => {
      await byTheLake(game); await game.frames(600);
      game.setPlayer({ position: { x: 90, y: 0, z: 90 } });
      const give = async (): Promise<void> => { void grant(FIRE, { key: "elsewhere" }); await game.frames(1); game.setHeld(FIRE, 1); };
      if (when < 0) { await give(); await game.frames(-when - 1); }
      await pickUp(game, "sun", 3);
      if (when >= 0) { await game.frames(when); await give(); }
      await game.frames(SOON);
      assert.equal(game.grants.filter((g) => g.key === "elsewhere").length, 1);
      assert.deepEqual([pouchPaid(game, "sun"), has(FIRE)], [[BOOM], 1], words(game));
      assert.deepEqual(game.faults, []);
    },
  }])),
  "bug 804: sun: saved in the very moment of the pick-up: paid once at the load": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await byTheLake(game); await game.frames(600);
      game.checkPlace(SUN, { map: MAP }); game.setHeld(FIRE, 1); game.saveGame(0);
      await game.frames(4);
      await load(game);
      assert.deepEqual([pouchPaid(game, "sun"), asks(game, "sun")], [[BOOM], 1], words(game));
      game.saveGame(0); await game.frames(3);
      await load(game, 0, 16, true); await game.frames(6000);
      assert.equal(asks(game, "sun"), 1, words(game));
    },
  },
  ...Object.fromEntries([0, 1].map((own) => [`bug 804: sun: saved under its text, then Try Again: paid at once, Fire Arrows ${own ? "of before stay" : "taken back"}`, {
    fake: true, run: async (game: FakeGame, assert: Assert) => {
      await byTheLake(game); await ownedBefore(game, FIRE, own);
      await pickUp(game, "sun", 20);
      game.saveGame(0); await game.frames(2);
      assert.equal(asks(game, "sun"), 0, "left before its item was asked for");
      game.loadSlot(0); await arrive(game);
      assert.deepEqual([pouchPaid(game, "sun"), has(FIRE)], [[BOOM], own], words(game));
    },
  }])),
  "bug 804: sun: taken after the last save, Try Again: nothing until it is shot again, then as the first time": {
    fake: true, run: async (game, assert) => {
      await byTheLake(game); await game.frames(600);
      game.saveGame(0); await game.frames(3);
      await pickUp(game, "sun", 20);
      game.setHeld(FIRE, 0); await load(game, 0, 12);
      assert.deepEqual(pouchPaid(game, "sun"), [], words(game));
      await pickUp(game, "sun"); await game.frames(TWO);
      assert.deepEqual([pouchPaid(game, "sun"), has(FIRE)], [[BOOM], 0], words(game));
    },
  },
  // (an older build's save, the shot done in it: whether its item was given cannot be told, so it is asked for once more,
  //  by the key Longshot knows it by; nothing is taken from him)
  // (`told`: the load tells of it, by the lake or elsewhere; else it is only found done)
  ...Object.fromEntries(([["with a list of what was put right, the sun not in it", listed([])], ["with no such list", OLD]] as const).flatMap(([what, slot2]) => [1, 0].flatMap((own) => [null, MAP, "Town_Child"].map((told) =>
    [`bug 804: sun: an older build's save ${what}, Fire Arrows ${own}, ${told ? `told of in ${told}` : "not told of"}: asked for once more, nothing taken, and written down`, {
      fake: true, timeout: 40000, run: async (game: FakeGame, assert: Assert) => {
        await byTheLake(game, slot2);
        if (!told) { game.checkPlace(SUN, { map: "Town_Child" }); await game.frames(SOON); }
        const before = asks(game, "sun");
        game.loadSlot(2); game.setHeld(FIRE, own); await arrive(game);
        if (told) game.checkPlace(SUN, { map: told });
        await game.frames(20);
        game.setPlayer({ position: { x: 90, y: 0, z: 90 } }); game.setHeld(FIRE, 1);   // (another spot's, just after)
        await game.frames(SOON);
        assert.deepEqual([asks(game, "sun") - before, has(FIRE)], [1, 1], words(game));
        game.saveGame(2); await game.frames(3);
        await load(game, 2); await game.frames(6000);
        assert.deepEqual([asks(game, "sun") - before, has(FIRE)], [1, 1], words(game));
      },
    }])))),
};

const shelfCheck = (id: string, flag: string): ShelfCheck => ({ id, area: "Town", name: `Shop: ${id}`, folder: "Town", at: [0, 0, 0], shelf: { flag, item: "Item_TriforcePiece", price: 40 } }) as unknown as ShelfCheck;

export default {
  ...orders,
  ...left,
  ...hearts,
  ...stable,
  ...pouch,
  "waiting takes: the heart of a container taken in the moment of the save is still the game's extra one: owed, once": {
    fake: true, run: async (game, assert) => {
      await start(game);
      KINDS["a boss's container"]!.take(game); game.saveGame(0);
      await game.frames(4);
      await load(game);
      const debt = (): unknown => (game.storedData("save")?.heartDebt as { v?: unknown } | undefined)?.v;
      assert.equal(debt(), 4, words(game));
      game.saveGame(0); await game.frames(3);
      await load(game);
      assert.equal(debt(), 4);
    },
  },
  "waiting takes: a look taken at no place of the plan near Link, saved while it waits, is paid once, not for its place too": {
    fake: true, run: async (game, assert) => {
      await start(game);
      game.setPlayer({ position: { x: 90, y: 0, z: 90 } });
      KINDS["a piece's look"]!.take(game); await game.frames(3);
      game.saveGame(0); await game.frames(2);
      await load(game);
      await load(game);
      assert.deepEqual(game.grants.filter((g) => g.item === HAMMER).map((g) => g.key), [`${SEED}/look0`], words(game));
    },
  },
  "waiting takes: a later save loaded from an older one: its containers put right are not waited for again, a heart won there stays": {
    fake: true, run: async (game, assert) => {
      await start(game);
      game.saveGame(1); await game.frames(3);
      KINDS["a boss's container"]!.take(game);
      await game.frames(SOON);
      const debt = (): unknown => (game.storedData("save")?.heartDebt as { v?: unknown } | undefined)?.v;
      assert.equal(debt(), 4, words(game));
      game.saveGame(0); await game.frames(3);
      await load(game, 1, 12);
      game.loadSlot(0); game.setPlayer({ life: 16, maxLife: 16 });   // (from the pause menu: no title between)
      await game.frames(60);
      const taken = game.logs.filter((l) => /^swaps: container .* taken: it gives/.test(l.text)).length;
      game.setPlayer({ life: 20, maxLife: 20 });
      await game.frames(SOON);
      assert.equal(debt(), 4, words(game));
      assert.equal(taken, 1, words(game));
    },
  },
  "waiting takes: two Gold Skulltulas waiting at the save are both paid": {
    fake: true, run: async (game, assert) => {
      await start(game);
      KINDS["a Gold Skulltula"]!.take(game);
      game.checkPlace(SKULL2, { map: MAP }); game.takeItem(pickupGameName(1), 1, "pickedUp");
      await game.frames(3);
      game.saveGame(0); await game.frames(2);
      await load(game);
      assert.deepEqual([paidFor(game, `skull:${SEED}:${SKULL}`), paidFor(game, `skull:${SEED}:${SKULL2}`)], [[HOOK], [BOOM]], words(game));
    },
  },
  ...Object.fromEntries((["play", "movie"] as const).map((mode) => [`waiting takes: a fairy's rescue in the seconds after a piece's take stands (life 0 read in "${mode}")`, {
    fake: true, run: async (game: FakeGame, assert: Assert) => {
      await start(game);
      KINDS["a piece's look"]!.take(game);
      await game.frames(20);
      game.setPlayer({ life: 14 }); await game.frames(2);
      assert.equal(game.player()!.life, 12, "the piece's own heal is taken back");
      game.setPlayer({ life: 3 }); await game.frames(5);
      game.setState({ mode }); game.setPlayer({ life: 0 }); await game.frames(3);
      game.setState({ mode: "movie" }); await game.frames(60);
      game.setPlayer({ life: 12 }); await game.frames(20);
      game.setState({ mode: "play" }); await game.frames(60);
      assert.equal(game.player()!.life, 12, words(game));
    },
  }])),
  // (the fake game tells every item as the current save's, so the listener's own question is asked here)
  "waiting takes: pure: a pick-up of the save played before, told after another was loaded, is not this save's to be paid": (_game, assert) => {
    assert.equal(pickTold({ mod: null, currentSave: true }), true);
    assert.equal(pickTold({ mod: null }), true, "a Longshot that does not say");
    assert.equal(pickTold({ mod: null, currentSave: false }), false);
    assert.equal(pickTold({ mod: "willow-woods", currentSave: true }), false);
  },
  "waiting takes: nothing is written into a save of another seed, and nothing given": {
    fake: true, run: async (game, assert) => {
      await start(game, { seedOf: { seed: identityOf(SEED).replace(/^77\|/, "78|") }, mine: 1 });
      game.checkPlace(BOSS, { map: MAP }); game.checkPlace(SKULL, { map: MAP }); game.checkPlace(LOOK, { map: MAP });
      await load(game, 2);
      for (const k of Object.values(KINDS)) assert.deepEqual(paidFor(game, k.key), []);
      const kept = game.storedData("save") ?? {};
      assert.equal(kept.mine, 1, "the other seed's save is the one played");
      for (const key of KEPT)
        assert.equal(key in kept, false, key);
    },
  },
  "waiting takes: a seed with none of these checks keeps no record of them, and nothing is written frame by frame": {
    fake: true, run: async (game, assert) => {
      keepSeed(game, SEED);
      game.seedStorage("save", OLD as never, { slot: 0 });
      await game.start(); await game.frames(SAID);
      game.loadSlot(0); await arrive(game);
      game.checkPlace(BOSS, { map: MAP });
      await game.frames(SOON);
      const kept = game.storedData("save") ?? {};
      // (Link's age is noted by rauru.ts, which this seed's door asks for)
      for (const key of KEPT) if (key !== "ageSeen") assert.equal(key in kept, false, key);
    },
  },
  "waiting takes: the pedestal's trip saved at the arrival is paid after a load, once; none in another save": (_game, assert) => {
    const rec = { given: false, trip: false }, gives: string[] = [];
    let st = { mode: "play", loading: false, map: "Market_Child", age: "child" };
    const io: PedestalIo = { state: () => st, load: () => rec.given, keep: () => { rec.given = true; }, trip: () => rec.trip,
      keepTrip: () => { rec.trip = true; }, give: (item) => { gives.push(item); return Promise.resolve("given"); } };
    const p = new Pedestal("7", "Item_Bottle", io);
    p.step();
    st = { ...st, map: "Market_Adult", age: "adult" }; p.step();
    assert.equal(rec.trip, true, "kept at the trip itself");
    p.load();
    for (let i = 0; i < 200; i++) p.step();
    assert.deepEqual(gives, ["Item_Bottle"]);
    p.load();
    for (let i = 0; i < 200; i++) p.step();
    assert.deepEqual(gives, ["Item_Bottle"], "once");
    rec.given = rec.trip = false; p.load();
    for (let i = 0; i < 200; i++) p.step();
    assert.deepEqual(gives, ["Item_Bottle"], "an adult's save with no trip of its own");
  },
  "waiting takes: the pedestal's trip whose arrival was saved while its map loaded is known by the age the save last saw": (_game, assert) => {
    const rec: { given: boolean; trip: boolean; age: string | null } = { given: false, trip: false, age: null };
    const gives: string[] = [];
    let start = false;
    const PLAY = { mode: "play", loading: false }, LOAD = { mode: "loading", loading: true };
    let st: { mode: string; loading: boolean; map: string | null; age: string | null } = { ...PLAY, map: "Market_Child", age: "child" };
    const io: PedestalIo = { state: () => st, load: () => rec.given, keep: () => { rec.given = true; }, trip: () => rec.trip, keepTrip: () => { rec.trip = true; },
      ageSeen: () => rec.age, keepAge: (a) => { rec.age = a; }, startDue: () => start, give: (item) => { gives.push(item); return Promise.resolve("given"); } };
    const run = (p: Pedestal, s: typeof st, n = 200): void => { st = s; for (let i = 0; i < n; i++) p.step(); };
    const ADULT = { ...PLAY, map: "Market_Adult", age: "adult" };
    const p = new Pedestal("7", "Item_Bottle", io);
    run(p, { ...PLAY, map: "Market_Child", age: "child" });
    assert.equal(rec.age, "child");
    run(p, { ...LOAD, map: "Market_Adult", age: "adult" }, 5);
    assert.equal(rec.trip, false, "(saved here: an adult Link and no note of the trip)");
    p.load();
    // (the first frames after a load may still say the play before it)
    run(p, { ...LOAD, map: null, age: null }, 5); run(p, ADULT);
    assert.deepEqual(gives, ["Item_Bottle"]);
    assert.equal(rec.age, "adult");
    p.load(); run(p, ADULT);
    assert.deepEqual(gives, ["Item_Bottle"], "once");
    // a child's save loaded over an adult's play: the adult's last frames are no trip
    rec.given = rec.trip = false; rec.age = "child"; p.load();
    run(p, ADULT, 10); run(p, { ...LOAD, map: null, age: null }, 5); run(p, { ...PLAY, map: "Market_Child", age: "child" });
    assert.equal(gives.length, 1); assert.equal(rec.trip, false);
    // an adult start's own switch, saved while its map loaded: no trip, and no age is noted before it is over
    rec.age = null; start = true; p.load();
    run(p, { ...PLAY, map: "KokiriForest_Child", age: "child" }); assert.equal(rec.age, null);
    p.load(); run(p, ADULT); assert.equal(gives.length, 1); start = false;
    // an older save's: no age, so nothing told
    rec.age = null; p.load(); run(p, ADULT);
    assert.equal(gives.length, 1); assert.equal(rec.age, "adult");
  },
  "waiting takes: a shelf paid for and saved before its item came: the mod gives it after the load, once, and the shelf is out": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const said = await paidShelf(game, BOOM);
      game.saveGame(0); await game.frames(2);
      for (let i = 0; i < 3; i++) {
        game.loadSlot(0); await arrive(game); await game.frames(SOON);
        assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [BOOM], `load ${i + 1}: ` + said());
        assert.equal(game.flag("ShelfTest_2"), 0, said());
      }
      game.saveGame(0); await game.frames(2);
      game.loadSlot(0); await arrive(game); await game.frames(SOON);
      assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [BOOM], "saved with it: " + said());
      game.loadSlot(1); await arrive(game); await game.frames(SOON);
      assert.equal(game.flag("ShelfTest_2"), 1, "the save made before it still sells it");
      assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [BOOM]);
    },
  },
  // (bug 1007: a shop with all eight shelves the seed's and one left at the price, as in the game; a payment of that price
  //  with the cursor off every shelf is a scrub's at the shop's door)
  "waiting takes: a payment near a shop that was no purchase there, saved before a minute is over: nothing is given after the load, and the shelf is for sale (1007)": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const more = [0, 1, 3, 4, 5, 6, 7].map((n) => [`shop_${n}`, HAMMER, 200 + n] as const);
      const said = await paidShelf(game, BOOM, more, undefined, -1);
      game.saveGame(0); await game.frames(2);
      for (let i = 0; i < 2; i++) {
        game.loadSlot(0); await arrive(game); await game.frames(SOON);
        assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [], `load ${i + 1}: ` + said());
        assert.equal(game.flag("ShelfTest_2"), 1, said());
      }
      assert.deepEqual(game.faults, []);
    },
  },
  "waiting takes: a shelf's item that came before the save, its sale not seen yet, is not given again": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const said = await paidShelf(game, BOOM);
      game.saveGame(0); await game.frames(1);
      game.loadSlot(0); game.setHeld(BOOM, 1);   // (the bag of that save)
      await arrive(game); await game.frames(SOON);
      assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [], said());
      assert.equal(game.flag("ShelfTest_2"), 0, said());
    },
  },
  "waiting takes: a restored payment another part of the mod answers for (a dungeon item's own fix-up, a tier's net) is left to it": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const mine = (id: string): unknown => id === "shop_2" ? true : null;
      soldHooks.push(mine as never);
      try {
        const said = await paidShelf(game, BOOM);
        game.saveGame(0); await game.frames(2);
        game.loadSlot(0); await arrive(game); await game.frames(SOON);
        assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [], said());
        assert.equal(game.flag("ShelfTest_2"), 0, said());
      } finally { soldHooks.splice(soldHooks.indexOf(mine as never), 1); }
    },
  },
  // (bug 1040: the game tells a named shelf's item by the shelf's name, shelfnames.ts, and the shop saves after each sale)
  "waiting takes: a named shelf's item come and saved a frame later, no cursor to read: after each load that very shelf is out, answered for once a load": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const KEY = "Item_Dungeon_BossKey", asked: string[] = [];
      const mine = (id: string): unknown => { asked.push(id); return true; };   // (as keyplay.ts, which gives the named key by the shelf's own key)
      soldHooks.push(mine as never);
      try {
        const said = await paidShelf(game, KEY, [["shop_3", KEY, 40]], undefined, -1);
        game.takeItem(shelfGameName(modWord(MOD_ID), "shop_3"), 1, "bought");
        await game.frames(1);
        game.saveGame(0);
        await game.frames(3);
        assert.deepEqual(asked, ["shop_3"], "known at once: " + said());
        for (let i = 0; i < 2; i++) {
          asked.length = 0;
          game.loadSlot(0); await arrive(game); await game.frames(SOON);
          assert.ok(asked.length <= 1 && asked.every((id) => id === "shop_3"), asked.join(", "));
          assert.deepEqual([game.flag("ShelfTest_2"), game.flag("ShelfTest_3")], [1, 0], said());
          assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_3`), [], "the plain key is not given by the sale's own net");
        }
        // (the other of that price, its name told before the purse is seen to go down: the same end)
        asked.length = 0;
        game.enterMap("Town_Child"); await game.frames(SOON);
        game.takeItem(shelfGameName(modWord(MOD_ID), "shop_2"), 1, "bought");
        await game.frames(2);
        assert.deepEqual(asked, [], "not without its payment: " + said());
        game.setPlayer({ rupees: game.player()!.rupees! - 40 }); await game.frames(3);
        assert.deepEqual(asked, ["shop_2"], said());
        game.saveGame(0); await game.frames(3);
        for (let i = 0; i < 2; i++) {
          asked.length = 0;
          game.loadSlot(0); await arrive(game); await game.frames(SOON);
          assert.ok(asked.length <= 1 && asked.every((id) => id === "shop_2"), asked.join(", "));
          assert.deepEqual([game.flag("ShelfTest_2"), game.flag("ShelfTest_3")], [0, 0], said());
          assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [], said());
        }
      } finally { soldHooks.splice(soldHooks.indexOf(mine as never), 1); }
    },
  },
  "waiting takes: an upgrade's restored payment with Progressive items on is given by the tiers' net (shelfnet.ts), once": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const said = await paidShelf(game, "Item_BombBag_Small", [], () => startProgressive(String(SEED), true, []));
      assert.ok(progressiveOn());
      game.saveGame(0); await game.frames(2);
      game.loadSlot(0); await arrive(game); await game.frames(SOON);
      assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), ["Item_BombBag_Small"], said());
      game.saveGame(0); await game.frames(2);
      game.loadSlot(0); await arrive(game); await game.frames(SOON);
      assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), ["Item_BombBag_Small"], said());
      assert.equal(game.flag("ShelfTest_2"), 0, said());
    },
  },
  "waiting takes: a shelf bought while an older payment of the save still waits is seen, and both are out": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const said = await paidShelf(game, BOOM, [["shop_3", HAMMER, 30]]);
      game.saveGame(0); await game.frames(2);
      for (const talk of ["play", "movie"] as const) {
        game.loadSlot(0); await arrive(game);
        game.enterMap("Town_Child"); game.setPlayer({ rupees: 60, maxRupees: 500 }); await game.frames(5);
        if (talk === "play") await game.frames(190);   // (the purse at rest)
        game.setState({ mode: talk }); game.setFlag("UI_IsPlayingShopEvent", talk === "movie" ? 1 : 0, { kind: "bool" });
        game.setFlag("Shop_SelectItemIndex", 3, { kind: "int" }); game.setFlag("Shop_SelectItemPrice", 30, { kind: "int" });
        await game.frames(30);
        game.setPlayer({ rupees: 30 }); await game.frames(30);
        game.setHeld(HAMMER, 1); await game.frames(30);
        game.setState({ mode: "play" }); await game.frames(SOON);
        assert.deepEqual([game.flag("ShelfTest_2"), game.flag("ShelfTest_3")], [0, 0], `${talk}: ` + said());
        assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [BOOM], talk);
        assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_3`), [], talk);
        game.setHeld(HAMMER, 0);
      }
    },
  },
  "waiting takes: the purse and the bag of the game before, still there after the load, are no purchase and no item come": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const said = await paidShelf(game, BOOM, [["shop_5", HAMMER, 40]]);
      game.saveGame(0); await game.frames(2);
      game.setFlag("UI_IsPlayingShopEvent", 1, { kind: "bool" });   // (a save made in the shop says so too)
      game.loadSlot(0); game.setHeld(BOOM, 1);
      await arrive(game); game.enterMap("Town_Child"); await game.frames(2);
      game.setPlayer({ rupees: 100, maxRupees: 500 }); await game.frames(20);
      game.setFlag("Shop_SelectItemIndex", 5, { kind: "int" });
      game.setPlayer({ rupees: 60 }); await game.frames(30);
      game.setHeld(BOOM, 0);
      await game.frames(4500);   // (longer than an unsure sale waits)
      assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [BOOM], said());
      assert.deepEqual([game.flag("ShelfTest_2"), game.flag("ShelfTest_5")], [0, 1], said());
    },
  },
  "waiting takes: an old payment settled by a new one keeps its mark while the game before's flag still shows it out": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const said = await paidShelf(game, BOOM, [["shop_3", HAMMER, 30]]);
      game.saveGame(0); await game.frames(2);
      game.loadSlot(0); game.setFlag("ShelfTest_2", 0, { kind: "bool" });
      await arrive(game); game.enterMap("Town_Child"); game.setPlayer({ rupees: 60, maxRupees: 500 }); await game.frames(5);
      game.setState({ mode: "movie" }); game.setFlag("UI_IsPlayingShopEvent", 1, { kind: "bool" });
      game.setFlag("Shop_SelectItemIndex", 3, { kind: "int" }); game.setFlag("Shop_SelectItemPrice", 30, { kind: "int" }); await game.frames(10);
      game.setPlayer({ rupees: 30 }); await game.frames(30);
      game.setHeld(HAMMER, 1); game.setState({ mode: "play" }); await game.frames(30);
      game.setFlag("ShelfTest_2", 1, { kind: "bool" }); await game.frames(SOON);
      assert.deepEqual([game.flag("ShelfTest_2"), game.flag("ShelfTest_3")], [0, 0], said());
      assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [BOOM], said());
    },
  },
  "waiting takes: rupees bought from a shelf that came before the save are not given again when the next purchase lowers the purse": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const said = await paidShelf(game, "TBox_Rupee_Red", [["shop_3", HAMMER, 30]]);
      game.setPlayer({ rupees: 80 }); game.saveGame(0); await game.frames(1);
      game.loadSlot(0); await arrive(game);
      game.enterMap("Town_Child"); game.setPlayer({ rupees: 80, maxRupees: 500 }); await game.frames(5);
      game.setState({ mode: "movie" }); game.setFlag("UI_IsPlayingShopEvent", 1, { kind: "bool" });
      game.setFlag("Shop_SelectItemIndex", 3, { kind: "int" }); game.setFlag("Shop_SelectItemPrice", 30, { kind: "int" }); await game.frames(10);
      game.setPlayer({ rupees: 50 }); await game.frames(30);
      game.setHeld(HAMMER, 1); game.setState({ mode: "play" }); await game.frames(SOON);
      assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [], said());
      assert.deepEqual([game.flag("ShelfTest_2"), game.flag("ShelfTest_3")], [0, 0], said());
    },
  },
  "waiting takes: two shelves of one price, the bought one still out by the game before's flags: never the other one's item": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const said = await paidShelf(game, BOOM, [["shop_5", HAMMER, 40]]);
      game.saveGame(0); await game.frames(2);
      game.loadSlot(0); game.setFlag("ShelfTest_2", 0, { kind: "bool" });
      await arrive(game); await game.frames(250);   // (longer than a payment waits)
      game.setFlag("ShelfTest_2", 1, { kind: "bool" });
      await game.frames(900);
      assert.deepEqual([paidFor(game, `shelf:${SEED}:shop_2`), paidFor(game, `shelf:${SEED}:shop_5`)], [[BOOM], []], said());
      assert.equal(game.flag("ShelfTest_5"), 1, "still for sale");
    },
  },
  "waiting takes: a payment and a sale of the save are kept while the game before's shelf flags still show after the load": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const said = await paidShelf(game, BOOM);
      const paidAgain = async (): Promise<void> => {
        flag(1); game.setPlayer({ rupees: 100, maxRupees: 500 }); game.enterMap("Town_Child"); await game.frames(5);
        game.setPlayer({ rupees: 60 }); await game.frames(3);
      };
      const flag = (n: number): void => { game.setFlag("ShelfTest_2", n, { kind: "bool" }); };
      game.saveGame(0); await game.frames(2);
      game.loadSlot(0); flag(0);      // (sold in the game before)
      await arrive(game); flag(1);    // (this save's own, written in play)
      await game.frames(SOON);
      assert.deepEqual(paidFor(game, `shelf:${SEED}:shop_2`), [BOOM], said());
      assert.equal(game.flag("ShelfTest_2"), 0, said());
      // (and a sale found with its flag not out yet)
      await game.frames(200);
      await paidAgain();
      game.setState({ mode: "movie" }); game.setHeld(BOOM, 2); await game.frames(3);   // (its keeper still talks)
      game.saveGame(0); await game.frames(2);
      assert.deepEqual(recordOf("shelvesSold"), ["shop_2"], "the sale is in the save");   // (the test's own copy of shopsales.ts, its store)
      game.loadSlot(0); flag(0);
      await arrive(game); flag(1);
      await game.frames(SOON);
      assert.equal(game.flag("ShelfTest_2"), 0, "the sale: " + said());
    },
  },
  "waiting takes: a shelf bought and saved while the keeper talks is out after the load, in that save alone": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const s = shelfCheck("shop_1", "ShelfTest_1");
      game.setFlag("ShelfTest_1", 1, { kind: "bool" });
      game.setPlayer({ rupees: 100, maxRupees: 500 });
      game.enterMap("Town_Child");
      shopsInForce({ S: [{ id: "shop_1", flag: "ShelfTest_1" }] } as never);
      watchShelves([s]);
      game.setFlag("Shop_SelectItemIndex", 1, { kind: "int" }); game.setFlag("Shop_SelectItemPrice", 40, { kind: "int" });
      await game.frames(10);
      game.saveGame(1); await game.frames(2);
      game.setState({ mode: "movie" }); game.setPlayer({ rupees: 60 }); await game.frames(5);
      assert.equal(game.flag("ShelfTest_1"), 1, "the keeper talks: no flag is written there");
      game.saveGame(0); await game.frames(2);
      game.loadSlot(0); await arrive(game);
      assert.equal(game.flag("ShelfTest_1"), 0, game.logs.map((l) => l.text).filter((t) => t.startsWith("sales")).join(" / "));
      game.loadSlot(1); await arrive(game);
      assert.equal(game.flag("ShelfTest_1"), 1, "the save made before it still sells it");
    },
  },
  // Bug 800 (seen in the game 12-24: Zora's shop, shelf 6, then five Deku Nuts of a Business Scrub): a shelf's flag is the
  // game's own "this ware was got", which whoever sells or gives the same ware raises again.
  "a bought shelf: its check stays done when the game raises its flag again, and the shelf is out again": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const { s, said, buy, raise } = await boughtShelf(game);
      await buy();
      assert.deepEqual([game.flag("ShelfTest_2"), isDone(s)], [0, true], said());
      raise(); game.setState({ mode: "movie" });   // (the scrub still talks)
      for (let i = 0; i < 5; i++) { await game.frames(1); assert.equal(isDone(s), true, `${i} frames after: ` + said()); }
      game.setState({ mode: "play" }); await game.frames(120);
      assert.deepEqual([game.flag("ShelfTest_2"), isDone(s)], [0, true], said());
      raise(); await game.frames(120);
      assert.equal(game.flag("ShelfTest_2"), 0, "each time: " + said());
    },
  },
  "a bought shelf: saved with its flag raised again, it is done and out after a load, a death and the title, and sells nothing twice": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const { s, said, buy, raise } = await boughtShelf(game);
      await buy();
      raise(); game.setState({ mode: "movie" }); await game.frames(3);
      game.saveGame(0); await game.frames(2);   // (the game saves as the nuts come)
      for (const title of [false, true]) {
        raise(); await load(game, 0, 12, title);
        assert.deepEqual([game.flag("ShelfTest_2"), isDone(s)], [0, true], `title ${title}: ` + said());
        await game.frames(700); raise(); await game.frames(120);
        assert.deepEqual([game.flag("ShelfTest_2"), isDone(s)], [0, true], `later, title ${title}: ` + said());
      }
    },
  },
  "a bought shelf: an older save in which it was not bought has it open, and it can be bought there": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const { s, said, buy, raise } = await boughtShelf(game);   // (slot 1: before the sale)
      for (const title of [false, true]) {
        await buy();
        assert.equal(game.flag("ShelfTest_2"), 0, said());
        // (the flags of the game before show for a while yet)
        if (title) { game.toTitle(); await game.frames(30); }
        game.loadSlot(1); await arrive(game); await game.frames(60);
        raise();
        for (let i = 0; i < 9; i++) { await game.frames(100); assert.deepEqual([game.flag("ShelfTest_2"), isDone(s)], [1, false], `${i}, title ${title}: ` + said()); }
      }
      await buy();
      assert.deepEqual([game.flag("ShelfTest_2"), isDone(s)], [0, true], said());
    },
  },
  "a bought shelf: a new game from the title has every shelf open": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const { s, said, buy, raise } = await boughtShelf(game);
      await buy();
      await game.frames(700);
      game.toTitle(); await game.frames(30);
      raise(); await arrive(game);   // (no load is told)
      for (let i = 0; i < 9; i++) { await game.frames(100); assert.deepEqual([game.flag("ShelfTest_2"), isDone(s)], [1, false], `${i}: ` + said()); }
    },
  },
  "a bought shelf: one bought before the save kept a record of it stays done too, once its flag is the save's own for sure": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const { s, said, raise } = await boughtShelf(game);
      const out = (): void => { game.setFlag("ShelfTest_2", 0, { kind: "bool" }); };
      out(); game.loadSlot(1); await arrive(game);   // (out by the game before's flag: nothing to go by)
      raise(); await game.frames(700);
      assert.deepEqual([game.flag("ShelfTest_2"), isDone(s)], [1, false], said());
      assert.equal(saveTaken(), false);
      out(); await game.frames(100);
      raise(); await game.frames(120);
      assert.deepEqual([game.flag("ShelfTest_2"), isDone(s)], [0, true], said());
    },
  },
} satisfies Tests;
