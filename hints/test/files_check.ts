// @way2-check suite=library needs=none why="the text files' check files.test.ts runs"
// The differential check of the text files: one dump of tools/export_files.py (the Python seed maker's whole run in a
// private %TEMP% folder: its values before finish_seed, and the files it wrote, byte for byte) against files.ts. The
// Tracker's rules are made by trackerRules from place()'s needs, the spheres' lines by spoiler.ts, the stamp by
// streams/stamp.ts; the hints' lines are Python's (hints/test/check.ts checks those).

import { decode, Either, FS, PyMap, type Rule } from "../../logic/src/py.ts";
import type { Spot } from "../../logic/src/needs.ts";
import type { StampArgs } from "../../streams/stamp.ts";
import { Consts } from "../src/consts.ts";
import { sphereLines } from "../src/spoiler.ts";
import { trackerRules } from "../src/tracker.ts";
import { seedStamp, seedTextFiles, type SeedFacts } from "../src/files.ts";
import { utf8Bytes } from "../src/pyfmt.ts";

type Any = any;
/** makeNeeds' skullAsks/heartAsks as the dump recorded Python's answers (the checks the Tracker falls back for) */
const recorded = (m: PyMap<Rule | null>) => (h: string): Rule | null => {
  if (!m.has(h)) throw new Error("no recorded skull_asks/heart_asks for " + h);
  return m.get(h)!;
};   // eslint-disable-line @typescript-eslint/no-explicit-any

const ruleSame = (x: Rule | null | undefined, y: Rule | null | undefined): boolean => {
  if (x == null || y == null) return x == y;
  const wx = x instanceof Either ? x.ways : [x], wy = y instanceof Either ? y.ways : [y];
  return wx.length === wy.length && wx.every((w, i) => w.key === wy[i].key);
};
const latin1 = (text: string): string => String.fromCharCode(...utf8Bytes(text));
const latin1Long = (text: string): string => {
  const b = utf8Bytes(text);
  let out = "";
  for (let i = 0; i < b.length; i += 8192) out += String.fromCharCode(...b.slice(i, i + 8192));
  return out;
};
void latin1;

export interface FilesResult { compared: number; bytes: number; bad: string[]; ms: number }

export function checkFiles(constsRaw: Record<string, unknown>, dump: Any): FilesResult {
  const now = (): number => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
  const C = new Consts(constsRaw);
  const I = dump.inputs as Any, d = (v: unknown): Any => decode(v);
  const bad: string[] = [];
  const st = Object.fromEntries(Object.entries(I.settings as Record<string, unknown>).map(([k, v]) => [k, d(v)])) as Any;
  const set = (v: unknown): Set<string> => new Set(d(v) as string[]);
  const m = <V>(v: unknown): PyMap<V> => (v === null || v === undefined ? new PyMap<V>() : (d(v) as PyMap<V>));
  const giftsRaw = d(I.gifts) as Array<[string, string, string, string]>;
  const gifts = new PyMap<[string, string, string]>(giftsRaw.map(([h, key, area, name]) => [h, [key, area, name]]));
  const shelves = new PyMap<[string, number[], string]>((d(I.shelves) as Array<[string, string, number[], string]>).map(([h, area, pos, ages]) => [h, [area, pos, ages]]));
  const t = now();
  const needs = m<Rule | null>(I.needs), gives = m<string>(I.gives);
  const asks = d(I.asks) as PyMap<PyMap<Rule | null>>;
  const able = d(I.able) as string[];
  const tr = trackerRules(C, {
    needs, gives, owners: m(I.owners), skullDrops: m(I.skullDrops), potDrops: m(I.potDrops), fights: m(I.fights), bosses: m(I.bosses),
    gifts: new PyMap<string>(giftsRaw.map(([h, key]) => [h, key])), shelves: [...shelves.keys()], soil: set(I.soil),
    took: st.skulltulas ? able : [], pots: [...m(I.pots).keys()], pieces: [...m(I.pieces).keys()],
    skullAsks: recorded(asks.get("skull")!), heartAsks: recorded(asks.get("heart")!),
  });
  const pyT = m<Rule | null>(I.tneeds);
  for (const [h, r] of pyT) if (!ruleSame(tr.tneeds.get(h), r)) { bad.push("tneeds differ at " + h); break; }
  const byHash = (rows: Array<[string, Rule | null]>): PyMap<Rule | null> => new PyMap(rows);
  const s: SeedFacts = {
    seed: typeof I.seed === "object" ? BigInt("0x" + I.seed.h) : I.seed, which: I.which, keysMode: I.keys_mode, placement: dump.placement,
    logic: !!d(I.logic), settings: st, spheres: d(I.spheres), spots: m<Spot>(I.spots), gives, gifts, maps: m(I.maps),
    userAges: m(I.userAges),
    about: new PyMap([...m<PyMap<unknown>>(I.about)].map(([h, x]) => [h, Object.fromEntries(x)])),
    exits: new PyMap((I.exits.m as Array<[string, Any]>).map(([k, v]) => [k, v && v.s ? v.s.map(d) : d(v)])),   // (a set of tuples in Python)
    subAreas: m(I.subAreas), magicChest: d(I.magicChest),
    triforceWas: m(I.triforceWas), wasThere: m(I.wasThere ?? []), skulls: m(I.skulls), able, drops: m(I.drops), pots: m(I.pots), pieces: m(I.pieces),
    bosses: m(I.bosses), suns: set(I.suns), rutos: set(I.rutos), skullDrops: m(I.skullDrops), heartDrops: m(I.heartDrops),
    potDrops: m(I.potDrops), owners: m(I.owners), shelves, holeMarks: m(I.holeMarks), shelfFlag: I.shelfFlag ? m(I.shelfFlag) : null,
    newGameFlag: d(I.newGameFlag), ringCounts: m(I.ringCounts), behind: m(I.behind), fights: m(I.fights),
    hints: d(I.hints) ?? [], stones: d(I.stones), skullTierList: d(I.skullTierList), needs, tneeds: tr.tneeds,
    rows: { skull: byHash(tr.rows.skull), pot: byHash(tr.rows.pot), piece: byHash(tr.rows.piece) }, soil: set(I.soil), atlas: I.atlas,
  };
  for (const [k, v] of Object.entries(s)) if (v === undefined) bad.push("input missing: " + k);
  if (bad.length) return { compared: 0, bytes: 0, bad, ms: 0 };
  const spheres = s.logic && s.spheres ? sphereLines({ spheres: s.spheres, spots: s.spots, gives, skulls: s.skulls, skullDrops: s.skullDrops,
    pieces: s.pieces, heartDrops: s.heartDrops, bosses: new Set(s.bosses.keys()), suns: s.suns, rutos: s.rutos }) : null;
  const A = dump.stampAt as Any;
  const seedOf = (v: Any): number | bigint => (typeof v === "object" && v !== null ? BigInt("0x" + v.h) : v);
  const aa = Object.fromEntries(Object.entries(A.a as Record<string, unknown>).map(([k, v]) => [k, d(v)])) as unknown as StampArgs;
  const stamp = seedStamp(C, aa, seedOf(A.seed), A.which, A.keys_mode, d(A.logic_now), dump.placement);
  const mine = seedTextFiles(C, s, spheres, stamp, true);
  const ms = now() - t;
  let compared = 0, bytes = 0;
  const py = dump.files as Record<string, string>;
  for (const [name, text] of Object.entries(mine)) {
    const want = py[name] ?? null;
    if (text === null || want === null) {
      if (text !== want) bad.push(`${name}: ${text === null ? "not written" : "written"} vs Python ${want === null ? "not written" : "written"}`);
      else compared++;
      continue;
    }
    const got = latin1Long(text);
    if (got !== want) {
      const gl = got.split("\n"), wl = want.split("\n");
      const i = gl.findIndex((l, k) => l !== wl[k]);
      bad.push(`${name}: line ${i + 1}: ${JSON.stringify(gl[i])} vs Python ${JSON.stringify(wl[i])} (${gl.length} vs ${wl.length} lines)`);
    } else {
      compared++;
      bytes += want.length;
    }
  }
  for (const name of Object.keys(py)) if (!(name in mine)) bad.push(`${name}: Python wrote it, not ported here`);
  return { compared, bytes, bad, ms };
}
void FS;
