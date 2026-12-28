// @way2-check suite=library needs=none why="the whole-seed check node.ts and seed.test.ts share"
import { NEW_PLACEMENT } from "../../mod/src/placement.ts";
// The whole-seed check, shared by node.ts (Node) and seed.test.ts (Longshot's QuickJS): no Node imports. One record of
// pipeline/tools/export_seed.py (Python's seed: each arrangement tried, the last one's decisions and text files) against
// makeSeed's, from the options file's text and the world alone.

import { makeSeed, type SeedOut, type Tables } from "../src/seed.ts";
import type { World } from "../src/front.ts";
import { FS } from "../../logic/src/py.ts";

export interface SeedCheck { ok: boolean; line: string; problems: string[]; ms: Record<string, number>; out: SeedOut }

const show = (v: unknown): string => JSON.stringify(v);
/** the UTF-8 bytes of a text as latin-1 text (the record has the files' raw bytes so) */
function latin1(text: string): string {
  let out = "";
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out += ch;
    else if (c < 0x800) out += String.fromCharCode(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out += String.fromCharCode(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out += String.fromCharCode(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** a value as logic/tools/pyjson.py enc() writes Python's (an int of 32 bits or more as {"h": its low 64 bits in hex}) */
function pyEnc(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "bigint" || (typeof v === "number" && Number.isInteger(v))) {
    const b = BigInt(v);
    return b > -(1n << 31n) && b < 1n << 31n ? Number(b) : { h: BigInt.asUintN(64, b).toString(16).padStart(16, "0") };
  }
  if (v instanceof FS) return { s: v.a.map(pyEnc).sort((x, y) => (show(x) < show(y) ? -1 : show(x) > show(y) ? 1 : 0)) };
  if (Array.isArray(v)) return v.map(pyEnc);
  if (v instanceof Map) return { m: [...v].map(([k, x]) => [pyEnc(k), pyEnc(x)]) };
  if (typeof v === "object") return { m: Object.entries(v as object).map(([k, x]) => [k, pyEnc(x)]) };
  return v;
}
/** a seed number's text as makeSeed takes it: a bigint past 2^53 */
const seedOf = (text: string): number | bigint => (Number.isSafeInteger(Number(text)) ? Number(text) : BigInt(text));

function listSame(name: string, mine: unknown[] | null | undefined, py: unknown[] | null | undefined, bad: string[]): number {
  if (mine == null || py == null) {
    if ((mine == null) !== (py == null)) bad.push(`${name}: ${mine == null ? "none" : "some"} vs Python ${py == null ? "none" : "some"}`);
    return 0;
  }
  if (mine.length !== py.length) bad.push(`${name}: ${mine.length} vs Python ${py.length}`);
  for (let i = 0; i < Math.min(mine.length, py.length); i++) {
    if (show(mine[i]) !== show(py[i])) {
      bad.push(`${name} #${i}: ${show(mine[i]).slice(0, 200)} vs Python ${show(py[i]).slice(0, 200)}`);
      return 0;
    }
  }
  return py.length;
}

export function checkRecord(rec: any, world: World, tables: Tables, clock: () => number, quick = false): SeedCheck {
  const problems: string[] = [];
  const t0 = clock();
  // (a player's check rules, read in text mode as main reads them)
  const tabs = rec.myRules ? { ...tables, checkRules: [...tables.checkRules.filter(([n]) => n !== "my_check_rules.txt"),
    ["my_check_rules.txt", (rec.myRules as string).replace(/\r\n?/g, "\n")] as [string, string]] } : tables;
  const seedText: string = rec.seedText ?? String(rec.seed);
  const out = makeSeed(rec.options, world, tabs, { seed: seedOf(seedText), crlf: true, clock, firstTry: rec.firstTry ?? 0,
    placement: rec.placement ?? NEW_PLACEMENT });
  const ms: Record<string, number> = { ...out.ms, all: clock() - t0 };
  const tries = rec.tries as any[];
  const first = tries[tries.length - 1];
  const last = first.second ?? first;   // (make()'s second go, USER_AGAIN: the seed as written)
  // (Python's outcome and words: a stop's SystemExit words; every arrangement retried: make()'s more_tries words; nothing
  //  to shuffle: main's line, export_seed.py's "nothing")
  let pyOutcome: string, pyMessage: string | undefined;
  if (last.decisions) pyOutcome = "made";
  else if (last.nothing !== undefined) [pyOutcome, pyMessage] = ["nothing", last.nothing];
  else if (last.retry && last === first) [pyOutcome, pyMessage] = ["stop", `${tries[0].retry} (Its next 4 arrangements were tried too.)`];
  else [pyOutcome, pyMessage] = ["stop", last.retry ?? last.stop];
  let compared = 0;
  if (!!first.second !== !!out.secondGo && out.outcome === "made") problems.push(`second go: ${!!out.secondGo} here, Python ${!!first.second}`);
  const label = `${rec.name} seed ${seedText}`;
  if (out.outcome !== pyOutcome) problems.push(`${out.outcome} here (${out.message ?? ""}), Python ${pyOutcome} (${pyMessage ?? ""})`);
  else if (pyOutcome !== "made") {
    if (out.message !== pyMessage) problems.push(`the words: ${show(out.message)} vs Python ${show(pyMessage)}`);
    else compared++;
  }
  // (main's front: `a`, which, keys_mode, logic_now, shield_shelf, the placement and the seed, where Python got so far)
  const pf = tries[0].front;
  if (pf && out.front) {
    const F = out.front;
    const py = new Map<string, unknown>((pf.settings.m as Array<[string, unknown]>));
    const mine = new Map<string, unknown>(Object.entries(F.a).map(([k, v]) => [k, pyEnc(v)]));
    for (const k of new Set([...py.keys(), ...mine.keys()])) {
      if (!py.has(k) || !mine.has(k)) problems.push(`a.${k}: ${mine.has(k) ? "here" : "not here"}, ${py.has(k) ? "in" : "not in"} Python's`);
      else if (show(mine.get(k)) !== show(py.get(k))) problems.push(`a.${k}: ${show(mine.get(k))} vs Python ${show(py.get(k))}`);
      else compared++;
    }
    for (const [k, v] of [["which", F.which], ["keys_mode", F.keysMode], ["logic_now", F.logicNow], ["shield_shelf", F.shieldShelf],
      ["placement", F.placement]] as Array<[string, unknown]>) {
      if (show(pyEnc(v)) !== show(pf[k])) problems.push(`${k}: ${show(v)} vs Python ${show(pf[k])}`);
      else compared++;
    }
    if (String(out.seed) !== seedText) problems.push(`seed: ${String(out.seed)} vs ${seedText}`);
  } else if (pf && !out.front) problems.push(`front: stopped here (${out.message}), Python went on`);
  if (out.tries !== (rec.firstTry ?? 0) + tries.length - 1 && out.outcome === "made") problems.push(`arrangement ${out.tries} here, Python's ${tries.length - 1}`);
  if (out.outcome === "made" && last.decisions) {
    const D = last.decisions, M = out.decisions!;
    if (M.stamp !== D.stamp) problems.push(`stamp: ${show(M.stamp)} vs Python ${show(D.stamp)}`);
    if (M.logic !== D.logic) problems.push(`logic: ${M.logic} vs Python ${D.logic}`);
    const pyDraw = D.drawText ?? (Number.isSafeInteger(D.draw) ? String(D.draw) : null);
    if (pyDraw === null) problems.push(`draw: Python's ${D.draw} is past 2^53 and the record has no drawText`);
    else if (M.draw !== pyDraw) problems.push(`draw: ${M.draw} vs Python ${pyDraw}`);
    compared += 3;
    compared += listSame("user", out.user, last.user ?? [], problems);
    for (const k of ["gives", "shelfPrices", "fairyPrices", "behind", "fights", "owners", "skullDrops", "heartDrops", "potDrops", "hints",
      "spheres", "sphereLines", "tneeds"] as const) {
      compared += listSame(k, M[k] as unknown[], D[k], problems);
    }
    for (const kind of Object.keys(D.tracker)) compared += listSame("tracker " + kind, M.tracker[kind], D.tracker[kind], problems);
    if (!quick || problems.length === 0) {
      const py = last.files as Record<string, string>;
      for (const [name, text] of Object.entries(out.files!)) {
        const want = py[name] ?? null;
        if (text === null || want === null) {
          if (text !== want) problems.push(`${name}: ${text === null ? "not written" : "written"} vs Python ${want === null ? "not written" : "written"}`);
          else compared++;
          continue;
        }
        const got = latin1(text);
        if (got !== want) {
          const gl = got.split("\n"), wl = want.split("\n");
          const i = gl.findIndex((l, k) => l !== wl[k]);
          problems.push(`${name}: line ${i + 1}: ${show(gl[i])?.slice(0, 200)} vs Python ${show(wl[i])?.slice(0, 200)} (${gl.length} vs ${wl.length} lines)`);
        } else compared++;
      }
      for (const name of Object.keys(py)) if (!(name in out.files!)) problems.push(`${name}: Python wrote it, not made here`);
    }
  }
  const ok = problems.length === 0;
  const pyMs = tries.reduce((s: number, x: any) => s + (x.ms ?? 0), 0);
  const line = `${label}: ${ok ? "SAME" : "DIFF"}: ${out.outcome}${out.tries ? " (arrangement " + out.tries + ")" : ""}${out.secondGo ? " (second go)" : ""}` +
    (out.decisions ? `, ${out.decisions.gives.length} given, ${out.decisions.hints.length} hints` : "") +
    `; ${compared} compared; ts ${ms.all.toFixed(0)} ms (makeNeeds ${(ms.makeNeeds ?? 0).toFixed(0)}, place ${(ms.place ?? 0).toFixed(0)}), python ${pyMs.toFixed(0)} ms`;
  return { ok, line, problems, ms, out };
}
