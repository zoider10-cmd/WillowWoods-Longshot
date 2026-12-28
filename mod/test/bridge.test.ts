// Stage D, Ganon's bridge (src/bridge.ts, flags.ts, fixed.ts): fake tests on a made-up flag list, no game data. As the
// game has it changes no starting flag, formula or enum; Open starts a new game with the rainbow scene's flag; N
// medallions makes the scene's formula ask for Ready, so the scene's areas never are, and sets the flag once N are held.

import type { FakeGame, Tests } from "longshot/testing";
import { flags } from "longshot/game";
import { BRIDGE_CHOICES, BRIDGE_MEDALLIONS, BRIDGE_OPEN, bridgeChoice, bridgeMode, cutSettings, medallionsNeeded } from "../src/fixed.ts";
import { ALWAYS_EXP, ALWAYS_FLAG, BRIDGE_EXP, BRIDGE_STEP, GANON_QUEST, HELD_STEP, MASK_EXPS, MASK_TRADE, RAINBOW, flagHash, formulaOps,
  formulaSets, formulasHeld, murmur3, startBools } from "../src/flags.ts";
import { MEDALLIONS, bridgeLook, medallionsHeld, startBridge } from "../src/bridge.ts";
import { flagList } from "./byml.ts";
import { MAP_A, MAP_B, setUp } from "./main.test.ts";

const S = cutSettings();
const STEP_NAMES = ["NotReady", "Ready", "Step01", "Step02", "Step03", "Complete"];
const STEPS = STEP_NAMES.map((n) => murmur3(n));

/** The rainbow scene's two areas at the bridge's foot, as the game's logic file GanonCastle_Level_Field_00_Prefab_14ba makes
 *  them (its links followed in the file, twice, 2026-12-23): "after Ready" and not BRIDGE_EXP. Longshot's own reading of
 *  the game's formulas answers (12 is strictly after), at each step of the quest: the steps the areas are there at. */
const READY_EXP = "Defeat_Ganon_IsAfter_Ready_Exp";
function areasAt(game: FakeGame, step: string): string[] {
  game.setGameDataList({ enums: { [GANON_QUEST]: STEP_NAMES },
    boolExps: { [READY_EXP]: [[12, GANON_QUEST], [2, "Ready"]], [BRIDGE_EXP]: [[12, GANON_QUEST], [2, step]] } });
  return STEP_NAMES.filter((now) => {
    game.setFlag(GANON_QUEST, now as unknown as number, { kind: "enum" });
    const after = flags.evaluate(READY_EXP), past = flags.evaluate(BRIDGE_EXP);
    if (after === null || past === null) throw new Error(`no answer at ${now}`);
    return after && !past;
  });
}

/** A made-up list with the cut's formulas and enums, the bridge's formula ([12, quest], [2, step]) and the quest's steps. */
function list(step = BRIDGE_STEP, withExp = true, quest = GANON_QUEST): ArrayBuffer {
  const exps = [{ hash: murmur3("Test_Exp"), steps: [[0, 7]] }, { hash: murmur3(ALWAYS_EXP), steps: [[12, 99], [2, murmur3("Ready")]] },
    ...MASK_EXPS.map((m, k) => ({ hash: murmur3(m), steps: [[10, k], [0, 1], [5], [3], [0, 100 + k]] })),
    ...(withExp ? [{ hash: murmur3(BRIDGE_EXP), steps: [[12, murmur3(quest)], [2, murmur3(step)]] }] : [])];
  const enums = [{ hash: MASK_TRADE, value: murmur3("NotReady"), values: [murmur3("NotReady"), murmur3("Ready"), murmur3("Complete")] },
    { hash: murmur3(GANON_QUEST), value: murmur3("NotReady"), values: STEPS }];
  return flagList([{ hash: murmur3(ALWAYS_FLAG), value: 0 }, { hash: murmur3(RAINBOW), value: 0 }], [], exps, enums).buffer as ArrayBuffer;
}

export default {
  "Stage D bridge: as the game has it, a new game's flags, formulas and enums are today's": (_game, assert) => {
    assert.equal(S.rando_ganon_bridge, 0);
    assert.equal(bridgeMode(S), 0);
    assert.ok(!(RAINBOW in startBools(S)), "no rainbow flag");
    const today = formulaSets(list(), S);
    assert.deepEqual(formulaSets(list(), { ...S, rando_ganon_bridge: 0, rando_bridge_medallions: 3 }), today);
    assert.ok(!today.f.some(([i]) => i === 2 + MASK_EXPS.length), "the bridge's formula untouched");
    // (a list without the bridge's formula is fine as the game has it, and for Open)
    assert.deepEqual(formulaSets(list(BRIDGE_STEP, false), S), today);
    assert.deepEqual(formulaSets(list(BRIDGE_STEP, false), { ...S, rando_ganon_bridge: BRIDGE_OPEN }), today);
  },
  "Stage D bridge: Open starts a new game with the rainbow scene played, and nothing else": (_game, assert) => {
    const open = { ...S, rando_ganon_bridge: BRIDGE_OPEN };
    const on = startBools(open), off = startBools(S);
    assert.equal(on[RAINBOW], true);
    assert.deepEqual(Object.keys(on).filter((k) => !(k in off)), [RAINBOW]);
    assert.equal(murmur3(RAINBOW), 0x55c35e21, "the game's hash (willow-woods-fixes steps.ts, the first port's tested one)");
    assert.deepEqual(formulaSets(list(), open), formulaSets(list(), S), "no formula for Open");
    assert.ok(!(RAINBOW in startBools({ ...S, rando_ganon_bridge: BRIDGE_MEDALLIONS })), "medallions: not from the start");
  },
  "Bug 672: with N medallions the game's own rainbow scene is asked for at no step of the quest": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.enterMap("KokiriForest_Adult", { age: "adult" });
      await game.frames(1);
      assert.deepEqual(areasAt(game, BRIDGE_STEP), ["Step01"], "the game's own formula: after Zelda's scene, until the rainbow scene");
      assert.deepEqual(areasAt(game, HELD_STEP), [], "a medallion bridge: the scene, which makes the bridge, never comes");
    },
  },
  "Bug 672: a seed kept from before gets the cured formula, in what is served and in the check of it": (_game, assert) => {
    const quest = flagHash(GANON_QUEST), at = 2 + MASK_EXPS.length;
    const kept = [[at, [[12, quest], [2, flagHash("Step02")]]]] as const;
    const made = JSON.stringify(formulaOps(kept, []));
    assert.ok(!made.includes(String(flagHash("Step02"))), "the old step is not served again");
    assert.ok(made.includes(String(flagHash("Ready"))));
    assert.deepEqual(formulasHeld(list("Ready"), kept, []), { ok: 1, all: 1 }, "and the check after the restart knows it");
    assert.deepEqual(formulasHeld(list("Step02"), kept, []), { ok: 0, all: 1 }, "the old one still served: said");
    // (any other formula of a seed is served as it was kept, the same step of another quest too)
    for (const steps of [[[12, flagHash("Step_Other")], [2, flagHash("Step02")]], [[12, quest], [2, flagHash("Step01")]], [[0, 7]]])
      assert.deepEqual((formulaOps([[at, steps]], []) as { value: unknown }[]).map((o) => o.value).filter((v) => typeof v === "number"), steps.flat());
  },
  "Bug 672: a bridge the game's own scene raised too early goes again, but never under Link, and never one he earned": {
    fake: true, run: async (game, assert) => {
      // (with a seed in force, as ammo.test.ts: the watch writes in no other play; that seed's own bridge is the game's)
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      game.setGameDataList({ enums: { [GANON_QUEST]: STEP_NAMES } });
      const hold = (n: number): void => { MEDALLIONS.forEach((m, k) => { game.setHeld(m, k < n ? 1 : 0); }); };
      const quest = (step: string): void => { game.setFlag(GANON_QUEST, step as unknown as number, { kind: "enum" }); };
      const look = async (): Promise<number | undefined> => { await game.frames(70); return game.flag(RAINBOW); };
      hold(2);
      quest("Step02");
      game.setFlag(RAINBOW, 1, { kind: "bool" });
      startBridge({ ...S, rando_ganon_bridge: BRIDGE_MEDALLIONS, rando_bridge_medallions: 2 });   // (4 needed)
      for (const map of ["GanonCastle", "InsideGanonCastle"]) {
        game.enterMap(map, { age: "adult" });
        assert.equal(await look(), 1, `Link in ${map}: the bridge stays while he may stand on it or behind it`);
      }
      game.enterMap("KakarikoVillage_Adult", { age: "adult" });
      for (const step of ["Ready", "Step01", "Step03", "Complete"]) {
        quest(step);
        assert.equal(await look(), 1, `at ${step}: not what the rainbow scene leaves, or the castle was entered: left alone`);
      }
      quest("Step02");
      assert.equal(await look(), 0, "away from the castle, two medallions of four, the scene's step: the bridge goes");
      hold(3);
      assert.equal(await look(), 0, "three of four: still none");
      hold(4);
      assert.equal(await look(), 1, "the fourth: the bridge comes");
      assert.equal(await look(), 1, "and stays, at the scene's step too");
    },
  },
  "Stage D bridge: N medallions makes the scene's formula ask for Ready, read back the same from a patched list": (_game, assert) => {
    const six = { ...S, rando_ganon_bridge: BRIDGE_MEDALLIONS, rando_bridge_medallions: 0 };
    const fx = formulaSets(list(), six), today = formulaSets(list(), S);
    const at = 2 + MASK_EXPS.length;
    assert.deepEqual(fx.f.slice(0, -1), today.f);
    assert.deepEqual(fx.f[fx.f.length - 1], [at, [[12, flagHash(GANON_QUEST)], [2, flagHash(HELD_STEP)]]]);
    assert.deepEqual(fx.e, today.e);
    // (the list as a seed of this mod has patched it gives the same answer)
    assert.deepEqual(formulaSets(list(HELD_STEP), six), fx);
    // (and one patched before bug 672's cure, when it asked for Step02)
    assert.deepEqual(formulaSets(list("Step02"), six), fx);
    const ops = formulaOps(fx.f, fx.e) as { op: string; path: string; value: unknown; type?: string }[];
    assert.deepEqual(ops.filter((o) => o.path.startsWith(`Data/BoolExp/${at}/Values`)), [
      { op: "set", path: `Data/BoolExp/${at}/Values`, value: [] },
      { op: "add", path: `Data/BoolExp/${at}/Values/-`, value: [] },
      { op: "add", path: `Data/BoolExp/${at}/Values/0/-`, value: 12, type: "uint64" },
      { op: "add", path: `Data/BoolExp/${at}/Values/0/-`, value: flagHash(GANON_QUEST), type: "uint64" },
      { op: "add", path: `Data/BoolExp/${at}/Values/-`, value: [] },
      { op: "add", path: `Data/BoolExp/${at}/Values/1/-`, value: 2, type: "uint64" },
      { op: "add", path: `Data/BoolExp/${at}/Values/1/-`, value: flagHash(HELD_STEP), type: "uint64" },
    ]);
    // (refused when the list is not the one this was written for)
    assert.throws(() => formulaSets(list(BRIDGE_STEP, false), six), /no formula/);
    assert.throws(() => formulaSets(list("Step03"), six), /not the formula/);
    assert.throws(() => formulaSets(list(BRIDGE_STEP, true, "Step_Other"), six), /not the formula/);
  },
  "Stage D bridge: the played flag is set once N medallions are held, never before, never twice": (_game, assert) => {
    for (let choice = 2; choice < BRIDGE_CHOICES.length; choice++) {
      // (the menu's reading of each choice: test/pins.test.ts)
      const s = { ...S, rando_ganon_bridge: BRIDGE_MEDALLIONS, rando_bridge_medallions: 7 - choice };
      const need = medallionsNeeded(s);
      assert.equal(need, choice - 1);
      assert.equal(bridgeChoice(s), choice);
      for (let count = 0; count <= 6; count++) {
        assert.equal(bridgeLook(bridgeMode(s), need, count, 0), count >= need, `${need} needed, ${count} held`);
        assert.equal(bridgeLook(bridgeMode(s), need, count, 1), false, "already set");
        assert.equal(bridgeLook(bridgeMode(s), need, count, null), false, "flag unknown");
      }
    }
    for (const mode of [0, BRIDGE_OPEN]) assert.equal(bridgeLook(mode, 1, 6, 0), false, "no run-time set but by medallions");
    assert.equal(MEDALLIONS.length, 6);
    const held = (names: string[]) => (item: string) => (names.includes(item) ? 1 : 0);
    assert.equal(medallionsHeld(held([])), 0);
    assert.equal(medallionsHeld(held(["Item_Medal_Forest", "Item_Medal_Light", "Item_Stone_Forest"])), 2);
    assert.equal(medallionsHeld(held([...MEDALLIONS])), 6);
    assert.equal(medallionsHeld(() => null), 0);
  },
} satisfies Tests;
