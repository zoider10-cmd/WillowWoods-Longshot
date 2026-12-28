import type { Tests } from "longshot/testing";
import { giftFor, type Check } from "../src/checks.ts";
import { actorPath, pickupGameName, pickupOptions, planDrops, SPECIAL_DEAL_NONE } from "../src/drops.ts";
import { giftHash } from "../src/gifts.ts";
import { ASKED, LESSONS } from "../src/lessonEvents.ts";
import { raceOps, racePrize } from "../src/race.ts";
import { songPatches, songPlan } from "../src/songs.ts";
import { bombChestRewards, chestDrop } from "../src/bombchest.ts";

export default {
  "No Logic: a completed lesson can end the conversation immediately": (_game, assert) => {
    const ops = raceOps({ f: "Lesson", flow: "NPC", q: [["Ask", null, "Continue"]] }, "Always") as {id: string; then?: string}[];
    assert.deepEqual(ops.map(op => [op.id, op.then ?? "end"]),
      [["DAsk", "end"], ["QAsk", "DAsk"], ["NAsk", "Continue"]]);
  },
  "Meadow lessons: age selects the right tracker and key page even nearer the other teacher": (_game, assert) => {
    const folder = "SacredForestMeadow", key = "Item_Dungeon_SmallKey";
    const saria: Check = { area: folder, folder, name: "Saria", id: "saria", ages: "C", gift: key,
      at: [], face: [-6.9, 114.4, -85.2], rule: "" };
    const minuet = { ...saria, name: "Minuet", id: "minuet", ages: "A", face: [-7, 114.4, -84.3] };
    const child = { x: -7, y: 114.4, z: -84.3 }, adult = { x: -6.9, y: 114.4, z: -85.2 };
    const gifts = [saria, minuet];
    assert.equal(giftFor(gifts, new Set(), key, folder, child, 60, "child")?.id, saria.id);
    assert.equal(giftFor(gifts, new Set(), key, folder, adult, 60, "adult")?.id, minuet.id);
    assert.equal(giftFor(gifts, new Set([saria.id]), key, folder, child, 60, "child"), null);
    assert.equal(giftFor([{ ...minuet, giftOnce: true }], new Set(), key, folder, child, 60, "child"), null);
    const family = [{ ...saria, gift: "Item_Longshot", upgrade: "Item_Longshot" },
      { ...minuet, gift: "Item_Hookshot", upgrade: "Item_Hookshot" }];
    assert.equal(giftFor(family, new Set(), "Item_Hookshot", folder + "_Child", child)?.id, saria.id);
    assert.equal(giftFor(family, new Set(), "Item_Longshot", folder + "_Adult", adult)?.id, minuet.id);
    assert.equal(giftFor(family, new Set(), "Item_Longshot", folder, adult), null);
  },
  "No Logic: identical lesson rewards and the race still have separate completion flags": (_game, assert) => {
    const prize = "Obj_Rupee_Green";
    const gives = new Map(LESSONS.map(l => [giftHash(l.key), prize] as const));
    const plan = songPlan(gives, [], true);
    const names = [...ASKED, "song_prelude"].map(k => plan["mark_" + k]);
    assert.equal(new Set(names).size, names.length);
    const patches = songPatches(plan);
    const values = patches.flatMap(p => "flow" in p ? p.flow.map(op => op.set.GameDataName) : p.ops.map(op => op.value));
    for (const name of names) {
      assert.ok(name.includes(".Lesson"));
      assert.ok(values.includes(name));
    }
    const race = { chest: "ff", flow: "race", hook: "Item_Hookshot", asks: [], named: [] };
    gives.set("ff", prize);
    assert.deepEqual(racePrize(race, gives, true), { flag: "IsTreasureBoxOpen.255", changed: true });
    const routed = raceOps({ f: racePrize(race, gives, true).flag, flow: race.flow, q: [["Event1", "Event2", null]] }, "Always");
    assert.equal((routed[0] as { flag: string }).flag, ":RaceWon");
    assert.deepEqual(racePrize(race, gives), { flag: "IsGet." + prize, changed: true });
  },
  "No Logic: Skulltula bottle pickups leave the real bottle for the swap": {
    fake: true, run: async (_game, assert) => {
      const items = ["Item_Bottle", "Item_Bottle_Letter", "Item_Bottle_Milk"];
      const r = await planDrops({
        skulls: items.map((item, i) => ["file", String(i), item, 0]), swaps: [], looks: [], notes: [], kinds: [],
      }, {
        index: async () => new Map(items.map((_, i) => [String(i), i])),
        component: async (a, n) => n === "PouchContent" ? { PouchActor: actorPath(a) } : null,
        moved: new Set(), file: () => 0, item: i => items.indexOf(i),
      });
      assert.deepEqual(r.lost, []);
      assert.equal(r.dr?.k.length, items.length);
      for (const [k, sets] of r.dr!.k) {
        const pouch = pickupOptions(items[k], sets).components.PouchContent;
        assert.equal(pouch.PouchActor, actorPath(pickupGameName(k)));
        assert.equal(pouch.SpecialDeal, SPECIAL_DEAL_NONE);
      }
    },
  },

  "No Logic chest bombs use a neutral drop and one bundle reward per location": {
    fake: true, run: async (_game, assert) => {
      const bundle = "Item_BombBundle_Small", bag = "Item_BombBag_Small";
      assert.equal(chestDrop(false, bundle), bundle);
      assert.equal(chestDrop(true, bundle), "TBox_Rupee_Blue");
      assert.equal(chestDrop(true, bag), bag);
      const chest = { id: "a", item: bundle };
      assert.deepEqual([...bombChestRewards([chest, chest, { id: "b", item: bag }])], [["a", bundle]]);
    },
  },
} satisfies Tests;
