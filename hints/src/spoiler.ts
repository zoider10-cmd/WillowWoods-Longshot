// The spoiler's spheres (rando_seed.py at Hookshot ef7532a2, main 16694-16704): the gating items in the order the
// rules say they can be got, each with the place it is got from. The spheres themselves are place()'s (its accept
// sweep, collect(): logic/src/sweep.ts); this is where each item is said to be. Hashes are 16-digit hex text.

import type { PyMap } from "../../logic/src/py.ts";
import type { Spot } from "../../logic/src/needs.ts";

export interface SphereInput {
  spheres: string[][];                 // place()'s spheres
  spots: PyMap<Spot>;                  // after the after-place step
  gives: PyMap<string>;
  skulls: PyMap<readonly unknown[]>;   // [area, ...]
  skullDrops: PyMap<string>;
  pieces: PyMap<readonly unknown[]>;   // [area, ...]
  heartDrops: PyMap<string>;
  bosses: Set<string>; suns: Set<string>; rutos: Set<string>;
}

export type Source =
  | { kind: "chest"; hash: string; area: string }                    // the first spot (gives' order) given the item
  | { kind: "skulltula"; hash: string; area: string }
  | { kind: "piece"; hash: string; area: string; what: "boss" | "sun" | "ruto" | "piece" }
  | { kind: "own" };                                                 // (not moved: "its own chest"; a pot's drop too)

/** where the spoiler says a sphere's item is got, as main picks it */
export function sphereSource(x: SphereInput, item: string): Source {
  for (const [h, i] of x.gives) if (i === item) return { kind: "chest", hash: h, area: x.spots.get(h)![0] };
  for (const [h, i] of x.skullDrops) if (i === item) return { kind: "skulltula", hash: h, area: x.skulls.get(h)![0] as string };
  for (const [h, i] of x.heartDrops) {
    if (i === item) {
      return { kind: "piece", hash: h, area: x.pieces.get(h)![0] as string,
        what: x.bosses.has(h) ? "boss" : x.suns.has(h) ? "sun" : x.rutos.has(h) ? "ruto" : "piece" };
    }
  }
  return { kind: "own" };
}

const WHAT = { boss: ", the boss's Heart Container", sun: ", where Lake Hylia's Fire Arrows lay", ruto: ", where Ruto's Letter lay",
  piece: ", where a Piece of Heart lay" };

/** the spoiler's lines of the spheres, as main writes them (logic on, place()'s spheres) */
export function sphereLines(x: SphereInput): string[] {
  const say = (s: Source): string =>
    s.kind === "chest" ? s.area : s.kind === "skulltula" ? s.area + ", a Gold Skulltula" : s.kind === "piece" ? s.area + WHAT[s.what] : "its own chest";
  return ["", "the gating items, in the order the rules say they can be got:",
    ...x.spheres.map((sphere, k) => `  ${k + 1}. ${sphere.map((i) => `${i} (${say(sphereSource(x, i))})`).join(", ")}`)];
}
