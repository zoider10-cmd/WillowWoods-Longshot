// Bug 1041: the + menu's heart counts "the Piece of Heart", and the game picks which item that is once, at its start: it
// goes through the rows of RSDB/PouchActorInfo from the first to the last, and of each marked PouchSpecialDeal HeartPiece
// it keeps the ActorName of the row of that key in RSDB/ActorInfo, over the one before. Our looks and the pick-ups in the
// piece's scene are copies of the piece named Zed_ (bug 317), after all of the game's: the menu counted a copy of ours,
// which Link never holds.
//
// So one row more goes after them all: the game's own Pouch_Heart_Piece again, whose ActorName is Obj_Heart_Piece. The
// copies' own rows are left alone: with their mark None the game told the mod of no look taken, and a pot's prize never
// came (seen in the game, 2026-12-25).
//
// The get window asks the same count (bug 1059). GetPouchContent, for an item whose row is marked HeartPiece, says the
// item's own line and words with none held (Event16, Event18), and with one to three its own line and then one of three
// fixed pages: "Collect two more", one more, a heart restored (Event8, 13, 57). While the menu counted a copy of ours that
// count stayed 0; counted right, every stand-in of ours said those of its item. So with the row those three pages are the
// item's own words as well, and a real piece says "Collect four of them" each time, as it did. Only that window leads to
// them, and nothing but their text changes.
//
// The row is a row alone (no actor, no item(): nothing of the game can place it or give it), and no other table names it.
// Pure parts: content.ts declares it, pouchcopies.ts asks for it.

import { dropsByName, usesSkullScene } from "./drops.ts";
import { MOD_ID } from "./fixed.ts";
import type { Plan } from "./plan.ts";
import { potsByName } from "./pots.ts";
import { modWord } from "./race.ts";

/** The game's own last row of the piece (its ActorName: Obj_Heart_Piece). */
export const HEART_ROW_FROM = "Pouch_Heart_Piece";
/** Our copy of it. Last of all the mod's rows and the game's, by bytes, as Longshot sorts a row in: Zed_ comes after every
 *  other start of a name (Item_, Obj_, Pouch_, Shop_), and the small z after every id of ours (Look, Pick, Pot). */
export const HEART_ROW = `Zed_${modWord(MOD_ID)}_zHeart`;

/** Whether a copy of the Piece of Heart is among the rows a seed adds (a look, a pick-up in the piece's scene): only then
 *  is the row needed. (A shelf that sells a piece keeps its ActorName.) */
export function hidesHeart(plan: Plan): boolean {
  const drops = dropsByName(plan);
  return drops.looks.length > 0 || [...drops.pickups, ...potsByName(plan).pickups].some((p) => usesSkullScene(p.item, plan.dk?.r));
}

/** The game's build these patches were read from (1.1.1's id). Longshot changes a flow's event by its name alone and asks
 *  nothing of what it held: in another version the same name may be any item's page. So with any other they stay out, and
 *  the menu's heart is as it was. */
export const HEART_BUILD = "e0f3ccfaf50065ae4ea01eb5aeb13b1a45da3348";

const description = "Willow Woods: the menu counts the game's own Pieces of Heart (bug 1041)";
/** The patches, in their order: the get window's flow, for the row must never come without it; then the row in the two
 *  tables the game's pick reads (one of the second that the first lacks is passed over). */
const PATCHES = [
  { target: "Event/EventFlow/GetPouchContent.bfevfl.zs", description: "Willow Woods: a stand-in's own words with Pieces of Heart held (bug 1059)",
    flow: ["Event8", "Event13", "Event57"].map((event) => ({ op: "params" as const, event, set: { MessageId: "EventFlowMsg/Dm_SY_Get:GetCaption" } })) },
  ...["ActorInfo", "PouchActorInfo"].map((table) => ({ target: `RSDB/${table}.Product.111.rstbl.byml.zs`, description,
    rows: [{ op: "add" as const, key: HEART_ROW, from: HEART_ROW_FROM }] })),
];
/** How many declarations they are. No part of the seed's count (plan.ts declarationParts): a seed kept by an earlier
 *  version must not be refused for them, nor lose anything it had, so content.ts declares them last, in the room that all
 *  else leaves. */
export const HEART_PATCHES = PATCHES.length;

/**
 * The patches declared. Longshot throws at one it refuses, and an error that leaves the content module takes
 * everything it declared with it, the seed too: so it is caught here, as the pots' (potsback.ts declarePots), and none is
 * declared after it. What went before it changes nothing alone: the flow's pages are not reached while the count is 0, and
 * nothing names a row of ActorInfo. `refused`: its words.
 */
export function declareHeart(declare: (def: (typeof PATCHES)[number]) => void): { declared: number; refused: string | null } {
  let declared = 0;
  try {
    for (const def of PATCHES) { declare(def); declared++; }
  } catch (e) { return { declared, refused: e instanceof Error ? e.message : String(e) }; }
  return { declared, refused: null };
}
