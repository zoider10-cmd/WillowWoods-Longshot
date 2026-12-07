// The recorder's tests: `Longshot.exe mod test` runs them over Longshot's fake game (src/tape.ts alone).
import type { Tests } from "longshot/testing";
import { add, at, BUTTONS, held, same, stepOf, type Pad, type Step } from "../src/tape.ts";

const none = Object.fromEntries(BUTTONS.map((b) => [b, false])) as Pad["buttons"];
const pad = (over: Partial<Pad["buttons"]>, lx = 0, ly = 0): Pad => ({ buttons: { ...none, ...over }, left: { x: lx, y: ly }, right: { x: 0, y: 0 } });

export default {
  "a recording keeps each change, and plays back by time": (_game, assert) => {
    const steps: Step[] = [];
    assert.ok(add(steps, stepOf(0, pad({}))));
    assert.ok(!add(steps, stepOf(0.016, pad({}))), "no change: not kept");
    assert.ok(!add(steps, stepOf(0.02, pad({}, 0.001, 0))), "stick noise below a hundredth: not a change");
    assert.ok(add(steps, stepOf(0.5, pad({ a: true }))));
    assert.ok(add(steps, stepOf(0.6, pad({}, 1, 0))));
    assert.equal(steps.length, 3);
    assert.ok(held(steps[1], "a") && !held(steps[1], "b"));
    assert.equal(at(steps, -1), -1, "before the first");
    assert.equal(at(steps, 0.3), 0);
    assert.equal(at(steps, 0.5), 1, "at a change: that change");
    assert.equal(at(steps, 0.55, 1), 1);
    assert.equal(at(steps, 9, 1), 2, "after the last: the last");
    assert.equal(at(steps, 0.1, 2), 0, "back in time from a later index");
    assert.ok(same(stepOf(1, pad({ zr: true }, 0.5, -0.5)), stepOf(2, pad({ zr: true }, 0.5, -0.5))));
  },
} satisfies Tests;
