// The check rules' lines a new seed is made with (rando_seed.py at Hookshot ef7532a2, placement 64): the text of the
// tools' check_rules.txt read (main 13884-13903: a new seed, no my_check_rules.txt in the game's rando folder), its lines
// parsed (user_rules_parse 842), and each line's check found by the names the seed's checks list will give it
// (list_names 14494, check_names 10755, user_names 888, user_rule_key 879, user_rules_found 903).
//
// One case is not made here: a line naming one of two checks of one name at one place (NAMES_TIED). Python's main()
// then makes the seed without the lines, and make() makes it once more by the list it wrote (a second go): userFoundOf
// returns tied = true, and makeSeed says the seed is not made here.

import { FS, PyMap, cmpStr, type Rec } from "../../logic/src/py.ts";
import { checkAges, type Spot, type UserPoint, type UserRule } from "../../logic/src/needs.ts";
import { ONE_AGE } from "../../logic/src/twomaps.ts";
import { placeStays } from "../../place/src/place.ts";
import { Consts } from "../../hints/src/consts.ts";
import { checkLine, checkName, checkRows, giftKeys, type About, type CheckIn, type Exit } from "../../hints/src/files.ts";
import { giftPlace, type Part, type Pos } from "../../hints/src/hints.ts";
import { pyRound } from "../../streams/util.ts";
import { PY_WS, pyRe, pyStrip } from "./pytext.ts";

/** a check rules' line as main keeps it (UserRule): its area, its check's name, only, its ways, its ages, the line */
export interface UserLine extends UserRule { area: string; name: string; ages: string | null; line: string }

/** Python's str.splitlines() */
export function splitlines(text: string): string[] {
  const out = text.split(new RegExp("\\r\\n|[\\n\\r\\u000b\\u000c\\u001c\\u001d\\u001e\\u0085\\u2028\\u2029]"));
  if (out.length && out[out.length - 1] === "") out.pop();
  return out;
}
const WS = PY_WS;
const strip = pyStrip;

/** the check rules' text main reads for a new seed: each of USER_RULES_FILES found (the tools' own, then the game
 *  folder's rando/), "# <name>\n" and its text without its last newlines */
export function userText(files: Array<[string, string]>): string {
  return files.map(([name, text]) => `# ${name}\n${text.replace(/\n+$/, "")}\n`).join("");
}

/** user_rules_parse(text) (842): [the lines, what is wrong with the others] */
export function userRulesParse(C: Consts, text: string, source = ""): [UserLine[], string[]] {
  const USER_ITEMS = C.map<[string, number]>("USER_ITEMS");
  const rules: UserLine[] = [], wrong: string[] = [];
  splitlines(text).forEach((raw, i) => {
    const number = i + 1;
    const line = strip(raw.replace(new RegExp(`(^|[${WS}])#(?![0-9a-fA-F]{16}|\\d).*$`), ""));
    if (!line) return;
    const where = source ? `${source} line ${number}` : `line ${number}`;
    const parts = line.split("|").map(strip);
    const m = parts.length === 3 ? pyRe("^(add|only)\\s*:\\s*(.*)$", "i").exec(parts[2]) : null;
    if (!m || !parts[0] || !parts[1]) {
      wrong.push(`${where}: not "<area> | <check> | add: ..." or "... | only: ...": ${strip(raw)}`);
      return;
    }
    const ways: Array<[PyMap<number>, boolean]> = [], ages = new Set<string>(), bad: string[] = [];
    for (const way of strip(m[2]).split(pyRe("\\s+or\\s+", "i"))) {
      const items = new PyMap<number>();
      let adult = false, child = false;
      for (const word of strip(way).split(pyRe("\\s*,\\s*|\\s+and\\s+", "i"))) {
        const key = strip(word).toLowerCase().replace(/\u2019/g, "'");
        if (key === "" || key === "nothing") continue;
        if (key === "adult" || key === "child") {
          adult = adult || key === "adult";
          child = child || key === "child";
        } else if (USER_ITEMS.has(key)) {
          const [name, level] = USER_ITEMS.get(key)!;
          items.set(name, Math.max(items.get(name) ?? 0, level));
        } else bad.push(strip(word));
      }
      ways.push([items, adult]);
      ages.add(adult && !child ? "A" : child && !adult ? "C" : "CA");
    }
    if (bad.length) {
      wrong.push(`${where}: no such item: ${bad.join(", ")} (the Tracker's names: Hookshot, Bomb Bag, Zelda's Lullaby...)`);
      return;
    }
    const said = ["adult", "child"].some((k) => m[2].toLowerCase().includes(k));
    rules.push({ area: parts[0], name: parts[1], only: m[1].toLowerCase() === "only", ways,
      ages: said ? (ages.size === 1 ? [...ages][0] : "CA") : null, line: strip(raw) });
  });
  return [rules, wrong];
}

const collapse = (s: string): string => strip(s).toLowerCase().replace(pyRe("\\s+", "g"), " ");
const intText = (x: number): string => {
  const n = pyRound(x);
  return String(n === 0 ? 0 : n);
};

/** user_rule_key(area, name, place) (879) */
export function userRuleKey(area: string, name: string, place: number[] | null = null): string {
  let n = collapse(name);
  if (place !== null && (n === "chest" || n === "gold skulltula")) n += ` at ${intText(place[0])} ${intText(place[1])} ${intText(place[2])}`;
  if (n.includes(" at ")) n = n.split("-0 ").join("0 ").split(" -0").join(" 0");
  return collapse(area) + "\u0000" + n;
}

/** user_names(lines) (888): {user_rule_key: a check's hash} */
export function userNames(lines: Iterable<string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of lines) {
    const f = line.split("|");
    if (line.startsWith("#") || f.length < 7 || f[6] === "" || f[6] === "-") continue;
    const place = f[4].split(pyRe("\\s+")).filter((v) => v !== "").slice(0, 3).map(Number);
    if (place.some((v) => Number.isNaN(v)) || !/^[0-9a-fA-F]+$/.test(f[6])) continue;
    out.set(userRuleKey(f[0], f[1], place), BigInt("0x" + f[6]).toString(16).padStart(16, "0"));
  }
  return out;
}

/** The owner's lines (check_rules.txt) by their checks' own ids: a name shown changes with the list it stands in, and a
 *  line not found was left out without a word (bug 945). tools/owner_lines_check.mjs holds the names and the ids together. */
const OWNER_IDS = new Map([["Kakariko Village", "Piece of Heart", "f8c7601da7dd887e"], ["Goron City", "Chest (green rupee)", "7f1dd488b05f0bf6"],
  ["Goron City", "Chest (purple rupee) #1", "97e2ec1944316626"]].map(([area, name, h]) => [userRuleKey(area, name), h]));

/** the check a line names by its id, whatever the list shows: "#<16 hex>", or one of the owner's; undefined: by its name */
export const ruleId = (r: UserLine): string | undefined =>
  /^#([0-9a-fA-F]{16})$/.exec(r.name)?.[1].toLowerCase() ?? OWNER_IDS.get(userRuleKey(r.area, r.name));

/** user_rules_found(rules, names) (903): [{a check's hash: its lines, in the files' order}, the lines found nowhere] */
export function userRulesFound(rules: UserLine[], names: Map<string, string>): [PyMap<UserLine[]>, string[]] {
  const found = new PyMap<UserLine[]>(), lost: string[] = [];
  for (const r of rules) {
    const h = ruleId(r) ?? names.get(userRuleKey(r.area, r.name));
    if (h === undefined) lost.push(r.line);
    else (found.get(h) ?? found.set(h, []).get(h)!).push(r);
  }
  return [found, lost];
}

/** what list_names reads besides main's values at its point (UserPoint) */
export interface NameFacts {
  which: number; keysMode: number; placement: number; skulltulas: number;
  maps: PyMap<FS>; about: PyMap<About>; exits: Map<string, Exit[]>; subAreas: Map<string, Part[]>;
  skulls: PyMap<[string, number[], boolean, boolean, boolean]>;
  pots: PyMap<[string, number[], string]>; pieces: PyMap<[string, number[]]>; bosses: PyMap<string>; suns: FS; rutos: FS;
}

/** list_names(ties) (14494): {user_rule_key: a check's hash} of the checks list this seed will write. mapsMode: a.maps */
export function listNamesWith(C: Consts, at: UserPoint, x: NameFacts, mapsMode: number, ties: Set<string | null>): Map<string, string> {
  const named = new PyMap<Spot>([...at.spots].map(([h, s]) => [h, [...s] as Spot]));
  const { bossTags, smallTags, wasThere } = at.itemsAsPlaced(named);
  const loose = (mapsMode === 1 ? C.fs("MAPS_LOOSE") : new FS([])).or([...bossTags.values()]).or([...smallTags.values()]);
  const pool = new Set(placeStays(named as unknown as Parameters<typeof placeStays>[0], x.which, x.keysMode, loose, C.list<string>("DUNGEON_ITEMS"))[0]);
  const CHEST_AGES = C.map<string>("CHEST_AGES"), AGES_FIXED = C.map<string>("AGES_FIXED"), AGE_NEVER = C.fs("AGE_NEVER");
  const GIFT_PLACES = C.map<unknown>("GIFT_PLACES"), BOSS_HEARTS = C.map<[string, string]>("BOSS_HEARTS");
  const NONE = new FS([]);
  const mapsOf = (h: string): string[] => [...(x.maps.get(h) ?? new FS([])).a];
  const name = (kind: string, h: string, area: string, pos: Pos, item = ""): string =>
    checkName(C, kind, item, x.about.get(h) ?? {}, pos, x.exits.get(area) ?? [], x.subAreas.get(area) ?? []);
  const row = (area: string, pos: Pos | string, ages: string, more: Array<string | Pos | null>): CheckIn => ({ area, pos, ages, need: NONE, more });
  const giftsHere = [...at.gifts].filter(([h, g]) => pool.has(h) && GIFT_PLACES.has(g.key as string)).map(([h]) => h);
  const giftKey = giftKeys(C, giftsHere, [...at.spots.keys()]);
  const chests: CheckIn[] = [];
  for (const [h, s] of at.spots) {
    if (!pool.has(h) || at.gifts.has(h) || AGE_NEVER.has(h)) continue;
    const item = h === at.magicChest ? C.str("MAGIC_JUNK") : wasThere.get(h) ?? named.get(h)![1].split("@")[0];
    chests.push(row(s[0], s[5] as Pos, CHEST_AGES.get(h) || checkAges(mapsOf(h)), [name("Chest", h, s[0], s[5] as Pos, item), h]));
  }
  const skulls: CheckIn[] = [];
  const mine = x.skulltulas ? [...x.skulls].filter(([, s]) => x.skulltulas === 3 || s[3] === (x.skulltulas === 1)).map(([h]) => h) : [];
  for (const h of mine.filter((k) => x.skulls.get(k)![2])) {
    const s = x.skulls.get(h)!;
    skulls.push(row(s[0], s[1], AGES_FIXED.get(h) ?? ONE_AGE.get(h) ?? checkAges(mapsOf(h)), [name("Gold Skulltula", h, s[0], s[1]), h]));
  }
  for (const [h, p] of x.pots) skulls.push(row(p[0], p[1], ONE_AGE.get(h) ?? checkAges(mapsOf(h)), ["Pot", h]));
  for (const [h, p] of x.pieces) {
    const n = x.bosses.has(h) ? "Heart Container, " + BOSS_HEARTS.get(x.bosses.get(h)!)![1] : x.suns.has(h) ? C.str("SUN_NAME")
      : x.rutos.has(h) ? C.str("RUTO_NAME") : name("Piece of Heart", h, p[0], p[1]);
    skulls.push(row(p[0], p[1], checkAges(mapsOf(h)), [n, h]));
  }
  const gifts: CheckIn[] = [];
  for (const [h, g] of at.gifts) {
    if (!pool.has(h) || !GIFT_PLACES.has(g.key as string)) continue;
    const [ages, pos] = giftPlace(C, g.key as string);
    gifts.push(row(g.area as string, pos, ages, [g.name as string, giftKey.get(h)!]));
  }
  for (const [h, [shop]] of at.shelves) {
    if (!pool.has(h)) continue;
    gifts.push(row((shop.areas as string[])[0], shop.place as Pos, shop.ages as string, [at.gifts.get(h)!.name as string, null]));
  }
  const rows = checkRows(C, chests, skulls, gifts, new Map(), ties).slice(0, C.num("CHECK_ROWS"));
  return userNames(rows.map(checkLine));
}

/** main's user_found for a new seed (14522-14534): the lines' checks by list_names; tied: a line names a tied check
 *  (Python makes the seed without the lines here, then again in a second go: not made here) */
export function userFoundOf(C: Consts, rules: UserLine[], at: UserPoint, x: NameFacts, mapsMode: number):
    { found: PyMap<UserLine[]>; lost: string[]; tied: string[] } {
  const ties = new Set<string | null>();
  const [found, lost] = userRulesFound(rules, listNamesWith(C, at, x, mapsMode, ties));
  // (an id that stands nowhere in the player's game is a line lost too: left out)
  for (const [h, rs] of [...found]) if (!x.about.has(h) && !at.spots.has(h) && !at.gifts.has(h)) { lost.push(...rs.map((r) => r.line)); found.delete(h); }
  const tied = [...found].filter(([h, rs]) => ties.has(h) && rs.some((r) => ruleId(r) === undefined)).map(([h]) => h).sort(cmpStr);
  return tied.length ? { found: new PyMap<UserLine[]>(), lost, tied } : { found, lost, tied };
}
export type { Rec };
