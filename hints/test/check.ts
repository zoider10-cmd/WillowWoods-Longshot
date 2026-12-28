// @way2-check suite=library needs=none why="the check hints.test.ts and hints/tools/run_diff.py share"
// The differential check: one dump of tools/export_hints.py (the Python seed maker's own values, made at run time under
// %TEMP%) against the TypeScript port. Every step is run from Python's place() output and compared with what Python
// made: the after-place step, the hints' list of checks, the hints chosen (by their words, label by label), the
// spoiler's spheres, and the Tracker's rule of every check (its ways, in order).

import { PyRandom } from "../../rng/random.ts";
import { decode, Either, FS, PyMap, type Rule } from "../../logic/src/py.ts";
import type { Spot } from "../../logic/src/needs.ts";
import { Consts } from "../src/consts.ts";
import { afterPlace } from "../src/after.ts";
import { chooseHints, giftPlace, heldOf, hintItem, hintText, spaced, startHeld, type Held, type Part, type Pos } from "../src/hints.ts";
import { sphereLines } from "../src/spoiler.ts";
import { trackerRules, ruleLine } from "../src/tracker.ts";
import { pyD } from "../../streams/util.ts";

type Any = any;
/** makeNeeds' skullAsks/heartAsks as the dump recorded Python's answers (the checks the Tracker falls back for) */
const recorded = (m: PyMap<Rule | null>) => (h: string): Rule | null => {
  if (!m.has(h)) throw new Error("no recorded skull_asks/heart_asks for " + h);
  return m.get(h)!;
};   // eslint-disable-line @typescript-eslint/no-explicit-any

const ruleSame = (x: Rule | null | undefined, y: Rule | null | undefined): boolean => {
  if (x == null || y == null) return x == y;
  const wx = x instanceof Either ? x.ways : [x], wy = y instanceof Either ? y.ways : [y];
  return (x instanceof Either) === (y instanceof Either) && wx.length === wy.length && wx.every((w, i) => w.key === wy[i].key);
};
const show = (v: unknown): string => JSON.stringify(v, (_k, x) => (x instanceof FS ? x.a : x instanceof Either ? x.ways.map((w) => w.a) : x instanceof Map ? [...x] : x));

function mapSame<V>(name: string, a: Map<string, V>, b: Map<string, V>, bad: string[], same = (x: V, y: V) => x === y): number {
  const ka = [...a.keys()], kb = [...b.keys()];
  if (ka.join() !== kb.join()) {
    bad.push(`${name}: keys differ (${ka.length} vs ${kb.length}; first: ${ka.find((k, i) => k !== kb[i])})`);
    return 1;
  }
  for (const k of ka) {
    if (!same(a.get(k)!, b.get(k)!)) {
      bad.push(`${name}[${k}]: ${show(a.get(k))} vs Python ${show(b.get(k))}`);
      return 1;
    }
  }
  return ka.length;
}

export interface Result { compared: number; bad: string[]; by: Record<string, number>; ms: Record<string, number> }

export function checkDump(constsRaw: Record<string, unknown>, dump: Any): Result {
  const now = (): number => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
  const C = new Consts(constsRaw);
  const bad: string[] = [], by: Record<string, number> = {}, ms: Record<string, number> = {};
  const A = dump.after as Any, d = (v: unknown): Any => decode(v);
  const st = A.settings as Any;

  // ---- after place() ----
  let t = now();
  const spots = d(A.spots) as PyMap<Spot>, gives = d(A.gives) as PyMap<string>;
  const joined = new PyMap<string>((A.joined as Any[]).map(([h, k]) => [d(h), k]));
  const set = (v: unknown): Set<string> => new Set(d(v) as string[]);
  const out = afterPlace(C, {
    spots, gives, needs: d(A.needs), shelves: d(A.shelves), lessonOnly: d(A.lessonOnly), joined, holds: d(A.holds),
    progression: d(A.progression), loose: d(A.loose), bossTags: d(A.bossTags), smallTags: d(A.smallTags),
    bosses: new Set((d(A.bosses) as PyMap<string>).keys()), suns: set(A.suns), rutos: set(A.rutos), tbox: d(A.tbox),
    skullDrops: d(A.skullDrops), heartDrops: d(A.heartDrops), potDrops: d(A.potDrops),
    magic: !!st.magic, logic: A.logic, which: A.which, eventChests: !!st.event_chests, draw: BigInt(A.draw.h ? "0x" + A.draw.h : A.draw),
  });
  ms.after = now() - t;
  const H = dump.hints as Any;
  let n = 0;
  n += mapSame("gives", out.gives, d(H.gives), bad);
  n += mapSame("owners", out.owners, H.owners ? d(H.owners) : new PyMap(), bad);
  n += mapSame("skull_drops", out.skullDrops, d(H.skull_drops), bad);
  n += mapSame("heart_drops", out.heartDrops, d(H.heart_drops), bad);
  n += mapSame("pot_drops", out.potDrops, d(H.pot_drops), bad);
  n += mapSame("spots", out.spots, d(H.spots), bad, (x, y) => show(x) === show(y));
  const E = dump.end.state as Any;   // (and nothing changes them after, to the spoiler)
  n += mapSame("gives (end)", out.gives, d(E.gives), bad);
  by.after = n;

  // ---- the hints ----
  const W = dump.where as Any;
  const pos2 = (m: Any): PyMap<[string, Pos]> => d(m);
  const giftsKA = new PyMap<[string, string]>((A.gifts as Any[]).map(([h, key, area]) => [d(h), [key, area]]));
  let g = 0;
  for (const [key, place] of Object.entries(W.giftPlace as Record<string, unknown>)) {
    g++;
    if (show(giftPlace(C, key)[1]) !== show(d(place))) bad.push(`gift_place(${key}): ${show(giftPlace(C, key)[1])} vs Python ${show(d(place))}`);
  }
  by.giftPlace = g;
  const subAreas = new Map<string, Part[]>(Object.entries(W.subAreas as Record<string, unknown>).map(([k, v]) => [k, d(v) as Part[]]));
  const able: string[] = d(A.able);
  if (dump.held) {
    t = now();
    const held = heldOf(C, {
      spots: out.spots, gives: out.gives, owners: out.owners, skulls: pos2(A.skulls), able, skullDrops: out.skullDrops,
      pieces: pos2(A.pieces), heartDrops: out.heartDrops, pots: pos2(A.pots), potDrops: out.potDrops, gifts: giftsKA,
      shelfPlace: new PyMap<Pos>((W.shelfPlace as Any[]).map(([h, p]) => [d(h), d(p)])), subAreas,
    });
    ms.held = now() - t;
    const pyHeld = d(dump.held.held) as Held[];
    if (show(held) !== show(pyHeld)) {
      const i = held.findIndex((x, k) => show(x) !== show(pyHeld[k]));
      bad.push(`held: ${held.length} vs Python ${pyHeld.length}; first difference at ${i}: ${show(held[i])} vs ${show(pyHeld[i])}`);
    }
    by.held = held.length;
    const gating = (d(A.progression) as FS).minus(startHeld(C, d(st.start) ?? []));
    if (show(gating) !== show(d(dump.held.gating))) bad.push(`gating: ${show(gating)} vs Python ${show(d(dump.held.gating))}`);
    if (dump.held.args.length || !dump.held.stateSame) bad.push("choose_hints called otherwise than main's line 15834 has it");
    t = now();
    const chosen = chooseHints(C, new PyRandom("hints:" + pyD(BigInt(A.draw.h ? "0x" + A.draw.h : A.draw))), held, gating,
      d(dump.held.labels), !!dump.held.progressive);
    ms.choose = now() - t;
    const py = d(dump.held.hints) as Array<[string, string]>;
    // Compare the same stone, item and area against frozen Python. Undo only #304's
    // display changes here. wording304.ts checks the new wording independently.
    const mine = chosen.map(({ label, hint }) => {
      const progressive = !!dump.held.progressive;
      let text = hintText(C, hint, progressive);
      if (hint.area === "HyruleField/LakeHylia") text = text.replace("Lake Hylia", "Hyrule Field (Lake Hylia)");
      if (hint.kind === "item" && hint.item === "Item_ZeldaLetter") text = text.replace("Zelda's Letter", "the Zelda's Letter");
      if (hint.kind === "item" && hint.item.startsWith("Item_Dungeon_") && hint.item.includes("@")) {
        text = text.replace(hintItem(C, hint.item, progressive), "the " + spaced(hint.item));
      }
      return [label, text];
    });
    if (show(mine) !== show(py)) {
      const i = mine.findIndex((x, k) => show(x) !== show(py[k]));
      bad.push(`hints: ${mine.length} vs Python ${py.length}; first difference at ${i}: ${show(mine[i])} vs ${show(py[i])}`);
    }
    by.hints = py.length;
  }

  // ---- the spoiler's spheres ----
  const End = dump.end as Any;
  if (End.spoilerSpheres) {
    const lines = sphereLines({
      spheres: d(A.spheres), spots: out.spots, gives: out.gives, skulls: d(A.skulls), skullDrops: out.skullDrops, pieces: d(A.pieces),
      heartDrops: out.heartDrops, bosses: new Set((d(A.bosses) as PyMap<string>).keys()), suns: set(A.suns), rutos: set(A.rutos),
    });
    if (show(lines) !== show(End.spoilerSpheres)) {
      const i = lines.findIndex((x, k) => x !== End.spoilerSpheres[k]);
      bad.push(`spoiler spheres: first difference at ${i}: ${lines[i]} vs Python ${End.spoilerSpheres[i]}`);
    }
    by.spheres = lines.length - 2;
  }

  // ---- the Tracker's rules ----
  t = now();
  const fights = new PyMap<string>([...(d(End.bossRoom) as PyMap<string>)].map(([boss, room]) => [room, boss]));
  const asks = d(End.asks) as PyMap<PyMap<Rule | null>>;
  const tr = trackerRules(C, {
    needs: d(A.needs), gives: out.gives, owners: out.owners, skullDrops: out.skullDrops, potDrops: out.potDrops, fights,
    bosses: d(A.bosses), gifts: new PyMap<string>([...giftsKA].map(([h, [key]]) => [h, key])), shelves: d(A.shelves),
    soil: set(End.about), took: st.skulltulas ? able : [], pots: [...(d(A.pots) as PyMap<unknown>).keys()],
    pieces: [...(d(A.pieces) as PyMap<unknown>).keys()], skullAsks: recorded(asks.get("skull")!), heartAsks: recorded(asks.get("heart")!),
  });
  ms.tracker = now() - t;
  n = mapSame("tneeds", tr.tneeds, d(End.tneeds), bad, ruleSame);
  const rows = d(End.rows) as PyMap<Array<[string, Rule | null]>>;
  for (const [kind, list] of rows) {
    const mine = (tr.rows as Record<string, Array<[string, Rule | null]>>)[kind];
    if (mine.length !== list.length) bad.push(`tracker ${kind}: ${mine.length} rows vs Python ${list.length}`);
    for (let i = 0; i < Math.min(mine.length, list.length); i++) {
      if (mine[i][0] !== list[i][0] || !ruleSame(mine[i][1], list[i][1])) {
        bad.push(`tracker ${kind} row ${i} (${list[i][0]}): ${show(mine[i])} vs Python ${show(list[i])}`);
        break;
      }
      if (mine[i][1] !== null) ruleLine(C, mine[i][1]!);
    }
    n += list.length;
  }
  by.tracker = n;
  const compared = Object.values(by).reduce((x, y) => x + y, 0);
  return { compared, bad, by, ms };
}
