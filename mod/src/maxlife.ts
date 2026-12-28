// Link's most life, as a mod reads and sets it: shared by swaps.ts and hearts.ts.

import { has } from "longshot";
import player from "longshot/player";

export const PIECE = "Obj_Heart_Piece";
/** A heart (PlayerStatus.MaxLife counts quarter hearts; a heart is four pieces too). */
export const HEART = 4;

/** Most life set by the mod (Longshot #3656: player.set({ maxLife }), the HUD's gauge kept in step); false on a runtime
 *  without it, where a heart the game made stays and is owed as pieces (heartDebt). The feature's name is #3656's,
 *  not in this API version's types: asked as text (a name the runtime does not have is false). */
export function canSetMaxLife(): boolean {
  try { return has("player.set.maxLife" as never); } catch { return false; }
}
export function setMaxLife(v: number): boolean {
  try { return (player as unknown as { set(c: { maxLife: number }): boolean }).set({ maxLife: v }); } catch { return false; }
}
