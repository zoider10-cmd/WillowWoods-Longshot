// Bug 1271 (the owner's game, 2026-12-26): four shelves of the Kokiri shop bought, then New Game from the title in the same
// session, and those four stood empty, "Sold out", their flags up. The game saves its own count of what each shelf sold
// (Shop_SoldNum.<keeper>.<shelf>) and its New Game does not set it back; a save with sales loaded before a New Game does the
// same, and the wrong count is saved with the new game. A shelf of ours has one in stock, so its item was out of reach.
// The fake game knows no shop: here `sells` does what the game's does (the rupees, the count, the item a little later), and
// a load or a New Game sets the flags as the game would: at a New Game the shelves' own go up and the counts stay.
//
// What only the game can say (one test, a test profile, a seed with Shops On and cheap prices; every line begins "sales: "):
//  1. A seed made by 0.0.4, this build put over it. Start, New Game, play 15 s: "the game's sold counts, first look, all read: all 0".
//  2. Buy a Kokiri shelf of the seed's: "the game's sold counts: Shop_SoldNum.Npc_Kokiri_001_Shop_Child<...>.<place> 0 -> 1".
//     No such line: the count is not what the shop goes by, and bug 1271's cause is wrong. Stop there.
//  3. Title, New Game. Go to the shop at once and look: is the shelf "Sold out"? Leave the counter, play on 15 s:
//     "first look, all read: Shop_SoldNum.<...> 1", then "... was 1 with no sale of it in this save (...): put back to 0", then
//     "... 1 -> 0". Look at the shelf again at once; if it is empty, go to Hyrule Field, come back and look. Which of the
//     two showed the ware is the answer wanted. Buy it: the item comes, "0 -> 1" again.
//  4. Save, close wholly, start, load, play 15 s: "first look, all read: ... 1", no "put back", the shelf bought still out.
//  5. A new seed made by this build ("the shops' sold counts: New Game sets back 104 of 104"; after the restart "check
//     flags: the shops' sold counts: New Game sets back 104, the plan names 104, 104 of them at its positions"). Steps 1 to 3
//     again: in the second game "first look, all read: all 0", no "put back", and the shop full at the first look.
//  6. In step 5's second game save, buy, load that save: "first look, all read: all 0", the ware there. Then load a save with a sale:
//     its count is still 1 (New Game's reset, which a load runs too, comes before the save's own numbers).
//  7. The spoiled save of step 3 before its repair was saved: load it, wait for "put back to 0", do not save, die, Try Again,
//     play 15 s. Either "first look" comes again (told as a load) or "counted as sold with nothing bought, the save's flags read
//     again"; then "put back to 0" again. Never "counts ... as sold here".
//  8. Buy a shelf, die at once (before a save of it, if the game lets him), Try Again, play 15 s: rupees, ware and shelf all as
//     before the purchase, or all as after it. The shelf empty with neither ware nor check is a fault.
//  9. In play load a second save from the pause menu, one with other sales, within 10 s of the first one's load: 15 s later its
//     own sold shelves are out, the others for sale, and no "put back" of one it bought.
// No Debug items in this test's game: what they give is no purchase to the mod, and a shelf whose only item Link has so is
// told as "the game counts ... as sold here" and stays shut. Rupees set by the Debug tab in a talk look like a payment.
import { save } from "longshot/storage";
import type { FakeGame, Tests } from "longshot/testing";
import { shopsInForce, watchShelves, type ShelfCheck } from "../src/shopsales.ts";
import { flagHash, resetsAt } from "../src/flags.ts";
import { shopsOf } from "../src/shops.ts";
import { readChecks } from "../src/checks.ts";
import * as COUNTS from "../src/soldcounts.ts";
import { KEEPERS, SoldCounts, allCounts, countsOf } from "../src/soldcounts.ts";
import { NEW_PLACEMENT } from "../src/fixed.ts";
import TABLES from "../data/tables.json" with { type: "json" };
import { flagList } from "./byml.ts";
import { FLAG_FILE } from "./main.test.ts";
import { SAID, identityOf, keepSeed } from "./seedinforce.ts";

const SEED = 77, VISIT = "UI_IsPlayingShopEvent", MARKED = { seedOf: { seed: identityOf(SEED) } };
const CHILD = "Npc_Kokiri_001_Shop_Child", SHORT = "Npc_Kokiri_001_Shop_Child_ShortStock", ADULT = "Npc_Kokiri_001_Shop_Adult";
const count = (place: number, keeper = CHILD): string => `Shop_SoldNum.${keeper}.${place}`;
const flagOf = (place: number): string => `SoldTest_${place}`;
const ITEMS: Record<number, string> = { 1: "Item_Boomerang", 2: "Item_Hookshot", 5: "Item_Hammer" };
const PLACES = Object.keys(ITEMS).map(Number), SURE = 760;
const shelf = (place: number): ShelfCheck => ({ id: `kokiri_${place}`, area: "Town", name: `Kokiri Shop: shelf ${place}`, folder: "Town", at: [0, 0, 0],
  shelf: { flag: flagOf(place), item: ITEMS[place], price: 40 } }) as unknown as ShelfCheck;

type State = { up?: readonly number[]; sold?: readonly string[] };
/** The flags as a save (or a New Game) has them: the shelves for sale, and the counts that are 1. */
function flagsAre(game: FakeGame, { up = PLACES, sold }: State): void {
  for (const p of PLACES) game.setFlag(flagOf(p), up.includes(p) ? 1 : 0, { kind: "bool" });
  if (sold) for (const k of [CHILD, SHORT, ADULT]) for (let p = 0; p < 8; p++) game.setFlag(count(p, k), sold.includes(count(p, k)) ? 1 : 0, { kind: "int" });
}
const ones = (game: FakeGame): string[] => [CHILD, SHORT, ADULT].flatMap((k) => [0, 1, 2, 3, 4, 5, 6, 7].map((p) => count(p, k))).filter((n) => game.flag(n) !== 0);
const up = (game: FakeGame): number[] => PLACES.filter((p) => game.flag(flagOf(p)) !== 0);
/** What the sales said (the test's own copy of shopsales.ts, whose words are not in the game's log). */
let lines: string[] = [];
const logger = { info: (text: string): void => { lines.push(text); }, warn: (text: string): void => { lines.push(text); } };
const said = (): string => lines.slice(-14).join(" / ") || "nothing said";
const putBack = (): string[] => lines.filter((t) => / put back to 0/.test(t));

async function inTown(game: FakeGame): Promise<void> {
  game.setState({ mode: "loading" }); await game.frames(20);
  game.setPlayer({ rupees: 200, maxRupees: 500, life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
  game.enterMap("Town_Child").setState({ mode: "play" });
  await game.frames(120);
}
/** The seed in force, slot 0 a save of it with `at0`'s flags and `rows0`'s records, loaded. */
async function start(game: FakeGame, at0: State = { sold: [] }, rows0: Record<string, unknown> = {}, marked = true): Promise<void> {
  keepSeed(game, SEED);
  game.seedStorage("save", { ...(marked ? MARKED : {}), ...rows0 } as never, { slot: 0 });
  await game.start();
  await game.frames(SAID);
  game.setFlag(VISIT, 0, { kind: "bool" }).setFlag("Shop_SelectItemIndex", -1, { kind: "int" }).setFlag("Shop_SelectItemPrice", 0, { kind: "int" });
  shopsInForce({ S: PLACES.map((p) => ({ id: `kokiri_${p}`, flag: flagOf(p) })) } as never, String(SEED));
  lines = [];
  watchShelves(PLACES.map(shelf), logger as never);
  await load(game, at0);
}
async function load(game: FakeGame, state: State, slot = 0): Promise<void> {
  game.loadSlot(slot); flagsAre(game, state);
  await inTown(game);
}
/** The title, then New Game: the shelves' flags go up, the game's counts stay as they are. */
async function newGame(game: FakeGame): Promise<void> {
  game.toTitle(); await game.frames(30);
  flagsAre(game, {});
  for (const item of Object.values(ITEMS)) game.setHeld(item, 0);
  await inTown(game);
}
async function talk(game: FakeGame): Promise<void> { game.setState({ mode: "movie" }).setFlag(VISIT, 1, { kind: "bool" }); await game.frames(40); }
async function bye(game: FakeGame, frames = 120): Promise<void> { game.setFlag(VISIT, 0, { kind: "bool" }).setState({ mode: "play" }); await game.frames(frames); }
/** The shop's sale of a shelf: the rupees and the count at once, the item half a second later (`comes` false: not yet). */
async function sells(game: FakeGame, place: number, o: { keeper?: string; comes?: boolean; cursor?: number } = {}): Promise<void> {
  game.setFlag("Shop_SelectItemIndex", o.cursor ?? place, { kind: "int" }).setFlag("Shop_SelectItemPrice", 40, { kind: "int" });
  await game.frames(2);
  game.setPlayer({ rupees: game.player()!.rupees! - 40 }).setFlag(count(place, o.keeper), 1, { kind: "int" });
  await game.frames(30);
  if (o.comes === false) return;
  game.setHeld(ITEMS[place], 1);
  await game.frames(30);
}
const flagOps = (game: FakeGame): { path: string; value: unknown }[] =>
  (Object.values(game.content?.outputs ?? {}) as { target?: string; ops?: { path: string; value: unknown }[] }[]).filter((o) => o?.target === FLAG_FILE).flatMap((o) => o.ops ?? []);

export default {
  "sold counts: shelves bought, the title, New Game in one session: every shelf has its ware again (bug 1271)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await start(game);
      await game.frames(SURE);
      await talk(game); await sells(game, 1); await sells(game, 5, { keeper: SHORT }); await bye(game);
      assert.deepEqual([up(game), ones(game)], [[2], [count(1), count(5, SHORT)]], "bought: " + said());
      await newGame(game);
      await game.frames(SURE);
      assert.deepEqual([up(game), ones(game)], [PLACES, []], said());
      assert.equal(putBack().length, 2, said());
      assert.match(putBack()[0], /Shop_SoldNum\.Npc_Kokiri_001_Shop_Child\.1 was 1 .*shelf 1/);
      // (and what is bought in the new game stays sold)
      await talk(game); await sells(game, 1); await bye(game, SURE);
      assert.deepEqual([up(game), ones(game)], [[2, 5], [count(1)]], said());
    },
  },
  "sold counts: a save with sales loaded, the title, New Game: the new game's shelves are full, the save's stay sold (bug 1271)": {
    fake: true, timeout: 30000, run: async (game, assert) => {
      const had: State = { up: [2, 5], sold: [count(1)] };
      await start(game, had, { shelvesDone: { seed: identityOf(SEED), v: ["kokiri_1"] } });
      await game.frames(SURE);
      assert.deepEqual([up(game), ones(game)], [[2, 5], [count(1)]], "loaded: " + said());
      await newGame(game);
      await game.frames(SURE);
      assert.deepEqual([up(game), ones(game)], [PLACES, []], said());
      game.toTitle(); await game.frames(30);
      await load(game, had);
      await game.frames(SURE);
      assert.deepEqual([up(game), ones(game)], [[2, 5], [count(1)]], "the save again: " + said());
      // (its flag raised by who gives the same ware, bug 800: out again, and its count left)
      game.setFlag(flagOf(1), 1, { kind: "bool" }); await game.frames(SURE);
      assert.deepEqual([up(game), ones(game)], [[2, 5], [count(1)]], "raised: " + said());
    },
  },
  "sold counts: a save spoiled before is put right after its load, once its flags are its own and no keeper talks (bug 1271)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const spoiled = [count(1), count(2), count(5, SHORT), count(2, ADULT)];
      await start(game, { sold: spoiled });
      assert.equal(ones(game).length, 4, "not at once: the flags may be the game before's");
      game.setFlag(VISIT, 1, { kind: "bool" });
      await game.frames(SURE);
      assert.equal(ones(game).length, 4, "not in a visit: " + said());
      game.setFlag(VISIT, 0, { kind: "bool" });
      await game.frames(120);
      assert.deepEqual([up(game), ones(game)], [PLACES, []], said());
      assert.equal(putBack().length, 4, said());
      await game.frames(SURE);
      assert.equal(putBack().length, 4, "said once each");
      assert.deepEqual(game.faults, []);
    },
  },
  "sold counts: a sale stays sold when the game was saved between the payment and the item, or before the flag was out": {
    fake: true, timeout: 30000, run: async (game, assert) => {
      await start(game);
      await game.frames(SURE);
      await talk(game); await sells(game, 1, { comes: false });
      game.saveGame(0); await game.frames(2);
      await load(game, { sold: [count(1)] });
      await game.frames(SURE);
      assert.deepEqual([up(game), ones(game)], [[2, 5], [count(1)]], "paid: " + said());
      await talk(game); await sells(game, 2);
      assert.equal(game.flag(flagOf(2)), 1, "no flag is written while he talks");
      game.saveGame(0); await game.frames(2);
      await load(game, { up: [2, 5], sold: [count(1), count(2)] });
      await game.frames(SURE);
      assert.deepEqual([up(game), ones(game)], [[5], [count(1), count(2)]], "marked: " + said());
      assert.deepEqual(putBack(), []);
    },
  },
  "sold counts: a purchase that no shelf was found for stays sold, also after its save is loaded and after a restart": {
    fake: true, timeout: 40000, run: async (game, assert) => {
      await start(game);
      await game.frames(SURE);
      // (the cursor unread and nothing that shows a gain: the mod gives up after a minute)
      await talk(game); await sells(game, 1, { comes: false, cursor: 99 }); await bye(game, 60);
      await game.frames(4200);
      assert.ok(said().includes("unresolved purchase"), said());
      assert.deepEqual([up(game), ones(game)], [PLACES, [count(1)]], "in the same play: " + said());
      game.saveGame(0); await game.frames(2);
      await load(game, { sold: [count(1)] });
      await game.frames(SURE);
      assert.deepEqual(ones(game), [count(1)], "after a load: " + said());
      assert.deepEqual(putBack(), []);
      assert.deepEqual(save.get("shelvesCounted"), ["kokiri_1"], "which the save says, for a restart too");
    },
  },
  "sold counts: bought right after a load, before the save's flags are sure, and no shelf found for it: stays sold": {
    fake: true, timeout: 40000, run: async (game, assert) => {
      await start(game);
      await game.frames(200);
      await talk(game); await sells(game, 1, { comes: false, cursor: 99 }); await bye(game, 60);
      await game.frames(4200 + SURE);
      assert.ok(said().includes("unresolved purchase"), said());
      assert.deepEqual([ones(game), putBack()], [[count(1)], []], said());
    },
  },
  "sold counts: two shelves of one price, another game's count on the first, the second paid for and its item still to come at the first look: the first is for sale again, the second is not": {
    fake: true, timeout: 40000, run: async (game, assert) => {
      // (200: the counts were read before the talk; 0: he went to the counter at once, and they were not)
      for (const played of [200, 0]) {
        if (played) await start(game, { sold: [count(1)] }); else { lines = []; await load(game, { sold: [count(1)] }); game.setHeld(ITEMS[2], 0); await game.frames(5); }
        await game.frames(played);
        await talk(game); await sells(game, 2, { comes: false }); await bye(game, SURE);
        assert.ok(said().includes("first look"), said());
        assert.equal(game.flag(count(2)), 1, `${played}: paid for: ` + said());
        assert.equal(game.flag(flagOf(2)), 1, `${played}: not known yet`);
        game.setHeld(ITEMS[2], 1);
        await game.frames(SURE);
        assert.deepEqual([up(game), ones(game)], [[1, 5], [count(2)]], `${played}: ` + said());
        assert.equal(putBack().length, 1, said());
      }
    },
  },
  "sold counts: the same, and no shelf is found for the payment, before the first look or after it: only the first is for sale again": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      for (const inTalk of [4200, 0]) {
        if (inTalk) await start(game, { sold: [count(1)] }); else { save.set("shelvesCounted", [] as never); game.saveGame(0); await game.frames(2); lines = []; await load(game, { sold: [count(1)] }); }
        await game.frames(200);
        await talk(game); await sells(game, 2, { comes: false, cursor: 99 }); await game.frames(inTalk); await bye(game, inTalk ? 60 : 4200);
        assert.ok(said().includes("unresolved purchase"), said());
        assert.equal(lines.findIndex((t) => /unresolved/.test(t)) < lines.findIndex((t) => /first look/.test(t)) || !lines.some((t) => /first look/.test(t)), !!inTalk, "the order meant: " + said());
        await game.frames(SURE);
        assert.deepEqual([up(game), ones(game)], [PLACES, [count(2)]], `${inTalk}: ` + said());
        assert.deepEqual(save.get("shelvesCounted"), ["kokiri_2"], said());
      }
    },
  },
  "sold counts: a save of before whose last payment found no shelf keeps the one shelf it can be sold; of several, or with none paid for, all are for sale again": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game);
      const all = [1, 2].map((p) => ({ id: `kokiri_${p}`, item: ITEMS[p] })), last = all.map(({ id }) => ({ id, ammo: "x", had: 0, price: 40, back: 0, base: 0, at: 0 }));
      const loaded = async (rows: Record<string, unknown>, sold: string[]): Promise<string[]> => {
        for (const k of ["shelvesOwed", "ammoPaid", "shelvesCounted"]) save.set(k, (rows[k] ?? null) as never);
        game.saveGame(0); await game.frames(2);
        await load(game, { sold }); await game.frames(SURE);
        return ones(game);
      };
      const owed = { shelvesOwed: { owed: {}, paid: { all, chosen: null, levels: {} } } }, ammo = { ammoPaid: { owed: [], last } };
      for (const rows of [owed, ammo]) {
        const name = Object.keys(rows)[0];
        assert.deepEqual(await loaded(rows, [count(1), count(5)]), [count(1)], `${name}: ` + said());
        assert.deepEqual(await loaded(rows, [count(1), count(2)]), [], `${name}, which of the two is not known: ` + said());
      }
      assert.deepEqual(await loaded({}, [count(1)]), [], said());
    },
  },
  "sold counts: a shelf whose item is the seed's only one and Link's already stays sold": {
    fake: true, timeout: 40000, run: async (game, assert) => {
      await start(game);
      watchShelves(PLACES.map((p) => ({ ...shelf(p), ...(p === 1 ? { once: true } : {}) })) as never, logger as never);
      for (const has of [1, 0]) {
        save.set("shelvesCounted", [] as never); game.saveGame(0); await game.frames(2);
        for (const p of [1, 2]) game.setHeld(ITEMS[p], has);
        await load(game, { sold: [count(1), count(2)] }); await game.frames(SURE);
        // (the second's may be another's: it is for sale again whatever he has)
        assert.deepEqual(ones(game), has ? [count(1)] : [], `${has}: ` + said());
      }
    },
  },
  "sold counts: a save put right, then its flags read again with no load told (a death, Try Again): put right again, and never kept as sales": {
    fake: true, timeout: 40000, run: async (game, assert) => {
      for (const sold of [[count(1), count(5, SHORT)], [count(1)]]) {
        if (!lines.length || sold.length > 1) await start(game, { sold }); else { lines = []; await load(game, { sold }); }
        await game.frames(SURE);
        assert.deepEqual(ones(game), [], "put right: " + said());
        game.setState({ mode: "paused" }); await game.frames(200);
        game.setState({ mode: "loading" }); await game.frames(20);
        flagsAre(game, { sold });
        await inTown(game); await game.frames(SURE);
        assert.deepEqual([up(game), ones(game)], [PLACES, []], `${sold.length}: ` + said());
        assert.equal(save.get("shelvesCounted") ?? null, null, "none kept as sold: " + said());
      }
    },
  },
  "sold counts: rupees paid to a keeper before the first look, for no shelf the mod knows: nothing of that shop is put back or kept until the next load": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await start(game, { sold: [count(2)] });
      await game.frames(200);
      await talk(game);
      game.setPlayer({ rupees: game.player()!.rupees! - 33 }).setFlag(count(1), 1, { kind: "int" });
      await game.frames(30);
      await bye(game, SURE);
      assert.deepEqual([up(game), ones(game)], [PLACES, [count(1), count(2)]], said());
      assert.equal(save.get("shelvesCounted") ?? null, null, "nor kept: " + said());
      assert.equal(lines.filter((t) => /until the next load/.test(t)).length, 1, "said once: " + said());
      await load(game, { sold: [count(1), count(2)] }); await game.frames(SURE);
      assert.deepEqual(ones(game), [], "the next load: " + said());
    },
  },
  "sold counts: such a payment holds back its own shop alone, and the first look says how many counts were read": (_game, assert) => {
    const game = new Map<string, number>(), out: string[] = [], ids = ["kokiri_1", "zora_1"], shelves = ids.map((id) => ({ id, name: id, counts: countsOf(id) }));
    let read = (_n: string): boolean => true, fresh = 0;
    const counts = new SoldCounts({ read: (ns: string[]) => ns.map((n) => read(n) ? game.get(n) ?? 0 : null), write: (n: string, v: number) => { game.set(n, v); }, keep: () => { out.push("kept"); },
      held: () => false, fresh: () => { fresh++; }, info: (t: string) => { out.push(t); }, warn: (t: string) => { out.push(t); } } as never);
    const looks = (): void => { for (let i = 0; i < 4; i++) counts.look(() => "open", true, false); };
    const first = (): string => out.splice(0).find((t) => /first look/.test(t)) ?? "";
    for (const id of ids) game.set(countsOf(id)[0], 1);
    counts.begin(shelves, []);
    counts.payment();
    (counts as unknown as { unplaced?(ids: string[] | null): void }).unplaced?.(["kokiri_1"]);
    looks();
    assert.deepEqual(ids.map((id) => game.get(countsOf(id)[0])), [1, 0], out.join(" / "));
    assert.ok(!out.includes("kept"));
    assert.match(first(), /all read/);
    // (Link's place not known: any shop's)
    for (const id of ids) game.set(countsOf(id)[0], 1);
    counts.begin(shelves, []);
    (counts as unknown as { unplaced?(ids: string[] | null): void }).unplaced?.(null);
    looks(); out.length = 0;
    assert.deepEqual(ids.map((id) => game.get(countsOf(id)[0])), [1, 1]);
    game.clear(); read = (n) => n === countsOf("zora_1")[0]; counts.begin(shelves, []); looks();
    assert.match(first(), /first look, 1 of 5 read: all of them 0/);
    read = () => false; counts.begin(shelves, []); looks();
    assert.match(first(), /first look, none of 5 read$/);
    assert.equal(fresh, 4, "each load reads anew");
  },
  "sold counts: a rise is a sale only with rupees paid to a keeper and for one shelf; in a talk without them it is left, and not kept": (_game, assert) => {
    const game = new Map<string, number>(), out: string[] = [], kept: string[][] = [], shelves = [1, 2].map((p) => ({ id: `s${p}`, name: `shelf ${p}`, counts: countsOf(`kokiri_${p}`) }));
    let now: "open" | "paying" = "open", names = new Set([1, 2].flatMap((p) => countsOf(`kokiri_${p}`)));
    const counts = new SoldCounts({ read: (ns) => ns.map((n) => names.has(n) ? game.get(n) ?? 0 : null), write: (n, v) => { game.set(n, v); }, keep: (ids) => { kept.push(ids); },
      held: () => false, fresh: () => {}, info: (t) => { out.push(t); }, warn: (t) => { out.push(t); } });
    const look = (quiet: boolean, talk = !quiet, n = 4): void => { for (let i = 0; i < n; i++) (counts.look as (s: unknown, q: boolean, t: boolean) => void).call(counts, () => now, quiet, talk); };
    const pays = (): void => { (counts as unknown as { payment?(): void }).payment?.(); };
    const begin = (): void => { game.clear(); now = "open"; counts.begin(shelves, []); look(true); };
    begin(); look(false); game.set(count(1), 1); look(false); look(true);
    assert.deepEqual([kept, game.get(count(1))], [[], 1], "a talk, nothing paid: " + out.join(" / "));
    begin(); look(false); game.set(count(1), 1); look(false, true, 1); pays(); look(false); look(true);
    assert.deepEqual([kept.splice(0), game.get(count(1))], [[["s1"]], 1], "up a look before the payment is seen");
    begin(); look(false); pays(); game.set(count(1), 1).set(count(2), 1); look(false); look(true);
    assert.deepEqual(kept.splice(0), [], "two at once are no purchase");
    // (a payment still waits, he dies, and a save's counts come back: neither is its shelf)
    begin(); now = "paying"; look(true); game.set(count(1), 1).set(count(2), 1); look(true);
    counts.unresolved(["s1", "s2"], true); now = "open"; look(true);
    assert.deepEqual([kept.splice(0), game.get(count(1)), game.get(count(2))], [[], 0, 0], out.join(" / "));
    // (a count first read later has not gone up: whose it is is not known)
    names = new Set([count(1)]); begin(); game.set(count(2), 1); look(true); names.add(count(2)); look(true);
    assert.deepEqual([kept, game.get(count(2))], [[], 1], out.join(" / "));
  },
  "sold counts: a read that throws for one name goes on with the others, and says once what is left out or that nothing is": (_game, assert) => {
    // (by the module's name for it: a source without it fails here, not the whole file)
    type Read = ((n: string[]) => (number | null)[]) & { fresh?(): void };
    const make = (COUNTS as unknown as { readerOf: (many: (n: string[]) => (number | null)[], warn: (t: string) => void) => Read }).readerOf;
    assert.ok(typeof make === "function", "a reader that bears a throw");
    const said: string[] = [];
    let asked = 0;
    const read = make((ns) => { asked++; if (ns.includes("bad")) throw new Error("no such flag"); return ns.map(() => 1); }, (t) => { said.push(t); });
    assert.deepEqual(read(["a", "bad", "b"]), [1, null, 1]);
    asked = 0;
    assert.deepEqual([read(["a", "bad", "b"]), asked], [[1, null, 1], 1], "the bad one is not asked for again");
    assert.equal(said.length, 1); assert.match(said[0], /bad/);
    // (a load: the bad ones are asked for again, and what was said is not said twice)
    let gone = true;
    const passing = make((ns) => { if (gone) throw new Error("not now"); return ns.map(() => 1); }, (t) => { said.push(t); });
    assert.deepEqual(passing(["a"]), [null]); passing.fresh?.(); assert.deepEqual(passing(["a"]), [null]);
    assert.equal(said.splice(1).length, 1);
    gone = false; assert.deepEqual(passing(["a"]), [null]);
    passing.fresh?.(); assert.deepEqual(passing(["a"]), [1], "read again after a load");
    const none = make(() => { throw new Error("gone"); }, (t) => { said.push(t); });
    assert.deepEqual([none(["a", "b"]), none(["a", "b"])], [[null, null], [null, null]]);
    assert.equal(said.length, 2); assert.match(said[1], /off/);
  },
  "sold counts: a shelf's item is the seed's only one by the whole list, and none that the game gives or he begins with": (_game, assert) => {
    const shelves = ["Item_Boomerang", "Item_Hammer", "Item_Lens", "Weapon_Shield_Hylian", "Item_Hookshot", "Item_DekuNutBundle", "Item_Bottle_Milk"];
    const once = (start = ""): (string | undefined)[] => readChecks({
      "checks.txt": ["Test|Chest, room 1|Town|C|1 2 3|-|00000000000000a1|Item_Lens", ...shelves.map((it, i) => `Test|Shop: shelf ${i}, 40 rupees|Town|C|1 2 3|-|-|${it}`)].join("\n"),
      "shelf_flags.txt": shelves.map((_, i) => `Shop: shelf ${i}, 40 rupees|${i}|Flag_${i}`).join("\n"), "start_items.txt": start,
    } as never).filter((c) => (c as { once?: boolean }).once).map((c) => c.shelf?.item);
    assert.deepEqual(once(), ["Item_Boomerang", "Item_Hammer"]);
    assert.deepEqual(once("Item_Hammer"), ["Item_Boomerang"]);
  },
  "sold counts: a shelf whose flag is out with no record of ours stays sold, and a save only taken as this seed's is left alone": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await start(game, { up: [2, 5], sold: [count(1)] });
      await game.frames(SURE);
      assert.deepEqual([up(game), ones(game)], [[2, 5], [count(1)]], said());
      game.seedStorage("save", MARKED as never, { slot: 3 });
      await load(game, { sold: [count(1)] }, 3);
      save.set("seedOf", { ...MARKED.seedOf, adopted: true } as never);   // (the test's own copy reads its own store)
      await game.frames(SURE);
      assert.deepEqual([up(game), ones(game)], [PLACES, [count(1)]], "taken: " + said());
      assert.deepEqual(putBack(), []);
    },
  },
  "sold counts: a seed whose plan names their places has New Game set them back; one made before is declared as ever (bug 1271)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const fl = { t: FLAG_FILE, b: [[3, 1]], n: [[7, 200]] };
      const before = [{ op: "set", path: "Data/Bool/3/DefaultValue", value: true }, { op: "set", path: "Data/Int/7/DefaultValue", value: 200 }];
      const declared = async (r?: number[]): Promise<unknown> => {
        game.fresh();
        keepSeed(game, SEED, (b) => { b.fl = { ...fl, ...(r ? { r } : {}) } as never; });
        await game.start(); await game.frames(5);
        assert.equal(game.content?.error, null);
        return JSON.parse(JSON.stringify(flagOps(game)));
      };
      assert.deepEqual(await declared(), before);
      assert.deepEqual(await declared([11, 12, 40]), [...before, ...[11, 12, 40].map((i) => ({ op: "set", path: `Data/Int/${i}/ResetTypeValue`, value: 10 }))]);
    },
  },
  "sold counts: every keeper of every shop is asked, and the counts are found in the game's list by name": (_game, assert) => {
    assert.equal(new Set(allCounts()).size, 104);
    assert.deepEqual(countsOf("kokiri_5"), [CHILD, SHORT, ADULT].map((k) => count(5, k)));
    for (const id of ["kokiri_8", "nowhere_1", "constructor_1", ""]) assert.deepEqual(countsOf(id), []);
    // (the shops of the seed maker, this PC's data: each has keepers here, and its goods lists' names are among them, with
    //  the age they may lack)
    const shops = TABLES ? shopsOf((TABLES as unknown as { consts: Record<string, unknown> }).consts, NEW_PLACEMENT) : [];
    if (shops.length) assert.deepEqual(shops.map((s) => s.key).sort(), Object.keys(KEEPERS).sort());
    for (const s of shops) for (const p of s.params) assert.ok(KEEPERS[s.key].some((k) => k === p || k === `${p}_Child`), `${s.key}: ${p}`);
    const names = [count(0), count(7, ADULT)], ints = [{ hash: flagHash("Test_Int"), value: 3 }, { hash: flagHash(names[1]), value: 0, reset: 10 }, { hash: flagHash(names[0]), value: 0, reset: 2 }];
    const found = resetsAt(flagList([], ints).buffer as ArrayBuffer, [...names, count(3)]);
    assert.deepEqual([...found].sort((a, b) => a.index - b.index), [{ name: names[1], index: 1, reset: 10 }, { name: names[0], index: 2, reset: 2 }], "one the list lacks is left out");
  },
  "sold counts: one that will not go back is left after some tries; a count that rises with rupees paid to a keeper is a sale, a new day or not": (_game, assert) => {
    const game = new Map([[count(1), 1], [count(2), 0]]), out: string[] = [], kept: string[][] = [];
    let writes = 0, sticks = true;
    const counts = new SoldCounts({ read: (names) => names.map((n) => game.get(n) ?? null), write: (n, v) => { writes++; if (!sticks) game.set(n, v); },
      keep: (ids) => { kept.push(ids); }, held: () => false, fresh: () => {}, info: (t) => { out.push(t); }, warn: (t) => { out.push("warn " + t); } });
    const shelves = [1, 2].map((p) => ({ id: `s${p}`, name: `shelf ${p}`, counts: countsOf(`kokiri_${p}`) }));
    const looks = (n: number): void => { for (let i = 0; i < n; i++) counts.look(() => "open", true, false); };
    counts.begin(shelves, []);
    looks(40);
    assert.equal(writes, 10);
    assert.equal(out.filter((t) => t.startsWith("warn")).length, 1, out.join(" / "));
    // (its record not read, or a save that is only taken: nothing is written)
    sticks = false; writes = 0;
    counts.begin(shelves, null); looks(5);
    assert.deepEqual([writes, game.get(count(1))], [0, 1]);
    counts.begin(shelves, []); looks(5);
    assert.deepEqual([writes, game.get(count(1))], [1, 0]);
    for (let day = 0; day < 2; day++) {
      // (rupees paid to the keeper: what makes it a sale, not a save read again)
      (counts as unknown as { payment?(): void }).payment?.();
      game.set(count(2), 1); looks(5);
      assert.deepEqual([writes, game.get(count(2))], [1, 1], "a sale here");
      game.set(count(2), 0); looks(5);
    }
    assert.deepEqual(kept, [["s2"]]);
    game.set(count(2), 1);
    counts.begin(shelves, kept[0]); looks(5);
    assert.deepEqual([writes, game.get(count(2))], [1, 1], "nor after a load");
  },
} satisfies Tests;
