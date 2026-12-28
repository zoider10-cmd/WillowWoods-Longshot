// Stage D: Ganon's bridge (rando_ganon_bridge 0 as the game has it, 1 Open, 2 after N medallions; rando_bridge_medallions
// 0-5 for 6-1 needed, Willow Woods's 0-3 for 6-3 extended). Custom only; every named preset keeps 0. Wording approved 2026-12-20.
//
// What makes the bridge in the remake (the game's files, read on this PC 2026-12-20, names only):
//   - the bridge is the actor Obj_GanonCastle_Bridge_A_01 (GanonCastle_Static, no condition of its own in the map). The
//     logic module GanonCastle_Level_Field_00_Prefab_14ba makes it from one input: HavePlayedEvent.GanonCastle_Adult_Field_
//     Rainbow (a saved Bool, hash 0x55c35e21). The same module asks for the rainbow scene (Defeat_Ganon's entry
//     GanonCastle_Adult_Field_Rainbow) while Link is in both of two areas at the castle's edge, which are there while
//     Defeat_Ganon_IsAfter_Ready_Exp is true and Defeat_Ganon_IsAfter_Step01_Exp is not ("after" is strictly after; every
//     link of the module followed 2026-12-23). It asks neither for medallions nor whether the scene was played. The second
//     formula is read by nothing else in the game's flows, logic, maps or actors, and nothing waits for Step02.
//   - Step_Defeat_Ganon: NotReady, Ready, Step01 ... Step09, Complete. Zelda's Light Arrows scene (the flow AllSage, entry
//     Market_Adult_Field_GetArrowLight, step 1) sets Step01, and nothing else in the flows does; the rainbow scene sets the
//     played flag and Step02; the castle's trials and fights set Step03 on by name.
//   - What that scene waits for (read 2026-12-25, every link; seen in the game the same day with Shadow and Spirit alone, to the bridge): the logic module Market_Adult_Prefab_c668
//     asks for it in the Temple of Time while the quest AllSage stands at Step02, neither before nor after. Step02 is set by the
//     entry SageRoom_AllSage_LastSage alone (step 11), whose steps 12 and 13 ask HavePlayedEvent.Dm_Awake_Spirit and
//     Dm_Awake_Shadow, no third; it is played in the way out of the Shadow and the Spirit Temple only
//     (Dm_SY_BancChange_EscapeDungeon steps 107, 116). So TWO temples, Shadow and Spirit, not five. Forest, Fire and Water are
//     asked by the Nocturne's scene (the formula SageOfShadow_BurningEventShouldPlayed), which nobody needs whose Nocturne is
//     shuffled.
//   - The first port (willow-woods-fixes steps.ts) set the played flag and the quest at Step01 by memory: the bridge came
//     (the owner, 12-07). WW's host set Ready alone: no scene, Link fell.
// So here, with no enum write on plain 4.2 and no game file changed:
//   - Open: a new game starts with the played flag set (flags.ts startBools): the bridge is there from the start, and the
//     rainbow scene, already played, is never asked for.
//   - N medallions: Defeat_Ganon_IsAfter_Step01_Exp is made to ask for Ready (flags.ts formulaSets, the flag list's typed
//     patch, as the mask trade and the Bombchu formula), so the scene's areas never are and Zelda's Step01 no longer brings
//     the game's own scene: the bridge is held back. Once Link holds N medallions this file sets the played flag (flags.set
//     on a Bool, allowed on 4.2): the bridge is made at the field's next load. Pure but for `startBridge`.
//   - Bug 672: that formula asked for Step02 before, and the scene came with no medallion. A seed kept from then is served
//     the new formula (flags.ts servedSteps), and a bridge that scene raised in its save goes again (bridgeTooSoon).

import { flags, state, update } from "longshot/game";
import { held } from "longshot/items";
import log from "longshot/log";

import { GANON_QUEST, RAINBOW } from "./flags.ts";
import { BRIDGE_MEDALLIONS, bridgeMode, medallionsNeeded } from "./fixed.ts";
import { MEDALLIONS } from "./rules.ts";
import { seedUpdate } from "./seedplay.ts";
export { RAINBOW };

export { MEDALLIONS };
const EVERY = 30;   // (frames between two looks)

/** How many of the six medallions Link holds. */
export function medallionsHeld(have: (item: string) => number | null): number {
  return MEDALLIONS.filter((m) => (have(m) ?? 0) > 0).length;
}

/** What one look does (pure, for the tests): whether to set the played flag now. Only by medallions, only once N are held,
 *  only while the flag is known and not set. */
export function bridgeLook(mode: number, need: number, count: number, played: number | null): boolean {
  return mode === BRIDGE_MEDALLIONS && count >= need && played === 0;
}

/** The step the game's rainbow scene leaves the quest at. Nothing else sets it, and the castle's inside sets Step03 as Link
 *  first sees the tower's barrier, by its first room: at Step02 the scene has played and he has not got further in than that. */
const SCENE_STEP = "Step02";
/** Whether the bridge is there only because the game's own scene played before N medallions were held (bug 672; pure, for
 *  the tests), and may go: all six medallions read (`have`: each one's count, null not known now), and Link neither at
 *  the castle nor in it, so never on the bridge or behind it. */
export function bridgeTooSoon(mode: number, need: number, have: readonly (number | null)[], played: number | null, quest: string | null, map: string | null): boolean {
  return mode === BRIDGE_MEDALLIONS && played === 1 && quest === SCENE_STEP && have.every((n) => n !== null) &&
    have.filter((n) => n! > 0).length < need && !!map && !map.includes("GanonCastle") && map !== "FinalBattleField";
}

let frame = EVERY - 7;   // (its first look on the 7th frame, one of its own: midoway.ts startMidoWay)
let said = -1;

function step(mode: number, need: number): void {
  if (++frame % EVERY) return;
  const st = state();
  if (st.mode !== "play" || st.loading) return;
  let count: number;
  try { count = medallionsHeld(held); } catch { return; }
  if (count !== said) { said = count; log.info(`ganon bridge: Link holds ${count} of the ${need} medallions it needs`); }
  let played: number | null;
  try { played = flags.has(RAINBOW) ? (flags.get(RAINBOW) ? 1 : 0) : null; } catch { return; }
  if (played === 1 && count < need) {
    try {
      if (bridgeTooSoon(mode, need, MEDALLIONS.map((m) => held(m)), played, flags.enumValue(GANON_QUEST), st.map ?? null) && flags.set(RAINBOW, 0))
        log.info(`ganon bridge: the game's own scene raised it with ${count} of ${need} medallions held: ${RAINBOW} taken back, the bridge waits for them`);
    } catch { /* (next look) */ }
    return;
  }
  if (!bridgeLook(mode, need, count, played)) return;
  try { if (flags.set(RAINBOW, 1)) log.info(`ganon bridge: ${RAINBOW} set (${count} medallions held): the bridge comes at the field's next load`); }
  catch { /* (next look) */ }
}

let started = false;
/** Starts it for a seed whose bridge waits on medallions (once a session). Open needs nothing at run time. */
export function startBridge(s: Readonly<Record<string, number | string>>): void {
  const mode = bridgeMode(s);
  if (started || mode !== BRIDGE_MEDALLIONS) return;
  started = true;
  const need = medallionsNeeded(s);
  seedUpdate.on(() => step(mode, need));
  log.info(`ganon bridge: it comes once Link holds ${need} medallion${need === 1 ? "" : "s"}`);
}
