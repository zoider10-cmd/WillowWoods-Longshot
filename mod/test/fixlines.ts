// The entry's "check fixes:" lines as the real-game test reads them (src/main.ts fixesHeld): one count line a kind (the
// table rows, the map placements, the patched files), among warnings of the same start. Each kind's line is found by
// its own words, never by its place: the rows' line comes first, and the matcher that took the first "check fixes:"
// line with " of " in it read the rows' line as the placements' and failed (rw1, 2026-12-12).

export type FixKind = "table rows" | "map placements" | "patched files";

const TAIL: Record<FixKind, string> = { "table rows": "table rows as the fixes say", "map placements": "map placements as the fixes say", "patched files": "patched files served as made" };

/** A kind's count line among `texts`: [the line, good, all], or null when the start said none. */
export function fixLine(texts: readonly string[], kind: FixKind): [string, number, number] | null {
  const re = new RegExp(`^check fixes: (\\d+) of (\\d+) ${TAIL[kind]}$`);
  for (const t of texts) {
    const m = re.exec(t);
    if (m) return [t, Number(m[1]), Number(m[2])];
  }
  return null;
}

/** What is wrong with the start's count lines: a kind whose count is not whole. None: []. */
export function fixProblems(texts: readonly string[]): string[] {
  const out: string[] = [];
  for (const kind of Object.keys(TAIL) as FixKind[]) {
    const l = fixLine(texts, kind);
    if (l && l[1] !== l[2]) out.push(l[0]);
  }
  return out;
}
