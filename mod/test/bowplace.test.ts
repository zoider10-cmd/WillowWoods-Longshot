// Bug 1055 (seen in the game, 2026-12-25 and 12-26): a child who finds the Bow or a magic arrow first has it on the button,
// and the Deku Stick he gets after it does nothing until the next map. Link keeps the weapon of kind Bow in a place of its
// own, and what is made for that place is a line of his list of held things (ActorHolderParam): the child's list has the
// Slingshot's line and none for the Bow, the adult's has the Bow's.
//
// That the place waits for a line that is not there is a guess from the game's files. What is asked here is what needs no
// game: the content module declares the one line missing, the adult's own, and nothing else of either list; it comes last
// and in the room the seed leaves; without a seed there is none. The lists are made up (the names are the game's, read
// there); the player's own file is asked by tools/test_bow_place.py. One the game refuses, and the seed's other
// declarations call for call: tools/declaration_limit_check.mjs. Whether the stick then swings, only the game shows.
import type { FakeGame, Tests } from "longshot/testing";
import PREPARED from "../data/fixes.json" with { type: "json" };
import { FP } from "../src/fp.ts";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { MAX_DECLARATIONS, PARTS, PlanBuilder, declarations, toParts, type Plan } from "../src/plan.ts";
import { texts } from "./main.test.ts";
import { countedAsDeclared } from "./served.ts";

const listOf = (who: string): string => `Component/ActorHolderParam/${who}.game__component__ActorHolderParam.bgyml`;
const CHILD = listOf("Player_Child"), LINES = "ActorHoldSettings", BOW = "Weapon_Range_Bow", SLINGSHOT = "Weapon_Range_SlingShot";
type Line = { Actor: string; [field: string]: unknown };
type Held = { $parent: string; ActorHoldSettings: Record<string, Line> };
const line = (actor: string, more: object = {}): Line => ({ Actor: `Work/Actor/${actor}.engine__actor__ActorParam.gyml`, ...more });
const bowKind = { IsAutoRecreate: false, IsEnableSleepDeleteWithHolder: true, ResidentTypeIfAlsoHolder: 7 };
const child = (): Held => ({ $parent: "both", [LINES]: { Item_DekuStick: line("Weapon_DekuStick", { IsAutoRecreate: true, MaxActors: 1 }), [SLINGSHOT]: line(SLINGSHOT, bowKind) } });
const ADULTS_BOW = line(BOW, bowKind);

type Op = { op: string; path: string; from?: string; value?: unknown; set?: Record<string, unknown> };
type Patch = { target?: string; description?: string; ops?: Op[] };
const numbered = (game: FakeGame): [number, Patch][] => Object.entries(game.content?.outputs ?? {}).flatMap(([path, v]) => {
  const n = /^patches\/patch-(\d+)\.json$/.exec(path);
  return n ? [[Number(n[1]), (typeof v === "string" ? JSON.parse(v) : v) as Patch] as [number, Patch]] : [];
}).sort(([a], [b]) => a - b);
const ours = (game: FakeGame): Patch[] => numbered(game).map(([, p]) => p).filter((p) => p.target === CHILD);
/** The list with the ops laid as Longshot lays them (an `add` of a copy, its fields set); any other op is not known here. */
function laid(list: Held, patches: readonly Patch[]): Held {
  const out = JSON.parse(JSON.stringify(list)) as Held, at = (path: string): [Record<string, Line>, string] => {
    const [top, key, ...rest] = path.split("/");
    if (top !== LINES || !key || rest.length) throw new Error(`a path not known here: ${path}`);
    return [out[LINES], key];
  };
  for (const p of patches) for (const op of p.ops ?? []) {
    if (op.op !== "add" || !op.from || "value" in op) throw new Error(`an op not known here: ${JSON.stringify(op)}`);
    const [lines, key] = at(op.path), [, from] = at(op.from);
    if (key in lines || !(from in lines)) throw new Error(`Longshot leaves it out: ${JSON.stringify(op)}`);
    const copy = { ...lines[from] };
    for (const [field, value] of Object.entries(op.set ?? {})) { if (!(field in copy)) throw new Error(`a field the line has not: ${field}`); copy[field] = value; }
    lines[key] = copy;
  }
  return out;
}

const FILE = "Banc/InsideTheDekuTree/InsideTheDekuTree_Boss_Dynamic.bcett.byml.zs";
/** A seed of one chest and `count` item copies, each a declaration (the first two: they share a model). */
function seed(count = 0): Plan {
  const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "bow place test");
  pb.fp = FP;
  pb.chest(FILE, "8".padStart(16, "0"), "Weapon_Range_Bow", "Obj_Rupee_Blue");
  for (let k = 0; k < count; k++) pb.cp.push({ id: `Pad${k}`, item: `Item_Pad${k}`, from: "Obj_Rupee_Blue", model: "Obj_Rupee_Blue", components: {} });
  return pb.build();
}
const started = new WeakSet<FakeGame>();
async function content(game: FakeGame, plan: Plan | null): Promise<void> {
  if (!started.has(game)) { game.setSetting("seed", 5); await game.start(); started.add(game); }
  const parts = plan ? toParts(plan) : null;
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts ? parts[k] : k ? "" : "none");
  await game.frames(1);
  if (game.content?.error) throw new Error(`the content module failed: ${game.content.error}`);
}

export default {
  "bow place: with a seed the child's list of held things has the adult's line of the Bow too, and is otherwise as it was (bug 1055)": {
    fake: true, run: async (game, assert) => {
      await content(game, seed());
      assert.deepEqual(game.content?.problems ?? [], []);
      const now = laid(child(), ours(game));
      assert.ok(now[LINES][BOW], `the child's list has ${Object.keys(now[LINES]).join(", ")}: no line for the Bow on his button`);
      assert.deepEqual(now[LINES][BOW], ADULTS_BOW, "the line is the adult's own, field for field");
      const { [BOW]: _bow, ...rest } = now[LINES];
      assert.deepEqual({ ...now, [LINES]: rest }, child(), "nothing else of the list");
      assert.equal(ours(game).length, 1, "one declaration");
      countedAsDeclared(game, assert);
    },
  },
  "bow place: it is the last patch, and nothing else of ours, declared or prepared, is of a list of held things or of either Link's own files (bug 1055)": {
    fake: true, run: async (game, assert) => {
      await content(game, seed());
      const all = numbered(game).map(([, p]) => p);
      // (one more after it, the voiced scenes' of a file of its own, which by the same rule moves no number either: src/videos.ts)
      assert.equal(all.pop()?.target, "Event/EventFlow/Meet_DekuTree.bfevfl.zs");
      assert.equal(all.at(-1)?.target, CHILD, "the last: no other patch's number moves for it");
      const links = (s: string): boolean => /ActorHolderParam|Pack\/Actor\/Player_/.test(s);
      // (plan.json is Longshot's own list of all that was declared)
      const of = Object.entries(game.content?.outputs ?? {}).filter(([path, v]) => path !== "plan.json" && (links(path) || links(JSON.stringify(v)))).map(([path]) => path);
      assert.deepEqual(of, [`patches/patch-${numbered(game).at(-2)![0]}.json`], "declared");
      // (an asset patch of the pack and a patch of a file in it would be two makers of one file)
      assert.deepEqual(Object.keys((PREPARED as { assets?: object } | null)?.assets ?? {}).filter(links), [], "prepared");
    },
  },
  "bow place: with no seed, or one that is not in force, the list is the game's own (bug 1055)": {
    fake: true, run: async (game, assert) => {
      await content(game, seed());
      assert.equal(ours(game).length, 1, "with a seed there is one: else this shows nothing");
      await content(game, null);
      assert.equal(texts(game, "content: no seed yet").length, 1);
      assert.equal(JSON.stringify(game.content?.outputs ?? {}).includes("ActorHolderParam"), false, "no seed");
      await content(game, { ...seed(), fp: "another" } as Plan);
      assert.equal(texts(game, "content: seed 5 was made from other game files or data").length, 1);
      assert.equal(JSON.stringify(game.content?.outputs ?? {}).includes("ActorHolderParam"), false, "a seed refused");
    },
  },
  "bow place: it takes the last of the room a seed leaves and none of the seed's own (bug 1055)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await content(game, seed(2));
      const fixes = Number(/ map fixes (\d+)/.exec(countedAsDeclared(game, assert))?.[1] ?? 0);
      const spare = MAX_DECLARATIONS - declarations(seed(2)) - fixes;
      // The Bow gets the first spare slot, then the voiced scene and finally the stick drop.
      for (const [left, voiced, sticks] of [[0, 0, 0], [1, 0, 0], [2, 1, 0], [3, 1, 1]] as const) {
        const plan = seed(2 + spare - left);
        assert.equal(declarations(plan) + fixes, MAX_DECLARATIONS - left, "the seed's own");
        await content(game, plan);
        assert.equal(texts(game, "content: seed 5 ").length, 1, `room for ${left}: the seed is declared`);
        assert.equal(Number(/^content: (\d+) /.exec(countedAsDeclared(game, assert))?.[1]), MAX_DECLARATIONS - left + (left ? 1 : 0) + voiced + sticks, `room for ${left}: the Bow's place first, then the voiced scene's`);
        assert.deepEqual([ours(game).length, texts(game, "content: the child's Bow place: left as it is").length], left ? [1, 0] : [0, 1], `room for ${left}`);
      }
    },
  },
} satisfies Tests;
