// Dampe's race prize (Python's "Shuffle Dampe's Hookshot", rando_seed.py at ef7532a2 15271: race_words): with the
// race's first prize chest giving another item, the race's flow and the tomb's two logic files ask for that item, not
// the Hookshot. Python writes the item's name into them. A mod cannot change an existing event's params, so here:
//   - the flow (a typed "flow" patch, declared by the content module from the plan): each question of the flow that
//     names the Hookshot or the Longshot (Python's gift_items, kinds 0 and 1) gets two checks before it: the item's
//     own IsGet flag, set: on to the question's "yes" (case 0); else the mod's always-set flag RaceOn: on to its "no"
//     (case 1; a question with no "no" ends there, as the game's does). The question itself is never reached.
//   - the tomb's logic files (asset patches, tools/make_fixes.py "dampe_race", the same for every seed) read the mod's
//     flag RaceWon in place of IsGet.Item_Hookshot, and the entry keeps RaceWon equal to the item's IsGet flag
//     (`raceSource`), or the Hookshot's when the race's chest still gives it.
// The questions are found at run time in the game's flow (no event of it is named here). Pure: entry, content, tests.

/** What the seed maker says of the race (its consts, read at run time): absent when the race's chest takes no part. */
export interface RaceInfo {
  readonly chest: string;        // the race's first prize chest (DAMPE_HOOK_CHEST)
  readonly flow: string;         // the race's flow (DAMPE_FLOW)
  readonly asks: readonly string[];   // the names its questions ask for (HOOK, and the Longshot)
  readonly hook: string;         // HOOK: the chest's own item
  readonly named: readonly (readonly [string, string])[];   // LESSON_NAMED: an item -> the name its flags have
}

/** The plan's part: the flag the race's prize is known by now (the Hookshot's when the chest still gives it), and the
 *  flow's questions to route to it ([event, yes, no or null]; none when the chest still gives the Hookshot). */
export interface RacePlan {
  readonly f: string;
  readonly flow: string;
  readonly q: readonly (readonly [string, string | null, string | null])[];
}

/** The race's flow when the seed writes checks into it: the flow is a prepared file too (tools/quest_steps.py), and the
 *  seed's own events make it another length and hash; raceFlowHeld reads those back. */
export const raceFlows = (plan: { rc?: RacePlan }): Set<string> => new Set(plan.rc?.q.length ? [plan.rc.flow] : []);

export const RACE_WON = "RaceWon";
export const RACE_ON = "RaceOn";
/** the flag the tomb's logic read before the mod's patch: the Hookshot's (RaceWon follows it with no seed in force) */
export const HOOK_PRIZE = "IsGet.Item_Hookshot";
/** race_now and race_words: the IsGet flag of what the chest gives now (lesson_flag's name), and whether the race's
 *  questions name another item than the Hookshot (Python changes its files only then). */
export function racePrize(race: RaceInfo, gives: ReadonlyMap<string, string>, noLogic = false): { flag: string; changed: boolean } {
  if (noLogic) return { flag: `IsTreasureBoxOpen.${BigInt("0x" + race.chest)}`, changed: true };
  const now = gives.get(race.chest) ?? race.hook;
  const named = new Map(race.named.map(([a, b]) => [a, b] as [string, string]));
  return { flag: `IsGet.${named.get(now) ?? now}`, changed: now !== race.hook };
}

const u16 = (v: DataView, at: number): number => v.getUint16(at, true);
const u32 = (v: DataView, at: number): number => v.getUint32(at, true);
const u64 = (v: DataView, at: number): number => {
  const lo = v.getUint32(at, true), hi = v.getUint32(at + 4, true);
  if (hi > 0x1fffff) throw new Error("an offset past 2^53");
  return hi * 0x100000000 + lo;
};

/** The flow's questions that name one of `asks` (Python's gift_items with kinds 0 and 1: a string param of its own
 *  equal to the name). A question's cases must be 0 (yes) and 1 (no), or 0 alone; an action naming one, or a question
 *  of other cases, is in `odd` (Python would change them; this cannot). `modId`: a case that goes to one of this mod's
 *  own checks (a flow already patched, as romfs reads the served one; named `<mod id>.<op id>`, evfl.rs) names its event. */
export function raceQuestions(buf: ArrayBuffer, asks: readonly string[], modId: string): { q: [string, string, string | null][]; odd: string[]; found: Set<string> } {
  const v = new DataView(buf), b = new Uint8Array(buf);
  const text = (p: number): string => {
    if (p <= 0 || p + 2 > b.length) return "";
    const n = u16(v, p);
    let s = "";
    for (let i = 0; i < n && p + 2 + i < b.length; i++) s += String.fromCharCode(b[p + 2 + i]);
    return s;
  };
  if (String.fromCharCode(...b.subarray(0, 6)) !== "BFEVFL" || u16(v, 0x20) !== 1) throw new Error("not an event flow of one flowchart");
  const es = u16(v, 0x08) >= 0x400 ? 0x30 : 0x28;   // (version 0x300 or 0x400, as Longshot's evfl.rs reads it)
  const chart = u64(v, u64(v, 0x28));
  if (String.fromCharCode(...b.subarray(chart, chart + 4)) !== "EVFL") throw new Error("the flowchart is not where the file says");
  const nactors = u16(v, chart + 0x10), nevents = u16(v, chart + 0x16), events = u64(v, chart + 0x30);
  const name = (i: number): string => text(u64(v, events + es * i));
  const own = ownEvent(modId, "[QN]");
  const back = (i: number): string => { const n = name(i); return own.exec(n)?.[1] ?? n; };
  const want = new Set(asks);
  const q: [string, string, string | null][] = [], odd: string[] = [], found = new Set<string>();
  for (let i = 0; i < nevents; i++) {
    const e = events + es * i, kind = b[e + 8];
    if (kind !== 0 && kind !== 1) continue;
    const params = u64(v, e + 0x10);
    if (!params || b[params] !== 1) continue;
    let named = false;
    for (let k = 0; k < u16(v, params + 2); k++) {
      const item = u64(v, params + 0x10 + 8 * k);
      const t = b[item] === 5 && u16(v, item + 2) === 1 ? text(u64(v, item + 0x10)) : "";
      if (want.has(t)) { named = true; found.add(t); }
    }
    if (!named) continue;
    const ev = name(i);
    if (kind === 0) { odd.push(`${ev} (an action)`); continue; }
    if (u16(v, e + 0x0c) >= nactors) { odd.push(`${ev} (no actor)`); continue; }
    const n = u16(v, e + 0x0a), cases = u64(v, e + 0x18);
    const to = new Map<number, string>();
    for (let c = 0; c < n; c++) to.set(u32(v, cases + 8 * c), back(u16(v, cases + 8 * c + 4)));
    const yes = to.get(0), no = to.get(1) ?? null;
    if (yes === undefined || to.size !== (no === null ? 1 : 2)) { odd.push(`${ev} (cases ${[...to.keys()].join(",")})`); continue; }
    q.push([ev, yes, no]);
  }
  return { q, odd, found };
}

/** This mod's new events in a served flow: `<mod id>.<op id>` (Longshot's evfl.rs; its flag word too, as older
 *  builds named them), the op's id `<kind letter><the game's event>`. */
function ownEvent(modId: string, kinds: string): RegExp {
  const esc = (t: string): string => t.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return new RegExp(`^(?:${esc(modId)}|${modWord(modId)})\\.${kinds}(.+)$`);
}

/** The typed flow patch's ops for the plan's race (see the top). `raceOn`: the RaceOn flag's game name (flag()'s).
 *  A question's yes or no that is another question of the plan goes to that question's own check (`Q<event>`), not to
 *  the bare question: Longshot's flow patch redirects only the links there are when a check is added, so a link made
 *  by a later op to an earlier question's event would skip its checks (the round 2 cold check: the Longshot's "no" at
 *  the Hookshot's question). A later question is reached through the redirect. */
export function raceOps(rc: RacePlan, raceOn: string): unknown[] {
  // A chest uses a 64-bit placement flag. The flow reads an ordinary
  // bool, kept in sync by raceMirror just like the tomb's logic.
  const flag = rc.f.startsWith("IsTreasureBoxOpen.") ? ":" + RACE_WON : rc.f;
  const ops: unknown[] = [];
  const routed = new Set(rc.q.map(([ev]) => ev)), done = new Set<string>();
  const to = (t: string): string => (routed.has(t) && done.has(t) ? `Q${t}` : t);
  for (const [ev, yes, no] of rc.q) {
    if (yes !== null) ops.push({ op: "branch", id: `Q${ev}`, before: ev, flag, then: to(yes) });
    if (yes === null || no === null) {
      // An omitted branch ends the conversation. A harmless final action does the same.
      ops.push({ op: "action", id: `D${ev}`, actor: "GameDataActor", action: "EventTriggerSetGameDataBool",
        params: { GameDataName: raceOn, Index: -1, Value: true } });
    }
    if (yes === null) ops.push({ op: "branch", id: `Q${ev}`, before: ev, flag, then: `D${ev}` });
    ops.push({ op: "branch", id: `N${ev}`, before: ev, flag: `:${RACE_ON}`, then: no === null ? `D${ev}` : to(no) });
    done.add(ev);
  }
  return ops;
}

/** The served flow read back over frames (`step()` after every few events, as evflread.ts readFlowSliced: a big flow's
 *  names, and its events once a question, are 8 ms of a frame on a fast PC), each question's checks whole: its `Q` check asks for the prize's flag, set going to the
 *  question's yes and not set to its `N` check; `N` asks for RaceOn, set going to its no (or its `D` action, which ends
 *  there), not set to the question itself; any link to a question of the plan goes to that question's `Q` check.
 *  Returns the questions held so, and what is not, said. */
export async function raceFlowHeld(buf: ArrayBuffer, rc: RacePlan, modId: string, step: () => Promise<void>): Promise<{ held: number; wrong: string[] }> {
  const v = new DataView(buf), b = new Uint8Array(buf);
  const text = (p: number): string => {
    if (p <= 0 || p + 2 > b.length) return "";
    let s = "";
    for (let i = 0; i < u16(v, p); i++) s += String.fromCharCode(b[p + 2 + i]);
    return s;
  };
  const es = u16(v, 0x08) >= 0x400 ? 0x30 : 0x28;
  const chart = u64(v, u64(v, 0x28));
  const nevents = u16(v, chart + 0x16), events = u64(v, chart + 0x30);
  const own = ownEvent(modId, "[QND]");
  const names: string[] = [];
  for (let i = 0; i < nevents; i++) { names.push(text(u64(v, events + es * i))); if (i % 32 === 31) await step(); }
  // an event's short name: this mod's own as "Q<ev>", "N<ev>", "D<ev>"; the game's as it is
  const short = (n: string): string => { const m = /^(?:.*)\.([QND])(.+)$/.exec(n); return m && own.test(n) ? m[1] + m[2] : n; };
  const byName = new Map<string, number>();
  names.forEach((n, i) => byName.set(short(n), i));
  const strParam = (e: number): string[] => {
    const params = u64(v, e + 0x10), out: string[] = [];
    if (!params || b[params] !== 1) return out;
    for (let k = 0; k < u16(v, params + 2); k++) {
      const item = u64(v, params + 0x10 + 8 * k);
      if (b[item] === 5) out.push(text(u64(v, item + 0x10)));
    }
    return out;
  };
  const cases = (i: number): Map<number, string> => {
    const e = events + es * i, m = new Map<number, string>();
    if (b[e + 8] !== 1) return m;
    const n = u16(v, e + 0x0a), c = u64(v, e + 0x18);
    for (let k = 0; k < n; k++) m.set(u32(v, c + 8 * k), short(names[u16(v, c + 8 * k + 4)] ?? "?"));
    return m;
  };
  const routed = new Set(rc.q.map(([ev]) => ev));
  const want = (t: string): string => (routed.has(t) ? `Q${t}` : t);
  const wrong: string[] = [];
  let held = 0;
  for (const [ev, yes, no] of rc.q) {
    const qi = byName.get(`Q${ev}`), ni = byName.get(`N${ev}`);
    const bad: string[] = [];
    if (qi === undefined || ni === undefined) bad.push("its checks are not in the flow");
    else {
      const qc = cases(qi), nc = cases(ni);
      const flag = rc.f.startsWith("IsTreasureBoxOpen.") ? modWord(modId) + "." + RACE_WON : rc.f;
      if (!strParam(events + es * qi).includes(flag)) bad.push(`Q asks not for ${flag}`);
      const yesTo = yes === null ? `D${ev}` : want(yes);
      if (qc.get(0) !== yesTo) bad.push(`Q set goes to ${qc.get(0)}, not ${yesTo}`);
      if (qc.get(1) !== `N${ev}`) bad.push(`Q not set goes to ${qc.get(1)}`);
      const noTo = no === null ? `D${ev}` : want(no);
      if (nc.get(0) !== noTo) bad.push(`N set goes to ${nc.get(0)}, not ${noTo}`);
      if (nc.get(1) !== ev) bad.push(`N not set goes to ${nc.get(1)}, not ${ev}`);
    }
    // every link to the question goes through its Q check
    for (let i = 0; i < nevents; i++) {
      if (i % 64 === 63) await step();
      if (i === ni) continue;
      for (const [, t] of cases(i)) if (t === ev) bad.push(`${short(names[i])} links to the bare ${ev}`);
      const e = events + es * i;
      if (b[e + 8] === 0 && u16(v, e + 0x0a) !== 0xffff && short(names[u16(v, e + 0x0a)] ?? "") === ev && i !== ni) bad.push(`${short(names[i])} goes on to the bare ${ev}`);
    }
    if (bad.length) wrong.push(`${ev}: ${bad.join("; ")}`);
    else held++;
  }
  return { held, wrong };
}

/** A mod's flag word, as Longshot names its content (plan::word): "M" and the FNV-1a 32 of the mod's id. */
export function modWord(modId: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < modId.length; i++) {
    h ^= modId.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `M${h.toString(16).padStart(8, "0")}`;
}
