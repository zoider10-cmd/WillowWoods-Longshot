// Prints a seed's dungeon doors and settings that matter for a loop check (no game run): makeSeed with the mod's fixed
// settings and the seed number, at a placement, from the mod's local data. Game data is read, nothing written.
//   node --experimental-transform-types mod/tools/seed_doors.ts <seed> [placement]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeSeed } from "../../pipeline/src/seed.ts";
import { doorsSeed, optionsText } from "../src/pipe.ts";
import { cutSettings } from "../src/fixed.ts";
import { withVariants, readVariantText } from "../src/rulefiles.ts";
const HERE = dirname(fileURLToPath(import.meta.url)), M = join(HERE, "..");
const seed = Number(process.argv[2]), placement = Number(process.argv[3] ?? 65);
const world = JSON.parse(readFileSync(join(M, "test", "local", "world.json"), "utf-8"));
const tables = JSON.parse(readFileSync(join(M, "data", "tables.json"), "utf-8"));
const fam = placement >= 65 ? 65 : 64;
const rules = withVariants(fam, JSON.parse(readFileSync(join(M, "data", `rules${fam}.json`), "utf-8")),
  (p: string) => JSON.parse(readVariantText((q) => readFileSync(join(M, q), "utf-8"), p)));
const s = cutSettings(placement);
const out = makeSeed(optionsText(s), world, { ...tables, rules: { ...tables.rules, ...rules } }, { seed, crlf: false, placement });
if (out.outcome !== "made") { console.log("not made:", out.outcome, out.message ?? ""); process.exit(1); }
const ds = doorsSeed(out, tables.consts);
console.log("songs:", s.rando_songs, "open door:", s.rando_open_door, "entrances:", s.rando_entrances, "mix:", s.rando_entrances_mix);
for (const [door, behind] of ds.behind) if (door !== behind) console.log(`door ${door} -> ${behind}`);
for (const [room, boss] of ds.fights) if (room !== boss) console.log(`boss room ${room} -> ${boss}`);
