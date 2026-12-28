// Ammo pick-ups (rando_ammo_pickups), rupees fill the wallet (rando_rupee_fill) and infinite ammo (rando_infinite_ammo):
// Willow Woods's quality-of-life settings (host/hos_main.c oot_pickup_qol, oot_infinite_ammo), ported from Way 1's
// src/qol.ts (willow-woods) as src/ammo.ts. The owner has the first two on; before
// this port they did nothing in Way 2. Its own file, so branches that change test/main.test.ts merge with it.
// Fake game: main.test.ts's made-up maps, the seed in force (trust), as holders.test.ts.

import type { FakeGame, Tests } from "longshot/testing";
import { update } from "longshot/game";
import { grant, held } from "longshot/items";
import { MAP_A, MAP_B, setUp } from "./main.test.ts";
import { cutSettings, encodeOptions, liveLines, nextSeedDefaults, OWNER, seedOptions, settingsStamp } from "../src/fixed.ts";
import { KEPT, ammoBack, ammoWanted, pickupAmmo, pickupExtra, startAmmo, GAME_IO, GIFTS_KEY, type AmmoIO } from "../src/ammo.ts";

async function inForce(game: FakeGame): Promise<void> {
  setUp(game, 5);
  game.setSetting("ammoPickups", 1);
  game.setSetting("rupeeFill", true);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  game.fresh();
  await game.frames(1);
  game.enterMap(MAP_B);
  await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
}

const said = (game: FakeGame, start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);
/** The mod's grants of `item` (not the seed's own: holders', the starting items'). */
const given = (game: FakeGame, item: string): number[] => game.grants.filter((g) => g.item === item && g.key === null).map((g) => g.count);

// ---- bug 834, its second way: every gift since the last save comes back at a load, and with a full bag they wait ----
const NUT = "Item_DekuNut", NUTS = 20;
type How = "at least 5" | "fill bag" | "infinite";
/** Link with a full small bag of nuts, as the save he loads has it. */
const fullNuts = (game: FakeGame): void => { game.setHeld("Item_NutBag_Small", 1); game.setHeld(NUT, NUTS); game.setMost(NUT, NUTS); };
const nutsWaiting = (game: FakeGame): number => game.grants.filter((g) => g.item === NUT && g.state === "queued").length;
const setHow = (game: FakeGame, how: How): void => {
  game.setSetting("ammoPickups", how === "at least 5" ? 1 : how === "fill bag" ? 2 : 0);
  game.setSetting("infiniteAmmo", how === "infinite");
};
/** `n` gifts of nuts, each asked with room and come at once; nothing saved. */
async function nutGifts(game: FakeGame, n: number, how: How): Promise<void> {
  for (let i = 0; i < n; i++) {
    if (how === "infinite") { game.setHeld(NUT, NUTS - 1); await game.frames(20); }
    else { game.setHeld(NUT, 5); game.takeItem("Obj_DekuNut", 1, "pickedUp"); await game.frames(4); }
  }
  await game.frames(30);
}
interface Asserts { ok(v: unknown, m?: string): void; equal(a: unknown, b: unknown, m?: string): void; deepEqual(a: unknown, b: unknown, m?: string): void }
let asked = 0;
/** The frames a seed's item asked now takes to come (`most`: it did not in so many). */
async function seedItem(game: FakeGame, most = 1200): Promise<number> {
  const key = "test:834:" + ++asked;
  void grant("Item_Hammer", { key });
  for (let i = 0; i < most; i++) {
    if (game.grants.find((g) => g.key === key)?.state === "given") return i;
    await game.frames(1);
  }
  return most;
}
/** Every ammunition gift of the mod's that waits, of any kind. */
const allWaiting = (game: FakeGame): number => game.grants.filter((g) => g.state === "queued" && (KEPT as readonly string[]).includes(g.item)).length;
/** After a load: how long until no more than `few` gifts wait, and how long the count shows fewer than the bag holds, in frames. */
async function clearing(game: FakeGame, few = 0, most = 1000): Promise<{ clear: number; low: number }> {
  let clear = most, low = 0;
  for (let i = 0; i < most; i++) {
    await game.frames(1);
    if (held(NUT)! < NUTS) low++;
    if (clear === most && allWaiting(game) <= few) clear = i;
  }
  return { clear, low };
}
/** A while after a load: none waits (or `few`: ten hold nothing up, and are let be), a seed's item comes at once, and the bag is as full as the save had it. */
async function clearAfterLoad(game: FakeGame, assert: Asserts, what: string, few = 0): Promise<void> {
  const { clear } = await clearing(game, few);
  assert.ok(clear <= 660, `${what}: cleared within 660 frames (${clear}; ${allWaiting(game)} gifts wait)`);
  const waiting = allWaiting(game), took = await seedItem(game);
  assert.ok(waiting <= few && took <= 10, `${what}: ${waiting} gifts wait, the seed's item came after ${took} frames`);
  assert.equal(held(NUT), NUTS, `${what}: the bag is full, as in the save`);
}
const deaths: Tests = Object.fromEntries(([[100, "at least 5"], [320, "at least 5"], [100, "fill bag"], [320, "fill bag"], [100, "infinite"], [320, "infinite"]] as const).map(([n, how]) => [
  `ammo: bug 834: ${n} gifts (${how}) not saved, then a death, and a second one: none is left waiting before a seed's item, and the bag is full`, {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert: Asserts) => {
      await inForce(game);
      fullNuts(game); setHow(game, how);
      await game.frames(40);
      game.saveGame(1); await game.frames(5);
      await nutGifts(game, n, how);
      assert.ok(given(game, NUT).length >= n, "the gifts were asked and came");
      assert.equal(nutsWaiting(game), 0, "none waits before the death");
      // (320: 6 seconds. 100: those tried before room was made are tried again 5 seconds later. Never low for over 10)
      const most = n === 320 ? 420 : 620;
      for (const what of ["a death", "a second death, nothing saved between"]) {
        game.loadSlot(1); fullNuts(game);
        const { clear, low } = await clearing(game);
        assert.ok(clear <= most && low <= Math.min(most, 600), `${what}: cleared in ${most} frames (${clear}), the count low for no more than 10 seconds (${low})`);
        await clearAfterLoad(game, assert, what);
      }
      // the settings do what they did
      game.setHeld(NUT, 5);
      if (how !== "infinite") game.takeItem("Obj_DekuNut", 1, "pickedUp");
      await game.frames(40);
      // (the fake pouch does not add the picked-up nut itself: the mod's 4)
      assert.equal(held(NUT), how === "at least 5" ? 9 : NUTS, "the setting works as before");
      // saved, the gifts are the save's: none comes back
      fullNuts(game); await game.frames(40);
      game.saveGame(1); await game.frames(5);
      game.loadSlot(1); await game.frames(5);
      assert.equal(nutsWaiting(game), 0, "saved: nothing comes back");
      assert.deepEqual(game.faults, []);
    },
  }]));

/** Bags of other kinds, all full, of which no gift waits. */
const OTHERS = [["Item_Bomb", "Item_BombBag_Small", 20], ["Item_Arrow_Normal", "Item_Quiver_Small", 30], ["Item_DekuStick", "Item_StickBag_Small", 10], ["Item_Bombchu", "", 20]] as const;
const fullOthers = (game: FakeGame): void => { for (const [item, bag, n] of OTHERS) { if (bag) game.setHeld(bag, 1); game.setMost(item, n); game.setHeld(item, n); } };

// (the file has the bag as it is at the save; the fake game's pouch is no part of its saves, so the test puts it back)
const saves: Tests = Object.fromEntries([34, 70, 125, 250, 290].map((at) => [
  `ammo: bug 834: a save made ${at} frames after a load, while room is made, then loaded, or the game closed, or a death: never short of ammunition for good`, {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert: Asserts) => {
      await inForce(game);
      const kinds = [[NUT, "Item_NutBag_Small", NUTS], ["Item_Bomb", "Item_BombBag_Small", 20], ["Item_Arrow_Normal", "Item_Quiver_Small", 30]] as const;
      const put = (bag: readonly number[]): void => { kinds.forEach(([item, holder, n], k) => { game.setHeld(holder, 1); game.setMost(item, n); game.setHeld(item, bag[k]); }); };
      const bagNow = (): number[] => kinds.map(([item]) => held(item)!), full = kinds.map(([, , n]) => n);
      put(full); setHow(game, "at least 5"); game.saveGame(1); await game.frames(5);
      await nutGifts(game, 60, "at least 5");
      for (let i = 0; i < 30; i++) for (const [item, pick] of [["Item_Bomb", "Obj_Bomb"], ["Item_Arrow_Normal", "Obj_ArrowBundle_10"]] as const) {
        game.setHeld(item, 5); game.takeItem(pick, 1, "pickedUp"); await game.frames(4);
      }
      await game.frames(30);
      assert.deepEqual(kinds.map(([item]) => given(game, item).length >= 30), [true, true, true], `gifts of three kinds (${kinds.map(([item]) => given(game, item).length)})`);
      game.loadSlot(1); put(full);
      await game.frames(at);
      game.saveGame(3); await game.frames(1);
      const now = bagNow();
      for (let i = 0; i < 60; i++) { await game.frames(1); assert.ok(bagNow().every((n, k) => n >= now[k]), "nothing more is taken while it is written"); }
      // (once more, in the slot played, where the gifts still wait, and loaded at once: nothing is given back in between)
      game.loadSlot(1); put(full);
      await game.frames(at);
      const bag = bagNow();
      assert.ok(bag.some((n, k) => n < full[k]), "saved with something taken");
      game.saveGame(1); await game.frames(1);
      game.loadSlot(1); put(bag);
      await game.frames(at);
      game.loadSlot(1); put(bag);
      await clearAfterLoad(game, assert, `saved with ${bag}, a death ${at} frames after it is loaded`, 10);
      assert.deepEqual(bagNow(), full, `saved with ${bag}, a death ${at} frames after it is loaded: whole again`);
      // the game closed, the settings off at the next start: what is missing is still his
      await game.turnOff(); await game.frames(5);
      setHow(game, "at least 5"); game.setSetting("ammoPickups", 0);
      game.loadSlot(1); put(bag);
      await game.turnOn(); await game.frames(1000);
      assert.deepEqual(bagNow(), full, `saved with ${bag}, loaded with the settings off: whole again`);
      assert.deepEqual(game.faults, []);
    },
  }]));

export default {
  ...deaths,

  "ammo: bug 834: an older save loaded, and the one played again, and the mod restarted: gifts not saved are never left waiting": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      fullNuts(game); setHow(game, "at least 5");
      game.saveGame(1); await game.frames(5);
      game.saveGame(2); await game.frames(5);
      await nutGifts(game, 320, "at least 5");
      game.loadSlot(1); fullNuts(game);
      // (Longshot keeps the gifts for the save they were asked in: they wait there, and hold nothing up here)
      await game.frames(1000);
      assert.ok(await seedItem(game) <= 10, "the older save: a seed's item comes at once");
      assert.equal(held(NUT), NUTS, "the older save: the bag is full");
      game.loadSlot(2); fullNuts(game);
      await clearAfterLoad(game, assert, "the save played");
      await game.turnOff(); await game.frames(5);
      game.loadSlot(2); await game.frames(5);
      await game.turnOn(); await game.frames(300);
      fullNuts(game);
      await clearAfterLoad(game, assert, "the mod started again");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: while the gifts of before a death are cleared, nuts used and picked up are made up as ever, and other ammunition ends as it was": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      const others = [["Item_Bomb", "Item_BombBag_Small", 20], ["Item_Arrow_Normal", "Item_Quiver_Small", 30], ["Item_DekuStick", "Item_StickBag_Small", 10]] as const;
      const fill = (): void => { fullNuts(game); for (const [item, bag, n] of others) { game.setHeld(bag, 1); game.setMost(item, n); game.setHeld(item, n); } };
      fill(); setHow(game, "infinite");
      await game.frames(40);
      game.saveGame(1); await game.frames(5);
      await nutGifts(game, 320, "infinite");
      game.loadSlot(1); fill();
      // (all through the clearing he throws nuts, and shoots some arrows, whose own gifts wait their turn: one a frame)
      for (let i = 0; i < 20; i++) {
        await game.frames(23);
        for (const item of i < 10 ? [NUT, "Item_Arrow_Normal"] : [NUT]) {
          assert.ok(held(item)! >= 5, `${item}: never near none (${held(item)})`);
          game.setHeld(item, held(item)! - 2);
        }
      }
      await clearAfterLoad(game, assert, "used all the while");
      for (const [item, , n] of others) assert.equal(held(item), n, `${item} full`);
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: sixteen deaths in a row with three kinds of ammunition used (infinite), nothing saved between: none is left waiting before a seed's item": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      const kinds = [[NUT, "Item_NutBag_Small", NUTS], ["Item_Bomb", "Item_BombBag_Small", 20], ["Item_Arrow_Normal", "Item_Quiver_Small", 30]] as const;
      const fill = (): void => { for (const [item, bag, n] of kinds) { game.setHeld(bag, 1); game.setMost(item, n); game.setHeld(item, n); } };
      fill(); setHow(game, "infinite");
      await game.frames(40);
      game.saveGame(1); await game.frames(5);
      for (let death = 0; death < 16; death++) {
        for (let shot = 0; shot < 40; shot++) {
          for (const [item] of kinds) game.setHeld(item, Math.max(0, held(item)! - 1));
          await game.frames(12);
        }
        game.loadSlot(1); fill(); await game.frames(60);
      }
      await game.frames(1000);
      const waiting = game.grants.filter((g) => kinds.some(([k]) => k === g.item) && g.state === "queued").length, took = await seedItem(game);
      assert.ok(waiting === 0 && took <= 10, `${waiting} gifts wait, the seed's item came after ${took} frames`);
      for (const [item, , n] of kinds) assert.equal(held(item), n, `${item} full`);
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: room is made one or two at a time, never of a kind he has few of, and never for a shot of his": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      const few = [["Item_Bombchu", 1], ["Item_DekuStick", 4], ["Item_Bomb", 2]] as const;
      const fill = (): void => { fullNuts(game); for (const [k, n] of few) game.setHeld(k, n); };
      fill(); setHow(game, "infinite"); await game.frames(40);
      game.saveGame(1); await game.frames(5);
      await nutGifts(game, 120, "infinite");
      const rows = game.grants.length;
      game.loadSlot(1); fill();
      let low = NUTS, dipped = 0;
      for (let i = 0; i < 700; i++) {
        await game.frames(1);
        low = Math.min(low, held(NUT)!); if (held(NUT)! < NUTS) dipped++;
        for (const [k, n] of few) assert.equal(held(k), n, k);
      }
      assert.ok(low >= NUTS - 2, `two fewer at most (${low})`);
      assert.ok(dipped > 0 && dipped <= 600, `for 10 seconds at most (${dipped} frames)`);
      assert.equal(nutsWaiting(game), 0);
      assert.ok(game.grants.length <= rows + 1, `Infinite ammo takes no step of ours for a shot (${game.grants.length - rows} gifts more)`);
      // his own shots meanwhile: made up, and nothing of the kind taken on top for a second
      game.loadSlot(1); fill();
      await game.frames(60);
      for (let i = 0; i < 5; i++) {
        let most = held(NUT)! - 3;
        game.setHeld(NUT, most);
        for (let k = 0; k < 50; k++) { await game.frames(1); assert.ok(held(NUT)! >= most, `after a throw: ${held(NUT)}, and ${most} before`); most = held(NUT)!; }
      }
      await clearAfterLoad(game, assert, "thrown meanwhile");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: nothing is taken in a minigame, at a shop's shelves, in a scene or in a boss dream, and the rest is cleared after it": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const GALLERY = "Step_MiniGame_HitTarget", BOWLING = "Step_MiniGame_BombchuBowling", SHELVES = "UI_IsShopRecoveryNotice";
      await inForce(game);
      game.setGameDataList({ enums: { [GALLERY]: ["Ready", "Playing", "Finish"], [BOWLING]: ["Ready", "Playing"] } });
      game.setFlag(GALLERY, "Ready" as never, { kind: "enum" });
      game.setFlag(BOWLING, "Ready" as never, { kind: "enum" });
      game.setFlag(SHELVES, 0);
      fullNuts(game); setHow(game, "at least 5");
      game.saveGame(1); await game.frames(5);
      await nutGifts(game, 200, "at least 5");
      const away: [string, () => void, () => void, boolean][] = [
        ["the gallery", () => { game.enterMap("Market_Child"); game.setFlag(GALLERY, "Playing" as never, { kind: "enum" }); }, () => { game.setFlag(GALLERY, "Ready" as never, { kind: "enum" }); }, false],
        ["the shelves", () => { game.setFlag(SHELVES, 1); }, () => { game.setFlag(SHELVES, 0); }, true],
        ["a scene", () => { game.setState({ mode: "movie" }); }, () => { game.setState({ mode: "play" }); }, false],
        ["a boss dream", () => { game.enterMap("GohmaStage"); }, () => { game.enterMap(MAP_B); }, false],
      ];
      for (const [what, go, back, room] of away) for (const wait of [0, 80]) {
        game.enterMap(MAP_B); await game.frames(5);
        game.loadSlot(1); fullNuts(game);
        await game.frames(wait);
        go(); await game.frames(room ? 20 : 1);
        const from = held(NUT)!;
        // (at the shelves he gets back what was taken, or a bag not quite full would sell him more. In the others nothing
        //  of ours is given either: the gallery's and the dream's bags are lent)
        if (room || !wait) assert.equal(from, NUTS, `${what} after ${wait}: the bag is whole`);
        for (let i = 0; i < 400; i++) { await game.frames(1); assert.ok(held(NUT)! >= from, `${what} after ${wait}: nothing taken`); }
        back();
        await clearAfterLoad(game, assert, `${what} after ${wait}, and then`);
      }
      assert.deepEqual(game.faults, []);
    },
  },

  ...saves,

  "ammo: bug 834: a save made with two nuts taken, its bag whole again by the first gifts that wait: the rest is cleared all the same": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      fullNuts(game); setHow(game, "at least 5");
      game.saveGame(1); await game.frames(5);
      await nutGifts(game, 200, "at least 5");
      game.loadSlot(1); fullNuts(game);
      for (let i = 0; i < 300 && held(NUT)! > NUTS - 2; i++) await game.frames(1);
      const low = held(NUT)!;
      assert.equal(low, NUTS - 2, "two taken");
      game.saveGame(1); await game.frames(1);
      for (const what of ["loaded", "loaded once more"]) {
        game.loadSlot(1); game.setHeld(NUT, low);
        await clearAfterLoad(game, assert, what);
      }
      // the same, and he picks nuts up himself before a gift comes: his bag is full, and nothing is missing from it
      game.loadSlot(1); fullNuts(game);
      await clearAfterLoad(game, assert, "loaded, and the bag full by his own pick-up");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: a save from another profile, whose count of the gifts is larger than this profile's: they are cleared here too": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      fullNuts(game); setHow(game, "at least 5");
      game.saveGame(1); await game.frames(5);
      await nutGifts(game, 20, "at least 5");
      fullNuts(game); game.saveGame(1); await game.frames(70);
      // (counted in the profile and in the save, by the slot. One of another slot, played for long under the other profile)
      const kept = game.storedData("save", 1)!, mine = kept[GIFTS_KEY] as { v: Record<string, number> };
      assert.deepEqual([game.storedData("profile")?.[GIFTS_KEY], mine.v], [{ ["1:" + NUT]: 20 }, { ["1:" + NUT]: 20 }], "counted in both");
      game.seedStorage("save", { ...kept, [GIFTS_KEY]: { ...mine, v: { ["2:" + NUT]: 500 } } }, { slot: 2 });
      game.loadSlot(2); fullNuts(game); await game.frames(40);
      const counted = (): unknown => (game.storedData("save")![GIFTS_KEY] as { v: unknown }).v;
      assert.deepEqual(counted(), { ["2:" + NUT]: 500 }, "the save from there");
      await nutGifts(game, 100, "at least 5");
      game.loadSlot(2); fullNuts(game);
      await clearAfterLoad(game, assert, "a death");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: nuts thrown just as room is made, before a gift came: made up, and the rest is cleared": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      fullNuts(game); setHow(game, "infinite"); await game.frames(40);
      game.saveGame(1); await game.frames(5);
      await nutGifts(game, 25, "infinite");
      for (const after of [0, 3, 6, 9, 12]) {
        // (the look for what was used is every 15 frames: another one of them each time)
        await game.frames(after);
        game.loadSlot(1); fullNuts(game);
        for (let i = 0; i < 400 && held(NUT) === NUTS; i++) await game.frames(1);
        game.setHeld(NUT, held(NUT)! - 3);
        // (the thrown are made up by gifts that wait or by a new one, and each has its turn 5 seconds later at most)
        await game.frames(700);
        await clearAfterLoad(game, assert, `thrown as the first is taken, ${after}`);
      }
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: only a kind of which a gift waits is ever taken, by the record of the gifts, also when the game was closed between": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      const fill = (): void => { fullNuts(game); fullOthers(game); };
      fill(); setHow(game, "infinite"); await game.frames(40);
      // (arrows were given too, but before the save)
      for (let i = 0; i < 15; i++) { game.setHeld("Item_Arrow_Normal", 29); await game.frames(20); }
      game.saveGame(1); await game.frames(5);
      await nutGifts(game, 120, "infinite");
      const watch = async (what: string): Promise<void> => {
        for (let i = 0; i < 700; i++) {
          await game.frames(1);
          for (const [item, , n] of OTHERS) assert.equal(held(item), n, `${what}: ${item}, of which no gift waits, is let be (frame ${i})`);
        }
        assert.equal(nutsWaiting(game), 0, `${what}: cleared`);
        assert.equal(held(NUT), NUTS, `${what}: full`);
      };
      game.loadSlot(1); fill(); await watch("a death");
      await game.turnOff(); await game.frames(5);
      game.loadSlot(1); fill();
      await game.turnOn(); await watch("the game closed");
      // two kinds, one of a single gift: it is let be again once that has come
      game.loadSlot(1); fill(); await game.frames(700);
      game.setHeld("Item_Bomb", 19); await game.frames(40);
      game.loadSlot(1); fill();
      let low = 0;
      for (let i = 0; i < 700; i++) { await game.frames(1); if (held("Item_Bomb")! < 20) low++; }
      assert.equal(held("Item_Bomb"), 20);
      assert.ok(low <= 330, `one bomb's gift waits: low no longer than it takes to come (${low})`);
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: no room is made within half a second of a scene, a menu or a load, and in all the count is low for 10 seconds of play at most": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      fullNuts(game); setHow(game, "at least 5");
      game.saveGame(1); await game.frames(5);
      await nutGifts(game, 200, "at least 5");
      game.loadSlot(1); fullNuts(game);
      // (scenes with 20 frames of play between them: it does not begin)
      for (let k = 0; k < 10; k++) {
        await game.frames(20);
        // (a nut taken can be back within its frame: the gift it let in tells)
        assert.deepEqual([held(NUT), nutsWaiting(game)], [NUTS, 200], `between scenes, ${k}: not begun`);
        game.setState({ mode: "movie" }); await game.frames(30); game.setState({ mode: "play" });
      }
      for (let i = 0; i < 700 && held(NUT) === NUTS; i++) await game.frames(1);
      assert.ok(held(NUT)! < NUTS, "begun");
      // a pause in the middle of it: the game takes and gives nothing there, and it goes on after it
      game.setState({ mode: "movie" }); await game.frames(300); game.setState({ mode: "play" });
      const { clear, low } = await clearing(game);
      assert.ok(clear <= 420 && low <= 420, `after the pause: cleared in ${clear}, low for ${low}`);
      assert.equal(held(NUT), NUTS);
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: with nothing to clear, nothing is asked of the game from frame to frame": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      let asks = 0;
      const io: AmmoIO = {
        grant: async () => "given", held: () => 5, wallet: () => null, later: () => {},
        pile: { ...GAME_IO.pile!, waiting: () => { asks++; return 0; }, take: () => { asks++; return false; }, may: () => { asks++; return "yes"; }, keep: () => { asks++; }, kept: () => undefined },
      };
      startAmmo(() => ({ ammoPickups: 1, rupeeFill: false, infiniteAmmo: true }), "5", io);
      await game.frames(5);
      game.saveGame(1); await game.frames(2); game.loadSlot(1); await game.frames(60);
      assert.ok(asks > 0, "looked at after a load");
      asks = 0;
      await game.frames(600);
      assert.equal(asks, 0, "and then let be");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: a seed's own nuts among the waiting gifts are not lost in the room made for ours: they come in full as the bag gets room": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      fullNuts(game); setHow(game, "at least 5");
      game.saveGame(1); await game.frames(5);
      await nutGifts(game, 60, "at least 5");
      game.setHeld(NUT, 5);
      void grant(NUT, { count: 5, key: "swap:5:nuts" });
      await game.frames(10);
      assert.equal(held(NUT), 10, "found: five");
      await nutGifts(game, 60, "at least 5");
      game.loadSlot(1); fullNuts(game);
      await clearAfterLoad(game, assert, "a death");
      assert.equal(game.grants.find((g) => g.key === "swap:5:nuts")?.state, "given");
      for (const [use, then] of [[2, 20], [1, 20], [6, 16], [4, 12]]) {
        game.setHeld(NUT, held(NUT)! - use);
        await game.frames(60);
        assert.equal(held(NUT), then, `${use} used: the five he found come back, and no more`);
      }
      // the same in a save made with two taken, whose room his five are the first to fill
      fullNuts(game); await game.frames(40);
      game.saveGame(1); await game.frames(5);
      game.setHeld(NUT, 5);
      void grant(NUT, { count: 5, key: "swap:6:nuts" });
      await game.frames(10);
      await nutGifts(game, 60, "at least 5");
      game.loadSlot(1); fullNuts(game);
      // (just before they are tried again: after the load the first comes before room is made)
      await game.frames(285);
      assert.equal(held(NUT), 18, "two taken");
      game.saveGame(1); await game.frames(1);
      game.loadSlot(1); game.setHeld(NUT, 18);
      await clearAfterLoad(game, assert, "the save with two taken");
      game.setHeld(NUT, NUTS - 6); await game.frames(60);
      assert.equal(held(NUT), NUTS - 1, "six used: his five come");
      assert.deepEqual(game.faults, []);
    },
  },

  // ---- bug 907: gifts of ours in Longshot's list that no count of ours has: asked by a build from before the count ----
  ...Object.fromEntries(([[320, false], [100, false], [320, true]] as const).map(([n, closed]) => [
    `ammo: bug 907: ${n} gifts of nuts asked by an older version, not saved, then ${closed ? "the game closed" : "a death"}: none is left waiting before a seed's item, a seed's own nuts among them are not lost, and other full bags are whole again`, {
      fake: true, timeout: 60000, run: async (game: FakeGame, assert: Asserts) => {
        await inForce(game);
        const fill = (): void => { fullNuts(game); fullOthers(game); };
        fill(); setHow(game, "at least 5");
        game.saveGame(1); await game.frames(5);
        // (asked past the mod: it counts none of them. Three of a seed's own among them, a nut each, as every find's)
        for (let i = 0; i < n; i++) {
          game.setHeld(NUT, 5); void grant(NUT, { count: 4 }); await game.frames(2);
          if (i % (n / 4) === 5 && i > 5) { game.setHeld(NUT, 5); void grant(NUT, { key: "skull:5:nut" + i }); await game.frames(2); }
        }
        await game.frames(30);
        assert.deepEqual([nutsWaiting(game), game.storedData("profile")?.[GIFTS_KEY] ?? null], [0, null], "all came, and none is counted");
        const own = game.grants.filter((g) => g.key?.startsWith("skull:5:nut"));
        assert.equal(own.length, 3);
        if (closed) { await game.turnOff(); await game.frames(5); }
        game.loadSlot(1); fill();
        if (closed) await game.turnOn();
        await game.frames(1);
        assert.ok(nutsWaiting(game) >= n, `they wait (${nutsWaiting(game)})`);
        await clearAfterLoad(game, assert, "after it");
        await game.frames(700);
        assert.deepEqual(OTHERS.map(([item]) => held(item)), OTHERS.map(([, , most]) => most), "the other bags are whole");
        assert.ok(game.grants.filter((g) => g.key?.startsWith("skull:5:nut")).every((g) => g.state !== "queued"), "the seed's own came");
        // (into a bag that was full but for the room made: they come once he has room, one each, and no more)
        game.setHeld(NUT, NUTS - 8); await game.frames(120);
        assert.equal(held(NUT), NUTS - 5, "the seed's three");
        // (saved, and loaded: nothing comes twice)
        game.saveGame(1); await game.frames(5);
        game.loadSlot(1); game.setHeld(NUT, NUTS - 5); await game.frames(700);
        assert.deepEqual([held(NUT), allWaiting(game)], [NUTS - 5, 0]);
        assert.deepEqual(game.faults, []);
      },
    } satisfies Tests[string]])),
  "ammo: bug 907: twelve nuts of a seed's own wait, and nothing of an older version's: every one of them comes as he has room": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      const fill = (): void => { fullNuts(game); fullOthers(game); };
      fill(); setHow(game, "at least 5");
      game.saveGame(1); await game.frames(5);
      for (let i = 0; i < 12; i++) void grant(NUT, { key: "skull:5:own" + i });
      await game.frames(20);
      assert.equal(nutsWaiting(game), 12, "a full bag");
      game.loadSlot(1); fill();
      await game.frames(1200);
      assert.deepEqual([held(NUT), ...OTHERS.map(([item]) => held(item))], [NUTS, ...OTHERS.map(([, , most]) => most)], "the bags are full, as in the save");
      let came = 0;
      for (let i = 0; i < 4; i++) { game.setHeld(NUT, NUTS - 5); await game.frames(700); came += held(NUT)! - (NUTS - 5); }
      assert.equal(came, 12);
      assert.deepEqual(game.faults, []);
    },
  },
  "ammo: bug 907: with a full bag and no more than ten gifts that no count has, or with the settings off, the bag is let be": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      fullNuts(game); setHow(game, "at least 5");
      game.saveGame(1); await game.frames(5);
      for (const [n, on] of [[10, true], [40, false]] as const) {
        if (!on) game.setSetting("ammoPickups", 0);
        for (let i = 0; i < n; i++) { game.setHeld(NUT, 5); void grant(NUT, { count: 4 }); await game.frames(2); }
        game.loadSlot(1); fullNuts(game);
        for (let i = 0; i < 700; i++) { await game.frames(1); assert.equal(held(NUT), NUTS, `${n} wait, ${on ? "on" : "off"}`); }
        assert.equal(game.storedData("profile")?.[GIFTS_KEY], undefined, "nothing counted");
        game.setHeld(NUT, 5); game.saveGame(1); await game.frames(5);
      }
    },
  },
  // (the two that tell a game is on, goto.ts minigameNow and wheel.ts roundOn: this one only the first knows)
  "ammo: bug 834: nothing is taken in a minigame that lends Link no item either: Dampe's race": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const RACE = "Step_MiniGame_DampeRace";
      await inForce(game);
      game.setGameDataList({ enums: { [RACE]: ["Ready", "Playing"] } });
      game.setFlag(RACE, "Ready" as never, { kind: "enum" });
      fullNuts(game); setHow(game, "at least 5");
      game.saveGame(1); await game.frames(5);
      await nutGifts(game, 60, "at least 5");
      game.enterMap("Graveyard_Adult"); await game.frames(5);
      game.loadSlot(1); fullNuts(game);
      game.enterMap("Graveyard_Adult"); game.setFlag(RACE, "Playing" as never, { kind: "enum" });
      for (let i = 0; i < 500; i++) { await game.frames(1); assert.equal(held(NUT), NUTS, `the race, frame ${i}`); }
      game.setFlag(RACE, "Ready" as never, { kind: "enum" });
      await clearAfterLoad(game, assert, "after the race");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 944: infinite ammo lets what a minigame lent be, and nothing of it is made up in Link's own bag after it": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const SEED = "Item_DekuSeed", GALLERY = "Step_MiniGame_HitTarget", BOWLING = "Step_MiniGame_BombchuBowling";
      await inForce(game);
      game.setGameDataList({ enums: { [GALLERY]: ["Ready", "Playing", "Retry", "Finish"], [BOWLING]: ["Ready", "Playing"] } });
      game.setFlag(BOWLING, "Ready" as never, { kind: "enum" });
      const step = (s: string): void => { game.setFlag(GALLERY, s as never, { kind: "enum" }); };
      step("Ready");
      setHow(game, "infinite");
      game.enterMap("Market_Child");
      game.setHeld("Item_BulletBag_Large", 1);
      for (const own of [40, 5]) {
        game.setHeld(SEED, own); await game.frames(40);
        const n = given(game, SEED).length;
        // (the scene that lends: the count goes first, the game's step a moment after)
        game.setState({ mode: "movie" }); await game.frames(5);
        game.setHeld(SEED, 15); await game.frames(40);
        step("Playing"); await game.frames(20);
        game.setState({ mode: "play" }); await game.frames(40);
        for (let left = 14; left >= 10; left--) { game.setHeld(SEED, left); await game.frames(20); assert.equal(held(SEED), left, `own ${own}: a shot of the lent ones`); }
        step("Finish"); await game.frames(20);
        // (the scene that takes them back)
        game.setState({ mode: "movie" }); await game.frames(5);
        step("Ready"); await game.frames(20);
        game.setHeld(SEED, own); await game.frames(20);
        game.setState({ mode: "play" }); await game.frames(100);
        assert.equal(held(SEED), own, "his own bag as it was");
        assert.equal(given(game, SEED).length, n, `own ${own}: nothing asked in the round or after it`);
        // his own are made up again after it
        game.setHeld(SEED, own - 2); await game.frames(60);
        assert.equal(held(SEED), own, "after the round: made up as before");
        assert.deepEqual(given(game, SEED).slice(n), [2]);
      }
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 944: where a minigame's step can't be told infinite ammo goes on, and after its round Link's own bag is as it was": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      setHow(game, "infinite");
      // (no list of the game's names here: no step is told, as where Longshot can't read it)
      for (const [map, item, bag, lent, owns] of [
        ["Market_Child", "Item_Bombchu", "", 10, [0, 2, 20]],
        ["Market_Child", "Item_DekuSeed", "Item_BulletBag_Small", 15, [0, 2, 20, 30]],
        ["KakarikoVillage_Adult_Alternative", "Item_Arrow_Normal", "Item_Quiver_Small", 15, [0, 2, 20, 30]],
        ["GerudoFortress_Adult", "Item_Arrow_Normal", "Item_Quiver_Small", 20, [0, 2, 20, 30]],
      ] as const) {
        game.enterMap(map);
        if (bag) game.setHeld(bag, 1);
        for (const own of owns) {
          const why = `${map}, ${item}, own ${own}`;
          game.setHeld(item, own); await game.frames(40);
          game.setState({ mode: "movie" }); await game.frames(30);
          game.setHeld(item, lent); await game.frames(30);
          game.setState({ mode: "play" }); await game.frames(40);
          for (let k = 0; k < 3; k++) { game.setHeld(item, held(item)! - 1); await game.frames(40); }
          game.setState({ mode: "movie" }); await game.frames(30);
          game.setHeld(item, own); await game.frames(30);
          const n = given(game, item).length;
          game.setState({ mode: "play" }); await game.frames(100);
          assert.equal(held(item) ?? 0, own, `${why}: as it was`);
          assert.equal(given(game, item).length, n, `${why}: nothing asked after it`);
        }
        // (his own, used in that map: made up)
        const own = held(item)!;
        game.setHeld(item, own - 2); await game.frames(60);
        assert.equal(held(item), own, `${map}: his own`);
        game.enterMap("KokiriForest_Child"); game.setState({ mode: "movie" }); await game.frames(30);
        game.setHeld(item, 0); await game.frames(30); game.setState({ mode: "play" });
      }
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 944: the fishing pond lends no ammunition: infinite ammo goes on beside its step, and his own is right after a round": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const POND = "Step_MiniGame_Fishing";
      await inForce(game);
      setHow(game, "infinite");
      game.setGameDataList({ enums: { [POND]: ["Ready", "Step01"] } });
      const step = (s: string): void => { game.setFlag(POND, s as never, { kind: "enum" }); };
      for (const [map, item, bag] of [["HyruleField_Child", "Item_DekuSeed", "Item_BulletBag_Large"], ["HyruleField_Adult", "Item_Arrow_Normal", "Item_Quiver_Large"]] as const) {
        step("Ready");
        game.enterMap(map);
        game.setHeld(bag, 1); game.setHeld(item, 40); await game.frames(40);
        const usedAndBack = async (why: string): Promise<void> => {
          game.setHeld(item, 38); await game.frames(60);
          assert.equal(held(item), 40, `${map}: ${why}`);
        };
        // (a round: its scenes lend the rod and take it back)
        game.setState({ mode: "movie" }); await game.frames(30);
        step("Step01"); await game.frames(30);
        game.setState({ mode: "play" }); await game.frames(300);
        assert.equal(held(item), 40, `${map}: in the round`);
        await usedAndBack("used beside the pond's step (left behind, or in its round)");
        game.setState({ mode: "movie" }); await game.frames(30);
        step("Ready"); await game.frames(30);
        const n = given(game, item).length;
        game.setState({ mode: "play" }); await game.frames(100);
        assert.equal(held(item), 40, `${map}: after the round`);
        assert.equal(given(game, item).length, n, `${map}: nothing asked after it`);
        await usedAndBack("used after the round");
      }
      assert.equal(game.logs.some((l) => l.text.includes("infinite ammo waits")), false);
      assert.deepEqual(game.faults, []);
    },
  },

  // (every use counts as the game shows it: a shot goes at the press, a stick when it has burned down, the scene on by then)
  "ammo: infinite ammo: the last stick that lights a torch and the last arrow at an eye are given back after the scene they start": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      setHow(game, "infinite");
      for (const [map, item, bag, before, scene] of [
        ["DekuTree", "Item_DekuStick", "Item_StickBag_Small", -1, 180],
        ["ForestTemple", "Item_Arrow_Normal", "Item_Quiver_Small", 5, 180],
        ["ForestTemple", "Item_Arrow_Normal", "Item_Quiver_Small", 14, 60],
      ] as const) for (const own of [1, 10]) {
        const why = `${item}, own ${own}, ${before < 0 ? "gone in the scene" : `gone ${before} frames before it`}`;
        game.enterMap(map);
        // (off while the bag is set: fewer than the case before is no use of them)
        setHow(game, "at least 5"); await game.frames(20);
        game.setHeld(bag, 1); game.setHeld(item, own); await game.frames(20);
        setHow(game, "infinite"); await game.frames(60);
        const n = given(game, item).length;
        if (before >= 0) { game.setHeld(item, own - 1); await game.frames(before); }
        game.setState({ mode: "movie" }); await game.frames(scene / 2);
        if (before < 0) game.setHeld(item, own - 1);
        await game.frames(scene / 2);
        game.setState({ mode: "play" }); await game.frames(100);
        assert.equal(held(item), own, `${why}: given back`);
        assert.deepEqual(given(game, item).slice(n), [1], `${why}: one, once`);
        // (another scene after it takes and gives nothing)
        game.setState({ mode: "movie" }); await game.frames(60);
        game.setState({ mode: "play" }); await game.frames(100);
        assert.equal(held(item), own, `${why}: after the next scene`);
      }
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 944: a scene that begins on the map of a minigame and ends on another takes what was lent, and nothing is made up for it": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      setHow(game, "infinite");
      // (no list of the game's names here: no step is told, so what he holds in a round is remembered as his)
      for (const [map, item, bag] of [
        ["Market_Child", "Item_Bombchu", ""],
        ["GerudoFortress_Adult", "Item_Arrow_Normal", "Item_Quiver_Small"],
      ] as const) for (const own of [0, 3]) {
        const why = `${map}, ${item}, own ${own}`;
        game.enterMap(map);
        if (bag) game.setHeld(bag, 1);
        game.setState({ mode: "movie" }); await game.frames(30);
        game.setHeld(item, 10); await game.frames(30);
        game.setState({ mode: "play" }); await game.frames(60);
        const n = given(game, item).length;
        // (out of the round's map before the next look, and the scene goes on there: only there is the bag his again)
        game.enterMap("KokiriForest_Child"); game.setState({ mode: "movie" }); await game.frames(30);
        game.setHeld(item, own); await game.frames(30);
        game.setState({ mode: "play" }); await game.frames(100);
        assert.equal(held(item) ?? 0, own, `${why}: as it was`);
        assert.equal(given(game, item).length, n, `${why}: nothing asked`);
      }
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 944: a scene in ordinary play takes no refill that was due a look before it, nor does the menu; a told round is said once a map visit": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const ARROW = "Item_Arrow_Normal", ARCHERY = "Step_Minigame_HorsebackArchery";
      await inForce(game);
      game.setGameDataList({ enums: { [ARCHERY]: ["Ready", "Playing", "Finish"] } });
      const step = (s: string): void => { game.setFlag(ARCHERY, s as never, { kind: "enum" }); };
      const said = (): number => game.logs.filter((l) => l.text.includes("infinite ammo waits")).length;
      step("Ready");
      setHow(game, "infinite");
      game.setHeld("Item_Quiver_Large", 1);
      game.enterMap("GerudoFortress_Adult");
      game.setHeld(ARROW, 30); await game.frames(40);
      // (a chest or a talk, a quarter of a second after the shot or later)
      game.setHeld(ARROW, 28); await game.frames(16);
      game.setState({ mode: "movie" }); await game.frames(60);
      game.setState({ mode: "play" }); await game.frames(60);
      assert.equal(held(ARROW), 30, "the refill due before the scene");
      // (the menu, at once after it)
      game.setHeld(ARROW, 28);
      game.setState({ mode: "paused" }); await game.frames(60);
      game.setState({ mode: "play" }); await game.frames(60);
      assert.equal(held(ARROW), 30, "after the menu");
      assert.equal(said(), 0);
      for (const visit of [1, 2]) {
        for (let round = 0; round < 2; round++) {
          step("Playing"); await game.frames(40);
          game.setHeld(ARROW, held(ARROW)! - 1); await game.frames(60);
          step("Ready"); await game.frames(40);
        }
        assert.equal(held(ARROW), 30 - 2 * visit, "none made up in a round");
        assert.equal(said(), visit, `visit ${visit}: said once`);
        game.enterMap("KokiriForest_Child"); await game.frames(40);
        game.enterMap("GerudoFortress_Adult"); await game.frames(40);
      }
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: a few gifts come back as they did, and with the settings off nothing is ever taken or given": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inForce(game);
      fullNuts(game); setHow(game, "at least 5");
      game.saveGame(1); await game.frames(5);
      const lowest = async (frames: number): Promise<number> => {
        let low = NUTS;
        for (let i = 0; i < frames; i++) { await game.frames(1); low = Math.min(low, held(NUT)!); }
        return low;
      };
      await nutGifts(game, 8, "at least 5");
      game.loadSlot(1); fullNuts(game);
      assert.equal(await lowest(700), NUTS, "eight waiting hold nothing up: the bag is not touched");
      assert.ok(await seedItem(game) <= 10);
      // (off: another's pile of the mod's own is left alone)
      game.setSetting("ammoPickups", 0); await game.frames(2);
      for (let i = 0; i < 30; i++) void grant(NUT, { key: "test:other:" + i });
      game.loadSlot(1); fullNuts(game);
      const before = game.grants.length;
      assert.equal(await lowest(700), NUTS, "off: the bag is not touched");
      assert.equal(game.grants.length, before, "off: nothing asked");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 308 fills an earned bag once, leaving automatic and helper bags alone": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      const bag = "Item_NutBag_Small", nuts = "Item_DekuNut";
      const fills = () => game.grants.filter(g => g.item === nuts).map(g => g.count);
      game.setHeld(nuts, 0);
      game.takeItem(bag, 1, "putBack");
      await game.frames(30);
      assert.deepEqual(fills(), [], "a first nut's auto-bag has no refill");
      void grant(bag, { key: "holder:5:" + bag });
      await game.frames(30);
      assert.deepEqual(fills(), [], "a helper bag has no refill");
      game.setHeld(bag, 0);
      void grant(bag);   // pickswap gives the resolved reward without a key
      await game.frames(60);
      assert.deepEqual(fills(), [20], "a first bag from a Skulltula should come with 20 nuts");
      assert.equal(game.grants.find(g => g.item === nuts)?.key, "bag-fill:5:" + bag, "fill key belongs to this seed");
      game.setHeld(nuts, 4);
      game.takeItem("Item_NutBag_Medium", 1, "event");
      game.takeItem("Item_NutBag_Medium", 1, "event");
      await game.frames(60);
      assert.deepEqual(fills(), [20, 26], "fill only the shortfall once");
      game.takeItem("Item_NutBag_Large", 1, "bought");
      await game.frames(2);
      game.setHeld(nuts, 40);
      await game.frames(60);
      assert.deepEqual(fills(), [20, 26], "a bag filled by the game needs nothing");
      game.setHeld("Item_DekuStick", 0);
      game.takeItem("Item_StickBag_Small", 1, "bought");
      await game.frames(60);
      assert.deepEqual(game.grants.filter(g => g.item === "Item_DekuStick").map(g => g.count), [10], "a bought first stick bag");
      game.setHeld("Item_DekuStick", 0);
      game.takeItem("Item_StickBag_Small", 1, "bought");
      await game.frames(60);
      assert.deepEqual(game.grants.filter(g => g.item === "Item_DekuStick").map(g => g.count), [10], "replaying the same bag cannot grant another fill");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 312 counts a first stick whose pouch count appears after the pickup, never across loads": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      const stick = "Item_DekuStick", drop = "Obj_DekuStick";
      game.setHeld(stick, 0);
      game.takeItem("Item_StickBag_Small", 1, "putBack");
      game.takeItem(drop, 1, "pickedUp");
      await game.frames(2);
      game.setHeld(stick, 1);
      await game.frames(60);
      assert.deepEqual(given(game, stick), [4], "the first stick needs four more");
      game.saveGame(2);
      await game.frames(3);
      // Saved grants without keys leave Longshot's queue. Compare with what
      // remained after the save, not the unsaved pickup's queue entry.
      const saved = game.grants.filter(g => g.item === stick).map(g => g.count);
      game.setHeld(stick, 0);
      game.takeItem(drop, 1, "pickedUp");
      game.takeItem("Item_StickBag_Medium", 1, "bought");
      await game.frames(2);
      game.loadSlot(2);
      await game.frames(2);
      game.setHeld(stick, 1);
      await game.frames(60);
      assert.deepEqual(game.grants.filter(g => g.item === stick).map(g => g.count), saved, "no delayed refill from before load");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: pure: a world pick-up's ammunition, how many more, what infinite ammo gives back; the owner's settings": (_game, assert) => {
    assert.equal(pickupAmmo("Obj_DekuNut"), "Item_DekuNut");
    assert.equal(pickupAmmo("Obj_DekuSeed"), "Item_DekuSeed");
    assert.equal(pickupAmmo("Obj_DekuStick"), "Item_DekuStick");
    assert.equal(pickupAmmo("Obj_ArrowBundle_10"), "Item_Arrow_Normal", "an arrow bundle by its name's start");
    assert.equal(pickupAmmo("Obj_Bomb"), "Item_Bomb");
    assert.equal(pickupAmmo("Obj_Bombchu"), null, "a Bombchu's pick-up is no bomb's");
    assert.equal(pickupAmmo("Item_DekuNut"), null, "a chest's or a shop's nuts are no pick-up");
    assert.equal(pickupAmmo("Obj_Rupee_Green"), null);
    assert.equal(pickupAmmo("Obj_M8065adcf_Pick15"), null, "a seed's own pick-up (pickswap.ts) is no ammunition");
    assert.equal(pickupExtra(1, 1), 4, "5 each: one nut, 4 more");
    assert.equal(pickupExtra(1, 5), 0);
    assert.equal(pickupExtra(1, 10), 0, "a bundle of 10 is left as it is");
    assert.ok(pickupExtra(2, 1) >= 99, "the bag filled: more than any bag holds");
    assert.equal(pickupExtra(0, 1), 0, "as the game has them");
    const none = new Set<string>();
    let r = ammoBack({}, { Item_Bomb: 20, Item_DekuNut: 0, Item_Bombchu: null }, none);
    assert.deepEqual(r.give, {}, "the first look remembers");
    assert.equal(r.seen.Item_Bomb, 20);
    r = ammoBack(r.seen, { Item_Bomb: 18, Item_DekuNut: 0 }, none);
    assert.deepEqual(r.give, { Item_Bomb: 2 }, "two used: two given back");
    assert.equal(r.seen.Item_Bomb, 20, "remembered as it was: the give brings it back");
    assert.deepEqual(ammoBack(r.seen, { Item_Bomb: 18 }, new Set(["Item_Bomb"])).give, {}, "not twice while the give is on its way");
    assert.equal(ammoBack(r.seen, { Item_Bomb: 30 }, none).seen.Item_Bomb, 30, "a bigger bag's count is the new one");
    assert.deepEqual(ammoBack({ Item_DekuNut: 0 }, { Item_DekuNut: 0 }, none).give, {}, "what Link never had is never given");
    assert.ok(KEPT.includes("Item_Bombchu") && KEPT.length === 6);

    assert.equal(OWNER.rando_ammo_pickups, 1, "the owner: 5 each");
    assert.equal(OWNER.rando_rupee_fill, 1, "the owner: rupees fill the wallet");
    assert.equal(OWNER.rando_infinite_ammo, 0, "the owner: infinite ammo off");
    assert.deepEqual(ammoWanted(cutSettings()), { ammoPickups: 1, rupeeFill: true, infiniteAmmo: false }, "the cut keeps the owner's");
    assert.deepEqual(ammoWanted({ rando_ammo_pickups: "2", rando_rupee_fill: "0", rando_infinite_ammo: "1" }),
      { ammoPickups: 2, rupeeFill: false, infiniteAmmo: true }, "settings read as text");
    assert.deepEqual(ammoWanted({}), { ammoPickups: 0, rupeeFill: false, infiniteAmmo: false }, "none: all off");
    assert.deepEqual(ammoWanted({ rando_ammo_pickups: 7 }), { ammoPickups: 0, rupeeFill: false, infiniteAmmo: false }, "an unknown mode: off");
  },

  "ammo: with the seed in force (the owner's settings): a nut picked up gives 4 more, a rupee fills the wallet; a chest's, a bagless pick-up and the mod's own are left": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      assert.deepEqual(said(game, "qol: "), ["qol: ammo pick-ups 5 each, rupees fill the wallet, infinite ammo off"], "started once, with the seed");

      game.setHeld("Item_NutBag_Small", 1);   // (Link's nuts in their bag: holders.ts gives none)
      game.setHeld("Item_DekuNut", 3);
      await game.frames(2);
      game.takeItem("Obj_DekuNut", 1, "pickedUp");
      await game.waitFor(() => given(game, "Item_DekuNut").length > 0, 120);
      assert.deepEqual(given(game, "Item_DekuNut"), [4], "a nut picked up: 4 more, 5 in all");

      game.takeItem("Item_DekuNut", 1, "event");
      game.takeItem("Obj_ArrowBundle_10", 10, "pickedUp");
      await game.frames(30);
      assert.deepEqual(given(game, "Item_DekuNut"), [4], "a chest's or a gift's nuts: nothing more");
      assert.deepEqual(given(game, "Item_Arrow_Normal"), [], "arrows with no quiver: nothing given (only what Link carries)");

      game.setPlayer({ rupees: 25, maxRupees: 99 });
      game.takeItem("Obj_Rupee_Red", 1, "pickedUp");   // (one red rupee: the game adds its 20, 45 in the wallet)
      await game.waitFor(() => given(game, "Obj_Rupee_Green").length > 0, 180);
      assert.deepEqual(given(game, "Obj_Rupee_Green"), [54], "the wallet filled from 45 after the pick-up's own add, as green rupees (the game's own add)");

      game.setPlayer({ rupees: 99, maxRupees: 99 });
      game.takeItem("Obj_Rupee_Green", 1, "pickedUp");
      await game.frames(60);
      assert.deepEqual(given(game, "Obj_Rupee_Green"), [54], "a full wallet: nothing");
      game.setPlayer({ rupees: 30, maxRupees: 99 });
      game.takeItem("Item_Rupee_Red", 1, "event");
      await game.frames(60);
      assert.deepEqual(given(game, "Obj_Rupee_Green"), [54], "a gift's or a chest's rupees: nothing");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: a wallet's fill asked in one save is not given in the save loaded before it came; the next pick-up fills again": {
    fake: true, run: async (game, assert) => {
      // (review finding, 2026-12-22: the fill comes a moment after the pick-up; a save loaded in that moment got it)
      const gives: [string, number][] = [], timers: (() => void)[] = [];
      let rupees = 50;
      const io: AmmoIO = {
        grant: async (item, count) => { gives.push([item, count]); return "given"; },
        held: () => 0, wallet: () => ({ rupees, max: 99 }), later: (_s, fn) => { timers.push(fn); },
      };
      await game.start();
      await game.frames(2);
      startAmmo(() => ({ ammoPickups: 0, rupeeFill: true, infiniteAmmo: false }), "5", io);
      const pick = async (): Promise<void> => { game.takeItem("Obj_Rupee_Green", 1, "pickedUp"); await game.frames(2); };
      // the save played: filled, a moment later
      await pick();
      assert.equal(timers.length, 1);
      timers.shift()!();
      assert.deepEqual(gives, [["Obj_Rupee_Green", 49]]);
      // a pick-up, then another save loaded before its moment came: nothing given there
      await pick();
      game.saveGame(1); await game.frames(2);
      game.loadSlot(1); await game.frames(4);
      rupees = 10;
      assert.equal(timers.length, 1);
      timers.shift()!();
      assert.deepEqual(gives, [["Obj_Rupee_Green", 49]], "the other save's wallet is left as it is");
      // the save loaded: its own pick-up fills (the fill on its way was the other save's, forgotten at the load)
      await pick();
      assert.equal(timers.length, 1, "a new fill is asked");
      timers.shift()!();
      assert.deepEqual(gives, [["Obj_Rupee_Green", 49], ["Obj_Rupee_Green", 89]]);
    },
  },

  "ammo: infinite ammo gives back what was used, never what Link never had; the mod's own grants are passed over": {
    fake: true, run: async (game, assert) => {
      // (the entry holds play without a seed in force: the grants are the test's, as the game would take them)
      const gives: [string, number][] = [];
      let rupees = 10;
      const heldNow: Record<string, number> = { Item_Bomb: 20, Item_DekuStick: 0 };
      // (and its time: frames, as the held game's own clock stands still)
      const io: AmmoIO = {
        grant: async (item, count) => { gives.push([item, count]); if (item in heldNow) heldNow[item] += count; return "given"; },
        held: (item) => heldNow[item] ?? null,
        wallet: () => ({ rupees, max: 200 }),
        later: (_s, fn) => { let n = 0; const sub = update.on(() => { if (++n === 10) { sub.off(); fn(); } }); },
      };
      await game.start();
      await game.frames(2);
      startAmmo(() => ({ ammoPickups: 2, rupeeFill: true, infiniteAmmo: true }), "5", io);
      await game.frames(30);
      assert.deepEqual(gives, [], "the first look remembers");
      heldNow.Item_Bomb = 17;
      await game.frames(30);
      assert.deepEqual(gives, [["Item_Bomb", 3]], "three bombs used: three given back");
      await game.frames(30);
      assert.equal(heldNow.Item_Bomb, 20);
      assert.deepEqual(gives, [["Item_Bomb", 3]], "back at 20: nothing more; sticks never had: nothing");

      heldNow.Item_DekuSeed = 5;
      game.takeItem("Obj_DekuSeed", 5, "pickedUp");
      await game.frames(30);
      assert.deepEqual(gives.slice(1), [["Item_DekuSeed", 99]], "Fill the bag: a seed pick-up fills it");
      rupees = 10;
      game.takeItem("Obj_Rupee_Blue", 5, "pickedUp");
      game.takeItem("Obj_Rupee_Green", 1, "pickedUp");
      await game.frames(60);
      assert.deepEqual(gives.slice(2), [["Obj_Rupee_Green", 190]], "two rupees in one moment: one fill");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: the three settings changed during a game work at once, on and off; the Seed tab says them as they are": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      game.setHeld("Item_NutBag_Small", 1);
      game.setHeld("Item_DekuNut", 3);
      await game.frames(30);
      const nut = async () => { game.takeItem("Obj_DekuNut", 1, "pickedUp"); await game.frames(30); return given(game, "Item_DekuNut"); };
      const rupee = async () => { game.setPlayer({ rupees: 25, maxRupees: 99 }); game.takeItem("Obj_Rupee_Red", 1, "pickedUp"); await game.frames(90); return given(game, "Obj_Rupee_Green"); };
      assert.deepEqual(await nut(), [4], "At least five, as the seed was made");
      game.setSetting("ammoPickups", 0); await game.frames(2);
      assert.deepEqual(await nut(), [4], "Normal: nothing more");
      game.setSetting("ammoPickups", 2); await game.frames(2);
      assert.deepEqual(await nut(), [4, 99], "Fill bag");
      game.setSetting("rupeeFill", false); await game.frames(2);
      assert.deepEqual(await rupee(), [], "off: the rupee alone");
      game.setSetting("rupeeFill", true); await game.frames(2);
      assert.equal((await rupee()).length, 1, "on: the wallet filled");
      game.setSetting("ammoPickups", 0); await game.frames(2);
      const n = given(game, "Item_DekuNut").length;
      game.setHeld("Item_DekuNut", 10); await game.frames(40);
      game.setHeld("Item_DekuNut", 8); await game.frames(40);
      assert.equal(given(game, "Item_DekuNut").length, n, "infinite ammo off: used is used");
      game.setSetting("infiniteAmmo", true); await game.frames(40);
      assert.equal(given(game, "Item_DekuNut").length, n, "turned on: what was used before is not given back");
      game.setHeld("Item_DekuNut", 5); await game.frames(40);
      assert.deepEqual(given(game, "Item_DekuNut").slice(n), [3], "on: given back");
      game.setSetting("infiniteAmmo", false); await game.frames(40);
      game.setHeld("Item_DekuNut", 1); await game.frames(40);
      game.setSetting("infiniteAmmo", true); await game.frames(40);
      assert.deepEqual(given(game, "Item_DekuNut").slice(n), [3], "off and on again: the counts looked at afresh");
      const said4 = liveLines({ rando_ammo_pickups: 0, rando_rupee_fill: 1, rando_infinite_ammo: 1, rando_fast_crawl: 0 });
      assert.deepEqual(said4, ["Ammo pickups — Normal", "Rupees fill wallet — On", "Infinite ammo — On", "Faster crawling — Off"]);
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: pick-ups with a full bag leave no gift waiting, over another save and a restart too: the mod runs on, a seed's item comes at once, and nuts used are made up as before": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      const nuts = "Item_DekuNut";
      const waiting = (): number => game.grants.filter((g) => g.item === nuts && g.state === "queued").length;
      const full = (): void => { game.setHeld("Item_NutBag_Small", 1); game.setHeld(nuts, 20); game.setMost(nuts, 20); };
      const pick = async (n: number): Promise<void> => {
        for (let i = 0; i < n && !game.stopped; i++) { game.takeItem("Obj_DekuNut", 1, "pickedUp"); await game.frames(2); }
        await game.frames(30);
      };
      full();
      for (const mode of [1, 2]) {
        game.setSetting("ammoPickups", mode);
        await game.frames(2);
        await pick(270);
        assert.deepEqual(game.faults, [], `mode ${mode}: no ask is refused`);
        assert.ok(!game.stopped, `mode ${mode}: the mod runs on`);
        assert.equal(waiting(), 0, `mode ${mode}: nothing waits`);
      }
      // another slot, back, and a restart of the mod (its memory gone, Longshot's queue kept): the pile does not grow
      game.saveGame(1); await game.frames(5);
      game.saveGame(2); await game.frames(5);
      for (const slot of [1, 2, 1]) { game.loadSlot(slot); await game.frames(60); full(); await pick(30); }
      assert.equal(waiting(), 0, "nor after loads");
      await game.turnOff(); await game.frames(5);
      await game.turnOn(); await game.frames(300);
      full();
      await pick(30);
      assert.equal(waiting(), 0, "nor after a restart");
      void grant("Item_Hammer", { key: "test:834" });
      await game.frames(20);
      assert.equal(game.grants.find((g) => g.key === "test:834")?.state, "given", "a seed's item is not held up");
      game.setSetting("ammoPickups", 2);
      game.setHeld(nuts, 3);
      await pick(1);
      assert.equal(held(nuts), 20, "room again: a pick-up fills the bag");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: bug 834: nothing is asked only when the count is just what the largest bag he has holds; with no bag known, each kind has its own limit": {
    fake: true, run: async (game, assert) => {
      const gives: [string, number][] = [];
      const answers: (() => void)[] = [];
      let looks: (() => void)[] = [];
      const bag: Record<string, number> = { Item_DekuNut: 20, Item_NutBag_Small: 1, Item_Arrow_Normal: 3, Item_Quiver_Small: 1 };
      const io: AmmoIO = {
        grant: (item, count) => { gives.push([item, count]); return new Promise((done) => { answers.push(() => done("given")); }); },
        held: (item) => bag[item] ?? null, wallet: () => null, later: (_s, fn) => { looks.push(fn); },
      };
      await game.start();
      await game.frames(2);
      startAmmo(() => ({ ammoPickups: 1, rupeeFill: false, infiniteAmmo: false }), "5", io);
      /** How many are asked at once, and how many at the look a moment later (the pouch holding `after` by then). */
      const pick = async (n: number, what = "Obj_DekuNut", then: () => void = () => {}): Promise<[number, number]> => {
        const from = gives.length;
        for (let i = 0; i < n; i++) { game.takeItem(what, 1, "pickedUp"); await game.frames(2); }
        const now = gives.length - from;
        then();
        for (const look of looks.splice(0)) look();
        return [now, gives.length - from - now];
      };
      assert.deepEqual(await pick(5), [0, 0], "20 of 20: full");
      assert.deepEqual(await pick(1, "Obj_ArrowBundle_1"), [1, 0], "arrows have room: asked at once");
      bag.Item_DekuNut = 19;
      assert.deepEqual(await pick(1, undefined, () => { bag.Item_DekuNut = 20; }), [0, 0], "the last place filled by the pick-up itself");
      bag.Item_DekuNut = 18;
      assert.deepEqual(await pick(1, undefined, () => { bag.Item_DekuNut = 19; }), [0, 1], "one place left: asked");
      bag.Item_DekuNut = 20; bag.Item_NutBag_Medium = 1;
      assert.deepEqual(await pick(1), [1, 0], "a bigger bag: 20 of 30 has room");
      bag.Item_DekuNut = 30;
      assert.deepEqual(await pick(1), [0, 0], "30 of 30: full");
      bag.Item_DekuNut = 31;
      assert.deepEqual(await pick(1), [1, 0], "more than the bag we know of holds: it is not known, so asked");
      for (const [ammo, drop, stem, sizes] of [["Item_Bomb", "Obj_Bomb", "Item_BombBag_", [20, 30, 40]], ["Item_DekuSeed", "Obj_DekuSeed", "Item_BulletBag_", [30, 40, 50]],
        ["Item_DekuStick", "Obj_DekuStick", "Item_StickBag_", [10, 20, 30]], ["Item_Arrow_Normal", "Obj_ArrowBundle_1", "Item_Quiver_", [30, 40, 50]]] as const) {
        for (const [i, size] of ["Small", "Medium", "Large"].entries()) {
          bag[stem + size] = 1;
          bag[ammo] = sizes[i];
          assert.deepEqual(await pick(1, drop), [0, 0], `${sizes[i]} ${ammo}: full`);
          bag[ammo] = sizes[i] - 1;
          assert.deepEqual(await pick(1, drop), [0, 1], `${sizes[i] - 1} ${ammo}: room for one`);
        }
      }
      for (const a of answers.splice(0)) a();
      await game.frames(2);

      // a bag we cannot tell: asked, but never so many of one kind unanswered that Longshot refuses (256 of a mod's)
      for (const size of ["Small", "Medium", "Large"]) { bag["Item_NutBag_" + size] = 0; bag["Item_StickBag_" + size] = 0; }
      bag.Item_DekuNut = 20; bag.Item_DekuStick = 10;
      const [nutsAsked] = await pick(300);
      assert.ok(nutsAsked >= 20 && nutsAsked * 5 <= 200, `${nutsAsked} nuts' gifts open, five kinds well under 256`);
      game.saveGame(1); await game.frames(2);
      game.saveGame(2); await game.frames(2);
      game.loadSlot(1); await game.frames(4);
      looks = [];
      assert.deepEqual(await pick(3, "Obj_DekuStick"), [3, 0], "the nuts' gifts do not hold up the sticks', in another save either");
      for (const a of answers.splice(0)) a();
      await game.frames(2);
      assert.deepEqual(await pick(1), [1, 0], "answered: asked again");
      assert.deepEqual(game.faults, []);
    },
  },

  "ammo: pure: the four settings a game can change are no part of a seed's stamp; every other one is, and the Seed ID keeps all": (_game, assert) => {
    const s = nextSeedDefaults(), st = settingsStamp(s);
    for (const [k, v] of [["rando_ammo_pickups", 2], ["rando_rupee_fill", 1], ["rando_infinite_ammo", 1], ["rando_fast_crawl", Number(!s.rando_fast_crawl)]] as const) {
      assert.equal(settingsStamp({ ...s, [k]: v }), st, k);
      assert.equal(seedOptions({ ...s, [k]: v }), seedOptions(s), k);
      assert.notEqual(encodeOptions({ ...s, [k]: v }), encodeOptions(s), k + " in the Seed ID");
    }
    for (const k of ["rando_hints", "rando_chest_size", "rando_fast_push", "rando_start_rupees", "rando_no_logic"]) {
      const t = { ...s, [k]: Number(!s[k]) };
      assert.notEqual(settingsStamp(t), st, k);
      if (k !== "rando_no_logic") assert.notEqual(seedOptions(t), seedOptions(s), k);
    }
  },
} satisfies Tests;
