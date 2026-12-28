// @way2-check suite=library needs=none why="the check of one seed, shared by place_diff.ts and place.test.ts"
// The check of one seed, shared by place_diff.ts (Node) and place.test.ts (Longshot's QuickJS): no Node imports.
// d: one dump of place/tools/export_place.py (its `points` may be left out but for points.keys). consts: decoded.
// For each seed, two checks:
//   whole:  makeNeeds (logic/src/needs.ts) -> prepare -> place, from main()'s inputs alone: the generator made from its
//           seed text, every argument made in TypeScript;
//   alone:  place() on Python's own recorded arguments and generator state.
// Each compares every check's item, in gives' order, the stays, the spheres and the generator's state after (or the
// same error). The arguments `whole` made are compared with Python's too, to say where a difference begins.

import { decode, FS, PyMap, ruleKey, type Rec, type Rule } from "../../logic/src/py.ts";
import { makeNeeds, type Inputs, type Streams, type Tables, type UserRule } from "../../logic/src/needs.ts";
import { PyRandom } from "../../rng/random.ts";
import { place, PlaceError, type PlaceArgs, type PlaceResult, type PlaceSpot } from "../src/place.ts";
import { prepare, type Pin } from "../src/prep.ts";

export interface SeedCheck { ok: boolean; line: string; problems: string[]; ms: Record<string, number> }

const fsOr = (v: unknown): FS => (v instanceof FS ? v : new FS((v as string[]) ?? []));
const setsKey = (m: PyMap<FS> | null): string => (m ? [...m].map(([h, s]) => h + "=" + s.key).sort().join(";") : "None");
/** a short digest of a text (FNV-1a): slim.ts puts the holds' digests in a QuickJS fixture in place of the holds */
export const fnv = (text: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
};
const isDigest = (v: unknown): v is { digest: string } => !!v && typeof v === "object" && "digest" in (v as object);
/** holds as a dump has them (pyjson) or as a slim fixture has them (a digest): the same digest */
export const holdsDigest = (v: unknown): string => (isDigest(v) ? v.digest : fnv(setsKey(decode(v) as PyMap<FS> | null)));
const pairKey = (xs: Array<[FS, FS]> | null): string => (xs ? xs.map(([a, b]) => a.key + "/" + b.key).join(";") : "None");
const onlyKey = (m: PyMap<[FS, FS]> | null): string => (m && m.size ? [...m].map(([h, [a, b]]) => h + "=" + a.key + "/" + b.key).join(";") : "None");

interface Out { error?: string; gives?: PyMap<string>; stays?: Map<string, number>; spheres?: string[][] | null; state: number[] }

function run(rng: PyRandom, args: PlaceArgs, st: Parameters<typeof place>[2]): [Out, PlaceResult | null, number] {
  const t0 = now();
  try {
    const r = place(rng, args, st);
    return [{ gives: r.gives, stays: r.stays, spheres: r.spheres, state: rng.getstate()[1] as number[] }, r, now() - t0];
  } catch (e) {
    if (!(e instanceof PlaceError)) throw e;
    return [{ error: (e as Error).message, state: rng.getstate()[1] as number[] }, null, now() - t0];
  }
}

function compare(want: any, got: Out): string[] {
  const bad: string[] = [];
  if ("error" in want || got.error !== undefined) {
    if (want.error !== got.error) bad.push(`error: py ${want.error ?? "(none)"} ts ${got.error ?? "(none)"}`);
  } else {
    const gives = decode(want.gives) as PyMap<string>;
    const g = [...got.gives!], w = [...gives];
    if (g.length !== w.length) bad.push(`gives: py ${w.length} ts ${g.length}`);
    for (let k = 0; k < Math.min(g.length, w.length); k++) {
      if (g[k][0] !== w[k][0] || g[k][1] !== w[k][1]) {
        bad.push(`gives #${k}: py ${w[k][0]}=${w[k][1]} ts ${g[k][0]}=${g[k][1]}`);
        break;
      }
    }
    const stays = decode(want.stays) as PyMap<number>;
    if (JSON.stringify([...stays]) !== JSON.stringify([...got.stays!])) bad.push("stays differ");
    if (JSON.stringify(want.spheres) !== JSON.stringify(got.spheres)) bad.push("spheres differ");
  }
  if (JSON.stringify(want.state) !== JSON.stringify(got.state)) bad.push("generator state after differs");
  return bad;
}


let now: () => number = () => Date.now();

export function checkSeed(consts: Record<string, unknown>, T: Tables, d: any, clock: () => number): SeedCheck {
  now = clock;
  const label = `${d.label} seed ${d.seed}${d.try ? " try " + d.try : ""}`;
  const pin = d.placeIn, pout = d.placeOut;
  const problems: string[] = [];

  // ---- alone: Python's own arguments ----
  // (a slim fixture, QuickJS's, has the holds as a digest: no `alone` there, Node's run has done it)
  const alone = !isDigest(pin.holds);
  const pyArgs: PlaceArgs = {
    spots: decode(pin.spots) as PyMap<PlaceSpot>, which: pin.which, keysMode: pin.keysMode,
    needs: pin.logic ? (decode(d.final.needs) as PyMap<Rule | null>) : null,
    bound: pin.bound === null ? null : (decode(pin.bound) as Array<[FS, FS]>), only: decode(pin.only) as PyMap<[FS, FS]> | null,
    apart: fsOr(decode(pin.apart)), holds: alone ? (decode(pin.holds) as PyMap<FS> | null) : null, counted: pin.counted,
    fixedMore: decode(pin.fixedMore) as Array<[Rule | null, string]>, loose: fsOr(decode(pin.loose)), even: fsOr(decode(pin.even)),
    onlyMisses: pin.onlyMisses,
  };
  const pyState = {
    progression: decode(pin.progression) as FS, masterShuffled: pin.masterShuffled, kingZora: decode(d.final.kingZora) as Rule | null,
    token: consts.TOKEN as string, triforceItem: consts.TRIFORCE_ITEM as string, dungeonItems: consts.DUNGEON_ITEMS as string[],
    tokenCounts: consts.TOKEN_COUNTS as number[], tokenWord: consts.TOKEN_WORD as string, countsAs: consts.COUNTS_AS as PyMap<string>,
    ruto: consts.RUTO as string,
  };
  let resA: PlaceResult | null = null, msA = 0;
  if (alone) {
    const rngA = new PyRandom(0);
    rngA.setstate([3, pin.state, null]);
    let outA: Out;
    [outA, resA, msA] = run(rngA, pyArgs, pyState);
    for (const p of compare(pout, outA)) problems.push("alone: " + p);
  }

  // ---- whole: from main()'s inputs ----
  const inp: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d.inputs as Record<string, unknown>)) inp[k] = decode(v);
  const settings: Rec = {};
  for (const [k, v] of inp.settings as PyMap) settings[k] = v;
  for (const k of ["soil", "potTable"]) inp[k] = new FS(inp[k] as string[]);
  inp.lessonFlagged = d.lesson.read ? new FS(d.lesson.flagged) : null;
  const inputs = { ...inp, settings } as unknown as Inputs;
  const s = d.streams ?? {};
  const streams: Streams = {
    shopPrices: s.shopPrices ?? [],
    fairyPrices: s.fairyPrices === undefined || s.fairyPrices === null ? null : (decode(s.fairyPrices) as PyMap<number>),
    entrances: (s.entrances ?? []).map((e: unknown) => decode(e) as PyMap<string>),
    fights: s.fights === undefined || s.fights === null ? null : (decode(s.fights) as PyMap<string>),
  };
  const users = new PyMap<UserRule[]>();
  for (const [h, rs] of decode(d.user) as PyMap<Rec[]>) {
    users.set(h, rs.map((r) => ({ only: r.only as boolean, ways: r.ways as Array<[PyMap<number>, boolean]> })));
  }
  const t0 = now();
  const made = makeNeeds(consts, T, inputs, streams, users);
  const t1 = now();
  const keys = d.points.keys;
  if (fnv(setsKey(made.place.holds)) !== holdsDigest(keys.holds)) problems.push("whole: holds (before place_in) differ");
  if (onlyKey(made.place.lessonOnly) !== onlyKey(decode(keys.lessonOnly) as PyMap<[FS, FS]>)) problems.push("whole: lesson_only differs");
  const pyNeeds = decode(d.final.needs) as PyMap<Rule | null>;
  let nNeeds = 0;
  for (const [h, r] of pyNeeds) if (ruleKey(made.needs.get(h)) !== ruleKey(r)) nNeeds++;
  if (pin.logic && nNeeds) problems.push(`whole: ${nNeeds} rules differ at place()`);
  const pins = (pin.pins as Pin[]) ?? [];
  const prep = prepare(consts, made, settings, inputs.which, inputs.keys_mode, inputs.draw as unknown as number, pins);
  const t2 = now();
  const A = prep.args;
  const wantSpots = [...pyArgs.spots].map(([h, x]) => h + "=" + x.join("|")).join(";");
  if ([...A.spots].map(([h, x]) => h + "=" + x.join("|")).join(";") !== wantSpots) problems.push("whole: place's spots differ");
  if (pairKey(A.bound) !== pairKey(pyArgs.bound)) problems.push("whole: bound differs");
  if (onlyKey(A.only) !== onlyKey(pyArgs.only)) problems.push("whole: only differs");
  if (A.apart.key !== pyArgs.apart.key) problems.push("whole: apart differs");
  if (!alone && fnv(setsKey(A.holds)) !== holdsDigest(pin.holds)) problems.push("whole: holds differ");
  if (alone && setsKey(A.holds) !== setsKey(pyArgs.holds)) {
    const w = pyArgs.holds ?? new PyMap<FS>(), g = A.holds ?? new PyMap<FS>();
    const diff = [...new Set([...w.keys(), ...g.keys()])].filter((h) => w.get(h)?.key !== g.get(h)?.key);
    problems.push(`whole: holds differ at ${diff.length} spots, e.g. ${diff[0]}: py ${w.get(diff[0])?.a.join(",")} ts ${g.get(diff[0])?.a.join(",")}`);
  }
  if (A.counted !== pyArgs.counted) problems.push("whole: counted differs");
  if (A.fixedMore.map(([r, i]) => ruleKey(r) + i).join(";") !== pyArgs.fixedMore.map(([r, i]) => ruleKey(r) + i).join(";")) problems.push("whole: fixed_more differs");
  if (A.loose.key !== pyArgs.loose.key) problems.push("whole: loose differs");
  if (A.even.key !== pyArgs.even.key) problems.push("whole: even differs");
  if (prep.state.progression.key !== pyState.progression.key) problems.push("whole: PROGRESSION differs");
  if (prep.state.masterShuffled !== pyState.masterShuffled) problems.push("whole: MASTER_SHUFFLED differs");
  if (JSON.stringify(prep.rng.getstate()[1]) !== JSON.stringify(pin.state)) problems.push(`whole: the generator (${prep.seedText}) is not Python's`);
  const [outB, resB, msB] = run(prep.rng, A, prep.state);
  for (const p of compare(pout, outB)) problems.push("whole: " + p);

  const tr = (resA ?? resB)?.trace;
  const what = pout.error ? `error "${pout.error.slice(0, 40)}..."` : `${(decode(pout.gives) as PyMap).size} given`;
  const notes = tr ? `tries ${tr.attempts}${tr.evenMoved ? ", even moved " + tr.evenMoved : ""}${tr.evenLeft ? ", even left " + tr.evenLeft : ""}` +
    `${tr.sharedFill ? ", shared fill" : ""}${tr.onlyMissSpare || tr.onlyMissSongs ? `, only_misses ${tr.onlyMissSpare}/${tr.onlyMissSongs}` : ""}` : "";
  const ok = problems.length === 0;
  const line = (`${label}: ${ok ? "SAME" : "DIFF"}: ${what}; ${notes}; py place ${pout.ms.toFixed(0)} ms, ts place ${msA.toFixed(0)}/${msB.toFixed(0)} ms, ` +
    `makeNeeds ${(t1 - t0).toFixed(0)} ms, prepare ${(t2 - t1).toFixed(0)} ms${pins.length ? `, ${pins.length} pins` : ""}`);
  return { ok, line, problems, ms: { makeNeeds: t1 - t0, prepare: t2 - t1, place: msB, alone: msA, python: pout.ms } };

}
