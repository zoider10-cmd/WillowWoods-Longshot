// The Checks tab's rows for the eight boss rewards when Dungeon rewards are shuffled (bug 1073, the owner's choice of
// 2026-12-26): one row an ending in the boss's own dungeon, done once Link holds what it gave, its item shown only when asked.
import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { refWorld as world } from "./worldref.ts";
import { readTestVariants, rules65 } from "./rules.ts";
import { setFrameWait } from "../src/seedjobs.ts";
import tables from "../data/tables.json" with { type: "json" };
import { byArea, checkLabel, holdsOf, isGift, pageFiles, readChecks, seedRings, type Check } from "../src/checks.ts";
import { setFiles, startChecks, tracked } from "../src/checkspage.tsx";
import { REWARD_KEYS, chosenSettings, presetRows } from "../src/fixed.ts";
import { levels } from "../src/floors.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";
import { pipelineSeed, type LocalData } from "../src/pipe.ts";
import { giftHash, giftsFor } from "../src/gifts.ts";
import { KIND_NAMES, areaCounts, kindOf, totals } from "../src/trackview.ts";
import { pastCheck } from "./main.test.ts";
import { keepSeed } from "./seedinforce.ts";

const H = (n: number): string => n.toString(16).padStart(16, "0");
const HEART = "Forest Temple|Heart Container, Phantom Ganon|ForestTemple|A|10.0 0.0 5.0|HS|" + H(0xc1) + "|TBox_Rupee_Red";
const CHEST = "Forest Temple|Chest, left|ForestTemple|A|1.0 0.0 5.0|-|" + H(0xc2) + "|TBox_Rupee_Red";
const reward = (area: string, folder: string, name: string, i: number, item: string): string => `${area}|${name}|${folder}|A|10.0 0.0 5.0|HS|${H(i)}|${item}`;
const REWARDS = [reward("Forest Temple", "ForestTemple", "The Forest Temple's ending: Saria", 0xe1, "Item_Stone_Water"),
  reward("Inside Jabu-Jabu's Belly", "InsideJabuJabuBelly", "Jabu-Jabu's ending: Ruto", 0xe2, "Item_Medal_Forest")];
const FILES = { "checks.txt": [HEART, CHEST].join("\n") + "\n", "boss_rewards.txt": [...REWARDS, `after|${H(0xe1)}|FireTemple`].join("\n") + "\n",
  "check_after.txt": "", "check_ways.txt": "", "rando_hints.txt": "", "rando_stamp.txt": "seed 7 rewards 1 checks 10\n" };

async function inForce(game: FakeGame): Promise<void> {
  keepSeed(game, 1073, (plan) => { plan.nl = false; });
  await game.start();
  game.enterMap("KokiriForest_Child", { age: "child" });
  await pastCheck(game);
  await game.frames(120);
  startChecks(null, "", "", null, null);
}

export default {
  "boss rewards: a row an ending, of a kind of its own, no gift, with its rule and its wait; none in a page without them": (_game, assert) => {
    const cs = readChecks(FILES), at = (id: number): Check => cs.find((c) => c.id === H(id))!;
    assert.equal(cs.length, 4);
    assert.deepEqual([kindOf(at(0xe1)), KIND_NAMES[kindOf(at(0xe1))], kindOf(at(0xc1))], ["reward", "Dungeon rewards", "container"]);
    assert.equal(isGift(at(0xe1)), false, "no grant is taken for it");
    assert.deepEqual([at(0xe1).rule, at(0xe1).after, at(0xe1).at], ["HS", ["FireTemple"], [10, 0, 5]]);
    assert.deepEqual(byArea(cs).map((a) => [a.name, a.checks.length]), [["Forest Temple", 3], ["Inside Jabu-Jabu's Belly", 1]]);
    assert.equal(holdsOf(FILES).get(H(0xe1)), "Item_Stone_Water");
    assert.ok(!at(0xe1).elsewhere);
    const moved = readChecks({ ...FILES, "rando_stamp.txt": "seed 7 rewards 1 bosses 1 checks 10\n" });
    assert.deepEqual([0xc1, 0xe1, 0xe2].map((i) => !!moved.find((c) => c.id === H(i))!.elsewhere), [true, true, false], "a moved boss's, as his Heart Container; Barinade never moves");
    assert.equal(readChecks({ ...FILES, "boss_rewards.txt": null }).length, 2);
    assert.ok(!("boss_rewards.txt" in pageFiles({ "checks.txt": "x" })), "a seed without them hands over what it did");
    assert.equal(pageFiles(FILES)["boss_rewards.txt"], FILES["boss_rewards.txt"]);
  },

  "boss rewards: the floor of the boss's room, as his Heart Container": (_game, assert) => {
    const page = { BossRoomId: 0, Room: [{ Floor: [0] }], MinFloor: 0, Floor: [{ name: "B2" }, { name: "1F" }] };
    const cs = readChecks(FILES).filter((c) => c.folder === "ForestTemple");
    const on = levels(cs, null, page as never, new Map()).find((l) => l.name === "B2")!.checks.map((c) => c.id);
    assert.deepEqual(on.sort(), [H(0xc1), H(0xe1)]);
  },

  "boss rewards: done once Link holds what the ending gave, counted once each, its item told only when asked": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      await inForce(game);
      setFiles(FILES);
      await game.frames(90);
      const state = (c: Check) => tracked.isDone(c.id) ? "done" as const : "locked" as const;
      const sum = (): number[] => { const t = totals(areaCounts(tracked.areas(), state)); return [t.done, t.total]; };
      assert.deepEqual(sum(), [0, 4]);
      game.checkPlace(H(0xc1));
      await game.frames(90);
      assert.deepEqual([tracked.isDone(H(0xc1)), tracked.isDone(H(0xe1))], [true, false], "his Heart Container is another check");
      game.setHeld("Item_Stone_Water", 1);
      await game.frames(90);
      assert.deepEqual([tracked.isDone(H(0xe1)), tracked.isDone(H(0xe2))], [true, false]);
      assert.deepEqual(sum(), [2, 4]);
      game.setHeld("Item_Stone_Water", 0);   // (a save loaded from before)
      await game.frames(90);
      assert.equal(tracked.isDone(H(0xe1)), false);
    },
  },

  "boss rewards: one row each in the tracker's two lists and on the Mods page, in none of them twice": {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert) => {
      keepSeed(game, 1073, (plan) => { plan.nl = false; }, FILES);
      await game.start();
      game.enterMap("ForestTemple", { age: "adult" });
      await pastCheck(game);
      await game.frames(300);
      const names = (text: string): number => text.split("The Forest Temple's ending: Saria").length - 1;
      game.input.tapKey("F6");
      await game.frames(30);
      for (const [tab, list, more] of [[0, "checks", "DUNGEON REWARDS"], [1, "map:checks", ""]] as const) {
        game.ui.change(game.ui.find({ kind: "Tabs" }), tab);
        await game.frames(30);
        if (!tab) { game.ui.activate(game.ui.find({ focusKey: "show:all" })); await game.frames(12); }
        const text = game.ui.text(game.ui.find({ focusKey: list }));
        assert.equal(names(text), 1, `${list}: ${text}`);
        assert.ok(text.includes(more), text);
        assert.match(game.ui.text(), /\b3\b/, "three checks in the Forest Temple");
      }
      game.input.tapKey("F6");
      await game.frames(30);
      game.ui.host("wollie/willow-woods", "settings"); game.gfx.setRenderer({ menuOpen: true });
      await game.frames(5);
      assert.match(game.ui.text(), /Checks done 0 of 4\b/);
      game.setHeld("Item_Stone_Water", 1);
      await game.frames(90);
      assert.match(game.ui.text(), /Checks done 1 of 4\b/);
      game.ui.activate(game.ui.find({ focusKey: "area:Forest Temple" }));
      await game.frames(5);
      assert.equal(names(game.ui.text()), 1);
      assert.match(game.ui.text(game.ui.find({ focusKey: `check:${H(0xe1)}` })), /Done/);
    },
  },

  "boss rewards: the real seed maker hands over eight rows with rewards shuffled, by what the endings give, none without; the check list is the same": {
    fake: true, timeout: 240000, run: async (game, assert) => {
      if (!world) { game.skip("no reference world on this PC (tools/make_local.ts)"); return; }
      await game.start();
      const data = { world, tables, placement: 65, rules: rules65 } as unknown as LocalData;
      setFrameWait(() => game.frames(1) as never);
      await readTestVariants();
      const seedOf = (over: Record<string, boolean | number>) => {
        const rows: Record<string, boolean | number> = { ...presetRows(3), ...over }, settings = chosenSettings((k) => rows[k], false);
        const r = pipelineSeed({ seed: 610006, settings, placement: NEW_PLACEMENT, chests: [], gifts: giftsFor(settings).map((g) => ({ key: g.key, item: g.item })) }, data);
        if ("slow" in r || !r.page) throw new Error("not made");
        return { page: r.page, gives: r.gives };
      };
      const heart = (page: Record<string, string | null>) => new Map(readChecks(page).filter((c) => c.name.startsWith("Heart Container, ")).map((c) => [c.folder, c]));
      for (const [over, hearts] of [[{ shuffleRewards: true, ganonBridge: 4 }, true], [{ shuffleRewards: true, shuffleBosses: true, triforceHunt: 5 }, true], [{ shuffleRewards: true, shuffleHearts: false }, false]] as [Record<string, boolean | number>, boolean][]) {
        const r = seedOf(over), all = readChecks(r.page), rows = all.filter((c) => c.reward), gives = new Map(r.gives);
        assert.deepEqual(rows.map((c) => c.id).sort(), REWARD_KEYS.map((k) => giftHash(k)).sort());
        assert.deepEqual(rows.map((c) => c.reward), rows.map((c) => gives.get(c.id)));
        assert.equal(new Set(rows.map((c) => c.reward)).size, 8, "each reward once");
        assert.deepEqual(rows.map(checkLabel).sort(), ["Dodongo's Cavern's ending: Darunia", "Jabu-Jabu's ending: Ruto", "The Fire Temple's ending: Darunia",
          "The Forest Temple's ending: Saria", "The Great Deku Tree's ending", "The Shadow Temple's ending: Impa", "The Spirit Temple's ending: Nabooru",
          "The Water Temple's ending: Ruto"], "as they are shown (the owner's words, 2026-12-26)");
        assert.equal(seedRings(r.page), true, "this preset's key rings: its dungeons' keys are said as one ring");
        assert.equal(new Set(all.map((c) => c.id)).size, all.length, "no check twice");
        const known = new Set(all.filter((c) => !c.reward).map((c) => c.area));
        for (const c of rows) {
          assert.ok(known.has(c.area), `${c.area}: an area of the list`);
          assert.equal(c.at.length, 3, c.name);
          assert.ok(c.rule && !c.rule.startsWith("?"), `${c.name}: ${c.rule}`);
          const his = heart(r.page).get(c.folder);
          assert.equal(!!his, hearts);
          if (his) assert.deepEqual([c.at, c.ages, !!c.elsewhere], [his.at, his.ages, !!his.elsewhere], c.name);
        }
        log.info(`[measure] ${rows.map((c) => `${c.area}: ${c.name} [${c.rule.length}] ${c.after ?? ""}`).join(" | ")}`);
      }
      const off = seedOf({ shuffleRewards: false });
      assert.ok(!("boss_rewards.txt" in off.page));
      assert.equal(readChecks(off.page).filter((c) => c.reward).length, 0);
    },
  },
} satisfies Tests;
