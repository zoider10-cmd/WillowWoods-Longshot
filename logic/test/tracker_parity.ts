// @way2-check suite=rules needs=data seconds=8 why="the Tracker's in-logic answer against the seed maker's own sweep, step by step"
// node --experimental-transform-types logic/test/tracker_parity.ts
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { checkLongRule } from "./long_tracker69.ts";
import { guardSettings } from "./guard_settings.ts";
import { observe69 } from "./observe69.ts";
import { collect } from "../src/sweep.ts";
import { countedAs, tokenCount } from "../src/rules.ts";
import { FS, waysOf, type Rule } from "../src/py.ts";
import { Consts } from "../../hints/src/consts.ts";
import { ruleText, ruleLine } from "../../hints/src/tracker.ts";
import { cutSettings, NEW_PLACEMENT } from "../../mod/src/fixed.ts";
import { inLogic, KEY_DUNGEONS, LOGIC, TOKEN_ITEM, type Have } from "../../mod/src/rules.ts";

const standalone = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
const unknown = new Set<string>(), errors = new Set<string>();
const fixedStones = new Set<string>();
const stones = ["Item_Stone_Forest", "Item_Stone_Fire", "Item_Stone_Water"];
const empty = new Set<string>();
for (const [folder, rule, held] of [
  ["SpiritTemple", "LT,HB,LS,HS", ["Item_Melody_SpiritRequiem"]],
  ["DesertColossus", "LT,HB,LS,HS", ["Item_Melody_SpiritRequiem"]],
  ["ForestTemple", "KS,SL,BB,BM,RL", stones],
] as const) {
  const have = { count: (i: string) => Number((held as readonly string[]).includes(i)), keys: () => ({ got: 0, all: 1 }) };
  if (inLogic(rule, [], have, empty, folder).state === "in") errors.add(folder + " shortcut bypassed " + rule);
}

let tiers = 0, late = 0, early = 0, checks = 0, rounds = 0;
/** One step of the replay, for a caller's own comparison (tools/tracker_keys_check.mjs): what the seed maker's sweep
 *  holds at this step (`owns`, `reachable`), the Tracker's reading of the same items (`tracker`: the keys by the
 *  maker's key words), and each tracked check's hash with the maker's own rule. */
export interface Step {
  owns(word: string): boolean;
  reachable(rule: NonNullable<Rule | null>): boolean;
  tracker: Have;
  rules: ReadonlyMap<string, Rule | null>;
  consts: Consts;
}
export function replay(seed: number, settings = cutSettings(), placement = NEW_PLACEMENT, observed = observe69(seed, settings, placement),
                       each?: (step: Step) => void) {
  const { made, w, raw, tr, sweep, out } = observed;
  const C = new Consts(raw);
  const codes = new Map<string, string>();
  function code(word: string): string {
    if (!codes.has(word)) {
      const c = ruleText(C, new FS([word]));
      const k = /^([KB])(\d+)$/.exec(c);
      if (!(LOGIC[c] || (k && KEY_DUNGEONS[+k[2]]) || (tokenCount(word) && c === "T" + tokenCount(word)))) unknown.add(word);
      codes.set(word, c);
    }
    return codes.get(word)!;
  }
  const rows = Object.values(tr.rows).flat();
  for (const r of [...made.needs.values(), ...tr.tneeds.values(), ...rows.map(([, r]) => r)]) {
    if (r) for (const way of waysOf(r)) for (const word of way.a) code(word);
  }
  if (!sweep) {
    assert.equal(settings.rando_no_logic, 1);
    return;
  }
  const { world, list } = sweep;
  const trace = collect(world, list);
  assert.deepEqual(trace.spheres, out.decisions!.spheres);
  const { vocab } = world;
  const have = new Uint8Array(vocab.size);
  const all = new Map(rows.map(([id, rule]) => [id, made.needs.get(id) ?? rule] as const));
  const pending = rows.flatMap(([id, rule]) => {
    if (!rule) return [];
    const folder = made.place.spots.get(id)?.[0] ?? id.split("|")[1];
    return [{ id, folder, line: ruleLine(C, rule), rule: made.needs.get(id) ?? rule }];
  });
  // Include the final round, when no further progression item is found.
  for (const round of [...trace.rounds, null]) {
    rounds++;
    const seen = countedAs(world, have, have.slice());
    const owns = (word: string) => seen[vocab.find(word)] === 1;
    // A higher progressive item placed first actually gives the first tier.
    // The maker conservatively waits for exact names in the accepted sweep.
    const game = new Set([...codes.keys()].filter(owns));
    const exact = new Set(game);
    for (const family of C.list<string[]>("PROGRESSIVE_TIERS")) {
      const found = family.filter(owns);
      // For a second check use only complete prefixes: even a higher
      // tier in the draw cannot grant a lower tier ahead of the sweep.
      const hole = family.findIndex(word => !owns(word));
      if (hole >= 0) for (const word of family.slice(hole)) exact.delete(word);
      for (const word of found) game.delete(word);
      for (const word of family.slice(0, found.length)) game.add(word);
    }
    const held = new Set<string>(), strict = new Set<string>();
    const keys = new Map<string, { got: number; all: number }>();
    let tokens = 0;
    for (const [word, c] of codes) {
      if (/^[KB]\d+$/.test(c)) {
        const n = keys.get(c) ?? { got: 0, all: 0 };
        n.all++;
        if (owns(word)) n.got++;
        keys.set(c, n);
      } else if (game.has(word)) {
        if (LOGIC[c]) held.add(LOGIC[c].items[0]);
        if (LOGIC[c] && exact.has(word)) strict.add(LOGIC[c].items[0]);
        tokens = Math.max(tokens, tokenCount(word) ?? 0);
      }
    }
    const reachable = (rule: NonNullable<ReturnType<typeof made.needs.get>>) =>
      waysOf(rule).some(way => way.a.every(owns));
    const routes = settings.rando_heart_pieces
      ? [...w.bosses].map(([id,dungeon]) => [dungeon,made.needs.get(id)] as const)
      : observed.stoneRoutes;
    for (const [dungeon, rule] of routes) {
      const i = KEY_DUNGEONS.indexOf(dungeon);
      if (stones[i] && rule && reachable(rule)) {
        held.add(stones[i]); strict.add(stones[i]);
        if (!settings.rando_heart_pieces) fixedStones.add(stones[i]);
      }
    }
    const tracker: Have = {
      count: i => i === TOKEN_ITEM ? tokens : Number(held.has(i)),
      keys: (d, boss) => keys.get((boss ? "B" : "K") + KEY_DUNGEONS.indexOf(d)) ?? { got: 0, all: 0 },
    };
    const exactTracker: Have = { ...tracker, count: i => i === TOKEN_ITEM ? tokens : Number(strict.has(i)) };
    each?.({ owns, reachable, tracker, rules: all, consts: C });
    for (let i = pending.length - 1; i >= 0; i--) {
      const row = pending[i];
      checks++;
      const inside = inLogic(row.line, [], tracker, empty, row.folder).state === "in";
      if (reachable(row.rule)) {
        if (!inside && ++late <= 5) console.log("late", seed, row.id, row.folder, row.line, waysOf(row.rule).filter(w=>w.a.every(owns)).map(w=>w.a), [...held], [...keys], inLogic(row.line, [], tracker, empty, row.folder));
      } else if (inside && waysOf(row.rule).some(w => w.a.every(word => game.has(word)))
                 && inLogic(row.line, [], exactTracker, empty, row.folder).state !== "in") {
        tiers++;
      } else if (inside) {
        if (++early <= 5) console.log("early", seed, row.id, row.folder, row.line, waysOf(row.rule).map(w => w.a.filter(x => !owns(x))));
      } else continue;
      pending.splice(i, 1);
    }
    if (round) for (const word of [...round.new, ...round.marks]) have[vocab.find(word)] = 1;
  }
}
export function parityCounts() { return { checks, rounds, tiers, late, early, unknown, errors, fixedStones:fixedStones.size }; }
if (standalone) {
checkLongRule();
for (let seed = 1; seed <= 40; seed++) replay(seed);
for (const settings of guardSettings()) {
  console.log("tracker", settings.rando_open_forest, settings.rando_entrances, settings.rando_boss_shuffle);
  replay(1, settings);
}
replay(1, { ...cutSettings(), rando_open_deku: 0 });
replay(1, cutSettings(NEW_PLACEMENT, true));
console.log({ checks, rounds, tiers, late, early, unknown, errors });
assert.equal(unknown.size + errors.size + early + late, 0, "Unknown words or early or late tracker results");
}
