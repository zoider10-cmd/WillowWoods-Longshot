// A stored seed that needs more declarations than the running Longshot takes (Longshot #3801: 4,096 since, 1,024 before):
// made on a newer Longshot, then started on an older one. The content module refuses it whole, or leaves its hints out,
// and can only say so in the log; the entry holds play, and says which nightly the seed needs where that is known and
// all it needs, else the words of a seed that is not in the game as it was made.
// The stored seed stays: with a Longshot that takes it, the same seed goes on.

import { HELD_BY } from "./seedinforce.ts";
import type { FakeGame, Tests } from "longshot/testing";
import { LONGSHOT_WITH_3801, OLDEST_NIGHTLY, type LongshotSince } from "../src/longshotneed.ts";
import { MAX_DECLARATIONS, PARTS, type Plan, declarations, seedNeedsLongshot, toParts } from "../src/plan.ts";
import { encodeTexts, packTexts, textDeclarations } from "../src/texts.ts";
import { HELD, HOLD_WHAT } from "../src/titleseed.ts";
import { newlyLost } from "./noticefit.ts";
import { standIn } from "./declcount.test.ts";
import { MAP_A, setUp, texts } from "./main.test.ts";

/** a Longshot the mod takes (longshotneed.ts) that is not known to take 4,096: the nightly players run, until LONGSHOT_WITH_3801
 *  is set (it has the change), then a release, which is not known to have it before that line names one */
const OLD = LONGSHOT_WITH_3801 === null ? "nightly-1992-d7684033" : "v4.4.0";
const NOT_AS_MADE = "told the player: The seed is not in the game as it was made (chests ";
// (approved 2026-12-23)
const NEEDS = (nightly: number): string => `This seed needs Longshot nightly-${nightly} or newer.`;
const UPDATE = "update Longshot in the launcher, or turn the mod off.";
/** a build of a checkout: its name does not say which Longshot it is, so nothing is claimed of it */
const UNNAMED = "v4.3.0-2-g7ca4de6bd";
const LABEL = "GOSSIP_TestA_01";

/** The stand-in's plan with item copies added until it and this PC's map fixes are `n` declarations, and the hints of
 *  one stone (three declarations: its line, the stones' flow's flag and patch). */
async function sized(game: FakeGame, n: number): Promise<Plan> {
  const plan = await standIn(game);
  game.fresh();
  setUp(game, 5);
  toParts(plan).forEach((p, k) => game.setSetting(`plan${k}`, p));
  await game.frames(1);
  const fixes = Number(/ map fixes (\d+)/.exec(texts(game, "content: ").findLast((t) => t.includes("declarations counted")) ?? "")?.[1] ?? 0);
  const copy = (k: number) => ({ id: `Pad${k}`, item: `Item_Pad${k}`, from: "Obj_Rupee_Blue", model: "Obj_Rupee_Blue", components: {} });
  const tx = encodeTexts(packTexts({ stones: [[LABEL, "a hint"]], house: null }, new Map([["USen", new Map([[LABEL, "{tag:1.0}a line"]])]]), new Map()));
  const pads = (count: number): Plan => ({ ...plan, cp: [...plan.cp, ...Array.from({ length: count }, (_, k) => copy(k))], tx }) as Plan;
  const made = pads(n - declarations(pads(1)) - fixes + 1);
  if (declarations(made) + fixes !== n || textDeclarations(made) !== 3) throw new Error(`${declarations(made)} + ${fixes} + ${textDeclarations(made)}`);
  return made;
}

/** A start on this Longshot with the plan stored, a save loaded, until the entry's word on the seed: how many frames that
 *  took. `trust`: the tests' own (the fake game serves no content, so without it every seed is held at the last). */
async function startOn(game: FakeGame, longshot: string, parts: readonly string[], trust = true): Promise<number> {
  game.fresh();
  setUp(game, 5);
  game.setSetting("trust", trust);
  game.setVersion({ longshot });
  game.setSetting("saveFolderTest", "none");
  parts.forEach((p, k) => game.setSetting(`plan${k}`, p));
  await game.frames(1);
  game.enterMap(MAP_A);
  let n = 0;
  while (n < 3000 && !game.logs.some((l) => l.text.startsWith(NOT_AS_MADE) || l.text.startsWith("told the player: This seed needs") || l.text.includes("; played anyway (trust"))) { await game.frames(1); n++; }
  await game.frames(HELD_BY);
  return n;
}
const stored = (game: FakeGame): string[] => Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? ""));
const said = (game: FakeGame): string => game.logs.map((l) => l.text.slice(0, 200)).filter((t) => /^(content|check:|seed|told|play|new seed|no seed|mismatch)/.test(t)).slice(-18).join("\n");

function held(game: FakeGame, assert: Parameters<Extract<Tests[string], (...a: never[]) => unknown>>[1], parts: readonly string[], why: string, longshot = OLD): void {
  const newer = LONGSHOT_WITH_3801 !== null && longshot !== UNNAMED;
  assert.equal(game.paused, true, `${why}: play is held\n${said(game)}`);
  assert.equal(texts(game, NOT_AS_MADE).length, newer ? 0 : 1, `${why}: the player is told\n${said(game)}`);
  assert.deepEqual(texts(game, "told the player: This seed needs"), newer ? ["told the player: " + NEEDS(LONGSHOT_WITH_3801!.nightly)] : [], `${why}: which nightly`);
  assert.deepEqual(texts(game, "told the player: " + HELD), ["told the player: " + HELD + (newer ? UPDATE : HOLD_WHAT)], `${why}: and what to do`);
  assert.deepEqual(game.logs.filter((l) => /played anyway|^new seed:|put away/.test(l.text)).map((l) => l.text), [], `${why}: neither played nor made again`);
  assert.deepEqual(stored(game), [...parts], `${why}: the stored seed stays`);
  assert.deepEqual(game.faults, []);
}

export default {
  "a stored seed past 1,024 declarations names the nightly it needs only where a newer Longshot is known to be all it needs": (_game, assert) => {
    for (const since of [{ nightly: 2000, release: null }, { nightly: 2345, release: [4, 5] }] as LongshotSince[]) {
      for (const name of [OLD, "nightly-1999-0e5fdd4a", "nightly-1999-0e5fdd4a-dirty", "4.4.0", "v4.4.9"])
        for (const n of [1025, 1224, 4096]) assert.equal(seedNeedsLongshot(n, name, since), NEEDS(since.nightly), `${n} on ${name}`);
      // (it fits 1,024: something else is wrong; past 4,096: no Longshot takes it)
      for (const n of [0, 700, 1024, 4097, 9000]) assert.equal(seedNeedsLongshot(n, OLD, since), null, `${n}`);
      // (a Longshot that takes 4,096, and names that do not say)
      for (const name of [`nightly-${since.nightly}-0e5fdd4a`, "nightly-9999-0e5fdd4a", UNNAMED, "0.0.0", "unknown", ""])
        assert.equal(seedNeedsLongshot(1224, name, since), null, name);
    }
    assert.equal(seedNeedsLongshot(1224, "4.5.0", { nightly: 2345, release: [4, 5] }), null, "a release that has it");
    assert.equal(seedNeedsLongshot(1224, OLD, null), null, "no Longshot known to take more: today's words");
    if (!LONGSHOT_WITH_3801) assert.equal(seedNeedsLongshot(1224, OLD), null, "and that is how it is now");
    assert.equal(newlyLost(HELD + UPDATE), "", "whole in one notice");
  },

  "a stored seed of more declarations than this Longshot takes: refused by the content module, play is held and the seed stays": {
    fake: true, run: async (game, assert) => {
      const parts = toParts(await sized(game, MAX_DECLARATIONS + 200));
      const n = await startOn(game, OLD, parts, false);
      assert.equal(texts(game, "content: the seed needs 1224 declarations, more than Longshot's 1024: nothing changed").length, 1, said(game));
      held(game, assert, parts, "refused whole");
      assert.equal(texts(game, `seed 5 not in force: it needs 1227 declarations, more than Longshot's 1024 (${OLD})`).length, 1, said(game));
      // (known at the start: held once the chests are counted, not after every file of the map fixes was read back)
      assert.ok(n <= 10, `play went on for ${n} frames in a game without the seed`);
      await startOn(game, UNNAMED, parts, false);
      held(game, assert, parts, "refused whole, a Longshot whose name does not say", UNNAMED);
    },
  },

  "a stored seed whose hints alone are past what this Longshot takes: they are left out, so play is held and the seed stays": {
    fake: true, run: async (game, assert) => {
      const parts = toParts(await sized(game, MAX_DECLARATIONS - 1));
      await startOn(game, OLD, parts);
      assert.equal(texts(game, "content: the hints' 3 declarations are more than Longshot's cap leaves (1): not declared").length, 1, said(game));
      held(game, assert, parts, "the hints left out");
      // (a start on a Longshot that takes it: the same seed, whole. Asked once one is known: longshotneed.ts)
      if (LONGSHOT_WITH_3801) {
        await startOn(game, `nightly-${Math.max(LONGSHOT_WITH_3801.nightly, OLDEST_NIGHTLY)}-0e5fdd4a`, stored(game));
        assert.deepEqual([game.paused, texts(game, NOT_AS_MADE).length], [false, 0], said(game));
      }
    },
  },

  "a stored seed of just as many declarations as this Longshot takes, its hints with them, is played": {
    fake: true, run: async (game, assert) => {
      const parts = toParts(await sized(game, MAX_DECLARATIONS - 3));
      await startOn(game, OLD, parts);
      assert.equal(texts(game, "content: 1 hint texts declared").length, 1, said(game));
      assert.equal(texts(game, NOT_AS_MADE).length, 0, said(game));
      assert.equal(texts(game, "seed 5: ").filter((t) => t.includes("played anyway")).length, 1, said(game));
      assert.deepEqual(stored(game), [...parts]);
    },
  },
} satisfies Tests;
