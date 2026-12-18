// Stage C in the game: the hints' texts read, declared and checked.
//
// - The entry, making a seed (start 1): every stone line the seed's hints use and the cursed man's five lines are read in
//   each language the game has (read.text with { tags: true }: their opening tags and his own words, the player's game's,
//   kept in the plan, never in the mod) and packed with the worker's words (`withTexts`).
// - The content module (start 2): each label declared (declare_texts.ts: the content module imports no game API).
// - The entry, with the seed in force: each label read back in each language and compared (`checkTexts`).

import { read } from "longshot/content";
import * as romfs from "longshot/romfs";
import log from "longshot/log";
import { HOUSE_FILE, HOUSE_LABELS, LANGUAGES, STONE_FILE, STONE_FLOW, STONE_TALK_ID, decodeTexts, encodeSteps, packSteps, textDeclarations, unpackTexts, type SeedWords, type WithTexts } from "./texts.ts";


type Texts = Map<string, Map<string, string | null>>;
type Wait = () => Promise<void>;
type Reader = (language: string, file: string, label: string) => Promise<string | null>;
const gameRead: Reader = (language, file, label) => read.text(file, label, { language, tags: true });

/** How many frames the entry waits for the texts' reads at most (about 8 s at 60 fps): past it, no hints. */
export const TEXTS_DEADLINE_FRAMES = 480;
/** What the player is told when the seed is made without its hints */
const NO_HINTS = "This seed has no hints: its items are all placed, but the Gossip Stones and the Skulltula House say the game's own lines.";

/** At most this many read.text calls of this mod wait at once: Longshot holds 64, every mod's together. */
const IN_FLIGHT = 16;
const NO_LANGUAGE = Symbol("no archive of the language");

/** The longest stretch of the pool's work in one frame (wall clock): read.text of a file read once already answers at
 *  once, so the reads' continuations ran on in the frame. w2b6, seed 6161: 720 reads of 16 languages' files, a 50.2 ms
 *  frame, Longshot's fault (over 50 ms of CPU), the seed never made. Past this, the next job waits a frame. */
export const POOL_SLICE_MS = 8;
/** Reads started in one frame at most: the game's clock stands still within a frame (w2b7: seed 6161's make faulted at
 *  50.2 ms with the 8 ms slice alone), so the time check never ends a frame there; the count does. */
export const POOL_FRAME_READS = 32;

/** Each job run, IN_FLIGHT at a time; a read refused for the reads waiting (LimitError) is asked again a frame later.
 *  No frame's share of it over POOL_SLICE_MS or POOL_FRAME_READS reads started: then the jobs wait for the next frame
 *  (`now`: the clock, for the tests). */
export async function pool<T>(jobs: readonly (() => Promise<T>)[], wait: Wait, stop: { now: boolean } = { now: false },
  now: () => number = Date.now): Promise<T[]> {
  const out: T[] = new Array(jobs.length);
  let next = 0, sliceAt = now(), started = 0, waiting: Promise<void> | null = null;
  // (the frame's share asked right before each job starts, with no await between: the workers resumed together would
  //  each start one otherwise. One wait shared by every worker: the new slice starts after it)
  const frameEnd = (): Promise<void> => (waiting ??= wait().then(() => { sliceAt = now(); started = 0; waiting = null; }));
  const worker = async (): Promise<void> => {
    while (next < jobs.length && !stop.now) {
      while (started >= POOL_FRAME_READS || now() - sliceAt > POOL_SLICE_MS) await frameEnd();
      if (next >= jobs.length || stop.now) break;
      const k = next++;
      started++;
      for (;;) {
        try { out[k] = await jobs[k](); break; } catch (e) {
          if (!(e instanceof Error && (e.name === "LimitError" || /reads wait already/.test(e.message)))) throw e;
          await wait();
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(IN_FLIGHT, jobs.length) }, worker));
  return out;
}

/** read.text of `labels` in every language the game has (one the game has no archive of is ArgumentError: left out). */
async function readAll(file: string, labels: readonly string[], wait: Wait, reader: Reader, stop: { now: boolean }): Promise<Texts> {
  const pairs = LANGUAGES.flatMap((language) => labels.map((label) => [language, label] as const));
  const got = await pool(pairs.map(([language, label]) => async () => {
    try {
      return await reader(language, file, label);
    } catch (e) {
      if (e instanceof Error && e.name === "ArgumentError") return NO_LANGUAGE;
      throw e;
    }
  }), wait, stop);
  const out: Texts = new Map();
  pairs.forEach(([language, label], k) => {
    if (got[k] === NO_LANGUAGE) return;
    if (!out.has(language)) out.set(language, new Map());
    out.get(language)!.set(label, got[k] as string | null);
  });
  for (const [language] of out) if (pairs.some(([l], k) => l === language && got[k] === NO_LANGUAGE)) out.delete(language);
  return out;
}

/** How the entry makes the texts: its frame wait, whether a plan fits the restart settings and Longshot's declarations,
 *  its words on screen; `read` for the tests (read.text otherwise). */
export interface TextsWay {
  readonly wait: Wait;
  /** whether the plan fits: may wait frames between its own steps (the entry: the declarations, a frame, the parts) */
  readonly fits: (plan: object) => boolean | Promise<boolean>;
  readonly tell: (text: string) => void;
  readonly read?: Reader;
  /** each step of the work after the reads, named as it ends (the tests count them a frame) */
  readonly mark?: (step: string) => void;
  /** the clock each step is timed by in the log (the entry: longshot/time's now; none: not timed) */
  readonly now?: () => number;
}

/** A step this long is logged as it ends (one longer would come near Longshot's fault); the others only summed. */
const STEP_SAID_MS = 5;

/** Each step of `steps` in a frame of its own: a frame waited before each. With `way.now`, a step of STEP_SAID_MS or
 *  more logged as it ends, and one line at the end: the steps, their time in all and the longest (w2b8: which step of
 *  the texts took Longshot's 50 ms; w2b9: 97 steps, a line each, were 65 ms in all, the longest 2.1 ms). */
async function stepped<T>(steps: Generator<string, T>, way: TextsWay, what: string): Promise<T> {
  const took: [string, number][] = [];
  let r: IteratorResult<string, T>;
  do {
    await way.wait();
    const t = way.now?.();
    r = steps.next();
    if (r.done) break;
    way.mark?.(r.value);
    if (t !== undefined && way.now) {
      const ms = way.now() - t;
      took.push([r.value, ms]);
      if (ms >= STEP_SAID_MS) log.warn(`texts: ${r.value}: ${ms.toFixed(1)} ms`);
    }
  } while (!r.done);
  if (took.length) {
    const longest = [...took].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, ms]) => `${n} ${ms.toFixed(1)}`).join(", ");
    log.info(`texts: ${what}: ${took.length} steps, ${took.reduce((n, [, ms]) => n + ms, 0).toFixed(1)} ms in all, the longest ${longest} ms`);
  }
  return r.value;
}

/**
 * The plan with the seed's texts (start 1): read in the game, packed. No words (hints and house off): as it is. Reads not
 * done in TEXTS_DEADLINE_FRAMES, none read, or a plan that still does not fit after dropping the house list: the plan without them, and
 * the player told the seed has no hints (its items are all there; only the stones' and the house's words are the game's).
 */
export async function withTexts<P extends object>(plan: P, words: SeedWords | undefined, way: TextsWay): Promise<P & WithTexts> {
  if (!words || (!words.stones.length && !words.house)) return plan;
  const t0 = Date.now();
  const without = (why: string): P => {
    log.error(`texts: ${why}: the seed is made without its hints`);
    way.tell(NO_HINTS);
    return plan;
  };
  const reader = way.read ?? gameRead, stop = { now: false };
  const reads = (async () => [
    words.stones.length ? await readAll(STONE_FILE, words.stones.map(([l]) => l), way.wait, reader, stop) : new Map(),
    words.house ? await readAll(HOUSE_FILE, HOUSE_LABELS, way.wait, reader, stop) : new Map(),
  ] as const)();
  const late = (async () => {
    for (let k = 0; k < TEXTS_DEADLINE_FRAMES && !stop.now; k++) await way.wait();
    return null;
  })();
  let got: readonly [Texts, Texts] | null;
  try {
    got = await Promise.race([reads, late]);
  } catch (e) {
    stop.now = true;
    return without(`the reads failed (${e instanceof Error ? e.message : String(e)})`);
  }
  stop.now = true;
  if (!got) return without(`not read in ${TEXTS_DEADLINE_FRAMES} frames`);
  // (each step in a frame of its own, a language's stone tags or one house line a step: w2b8, the texts packed and
  //  encoded in one frame took Longshot's 50 ms)
  const packed = await stepped(packSteps(words, got[0], got[1]), way, "packed");
  const tx = await stepped(encodeSteps(packed), way, "encoded");
  await way.wait();
  const missing = packed.S.reduce((n, [, , i]) => n + [...i].filter((c) => c === "-").length, 0) +
    packed.B.reduce((n, [, i]) => n + i.filter((x) => x < 0).length, 0);
  log.info(`texts: ${packed.S.length} stone lines and ${packed.B.length} house lines in ${packed.L.length} languages ` +
    `(${packed.L.join(",")}), ${packed.P.length} kinds of opening tags, ${missing} not read; ${JSON.stringify(tx).length} bytes in the plan; ${Date.now() - t0} ms`);
  way.mark?.("texts said");
  if (!packed.L.length) return without("no language's texts were read");
  const out = { ...plan, tx };
  await way.wait();
  if (await way.fits(out)) return out;
  if (tx.B.length && tx.S.some(([, , tags]) => /[^-]/.test(tags))) {
    // The house has its own dictionary. Reuse the encoded stone lines and
    // flow flag without repeating any reads or work on the other languages.
    const smaller = { ...plan, tx: { ...tx, H: null, B: [], O: [] } };
    await way.wait();
    if (await way.fits(smaller)) {
      log.info("texts: kept the Gossip Stones, omitted the Skulltula House list to fit");
      way.tell("The Gossip Stones have hints. The Skulltula House list did not fit this seed.");
      return smaller;
    }
  }
  return without(`the plan with them (${textDeclarations(out)} text declarations) does not fit`);
}

/** Read back in the game (a start with the seed in force): how many labels of how many languages say what the plan says. */
export async function checkTexts(plan: object, wait: Wait,
  load: (path: string) => Promise<ArrayBuffer> = (path) => romfs.load(path, { zstd: true })): Promise<boolean> {
  const tx = (plan as WithTexts).tx;
  if (!tx) return true;
  const all = unpackTexts(decodeTexts(tx));
  let ok = 0, n = 0;
  const bad: string[] = [];
  const asks = all.flatMap(([file, label, by]) => Object.keys(by).map((language) => [file, label, language, by[language]] as const));
  const got = await pool(asks.map(([file, label, language]) => () => read.text(file, label, { language, tags: true })), wait);
  asks.forEach(([, label, language, want], k) => {
    n++;
    if (got[k] !== null && same(got[k]!, want)) ok++;
    else if (bad.length < 4) bad.push(`${language} ${label}: ${JSON.stringify((got[k] ?? "null").slice(0, 80))}`);
  });
  const stones = all.filter(([f]) => f === STONE_FILE).length, house = all.length - stones;
  log.info(`check texts: ${ok} of ${n} as the seed says (${stones} stone lines, ${house} house lines)`);
  for (const b of bad) log.warn(`check texts: ${b}`);
  let flowOk = true;
  if (decodeTexts(tx).F) {
    // the served flow holds the mod's event (its name: the mod's game name, a "." and the id)
    flowOk = false;
    try {
      log.info(`check texts: reading ${STONE_FLOW}`);
      const b = new Uint8Array(await load(STONE_FLOW));   // (the entry's: asked again when not answered)
      const want = [...`.${STONE_TALK_ID}`].map((c) => c.charCodeAt(0));
      // (a plain loop: a callback has 5 ms of CPU time)
      for (let i = b.indexOf(want[0]); i >= 0 && i + want.length <= b.length && !flowOk; i = b.indexOf(want[0], i + 1)) {
        let k = 1;
        while (k < want.length && b[i + k] === want[k]) k++;
        flowOk = k === want.length;
      }
    } catch (e) {
      log.warn(`check texts: ${STONE_FLOW}: ${e instanceof Error ? e.message : String(e)}`);
    }
    log.info(`check texts: the stones' flow ${flowOk ? "has" : "has not"} the mod's check (${STONE_TALK_ID})`);
  }
  return ok === n && flowOk;
}

/** The same text, a tag read by its name (`{page}`) or written by its numbers (`{tag:0.4}`): one tag. */
const same = (got: string, want: string): boolean => got.split("{page}").join("{tag:0.4}") === want.split("{page}").join("{tag:0.4}");
