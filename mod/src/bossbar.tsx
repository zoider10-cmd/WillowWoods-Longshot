// A boss's health at the foot of the screen (Willow Woods's draw_health, gpu/vk/vk_menu.cpp: "a wide bar at the foot of
// the screen with its name over it, in red"; its Boss health row: a bar, or hearts as Link's, a heart each 4 points, ten a
// row). Here a HUD root (ui.hud) at the screen's bottom, the player's to move or hide in the Mods tab's HUD layout; the
// small bar over an enemy (health.ts) is not drawn for a boss. Asked for by the owner, 2026-12-07: "we had a unique
// health bar for them", "willow woods also had an option to use hearts".

import log from "longshot/log";
import { Box, Icon, mount, Text, type Mounted } from "longshot/ui";

/** The bosses and mid-bosses by their actor type, with the name shown (Willow Woods's OOT_BOSSES,
 *  gpu/vk/oot_cheat_items.h). */
export const BOSS_NAMES: Readonly<Record<string, string>> = {
  Enemy_DungeonBoss_Gohma: "Queen Gohma", Enemy_DungeonBoss_Dodongo: "King Dodongo",
  Enemy_DungeonBoss_Barinade: "Barinade", Enemy_DungeonBoss_PhantomGanon: "Phantom Ganon",
  Enemy_DungeonBoss_Volvagia: "Volvagia", Enemy_DungeonBoss_Morpha: "Morpha",
  Enemy_DungeonBoss_BongoBongo: "Bongo Bongo", Enemy_DungeonBoss_Twinrova: "Twinrova",
  Enemy_DungeonBoss_Kotake: "Kotake", Enemy_DungeonBoss_Koume: "Koume",
  Enemy_DungeonBoss_Ganondorf: "Ganondorf", Enemy_DungeonBoss_Ganon: "Ganon",
  Enemy_DungeonBoss_Ganon_SecondHalfBattle: "Ganon", Enemy_MiddleBoss_BigOcto: "Big Octo",
  Enemy_MiddleBoss_DarkLink: "Dark Link", Enemy_MiddleBoss_FlareDancer: "Flare Dancer",
  Enemy_MiddleBoss_IronKnuckle_Nabooru: "Iron Knuckle", Enemy_MiddleBoss_Lizalfos: "Lizalfos",
  Enemy_MiddleBoss_Poe_Meg: "Meg",
};

/** A boss's name, or null for an actor that is no boss. */
export function bossName(type: string): string | null {
  return Object.prototype.hasOwnProperty.call(BOSS_NAMES, type) ? BOSS_NAMES[type] : null;
}

/** The boss's hearts: one each 4 points of its most, each its quarters left (0 to 4). */
export function heartsOf(life: number, most: number): number[] {
  const n = Math.max(1, Math.ceil(most / 4));
  return Array.from({ length: n }, (_, i) => Math.max(0, Math.min(4, life - i * 4)));
}

/** The bar's filled share, 0 to 100. */
export function shareOf(life: number, most: number): number {
  return most > 0 ? Math.round(Math.max(0, Math.min(1, life / most)) * 1000) / 10 : 0;
}

export interface BossRow { name: string; life: number; most: number }

const WIDTH = 640;   // (Willow Woods's: 55% of the picture's width, 860 px at most at 1080p)

function Heart(p: { quarters: number }) {
  // (Icon has a full heart and an empty one: a part-filled heart is the full one, fainter the fewer its quarters)
  return p.quarters <= 0
    ? <Icon name="heart-empty" style={{ size: { width: 26, height: 26 }, color: "#5a1919" }} />
    : <Icon name="heart" style={{ size: { width: 26, height: 26 }, color: "#eb2d32", opacity: 0.35 + 0.65 * p.quarters / 4 }} />;
}

function Bars(p: { rows: readonly BossRow[]; hearts: boolean }) {
  return (
    <Box style={{ flexDirection: "column", alignItems: "center", gap: 14 }}>
      {p.rows.map((r, i) => {
        const hearts = heartsOf(r.life, r.most);
        const lines: number[][] = [];
        for (let k = 0; k < hearts.length; k += 10) lines.push(hearts.slice(k, k + 10));
        return (
          <Box key={i} style={{ flexDirection: "column", alignItems: p.hearts ? "center" : "start", gap: 4 }}>
            <Text style={{ color: "#ffffff", fontWeight: "bold", fontSize: 27 }}>{r.name}</Text>
            {p.hearts
              ? lines.map((line, j) => (
                  <Box key={j} style={{ flexDirection: "row", gap: 6 }}>{line.map((q, k) => <Heart key={k} quarters={q} />)}</Box>))
              : (
                <Box style={{ size: { width: WIDTH, height: 18 }, background: "#3c1414dc", borderRadius: 2 }}>
                  <Box style={{ size: { width: `${shareOf(r.life, r.most)}%`, height: "100%" }, background: "#d22828", borderRadius: 2 }} />
                </Box>)}
          </Box>);
      })}
    </Box>);
}

const shown = new Map<string, BossRow>();
let root: Mounted | null = null;
let asHearts = false;

function draw(): void {
  if (!shown.size) { try { root?.unmount(); } catch (e) { log.warn(`the bosses' row was gone already: ${String(e)}`); } root = null; return; }
  const el = <Bars rows={[...shown.values()]} hearts={asHearts} />;
  if (root?.isMounted) root.update(el);
  else root = mount(el, { surface: "hud", region: "bottom", anchor: "center", id: "boss-health", title: "Boss health", margin: 120, hideWithGame: true });
}

/** A boss's row shown (or changed): its key, its name and life, bar or hearts. */
export function showBoss(key: string, row: BossRow, hearts: boolean): void {
  shown.set(key, row);
  asHearts = hearts;
  draw();
}

/** A boss's row gone (dead, gone, or the bars turned off). */
export function dropBoss(key: string): void {
  if (shown.delete(key)) draw();
}
