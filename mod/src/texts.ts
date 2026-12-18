// Stage C: the hints' texts. The Gossip Stones' lines and the Skulltula House's list of rewards, made as rando_seed.py
// (Hookshot ef7532a2, placement 64) makes them, but as Longshot texts (control tags written `{tag:<group>.<type>:<hex>}`,
// as read.text gives them with { tags: true }) instead of a message file's bytes:
//
// - the stones (main 15805-15848): each hint's label gets its words, `hint_wrap`ped at HINT_WIDTH, after the line's
//   own opening tags (the box, the voice, the colour; `hint_line` 11100), in every language's archive: the words are
//   English in every language, as Python's;
// - the house (main 15849-15876, `house_hint_pages` 11132, `house_hint_line` 11148): the cursed man's next-goal lines
//   (HOUSE_HINT_LABELS) go on, each page after a page tag, with what each reward of 10 to 50 tokens gives in this seed.
//
// Pure: no Longshot import and no port import (the entry, the content module, the worker and the tests share it; the
// worker's half, from makeSeed's decisions, is words.ts). No game text here: the
// opening tags and the man's own lines are read on the player's PC (stones.ts) and kept in the plan.

/** The message files (HINT_TEXT, HOUSE_HINT_TEXT) and the house's labels (HOUSE_HINT_LABELS): names, not text. */
export const STONE_FILE = "EventFlowMsg/GossipStone.msbt";
export const HOUSE_FILE = "EventFlowMsg/Npc_SkullDad.msbt";
export const HOUSE_LABELS = ["Talk_28", "Talk_23", "Talk_24", "Talk_25", "Talk_26"] as const;
/** HOUSE_HINT_PAGE (0e 0000 0400 0000): a new page of the box, as the man's own lines have between pages */
export const PAGE_TAG = "{tag:0.4}";
/** Longshot's text archives (read.rs archive_code): Python writes every Mals archive the game has. */
export const LANGUAGES = ["USen", "EUen", "EUfr", "USfr", "EUde", "EUit", "EUes", "USes", "USpt", "EUnl", "EUpl", "EUru", "JPja",
  "KRko", "CNzh", "TWzh"] as const;

/** What the worker decides (English, no tags): each stone's label and its wrapped words; the house's pages (null: off). */
export interface SeedWords {
  readonly stones: readonly (readonly [string, string])[];
  readonly house: readonly string[] | null;
}

const cps = (s: string): number => [...s].length;

/** hint_wrap(words, width) (10922): the words broken into lines of at most `width` characters (a longer word whole) */
export function hintWrap(words: string, width: number): string {
  const lines = [""];
  for (const w of words.split(/[ \t\n\r\f\v]+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last && cps(last) + 1 + cps(w) > width) lines.push(w);
    else lines[lines.length - 1] = last ? last + " " + w : w;
  }
  return lines.join("\n");
}

// ---- texts with tags (content.md, Control tags) ----

/** A text's braces doubled: `{` is written `{{` in a text with tags. */
export const escapeText = (s: string): string => s.replace(/[{}]/g, (c) => c + c);

/** hint_line's opening tags (11100: while the line starts with a tag, 0x0E, keep it): the text with tags' leading tags,
 *  not a tag's end (`{/tag:...}`, `{/color}`: 0x0F), and not a brace written `{{`. */
export function openingTags(tagged: string): string {
  let at = 0;
  while (tagged[at] === "{" && tagged[at + 1] !== "{" && tagged[at + 1] !== "/") {
    const end = tagged.indexOf("}", at);
    if (end < 0) break;
    at = end + 1;
  }
  return tagged.slice(0, at);
}

/** A stone's line: its own opening tags, then the hint's words (wrapped). */
export const stoneLine = (tags: string, wrapped: string): string => tags + escapeText(wrapped);

/** A house line: the man's own line (with its tags), then each page after a page tag. */
export const houseLine = (old: string, pages: readonly string[]): string => old + pages.map((p) => PAGE_TAG + escapeText(p)).join("");

// ---- the stones' flow: a stone talks without the Mask of Truth ----

/**
 * stone_talk_open (rando_seed.py) makes every case of the question the stones' flow's entry point Talk starts with
 * (Event112: is the Mask of Truth in the pouch) go to the subflow InitTalk_GossipStone (Event6), which says the stone's
 * line; without it a stone talked to without the mask gives Navi's words only. The mod does it with a typed flow patch
 * (Longshot's `flow` ops, not a copy of the file): a check before Event112 of the mod's own flag StonesTalk (not saved,
 * always set) that goes on to Event6. The names are the game's flow's (Python's evfl read of it, tools/texts_diff.py).
 */
export const STONE_FLOW = "Event/EventFlow/GossipStone.bfevfl.zs";
export const STONE_TALK_FLAG = "StonesTalk";
export const STONE_TALK_ID = "StoneTalk";
export const STONE_TALK_BEFORE = "Event112", STONE_TALK_THEN = "Event6";
/** The stones' flow's step that sets HEARD_FLAG before Event6 (the subflow that says the stone's line), for the
 *  tracker's hints heard (heard.ts). The flag is the game's own (its flow sets it after Navi's talk, which the check
 *  above passes over); a name here, as the content module imports no game API. */
export const STONE_HEARD_ID = "StoneHeard";
export const HEARD_FLAG = "GossipStone_NaviTalk_Temporary";

// ---- the plan's part: what the entry read and the worker decided, for the content module ----

/**
 * The texts as kept in the plan (`tx`). `L` the languages read; `W` the stones' words (a hint is said by two stones);
 * `S` each stone [its label ("*" for GOSSIP_), its words' index in `W`, one character a language: its opening tags'
 * index in `P` (base 36), "-" not read]; `H` the house's pages; `B` each house label [label, its line's index in `O` a
 * language, -1 not read]; `O` the man's own lines, each a text or [an earlier one's index, characters kept at its start,
 * at its end, the middle] (his four goal lines differ in a number). In the plan every string is ASCII (escaped: `~` and
 * four hex digits a UTF-16 unit): the restart settings hold 4,096 bytes each and the plan is cut by characters. `F` 1:
 * the stones' flow is changed (stone_talk_open; Python does it whenever it writes the stones' lines).
 */
export interface PackedTexts {
  readonly L: readonly string[];
  readonly W: readonly string[];
  readonly S: readonly (readonly [string, number, string])[];
  readonly P: readonly string[];
  readonly H: readonly string[] | null;
  readonly B: readonly (readonly [string, readonly number[]])[];
  readonly O: readonly (string | readonly [number, number, number, string])[];
  readonly F: 0 | 1;
}

/** The plan's field: the texts packed (PackedTexts, its strings ASCII: encodeTexts). */
export interface WithTexts { readonly tx?: PackedTexts }

/** The content module's declarations for a plan's texts (declare_texts.ts): each label, and the flow's flag and patch. */
export function textDeclarations(plan: object): number {
  const tx = (plan as WithTexts).tx;
  if (!tx) return 0;
  return tx.S.filter(([, , idx]) => /[^-]/.test(idx)).length + (tx.H ? tx.B.filter(([, idx]) => idx.some((i) => i >= 0)).length : 0) + (tx.F ? 2 : 0);
}

/** What the entry read with read.text(file, label, { language, tags: true }): language -> label -> text (null: none). */
export type ReadTexts = ReadonlyMap<string, ReadonlyMap<string, string | null>>;

const STONE_PREFIX = "GOSSIP_";

/** The texts packed (PackedTexts), all at once: packSteps run to its end. */
export function packTexts(words: SeedWords, stones: ReadTexts, house: ReadTexts): PackedTexts {
  return runSteps(packSteps(words, stones, house));
}

/** A step's generator run to its end, at once (the tests and tools; the entry runs one step a frame). */
export function runSteps<T>(steps: Generator<string, T>): T {
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/**
 * packTexts a step at a time: each step one language's stone tags, or one house line of one language (its
 * comparison with every line before it is the costly part), its name yielded after it. w2b8, seed 6161: the texts
 * packed and encoded in one frame took Longshot's 50 ms (a fault, the seed never made), where the fake game took 5 ms.
 * The packed texts are packTexts's as before, in the same order.
 */
export function* packSteps(words: SeedWords, stones: ReadTexts, house: ReadTexts): Generator<string, PackedTexts> {
  const L = LANGUAGES.filter((l) => stones.has(l) || house.has(l));
  // (each language's opening tags of each stone's label: a language a step)
  const tagsOf = new Map<string, Map<string, string | null>>();
  if (words.stones.length) {
    for (const l of L) {
      const got = new Map<string, string | null>();
      for (const [label] of words.stones) {
        const t = stones.get(l)?.get(label);
        got.set(label, t == null ? null : openingTags(t));
      }
      tagsOf.set(l, got);
      yield `stones ${l}`;
    }
  }
  const P: string[] = [], W: string[] = [];
  const S = words.stones.map(([label, wrapped]) => {
    let w = W.indexOf(wrapped);
    if (w < 0) { w = W.length; W.push(wrapped); }
    return [label.startsWith(STONE_PREFIX) ? "*" + label.slice(STONE_PREFIX.length) : label, w, L.map((l) => {
      const tags = tagsOf.get(l)?.get(label);
      if (tags == null) return "-";
      let i = P.indexOf(tags);
      if (i < 0) { i = P.length; P.push(tags); }
      if (i >= 36) throw new Error("more than 36 kinds of a stone line's opening tags");
      return i.toString(36);
    }).join("")] as const;
  });
  if (S.length) yield "stones packed";
  const O: (string | [number, number, number, string])[] = [], plain: string[][] = [];
  const seen = new Map<string, number>();
  const B: (readonly [string, readonly number[]])[] = [];
  if (words.house) {
    for (const label of HOUSE_LABELS) {
      const idx: number[] = [];
      for (const l of L) {
        const t = house.get(l)?.get(label);
        if (t == null) { idx.push(-1); continue; }
        const same = seen.get(t);
        if (same !== undefined) { idx.push(same); continue; }
        const me = [...t];
        let best: [number, number, number, string] | null = null;
        plain.forEach((x, k) => {
          let p = 0;
          while (p < x.length && p < me.length && x[p] === me[p]) p++;
          let s = 0;
          while (s < x.length - p && s < me.length - p && x[x.length - 1 - s] === me[me.length - 1 - s]) s++;
          if (p + s > 24 && (!best || p + s > best[1] + best[2])) best = [k, p, s, me.slice(p, me.length - s).join("")];
        });
        O.push(best ?? t);
        plain.push(me);
        seen.set(t, plain.length - 1);
        idx.push(plain.length - 1);
        yield `house ${label} ${l}`;
      }
      B.push([label, idx] as const);
    }
  }
  return { L, W, S, P, H: words.house, B, O, F: S.length ? 1 : 0 };
}

/** The texts to declare: [file, label, language -> text]. */
export function unpackTexts(t: PackedTexts): [string, string, Record<string, string>][] {
  const out: [string, string, Record<string, string>][] = [];
  for (const [short, w, idx] of t.S) {
    const by: Record<string, string> = {};
    t.L.forEach((l, k) => { if (idx[k] !== "-") by[l] = stoneLine(t.P[parseInt(idx[k], 36)], t.W[w]); });
    if (Object.keys(by).length) out.push([STONE_FILE, short.startsWith("*") ? STONE_PREFIX + short.slice(1) : short, by]);
  }
  if (t.H) {
    const lines: string[] = [];
    for (const o of t.O) {
      if (typeof o === "string") lines.push(o);
      else {
        const ref = [...lines[o[0]]];
        lines.push(ref.slice(0, o[1]).join("") + o[3] + ref.slice(ref.length - o[2]).join(""));
      }
    }
    for (const [label, idx] of t.B) {
      const by: Record<string, string> = {};
      t.L.forEach((l, k) => { if (idx[k] >= 0) by[l] = houseLine(lines[idx[k]], t.H!); });
      if (Object.keys(by).length) out.push([HOUSE_FILE, label, by]);
    }
  }
  return out;
}

// ---- ASCII in the plan ----

const deep = (v: unknown, f: (s: string) => string): unknown =>
  typeof v === "string" ? f(v) : Array.isArray(v) ? v.map((x) => deep(x, f)) :
    v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)])) : v;
/** `~` and every character past ASCII as `~` and its UTF-16 unit's four hex digits */
export const asciiOf = (s: string): string => s.replace(/[~\u007f-\uffff]/g, (c) => "~" + c.charCodeAt(0).toString(16).padStart(4, "0"));
export const fromAscii = (s: string): string => s.replace(/~([0-9a-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
export const encodeTexts = (t: PackedTexts): PackedTexts => runSteps(encodeSteps(t));
/** encodeTexts a step at a time: each field, the long lists (the words, the man's lines) ENCODE_CHUNK strings a step. */
export const ENCODE_CHUNK = 16;
export function* encodeSteps(t: PackedTexts): Generator<string, PackedTexts> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(t)) {
    if (Array.isArray(v) && v.length > ENCODE_CHUNK) {
      const got: unknown[] = [];
      for (let at = 0; at < v.length; at += ENCODE_CHUNK) {
        for (const x of v.slice(at, at + ENCODE_CHUNK)) got.push(deep(x, asciiOf));
        yield `encode ${k} ${at}`;
      }
      out[k] = got;
    } else {
      out[k] = deep(v, asciiOf);
      yield `encode ${k}`;
    }
  }
  return out as unknown as PackedTexts;
}
export const decodeTexts = (t: PackedTexts): PackedTexts => deep(t, fromAscii) as PackedTexts;

/** UTF-8 of a text (QuickJS has no TextEncoder): the tests' bytes */
export function utf8(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
