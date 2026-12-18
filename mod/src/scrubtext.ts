// Way 1's scrub_words. Both heart sales share one line. Preserve the price
// tags verbatim so the flow's price is shown for normal and cheap sales.
import { TALON_LANGS } from "./talon.ts";
import { asciiOf, fromAscii, openingTags } from "./texts.ts";

export const SCRUB_TEXT = "EventFlowMsg/Enemy_Event.msbt";
const HEART = "Enemy_Scrub_Business_Heart_01";
const SALES = [
  ["scrub_heart_field", "Obj_Heart_Piece", [HEART]],
  ["scrub_heart_secret", "Obj_Heart_Piece", [HEART]],
  ["scrub_sticks", "Item_StickBag_Large", ["Enemy_Scrub_Business_DekuStickPouch_01", "Enemy_Scrub_Business_DekuStickPouch_02"]],
  ["scrub_nuts", "Item_NutBag_Large", ["Enemy_Scrub_Business_DekuNutsPouch_01"]],
] as const;

type Line = [archive: string, label: string, text: string];
export type ScrubTextPlan = readonly (readonly [string, string, string])[];
export interface WithScrubText { readonly stx?: ScrubTextPlan }

function scrubLine(tagged: string): string {
  const tags = openingTags(tagged);
  const at = tagged.indexOf("It's", tags.length);
  if (at < 0) throw new Error("no price");
  const sep = tagged[at - 1] === "\n" ? "\n" : " ";
  return tags + "I've got something special for you." + sep + tagged.slice(at);
}

export async function withScrubText<P extends object>(plan: P, gifts: ReadonlyMap<string, string>,
    archives: ReadonlyMap<string, string>, read: (language: string, label: string) => Promise<string | null>):
    Promise<{ plan: P & WithScrubText; why: string[] }> {
  const changed = new Set<string>();
  for (const [key, own, labels] of SALES) {
    const prize = gifts.get(key);
    if (prize !== undefined && prize !== own) for (const label of labels) changed.add(label);
  }
  if (!changed.size) return { plan, why: [] };
  const labels = [...changed].sort();
  const stx: Line[] = [], why: string[] = [];
  for (const language of TALON_LANGS) {
    const archive = archives.get(language);
    if (!archive) { why.push(`${language}: no archive`); continue; }
    const lines: Line[] = [];
    for (const label of labels) {
      try {
        const original = await read(language, label);
        if (original === null) throw new Error("not read");
        lines.push([archive, label, asciiOf(scrubLine(original))]);
      } catch (e) {
        why.push(`${language} ${label}: ${e instanceof Error ? e.message : String(e)}`);
        break;
      }
    }
    if (lines.length === labels.length) stx.push(...lines);
  }
  return { plan: stx.length ? { ...plan, stx } : plan, why };
}

export function scrubTextPatches(plan: object) {
  const by = new Map<string, { op: "set"; label: string; text: string }[]>();
  for (const [archive, label, text] of (plan as WithScrubText).stx ?? []) {
    if (!by.has(archive)) by.set(archive, []);
    by.get(archive)!.push({ op: "set", label, text: fromAscii(text) });
  }
  return [...by].map(([target, texts]) => ({ target, description: "Willow Woods: shuffled Scrub offers", file: SCRUB_TEXT, texts }));
}

export function scrubTextWants(plan: object): [string, string, string][] {
  return ((plan as WithScrubText).stx ?? []).map(([archive, label, text]) =>
    [archive.replace(/^Mals\/([A-Za-z]+)\..*$/, "$1"), label, fromAscii(text)]);
}
