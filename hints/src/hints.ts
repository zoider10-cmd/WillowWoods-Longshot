// The Gossip Stones' hints (rando_hints): which hints the stones say, as rando_seed.py at Hookshot ef7532a2 picks them
// (main 15807-15835, choose_hints 10954 and the helpers it reads: hint_part 10902, hint_key 10941, hint_item 10865,
// hint_area 10912), drawn from random.Random("hints:<draw>"). Hashes are 16-digit hex text.
//
// Taken as inputs, read from the game at run time (never shipped): the stones' labels (GOSSIP_* of
// EventFlowMsg/GossipStone.msbt in Mals), the areas' named parts (sub_areas: LocationArea marks of the maps) and every
// check's place. Writing the lines into the text files (hint_line, hint_wrap, msbt_set), the stones' flow
// (stone_talk_open, stone_heard_flow) and their places for the Tracker (stone_places) are file-making: not here.

import { PyRandom } from "../../rng/random.ts";
import { pyD } from "../../streams/util.ts";
import { cmpStr, FS, PyMap } from "../../logic/src/py.ts";
import { giftHash, type Spot } from "../../logic/src/needs.ts";
import type { Consts } from "./consts.ts";
import { SELLS_TO } from "../../logic/src/twomaps.ts";
import { inRanch } from "./ranch.ts";

export type Pos = readonly number[];
/** an area's named part: [its place (x, y, z), how far it reaches, its name] (sub_areas' tuples, in Python's walk order) */
export type Part = [Pos, number, string];
/** a check as the hints see it: [its area (or "<folder>/<part>"), its item (a key away from its dungeon "<key>@<dungeon>"), moved] */
export type Held = [string, string, boolean, string?];   // (the last: the check itself, in Truth alone)

export type Hint =
  | { kind: "item"; item: string; area: string }
  | { kind: "way"; area: string }
  | { kind: "foolish"; area: string };

// ---- Python's floats where a hint depends on them ----

const SPLIT = 134217729;   // (2^27 + 1: Dekker's split)
function twoProd(a: number, b: number): [number, number] {
  const p = a * b;
  let t = SPLIT * a;
  const ah = t - (t - a), al = a - ah;
  t = SPLIT * b;
  const bh = t - (t - b), bl = b - bh;
  return [p, ((ah * bh - p) + ah * bl + al * bh) + al * bl];
}
function twoSum(a: number, b: number): [number, number] {
  const s = a + b, bb = s - a;
  return [s, (a - (s - bb)) + (b - bb)];
}
/** math.hypot(x, y): CPython's is correctly rounded but for rare cases; sqrt of the exact sum of squares, corrected
 *  once (JS's Math.hypot is not guaranteed to be) */
export function hypot(x: number, y: number): number {
  x = Math.abs(x);
  y = Math.abs(y);
  if (x === 0 || y === 0) return x + y;
  if (!isFinite(x) || !isFinite(y)) return Infinity;
  const [p1, e1] = twoProd(x, x), [p2, e2] = twoProd(y, y);
  const [s, t] = twoSum(p1, p2);
  const lo = t + e1 + e2;
  const h = Math.sqrt(s + lo);
  const [hh, he] = twoProd(h, h);
  return h + (((s - hh) - he) + lo) / (2 * h);
}

// ---- the words: needed to pick (choose_hints says one hint once by its words) ----

const isLower = (ch: string): boolean => ch.toLowerCase() === ch && ch.toUpperCase() !== ch;
const isUpper = (ch: string): boolean => ch.toUpperCase() === ch && ch.toLowerCase() !== ch;

/** spaced(name) (9872): "LonLonRanch" -> "Lon Lon Ranch", "Item_Arrow_Fire" -> "Arrow Fire" */
export function spaced(name: string): string {
  const cut = name.indexOf("_");
  if (cut >= 0 && ["Item", "TBox", "Tbox", "Obj", "Weapon", "Armor"].includes(name.slice(0, cut))) name = name.slice(cut + 1);
  let out = "";
  const chars = [...name.replace(/_/g, " ")];
  chars.forEach((ch, k) => {
    out += (k && isUpper(ch) && out.length && isLower(out[out.length - 1]) ? " " : "") + ch;
  });
  return out;
}

/** Keep the original words for chooseHints' duplicate check, independent of display changes. */
function selectionWords(C: Consts, item: string, progressive: boolean): string {
  if (progressive) {
    const family = C.list<string[]>("SHELF_FAMILIES").find((f) => f.includes(item));
    if (family && C.map<string>("HINT_FAMILIES").has(family[0])) return C.map<string>("HINT_FAMILIES").get(family[0])!;
  }
  const HW = C.map<string>("HINT_WORDS"), IW = C.map<string>("ITEM_WORDS");
  if (HW.has(item)) return HW.get(item)!;
  if (IW.has(item)) {
    const words = IW.get(item)!;
    return words.length && isLower(words[0]) ? words : "the " + words;
  }
  return "the " + spaced(item);
}

/** Bug 304: dungeon ownership is encoded as item@dungeon only while picking hints. */
export function hintItem(C: Consts, item: string, progressive = false, keyrings = false): string {
  const dungeon = /^Item_Dungeon_(SmallKey|BossKey|Map|Compass)@(.+)$/.exec(item);
  if (dungeon) {
    const owner = hintArea(C, dungeon[2]);
    const what = dungeon[1] === "SmallKey" && keyrings ? "Key Ring" : spaced(dungeon[1]);
    // Avoid a double possessive such as "Dodongo's Cavern's Compass".
    return owner.includes("'s ") ? `the ${what} for ${owner}` : `${owner}'s ${what}`;
  }
  if (keyrings && item === "Item_Dungeon_SmallKey") return "a Key Ring";
  if (item === "Item_ZeldaLetter") return "Zelda's Letter";
  return selectionWords(C, item, progressive);
}

/** hint_area(area) (10912): an area's name in a hint */
export function hintArea(C: Consts, area: string): string {
  const cut = area.indexOf("/");
  if (cut >= 0) {
    const base = area.slice(0, cut), part = area.slice(cut + 1);
    const parts = C.map<string>("HINT_PARTS");
    if (area === "HyruleField/LakeHylia") return parts.get(part) ?? spaced(part);
    return `${hintArea(C, base)} (${parts.has(part) ? parts.get(part)! : spaced(part)})`;
  }
  const names = C.map<string>("HINT_NAMES"), areaNames = C.map<string>("AREA_NAMES");
  if (names.has(area)) return names.get(area)!;
  return (C.fs("HINT_THE").has(area) ? "the " : "") + (areaNames.has(area) ? areaNames.get(area)! : spaced(area));
}

/** a hint's line, as choose_hints writes it */
export function hintText(C: Consts, h: Hint, progressive = false, keyrings = false, placement = 69): string {
  if (h.kind === "item") return `They say that ${hintItem(C, h.item, progressive, keyrings)} can be found in ${hintArea(C, h.area)}.`;
  if (h.kind === "way") return `They say that ${hintArea(C, h.area)} is on the way of the hero.`;
  // Foolish applies to the whole map. Parentheses preserve the tracker's area key.
  const parts = h.area === "HyruleField" ? " (including Lake Hylia and Lon Lon Ranch)"
    : h.area === "Market" ? " (including the Temple of Time)" : "";
  return `They say that it is foolish to look in ${hintArea(C, h.area)}${parts}.`;
}

// ---- the list of every check ----

/** How far a place lies from a named part of its map; null: outside it. The ranch is all its walls hold, and the box the
 *  map has at its tower (bug 705). */
export function partAway([mid, reach, words]: Part, pos: Pos): number | null {
  if (words === "LonLonRanch" && inRanch(pos[0], pos[2])) return 0;
  const d = hypot(pos[0] - mid[0], pos[2] - mid[2]);
  return d < reach ? d : null;
}

/** hint_part(area, pos, parts) (10902): "<area>/<part>" when the place is in a part of HINT_PARTS */
export function hintPart(C: Consts, area: string, pos: Pos | null | undefined, parts: readonly Part[]): string {
  if (!pos || pos.length !== 3) return area;
  let best: [number, string] | null = null;
  for (const part of parts) {
    const d = partAway(part, pos), words = part[2];
    if (d === null) continue;
    if (best === null || d < best[0] || (d === best[0] && cmpStr(words, best[1]) < 0)) best = [d, words];
  }
  return best !== null && C.map("HINT_PARTS").has(best[1]) ? `${area}/${best[1]}` : area;
}

/** hint_key(item, area, owner) (10941) */
export function hintKey(C: Consts, item: string, area: string, owner: string | undefined): string {
  return C.list<string>("HINT_KEYS").includes(item) && owner && owner !== area ? `${item}@${owner}` : item;
}

/** gift_place(key, ("", ())) (14166, placement 64): a gift's (ages, place) */
export function giftPlace(C: Consts, key: string): [string, Pos] {
  for (const name of ["SCRUB_PLACES_SWAPPED", "GIFT_PLACES_61", "GIFT_PLACES"]) {
    const m = C.map<[string, Pos]>(name);
    if (m.has(key)) return [SELLS_TO.get(key) ?? m.get(key)![0], m.get(key)![1]];
  }
  return ["", []];
}

export interface HeldInput {
  spots: PyMap<Spot>;                          // after the after-place step (afterPlace's)
  gives: PyMap<string>;
  owners: PyMap<string>;
  skulls: PyMap<[string, Pos]>;                // every Gold Skulltula: [area, place]
  able: string[];                              // those taking part (skulls_taking_part's second)
  skullDrops: PyMap<string>;
  pieces: PyMap<[string, Pos]>;
  heartDrops: PyMap<string>;
  pots: PyMap<[string, Pos]>;                  // the pots taking part
  potDrops: PyMap<string>;
  gifts: PyMap<[string, string]>;              // a gift's hash -> [its key, its area] (the shelves too), in main's order
  shelfPlace: PyMap<Pos>;                      // a shop shelf's place (its Shop's)
  subAreas: Map<string, Part[]>;               // an area's named parts
  had?: (h: string, area: string) => string;   // where a check is had, of the area it is listed under (bossesHad)
}

/** Where a moved boss's check is had: the dungeon whose boss door leads to him, for what he hands over in his room (his
 *  Heart Container, a temple's reward), which every list of the seed keeps under his own dungeon (bug 720). A child's
 *  stone is handed over outside, where his own blue light leads: its area is another, and stays. `fights`: a boss room's
 *  dungeon -> the dungeon whose boss is fought there; `bosses`: a Heart Container's hash -> its boss's dungeon. */
export function bossesHad(C: Consts, fights: ReadonlyMap<string, string>, bosses: ReadonlyMap<string, string>): (h: string, area: string) => string {
  const room = new Map([...fights].map(([at, boss]) => [boss, at])), of = new Map(bosses);
  for (const [d, [reward]] of C.map<[string, string]>("BOSS_HEARTS")) of.set(giftHash(reward), d);
  return (h, area) => (of.get(h) === area ? room.get(area) ?? area : area);
}

/** main 15808-15825: [(area or "<folder>/<part>", item, moved)] of every check, the pots too */
export function heldOf(C: Consts, x: HeldInput, required?: ReadonlySet<string>, hero?: Set<string>): Held[] {
  const TOKEN = C.str("TOKEN"), POT_OWN = C.str("POT_OWN"), GIFT_PARTS = C.map<string>("HINT_GIFT_PARTS");
  const checks: Array<[string, string, string, boolean]> = [];
  for (const [h, s] of x.spots) checks.push([h, s[0], x.gives.has(h) ? x.gives.get(h)! : s[1], x.gives.has(h)]);
  for (const h of x.able) checks.push([h, x.skulls.get(h)![0], x.skullDrops.get(h) || TOKEN, true]);
  for (const [h, item] of x.heartDrops) checks.push([h, x.pieces.get(h)![0], item, true]);
  for (const [h, p] of x.pots) checks.push([h, p[0], x.potDrops.has(h) ? x.potDrops.get(h)! : POT_OWN, x.potDrops.has(h)]);
  const parts = (area: string): Part[] => x.subAreas.get(area) ?? [];
  const checkPos = (h: string): Pos => {
    const g = x.gifts.get(h);
    if (g && GIFT_PARTS.has(g[0])) return parts(g[1]).find(([, , words]) => words === GIFT_PARTS.get(g[0]))?.[0] ?? [];
    if (g) return giftPlace(C, g[0])[1];
    if (x.shelfPlace.has(h)) return x.shelfPlace.get(h)!;
    for (const table of [x.skulls, x.pieces, x.pots] as PyMap<[string, Pos]>[]) if (table.has(h)) return table.get(h)![1];
    const s = x.spots.get(h);
    return s && typeof s[5] !== "string" ? (s[5] as Pos) : [];
  };
  return checks.map(([h, listed, item, moved]) => {
    const area = x.had ? x.had(h, listed) : listed;
    const part = hintPart(C, area, checkPos(h), parts(area));
    if (required?.has(h)) hero?.add(part);
    const key = hintKey(C, item, area, x.owners.get(h));
    return x.had ? [part, key, moved, h] : [part, key, moved];
  });
}

/** start_held(codes) (9514): the items the starting items make held */
export function startHeld(C: Consts, codes: Iterable<string>): FS {
  const START = C.map<[string, ...unknown[]]>("START_ITEMS"), ALSO = C.map<string[]>("START_ALSO");
  const out: string[] = [];
  for (const c of codes) {
    out.push(START.get(c)![0]);
    out.push(...(ALSO.get(c) ?? []));
  }
  return new FS(out);
}

export interface Chosen {
  label: string;
  hint: Hint;
}

/** What the ending itself asks for, beside the items every rule asks for (`gating`): the shuffled items by name, and the
 *  dungeons whose own small keys and Boss Key lie on the way to it. An area that holds one of them is never foolish. */
export interface Ending { items: FS; keysOf: FS }
/** The ending of a seed's settings. Ganon: his castle and his Boss Key, the Light Arrows, and with a bridge that counts
 *  medallions (`medallions`: how many; adult Link has the Light Medallion) those the dungeons' endings trade. Triforce
 *  Hunt: the pieces, which count in every seed (HINT_GOAL), and the same medallions, as pieces may lie behind that
 *  bridge. The story waits for the temples' bosses either way (STORY_TEMPLES), so a temple's
 *  own keys are on the way. Checked against the second judge's own ending: tools/foolish_check.mjs. */
export function endingAsks(C: Consts, hunt: boolean, medallions: number): Ending {
  const temples = C.list<string>("STORY_TEMPLES");
  const medals = medallions > 1 ? C.list<string>("REWARD_ITEMS").filter((i) => i.startsWith("Item_Medal_")) : [];
  if (hunt) return { items: new FS(medals), keysOf: new FS(temples) };
  return { items: new FS(["Item_Arrow_Light", ...medals]), keysOf: new FS([...temples, "InsideGanonCastle"]) };
}

/** The same checks as `held`, in its order, each where it is had in this seed (heldOf's `had`), and the hero's areas so.
 *  `without`: whether the seed can still be finished with these areas left out, all of them (withoutAreas; asked of few). */
export interface Truth { held: readonly Held[]; hero?: ReadonlySet<string>; without?: (areas: readonly string[]) => boolean }
/** `without` by the maker's own rules (place.ts finishesWithout, `ends`; null: they cannot say, and then no dungeon with
 *  a boss is left out): none of the areas' shuffled checks is taken, nor one had from inside them alone (`inside`: such a
 *  check -> its dungeon), and the bosses behind their boss doors are never beaten, so nothing that waits for those comes
 *  either. `fights`: a boss room's dungeon -> the dungeon whose boss is fought there. */
export function withoutAreas(C: Consts, held: readonly Held[], fights: ReadonlyMap<string, string>, inside: ReadonlyMap<string, string>,
                             ends: ((never: ReadonlySet<string>, unbeaten: ReadonlySet<string>) => boolean) | null): (areas: readonly string[]) => boolean {
  const BOSSES = C.map("BOSS_HEARTS");
  return (areas) => {
    const bosses = new Set(areas.filter((a) => BOSSES.has(a)).map((a) => fights.get(a) ?? a)), out = new Set(areas);
    const never = new Set(held.flatMap(([a, , moved, h]) => (moved && h !== undefined && (out.has(a.split("/")[0]) || out.has(inside.get(h) ?? "")) ? [h] : [])));
    return ends ? ends(never, bosses) : bosses.size === 0;
  };
}

/** choose_hints(rng, held, gating, labels, ...) (10954): each hint said by `each` of the stones' labels. `truth`: the
 *  hints are chosen as without it, and only then the untrue ones are put right (below). */
export function chooseHints(C: Consts, rng: PyRandom, held: readonly Held[], gating: FS, labels: readonly string[],
                            progressive = false, foolish = C.num("HINT_FOOLISH"), way = C.num("HINT_WAY"),
                            each = C.num("HINT_STONES"), hero?: ReadonlySet<string>,
                            ending: Ending = { items: new FS([]), keysOf: new FS([]) }, truth?: Truth): Chosen[] {
  const NEVER = C.fs("HINT_NEVER"), GOAL = C.fs("HINT_GOAL"), KEYS = C.list<string>("HINT_KEYS"), TOKEN = C.str("TOKEN"), MANY = C.num("HINT_MANY");
  const ls = [...labels].sort(cmpStr);
  const count = Math.floor(ls.length / each);
  const folder = (area: string): string => area.split("/")[0];
  const hs = held.filter(([area]) => !NEVER.has(folder(area)));
  const folders = [...new Set(hs.map(([area]) => folder(area)))].sort(cmpStr);
  const copies = new Map<string, number>();
  for (const [, item] of hs) if (gating.has(item)) copies.set(item, (copies.get(item) ?? 0) + 1);
  const few = new Set([...copies].filter(([, n]) => n < MANY).map(([item]) => item));
  const gated = [...new Set(hs.filter(([area, item]) => hero ? hero.has(area) : few.has(item)).map(([area]) => area))].sort(cmpStr);
  // (what the ending asks for, only where the seed put it: unmoved it is where every player knows it to be, and the
  //  Market of an unshuffled Zelda's gift may be foolish. A key named alone lies in its own dungeon, hintKey)
  const asked = (area: string, item: string): boolean => ending.items.has(item) || (KEYS.includes(item) && ending.keysOf.has(folder(area)));
  const marked = ([area, item, moved]: Held): boolean => gating.has(item) || item === "Item_Ocarina_Time" || item === TOKEN || GOAL.has(item) || item.includes("@") ||
    (moved && asked(area, item));
  const marks = new Set(hs.filter(marked).map(([area]) => folder(area)));
  let empty = folders.filter((f) => !marks.has(f));
  const ways = rng.sample(gated, Math.min(way, gated.length, count));
  const fools = rng.sample(empty, Math.min(foolish, empty.length, count - ways.length));
  // (sorted {(item, area)}: tuples, element by element)
  const seen = new Set<string>(), items: Array<[string, string]> = [];
  for (const [area, item, moved] of hs) {
    if (!moved || !few.has(item)) continue;
    const k = item + "\u0000" + area;
    if (!seen.has(k)) {
      seen.add(k);
      items.push([item, area]);
    }
  }
  items.sort((p, q) => cmpStr(p[0], q[0]) || cmpStr(p[1], q[1]));
  rng.shuffle(items);
  const named = new Set<string>(), said = new Set<string>(), picked: Array<[string, string]> = [];
  for (const [item, area] of items) {
    const words = selectionWords(C, item, progressive) + "\u0000" + area;
    if (!named.has(item) && !said.has(words) && picked.length < count - ways.length - fools.length) {
      named.add(item);
      said.add(words);
      picked.push([item, area]);
    }
  }
  const hints: Hint[] = [
    ...picked.map(([item, area]): Hint => ({ kind: "item", item, area })),
    ...ways.map((area): Hint => ({ kind: "way", area })),
    ...fools.map((area): Hint => ({ kind: "foolish", area })),
  ];
  rng.shuffle(ls);
  if (truth) putRight();
  return ls.slice(0, hints.length * each).map((label, k) => ({ label, hint: hints[Math.floor(k / each)] }));

  // What was chosen by the lists is put right by the seed: an item's area is where it is had; an area that is not on the
  // hero's way, or not foolish, gives its place to one that is and that no stone says yet; with none left its stones say
  // one of the others' hints too (of its kind, else a hero's area), so no item is hinted that was not before. Every other
  // hint stays as it was, with its stones, and a seed where all are true is not touched. An upgrade counts whatever its
  // tier: the first of a family found is the family's first (progressive), so a Big Bomb Bag is the Bomb Bag to whoever
  // looks there first (bug 725), though no seed asks for it there.
  function putRight(): void {
    const at = truth!.held.filter((_, i) => !NEVER.has(folder(held[i][0])));
    const family = new Set(progressive ? C.list<string[]>("SHELF_FAMILIES").filter((f) => f.some((i) => gating.has(i))).flat() : []);
    const holds = new Set(at.filter((x) => marked(x) || (x[2] && family.has(x[1]))).map(([area]) => folder(area)));
    empty = folders.filter((f) => !holds.has(f));
    // (nor is an area foolish that the ending cannot do without, though nothing lies there: a boss who must be beaten. Asked
    //  with every area a stone calls so already, for whoever believes them all: of five temples a bridge of four medallions
    //  can spare any one, not two)
    const fools: string[] = [];
    const fool = (area: string): boolean => {
      if (fools.includes(area)) return true;
      if (holds.has(area) || !(truth!.without?.([...fools, area]) ?? true)) return false;
      fools.push(area);
      return true;
    };
    const heroes = new Set(at.filter(([area, item]) => (truth!.hero ? truth!.hero.has(area) : few.has(item))).map(([area]) => area));
    const now = (item: string, area: string): string => {
      const here = hs.flatMap(([a, i, moved], k) => (moved && i === item && a === area ? [at[k][0]] : [])).sort(cmpStr);
      return here.includes(area) ? area : here[0];
    };
    const wrong = hints.map((h) => (h.kind === "way" ? !heroes.has(h.area) : h.kind === "foolish" && !fool(h.area)));
    const saidOf = (kind: string): Set<string> => new Set(hints.filter((h, k) => h.kind === kind && !wrong[k]).map((h) => h.area));
    const spare = (kind: string, all: Iterable<string>): string | undefined => {
      const said = saidOf(kind), left = [...new Set(all)].filter((a) => !said.has(a)).sort(cmpStr);
      while (left.length) {
        const area = rng.sample(left, 1)[0];
        if (kind !== "foolish" || fool(area)) return area;
        left.splice(left.indexOf(area), 1);
      }
      return undefined;
    };
    hints.forEach((h, k) => { if (h.kind === "item") hints[k] = { ...h, area: now(h.item, h.area) }; });
    hints.forEach((h, k) => {
      if (h.kind === "item" || !wrong[k]) return;
      // (a hero's area that was his for a moved boss: the one behind whose door he is, when no stone says it yet)
      const his = h.kind === "way" ? at.flatMap(([a], i) => (hs[i][0] === h.area && a !== h.area && heroes.has(a) ? [a] : [])) : [];
      const area = (his.length ? spare("way", his) : undefined) ?? spare(h.kind, h.kind === "way" ? heroes : empty);
      const right = hints.filter((_, i) => !wrong[i]);
      const others = [right.filter((o) => o.kind === h.kind), right.filter((o) => o.kind === "way"), right].find((o) => o.length);
      if (area !== undefined) hints[k] = { kind: h.kind, area };
      else if (others) hints[k] = rng.sample(others, 1)[0];
      else return;
      wrong[k] = false;
    });
    if (wrong.some(Boolean)) hints.length = 0;   // (not one true hint in the whole seed: no stone speaks)
  }
}

/** main's call (15834): choose_hints(random.Random("hints:%d" % draw), held, PROGRESSION - start_held(a.start), labels,
 *  progressive=a.progressive) */
export function stoneHints(C: Consts, draw: number | bigint, held: readonly Held[], progression: FS, start: Iterable<string>,
                           labels: readonly string[], progressive: boolean): Chosen[] {
  return chooseHints(C, new PyRandom("hints:" + pyD(draw)), held, progression.minus(startHeld(C, start)), labels, progressive);
}
