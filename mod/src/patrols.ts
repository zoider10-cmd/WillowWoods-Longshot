// Only patrol perception components. Guards keep their schedules and dialogue.
// These member paths are shared by multiple packs. Patch once per member so
// load order cannot bring back an unchanged copy from a different pack.
const castle = ["010", "013", "016", "019", "023"].map(id => "Npc_Hylia_Soldier_" + id + "_Child");
const normal = "Npc_Gerudo_W_Normal_SecurityGuard";
const fortress = ["001", "005", "008", "011", "017", "018"].map(id => "Npc_Gerudo_" + id)
  .concat([normal, normal + "_far", "Npc_Gerudo_GEN_Friend"]);

// Gerudo guards also check custom sight. Child records inherit some
// distances. Only set fields actually present on each record.
const distances: [string, string[]][] = [
  ["", ["Dark/Find"]],
  ["_TrainingEntrance", []],
  ["_SpotTurn1", ["Dark/Alert", "Dark/Find"]],
  ["_Long", []],
  ["_InDark", ["Light/Alert", "PlayerRidingHorse/Alert", "PlayerRidingHorse/Find"]],
];
const fields = ["Dark", "Light", "PlayerRidingHorse"].flatMap(mode => [mode + "/Alert", mode + "/Find"]);

export function patrolPatches(settings: Readonly<Record<string, number | string>>) {
  const description = "Willow Woods: patrols let Link pass";
  const receivers = [
    ...(settings.rando_castle_guards === 1 ? castle : []),
    ...(settings.rando_gerudo_guards === 1 ? fortress : []),
  ].map(id => ({
    target: "Component/PerceptionReceiverParam/" + id + ".game__component__PerceptionReceiverParam.bgyml",
    description,
    ops: [{ op: "set" as const, path: "IsEnabledByDefault", value: false }],
  }));
  const sight = settings.rando_gerudo_guards === 1 ? distances.map(([suffix, inherited]) => ({
    target: "GameParameter/SecurityGuardParam/" + normal + suffix + ".game__npc__SecurityGuardParam.bgyml",
    description,
    ops: fields.filter(field => !inherited.includes(field)).map(field => ({
      op: "set" as const, path: "AlertMode/CustomLOSAreaParam/" + field + "/HorizontalDistance", value: 0.001,
    })),
  })) : [];
  return [...receivers, ...sight];
}
