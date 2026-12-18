// Stage C's differential check, the TypeScript side (Node: node --experimental-transform-types tools/texts_diff.ts
// <options.ini> <record.json> ...; tools/texts_diff.py runs it). For each record of tools/export_texts.py: the seed made
// by the mod's makeSeed (src/port, test/local/world.json, this PC's reference world, and data/tables.json), its words (src/words.ts), each language's
// lines packed as the entry packs what read.text gives (test/tagcodec.ts reads the game's bytes as Longshot does), the
// plan's ASCII form and back, the content module's texts (src/texts.ts unpackTexts) made bytes as Longshot writes them, and
// those compared with the bytes Python wrote, label by label, language by language. Exit 1 on any difference.

import { readFileSync } from "node:fs";
import { makeSeed } from "../src/port/pipeline/src/seed.ts";
import type { Tables } from "../src/port/pipeline/src/seed.ts";
import type { World } from "../src/port/pipeline/src/front.ts";
import { seedWords, wordsConsts } from "../src/words.ts";
import { HOUSE_FILE, STONE_FILE, STONE_TALK_BEFORE, STONE_TALK_THEN, decodeTexts, encodeTexts, packTexts, unpackTexts } from "../src/texts.ts";
import { encodeTagged, fromHex, taggedText, toHex } from "../test/tagcodec.ts";

interface Rec {
  seed: number; stop?: string;
  settings: { hints: boolean; house_hints: boolean; progressive: boolean };
  hints: [string, string][]; house: [number, string][] | null; pages: string[] | null;
  mals: Record<string, Record<string, Record<string, [string, string]>>>;
  flow?: [string, string[]];
}

const world = JSON.parse(readFileSync("test/local/world.json", "utf8")) as World;
const tables = JSON.parse(readFileSync("data/tables.json", "utf8")) as Tables;
const C = wordsConsts(tables.consts);
const args = process.argv.slice(2);
let bad = 0, seeds = 0, lines = 0, untouched = 0, flows = 0;
const sizes: number[] = [];
for (let k = 0; k < args.length; k += 2) {
  const ini = readFileSync(args[k], "utf8"), name = args[k + 1].replace(/^.*[\\/]/, "").replace(/\.json$/, "");
  const rec = JSON.parse(readFileSync(args[k + 1], "utf8")) as Rec;
  const diffs: string[] = [];
  if (rec.stop) { console.log(`STOP ${name}: Python stopped: ${rec.stop}`); bad++; continue; }
  seeds++;
  const out = makeSeed(ini, world, tables, { seed: rec.seed, crlf: false });
  if (out.outcome !== "made" || !out.decisions) { console.log(`DIFF ${name}: makeSeed ${out.outcome} ${out.message ?? ""}`); bad++; continue; }
  if (JSON.stringify(out.decisions.hints) !== JSON.stringify(rec.hints)) diffs.push("the hints (label, words) differ");
  const words = seedWords(C, out.decisions.hints, new Map(out.decisions.gives), out.front?.a ?? {});
  if (JSON.stringify(words.house) !== JSON.stringify(rec.pages)) diffs.push(`house pages: ${JSON.stringify(words.house)} vs ${JSON.stringify(rec.pages)}`);
  // read.text(file, label, { language, tags: true }) as the game answers it: the game's own line, its tags as text
  const read = (file: string) => new Map(Object.entries(rec.mals).map(([lang, files]) =>
    [lang, new Map(Object.entries(files[file] ?? {}).map(([label, [was]]) => [label, taggedText(fromHex(was))] as const))] as const));
  const packed = packTexts(words, read(STONE_FILE), read(HOUSE_FILE));
  const tx = encodeTexts(packed);
  sizes.push(JSON.stringify(tx).length);
  const declared = unpackTexts(decodeTexts(tx));
  const seen = new Set<string>();
  for (const [file, label, by] of declared) {
    for (const [lang, text] of Object.entries(by)) {
      seen.add(`${lang}|${file}|${label}`);
      const py = rec.mals[lang]?.[file]?.[label];
      if (!py) { diffs.push(`${lang} ${label}: declared, Python has no such line`); continue; }
      lines++;
      let mine: string;
      try { mine = toHex(encodeTagged(text)); } catch (e) { diffs.push(`${lang} ${label}: Longshot would refuse: ${e}`); continue; }
      if (mine !== py[1]) diffs.push(`${lang} ${label}: ${mine.slice(0, 120)} vs Python ${py[1].slice(0, 120)}`);
    }
  }
  // every line Python changed is declared; every line it left is left
  for (const [lang, files] of Object.entries(rec.mals)) {
    for (const [file, labels] of Object.entries(files)) {
      for (const [label, [was, now]] of Object.entries(labels)) {
        if (seen.has(`${lang}|${file}|${label}`)) continue;
        if (was !== now) diffs.push(`${lang} ${label}: Python changed it, the mod does not`);
        else untouched++;
      }
    }
  }
  // the stones' flow: Python's stone_talk_open sends Talk's first question's cases to one event; the mod's branch goes
  // before that question to that event
  if (!!rec.flow !== !!packed.F) diffs.push(`the stones' flow: Python ${rec.flow ? "changes" : "keeps"} it, the mod ${packed.F ? "changes" : "keeps"} it`);
  else if (rec.flow && (rec.flow[0] !== STONE_TALK_BEFORE || rec.flow[1].join() !== STONE_TALK_THEN)) {
    diffs.push(`the stones' flow: Python's Talk starts at ${rec.flow[0]}, its cases to ${rec.flow[1].join(",")}; the mod's branch ${STONE_TALK_BEFORE} -> ${STONE_TALK_THEN}`);
  } else if (rec.flow) flows++;
  const stones = declared.filter(([f]) => f === STONE_FILE).length;
  console.log(`${diffs.length ? "DIFF" : "SAME"} ${name}: ${stones} stone lines and ${declared.length - stones} house lines in ` +
    `${packed.L.length} languages; plan texts ${JSON.stringify(tx).length} bytes${rec.house ? `; house ${rec.house.map(([n, i]) => `${n}:${i}`).join(" ")}` : ""}`);
  for (const d of diffs.slice(0, 8)) console.log(`  ${d}`);
  if (diffs.length) bad++;
}
console.log(`texts_diff: ${seeds - bad} of ${seeds} seeds the same; ${lines} lines compared byte for byte, ${untouched} left as the game's on both ` +
  `sides; ${flows} stones' flows as Python's; plan texts ${Math.min(...sizes)} to ${Math.max(...sizes)} bytes`);
process.exit(bad ? 1 : 0);
