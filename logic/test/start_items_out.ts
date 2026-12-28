// @way2-check suite=rules needs=data seconds=60 why="what Link starts with takes itself out of a rule and nothing else: what every way of a rule asks is asked with the start item too, but for the item; else a step that knows a way by its kit or its song passed it by"
// Bug 788 and its twin: the seed maker takes the start items out of the rules, and a step after that which knows a way by an
// item in it no longer finds it. The Door of Time's step did so with the Bomb Bag; the first ocarina's step did so with a
// song: Link holds the Song of Time and no ocarina, the mod's door wants both (mod/src/timedoor.ts), and no rule asked for the
// road to Saria's ocarina. This compares two makings of one seed, with the start item and without, doors at home and moved.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const START = new Map<string, any[]>(raw.consts.START_ITEMS), ALSO = new Map<string, string[]>(raw.consts.START_ALSO);
const KIT = ["BB", "SL", "BM", "KS", "HS", "GB", "SG", "BO", "ZT", "HB", "SS"], SONG = ["ZL", "EP", "SR", "SU", "ST", "SO", "RQ"];
const FIRST = { rando_ocarinas: 0, rando_songs: 3, rando_open_forest: 0 };   // (the first ocarina is Saria's, after the Deku Tree)
const problems: string[] = [], seen = { rules: 0, runs: 0, asked: 0, longer: 0 };
for (const [name, g, more, codes] of [
  ["the Door closed", 1, { rando_open_door: 0 }, KIT], ["the Door closed, the Deku Tree shut", 1, { rando_open_door: 0, rando_open_deku: 0 }, ["KS", "SL"]],
  ["Standard, Mixed, the Door closed, pots", 2, { rando_open_door: 0, rando_entrances: 4, rando_pots: 1 }, ["BB", "BM", "HS"]],
  ["Saria's ocarina", 1, FIRST, [...SONG, "BB", "SL", "KS", "FO"]], ["Saria's ocarina, Everything", 3, { ...FIRST, rando_pots: 1 }, ["ZL", "ST", "SO"]],
  ["Saria's ocarina, the Door closed", 1, { ...FIRST, rando_open_door: 0 }, ["ZL", "SO", "BB"]],
] as [string, number, any, string[]][]) {
  const ini = { ...presetSettings(g, false), ...more } as any, plain = observe69(1, ini) as any;
  for (const code of codes) {
    let run: any;
    try { run = observe69(1, { ...ini, rando_start_items: code }); } catch (e) { problems.push(`${name}, ${code} from the start: not made: ${String((e as Error).message).slice(0, 90)}`); continue; }
    const own = [START.get(code)![0], ...(ALSO.get(code) ?? [])] as string[], held = new Set<string>(own);
    // (an ocarina from the start answers for the whole of Saria's road)
    if (code === "FO") for (const i of (plain.raw.OCARINA_GIFT.need.a as string[])) held.add(i);
    seen.runs++;
    const look = (now: any, was: any, what: string): void => {
      if (now == null || was == null) return;
      seen.rules++;
      const all = (r: any): Set<string> => { const ws = waysOf(r) as any[]; return new Set(ws.length ? ws[0].a.filter((i: string) => ws.every((w) => w.has(i))) : []); };
      const asks = all(now), old = [...all(was)].filter((i) => !held.has(i)), gone = old.filter((i) => !asks.has(i)), back = [...asks].filter((i) => own.includes(i));
      if (old.length) seen.asked++;
      // (a rule has a length limit: without the item one more way may fit, beside all the old ones, word for word)
      const key = (w: string[]): string => [...w].sort().join("+"), ways = new Set((waysOf(now) as any[]).map((w) => key(w.a)));
      const lean = (waysOf(was) as any[]).map((w) => w.a.filter((i: string) => !held.has(i)) as string[]);
      const still = lean.filter((w) => !lean.some((v) => v !== w && v.length < w.length && v.every((i) => w.includes(i)))).every((w) => ways.has(key(w)));
      if (gone.length && still) seen.longer++;
      else if (gone.length) problems.push(`${name}, ${code} from the start: ${what} no longer asks ${gone.join(", ")}`);
      // (the Tracker's lines may name it: Link holds it there)
      if (back.length && !what.startsWith("the Tracker")) problems.push(`${name}, ${code} from the start: ${what} asks for ${back.join(", ")}, which Link holds and no place gives`);
    };
    for (const [h, rule] of run.made.needs) look(rule, plain.made.needs.get(h), h);
    look(run.made.kingZora, plain.made.kingZora, "King Zora");
    const lines = new Map<string, any>(Object.values(plain.tr?.rows ?? {}).flat() as any[]);
    for (const [h, rule] of Object.values(run.tr?.rows ?? {}).flat() as any[]) look(rule, lines.get(h), "the Tracker's line of " + h);
  }
}
assert.deepEqual(problems.slice(0, 12), [], problems.length + " problems");
assert.ok(seen.rules > 5000 && seen.asked > 2000 && seen.longer < 20, JSON.stringify(seen));
// (the menu itself: 19 of its first 40 numbers could not be finished)
for (const seed of [1, 3, 4, 6]) {
  const h = huntOne(seed, { ...presetSettings(1, false), ...FIRST, rando_start_items: "ST" }) as any;
  assert.ok(h.seedInput && h.possible, `the Song of Time from the start, seed ${seed}: ${h.notMade ?? "cannot be finished"}`);
}
console.log("start_items_out: ok", JSON.stringify(seen));
