// Willow Woods: game fixes. Five of Willow Woods's settings that change the game's own code or memory, each once its
// own mod, in one since 2026-12-10 so a profile asks for one Allow instead of five (the owner: fewer mods installed):
// Link crawls faster (crawl-run.ts, rules.toml), free Scarecrow's Song (song-run.ts), pots come back (pots-run.ts),
// story steps (steps-run.ts) and young Link's tunics (tunics-run.ts, sites.toml; their code patch is the code patches
// mod's). Which are on is the seed's: the seed mod's data/fixes.json (choose.ts), so this mod's folder holds no seed
// and is the same in every profile.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.

import { state, update } from "longshot/game";
import { load, running } from "longshot/mods";
import log from "longshot/log";
import { fixesOf, said, waitVerdict, type Fixes } from "./choose.ts";
import { startCrawl } from "./crawl-run.ts";
import { startSong } from "./song-run.ts";
import { startPots } from "./pots-run.ts";
import { startSteps } from "./steps-run.ts";
import { startTunics } from "./tunics-run.ts";

const SEED_MOD = "willowwoods/seed";

type SeedLib = { part(name: string): Promise<unknown> };

function seedMod(): Promise<SeedLib | null> {
  const loaded = () => load(SEED_MOD).catch((e) => { log.info(`game fixes: ${SEED_MOD} not loaded (${e})`); return null; }) as Promise<SeedLib | null>;
  return loaded().then((lib) => lib ?? new Promise<SeedLib | null>((done) => {
    let inPlay = 0;
    const sub = update.on(() => {
      if (state().mode === "play") inPlay++;
      const v = waitVerdict(running(SEED_MOD), inPlay);
      if (!v) return;
      sub.off();
      if (v === "running") loaded().then(done);
      else done(null);
    });
  }));
}

function start(f: Fixes): void {
  log.info(`game fixes: on for this seed: ${said(f)}`);
  if (f.crawl) startCrawl();
  if (f.scarecrow) startSong();
  if (f.pots) startPots(f.pots);
  if (f.steps) startSteps(f.steps);
  if (f.tunics) startTunics();
}

seedMod()
  .then((lib) => lib && typeof lib.part === "function" ? lib.part("fixes") : null)
  .then((v) => {
    if (v === null || v === undefined) log.info("game fixes: the seed names none (no seed mod, or one made before this mod): every fix off");
    start(fixesOf(v));
  })
  .catch((e) => { log.warn(`game fixes: the seed's choice not read (${e}): every fix off`); });
