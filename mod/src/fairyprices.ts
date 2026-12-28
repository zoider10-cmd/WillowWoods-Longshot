// Stage D: Great Fairy prices (Custom row fairyPrices, owner-approved wording 2026-12-20). The price each fountain asks
// and takes is two flow params of its own scene (src/songs.ts, made from tools/make_song_events.py's price events). The
// fairy's words say the price by a control tag the game's code fills in (Way 1's finding, rando_seed.py
// fairy_price_words: GreatFairy_Price1 to 6, one a fountain), not from the flow, so where the seed changes a fountain's
// price, each of her lines naming it is set with the number written in its place of the tag.
//
// As the Scrubs' and Talon's words (scrubtext.ts, talon.ts): the entry reads the lines with their tags in the English
// archives (TALON_LANGS: the plan's room is too small for every language's, about 5 KB an archive), keeps them made in
// the plan (`fw`), and the content module declares one texts patch an archive. Other languages keep the game's lines.
// The tag's six names are numbers of the game's flag list whose start values are the game's prices (bug 858, read on this
// PC 2026-12-24; that she says them from there is not seen in the game yet), so the seed sets those too (`priceInts`, with
// its other starting numbers): that would do for every language. The English lines stay until it is seen.
// Pure but for the reader and the archives handed in.
// No game text here: the labels and the tag's numbers are names.

import { asciiOf, fromAscii } from "./texts.ts";
import { TALON_LANGS } from "./talon.ts";

export const FAIRY_PRICE_TEXT = "EventFlowMsg/Dm_FairyFountain_Din.msbt";
/** Each fountain's tag number (GreatFairy_Price<n>), by its gift key (Way 1's FAIRY_PRICES). */
export const FAIRY_TAG: Readonly<Record<string, number>> = {
  fairy_din: 1, fairy_power: 2, fairy_farore: 3, fairy_wisdom: 4, fairy_nayru: 5, fairy_courage: 6,
};
/** The name of a price's number in the flag list, before the fountain's tag number. */
export const PRICE_NUMBER = "GreatFairy_Price";
/** The flag list's start values that go with the changed prices (planPrices): GreatFairy_Price<n> -> the seed's price. */
export function priceInts(prices: ReadonlyMap<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, price] of prices) {
    const n = FAIRY_TAG[key];
    if (n === undefined) throw new Error("not a Great Fairy's fountain: " + key);
    out[PRICE_NUMBER + n] = price;
  }
  return out;
}
/** The labels whose line names fountain n's price (read on this PC: 30 labels, five a fountain, the same in every
 *  language; each line's tag is checked again when it is read). */
export function fairyLabels(n: number): string[] {
  const first = n === 1 ? "Dm_FairyFountain_0009_01" : `Dm_FairyFountain_${String(8 + n).padStart(4, "0")}`;
  return [first, ...[1, 2, 3].map((k) => `Dm_FairyFountain_030${3 + n}_0${k}`), `Dm_FairyFountain_060${n}`];
}
export const FAIRY_WORD_LANGS = TALON_LANGS;

/** The price tag as read.text gives it with { tags: true }: group 2, type 1, its parameters the name's length (17, two
 *  bytes) then the name "GreatFairy_Price<n>" (ASCII), then the game's own end bytes. */
const TAG = /\{tag:2\.1:1100477265617446616972795f5072696365(3[1-9])[0-9a-f]*\}/gi;

/** A line with each price tag of the fountains in `prices` (tag number -> price) made the number. Throws when the line
 *  names no fountain's price, or another one than `n`. */
export function priceLine(tagged: string, n: number, price: number): string {
  let found = 0, other = 0;
  const out = tagged.replace(TAG, (tag, digit: string) => {
    if (Number(digit) - 30 !== n) { other++; return tag; }
    found++;
    return String(price);
  });
  if (!found) throw new Error("no price tag");
  if (other) throw new Error("another fountain's price tag");
  return out;
}

/** The same over a line another seed's price is written in already (bug 717): the maker reads the lines as they are played,
 *  so while such a seed is in force its number stands where the tag was. The one number outside the tags (and outside a
 *  brace written twice) becomes `price`. Throws when there is none or more than one: which is the price is not known. */
export function repriceLine(line: string, price: number): string {
  let found = 0;
  const out = line.replace(/\{\{|\}\}|\{[^{}]*\}|[0-9]+/g, (part) => {
    if (part[0] === "{" || part[0] === "}") return part;
    found++;
    return String(price);
  });
  if (found !== 1) throw new Error(`${found} numbers in the line of the seed in force`);
  return out;
}

/** The plan's part: [archives (joined by "|": the same line in each), label, the line as declared], ASCII. */
export type FairyWordsPlan = readonly (readonly [string, string, string])[];
export interface WithFairyWords { readonly fw?: FairyWordsPlan }

/**
 * The plan's fairy lines (start 1): none when no price changes; else each English archive's lines of the changed
 * fountains read and made. A line not read, or not as expected, leaves that archive's lines out (her words there keep the
 * game's number; the price she takes is still the seed's): `why` says which. `force`: the plan in force while this one is
 * made (null: none), whose lines `read` gives in place of the game's.
 */
export async function withFairyWords<P extends object>(plan: P, prices: ReadonlyMap<string, number>,
    archives: ReadonlyMap<string, string>, read: (language: string, label: string) => Promise<string | null>,
    force: object | null = null): Promise<{ plan: P & WithFairyWords; why: string[] }> {
  const wanted: [string, number, number][] = [];
  for (const [key, price] of prices) {
    const n = FAIRY_TAG[key];
    if (n === undefined) throw new Error("not a Great Fairy's fountain: " + key);
    for (const label of fairyLabels(n)) wanted.push([label, n, price]);
  }
  if (!wanted.length) return { plan, why: [] };
  wanted.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const byLine = new Map<string, string[]>();   // label + "\n" + line -> archives
  const why: string[] = [];
  const played = new Map(fairyWordWants(force ?? {}).map(([language, label, line]) => [language + "\n" + label, line]));
  for (const language of FAIRY_WORD_LANGS) {
    const archive = archives.get(language);
    if (!archive) { why.push(`${language}: no archive`); continue; }
    const lines: [string, string][] = [];
    for (const [label, n, price] of wanted) {
      try {
        const got = await read(language, label);
        if (got === null) throw new Error("not read");
        // (the seed in force's own line, letter for letter: any other is the game's, or another mod's)
        lines.push([label, asciiOf(got === played.get(language + "\n" + label) ? repriceLine(got, price) : priceLine(got, n, price))]);
      } catch (e) {
        why.push(`${language} ${label}: ${e instanceof Error ? e.message : String(e)}`);
        break;
      }
    }
    if (lines.length !== wanted.length) continue;
    for (const [label, line] of lines) {
      const k = label + "\n" + line;
      byLine.set(k, [...(byLine.get(k) ?? []), archive]);
    }
  }
  const fw: [string, string, string][] = [...byLine].map(([k, a]) => {
    const at = k.indexOf("\n");
    return [a.join("|"), k.slice(0, at), k.slice(at + 1)];
  });
  return { plan: fw.length ? { ...plan, fw } : plan, why };
}

/** The content module's patches: one an archive, its labels set. */
export function fairyWordPatches(plan: object): { target: string; description: string; file: string; texts: { op: "set"; label: string; text: string }[] }[] {
  const by = new Map<string, { op: "set"; label: string; text: string }[]>();
  for (const [archives, label, text] of (plan as WithFairyWords).fw ?? []) {
    for (const archive of archives.split("|")) {
      if (!by.has(archive)) by.set(archive, []);
      by.get(archive)!.push({ op: "set", label, text: fromAscii(text) });
    }
  }
  return [...by].map(([target, texts]) => ({ target, description: "Willow Woods: the Great Fairies' prices", file: FAIRY_PRICE_TEXT, texts }));
}

/** After the restart: [language, label, want] to read back (the archive's language from its name). */
export function fairyWordWants(plan: object): [string, string, string][] {
  return ((plan as WithFairyWords).fw ?? []).flatMap(([archives, label, text]) => archives.split("|").map((archive) =>
    [archive.replace(/^Mals\/([A-Za-z]+)\..*$/, "$1"), label, fromAscii(text)] as [string, string, string]));
}
