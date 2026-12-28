// A time limit held on a PC that other programs load (a game running beside the tests, a build, another agent's run).
// One sample of a step's time is its work plus whatever the PC did meanwhile, and that only ever adds: of a few runs
// of the same step, the least is the nearest to the work itself. So a limit is asked of the least, not of one sample.
// The limit is the caller's own, unchanged: work that really grew is over it in every run, and fails every time.
import log from "longshot/log";

/** One run's numbers: a time, or a row of times whose place i is the same work in every run (a frame's script time
 *  by the frame's number after a start, where the work goes by the frame count). */
export type Sample<K extends string> = Record<K, number | readonly number[]>;

/** A row's places as the busiest of each place and its two neighbours: work that lands a frame earlier or later in
 *  another run is then still met by it there, and is not lost when the least of the runs is taken place by place. */
export const withNeighbours = (row: readonly number[]): number[] => row.map((_v, i) => Math.max(...row.slice(Math.max(0, i - 1), i + 2)));

/** What the runs so far say of one number: a time's least; a row's busiest place, each place the least of the runs
 *  (with its neighbours, and over the places every run has; a run with fewer places than another has no least
 *  for the rest, and they count as they are). One run alone: the time itself, the row's busiest place. */
export function leastCost(runs: readonly (number | readonly number[])[]): number {
  if (!runs.length) return NaN;
  if (runs.every((r) => typeof r === "number")) return Math.min(...(runs as number[]));
  const rows = runs.map((r) => withNeighbours(typeof r === "number" ? [r] : r));
  const longest = Math.max(...rows.map((r) => r.length));
  let most = -Infinity;
  for (let i = 0; i < longest; i++) {
    const here = rows.filter((r) => i < r.length).map((r) => r[i]);
    most = Math.max(most, here.length === rows.length ? Math.min(...here) : Math.max(...here));
  }
  return most;
}

/** Runs `step` (the same work each time: the caller sees to it) up to `most` times and gives each number's cost by
 *  the runs made (leastCost). It runs again only while a cost is not yet under its limit (`cost < limit`, the
 *  caller's own assertion): runs under every limit settle it, more could only lower a cost. Every run is logged with
 *  its own busiest. The caller asserts on `cost` with the same limits. `limits` given as a function is asked after
 *  each run (a limit that goes by a measure of the PC taken with the runs; it may only come down from run to run,
 *  or runs that settled nothing would be taken as settling it). */
export async function leastOf<K extends string>(what: string, limits: Record<K, number> | (() => Record<K, number>),
    step: (run: number) => Promise<Sample<K>>, most = 3,
    say: (text: string) => void = (text) => log.info(text)): Promise<{ cost: Record<K, number>; runs: Sample<K>[] }> {
  const limitsNow = typeof limits === "function" ? limits : (): Record<K, number> => limits;
  const keys = Object.keys(limitsNow()) as K[], runs: Sample<K>[] = [];
  const cost = (): Record<K, number> => Object.fromEntries(keys.map((k) => [k, leastCost(runs.map((r) => r[k]))])) as Record<K, number>;
  for (let run = 0; run < most; run++) {
    const got = await step(run);
    runs.push(got);
    const now = cost(), limit = limitsNow(), over = keys.filter((k) => !(now[k] < limit[k]));
    say(`[measure] ${what}, run ${run + 1} of at most ${most}: ${keys.map((k) => `${k} ${leastCost([got[k]]).toFixed(2)} (least of the runs ${now[k].toFixed(2)}, limit ${limit[k].toFixed(2)})`).join(", ")}; ` +
      (over.length ? `not under its limit: ${over.join(", ")}${run + 1 < most ? ": run again" : ": no run left"}` : "under every limit"));
    if (!over.length) break;
  }
  return { cost: cost(), runs };
}
