import { rangedPrize, standInOf } from "./drops.ts";
import { plainOf } from "./keys.ts";

// How a prize turns where it lies or hangs. Every game item's animation settings name one shared file, whose Rotate_Obj
// turns the model's root, and one of its own, whose Pose_Common stands the model up. The piece's behaviour tree plays
// Rotate_Obj in the piece's animation graph, so a copy of the piece turns by itself as long as it keeps that graph: no
// permission, nothing done each frame. Its three references were once taken out, as a shop shelf's are (an item stood
// on a shelf in its held-up pose, tilted or drawn twice): that left the graph out, and every prize still.

// The items with animation settings of their own, listed: adding a reference an item lacks is refused, and the seed with
// it. An item not here keeps the piece's own pose (a song's harp, the ocarinas), which turns it just as well.
const POSED = new RegExp("^(?:" + [
  "Item_(?:AgonyStone|Boomerang|DekuStickBundle_Small|DinFire|FaroreWind|NayruLove|GlassTruth|Hammer|HeavyBoot|HoverBoot|Hookshot|Longshot)",
  "Item_(?:Arrow_(?:Fire|Ice|Light)|BombBag_(?:Small|Medium|Large)|BombBundle_Small|BombchuBundle_(?:Small|Large)|Bottle(?:_Letter|_Milk)?)",
  "Item_(?:(?:BulletBag|NutBag|Quiver|StickBag)_(?:Medium|Large)|Dungeon_(?:SmallKey|BossKey|Map|Compass))",
  "Item_(?:FairyBless_(?:MP|MPDouble|DefenseDouble)|Gauntlet_(?:Goron|Silver|Gold)|Range_(?:Bow|SlingShot)|Scale_(?:Silver|Gold))",
  "Item_(?:ScrubBusinessSeed|Shield_Mirror|Sword_(?:Kokiri|Biggoron)|Token_Gold|Wallet_(?:Medium|Large)|ZeldaLetter)",
  "Obj_(?:Armor_(?:Goron|Zora)|Heart_Container)",
  "TBox_(?:ArrowBundle_(?:Medium|Large)|DekuNutBundle|Rupee_(?:Green|Blue|Red|Purple)|Shield_(?:Deku|Hylian))",
  "Tbox_MagicJar_Large",
].join("|") + ")$");

/** The item actor whose pose a prize takes, or null: none of its own. A weapon's name is its item's here, a sword with
 *  no item actor takes its stand-in's. */
function posedAs(item: string): string | null {
  const plain = plainOf(item).replace(/^Weapon_Range_(Hookshot|Longshot)$/, "Item_$1").replace(/^Weapon_/, "Item_");
  const actor = standInOf(plain)?.from ?? plain;
  return POSED.test(actor) ? actor : null;
}

/** The references a copy of the piece takes so that `item` turns in its own pose: the held-up scene's settings (every
 *  item's are the Slingshot's) and the item's animation. The graph (ASRef) stays the piece's: it is no pack's own file,
 *  so no add can name it. */
export function turnRefs(item: string): { ref: string; from: string }[] {
  const actor = posedAs(item);
  return actor === null ? [] : [{ ref: "ASInfoRef", from: "Item_Range_SlingShot" }, { ref: "AnimationRef", from: actor }];
}

// An item with one pose for both the hand and the ground is posed about its middle: lying, its lower half is in the
// ground. The rest (keys, bottles, shields, rupees and so on) stand on their own place.
const MIDDLE = /^Item_(?:AgonyStone|BombBag_|BulletBag_|DinFire|FaroreWind|NayruLove|Dungeon_(?:BossKey|Map|Compass)$|FairyBless_|Gauntlet_|GlassTruth|Hammer|HeavyBoot|HoverBoot|Hookshot|Longshot|NutBag_|Quiver_|Range_|Scale_|StickBag_|Sword_|Token_Gold|Wallet_|ZeldaLetter)/;

/** How much higher than its placement a lying prize is put, in metres (0: not moved). */
export function lieLift(item: string): number {
  const actor = posedAs(item);
  if (!actor || !MIDDLE.test(actor)) return 0;
  return rangedPrize(actor)?.slingshot ? 0.45 : actor === "Item_Range_Bow" ? 0.5 : 0.35;
}

// The items whose colour or parts are in their ModelInfo's own animation: modelOf hands on the model's name alone, so
// the rupees were green, both spells Din's Fire's red, the Longshot the Hookshot (its long parts hidden) and the small
// Bomb Bag empty. Each is given with the item whose whole ModelInfo is carried, its model's file and project, and its
// frame of the model's colours where it has them (the row says it too).
type Row = Record<string, string | number>;
const coloured = (from: string, model: string, frame: number): readonly [string, Row] =>
  [from, { FmdbName: model, ModelProjectName: model, ModelVariationFmabName: `${model}_Color`, ModelVariationFmabFrame: frame }];
const LONGSHOT = ["Item_Longshot", { FmdbName: "Item_Hookshot_Body", ModelProjectName: "Item_Hookshot" }] as const;
const WHOLE_MODEL: ReadonlyMap<string, readonly [string, Row]> = new Map<string, readonly [string, Row]>([
  ...["Green", "Blue", "Red", "Purple"].map((c, k) => [`TBox_Rupee_${c}`, coloured(`TBox_Rupee_${c}`, "Obj_Rupee", k)] as const),
  ["Item_FaroreWind", coloured("Item_FaroreWind", "Item_DinFire", 1)],
  ["Item_NayruLove", coloured("Item_NayruLove", "Item_DinFire", 2)],
  // (the weapon's own ModelInfo has no such animation)
  ["Item_Longshot", LONGSHOT], ["Weapon_Range_Longshot", LONGSHOT],
  ["Item_BombBag_Small", ["Item_BombBag_Small", { FmdbName: "Item_BombBag_Small", ModelProjectName: "Item_BombBag_Small" }]],
]);

// Heart Piece copies also inherit its large sparkle. Use the small pickup effect
// already used for other drops. Leave SLink (sound) and the turn graph alone.
export function pickupVisuals(item: string) {
  const effect = "Obj_Shield_Deku";
  const add = turnRefs(item), whole = WHOLE_MODEL.get(item);
  if (whole) add.push({ ref: "ModelInfoRef", from: whole[0] });
  const ActorInfo: Row = { ELinkUserName: effect, ...whole?.[1] };
  return { add, ELink: { UserName: effect }, ActorInfo };
}
