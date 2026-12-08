// The free Scarecrow's Song is Link's (bug 229, a9a0354f): the seed's flags carry the song's two flags, which the
// Willow Woods mod sets in any save as it loads.
// needs: rando_free_scarecrow=1
import { expect, flag, wait, type Step } from "./scn_lib.ts";

const steps: Step[] = [
  wait(4),
  expect("IsGet.Item_Melody_ScarecrowSong is 1 (the song list shows it)", () => flag("IsGet.Item_Melody_ScarecrowSong") === 1),
  expect("HavePlayedGetEvent.Item_Melody_ScarecrowSong is 1", () => flag("HavePlayedGetEvent.Item_Melody_ScarecrowSong") === 1),
];
export default steps;
