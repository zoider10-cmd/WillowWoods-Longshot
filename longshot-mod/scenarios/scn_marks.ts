// The mod's flag mends, each set wrong by hand and put right within seconds: a magic arrow's got flag with no such arrow
// held is put out (src/arrows.ts, bug 252), Saria's goodbye is marked played once her gift's scene is (src/played.ts,
// bug 253), and the area Link is in reads visited (src/visited.ts, bug 251: its minimap shows).
// within: 90
import { flags, state } from "longshot/game";
import { held } from "longshot/items";
import { note, shot, until, wait, type Step } from "./scn_lib.ts";
import { locationOf } from "./src/visited.ts";
import player from "longshot/player";

const ICE = "IsGet.Pouch_Range_BowAndArrow_Ice", GOODBYE = "HavePlayedEvent.Dm_Kokiri_0150", GIFT = "HavePlayedEvent.Dm_Kokiri_0155";
let visit = "";
const set = (say: string, f: () => void): Step => ({ say, start: f, done: () => true, within: 2 });

const steps: Step[] = [
  until("in play", () => state().mode === "play" && !state().loading, 30),
  wait(2),
  note("map", () => state().map),
  note("Ice Arrows held", () => held("Item_Arrow_Ice")),
  note("Ice Arrows' got flag at the start", () => flags.get(ICE)),
  set("Ice Arrows' got flag set by hand", () => flags.set(ICE, 1)),
  until("Ice Arrows' got flag put out", () => flags.get(ICE) === 0, 5),
  set("the gift's scene played, the goodbye not", () => { flags.set(GOODBYE, 0); flags.set(GIFT, 1); }),
  until("the goodbye marked played", () => flags.get(GOODBYE) !== 0, 5),
  note("the owl's quest", () => flags.enumValue("Step_Goto_HyruleCastle")),
  note("the Fire quest", () => flags.enumValue("Step_Get_StoneOfFire")),
  set("the owl's last scene marked not played", () => flags.set("HavePlayedEvent.Dm_HrlField_0010", 0)),
  wait(2.5),
  note("the owl's last scene played (1 once the quest is at Step02 or past)", () => flags.get("HavePlayedEvent.Dm_HrlField_0010")),
  note("area flag", () => {
    const p = player.state()?.position;
    visit = `IsVisitLocation.${locationOf(state().map, p?.x ?? null, p?.z ?? null)}`;
    return visit;
  }),
  until("the area Link is in is marked visited", () => flags.get(visit) !== 0, 5),
  shot("after"),
];
export default steps;
