// Bug 631: a Business Scrub that sells a shield never leaves the game waiting. Every scrub's sale ends in the game's get
// scene (Dm_SY_GetInEvent, the entry GetInEvent_NotTurn_2DShop), which has a part for shields alone
// (DekuShield_GetAndEquipCheck): the shield goes in the bag (Event442), a worn Hylian Shield ends the part (Event514), so
// does a worn "Item_Shield_Mirror" (Event537: a name the worn Mirror Shield does not have), and then Event509 asks for a
// worn Deku Shield, waits a frame (Event513) and asks again, for ever. An adult with no shield, or with the Mirror
// Shield, never gets out, whatever shield he bought; nor a child with none who bought another than the Deku Shield (the
// game's own Dream scrubs sell a Hylian Shield), or whose Deku Shield the game does not put on his arm.
//
// So whoever comes to the wait waits once, two seconds, and the scene goes on as after any sale. The wait is made for a
// child's first Deku Shield, which the game puts on his arm by itself: the two seconds are for that, since a later step
// of the scene (Event421) changes the worn shield's state. How long the game takes for it is not known from its files.
//
// Put before Event513 and not before Event509: a shield already worn that ends the part ends it at once, as before, and
// only Event509's "no" leads to the wait, so nothing comes to it past the check.
//
// For every seed, whatever its Scrubs setting: the game's own scrubs end in the same scene (the ones that grow from a
// Business Scrub Seed too). Only scrubs' sales come to the shields' part (read in all the game's flows).
import type { Flow } from "./evflread.ts";
import { RACE_ON, modWord } from "./race.ts";

export const SHIELD_FLOW = "Event/EventFlow/Dm_SY_GetInEvent.bfevfl.zs";
/** The flow patch */
export const SHIELD_DECLARATIONS = 1;
/** The game's own one-frame wait that leads back to the question */
const WAIT = "Event513";
/** Two seconds, in the scene's frames */
const ONCE = 60;

/** The patch. (A check's `then` must be there when it is added: the wait first.) */
export function shieldPatch() {
  return { target: SHIELD_FLOW, description: "Willow Woods: a scrub's shield is not waited for on Link's arm for ever (bug 631)",
    flow: [
      // (no next step: the shields' part ends, as with a shield worn)
      { op: "action" as const, id: "ShieldWait", actor: "EventSystemActor", action: "EventWait", params: { Frames: ONCE, IsWaitEnd: true } },
      { op: "branch" as const, id: "ShieldOnce", before: WAIT, flag: `:${RACE_ON}`, then: "ShieldWait" },
    ] };
}

/** The patch's steps the served scene lacks or has otherwise, by id; none: it is served as made. */
export function shieldMissing(f: Flow, mod: string): string[] {
  const own = (id: string): string => `${mod}.${id}`;
  return shieldPatch().flow.filter((op) => {
    const e = f.byName.get(own(op.id));
    if (op.op === "branch") return e?.does !== "EventQueryIsGameDataBool" || e.params?.GameDataName !== `${modWord(mod)}.${op.flag.slice(1)}` ||
      e.cases.get(0) !== own(op.then) || e.cases.get(1) !== op.before;
    return e?.does !== op.action || Object.entries(op.params).some(([k, v]) => e.params?.[k] !== v) || e.next !== null;
  }).map((op) => op.id);
}
