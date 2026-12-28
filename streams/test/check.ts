// @way2-check suite=library needs=none why="the check node.ts and streams.test.ts share"
// The differential check of streams/: every case of a fixture (Python's own outputs: make_fixture.py on made-up inputs,
// real_capture.py on seeds made in a private %TEMP% copy) made again by the TS and compared. Runs in Longshot's
// QuickJS (streams.test.ts, `mod test`) and in Node (node.ts).

import { PyRandom } from "../../rng/random.ts";
import { crc32, pyRound, ascii } from "../util.ts";
import { seedDrawn } from "../seed.ts";
import { shopPrice, shopPrices, shops, shopSlots, fairyPrices, fairyPriceMode } from "../shops.ts";
import { adultPass, bossFights, bossShuffle, dungeonEntrances, entranceChildFits, entranceChildPool, entranceFits, entranceMixed,
         entranceShuffle, entranceSpiritFits, type DoorSettings } from "../entrances.ts";
import { dungeonOwners } from "../owners.ts";
import { gateSkulltulas, mixSkulltulas } from "../skulltulas.ts";
import { adultShutWords, stampOf, stampRest, type StampArgs } from "../stamp.ts";

type Int = number | { i: string };
const int = (v: Int): number | bigint => (typeof v === "object" ? BigInt(v.i) : v);
const out = (v: number | bigint): Int => (typeof v === "bigint" && (v > 9007199254740991n || v < -9007199254740991n) ? { i: v.toString() } : Number(v));
const pairs = (m: Map<string, string>): [string, string][] => [...m];
const err = (e: unknown): string => "ValueError: " + (e instanceof Error ? e.message : String(e));

export interface Result { compared: number; bad: string[]; by: Record<string, number> }

export function checkAll(fx: any): Result {
  const bad: string[] = [];
  const by: Record<string, number> = {};
  let compared = 0;
  const cmp = (what: string, got: unknown, want: unknown, show: unknown) => {
    compared++;
    by[what] = (by[what] ?? 0) + 1;
    const g = JSON.stringify(got), w = JSON.stringify(want);
    if (g !== w && bad.length < 60) {   // (from a little before the first difference: a long text differs late too)
      let i = 0;
      while (i < g.length && g[i] === w[i]) i++;
      const from = Math.max(0, i - 80);
      bad.push(what + " " + JSON.stringify(show).slice(0, 300) + ": differs at " + i + ": got ..." + g.slice(from, i + 220) + " want ..." + w.slice(from, i + 220));
    }
  };
  const tryIt = (f: () => unknown): unknown => { try { return f(); } catch (e) { return err(e); } };

  for (const [s, k, want] of fx.seed_drawn ?? []) cmp("seed_drawn", out(seedDrawn(int(s), k)), want, [s, k]);
  for (const [t, want] of fx.crc32 ?? []) cmp("crc32", crc32(ascii(t)), want, t);
  for (const [x, want] of fx.round ?? []) cmp("round", pyRound(x), want, x);
  for (const [text, mode, placement, want] of fx.shop_price ?? []) {
    const rng = new PyRandom(text);
    const got: number[] = [];
    for (let i = 0; i < want.length; i++) got.push(shopPrice(rng, mode, placement));
    cmp("shop_price", got, want, [text, mode, placement]);
  }
  for (const [draw, mode, placement, every, shield, want] of fx.shop_stream ?? [])
    cmp("shop_stream", shopPrices(int(draw), mode, placement, !!every, shield).map((p) => p.price), want, [draw, mode, placement, every, shield]);
  for (const [placement, want] of fx.shops ?? []) {
    const got: unknown[] = [];
    for (const s of shops(placement)) for (const e of [false, true]) for (const sh of [false, true]) got.push([s.key, shopSlots(s, e, sh)]);
    cmp("shops", got, want, placement);
  }
  for (const [s, mode, want, unordered] of fx.fairies ?? []) {
    const got = [...fairyPrices(int(s), mode)];
    if (unordered) got.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
    cmp("fairy_prices", got, want, [s, mode]);
  }
  for (const [st, sh, want] of fx.fairy_modes ?? []) cmp("fairy_price_mode", fairyPriceMode(st, sh), want, [st, sh]);

  const f = fx.fits;
  if (f) {
    for (const [door, dungeon, tun, adt, fin, want] of f.fits) cmp("entrance_fits", entranceFits(door, dungeon, tun, adt, fin), want, [door, dungeon, tun, adt, fin]);
    for (const [door, dungeon, adt, want] of f.child_fits) cmp("entrance_child_fits", entranceChildFits(door, dungeon, adt), want, [door, dungeon, adt]);
    for (const [door, dungeon, adt, want] of f.spirit_fits) cmp("entrance_spirit_fits", entranceSpiritFits(door, dungeon, adt), want, [door, dungeon, adt]);
    for (const [a, b, c, d, adt, spirit, want] of f.pool) cmp("entrance_child_pool", entranceChildPool(a, b, c, d, adt, spirit), want, [a, b, c, d, adt, spirit]);
    for (const [adt, want] of f.pass) cmp("adult_pass", adultPass(adt), want, adt);
  }
  for (const [s, pool, noct, stream, table, want] of fx.entrance_shuffle ?? []) {
    let fits: ((a: string, b: string) => boolean) | null = null;
    if (table) {   // (pool x pool, row by row, "1" fits)
      const bits = table as string;
      fits = (a, b) => bits[pool.indexOf(a) * pool.length + pool.indexOf(b)] === "1";
    }
    cmp("entrance_shuffle", tryIt(() => pairs(entranceShuffle(int(s), pool, noct, stream, fits))), want, [s, pool, noct, stream]);
  }
  for (const [s, doors, tun, noct, free, adt, fin, want] of fx.entrance_mixed ?? [])
    cmp("entrance_mixed", tryIt(() => pairs(entranceMixed(int(s), doors, tun, noct, free, adt, fin))), want, [s, doors, tun, noct, free, adt, fin]);
  for (const [s, child, noct, behind, spirit, mixed, tunics, rooms, want] of fx.boss_shuffle ?? [])
    cmp("boss_shuffle", tryIt(() => pairs(bossShuffle(int(s), child, noct, behind ? new Map(behind) : null, spirit, mixed, tunics, rooms))), want,
        [s, child, noct, behind, spirit, mixed, tunics, rooms]);
  for (const c of fx.doors ?? []) {   // (main()'s calls, from a real seed's settings: real_capture.py)
    const s: DoorSettings = { ...c.settings, draw: int(c.settings.draw) };
    const got = tryIt(() => {
      const e = dungeonEntrances(s);
      const order = (m: Map<string, string>) => (c.unordered ? pairs(m).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)) : pairs(m));
      return [order(e.behind), order(bossFights(s, e.behind, e.adultDoors))];
    });
    cmp("doors", typeof got === "string" && c.behind === "error" ? "error" : got, c.behind === "error" ? "error" : [c.behind, c.fights], c.settings);
  }
  for (const [draw, spots, gives, loose, want] of fx.owners ?? [])
    cmp("dungeon_owners", tryIt(() => pairs(dungeonOwners(new PyRandom("dungeon items:" + draw), new Map(spots), new Map(gives), loose))), want, draw);
  for (const [seed, gives, skulls, token, wantNew, wantDrops] of fx.mix ?? []) {
    const [n, d] = mixSkulltulas(new PyRandom(seed), new Map(gives), skulls, token);
    cmp("mix_skulltulas", [pairs(n), pairs(d)], [wantNew, wantDrops], seed);
  }
  for (const g of fx.gate ?? []) {
    const calls: Record<string, string[][]> = g.collect;
    const collect = (placed: [unknown, string][]) => {
      const key = JSON.stringify(placed);
      if (!(key in calls)) throw new Error("collect asked what Python's was not: " + key.slice(0, 200));
      return calls[key];
    };
    const got = tryIt(() => {
      const [g2, d2, spheres, moved] = gateSkulltulas(new PyRandom(g.seed), new Map(g.gives), new Map(g.drops), g.skulls, new Map(g.needs),
        new Map(g.skull_needs), g.fixed, new Set(g.progression), collect, g.share, g.never, g.token, g.keep);
      return [pairs(g2), pairs(d2), spheres, moved];
    });
    cmp("gate_skulltulas", got, g.out, g.seed);
  }
  for (const c of fx.stamps ?? []) {
    const a = c.a as StampArgs;
    cmp("stamp_rest", stampRest(a, int(c.seed), c.which, c.keys_mode, c.logic_now), c.rest, c.a);
    cmp("stamp", stampOf(a, int(c.seed), c.which, c.keys_mode, c.logic_now, c.placement, fx.fixes ?? 142), c.stamp, c.a);
    if (c.shut) cmp("adult_shut_words", adultShutWords(c.stamp.split("\n")[0] + "\n"), c.shut, c.stamp);
  }
  return { compared, bad, by };
}
