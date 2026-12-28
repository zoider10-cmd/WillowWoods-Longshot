// The mod's own count of its declarations (src/plan.ts declarations) against what the content module really declares.
// Longshot refuses a mod's content past 1,024 declarations, so a count that says fewer than are made lets a seed through
// that the game then refuses whole; one that says more leaves hints out for nothing. The fake game lists every
// declaration (game.content.results), as Longshot counts them.

import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { LONGSHOT_WITH_3801, type LongshotSince } from "../src/longshotneed.ts";
import { MAX_DECLARATIONS, MORE_DECLARATIONS, PARTS, type Plan, declarationLimit, declarations, fromParts, hintsRoom, seedDeclarations, toParts } from "../src/plan.ts";
import { MAP_A, setUp } from "./main.test.ts";
import { countedAsDeclared } from "./served.ts";

/** The stand-in's plan of the fixture (5 chests in 2 map files), made by a first start. */
export async function standIn(game: FakeGame): Promise<Plan> {
  setUp(game, 5);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  const parts: string[] = [];
  for (let k = 0; k < PARTS; k++) parts.push(String(game.setting(`plan${k}`) ?? ""));
  const plan = fromParts(parts);
  if (!plan) throw new Error("the stand-in's plan");
  return plan;
}

/** How many declarations the content module makes of a plan at the next start (every one, as Longshot counts them). */
export async function declaredOf(game: FakeGame, plan: Plan): Promise<number> {
  const parts = toParts(plan);
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
  await game.frames(1);
  if (game.content?.error) throw new Error(`the content module failed: ${game.content.error}`);
  if (!game.logs.some((l) => l.text.startsWith("content: seed"))) throw new Error(`the content module declared no seed: ${game.logs.map((l) => l.text).filter((t) => t.startsWith("content")).join(" | ")}`);
  return game.content!.results.length;
}

export default {
  // The entry says whether a seed fits Longshot's 1,024; the content module gives the hints the room that is left. Each
  // carried a leftover of its own (3 and 2: Epona's alias and Dampe's race's two flags, counted by fixDeclarations and
  // declarationParts since), so they disagreed at the limit and both refused what the game takes.
  "declarations: the entry's count of a seed is its parts' sum, and the hints fit the content module's room exactly when the seed fits": (_game, assert) => {
    assert.equal(seedDeclarations(700, 47, 51), 798, "the plan's, the hints' and the map fixes': nothing beside them");
    for (const most of [MAX_DECLARATIONS, MORE_DECLARATIONS])
      for (const [plan, fixes] of [[700, 51], [960, 29], [0, 0]] as const)
        for (let hints = most - plan - fixes - 5; hints <= most - plan - fixes + 5; hints++)
          assert.equal(seedDeclarations(plan, hints, fixes) <= most, hints <= hintsRoom(plan, fixes, most),
            `${plan} + ${hints} hints + ${fixes} of ${most}: the entry ${seedDeclarations(plan, hints, fixes)}, the content module's room ${hintsRoom(plan, fixes, most)}`);
  },

  // Longshot #3801 raised its limit from 1,024 to 4,096, and nothing but the Longshot's own name says so. A limit taken
  // too high makes a seed the game refuses whole; one too low is what every seed had before. So 4,096 is for a name
  // known to have it alone, and every name that does not say (a build of a checkout, the fake game's) keeps 1,024.
  "declarations: 4,096 on a Longshot known to take them, 1,024 on an older one and on every name that does not say": (_game, assert) => {
    const since: LongshotSince = { nightly: 2000, release: [4, 5] };
    for (const name of ["nightly-2000-0e5fdd4a", "nightly-2001-0e5fdd4a", "nightly-12000-0e5fdd4a", "nightly-2000-0e5fdd4a-dirty", "nightly-2000-0e5fdd4a (source 1a2b3c4d)",
      "4.5.0", "v4.5.0", "4.5.1", "4.10.0", "5.0.0", "v12.0.1"])
      assert.equal(declarationLimit(name, since), 4096, name);
    for (const name of ["nightly-1999-0e5fdd4a", "nightly-1859-38a2af96", "nightly-1999-0e5fdd4a-dirty", "4.4.0", "v4.4.9", "3.9.0", "0.0.0", "1.0.0", "2.9.0",
      "v4.5.0-2-g7ca4de6bd", "v4.5.0-rc.1", "nightly-2000", "nightly-x-1", "stub", "unknown", "", undefined as unknown as string])
      assert.equal(declarationLimit(name, since), 1024, String(name));
    // (the nightly known, the release not yet: a release keeps 1,024 until it is)
    assert.equal(declarationLimit("nightly-2000-0e5fdd4a", { nightly: 2000, release: null }), 4096);
    for (const name of ["4.4.0", "4.5.0", "9.0.0"]) assert.equal(declarationLimit(name, { nightly: 2000, release: null }), 1024, name);
    // (none known: off, every Longshot as before)
    for (const name of ["nightly-1859-38a2af96", "nightly-999999-0e5fdd4a", "4.4.0", "99.0.0", "0.0.0", ""]) assert.equal(declarationLimit(name, null), 1024, name);
    assert.equal(MAX_DECLARATIONS, 1024);
    assert.equal(MORE_DECLARATIONS, 4096);
  },

  // The one line to set is src/longshotneed.ts LONGSHOT_WITH_3801. While it is null both starts below say 1,024; once it
  // is set, the second says 4,096 by itself. What cannot be seen here while it is null (that the content module asks at
  // all) is tools/declaration_limit_check.mjs: the same module with that line set.
  "declarations: the content module counts a seed against the running Longshot's own limit": {
    fake: true, run: async (game, assert) => {
      const plan = await standIn(game), n = LONGSHOT_WITH_3801?.nightly ?? 999999;
      for (const [name, most] of [[`nightly-${n - 1}-0e5fdd4a`, 1024], [`nightly-${n}-0e5fdd4a`, LONGSHOT_WITH_3801 ? 4096 : 1024]] as const) {
        const parts = toParts(plan);
        game.fresh();
        game.setVersion({ longshot: name }); game.setSetting("saveFolderTest", "none");
        for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
        await game.frames(1);
        const line = countedAsDeclared(game, assert);
        assert.ok(line.includes(`declarations counted of Longshot's ${most}:`), `${name}: ${line}`);
      }
    },
  },

  "declarations: a plan's chests are counted as they are declared, a map file each": {
    fake: true, run: async (game, assert) => {
      const plan = await standIn(game);
      const files = new Map<number, number>();
      for (const [f] of plan.c) files.set(f, (files.get(f) ?? 0) + 1);
      const shared = [...files].find(([, n]) => n > 1)?.[0];
      assert.ok(shared !== undefined && files.size > 1, "a map file with several chests, and another");
      const all = await declaredOf(game, plan);
      // (one chest fewer in a file that keeps others: the same declarations)
      const k = plan.c.findIndex(([f]) => f === shared);
      const one = { ...plan, c: plan.c.filter((_, i) => i !== k) };
      // (a whole file's chests fewer: one declaration fewer)
      const file = { ...plan, c: plan.c.filter(([f]) => f !== shared) };
      for (const [name, p] of [["one chest fewer", one], ["a file's chests fewer", file]] as const) {
        const made = await declaredOf(game, p);
        assert.equal(declarations(plan) - declarations(p), all - made, `${name}: counted ${declarations(plan) - declarations(p)} fewer, declared ${all - made} fewer`);
      }
      assert.equal(all - await declaredOf(game, one), 0, "a chest beside others of its map file: no declaration of its own");
      countedAsDeclared(game, assert);
      assert.equal(all - await declaredOf(game, file), 1, "a map file's chests: one declaration");
    },
  },

  // Longshot counts every modelOf() call (api/services/content.rs model_of declares one each time), and an item copy,
  // a pick-up and a look each named its model with a call of its own that the plan's count left out.
  "declarations: two item copies showing one game model are counted as they are declared (every modelOf() is a declaration)": {
    fake: true, run: async (game, assert) => {
      const plan = await standIn(game);
      const copy = (id: string, item: string, model: string) => ({ id, item, from: "Obj_Rupee_Blue", model, components: {} });
      const none = await declaredOf(game, plan);
      for (const [name, cp] of [
        ["one copy", [copy("CountOne", "Item_TestOne", "Obj_Rupee_Blue")]],
        ["two copies of one model", [copy("CountOne", "Item_TestOne", "Obj_Rupee_Blue"), copy("CountTwo", "Item_TestTwo", "Obj_Rupee_Blue")]],
        ["two copies of two models", [copy("CountOne", "Item_TestOne", "Obj_Rupee_Blue"), copy("CountTwo", "Item_TestTwo", "Obj_Rupee_Red")]],
      ] as const) {
        const p = { ...plan, cp: [...cp] };
        const made = await declaredOf(game, p);
        assert.equal(declarations(p) - declarations(plan), made - none, `${name}: counted ${declarations(p) - declarations(plan)} more, declared ${made - none} more`);
        log.info(`[measure] ${name}: ${countedAsDeclared(game, assert)}`);
      }
    },
  },
} satisfies Tests;
