// Stage G: Talon's words (rando_seed.py at ef7532a2, TALON_LINES 3277, main 15553-15572). With Quest rewards Talon's
// bottle of Lon Lon Milk is a gift (talon_bottle); where the seed gives another item, his two lines of the first win
// that name the milk are made plain words, in the two English archives (SCRUB_LANGS: USen, EUen), the line's opening
// tags kept (plain_line: its other tags, a colour's, go). The other languages keep the game's lines.
//
// Here: the entry (start 1) reads the two lines in each English archive with their tags (read.text { tags: true }) and
// keeps them, made, in the plan (`tl`); the content module (start 2) declares one texts patch an archive
// (patch({ target: "Mals/<language>.Product.<n>.sarc.zs", file, texts }): files.md "Texts by label", one patch one
// language, so the other languages are left as they are: `text()` would give them English). After the restart the entry
// reads them back. Pure but for `withTalon`'s reader and `talonArchives`'s size probe, both handed in.

import { asciiOf, escapeText, fromAscii, openingTags } from "./texts.ts";

export const TALON_TEXT = "EventFlowMsg/Npc_Hylia_Talon_Child.msbt";
/** TALON_LINES: label -> his words where he hands over another item (English; no game text: the words are ours). */
export const TALON_LINES: readonly (readonly [string, string])[] = [
  ["Talk_09_2", "This one's on the house, kid. Enjoy!"],
  ["Talk_28", "Got a spare bottle? Bring it by,\nand 30 rupees buys you a fill of milk."],
];
/** SCRUB_LANGS: the archives Python writes his words into. */
export const TALON_LANGS = ["USen", "EUen"] as const;
export const TALON_GIFT = "talon_bottle";
export const TALON_OWN = "Item_Bottle_Milk";

/** Whether the seed changes his words: his gift takes part and gives another item than the milk (talon_other). */
export function talonMoved(gifts: ReadonlyMap<string, string>): boolean {
  const item = gifts.get(TALON_GIFT);
  return item !== undefined && item !== TALON_OWN;
}

/** plain_line: the line's opening tags, then the words (a brace written twice). */
export const talonLine = (tagged: string, words: string): string => openingTags(tagged) + escapeText(words);

/** The plan's part: [archive, label, the line as declared], ASCII (texts.ts asciiOf: the plan is cut by characters). */
export type TalonPlan = readonly (readonly [string, string, string])[];
export interface WithTalon { readonly tl?: TalonPlan }

/** The archive of each language (the English ones): `Mals/<language>.Product.<n>.sarc.zs`, found by its size (`size`: romfs.size). */
export function talonArchives(size: (path: string) => number | null, languages: readonly string[] = TALON_LANGS): Map<string, string> {
  const out = new Map<string, string>();
  for (const language of languages) {
    for (let n = 100; n < 200; n++) {
      const path = `Mals/${language}.Product.${n}.sarc.zs`;
      if (size(path) !== null) { out.set(language, path); break; }
    }
  }
  return out;
}

/**
 * The plan's Talon lines (start 1): none when his words stay; else each English archive's two lines read and made. A line
 * not read (null, or a reader's throw) leaves that archive out, as Python would fail it: `why` says which.
 */
export async function withTalon<P extends object>(plan: P, gifts: ReadonlyMap<string, string>, archives: ReadonlyMap<string, string>,
    read: (language: string, label: string) => Promise<string | null>): Promise<{ plan: P & WithTalon; why: string[] }> {
  if (!talonMoved(gifts)) return { plan, why: [] };
  const tl: [string, string, string][] = [], why: string[] = [];
  for (const language of TALON_LANGS) {
    const archive = archives.get(language);
    if (!archive) { why.push(`${language}: no archive`); continue; }
    const lines: [string, string, string][] = [];
    for (const [label, words] of TALON_LINES) {
      let got: string | null;
      try { got = await read(language, label); } catch (e) { got = null; why.push(`${language} ${label}: ${e instanceof Error ? e.message : String(e)}`); }
      if (got === null) { if (!why.some((w) => w.startsWith(`${language} ${label}:`))) why.push(`${language} ${label}: not read`); break; }
      lines.push([archive, label, asciiOf(talonLine(got, words))]);
    }
    if (lines.length === TALON_LINES.length) tl.push(...lines);
  }
  return { plan: tl.length ? { ...plan, tl } : plan, why };
}

/** The content module's patches: one an archive, its labels set. */
export function talonPatches(plan: object): { target: string; description: string; file: string; texts: { op: "set"; label: string; text: string }[] }[] {
  const tl = (plan as WithTalon).tl ?? [];
  const by = new Map<string, { op: "set"; label: string; text: string }[]>();
  for (const [archive, label, text] of tl) {
    if (!by.has(archive)) by.set(archive, []);
    by.get(archive)!.push({ op: "set", label, text: fromAscii(text) });
  }
  return [...by].map(([target, texts]) => ({ target, description: "Willow Woods: Talon's words where he gives another item", file: TALON_TEXT, texts }));
}

export const talonDeclarations = (plan: object): number => talonPatches(plan).length;

/** After the restart: [language, label, want] to read back (the archive's language from its name). */
export function talonWants(plan: object): [string, string, string][] {
  return ((plan as WithTalon).tl ?? []).map(([archive, label, text]) => [archive.replace(/^Mals\/([A-Za-z]+)\..*$/, "$1"), label, fromAscii(text)]);
}
