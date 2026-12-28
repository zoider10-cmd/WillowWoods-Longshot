// Stage B's looks taken once per save (src/lookswap.ts): pure, with the game's side made up here.

import type { Tests, Assert, FakeGame } from "longshot/testing";
import { LOOK_REACH, LookTakes, PAY_AFTER, lookKey, lookPlaceOf, lookPlaces, readDone, type LookPlace } from "../src/lookswap.ts";
import log from "longshot/log";
import { lookId } from "../src/drops.ts";
import { MAP_A, setUp, texts } from "./main.test.ts";
import { keepSeed } from "./seedinforce.ts";
import { addPreparedPouch, canServe, restartServed } from "./servedgame.ts";

const PLACES: LookPlace[] = [
  { id: "88358af5b5300aa9", look: 4, folder: "HyruleField", at: [-157.2, 150.9, 266.4] },
  { id: "1111111111111111", look: 4, folder: "HyruleField", at: [100, 150, 100] },
  { id: "2222222222222222", look: 4, folder: "ZoraRiver", at: [-157.2, 150.9, 266.4] },
  { id: "f914fa367471a3e3", look: 1, folder: "InsideTheDekuTree", at: [17.3, 47, 67.6] },
];
const ITEMS = ["Item_A", "Item_Hookshot", "Item_C", "Item_D", "Item_Longshot"];
const near = (p: LookPlace, dx = 0.8): { x: number; y: number; z: number } => ({ x: p.at[0] + dx, y: p.at[1], z: p.at[2] });

/** The frames a take waits in play before it is paid (PAY_AFTER: the pouch's count shows a frame late, Longshot #3644). */
const settle = (t: LookTakes): void => { for (let k = 0; k < PAY_AFTER; k++) t.step(); };

function made(record: unknown = null) {
  const said: string[] = [], grants: [string, string][] = [], kept: string[][] = [], heals: string[] = [], removed: string[] = [];
  let store: unknown = record, despawnOk = false, held: number | null = null;
  const out: unknown[] = [];
  const takes = new LookTakes({
    seed: "6161", places: PLACES, items: ITEMS,
    load: () => store, keep: (v) => { kept.push(v); store = v; },
    grant: (item, key) => grants.push([item, key]),
    held: () => held, remove: (n) => { removed.push(n); return true; },
    despawn: (a) => { out.push(a); return despawnOk; },
    healGuard: (n) => heals.push(n), log: (x) => said.push(x),
  });
  return { takes, said, grants, kept, heals, removed, out, setDespawn: (v: boolean) => { despawnOk = v; }, setHeld: (v: number | null) => { held = v; },
    setStore: (v: unknown) => { store = v; } };
}

// Bug 716: a piece on the ground whose new look is not in the game keeps the game's own piece, and no part of the mod
// pays the seed's item there (swaps.ts leaves a look's place to pickswap.ts, which pays only our own look). So the
// start's check (src/main.ts dropsHeld) must hold the seed out of force, as it does for a Gold Skulltula. The entry's
// own verdict on a small plan served by test/servedgame.ts, with no `trust`. The fake game cannot hold the few prepared
// files past 1 MiB, so the entry names those too: what is asked here is what it says of the pieces beside them.

const FILE = "Banc/InsideTheDekuTree/InsideTheDekuTree_Boss_Dynamic.bcett.byml.zs";
const ONE = "00000000000000d1", TWO = "00000000000000d2", HAMMER = "Item_Hammer", GLASS = "Item_GlassTruth", REFUSED = "Item Not A Name";

/** The start's verdict on a seed of two pieces, each showing its item; `second`: the second one's item. */
async function verdict(game: FakeGame, second: string): Promise<{ line: string; count: string; told: string[]; looks: number[] }> {
  setUp(game, 716);
  addPreparedPouch(game);
  keepSeed(game, 716, (b) => {
    const file = b.file(FILE);
    b.dp = { s: [], k: [], l: [[0, b.item(HAMMER)], [0, b.item(second)]], c: [[file, ONE, 0], [file, TWO, 1]],
      w: [[ONE, 0, b.item(HAMMER), "InsideTheDekuTree", [5, 0, 0]], [TWO, 0, b.item(second), "InsideTheDekuTree", [9, 0, 0]]] } as never;
  });
  game.setSetting("trust", false);
  await game.start();
  await restartServed(game);
  game.enterMap(MAP_A);
  await game.waitFor(() => texts(game, "seed 716 not in force: ").length > 0, 3000);
  await game.frames(10);
  const declared = JSON.stringify(game.content?.outputs ?? {});
  const r = { line: texts(game, "seed 716 not in force: ")[0], count: texts(game, "drops check: ").filter((t) => t.includes("pieces show"))[0],
    told: texts(game, "told the player: The seed"), looks: [0, 1].filter((k) => declared.includes(`_${lookId(k)}"`)) };
  log.info(`[measure] ${JSON.stringify(r)}`);
  return r;
}

export default {
  "looks: a save with no note of what was paid from afar: a key Longshot knows costs the take nothing, the next one is asked": (_game, assert) => {
    const known = new Set(["6161/look0", "6161/look0.2"]), used = new Set<number>(), given: string[] = [];
    let store: unknown = null, unplaced = 0;
    const takes = new LookTakes({
      seed: "6161", places: [], items: ITEMS, load: () => null, keep: () => {}, waiting: () => store, keepWaiting: (v: unknown) => { store = v; },
      far: () => ({ used, unplaced, credit: 0, open: 3 }), farUsed: (_k: number, n: number) => { used.add(n); }, paid: () => { unplaced++; },
      grant: (_item: string, key: string, _confirm?: () => void, _left?: boolean, again?: () => void) => { if (known.has(key)) again?.(); else given.push(key); known.add(key); },
      held: () => 0, remove: () => false, despawn: () => false, healGuard: () => {}, log: () => {},
    } as unknown as ConstructorParameters<typeof LookTakes>[0]);
    const take = (x: number): void => { takes.taken("look", 0, "HyruleField_Child", { x, y: 0, z: 9000 }); };
    take(0); settle(takes); takes.pay();
    assert.deepEqual(given, ["6161/look0.3"]);
    assert.equal(unplaced, 1, "one take, one place");
    // (one the save itself has as waiting, known now: it was that very take's, and Longshot gave it again)
    take(50); const row = JSON.parse(JSON.stringify(store)); known.add("6161/look0.4");
    store = row; takes.reload(); settle(takes); takes.pay();
    assert.deepEqual(given, ["6161/look0.3"]);
  },
  "Lake 315: wait for the grant and ignore a receipt from a previous save": (_game, assert) => {
    const place = { ...PLACES[0], id: "069478be843d2c62" };
    let confirm: (() => void) | undefined;
    let marks = 0;
    const takes = new LookTakes({
      seed: "10", places: [place], items: ITEMS, load: () => null, keep: () => { marks++; },
      grant: (_item, _key, done) => { confirm = done; },
      held: () => 0, remove: () => false, despawn: () => false, healGuard: () => {}, log: () => {},
    });
    const take = () => {
      takes.taken("pickup", 4, "HyruleField_Child", near(place));
      settle(takes);
      takes.pay();
      assert.equal(marks, 0, "still waiting or rejected");
      assert.ok(confirm);
      return confirm!;
    };
    const first = take();
    takes.reload();
    first();
    assert.equal(takes.pay(), false);
    assert.equal(marks, 0, "old receipt");
    take()();
    assert.equal(marks, 0, "no writes outside play");
    assert.equal(takes.pay(), place);
    assert.equal(marks, 1);
  },
  "pure: a look's place is the plan's nearest to Link in his map's folder, within reach": {
    fake: true, run: async (_game, assert) => {
      const p = PLACES[0];
      assert.equal(lookPlaceOf(4, PLACES, "HyruleField_Child", near(p))?.id, p.id);
      assert.equal(lookPlaceOf(4, PLACES, "ZoraRiver_Child", near(p))?.id, "2222222222222222");
      assert.equal(lookPlaceOf(4, PLACES, "HyruleField_Child", near(p, LOOK_REACH + 1)), null);
      assert.equal(lookPlaceOf(3, PLACES, "HyruleField_Child", near(p)), null);
      assert.equal(lookPlaceOf(4, PLACES, null, near(p)), null);
      assert.deepEqual(lookPlaces([{ id: "a", look: 2 }, { id: "b", look: 0 }], [{ id: "a", folder: "F", at: [1, 2, 3] }]),
        [{ id: "a", look: 2, folder: "F", at: [1, 2, 3] }]);
      assert.deepEqual([...readDone(["6161/a", 5, null, "6161/b"])], ["6161/a", "6161/b"]);
      assert.equal(readDone({ x: 1 }).size, 0);
    },
  },

  // w2b10: the look taken with A was said still there after, and its name could not be removed: a take of a place done
  // in this save gives nothing, the grant has the place's key, and the look is taken out of the map, now and when made again.
  "a look taken twice at one place gives its item once; the heal guarded on the first; the look taken out of the map": {
    fake: true, run: async (_game, assert) => {
      const m = made();
      const p = PLACES[0];
      assert.equal(m.takes.taken("Obj_M8065adcf_Look4", 4, "HyruleField_Child", near(p)), "owed");
      assert.deepEqual(m.heals, ["look Obj_M8065adcf_Look4"]);
      // (not paid in the take's frames: the pouch's count shows a frame late)
      assert.equal(m.takes.pay(), false);
      settle(m.takes);
      // (held: null, as w2b10's "no pouch content of that name": nothing removed, nothing thrown)
      assert.equal(m.takes.pay(), p);
      assert.deepEqual(m.removed, []);
      assert.deepEqual(m.grants, [["Item_Longshot", lookKey("6161", p.id)]]);
      assert.deepEqual(m.kept, [["6161/88358af5b5300aa9"]]);
      // the look still standing, or made again on a reload: taken out, asked again until the game takes it
      assert.equal(m.takes.spawned("actor1", 4, "HyruleField_Child", near(p, 0)), true);
      m.takes.step();
      assert.deepEqual(m.out, ["actor1"]);
      m.setDespawn(true);
      m.takes.step();
      m.takes.step();
      assert.deepEqual(m.out, ["actor1", "actor1"]);
      // another place of the same look: not done
      assert.equal(m.takes.spawned("actor2", 4, "HyruleField_Child", near(PLACES[1], 0)), false);
      // taken again there: nothing given, no heal guard, and a look held is taken back
      m.setHeld(1);
      assert.equal(m.takes.taken("Obj_M8065adcf_Look4", 4, "HyruleField_Child", near(p)), "again");
      settle(m.takes);
      assert.equal(m.takes.pay(), p);
      assert.deepEqual(m.removed, ["Obj_M8065adcf_Look4"]);
      assert.equal(m.grants.length, 1);
      assert.equal(m.heals.length, 1);
      assert.equal(m.takes.pay(), false);
    },
  },

  "the done places are the save's: another save loaded has its own; a look with no place near is keyed by the look": {
    fake: true, run: async (_game, assert) => {
      const m = made(["6161/88358af5b5300aa9"]);
      const p = PLACES[0];
      assert.equal(m.takes.taken("Obj_M8065adcf_Look4", 4, "HyruleField_Child", near(p)), "again");
      m.setStore([]);
      m.takes.reload();
      assert.equal(m.takes.taken("Obj_M8065adcf_Look4", 4, "HyruleField_Child", near(p)), "owed");
      // (the reload dropped what was owed before it; the new take is paid)
      settle(m.takes);
      assert.equal(m.takes.pay(), p);
      assert.equal(m.grants.length, 1);
      // no place of the plan near Link: the item still given, keyed by the look, nothing kept done
      const n = made();
      assert.equal(n.takes.taken("Obj_M8065adcf_Look1", 1, "HyruleField_Child", near(p)), "owed");
      settle(n.takes);
      assert.equal(n.takes.pay(), null);
      assert.deepEqual(n.grants, [["Item_Hookshot", "6161/look1"]]);
      assert.deepEqual(n.kept, []);
      // a look number the plan has no item for: nothing owed
      assert.equal(n.takes.taken("Obj_M8065adcf_Look9", 9, "HyruleField_Child", near(p)), "unknown");
    },
  },

  "the start's check: every piece shows its look: nothing is held against the pieces": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      if (!canServe()) { log.info("[skip] no prepared data or reference world on this PC"); return; }
      const r = await verdict(game, GLASS);
      assert.deepEqual(r.looks, [0, 1], "both looks declared");
      assert.match(r.count, /^drops check: 2 of 2 pieces show the plan's look$/);
      assert.ok(!/piece/i.test(r.line), r.line);
    },
  },
  "the start's check: a piece whose look Longshot refused holds the seed out of force, in the words a seed not in the game is held with (bug 716)": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      if (!canServe()) { log.info("[skip] no prepared data or reference world on this PC"); return; }
      // (a name no game model has: the content module's modelOf() refuses it, as it would any look it cannot make)
      const r = await verdict(game, REFUSED);
      assert.deepEqual(r.looks, [0], "the second look refused, the first declared");
      assert.match(r.count, /^drops check: 1 of 2 pieces show the plan's look$/);
      assert.match(r.line, /, pieces' looks 1 of 2$/);
      // (the player's words: the ones a seed not in the game has, with nothing new in them; the count is the log's)
      assert.equal(r.told.length, 1);
      assert.match(r.told[0], /^told the player: The seed is not in the game as it was made \(chests 0 of 0, map fixes \d+ of \d+, patched files \d+ of \d+\)\.$/);
    },
  },
} satisfies Tests;
