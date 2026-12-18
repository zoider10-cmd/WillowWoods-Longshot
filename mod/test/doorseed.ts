// A start's door seed or not, from the content's line (src/content.ts: "doors and bosses as the game has them" when the
// seed leads no door elsewhere): the game tests that need one skip a seed without, not waiting for a drive.

/** true when the content's line says the seed's doors are the game's own (false: doors led elsewhere, or no line yet) */
export function noDoorsSeed(texts: readonly string[]): boolean {
  return texts.some((t) => t.startsWith("content: seed ") && t.includes("doors and bosses as the game has them"));
}
