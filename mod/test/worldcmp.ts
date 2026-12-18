// The comparison of two worlds, field by field (C1): the reference (export_seed.py --world's, slimmed: what the seeds
// were made from until now) against the world read at run time (src/worldread.ts). Every field the seed maker reads:
// the map files and their order, each file's dropKey, parses, skipped and stones, each actor's hash, h32, Gyaml, Name,
// Translate, Rotate, Scale and Dynamic entries (name, BYML type, value) in the file's order, the stones' labels and
// the lesson names. Used by tools/diff_world.ts (Node, files on disk) and test/world.game.test.ts (the game).
// Not shipped (test/).

import type { World, WorldActor, WorldFile } from "../src/port/pipeline/src/front.ts";

export interface WorldDiff {
  same: boolean;
  /** what was compared: [the reference's count, the same in the other] */
  counts: Record<string, [number, number]>;
  /** the differences found, in words (at most `max`; `more` the rest's count) */
  diffs: string[];
  more: number;
  /** zeros kept as -0 in either (make_local's JSON wrote them as 0: compared as equal, counted here) */
  negZeros: [number, number];
}

const ACTOR_FIELDS = ["h", "h32", "g", "n", "t", "r", "s", "d"] as const;

/** two values the same: numbers by value (0 and -0 the same), lists and objects part by part */
function eq(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") return a === b || (a !== a && b !== b);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => eq(x, b[i]));
  return false;
}

const short = (v: unknown): string => { const s = JSON.stringify(v) ?? "undefined"; return s.length > 90 ? s.slice(0, 90) + "..." : s; };

export function compareWorlds(ref: World, got: World, max = 40): WorldDiff {
  const diffs: string[] = [];
  let more = 0;
  const say = (s: string): void => { if (diffs.length < max) diffs.push(s); else more++; };
  const counts: Record<string, [number, number]> = { files: [ref.files.length, 0], skipped: [0, 0], dropKey: [0, 0], parses: [0, 0], stones: [0, 0], actors: [0, 0],
    h: [0, 0], h32: [0, 0], g: [0, 0], n: [0, 0], t: [0, 0], r: [0, 0], s: [0, 0], d: [0, 0], dynamicEntries: [0, 0], stoneLabels: [ref.stoneLabels?.length ?? -1, 0],
    lessonFlagged: [ref.lessonFlagged?.length ?? -1, 0] };
  const negZeros: [number, number] = [0, 0];
  const neg = (w: World): number => {
    let n = 0;
    const z = (v: number[] | undefined): void => { for (const x of v ?? []) if (Object.is(x, -0)) n++; };
    for (const f of w.files) { for (const a of f.actors) { z(a.t); z(a.r); z(a.s); } for (const [, at] of f.stones ?? []) z(at); }
    return n;
  };
  negZeros[0] = neg(ref);
  negZeros[1] = neg(got);
  // the files, in order
  const refRels = ref.files.map((f) => f.rel), gotRels = got.files.map((f) => f.rel);
  if (!eq(refRels, gotRels)) {
    const g = new Set(gotRels), r = new Set(refRels);
    const missing = refRels.filter((x) => !g.has(x)), extra = gotRels.filter((x) => !r.has(x));
    if (missing.length) say(`${missing.length} map files of the reference not read: ${missing.slice(0, 4).join(", ")}`);
    if (extra.length) say(`${extra.length} map files read that the reference lacks: ${extra.slice(0, 4).join(", ")}`);
    if (!missing.length && !extra.length) say("the map files are in another order");
  }
  const byRel = new Map(got.files.map((f) => [f.rel, f] as const));
  for (const a of ref.files) {
    const b = byRel.get(a.rel);
    if (!b) continue;
    counts.files[1]++;
    const one = (k: "dropKey" | "parses", x: WorldFile, c: [number, number], i: 0 | 1): void => { if (x[k]) c[i]++; };
    one("dropKey", a, counts.dropKey, 0); one("dropKey", b, counts.dropKey, 1);
    one("parses", a, counts.parses, 0); one("parses", b, counts.parses, 1);
    if (a.skipped !== undefined) counts.skipped[0]++;
    if (b.skipped !== undefined) counts.skipped[1]++;
    if ((a.skipped !== undefined) !== (b.skipped !== undefined)) say(`${a.rel}: skipped ${short(a.skipped)} / ${short(b.skipped)}`);
    if (a.dropKey !== b.dropKey) say(`${a.rel}: dropKey ${a.dropKey} / ${b.dropKey}`);
    if (a.parses !== b.parses) say(`${a.rel}: parses ${a.parses} / ${b.parses}`);
    counts.stones[0] += a.stones?.length ?? 0;
    counts.stones[1] += b.stones?.length ?? 0;
    if ((a.stones === undefined) !== (b.stones === undefined) || !eq(a.stones ?? [], b.stones ?? [])) say(`${a.rel}: stones ${short(a.stones)} / ${short(b.stones)}`);
    counts.actors[0] += a.actors.length;
    counts.actors[1] += b.actors.length;
    if (a.actors.length !== b.actors.length) { say(`${a.rel}: ${a.actors.length} actors / ${b.actors.length}`); }
    const n = Math.min(a.actors.length, b.actors.length);
    for (let i = 0; i < a.actors.length || i < b.actors.length; i++) {
      const x: WorldActor | undefined = a.actors[i], y: WorldActor | undefined = b.actors[i];
      for (const k of ACTOR_FIELDS) {
        if (x && x[k] !== undefined) counts[k][0]++;
        if (y && y[k] !== undefined) counts[k][1]++;
      }
      if (x?.d) counts.dynamicEntries[0] += x.d.length;
      if (y?.d) counts.dynamicEntries[1] += y.d.length;
      if (i >= n) continue;
      for (const k of ACTOR_FIELDS) {
        if ((x[k] === undefined) !== (y[k] === undefined) || (x[k] !== undefined && !eq(x[k], y[k])))
          say(`${a.rel} actor ${i} (${x.h ?? "no hash"} ${x.g ?? ""}): ${k} ${short(x[k])} / ${short(y[k])}`);
      }
      for (const k of Object.keys(y)) if (!(ACTOR_FIELDS as readonly string[]).includes(k)) say(`${a.rel} actor ${i}: a field ${k} the reference's form has not`);
    }
  }
  counts.stoneLabels[1] = got.stoneLabels?.length ?? -1;
  counts.lessonFlagged[1] = got.lessonFlagged?.length ?? -1;
  if ((ref.stoneLabels === null) !== (got.stoneLabels === null) || !eq(ref.stoneLabels ?? [], got.stoneLabels ?? [])) say(`stoneLabels ${short(ref.stoneLabels)} / ${short(got.stoneLabels)}`);
  if ((ref.lessonFlagged === null) !== (got.lessonFlagged === null) || !eq(ref.lessonFlagged ?? [], got.lessonFlagged ?? [])) say(`lessonFlagged ${short(ref.lessonFlagged)} / ${short(got.lessonFlagged)}`);
  return { same: diffs.length === 0, counts, diffs, more, negZeros };
}

/** The comparison in a few lines. */
export function diffText(d: WorldDiff): string[] {
  const out = [d.same ? "the same world: every field compared is the same" : `NOT the same: ${d.diffs.length + d.more} differences`];
  out.push(Object.entries(d.counts).map(([k, [a, b]]) => `${k} ${a}${a === b ? "" : " / " + b}`).join(", "));
  if (d.negZeros[0] || d.negZeros[1]) out.push(`zeros kept as -0: ${d.negZeros[0]} in the reference, ${d.negZeros[1]} in the other (compared as 0)`);
  out.push(...d.diffs);
  if (d.more) out.push(`... and ${d.more} more`);
  return out;
}
