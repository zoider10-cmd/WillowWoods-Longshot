// What a seed is made from besides the settings: the game build and this PC's data (data/version.json, written by
// tools/make_local.ts). A plan made from other ones may not fit the game: the content module declares none of it and
// the entry plays none of it, and tells the player. (Each chest and the flag list are also read back after a restart.)

import { version } from "longshot";
import DATA_VERSION from "../data/version.json" with { type: "json" };
import { fnv1a } from "./fixed.ts";

export const FP: string = fnv1a(`${version.gameBuild}|${JSON.stringify(DATA_VERSION)}`);
