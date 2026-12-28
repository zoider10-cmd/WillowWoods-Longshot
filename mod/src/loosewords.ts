import type { Value } from "longshot";
import { itemWords, RUPEES, rupeeWords } from "./checks.ts";
import { progressiveWords } from "./progressivewords.ts";
export { progressiveWords };
import { LOOK_FROM, LOOK_POUCH, PICKUP_BASE, usesSkullScene, skullKeyCount, pickupLabel, pickupModel, rangedPrize, standInOf } from "./drops.ts";
import { pickupVisuals } from "./turns.ts";
import { type KeysPlan, isNamed, keyLabel, keyWords, plainOf } from "./keys.ts";
import { songModel } from "./songs.ts";
import { HELD_LOW } from "./models.ts";
import { PIECE_WORDS, TRIFORCE_ITEM } from "./triforce.ts";

/** The model a Gold Skulltula's prize shows, in either scene: a song's the harp, a stand-in's its real item's (the
 *  Master Sword), a bottle's the bottle (never its pick-up's pouch donor, the piece). */
export const skullModel = (item: string): string => songModel(pickupModel(item));

// Longshot fills a missing GetCaption with the name. The game's second
// page waits for input even when empty, so give it useful text of its own.
const equipment: Readonly<Record<string, readonly [string, string]>> = {
  Item_HeavyBoot: ["Iron Boots", "So heavy, they hold you down on a lake or river floor."],
  Item_HoverBoot: ["Hover Boots", "Glide over a gap for a heartbeat or two."],
  Item_Boomerang: ["Boomerang", "Use it to bring distant items within reach."],
  Item_GlassTruth: ["Lens of Truth", "Use magic to see through illusions."],
  // Owner approved (2026-12-20): Gold Skulltula and Piece of Heart prizes the game names by its actor alone.
  // (The Business Scrub Seed was among them as "Deku Seeds (30)", "Ammunition for the Fairy Slingshot.": it is no
  //  ammunition, it summons a scrub. It is named by checks.ts ITEM_NAMES now, its second line the place's own.)
  Tbox_MagicJar_Large: ["Large Magic Jar", "Refills your magic meter."],
  Obj_Armor_Goron: ["Goron Tunic", "Wear it to stand the heat of a volcano."],
  Obj_Armor_Zora: ["Zora Tunic", "Wear it to breathe underwater."],
};
const dungeon: Readonly<Record<string, string>> = {
  // (the dungeon the first line names, which is seldom the place Link stands in: bug 1080)
  Item_Dungeon_SmallKey: "Each key opens one locked door in that dungeon.",
  Item_Dungeon_BossKey: "Fits the big lock on the boss's door.",
  Item_Dungeon_Map: "Shows the layout of that dungeon's rooms on the map.",
  Item_Dungeon_Compass: "Check the map to find treasure in that dungeon.",
};

type Added = { ref: string; from: string; set?: Record<string, Value> };
/** Fields named by path ("DebugModelScale/X") as the dictionaries they are of. */
function nested(fields: Readonly<Record<string, string | number | boolean>>): Record<string, Value> {
  const out: Record<string, Value> = {};
  for (const [path, v] of Object.entries(fields)) {
    const keys = path.split("/"), last = keys.pop()!;
    (keys.reduce<Record<string, Value>>((o, k) => (o[k] ??= {}) as Record<string, Value>, out))[last] = v;
  }
  return out;
}

// A token with the Boss Key's actor name plays the right scene but loses
// the grant. Use the loose pickup's own grant and the token's hook physics.
// `own`: our own model (models.ts), already at its size, so the ring's scale is left out.
// `taken`: a Gold Skulltula's by touch, as its token; a pot's by the button, as a lying piece.
export function skullSceneDrop(item: string, rings?: KeysPlan["r"], model?: Record<string, string | number | boolean>,
  own?: Record<string, string>, fallback = SKULL_DETAIL, taken: "touch" | "button" = "touch") {
  const count = skullKeyCount(item, rings);
  if (!usesSkullScene(item, rings)) return;
  const add: Added[] = ["LiftableRef", "PhysicsRef", "BlackboardRef"].map(ref => ({ ref, from: PICKUP_BASE }));
  // (how it is taken is its AttentionSender's: the piece's waits for the button, and on a climbable wall the game shows no
  //  prompt for it, so a key item hung there and seemed not to be had (bug 1277). The token's takes it at a touch, with
  //  DefaultAutoGet below; the IsEnableAttention it asks for is in the token's Blackboard, above, on from the start, and
  //  neither tree changes it)
  if (taken === "touch") add.push({ ref: "AttentionSenderRef", from: PICKUP_BASE });
  // The inherited graph turns it (turns.ts), as a lying piece's look.
  const visual = pickupVisuals(item);
  // (an item's whole ModelInfo is added (turns.ts): its size is set in that, for a component both added and changed is
  //  refused, and the seed with it. No such item has a size today, PICKUP_SCALES)
  const size = !own && count !== 1 && model && Object.keys(model).length ? model : null;
  const whole = visual.add.some(a => a.ref === "ModelInfoRef");
  add.push(...visual.add.map(a => (size && a.ref === "ModelInfoRef" ? { ...a, set: nested(size) } : a)));
  return {
    from: LOOK_FROM,
    // Rings and bags carry over the seed's model scale.
    components: { ELink: visual.ELink, ...(own ? { ModelInfo: own } : count !== 1 && model && !whole ? { ModelInfo: model } : {}),
      PouchContent: { ...LOOK_POUCH, DefaultAutoGet: true, ...(own ? HELD_LOW : {}) } },
    rows: { ActorInfo: { ...visual.ActorInfo, ...own }, GameActorInfo: { MainRigidBodyLayer: "SmallObject" } },
    // (its row in the pouch's table stays the piece's, the mark HeartPiece too: marked None, a pot's scene played and its
    //  prize never came. The menu's heart is heartrow.ts's, bug 1041)
    add,
    ...looseWords(item, count, fallback),
  };
}

/** A second page for a prize with no line of its own: a lying piece's, and a Gold Skulltula's (owner approved,
 *  2026-12-20). */
const PIECE_DETAIL = "Look for more prizes where you usually find Pieces of Heart.";
const SKULL_DETAIL = "Other Gold Skulltulas may hold more prizes.";
/** A pot's (bug 600: it said the Skulltulas' line; owner approved, 2026-12-22). */
export const POT_DETAIL = "Other pots may hold more prizes.";

// The Skulltula passes its save flag via the token's blackboard. In the
// piece's death sequence replace only the action that marks it collected.
export function skullDeathTree() {
  return {
    id: "BossSkullDeath", from: "AI/Obj_Heart_Piece.root.ainb",
    add: [{ id: "MarkSkull", class: "OneShotGoldTokenDeadAfter", params: { ExecuteEveryFrame: false } }],
    patch: [{ op: "link" as const, node: 6, link: 0, to: "MarkSkull" }],
  };
}

// "the Goron's Ruby" (a kind's), but never "the Saria's Song" (a person's; bug 591).
const OWNED = /^(?:Zelda|Epona|Saria|Sun|Din|Farore|Nayru|Biggoron|Ruto)'s /;

/** What comes by the handful: "5 Bombchus" where its name says how many, else "some Bombs", and a single one "a Deku Nut"
 *  (bug 1083: "the Bombchus (5)", "the Deku Nut"). */
const HANDFUL = /^(Arrows|Bombs|Bombchus|Deku Nuts|Deku Seeds|Deku Sticks)(?: \((\d+)\))?$/;
/** What a seed can hold several of, though each is one thing (owner approved 2026-12-26). */
const ONE_OF = ["Deku Nut", "Deku Stick", "Deku Shield", "Hylian Shield", "Business Scrub Seed", "Large Magic Jar", "Bottle"];
/** A prize as "You got ..." names it. */
export function gotWords(label: string): string {
  const many = HANDFUL.exec(label);
  if (many) return `${many[2] ?? "some"} ${many[1]}`;
  if (ONE_OF.includes(label)) return `a ${label}`;
  return OWNED.test(label) ? label : `the ${label}`;
}

/** Tokens and hearts: name, what was got, its second line (owner approved, 2026-12-22). */
const COUNTED: Readonly<Record<string, readonly [string, string, string]>> = {
  Item_Token_Gold: ["Gold Skulltula Token", "a Gold Skulltula token", "Take it to the House of Skulltula in Kakariko Village."],
  Obj_Heart_Piece: ["Piece of Heart", "a Piece of Heart", "Four of them make a new Heart Container."],
  Obj_Heart_Container: ["Heart Container", "a Heart Container", "You can take one more heart of damage."],
};

export function looseWords(item: string, count?: number, fallback = PIECE_DETAIL) {
  const progressive = progressiveWords(item);
  if (progressive) return progressive;
  if (item === TRIFORCE_ITEM) return { name: { en: PIECE_WORDS.name }, getMessage: { en: PIECE_WORDS.getMessage }, description: { en: PIECE_WORDS.description } };
  const own = COUNTED[item];
  if (own) return { name: { en: own[0] }, getMessage: { en: `You got ${own[1]}!` }, description: { en: own[2] } };
  const named = isNamed(item);
  const info = equipment[item];
  const value = RUPEES[item];
  if (value) {
    const label = itemWords(item);
    return { name: { en: label }, getMessage: { en: `You got a ${rupeeWords(item)}!` },
      description: { en: `Worth ${value} ${value === 1 ? "rupee" : "rupees"}.` } };
  }
  const label = named ? keyLabel(item) : info?.[0] ?? standInOf(item)?.words ?? pickupLabel(item);
  const detail = named ? dungeon[plainOf(item)] : info?.[1] ?? rangedPrize(item)?.detail;
  const message = named ? keyWords(item, count) : `You got ${gotWords(label)}!`;
  return { name: { en: label }, getMessage: { en: message },
    description: { en: detail ?? fallback } };
}
