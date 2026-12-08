// A scene the seed passes over inside another (tools/rando/rando_seed.py SCENE_VOICED, SCENE_NESTED: an EventTransition
// step led past) is never marked played, and a map's logic may wait for it: Saria's bridge trigger in Kokiri Forest is
// taken away only once HavePlayedEvent.Dm_Kokiri_0150 (her goodbye, cut since 2c8928d3) is set
// (Logic/KokiriForest_Child_Level_All_02_ddcd), so her gift's scene played again on every way into the forest and sent
// Link back to Hyrule Field (the owner, 2026-12-08, the Goron Bracelet at her gift: "stops me from entering kokiri
// forest ... it keeps triggering"; bug 253). Here a cut scene is marked played once what its flow does next is done (a
// scene the game marks played itself, a flag, a quest's step: MARKS). This also mends a save already caught. Through Longshot's mod API (by the
// MagicBeanDev team and Longshot's contributors): flags by name.

import { flags, state, update } from "longshot/game";
import log from "longshot/log";

/** A scene passed over and what its flow does right after it (or before, with nothing between that can fail): a flag
 *  set (`after`), or a quest (`quest`, its Step_<quest> flag) moved to `step` (`steps`: its order, RSDB Challenge). Once
 *  that is so, the scene is marked played. Each is a scene some map's logic waits on (logic.py --find HavePlayedEvent). */
export interface Mark { cut: string; after?: string; quest?: string; step?: string; steps?: readonly string[] }

export const MARKS: readonly Mark[] = [
  // (Goto_HyruleCastle, KokiriForest_ArriveLostWood: her goodbye, then her gift; the bridge trigger, bug 253)
  { cut: "Dm_Kokiri_0150", after: "HavePlayedEvent.Dm_Kokiri_0155" },
  // (Dm_Kokiri_0045, after the Deku Tree: Link's house door, his bed and the forest's areas wait on it, or the sword)
  { cut: "Dm_Kokiri_0050", after: "Dm_Kokiri_0050_After_Near_End" },
  // (DoorOfTime_DiscoverySword: the flag is set just before it; the Temple of Time's area made after it)
  { cut: "Dm_TimeTemple_0020", after: "Market_Child_TimeTemple_DeleteLightShaft_FirstTime_00" },
  // (SageOfWater: Ruto's thanks, then Dm_WaterTemple_0015, which plays)
  { cut: "Dm_WaterTemple_0010", after: "HavePlayedEvent.Dm_WaterTemple_0015" },
  // (the owl's last scene in Hyrule Field: the quest to Step02 after it; its trigger is taken away on both)
  { cut: "Dm_HrlField_0010", quest: "Goto_HyruleCastle", step: "Step02",
    steps: ["Ready", "Step01", "Step02", "Step02_01", "Step03", "Step03_01", "Step03_02", "Step04"] },
  // (the Chamber of Sages: AllSage to Step02 after it)
  { cut: "Dm_SageRoom_0010", quest: "AllSage", step: "Step02",
    steps: ["Ready", "Step01", "Step01_00", "Step01_00_01", "Step01_00_02", "Step01_00_03", "Step01_01", "Step01_02", "Step02"] },
  // (Darunia's room: the Fire quest to DarniaRoomKokiriTalk after it; Goron City's trigger is taken away on it)
  { cut: "Dm_Goron_0020", quest: "Get_StoneOfFire", step: "DarniaRoomKokiriTalk",
    steps: ["Ready", "KakarikoVillageNpc", "KakarikoVillageLetter", "DeathMtTrailIn", "DeathMtTrailNpc", "GoronCityIn",
      "GoronCityDarniaroomNpcTalk01", "GoronCityDarniaroomOpen", "GoronCityDarniaTalk", "DarniaRoomKokiriTalk",
      "KokiriForestNPCTalk", "KokiriForestFire", "KokiriForestIn", "SariaMelodyGet", "SariaMelodyPlay", "DodongoCavernOpne",
      "DungeonStart", "BossBattle", "EscapeDungeon"] },
  // (the Colossus: SageOfSpirit to Step07 after it)
  { cut: "Dm_DesertColossus_0030", quest: "SageOfSpirit", step: "Step07",
    steps: ["Ready", "Step01", "Step02", "Step03", "Step04", "Step05", "Step05_01", "Step05_02", "Step05_03", "Step06",
      "Step07", "Step07_pre00", "Step07_00", "Step08", "Step08_01", "Step09", "Step09_01", "Step10"] },
];

/** Whether a quest's step `now` is `step` or past it ("Complete" is past every step; unknown is not). */
export function atOrPast(now: string | null, step: string, steps: readonly string[]): boolean {
  if (now === "Complete") return true;
  const at = now === null ? -1 : steps.indexOf(now), want = steps.indexOf(step);
  return at >= 0 && want >= 0 && at >= want;
}

/** The cut scenes to mark played now: not played, and what follows them so. played: a scene's played flag (null:
 *  unknown); isSet: a flag; questStep: a quest's step name. */
export function dueMarks(played: (scene: string) => boolean | null, isSet: (flag: string) => boolean | null = () => null,
                         questStep: (quest: string) => string | null = () => null): string[] {
  return MARKS.filter((m) => {
    if (played(m.cut) !== false) return false;
    if (m.after) return (m.after.startsWith("HavePlayedEvent.") ? played(m.after.slice(16)) : isSet(m.after)) === true;
    return !!(m.quest && m.step && m.steps && atOrPast(questStep(m.quest), m.step, m.steps));
  }).map((m) => m.cut);
}

let frame = 0;

function step(): void {
  if (++frame % 60) return;   // (once a second)
  let st;
  try { st = state(); } catch { return; }
  if (st.mode !== "play" || st.loading) return;
  const isSet = (name: string): boolean | null => {
    try { return flags.has(name) ? flags.get(name) !== 0 : null; } catch { return null; }
  };
  const played = (scene: string) => isSet(`HavePlayedEvent.${scene}`);
  const questStep = (quest: string): string | null => { try { return flags.enumValue(`Step_${quest}`); } catch { return null; } };
  for (const cut of dueMarks(played, isSet, questStep)) {
    try {
      flags.set(`HavePlayedEvent.${cut}`, 1);
      log.info(`played: ${cut} marked played (passed over; the scene after it played)`);
    } catch { /* (again next second) */ }
  }
}

/** Starts it. */
export function startPlayed(): void {
  update.on(step);
  log.info("played: a scene passed over is marked played with the scene after it");
}
