// Bug 1276: a withered Deku Baba leaves a Deku Stick however it dies; the ordinary kind stays as the game has it (the owner,
// 2026-12-27: a child with no nuts has few other ways to his first). For a child whose sword is shuffled the sticks are the main
// weapon, and eight of eight withered plants the owner shot had left a Deku Nut.
//
// What decides, READ in the game's files (tools/test_baba_sticks.py asks the player's own): the last hit
// (AI/Dekubaba.action.interruptdie.module.ainb, one file for both kinds). A nut for a blow on the head, for fire, the hammer, a
// body's blow and two elements more, whatever it hits; else a hit on the stem gives the stick. The nut is the plant's own drop: the
// one item of the one table both kinds name. For the stick that drop is made invalid, and the stem, an actor of its own, falls and
// drops the stick by a table of the same form.
//
// The cure: the withered kind gets a table of its own, a copy of the shared one with the stick for its item, as the stem's has it.
// So the way that gave the nut gives a stick; the way of the stem has this drop invalid as it had the nut's, and gives its one
// stick: never two. Its DropParam is in its own pack alone and names nothing but its parent, the ordinary kind's; the shared table
// is not touched, and no map is.
//
// changeActor makes the copies: a path through a file that a component names changes a copy of that file, put into this actor's
// pack under its name (Longshot's docs/modding/content.md, Components). The list of tables is written out first, for Longshot
// refuses a path through a list that only the parent has (crates/content/src/pack.rs patch_doc, RefNotSet, at nightly-1992).
//
// A child with no stick bag gets the stick, and the small bag with it: it is the pick-up by its name, as the stem's and the ledge's
// pot's (firststick.ts), and not the game's stick supply, which gives him a green rupee. With a full bag it lies there untaken.
//
// Pure: content.ts declares it, with a seed in force only.

/** One declaration, no part of the seed's count: a seed kept by an earlier version must not be refused for it, nor lose anything it
 *  had. So content.ts declares it last of all, after the pots' colour too, in the room that is left. */
export const BABA_CHANGES = 1;

const LIST = "DropTableResourceList";
const CHANGE = {
  actor: "Enemy_Dekubaba_Withered",
  components: { Drop: {
    [LIST]: ["Work/Drop/DropTable/DropTable_Dekubaba_DekuNut.game__drop__DropTable.gyml"],   // (the parent's own)
    [`${LIST}/0/SubTableList/0/Items/0/DropActorName`]: "Work/Actor/Obj_DekuStick.engine__actor__ActorParam.gyml",
  } },
};

/** The change declared. Refused by Longshot, it is caught here, as the menu's heart's are (heartrow.ts): an error that leaves the
 *  content module takes the seed with it. `refused`: its words. */
export function declareBabaSticks(declare: (def: typeof CHANGE) => void): { declared: number; refused: string | null } {
  try { declare(CHANGE); return { declared: BABA_CHANGES, refused: null }; }
  catch (e) { return { declared: 0, refused: e instanceof Error ? e.message : String(e) }; }
}
