// @way2-check suite=rules needs=none seconds=1 why="the Tracker's Magic count follows the meter's capacity"
import assert from "node:assert/strict";
import { meterChange, meterCount, trackerItemCount } from "../../mod/src/meter.ts";

const magic = "Item_FairyBless_MPDouble";
for (const capacity of [0,240,480]) {
  assert.equal(trackerItemCount("Item_MagicMeter", () => capacity, () => 0), Number(capacity >= 240));
  assert.equal(trackerItemCount(magic, () => capacity, () => 1), Number(capacity >= 480), "Double Magic must follow capacity");
}
const checks = [{id:"first",magic:true},{id:"other"},{id:"second",magic:true}];
const got = ({id}: {id: string}) => id !== "second";
assert.equal(meterCount([], [], got), 0);
assert.equal(meterCount([[magic,null,1]], checks, got), 2);
assert.equal(meterCount([["Item_Bomb",null,2]], checks, got), 1);
assert.equal(meterCount([], checks, () => true), 2);
assert.equal(meterChange(480,0), null, "unknown checks never strip a meter");
assert.equal(meterChange(480,1), 240, "first pickup corrects native double");
assert.equal(meterChange(240,1), null, "spent magic stays spent");
assert.equal(meterChange(0,1), 240);
assert.equal(meterChange(240,2), 480);
assert.equal(meterChange(480,2), null);
console.log("PASS Magic counts checks plus starts, leaves spent meters alone");
