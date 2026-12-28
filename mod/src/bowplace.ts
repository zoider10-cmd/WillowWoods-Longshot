// Bug 1055: a child who finds the Bow or a magic arrow before any item of his own has it on the button (the game puts it
// there, bug 1054), and the Deku Stick that takes its place does nothing until the next map (seen, 2026-12-25 and 12-26).
// With the Hookshot or the Hammer first the stick works at once.
//
// What differs, read in the game's files: the Bow, the magic arrows and the Slingshot are weapons of the kind Bow, and Link
// has a place of his own for that one (EquipmentUser_Bow). What stands there is made from his list of held things
// (ActorHolderParam): the adult's has a line for the Bow, the child's for the Slingshot alone. So with the Bow chosen, the
// child's place most likely waits for a thing that can never be made, and the stick cannot come out beside it.
//
// The cure to try: the child's list gets the Bow's line, the adult's own (it is the Slingshot's with the Bow's actor).
// THAT THIS FREES THE STICK IS A GUESS until the game shows it.
//
// It is not meant to let a child use the Bow: the pouch's table still marks the Bow and the magic arrows for an adult alone
// (wheel.ts AGE_ONLY), and his moves for it are in none of his files. Another program's test of 2026-11-19 had this line
// alone and his Bow did nothing. It must stay so: a child's shots are all Deku Seeds, and a Fire Arrow shot as one stopped
// the game at a spider web (bug 90).
//
// The file is in the child's pack alone (tools/test_bow_place.py asks the player's own), and no other patch of ours, declared
// or prepared, is of it. Pure: content.ts declares it.

const LINES = "ActorHoldSettings";
const PATCH = {
  target: "Component/ActorHolderParam/Player_Child.game__component__ActorHolderParam.bgyml",
  description: "Willow Woods: a Bow young Link can't use no longer blocks his Deku Stick (bug 1055)",
  ops: [{ op: "add" as const, path: `${LINES}/Weapon_Range_Bow`, from: `${LINES}/Weapon_Range_SlingShot`,
    set: { Actor: "Work/Actor/Weapon_Range_Bow.engine__actor__ActorParam.gyml" } }],
};
/** One declaration. No part of the seed's count (plan.ts declarationParts): a seed kept by an earlier version must not be
 *  refused for it, nor lose anything it had, so content.ts declares it last, in the room that all else leaves. */
export const BOW_PLACE_PATCHES = 1;

/** The patch declared. One Longshot refuses is caught here, as the menu's heart's are (heartrow.ts): an error that leaves the
 *  content module takes the seed with it. `refused`: its words. */
export function declareBowPlace(declare: (def: typeof PATCH) => void): { declared: number; refused: string | null } {
  try { declare(PATCH); } catch (e) { return { declared: 0, refused: e instanceof Error ? e.message : String(e) }; }
  return { declared: BOW_PLACE_PATCHES, refused: null };
}
