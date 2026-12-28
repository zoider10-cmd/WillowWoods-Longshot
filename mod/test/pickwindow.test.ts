// A Skulltula's, a pot's or a lying item said by the game's own get window is not said a second time by a notice of ours
// (bug 1101; owner approved 2026-12-26), but for an item that comes in steps, whose window can't name the step, and for a
// player who saw no window. The fake game shows none: the scene is its mode "movie", as Longshot tells it in the game.
import type { FakeGame, Tests } from "longshot/testing";
import { lookGameName, pickupGameName } from "../src/drops.ts";
import * as pickswap from "../src/pickswap.ts";
import { startPickSwaps, toldAfter } from "../src/pickswap.ts";
import { startProgressive } from "../src/progressive.ts";
import { MAP_A, MAP_B, setUp } from "./main.test.ts";

/** A seed in force (the stand-in's), so play is not held. */
export async function inPlay(game: FakeGame): Promise<void> {
  setUp(game, 5);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  game.fresh();
  await game.frames(1);
  game.enterMap(MAP_B);
  await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
}
/** Taken with its get window: the scene is up as the take is told, and for `scene` frames. */
export async function takeSeen(game: FakeGame, name: string, scene = 40): Promise<void> {
  game.setState({ mode: "movie" });
  await game.frames(2);
  game.takeItem(name, 1, "pickedUp");
  await game.frames(scene);
  game.setState({ mode: "play" });
  await game.frames(60);
}
export const onScreen = (game: FakeGame): string => game.ui.tree().filter((t) => t.modId === "engine:notices" && !t.closed).map((t) => game.ui.text(t.node)).join(" / ");

export default {
  "bug 1101: which items a notice still follows once their window was seen": (_game, assert) => {
    for (const item of ["Item_Dungeon_SmallKey_FireTemple", "Item_Melody_SunSong", "Item_Token_Gold", "Item_Bottle_Fairy", "Obj_Heart_Piece"]) {
      assert.equal(toldAfter(item, item, true), false, item);
      assert.equal(toldAfter(item, item, false), true, item + ", no window");
    }
    for (const item of ["Item_BombBag_Small", "Item_Hookshot", "Item_Quiver_Small", "Item_MagicMeter", "Item_FairyBless_MPDouble"]) assert.equal(toldAfter(item, item, true), true, item);
    assert.equal(toldAfter("TBox_Rupee_Blue", "Item_Arrow_Normal", true), true, "another item than the window's");
    assert.equal(toldAfter("Item_Dungeon_Map", "Item_Dungeon_Map", true), true, "the token's scene has the token's words");
  },
  "bug 1101: a pick-up whose window was seen is not said again; without a window it is, once": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      const notices: string[] = [], items = ["Item_Boomerang", "Item_HeavyBoot", "TBox_Rupee_Red", "Item_HoverBoot"];
      startPickSwaps(items, [], [], "77", undefined, (item) => { notices.push(item); }, undefined, ["a", "b", "c", "d"]);
      for (let k = 0; k < 3; k++) await takeSeen(game, pickupGameName(k));
      assert.deepEqual(game.grants.map((g) => `${g.item} ${g.key} ${g.state}`), ["Item_Boomerang skull:77:a given", "Item_HeavyBoot skull:77:b given", "TBox_Rupee_Red skull:77:c given"]);
      assert.deepEqual(notices, [], "the windows said them");
      game.takeItem(pickupGameName(3), 1, "pickedUp");
      await game.frames(60);
      assert.deepEqual(notices, ["Item_HoverBoot"], "no window: told");
    },
  },
  "bug 1101: a window that opens a moment after the take counts": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      const notices: string[] = [];
      startPickSwaps(["Item_Boomerang"], [], [], "77", undefined, (item) => { notices.push(item); }, undefined, ["a"]);
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.frames(3);
      game.setState({ mode: "movie" }); await game.frames(30); game.setState({ mode: "play" });
      await game.frames(60);
      assert.deepEqual(notices, []);
    },
  },
  "bug 1101: an item that comes in steps is said: the window can't name the step": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      startProgressive("77", true, []);
      game.setHeld("Item_BombBag_Small", 0);
      await game.frames(120);
      const notices: string[] = [];
      startPickSwaps(["Item_BombBag_Small", "Item_FairyBless_MPDouble"], [], [], "77", undefined, (item) => { notices.push(item); }, undefined, ["a", "b"]);
      await takeSeen(game, pickupGameName(0));
      await game.frames(120);
      assert.deepEqual(notices, ["Item_BombBag_Small"]);
      await takeSeen(game, pickupGameName(1));
      assert.equal(notices.length, 2, "a step of the magic: " + notices.join(", "));
    },
  },
  "bug 1101: the save loaded before the pay: told once, whatever was seen before": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      const notices: string[] = [];
      startPickSwaps(["Item_Boomerang"], [], [], "77", undefined, (item) => { notices.push(item); }, undefined, ["a"]);
      game.setState({ mode: "movie" });
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.frames(5);
      game.saveGame(1);
      game.loadSlot(1);
      game.setState({ mode: "play" });
      await game.frames(120);
      assert.equal(game.grants.filter((g) => g.item === "Item_Boomerang").length, 1);
      assert.deepEqual(notices, ["Item_Boomerang"]);
    },
  },
  "bug 1101: a lying item: silent after its window, told without one": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      const folder = MAP_B.split("_")[0], notices: string[] = [];
      startPickSwaps([], ["Item_Boomerang", "Item_HeavyBoot", "Item_HoverBoot"], [0, 1, 2].map((look, n) => ({ id: `000000000000000${n + 1}`, look, at: [50 * n, 0, 0], folder })), "77", undefined, (item) => { notices.push(item); });
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      await takeSeen(game, lookGameName(0));
      game.setPlayer({ position: { x: 50, y: 0, z: 0 } });
      await takeSeen(game, lookGameName(1));
      assert.deepEqual(notices, []);
      game.setPlayer({ position: { x: 100, y: 0, z: 0 } });
      game.takeItem(lookGameName(2), 1, "pickedUp");
      await game.frames(60);
      assert.equal(game.grants.filter((g) => g.item === "Item_HoverBoot").length, 1);
      assert.deepEqual(notices, ["Item_HoverBoot"]);
    },
  },
  "bug 1101: a scene is the take's own window only while the take is new; a later one leaves a waiting take untold as unseen": (_game, assert) => {
    assert.deepEqual([0, 1, 9, 10, 11, 500].map((n) => pickswap.itsWindow(100, 100 + n)), [true, true, true, false, false, false]);
  },
  ...Object.fromEntries([true, false].map((seen) => [`bug 1101: the Master Sword's stand-in, its window has the sword's name: ${seen ? "no notice after it" : "no window, so a notice"}`, {
    fake: true, run: async (game: FakeGame, assert: Parameters<Extract<Tests[string], { run: unknown }>["run"]>[1]) => {
      await inPlay(game);
      startPickSwaps(["Item_Sword_Master"], [], [], "77");
      if (seen) await takeSeen(game, pickupGameName(0)); else { game.takeItem(pickupGameName(0), 1, "pickedUp"); await game.frames(60); }
      assert.equal(game.grants.filter((g) => g.item === "Weapon_Sword_Master").length, 1);
      assert.equal(onScreen(game).includes("Got: Master Sword"), !seen, onScreen(game));
    },
  }])),
} satisfies Tests;
