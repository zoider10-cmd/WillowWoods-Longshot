// @way2-check suite=library needs=none why="guardSettings, the settings tracker_parity.ts replays"
import { readFileSync } from "node:fs";
import { cutSettings } from "../../mod/src/fixed.ts";

// Keep historical pinned seeds on their original settings, and test every door mode
// with either forest and boss setting. Include Mixed when offered by the seed controls.
export function* guardSettings() {
  const manifest = readFileSync(new URL("../../mod/mod.toml", import.meta.url), "utf8");
  const choices = manifest.match(/^id = "dungeonEntrances"\s+type = "choice"\s+label = [^\n]+\s+options = (\[[^\n]+\])/m);
  if (!choices) throw new Error("Cannot find dungeon entrance choices in mod.toml");
  const options: string[] = JSON.parse(choices[1]);
  if (options.length < 4) throw new Error("Expected at least four entrance choices");
  for (const forest of [0, 1]) for (const doors of options.keys()) for (const bosses of [0, 1]) {
    yield { ...cutSettings(69), rando_open_forest: forest, rando_entrances: doors, rando_boss_shuffle: bosses };
  }
}
