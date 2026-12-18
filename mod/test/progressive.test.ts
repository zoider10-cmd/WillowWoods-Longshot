// Progressive items (rando_progressive, on in the cut's settings): an upgrade found gives the next of its family Link
// has not, whichever tier the seed put there. Fake game: the made-up maps of main.test.ts, a chest and a gift pinned to
// the Longshot, what Link holds set by the test.

import type { FakeGame, Tests } from "longshot/testing";
import { grant, held } from "longshot/items";
import { giftHash } from "../src/gifts.ts";
import { MAP_A, MAP_B, plan, setUp, texts } from "./main.test.ts";
import { chestsOf, giftsOf } from "../src/plan.ts";
import { onGranted, setFiles } from "../src/checkspage.tsx";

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
async function inForce(game: FakeGame, pins: string, map: string): Promise<void> {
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

export default {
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
      await game.waitFor(() => texts(game, "gifts:").length > 0, 1200);
      await game.frames(30);
      assert.equal(giftGives(game, GIFT, "Item_Wallet_Medium"), "Item_Hookshot", texts(game, "gift").join(" | "));
      game.setHeld("Item_Hookshot", 1);
      await game.frames(120);
      assert.equal(giftGives(game, GIFT, "Item_Wallet_Medium"), "Item_Longshot", texts(game, "gift").join(" | "));
      assert.deepEqual(game.faults, []);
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
      await game.waitFor(() => net().length > 0, 600);
      assert.deepEqual(net().map((g) => g.item), ["Item_Hookshot"], texts(game, "progressive: ").slice(-3).join(" | "));
      assert.ok(texts(game, `progressive: ${CHEST} gave nothing new`).length === 1);
      assert.deepEqual(game.faults, []);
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
