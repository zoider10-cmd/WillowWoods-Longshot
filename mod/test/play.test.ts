// The seed in play, in the real game (setting `play` on, a seed of the real maker in force): chests opened and gifts
// taken by the test's own driving (teleport, turn, A), and what Link got read back from his pouch. Chests in Kokiri
// Forest (the save's map) whose new item Link can be seen to hold; the Skulltula house's first two rewards (20 tokens
// given first). Every result is a "[play]" log line; a miss fails the test at its end.

import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { checked, granted, held } from "longshot/items";
import { list, setRotation } from "longshot/actors";
import { flags } from "longshot/game";
import player, { setPosition } from "longshot/player";
import world from "./local/world.json" with { type: "json" };
import { FAMILIES, familyOf, level, tierAt } from "../src/families.ts";

type V3 = [number, number, number];
const CHILD_FOREST = "KokiriForest_Child";
const HOUSE: V3 = [-26.5, 109.9, 74.5], HOUSE_FACE: V3 = [-26.5, 109.9, 72.5];   // (GIFT_PLACES: Npc_SkullDad at z 72.5)
const NOT_HELD = /^(TBox_Rupee|Obj_Heart|Item_Dungeon|TBox_|Item_Arrow_|Item_Bomb_|Item_DekuNut|Item_DekuStick)/;

/** chest_front (rando_seed.py 9954): `far` metres before a chest, its own +Z turned about X, then Y, then Z */
function chestFront(pos: V3, r: V3, far = 1.3): V3 {
  let x = 0, y = 0, z = 1;
  [y, z] = [y * Math.cos(r[0]) - z * Math.sin(r[0]), y * Math.sin(r[0]) + z * Math.cos(r[0])];
  [x, z] = [x * Math.cos(r[1]) + z * Math.sin(r[1]), -x * Math.sin(r[1]) + z * Math.cos(r[1])];
  [x, y] = [x * Math.cos(r[2]) - y * Math.sin(r[2]), x * Math.sin(r[2]) + y * Math.cos(r[2])];
  const flat = Math.hypot(x, z) || 1;
  return [pos[0] + (far * x) / flat, pos[1], pos[2] + (far * z) / flat];
}

const has = (item: string): number => { try { return held(item) ?? 0; } catch { return -1; } };

async function face(game: FakeGame, to: V3): Promise<void> {
  for (let k = 0; k < 20; k++) {   // (turned each frame for a while: the game's controller may turn him back once)
    const me = list({ type: "Player", limit: 1 })[0], p = player.state()?.position;
    if (me && p) setRotation(me.actor, { yaw: (Math.atan2(to[0] - p.x, to[2] - p.z) * 180) / Math.PI, pitch: 0, roll: 0 });
    await game.frames(1);
  }
}

/** Link put at `to` in `map` the way the willow-woods mod's Go there puts him (goto.ts): in play, not loading, the map
 *  settled (1.5 s, 5 s after a travel), then longshot/player's setPosition asked each frame until it takes (it is
 *  refused while his controller is not the game's) */
async function goTo(game: FakeGame, map: string, to: V3): Promise<string> {
  let travelled = false;
  if (game.state().map !== map) { await game.teleport(map); travelled = true; }
  let settled = 0;
  for (let k = 0; k < 1800; k++) {
    const st = game.state();
    if (st.mode !== "play" || st.loading || st.map !== map) settled = 0;
    else if (++settled >= (travelled ? 150 : 45) && setPosition({ x: to[0], y: to[1], z: to[2] })) break;
    await game.frames(1);
  }
  await game.frames(15);
  const me = player.state()?.position;
  return me ? [me.x, me.y, me.z].map((v) => v.toFixed(1)).join(" ") : "?";
}

/** A pressed until play goes on with `done` true (the get scene, its text), at most `n` presses */
async function through(game: FakeGame, done: () => boolean, n = 14): Promise<void> {
  await game.press("a", 6);
  for (let k = 0; k < n; k++) {
    await game.frames(45);
    if (game.state().mode === "play" && done()) { await game.frames(30); return; }
    await game.press("a", 6);
  }
}

export default {
  "play: chests opened and gifts taken give the seed's items": {
    game: true, timeout: 72000, run: async (game, assert) => {
      if (!world) game.skip("no local data on this PC");
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|check:|no seed:)/.test(l.text)), 1800);
      if (!game.logs.some((l) => l.text.startsWith("check:"))) game.skip("this start made the seed: the next start plays it");
      await game.waitFor(() => game.logs.some((l) => /^(play plan: |check flags:)/.test(l.text)), 1800);
      const line = game.logs.find((l) => l.text.startsWith("play plan: "))?.text;
      if (!line) game.skip("the setting play is off");
      const lines = (start: string): unknown[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => JSON.parse(l.text.slice(start.length)));
      const got = { ...(JSON.parse(line!.slice("play plan: ".length)) as { si: [string, string | null, number][] }),
        c: lines("play chest: ") as [string, string, string, string][], g: lines("play gift: ") as [string, string][] };
      const plan = { si: got.si };
      const forestChests = got.c.map(([file, id, item, own]) => ({ file, id, item, own }));
      const giftMap = new Map(got.g);
      const misses: string[] = [];
      // what the game says happened: places checked, items granted (its own names, whatever the pouch calls them)
      const seenChecked = new Set<string>(), seenGranted: string[] = [];
      checked.on((e) => { seenChecked.add(e.id); said(`(checked ${e.location})`); });
      granted.on((e) => { seenGranted.push(e.item); said(`(granted ${e.item} x${e.count}${e.mod ? " by " + e.mod : ""})`); });
      const said = (s: string): void => log.info(`[play] ${s}`);
      // the starting items (the plan's si): held by now
      for (const [name] of plan.si ?? []) {
        // (Longshot may hold a grant ten seconds while a save is under way: seedplay.ts)
        await game.waitFor(() => has(name) > 0, 1200).catch(() => null);
        said(`starting item ${name}: held ${has(name)}`);
        if (has(name) <= 0) misses.push(`starting item ${name} not held`);
      }
      // the entry puts Link (src/drive.ts, "drive:" lines); here A is pressed while he stands at a target
      const driveLines = (): string[] => game.logs.filter((l) => l.text.startsWith("drive: ")).map((l) => l.text);
      await game.give("Item_Token_Gold", 20).catch((e) => said(`tokens: ${e}`));
      const opened: string[] = [];
      let seen = 0, current = "", g0 = 0;
      // (Progressive items, on in the cut: a chest of a family gives the next tier for what Link had as he came to it,
      //  src/progressive.ts; each family's level at the target's start)
      let levels0: number[] = [];
      const levelsHeld = (): number[] => FAMILIES.map((_, f) => level(f, (n) => Math.max(0, has(n))));
      const finish = (): void => {
        if (!current) return;
        const got = seenGranted.slice(g0);
        const id = /^chest ([0-9a-f]{16})$/.exec(current)?.[1];
        const want = id ? forestChests.find((c) => c.id === id)?.item : giftMap.get(current.replace(/^gift /, ""));
        // (an item with a copy of its own in a chest is granted as the copy: Item_<hash>_MasterSwordGet for the sword)
        const COPY_IDS: Record<string, string> = { Weapon_Sword_Master: "_MasterSwordGet", Item_Ocarina_Fairy: "_HeldOcarinaFairy", Item_Ocarina_Time: "_HeldOcarinaTime" };
        const f = want ? familyOf(want) : -1;
        const tier = f >= 0 ? tierAt(f, levels0[f] ?? 0) : null;
        if (tier) {
          // (the tier, given by the chest's reward or the event's, or granted by the net after the scene: held now)
          const heldNow = FAMILIES[f].map((t) => `${t[0]} ${Math.max(0, ...t.map(has))}`).join(", ");
          const ok = got.includes(tier) || has(tier) > 0 || level(f, (n) => Math.max(0, has(n))) > (levels0[f] ?? 0);
          said(`${current}: the seed's ${want}, its family at ${levels0[f] ?? 0}: ${tier} expected; granted ${got.join(", ") || "nothing"}; held ${heldNow}${ok ? "" : " NOT GOT"}`);
          if (ok && has(tier) > 0) opened.push(current); else misses.push(`${current}: ${tier} (the seed's ${want}) not held (${heldNow})`);
          return;
        }
        const ok = !!want && got.some((x) => x === want || (!!COPY_IDS[want] && x.endsWith(COPY_IDS[want])));   // (items.checked was never seen for a chest in this build: what was granted counts)
        said(`${current}: ${id ? `checked ${seenChecked.has(id)}, ` : ""}granted ${got.join(", ") || "nothing"}; the seed's ${want}${ok ? "" : " NOT GOT"}`);
        if (ok) opened.push(current); else misses.push(`${current}: ${want} not got (granted ${got.join(", ") || "nothing"})`);
      };
      for (let k = 0; k < 20000; k++) {
        const lines = driveLines();
        for (; seen < lines.length; seen++) {
          const l = lines[seen];
          said(`(${l})`);
          const at = /^drive: at (.+) side (\d+)$/.exec(l);
          if (at && at[1] !== current) { finish(); current = at[1]; g0 = seenGranted.length; levels0 = levelsHeld(); }
        }
        if (lines.includes("drive: end")) break;
        if (current && game.state().mode !== "title") await game.press("a", 6);
        await game.frames(40);
      }
      finish();
      const chestsGot = opened.filter((x) => x.startsWith("chest")).length;
      if (chestsGot < 3) misses.push(`${chestsGot} chests opened with the seed's item, fewer than 3`);
      for (const m of misses) said(`MISS ${m}`);
      assert.deepEqual(misses, []);
    },
  },
} satisfies Tests;
