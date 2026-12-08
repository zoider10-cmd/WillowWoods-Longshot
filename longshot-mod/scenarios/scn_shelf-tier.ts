// A shop shelf of a family shows its tier at once (src/shelves.ts swapHere): Link in the Zora shop, the family's next
// tier given, and the shelf's actor changes to that tier's while he stands there, with no restart.
// needs: rando_progressive=1
// expect-log: shelves: Shop_\w+ shows Shop_\w+_\d now
// within: 240
import { list } from "longshot/actors";
import { held } from "longshot/items";
import { age, give, go, note, skipIf, until, wait, type Step } from "./scn_lib.ts";

type Check = { name: string; folder: string; at: [number, number, number]; shelf?: { item: string } };
const ALL = {{checks}} as Check[];
const SHELF = ALL.find((c) => c.shelf && c.folder === "ZoraDomain" && /Gauntlet/.test(c.shelf.item));
const SHOP = SHELF?.at;
const BASE = "Shop_Rando_zora_2";   // (the seed's shelf actor for it: shelf_tiers.txt)
const TIERS = ["Item_Gauntlet_Goron", "Item_Gauntlet_Silver", "Item_Gauntlet_Gold"];
// (a tier's first: the seed's own may stay listed a moment after it is taken away)
const shown = (): string | null => {
  for (const t of [`${BASE}_0`, `${BASE}_1`, `${BASE}_2`, BASE]) if (list({ type: t }).length) return t;
  return null;
};
const all = (): string => [BASE, `${BASE}_0`, `${BASE}_1`, `${BASE}_2`]
  .map((t) => `${t} x${list({ type: t }).length} ${list({ type: t }).map((a) => a.position ? `${a.position.x.toFixed(1)},${a.position.y.toFixed(1)},${a.position.z.toFixed(1)}` : "?").join(" ")}`).join("; ");
let before: string | null = null;
const level = (): number => TIERS.filter((t) => { try { return (held(t) ?? 0) > 0; } catch { return false; } }).length;
const next = (): string => TIERS[Math.min(level(), TIERS.length - 1)];

const steps: Step[] = SHOP ? [
  skipIf("Link has every gauntlet: no next tier to show", () => level() >= TIERS.length - 1),
  age("child"),
  go("the Zora shop", "ZoraDomain", SHOP, "C"),
  wait(3),
  until("the shelf there", () => shown() !== null, 10),
  note("the shelf shows", () => (before = shown())),
  note("the shelves' actors before", all),
  note("the next tier given", () => next()),
  give(next()),
  until("the shelf shows another tier", () => { const s = shown(); return s !== null && s !== before; }, 15),
  note("the shelf shows now", () => shown()),
  wait(2),
  note("the shelves' actors", all),
] : [skipIf("no gauntlet shelf in the Zora shop in this seed", () => true)];
export default steps;
