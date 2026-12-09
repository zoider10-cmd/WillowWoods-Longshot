// Rechecks a report for Longshot's makers (share/longshot-bug-report-2026-12-08.md part 4): a grant of a name that is
// no item of this game (Item_Wallet_Giant: the wallets are Small, Medium and Large) was read as "no room" and waited,
// tried again with no end, instead of being refused. Made to run on any Longshot (a build of main included) without the
// shelf test's purchases: the grant asked for directly, and a known item's grant beside it as a control.
// within: 90
import { state } from "longshot/game";
import { grant, held } from "longshot/items";
import { note, until, wait, type Step } from "./scn_lib.ts";

const watch = (item: string) => {
  const s: { settled: string | null } = { settled: null };
  return {
    s,
    start: (): Step => ({
      say: `${item} granted`,
      start: () => {
        try {
          grant(item, { count: 1 }).then(
            (v) => { s.settled = `resolved ${JSON.stringify(v)}`; },
            (e) => { s.settled = `rejected ${e}`; },
          );
        } catch (e) { s.settled = `threw ${e}`; }
      },
      done: () => true,
      within: 2,
    }),
  };
};

const giant = watch("Item_Wallet_Giant");
const control = watch("Item_Boomerang");

const steps: Step[] = [
  until("in play", () => state().mode === "play" && !state().loading, 30),
  wait(1),
  control.start(),
  until("the control grant settled", () => control.s.settled !== null, 15),
  note("the control grant", () => ({ settled: control.s.settled, held: held("Item_Boomerang") })),
  giant.start(),
  wait(5),
  note("Item_Wallet_Giant after 5 s", () => giant.s.settled ?? "not settled"),
  wait(15),
  note("Item_Wallet_Giant after 20 s", () => giant.s.settled ?? "not settled"),
];
export default steps;
