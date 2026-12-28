// The read-back of a typed rows patch (data/fixes_typed.json's `rows`: step 6's and stage E's, tools/make_fixes.py
// with tools/qol_fixes.py): each op's row as the game serves it (read.row: the row as JSON), each value it sets.
// A row put back whole is a `remove` then an `add` of its key (a rows `set` adds no field the row lacks): its add says
// what the row holds: the fields it sets, and every other field as the row it copies (read too). Pure: entry and tests.

import { same } from "./fixcheck.ts";

export type RowOp =
  | { op: "add"; key: string; from?: string; set?: Record<string, unknown>; value?: Record<string, unknown> }
  | { op: "set"; key: string; path: string; value: unknown }
  | { op: "remove"; key: string };

type Row = Record<string, unknown> | null;

/** a served value against an op's JSON value: lists item by item, dictionaries key by key (a key the op names) */
function holds(got: unknown, want: unknown): boolean {
  if (Array.isArray(want)) return Array.isArray(got) && got.length === want.length && want.every((w, i) => holds(got[i], w));
  if (want !== null && typeof want === "object") {
    if (got === null || typeof got !== "object" || Array.isArray(got)) return false;
    return Object.entries(want as Record<string, unknown>).every(([k, v]) => holds((got as Record<string, unknown>)[k], v));
  }
  if (typeof want === "number") return typeof got === "number" && same(got, want);
  return got === want;
}

/** the value at a row's path ("Field" or "Field/0/Name") */
function at(row: Row, path: string): unknown {
  let n: unknown = row;
  for (const k of path.split("/")) {
    if (n === null || typeof n !== "object") return undefined;
    n = Array.isArray(n) ? n[Number(k)] : (n as Record<string, unknown>)[k];
  }
  return n;
}

/** each op of a rows patch held by the rows `get` answers (null: no such row): [held, of all, what is not]. A read that
 *  fails says nothing of the row: thrown on. */
export async function rowsHeld(get: (key: string) => Promise<Row>, ops: readonly RowOp[]): Promise<{ held: number; all: number; wrong: string[] }> {
  const rows = new Map<string, Row>();
  const row = async (key: string) => {
    if (!rows.has(key)) rows.set(key, await get(key));
    return rows.get(key)!;
  };
  const readded = new Set(ops.filter((o) => o.op === "add").map((o) => o.key));
  let held = 0;
  const wrong: string[] = [];
  for (const op of ops) {
    const r = await row(op.key);
    let ok: boolean;
    if (op.op === "remove") ok = readded.has(op.key) ? !!r : !r;   // (a row put back whole: its add checks it)
    else if (op.op === "set") ok = !!r && holds(at(r, op.path), op.value);
    else {
      ok = !!r && Object.entries(op.set ?? op.value ?? {}).every(([path, v]) => holds(at(r, path), v));
      // (a copy: every field the op does not set is the copied row's, as served: bowling_out's BgmNameList comes so)
      if (ok && op.from) {
        const src = await row(op.from);
        const named = new Set(Object.keys(op.set ?? {}).map((p) => p.split("/")[0]));
        ok = !!src && Object.keys(src).every((f) => f === "__RowId" || f === "ActorName" || named.has(f) || holds(r![f], src[f]))
          && Object.keys(r!).every((f) => f === "__RowId" || named.has(f) || f in src);
      }
    }
    if (ok) held++;
    else wrong.push(`${op.op} ${op.key}${op.op === "set" ? ` ${op.path}` : ""}${r ? `: ${(JSON.stringify(op.op === "set" ? at(r, op.path) : r) ?? "nothing there").slice(0, 200)}` : " (no such row served)"}`);
  }
  return { held, all: ops.length, wrong };
}
