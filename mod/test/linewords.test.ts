// Words the seed makes untrue (src/linewords.ts, bugs 590 and 592). Made-up lines only.
import type { Tests } from "longshot/testing";
import { FP } from "../src/fp.ts";
import * as lines from "../src/linewords.ts";
import { linePatches, lineWants, POTION_LINES, POTION_TEXT, POUCH_TEXT, TOKEN_FIRST, withPotionWords, withTokenWords } from "../src/linewords.ts";
import { declarations, fromParts, PARTS, PlanBuilder, toParts, type Plan } from "../src/plan.ts";
import { talonArchives } from "../src/talon.ts";
import { countedAsDeclared } from "./served.ts";

const TAGS = "{tag:3.0:040000}{tag:0.2:7d00}";
const archives = new Map([["USen", "Mals/USen.Product.110.sarc.zs"], ["EUen", "Mals/EUen.Product.110.sarc.zs"], ["JPja", "Mals/JPja.Product.110.sarc.zs"]]);
const unread = (): Promise<string | null> => { throw new Error("unexpected read"); };
const first = (line: string) => async (_f: string, _l: string, label: string) => label.endsWith("_SecondGetCaption") ? line : "Fought for it!";

/** What a seed holds where, for the chests' own sentences (looked up by name: before them there is no withFoundWords). */
const found = async (at: { chests?: string[]; places?: string[]; given?: string[]; progressive?: boolean }, read = async (): Promise<string | null> => "You found {tag:0.3:0000}a made-up thing!") => {
  const f = (lines as unknown as { withFoundWords?: (...a: unknown[]) => Promise<{ plan: object; why: string[] }> }).withFoundWords;
  if (typeof f !== "function") throw new Error("linewords.ts has no withFoundWords: a chest keeps \"You got a Deku stick!\" and \"You were given the Hookshot!\"");
  const base = { v: 1 };
  const r = await f(base, { chests: [], places: [], given: [], progressive: true, ...at }, archives, read);
  return { ...r, same: r.plan === base, said: linePatches(r.plan).map((p) => [p.target, p.file, p.texts.map((x) => [x.label, x.text])]) };
};
const english = (texts: [string, string][]) => ["USen", "EUen"].map((l) => [archives.get(l), POUCH_TEXT, texts]);

export default {
  // (words 14 and 33, owner approved 2026-12-26)
  "found in a chest: the first stick or nut bag's window says Deku Sticks, Deku Nuts, in the English archives": async (_game, assert) => {
    const STICKS: [string, string] = ["Item_DekuStick_GetMessage", "You got Deku Sticks!"], NUTS: [string, string] = ["Item_DekuNut_GetMessage", "You got Deku Nuts!"];
    assert.deepEqual((await found({ chests: ["Item_StickBag_Small"] })).said, english([STICKS]));
    assert.deepEqual((await found({ chests: ["Item_X", "Item_NutBag_Large"] })).said, english([NUTS]), "Progressive items: any size gives the first");
    assert.deepEqual((await found({ chests: ["Item_NutBag_Medium", "Item_StickBag_Large"] })).said, english([STICKS, NUTS]));
    assert.ok((await found({ chests: ["Item_StickBag_Medium"], progressive: false }, unread)).same, "without them the bigger bag says itself");
    assert.ok((await found({ places: ["Item_StickBag_Small"], given: ["Item_NutBag_Small"] }, unread)).same, "no chest: the game's words, and nothing read");
  },
  "found in a chest: the Hookshot is got, not given, unless a person gives one in this seed": async (_game, assert) => {
    const GOT: [string, string] = ["Item_Hookshot_GetMessage", "You got the Hookshot!"];
    assert.deepEqual((await found({ chests: ["Item_Hookshot"] })).said, english([GOT]));
    assert.deepEqual((await found({ chests: ["Item_X"], places: ["Item_Longshot"] })).said, english([GOT]), "a shelf, a Skulltula, a pot; the family's next");
    assert.ok((await found({ chests: ["Item_Longshot"], progressive: false }, unread)).same, "the Longshot alone has its own sentence");
    assert.ok((await found({ chests: ["Item_Hookshot"], given: ["Item_Longshot"] }, unread)).same, "a person may give it: one sentence serves both");
    assert.deepEqual((await found({ chests: ["Item_Hookshot"], given: ["Item_Longshot"], progressive: false })).said, english([GOT]));
    assert.ok((await found({ given: ["Item_Hookshot"] }, unread)).same);
  },
  "found in a chest or lying about: the bottle with Ruto's Letter says so, not \"a bottle\" (bug 1252, owner approved 2026-12-26)": async (_game, assert) => {
    const LETTER: [string, string] = ["Item_Bottle_Letter_GetMessage", "You got Ruto's Letter!"];
    assert.deepEqual((await found({ chests: ["Item_Bottle_Letter"] })).said, english([LETTER]));
    assert.deepEqual((await found({ chests: ["Item_X"], places: ["Item_Bottle_Letter"], progressive: false })).said, english([LETTER]), "a Skulltula, a pot, a lying piece");
    assert.deepEqual((await found({ chests: ["Item_Hookshot"], places: ["Item_Bottle_Letter"] })).said, english([["Item_Hookshot_GetMessage", "You got the Hookshot!"], LETTER]), "beside the Hookshot's");
    assert.ok((await found({ chests: ["Item_Bottle", "Item_Bottle_Milk", "Item_ZeldaLetter"] }, unread)).same, "other bottles and the other letter: the game's words, nothing read");
    assert.ok((await found({ given: ["Item_Bottle_Letter"] }, unread)).same, "from a person alone: as before");
  },
  "found in a chest: a line the game does not have stays out": async (_game, assert) => {
    const r = await found({ chests: ["Item_Hookshot"] }, async () => null);
    assert.ok(r.same);
    assert.equal(r.why.length, 2);
  },
  "potion keeper: his own bottle, or his gift not shuffled, keeps the game's words": async (_game, assert) => {
    const base = { v: 1 };
    for (const gifts of [new Map<string, string>(), new Map([["potion_bottle", "Item_Bottle"]])]) {
      const r = await withPotionWords(base, gifts, archives, unread);
      assert.equal(r.plan, base);
      assert.deepEqual(linePatches(r.plan), []);
    }
  },
  "potion keeper: another gift, and neither line heard before it promises a bottle": async (_game, assert) => {
    const r = await withPotionWords({ v: 1 }, new Map([["potion_bottle", "Obj_Armor_Zora"]]), archives,
      async (_f, lang, label) => `${TAGS}Made-up ${lang} ${label} {tag:0.3:0000}bottle{tag:0.3:ffff}`);
    assert.deepEqual(r.why, []);
    const patches = linePatches(r.plan);
    assert.deepEqual(patches.map(p => p.target), [archives.get("USen"), archives.get("EUen")]);
    for (const p of patches) {
      assert.equal(p.file, POTION_TEXT);
      assert.deepEqual(p.texts.map(t => t.label), ["Talk_110", "Talk_113"]);
      for (const t of p.texts) {
        assert.ok(t.text.startsWith(TAGS), "his face and voice kept");
        assert.ok(!/bottle/i.test(t.text), t.text);
        assert.ok(t.text.split("\n").length <= 3, "one box");
      }
    }
  },
  "potion keeper: an archive with a line not read keeps both of the game's": async (_game, assert) => {
    const r = await withPotionWords({}, new Map([["potion_bottle", "x"]]), archives,
      async (_f, lang, label) => lang === "EUen" && label === "Talk_113" ? null : TAGS + "Made-up");
    assert.deepEqual(r.why, ["EUen Talk_113: not read"]);
    assert.deepEqual(linePatches(r.plan).map(p => p.target), [archives.get("USen")]);
  },
  "first token: the later tokens' first sentence, tags kept, in each language": async (_game, assert) => {
    const langs = [...archives.keys()];
    for (const [line, want] of [
      ["Made-up token!{tag:5.0}\nThat makes {tag:2.1:1b00} so far!", "Made-up token!"],
      ["¡Un {tag:201.0:0100}signo\ninventado! Ya son {tag:2.1:1b00}.", "¡Un {tag:201.0:0100}signo\ninventado!"],
      ["{tag:0.0:0200}作り物を得た！\n全部で{tag:2.1:1b00}", "{tag:0.0:0200}作り物を得た！"],
    ]) {
      const r = await withTokenWords({ v: 1 }, ["Item_X", "Item_Token_Gold"], langs, archives, first(line));
      assert.deepEqual(r.why, []);
      assert.ok(!/[^\x00-\x7f]/.test(JSON.stringify(r.plan)), "ASCII in the plan");
      assert.deepEqual(linePatches(r.plan).map(p => [p.target, p.file, p.texts]),
        langs.map(l => [archives.get(l), POUCH_TEXT, [{ op: "set", label: TOKEN_FIRST, text: want }]]));
      assert.deepEqual(lineWants(r.plan), langs.map(l => [l, POUCH_TEXT, TOKEN_FIRST, want]));
    }
  },
  "first token: a seed that places no token, or a line of another shape, keeps the game's words": async (_game, assert) => {
    const base = { v: 1 };
    assert.equal((await withTokenWords(base, ["Item_X"], ["USen"], archives, unread)).plan, base);
    const odd = await withTokenWords(base, ["Item_Token_Gold"], ["USen", "EUfr"], archives, first("No end"));
    assert.equal(odd.plan, base);
    assert.deepEqual(odd.why, ["USen Item_Token_Gold_SecondGetCaption: no first sentence", "EUfr: no archive"]);
  },
  "words that fit the seed: both kept through the restart, counted and declared": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      assert.deepEqual([...talonArchives(p => p === archives.get("JPja") ? 1 : null, ["JPja"])], [["JPja", archives.get("JPja")]]);
      const MAP = "TestMapA_Child", file = `Banc/TestMapA/${MAP}_Dynamic.bcett.byml.zs`;
      game.contentData({
        placements: { [MAP]: [{ id: "00000000000000a1", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" }, file } as never] },
        maps: { [MAP]: "TestMapA" },
        texts: { USen: { [POTION_TEXT]: Object.fromEntries(POTION_LINES.map(([l]) => [l, TAGS + "Made-up"])), [POUCH_TEXT]: { [TOKEN_FIRST]: "Fought for it!" } } },
      });
      const pb = new PlanBuilder(5, "stamp", "test");
      pb.chest(file, "00000000000000a1", "Item_Token_Gold", "Item_TestOne");
      pb.gift("potion_bottle", "Item_TestTwo");
      pb.fp = FP;
      const built = pb.build(), us = new Map([["USen", archives.get("USen")!]]);
      const a = await withPotionWords(built, new Map([["potion_bottle", "Item_TestTwo"]]), us, async () => TAGS + "Made-up");
      const { plan } = await withTokenWords(a.plan, built.I, ["USen"], us, first("Made-up token! More."));
      assert.equal(declarations(plan as Plan), declarations(built) + 2);
      const parts = toParts(plan as Plan);
      assert.deepEqual(linePatches(fromParts(parts)!), linePatches(plan));
      game.setSetting("seed", 5);
      game.setSetting("trust", true);
      await game.start();
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      const outs = Object.values(game.content?.outputs ?? {}) as { file?: string; texts?: { label: string; text?: string }[] }[];
      const said = (f: string) => outs.filter(o => o.file === f && o.texts?.length).flatMap(o => o.texts!.map(t => [t.label, t.text]));
      assert.deepEqual(said(POTION_TEXT), POTION_LINES.map(([l, w]) => [l, TAGS + w]));
      assert.deepEqual(said(POUCH_TEXT).filter(([l]) => l === TOKEN_FIRST), [[TOKEN_FIRST, "Made-up token!"]]);
      game.enterMap(MAP);
      await game.waitFor(() => game.logs.some(l => /^check words: \d of 3 lines as the seed says$/.test(l.text)), 600);
    },
  },
} satisfies Tests;
