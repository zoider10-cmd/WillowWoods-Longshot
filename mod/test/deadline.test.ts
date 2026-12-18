import type { Tests } from "longshot/testing";
import { within, type Timer } from "../src/deadline.ts";

export default {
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
