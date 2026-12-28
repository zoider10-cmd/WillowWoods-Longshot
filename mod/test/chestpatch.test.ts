// The chests are declared as one placements patch a map file, not one change() a chest (2026-12-23: Longshot allows a
// mod 1,024 declarations, and a seed's chests were about 198 of them in about 64 map files). What the game is served
// stays the same: the ops are those Longshot writes for a change() (its actor's Gyaml, then each key of its Dynamic).

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { PARTS, chestsOf, fromParts } from "../src/plan.ts";
import { CHESTS_A_PATCH, type ChestChange, chestDeclarations, chestOps, chestPatches } from "../src/chestpatch.ts";
import { MAP_A, fixturePlacements, setUp } from "./main.test.ts";
import { countedAsDeclared, patched } from "./served.ts";

interface Op { readonly op: string; readonly hash: string; readonly path?: string; readonly value?: unknown }
interface Patch { readonly target?: string; readonly description?: string; readonly placements?: readonly Op[] }

export default {
  "chests: a change's ops are those Longshot writes for change(): the actor, then each param, the files and chests in order": (_game, assert) => {
    const A = "Banc/A/A_Child_Dynamic.bcett.byml.zs", B = "Banc/B/B_Adult_Static.bcett.byml.zs";
    const changes: ChestChange[] = [
      { file: A, placement: "00000000000000a1", params: { Drop__DropActor: "Item_One" }, actor: "Obj_TBox_A_02" },
      { file: B, placement: "00000000000000b1", params: { Drop__DropActor: "Item_Two" } },
      { file: A, placement: "00000000000000a2", actor: "Obj_TBox_A_01" },
    ];
    assert.deepEqual(chestPatches(changes), [
      { target: A, description: "Willow Woods: the chests of A_Child_Dynamic", placements: [
        { op: "set", hash: "0x00000000000000a1", path: "Gyaml", value: "Obj_TBox_A_02" },
        { op: "set", hash: "0x00000000000000a1", path: "Dynamic/Drop__DropActor", value: "Item_One" },
        { op: "set", hash: "0x00000000000000a2", path: "Gyaml", value: "Obj_TBox_A_01" }] },
      { target: B, description: "Willow Woods: the chests of B_Adult_Static", placements: [
        { op: "set", hash: "0x00000000000000b1", path: "Dynamic/Drop__DropActor", value: "Item_Two" }] },
    ]);
    assert.equal(chestDeclarations([[0, "a1"], [1, "b1"], [0, "a2"]], [A, B]), 2, "one a file");
    assert.equal(chestDeclarations([[0, "a1"], [1, "b1"], [2, "a2"]], [A, B, A]), 2, "by the file's name, as the patches are");
    assert.equal(chestDeclarations([], []), 0);
    // (a chest that changes nothing: refused by name, as change() refused it)
    assert.throws(() => chestPatches([{ file: A, placement: "00000000000000a9" }]), /00000000000000a9 in Banc\/A\/A_Child_Dynamic/);
  },

  "chests: a map file with more chests than a patch holds gets a second patch, counted; a patch stays far under Longshot's 64 KiB a declaration": (_game, assert) => {
    const file = "Banc/Big/Big_Child_Dynamic.bcett.byml.zs";
    const name = "Obj_M8065adcf_" + "x".repeat(49);   // (63 bytes: the longest game name)
    const many: ChestChange[] = Array.from({ length: CHESTS_A_PATCH * 2 + 1 }, (_, k) =>
      ({ file, placement: k.toString(16).padStart(16, "0"), params: { Drop__DropActor: name }, actor: name }));
    const patches = chestPatches(many);
    assert.equal(patches.length, 3);
    assert.equal(chestDeclarations(many.map(() => [0]), [file]), 3, "the count is the patches made");
    assert.deepEqual(patches.flatMap((p) => p.placements), many.flatMap(chestOps), "no op lost or moved");
    const largest = Math.max(...patches.map((p) => JSON.stringify(p).length));
    assert.ok(largest < 65536 / 2, `the largest patch is ${largest} bytes as JSON`);
  },

  "chests: the content module declares one placements patch a map file, and no change() a chest": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      const parts: string[] = [];
      for (let k = 0; k < PARTS; k++) parts.push(String(game.setting(`plan${k}`) ?? ""));
      const plan = fromParts(parts);
      assert.ok(plan && plan.c.length > 0, "the stand-in's plan");
      // (the content module declares the kept plan at the next start)
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      assert.ok(game.logs.some((l) => l.text.startsWith("content: seed")), "the seed declared");
      const chests = chestsOf(plan!);
      const files = [...new Set(chests.map((c) => c.file))];
      assert.ok(chests.length > files.length, `several chests share a map file (${chests.length} chests, ${files.length} files)`);
      const ids = new Set(chests.map((c) => `0x${c.id}`));
      const changes = (game.content?.results ?? []).filter((r) => r.kind === "change" && ids.has(r.name));
      log.info(`[measure] ${chests.length} chests in ${files.length} map files: ${changes.length} change() declarations of them, ` +
        `${game.content?.results.length} declarations in all`);
      assert.equal(changes.length, 0, "no chest is a declaration of its own");
      const patches = (Object.values(game.content?.outputs ?? {}) as (string | Patch)[])
        .filter((o): o is Patch => typeof o === "object" && (o.placements ?? []).some((op) => ids.has(op.hash)));
      assert.deepEqual(patches.map((p) => p.target).sort(), [...files].sort(), "one patch a map file, each file once");
      for (const p of patches) {
        const mine = chests.filter((c) => c.file === p.target);
        assert.deepEqual([...new Set(p.placements!.map((op) => op.hash))], mine.map((c) => `0x${c.id}`), `${p.target}: each of its chests, in the plan's order`);
        assert.match(p.description ?? "", /chests of /, "the patch says what it is");
        for (const op of p.placements!) assert.ok(op.op === "set" && (op.path === "Gyaml" || op.path === "Dynamic/Drop__DropActor"), `${op.hash}: ${op.path}`);
      }
    },
  },

  // One op that does not apply is left out of its patch by Longshot and the rest of the patch stands (docs/modding/
  // content.md, "Typed patches"), so a chest can be wrong inside a file's one declaration: the entry's check reads each
  // chest back by itself, counts it and names it and its map.
  "chests: one chest left out of its map file's patch is counted and named by the start-up check, the others of the file are not": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      const parts: string[] = [];
      for (let k = 0; k < PARTS; k++) parts.push(String(game.setting(`plan${k}`) ?? ""));
      const plan = fromParts(parts)!;
      const chests = chestsOf(plan);
      const again = async (): Promise<string[]> => {
        game.fresh();
        for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
        const from = game.logs.length;
        await game.frames(1);
        await game.waitFor(() => game.logs.slice(from).some((l) => l.text.startsWith("check:")), 300);
        return game.logs.slice(from).map((l) => l.text);
      };
      await again();   // (the patches are known once the content module has run)
      const fixture = fixturePlacements();
      const whole = patched(game, fixture);
      assert.deepEqual(whole.left, [], "every op applies to the fixture");
      game.contentData({ placements: whole.placements as never });
      const good = await again();
      const n = chests.length;
      assert.ok(good.some((t) => t.startsWith("check:") && t.includes(`chests in the game: ${n} of ${n} as the seed says`)), good.filter((t) => t.startsWith("check:")).join(" | "));
      assert.deepEqual(good.filter((t) => t.startsWith("mismatch:")), [], "served whole: no chest differs");
      // (the game's own placement put back for one chest of a file that has others: its op was left out)
      const bad = chests.find((c) => chests.filter((o) => o.file === c.file).length > 1 && c.item !== c.own)!;
      assert.ok(bad, "a chest that shares its file and whose item the seed moved");
      const broken = Object.fromEntries(Object.entries(whole.placements).map(([map, rows]) =>
        [map, rows.map((r) => (r.id === bad.id && r.file === bad.file ? fixture[map as keyof typeof fixture].find((f) => f.id === r.id)! : r))]));
      game.contentData({ placements: broken as never });
      const told = await again();
      assert.ok(told.some((t) => t.startsWith("check:") && t.includes(`chests in the game: ${n - 1} of ${n} as the seed says`)), told.filter((t) => t.startsWith("check:")).join(" | "));
      const named = told.filter((t) => t.startsWith("mismatch:"));
      assert.equal(named.length, 1, named.join(" | "));
      assert.ok(named[0].includes(bad.id) && named[0].includes(bad.file), `the chest and its map named: ${named[0]}`);
      log.info(`[measure] ${named[0]}`);
      // (a chest that gives a second thing when Link owns what it asks for, bug 785: both are read back. One that
      //  keeps its own item is not in the plan: tools/chest_standin_check.mjs)
      for (const [second, is, why] of [["the same", n, "both contents the seed's item"], ["Item_StandIn", n - 1, "the second still the game's"]] as const) {
        const asks = Object.fromEntries(Object.entries(whole.placements).map(([map, rows]) => [map, rows.map((r) => (r.file !== bad.file || r.id !== bad.id ? r
          : { ...r, params: { ...r.params, Drop__CheckActor: "Item_Asked", Drop__DropActor_Substitute: second === "the same" ? r.params!.Drop__DropActor : second } }))]));
        game.contentData({ placements: asks as never });
        const said = await again();
        assert.ok(said.some((t) => t.startsWith("check:") && t.includes(`chests in the game: ${is} of ${n} as the seed says`)), `${why}: ` + said.filter((t) => t.startsWith("check:")).join(" | "));
        const wrong = said.filter((t) => t.startsWith("mismatch:"));
        assert.equal(wrong.length, n - is, wrong.join(" | "));
        if (wrong.length) assert.ok(wrong[0].includes(bad.id) && wrong[0].includes("Item_StandIn"), wrong[0]);
      }
    },
  },
} satisfies Tests;
