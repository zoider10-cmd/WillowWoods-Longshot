// Stage G's check of Talon's words, the TypeScript side (tools/talon_diff.py runs it: node --experimental-transform-types
// tools/talon_diff.ts <talon.json>): each English archive's Talon line as read.text { tags: true } gives it (test/tagcodec.ts
// reads the game's bytes as Longshot does), made by src/talon.ts as the entry makes it (withTalon), through the plan's
// ASCII and the content module's patch (talonPatches), written back as Longshot writes a text with tags, and compared with
// the bytes Python's plain_line wrote. Exit 1 on any difference.

import { readFileSync } from "node:fs";
import { TALON_LINES, talonPatches, withTalon } from "../src/talon.ts";
import { encodeTagged, fromHex, taggedText, toHex } from "../test/tagcodec.ts";

interface Rec { words: [string, string][]; langs: Record<string, { archive: string; lines: Record<string, [string, string]> }> }
const rec = JSON.parse(readFileSync(process.argv[2], "utf8")) as Rec;
let bad = 0, n = 0;
if (JSON.stringify(rec.words) !== JSON.stringify(TALON_LINES)) { console.log(`DIFF the words: ${JSON.stringify(rec.words)} vs ${JSON.stringify(TALON_LINES)}`); bad++; }
const archives = new Map(Object.entries(rec.langs).map(([l, x]) => [l, x.archive] as const));
const read = (language: string, label: string): Promise<string | null> => {
  const hex = rec.langs[language]?.lines[label]?.[0];
  return Promise.resolve(hex === undefined ? null : taggedText(fromHex(hex)));
};
const made = await withTalon({}, new Map([["talon_bottle", "Item_Hookshot"]]), archives, read);
if (made.why.length) { console.log(`DIFF not made: ${made.why.join("; ")}`); bad++; }
for (const p of talonPatches(made.plan)) {
  const lang = Object.keys(rec.langs).find((l) => rec.langs[l].archive === p.target)!;
  for (const t of p.texts) {
    n++;
    const want = rec.langs[lang].lines[t.label][1];
    const got = toHex(encodeTagged(t.text));
    if (got !== want) { console.log(`DIFF ${lang} ${t.label}:\n  mod    ${got}\n  python ${want}`); bad++; }
    else console.log(`same ${lang} ${t.label}: ${want.length / 2} bytes (the game's line ${rec.langs[lang].lines[t.label][0].length / 2})`);
  }
}
console.log(`talon_diff: ${n} lines, ${bad ? `${bad} DIFFERENT` : "all the same as Python's"}`);
process.exit(bad || n !== 4 ? 1 : 0);
