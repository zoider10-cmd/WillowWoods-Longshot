import { has } from "longshot";
import { list, setPosition } from "longshot/actors";
import { state, update } from "longshot/game";
import log from "longshot/log";
import { lookGameName, rangedPrize } from "./drops.ts";
import type { LookPlace } from "./lookswap.ts";

const live = { setPosition };

// The piece's animation already turns the Slingshot upright, but its lower
// end clips through the ground. Lift only our generated pickup at its own
// placement, relative to the seed height so a reload cannot raise it twice.
export function startLooseLift(looks: readonly string[], places: readonly LookPlace[], write = live) {
  const targets = places.filter(p => rangedPrize(looks[p.look])?.slingshot && p.at.length === 3)
    .map(p => ({ lifted: "", folder: p.folder, file: lookGameName(p.look, has("content.item.lateName")),
      position: { x: p.at[0], y: p.at[1], z: p.at[2] } }));
  if (!targets.length) return;
  let frames = 0, warned = false;
  update.on(() => {
    if (frames++ % 30 !== 0) return;
    const play = state();
    if (play.mode !== "play" || play.loading || !play.map) return;
    const folder = play.map.split("_")[0];
    for (const target of targets) {
      if (target.folder !== folder) continue;
      const { file, position } = target;
      try {
        const found = list({ file, near: { position, within: 1 }, limit: 2 });
        if (found.length !== 1) continue;
        const a = found[0];
        if (!a.position || a.key === target.lifted) continue;
        const y = position.y + 0.45;
        if (Math.abs(a.position.y - y) <= 0.01 || write.setPosition(a.actor, { ...a.position, y })) {
          target.lifted = a.key;
        }
      } catch (e) {
        if (!warned) log.warn(`Slingshot display skipped (${e})`);
        warned = true;
      }
    }
  });
}
