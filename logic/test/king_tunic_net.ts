// @way2-check suite=rules needs=data seconds=15 why="bug 731: were the Ice Cavern ever drawn behind the Water Temple's door with quest rewards off, the rules give those doors up at once, not after 400 tries"
// The doors' own guard (streams/entrances.ts) is taken out here: what is left is the net behind it, as for Darunia's Bracelet.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

const DOORS = new URL("../../streams/entrances.ts", import.meta.url).href, GUARD = "s.tunicWaits";
registerHooks({ load(url, context, nextLoad) {
  if (url !== DOORS) return nextLoad(url, context);
  const code = readFileSync(new URL(url), "utf8");
  assert.equal(code.split(GUARD).length, 2, "the guard, once");
  return { shortCircuit: true, format: "module-typescript", source: code.replace(GUARD, "false") };
} });
const { observe69 } = await import("./observe69.ts");
const { presetSettings } = await import("../../mod/src/fixed.ts");
const KING = "King Zora's Tunic is required to reach its own gift.";
let stopped = 0;
for (let s = 1; s <= 12; s++) {
  const out = (observe69(s, { ...presetSettings(4, false), rando_entrances: 1 } as any) as any).out, retries: string[] = out.retries ?? [];
  stopped += retries.filter((r) => r === KING).length;
  assert.deepEqual(retries.filter((r) => !/required to reach its own gift/.test(r)), [], "seed " + s + ": no arrangement tried in vain");
}
assert.ok(stopped > 2, "the net is met: " + stopped);
console.log("king_tunic_net: ok", JSON.stringify({ stopped }));
