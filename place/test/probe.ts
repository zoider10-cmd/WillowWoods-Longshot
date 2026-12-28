// @way2-check suite=manual needs=dumps why="history: the port's proof against the frozen Python seed maker, which stopped being the reference at placement 65 (place/test/probe.py prints Python's side)"
// Draw-path probe: place() on one dump's recorded arguments with other generators (PyRandom("probe:<n>")), to reach
// the branches the seeds rarely take (the `even` items' other spot or none, the fussy spots' shared fill, an error).
// Prints, for each n that takes one, a digest of gives and the generator's state after; probe.py prints Python's for
// the same n, and the two lists must be the same.
//
//   node --experimental-transform-types place/test/probe.ts <consts.json> <dump.json> <from> <to>

import { readFileSync } from "node:fs";
import { decode, FS, PyMap, type Rule } from "../../logic/src/py.ts";
import { PyRandom } from "../../rng/random.ts";
import { place, PlaceError, type PlaceArgs, type PlaceSpot } from "../src/place.ts";

const [constsPath, dumpPath, from, to] = process.argv.slice(2);
const consts: Record<string, unknown> = {};
for (const [k, v] of Object.entries(JSON.parse(readFileSync(constsPath, "utf-8")) as Record<string, unknown>)) consts[k] = decode(v);
const d = JSON.parse(readFileSync(dumpPath, "utf-8"));
const pin = d.placeIn;
const fsOr = (v: unknown): FS => (v instanceof FS ? v : new FS((v as string[]) ?? []));
const args: PlaceArgs = {
  spots: decode(pin.spots) as PyMap<PlaceSpot>, which: pin.which, keysMode: pin.keysMode,
  needs: pin.logic ? (decode(d.final.needs) as PyMap<Rule | null>) : null,
  bound: pin.bound === null ? null : (decode(pin.bound) as Array<[FS, FS]>), only: decode(pin.only) as PyMap<[FS, FS]> | null,
  apart: fsOr(decode(pin.apart)), holds: decode(pin.holds) as PyMap<FS> | null, counted: pin.counted,
  fixedMore: decode(pin.fixedMore) as Array<[Rule | null, string]>, loose: fsOr(decode(pin.loose)), even: fsOr(decode(pin.even)),
  onlyMisses: pin.onlyMisses,
};
const st = {
  progression: decode(pin.progression) as FS, masterShuffled: pin.masterShuffled, kingZora: decode(d.final.kingZora) as Rule | null,
  token: consts.TOKEN as string, triforceItem: consts.TRIFORCE_ITEM as string, dungeonItems: consts.DUNGEON_ITEMS as string[],
  tokenCounts: consts.TOKEN_COUNTS as number[], tokenWord: consts.TOKEN_WORD as string, countsAs: consts.COUNTS_AS as PyMap<string>,
  ruto: consts.RUTO as string,
};
const fnv = (text: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
};
for (let n = Number(from); n < Number(to); n++) {
  const rng = new PyRandom("probe:" + n);
  let body: string, what: string;
  try {
    const r = place(rng, args, st);
    const t = r.trace;
    what = `tries ${t.attempts} even moved ${t.evenMoved} left ${t.evenLeft} shared ${t.sharedFill}`;
    if (!(t.evenMoved || t.evenLeft || t.sharedFill)) continue;
    body = [...r.gives].map(([h, i]) => h + "=" + i).join("\n");
  } catch (e) {
    if (!(e instanceof PlaceError)) throw e;
    what = "error";
    body = "error: " + e.message;
  }
  console.log(`${n} ${fnv(body + "\n" + rng.getstate()[1].join(","))} ${what}`);
}
