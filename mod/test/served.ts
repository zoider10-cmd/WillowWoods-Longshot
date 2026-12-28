// What the game does and the fake game does not: the fake game's read.placements shows a placement with the mod's
// change() declarations (its "patches/change-<n>.json") and with no other placements patch, where the game serves the
// map file with every patch of it (Longshot's testing_game/layered.rs against api/services/served.rs). The chests are
// declared as placements patches (src/chestpatch.ts), so a test that reads them back as the entry's check does lays
// the mod's own patches over its fixture here, as the game's merge would: a set of a placement's Gyaml, of a key of
// its Dynamic that it has, or of its Dynamic whole. An op the game would not apply (no such placement, a key it lacks)
// is left out and returned by name, so a test can say none was.

import type { FakeGame } from "longshot/testing";

interface Row { readonly id: string; readonly actor: string; readonly file?: string; readonly params?: { readonly [key: string]: unknown } }
interface Op { readonly op: string; readonly hash: string; readonly path?: string; readonly value?: unknown }

/** The fixture's placements with the content stage's placements patches (not its change() ones, which the fake game
 *  lays itself) over them; `left`: the ops that would not apply, as "<file> <hash> <path>". */
export function patched(game: FakeGame, fixture: { readonly [map: string]: readonly Row[] }): { placements: { [map: string]: Row[] }; left: string[]; ops: number } {
  const placements: { [map: string]: Row[] } = {};
  for (const [map, rows] of Object.entries(fixture)) placements[map] = rows.map((r) => ({ ...r, params: { ...r.params } }));
  const files = new Set(Object.values(fixture).flatMap((rows) => rows.map((r) => r.file ?? "")));
  const left: string[] = [];
  let ops = 0;
  for (const [path, o] of Object.entries(game.content?.outputs ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    // (a patch of a map file the fixture has no placement of, as the typed map fixes' real maps: not the fixture's)
    if (typeof o !== "object" || path.startsWith("patches/change-") || !o.target || !files.has(o.target)) continue;
    for (const op of ((o as { placements?: readonly Op[] }).placements ?? [])) {
      if (op.op !== "set" || op.path === undefined) continue;
      const id = BigInt(op.hash).toString(16).padStart(16, "0");
      let row: Row | undefined, at: Row[] | undefined;
      for (const rows of Object.values(placements)) {
        const k = rows.findIndex((r) => r.id === id && r.file === o.target);
        if (k >= 0) { row = rows[k]; at = rows; break; }
      }
      const key = /^Dynamic\/([^/]+)$/.exec(op.path)?.[1];
      let next: Row | null = null;
      if (row && op.path === "Gyaml" && typeof op.value === "string") next = { ...row, actor: op.value };
      else if (row && op.path === "Dynamic" && op.value && typeof op.value === "object") next = { ...row, params: { ...(op.value as object) } };
      else if (row && key !== undefined && row.params && key in row.params) next = { ...row, params: { ...row.params, [key]: op.value } };
      if (!next) { left.push(`${o.target} ${op.hash} ${op.path}`); continue; }
      at![at!.indexOf(row!)] = next;
      ops++;
    }
  }
  return { placements, left, ops };
}

/** Serves the fixture as the game would: its placements with the mod's placements patches. Returns what patched() does. */
export function servePatched(game: FakeGame, fixture: { readonly [map: string]: readonly Row[] }): ReturnType<typeof patched> {
  const made = patched(game, fixture);
  game.contentData({ placements: made.placements as never });
  return made;
}

/** The content module's own count of this start (its "declarations counted" line) is what the fake game says was
 *  declared, every one; the line, for a test's measure. Call it after a start that declared a seed: one that declared
 *  none (none stored, or one refused: "nothing changed") has no count line, and fails here. */
export function countedAsDeclared(game: FakeGame, assert: { equal(a: unknown, b: unknown, why?: string): void }): string {
  const line = game.logs.map((l) => l.text).findLast((t) => /^content: \d+ declarations counted/.test(t)) ?? "";
  const by: Record<string, number> = {};
  for (const r of game.content?.results ?? []) by[r.kind] = (by[r.kind] ?? 0) + 1;
  assert.equal(Number(/^content: (\d+) declarations counted/.exec(line)?.[1] ?? -1), game.content?.results.length,
    `the content module's count against what it declared (${JSON.stringify(by)}): ${line || "no count line"}`);
  assert.equal(game.logs.some((l) => l.text.includes("game models declared that the plan's count does not name")), false, "no game model left out of the count");
  return line;
}
