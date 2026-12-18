// The fixes the logic counts on, seen in play in the real game (setting `fixDrive`, a seed of the real maker in force).
// door: the Door of Time out of the way and Sheik aside (door_away): Link, an adult, in the Market's adult map, and
// Sheik found live on the line the fix moved him to, and no Door of Time left standing in the temple's room (the fix
// sinks it). chu: the Bombchu Shop open from the start (bombchu_presence): Link, a child, in the Market's child map,
// the keeper found live where his placement is (its Presence the fix's), the "Closed" sign sunk out of the way. Link
// is put there by the entry (src/main.ts fixDrive). Every result is a "[fixes]" log line; a miss fails the test at its
// end. Dampe's race, the Forest Temple's warp and Bombchu Bowling's prizes are not driven (mod/README.md).

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { list } from "longshot/actors";

export default {
  "fixes in play (door: the Door of Time out of the way and Sheik aside; chu: the Bombchu Shop open), live where the fix put them": {
    game: true, timeout: 36000, run: async (game, assert) => {
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|check:|no seed:)/.test(l.text)), 1800);
      if (!game.logs.some((l) => l.text.startsWith("check:"))) game.skip("this start made the seed: the next start plays it");
      await game.waitFor(() => game.logs.some((l) => /^(fix drive: (door|chu): \d|check flags:)/.test(l.text)), 3600);
      await game.frames(10);
      const line = game.logs.find((l) => /^fix drive: (door|chu): \d/.test(l.text))?.text;
      if (!line) game.skip("the setting fixDrive names no drive");
      const name = line!.split(":")[1].trim();
      const said = (s: string): void => log.info(`[fixes] ${s}`);
      for (const l of game.logs.filter((x) => x.text.startsWith("fix drive: "))) said(`(${l.text})`);
      const tag = `fix drive: ${name} moved: `;
      const moved = game.logs.filter((l) => l.text.startsWith(tag))
        .map((l) => JSON.parse(l.text.slice(tag.length)) as [string, string, string, number[], string]);
      const misses: string[] = [];
      if (moved.length !== Number(line!.slice(`fix drive: ${name}: `.length))) misses.push(`${moved.length} moved lines, ${line}`);
      if (!moved.length) misses.push(`no moved placement in the drive's files (${name})`);
      const map = moved[0]?.[0];
      if (map) {
        await game.teleport(map);
        await game.waitFor(() => game.state().mode === "play" && !game.state().loading && game.state().map === map, 1800);
        await game.waitFor(() => game.logs.some((l) => l.text.startsWith(`fix drive: ${name}: Link `)), 3600);
        await game.frames(240);
        said(`in ${game.state().map}, ${JSON.stringify(game.state().age ?? null)}: ${game.logs.find((l) => l.text.startsWith(`fix drive: ${name}: Link `))?.text}`);
      }
      for (const [, id, file, at, kind] of moved) {
        const live = list({ file }).filter((a) => a.position);
        const shown = live.map((a) => [a.position!.x, a.position!.y, a.position!.z].map((v) => v.toFixed(1)).join(" ")).join("; ") || "none";
        said(`${id} ${file}: the fix's place ${at.map((v) => v.toFixed(1)).join(" ")}; live: ${shown}`);
        if (/^AnchorAction/.test(file)) { said(`${id} ${file}: a point a character stands on, no actor: not seen`); continue; }
        if (/^BGM_/.test(file)) { said(`${id} ${file}: a sound, not seen`); continue; }
        if (at[1] < -1000) {
          // (sunk out of the way: no such actor stands in the temple's room)
          const inRoom = live.filter((a) => a.position!.y > -1000);
          if (inRoom.length) misses.push(`${id} ${file}: still in the room (${shown})`);
          continue;
        }
        // (moved: a character stands where its anchor puts it, beside the placement: its new line, z, is what the fix
        //  set; presence: the actor there at all, where its placement is)
        const near = live.filter((a) => kind === "presence"
          ? Math.hypot(a.position!.x - at[0], a.position!.y - at[1], a.position!.z - at[2]) < 3
          : Math.abs(a.position!.z - at[2]) < 0.5 && Math.hypot(a.position!.x - at[0], a.position!.y - at[1]) < 3);
        if (!near.length) misses.push(`${id} ${file}: none live at the fix's place (${shown})`);
      }
      // (a placement the fix takes out: no more of its actor live near than the served map has there)
      const goneLine = game.logs.find((l) => l.text.startsWith(`fix drive: ${name} gone: `))?.text;
      if (goneLine) {
        const [actor, at, served] = JSON.parse(goneLine.slice(`fix drive: ${name} gone: `.length)) as [string, number[] | null, number];
        if (!at) misses.push(`${actor}: no place to look near`);
        else {
          const live = list({ file: actor }).filter((a) => a.position && Math.hypot(a.position.x - at[0], a.position.y - at[1], a.position.z - at[2]) < 15);
          said(`${actor} taken out: ${live.length} live within 15 m, ${served} served there`);
          if (live.length > served) misses.push(`${actor}: ${live.length} live within 15 m, the served map has ${served}`);
        }
      }
      for (const m of misses) said(`MISS ${m}`);
      assert.deepEqual(misses, []);
    },
  },
} satisfies Tests;
