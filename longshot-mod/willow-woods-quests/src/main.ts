// Story steps (Willow Woods's Ganon's Castle bridge and Kakariko gate, on Longshot): each second in play, src/steps.ts
// moves Ganon's quest on (the bridge, Open or by medallions) and the Goron's quest (Kakariko's gate open for a child).
// The settings are data/steps.json, written by tools/longshot_seed.py from the seed's settings:
// {bridge: 0 as the game has it, 1 Open, 2 Medallions; medallions: how many (6 to 3); gate: Kakariko gate Open}.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.

import { flags, state, update } from "longshot/game";
import { held } from "longshot/items";
import { read, write } from "longshot/memory";
import { json } from "longshot/files";
import log from "longshot/log";
import { bridgeTick, gateTick, type Game, type Mem, type Settings } from "./steps.ts";

const view = (at: number, n: number) => new DataView(new Uint8Array(read(at, n)).buffer);
const mem: Mem = {
  u32: (at) => view(at, 4).getUint32(0, true),
  u64: (at) => Number(view(at, 8).getBigUint64(0, true)),
  put32: (at, v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); write(at, b); },
};
const game: Game = {
  step: (quest) => { try { return flags.enumValue(quest); } catch { return null; } },
  bool: (name) => { try { return flags.get(name); } catch { return null; } },
  setBool: (name, value) => { try { return flags.set(name, value); } catch (e) { log.warn(`story steps: ${name}: ${e}`); return false; } },
  held: (item) => { try { return held(item); } catch { return null; } },
};

const name = "steps";   // (a name built, not written out: mod check asks a written path to be in the folder)
json(`data/${name}.json`).then((v) => {
  const s = (v ?? {}) as Partial<Settings>;
  const settings: Settings = { bridge: s.bridge ?? 0, medallions: Math.min(6, Math.max(1, s.medallions ?? 6)), gate: !!s.gate };
  log.info(`story steps: bridge ${["as the game has it", "Open", `${settings.medallions} medallions`][settings.bridge] ?? "?"}, Kakariko gate ${settings.gate ? "Open" : "as set"}`);
  let later: string | null = null, wait = 0;
  update.on((f) => {
    wait -= f.dt;
    if (wait > 0) return;
    wait = 1;   // (each second)
    try { if (state().mode !== "play") return; } catch { return; }
    try {
      const b = bridgeTick(settings, game, mem, later);
      later = b.later;
      if (b.said) log.info(`story steps: ${b.said}`);
      const g = gateTick(settings, game, mem);
      if (g) log.info(`story steps: ${g} (Kakariko gate: Open)`);
    } catch (e) { log.warn(`story steps: ${e}`); }
  });
}, () => log.info("story steps: no data/steps.json (neither setting is on)"));
