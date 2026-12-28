// The title screen's words about the seed (titleseed.ts): one card at the top of the picture, as a notice looks. Its own
// HUD root and not a notice, because notices hide with the game's HUD, which the title may not show, and last 10 s. It
// takes no input, so the title's buttons work under it.

import log from "longshot/log";
import { Box, mount, Text, type Mounted } from "longshot/ui";

export function Card(p: { lines: readonly string[] }) {
  return (
    <Box style={{ flexDirection: "column", alignItems: "center", gap: 6, maxSize: { width: 900 }, background: "#141414e6",
      borderRadius: 8, padding: { left: 24, right: 24, top: 14, bottom: 14 } }}>
      {p.lines.map((line, i) => (
        // (each line no wider than the card's room, so a long one wraps inside it)
        <Text key={i} style={{ color: "#ffffff", fontSize: i ? 22 : 27, textAlign: "center", maxSize: { width: 852 } }}>{line}</Text>))}
    </Box>);
}

let root: Mounted | null = null;
let shown = "";

/** Shows `lines` (none: the card goes). Called each frame; drawn only when they change. */
export function titlePanel(lines: readonly string[]): void {
  const key = lines.join("\n");
  if (key === shown && (!key || root?.isMounted)) return;
  shown = key;
  if (!key) { try { root?.unmount(); } catch (e) { log.warn(`the title's card was gone already: ${String(e)}`); } root = null; return; }
  const el = <Card lines={lines} />;
  if (root?.isMounted) root.update(el);
  else root = mount(el, { surface: "hud", region: "top", anchor: "center", id: "title-seed", title: "Seed", margin: 40, hideWithGame: false });
}
