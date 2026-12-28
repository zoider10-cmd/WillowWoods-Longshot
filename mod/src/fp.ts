// What a seed is made from besides the settings: the game build and this PC's data (data/version.json, written by
// tools/make_local.ts). A plan made from other ones may not fit the game: the content module declares none of it and
// the entry plays none of it, and tells the player. (Each chest and the flag list are also read back after a restart.)

import { version } from "longshot";
import DATA_VERSION from "../data/version.json" with { type: "json" };
import { fnv1a } from "./fixed.ts";

export const FP: string = fnv1a(`${version.gameBuild}|${JSON.stringify(DATA_VERSION)}`);

/**
 * What a seed is made from, in one log line (search the log for "seed source:"): the kept world's hash, the data's
 * versions, the game build, the placement and the mod's version. The Seed ID carries none of these: two PCs make the
 * same seed from the same Seed ID only when their lines are the same from "world" to "placement". `world`: null when
 * no world is kept (the stand-in maker).
 */
export function seedSource(seed: number, world: string | null, placement: number, mod: string): string {
  const d = DATA_VERSION as Record<string, unknown> | null;
  const data = d && typeof d === "object" ? Object.keys(d).sort().map((k) => `${k} ${String(d[k])}`).join(" ") : "none";
  return `seed source: seed ${seed}, world ${world ?? "none"}, data ${data}, game ${version.gameBuild}, placement ${placement}, mod ${mod}, check ${FP}`;
}

/** The Seed tab's line two players compare (DRAFT wording): the kept world's hash, and FP (the game build and the data). */
export const DATA_CHECK_LABEL = "Game data check";
export const dataCheckLine = (world: string | null): string => `${DATA_CHECK_LABEL} — world ${world ?? "none"} · data ${FP}`;
