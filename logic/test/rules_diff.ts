// @way2-check suite=manual needs=dumps why="history: the port's proof against the frozen Python seed maker, which stopped being the reference at placement 65 (dumps: logic/tools/export_rules.py)"
// Check the rule making (src/needs.ts) against Python's: every check's rule at each hook and at place().
//
//   node --experimental-transform-types logic/test/rules_diff.ts <consts.json> <frozen tools/rando> <dump.json>...
//
// The dumps are logic/tools/export_rules.py's. Rules compare as sets of ways; a difference is shown at the first hook
// where it appears. Exits 1 on any difference.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decode, FS, PyMap, ruleKey, type Rec, type Rule } from "../src/py.ts";
import { makeNeeds, readTable, type Inputs, type Streams, type Tables, type UserRule } from "../src/needs.ts";

const [constsPath, rando, ...dumps] = process.argv.slice(2);
// (the constants file is a plain object of names: decode each)
const consts: Record<string, unknown> = {};
for (const [k, v] of Object.entries(JSON.parse(readFileSync(constsPath, "utf-8")) as Record<string, unknown>)) consts[k] = decode(v);
// (the tables hold 64-bit ids as JSON numbers, past a double's exact range: readTable keeps them as text)
const json = (name: string): any => readTable(readFileSync(join(rando, name), "utf-8"));
const T: Tables = {
  dungeon: json("dungeon_rules_61.json"),
  dungeonNames: json("dungeon_rules_25.json"),
  overworld: json("overworld_rules_61.json"),
  keyless: json("dungeon_keyless.json"),
};

const order = ["first", "over", "user", "users", "joined", "doors", "bosses", "late", "keys"];
let bad = 0;
for (const path of dumps) {
  const d = JSON.parse(readFileSync(path, "utf-8"));
  const inp: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d.inputs as Record<string, unknown>)) inp[k] = decode(v);
  const settings: Rec = {};
  for (const [k, v] of inp.settings as PyMap) settings[k] = v;
  for (const k of ["soil", "potTable"]) inp[k] = new FS(inp[k] as string[]);
  const inputs = { ...inp, settings } as unknown as Inputs;
  const s = d.streams ?? {};
  const streams: Streams = {
    shopPrices: s.shopPrices ?? [],
    fairyPrices: s.fairyPrices === undefined ? null : (decode(s.fairyPrices) as PyMap<number>),
    entrances: (s.entrances ?? []).map((e: unknown) => decode(e) as PyMap<string>),
    fights: s.fights === undefined ? null : (decode(s.fights) as PyMap<string>),
  };
  const users = new PyMap<UserRule[]>();
  for (const [h, rs] of decode(d.user) as PyMap<Rec[]>) {
    users.set(h, rs.map((r) => ({ only: r.only as boolean, ways: r.ways as Array<[PyMap<number>, boolean]> })));
  }
  const label = `${d.label} seed ${d.seed}`;
  let made, ms = 0;
  try {
    const t0 = performance.now();
    made = makeNeeds(consts, T, inputs, streams, users);
    ms = performance.now() - t0;
  } catch (e) {
    console.log(`${label}: STOPPED: ${(e as Error).stack}`);
    bad++;
    continue;
  }
  const problems: string[] = [];
  const seen = new Set<string>();
  const cmpNeeds = (where: string, want: PyMap<Rule | null>, got: PyMap<Rule | null>): number => {
    let n = 0;
    for (const [h, r] of want) {
      if (seen.has(h)) continue;
      const g = got.has(h) ? ruleKey(got.get(h)) : "(missing)";
      if (g !== ruleKey(r)) {
        seen.add(h);
        if (n++ < 6) problems.push(`  ${where} ${h}:\n    py ${ruleKey(r)}\n    ts ${g}`);
      }
    }
    for (const h of got.keys()) {
      if (!want.has(h) && !seen.has(h)) {
        seen.add(h);
        if (n++ < 6) problems.push(`  ${where} ${h}: only in ts`);
      }
    }
    return n;
  };
  const counts: string[] = [];
  for (const name of order) {
    const p = d.points[name];
    if (!p || !made.points[name]) continue;
    const n = cmpNeeds(name, decode(p.needs) as PyMap<Rule | null>, made.points[name].needs);
    const progOk = (decode(p.progression) as FS).key === made.points[name].progression.key;
    counts.push(`${name} ${n}${progOk ? "" : " (progression differs)"}`);
  }
  const f = d.final;
  if (!f.logic) {   // (No logic: Python gives place() no rules; ours must say so)
    const ok = !made.logic;
    console.log(`${label}: ${ok ? "SAME" : "DIFF"}: No logic, no rules for place() (ts logic ${made.logic}), ${ms.toFixed(0)} ms`);
    if (!ok) bad++;
    continue;
  }
  const want = decode(f.needs) as PyMap<Rule | null>;
  let nFinal = 0;
  for (const [h, r] of want) if (ruleKey(made.needs.get(h)) !== ruleKey(r)) nFinal++;
  nFinal += [...made.needs.keys()].filter((h) => !want.has(h)).length;
  // the order of each Either's ways (place() can depend on it): checked apart
  let nOrder = 0;
  for (const [h, r] of want) {
    const g = made.needs.get(h);
    const text = (x: unknown): string => JSON.stringify(x instanceof FS ? x.a : x && (x as any).ways ? (x as any).ways.map((w: FS) => w.a) : x);
    if (ruleKey(g) === ruleKey(r) && text(g) !== text(r)) nOrder++;
  }
  const extra: string[] = [], asksSeen: string[] = [];
  if ((decode(f.progression) as FS).key !== made.progression.key) {
    const py = decode(f.progression) as FS;
    extra.push(`progression: py-only ${py.minus(made.progression).a.join(",")} ts-only ${made.progression.minus(py).a.join(",")}`);
  }
  if (ruleKey(decode(f.kingZora) as Rule | null) !== ruleKey(made.kingZora)) extra.push("KING_ZORA differs");
  if (f.counted !== made.counted) extra.push(`counted: py ${f.counted} ts ${made.counted}`);
  const kept = (decode(f.keptTokens) as Array<[Rule | null, string]>).map(([r, i]) => ruleKey(r) + i).join(";");
  if (kept !== made.keptTokens.map(([r, i]) => ruleKey(r) + i).join(";")) extra.push("kept tokens differ");
  // the Tracker's fallbacks: every Gold Skulltula's skull_asks, every lying check's heart_asks (after the needs, as Python)
  for (const [key, ask] of [["skullAsks", made.skullAsks], ["heartAsks", made.heartAsks]] as const) {
    if (!f[key]) {
      extra.push(`no ${key} in the dump`);
      continue;
    }
    let n = 0, total = 0;
    for (const [h, r] of decode(f[key]) as PyMap<Rule | null>) {
      total++;
      if (ruleKey(ask(h)) !== ruleKey(r)) {
        if (n++ < 3) problems.push(`  ${key} ${h}:\n    py ${ruleKey(r)}\n    ts ${ruleKey(ask(h))}`);
      }
    }
    asksSeen.push(`${total} ${key}`);
    if (n) extra.push(`${n} of ${total} ${key} differ`);
  }
  const ok = nFinal === 0 && nOrder === 0 && extra.length === 0;
  console.log(`${label}: ${ok ? "SAME" : "DIFF"}: ${want.size} rules at place(), ${nFinal} differ, ${nOrder} in another order, ${asksSeen.join(", ")}, ${ms.toFixed(0)} ms` +
    `${extra.length ? "; " + extra.join("; ") : ""}${ok ? "" : "\n  first seen at: " + counts.join(", ")}`);
  if (!ok) {
    bad++;
    for (const line of problems.slice(0, 12)) console.log(line);
  }
}
process.exit(bad ? 1 : 0);
