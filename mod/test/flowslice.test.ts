// The check's 50 ms fault (w2qol1, w2qol1b, w2ckt1: NEW GAMEs of seed 4646 on mod 041b061): after a restart check()
// reads the shops' served flow (Event/EventFlow/DisplayShop.bfevfl.zs, 250792 bytes, 551 events) back for bug 207's
// heart gauge, and readFlow read it whole in one frame: 50 ms in the game's interpreter, then "fault in a Promise's
// continuation ... over 50 ms of CPU", and check() never went on: no check gauge, doors or flags, the seed never in force
// (no holders, door, crawl or qol). Earlier runs passed just under the limit. Here: a flow read over frames gives the
// same flow as a read in one go, and no frame of the read (and of the gauge's read-back) holds more than a slice.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { readFlow, readFlowSliced, type Flow } from "../src/evflread.ts";
import { gaugeFlowHeld } from "../src/gauge.ts";

/** The slice of work a frame (src/shops.ts SLICE_MS, which the entry's slicer uses), and a slicer as shops.ts's: kept here,
 *  as this file importing src/shops.ts made texts.test.ts's frame-time check fail now and then (3 of 7 runs, 0 of 15
 *  without: the loaded realm's size, likely its collector). */
const SLICE_MS = 8;
function slicer(io: { wait(): Promise<void>; now?: () => number }, ms = SLICE_MS): { step(): Promise<void> } {
  const now = io.now ?? Date.now;
  let since = now();
  return { step: async () => { if (now() - since >= ms) { await io.wait(); since = now(); } } };
}

/** A made-up flow of `n` events in the game's layout (one flowchart, two actors): action events with a string param
 *  going on to the next, every 7th a switch of two cases. */
export function bigFlow(n: number): ArrayBuffer {
  const b = new Uint8Array(0x100 + n * 0x100), v = new DataView(b.buffer);
  const ES = 0x28, AS = 0x38;
  const chart = 0x48, actors = 0x88, events = actors + 2 * AS;
  let top = events + ES * n;
  const put = (k: number): number => { const at = top; top = (top + k + 7) & ~7; return at; };
  const str = (t: string): number => { const at = put(2 + t.length + 1); v.setUint16(at, t.length, true); for (let i = 0; i < t.length; i++) b[at + 2 + i] = t.charCodeAt(i); return at; };
  const p64 = (at: number, x: number): void => v.setBigUint64(at, BigInt(x), true);
  b.set([..."BFEVFL"].map((c) => c.charCodeAt(0)));
  v.setUint16(0x08, 0x300, true);
  v.setUint16(0x20, 1, true);
  p64(0x28, 0x40); p64(0x40, chart);
  b.set([..."EVFL"].map((c) => c.charCodeAt(0)), chart);
  v.setUint16(chart + 0x10, 2, true); v.setUint16(chart + 0x16, n, true);
  p64(chart + 0x28, actors); p64(chart + 0x30, events);
  for (const [i, name, act, query] of [[0, "EventSystemActor", "EventWait", "EventQueryIsGameDataBool"], [1, "UISystemActor", "EventShow", "EventQueryShown"]] as const) {
    const a = actors + AS * i;
    p64(a, str(name));
    const acts = put(8); p64(acts, str(act)); p64(a + 0x18, acts); v.setUint16(a + 0x30, 1, true);
    const queries = put(8); p64(queries, str(query)); p64(a + 0x20, queries); v.setUint16(a + 0x32, 1, true);
  }
  for (let i = 0; i < n; i++) {
    const e = events + ES * i;
    p64(e, str(`Event${i}`));
    v.setUint16(e + 0x0c, i % 2, true);
    if (i % 7 === 3) {
      b[e + 8] = 1;
      const c = put(16);
      v.setUint32(c, 0, true); v.setUint16(c + 4, (i + 1) % n, true);
      v.setUint32(c + 8, 1, true); v.setUint16(c + 12, (i + 2) % n, true);
      p64(e + 0x18, c); v.setUint16(e + 0x0a, 2, true);
    } else {
      b[e + 8] = 0;
      v.setUint16(e + 0x0a, i + 1 < n ? i + 1 : 0xffff, true);
    }
    const item = put(0x18); b[item] = 5; v.setUint16(item + 2, 1, true); p64(item + 0x10, str(`Name${i}`));
    const dic = put(0x30); v.setUint32(dic + 4, 1, true); p64(dic + 0x20, str("GameDataName"));
    const params = put(0x18); b[params] = 1; p64(params + 8, dic); p64(params + 0x10, item);
    p64(e + 0x10, params);
  }
  return b.slice(0, top).buffer;
}

const plain = (f: Flow): string => JSON.stringify(f.events.map((e) => ({ ...e, cases: [...e.cases] })));

export default {
  "flow read over frames: the same flow as one read, waiting once a slice's work ran (a counting clock)": async (_game, assert) => {
    const buf = bigFlow(300);
    const whole = readFlow(buf);
    assert.equal(whole.events.length, 300);
    assert.equal(whole.events[3].kind, 1);
    assert.equal(whole.events[3].cases.get(1), "Event5");
    assert.equal(whole.events[1].actor, "UISystemActor");
    assert.equal(whole.events[1].does, "EventShow");
    assert.equal(whole.events[1].params?.GameDataName, "Name1");
    let clock = 0, waits = 0;
    const s = slicer({ wait: async () => { waits++; }, now: () => clock++ }, 8);
    const sliced = await readFlowSliced(buf, () => s.step());
    assert.equal(plain(sliced), plain(whole), "every event, its links and params, as the read in one go");
    assert.deepEqual([...sliced.byName.keys()], [...whole.byName.keys()]);
    assert.ok(waits >= 300 / 8 - 2, `waited for frames as it went (${waits} waits)`);
  },

  "the gauge's read-back of a big served flow (DisplayShop's 551 events in the game, 50 ms in one frame there): no frame of it over the slice": {
    fake: true, run: async (game, assert) => {
      // (2000 events: about four times the game's flow, so the read in one go is well past any frame here too)
      const buf = bigFlow(2000);
      let t = Date.now();
      const whole = readFlow(buf);
      const oneGo = Date.now() - t;
      let longest = 0, frames = 0, last = Date.now();
      const s = slicer({ wait: async () => { longest = Math.max(longest, Date.now() - last); frames++; await game.frames(1); last = Date.now(); } });
      t = Date.now();
      const r = await gaugeFlowHeld(buf, "wollie/willow-woods", () => s.step());
      longest = Math.max(longest, Date.now() - last);
      assert.ok(!r.ok && r.wrong.includes("GaugeTell is not in the flow"), "read whole: the made-up flow has no gauge events");
      assert.ok(frames > 0, `over frames (${frames} frames, ${Date.now() - t} ms; the read in one go ${oneGo} ms, ${whole.events.length} events)`);
      // ("[clock] " starts the message of an assertion on this PC's clock: tools/clock_tests.json, the gate's one rerun)
      log.info(`[clock] the read-back's longest frame ${longest} ms (limit ${SLICE_MS + 12}); the read in one go ${oneGo} ms`);
      assert.ok(longest <= SLICE_MS + 12, `[clock] no frame's work over the slice: the longest ${longest} ms (SLICE_MS ${SLICE_MS}); the read in one go ${oneGo} ms`);
    },
  },
} satisfies Tests;
