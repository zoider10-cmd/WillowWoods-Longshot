// @way2-check suite=manual needs=dumps why="history: the port's proof against the frozen Python seed maker, which stopped being the reference at placement 65 (dumps: logic/tools/export_sweep.py)"
// The differential check: the TypeScript sweep against the Python seed maker's own, seed by seed, step by step.
//
//   node --experimental-transform-types logic/test/diff.ts <dump.json>...      (dumps from logic/tools/export_sweep.py)
//
// For each dump, every collect() place() made (the accepted one last) must give the same spheres, the same rounds (the
// items, the token words and the places first reached in each), the same places reachable and the same items held at
// the end; every reach() call recorded the same set; and every check of the seed the same "in logic" at the end. Exit
// 1 on the first difference, with what differs.

import { readFileSync } from "node:fs";
import { compileTables, internWords, placedOf, world } from "../src/load.ts";
import { countedAs, met, type NeedJson, type WorldJson } from "../src/rules.ts";
import { collect, haveNames, reach } from "../src/sweep.ts";

interface Dump {
  label: string;
  seed: number;
  placement: number;
  needs: NeedJson[];
  collects: Array<{
    placed: Array<[number, string]>; spheres: string[][]; reachable: number[]; finalHave: string[]; state: WorldJson;
    rounds: Array<{ new: string[]; marks: string[]; opened: number[] }>; pyMs: number; accepted?: boolean;
  }>;
  reaches: Array<{ have: string[]; placed: Array<[number, string]>; out: string[]; state: WorldJson; pyMs: number }>;
  reachCalls: number;
  checkNeeds?: Record<string, number>;
  reachableChecks?: string[];
  checkRound?: Record<string, number>;
  placeMs: number;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function firstDiff<T>(a: T[], b: T[]): string {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (!same(a[i], b[i])) return `at ${i}: ts ${JSON.stringify(a[i])} / py ${JSON.stringify(b[i])}`;
  }
  return "";
}

let failed = 0;
for (const path of process.argv.slice(2)) {
  const d = JSON.parse(readFileSync(path, "utf8")) as Dump;
  const t = compileTables(d.needs);
  for (const c of d.collects) internWords(t, [...c.placed.map((p) => p[1]), ...c.finalHave, ...c.state.progression]);
  for (const r of d.reaches) internWords(t, [...r.have, ...r.placed.map((p) => p[1]), ...r.out]);
  const bad: string[] = [];
  let tsCollect = 0, pyCollect = 0, tsReach = 0, pyReach = 0, steps = 0;
  for (const [n, c] of d.collects.entries()) {
    const w = world(t, c.state);
    const placed = placedOf(t, c.placed);
    const t0 = performance.now();
    const got = collect(w, placed);
    tsCollect += performance.now() - t0;
    pyCollect += c.pyMs;
    steps += got.rounds.length;
    const what = `collect ${n}${c.accepted ? " (accepted)" : ""}`;
    if (!same(got.spheres, c.spheres)) bad.push(`${what}: spheres ${firstDiff(got.spheres, c.spheres)}`);
    if (!same(got.rounds, c.rounds)) bad.push(`${what}: rounds ${firstDiff(got.rounds, c.rounds)}`);
    if (!same(got.reachable, c.reachable)) bad.push(`${what}: reachable ${firstDiff(got.reachable, c.reachable)}`);
    if (!same(haveNames(w, got.have), c.finalHave)) bad.push(`${what}: final have ${firstDiff(haveNames(w, got.have), c.finalHave)}`);
    if (c.accepted && d.checkNeeds && d.reachableChecks) {
      const seen = countedAs(w, got.have, new Uint8Array(got.have.length));
      const inLogic = Object.keys(d.checkNeeds).filter((h) => met(t.rules[d.checkNeeds![h]], seen)).sort();
      if (!same(inLogic, d.reachableChecks)) bad.push(`${what}: checks in logic ${firstDiff(inLogic, d.reachableChecks)}`);
      if (d.checkRound) {   // (each check's first round in logic, replaying TS's own rounds)
        const have = new Uint8Array(got.have.length), seenR = new Uint8Array(got.have.length);
        const first: Record<string, number> = {};
        const ids = Object.keys(d.checkNeeds).sort();
        for (let k = 0; k <= got.rounds.length; k++) {
          if (k > 0) for (const word of [...got.rounds[k - 1].new, ...got.rounds[k - 1].marks]) have[t.vocab.id(word)] = 1;
          countedAs(w, have, seenR);
          for (const h of ids) if (first[h] === undefined && met(t.rules[d.checkNeeds[h]], seenR)) first[h] = k;
        }
        const a = Object.entries(first).sort(), b = Object.entries(d.checkRound).sort();
        if (!same(a, b)) bad.push(`${what}: first round in logic ${firstDiff(a, b)}`);
      }
    }
  }
  for (const [n, r] of d.reaches.entries()) {
    const w = world(t, r.state);
    const placed = placedOf(t, r.placed);
    const start = r.have.map((h) => t.vocab.id(h));
    const t0 = performance.now();
    const got = haveNames(w, reach(w, start, placed));
    tsReach += performance.now() - t0;
    pyReach += r.pyMs;
    if (!same(got, r.out)) bad.push(`reach ${n}: ${firstDiff(got, r.out)}`);
  }
  const acc = d.collects[d.collects.length - 1];
  const checks = d.checkNeeds ? Object.keys(d.checkNeeds).length : 0;
  console.log(`${bad.length ? "DIFF" : "same"} ${d.label} seed ${d.seed}: ${d.collects.length} collect (${steps} rounds, ` +
    `accepted: ${acc.spheres.length} spheres, ${acc.reachable.length}/${acc.placed.length} places), ${d.reaches.length} reach, ` +
    `${checks} checks (${d.reachableChecks?.length ?? 0} in logic, each one's first round checked), ${d.needs.length} rules | node collect ${tsCollect.toFixed(1)} ms ` +
    `(py ${pyCollect.toFixed(1)}), reach ${tsReach.toFixed(1)} ms (py ${pyReach.toFixed(1)})`);
  for (const b of bad.slice(0, 8)) console.log("  " + b);
  if (bad.length) failed++;
}
console.log(failed ? `${failed} seed(s) differ` : "every seed the same");
process.exit(failed ? 1 : 0);
