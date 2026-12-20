// The real seed maker uses only the current placement and requires the caller to name it. It runs in a worker
// (a seed takes 0.25-3.7 s in QuickJS: over the content module's 1 s, inside a worker message's 10 s). Its inputs: the
// slim world (the map files' actors), read by the entry from the player's own game at run time and handed to the worker
// (C1: src/worldread.ts, src/worldstore.ts, serve.ts), and the tool's rule tables, mod/data/tables.json and the rules, made
// by tools/make_local.ts; the port's sources are copied in by tools/sync_port.py (src/port/).

import { dropsOf } from "./drops.ts";
import { makeSeed, shelfFlags } from "./port/pipeline/src/seed.ts";
import type { World } from "./port/pipeline/src/front.ts";
import type { Resume, Tables } from "./port/pipeline/src/seed.ts";
import { DROP_KEY } from "./plan.ts";
import { GIFT_BY_KEY, PEDESTAL_GIFT, giftHash } from "./gifts.ts";
import { excludedGifts } from "./fixed.ts";
import { lessonAt } from "./songs.ts";
import { NEW_PLACEMENT, type SeedRequest, type SeedResult } from "./maker.ts";
import type { RaceInfo } from "./race.ts";
import { seedWords, wordsConsts } from "./words.ts";
import { pageFiles } from "./checks.ts";
import { Consts } from "./port/hints/src/consts.ts";
import { decode } from "./port/logic/src/py.ts";
import { doorConsts, type DoorsSeed } from "./doors.ts";
import { seedShops } from "./shops.ts";
import { kindsOf } from "./chestsize.ts";
import { PLAIN_KINDS, namedItem, pageIds, ringsOfText, type KeySpot, type KeysPlan } from "./keys.ts";

/** A placement's dungeon and overworld rule tables (ruleTableFiles: data/rules65.json); tables.json has
 *  the rest, the same at both. */
export type PlacementRules = Pick<Tables["rules"], "dungeon" | "overworld">;

/** The worker's data: the world, the tables but the placement's rules, and the rules of the one placement it makes. */
export interface LocalData { tables: Tables; world: World; placement: number; rules: PlacementRules | null }

/** The tables a seed of `placement` is made with (the data's own placement alone: maker.ts workerFile). */
export function tablesAt(data: LocalData, placement: number): Tables {
  if (placement !== NEW_PLACEMENT) throw new Error('Unsupported placement ' + placement + '. Choose a new seed.');
  if (data.placement !== 65) throw new Error(`placement ${placement}: this worker makes ${data.placement} (maker.ts workerFile)`);
  if (!data.rules) throw new Error(`no rule tables of placement ${placement} on this PC (mod/data/rules${placement}.json: tools/make_local.ts makes it)`);
  return { ...data.tables, rules: { ...data.tables.rules, ...data.rules } };
}

/** The options file's text from the settings (the seed number goes as opts.seed, the command line's --seed). */
export function optionsText(settings: Readonly<Record<string, number | string>>): string {
  return Object.keys(settings).sort().map((k) => `${k}=${settings[k]}`).join("\n") + "\n";
}

/** Where to stop and go on from: a worker message has 10 s; place() stops its tries at `deadline` (Date.now()'s) and
 *  the next message goes on from `resume` (the same seed as one call). failTries: tests only. */
export interface Slicing { deadline?: number; resume?: Resume; failTries?: Record<number, number> }

/** The starting items of start_items.txt: [name, its ammo or null, the ammo's count]. */
export function startItems(text: string | null | undefined): [string, string | null, number][] {
  return String(text ?? "").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => {
    const [name, ammo, count] = l.split(/\s+/);
    return [name, ammo ?? null, Number(count ?? 0)];
  });
}

/** A seed by makeSeed: its gives split into the chests (by the world's files: [file, id, item, own]) and the gifts;
 *  or, when place() reached the deadline, { slow } to ask again with. */
export function pipelineSeed(req: SeedRequest, data: LocalData, slicing: Slicing = {}): SeedResult | { slow: Resume; message: string } {
  const placement = req.placement;
  if (placement === undefined) throw new Error("Unsupported placement (missing). Choose a new seed.");
  const settings = req.settings;
  const out = makeSeed(optionsText(settings), data.world, tablesAt(data, placement), { seed: req.seed, crlf: false, giftsOut: excludedGifts(settings),
    placement, ...slicing });
  if (out.outcome === "slow" && out.resume) return { slow: out.resume, message: out.message ?? "" };
  // (a stopped seed's message is Python's own words, stop_advice's at the end: the entry shows them to the player)
  if (out.outcome === "stop" && out.message) throw new Error(out.message);
  if (out.outcome !== "made" || !out.decisions) throw new Error(`makeSeed: ${out.outcome}${out.message ? ": " + out.message : ""}`);
  const where = new Map<string, [string, string][]>();   // hash -> [file, own item] (one actor may be in two files)
  for (const f of data.world.files) {
    for (const a of f.actors) {
      const drop = a.d?.find(([k]) => k === DROP_KEY)?.[2];
      if (typeof drop !== "string" || !a.h) continue;
      const list = where.get(a.h) ?? [];
      list.push([f.rel, drop]);
      where.set(a.h, list);
    }
  }
  const giftOf = new Map([...GIFT_BY_KEY.values()].map((g) => [giftHash(g.key), g.key] as const));
  const free = !!out.front?.a.no_logic;
  const hasLessons = out.front?.a.songs === 2;
  const hasEvents = hasLessons || !!out.front?.a.ocarina;
  const needsSafeItems = hasLessons || !!out.front?.a.magic;
  if (needsSafeItems && !free && !out.lessonSafe) throw new Error("Missing safe items for lessons or fountains");
  const pedestalAt = giftHash(PEDESTAL_GIFT);
  let pedestal: string | null = null;
  // (Chest size matches contents: each chest's actor by its item, the seed's PROGRESSION: chestsize.ts)
  const sizes = Number(req.settings.rando_chest_size ?? 0) !== 0;
  if (sizes && !out.progression) throw new Error("makeSeed gave no progression: chest sizes cannot be decided");
  const kinds = sizes ? kindsOf(data.world, out.decisions.gives, new Set(out.progression ?? []),
    { placement, keyrings: !!out.front?.a.keyrings }) : new Map<string, string>();
  const chests: ([string, string, string, string] | [string, string, string, string, string])[] = [], gifts: [string, string][] = [], notes: string[] = [...out.notes];
  const unknown: string[] = [];
  const shops = shopsOf(out, data);
  const shelfAt = new Set((shops.shops?.shelves ?? []).map(([key, index]) => giftHash(`shop_${key}_${index}`)));
  for (const [h, item] of out.decisions.gives) {
    if (shelfAt.has(h)) continue;   // (a shelf's: stage D, shops.ts)
    if (h === pedestalAt) { pedestal = free ? namedItem(item, new Map(out.decisions.owners).get(h)) : item; continue; }   // (Shuffle the Master Sword: the first trip's, pedestal.ts)
    if (hasEvents && lessonAt.has(h)) continue;
    const key = giftOf.get(h);
    if (key) { gifts.push([key, item]); continue; }
    const at = where.get(h);
    if (!at) { unknown.push(`${h}=${item}`); continue; }
    for (const [file, own] of at) {
      const kind = kinds.get(`${file}|${h}`);
      chests.push(kind ? [file, h, item, own, kind] : [file, h, item, own]);
    }
  }
  if (free && unknown.length) throw new Error(`No Logic: no reward route for ${unknown.length} locations`);
  if (unknown.length) notes.push(`${unknown.length} gives the mod has no place for (left as the game has them): ${unknown.slice(0, 6).join(" ")}`);
  const keys = keysOf(out.decisions, out.files ?? {}, { chest: (h) => where.has(h), gift: (h) => (free && h === pedestalAt) || giftOf.has(h) || (hasEvents && lessonAt.has(h)), shelf: (h) => shelfAt.has(h) });
  if (keys) {
    const lost = keys.n.filter(([, , k]) => k === "x");
    if (free && lost.length) throw new Error(`No Logic: missing ${lost.length} dungeon item destinations`);
    if (lost.length) notes.push(`${lost.length} dungeon items on a spot the mod gives nothing at: ${lost.slice(0, 4).map(([h, n]) => `${h}=${n}`).join(" ")}`);
  }
  if (sizes) notes.push(`chest sizes: ${kinds.size} chests' placements resized to match their items`);
  if (out.tries) notes.push(`arrangement ${out.tries} made (${out.retries.join("; ")})`);
  notes.push(`stamp: ${out.decisions.stamp}`);
  return { maker: "makeSeed", gives: out.decisions.gives, notes, chests, gifts, ms: out.ms,
    ...(free ? { giftIds: out.giftIds } : {}), ...(needsSafeItems ? { lessonSafe: out.lessonSafe ?? [] } : {}), ...(pedestal ? { pedestal } : {}),
    start: startItems(out.files?.["start_items.txt"]), ...(out.front?.a.dampe_hookshot ? { race: raceInfo(data.tables.consts) } : {}),
    words: seedWords(wordsConsts(data.tables.consts), out.decisions.hints, new Map(out.decisions.gives), out.front?.a ?? {}),
    page: pageFiles(out.files), ...shops, ...(keys ? { keys } : {}), drops: dropsOf(data.tables.consts, data.world, out.decisions, new Map(req.dropPins ?? []), keys?.r), ...(out.decisions.behind.length || out.decisions.fights.length ? { doors: doorsSeed(out, data.tables.consts) } : {}) };
}

/** Stage F: the doors and bosses as makeSeed decided them, the boss doors' flag as Python's main() picks it (boss_flag:
 *  the shelves' pool's flag after the shelves' and a new game's own, shelf_flags(len(shelves) + 2)[-1]), and the consts
 *  the entry makes their changes with (src/doors.ts). */
export function doorsSeed(out: ReturnType<typeof makeSeed>, consts: Record<string, unknown>): DoorsSeed {
  const d = out.decisions!, f = out.front!;
  const moved = d.fights.some(([room, boss]) => room !== boss);
  let flag: string | null = null;
  if (moved) {
    const raw: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(consts)) raw[k] = decode(v as never);
    flag = shelfFlags(new Consts(raw), d.shelfPrices.length + 2, !!f.a.shop_shelves, f.shieldShelf, f.placement).pop() ?? null;
  }
  return { behind: d.behind.map(([a, b]) => [a, b] as const), fights: d.fights.map(([a, b]) => [a, b] as const), flag, k: doorConsts(consts) };
}

/** Stage D: the shelves that take part, each with its item, price and flag (shops.ts seedShops); none without Shops. */
export function shopsOf(out: ReturnType<typeof makeSeed>, data: LocalData): { shops?: NonNullable<SeedResult["shops"]> } {
  const front = out.front, d = out.decisions;
  if (!front || !d || !front.a.shops) return {};
  const consts = data.tables.consts as Record<string, unknown>;
  const C = new Consts(Object.fromEntries(SHELF_CONSTS.map((k) => [k, decode(consts[k])])));
  const count = d.shelfPrices.length;
  const flags = shelfFlags(C, count, !!front.a.shop_shelves, front.shieldShelf, front.placement);
  const shops = seedShops(consts, front.a, front.placement, front.shieldShelf, new Map(d.gives), new Map(d.shelfPrices), flags, giftHash,
    data.world.files.map((f) => f.rel));
  return shops ? { shops } : {};
}

/** The constants shelf_flags reads */
const SHELF_CONSTS = ["SHIELD_SHELF", "SHELF_FLAG_WORDS", "SHELF_FLAG_NEVER", "SHELF_FLAG_SHOP", "SHELF_ARROWS_FROM", "SHELF_FLAG_MORE_NOW",
  "SHELF_FLAG_ARROWS", "SHELF_FLAG_MORE"];

/** Dampe's race as the seed maker's consts name it (rando_seed.py: DAMPE_HOOK_CHEST, DAMPE_FLOW, HOOK, LONG,
 *  LESSON_NAMED; race_words asks for HOOK and LONG). */
export function raceInfo(C: Record<string, unknown>): RaceInfo {
  const chest = C.DAMPE_HOOK_CHEST as { h?: string } | string, named = C.LESSON_NAMED as { m?: [string, string][] };
  const hook = C.HOOK, long = C.LONG, flow = C.DAMPE_FLOW;
  if (typeof hook !== "string" || typeof long !== "string" || typeof flow !== "string" || !named?.m) throw new Error("the seed maker's consts have no Dampe's race");
  return { chest: typeof chest === "string" ? chest : String(chest?.h ?? ""), flow, asks: [hook, long], hook, named: named.m };
}

/** The seed's dungeon items Anywhere (keys.ts): each spot's item by Longshot's name, its dungeon from dungeon_items.txt's
 *  owners, and what kind of spot it is; the key rings' sizes (keyrings.txt). Null when the seed has none (keys in their own
 *  dungeon: the plain item there counts for it). */
export function keysOf(d: { gives: readonly (readonly [string, string])[]; skullDrops: readonly (readonly [string, string])[];
  heartDrops: readonly (readonly [string, string])[]; owners: readonly (readonly [string, string])[] },
  files: Readonly<Record<string, string | null | undefined>>, is: { chest(h: string): boolean; gift(h: string): boolean; shelf(h: string): boolean }): KeysPlan | null {
  const owners = new Map(d.owners.map(([h, o]) => [h, o] as const));
  if (!owners.size) return null;
  const plain = PLAIN_KINDS as readonly string[];
  const n: [string, string, KeySpot, string?][] = [];
  const seen = new Set<string>();
  const add = (h: string, item: string, kind: KeySpot): void => {
    if (seen.has(h) || !plain.includes(item) || !owners.get(h)) return;
    seen.add(h);
    n.push([h, namedItem(item, owners.get(h)), kind]);
  };
  for (const [h, item] of d.skullDrops) add(h, item, "s");
  for (const [h, item] of d.heartDrops) add(h, item, "p");
  for (const [h, item] of d.gives) add(h, item, is.shelf(h) ? "h" : is.gift(h) ? "g" : is.chest(h) ? "c" : "x");
  if (!n.length) return null;
  n.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  // (a gift's or a shelf's check as the Checks page names it: its fix-up is started by the page's tick or the sale)
  const page = pageIds([...owners.keys()], files["dungeon_items.txt"], n.filter(([, , k]) => k === "h").map(([h]) => h), files["dungeon_shelves.txt"]);
  for (const e of n) if ((e[2] === "g" || e[2] === "h") && page.has(e[0])) e[3] = page.get(e[0]);
  return { n, r: ringsOfText(files["keyrings.txt"]) };
}
