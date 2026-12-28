// Stage D in the content module: the seed's shop shelves (shops.ts has what each part is and why). The content module
// imports no game API: this file only longshot/content, log and the plan's pure parts.

import { actor, changeActor } from "longshot/content";
import { patch } from "./patched.ts";
import log from "longshot/log";
import { PIECE_POUCH } from "./triforce.ts";
import { BOARD_DROP, SHOP_PARAM, pieceBaseOf, pieceBases, pieceShelfBase, shelfActorDecl, goodsEntry, placed, rowOf, shelfFlag, shelfWorn, shopDeclarations, type ShopPlan } from "./shops.ts";

const hex = (h: string): string => `0x${h}`;

/** The content module's part: a shelf actor for each shelf, its rows, the goods lists and the map files' shelves, at
 *  most `room` declarations. Returns how many. */
export function declareShops(sh: ShopPlan | undefined, room: number): number {
  if (!sh) return 0;
  const n = shopDeclarations(sh);
  if (n > room) {
    log.error(`content: the shops' ${n} declarations are more than Longshot's cap leaves (${room}): not declared`);
    return 0;
  }
  // the shelf actors (Shop_Item_Base's copies, a shield's the game's shelf of it: the item's look and its pouch content; the price is the
  //  PouchActorInfo row's, below)
  // (a Triforce Piece's shelf copies a base that adds the token's pouch content: shops.ts pieceShelfBase says why)
  const bases = new Map<string, string>();
  pieceBases(sh.S).forEach((from, k) => bases.set(from, actor(pieceShelfBase(sh.S.find((s) => s.tp && pieceBaseOf(s) === from)!, k) as never)));
  const names = sh.S.map((s) => actor(shelfActorDecl(s, s.tp ? bases.get(pieceBaseOf(s)) : undefined) as never));
  // their rows: ActorInfo the item's (its name and model; the shelf's heaps and size), PouchActorInfo the item's with
  // the price (shop_rows_in)
  patch({
    target: sh.t[0],
    description: "Willow Woods: the shop shelves' actors",
    rows: sh.S.map((s, k) => ({ op: "add", key: names[k], from: s.item, set: rowOf(sh, s) })),
  } as never);
  patch({
    target: sh.t[1],
    description: "Willow Woods: the shop shelves' prices",
    rows: sh.S.map((s, k) => ({ op: "add", key: names[k], from: s.item, set: { BuyingPrice: s.price, SellingPrice: 1, ...shelfWorn(s.item), ...(s.tp ? PIECE_POUCH : {}) } })),
  } as never);
  // the goods lists (shop_goods): each place sold names its shelf actor, one in stock, shown while its flag is true
  for (const [param, places] of sh.G) {
    patch({
      target: SHOP_PARAM(param),
      description: "Willow Woods: a keeper's goods list",
      ops: places.map(([i, s, keep]) => ({ op: "set", path: `GoodsList/${i}`, value: goodsEntry(names[s], shelfFlag(sh.S[s]), keep) })),
    } as never);
  }
  if (sh.K) {
    // (the adult Potion Shop keeper's own list: his ShopRef, a copy of the child's, potion_adult)
    const [keeper, places] = sh.K;
    const shop: Record<string, unknown> = {};
    for (const [i, s, keep] of places) shop[`GoodsList/${i}`] = goodsEntry(names[s], shelfFlag(sh.S[s]), keep);
    changeActor({ actor: keeper, components: { ShopRef: shop } as never });
  }
  // the map files: each shelf names its actor, lifted and turned; each bundle board beside one put under the map
  const byFile = new Map<number, unknown[]>();
  const opsOf = (f: number) => {
    if (!byFile.has(f)) byFile.set(f, []);
    return byFile.get(f)!;
  };
  for (const p of sh.P) {
    const ops = opsOf(p[0]);
    const { y, rot } = placed(sh, p);
    ops.push({ op: "set", hash: hex(p[1]), path: "Gyaml", value: names[p[2]] });
    if (y !== null) ops.push({ op: "set", hash: hex(p[1]), path: "Translate/1", value: y });
    if (rot) rot.forEach((v, k) => ops.push({ op: "set", hash: hex(p[1]), path: `Rotate/${k}`, value: v }));
  }
  for (const [f, h, y] of sh.B) opsOf(f).push({ op: "set", hash: hex(h), path: "Translate/1", value: Math.fround(y) - BOARD_DROP });
  for (const [f, ops] of [...byFile].sort((a, b) => a[0] - b[0])) {
    patch({ target: sh.F[f], description: "Willow Woods: the shop shelves", placements: ops } as never);
  }
  log.info(`content: ${sh.S.length} shop shelves, ${sh.P.length} shelf placements in ${byFile.size} map files, ${sh.B.length} boards away, ` +
    `${sh.G.length + (sh.K ? 1 : 0)} goods lists`);
  return n;
}
