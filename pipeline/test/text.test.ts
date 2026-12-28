// @way2-check suite=rules needs=none seconds=1 why="the options text is read as Python reads it (22 cases at the edges of strip, int and splitlines)"
// The front's text reading against Python's own answers (pipeline/test/text_cases.json, pipeline/tools/text_cases.py):
// settings(), start_option(), start_codes() and user_rules_parse() on texts at the edges of Python's str.strip(), int()
// and splitlines() (a BOM inside the file, non-ASCII digits, numbers past 2^53).
//
//   node --experimental-transform-types pipeline/test/text.test.ts [consts.json]   (exit 1 on any difference)
//
// The check rules' part needs main's tables (consts.json, export_seed.py --consts): left out without one.

import { readFileSync } from "node:fs";
import { settings, startCodes, startOption, FrontStop } from "../src/front.ts";
import { userRulesParse } from "../src/names.ts";
import { Consts } from "../../hints/src/consts.ts";
import { decode } from "../../logic/src/py.ts";

const cases = JSON.parse(readFileSync(new URL("./text_cases.json", import.meta.url), "utf-8")) as any[];
const raw: Record<string, unknown> | null = process.argv[2]
  ? Object.fromEntries(Object.entries(JSON.parse(readFileSync(process.argv[2], "utf-8")) as Record<string, unknown>).map(([k, v]) => [k, decode(v)]))
  : null;
const consts = raw ? new Consts(raw) : null;
const show = (v: unknown): string => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));
let bad = 0, n = 0;
const same = (what: string, got: unknown, want: unknown): void => {
  n++;
  if (show(got) !== show(want)) {
    bad++;
    console.log(`DIFF ${what}: ${show(got)} vs Python ${show(want)}`);
  }
};
for (const c of cases) {
  if (c.text !== undefined) {
    let got: Record<string, string>;
    try {
      got = Object.fromEntries(Object.entries(settings(c.text)).filter(([, v]) => v !== 0 && v !== 0n).map(([k, v]) => [k, String(v)]));
    } catch (e) {
      if (!(e instanceof FrontStop)) throw e;
      got = { stop: e.message };
    }
    const sorted = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).sort());
    same(`settings ${show(c.text)}`, sorted(got), sorted(c.settings));
    same(`start_option ${show(c.text)}`, startOption(c.text), c.start);
    if (consts) same(`start_codes ${show(c.start)}`, startCodes(raw!, c.start), c.codes);
  } else if (c.rules !== undefined && consts) {
    const [rules, wrong] = userRulesParse(consts, c.rules, "x");
    same(`user_rules_parse ${show(c.rules)}`, rules.map((r) => [r.area, r.name, r.only,
      r.ways.map(([items, adult]) => [[...items].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)), adult]), r.ages, r.line]), c.parsed);
    same(`user_rules_parse wrong ${show(c.rules)}`, wrong, c.wrong);
  }
}
console.log(`text: ${n - bad} of ${n} the same${consts ? "" : " (no consts.json: the check rules and codes left out)"}`);
process.exit(bad ? 1 : 0);
