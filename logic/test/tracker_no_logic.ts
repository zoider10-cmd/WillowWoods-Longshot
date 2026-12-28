// @way2-check suite=rules needs=data seconds=2 why="No Logic: the Tracker shows the real routes, and the Well's rooms open no way into another dungeon"
import assert from "node:assert/strict";
import { observe69 } from "./observe69.ts";
import { cutSettings, NEW_PLACEMENT } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";

// The Well is child-only here. Its old rooms also have adult rules, which
// must not become alternate ways through its door into a different dungeon.
let checked = 0, missing = 0;
for (let seed = 1; seed <= 40; seed++) {
  const { out, made, raw } = observe69(seed, cutSettings(NEW_PLACEMENT, true));
  const d = out.decisions!;
  assert.equal(d.logic, false);
  const p = made.place;
  if (p.behind.get("BottomOfTheWell") !== "SpiritTemple") continue;
  const entry = p.doorAccess.get("BottomOfTheWell")!;
  checked++;
  if (waysOf(entry).some(w => !w.has(raw.STORMS as string))) missing++;
}
assert.ok(checked > 0);
assert.equal(missing, 0, "No Logic allowed the Well door without Storms for " + missing + " of " + checked + " draws");
