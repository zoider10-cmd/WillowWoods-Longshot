// The gifts asked for that have not come yet (src/leftgifts.ts, bug 912), against a small Longshot of the test's own: a
// gift is tied to the slot it was asked in, a save into another slot takes along the keys of what was given, and its list
// moves to the new slot at the end of the frame that tells of it. The mod itself in the fake game: waitingtakes.test.ts
// ("left gift") and pots.test.ts.
import type { Tests } from "longshot/testing";
import * as gate from "../src/leftgifts.ts";
import { ASK_AFTER, LOOK_EVERY, LeftGifts, REFUSED_EVERY, REFUSED_TRIES, type LeftGift } from "../src/leftgifts.ts";

type Row = { key: string; slot: number | null; state: "queued" | "given" };
class Host {
  rows: Row[] = [];
  slot: number | null = 0;
  /** what each slot's file holds, and what the save played has */
  files = new Map<number, unknown>();
  record: unknown = undefined;
  kept = 0; asks = 0; reads = 0;
  /** how the next asks are answered: refused, or taken off the queue again by the game ("dropped"), the key forgotten */
  no: ("refused" | "dropped")[] = [];
  bag: string[] = [];
  /** the map Link is in; and the mod's own gate (holders.ts grantPrize): shut, nothing is asked of Longshot */
  map = "A"; shut = false; tried = 0;
  said: string[] = [];
  private late: (() => void) | null = null;
  readonly gifts: LeftGifts;
  constructor(readonly saysWaiting = true) {
    this.gifts = new LeftGifts({
      slot: () => { this.reads++; return this.slot; },
      waiting: () => (this.saysWaiting ? this.rows.filter((r) => r.state === "queued" && r.slot === this.slot).length : null),
      load: () => this.record, keep: (g) => { this.kept++; this.record = g; },
      ask: (g) => { if (this.shut) { this.tried++; return Promise.reject(shutError()); } this.asks++; return this.grant(g.key); }, log: (t) => { this.said.push(t); },
      ...{ map: () => this.map },
    });
  }
  /** Longshot's answer: "known" at once, "given" never here (the tests tell of a gift's coming by `came`). */
  grant(key: string): Promise<unknown> {
    const no = this.no.shift();
    if (no) return no === "refused" ? Promise.reject(new Error("no")) : Promise.resolve("dropped");
    if (this.rows.some((r) => r.key === key && r.slot === this.slot)) return Promise.resolve("known");
    this.rows.push({ key, slot: this.slot, state: "queued" });
    return new Promise(() => {});
  }
  ask(key: string): void { this.gifts.asked(key, "Item_Bomb", this.grant(key)); }
  /** A save into `to`, told now; the list of gifts follows at the frame's end. */
  save(to: number): void {
    const from = this.slot;
    this.files.set(to, JSON.parse(JSON.stringify(this.record ?? null)));
    this.slot = to;
    if (from === to) return;
    this.late = () => {
      const old = this.rows.filter((r) => r.slot === to);
      this.rows = [...this.rows.filter((r) => r.slot !== to), ...this.rows.filter((r) => r.slot === from && r.state === "given").map((r) => ({ ...r, slot: to }))];
      for (const r of old) if (r.state === "queued" && !this.rows.some((x) => x.slot === to && x.key === r.key)) this.rows.push(r);
    };
  }
  load(slot: number): void { this.slot = slot; this.record = this.files.get(slot); this.gifts.loaded(); }
  /** Longshot takes a standstill for the title: the slot forgotten and the record emptied, then the record put back by the
   *  mod, told as a load with no slot (standstill.ts, saveseed.ts tellReaders). */
  forgets(): void {
    const was = this.record;
    this.slot = null; this.record = undefined; this.gifts.loaded();
    this.record = was; this.gifts.loaded(true);
  }
  /** `slot` loaded, but read as the title once more (bug 984): the mod puts its notes back and tells its modules the load
   *  with its slot, while Longshot itself knows none until the next save. */
  loadUnknown(slot: number): void {
    this.slot = null; this.record = this.files.get(slot);
    (this.gifts as { loaded(back?: boolean, read?: number | null): void }).loaded(false, slot);
  }
  /** The first save after that (items.rs, New and bind): the slot's saved keys are dropped, and what waits or was given
   *  since the last save is the new save's; in another slot than before, what waits stays with the old one. */
  saveForgotten(to: number, saved: readonly string[]): void {
    this.files.set(to, JSON.parse(JSON.stringify(this.record ?? null)));
    this.slot = to;
    this.late = () => { this.rows = this.rows.filter((r) => !(r.slot === to && saved.includes(r.key))).map((r) => (r.slot === null ? { ...r, slot: to } : r)); };
  }
  /** The gifts waiting for the slot played come. */
  give(): void { for (const r of this.rows) if (r.slot === this.slot && r.state === "queued") { r.state = "given"; this.bag.push(r.key); this.gifts.came(r.key); } }
  /** Frames whose answers are heard in between, as in the game. */
  async play(n: number): Promise<void> { for (let i = 0; i < n; i++) { this.frames(1); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); } }
  frames(n: number): void { for (let i = 0; i < n; i++) { this.gifts.step(); this.late?.(); this.late = null; } }
}
/** The refusal of the mod's own gate, as holders.ts grantPrize gives it. */
function shutError(): Error {
  const Shut = (gate as unknown as { GateShut?: new (why: string) => Error }).GateShut;
  return Shut ? new Shut("shut") : new Error("shut");
}
const list = (h: Host): string[] => ((h.record ?? []) as LeftGift[]).map((g) => g.key);

export default {
  "left gifts: none on its way: no slot is asked for, nothing is read, asked or written, whatever is saved": (_game, assert) => {
    const h = new Host();
    h.reads = 0;
    h.frames(500); h.save(1); h.frames(500); h.save(2); h.frames(500);
    assert.deepEqual([h.reads, h.asks, h.kept], [0, 0, 0]);
  },
  "left gifts: one that came is off the list for good: no later slot asks for it": (_game, assert) => {
    const h = new Host();
    h.ask("a"); h.frames(1); h.give();
    for (const s of [1, 2, 0]) { h.save(s); h.frames(200); }
    assert.deepEqual([h.asks, h.bag, list(h)], [0, ["a"], []]);
  },
  "left gifts: one still on its way is asked for in each new slot, and comes once in the one played on": (_game, assert) => {
    const h = new Host();
    h.ask("a"); h.save(1); h.frames(50); h.save(2); h.frames(50); h.give(); h.frames(50);
    assert.deepEqual([h.bag, list(h)], [["a"], []]);
    h.save(3); h.frames(200); h.give();
    assert.deepEqual(h.bag, ["a"]);
  },
  "left gifts: the new slot's old file had it: asked only when Longshot's list is the new save's": (_game, assert) => {
    const h = new Host();
    h.rows.push({ key: "a", slot: 1, state: "given" });   // (slot 1: an older play in which it came)
    h.ask("a"); h.save(1); h.frames(50); h.give();
    assert.deepEqual(h.bag, ["a"], "asked in the very frame, it was \"known\" of the file written over, and lost");
  },
  "left gifts: a load asks for the save's own: known where it waits, new where the game stopped before it was asked": (_game, assert) => {
    const h = new Host();
    h.ask("a"); h.save(1);
    // (the game stopped here: slot 1 has the note, and no gift is tied to it)
    h.rows = h.rows.filter((r) => r.slot === 0);
    h.load(1); h.frames(ASK_AFTER + LOOK_EVERY); h.give();
    assert.deepEqual([h.bag, h.asks], [["a"], 1]);
    h.load(1); h.frames(200); h.give();
    assert.deepEqual(h.bag, ["a"], "known by then");
  },
  "left gifts: a note of one that came (the save made in that moment) asks, is answered known, and goes": async (_game, assert) => {
    const h = new Host();
    h.ask("a"); h.save(0); h.give();
    h.load(0); await h.play(ASK_AFTER + LOOK_EVERY + 1);
    assert.deepEqual([h.bag, list(h)], [["a"], []]);
  },
  "left gifts: whether any waits not known: the note stays, and still gives nothing twice": (_game, assert) => {
    const h = new Host(false);
    h.ask("a"); h.save(0); h.give();
    h.load(0); h.frames(500); h.save(1); h.frames(500); h.give();
    assert.deepEqual([h.bag, list(h)], [["a"], ["a"]]);
  },
  "left gifts: an answer to the save before is not this save's; given, it is off the list": async (_game, assert) => {
    const h = new Host();
    let tell = (_r: string): void => {};
    h.gifts.asked("a", "Item_Bomb", new Promise((ok) => { tell = ok; }));
    h.save(0); h.load(0);
    tell("given"); await Promise.resolve(); await Promise.resolve();
    assert.deepEqual(list(h), ["a"], "the save loaded does not have it yet");
    h.gifts.asked("b", "Item_Bomb", Promise.resolve("given")); await Promise.resolve(); await Promise.resolve();
    assert.deepEqual(list(h), ["a"]);
  },
  // ---- refused, by Longshot or by the game after it was queued ("dropped": the key is forgotten) ----
  ...Object.fromEntries((["refused", "dropped"] as const).map((no) => [`left gifts: one ${no} stays on the list and is asked for again by its own key until it comes, once`, async (_game, assert) => {
    for (const times of [1, 3]) for (const saved of [false, true]) {
      const h = new Host();
      h.no = Array.from({ length: times }, () => no);
      h.ask("a"); await h.play(2);
      assert.deepEqual(list(h), ["a"], "still on it");
      if (saved) { h.save(0); h.load(0); }
      await h.play(times * (REFUSED_EVERY + 5) + LOOK_EVERY + 5); h.give(); await h.play(1000); h.give();
      assert.deepEqual([h.bag, list(h)], [["a"], []], `${times} times, ${saved}`);
      h.save(1); await h.play(500); h.give();
      assert.deepEqual(h.bag, ["a"]);
    }
  }] satisfies [string, Tests[string]])),
  "left gifts: one the game took off the queue unheard (asked before the load, so no answer): asked for again, by its key": async (_game, assert) => {
    const h = new Host();
    h.ask("a"); h.save(0); h.load(0); await h.play(ASK_AFTER + 5);
    h.rows = [];
    await h.play(LOOK_EVERY + 5); h.give(); await h.play(200); h.give();
    assert.deepEqual([h.bag, list(h)], [["a"], []]);
  },
  "left gifts: one refused for ever is asked for a few times, then no more until a load or another slot": async (_game, assert) => {
    const h = new Host();
    h.no = Array.from({ length: 1000 }, () => "refused" as const);
    h.ask("a"); await h.play(20 * REFUSED_EVERY);
    assert.deepEqual([h.asks, list(h)], [REFUSED_TRIES, ["a"]]);
    h.save(0); h.no = []; h.load(0); await h.play(50); h.give();
    assert.deepEqual([h.bag, list(h)], [["a"], []]);
  },
  // ---- the slot forgotten in a standstill, the notes put back (bugs 688, 921): Longshot knows no key there ----
  "left gifts: the notes back with no slot, one of them of a gift that came: not asked for in no slot, and known once a slot is loaded": async (_game, assert) => {
    const h = new Host();
    h.ask("a"); h.save(0); h.give();
    h.load(0); await h.play(2);   // (its note is still in the save, made in that moment)
    h.forgets(); await h.play(500); h.give();
    assert.deepEqual([h.asks, h.bag], [0, ["a"]], "with no slot");
    h.load(0); await h.play(200); h.give();
    assert.deepEqual([h.bag, list(h)], [["a"], []], "loaded");
  },
  "left gifts: the same, and the game saves before any load, which drops the slot's keys: not asked for, and never twice": async (_game, assert) => {
    for (const to of [0, 1]) {
      const h = new Host();
      h.ask("a"); h.save(0); h.give();
      h.load(0); await h.play(2);
      h.forgets(); await h.play(100); h.saveForgotten(to, ["a"]); await h.play(500); h.give();
      assert.deepEqual([h.asks, h.bag], [0, ["a"]], `into ${to}`);
      assert.deepEqual(list(h), to ? ["a"] : [], "nothing waits in its own slot: it came; in another it can't be told");
      h.load(to); await h.play(500); h.give();
      assert.deepEqual([h.asks, h.bag], [0, ["a"]], `the file of that save, ${to}`);
    }
  },
  "left gifts: one that waits when the slot is forgotten: it comes in its own slot, once; one asked for after that as ever": async (_game, assert) => {
    const h = new Host();
    h.ask("a"); h.save(0); await h.play(5);
    h.forgets(); await h.play(100); h.ask("b"); await h.play(100);
    assert.equal(h.asks, 0);
    h.saveForgotten(0, []); await h.play(200);
    assert.deepEqual(list(h), ["a", "b"], "both wait");
    h.save(1); await h.play(50);
    assert.equal(h.asks, 1, "b, in the new slot");
    h.give(); assert.deepEqual(h.bag, ["b"]);
    h.load(0); await h.play(50); h.give(); await h.play(100);
    assert.deepEqual([h.bag.filter((k) => k === "a").length, list(h).includes("a")], [1, false]);
  },
  // ---- bug 988: what Longshot never took is not counted as come, and the mod's own gate is no refusal of Longshot's ----
  ...Object.fromEntries((["refused", "dropped"] as const).flatMap((no) => [0, 1].map((to) => [`left gifts: one ${no} before the slot is forgotten in a standstill never came: it comes after the next save, into slot ${to}, once`, async (_game, assert) => {
    for (const loaded of [false, true]) {
      const h = new Host();
      h.no = [no, no];
      h.ask("a"); await h.play(2);
      if (loaded) { h.save(0); h.load(0); await h.play(ASK_AFTER + 2); }
      h.no = [];
      h.forgets(); await h.play(100);
      assert.deepEqual([list(h), h.bag], [["a"], []], "owed, and not asked for in no slot");
      h.saveForgotten(to, []); await h.play(500); h.give(); await h.play(200);
      assert.deepEqual([h.bag, list(h)], [["a"], []], `loaded ${loaded}`);
      h.save(1 - to); await h.play(500); h.give(); h.load(to); await h.play(500); h.give();
      assert.deepEqual([...new Set(h.bag)], h.bag, "once");
    }
  }] satisfies [string, Tests[string]]))),
  // (what could give it twice: a refusal that does not say that it never came)
  "left gifts: one that came, its note still in the save, whose asking again is refused before a standstill: not given again, and not called come": async (_game, assert) => {
    for (const to of [0, 1]) {
      const h = new Host();
      h.ask("a"); h.save(0); h.bag.push("a"); for (const r of h.rows) r.state = "given";   // (came, and nobody told of it)
      h.no = ["refused"];
      h.load(0); await h.play(ASK_AFTER + 2);
      h.forgets(); await h.play(100); h.saveForgotten(to, ["a"]); await h.play(1000); h.give();
      h.load(to); await h.play(1000); h.give();
      assert.deepEqual([h.bag, list(h)], [["a"], ["a"]], `into ${to}`);
      assert.ok(h.said.some((t) => /not known/.test(t)), h.said.join(" | "));
    }
  },
  "left gifts: refused, saved, then it came, and a death takes the play back to that save before a standstill: not asked for by the old note": async (_game, assert) => {
    const h = new Host();
    h.no = ["refused"];
    h.ask("a"); await h.play(2); h.save(0);
    await h.play(REFUSED_EVERY + 5); h.give();
    assert.deepEqual([h.bag, list(h)], [["a"], []]);
    // (Longshot gives it again itself at the load, its key known; the slot forgotten before anything is asked)
    h.load(0); h.bag = ["a"]; h.forgets(); h.saveForgotten(0, ["a"]); await h.play(1000); h.give();
    h.load(0); await h.play(500); h.give();
    assert.deepEqual(h.bag, ["a"]);
  },
  "left gifts: the refusal of a gift asked anew by its giver, which had come: after a standstill it is not given again": async (_game, assert) => {
    const h = new Host();
    h.ask("a"); h.give(); h.save(0); await h.play(5);
    h.no = ["refused"]; h.ask("a"); await h.play(2);
    h.forgets(); h.saveForgotten(0, ["a"]); await h.play(1000); h.give();
    h.load(0); await h.play(500); h.give();
    assert.deepEqual(h.bag, ["a"]);
  },
  "left gifts: the mod's own gate shut is no try, however often; open again, it is asked for at once and comes, once": async (_game, assert) => {
    const h = new Host();
    h.shut = true;
    h.gifts.asked("a", "Item_Bomb", Promise.reject(shutError()));
    await h.play(20 * REFUSED_EVERY);
    assert.ok(h.tried > REFUSED_TRIES + 1, `${h.tried} askings at the shut gate`);
    assert.deepEqual([h.asks, list(h)], [0, ["a"]]);
    h.shut = false; await h.play(2 * ASK_AFTER); h.give(); await h.play(500); h.give();
    assert.deepEqual([h.asks, h.bag, list(h)], [1, ["a"], []]);
  },
  "left gifts: refused past its tries: asked for again on the next map, and so on each; it stays owed and comes, once": async (_game, assert) => {
    const h = new Host();
    h.no = Array.from({ length: 1000 }, () => "refused" as const);
    h.ask("a"); await h.play(20 * REFUSED_EVERY);
    assert.deepEqual([h.asks, list(h)], [REFUSED_TRIES, ["a"]]);
    h.map = "B"; await h.play(20 * REFUSED_EVERY);
    assert.ok(h.asks > REFUSED_TRIES && h.asks <= 2 * REFUSED_TRIES + 1, `${h.asks} askings by the second map`);
    assert.deepEqual(list(h), ["a"]);
    h.no = []; h.map = "A"; await h.play(20); h.give(); await h.play(1000); h.map = "B"; await h.play(1000); h.give();
    assert.deepEqual([h.bag, list(h)], [["a"], []]);
  },
  "left gifts: a new map asks for nothing that waits or that was not refused": async (_game, assert) => {
    const h = new Host();
    h.ask("a"); await h.play(50); h.map = "B"; await h.play(500);
    assert.deepEqual([h.asks, list(h)], [0, ["a"]]);
  },
  ...Object.fromEntries([1, 0].map((to) => [`left gifts: one on its way in slot 0, that slot loaded and told while Longshot knows no slot, then a save into slot ${to}: it comes once (1002)`, async (_game, assert) => {
    const h = new Host();
    h.ask("a"); h.save(0); h.loadUnknown(0); await h.play(200);
    assert.deepEqual([h.asks, list(h)], [0, ["a"]], "not asked for in no slot");
    assert.equal((h.record as LeftGift[])[0]!.was, undefined, "nor given up");
    h.saveForgotten(to, []); await h.play(200); h.give(); await h.play(200); h.give();
    assert.deepEqual([h.bag, list(h)], [["a"], []]);
    h.save(2); await h.play(200); h.give(); h.load(to); await h.play(200); h.give();
    assert.deepEqual(h.bag, ["a"], "saved and loaded after");
  }] satisfies [string, Tests[string]])),
  "left gifts: slot 1 loaded and told while Longshot knows no slot, then a standstill: what waits is slot 1's, not the slot's played before (1002)": async (_game, assert) => {
    const h = new Host();
    h.ask("a"); h.save(1); await h.play(ASK_AFTER + 2); h.save(0); await h.play(ASK_AFTER + 2);
    h.loadUnknown(1); await h.play(50); h.forgets(); await h.play(50);
    assert.equal((h.record as LeftGift[])[0]!.was, 1);
  },
  "left gifts: a new game's first save is no change of slot, and a slot not told changes nothing": (_game, assert) => {
    const h = new Host();
    h.slot = null;
    h.ask("a"); h.frames(100); h.rows[0]!.slot = 0; h.slot = 0; h.frames(100);
    h.slot = null; h.frames(100); h.slot = 0; h.frames(100);
    assert.equal(h.asks, 0);
  },
  "left gifts: a record that is no list of gifts is none": (_game, assert) => {
    for (const bad of [null, "x", 5, {}, [null, 1, { key: "a" }, { item: "b" }]]) {
      const h = new Host();
      h.files.set(3, bad); h.load(3); h.frames(200);
      assert.deepEqual([h.asks, h.kept], [0, 0], JSON.stringify(bad));
    }
  },
} satisfies Tests;
