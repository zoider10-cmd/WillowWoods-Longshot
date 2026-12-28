// @way2-check suite=rules needs=none seconds=2 why="place() on 650 made-up worlds gives what Python's gave"
// The made-up-case check: place/test/fuzz_fixture.json's small worlds (fuzz_make.py: made-up items, areas and hashes,
// no game data), each answered by Python's own place() with current dungeon item rules with random.Random("fuzz:<n>"). The TypeScript
// place() runs each with PyRandom("fuzz:<n>") and must give the same gives (in order), stays, spheres, error and
// generator state after. These worlds reach what real seeds rarely do: the 400 tries running out, two bound groups,
// the `even` items' other spot sorted by the hash's decimal text, the shared fill, both "nothing left" errors.
//
//   node --experimental-transform-types place/test/fuzz.ts [fixture.json]      (exit 1 on any difference)

import { readFileSync } from "node:fs";
import { decode, FS, type PyMap, type Rule } from "../../logic/src/py.ts";
import { PyRandom } from "../../rng/random.ts";
import { place, PlaceError, type PlaceArgs, type PlaceSpot } from "../src/place.ts";
import { fnv } from "./check.ts";

const file = process.argv[2] ?? new URL("./fuzz_fixture.json", import.meta.url);
const fx = JSON.parse(readFileSync(file, "utf8"));
const C = fx.consts;
const fsOr = (v: unknown): FS => (v instanceof FS ? v : new FS((v as string[]) ?? []));

let bad = 0;
const kinds: Record<string, { n: number; errors: number; differ: number }> = {};
const trace = { attempts400: 0, evenMoved: 0, sharedFill: 0, onlyMissSpare: 0, bound2: 0 };
for (const c of fx.cases) {
  const a = c.args;
  const args: PlaceArgs = {
    spots: decode(a.spots) as PyMap<PlaceSpot>, which: a.which, keysMode: a.keysMode,
    needs: a.logic ? (decode(a.needs) as PyMap<Rule | null>) : null,
    bound: a.bound === null ? null : (decode(a.bound) as Array<[FS, FS]>), only: decode(a.only) as PyMap<[FS, FS]> | null,
    apart: fsOr(decode(a.apart)), holds: decode(a.holds) as PyMap<FS> | null, counted: a.counted,
    fixedMore: decode(a.fixedMore) as Array<[Rule | null, string]>, loose: fsOr(decode(a.loose)), even: fsOr(decode(a.even)),
    onlyMisses: a.onlyMisses,
  };
  const st = {
    progression: fsOr(decode(a.progression)), masterShuffled: a.masterShuffled, kingZora: null,
    token: C.TOKEN, triforceItem: C.TRIFORCE_ITEM, dungeonItems: C.DUNGEON_ITEMS, tokenCounts: C.TOKEN_COUNTS,
    tokenWord: C.TOKEN_WORD, countsAs: decode(C.COUNTS_AS) as PyMap<string>, ruto: C.RUTO,
  };
  const rng = new PyRandom(`fuzz:${c.n}`);
  const want = c.out, why: string[] = [];
  const k = (kinds[c.kind] ??= { n: 0, errors: 0, differ: 0 });
  k.n++;
  try {
    const r = place(rng, args, st);
    if (want.error !== undefined) why.push(`error: py ${want.error} ts (none)`);
    else {
      // (gives as a digest of its [hash, item] pairs in order, as fuzz_make.py writes it: the fixture stays small)
      if (fnv(JSON.stringify([...r.gives])) !== want.gives) why.push(`gives differ (py ${want.placed} spots, ts ${r.gives.size})`);
      if (JSON.stringify([...(decode(want.stays) as PyMap<number>)]) !== JSON.stringify([...r.stays])) why.push("stays differ");
      if (JSON.stringify(want.spheres) !== JSON.stringify(r.spheres)) why.push("spheres differ");
    }
    if (r.trace.attempts >= 400) trace.attempts400++;
    if (r.trace.evenMoved) trace.evenMoved++;
    if (r.trace.sharedFill) trace.sharedFill++;
    if (r.trace.onlyMissSpare) trace.onlyMissSpare++;
    if (args.bound && args.bound.length === 2) trace.bound2++;
  } catch (e) {
    if (!(e instanceof PlaceError)) throw e;
    k.errors++;
    if (e.message !== want.error) why.push(`error: py ${want.error ?? "(none)"} ts ${e.message}`);
  }
  if (fnv((rng.getstate()[1] as number[]).join(",")) !== want.state) why.push("generator state after differs");
  if (why.length) {
    k.differ++;
    if (bad++ < 10) console.log(`DIFF ${c.kind} fuzz:${c.n}: ${why.join("; ")}`);
  }
}
for (const [name, k] of Object.entries(kinds)) console.log(`${name}: ${k.n} cases, ${k.errors} errors, ${k.differ} differ`);
console.log(`reached (placed cases): ${JSON.stringify(trace)}`);
console.log(bad ? `fuzz: ${bad} of ${fx.cases.length} differ` : `fuzz: all ${fx.cases.length} the same`);
process.exit(bad ? 1 : 0);
