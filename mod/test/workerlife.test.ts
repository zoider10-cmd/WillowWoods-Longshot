import type { Tests } from "longshot/testing";
import type { Worker } from "longshot/worker";
import { ask } from "../src/seedjobs.ts";
import { finishLook } from "../src/pickswap.ts";
import { reportProgressive } from "../src/progressive.ts";
import { settingsStamp } from "../src/fixed.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";
import { within, type Timer } from "../src/deadline.ts";

export default {
  "look grant result: a known prize confirms the location without a second notice": (_game, assert) => {
    for (const give of ["Item_BombBag_Medium", "Item_Dungeon_SmallKey_FireTemple"]) {
      const item = give.includes("Dungeon") ? give : "Item_BombBag_Small";
      let done = 0;
      const notices: string[] = [];
      for (const result of ["dropped", "known", "given"]) {
        finishLook(result, give, item, () => { done++; }, text => notices.push(text));
        assert.equal(done, result === "dropped" ? 0 : result === "known" ? 1 : 2);
        assert.equal(notices.length, result === "given" ? 1 : 0);
      }
    }
  },
  "report version: build and placement travel with the settings stamp": (_game, assert) => {
    const stamp = settingsStamp({ example: 1 });
    assert.ok(stamp.startsWith("0.0.6-p" + NEW_PLACEMENT + "-"), stamp);
    assert.ok(stamp !== settingsStamp({ example: 2 }));
  },
  "grant result: dropped and known are not newly obtained items": (_game, assert) => {
    const notices: string[] = [];
    for (const r of ["dropped", "known", "given"])
      reportProgressive("Item_BombBag_Small", "test", r, t => notices.push(t));
    assert.equal(notices.length, 1);
  },
  "worker deadline: a silent worker cannot block later jobs": async (_game, assert) => {
    let expire = () => {}, live = 0;
    const listen = () => { live++; return { off: () => { live--; } }; };
    const w = { message: { on: listen }, error: { on: listen }, post() {} } as unknown as Worker;
    const result = ask(w, {}, (_seconds, fn) => { expire = fn; return listen(); });
    expire();
    const out = await Promise.race([result, Promise.resolve({ error: "still pending" })]);
    assert.match(String(out.error), /timed out/);
    assert.equal(live, 0);
  },
  "worker deadline: a post failure also releases both listeners and timer": async (_game, assert) => {
    let live = 0;
    const listen = () => { live++; return { off: () => { live--; } }; };
    const w = { message: { on: listen }, error: { on: listen }, post() { throw new Error("worker ended"); } } as unknown as Worker;
    const out = await ask(w, {}, listen).catch(e => ({ error: String(e) }));
    assert.match(String(out.error), /worker ended/);
    assert.equal(live, 0);
  },

  "Bug 322: finished reads release their timers immediately, pending reads still time out": async (_game, assert) => {
    const timers: Timer[] = [];
    const late = within(timers, 100, new Promise<void>(() => {}), 20, "missing").catch(e => e.message);
    const first = timers[0];
    const data = new ArrayBuffer(1024);
    assert.ok(await within(timers, 100, Promise.resolve(data), 20000, "map") === data);
    assert.equal(timers.length, 1, "completed map read still held until timeout");
    const message = await within(timers, 100, Promise.reject(new Error("bad row")), 10000, "row").catch(e => e.message);
    assert.equal(message, "bad row");
    assert.equal(timers.length, 1, "failed read still held until timeout");
    assert.ok(timers[0] === first);
    assert.equal(first.at, 120);
    timers.pop()!.fire();
    assert.equal(await late, "missing: no answer in 20 ms");
  },
} satisfies Tests;
