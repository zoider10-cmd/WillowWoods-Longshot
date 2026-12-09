// The magic meter follows the count of Gifts of Doubled Magic held (src/magic.ts meterFor, bug 254: double magic with
// one gift, the game having worked the meter out again at another item's add). One gift held, the meter set to the
// doubled 480 by hand: cut back to 240. A second gift granted: 480.
// skip: the pouch holds one Gift of Doubled Magic, so a second grant is never counted (bug 276, 2026-12-09): scn_magic-two gets two from checks
// within: 120
import { flags, state } from "longshot/game";
import { grant, held } from "longshot/items";
import { note, until, wait, type Step } from "./scn_lib.ts";

const DOUBLE = "Item_FairyBless_MPDouble", MAX = "PlayerStatus.MPMax";
let err: string | null = null;
const give = (say: string): Step => ({ say, start: () => { grant(DOUBLE, { count: 1 }).catch((e: unknown) => { err = `${e}`; }); },
  done: () => err ?? true, within: 3 });

const steps: Step[] = [
  until("in play", () => state().mode === "play" && !state().loading, 30),
  wait(1),
  note("magic seed (magic held at the start)", () => held(DOUBLE)),
  note("meter at the start", () => flags.get(MAX)),
  { say: "the meter given (first meter), as one gift's", start: () => { flags.set(MAX, 240); }, done: () => true, within: 2 },
  give("a Doubled Magic granted"),
  until("one held", () => (held(DOUBLE) ?? 0) >= 1, 15),
  note("held", () => held(DOUBLE)),
  until("the meter the first one, 240", () => flags.get(MAX) === 240, 5),
  { say: "the meter worked out again to 480 (as the game did)", start: () => { flags.set(MAX, 480); }, done: () => true, within: 2 },
  until("cut back to 240", () => flags.get(MAX) === 240, 5),
  give("a second Doubled Magic granted"),
  wait(3),
  note("held after the second", () => held(DOUBLE)),
  until("the doubled meter, 480", () => flags.get(MAX) === 480, 8),
];
export default steps;
