// A small reader of an event flow (BFEVFL, one flowchart), for stage F: the events' names, kinds, actors, actions and
// params, their links, and the entry points' first events. The layout is the evfl library's (tools/rando/evfl:
// flowchart.py, event.py, actor.py, container.py, dic.py), as src/race.ts reads it. Reads the player's own served file
// at run time: no game file is shipped. Pure.

export type ParamValue = number | boolean | string | number[] | boolean[] | string[];

export interface FlowEvent {
  readonly name: string;
  /** 0 action, 1 switch, 2 fork, 3 join, 4 subflow */
  readonly kind: number;
  /** For a subflow call, identify the called flow and its entry before redirecting it. */
  readonly subflow?: string;
  readonly entry?: string;
  readonly actor: string | null;
  /** the action (an action event) or the query (a switch) */
  readonly does: string | null;
  readonly params: Readonly<Record<string, ParamValue>> | null;
  /** an action's, join's or subflow's next event (null: it ends there) */
  readonly next: string | null;
  /** a switch's cases: value -> event */
  readonly cases: ReadonlyMap<number, string>;
  /** params of a kind not read here (an argument, a wide text, an actor's identifier...): their names */
  readonly odd: readonly string[];
}

export interface Flow {
  readonly events: readonly FlowEvent[];
  readonly byName: ReadonlyMap<string, FlowEvent>;
  /** entry point -> its first event's name */
  readonly entries: ReadonlyMap<string, string>;
}

const NONE = 0xffff;

export function readFlow(buf: ArrayBuffer): Flow {
  const steps = flowSteps(buf);
  for (let r = steps.next(); ; r = steps.next()) if (r.done) return r.value;
}

/**
 * The same read over frames: `step()` is awaited after each event's name and each event (a slicer's, src/shops.ts: it
 * waits for the next frame once SLICE_MS of work ran). The game's own flows are big (the shops' DisplayShop: 250 KB, 551
 * events), and read in one go one took 50 ms of a frame in the game: a fault, and the work after it never done
 * (w2qol1, w2ckt1). Nothing is left out: the flow is the one readFlow gives.
 */
export async function readFlowSliced(buf: ArrayBuffer, step: () => Promise<void>): Promise<Flow> {
  const steps = flowSteps(buf);
  for (let r = steps.next(); ; r = steps.next()) {
    if (r.done) return r.value;
    await step();
  }
}

/** The read, yielding between its steps (readFlow runs it in one go, readFlowSliced over frames). */
function* flowSteps(buf: ArrayBuffer): Generator<void, Flow, void> {
  const v = new DataView(buf), b = new Uint8Array(buf);
  const u16 = (at: number): number => v.getUint16(at, true);
  const u32 = (at: number): number => v.getUint32(at, true);
  const u64 = (at: number): number => {
    const lo = v.getUint32(at, true), hi = v.getUint32(at + 4, true);
    if (hi > 0x1fffff) throw new Error("an offset past 2^53");
    return hi * 0x100000000 + lo;
  };
  const text = (p: number): string => {
    if (p <= 0 || p + 2 > b.length) return "";
    const n = u16(p);
    let s = "";
    for (let i = 0; i < n && p + 2 + i < b.length; i++) s += String.fromCharCode(b[p + 2 + i]);
    return s;
  };
  if (String.fromCharCode(...b.subarray(0, 6)) !== "BFEVFL" || u16(0x20) !== 1) throw new Error("not an event flow of one flowchart");
  const es = u16(0x08) >= 0x400 ? 0x30 : 0x28;
  const chart = u64(u64(0x28));
  if (String.fromCharCode(...b.subarray(chart, chart + 4)) !== "EVFL") throw new Error("the flowchart is not where the file says");
  const nactors = u16(chart + 0x10), nevents = u16(chart + 0x16), nentries = u16(chart + 0x18);
  const actors = u64(chart + 0x28), events = u64(chart + 0x30), dic = u64(chart + 0x38), entries = u64(chart + 0x40);
  const dicNames = (d: number): string[] => {
    const out: string[] = [];
    if (!d) return out;
    for (let i = 0; i < u32(d + 4); i++) out.push(text(u64(d + 0x20 + 0x10 * i)));
    return out;
  };
  const AS = 0x38;   // (an actor's size)
  const actorName = (i: number): string | null => (i < nactors ? text(u64(actors + AS * i)) : null);
  const actorList = (i: number, off: number, count: number): string[] => {
    if (i >= nactors) return [];
    const a = actors + AS * i, list = u64(a + off), out: string[] = [];
    for (let k = 0; k < u16(a + count); k++) out.push(text(u64(list + 8 * k)));
    return out;
  };
  let odd: string[] = [];
  const params = (p: number): Record<string, ParamValue> | null => {
    if (!p || b[p] !== 1) return null;
    const names = dicNames(u64(p + 8)), out: Record<string, ParamValue> = {};
    names.forEach((name, k) => {
      const item = u64(p + 0x10 + 8 * k), t = b[item], n = u16(item + 2), at = item + 0x10;
      const many = <T>(f: (x: number) => T): T[] => Array.from({ length: n }, (_, j) => f(at + (t === 10 ? 8 : 4) * j));
      if (t === 2) out[name] = v.getInt32(at, true);
      else if (t === 3) out[name] = v.getInt32(at, true) !== 0;
      else if (t === 4) out[name] = v.getFloat32(at, true);
      else if (t === 5) out[name] = text(u64(at));
      else if (t === 7) out[name] = many((x) => v.getInt32(x, true));
      else if (t === 8) out[name] = many((x) => v.getInt32(x, true) !== 0);
      else if (t === 9) out[name] = many((x) => v.getFloat32(x, true));
      else if (t === 10) out[name] = many((x) => text(u64(x)));
      else odd.push(name);
    });
    return out;
  };
  const names: string[] = [];
  for (let i = 0; i < nevents; i++) { names.push(text(u64(events + es * i))); if (i % 8 === 7) yield; }
  const nameOf = (i: number): string | null => (i === NONE || i >= nevents ? null : names[i]);
  const list: FlowEvent[] = [];
  for (let i = 0; i < nevents; i++) {
    const e = events + es * i, kind = b[e + 8];
    let actor: string | null = null, does: string | null = null, ps: Record<string, ParamValue> | null = null, next: string | null = null;
    const cases = new Map<number, string>();
    odd = [];
    if (kind === 0 || kind === 1) {
      const ai = u16(e + 0x0c);
      actor = actorName(ai);
      does = actorList(ai, kind === 0 ? 0x18 : 0x20, kind === 0 ? 0x30 : 0x32)[u16(e + 0x0e)] ?? null;
      ps = params(u64(e + 0x10));
      if (kind === 0) next = nameOf(u16(e + 0x0a));
      else {
        const c = u64(e + 0x18);
        for (let k = 0; k < u16(e + 0x0a); k++) {
          const to = nameOf(u16(c + 8 * k + 4));
          if (to !== null) cases.set(u32(c + 8 * k), to);
        }
      }
    } else if (kind === 3 || kind === 4) {
      next = nameOf(u16(e + 0x0a));
      if (kind === 4) ps = params(u64(e + 0x10));
    }
    const call = kind === 4 ? { subflow: text(u64(e + 0x18)), entry: text(u64(e + 0x20)) } : {};
    list.push({ name: names[i], kind, actor, does, params: ps, next, cases, odd, ...call });
    yield;
  }
  const entryNames = dicNames(dic), ent = new Map<string, string>();
  for (let i = 0; i < nentries && i < entryNames.length; i++) {
    const first = nameOf(u16(entries + 0x20 * i + 0x1c));
    if (first !== null) ent.set(entryNames[i], first);
  }
  return { events: list, byName: new Map(list.map((e) => [e.name, e] as const)), entries: ent };
}

/** The events (and entry points) that lead to `name`: a next, a case, or an entry point. */
export function linksTo(flow: Flow, name: string): string[] {
  const out: string[] = [];
  for (const e of flow.events) {
    if (e.next === name) out.push(e.name);
    for (const [c, to] of e.cases) if (to === name) out.push(`${e.name}[${c}]`);
  }
  for (const [ep, first] of flow.entries) if (first === name) out.push(`entry ${ep}`);
  return out;
}
