// Ammo pick-ups (rando_ammo_pickups), rupees fill the wallet (rando_rupee_fill) and infinite ammo (rando_infinite_ammo):
// Willow Woods's quality-of-life settings (host/hos_main.c oot_pickup_qol, oot_infinite_ammo), ported from Way 1's
// src/qol.ts (Hookshot-longshot-mod/longshot-mod/willow-woods) as src/ammo.ts. The owner has the first two on; before
// this port they did nothing in Way 2. Its own file, so branches that change test/main.test.ts merge with it.
// Fake game: main.test.ts's made-up maps, the seed in force (trust), as holders.test.ts.

import type { FakeGame, Tests } from "longshot/testing";
import { update } from "longshot/game";
import { grant } from "longshot/items";
import { MAP_A, MAP_B, setUp } from "./main.test.ts";
import { cutSettings, OWNER } from "../src/fixed.ts";
import { KEPT, ammoBack, ammoWanted, pickupAmmo, pickupExtra, startAmmo, type AmmoIO } from "../src/ammo.ts";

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

export default {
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
    assert.equal(pickupAmmo("Obj_M6c0221f4_Pick15"), null, "a seed's own pick-up (pickswap.ts) is no ammunition");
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
      startAmmo({ ammoPickups: 2, rupeeFill: true, infiniteAmmo: true }, "5", io);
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
} satisfies Tests;
