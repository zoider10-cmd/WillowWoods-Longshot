// Play held, said so that nobody takes it for a crash (bug 1282: a frozen picture with one small notice was): the whole
// picture darkened, and in its middle that the mod paused the game, why, and what to do. In the title's card's looks.
// A HUD root takes no input, so Start still opens the game's own menu under the hold (playhold.ts).

import log from "longshot/log";
import { Box, mount, screen, type Mounted } from "longshot/ui";
import { Card } from "./titlepanel.tsx";

let root: Mounted | null = null, shown = "", off = false;

/** Shows `lines` (none: the panel goes). Called each frame; drawn only when they or the picture's size change. One that
 *  cannot be shown is told once: the notices say it too. */
export function holdPanel(lines: readonly string[]): void {
  if (off) return;
  try {
    const size = lines.length ? screen() : null;
    const key = size ? [size.width, size.height, ...lines].join("\n") : "";
    if (key === shown && (!key || root?.isMounted)) return;
    shown = key;
    if (!size) { root?.unmount(); root = null; return; }
    const el = (
      <Box style={{ size: { width: size.width, height: size.height }, flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#000000b0" }}>
        <Card lines={lines} />
      </Box>);
    if (root?.isMounted) root.update(el);
    else root = mount(el, { surface: "hud", stack: false, id: "hold", hideWithGame: false });
  } catch (e) {
    off = true;
    try { root?.unmount(); } catch { /* (gone already) */ }
    root = null;
    log.warn(`the held game's panel is not shown: ${e instanceof Error ? e.message : String(e)}`);
  }
}
