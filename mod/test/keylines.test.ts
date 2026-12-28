// Bug 623: a dungeon's item handed over by the game's own scene outside its dungeon (a chest in Mido's house, a gift,
// a shop's shelf). The game's own item of the kind is shown, with the game's second line, one for every chest: a small
// key's says it opens doors "in this area", a map's that it is the map "of the area", a compass's that it finds the
// chests "in this dungeon". A seed with such a spot says the item's own name there instead, in every language, read on
// the player's PC; the notice names the dungeon ("You got a small key of the Bottom of the Well!"). Made-up lines only.
import type { Tests } from "longshot/testing";
import * as lines from "../src/linewords.ts";
import { POUCH_TEXT, TOKEN_FIRST, linePatches, lineWants, withTokenWords } from "../src/linewords.ts";
import { LANGUAGES } from "../src/texts.ts";
import type { KeysPlan } from "../src/keys.ts";
import { declarations, type Plan, PlanBuilder } from "../src/plan.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PART_SIZE, partsOfText } from "../src/plan.ts";
import { MAP_A, baseContent, launcherPreset, plan as storedPlan, setUp, texts } from "./main.test.ts";
import { addPreparedPouch, canServe } from "./servedgame.ts";
import { TEXT_ARCHIVE } from "./madegame.ts";

type Read = (file: string, language: string, label: string) => Promise<string | null>;
type WithKeyWords = (plan: object, languages: readonly string[], archives: ReadonlyMap<string, string>, read: Read) =>
  Promise<{ plan: object; why: string[] }>;
/** (looked up by name: before the fix linewords.ts has none, and the test must fail for that, not fail to load) */
const withKeyWords = (assert: { ok(v: unknown, m?: string): void }): WithKeyWords => {
  const f = (lines as unknown as { withKeyWords?: WithKeyWords }).withKeyWords;
  assert.ok(typeof f === "function", "bug 623: a small key found outside its dungeon keeps the game's line \"in this area\": linewords.ts makes no line for it");
  return f!;
};

const archives = new Map(LANGUAGES.map(l => [l, `Mals/${l}.Product.110.sarc.zs`] as const));
const SMALL = "Item_Dungeon_SmallKey", MAP = "Item_Dungeon_Map", COMPASS = "Item_Dungeon_Compass", BOSS = "Item_Dungeon_BossKey";
/** a made-up game: each item's name by language, its second line the false one */
const game: Read = async (_f, lang, label) => label.endsWith("_Name") ? `{tag:9.9}Name ${lang} ${label.slice(0, -5)}` : "False: in this area.";
const unread: Read = () => { throw new Error("unexpected read"); };
const dk = (...n: KeysPlan["n"][number][]): { dk: KeysPlan } => ({ dk: { n, r: [] } });

export default {
  "bug 623: a small key in a chest outside its dungeon says its name, not \"this area\", in all 16 languages": async (_game, assert) => {
    const f = withKeyWords(assert);
    const r = await f({ v: 1, ...dk(["00000000000000a1", `${SMALL}_BottomOfTheWell`, "c"], ["00000000000000a2", `${SMALL}_ShadowTemple`, "c"]) },
      LANGUAGES, archives, game);
    assert.deepEqual(r.why, []);
    assert.equal(LANGUAGES.length, 16);
    assert.ok(!/[^\x00-\x7f]/.test(JSON.stringify(r.plan)), "ASCII in the plan");
    assert.deepEqual(linePatches(r.plan).map(p => [p.target, p.file, p.texts]),
      LANGUAGES.map(l => [archives.get(l), POUCH_TEXT, [{ op: "set", label: `${SMALL}_GetCaption`, text: `{tag:9.9}Name ${l} ${SMALL}` }]]));
    assert.deepEqual(lineWants(r.plan), LANGUAGES.map(l => [l, POUCH_TEXT, `${SMALL}_GetCaption`, `{tag:9.9}Name ${l} ${SMALL}`]));
  },
  "bug 623: a map and a compass from a gift or a shelf too; a Boss Key's line names no place and stays": async (_game, assert) => {
    const f = withKeyWords(assert);
    const r = await f(dk(["a1", `${MAP}_FireTemple`, "g"], ["a2", `${COMPASS}_IceCavern`, "h"], ["a3", `${BOSS}_FireTemple`, "c"], ["a4", `${SMALL}_FireTemple`, "c"]),
      ["USen"], archives, game);
    assert.deepEqual(linePatches(r.plan).map(p => p.texts.map(t => [t.label, t.text])),
      [[[`${SMALL}_GetCaption`, `{tag:9.9}Name USen ${SMALL}`], [`${MAP}_GetCaption`, `{tag:9.9}Name USen ${MAP}`], [`${COMPASS}_GetCaption`, `{tag:9.9}Name USen ${COMPASS}`]]]);
  },
  "bug 623: a seed it does not concern keeps the game's words, and its plan": async (_game, assert) => {
    const f = withKeyWords(assert);
    // (no dungeon item Anywhere; only pick-ups of ours, which have their own words; only a Boss Key)
    for (const base of [{ v: 1 }, { v: 1, dk: undefined }, dk(), dk(["a1", `${SMALL}_FireTemple`, "s"], ["a2", `${MAP}_FireTemple`, "p"], ["a3", `${COMPASS}_FireTemple`, "x"]),
      dk(["a3", `${BOSS}_FireTemple`, "c"])]) {
      const r = await f(base, LANGUAGES, archives, unread);
      assert.equal(r.plan, base, JSON.stringify(base));
      assert.deepEqual(r.why, []);
      assert.deepEqual(linePatches(r.plan), []);
    }
  },
  "bug 623: a language whose name is not read keeps the game's line, and says so": async (_game, assert) => {
    const f = withKeyWords(assert);
    const r = await f(dk(["a1", `${SMALL}_FireTemple`, "c"], ["a2", `${MAP}_FireTemple`, "c"]), ["USen", "EUfr", "JPja", "XXxx"], archives,
      async (file, lang, label) => lang === "EUfr" && label === `${MAP}_Name` ? null : game(file, lang, label));
    assert.deepEqual(r.why, [`EUfr ${MAP}_Name: not read`, "XXxx: no archive"]);
    assert.deepEqual(linePatches(r.plan).map(p => [p.target, p.texts.length]), [[archives.get("USen"), 2], [archives.get("JPja"), 2]]);
  },
  "bug 623: the keys' lines go in the first token's patch, a language: no declaration more beside it, 16 without it": async (_game, assert) => {
    const f = withKeyWords(assert);
    const pb = new PlanBuilder(5, "stamp", "test");
    pb.gift("some_gift", "Item_Token_Gold");
    pb.dk = { n: [["00000000000000a1", `${SMALL}_FireTemple`, "c"]], r: [] };
    pb.fp = FP;
    const built = pb.build();
    const alone = await f(built, LANGUAGES, archives, game);
    assert.equal(declarations(alone.plan as Plan), declarations(built) + 16);
    const token = await withTokenWords(built, built.I, LANGUAGES, archives, async (_f, _l, label) => label.endsWith("_SecondGetCaption") ? "Made-up token! More." : "x");
    assert.equal(declarations(token.plan as Plan), declarations(built) + 16);
    const both = await f(token.plan, LANGUAGES, archives, game);
    assert.equal(declarations(both.plan as Plan), declarations(built) + 16, "one texts patch an archive and file");
    assert.deepEqual(linePatches(both.plan).map(p => p.texts.map(t => t.label)), LANGUAGES.map(() => [TOKEN_FIRST, `${SMALL}_GetCaption`]));
  },
  // (review 12-23: no test reached the entry's own lines, where the plan with the keys' lines must be the one the hints
  //  are added to and the one stored: `withTexts(token.plan` in place of `keyed.plan` loses them, and nothing said so)
  "bug 623: a Default seed made by the entry itself stores the keys' lines, read from the game's own texts": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      if (!canServe()) return game.skip("this PC has no prepared data or reference world");
      const lang = TEXT_ARCHIVE.replace(/^Mals\/([A-Za-z]+)\..*$/, "$1");
      setUp(game, 6150, false);
      const names = Object.fromEntries([SMALL, MAP, COMPASS, BOSS].map((i) => [`${i}_Name`, `Made-up name of ${i}`]));
      game.contentData({ ...baseContent(), texts: { [lang]: { [POUCH_TEXT]: { ...names, [TOKEN_FIRST]: "Fought for it!", "Item_Token_Gold_SecondGetCaption": "Made-up token! More." } } } } as never);
      launcherPreset(game, 4);
      game.setSetting("standIn", false);
      game.setSetting("trust", false);
      addPreparedPouch(game);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 6000);
      assert.deepEqual(texts(game, "no seed:"), []);
      const made = storedPlan(game) as (object & { dk?: KeysPlan }) | null;
      assert.ok(made, "a plan stored");
      withKeyWords(assert);
      const kinds = [SMALL, MAP, COMPASS].filter((i) => (made!.dk?.n ?? []).some(([, named, k]) => "cgh".includes(k) && named.startsWith(i + "_")));
      assert.ok(kinds.includes(SMALL), `Default has a small key in a chest, a gift or a shelf: ${JSON.stringify(made!.dk?.n.slice(0, 4))}`);
      const want = kinds.map((i) => [lang, POUCH_TEXT, `${i}_GetCaption`, `Made-up name of ${i}`]);
      assert.deepEqual(lineWants(made!).filter(([, , label]) => label.endsWith("_GetCaption") && label.startsWith("Item_Dungeon_")), want,
        "the stored plan has the keys' lines: " + texts(game, "words:").concat(texts(game, "dungeon items:")).join("; "));
    },
  },
  // (review 12-23, second round: the making without the keys' lines is used only where it keeps MORE hints. Before, it
  //  was used whenever the first did not fit whole, so a seed whose house list is too big either way lost the keys'
  //  lines for nothing. `kept`: the hints' declarations a making keeps, -1 where the making cannot be stored at all.)
  "bug 623: the keys' lines go only where the seed without them keeps more hints": async (_game, assert) => {
    type Try<R> = { made: R; kept: number; whole: boolean };
    const fit = (lines as unknown as { keyLinesLast?: <P extends object, R>(keyed: P, plain: P, attempt: (base: P) => Promise<Try<R>>,
      say: (text: string) => void) => Promise<{ made: R; base: P }> }).keyLinesLast;
    assert.ok(typeof fit === "function", "a seed near the limit loses its hints before the keys' 16 lines: linewords.ts has no keyLinesLast");
    const keyed = { k: 1 }, plain = { k: 0 };
    const run = async (first: [number, boolean], second: [number, boolean], a = keyed, b = plain) => {
      const tried: object[] = [], said: string[] = [];
      const r = await fit!(a, b, async (base) => {
        tried.push(base);
        const [kept, whole] = tried.length === 1 ? first : second;
        return { made: { of: base, n: tried.length }, kept, whole };
      }, (t) => said.push(t));
      return { r, tried, said };
    };
    // it fits whole: made once, with the lines, nothing said
    let x = await run([40, true], [40, true]);
    assert.deepEqual([x.tried, x.r.base, x.r.made, x.said], [[keyed], keyed, { of: keyed, n: 1 }, []]);
    // no hints with the lines, all of them without: the second making, and said in the log
    x = await run([0, false], [40, true]);
    assert.deepEqual([x.tried, x.r.base, x.r.made], [[keyed, plain], plain, { of: plain, n: 2 }]);
    assert.equal(x.said.length, 1);
    assert.match(x.said[0], /dungeon items' lines/);
    // the house list dropped with the lines, kept without them: more hints, the second making
    x = await run([35, false], [40, true]);
    assert.deepEqual(x.r.base, plain);
    // the house list does not fit either way: the second is no better, the FIRST is kept with its keys' lines
    // (this was "the second making is the answer": changed, the second cost the lines and gave nothing back)
    x = await run([35, false], [35, false]);
    assert.deepEqual([x.tried, x.r.base, x.r.made], [[keyed, plain], keyed, { of: keyed, n: 1 }]);
    assert.equal(x.said.length, 1);
    assert.match(x.said[0], /kept/);
    x = await run([0, false], [0, false]);
    assert.deepEqual(x.r.base, keyed);
    // the plan with the lines cannot be stored at all, without them it can (even with no hints): the second
    x = await run([-1, false], [0, false]);
    assert.deepEqual(x.r.base, plain);
    // neither can be stored: the first, whose trouble the caller tells as before the lines
    x = await run([-1, false], [-1, false]);
    assert.deepEqual(x.r.base, keyed);
    // a seed with no keys' lines: made once whatever it says, as before
    x = await run([0, false], [40, true], plain, plain);
    assert.deepEqual([x.tried, x.r.base, x.said], [[plain], plain, []]);
  },
  "bug 623: what the keys' lines cost in the stored plan: under half of one of its 20 parts": async (_game, assert) => {
    const f = withKeyWords(assert);
    const real = new Map(LANGUAGES.map(l => [l, `Mals/${l}.Product.110.sarc.zs`] as const));
    const base = { v: 1, pad: Array.from({ length: 300 }, (_, i) => `Banc/Area${i % 17}/Map${i}_Dynamic.bcett.byml.zs|${(i * 2654435761 >>> 0).toString(16)}`) };
    const r = await f({ ...base, ...dk(["a1", `${SMALL}_FireTemple`, "c"], ["a2", `${MAP}_FireTemple`, "c"], ["a3", `${COMPASS}_FireTemple`, "c"]) }, LANGUAGES, real,
      async (_f, lang, label) => `Made-up ${lang} name of ${label}`);
    assert.equal(lineWants(r.plan).length, 48);
    const stored = (p: object): number => partsOfText(JSON.stringify(p)).join("").length;
    const cost = stored(r.plan) - stored({ ...r.plan, lw: undefined });
    assert.ok(cost > 0 && cost < (PART_SIZE - 32) / 2, `48 lines cost ${cost} stored bytes of ${PARTS * (PART_SIZE - 32)}`);
  },
} satisfies Tests;