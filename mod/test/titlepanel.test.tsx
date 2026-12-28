// The title's seed card (src/titlepanel.tsx): its longest lines kept inside it (a 4.2 game run: the maps' progress
// line ran past its edges at 1280 x 720).

import type { Tests } from "longshot/testing";
import { mount } from "longshot/ui";
import { Card } from "../src/titlepanel.tsx";
import { MAKING } from "../src/titleseed.ts";

export default {
  "Title card: its longest lines wrap inside it": { fake: true, run: async (game, assert) => {
    await game.start();
    const lines = [MAKING, "Reading the game's maps (once for this version of the game): 1234 of 1234",
      "No seed was made: the seed maker stopped: nothing moved for 30 s (a fault in the mod's script cut it; the log's \"fault in\" line says where)"];
    const root = mount(<Card lines={lines} />, { surface: "hud", region: "bottom", id: "test-card", hideWithGame: false });
    await game.frames(5);
    const texts = game.ui.findAll({ kind: "Text" }).filter((n) => lines.includes(game.ui.text(n) ?? ""));
    assert.equal(texts.length, lines.length);
    const laid = (n: Parameters<typeof game.ui.layout>[0]) => { try { return game.ui.layout(n); } catch { return null; } };
    const boxes = game.ui.findAll({ kind: "Box" }).map(laid).filter((b) => b !== null && b.width <= 900).map((b) => b!);
    for (const t of texts) {
      const at = game.ui.layout(t)!;
      const box = boxes.find((b) => b.y <= at.y && at.y + at.height <= b.y + b.height && b.x <= at.x + 1 && b.width > at.width);
      assert.ok(box && at.x >= box.x + 23 && at.x + at.width <= box.x + box.width - 23,
        `${game.ui.text(t)}: ${JSON.stringify(at)} in ${JSON.stringify(box ?? boxes)}`);
    }
    root.unmount();
  } },
} satisfies Tests;
