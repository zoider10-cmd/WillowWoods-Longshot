// A placement's rule tables written split (src/rulefiles.ts; share/research-2026-12-12/way2-limits-and-pots.md, 3b):
// data/rules<p>.json the dungeon table and the overworld's variant names, data/rules<p>/<name>.json each variant. Used by
// tools/make_local.ts; run alone, it splits the rules made before the split, in place (the same tables, the same
// data/version.json: a seed made before is still this data's):
//
//   node --experimental-transform-types mod/tools/split_rules.ts
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { variantPath } from "../src/rulefiles.ts";

/** mod/data */
export const DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "data");
/** Longshot's 4 MB a JSON module or a file read (script/src/files.rs FILES_MAX) */
export const MAX_FILE = 4_000_000;

type Rules = { dungeon: unknown; overworld: { variants: Record<string, unknown> } & Record<string, unknown> };

/** Writes a placement's rules split into the data folder `into` (mod/data when left out). */
export function writeRules(placement: number, rules: Rules, into = DATA): void {
  const { variants, ...over } = rules.overworld;
  const keys = Object.keys(variants);
  const sub = join(into, `rules${placement}`);
  rmSync(sub, { recursive: true, force: true });
  mkdirSync(sub, { recursive: true });
  const write = (path: string, value: unknown): number => {
    const text = JSON.stringify(value);
    if (text.length > MAX_FILE) throw new Error(`${path}: ${text.length} bytes, over Longshot's 4 MB a file`);
    writeFileSync(join(into, "..", path), text);
    return text.length;
  };
  const head = write(`data/rules${placement}.json`, { dungeon: rules.dungeon, overworld: { ...over, keys } });
  let most = 0;
  for (const key of keys) most = Math.max(most, write(variantPath(placement, key), variants[key]));
  if (readdirSync(sub).length !== keys.length) throw new Error(`rules${placement}: two variants in one file`);
  console.log(`split_rules: rules${placement}.json ${(head / 1e6).toFixed(2)} MB and ${keys.length} variants (the largest ${(most / 1e6).toFixed(2)} MB) into ${into}`);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("tools/split_rules.ts")) {
  for (const placement of [64, 65]) {
    const path = join(DATA, `rules${placement}.json`);
    const text = existsSync(path) ? readFileSync(path, "utf-8") : "null";
    const rules = JSON.parse(text);
    if (rules?.overworld?.variants) writeRules(placement, rules);
    else console.log(`split_rules: rules${placement}.json ${rules ? "is split already" : "is not on this PC"}`);
  }
}
