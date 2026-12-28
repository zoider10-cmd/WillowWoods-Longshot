// The boss dreams (asleep in Link's bed, an old boss fought again): the game lends Link a bag for the fight and gives his
// own back after it, so what he holds, gets or loses there is none of the seed's (bugs 632 and 633). Fake game: the maps
// by the game's names of them (the museum the dream starts in, the arenas, the room between two fights), the lent things
// put in the bag by hand. What this cannot show: that the game's own swap is told as these tests tell it.

import type { FakeGame, Tests } from "longshot/testing";
import { held } from "longshot/items";
import { MAP_A, MAP_B, setUp } from "./main.test.ts";
import { isDone as checkDone, mayBeGift, onGranted, PAGE_KEY, setFiles, tracked } from "../src/checkspage.tsx";
import { MOD_ID, cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PlanBuilder, toParts } from "../src/plan.ts";
import { startPickSwaps } from "../src/pickswap.ts";
import { pickupGameName } from "../src/drops.ts";
import { resolveFound, startProgressive } from "../src/progressive.ts";
import { startAmmo, type AmmoIO } from "../src/ammo.ts";
import { mayHear, mayWrite, seedGranted } from "../src/seedplay.ts";
import { startBossDoors } from "../src/bossdoors.ts";
import type { DoorsPlan } from "../src/doors.ts";
import { SeedRules } from "../src/seedrules.ts";

const MUSEUM = "EnemyMuseum", BETWEEN = "BossRushIntervalRoom";

async function inForce(game: FakeGame): Promise<void> {
  setUp(game, 5);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  game.fresh();
  await game.frames(1);
  game.enterMap(MAP_B);
  await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
}

const GIFT = "00000000000006a1";
const onePage = (item: string): Record<string, string> => ({
  "checks.txt": `Lost Woods|The one gift|LostWood|C|50.0 0.0 50.0|-|${GIFT}|${item}\n`,
});
const giftDone = (): boolean => checkDone(tracked.all().find((c) => c.id === GIFT)!);

export default {
  "Boss dreams: bug 632: a thing lent or given back in a boss dream is no character's gift": (_game, assert) => {
    assert.equal(mayBeGift({ mod: null, reason: "museumTrade" }), false, "lent for the fight");
    assert.equal(mayBeGift({ mod: null, reason: "museumReturn" }), false, "Link's own, given back");
    assert.equal(mayBeGift({ mod: null, reason: "event" }), true, "a scene's hand-over is one");
  },

  "Boss dreams: bug 632: the seed's only Din's Fire at a gift stays open through a dream that lends one, and is ticked by its own gift": {
    fake: true, run: async (game, assert) => {
      setFiles(onePage("Item_DinFire"));
      const got = (reason: string) => onGranted({ item: "Item_DinFire", count: 1, mod: null, reason });
      for (const map of [MUSEUM, "BarinadeStage"]) {
        game.enterMap(map);
        await game.frames(2);
        assert.equal(got("museumTrade"), null, `lent in ${map}`);
        assert.equal(got("museumReturn"), null, `given back in ${map}`);
      }
      assert.equal(giftDone(), false, "the gift is still there");
      game.enterMap("LostWood_Child");
      game.setPlayer({ position: { x: 51, y: 0, z: 50 } });
      await game.frames(2);
      assert.equal(got("event"), "Got: Din's Fire", "the gift itself");
      assert.equal(giftDone(), true);
    },
  },

  "Boss dreams: bug 632: what a dream's own scene hands over (the Light Arrows between two fights) ticks no gift": {
    fake: true, run: async (game, assert) => {
      // (the fights in a row hand Link the Light Arrows, the Hammer, the Boomerang and the Mirror Shield by a scene of
      //  their own, with the reason a character's hand-over has: the place alone tells them)
      setFiles(onePage("Item_Arrow_Light"));
      for (const map of ["TwinrovaStage", BETWEEN]) {
        game.enterMap(map);
        await game.frames(2);
        assert.equal(onGranted({ item: "Item_Arrow_Light", count: 1, mod: null, reason: "event" }), null, map);
        assert.equal(giftDone(), false, `still open after ${map}`);
      }
    },
  },

  "Boss dreams: bug 633: a bottle lent in a dream is not recorded as Link's; his own, held after he wakes, is": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      const bottle = "IsGet.Item_Bottle";
      game.setFlag(bottle, 0, { kind: "bool" });
      game.enterMap("VolvagiaStage");
      game.setHeld("Item_Bottle_RedPotion", 1);
      await game.frames(90);
      assert.equal(game.flag(bottle), 0, "lent for Volvagia");
      game.setHeld("Item_Bottle_RedPotion", 0);
      game.enterMap(MAP_B);
      await game.frames(90);
      assert.equal(game.flag(bottle), 0, "awake again with none");
      game.setHeld("Item_Bottle_RedPotion", 1);
      await game.frames(90);
      assert.equal(game.flag(bottle), 1, "his own");
      assert.deepEqual(game.faults, []);
    },
  },

  "Boss dreams: an item owed when Link falls asleep is given once he wakes, not into the lent bag": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      startPickSwaps(["Item_DinFire"], [], [], "77", undefined, () => {}, undefined, ["one"]);
      const given = () => game.grants.filter((g) => g.key === "skull:77:one").map((g) => g.item);
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.frames(2);
      assert.deepEqual(given(), [], "owed");
      for (const map of [MUSEUM, "GohmaStage", MUSEUM]) { game.enterMap(map); await game.frames(120); }
      assert.deepEqual(given(), [], "nothing given in the dream: it would go with the lent bag, its key spent");
      game.enterMap(MAP_B);
      await game.frames(120);
      assert.deepEqual(given(), ["Item_DinFire"], "awake: given, once");
      assert.deepEqual(game.faults, []);
    },
  },

  "Boss dreams: Progressive items: a find right after a dream counts from Link's own upgrades, not the dream's bag": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      const own = "Item_BombBag_Medium";
      startProgressive("77", true, []);
      game.setHeld(own, 1);
      await game.frames(240);
      // (the lent bag has no Bomb Bag at all)
      game.enterMap("GohmaStage");
      game.setHeld(own, 0);
      await game.frames(240);
      game.setHeld(own, 1);
      game.enterMap(MAP_B);
      await game.frames(30);
      assert.equal(resolveFound("Item_BombBag_Small"), "Item_BombBag_Large", "the third of the family");
      assert.equal(held(own), 1, "his own Bomb Bag is not taken away");
      assert.deepEqual(game.faults, []);
    },
  },

  "Boss dreams: infinite ammo and ammo pick-ups give nothing for the bag a dream lends and takes back": {
    fake: true, run: async (game, assert) => {
      const gives: string[] = [];
      const bag: Record<string, number> = { Item_Bomb: 0 };
      const io: AmmoIO = {
        grant: async (item, count) => { gives.push(item); if (item in bag) bag[item] += count; return "given"; },
        held: (item) => bag[item] ?? 0, wallet: () => ({ rupees: 5, max: 99 }), later: (_s, fn) => { fn(); },
      };
      await game.start();
      startAmmo(() => ({ ammoPickups: 2, rupeeFill: true, infiniteAmmo: true }), "5", io);
      game.enterMap(MAP_B);
      await game.frames(40);
      game.enterMap("DodongoStage");
      bag.Item_Bomb = 10;
      game.takeItem("Item_Bomb", 10, "museumTrade");
      await game.frames(40);
      bag.Item_Bomb = 0;
      await game.frames(40);
      game.takeItem("Obj_Rupee_Green", 5, "museumReturn");
      await game.frames(4);
      game.enterMap(MAP_B);
      await game.frames(40);
      assert.deepEqual(gives, [], "no bombs for a Link who owns no Bomb Bag, no wallet filled by his own rupees");
      bag.Item_Bomb = 7;
      await game.frames(40);
      bag.Item_Bomb = 6;
      await game.frames(40);
      assert.deepEqual(gives, ["Item_Bomb"], "awake it works as before");
    },
  },

  "Boss dreams: the tracker counts what Link owns while he dreams, and a save made asleep is read": {
    fake: true, run: async (game, assert) => {
      const seed = 632, st = settingsStamp(cutSettings());
      const builder = new PlanBuilder(seed, st, "dream fixture");
      builder.fp = FP;
      game.setSetting("seed", seed);
      toParts(builder.build()).forEach((part, i) => game.setSetting("plan" + i, part));
      const files = { "checks.txt": [
        "Town|Letter route|Town|C|0 0 0|RL|00000000000000a1|Item_Bottle",
        "Town|Bottle route|Town|C|1 0 0|BO|00000000000000a2|Item_Bottle", "",
      ].join("\n") };
      game.seedStorage("profile", { [PAGE_KEY]: { seed, st, fp: FP, files } });
      await game.start();
      game.ui.host(MOD_ID, "settings");
      game.gfx.setRenderer({ menuOpen: true });
      game.enterMap(MAP_B);
      await game.frames(40);
      game.ui.activate(game.ui.find({ focusKey: "area:Town" }));
      const reachable = () => /In logic/.test(game.ui.text(game.ui.find({ focusKey: "check:00000000000000a2" })));
      await game.frames(5);
      assert.equal(reachable(), false, "no bottle");
      game.enterMap("VolvagiaStage");
      game.setHeld("Item_Bottle_RedPotion", 1);
      await game.frames(60);
      assert.equal(reachable(), false, "the lent bottle is not his");
      game.enterMap(MAP_B);
      await game.frames(60);
      assert.equal(reachable(), true, "awake with one of his own");
      // (the game saves by itself in the museum, where the bag is Link's own: such a save, loaded, is read once)
      game.saveGame(1);
      game.enterMap(MUSEUM);
      game.setHeld("Item_Bottle_RedPotion", 0);
      game.saveGame(2);
      game.loadSlot(2);
      game.enterMap(MUSEUM);
      game.setHeld("Item_Bottle_RedPotion", 0);
      await game.frames(60);
      assert.equal(reachable(), false, "the loaded save's own bag, though he is asleep in it");
      // (a save loaded in the middle of a fight has the lent bag alone to show: nothing is known of his own until he wakes)
      game.setHeld("Item_Bottle_RedPotion", 1);
      game.enterMap("VolvagiaStage");
      game.saveGame(3);
      game.loadSlot(3);
      game.enterMap("VolvagiaStage");
      game.setHeld("Item_Bottle_RedPotion", 1);
      await game.frames(60);
      assert.equal(reachable(), false, "a save loaded in an arena: the lent bottle");
      game.enterMap(MAP_B);
      await game.frames(60);
      assert.equal(reachable(), true, "awake: his own, read then");
      assert.deepEqual(game.faults, []);
    },
  },

  "Boss dreams: the reward rules for any event's give are out of the game while Link dreams, a place's rules stay": (_game, assert) => {
    const inGame = new Set<string>(), logs: string[] = [];
    const rules = new SeedRules<string>((s) => { inGame.add(s); return { remove: () => inGame.delete(s) }; }, () => 0, (t) => logs.push(t));
    // (as seedplay.ts calls them: `awake` with the rule, whether Link dreams with each frame's look)
    const add = (s: string, awake: boolean) => (rules.add as (s: string, awake?: boolean) => { remove(): boolean }).call(rules, s, awake);
    const stand = (on: boolean, asleep: boolean) => (rules.stand as (on: boolean, asleep?: boolean) => void).call(rules, on, asleep);
    add("chest", false); const longshot = add("Longshot", true); add("Hookshot", true);
    stand(true, true);
    assert.deepEqual([...inGame], ["chest"]);
    longshot.remove();
    add("Scale", true);
    assert.deepEqual([...inGame], ["chest"], "one set in the dream waits");
    stand(false, true);
    assert.equal(inGame.size, 0, "another seed's save");
    stand(true, true);
    assert.deepEqual([...inGame], ["chest"], "the seed's own save, still asleep");
    stand(true, false);
    assert.deepEqual([...inGame].sort(), ["Hookshot", "Scale", "chest"], "awake: back, less the one taken away meanwhile");
    logs.length = 0;
    stand(true, false);
    assert.deepEqual(logs, [], "nothing changed: nothing done");
  },

  "Boss dreams: Progressive items' rules for an event's give go out as the dream begins and come back after it": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      startProgressive("77", true, []);
      game.setHeld("Item_Hookshot", 1);
      await game.frames(120);
      const told = () => game.logs.map((l) => l.text).filter((t) => /^seed rules: \d+ rules for an event's give/.test(t));
      assert.deepEqual(told(), []);
      game.enterMap("DarkLinkStage");
      await game.frames(5);
      assert.equal(told().length, 1);
      assert.match(told()[0], /taken out: Link dreams$/);
      game.enterMap(MAP_B);
      await game.frames(5);
      assert.equal(told().length, 2);
      assert.match(told()[1], /put back: Link is awake$/);
      assert.equal(told()[0].match(/\d+/)![0], told()[1].match(/\d+/)![0], "the same rules");
      assert.ok(Number(told()[0].match(/\d+/)![0]) > 0);
      assert.deepEqual(game.faults, []);
    },
  },

  // (a rematch in the dream is an entry of the flow the moved boss rooms share: their flags, left set by another save, must
  //  still be put out for a save that wakes up here in the dream. This one held before the dreams were told apart too)
  "Boss dreams: a moved boss room's flag left set is put out in a dream as anywhere": {
    fake: true, run: async (game, assert) => {
      await game.start();
      const flag = "HavePlayedGetEvent.Test_Flag";
      game.setFlag(flag, 1, { kind: "bool" });
      game.enterMap("GohmaStage");
      startBossDoors({ dm: [], bf: flag, bm: [["ForestTemple", "FireTemple"]] } as unknown as DoorsPlan);
      await game.frames(4);
      assert.equal(game.flag(flag), 0);
      assert.deepEqual(game.faults, []);
    },
  },

  "Boss dreams: the seed writes nothing while Link dreams, in any of the dream's maps, and hears nothing the game gives him there": {
    fake: true, run: async (game, assert) => {
      await game.start();
      const heard: string[] = [];
      seedGranted.on((e) => { heard.push(`${e.item}${e.mod ? " (a mod's)" : ""}`); });
      // (every map of the game's Banc/DreamWorld)
      const dreams = [MUSEUM, BETWEEN, ...["Barinade", "BigOcto", "BongoBongo", "DarkLink", "DeadHand", "Dinolfos", "Dodongo", "FlareDancer", "Ganondorf",
        "Ganon", "GerudoThief", "Gohma", "IronKnuckleBlack", "IronKnuckleWhite", "Lizalfos", "Meg", "Morpha", "Naboru", "PhantomGanon", "Stalfos",
        "StalfosWeak", "Twinrova", "Volvagia", "Wolfos", "WolfosWhite"].map((n) => `${n}Stage`)];
      const wrong: string[] = [];
      for (const map of dreams) {
        game.enterMap(map);
        await game.frames(1);
        if (mayWrite()) wrong.push(map);
        assert.equal(mayHear(), true, "the save is still the seed's");
      }
      assert.deepEqual(wrong, [], "the seed may not write there");
      game.takeItem("Weapon_Hammer", 1, "event");
      await game.frames(2);
      assert.deepEqual(heard, [], "nothing the dream hands over is heard");
      for (const map of ["KokiriForest_Child", "LostWood_Child", "GanonCastle", "InsideGanonCastle", "FireTemple", "SageRoom", "Market_Adult"]) {
        game.enterMap(map);
        await game.frames(1);
        assert.equal(mayWrite(), true, map);
      }
      game.takeItem("Weapon_Hammer", 1, "event");
      await game.frames(2);
      assert.deepEqual(heard, ["Weapon_Hammer"], "awake it is heard");
    },
  },
} satisfies Tests;
