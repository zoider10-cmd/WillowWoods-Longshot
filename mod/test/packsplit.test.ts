// The finished seed's text cut into the restart settings (src/plan.ts), over frames. In one go it took 11 to 26 ms of one
// frame on one PC (57 makes in the game), and Longshot cuts a script at 50 ms of a frame: a PC two or three times
// slower (a Steam Deck, an old laptop) could be cut there, uncatchably, and never get a seed. Here: the same parts byte for
// byte as the packer in one go gave (kept below as it was), no frame over its share, and nothing of a text half packed
// ever stored, whatever happens between its frames.

import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import * as planOf from "../src/plan.ts";
import { HOUSE_FILE, HOUSE_LABELS, LANGUAGES, STONE_FILE } from "../src/texts.ts";
import { MAP_A, MAP_B, baseContent, launcherPreset, rowsOpen, setUp } from "./main.test.ts";
import { refWorld as world } from "./worldref.ts";

const { PARTS, PART_SIZE, PlanBuilder, fromParts, seedOfParts, toParts } = planOf;
type OverFrames = (text: string, wait: () => Promise<void>, now?: () => number) => Promise<string[]>;
const { partsOverFrames, PACK_STEP = 0, PACK_FRAME_STEPS = 0 } = planOf as unknown as { partsOverFrames?: OverFrames; PACK_STEP?: number; PACK_FRAME_STEPS?: number };

// ---- the packer as it was when it ran in one go (7336000), word for word: what a stored seed's bytes are held to ----

const MAX_TEXT = 256 * 1024;
function pack(text: string): string {
  const seed = /"seed":(\d+)/.exec(text)?.[1] ?? "";
  const last = new Uint32Array(65536);
  const chunks = ["Z1|" + seed + "|"];
  let start = 0;
  for (let i = 0; i < text.length;) {
    const c = text.charCodeAt(i);
    const key = (((c * 31 + text.charCodeAt(i + 1)) * 31 + text.charCodeAt(i + 2)) * 31 + text.charCodeAt(i + 3)) & 65535;
    const prev = last[key] - 1;
    last[key] = i + 1;
    const d = i - prev;
    let len = 0;
    if (prev >= 0 && d <= 4095) {
      while (len < 68 && i + len < text.length && text.charCodeAt(prev + len) === text.charCodeAt(i + len)) len++;
    }
    if (len < 5 && c >= 32 && c < 126) { i++; continue; }
    if (start < i) chunks.push(text.slice(start, i));
    if (len >= 5) {
      chunks.push("~" + String.fromCharCode(48 + (d >> 6), 48 + (d & 63), 48 + len - 5));
      i += len;
    } else {
      chunks.push(c === 126 ? "~~" : "~!" + c.toString(16).padStart(4, "0"));
      i++;
    }
    start = i;
  }
  chunks.push(text.slice(start));
  const packed = chunks.join("");
  return packed.length < text.length || /[^\x20-\x7e]/.test(text) ? packed : text;
}
function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}
function oldParts(text: string): string[] {
  if (text.length > MAX_TEXT) throw new Error("the seed exceeds the uncompressed plan limit");
  const data = text.length <= PART_SIZE - 32 && /^[\x20-\x7e]*$/.test(text) ? text : pack(text);
  const tag = fnv(data);
  const room = PART_SIZE - 32;
  const n = Math.max(1, Math.ceil(data.length / room));
  if (n > PARTS) throw new Error("the seed needs " + data.length + " bytes, more than " + PARTS + " settings hold");
  const out: string[] = [];
  for (let k = 0; k < PARTS; k++) out.push(k < n ? tag + "|" + k + "|" + n + "|" + data.slice(k * room, (k + 1) * room) : "");
  return out;
}

// ---- made-up texts ----

/** A text of `length` characters: runs a copy finds, runs none finds, "~" and characters past ASCII. */
function made(length: number, state = 77): string {
  const next = (n: number): number => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) % n; };
  let out = '{"v":1,"seed":70469,"c":[';
  while (out.length < length) {
    const kind = next(8);
    if (kind === 0) out += String.fromCharCode(...Array.from({ length: 40 }, () => 32 + next(95)));
    else if (kind === 1) out += "\u00e9\u65e5\ud83c\udf32~~".slice(next(4));
    else if (kind === 2) out += "x".repeat(next(300));   // (a copy longer than one op, over a step's end)
    else out += `[${next(60)},"${next(1 << 30).toString(16)}","Banc/Map${next(9)}/Child_Dynamic.bcett.byml.zs",${next(77)}],`;
  }
  return out.slice(0, length);
}
const said = (f: () => unknown): string => { try { f(); return "no error"; } catch (e) { return String(e); } };

// ---- the make in the fake game ----

const stored = (game: FakeGame): string[] => Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? ""));
const stoneText = (l: string, x: string): string => `{tag:1.0:0300}{color:highlight}Made-up{/color} line of ${x} in ${l}`;
const houseText = (l: string, x: string): string => `{tag:1.0:0300}A made-up man's line, ${x}, ${l}.{page}Its second page. ${"and more of his words ".repeat(4)}`;

function legacy(text: string): string[] {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  const tag = h.toString(16).padStart(8, "0");
  const n = Math.ceil(text.length / 4064);
  return Array.from({ length: n }, (_, k) => `${tag}|${k}|${n}|${text.slice(k * 4064, (k + 1) * 4064)}`);
}

export default {
  "a seed's text packed over frames: the parts the packer in one go gave, byte for byte, and no frame over its share": async (_game, assert) => {
    assert.ok(typeof partsOverFrames === "function", "the text is packed in one go: nothing gives its time up between frames");
    const lengths = [40, PART_SIZE - 33, PART_SIZE - 32, PART_SIZE - 31, 2 * PACK_STEP - 1, 2 * PACK_STEP, 2 * PACK_STEP + 1, 30000, 80000, 105000];
    for (const length of lengths) for (const state of [77, 1234567]) {
      const text = made(length, state), want = oldParts(text);
      assert.deepEqual(planOf.partsOfText(text), want, `${length} characters in one go`);
      // (a clock that stands still within a frame: the steps are counted)
      let frames = 1;
      assert.deepEqual(await partsOverFrames!(text, async () => { frames++; }, () => 0), want, `${length} characters over frames`);
      const least = length > PART_SIZE ? Math.ceil(length / (PACK_STEP + 68) / PACK_FRAME_STEPS) : 1;
      assert.ok(frames >= least, `${length} characters in ${frames} frames: at least ${least}`);
      // (a clock that runs 5 ms a look, a slow PC: a frame's share ends by the time)
      let clock = 0, slow = 1;
      assert.deepEqual(await partsOverFrames!(text, async () => { slow++; }, () => (clock += 5)), want);
      if (length >= 30000) assert.ok(slow > 2 * frames, `${slow} frames on a slow clock, ${frames} by the count`);
    }
    // a text that does not fit: the same words, over frames too
    let state = 9;
    const noise = Array.from({ length: 90000 }, () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return String.fromCharCode(48 + ((state >>> 0) % 70)); }).join("");
    for (const text of [noise, "x".repeat(256 * 1024 + 1)]) {
      const want = said(() => oldParts(text));
      assert.match(want, /settings hold|plan limit/);
      assert.equal(said(() => planOf.partsOfText(text)), want);
      assert.equal(await partsOverFrames!(text, async () => { /* a frame */ }).then(() => "no error", String), want);
    }
  },

  "the seed's make: its text is packed over frames, and what happens between them stores no half of it (a map entered, the game closed, another seed number)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      rowsOpen(game);
      const labels = (world as { stoneLabels?: string[] }).stoneLabels ?? [];
      const content = { ...baseContent(), texts: Object.fromEntries(LANGUAGES.map((l) => [l, {
        [STONE_FILE]: Object.fromEntries(labels.map((x) => [x, stoneText(l, x)])),
        [HOUSE_FILE]: Object.fromEntries(HOUSE_LABELS.map((x) => [x, houseText(l, x)])) }])) };
      const SEED = 24788;
      let started = false, from = 0;
      const put = (seed: number): void => {
        setUp(game, seed, false);
        game.contentData(content as never);
        launcherPreset(game, 3);
        for (const id of ["seedHints", "houseHints", "noShops", "noDoors"]) game.setSetting(id, true);
        game.setSetting("standIn", false);
        for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, "");
      };
      const start = async (seed: number): Promise<void> => {
        put(seed);
        if (started) { game.fresh(); rowsOpen(game); put(seed); } else { await game.start(); started = true; }
        from = game.logs.length;
        game.enterMap(MAP_A);
      };
      const lines = (begin: string): string[] => game.logs.slice(from).map((l) => l.text).filter((t) => t.startsWith(begin));
      // (each frame: the settings hold nothing, or a whole seed that reads back)
      const until = async (what: () => boolean): Promise<number> => {
        for (let f = 0; f < 9000; f++) {
          const now = stored(game);
          assert.ok(now.every((x) => x === "") || fromParts(now) !== null, "the settings hold a part of a seed");
          if (what()) return f;
          await game.frames(1);
        }
        assert.fail(`not reached: ${lines("no seed:").join(" ")}`);
        return 0;
      };
      const ended = (): boolean => lines("new seed:").length + lines("no seed:").length > 0;
      /** a make up to the first frame of its packing */
      const half = async (seed: number): Promise<void> => {
        await start(seed);
        await until(() => lines("plan: stringify").length > 0 || ended());
        await game.frames(1);
        assert.equal(lines("plan: hints fit").length, 0, "the whole text was packed in one frame");
        assert.ok(stored(game).every((x) => x === ""), "nothing stored while the text is packed");
      };

      await half(SEED);
      await until(ended);
      const alone = stored(game), text = JSON.stringify(fromParts(alone));
      assert.ok(text.length > 20000 && fromParts(alone)!.seed === SEED, `${text.length} characters`);
      assert.deepEqual(alone, oldParts(text), "the stored parts are the ones the packer in one go gave");

      await half(SEED);
      game.enterMap(MAP_B);
      await until(ended);
      assert.deepEqual(stored(game), alone, "another map entered while it is packed: the same seed stored");

      await half(SEED);
      game.fresh(); rowsOpen(game);
      assert.ok(stored(game).every((x) => x === ""), "the game closed while it is packed: nothing stored");
      from = game.logs.length;
      put(SEED);
      game.enterMap(MAP_A);
      await until(ended);
      assert.deepEqual(stored(game), alone, "and the next start makes the same seed");

      await half(SEED);
      game.setSetting("seed", SEED + 1);
      await until(ended);
      assert.deepEqual(lines("new seed:").map((t) => t.split(" ")[2]), [String(SEED + 1)], "another number chosen while it is packed: that seed alone is made");
      assert.equal(lines(`seed ${SEED} not stored: the settings changed`).length, 1);
      assert.equal(fromParts(stored(game))?.seed, SEED + 1);
      assert.deepEqual(stored(game), oldParts(JSON.stringify(fromParts(stored(game)))));
    },
  },

  "Restart settings keep a large plan, including every language, in at most 16 parts": (_game, assert) => {
    const b = new PlanBuilder(70469, "stamp", "makeSeed");
    for (let i = 0; i < 300; i++) {
      const id = [1103515245, 2654435761].map(m => (Math.imul(i, m) >>> 0).toString(16).padStart(8, "0")).join("");
      b.chest("Banc/Map" + (i % 60) + "/Child_Dynamic.bcett.byml.zs", id, "Item_" + (i % 77), "Item_" + (i % 34));
    }
    for (let i = 0; i < 240; i++) b.gift("gift_" + i, "Item_" + (i % 92));
    const languages = Array.from({ length: 12 }, (_, i) => "lang_" + i);
    const lines = Array.from({ length: 60 }, (_, i) => languages.map(l =>
      l + " ~ " + i + ": \\tag\\ \"A traveler can find item " + (i % 17) + " in the northern forest near stone " + i + ".\" \u00e9\u65e5\ud83c\udf32"));
    const plan = { ...b.build(), tx: { L: languages, S: lines } };
    const raw = JSON.stringify(plan);
    assert.ok(raw.length > 16 * PART_SIZE);
    const parts = toParts(plan);
    log.info("[measure] mixed plan " + raw.length + " code units, stored " + parts.join("").length + " bytes");
    assert.equal(parts.length, PARTS);
    assert.ok(parts.slice(16).every(x => x === ""));
    assert.ok(parts.every(s => s.length <= PART_SIZE && /^[\x20-\x7e]*$/.test(s)));
    assert.equal(seedOfParts([parts[0]]), 70469);
    assert.equal(JSON.stringify(fromParts(parts)), raw);
    assert.equal(fromParts([parts[0]]), null);
    assert.equal(fromParts([parts[0], parts[1] + "!", ...parts.slice(2)]), null);
    const other = toParts({ ...plan, seed: 7 });
    assert.equal(fromParts([parts[0], other[1], ...parts.slice(2)]), null);
    const newer = toParts({ ...plan, v: 999 });
    assert.equal(seedOfParts(newer), 70469);
    assert.equal(fromParts(newer), null);
  },
  "Restart settings still read a plain 17-part plan and reject invalid counts": (_game, assert) => {
    const plan = new PlanBuilder(9, "s".repeat(66400), "makeSeed").build();
    const parts = legacy(JSON.stringify(plan));
    assert.equal(parts.length, 17);
    assert.equal(seedOfParts(parts), 9);
    assert.deepEqual(fromParts(parts), plan);
    for (const data of ["Z1|9|~", "Z1|9|~!bad!", "Z1|9|~010", "Z1|9|~000", "Z1|9|~zzz",
      "Z1|9|" + JSON.stringify({ ...plan, seed: 8 }), "Z1|9|x" + "~01o".repeat(4000)]) {
      assert.equal(fromParts(legacy(data)), null);
    }
    assert.equal(fromParts(["811c9dc5|0|0|"]), null);
    assert.equal(fromParts(["811c9dc5|0|9999999999|"]), null);
  },
} satisfies Tests;
