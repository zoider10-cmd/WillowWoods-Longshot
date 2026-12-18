// The R item wheel with one usable item (bug 57): src/wheel.ts. Willow Woods lowered the game's count of two with a
// code patch (willow-woods-wheel); Way 2 assigns the one usable item with items.selectNativeItem when nothing is.
// Fake game: main.test.ts's made-up maps, the seed in force (trust), as ammo.test.ts. The fake game's Quick Select
// knows four items (Longshot's testing_game native_hud.rs): Weapon_Range_Bow and Item_Arrow_Fire (an adult's),
// Item_DinFire and Item_NayruLove (either age's).

import type { FakeGame, Tests } from "longshot/testing";
import { MAP_A, MAP_B, setUp } from "./main.test.ts";
import { LOOK_EVERY, WHEEL_ITEMS, lookOnce, oneToAssign, type Answer, type WheelIo } from "../src/wheel.ts";

async function inForce(game: FakeGame): Promise<void> {
  setUp(game, 5);
  await game.start();
  game.enterMap(MAP_A, { age: "child" });
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  game.fresh();
  await game.frames(1);
  game.enterMap(MAP_B, { age: "child" });
  await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
}

const said = (game: FakeGame, start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);

/** A made-up game: what Link holds that his age can use, and what is assigned. */
function madeIo(usable: string[], assigned: string | null, can = true): WheelIo & { picks: string[]; now: () => string | null } {
  let on = assigned;
  const picks: string[] = [];
  return {
    picks, now: () => on,
    eligible: (n): Answer => (can ? usable.includes(n) : null),
    selected: (n): Answer => (can ? on === n : null),
    select: (n) => { picks.push(n); on = n; return true; },
    state: () => ({ mode: "play", age: "child", loading: false }),
  };
}

export default {
  "wheel: Bug 303: never replace the invisible loan during Bowling or the shooting gallery": (_game, assert) => {
    for (const step of ["Playing", "Retry", "Finish", null]) {
      const io = madeIo(["Item_WeirdEgg"], null);
      const loan = { ...io, gameStep: () => step };
      assert.equal(lookOnce(loan), false, "wait until the loan ends");
      assert.deepEqual(io.picks, []);
      lookOnce({ ...io, gameStep: () => "Ready" });
      assert.deepEqual(io.picks, ["Item_WeirdEgg"]);
    }
  },
  "wheel: Bug 303: empty after the round until an item arrives, and a player's empty-ammo choice stays": (_game, assert) => {
    const usable: string[] = [];
    const io = madeIo(usable, null);
    const after = { ...io, gameStep: () => "Ready" };
    assert.equal(lookOnce(after, true), false);
    assert.deepEqual(io.picks, []);
    usable.push("Item_WeirdEgg");
    assert.equal(lookOnce(after), true);
    assert.deepEqual(io.picks, ["Item_WeirdEgg"]);
    for (const item of ["Item_Bombchu", "Weapon_Range_SlingShot", "Weapon_Range_Bow"]) {
      const choice = madeIo(usable, item);
      lookOnce({ ...choice, gameStep: () => "Ready" });
      assert.deepEqual(choice.picks, []);
    }
  },
  "wheel: Bug 301: a child can use the Weird Egg even when the slot points at an unusable Hammer": (_game, assert) => {
    const io = madeIo(["Item_WeirdEgg"], "Item_Hammer");
    assert.equal(lookOnce(io), true);
    assert.deepEqual(io.picks, ["Item_WeirdEgg"]);
    assert.equal(lookOnce(io), true);
    assert.equal(io.picks.length, 1);
    const two = madeIo(["Item_WeirdEgg", "Item_Boomerang"], "Item_Hammer");
    lookOnce(two);
    assert.deepEqual(two.picks, []);
  },
  "wheel: Bug 301: a gift can settle after the first inventory check": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      await game.frames(LOOK_EVERY * 4);
      const gift = game.give("Item_Hammer", 1);
      await game.frames(LOOK_EVERY + 5);
      await gift;
      game.setHeld("Item_DinFire", 1);
      await game.frames(LOOK_EVERY * 5);
      assert.equal(said(game, "wheel: Item_DinFire").length, 1, "late usable item should be assigned once");
    },
  },
  "wheel: pure: the one usable item is assigned when nothing is; never over a choice; two or more left to the game's wheel": (_game, assert) => {
    const e = (xs: string[]): Record<string, Answer> => Object.fromEntries(WHEEL_ITEMS.map((n) => [n, xs.includes(n)]));
    assert.deepEqual(oneToAssign(e(["Item_Hookshot"]), e([])), { item: "Item_Hookshot", sure: true });
    assert.deepEqual(oneToAssign(e(["Item_Hookshot"]), e(["Item_Hookshot"])), { item: null, sure: true }, "already on");
    assert.deepEqual(oneToAssign(e(["Item_Hookshot"]), e(["Item_Bottle_Milk"])), { item: null, sure: true }, "a choice kept");
    assert.deepEqual(oneToAssign(e(["Item_Hookshot", "Item_Boomerang"]), e([])), { item: null, sure: true }, "two: the wheel opens");
    assert.deepEqual(oneToAssign(e([]), e([])), { item: null, sure: true });
    assert.deepEqual(oneToAssign({ ...e(["Item_Hookshot"]), Item_Bomb: null }, e([])), { item: null, sure: false }, "the game can't say: asked again");
    // (the names: the wheel's own spellings, each once; the bow and the slingshot as weapons)
    assert.equal(new Set(WHEEL_ITEMS).size, WHEEL_ITEMS.length);
    for (const n of ["Weapon_Range_Bow", "Weapon_Range_SlingShot", "Item_Hookshot", "Item_Boomerang", "Item_DinFire", "Item_Ocarina_Fairy", "Item_Bottle"])
      assert.ok(WHEEL_ITEMS.includes(n), n);

    let io = madeIo(["Item_Hookshot"], null);
    assert.equal(lookOnce(io), true);
    assert.deepEqual(io.picks, ["Item_Hookshot"]);
    io = madeIo(["Item_Hookshot"], "Item_Ocarina_Fairy");
    assert.equal(lookOnce(io), true);
    assert.deepEqual(io.picks, [], "never over a choice");
    io = madeIo(["Item_Hookshot"], null, false);
    assert.equal(lookOnce(io), false, "not known: looked at again");
    assert.deepEqual(io.picks, []);
  },

  "wheel: in the fake game: young Link's one usable item assigned without the pause menu; a second leaves the choice": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      game.setHeld("Weapon_Range_Bow", 1);   // (an adult's: not usable by a child, not counted)
      const din = game.give("Item_DinFire", 1);   // (an item reaching Link: looked at again)
      await game.frames(LOOK_EVERY * 3);
      await din;
      assert.deepEqual(said(game, "wheel:"), ["wheel: Item_DinFire the one usable item, nothing assigned: assigned"]);
      // (a second item: Din's Fire stays the choice, nothing more assigned)
      const nayru = game.give("Item_NayruLove", 1);
      await game.frames(LOOK_EVERY * 3);
      await nayru;
      assert.equal(said(game, "wheel:").length, 1, said(game, "wheel:").join(" | "));
    },
  },

  "wheel: in the fake game: two usable items and nothing assigned: left to the game's wheel": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      game.setHeld("Item_DinFire", 1);
      const nayru = game.give("Item_NayruLove", 1);
      await game.frames(LOOK_EVERY * 3);
      await nayru;
      assert.deepEqual(said(game, "wheel:"), []);
    },
  },
} satisfies Tests;
