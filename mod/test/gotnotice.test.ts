// "Got: ..." notices of several items given at nearly the same time (bugs 838 and 1031): two dungeon keys bought in one
// talk are both given at the first frame out of it, and only the second one's notice was seen: both had the key
// "way2-key", and Longshot puts a notice in the place of the one of its key that still shows. A mod has three notices on
// screen at most, a fourth takes the oldest away (Longshot's notices.rs, the same in nightly 1859 and after 1955), so a
// key each would lose the first of four. What is on screen is read here from the fake game's own notices.
import type { FakeGame, Tests } from "longshot/testing";
import { notify } from "longshot/ui";
import { keyCheckDone, startKeys } from "../src/keyplay.ts";
import { setRings } from "../src/keys.ts";
import { MAP_B } from "./main.test.ts";
import { keyedSeed } from "./keys.test.ts";
import { shop } from "./shoppiece.test.ts";
import { itsLog, tellGot, tellHold } from "../src/gotnotice.ts";
import { banner } from "../src/swaps.ts";
import { onGranted, setFiles } from "../src/checkspage.tsx";

const FPS = 30, LONG_ENOUGH = 3;   // (seconds: Longshot's own default for a notice)
const DUNGEONS = ["ForestTemple", "FireTemple", "WaterTemple", "ShadowTemple", "SpiritTemple", "BottomOfTheWell", "GerudoTrainingGround", "InsideGanonCastle"];
const WORDS = ["Forest Temple", "Fire Temple", "Water Temple", "Shadow Temple", "Spirit Temple", "Bottom of the Well", "Gerudo Training Ground", "Ganon's Castle"]
  .map((d) => `Got: ${d} small key`);
const id = (k: number): string => `shelf-0000000${k}`;

const onScreen = (game: FakeGame): string => game.ui.tree().filter((t) => t.modId === "engine:notices" && !t.closed).map((t) => game.ui.text(t.node)).join(" / ");
/** Each text's looks: how often it came on screen, and for how many frames in all. */
async function watch(game: FakeGame, texts: readonly string[], frames: number): Promise<{ came: number[]; seen: number[] }> {
  const came = texts.map(() => 0), seen = texts.map(() => 0), was = texts.map(() => false);
  for (let f = 0; f < frames; f++) {
    const now = onScreen(game);
    texts.forEach((t, k) => { const on = now.includes(t); if (on) seen[k]++; if (on && !was[k]) came[k]++; was[k] = on; });
    await game.frames(1, { dt: 1 / FPS });
  }
  return { came, seen };
}
/** In play, a shelf each holding a dungeon's small key, this test's own copy of keyplay.ts started for them. */
async function shelves(game: FakeGame): Promise<void> {
  await keyedSeed(game);   // (a seed in force, so that the mod holds no play)
  game.enterMap(MAP_B);
  await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
  await game.waitFor(() => !onScreen(game), 3000);
  setRings([]);
  for (const d of DUNGEONS) {
    game.setFlag(`DungeonInfo.${d}.SmallKeyNum`, 0, { kind: "int" });
    for (const b of ["IsGetBossKey", "IsGetMap", "IsGetCompass"]) game.setFlag(`DungeonInfo.${d}.${b}`, 0, { kind: "bool" });
  }
  startKeys("9", { n: DUNGEONS.map((d, k) => [`000000000000009${k}`, `Item_Dungeon_SmallKey_${d}`, "h", id(k)]), r: [] });
}
/** `n` keys bought in one talk of the keeper, then the talk's end. */
async function buy(game: FakeGame, n: number): Promise<void> {
  game.setState({ mode: "movie" });
  for (let k = 0; k < n; k++) { keyCheckDone(id(k)); await game.frames(20); }
  game.setState({ mode: "play" });
}

const bought = (n: number, seconds: number) => ({ fake: true, run: async (game: FakeGame, assert: Parameters<Extract<Tests[string], { run: unknown }>["run"]>[1]) => {
  await shelves(game);
  await buy(game, n);
  const { came, seen } = await watch(game, WORDS.slice(0, n), seconds * FPS);
  assert.ok(seen.every((f) => f >= LONG_ENOUGH * FPS), `seen for ${seen.join(", ")} frames of ${FPS} a second`);
  assert.deepEqual(came, WORDS.slice(0, n).map(() => 1), "each once");
  assert.equal(onScreen(game), "", "none left at the end");
} });

export default {
  "bug 1031: two dungeon keys bought in one talk: both notices are seen, each once": bought(2, 30),
  "bug 1031: three keys bought in one talk: each notice is seen long enough, once": bought(3, 40),
  "bug 1031: eight keys bought in one talk: each notice is seen long enough, once": bought(8, 60),

  "bug 1031: one key alone: its notice at once and for its eight seconds, as before": {
    fake: true, run: async (game, assert) => {
      await shelves(game);
      await buy(game, 1);
      await game.waitFor(() => onScreen(game) !== "", 10);
      const { came, seen } = await watch(game, WORDS.slice(0, 1), 20 * FPS);
      assert.deepEqual(came, [1]);
      assert.ok(Math.abs(seen[0] - 8 * FPS) <= 4, `${seen[0]} frames`);
    },
  },

  "bug 1031: the notices still waiting are not said after another save is loaded": {
    fake: true, run: async (game, assert) => {
      await shelves(game);
      await buy(game, 8);
      await game.waitFor(() => onScreen(game) !== "", 10);
      await game.frames(12);   // (all eight given: one of them a frame)
      const shown = WORDS.filter((w) => onScreen(game).includes(w));
      assert.equal(game.grants.filter((g) => g.state === "queued").length, 0);
      assert.ok(shown.length >= 2, `two at once at least: ${onScreen(game)}`);
      game.saveGame(2); game.loadSlot(2);
      const rest = WORDS.filter((w) => !shown.includes(w));
      const { came } = await watch(game, rest, 60 * FPS);
      assert.deepEqual(came, rest.map(() => 0));
    },
  },

  "bug 1031: another notice of the mod's own beside them takes none of them away, nor is it taken away": {
    fake: true, run: async (game, assert) => {
      await shelves(game);
      await buy(game, 4);
      await game.waitFor(() => onScreen(game) !== "", 10);
      notify("Another word", { key: "test-other", seconds: 6 });
      const { came, seen } = await watch(game, ["Another word", ...WORDS.slice(0, 4)], 40 * FPS);
      assert.deepEqual(came, [1, 1, 1, 1, 1]);
      assert.ok(seen.every((f) => f >= LONG_ENOUGH * FPS), seen.join(", "));
    },
  },

  "bug 1031: two upgrades bought in one talk, each another tier than its shelf's: both tiers' notices are seen": {
    fake: true, run: async (game, assert) => {
      const { pay, sold } = await shop(game, "Item_BombBag_Large");
      await pay(2, 80);
      game.takeItem("Item_BombBag_Small", 1, "bought");
      await game.frames(20);
      await pay(5, 70);
      game.takeItem("Item_BombBag_Medium", 1, "bought");
      const { came, seen } = await watch(game, ["Got: Bomb Bag", "Got: Big Bomb Bag"], 30 * FPS);
      assert.deepEqual(sold, ["adult_potion_2", "adult_potion_5"]);
      assert.deepEqual(came, [1, 1], onScreen(game));
      assert.ok(seen.every((f) => f >= LONG_ENOUGH * FPS), seen.join(", "));
    },
  },

  "bug 1241: a rupee's notice is the game's own sentence at a chest, in every colour": {
    fake: true, run: async (game, assert) => {
      await shelves(game);
      const colors = ["Green", "Blue", "Red", "Purple", "Gold"];
      for (const color of colors) await banner(`TBox_Rupee_${color}`);
      const { came } = await watch(game, colors.map((c) => `You got a ${c.toLowerCase()} rupee!`), 40 * FPS);
      assert.deepEqual(came, [1, 1, 1, 1, 1]);
    },
  },
  "bug 1031: two pick-ups of ours one after the other: both banners are seen": {
    fake: true, run: async (game, assert) => {
      await shelves(game);
      await banner("Item_Dungeon_Map_FireTemple");
      await banner("Item_Dungeon_Compass_WaterTemple");
      const { came, seen } = await watch(game, ["You got the map of the Fire Temple!", "You got the compass of the Water Temple!"], 30 * FPS);
      assert.deepEqual(came, [1, 1]);
      assert.ok(seen.every((f) => f >= LONG_ENOUGH * FPS), seen.join(", "));
    },
  },

  "bug 1031: two people's gifts one after the other: both notices are seen": {
    fake: true, run: async (game, assert) => {
      await shelves(game);
      const gift = (k: number, item: string): string => `Kakariko Village|Gift ${k}|KakarikoVillage|CA|-26.5 109.9 74.5|-|14d5a5e50bd51ac${k}|${item}\n`;
      setFiles({ "checks.txt": gift(1, "Item_Boomerang") + gift(2, "Item_Hammer"), "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "", "shelf_flags.txt": "", "pot_looks.txt": "" });
      game.enterMap("KakarikoVillage_Child");
      game.setPlayer({ position: { x: -26.5, y: 109.9, z: 74.5 }, rupees: 0, maxRupees: 99 });
      await game.frames(2);
      const texts = ["Item_Boomerang", "Item_Hammer"].map((item) => onGranted({ item, count: 1, mod: null, reason: "event" }));
      assert.ok(texts.every((t) => !!t && t.startsWith("Got: ")), texts.join(" / "));
      const { came, seen } = await watch(game, texts as string[], 30 * FPS);
      assert.deepEqual(came, [1, 1]);
      assert.ok(seen.every((f) => f >= LONG_ENOUGH * FPS), seen.join(", "));
    },
  },

  "bug 1031: two items given while a hold's two notices show: neither of the hold's is taken away, and both items are seen": {
    fake: true, run: async (game, assert) => {
      await shelves(game);
      notify("Held, why", { key: "way2-hold-why", seconds: 10 });
      tellHold("Held, how", 10);
      tellGot(WORDS[0], 8);
      tellGot(WORDS[1], 8);
      const { came, seen } = await watch(game, ["Held, why", "Held, how", WORDS[0], WORDS[1]], 40 * FPS);
      assert.deepEqual(came, [1, 1, 1, 1]);
      assert.ok(seen.slice(0, 2).every((f) => f >= 10 * FPS - 4), `the hold's: ${seen.join(", ")}`);
      assert.ok(seen.every((f) => f >= LONG_ENOUGH * FPS), seen.join(", "));
    },
  },

  "bug 1031: a waiting notice that can't be shown is tried once more, a second later": {
    fake: true, run: async (game, assert) => {
      await shelves(game);
      for (const w of WORDS.slice(0, 3)) tellGot(w, 8);
      game.revoke("ui.hud");   // (notify throws)
      const { came } = await watch(game, [WORDS[2]], 4.5 * FPS);
      assert.deepEqual(came, [0]);
      game.grant("ui.hud");
      const after = await watch(game, [WORDS[2]], 30 * FPS);
      assert.deepEqual(after.came, [1], onScreen(game));
      assert.ok(after.seen[0] >= LONG_ENOUGH * FPS, String(after.seen[0]));
    },
  },

  "bug 1031: a waiting notice that can't be shown twice is left out with a line in the log, and holds up no other": {
    fake: true, run: async (game, assert) => {
      await shelves(game);
      for (const w of WORDS.slice(0, 4)) tellGot(w, 8);
      const lines: string[] = [], warn = itsLog.warn;
      itsLog.warn = (line) => { lines.push(line); };
      try {
        game.revoke("ui.hud");
        for (let f = 0; f < 1200 && !lines.length; f++) await game.frames(1);
      } finally { itsLog.warn = warn; }
      game.grant("ui.hud");
      const { came } = await watch(game, WORDS.slice(2, 4), 30 * FPS);
      assert.ok(lines.length === 1 && lines[0].includes(WORDS[2]), `the log: ${lines.join(" / ")}`);
      assert.deepEqual(came, [0, 1]);
    },
  },
} satisfies Tests;
