// Progressive items (rando_progressive, on in the cut's settings): an upgrade found gives the next of its family Link
// has not, whichever tier the seed put there. Fake game: the made-up maps of main.test.ts, a chest and a gift pinned to
// the Longshot, what Link holds set by the test.

import type { FakeGame, Tests } from "longshot/testing";
import { grant, held } from "longshot/items";
import { save } from "longshot/storage";
import { resolveFound, startProgressive } from "../src/progressive.ts";
import { grantResolved } from "../src/holders.ts";
import { putSave } from "../src/saveseed.ts";
import { FAMILIES, familyOf, foundFix, tierOf, toldTwice } from "../src/families.ts";
import { giftHash } from "../src/gifts.ts";
import { chestFlag } from "../src/checks.ts";
import { MAP_A, MAP_B, plan, setUp, texts } from "./main.test.ts";
import { chestsOf, giftsOf } from "../src/plan.ts";
import { onGranted, setFiles } from "../src/checkspage.tsx";
import { startPieces } from "../src/swaps.ts";
import { startPickSwaps } from "../src/pickswap.ts";
import { pickupGameName } from "../src/drops.ts";

const CHEST = "00000000000000b2";   // (a chest of MAP_B, main.test.ts)
const GIFT_MAP = "KakarikoVillage_Child";
const GIFT = "skulltula_house_10";   // (its game prize the Adult's Wallet, in KakarikoVillage)

/** What an event's give of `item` (any map) gives now, by the mod's last word of its rule: this fake game keeps no
 *  table of an event's rewards (game.rewards is the placements', game.rules has none), so the entry says each rule it
 *  sets or takes away ("progressive: an event's <item> gives <next>" or "gives itself"). */
function eventGives(game: FakeGame, item: string): string {
  const said = texts(game, `progressive: an event's ${item} gives `);
  const last = said.length ? said[said.length - 1].slice(`progressive: an event's ${item} gives `.length) : "itself";
  return last === "itself" ? item : last;
}

/** What a gift's rule gives now, by the entry's last word of it ("gift: <key> <old> -> <item>"); null: no rule. */
function giftGives(game: FakeGame, key: string, old: string): string | null {
  const said = texts(game, `gift: ${key} ${old} -> `);
  return said.length ? said[said.length - 1].slice(`gift: ${key} ${old} -> `.length) : null;
}

/** A seed with the test pins made, then played after the restart, Link in `map`; the seed in force. */
export async function inForce(game: FakeGame, pins: string, map: string): Promise<void> {
  setUp(game, 5);
  game.setSetting("pins", pins);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
  game.fresh();
  await game.frames(1);
  game.enterMap(map);
  // (in force once the check has read every patched file back, over frames: trust plays it in this fake game)
  await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
  await game.frames(120);   // (the pouch read a few names a frame: a round or two)
}

const AWAY = "00000000000000a1";   // (a chest of MAP_A: Link in MAP_B, only Longshot's `checked` tells of it)
const openFlag = (id: string): string => chestFlag({ name: "chest", id })!;
/** Upgrade chests the net took for opened, so far. */
const openings = (game: FakeGame): number => texts(game, "progressive: ").filter((t) => / opened, /.test(t)).length;
/** Slot 1 saved, then `chest` opened and the bag as `bag` says, saved in slot 2; Link back in slot 1's save, in play.
 *  `kept` false: slot 2 without the mod's record of its chests, as an older version of the mod left it. */
async function betweenSaves(game: FakeGame, bag: string[], chest = AWAY, kept = true): Promise<void> {
  await inForce(game, `${CHEST}=Item_Longshot;${AWAY}=Item_Longshot`, MAP_B);
  await game.frames(300);   // (a save of this version: played some seconds, the mod's record of its chests in it, if none yet)
  game.saveGame(1); await game.frames(5);
  for (const item of bag.slice(0, -1)) game.setHeld(item, 1);
  await game.frames(300);
  if (chest === AWAY) game.checkPlace(chest);   // (its place in the save: without it only the mod's own look sees the mark)
  game.setState({ mode: "movie" }).setFlag(openFlag(chest), 1, { kind: "bool" });
  await game.frames(3);
  game.setHeld(bag[bag.length - 1], 1);
  await game.frames(60);
  game.setState({ mode: "play" });
  await game.frames(700);
  game.saveGame(2); await game.frames(5);
  if (!kept) {
    const { upgradesOpened: _, ...rest } = game.storedData("save", 2)!;
    game.seedStorage("save", rest, { slot: 2 });
  }
  game.loadSlot(1); game.setHeld("Item_Hookshot", 0).setHeld("Item_Longshot", 0).setFlag(openFlag(chest), 0, { kind: "bool" });
  await game.frames(120);
}
/** `slot` loaded from the pause menu: its bag at once (`first`) or with the marks, which are the game before's for a
 *  moment. (The fake game's load is the title's, whose marks are told as none: so the chest's is put back and set.) */
async function laterSave(game: FakeGame, bag: string[], first: boolean, chest = AWAY, slot = 2): Promise<void> {
  const give = () => { for (const item of bag) game.setHeld(item, 1); };
  game.loadSlot(slot); game.setFlag(openFlag(chest), 0, { kind: "bool" });
  if (first) give();
  await game.frames(40);
  if (!first) give();
  game.setFlag(openFlag(chest), 1, { kind: "bool" });
}

/** A give of the game's own (a chest's, a character's, a lesson's): what the event's rule makes of `item` now. (Longshot's
 *  gift rules are not run by this fake game; the pouch keeps one of an upgrade, which the fake would stack.) */
async function gameGives(game: FakeGame, item: string, as = eventGives(game, item)): Promise<string> {
  game.takeItem(as, 1, "event");
  await game.frames(1);
  game.setHeld(as, 1);
  return as;
}
/** A shelf's sale: told as `bought` in the real game (DShop682-start2, Sale682-start2: "Item_Longshot x1 bought"). */
async function shelfGives(game: FakeGame, item: string, as = eventGives(game, item)): Promise<string> {
  game.takeItem(as, 1, "bought");
  await game.frames(1);
  game.setHeld(as, 1);
  return as;
}
/** Which of `items` the pouch holds (1) or not (0), once every scene is over and the net has looked. */
async function atRest(game: FakeGame, items: readonly string[]): Promise<number[]> {
  game.setState({ mode: "play" });
  await game.frames(400);
  return items.map((i) => (held(i) ?? 0) > 0 ? 1 : 0);
}
const said715 = (game: FakeGame): string => texts(game, "progressive: ").filter((t) => !/ gives /.test(t)).slice(-8).join(" | ");
const HOOKS = ["Item_Hookshot", "Item_Longshot"];
const BOMBS = ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"];
const SECOND = "00000000000000b1";

/** Bug 577: a seed in force, a save made and loaded (`bag`: what it holds). `wait`: the frames of play before Longshot gives:
 *  none where storage has seen the load by then, else up to 30 (its items.rs may_give). */
async function loadedAgain(game: FakeGame, bag: readonly string[] = [], wait = 40): Promise<void> {
  await inForce(game, `${CHEST}=Item_BombBag_Large`, MAP_B);
  await game.frames(300);
  for (const item of bag) game.setHeld(item, 1);
  await game.frames(120);
  game.saveGame(1); await game.frames(5);
  game.loadSlot(1);
  if (wait) await game.frames(wait);
}
/** The save seen on the disk: this fake game lists no slots, so by its load. */
async function savedAndLoaded(game: FakeGame): Promise<void> {
  game.saveGame(1); await game.frames(5);
  game.loadSlot(1);
}
const others = (n: number): [string, string][] => Array.from({ length: n }, (_, i) => [`other${i}`, "Item_Boomerang"]);
/** Longshot's list after a load (its services/items.rs give_one, game-core items.rs give_of, services/frame.rs): one row
 *  a frame, in play, each given as our rule says that was in the game when that frame began: a rule set in a frame's
 *  update counts from that frame's end. (The fake game gives a row under its own name: so it is asked here for what the
 *  rule makes of it. Never by what Link has: that hid this fault twice.) `then`: a moment after the last. */
async function givenAgain(game: FakeGame, rows: readonly (readonly [string, string])[], then?: () => void): Promise<void> {
  for (const [key, item] of rows) {
    void grant(eventGives(game, item), { key });
    await game.frames(1);
  }
  then?.();
  await game.frames(1);
}
/** Link with none of `all`, an upgrade chest of it opened that gives nothing, and the save the game made of itself in that
 *  moment (slot 2) loaded: the chest owes a step (bug 906). */
async function owedChest(game: FakeGame, all: readonly string[]): Promise<void> {
  await inForce(game, `${CHEST}=${all[1]}`, MAP_B);
  await game.frames(500);
  game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
  game.saveGame(2); await game.frames(20);
  game.loadSlot(2); game.setState({ mode: "play" });
  await game.frames(30);
}
/** The net's gift asked for, and `then` whatever else is, both held in Longshot's list; the next frame gives the first.
 *  In the real game a save under way holds them (services/items.rs may_give, storage.rs delivery_order: 10 to 12 s after a
 *  load). The fake game's saves are over as they are asked for, so the net's is held by a full pouch until a scene holds all
 *  (Longshot gives none in one), and the scene's end lets them go. Which of the two holds them makes no odds to how they
 *  come: the list in its order, one row a frame. */
async function heldTogether(game: FakeGame, net: string, item: string, then: () => void): Promise<void> {
  game.setNoRoom(item);
  await game.waitFor(() => game.grants.some((g) => g.key === net), 1200);
  await game.frames(5);
  game.setState({ mode: "movie" }).setNoRoom(item, false);
  await game.frames(40);
  then();
  await game.frames(400);   // (past the next try for room)
  game.setState({ mode: "play" });
}
/** The gifts given in the next `n` frames: key, item, and in which frame after the first. In the real game a gift is what
 *  our rule in force as its frame began makes of its name (game-core items.rs give_of, rewards.rs gift_instead); the fake
 *  game gives the name itself. So one the rule would have changed is no play of the real game, and fails here. */
async function givenAs(game: FakeGame, n: number): Promise<[string, string, number][]> {
  const out: [string, string, number][] = [], had = new Set(game.grants.filter((g) => g.state !== "queued").map((g) => g.key));
  let first = -1;
  for (let i = 0; i < n; i++) {
    const rule = new Map(game.grants.map((g) => [g.item, eventGives(game, g.item)]));
    await game.frames(1);
    for (const g of game.grants) if (g.state !== "queued" && !had.has(g.key)) {
      had.add(g.key);
      if (first < 0) first = i;
      if (rule.get(g.item) !== g.item) throw Error(`${g.key}: Longshot would have given ${rule.get(g.item)}, not ${g.item}`);
      out.push([g.key!, g.item, i - first]);
    }
  }
  return out;
}
/** A record of the mod's in slot 1's save. */
const stored = (game: FakeGame, key: string): unknown => (game.storedData("save", 1)![key] as { v: unknown } | undefined)?.v;
/** The steps the mod gave again: key and item. */
const again = (game: FakeGame): (string | null)[][] => game.grants.filter((g) => g.key?.startsWith("again:")).map((g) => [g.key, g.item]);

export default {
  // (bug 577: two upgrades of one family, both the mod's, given again after a load by the rule of the first)
  ...Object.fromEntries(([[HOOKS, 0, 40], [HOOKS, 1, 0], [BOMBS, 0, 40], [BOMBS, 1, 40], [BOMBS, 0, 0]] as const).map(([names, between, wait]) => [
    `Bug 577 two upgrades given again ${wait} frames after a load, ${between} other items between: ${names[1]} is there once the game has saved, and one step alone`,
    { fake: true, run: async (game, assert) => {
      await loadedAgain(game, [], wait);
      await givenAgain(game, [["one", names[0]], ...others(between), ["two", names[1]]]);
      assert.deepEqual(game.grants.filter((g) => g.key === "two").map((g) => g.item), [names[0]], "the stand-in gave the first tier again");
      await game.frames(600);
      // (a third tier could be reached by a second replay: nothing asked while the save lacks the two)
      if (names.length > 2) assert.deepEqual(again(game), [], "before a save");
      // (a family of two has no third tier: at once)
      else assert.deepEqual(names.map((n) => (held(n) ?? 0) > 0), [true, true], "before a save");
      // (asked for only: a save the disk never got would let a load give all three again)
      game.saveGame(1); await game.frames(600);
      if (names.length > 2) assert.deepEqual(again(game), [], "the save is not seen on the disk");
      await savedAndLoaded(game);
      const want = names.map((_, i) => (i < 2 ? 1 : 0));
      assert.deepEqual(await atRest(game, names), want, said715(game));
      assert.deepEqual(again(game), [["again:two", names[1]]]);
      game.saveGame(1); await game.frames(5);
      game.loadSlot(1);
      assert.deepEqual(await atRest(game, names), want, "loaded: no more");
      assert.equal(again(game).length, 1);
      assert.deepEqual(game.faults, []);
    } } satisfies Tests[string],
  ])),
  "Bug 577 three upgrades given again as the first tier: both lost steps come, one after the other": {
    fake: true, run: async (game, assert) => {
      await loadedAgain(game);
      await givenAgain(game, [["one", BOMBS[0]], ["two", BOMBS[1]], ["three", BOMBS[2]]]);
      await savedAndLoaded(game);
      await game.frames(900);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 1], said715(game));
      assert.deepEqual(again(game), [["again:two", BOMBS[1]], ["again:three", BOMBS[2]]]);
    },
  },
  "Bug 577 the save without the two loaded once more after the lost step came, all three in a row: the first tier three times, and still both at the end": {
    fake: true, run: async (game, assert) => {
      await loadedAgain(game);
      await givenAgain(game, [["one", HOOKS[0]], ["two", HOOKS[1]], ["again:two", HOOKS[1]]]);
      assert.deepEqual(again(game), [["again:two", HOOKS[0]]], "the stand-in gave the first tier a third time");
      assert.deepEqual(await atRest(game, HOOKS), [1, 1], said715(game));
      assert.deepEqual(again(game), [["again:two", HOOKS[0]], ["again:again:two", HOOKS[1]]]);
    },
  },
  ...Object.fromEntries([2, 600].map((after) => [`Bug 577 the save made ${after} frames after them, then loaded: the lost step comes from its note`, {
    fake: true, run: async (game, assert) => {
      await loadedAgain(game);
      await givenAgain(game, [["one", BOMBS[0]], ["two", BOMBS[1]]]);
      await game.frames(after); game.saveGame(1); await game.frames(2);
      assert.deepEqual(again(game), []);
      game.loadSlot(1);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      assert.deepEqual(again(game), [["again:two", BOMBS[1]]]);
      // (loaded once more: Longshot gives the step again by itself, and the note's asking is answered "known")
      game.loadSlot(1); game.setHeld(BOMBS[1], 0);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      assert.deepEqual(again(game), [["again:two", BOMBS[1]]]);
      if (after > 2) assert.ok(texts(game, "progressive: ").some((t) => t.includes(" step two lost: known")), said715(game));
    },
  } satisfies Tests[string]])),
  // (asked for again while Longshot's own giving again of it waits, the answer is "known"; saved into another slot then, that
  //  gift stays with the old one, bug 912's shape: with the note struck at "known" the step was in neither. Held up here for
  //  want of room; in the game for the seconds after a load, or behind others)
  ...Object.fromEntries([false, true].map((other) => [
    `Bug 577 the lost step given again after a load still waits as its note asks for it${other ? ", and the game saves into another slot" : ""}: it comes, once`, {
    fake: true, timeout: 14400, run: async (game, assert) => {
      await loadedAgain(game);
      await givenAgain(game, [["one", BOMBS[0]], ["two", BOMBS[1]]]);
      await game.frames(600); game.saveGame(1); await game.frames(2);
      game.loadSlot(1);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      game.loadSlot(1); game.setHeld(BOMBS[1], 0); game.setNoRoom(BOMBS[1]);
      await game.frames(500);
      assert.equal(held(BOMBS[1]), 0, "it waits");
      const slot = other ? 3 : 1;
      if (other) { game.saveGame(3); await game.frames(5); }
      game.setNoRoom(BOMBS[1], false); await game.frames(900);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      game.saveGame(slot); await game.frames(5); game.loadSlot(slot); await game.frames(900);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      assert.deepEqual(game.faults, []);
    },
  } satisfies Tests[string]])),
  "Bug 577 the save without the two loaded once more: nothing asked for a play that is gone, nor in another slot": {
    fake: true, run: async (game, assert) => {
      await loadedAgain(game);
      game.saveGame(2); await game.frames(5);
      await givenAgain(game, [["one", BOMBS[0]], ["two", BOMBS[1]]]);
      await game.frames(300);
      game.loadSlot(1); game.setHeld(BOMBS[0], 0);
      await game.frames(5);
      game.saveGame(1);
      await game.frames(600);
      assert.deepEqual(again(game), []);
      assert.deepEqual(game.faults, []);
    },
  },
  // (the review of a6d65b57: the rule of a play that had more still stands as the save with less gives its own again: both
  //  come as the second tier, which is what the two make. `bag`: what that save has, `want`: what it and the two make)
  ...Object.fromEntries(([["loaded", 0, [], [0, 1, 0]], ["loaded", 1, [], [0, 1, 0]], ["Try Again after a death", 0, [], [0, 1, 0]],
    ["loaded", 0, [BOMBS[0]], [1, 1, 1]]] as const).map(([how, between, bag, want]) => [
    `Bug 577 a save ${bag.length ? "with the first tier" : "with none"} ${how} after a play with it, ${between} other items between: both come as the second tier, and the two and the bag count`,
    { fake: true, run: async (game, assert) => {
      await loadedAgain(game, bag);
      game.setHeld(BOMBS[0], 1);
      await game.frames(120);
      assert.equal(eventGives(game, BOMBS[0]), BOMBS[1], "that play's rule");
      if (how === "loaded") game.loadSlot(1); else game.setPlayer({ life: 0 }).reload();
      // (the bag read in a load's first moments is the play before's)
      await givenAgain(game, [["one", BOMBS[0]], ...others(between), ["two", BOMBS[1]]]);
      game.setHeld(BOMBS[0], bag.length);
      assert.deepEqual(game.grants.filter((g) => g.key === "one" || g.key === "two").map((g) => g.item), [BOMBS[1], BOMBS[1]], "by that rule");
      await game.frames(600);
      await savedAndLoaded(game);
      assert.deepEqual(await atRest(game, BOMBS), want, said715(game));
      assert.equal(again(game).length, bag.length);
    } } satisfies Tests[string],
  ])),
  ...Object.fromEntries((["loaded", "Try Again after a death"] as const).map((how) => [
    `Bug 577 the save without the two ${how} twice with no save between, then saved: one step, not two`,
    { fake: true, run: async (game, assert) => {
      await loadedAgain(game, [], 0);
      await givenAgain(game, [["one", BOMBS[0]], ["two", BOMBS[1]]]);
      await game.frames(300);
      // (the fake game gives both again itself, as they came: the first tier twice)
      if (how === "loaded") game.loadSlot(1); else game.setPlayer({ life: 0 }).reload();
      game.setHeld(BOMBS[0], 0);
      await game.frames(600);
      assert.deepEqual(again(game), []);
      await savedAndLoaded(game);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      assert.deepEqual(again(game), [["again:two", BOMBS[1]]]);
      assert.deepEqual(game.faults, []);
    } } satisfies Tests[string],
  ])),
  "Bug 577 a step waits for the slot's file to be played on after it: the seconds it held before, and a file not known, are no save": {
    fake: true, run: async (game, assert) => {
      await loadedAgain(game);
      let times: { file: number | null; live: number | null } = { file: 100, live: 40 };   // (the count is the play before's yet)
      startProgressive("9", true, [], () => false, () => times);
      await givenAgain(game, [["one", BOMBS[0]], ["two", BOMBS[1]]]);
      await game.frames(700);
      times = { file: null, live: 130 }; await game.frames(400);
      times = { file: 100, live: 140 }; await game.frames(400);
      assert.deepEqual(again(game), []);
      times = { file: 141, live: 142 };
      await game.frames(700);
      assert.deepEqual(again(game), [["again:two", BOMBS[1]]]);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0]);
    },
  },
  // (the rule in time, the family whole, one item told twice, a bag's helper: no step is lost there)
  ...Object.fromEntries(([
    ["two other items between", [["one", BOMBS[0]], ...others(2), ["two", BOMBS[1]]], [1, 1, 0]],
    ["three other items between", [["one", BOMBS[0]], ...others(3), ["two", BOMBS[1]]], [1, 1, 0]],
    ["one upgrade alone", [["one", BOMBS[1]]], [1, 0, 0]],
    ["upgrades of two families", [["one", BOMBS[0]], ["two", "Item_Hookshot"]], [1, 0, 0]],
  ] as [string, [string, string][], number[]][]).map(([what, rows, want]) => [
    `Bug 577 given again after a load, ${what}: nothing more`,
    { fake: true, run: async (game, assert) => {
      await loadedAgain(game);
      await givenAgain(game, rows);
      await game.frames(300);
      game.saveGame(1);
      assert.deepEqual(await atRest(game, BOMBS), want, said715(game));
      assert.deepEqual(again(game), []);
    } } satisfies Tests[string],
  ])),
  "Bug 577 the last tier given twice: nothing more": {
    fake: true, run: async (game, assert) => {
      await loadedAgain(game, [HOOKS[0]]);
      await givenAgain(game, [["one", HOOKS[1]], ["two", HOOKS[1]]]);
      await game.frames(300);
      game.saveGame(1);
      assert.deepEqual(await atRest(game, HOOKS), [1, 1], said715(game));
      assert.deepEqual(again(game), []);
    },
  },
  "Bug 577 a first bag that only carries its nuts is no find: no step for it": {
    fake: true, run: async (game, assert) => {
      const bags = ["Item_NutBag_Small", "Item_NutBag_Medium", "Item_NutBag_Large"];
      await loadedAgain(game);
      await givenAgain(game, [["one", bags[0]], ["holder:5:Item_NutBag_Small", bags[0]]]);
      await game.frames(300);
      game.saveGame(1);
      assert.deepEqual(await atRest(game, bags), [1, 0, 0], said715(game));
      assert.deepEqual(again(game), []);
    },
  },
  // (a character's upgrade in those same frames: one of the two gave what the other had. A chest's has its own net)
  ...Object.fromEntries((["before", "after"] as const).flatMap((when) => [false, true].map((chest) => [
    `Bug 577 a ${chest ? "chest's" : "character's"} upgrade a frame ${when} one given again: two tiers, not one and not three`,
    { fake: true, run: async (game, assert) => {
      await loadedAgain(game);
      const gift = () => { game.takeItem(BOMBS[0], 1, "event"); if (chest) game.checkPlace(CHEST, { map: MAP_B }); };
      if (when === "before") { gift(); await game.frames(1); }
      await givenAgain(game, [["one", BOMBS[1]]], when === "after" ? gift : undefined);
      await game.frames(600);
      if (!chest) assert.deepEqual(again(game), [], "before a save");
      await savedAndLoaded(game);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      assert.deepEqual(game.faults, []);
    } } satisfies Tests[string],
  ]))),
  "Bug 577 Progressive items off: the same upgrade given twice is asked for no more": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.enterMap(MAP_B);
      startProgressive("5", false, []);
      game.saveGame(1); await game.frames(5);
      game.loadSlot(1); await game.frames(40);
      for (const key of ["one", "two"]) { void grant(BOMBS[0], { key }); await game.frames(1); }
      await game.frames(300);
      game.saveGame(1);
      await game.frames(600);
      assert.deepEqual(again(game), []);
    },
  },
  "Bug 577 another seed's note of a lost step is not paid": {
    fake: true, run: async (game, assert) => {
      await loadedAgain(game);
      game.saveGame(1); await game.frames(5);
      const kept = game.storedData("save", 1)!;
      game.seedStorage("save", { ...kept, upgradesOwed: { seed: "77|other", v: [["two", BOMBS[0]]] } }, { slot: 1 });
      game.loadSlot(1);
      await game.frames(900);
      assert.deepEqual(again(game), []);
    },
  },

  // (bug 715: the Ice Cavern's Iron Boots chest and Sheik's lesson beside it, 277 frames apart and no play between)
  ...Object.fromEntries(["before", "after"].map((mark) => [
    `Bug 715 a chest marked ${mark} its item, then a lesson in the same scene: both upgrades stay`,
    { fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      game.setState({ mode: "movie" });
      if (mark === "before") { game.checkPlace(CHEST, { map: MAP_B }); await game.frames(3); }
      await gameGives(game, "Item_Longshot");
      await game.frames(2);
      if (mark === "after") game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(275);
      assert.equal(await gameGives(game, "Item_Hookshot"), "Item_Longshot", "the lesson's rule follows the chest");
      await game.frames(120);
      assert.deepEqual(await atRest(game, HOOKS), [1, 1], said715(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
      assert.deepEqual(game.faults, []);
    } } satisfies Tests[string],
  ])),
  ...Object.fromEntries([0, 5, 9, 11, 15, 19, 21, 25, 40, 120].map((gap) => [
    `Bug 715 a character's upgrade, then a chest's after ${gap} frames of play: both stay`,
    { fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      game.setState({ mode: "movie" });
      await game.frames(20);
      await gameGives(game, "Item_Hookshot");
      await game.frames(60);
      if (gap) { game.setState({ mode: "play" }); await game.frames(gap); game.setState({ mode: "movie" }); }
      await game.frames(60);
      await gameGives(game, "Item_Longshot");
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, HOOKS), [1, 1], said715(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
    } } satisfies Tests[string],
  ])),
  "Bug 715 a lesson that gives the chest's own tier again (its rule not set yet) still counts: the net grants the next": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B });
      await gameGives(game, "Item_Longshot");
      await game.frames(4);
      await gameGives(game, "Item_Longshot", "Item_Hookshot");
      await game.frames(120);
      assert.deepEqual(await atRest(game, HOOKS), [1, 1], said715(game));
    },
  },
  "Bug 715 a chest that brought nothing a second after a character's upgrade: the net grants the next": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      game.setState({ mode: "movie" });
      await gameGives(game, "Item_Hookshot");
      await game.frames(60);
      game.setState({ mode: "play" });
      await game.frames(60);
      game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, HOOKS), [1, 1], said715(game));
    },
  },
  "Bug 715 a find the mod grants a second after a character's upgrade gives the next": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      startProgressive("5", true, [{ id: CHEST, item: "Item_Longshot", folder: MAP_B }]);   // (this file's own copy, asked below)
      await game.frames(100);
      game.setState({ mode: "movie" });
      await gameGives(game, "Item_Hookshot");
      await game.frames(60);
      game.setState({ mode: "play" });
      await game.frames(60);
      assert.equal(resolveFound("Item_Hookshot"), "Item_Longshot", said715(game));
    },
  },
  // (a character's tier given again by the chest, its rule set as its map loaded: the next is owed, whatever was between)
  ...Object.fromEntries([0, 9, 15, 25, 60].map((gap) => [
    `Bug 715 a character's upgrade, then a chest that gives the same tier again after ${gap} frames of play: the net grants the next`,
    { fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      game.setState({ mode: "movie" });
      await gameGives(game, "Item_Hookshot");
      if (gap) { game.setState({ mode: "play" }); await game.frames(gap); game.setState({ mode: "movie" }); }
      await gameGives(game, "Item_Longshot", "Item_Hookshot");
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, HOOKS), [1, 1], said715(game));
    } } satisfies Tests[string],
  ])),
  // (Longshot's `checked` missed, the mod's own look at the marks comes every 10 ticks: more than ten may have been played)
  ...Object.fromEntries([5, 12, 17].map((late) => [
    `Bug 715 a chest's mark read ${late} frames of play after its item: one tier`,
    { fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_BombBag_Small`, MAP_B);
      game.setState({ mode: "movie" });
      await gameGives(game, "Item_BombBag_Small");
      game.setState({ mode: "play" });
      await game.frames(late);
      game.checkPlace(CHEST, { map: MAP_B });
      assert.deepEqual(await atRest(game, BOMBS), [1, 0, 0], said715(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
    } } satisfies Tests[string],
  ])),
  ...Object.fromEntries([0, 1, 2].map((wait) => [
    `Bug 715 an upgrade the mod grants ${wait} frames after a chest's item and before its mark: two tiers, not three`,
    { fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_BombBag_Small`, MAP_B);
      // (a grant is taken in play only)
      game.takeItem("Item_BombBag_Small", 1, "event");
      if (wait) await game.frames(wait);
      void grant("Item_BombBag_Medium", { key: "other" });
      await game.frames(4);
      game.checkPlace(CHEST, { map: MAP_B });
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
    } } satisfies Tests[string],
  ])),
  // (what happened in a standstill's first seconds is told all in one frame, seedplay.ts: two gives there are two)
  ...Object.fromEntries(["before", "after", "between"].flatMap((mark) => [["the next tier", "Item_Longshot"], ["the same tier again", "Item_Hookshot"]].map(([what, second]) => [
    `Bug 715 a chest's upgrade and a lesson's told in one frame, ${what}, the chest's mark ${mark}: both count`,
    { fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      game.setState({ mode: "movie" });
      if (mark === "before") game.checkPlace(CHEST, { map: MAP_B });
      game.takeItem("Item_Hookshot", 1, "event");
      if (mark === "between") game.checkPlace(CHEST, { map: MAP_B });
      game.takeItem(second, 1, "event");
      if (mark === "after") { await game.frames(1); game.checkPlace(CHEST, { map: MAP_B }); }
      await game.frames(2);
      game.setHeld("Item_Hookshot", 1);
      await game.frames(120);
      assert.deepEqual(await atRest(game, HOOKS), [1, 1], said715(game));
      assert.equal(game.grants.filter((g) => g.key?.startsWith("progressive:")).length, second === "Item_Longshot" ? 0 : 1);
    } } satisfies Tests[string],
  ]))),
  ...Object.fromEntries(["Stick", "Nut"].map((kind) => [
    `Bug 715 the first ${kind} bag and a character's bag told in one frame: both count`,
    { fake: true, run: async (game, assert) => {
      const bags = ["Small", "Medium", "Large"].map((n) => `Item_${kind}Bag_${n}`);
      await inForce(game, `${CHEST}=${bags[0]}`, MAP_B);
      game.setState({ mode: "movie" }).takeItem(bags[0], 1, "putBack").takeItem(`Item_Deku${kind}`, 1, "event").takeItem(bags[1], 1, "event");
      await game.frames(1);
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, bags), [1, 1, 0], said715(game));
    } } satisfies Tests[string],
  ])),
  "Bug 715 one give told twice is the other name of the same tier in the same frame, nothing else": (_game, assert) => {
    const give = { tier: 0, name: "Item_Hookshot", at: 50 }, other = "Weapon_Range_Hookshot";
    assert.ok(toldTwice(give, { ...give, name: other }));
    assert.ok(!toldTwice(undefined, give), "the first");
    assert.ok(!toldTwice(give, give), "the same name again");
    assert.ok(!toldTwice(give, { ...give, name: "Item_Longshot", tier: 1 }), "another tier");
    assert.ok(!toldTwice(give, { ...give, name: other, at: 51 }), "another moment, told in the same frame");
  },
  // (an item's add may add its other spelling inside it, both told: one give. No log of ours shows one)
  ...Object.fromEntries([["Weapon_Range_Hookshot", "Item_Hookshot"], ["Item_Hookshot", "Weapon_Range_Hookshot"]].map((names) => [
    `Bug 715 a chest's one upgrade told by both its names in one frame, ${names[0]} first: one tier`,
    { fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      game.setState({ mode: "movie" });
      for (const name of names) game.takeItem(name, 1, "event");
      await game.frames(1);
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, HOOKS), [1, 0], said715(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
    } } satisfies Tests[string],
  ])),
  "Bug 715 a chest and two characters in one scene: all three tiers stay": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_BombBag_Large`, MAP_B);
      game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B });
      for (const item of BOMBS) { await gameGives(game, item); await game.frames(100); }
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 1], said715(game));
    },
  },
  ...Object.fromEntries(["none", "between", "first"].map((lesson) => [
    `Bug 715 two chests in quick succession, a character's upgrade with them: ${lesson}`,
    { fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_BombBag_Small;${SECOND}=Item_BombBag_Medium`, MAP_B);
      game.setState({ mode: "movie" });
      const give = async (chest: string | null) => {
        await gameGives(game, "Item_BombBag_Small");
        await game.frames(1);
        if (chest) game.checkPlace(chest, { map: MAP_B });
        await game.frames(60);
      };
      if (lesson === "first") await give(null);
      await give(CHEST);
      if (lesson === "between") await give(null);
      game.setState({ mode: "play" }); await game.frames(15); game.setState({ mode: "movie" });
      await game.frames(40);
      await give(SECOND);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, lesson === "none" ? 0 : 1], said715(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
    } } satisfies Tests[string],
  ])),
  // ("after" is the real order: the game's logs have the bag put back, its ammunition as the event's, then the chest's mark.
  //  "before" is this fake game's alone: kept for its end, both bags, not for the way there)
  ...Object.fromEntries(["Stick", "Nut"].flatMap((kind) => ["before", "after"].map((mark) => [
    `Bug 715 the first ${kind} bag from a chest marked ${mark} it, then a character's bag in the same scene`,
    { fake: true, run: async (game, assert) => {
      const bags = ["Small", "Medium", "Large"].map((n) => `Item_${kind}Bag_${n}`);
      await inForce(game, `${CHEST}=${bags[0]}`, MAP_B);
      game.setState({ mode: "movie" });
      if (mark === "before") { game.checkPlace(CHEST, { map: MAP_B }); await game.frames(2); }
      game.takeItem(bags[0], 1, "putBack").takeItem(`Item_Deku${kind}`, 1, "event");   // (as the game's log has it)
      await game.frames(1);
      if (mark === "after") game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(200);
      // (marked first, the fake tells of the bag a frame after the pouch shows it, so the rule waits for the scene's end and
      //  the character gives the Small again: no such order in the real logs, so what he gives is not asked there)
      const gave = await gameGives(game, bags[0]);
      if (mark === "after") assert.equal(gave, bags[1], said715(game));
      await game.frames(100);
      assert.deepEqual(await atRest(game, bags), [1, 1, 0], said715(game));
    } } satisfies Tests[string],
  ]))),
  // (bug 1152: the House of Skulltula pays all its rewards in one talk, and no chest ends the hold there. A person's bundle
  //  is told as the game's log has it: what is in it first, then the bundle, gift309c-start2 of 12-14; a bag with it first)
  ...Object.fromEntries((["movie", "play"] as const).flatMap((mode) => [["Stick", "Item_DekuStickBundle_Small"], ["Nut", "TBox_DekuNutBundle"]].map(([kind, bundle]) => [
    `Bug 1152 a person's Deku ${kind}s bring the first bag, then persons give two upgrades of it, all in ${mode === "movie" ? "one talk" : "play on one spot"}: the next two sizes`,
    { fake: true, run: async (game, assert) => {
      const bags = ["Small", "Medium", "Large"].map((n) => `Item_${kind}Bag_${n}`);
      await inForce(game, "", MAP_B);
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      game.setState({ mode });
      game.takeItem(bags[0], 1, "putBack").takeItem(`Item_Deku${kind}`, 3, "event").takeItem(bundle, 1, "event");
      await game.frames(200);
      const second = await gameGives(game, bags[2]);
      assert.equal(second, bags[1], `the second gave ${second}: ${said715(game)}`);
      await game.frames(200);
      const third = await gameGives(game, bags[1]);
      assert.equal(third, bags[2], `the third gave ${third}: ${said715(game)}`);
      await game.frames(100);
      assert.deepEqual(await atRest(game, bags), [1, 1, 1], said715(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
    } } satisfies Tests[string],
  ]))),
  // (which rule the House's prizes go by. A seed made since Gift scenes, 12-20: each prize's own scene names the seed's item,
  //  so no rule by map is set and the events' rule for any map, the one the hold held back, decides)
  "Bug 1152 the House of Skulltula, a seed made today: no rule by map, the events' rule gives the next size": {
    fake: true, run: async (game, assert) => {
      const bags = ["Small", "Medium", "Large"].map((n) => `Item_NutBag_${n}`);
      const prizes = [["skulltula_house_10", "TBox_DekuNutBundle"], ["skulltula_house_20", bags[2]], ["skulltula_house_30", bags[1]]];
      await inForce(game, prizes.map(([k, i]) => `${giftHash(k)}=${i}`).join(";"), GIFT_MAP);
      const p = plan(game)!;
      for (const [k, i] of prizes) assert.deepEqual([giftsOf(p).get(k), p.songs?.[k]], [i, i], k);
      assert.deepEqual(texts(game, "gift: skulltula_house"), []);
      game.setState({ mode: "movie" });
      game.takeItem(bags[0], 1, "putBack").takeItem("Item_DekuNut", 3, "event").takeItem("TBox_DekuNutBundle", 1, "event");
      await game.frames(200);
      assert.deepEqual(texts(game, "gift: skulltula_house"), []);
      assert.equal(await gameGives(game, bags[2]), bags[1], said715(game));
      await game.frames(200);
      assert.equal(await gameGives(game, bags[1]), bags[2], said715(game));
      await game.frames(100);
      assert.deepEqual(await atRest(game, bags), [1, 1, 1], said715(game));
    },
  },
  // (an older saved plan names no item in the scenes: its rule by map wins over one for any map, and no hold touches it)
  "Bug 1152 the House of Skulltula by a rule of its map, as in an older seed: the next size at once": {
    fake: true, run: async (game, assert) => {
      const own = "Item_Wallet_Medium";
      await inForce(game, `${giftHash(GIFT)}=Item_NutBag_Large`, MAP_B);
      game.setSetting("giftsHere", GIFT);
      game.enterMap(GIFT_MAP);
      await game.waitFor(() => giftGives(game, GIFT, own) !== null, 300);
      await game.frames(120);
      assert.equal(giftGives(game, GIFT, own), "Item_NutBag_Small", texts(game, "gift").join(" | "));
      game.setState({ mode: "movie" });
      game.takeItem("Item_NutBag_Small", 1, "putBack").takeItem("Item_DekuNut", 3, "event").takeItem("TBox_DekuNutBundle", 1, "event");
      await game.frames(200);
      assert.equal(giftGives(game, GIFT, own), "Item_NutBag_Medium", texts(game, "gift").join(" | "));
    },
  },
  // (the chest's rule is still the one from before the person's bag: it gives the ammunition, and the net the next size)
  ...Object.fromEntries(["Stick", "Nut"].map((kind) => [
    `Bug 1152 a chest opened while a person's first ${kind}s still hold the chests' rules: its one size, then a person's the last`,
    { fake: true, run: async (game, assert) => {
      const bags = ["Small", "Medium", "Large"].map((n) => `Item_${kind}Bag_${n}`), ammo = `Item_Deku${kind}`;
      await inForce(game, `${CHEST}=${bags[2]}`, MAP_B);
      const chestGives = () => texts(game, `progressive: chest ${CHEST} (${bags[2]}) gives `).slice(-1)[0]?.split(" gives ")[1];
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      game.takeItem(bags[0], 1, "putBack").takeItem(ammo, 3, "event");
      await game.frames(200);
      assert.equal(chestGives(), ammo, said715(game));
      game.setState({ mode: "movie" }).takeItem(ammo, 1, "event").checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, bags), [1, 1, 0], said715(game));
      assert.equal(await gameGives(game, bags[1]), bags[2], said715(game));
      assert.deepEqual(await atRest(game, bags), [1, 1, 1], said715(game));
      assert.deepEqual(game.faults, []);
    } } satisfies Tests[string],
  ])),
  // (what the hold is there for, bug 576: a Bomb Bag's own event comes after its bag and bombs, even were those told as an event's)
  "Bug 1152 a Bomb Bag's own scene, its bombs told as an event's: the rules wait for the bag's event as before": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_BombBag_Small`, MAP_B);
      game.setState({ mode: "movie" }).takeItem(BOMBS[0], 1, "putBack").takeItem("Item_Bomb", 20, "event");
      await game.frames(200);
      const gave = await gameGives(game, BOMBS[2]);
      assert.equal(gave, BOMBS[0], `the bag's event gave ${gave}: ${said715(game)}`);
    },
  },
  // (bug 580: the pouch may be read before the chest's mark, PKw1-start2 of 12-25. The chest's own rule has to stand till then,
  //  or the bag is not filled)
  ...Object.fromEntries(["Stick", "Nut"].flatMap((kind) => ["Small", "Large"].map((size) => [
    `Bug 1152 the first ${kind} bag from a ${size} chest, its mark a second after its item: filled as before`,
    { fake: true, run: async (game, assert) => {
      const small = `Item_${kind}Bag_Small`, ammo = `Item_Deku${kind}`;
      await inForce(game, `${CHEST}=Item_${kind}Bag_${size}`, MAP_B);
      game.setState({ mode: "movie" }).takeItem(small, 1, "putBack").takeItem(ammo, 1, "event");
      await game.frames(1);
      game.setHeld(small, 1).setHeld(ammo, 1);
      await game.frames(60);
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(60);
      game.setState({ mode: "play" });
      await game.frames(100);
      assert.deepEqual(game.grants.filter((g) => g.key === `bag-fill:5:${small}`).map((g) => g.count), [kind === "Stick" ? 9 : 19], said715(game));
      assert.equal(eventGives(game, small), `Item_${kind}Bag_Medium`, "the next find is the next size");
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
    } } satisfies Tests[string],
  ]))),
  ...Object.fromEntries(["chest", "character"].map((first) => [
    `Bug 715 a save loaded after the ${first}'s upgrade: what was given before it counts for nothing`,
    { fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot;${SECOND}=Item_Longshot`, MAP_B);
      await game.frames(300);
      game.saveGame(1); await game.frames(5);
      game.setState({ mode: "movie" });
      await gameGives(game, "Item_Longshot");
      await game.frames(1);
      if (first === "chest") game.checkPlace(SECOND, { map: MAP_B });
      await game.frames(60);
      game.loadSlot(1); game.setHeld("Item_Hookshot", 0).setHeld("Item_Longshot", 0);
      await game.frames(120);
      game.setState({ mode: "movie" });
      await gameGives(game, "Item_Longshot");
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, HOOKS), [1, 0], said715(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
    } } satisfies Tests[string],
  ])),
  "Bug 715 a chest opened in the first moments after a load, its item in the pouch before its mark: one tier": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      await game.frames(300);
      game.saveGame(1); await game.frames(5);
      game.loadSlot(1);
      game.setState({ mode: "movie" });
      await game.frames(60);
      await gameGives(game, "Item_Longshot");
      await game.frames(40);
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, HOOKS), [1, 0], said715(game));
    },
  },

  // (bug 831: a sale is told as "bought", which the cure of 715 did not hear: the looks kept what he had before it)
  ...Object.fromEntries([15, 25, 60, 120].flatMap((gap) => ([["the next tier", undefined], ["the same tier again", HOOKS[0]]] as const).map(([what, as]) => [
    `Bug 831 an upgrade bought, then a chest that gives ${what} after ${gap} frames of play: both count`,
    { fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      game.setState({ mode: "movie" });
      await game.frames(20);
      await shelfGives(game, HOOKS[0]);
      await game.frames(60);
      game.setState({ mode: "play" }); await game.frames(gap); game.setState({ mode: "movie" });
      await gameGives(game, HOOKS[1], as);
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, HOOKS), [1, 1], said715(game));
      assert.equal(game.grants.filter((g) => g.key?.startsWith("progressive:")).length, as ? 1 : 0);
      assert.deepEqual(game.faults, []);
    } } satisfies Tests[string],
  ]))),
  "Bug 831 a find the mod grants a second after an upgrade bought gives the next": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      startProgressive("5", true, [{ id: CHEST, item: "Item_Longshot", folder: MAP_B }]);   // (this file's own copy, asked below)
      await game.frames(100);
      game.setState({ mode: "movie" });
      await shelfGives(game, HOOKS[0]);
      await game.frames(60);
      game.setState({ mode: "play" });
      await game.frames(60);
      assert.equal(resolveFound(HOOKS[0]), HOOKS[1], said715(game));
    },
  },
  ...Object.fromEntries(["Stick", "Nut"].map((kind) => [
    `Bug 831 the first ${kind} bag bought with its ammunition, then a chest's bag a second later: both count`,
    { fake: true, run: async (game, assert) => {
      const bags = ["Small", "Medium", "Large"].map((n) => `Item_${kind}Bag_${n}`);
      await inForce(game, `${CHEST}=${bags[0]}`, MAP_B);
      game.setState({ mode: "movie" }).takeItem(bags[0], 1, "putBack").takeItem(`Item_Deku${kind}`, 1, "bought");
      await game.frames(60);
      game.setState({ mode: "play" }); await game.frames(60); game.setState({ mode: "movie" });
      await gameGives(game, bags[0], bags[1]);
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, bags), [1, 1, 0], said715(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
    } } satisfies Tests[string],
  ])),
  // (what a sale must not change: a ware of no family, a sale that brought nothing new, a family whole already)
  ...Object.fromEntries(([
    ["Deku Nuts of an ordinary shelf", [], ["Item_DekuNut", "Item_DekuNut"], [1, 0, 0]],
    ["the same bag twice in a row", [BOMBS[0]], [BOMBS[0], BOMBS[0]], [1, 1, 0]],
    ["a bag with the family whole", BOMBS, [BOMBS[2]], [1, 1, 1]],
    ["a bag that never came, its price given back", [], [BOMBS[0]], [1, 0, 0]],
  ] as [string, string[], string[], number[]][]).map(([what, bag, sales, want]) => [
    `Bug 831 bought: ${what}, then a chest's bag: the chest's one tier, nothing taken back`,
    { fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_BombBag_Small`, MAP_B);
      for (const item of bag) game.setHeld(item, 1);
      await game.frames(240);
      game.setState({ mode: "movie" });
      for (const item of sales) { game.takeItem(item, 1, "bought"); await game.frames(30); }
      for (const item of BOMBS) game.setHeld(item, bag.includes(item) ? 1 : 0);
      game.setState({ mode: "play" }); await game.frames(60); game.setState({ mode: "movie" });
      await gameGives(game, BOMBS[0], BOMBS[Math.min(bag.length, 2)]);
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, BOMBS), want, said715(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
      assert.ok(!texts(game, "progressive: ").some((t) => t.includes("taken back")), said715(game));
    } } satisfies Tests[string],
  ])),
  // (bug 832: the step given again, or a chest's net, is itself among what a load gives again: a save from before it was given
  //  has only the note of the step, or the chest open and nothing got. Beside another upgrade both come as one tier.
  //  This fake game gives the mod's own grants again under the name they came by, and knows their keys; another's it is asked)
  ...Object.fromEntries((["before", "after", "none"] as const).map((other) => [
    `Bug 832 a save with the note of ${other === "none" ? "two lost steps" : "a lost step"} loaded once more, ${other === "none" ? "both given again as one tier" : `another upgrade ${other} the step`}: all three tiers, and no step twice`,
    { fake: true, run: async (game, assert) => {
      const names = other === "none" ? ["one", "two", "three"] : ["one", "two"];
      await loadedAgain(game);
      await givenAgain(game, names.map((key, i) => [key, BOMBS[i]] as const));
      await game.frames(300);
      game.saveGame(1); await game.frames(5);
      assert.deepEqual(stored(game, "upgradesOwed"), names.slice(1).map((key) => [key, BOMBS[0]]));
      game.loadSlot(1);
      await game.waitFor(() => again(game).length > 0, 900); await game.frames(2);
      // (so that the second step comes by the first one's name too, as Longshot's rule makes it at the load)
      if (other === "none") { game.setHeld(BOMBS[1], 0); await game.waitFor(() => again(game).length > 1, 900); await game.frames(2); }
      assert.deepEqual(again(game), names.slice(1).map((key) => [`again:${key}`, BOMBS[1]]));
      // (he dies before a save: the load screen, then what the save lacks)
      game.loadSlot(1); game.setHeld(BOMBS[1], 0).setHeld(BOMBS[2], 0).setState({ mode: "loading" });
      await game.frames(60);
      assert.equal(held(BOMBS[1]), 0, "nothing under the load screen");
      if (other === "before") void grant(eventGives(game, BOMBS[2]), { key: "found" });
      game.setState({ mode: "play" });
      if (other === "after") { await game.frames(1); void grant(BOMBS[1], { key: "found" }); }
      await game.frames(4);
      assert.deepEqual(BOMBS.map((b) => (held(b) ?? 0) > 0), [true, true, false], "one tier twice");
      if (other !== "none") assert.equal(game.grants.find((g) => g.key === "found")?.item, BOMBS[1]);
      await game.frames(600);
      await savedAndLoaded(game);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 1], said715(game));
      await savedAndLoaded(game);
      const count = game.grants.length;
      await game.frames(900);
      assert.equal(game.grants.length, count, "nothing more");
      game.saveGame(1); await game.frames(5);
      assert.deepEqual(stored(game, "upgradesOwed"), []);
      assert.deepEqual(game.faults, []);
    } } satisfies Tests[string],
  ])),
  ...Object.fromEntries(["first", "last", "alone"].map((order) => [
    `Bug 832 a chest's net given again by a load of the save with the chest open, ${order === "alone" ? "alone: its tier" : `the ${order} of it and another upgrade: all three tiers`}`,
    { fake: true, run: async (game, assert) => {
      await loadedAgain(game, [BOMBS[0]], 700);
      // (the chest gives what he has, its rule missed; saved so, before its net looked)
      game.setState({ mode: "movie" });
      await gameGives(game, BOMBS[2], BOMBS[0]);
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(30);
      game.saveGame(1); await game.frames(5);
      assert.deepEqual(stored(game, "upgradesOpened"), [CHEST]);
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
      game.loadSlot(1); game.setState({ mode: "play" }); await game.frames(5);
      const net: [string, string] = [`progressive:5:${CHEST}`, BOMBS[1]], other: [string, string] = ["three", BOMBS[2]];
      const rows = order === "alone" ? [net] : order === "first" ? [net, other] : [other, net];
      await givenAgain(game, rows);
      assert.deepEqual(rows.map(([key]) => game.grants.find((g) => g.key === key)?.item), rows.map(() => BOMBS[1]), "the stand-in gave one tier twice");
      await game.frames(600);
      await savedAndLoaded(game);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, order === "alone" ? 0 : 1], said715(game));
      assert.deepEqual(game.faults, []);
    } } satisfies Tests[string],
  ])),

  "Bug 580 progressive off changes only Small chests and never refills a full bag": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.enterMap(MAP_B);
      const small = "Item_StickBag_Small", medium = "Item_StickBag_Medium";
      startProgressive("5", false, [
        {id: CHEST, item: small, folder: MAP_B},
        {id: "00000000000000a1", item: small, folder: MAP_B},
        {id: "00000000000000b1", item: medium, folder: MAP_B},
      ]);
      game.setHeld(small, 1).setHeld("Item_DekuStick", 2).checkPlace("00000000000000b1");
      await game.frames(5);
      assert.deepEqual(game.grants.filter(g => g.key === "bag-fill:5:" + small), []);
      game.setHeld(small, 1).setHeld("Item_DekuStick", 10).checkPlace(CHEST);
      await game.frames(5);
      assert.deepEqual(game.grants.filter(g => g.key === "bag-fill:5:" + small), []);
      game.setHeld("Item_DekuStick", 2).checkPlace("00000000000000a1");
      await game.frames(5);
      assert.deepEqual(game.grants.filter(g => g.key === "bag-fill:5:" + small).map(g => g.count), [8]);
      assert.equal(eventGives(game, medium), medium);
    },
  },
  "Bug 580 a chest flag just before the item still fills once": {
    fake: true, run: async (game, assert) => {
      const small = "Item_NutBag_Small";
      await inForce(game, CHEST + "=" + small, MAP_B);
      game.setState({mode:"movie"}).checkPlace(CHEST);
      await game.frames(4);
      game.takeItem(small, 1, "putBack").takeItem("Item_DekuNut", 1, "event");
      await game.frames(2);
      game.setState({mode:"play"});
      await game.frames(90);
      assert.deepEqual(game.grants.filter(g => g.key === "bag-fill:5:" + small).map(g => g.count), [19]);
    },
  },
  ...Object.fromEntries(["Stick", "Nut"].flatMap(kind => ["Small", "Large"].map(nominal => [
    "Bug 580 first " + kind + " bag from a " + nominal + " chest",
    { fake: true, run: async (game, assert) => {
      const family = "Item_" + kind + "Bag_", small = family + "Small", ammo = "Item_Deku" + kind;
      const capacity = kind === "Stick" ? 10 : 20;
      const item = family + nominal;
      await inForce(game, CHEST + "=" + item, MAP_B);
      const chestRule = () => texts(game, "progressive: chest " + CHEST + " (" + item + ") gives ").slice(-1)[0] ?? "";
      assert.ok(chestRule().endsWith("gives " + ammo), "first bag must use the ammo scene");
      assert.equal(eventGives(game, small), small, "other event rewards stay bags");
      game.setState({mode:"movie"}).takeItem(small, 1, "putBack").takeItem(ammo, 1, "event");
      await game.frames(3);
      game.setHeld(small, 1).setHeld(ammo, 1);
      await game.frames(10);
      const fills = () => game.grants.filter(g => g.key === "bag-fill:5:" + small).map(g => g.count);
      assert.deepEqual(fills(), [], "ordinary first ammo must not fill the bag");
      game.checkPlace(CHEST).setState({mode:"play"});
      await game.frames(100);
      assert.deepEqual(fills(), [capacity - 1], "only fill the missing amount");
      assert.equal(held(family + "Medium") ?? 0, 0, "only one tier");
      assert.equal(eventGives(game, small), family + "Medium", "next find can upgrade");
      assert.ok(chestRule().endsWith("gives " + family + "Medium"), "later chest uses the bag scene");
    }} satisfies Tests[string],
  ]))),
  ...Object.fromEntries([["BombBag", "Obj_Bomb"], ["NutBag", "Obj_DekuNut"], ["StickBag", "Obj_DekuStick"]].flatMap(([bag, actor]) =>
    [true, false].map(first => [
      "S19 stationary pickup " + bag + (first ? " before putBack" : " after putBack"),
      { fake: true, run: async (game, assert) => {
        const small = "Item_" + bag + "_Small", medium = "Item_" + bag + "_Medium";
        await inForce(game, CHEST + "=" + small, MAP_B);
        game.setPlayer({position:{x:0,y:0,z:0}});
        if (first) game.takeItem(actor, 1, "pickedUp");
        game.takeItem(small, 1, "putBack");
        if (!first) game.takeItem(actor, 1, "pickedUp");
        await game.frames(5);
        game.setState({mode:"movie"});
        await game.frames(40);
        const reward = eventGives(game, small);
        game.checkPlace(CHEST).takeItem(reward, 1, "event");
        await game.frames(3);
        game.setHeld(reward, 1).setState({mode:"play"});
        await game.frames(90);
        assert.equal(held(medium), 1, "the chest after a separate loose pickup owes Medium");
      }} as Tests[string],
    ]))),
  ...Object.fromEntries(["old", "scene", "higher tier"].map(source => [
    "S19 ignore unrelated pickup evidence from " + source,
    { fake: true, run: async (game, assert) => {
      const small = "Item_BombBag_Small", medium = "Item_BombBag_Medium";
      await inForce(game, CHEST + "=" + small, MAP_B);
      game.setPlayer({position:{x:0,y:0,z:0}});
      if (source === "scene") {
        game.setState({mode:"movie"}).takeItem(small, 1, "putBack");
        await game.frames(1);
        game.setState({mode:"play"}).takeItem("Obj_Bomb", 1, "pickedUp");
      } else {
        game.takeItem("Obj_Bomb", 1, "pickedUp");
        if (source === "old") await game.frames(2);
        game.takeItem(small, 1, "putBack");
        if (source === "higher tier") game.setHeld(medium, 1);
      }
      // Give the periodic inventory scan time to observe the higher tier too.
      await game.frames(60);
      assert.equal(eventGives(game, small), small, "unrelated evidence must not confirm a separate first bag");
    }} as Tests[string],
  ])),
  "S15 moving from a loose pickup to the chest counts two finds": {
    fake: true, run: async (game, assert) => {
      const small = "Item_NutBag_Small", medium = "Item_NutBag_Medium";
      await inForce(game, CHEST + "=" + small, MAP_B);
      game.setPlayer({position:{x:0,y:0,z:0}}).takeItem(small, 1, "putBack");
      await game.frames(2);
      game.setPlayer({position:{x:4,y:0,z:0}});
      await game.frames(10);
      game.setState({mode:"movie"});
      await game.frames(60);
      const reward = eventGives(game, small);
      game.checkPlace(CHEST).takeItem(reward, 1, "event");
      await game.frames(3);
      game.setHeld(reward, 1).setState({mode:"play"});
      await game.frames(90);
      assert.equal(held(medium), 1, "lost the chest after moving away from a pickup");
    },
  },
  ...Object.fromEntries(["BombBag", "NutBag", "StickBag"].flatMap(bag =>
    ["before", "interrupted", "grant"].map(kind => [
      "S15 " + bag + " " + kind,
      { fake: true, run: async (game, assert) => {
        const small = "Item_" + bag + "_Small", medium = "Item_" + bag + "_Medium";
        await inForce(game, CHEST + "=" + small, MAP_B);
        if (kind === "grant") {
          startProgressive("5", true, [{ id: CHEST, item: small, folder: MAP_B }]);
          await game.frames(100);
        }
        game.takeItem(small, 1, "putBack");
        await game.frames(1);
        game.setHeld(small, 1);
        if (kind === "interrupted") {
          game.setState({mode:"movie"});
          await game.frames(60);
          game.setState({mode:"play"});
        }
        await game.frames(kind === "before" ? 119 : kind === "grant" ? 30 : 60);
        game.setState({mode:"movie"});
        await game.frames(90);
        const reward = eventGives(game, small);
        game.checkPlace(CHEST).takeItem(reward, 1, "event");
        await game.frames(3);
        game.setHeld(reward, 1).setState({mode:"play"});
        if (kind === "before") {
          await game.frames(1);
          game.saveGame(1);
          await game.frames(2);
          game.loadSlot(1);
        }
        await game.frames(5);
        if (kind === "grant") {
          const next = resolveFound("Item_" + bag + "_Large");
          assert.equal(next, medium, "expected Medium before sending, got " + String(next));
          if (next) void grantResolved(next, {key:"second"});
        }
        await game.frames(100);
        assert.equal(held("Item_" + bag + "_Large") ?? 0, 0, "extra Large after two finds");
        assert.equal(held(medium) ?? 0, kind === "grant" ? 1 : 0, "wrong Medium count");
        assert.equal(reward, small, "chest advanced its own first bag");
      }} satisfies Tests[string],
    ]))),
  ...Object.fromEntries(["NutBag", "StickBag", "BombBag"].map(bag => [
    "Bug 576 keep the first " + bag + " through an interrupted movie",
    { fake: true, run: async (game: FakeGame) => {
      const first = "Item_" + bag + "_Small";
      await inForce(game, CHEST + "=" + first, MAP_B);
      game.takeItem(first, 1, "putBack");
      await game.frames(bag === "BombBag" ? 25 : 1);
      game.setState({mode:"movie"});
      await game.frames(65);
      game.setState({mode:"play"});
      await game.frames(3);
      game.setState({mode:"movie"});
      await game.frames(10);
      if (eventGives(game, first) !== first) throw Error(bag + " advanced before its event");
      game.checkPlace(CHEST).takeItem(first, 1, "event").setState({mode:"play"});
      await game.frames(65);
      if (eventGives(game, first) !== "Item_" + bag + "_Medium") throw Error(bag + " still held after event");
    }},
  ])),
  ...Object.fromEntries(["during", "after"].map(when => [
    "Bug 576 keep a separate upgrade requested " + when + " a chest scene",
    { fake: true, run: async (game, assert) => {
      const small = "Item_BombBag_Small", medium = "Item_BombBag_Medium";
      await inForce(game, CHEST + "=" + small, MAP_B);
      game.takeItem(small, 1, "putBack").setState({mode:"movie"});
      await game.frames(30);
      if (when === "during") void grant(medium, {key:"separate"});
      await game.frames(30);
      game.checkPlace(CHEST).takeItem(small, 1, "event");
      await game.frames(3);
      game.setHeld(small, 1).setState({mode:"play"});
      await game.frames(5);
      if (when === "after") void grant(medium, {key:"separate"});
      await game.frames(90);
      assert.equal(held(medium), 1, "lost the separate Medium grant");
    }} satisfies Tests[string],
  ])),
  "Bug 576 standalone bag then a chest within the history window": {
    fake: true, run: async (game, assert) => {
      const small = "Item_BombBag_Small", medium = "Item_BombBag_Medium";
      await inForce(game, CHEST + "=" + medium, MAP_B);
      game.takeItem(small, 1, "putBack");
      await game.frames(1);
      game.setHeld(small, 1);
      await game.frames(60);
      game.setState({mode:"movie"}).checkPlace(CHEST).takeItem(medium, 1, "event");
      await game.frames(5);
      game.setHeld(medium, 1).setState({mode:"play"});
      await game.frames(90);
      assert.equal(held(medium), 1, "lost second tier after a standalone pickup");
    },
  },
  "Bug 576 mod grant then a chest counts both upgrades": {
    fake: true, run: async (game, assert) => {
      const small = "Item_BombBag_Small", medium = "Item_BombBag_Medium";
      await inForce(game, CHEST + "=" + medium, MAP_B);
      void grant(small, {key:"skull:5:test"});
      await game.frames(5);
      assert.equal(held(small), 1);
      game.setState({mode:"movie"}).checkPlace(CHEST).setHeld(medium, 1);
      await game.frames(10);
      game.setState({mode:"play"});
      await game.frames(90);
      assert.equal(held(medium), 1, "the second tier was taken back");
    },
  },
  "Bug 576 save on the first playable frame must not keep an extra bag": {
    fake: true, run: async (game, assert) => {
      const small = "Item_BombBag_Small", medium = "Item_BombBag_Medium";
      await inForce(game, CHEST + "=" + small, MAP_B);
      game.setState({mode:"movie"}).takeItem(small, 1, "putBack");
      await game.frames(90);
      const reward = eventGives(game, small);
      // The simulator stacks a repeated native add. Capacity tiers are flags in play.
      game.checkPlace(CHEST).takeItem(reward, 1, "event");
      game.setState({mode:"play"});
      await game.frames(1);
      game.setHeld(reward, 1);
      game.saveGame(1);
      await game.frames(2);
      game.loadSlot(1);
      await game.frames(90);
      assert.equal(held(medium) ?? 0, 0, "Medium survived the immediate save");
      assert.equal(reward, small, "the event must not grant Medium");
      assert.equal(held(small), 1);
      assert.equal(eventGives(game, small), medium, "the next chest can upgrade after load");
    },
  },
  "Bug 576 a second chest during the first check's delay counts separately": {
    fake: true, run: async (game, assert) => {
      const second = "00000000000000b1";
      const small = "Item_BombBag_Small", medium = "Item_BombBag_Medium";
      await inForce(game, CHEST + "=" + small + ";" + second + "=" + medium, MAP_B);
      game.setState({mode:"movie"}).checkPlace(CHEST).setHeld(small, 1);
      await game.frames(3);
      game.setState({mode:"play"});
      await game.frames(5);
      game.setState({mode:"movie"}).checkPlace(second).setHeld(medium, 1);
      await game.frames(5);
      game.setState({mode:"play"});
      await game.frames(90);
      assert.equal(held(medium), 1);
      assert.equal(held(small), 1);
    },
  },
  "Bug 576 rapid separate chests keep the second bag": {
    fake: true, run: async (game, assert) => {
      const second = "00000000000000b1";
      const small = "Item_BombBag_Small", medium = "Item_BombBag_Medium";
      await inForce(game, CHEST + "=" + small + ";" + second + "=" + medium, MAP_B);
      for (const [id, item] of [[CHEST, small], [second, medium]]) {
        game.setState({mode:"movie"}).checkPlace(id).setHeld(item, 1);
        await game.frames(3);
        game.setState({mode:"play"});
        await game.frames(45);
      }
      assert.equal(held(medium), 1, "second bag wrongly removed");
      assert.equal(held(small), 1);
    },
  },
  // (the gap: mod gave the seed's item itself, src/checks.ts giftFor "the first cut gives the seed's item itself": a
  //  Longshot found first gave the Longshot with no Hookshot)
  "a Longshot placed first gives the Hookshot; once the Hookshot is held, the Longshot": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      const p = plan(game)!;
      assert.equal(chestsOf(p).find((c) => c.id === CHEST)?.item, "Item_Longshot", "the seed's item is the Longshot");
      // the chest shows and gives the Hookshot (its location's reward, as its map loads), and an event's give of the
      // Longshot (the chest's item-get, a gift, a sale) gives the Hookshot too
      assert.equal(game.dropFor(CHEST, "Item_Longshot"), "Item_Hookshot", "the chest's reward");
      assert.equal(eventGives(game, "Item_Longshot"), "Item_Hookshot");
      assert.equal(eventGives(game, "Item_Hookshot"), "Item_Hookshot");
      // the Hookshot got: the chest gives the Longshot, and a Hookshot given again gives the Longshot
      game.setHeld("Item_Hookshot", 1);
      await game.frames(120);
      assert.equal(game.dropFor(CHEST, "Item_Longshot"), "Item_Longshot");
      assert.equal(eventGives(game, "Item_Hookshot"), "Item_Longshot");
      assert.equal(eventGives(game, "Item_Longshot"), "Item_Longshot");
      assert.deepEqual(game.faults, []);
    },
  },

  "a gift whose seed item is the Longshot gives the Hookshot first": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${giftHash(GIFT)}=Item_Longshot`, GIFT_MAP);
      const p = plan(game)!;
      assert.equal(giftsOf(p).get(GIFT), "Item_Longshot");
      // Gift scenes (owner 2026-12-20): the gift's own scene hands over the Longshot (plan.songs), with no gift rule; an
      // event's Longshot gives the family's next, as every event's upgrade does
      assert.equal(p.songs?.[GIFT], "Item_Longshot");
      assert.equal(giftGives(game, GIFT, "Item_Wallet_Medium"), null, texts(game, "gift").join(" | "));
      assert.equal(eventGives(game, "Item_Longshot"), "Item_Hookshot", texts(game, "progressive: ").join(" | "));
      game.setHeld("Item_Hookshot", 1);
      await game.frames(120);
      assert.equal(eventGives(game, "Item_Longshot"), "Item_Longshot", texts(game, "progressive: ").join(" | "));
      assert.deepEqual(game.faults, []);
    },
  },

  // ---- bug 696: a later save loaded from the pause menu ----
  // Longshot tells each place the save has done and the play before had not as a check, "as if Link had just made it"
  // (its items.md, "Checks"). Slot 1: before the chest; slot 2: after it.
  ...Object.fromEntries(([
    // [what the bag has in the later save, whether it is there before the chest is told]
    ["one chest between them, the bag first", ["Item_Hookshot"], true],
    ["a gift's Hookshot and the chest's Longshot between them, the bag with the marks", ["Item_Hookshot", "Item_Longshot"], false],
  ] as const).map(([what, bag, first]) => [`Bug 696 a later save loaded, ${what}: no chest was opened, nothing is given or taken back`, {
    fake: true, run: async (game, assert) => {
      await betweenSaves(game, [...bag]);
      const grants = game.grants.length, opened = openings(game);
      await laterSave(game, [...bag], first);
      await game.frames(900);
      const words = texts(game, "progressive: ").slice(-6).join(" | ");
      assert.equal(openings(game), opened, words);
      assert.deepEqual(game.grants.slice(grants).map((g) => g.item), [], words);
      assert.deepEqual([held("Item_Hookshot"), held("Item_Longshot")], [1, bag.length - 1], words);
      assert.deepEqual(game.faults, []);
    }} satisfies Tests[string]])),
  "Bug 696 a chest really opened a second after a load has its net, though a later save has it open": {
    fake: true, run: async (game, assert) => {
      await betweenSaves(game, ["Item_Hookshot"]);
      game.loadSlot(1); game.setHeld("Item_Hookshot", 0);
      await game.frames(60);
      const grants = game.grants.length, opened = openings(game);
      game.checkPlace(AWAY).setFlag(openFlag(AWAY), 1, { kind: "bool" });   // (its rule missed: it brought nothing)
      await game.frames(600);
      const words = texts(game, "progressive: ").slice(-6).join(" | ");
      assert.equal(openings(game), opened + 1, words);
      assert.deepEqual(game.grants.slice(grants).map((g) => g.item), ["Item_Hookshot"], words);
    },
  },
  "Bug 696 the mark of a chest in the loaded save's own map, seen changing by the mod's look, is no opening either": {
    fake: true, run: async (game, assert) => {
      await betweenSaves(game, ["Item_Hookshot"], CHEST);
      const grants = game.grants.length, opened = openings(game);
      assert.equal(opened, 1, "its real opening was seen");
      await laterSave(game, ["Item_Hookshot"], true, CHEST);
      await game.frames(900);
      const words = texts(game, "progressive: ").slice(-6).join(" | ");
      assert.equal(openings(game), opened, words);
      assert.deepEqual(game.grants.slice(grants).map((g) => g.item), [], words);
    },
  },
  "Bug 696 Progressive items off: a bag's chest told again by a load fills nothing": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.enterMap(MAP_B);
      const small = "Item_StickBag_Small", stick = "Item_DekuStick";
      startProgressive("5", false, [{ id: AWAY, item: small, folder: MAP_A }]);
      game.saveGame(1); await game.frames(5);
      const fills = () => game.grants.filter((g) => g.key === "bag-fill:5:" + small).map((g) => g.count);
      // (Link has ten sticks as he opens it: nothing to fill, so no grant's key keeps a second one out)
      game.checkPlace(AWAY).setFlag(openFlag(AWAY), 1, { kind: "bool" }).setHeld(small, 1).setHeld(stick, 10);
      await game.frames(700);
      assert.deepEqual(fills(), []);
      game.setHeld(stick, 2);
      // (with no seed played this fake game never reads "play", so the list is not made by itself: the save is given it)
      save.set("upgradesOpened", [AWAY]);
      game.saveGame(2); await game.frames(5);
      game.loadSlot(1); game.setHeld(small, 0).setHeld(stick, 0).setFlag(openFlag(AWAY), 0, { kind: "bool" });
      await game.frames(120);
      game.loadSlot(2); game.setHeld(small, 1).setHeld(stick, 2).setFlag(openFlag(AWAY), 0, { kind: "bool" });
      await game.frames(40);
      game.setFlag(openFlag(AWAY), 1, { kind: "bool" });
      await game.frames(900);
      assert.deepEqual(fills(), [], "two sticks saved, two sticks loaded");
    },
  },
  "Bug 696 a save with no record of its chests (an older version's): the load's tellings are none, a chest opened later is, and its next load knows them": {
    fake: true, timeout: 7200, run: async (game, assert) => {
      await betweenSaves(game, ["Item_Hookshot"], AWAY, false);
      const grants = game.grants.length, opened = openings(game);
      await laterSave(game, ["Item_Hookshot"], true);
      await game.frames(400);
      assert.equal(texts(game, "progressive: ").filter((t) => t.includes("it keeps no list yet")).length, 1, "the save has no list");
      const words = () => texts(game, "progressive: ").slice(-6).join(" | ");
      assert.equal(openings(game), opened, words());
      game.checkPlace(CHEST, { map: MAP_B });   // (a real one now, its rule missed)
      await game.frames(600);
      assert.equal(openings(game), opened + 1, words());
      assert.deepEqual(game.grants.slice(grants).map((g) => g.item), ["Item_Longshot"], words());
      game.saveGame(3); await game.frames(5);
      game.loadSlot(1); game.setHeld("Item_Hookshot", 0).setHeld("Item_Longshot", 0);
      await game.frames(120);
      await laterSave(game, ["Item_Hookshot", "Item_Longshot"], true, AWAY, 3);
      await game.frames(900);
      assert.equal(openings(game), opened + 1, words());
    },
  },

  // (bug 684: the System page's save fires no saving event, and may hold our notes of up to 10 s before: the chest is open
  //  in it and the list, though there is one, lacks it. Here the load tells no chest, as one from the title; the next two
  //  are of one from the pause menu that tells it, from a play that had not opened it)
  "Bugs 684 and 696 a save newer than its list of chests, loaded at the title: nothing is given or taken back, and the list is whole again": {
    fake: true, run: async (game, assert) => {
      await betweenSaves(game, ["Item_Hookshot"]);
      const kept = game.storedData("save", 2)!, list = kept.upgradesOpened as { seed: string; v: string[] };
      assert.deepEqual(list.v, [AWAY]);
      game.seedStorage("save", { ...kept, upgradesOpened: { ...list, v: [] } }, { slot: 2 });
      const grants = game.grants.length, opened = openings(game);
      game.loadSlot(2).setHeld("Item_Hookshot", 1).setFlag(openFlag(AWAY), 1, { kind: "bool" });
      await game.frames(900);
      const words = texts(game, "progressive: ").slice(-6).join(" | ");
      assert.equal(openings(game), opened, words);
      assert.deepEqual(game.grants.slice(grants).map((g) => g.item), [], words);
      assert.equal(held("Item_Hookshot"), 1, words);
      game.saveGame(2); await game.frames(5);
      assert.deepEqual((game.storedData("save", 2)!.upgradesOpened as { v: string[] }).v, [AWAY]);
      assert.deepEqual(game.faults, []);
    },
  },
  ...Object.fromEntries(([["the Hookshot", ["Item_Hookshot"], true], ["both, the bag there with the chest's mark", ["Item_Hookshot", "Item_Longshot"], false],
    ["both, the time of its file not known", ["Item_Hookshot", "Item_Longshot"], false, false]] as const)
    .flatMap(([what, bag, first, known = true]) => [false, true].map((note) => [`Bugs 684 and 696 a System page save ${note ? "of today " : ""}newer than its list of chests, loaded from the pause menu, ${what}: nothing is given or taken back`, {
    fake: true, run: async (game, assert) => {
      // (the net started by this file, its list and what the slot's file says its own: the fake game lists no slots)
      // `note`: with the note of the chests not settled, bug 906, as every save has now; else as an older version left it. The
      // mod's own net has the chest too, its item a scale: with the note it comes with the chest (one that had not would be owed)
      const scale = note ? ["Item_Scale_Silver"] : [];
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      let behind = false;
      startProgressive("9", true, [{ id: AWAY, item: "Item_Longshot", folder: MAP_A }], () => behind);
      await game.frames(400);
      const list = () => save.get("upgradesOpened") as unknown as string[];
      assert.deepEqual(list(), []);
      game.saveGame(1); await game.frames(5);
      game.checkPlace(AWAY).setFlag(openFlag(AWAY), 1, { kind: "bool" });
      for (const item of [...bag, ...scale]) game.setHeld(item, 1);
      await game.frames(5);
      assert.deepEqual(list(), [AWAY]);
      putSave("upgradesOpened", []); game.saveGame(2); await game.frames(5);
      const { upgradesUnpaid, ...older } = game.storedData("save", 2)! as { [k: string]: any };
      assert.ok(upgradesUnpaid.v.chests.includes(AWAY), "the note names the chest");
      game.seedStorage("save", note ? { ...older, upgradesUnpaid, upgradesOpened: { ...older.upgradesOpened, v: [] } } : older, { slot: 2 });
      game.loadSlot(1); game.setHeld("Item_Hookshot", 0).setHeld("Item_Longshot", 0).setHeld("Item_Scale_Silver", 0).setFlag(openFlag(AWAY), 0, { kind: "bool" });
      await game.frames(400);
      const grants = game.grants.length;
      behind = known;
      await laterSave(game, [...bag, ...scale], first);
      await game.frames(900);
      assert.deepEqual(game.grants.slice(grants).map((g) => g.item), []);
      assert.deepEqual([held("Item_Hookshot"), held("Item_Longshot")], [1, bag.length - 1]);
      assert.deepEqual(list(), [AWAY], "whole again");
    }} satisfies Tests[string]]))),
  // (the bag read in the first moments of play after a load is the game before's: here a game with none, left for a save that
  //  has some. What pays a find then, a swapped place, a look or a pick-up, may be no upgrade chest, and the seed may have none.
  //  [what the save has, what its find gives, the level its giver kept of before (left out: none kept)])
  ...Object.fromEntries(([
    ["the Hookshot and the Longshot", ["Item_Hookshot", "Item_Longshot"], null],
    ["the Hookshot", ["Item_Hookshot"], "Item_Longshot"],
    ["two Bomb Bags", ["Item_BombBag_Small", "Item_BombBag_Medium"], "Item_BombBag_Large"],
    ["two Bomb Bags, the giver's level from before the load's bag", ["Item_BombBag_Small", "Item_BombBag_Medium"], "Item_BombBag_Large", 0],
    ["one Bomb Bag, the giver's level from before the load's bag", ["Item_BombBag_Small"], "Item_BombBag_Medium", 0],
    ["the Longshot alone, the giver's level from before the load's bag", ["Item_Longshot"], null, 0],
  ] as const).map(([what, bag, next, before]) => [`Bug 696 a find paid just after a load of a save with ${what}, from a game with none: nothing is taken, the next is given`, {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_TestOne`, MAP_B);
      startProgressive("9", true, [], () => false);
      await game.frames(300);
      game.saveGame(1); await game.frames(5);
      game.loadSlot(1);
      await game.frames(60);   // (the old bag read again)
      for (const item of bag) game.setHeld(item, 1);
      await game.frames(45);
      assert.equal(resolveFound(bag[0], before), next, "just after the load");
      await game.frames(5);
      assert.deepEqual(bag.map((item) => held(item)), bag.map(() => 1), "all there");
    }} satisfies Tests[string]])),
  // (the same load, and a chest opened then. [what the save has, whether the old bag is still read as it opens, what the chest
  //  gives (null: its rule missed, nothing), what the pouch has with it, what it has at the end]. Whether the game drops the
  //  Hookshot as the Longshot comes is not known: here it does)
  ...Object.fromEntries(([
    ["gives the Longshot over the Hookshot, the old bag still read", ["Item_Hookshot"], true, "Item_Longshot", ["Item_Longshot"], HOOKS, 1],   // (by the bag read, a tier jumped over)
    ["gives the Longshot over the Hookshot", ["Item_Hookshot"], false, "Item_Longshot", ["Item_Longshot"], ["Item_Longshot"], 0],
    ["gives the Longshot beside the Hookshot", ["Item_Hookshot"], false, "Item_Longshot", HOOKS, HOOKS, 0],
    ["gives the Medium Bomb Bag beside the Small one", BOMBS.slice(0, 1), false, "Item_BombBag_Medium", BOMBS.slice(0, 2), BOMBS.slice(0, 2), 0],
    ["gives nothing beside the Hookshot", ["Item_Hookshot"], false, null, ["Item_Hookshot"], HOOKS, 1],
    ["gives the Medium Bomb Bag beside the Small one, the old bag still read", BOMBS.slice(0, 1), true, "Item_BombBag_Medium", BOMBS.slice(0, 2), BOMBS.slice(0, 2), 0],
    ["gives nothing beside two Bomb Bags, the old bag still read", BOMBS.slice(0, 2), true, null, BOMBS.slice(0, 2), BOMBS, 1],
  ] as const).map(([what, bag, old, gives, pouch, end, net]) => [`Bug 696 a chest opened just after a load, from a game with none, ${what}: nothing is taken or lost`, {
    fake: true, run: async (game, assert) => {
      const all = bag[0] === HOOKS[0] ? HOOKS : BOMBS;
      await inForce(game, `${CHEST}=${all[1]}`, MAP_B);
      await game.frames(300);
      game.saveGame(1); await game.frames(5);
      game.loadSlot(1);
      await game.frames(60);
      const put = (items: readonly string[]) => { for (const item of all) game.setHeld(item, items.includes(item) ? 1 : 0); };
      if (!old) { put(bag); await game.frames(45); }
      const grants = game.grants.length;
      game.setState({ mode: "movie" });
      if (gives) game.takeItem(gives, 1, "event");
      await game.frames(1);
      put(pouch);
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(120);
      assert.deepEqual(await atRest(game, all), all.map((item) => end.some((i) => i === item) ? 1 : 0), said715(game));
      assert.equal(game.grants.slice(grants).length, net, said715(game));
      assert.deepEqual(game.faults, []);
    }} satisfies Tests[string]])),
  // (opened, then a death or a reload unsaved, and opened again within 10 s: its rule may still be the one set for the bag
  //  that had more. With none of the family held it gives the second tier; with the first, the third. The one jumped over
  //  is granted: from then on the level reads as if he had it, and nothing else would ever give it)
  ...Object.fromEntries(FAMILIES.flatMap((family, f) => {
    const all = family.map((tier) => tier[0]!), name = all[0]!;
    return ([
      ["one tier too high, told", 0, 1, true, true],
      ["one tier too high, not told", 0, 1, false, true],
      ...(all.length > 2 ? [["one tier too high over the first, told", 1, 2, true, true], ["one tier too high over the first, not told", 1, 2, false, true]] as const : []),
      ["by the right rule", 0, 0, true, true],
      ["by the right rule over the first", 1, 1, true, true],
      ["by the right rule, no load before it", 0, 0, true, false],
    ] as const).map(([what, has, gives, tells, load]) => [`Bug 696 a chest of the ${name} family opened again just after a load gives ${what}: he has every tier up to it`, {
      fake: true, run: async (game, assert) => {
        await inForce(game, `${CHEST}=${all[1]}`, MAP_B);
        for (const item of all.slice(0, has)) game.setHeld(item, 1);
        await game.frames(load ? 300 : 900);
        if (load) { game.saveGame(1); await game.frames(5); game.loadSlot(1); await game.frames(100); }
        const grants = game.grants.length;
        game.setState({ mode: "movie" });
        if (tells) game.takeItem(all[gives]!, 1, "event");
        await game.frames(1);
        game.setHeld(all[gives]!, 1);
        game.checkPlace(CHEST, { map: MAP_B });
        await game.frames(120);
        assert.deepEqual(await atRest(game, all), all.map((_, k) => (k <= gives || k < has ? 1 : 0)), said715(game));
        // (a stick bag's or a nut bag's chest is filled as well: those are no tier)
        assert.deepEqual(game.grants.slice(grants).filter((g) => familyOf(g.item) === f).map((g) => tierOf(g.item)), gives > has ? [has] : [], said715(game));
        assert.deepEqual(game.faults, []);
      }} satisfies Tests[string]]);
  })),
  "Bug 696 a Bomb Bag picked up just after a load of a save with the Small one, from a game with none, gives the Medium": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_TestOne`, MAP_B);
      startProgressive("77", true, [], () => false);
      startPickSwaps([BOMBS[2]!], [], [], "77", undefined, () => {});
      await game.frames(300);
      game.saveGame(1); await game.frames(5);
      game.loadSlot(1);
      await game.frames(60);
      game.setHeld(BOMBS[0]!, 1);
      await game.frames(45);
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.frames(400);
      assert.deepEqual(game.grants.filter((g) => BOMBS.includes(g.item)).map((g) => g.item), [BOMBS[1]]);
    },
  },
  "Bug 696 a swapped place taken just after a load of a save with the Hookshot and the Longshot, from a game with none, leaves both": {
    fake: true, run: async (game, assert) => {
      const PLACE = "00000000000000d7", PIECE = "Obj_Heart_Piece";
      await inForce(game, `${CHEST}=Item_TestOne`, MAP_B);
      startProgressive("9", true, [], () => false);
      startPieces("9", [{ id: PLACE, name: "a test's place", swap: { own: "piece", gives: "Item_Longshot" } }]);
      await game.frames(300);
      game.saveGame(1); await game.frames(5);
      game.loadSlot(1);
      await game.frames(60);
      game.setHeld("Item_Hookshot", 1).setHeld("Item_Longshot", 1);
      await game.frames(20);
      const was = held(PIECE) ?? 0;
      game.checkPlace(PLACE, { map: MAP_B }).setHeld(PIECE, was + 1);
      await game.frames(120);
      assert.equal(held(PIECE), was, "put right");
      assert.deepEqual([held("Item_Hookshot"), held("Item_Longshot")], [1, 1]);
    },
  },
  // (hunt 12, finding 2: the lake's sun spot has no flag of its own; Fire Arrows that rise with Link beside it count as it)
  // (a look each ten ticks: the give at every moment between two of them)
  ...Object.fromEntries(([
    ["given by the mod, as after a load, are not that spot's: they stay, and the spot is open", 1, 0, false],
    ["given by the mod where the pouch shows them two frames later are not that spot's either", 1, 2, false],
    ["shot there are that spot's: taken back, and its item given", 0, 0, true],
    ["shot there a second after the mod gave another thing are that spot's", 2, 0, true],
  ] as [string, number, number, boolean][]).flatMap(([what, own, late, taken]) => (own === 1 ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] : [0, 5]).map((shift) => [
    `Fire Arrows by the lake's sun spot, ${what} (${shift})`,
    { fake: true, run: async (game, assert) => {
      const PLACE = "00000000000000d9", FIRE = "Item_Arrow_Fire";
      await inForce(game, `${CHEST}=Item_TestOne`, MAP_B);
      startPieces("9", [{ id: PLACE, name: "the sun's shot", folder: MAP_B.split("_")[0], at: [10, 0, 10], swap: { own: "sun", gives: "Item_Boomerang" } }]);
      game.setPlayer({ position: { x: 12, y: 0, z: 10 } });
      await game.frames(120 + shift);
      if (own === 2) { void grant("Item_Hammer", { key: "one" }); await game.frames(60); }
      if (own === 1) {
        void grant(FIRE, { key: "one" });
        if (late) { await game.frames(1); game.setHeld(FIRE, 0); await game.frames(late); game.setHeld(FIRE, 1); }
      } else game.setHeld(FIRE, 1);
      await game.frames(300);
      const paid = game.grants.filter((g) => g.key === `swap:9:${PLACE}`).map((g) => g.item);
      assert.deepEqual([held(FIRE) ?? 0, paid], taken ? [0, ["Item_Boomerang"]] : [1, []], texts(game, "swaps: ").slice(-4).join(" | "));
      assert.deepEqual(game.faults, []);
    } } satisfies Tests[string],
  ]))),
  "an upgrade chest opened just after a standstill, before the save's records are back, is judged by what Link had (688, 696)": {
    fake: true, timeout: 7200, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot;${AWAY}=Item_Longshot`, MAP_B);
      const chestGives = () => texts(game, `progressive: chest ${AWAY} (Item_Longshot) gives `).slice(-1)[0]?.split(" gives ")[1];
      game.saveGame(1); await game.frames(5);
      game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" }).setHeld("Item_Hookshot", 1);
      await game.frames(5);
      game.setState({ mode: "play" });
      await game.frames(700);
      assert.equal(chestGives(), "itself");
      const grants = game.grants.length;
      // (some seconds of a video read as the title, where items.held says nothing: here none held)
      game.setState({ mode: "title", map: null }).setHeld("Item_Hookshot", 0); await game.frames(1, { dt: 95 }); await game.frames(300);
      game.enterMap(MAP_A); game.setState({ mode: "play" }).setHeld("Item_Hookshot", 1);
      await game.frames(40);
      assert.equal(game.logs.some((l) => /^standstill: \d+ records of the save put back/.test(l.text)), false, "not decided yet");
      assert.equal(chestGives(), "itself", "the chest still gives the second");
      game.checkPlace(AWAY).setFlag(openFlag(AWAY), 1, { kind: "bool" }).setHeld("Item_Longshot", 1);
      await game.frames(900);
      const words = texts(game, "progressive: ").slice(-6).join(" | ");
      assert.ok(game.logs.some((l) => /^standstill: \d+ records of the save put back/.test(l.text)), texts(game, "standstill: ").join(" | "));
      assert.deepEqual(game.grants.slice(grants).map((g) => g.item), [], words);
      assert.deepEqual([held("Item_Hookshot"), held("Item_Longshot")], [1, 1], words);
      assert.ok(texts(game, `progressive: ${AWAY} gave its tier`).length === 1, words);
      game.saveGame(2); await game.frames(5);
      assert.deepEqual((game.storedData("save", 2)!.upgradesOpened as { v: string[] }).v.sort(), [AWAY, CHEST].sort());
      assert.deepEqual(game.faults, []);
    },
  },
  // (all three held back, standstill.ts, and told in one frame once the save's records are back: in their order, and each give
  //  with the game's frame it was given in)
  ...Object.fromEntries(([
    ["then a lesson", ["chest", "Item_Longshot"], 0],
    ["after a lesson", ["Item_Hookshot", "chest"], 0],
    ["marked before its item, then a lesson", ["marked", "Item_Longshot"], 0],
    ["then a lesson that gives the same tier by its other name", ["chest", "Weapon_Range_Hookshot"], 1],
  ] as const).map(([what, order, net]) => [`Bugs 688 and 715 a chest opened just after a standstill, ${what}, before the save's records are back: both upgrades stay`, {
    fake: true, timeout: 7200, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_TestOne;${AWAY}=Item_Longshot`, MAP_B);
      const back = () => game.logs.filter((l) => /^standstill: \d+ records of the save put back/.test(l.text)).length;
      game.setFlag(openFlag(CHEST), 1, { kind: "bool" });   // (a chest of the seed's, to know the save by)
      game.saveGame(1); await game.frames(700);
      const grants = game.grants.length;
      game.setState({ mode: "title", map: null }); await game.frames(1, { dt: 95 });
      game.enterMap(MAP_A); game.setState({ mode: "play" }); await game.frames(10);
      game.setState({ mode: "movie" });
      let tiers = 0;
      for (const step of order) {
        const chest = step === "chest" || step === "marked", item = chest ? HOOKS[tiers]! : step;
        if (step === "marked") { game.checkPlace(AWAY); await game.frames(2); }
        game.takeItem(item, 1, "event"); await game.frames(1);
        if (HOOKS.includes(item)) { game.setHeld(item, 1); tiers++; }
        if (chest) { if (step === "chest") game.checkPlace(AWAY); game.setFlag(openFlag(AWAY), 1, { kind: "bool" }); }
        await game.frames(40);
      }
      assert.equal(back(), 0, "not decided yet");
      const got = await atRest(game, HOOKS);
      assert.equal(back(), 1, texts(game, "standstill: ").join(" | "));
      assert.deepEqual(got, [1, 1], said715(game));
      assert.equal(game.grants.slice(grants).filter((g) => g.key?.startsWith("progressive:")).length, net, said715(game));
      assert.deepEqual(game.faults, []);
    }} satisfies Tests[string]])),
  ...Object.fromEntries((["in the first seconds", "four seconds of play and a map's load on"] as const).map((when) => [
    `Bug 696 a save with no record of its chests: a first bag's chest really opened ${when} still fills the bag`, {
    fake: true, run: async (game, assert) => {
      const small = "Item_StickBag_Small", stick = "Item_DekuStick";
      await inForce(game, CHEST + "=" + small, MAP_B);
      game.saveGame(2); await game.frames(5);
      const { upgradesOpened: _, ...rest } = game.storedData("save", 2)!;
      game.seedStorage("save", rest, { slot: 2 });
      game.loadSlot(2);
      await game.frames(when === "in the first seconds" ? 100 : 120);
      if (when !== "in the first seconds") {
        game.setState({ mode: "loading", loading: true }); await game.frames(30);
        game.enterMap(MAP_B); await game.frames(120);
      }
      const opened = openings(game);
      game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B });
      await game.frames(5);
      game.setHeld(small, 1).setHeld(stick, 1).setState({ mode: "play" });
      await game.frames(300);
      const words = texts(game, "progressive: ").slice(-5).join(" | ");
      assert.deepEqual(game.grants.filter((g) => g.key === "bag-fill:5:" + small).map((g) => g.count), [9], words);
      assert.equal(openings(game) - opened, when === "in the first seconds" ? 0 : 1, words);
    }} satisfies Tests[string]])),
  // (a bag just picked up holds its family's rules back until its event or scene is over; a load in that moment let the
  //  hold go, and with the same bag in the save loaded nothing had changed that would set them)
  "Bug 696 the chests' rules follow the bag of the save loaded, though a bag's pick-up held them back in the play before": {
    fake: true, run: async (game, assert) => {
      const small = "Item_NutBag_Small", medium = "Item_NutBag_Medium";
      await inForce(game, CHEST + "=" + small, MAP_B);
      const chestGives = () => texts(game, `progressive: chest ${CHEST} (${small}) gives `).slice(-1)[0]?.split(" gives ")[1];
      game.setState({ mode: "movie" }).takeItem(small, 1, "putBack");
      await game.frames(90);
      assert.deepEqual([eventGives(game, small), chestGives()], [small, "Item_DekuNut"], "held back: the bag's own scene");
      game.saveGame(1); await game.frames(5);
      game.loadSlot(1);
      await game.frames(120);
      assert.equal(held(small), 1);
      assert.deepEqual([eventGives(game, small), chestGives()], [medium, medium], "the bag is in the save: the next is the Medium one");
    },
  },

  // (the net: a reward added while the game ran did not always apply in the willow-woods mod's runs, 2026-12-06: the
  //  Hookshot's chest gave the Hookshot again; so a chest of an upgrade that brought nothing of its family grants the next)
  "the net: an upgrade chest opened that brought nothing of its family grants the next once its scene is over": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      const net = () => game.grants.filter((g) => g.key === `progressive:5:${CHEST}`);
      // opened, the pouch unchanged (the Hookshot's rule missed): the Hookshot granted after the scene's wait
      game.checkPlace(CHEST, { map: MAP_B });
      await game.waitFor(() => net().length > 0 || game.logs.some(l => l.text.includes("not granted:")), 600);
      assert.ok(net().length, game.logs.find(l => l.text.includes("not granted:"))?.text);
      assert.deepEqual(net().map((g) => g.item), ["Item_Hookshot"], texts(game, "progressive: ").slice(-3).join(" | "));
      assert.ok(texts(game, `progressive: ${CHEST} gave nothing new`).length === 1);
      assert.deepEqual(game.faults, []);
    },
  },

  // ---- bug 906: a chest's debt outlives a load ----
  // The game saves by itself as an upgrade chest opens, before the net has looked. `at`: the save's moment. "asked": as the
  // game asks for it, the chest open in the file and told to nobody yet (Longshot copies the mod's records first, seen in
  // YD8's save); "scene": a moment later, the net still waiting. Then a load of it. (The fake game's load puts back the marks
  // and leaves the pouch: the test puts back the pouch of the save.)
  ...Object.fromEntries((["asked", "scene"] as const).flatMap((at) => ([
    // [what, the pouch before the chest, what the chest brings (null: nothing), whether it is in the save's pouch,
    //  what the net asked in the play before the load, the pouch at the end]
    ["gave nothing: the net's upgrade comes after the load, once", [HOOKS[0]], null, false, 0, [1, 1]],
    ["gave nothing, of a family of three: one tier more, not two", [BOMBS[0]], null, false, 0, [1, 1, 0]],
    ["gave nothing, and the net paid it before the load: once", [BOMBS[0]], null, false, 1, [1, 1, 0]],
    ["gave its own item: nothing more", [BOMBS[0]], BOMBS[1], true, 0, [1, 1, 0]],
    ["gave its own item too late for the save's pouch: it comes after the load, once", [BOMBS[0]], BOMBS[1], false, 0, [1, 1, 0]],
    ["gave the last of its family: nothing more", BOMBS.slice(0, 2), BOMBS[2], true, 0, [1, 1, 1]],
  ] as [string, string[], string | null, boolean, number, number[]][]).map(([what, bag, brings, inSave, net, want]) => [
    `Bug 906 an autosave ${at === "asked" ? "as a chest opens" : "in a chest's scene"}, then loaded; the chest ${what}`, {
      fake: true, timeout: 14400, run: async (game, assert) => {
        const all = bag[0] === HOOKS[0] ? HOOKS : BOMBS, key = `progressive:5:${CHEST}`;
        const nets = () => game.grants.filter((g) => g.key === key);
        const pouch = (items: readonly string[]) => { for (const item of all) game.setHeld(item, items.includes(item) ? 1 : 0); };
        await inForce(game, `${CHEST}=${all[1]}`, MAP_B);
        pouch(bag); await game.frames(500);
        const open = () => { game.checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" }); };
        const gives = () => { if (brings) { game.takeItem(brings, 1, "event"); game.setHeld(brings, 1); } };
        game.setState({ mode: "movie" });
        if (inSave) gives();
        if (at === "scene") { open(); await game.frames(30); game.saveGame(2); }
        else { open(); game.saveGame(2); }   // (both in one frame: the mod's records are copied, then the check is told)
        await game.frames(20);
        if (!inSave) { gives(); await game.frames(3); }
        if (net) { game.setState({ mode: "play" }); await game.frames(300); }
        assert.equal(nets().length, net, "the net, before the load");
        // (loaded, and once more with nothing saved between: Longshot gives what it had given again by itself; then saved)
        for (const how of ["loaded", "loaded once more"]) {
          game.loadSlot(2); pouch(inSave ? [...bag, brings!] : bag);
          game.setState({ mode: "play" });
          await game.frames(900);
          assert.deepEqual(await atRest(game, all), want, `${how}: ${said715(game)}`);
        }
        game.saveGame(2); await game.frames(5);
        game.loadSlot(2);
        await game.frames(900);
        assert.deepEqual(await atRest(game, all), want, `saved and loaded: ${said715(game)}`);
        assert.ok(nets().length <= 1, "asked for by one key");
        assert.deepEqual(game.faults, []);
      } } satisfies Tests[string]]))),
  "Bug 906 the older save with the chest shut: nothing is owed there, and the chest opened again gives its one tier": {
    fake: true, timeout: 14400, run: async (game, assert) => {
      await inForce(game, `${CHEST}=${BOMBS[1]}`, MAP_B);
      game.setHeld(BOMBS[0]!, 1); await game.frames(500);
      game.saveGame(1); await game.frames(5);
      game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
      game.saveGame(2); await game.frames(20);
      game.loadSlot(1); game.setFlag(openFlag(CHEST), 0, { kind: "bool" });
      assert.deepEqual(await atRest(game, BOMBS), [1, 0, 0]);
      await game.frames(900);
      assert.deepEqual(await atRest(game, BOMBS), [1, 0, 0], said715(game));
      game.setState({ mode: "movie" }).takeItem(BOMBS[1]!, 1, "event").setHeld(BOMBS[1]!, 1);
      game.checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
      await game.frames(60);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      game.saveGame(1); await game.frames(5); game.loadSlot(1); await game.frames(900);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
    },
  },
  // (a note that does not name the chest as not settled: none, as a save from before it has; another seed's; and one that has
  //  the chest, whose file is an older one with the chest shut)
  ...Object.fromEntries((["from before the note", "whose note is another seed's", "put back from a backup, the chest shut in it", "whose notes are all gone (bug 921)"] as const).map((what, k) => [
    `Bug 906 a save ${what}: nothing is given`, {
      fake: true, timeout: 14400, run: async (game, assert) => {
        await inForce(game, `${CHEST}=${BOMBS[1]}`, MAP_B);
        game.setHeld(BOMBS[0]!, 1); await game.frames(500);
        game.saveGame(1); await game.frames(5);
        if (k !== 2) game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
        await game.frames(3); game.saveGame(2); await game.frames(5);
        const { upgradesUnpaid: note, ...rest } = game.storedData("save", 2)! as Record<string, { seed: string; v: { chests: string[] } }>;
        assert.ok(note?.v.chests.includes(CHEST), "the note of this version");
        game.seedStorage("save", (k === 3 ? {} : k === 0 ? rest : k === 1 ? { ...rest, upgradesUnpaid: { ...note, seed: "6|p1-0" } } : { ...rest, upgradesUnpaid: note }) as never, { slot: 2 });
        game.loadSlot(1); await game.frames(20);   // (a slot played is not read anew)
        game.loadSlot(2);
        assert.deepEqual(await atRest(game, BOMBS), [1, 0, 0], said715(game));
        await game.frames(900);
        assert.deepEqual(await atRest(game, BOMBS), [1, 0, 0], said715(game));
        assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
        assert.deepEqual(game.faults, []);
      } } satisfies Tests[string]])),
  // (what Longshot gives again after the load is of the same family: the chest's step and that find are two)
  ...Object.fromEntries(([["after", false], ["after", true]] as const).map(([, own]) => [
    `Bug 906 a Bomb Bag of a Skulltula given again after the load beside a chest that gave ${own ? "its own" : "nothing"}: both count, no more`, {
      fake: true, timeout: 14400, run: async (game, assert) => {
        await inForce(game, `${CHEST}=${BOMBS[1]}`, MAP_B);
        await game.frames(500);
        game.setState({ mode: "movie" });
        if (own) game.takeItem(BOMBS[0]!, 1, "event").setHeld(BOMBS[0]!, 1);
        game.checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
        game.saveGame(2); await game.frames(5);
        game.setState({ mode: "play" });
        void grant(BOMBS[own ? 1 : 0]!, { key: "skull:5:one" }); await game.frames(10);
        game.loadSlot(2); for (const item of BOMBS) game.setHeld(item, own && item === BOMBS[0] ? 1 : 0);
        await game.frames(1200);
        assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
        assert.equal(game.grants.filter((g) => g.key?.startsWith("progressive:")).length, own ? 0 : 1);
        assert.deepEqual(game.faults, []);
      } } satisfies Tests[string]])),
  // (the save the game made as the chest opened has it in no list of ours: loaded from the pause menu, out of a play that had it
  //  shut, Longshot tells of it as of one just opened, and the net gave one too many. `after`: the frames until its mark is in)
  ...Object.fromEntries((["its own", "nothing"] as const).map((gave) => [
    `Bug 906 the autosave of a chest's opening loaded from the pause menu, from a play with the chest shut; it gave ${gave}: its one tier, no more`, {
      fake: true, timeout: 14400, run: async (game, assert) => {
        await inForce(game, `${CHEST}=${BOMBS[1]}`, MAP_B);
        await game.frames(500); game.saveGame(1); await game.frames(5);
        game.setState({ mode: "movie" });
        if (gave === "its own") game.takeItem(BOMBS[0]!, 1, "event").setHeld(BOMBS[0]!, 1);
        game.checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" }); game.saveGame(2);
        await game.frames(5);
        const { v: listed } = game.storedData("save", 2)!.upgradesOpened as { v: string[] };
        assert.deepEqual(listed, [], "in no list");
        game.loadSlot(1); for (const b of BOMBS) game.setHeld(b, 0);
        game.setFlag(openFlag(CHEST), 0, { kind: "bool" }).setState({ mode: "play" }); await game.frames(500);
        await laterSave(game, gave === "its own" ? [BOMBS[0]!] : [], true, CHEST, 2);
        await game.frames(1200);
        assert.deepEqual(await atRest(game, BOMBS), [1, 0, 0], said715(game));
        game.saveGame(2); await game.frames(5); game.loadSlot(2); await game.frames(1200);
        assert.deepEqual(await atRest(game, BOMBS), [1, 0, 0], said715(game));
        assert.deepEqual(game.faults, []);
      } } satisfies Tests[string]])),
  // (told so soon after a load, a chest is judged with the save's: one Link opens himself then has its tier all the same)
  ...Object.fromEntries((["its own", "its own, told after its mark", "nothing"] as const).map((gave) => [
    `Bug 906 a chest really opened in the first seconds after a load, giving ${gave}: its one tier, no more`, {
      fake: true, timeout: 14400, run: async (game, assert) => {
        await inForce(game, `${CHEST}=${BOMBS[1]}`, MAP_B);
        game.setHeld(BOMBS[0]!, 1); await game.frames(500); game.saveGame(2); await game.frames(5);
        game.loadSlot(2); await game.frames(60);
        const own = () => { game.takeItem(BOMBS[1]!, 1, "event").setHeld(BOMBS[1]!, 1); };
        game.setState({ mode: "movie" });
        if (gave === "its own") { own(); await game.frames(1); }
        game.checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
        await game.frames(3); if (gave.includes("after")) own();
        await game.frames(60); game.setState({ mode: "play" }); await game.frames(1200);
        assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
        assert.equal(game.grants.filter((g) => g.key?.startsWith("progressive:")).length, gave === "nothing" ? 1 : 0);
        assert.deepEqual(game.faults, []);
      } } satisfies Tests[string]])),
  // (Longshot gives nothing in a scene: a gift it still holds comes after it, and the chest's step must see it first)
  "Bug 906 a long scene after the load, a Skulltula's Bomb Bag still to come: the chest's step waits for it, and both count": {
    fake: true, timeout: 14400, run: async (game, assert) => {
      await inForce(game, `${CHEST}=${BOMBS[1]}`, MAP_B);
      await game.frames(500);
      game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
      game.saveGame(2); await game.frames(5);
      game.setState({ mode: "play" });
      void grant(BOMBS[0]!, { key: "skull:5:one" }); await game.frames(10);
      game.loadSlot(2); for (const item of BOMBS) game.setHeld(item, 0);
      game.setNoRoom(BOMBS[0]!);   // (behind a pile of others, say: not given in the seconds before the scene)
      await game.frames(300);
      game.setState({ mode: "movie" }); await game.frames(1200);
      game.setState({ mode: "play" }); await game.frames(120);
      game.setNoRoom(BOMBS[0]!, false); await game.frames(1500);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      assert.deepEqual(game.faults, []);
    },
  },
  // ---- bug 1006: a chest's owed step and a gift of its family, both held by a save under way ----
  // Longshot gives nothing while a save is under way (its services/items.rs save_pending and delivery_order), then one row a
  // frame; a rule of ours set after the first counts two frames later (givenAgain, above). So both come as one tier.
  // What the fake game leaves out is said where it matters: `heldTogether` holds them by other means, and `givenAs` checks
  // each give against the rule in the game as that frame began, since the fake game gives a row under its own name.
  ...Object.fromEntries(([
    ["a family of three", BOMBS], ["a family of two", HOOKS],
  ] as const).map(([what, all]) => [
    `Bug 1006 a chest's owed step and a Skulltula's upgrade held by one save, given in two frames: both steps are there, ${what}`, {
      fake: true, timeout: 14400, run: async (game, assert) => {
        const want = all.map((_, i) => (i < 2 ? 1 : 0)), net = `progressive:5:${CHEST}`, skull = "skull:5:one";
        await owedChest(game, all);
        // (the Skulltula: what the mod asks for a pick-up, Link's bag as it is)
        await heldTogether(game, net, all[0]!, () => { void grant(foundFix(familyOf(all[1]!), 0, 0, null).give!, { key: skull }); });
        assert.deepEqual(game.grants.map((g) => [g.key, g.item, g.state]), [[net, all[0], "queued"], [skull, all[0], "queued"]], `both held: ${JSON.stringify(game.grants)} ${said715(game)}`);
        assert.deepEqual(await givenAs(game, 10), [[net, all[0], 0], [skull, all[0], 1]], "one a frame, each as the rule of its frame says: one tier twice");
        await game.frames(600);
        game.saveGame(2); await game.frames(5); game.loadSlot(2);
        assert.deepEqual(await atRest(game, all), want, said715(game));
        await game.frames(600);
        game.saveGame(2); await game.frames(5); game.loadSlot(2); await game.frames(900);
        assert.deepEqual(await atRest(game, all), want, `once more: ${said715(game)}`);
        assert.deepEqual(again(game).map(([key]) => key), [`again:${skull}`], "one step, once");
        assert.deepEqual(game.faults, []);
      } } satisfies Tests[string]])),
  // (both given before that save was left, and in no save: Longshot gives them again half a second after the load, before the
  //  mod looks which chests the save has open. `shut`: a save with the chest shut, which still has its step to give)
  ...Object.fromEntries([false, true].map((shut) => [
    `Bug 1006 a chest's step and a Skulltula's upgrade given again in the first second after a load, the chest ${shut ? "shut in the save: its own step is still to come" : "open and its step owed"}: two steps in the end`, {
      fake: true, timeout: 14400, run: async (game, assert) => {
        const net = `progressive:5:${CHEST}`, skull = "skull:5:one";
        if (shut) { await loadedAgain(game); game.saveGame(2); await game.frames(5); } else await owedChest(game, BOMBS);
        await givenAgain(game, [[net, BOMBS[0]!], [skull, BOMBS[1]!]]);
        assert.deepEqual(game.grants.map((g) => [g.key, g.item]), [[net, BOMBS[0]], [skull, BOMBS[0]]], "one tier twice");
        await game.frames(900);
        game.saveGame(2); await game.frames(5); game.loadSlot(2);
        assert.deepEqual(await atRest(game, BOMBS), shut ? [1, 0, 0] : [1, 1, 0], said715(game));
        if (shut) {
          game.setState({ mode: "movie" }); await gameGives(game, BOMBS[1]!);
          game.checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
          await game.frames(60);
          assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
        }
        game.saveGame(2); await game.frames(5); game.loadSlot(2); await game.frames(900);
        assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], `once more: ${said715(game)}`);
        assert.deepEqual(again(game).map(([key]) => key), shut ? [] : [`again:${skull}`]);
        assert.deepEqual(game.faults, []);
      } } satisfies Tests[string]])),
  // (no load at all: the chest's net asks a moment after its scene. "again": the game told of a give, the tier Link had)
  ...Object.fromEntries((["nothing", "the tier he had again"] as const).map((gave) => [
    `Bug 1006 a chest opened in this play that gave ${gave}, its net's step and a Skulltula's upgrade held together: two steps more`, {
      fake: true, timeout: 14400, run: async (game, assert) => {
        const net = `progressive:5:${CHEST}`, skull = "skull:5:one";
        await inForce(game, `${CHEST}=${BOMBS[1]}`, MAP_B);
        game.setHeld(BOMBS[0]!, 1); await game.frames(500);
        game.setState({ mode: "movie" });
        if (gave !== "nothing") await gameGives(game, BOMBS[1]!, BOMBS[0]!);
        game.checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
        await game.frames(120); game.setState({ mode: "play" });
        await heldTogether(game, net, BOMBS[1]!, () => { void grant(foundFix(familyOf(BOMBS[1]!), 1, 1, null).give!, { key: skull }); });
        assert.deepEqual(await givenAs(game, 10), [[net, BOMBS[1], 0], [skull, BOMBS[1], 1]], "one tier twice");
        await game.frames(600);
        game.saveGame(2); await game.frames(5); game.loadSlot(2); await game.frames(900);
        assert.deepEqual(await atRest(game, BOMBS), [1, 1, 1], said715(game));
        assert.deepEqual(again(game).map(([key]) => key), [`again:${skull}`]);
        assert.deepEqual(game.faults, []);
      } } satisfies Tests[string]])),
  "Bug 1006 the Skulltula's upgrade comes once the rule counts the chest's step: each its own tier, and no step besides": {
    fake: true, timeout: 14400, run: async (game, assert) => {
      const net = `progressive:5:${CHEST}`;
      await owedChest(game, BOMBS);
      await heldTogether(game, net, BOMBS[0]!, () => {});
      await game.frames(4);
      await givenAgain(game, [["skull:5:one", BOMBS[0]!]]);
      assert.deepEqual(game.grants.map((g) => [g.key, g.item]), [[net, BOMBS[0]], ["skull:5:one", BOMBS[1]]]);
      await game.frames(600);
      game.saveGame(2); await game.frames(5); game.loadSlot(2); await game.frames(900);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      assert.deepEqual(again(game), []);
      assert.deepEqual(game.faults, []);
    },
  },
  // (what became of the first one's upgrade before the load; all by the net's own asking, for a key is one mod's and this
  //  file's grants are another's. "waits": it is in Longshot's queue long after the load, so that asking again answers "known"
  //  though it has not come. That chest is asked for first, by the list's order. Were it the other's that waits, both would
  //  come as one tier: nothing tells of it, and in the game no upgrade waits so long, only ammunition does, for room)
  ...Object.fromEntries((["neither paid", "the first asked for and given after the load", "the first paid and saved, the note older",
    "the first's upgrade still waits", "the first's upgrade still waits as the game saves into another slot"] as const).map((paid, k) => [
    `Bug 906 two chests of one family owed at once, ${paid}: both steps come, once each`, {
      fake: true, timeout: 14400, run: async (game, assert) => {
        await inForce(game, `${CHEST}=${BOMBS[1]};${SECOND}=${BOMBS[1]}`, MAP_B);
        await game.frames(500);
        type Note = { v: { level: Record<string, number>; chests: string[] } };
        const open = (id: string) => { game.setState({ mode: "movie" }).checkPlace(id, { map: MAP_B }).setFlag(openFlag(id), 1, { kind: "bool" }); };
        open(SECOND); if (k === 2) game.saveGame(1);   // (alone there: a gift asked for stays with the slot played)
        await game.frames(5);
        const older = k === 2 ? game.storedData("save", 1)!.upgradesUnpaid as Note : null;
        if (k) {
          if (k !== 2) game.setNoRoom(BOMBS[0]!);
          await game.frames(30); game.setState({ mode: "play" }); await game.frames(400);
          assert.deepEqual(game.grants.map((g) => [g.key, g.item, g.state]), [[`progressive:5:${SECOND}`, BOMBS[0], k === 2 ? "given" : "queued"]]);
        }
        open(CHEST); game.saveGame(2); await game.frames(5);
        if (k === 2) game.seedStorage("save", { ...game.storedData("save", 2)!, upgradesUnpaid: older } as never, { slot: 2 });
        const note = game.storedData("save", 2)!.upgradesUnpaid as Note;
        assert.deepEqual([note.v.level[BOMBS[0]!], [CHEST, SECOND].every((c) => note.v.chests.includes(c))], [0, true]);
        if (k === 2) { game.loadSlot(1); await game.frames(1); }   // (a slot played is not read anew)
        game.loadSlot(2); BOMBS.forEach((b, i) => game.setHeld(b, k === 2 && !i ? 1 : 0));
        for (const c of [CHEST, SECOND]) game.setFlag(openFlag(c), 1, { kind: "bool" });
        game.setState({ mode: "play" });
        if (k >= 3) await game.frames(1500);
        if (k === 4) { game.saveGame(3); await game.frames(5); }
        game.setNoRoom(BOMBS[0]!, false); await game.frames(1500);
        assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
        const slot = k === 4 ? 3 : 2;
        game.saveGame(slot); await game.frames(5); game.loadSlot(slot); await game.frames(1500);
        assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], `once more: ${said715(game)}`);
        assert.deepEqual(game.faults, []);
      } } satisfies Tests[string]])),
  // (ammunition with no room for it waits for good, so "nothing waits any more" may never come: here the filling of a first
  //  stick bag, the bag full. `came`: whether the upgrade itself came after the load, or waits still as the game saves into
  //  another slot and stays behind there. `since`: the ammunition asked for since the load, which goes along; else it stays)
  ...Object.fromEntries((["a chest's upgrade", "a lost step"] as const).flatMap((of) => [false, true].flatMap((came) => [false, true].map((since) => [
    `Bug 906 ammunition waits for good (asked for ${since ? "since" : "before"} the load), ${of} ${came ? "came" : "waits too"}, 90 s on a save into another slot: the right count`, {
    fake: true, timeout: 30000, run: async (game, assert) => {
      const bag = "Item_StickBag_Small", stick = "Item_DekuStick", step = of === "a lost step", item = BOMBS[step ? 1 : 0]!;
      const want = step ? [1, 1, 0] : [1, 0, 0], key = step ? "again:two" : `progressive:5:${CHEST}`;
      const asked = () => game.grants.filter((g) => g.key === key), play = () => game.setState({ mode: "play" });
      await inForce(game, `${CHEST}=${BOMBS[1]};${SECOND}=${bag}`, MAP_B);
      await game.frames(500); game.setNoRoom(stick);
      const sticks = async () => {
        game.setState({ mode: "movie" }).checkPlace(SECOND, { map: MAP_B }).setFlag(openFlag(SECOND), 1, { kind: "bool" });
        game.setHeld(bag, 1).setHeld(stick, 1); await game.frames(60); play(); await game.frames(400);
        assert.ok(game.grants.some((g) => g.key?.startsWith("bag-fill:") && g.state === "queued"), "the sticks wait");
      };
      if (!since) await sticks();
      if (step) {
        game.saveGame(1); await game.frames(5); game.loadSlot(1); await game.frames(40);
        await givenAgain(game, [["one", BOMBS[0]], ["two", BOMBS[1]]]);
        await game.frames(600); game.saveGame(1); await game.frames(2);
        game.loadSlot(1); await game.frames(1500);   // (the step comes, by its note; no save has it)
      } else {
        game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
        game.saveGame(1); await game.frames(30); play(); await game.frames(400);
      }
      assert.deepEqual(asked().map((g) => [g.item, g.state]), [[item, "given"]], said715(game));
      game.loadSlot(1); game.setHeld(item, 0); if (!came) game.setNoRoom(item);
      if (since) { await game.frames(700); await sticks(); }
      await game.frames(5400 + 1200);
      assert.equal(held(item) ?? 0, came ? 1 : 0, said715(game));
      game.saveGame(3); await game.frames(5);
      game.setNoRoom(item, false); await game.frames(1500);
      assert.deepEqual(await atRest(game, BOMBS), want, said715(game));
      game.saveGame(3); await game.frames(5); game.loadSlot(3); await game.frames(6000);
      assert.deepEqual(await atRest(game, BOMBS), want, `loaded: ${said715(game)}`);
      assert.deepEqual(game.faults, []);
    } } satisfies Tests[string]])))),
  // (its note still in the save, made in the moment it came, and ammunition that waits for good: the note stays. In a
  //  standstill Longshot forgets the slot and its keys: asked for by that note then, it came a second time)
  "Bug 906 ammunition waits for good, a lost step came and its note is still there, then a standstill, saved and loaded: one step, not two": {
    fake: true, timeout: 30000, run: async (game, assert) => {
      const bag = "Item_StickBag_Small", stick = "Item_DekuStick";
      await inForce(game, `${CHEST}=${BOMBS[1]};${SECOND}=${bag}`, MAP_B);
      await game.frames(500); game.setNoRoom(stick);
      game.saveGame(1); await game.frames(5); game.loadSlot(1); await game.frames(40);
      await givenAgain(game, [["one", BOMBS[0]], ["two", BOMBS[1]]]);
      await game.frames(600); game.saveGame(1); await game.frames(2);
      const note = (game.storedData("save", 1) as Record<string, unknown>).upgradesOwed;
      assert.ok(JSON.stringify(note).includes("two"), "the step is noted");
      game.loadSlot(1); await game.frames(1500);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      game.saveGame(2); await game.frames(5);
      game.seedStorage("save", { ...game.storedData("save", 2) as object, upgradesOwed: note } as never, { slot: 2 });
      game.loadSlot(1); await game.frames(1); game.loadSlot(2);
      BOMBS.forEach((b, i) => game.setHeld(b, i < 2 ? 1 : 0));
      game.setState({ mode: "movie" }); await game.frames(60);   // (the sticks asked for before the step is)
      game.checkPlace(SECOND, { map: MAP_B }).setFlag(openFlag(SECOND), 1, { kind: "bool" });
      game.setHeld(bag, 1).setHeld(stick, 1); await game.frames(300); game.setState({ mode: "play" }); await game.frames(5400);
      assert.ok(game.grants.some((g) => g.key?.startsWith("bag-fill:") && g.state === "queued" && g.slot === 2), `the sticks wait ${game.grants.map((g) => [g.key, g.item, g.state, g.slot].join()).join(";")}`);
      assert.ok(game.logs.some((l) => l.text.includes("the step two lost: known")), said715(game));
      const map = MAP_B;
      game.setState({ mode: "title", map: null }); await game.frames(1, { dt: 95 });
      game.setState({ mode: "play", map }); await game.frames(900);
      assert.ok(game.logs.some((l) => /records of the save put back/.test(l.text)), "a standstill, its records back");
      for (const k of [1, 2]) {
        game.saveGame(2); await game.frames(1500);
        assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], `save ${k}: ${said715(game)}`);
      }
      game.loadSlot(2); await game.frames(1500);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], `loaded: ${said715(game)}`);
      assert.deepEqual(game.faults, []);
    } },
  // (the item's text box left open: 45 s of its scene, and a save the game makes in it or not)
  ...Object.fromEntries((["nothing", "its own", "its own, told as the box closes"] as const).flatMap((gave) => [false, true].map((load) => [
    `Bug 906 a chest's scene of 45 s, the chest gives ${gave}${load ? "; saved after 40 s, then loaded" : ""}: its one tier, no more`, {
    fake: true, timeout: 14400, run: async (game, assert) => {
      await inForce(game, `${CHEST}=${BOMBS[1]}`, MAP_B);
      game.setHeld(BOMBS[0]!, 1); await game.frames(500);
      const own = () => { game.takeItem(BOMBS[1]!, 1, "event").setHeld(BOMBS[1]!, 1); };
      game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
      await game.frames(3); if (gave === "its own") own();
      await game.frames(2400); game.saveGame(2); await game.frames(5);
      if (load) { game.loadSlot(2); game.setHeld(BOMBS[1]!, gave === "its own" ? 1 : 0); game.setState({ mode: "play" }); }
      else { await game.frames(300); if (gave.endsWith("closes")) own(); await game.frames(2); game.setState({ mode: "play" }); }
      await game.frames(1200);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      game.saveGame(2); await game.frames(5); game.loadSlot(2); await game.frames(1200);
      assert.deepEqual(await atRest(game, BOMBS), [1, 1, 0], said715(game));
      assert.deepEqual(game.faults, []);
    } } satisfies Tests[string]]))),
  // (no find: the game's own bag for a loose stick, told as picked up. The chest's bag would have been that same first one)
  "Bug 906 a loose stick picked up between the load and the chest's step brings the bag the chest owed: one bag, not two": {
    fake: true, timeout: 14400, run: async (game, assert) => {
      const bags = ["Item_StickBag_Small", "Item_StickBag_Medium"];
      await inForce(game, `${CHEST}=${bags[0]}`, MAP_B);
      await game.frames(500);
      game.setState({ mode: "movie" }).checkPlace(CHEST, { map: MAP_B }).setFlag(openFlag(CHEST), 1, { kind: "bool" });
      game.saveGame(2); await game.frames(5);
      game.loadSlot(2); game.setState({ mode: "play" }); await game.frames(60);
      game.takeItem(bags[0]!, 1, "putBack").takeItem("Item_DekuStick", 1, "pickedUp").setHeld(bags[0]!, 1); await game.frames(2400);
      assert.deepEqual(await atRest(game, bags), [1, 0], said715(game));
      assert.deepEqual(game.faults, []);
    },
  },
  // Random plays of three chests of one family (each gives its item or nothing, saved by the game or not), a Skulltula's bag,
  // loads and waits, then two loads more: Link's tier against the finds of the save. Plays 0 to 39 were run by hand (a minute
  // or two); these are the ones that once went wrong, here or before the note. `off`: the tiers it is over by, and always was:
  // the Skulltula's bag was chosen in a play then lost, when Link had more, and Longshot gives that very tier again in the
  // older save (the comment at the lost steps, bug 577: no chest's debt has a part in it). In play 23 he had two, so it is the
  // Large one: with that one find he stands at the third tier, two too many; in 32 and 39 it is the Medium one, one too many.
  ...Object.fromEntries(([[1, 0], [4, 0], [10, 0], [18, 0], [23, 2], [24, 0], [32, 1], [39, 1]] as const).map(([play, off]) => [
    `Bug 906 random play ${play}`, {
    fake: true, timeout: 60000, run: async (game, assert) => {
      let x = play * 7919 + 13;
      const rnd = (n: number): number => { x = (x * 1103515245 + 12345) & 0x7fffffff; return (x >> 8) % n; };
      const all = [CHEST, AWAY, SECOND], trail: string[] = [];
      await inForce(game, all.map((c) => `${c}=${BOMBS[1]}`).join(";"), MAP_B);
      await game.frames(500);
      const pouch = (): number[] => BOMBS.map((b) => held(b) ?? 0), put = (p: number[]): void => BOMBS.forEach((b, i) => { game.setHeld(b, p[i]!); });
      const top = (): number => pouch().reduce((m, n, i) => (n > 0 ? i + 1 : m), 0);
      let open: string[] = [], saved = { open: [] as string[], bag: pouch() }, skulls = 0;
      const save = (): void => { game.saveGame(2); saved = { open: [...open], bag: pouch() }; trail.push("save"); };
      save(); await game.frames(5);
      const load = async (): Promise<void> => {
        await game.frames(3); game.setState({ mode: "play" });
        game.loadSlot(2); put(saved.bag); open = [...saved.open]; trail.push("load");
        for (const c of all) game.setFlag(openFlag(c), open.includes(c) ? 1 : 0, { kind: "bool" });
      };
      for (let k = 0; k < 7; k++) {
        const what = rnd(10), shut = all.filter((c) => !open.includes(c));
        if (what < 5 && shut.length) {
          const c = shut[rnd(shut.length)]!, own = rnd(2) === 0, late = rnd(3) === 0;
          trail.push(`open ${c.slice(-2)} ${own ? "own" : "nothing"}`);
          game.setState({ mode: "movie" });
          if (own) { const as = eventGives(game, BOMBS[1]!); game.takeItem(as, 1, "event"); await game.frames(1); game.setHeld(as, 1); await game.frames(1); }
          game.checkPlace(c, { map: MAP_B }).setFlag(openFlag(c), 1, { kind: "bool" }); open.push(c);
          if (late) await game.frames(20);
          if (rnd(4)) save();
          await game.frames(60); game.setState({ mode: "play" });
          await game.frames([5, 20, 60, 500][rnd(4)]!);
        } else if (what < 7 && skulls < 1) {
          trail.push("skull"); skulls++;
          const give = BOMBS[top()];
          if (give) void grantResolved(give, { key: `skull:5:${skulls}` });
          await game.frames([5, 100, 500][rnd(3)]!);
        } else if (what < 9) { await load(); await game.frames([10, 100, 300, 1200][rnd(4)]!); } else await game.frames(400);
      }
      await load(); await game.frames(1500); save(); await game.frames(5); await load(); await game.frames(1500);
      assert.equal(top() - Math.min(3, open.length + skulls), off, `${trail.join(", ")} | ${said715(game)}`);
    } } satisfies Tests[string]])),
  "Bug 906 Progressive items off: no note is kept, nothing is given": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.enterMap(MAP_B);
      startProgressive("5", false, [{ id: CHEST, item: "Item_StickBag_Small", folder: MAP_B }]);
      await game.frames(500);
      game.checkPlace(CHEST, { map: MAP_B }); game.saveGame(2); await game.frames(5); game.loadSlot(2); await game.frames(900);
      assert.equal(game.storedData("save", 2)?.upgradesUnpaid, undefined);
      assert.deepEqual(game.grants, []);
    },
  },

  // (the chest's map loaded before its reward and the event's rule both missed: the game gave the seed's Longshot)
  "the net: a chest that gave the Longshot ahead of its turn has it taken back, and the Hookshot granted": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(2);
      game.setHeld("Item_Longshot", 1);
      const net = () => game.grants.filter((g) => g.key === `progressive:5:${CHEST}`);
      await game.waitFor(() => net().length > 0, 600);
      assert.deepEqual(net().map((g) => g.item), ["Item_Hookshot"], texts(game, "progressive: ").slice(-3).join(" | "));
      assert.ok(texts(game, "progressive: Item_Longshot found").some((t) => t.includes("Item_Longshot taken back")), texts(game, "progressive: ").slice(-3).join(" | "));
      assert.deepEqual(game.faults, []);
    },
  },

  "the net leaves a chest that gave its tier alone": {
    fake: true, run: async (game, assert) => {
      await inForce(game, `${CHEST}=Item_Longshot`, MAP_B);
      game.checkPlace(CHEST, { map: MAP_B });
      await game.frames(2);
      game.setHeld("Item_Hookshot", 1);   // (the chest's reward gave the Hookshot)
      await game.waitFor(() => texts(game, `progressive: ${CHEST} gave its tier`).length > 0, 600);
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("progressive:")), []);
      assert.deepEqual(game.faults, []);
    },
  },

  "the Checks page ticks a gift holding the Longshot by the Hookshot it gave, and its notice names the Hookshot": {
    fake: true, run: async (game, assert) => {
      const id = "00000000000a0b0c";
      setFiles({ "checks.txt": `Kakariko|The house of Skulltula's first reward|KakarikoVillage|C|50.0 0.0 50.0|-|${id}|Item_Longshot\n`,
        "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "dungeon_shelves.txt": null, "shelf_flags.txt": "",
        "pot_looks.txt": "", "start_items.txt": "", "rando_stamp.txt": "seed 7, progressive 1\n", "spoiler.txt": "" });
      game.enterMap(GIFT_MAP);
      game.setPlayer({ position: { x: 51, y: 0, z: 50 }, rupees: 0, maxRupees: 99 });
      await game.frames(2);
      assert.equal(onGranted({ item: "Item_Hookshot", count: 1, mod: null, reason: "given" }), "Got: Hookshot");
      await game.frames(2);
      // (ticked once: the next Hookshot there is no gift)
      assert.equal(onGranted({ item: "Item_Hookshot", count: 1, mod: null, reason: "given" }), null);
    },
  },
} satisfies Tests;
