// Node only. Inspect the accepted fill before the tracker rewrites the rules.
// Import this fixture before loading place.ts or seed.ts in the test process.
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { cutSettings, excludedGifts, NEW_PLACEMENT } from "../../mod/src/fixed.ts";
import { withVariants } from "../../mod/src/rulefiles.ts";
import type { WorldInputs } from "../../pipeline/src/front.ts";
import type { Prepared } from "../../place/src/prep.ts";
import type { PlaceResult } from "../../place/src/place.ts";
import type { Made, Consts } from "../src/needs.ts";
import type { World } from "../src/rules.ts";
import type { Placed } from "../src/sweep.ts";
import type { TrackerOutput } from "../../hints/src/tracker.ts";

type Sweep = { world: World; list: Placed[]; ids: string[] };
type Facts = { originalPrices: number[]; w: WorldInputs; prep: Prepared; made: Made; placed: PlaceResult; raw: Consts; tr: TrackerOutput };
const source = (p: string) => new URL("../../" + p, import.meta.url);
const probes = new Map([
  [source("hints/src/hints.ts").href, ["  rng.shuffle(ls);", "observed = { held, hints, empty };"]],
  [source("logic/src/needs.ts").href, ['point("late", needs);', 'observed = needs;']],
  [source("place/src/place.ts").href, ["const c = collect(sw.world, placedList, false);",
    'observed = { world: sw.world, list: placedList, ids: [...fixedPlaced.map(() => ""), ...placed.keys()] };']],
  [source("pipeline/src/seed.ts").href, ["const spheres = placed.spheres;",
    "observed = { made, prep, placed, w, raw, tr, originalPrices: shelfPriceList.map(p => p.price) };"]],
]);
const hooks = registerHooks({
  load(url, context, nextLoad) {
    const pair = probes.get(url);
    if (!pair) return nextLoad(url, context);
    const [anchor, probe] = pair;
    let code = readFileSync(new URL(url), "utf8");
    if (url === source("logic/src/needs.ts").href) {
      // Fixed boss containers have route rules but never become tracker checks.
      // Capture their final rules before makeNeeds intentionally discards them.
      const cleanup = "for (const id of virtual.keys()) needs.delete(id);";
      if (code.split(cleanup).length !== 2) throw new Error("Update stone observation point");
      code = "export let stoneRoutes, observedAdultRoutes;\n" + code.replace(cleanup,
        "observedAdultRoutes = Object.fromEntries([...dungeonTable].filter(([,e]) => e[3]).map(([h,e]) => [h,e[3]]));\n" +
        "stoneRoutes = new Map([...stoneBosses].map(([d,id]) => [d,needs.get(id)]));\n" + cleanup);
    }
    if (code.split(anchor).length !== 2) throw new Error("Update observation point in " + url);
    return { shortCircuit: true, format: "module-typescript",
      source: "export let observed;\n" + code.replace(anchor, anchor + "\n" + probe) };
  },
});
const pipeline = await import("../../pipeline/src/seed.ts");
const rulesBeforeKeys = await import("../src/needs.ts");
export const beforeKeys = () => (rulesBeforeKeys as unknown as { observed: Made["needs"] }).observed;
const fill = await import("../../place/src/place.ts");
const hintModule = await import("../../hints/src/hints.ts");
export const hintFacts = () => (hintModule as unknown as { observed: {
  held: [string, string, boolean][]; hints: {kind: string; area: string}[]; empty: string[]
} }).observed;
hooks.deregister();
const read = (p: string) => JSON.parse(readFileSync(source("mod/" + p), "utf8"));
const world = read("test/local/world.json"), tables = read("data/tables.json");
export function observe69(seed: number, settings = cutSettings(), placement = NEW_PLACEMENT, fallbackOverworld = false) {
  const family = 65;
  const rules = withVariants(family, read("data/rules" + family + ".json"), read);
  // Exercise skull_asks without the per-actor routes that normally replace it.
  if (fallbackOverworld) rules.overworld.variants = {};
  const options = Object.keys(settings).sort().map(k => k + "=" + settings[k]).join("\n") + "\n";
  const out = pipeline.makeSeed(options, world, { ...tables, rules: { ...tables.rules, ...rules } },
    { seed, placement, giftsOut: excludedGifts(settings), crlf: false });
  if (out.outcome !== "made") throw new Error(seed + " " + out.outcome + " " + out.message);
  const facts = (pipeline as unknown as { observed: Facts }).observed;
  if (!facts) throw new Error("Load observe69 first");
  const sweep = facts.placed.spheres ? (fill as unknown as { observed: Sweep }).observed : null;
  const { stoneRoutes, observedAdultRoutes } = rulesBeforeKeys as unknown as {
    stoneRoutes: Made["needs"]; observedAdultRoutes: Record<string, Record<string, number>[]>;
  };
  return { ...facts, out, sweep, stoneRoutes, adultRoutes: observedAdultRoutes };
}
