// Health bars, a boss's health at the foot of the screen, and damage numbers (src/health.ts, src/bossbar.tsx,
// src/damagenum.ts; asked for by the owner, 2026-12-12). Pure: the bar's marks, its height, the boss's hearts, a number's
// look and who gets one (bug 134: enemies alone). Fake game: the shapes and the HUD root as a hit makes them (the
// willow-woods mod's test/overlays.test.ts, as far as Way 2 needs). Real game (the setting healthDrive, tests only):
// a Deku Baba made before Link and hit by him, then a pot and a rock, with pictures (`w2d: SHOT h-...`, taken
// by tools/w2run.py). The drive's game writes (the spawns, Link's hits through the game's damage path, his life kept up)
// are test/healthspawn.ts's, which only the run's own copy of the mod starts (in its src/ and main.ts, actors.spawn
// added to its mod.toml): a test's own writes did not reach the game, and the mod itself never spawns. The test presses
// the buttons and reads the lines.

import type { FakeGame, Tests } from "longshot/testing";
import { damaged } from "longshot/actors";
import log from "longshot/log";
import { barHeight, barOf, isFoe } from "../src/health.ts";
import { bossName, heartsOf, shareOf } from "../src/bossbar.tsx";
import { SHOW, numberLook, numbered } from "../src/damagenum.ts";

const MOD = "local/willow-woods-way2";
const SEC = 60;
const has = (game: FakeGame, re: RegExp): boolean => game.logs.some((l) => re.test(l.text));
const lines = (game: FakeGame, re: RegExp): string[] => game.logs.filter((l) => re.test(l.text)).map((l) => l.text);

/** The mod's boss-health root on the HUD, or null. */
const bossRoot = (game: FakeGame) => game.ui.tree().find((t) => t.modId === MOD && t.surface === "hud" && !t.closed) ?? null;
/** The world's texts: the bars ("|||..") and the numbers. */
const texts = (game: FakeGame) => game.gfx.world.items().filter((i) => i.kind === "text").map((i) => ({ text: i.text ?? "", color: i.color, y: i.a.y }));
const bars = (game: FakeGame) => texts(game).filter((t) => /^\|*\.*$/.test(t.text) && t.text.length > 0);
const numbers = (game: FakeGame) => texts(game).filter((t) => /^\d+$/.test(t.text));

/** The mod up, its health bars and damage numbers listening, Link in play. */
async function inPlay(game: FakeGame, enable = true): Promise<void> {
  if (enable) {
    game.setSetting("health_bars", true);
    game.setSetting("damage_numbers", true);
  }
  await game.start();
  game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
  await game.waitFor(() => has(game, /^damage numbers: (on|off)/), 900);
}

/** An actor placed and hit by Link (or by another). */
const placed = new Set<string>();
async function hit(game: FakeGame, key: string, type: string, most: number, amount: number, sourceKind: "player" | "other" = "player"): Promise<void> {
  if (!placed.has(key)) {
    placed.add(key);
    game.setActor(key, { type, file: type, life: most, maxLife: most, position: { x: 3, y: 0, z: 3 } });
    await game.frames(2);
  }
  game.damage({ target: key, hit: amount, sourceKind });
  await game.frames(2);
}

export default {
  "health: a fresh profile has neither bars nor numbers": {
    fake: true, run: async (game, assert) => {
      await inPlay(game, false);
      assert.ok(has(game, /^health bars: off/));
      assert.ok(has(game, /^damage numbers: off/));
    },
  },
  "health: pure: enemies and bosses alone get a bar or a number, never a pot, a rock or a cracked wall (bug 134)": (_game, assert) => {
    assert.ok(isFoe("Enemy_Dekubaba") && isFoe("Enemy_DungeonBoss_Gohma") && isFoe("Enemy_MiddleBoss_DarkLink"));
    assert.ok(!isFoe("WallCrack") && !isFoe("Obj_Pot_A_01") && !isFoe("Obj_LiftRock_A_01") && !isFoe("Player"));
    assert.ok(numbered("Enemy_Dekubaba", "player", 1), "Link's hit on an enemy");
    assert.ok(!numbered("Obj_Pot_A_01", "player", 4), "Link's hit on a pot");
    assert.ok(!numbered("Enemy_Dekubaba", "other", 2), "another's hit");
    assert.ok(!numbered("Enemy_Dekubaba", null, 2), "a hit whose dealer is not known");
    assert.ok(!numbered("Enemy_Dekubaba", "player", 0), "no damage");
  },

  "health: pure: a bar's marks and colour from the life left, its height over the enemy's body": (_game, assert) => {
    assert.deepEqual(barOf(20, 20), { text: "||||||||||", color: "#4cd964" });
    assert.deepEqual(barOf(8, 20), { text: "||||......", color: "#ffcc00" });
    assert.deepEqual(barOf(1, 20), { text: "|.........", color: "#ff3b30" }, "a little life left: one mark still");
    assert.equal(barOf(0, 20).text, "..........");
    assert.ok(Math.abs(barHeight(100, 102.2)! - 2.55) < 1e-9, "a ReDead 2.2 m tall: over its head");
    assert.equal(barHeight(100, 100.1), 0.6, "a low one: not inside the ground");
    assert.equal(barHeight(100, null), null, "its body not hit: the fixed height");
    assert.equal(barHeight(100, 99), null, "a hit under its place");
  },

  "health: pure: a boss's name, its hearts (a heart each 4 points) and its bar's share": (_game, assert) => {
    assert.equal(bossName("Enemy_DungeonBoss_Gohma"), "Queen Gohma");
    assert.equal(bossName("Enemy_Dekubaba"), null, "no boss: the small bar over it");
    assert.equal(bossName("toString"), null);
    assert.deepEqual(heartsOf(10, 12), [4, 4, 2], "a heart each 4 points, its quarters left");
    assert.deepEqual(heartsOf(0, 8), [0, 0]);
    assert.equal(heartsOf(3, 2).length, 1, "at least one heart");
    assert.equal(shareOf(5, 20), 25);
    assert.equal(shareOf(30, 20), 100);
  },

  "health: pure: a damage number in damage points, white, gold for a defeat, rising and fading out": (_game, assert) => {
    assert.deepEqual(numberLook(2, 4, 0), { text: "2", color: "#ffffffff", up: 0 });
    assert.equal(numberLook(4, 0, 0).color, "#ffcd3cff", "the defeating hit in gold");
    assert.equal(numberLook(3, 1, SHOW / 3).color, "#ffffffff", "whole at a third");
    assert.equal(numberLook(3, 1, SHOW * 2 / 3).color, "#ffffffff", "whole two thirds in");
    const late = numberLook(3, 1, SHOW * 5 / 6);
    assert.ok(late.color.endsWith("80") || late.color.endsWith("7f"), `half faded five sixths in: ${late.color}`);
    assert.equal(numberLook(3, 1, SHOW).color, "#ffffff00", "gone at its end");
    assert.ok(numberLook(3, 1, SHOW / 2).up > 0 && numberLook(3, 1, SHOW).up > numberLook(3, 1, SHOW / 2).up, "rising");
    assert.equal(numberLook(2.0, 1, 0).text, "2");
  },

  "health: an enemy hit by Link: a small bar over it and its damage number, rising and gone; a pot hit gets neither": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      assert.ok(has(game, /^health bars: on/), "bars explicitly enabled");
      assert.ok(has(game, /^damage numbers: on/), "numbers explicitly enabled");
      await hit(game, "pot", "Obj_Pot_A_01", 4, 1);
      await game.frames(3);
      assert.equal(texts(game).length, 0, "nothing over a pot (bug 134): " + JSON.stringify(texts(game)));
      await hit(game, "baba", "Enemy_Dekubaba", 8, 2);
      assert.deepEqual(bars(game).map((b) => b.text), ["||||||||.."], "6 of 8 left: eight marks of ten");
      const n = numbers(game);
      assert.equal(n.length, 1, "one number: " + JSON.stringify(texts(game)));
      assert.equal(n[0].text, "2", "the hit in damage points");
      assert.ok(game.gfx.world.items().filter((i) => i.kind === "text").every((i) => i.occlude === "none"), "the bar and the number drawn over the scene (w2h1h: hidden inside the Deku Baba)");
      const y0 = n[0].y;
      assert.ok(y0 > 0, `over the enemy: ${y0}`);
      await game.frames(Math.round(SHOW * SEC / 2));
      const n2 = numbers(game);
      assert.equal(n2.length, 1, "still shown halfway");
      assert.ok(n2[0].y > y0, `risen: ${y0} -> ${n2[0].y}`);
      await game.frames(Math.round(SHOW * SEC / 2) + 10);
      assert.equal(numbers(game).length, 0, "gone after its time");
      assert.equal(bars(game).length, 1, "the bar stays a while longer");
      assert.equal(bossRoot(game), null, "no HUD row for an ordinary enemy");
      await hit(game, "baba", "Enemy_Dekubaba", 8, 6);
      assert.equal(bars(game).length, 0, "the bar gone at its death");
      assert.deepEqual(numbers(game).map((t) => t.text), ["6"], "the defeating hit's number");
      assert.ok(lines(game, /^damage numbers: 6 over Enemy_Dekubaba \(defeated\)/).length === 1, "said in gold: " + lines(game, /^damage numbers:/).join(" | "));
      await game.frames(Math.round(SHOW * SEC) + 10);
      game.removeActor("baba").removeActor("pot");
      placed.delete("baba"); placed.delete("pot");
      await game.frames(2);
      assert.equal(texts(game).length, 0, "nothing left");
      assert.equal(lines(game, /Obj_Pot/).filter((l) => /^(health bars|damage numbers):/.test(l)).length, 0, "the pot never named");
      assert.deepEqual(game.faults, [], "no fault");
    },
  },

  "health: another's hit on an enemy moves its bar but shows no number; Damage numbers off shows none, Health bars off no bar": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      await hit(game, "keese", "Enemy_Keese", 8, 2, "other");
      assert.equal(bars(game).length, 1, "its bar");
      assert.equal(numbers(game).length, 0, "no number for a hit not Link's");
      game.setSetting("damage_numbers", false);
      await game.frames(2);
      await hit(game, "keese", "Enemy_Keese", 8, 2);
      assert.equal(numbers(game).length, 0, "the numbers off");
      assert.equal(bars(game)[0]?.text, "|||||.....", "the bar still moved: 4 of 8");
      game.setSetting("health_bars", false);
      await game.frames(3);
      assert.equal(bars(game).length, 0, "the bars off: the shown one goes");
      game.setSetting("damage_numbers", true);
      await game.frames(2);
      await hit(game, "keese", "Enemy_Keese", 8, 1);
      assert.equal(bars(game).length, 0, "no bar made");
      assert.deepEqual(numbers(game).map((t) => t.text), ["1"], "the number alone");
      game.setSetting("health_bars", true);
      await game.frames(Math.round(SHOW * SEC) + 10);
      game.removeActor("keese");
      placed.delete("keese");
      await game.frames(2);
      assert.deepEqual(game.faults, [], "no fault");
    },
  },

  "health: a boss hit shows its name over a bar at the screen's foot (no small bar over it), its number over it, gone at its death": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      game.setSetting("boss_health", 0);
      await game.frames(2);
      await hit(game, "gohma", "Enemy_DungeonBoss_Gohma", 40, 10);
      await game.frames(3);
      const root = bossRoot(game);
      assert.ok(root, "a HUD root for the boss: " + JSON.stringify(game.ui.tree().map((t) => t.surface)));
      assert.ok(game.ui.query("Queen Gohma") !== null, "its name");
      assert.equal(bars(game).length, 0, "no small bar over a boss");
      assert.deepEqual(numbers(game).map((t) => t.text), ["10"], "its damage number");
      game.setSetting("boss_health", 1);
      await game.frames(2);
      await hit(game, "gohma", "Enemy_DungeonBoss_Gohma", 40, 2);
      await game.frames(3);
      const icons = JSON.stringify(bossRoot(game)?.node ?? null).match(/"Icon"/g) ?? [];
      assert.equal(icons.length, 10, "Hearts: ten hearts for 40 points");
      await hit(game, "gohma", "Enemy_DungeonBoss_Gohma", 40, 1000);
      await game.frames(3);
      assert.equal(bossRoot(game), null, "the row gone with the boss's life");
      game.setSetting("boss_health", 0);
      await game.frames(Math.round(SHOW * SEC) + 10);
      game.removeActor("gohma");
      placed.delete("gohma");
      await game.frames(2);
      assert.deepEqual(game.faults, [], "no fault");
    },
  },

  "real game: the health drive: a Deku Baba hit by Link shows its bar and number (gold at its defeat); a pot and a rock neither; the buttons pressed at it": {
    game: true, timeout: 60 * 60 * 6, run: async (game, assert) => {
      await game.waitFor(() => has(game, /^health bars: (on|off)/), 600);
      if (!has(game, /^health drive: on/)) game.skip("no health drive at this start (the setting healthDrive)");
      await game.waitFor(() => has(game, /^(new seed:|check:|no seed:)/), 1800);
      if (!has(game, /^check:/)) game.skip("start 1: the seed made");
      if (!has(game, /^healthspawn: on/)) game.skip("no spawner in this copy of the mod (test/healthspawn.ts)");
      for (let k = 0; k < 120; k++) {
        const st = game.state();
        if (st.mode === "play" && !st.loading) break;
        if (!st.loading) await game.press("a");
        await game.frames(1.5 * SEC);
      }
      const others: string[] = [];
      damaged.on((e) => { log.info(`[health] damaged ${e.type} for ${e.amount}, ${e.life} left, by ${e.sourceKind}`); if (!isFoe(e.type)) others.push(e.type); });
      const numberOver = (type: string) => lines(game, new RegExp(`^damage numbers: \\d+ over ${type}`)).length;
      // (the buttons, each pressed once at the Deku Baba and pictured as Link moves: which one swings his sword, and
      //  whether its hit shows a number; the hits the drive asks for come through the game's damage path, healthspawn.ts)
      await game.waitFor(() => has(game, /^healthspawn: buttons now/), 90 * SEC);
      for (const btn of ["x", "y", "b", "zr"] as const) {
        const before = numberOver("Enemy_Dekubaba");
        await game.press(btn);
        await game.frames(6);
        log.info(`w2d: SHOT h-press-${btn}`);
        await game.frames(64);
        log.info(`[health] pressed ${btn}: ${numberOver("Enemy_Dekubaba") > before ? "a hit (its number)" : "no hit"}`);
      }
      await game.waitFor(() => has(game, /^healthspawn: end/), 90 * SEC);
      await game.frames(SEC);
      log.info(`[health] other things damaged: ${others.join(", ") || "none"}`);
      assert.ok(numberOver("Enemy_Dekubaba") > 0, "a number over the Deku Baba: " + lines(game, /^(healthspawn|\[health\] damaged)/).join(" | "));
      assert.ok(has(game, /^health bars: a bar over Enemy_Dekubaba/), "its bar: " + lines(game, /^health bars:/).join(" | "));
      assert.ok(has(game, /^damage numbers: \d+ over Enemy_Dekubaba \(defeated\)/), "the defeating hit's number");
      const named = lines(game, /^(health bars|damage numbers):/).filter((l) => /Obj_|WallCrack/.test(l));
      assert.deepEqual(named, [], "no bar or number for a pot or a rock");
    },
  },
} satisfies Tests;
