// Bug 291: out of a dungeon into Zora's Fountain, and the screen stays black with Link frozen until the game is quit.
//
// A way out names the map for each age and ONE arrival point for both. What brings the picture back is its arrival scene
// (NextEventName), and the game's flow for leaving (Dm_SY_BancChangeGo) asks for that scene with a starter: the actor of
// the arrival's map named like the point (EventStarterName = NextStartPos), which is the door there. With no such actor
// the scene never plays. The scenes themselves ask for nothing (a camera move beside Link, for either age). In the game
// 2026-12-25: black for the adult out of Jabu-Jabu's mouth (his map has no such door), for the child out of the Ice Cavern
// (nor has the child's), and for the child out of a mouth never opened (the door is there only under JabJabOpenedMouth:
// a journey into the belly by Go there); good as soon as that flag was set, with nothing else changed.
//
// So each map gets the starters it lacks: the same kind of actor, bare, as the game's own at the last battle's field
// (FinalBattleField_Entrance: no area, no way out, no map icon), so it can send nobody anywhere.
//
// The child's at the mouth is there only until Jabu-Jabu is fed (GaveFishToJabJab), not until his mouth's own flag. The
// swallow sets the fish's flag alone, and he sets the mouth's himself, the fish's being on, as Link stands before him: so at
// the first way out after a swallow the game's door comes a moment after Link, and its scene waits for it (good in the game
// without ours; the save made in the belly had 1 and 0). Kept by the mouth's flag ours would start that scene first and be
// taken away in the middle of it. With the fish's off he never opens his mouth, so the game's door cannot come. (The mouth's
// flag on and the fish's off is no game's: a seed's starting flags have both. There both would stand.) No actor of this
// kind has a condition in the game's files: that it works on one is for a run to show; mouthlog.ts says both flags in the log.
//
// The points a map lacks are added too, copies of its own at the door to Zora's Domain, which both ages' maps have, so that
// the arrival is asked as every good one is (alone they did not help: played 2026-12-25).
//
// The game asks by the age Link has as he leaves; the right age finds the point and the door he always had. A dungeon
// moved behind one of the two doors leaves by the same names (doors.ts entranceChanges), so nothing hangs on the seed:
// the patches are every seed's. Of the game's 322 ways out by age ten more lack both, each only for an age that never
// stands there (mod/tools/test_door_landings.py WAYS_NOT_WALKED goes over them all).

/** The game's start points, {map: {name: {Rot, Trans}}} */
export const STARTS = "Banc/BancBasedResource/StartPos.byml.zs";
/** The table's patch, and one for each age's map */
export const WAYS_OUT_DECLARATIONS = 3;
/** The point both ages' maps have */
const DOMAIN = "ZoraFountain_FromZoraDomain";
/** The points a map of the fountain lacks */
const LACKS: readonly (readonly [string, readonly string[]])[] = [
  ["ZoraFountain_Adult", ["ZoraFountain_FromInsideJabuJabuBelly"]],
  ["ZoraFountain_Child", ["ZoraFountain_FromIceCavern", "ZoraFountain_FromIceCavern_Backdoor", "ZoraFountain_FromIceCavern_Backdoor_Air"]],
];

const STARTER = "FieldAndDungeonEntranceEventRequestActor";
type At = readonly [number, number, number];
/** Over the door to Zora's Domain, and over the water before the mouth: 5 m above where Link stands, as the last battle's is */
const BY_DOMAIN: At = [-11, 106.6, -24.5], BY_MOUTH: At = [11, 108, -24.5];
/** The starters a map lacks: the hash (ours, in no file of the game's), the point's name, where, and the flag that takes it away */
const STARTERS: readonly (readonly [string, readonly (readonly [string, string, At, string?])[]])[] = [
  ["ZoraFountain_Adult", [["0x52414e442910a001", "ZoraFountain_FromInsideJabuJabuBelly", BY_DOMAIN]]],
  // (the back door's air point is asked with the same starter as its other)
  ["ZoraFountain_Child", [["0x52414e442910c001", "ZoraFountain_FromIceCavern", BY_DOMAIN],
    ["0x52414e442910c002", "ZoraFountain_FromIceCavern_Backdoor", BY_DOMAIN],
    ["0x52414e442910c003", "ZoraFountain_FromInsideJabuJabuBelly", BY_MOUTH, "GaveFishToJabJab"]]],
];

/** The patches: the table's points (an `add` of a key it has already would be left out by Longshot, and the game's own
 *  point kept), then each map's starters. */
export function waysOutPatches() {
  return [
    { target: STARTS, description: "Willow Woods: a way out into Zora's Fountain for either age (bug 291)",
      ops: LACKS.flatMap(([map, names]) => names.map((name) => ({ op: "add" as const, path: `${map}/${name}`, from: `${map}/${DOMAIN}` }))) },
    ...STARTERS.map(([map, list]) => ({ target: `Banc/ZoraFountain/${map}_Dynamic.bcett.byml.zs`, description: `Willow Woods: what starts the arrival scenes of ${map} (bug 291)`,
      placements: list.map(([hash, name, at, unless]) => ({ op: "add" as const, hash,
        value: { Gyaml: STARTER, Name: name, Translate: [...at], SRTHash: parseInt(hash.slice(-8), 16), Dynamic: { IsNoDisplayMapIcon: true },
          ...(unless ? { Presence: { FlagName: unless, IsCheckLazy: false, IsNegation: true } } : {}) } })) })),
  ];
}
