// @way2-check suite=library needs=data why="run by mod/tools/check_item_parts.py: what the shelves and the pick-ups of every item borrow and set, as the mod's own code says it"
// Prints JSON: {borrow: [[who, base actor, item, reference, donor, [paths set in it]]], set: [[who, actor, reference, [paths]]],
// rows: [[who, item's row, [paths]]], graph: [[who, base actor, item]],
// looks: [[item, the item whose whole ModelInfo its pick-up takes, its row's fields for it]], plain: [items whose pick-up takes the model's
// name alone], heaps: [the row a shelf's heaps start from, how much more, [the items whose models ours are made of]]}. No game file is read.
import { readFileSync } from "node:fs";
import { LOOK_FROM } from "../src/drops.ts";
import { HELD_LOW } from "../src/models.ts";
import { shownShelves } from "../src/shelflooks.ts";
import { giftHash } from "../src/gifts.ts";
import { HEAP_MORE, SHOP_ROW_HEAPS, pieceShelfBase, rowOf, shelfActorDecl } from "../src/shops.ts";
import { pickupVisuals } from "../src/turns.ts";

const consts = JSON.parse(readFileSync(new URL("../data/tables.json", import.meta.url), "utf8")).consts;
const names = new Set();
(function walk(v) {
  if (typeof v === "string") { if (/^(?:Item|Weapon|TBox|Tbox|Obj)_[A-Za-z0-9_]+$/.test(v)) names.add(v); }
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { walk(k); walk(x); }
})(consts);
const items = [...names].sort();
const out = { items, borrow: [], set: [[`a pick-up of our model`, LOOK_FROM, "PouchContentRef", Object.keys(HELD_LOW)]], rows: [], graph: [], looks: [], plain: [],
  heaps: [SHOP_ROW_HEAPS, HEAP_MORE, ["Item_Dungeon_SmallKey", "Item_Token_Gold"]] };
const paths = (o) => Object.keys(o ?? {}).filter((k) => k.includes("/"));

for (const item of items) {
  const { add, ActorInfo: { ELinkUserName: _effect, ...look } } = pickupVisuals(item), whole = add.find((a) => a.ref === "ModelInfoRef");
  if (whole) out.looks.push([item, whole.from, look]);
  else if (add.length) out.plain.push(item);
}
for (const item of items) for (const a of pickupVisuals(item).add) out.borrow.push(["pick-up", LOOK_FROM, item, a.ref, a.from, paths(a.set)]);

const base = { price: 1, flag: "~A", g: "Shop_Heart" };
function shelf(who, sh, s, over) {
  const d = shelfActorDecl(s, over);
  // (planShops itself refuses a seed's item without a pouch content or a model: its own list is not all sellable)
  for (const a of d.add ?? []) if (who !== "shelf" || !["PouchContentRef", "ModelInfoRef"].includes(a.ref)) out.borrow.push([who, d.from, s.item, a.ref, a.from, paths(a.set)]);
  if ((d.add ?? []).some((a) => a.ref === "AnimationRef")) out.graph.push([who, d.from, s.item]);
  out.rows.push([who, s.item, paths(rowOf(sh, s))]);
  return d;
}
for (const item of items) { const s = { ...base, id: "kokiri_0", item }; shelf("shelf", { S: [s], h: [1, 1] }, s); }
// our models' shelves: a Boss Key's, a ring's, a piece's
const S = [["kokiri_0", "Item_Dungeon_BossKey"], ["kokiri_1", "Item_Dungeon_SmallKey"], ["kokiri_2", "Item_Token_Gold", 1]]
  .map(([id, item, tp]) => ({ ...base, id, item, ...(tp ? { tp } : {}) }));
const spot = (s) => giftHash(`shop_${s.id}`);
const shown = shownShelves({ sh: { S, h: [1, 1] }, tf: [5, 10], dk: { r: [["ForestTemple", 5]],
  n: [[spot(S[0]), "Item_Dungeon_BossKey_ShadowTemple", "h"], [spot(S[1]), "Item_Dungeon_SmallKey_ForestTemple", "h"]] } }, true);
if (shown.S.some((s) => !s.o)) throw new Error("a shelf of ours is not shown");
for (const s of shown.S) {
  if (!s.tp) { shelf("our shelf", shown, s); continue; }
  // (a piece's shelf copies a base that adds the token's pouch content, and sets that)
  const b = pieceShelfBase(s, 0), d = shelf("our shelf", shown, s, "base");
  for (const a of b.add ?? []) out.borrow.push(["a piece's base", b.from, s.item, a.ref, a.from, paths(d.components[a.ref])]);
}
console.log(JSON.stringify(out));
