// How many declarations the Longshot running takes from this mod (plan.ts declarationLimit). A module of its own, read by
// the entry (whether a seed fits) and by the content module (what it declares), so that the two cannot go by different
// ones; plan.ts itself reads nothing of the game. Longshot runs the content module again after an update of its own
// (loader/stage.rs plan_stamp), so the cap is always the running one's. A seed that fitted 1,024 fits 4,096 whole: the
// module declares the same for it on either.

import { version } from "longshot";
import { declarationLimit } from "./plan.ts";

export const DECLARATIONS_MOST = declarationLimit(version.longshot);
