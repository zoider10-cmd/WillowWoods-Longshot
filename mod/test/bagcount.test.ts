// What Link holds, over saves and loads, when a pick-up's item waited or was paid between them (bug 663 and its review of
// 2026-12-24). A grant's key keeps Longshot from giving twice, so a test that counts grants by key sees neither a second
// asking nor a take-back: here the bag itself is counted. The fake game's pouch does not go back at a load, as the game's
// does: the test keeps each save's bag and puts it back; the fake game then gives again what was given since that save.
import type { FakeGame, Tests } from "longshot/testing";
import { grant, granted, held } from "longshot/items";
import { chestFlag } from "../src/checks.ts";
import { lookGameName, pickupGameName } from "../src/drops.ts";
import { progressiveOn, startProgressive } from "../src/progressive.ts";
import { potGameName, type PotPlan } from "../src/pots.ts";
import { familyOf, level, tierAt } from "../src/families.ts";
import type { PlanBuilder } from "../src/plan.ts";
import { SAID, identityOf, keepSeed } from "./seedinforce.ts";

const SEED = 77, MAP = "InsideTheDekuTree_Boss", FOLDER = "InsideTheDekuTree";
const [A, B, LOOK, POT, CHEST] = ["00000000000000c1", "00000000000000c2", "00000000000000d1", "00000000000000e1", "00000000000000f1"];
const BAGS = ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"];
const QUIVERS = ["Item_Range_Bow", "Item_Quiver_Medium", "Item_Quiver_Large"];
const BULLETS = ["Item_Range_SlingShot", "Item_BulletBag_Medium", "Item_BulletBag_Large"];

class Bag {
  private readonly saved = new Map<number, number[]>();
  constructor(private readonly game: FakeGame, private readonly names: readonly string[]) {}
  // (a dungeon's key by Longshot's name is counted by its dungeon's own number, a flag)
  private keys(name: string): string | null { const m = /^Item_Dungeon_SmallKey_(\w+)$/.exec(name); return m ? `DungeonInfo.${m[1]}.SmallKeyNum` : null; }
  put(name: string, n: number): void { const f = this.keys(name); if (f) this.game.setFlag(f, n, { kind: "int" }); else this.game.setHeld(name, n); }
  now(): number[] { return this.names.map((n) => { const f = this.keys(n); return f ? Number(this.game.flag(f)) : held(n) ?? 0; }); }
  async save(slot = 0): Promise<void> { this.saved.set(slot, this.now()); this.game.saveGame(slot); await this.game.frames(2); }
  /** A slot's last save loaded in play, as Try Again does, its bag with it. */
  async load(slot = 0, frames = 500): Promise<void> {
    this.game.loadSlot(slot);
    this.saved.get(slot)!.forEach((n, i) => this.put(this.names[i]!, n));
    this.game.setState({ mode: "loading" }); await this.game.frames(20);
    this.game.setState({ mode: "play" }); await this.game.frames(frames);
  }
}

/** A seed with two Gold Skulltulas (`one`, `two`), a piece's look and a pot of `one`, Progressive items on. */
async function begin(game: FakeGame, one: string, two = one, names: readonly string[] = [one]): Promise<Bag> {
  keepSeed(game, SEED, (b: PlanBuilder) => {
    const file = b.file(`Banc/${FOLDER}/${MAP}_Dynamic.bcett.byml.zs`);
    b.dp = { s: [[file, 0, 0, 0, A], [file, 1, 1, 0, B]], k: [[b.item(one), {}, []], [b.item(two), {}, []]],
      l: [[0, b.item(one)]], c: [[file, LOOK, 0]], w: [[LOOK, 0, b.item(one), FOLDER, [0, 0, 0]]] } as never;
    if (names.length > 1) b.chest(`Banc/${FOLDER}/${MAP}_Dynamic.bcett.byml.zs`, CHEST, one, one);
    b.pt = { p: [[POT, 0]], k: [[b.item(one), {}, []]] } as never as PotPlan;
  });
  game.seedStorage("save", { seedOf: { seed: identityOf(SEED) } } as never, { slot: 0 });
  await game.start(); await game.frames(SAID);
  if (!progressiveOn()) startProgressive(String(SEED), true, []);
  game.loadSlot(0);
  const bag = new Bag(game, names);
  for (const n of names) bag.put(n, 0);
  game.setState({ mode: "loading" }); await game.frames(20);
  game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
  game.enterMap(MAP).setState({ mode: "play" });
  await game.frames(200);
  return bag;
}
const WAYS: Record<string, (game: FakeGame) => void> = {
  "a Gold Skulltula": (g) => { g.checkPlace(A, { map: MAP }); g.takeItem(pickupGameName(0), 1, "pickedUp"); },
  "a piece's look": (g) => { g.checkPlace(LOOK, { map: MAP }); g.takeItem(lookGameName(0), 1, "pickedUp"); },
};
const second = (g: FakeGame): void => { g.checkPlace(B, { map: MAP }); g.takeItem(pickupGameName(1), 1, "pickedUp"); };
const words = (game: FakeGame): string => game.logs.map((l) => l.text).filter((t) => /^(pick-ups|looks|progressive: Item|pots)/.test(t)).join(" / ");
const ITEMS: Record<string, string> = { "a small key": "Item_Dungeon_SmallKey_ForestTemple", "a bottle": "Item_Bottle", "a song": "Item_Melody_FireBolero", "a hammer": "Item_Hammer" };

const once: Tests = {};
for (const [way, take] of Object.entries(WAYS)) {
  for (const [what, item] of Object.entries(ITEMS)) once[`bag count: ${way} with ${what}: saved while it waits, loaded over and over: one in the bag`] = {
    fake: true, timeout: 8000, run: async (game, assert) => {
      const bag = await begin(game, item);
      take(game); await game.frames(3);
      await bag.save();
      assert.deepEqual(bag.now(), [0], "it waits");
      await game.frames(300);
      assert.deepEqual(bag.now(), [1], words(game));
      await bag.load();
      assert.deepEqual(bag.now(), [1], "a death right after: " + words(game));
      await bag.load();
      await bag.save();
      await bag.load();
      assert.deepEqual(bag.now(), [1], "saved with it, and loaded: " + words(game));
    },
  };
  for (const [what, names] of [["Bomb Bag", BAGS], ["Quiver", QUIVERS]] as const) {
    once[`bag count: ${way} with a ${what} waiting in the save, a second paid after it, then a death: both tiers are there`] = {
      fake: true, timeout: 8000, run: async (game, assert) => {
        const bag = await begin(game, names[1]!, names[1], names);
        take(game); await game.frames(3);
        await bag.save();
        await game.frames(300);
        second(game); await game.frames(300);
        assert.equal(bag.now()[1], 1, "the second tier: " + words(game));
        await bag.load();
        assert.equal(bag.now()[1], 1, "after the death: " + words(game));
        assert.equal(bag.now()[2], 0, "and no third");
        await bag.load();
        assert.deepEqual([bag.now()[1], bag.now()[2]], [1, 0], words(game));
      },
    };
  }
}

/** A pick-up found: a Skulltula's, or a pot's. */
const FOUND: Record<string, (game: FakeGame) => Promise<void>> = {
  "a Gold Skulltula": async (g) => { WAYS["a Gold Skulltula"]!(g); },
  "a pot": async (g) => { g.checkPlace(POT, { resets: true }); await g.frames(2); g.takeItem(potGameName(0), 1, "pickedUp"); },
};
/** The family's next by our rule in force (progressive.ts apply), what an event gives: by what Link has, once the mod's log
 *  has that rule (as set, or as refused beside the same one of this file's own copy of progressive.ts). */
function ruled(g: FakeGame, names: readonly string[]): string {
  const f = familyOf(names[0]!), have = level(f, (n) => held(n) ?? 0), next = tierAt(f, have);
  if (have && have < names.length && !g.logs.some((l) => l.text.startsWith("progressive: ") && (l.text.includes(` gives ${next}`) || l.text.includes(` -> ${next}`))))
    throw Error(`no rule for ${next} yet: this give is no play of the real game`);
  return next;
}
/** A give of the game's own, in its scene: told as the event's (a sale's as bought), in the bag a frame later, one second
 *  long: the step our rule in force as the scene begins makes of it, as the real game gives it. */
async function scene(g: FakeGame, names: readonly string[], reason: "event" | "bought", chest = false): Promise<void> {
  const item = ruled(g, names);
  g.setState({ mode: "movie" }).takeItem(item, 1, reason); await g.frames(1); g.setHeld(item, 1);
  if (chest) g.checkPlace(CHEST, { map: MAP }).setFlag(chestFlag({ name: "chest", id: CHEST })!, 1, { kind: "bool" });
  await g.frames(60); g.setState({ mode: "play" });
}
const OTHER_GIVES: Record<string, (game: FakeGame, names: readonly string[]) => Promise<void>> = {
  "a chest": (g, names) => scene(g, names, "event", true),
  "a person's gift": (g, names) => scene(g, names, "event"),
  "a sale": (g, names) => scene(g, names, "bought"),
};

export default {
  ...once,
  // ---- bug 1015: a found bag within a second of another give of its family, no load ----
  // (the take of the copy and two whole looks at the bag lie between a pick-up's take and its payment, some 35 ticks: a give
  //  that lands then was taken for the pick-up's own. And what Link had is read as the lowest of the last 3 s, so a give
  //  just before the take was too)
  ...Object.fromEntries(([["Bomb Bag", BAGS], ["Quiver", QUIVERS], ["Bullet Bag", BULLETS]] as const).flatMap(([what, names]) =>
    Object.keys(OTHER_GIVES).flatMap((other) => (what === "Bomb Bag" ? ["a Gold Skulltula", "a pot"] : ["a Gold Skulltula"]).flatMap((way) =>
      [["then", 0], ["then", 20], ["after", 2], ["after", 15]].map(([order, gap]) => [
        `Bug 1015 ${way}'s ${what} ${order === "then" ? `and ${gap} frames later` : `${gap} frames after`} ${other} of its family: two steps`, {
          fake: true, timeout: 9000, run: async (game, assert) => {
            const bag = await begin(game, names[1]!, names[1], names), take = FOUND[way]!, give = OTHER_GIVES[other]!;
            await game.frames(700);   // (long after the load)
            if (order === "then") { await take(game); await game.frames(gap as number); await give(game, names); }
            else { await give(game, names); await game.frames(gap as number); await take(game); }
            await game.frames(600);
            assert.deepEqual(bag.now().slice(1), [1, 0], words(game));
            await bag.save(); await bag.load(0, 900);
            assert.deepEqual(bag.now().slice(1), [1, 0], "loaded: " + words(game));
            assert.deepEqual(game.faults, []);
          },
        } satisfies Tests[string]] as const))))),
  // ---- a first bag given for its ammunition (holders.ts, key `holder:`) between a found bag's take and its payment ----
  // (that bag was there before the find is paid, so the find gives the step after it, as when the nuts were found a minute
  //  before. None of the three families judged by the take has such a bag: their first quiver and Bullet Bag are no step)
  "Holder bag: a found Nut Bag, and a first one given for its nuts before it is paid: the find gives the next, and no more": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const nuts = ["Item_NutBag_Small", "Item_NutBag_Medium", "Item_NutBag_Large"], bag = await begin(game, nuts[1]!, nuts[1], nuts);
      await game.frames(700);
      WAYS["a Gold Skulltula"]!(game); await game.frames(2);
      void grant(nuts[0]!, { key: `holder:${SEED}:${nuts[0]}` });
      await game.waitFor(() => bag.now()[0] === 1, 8);
      assert.deepEqual(bag.now(), [1, 0, 0], "the first bag is there, the find not paid yet");
      await game.frames(600);
      assert.deepEqual(bag.now(), [1, 1, 0], words(game));
      await bag.save(); await bag.load(0, 900);
      assert.deepEqual(bag.now(), [1, 1, 0], "loaded: " + words(game));
      assert.deepEqual(game.faults, []);
    },
  },
  ...Object.fromEntries(([["Quiver", QUIVERS, "Item_Quiver_Small"], ["Bullet Bag", BULLETS, "Item_BulletBag_Small"]] as const).map(([what, names, small]) => [
    `Holder bag: a found ${what}, and the first small one given for the weapon he has before it is paid: one step, the next`, {
      fake: true, timeout: 9000, run: async (game, assert) => {
        const bag = await begin(game, names[1]!, names[1], names), came = (): number => game.grants.filter((g) => g.item === small && g.state === "given").length;
        await game.frames(700);
        game.setNoRoom(small).setHeld(names[0]!, 1); await game.frames(600);   // (asked for by holders.ts itself, and on its way)
        game.setState({ mode: "movie" }).setNoRoom(small, false); await game.frames(400);
        game.setState({ mode: "play" }); WAYS["a Gold Skulltula"]!(game);
        await game.waitFor(() => came() > 0, 10);
        assert.equal(bag.now()[1], 0, "the find is not paid yet");
        await game.frames(600);
        assert.deepEqual(bag.now(), [1, 1, 0], words(game));
        await bag.save(); await bag.load(0, 900);
        assert.deepEqual(bag.now(), [1, 1, 0], "loaded: " + words(game));
        assert.deepEqual(game.faults, []);
      },
    } satisfies Tests[string]] as const)),
  // (and a piece's look, whose item is judged by the last 3 s too: bug 1004)
  ...Object.fromEntries((["a chest", "a person's gift", "a sale", "a Gold Skulltula"] as const).flatMap((other) =>
    [["and", 0], ["and", 20], ["after", 2], ["after", 15]].map(([order, gap]) => [
      `Bug 1004 a piece's look with a Bomb Bag ${order === "and" ? `and ${gap} frames later` : `${gap} frames after`} ${other} of its family: two steps`, {
        fake: true, timeout: 9000, run: async (game, assert) => {
          const bag = await begin(game, BAGS[1]!, BAGS[1], BAGS);
          const give = (): Promise<void> => other === "a Gold Skulltula" ? FOUND[other]!(game) : OTHER_GIVES[other]!(game, BAGS);
          await game.frames(700);
          if (order === "and") { WAYS["a piece's look"]!(game); await game.frames(gap as number); await give(); }
          else { await give(); await game.frames(gap as number); WAYS["a piece's look"]!(game); }
          await game.frames(600);
          assert.deepEqual(bag.now().slice(1), [1, 0], words(game));
          await bag.save(); await bag.load(0, 900);
          assert.deepEqual(bag.now().slice(1), [1, 0], "loaded: " + words(game));
          assert.deepEqual(game.faults, []);
        },
      } satisfies Tests[string]] as const))),
  "Bug 1004 a piece's look with a Bomb Bag alone: one step": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const bag = await begin(game, BAGS[1]!, BAGS[1], BAGS);
      await game.frames(700); WAYS["a piece's look"]!(game); await game.frames(600);
      assert.deepEqual(bag.now(), [1, 0, 0], words(game));
      await bag.save(); await bag.load(0, 900);
      assert.deepEqual(bag.now(), [1, 0, 0], "loaded: " + words(game));
    },
  },
  // (and taken as the other give is told, which the bag shows a frame later (Longshot #3644, pickswap.ts): what Link has at
  //  the take lacks that give, and it is no give since the take either)
  ...Object.fromEntries(([["Bomb Bag", BAGS], ["Quiver", QUIVERS], ["Bullet Bag", BULLETS]] as const).flatMap(([what, names]) => (["event", "bought"] as const).map((reason) => [
    `Bug 1015 a found ${what} taken as another of its family is told (${reason}), a frame before the bag shows that one: two steps`, {
      fake: true, timeout: 9000, run: async (game, assert) => {
        const bag = await begin(game, names[1]!, names[1], names);
        await game.frames(700);
        // (the fake game's bag has it as it is told: taken out in that moment)
        let late = false;
        granted.on((e) => { if (!late && e.item === names[0]) { late = true; game.setHeld(names[0]!, 0); } });
        game.takeItem(names[0]!, 1, reason); WAYS["a Gold Skulltula"]!(game);
        await game.waitFor(() => /Pick0 taken/.test(words(game)), 10);
        assert.deepEqual([late, bag.now()], [true, [0, 0, 0]], "told, taken, and not in the bag");
        await game.frames(1); game.setHeld(names[0]!, 1);
        await game.frames(600);
        assert.deepEqual(bag.now(), [1, 1, 0], words(game));
        await bag.save(); await bag.load(0, 900);
        assert.deepEqual(bag.now(), [1, 1, 0], "loaded: " + words(game));
        assert.deepEqual(game.faults, []);
      },
    } satisfies Tests[string]] as const))),
  // (and that give never lands: the find is the one step he gets, neither lost to it nor doubled)
  ...Object.fromEntries((["refused", "taken back"] as const).map((how) => [
    `Bug 1015 a found Bomb Bag taken as another of its family is told, which never lands (${how}): one step`, {
      fake: true, timeout: 9000, run: async (game, assert) => {
        const bag = await begin(game, BAGS[1]!, BAGS[1], BAGS);
        await game.frames(700);
        let told = false;
        granted.on((e) => { if (!told && e.item === BAGS[0]) { told = true; if (how === "refused") game.setHeld(BAGS[0]!, 0); } });
        game.takeItem(BAGS[0]!, 1, "event"); WAYS["a Gold Skulltula"]!(game);
        await game.waitFor(() => /Pick0 taken/.test(words(game)), 10);
        assert.deepEqual([told, bag.now()], [true, [how === "refused" ? 0 : 1, 0, 0]], "told as the find is taken");
        await game.frames(5); game.setHeld(BAGS[0]!, 0);
        assert.equal(game.grants.filter((g) => g.key === `skull:${SEED}:${A}`).length, 0, "the find is not paid yet");
        await game.frames(600);
        assert.deepEqual(bag.now(), [1, 0, 0], words(game));
        assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("skull:")).map((g) => g.item), [BAGS[0]], "by the find");
        await bag.save(); await bag.load(0, 900);
        assert.deepEqual(bag.now(), [1, 0, 0], "loaded: " + words(game));
        assert.deepEqual(game.faults, []);
      },
    } satisfies Tests[string]] as const)),
  ...Object.fromEntries([0, 1, 2].map((later) => [
    `Bug 1015 two found Bomb Bags, the second taken ${later} frames after the first one's step is given, the bag showing it a frame after that: two steps`, {
      fake: true, timeout: 9000, run: async (game, assert) => {
        const bag = await begin(game, BAGS[1]!, BAGS[1], BAGS), given = (): boolean => game.grants.some((g) => g.key === `skull:${SEED}:${A}` && g.state === "given");
        await game.frames(700);
        WAYS["a Gold Skulltula"]!(game);
        await game.waitFor(given, 200); game.setHeld(BAGS[0]!, 0);
        await game.frames(later); second(game); await game.frames(1); game.setHeld(BAGS[0]!, 1);
        await game.frames(600);
        assert.deepEqual(bag.now(), [1, 1, 0], words(game));
        await bag.save(); await bag.load(0, 900);
        assert.deepEqual(bag.now(), [1, 1, 0], "loaded: " + words(game));
        assert.deepEqual(game.faults, []);
      },
    } satisfies Tests[string]] as const)),
  // (and one the game counts itself as it is taken, the seed's own item, before the other give or after it: the rule of what
  //  Link has then goes by that count, so the give is told as a step higher. Two finds: the family's second step.
  //  NOT held here: counted first, then a chest. The pick-up is judged right, but the chest's own look (progressive.ts settle)
  //  goes by the lowest of the last 3 s and takes the step back, for five of the seven bags: so it was before these cures.
  //  In the kept logs the game counted a found bag only on 12-13 and 12-14, when a pick-up had the bag's own pouch data;
  //  since 12-16 it is a copy of the Piece of Heart with none of it, and no bag was counted in the 14 payments after that.
  //  Nor a Small Bomb Bag counted after the give: that gave the Small one, so a second makes no other level, and the case is
  //  the uncounted one above)
  ...Object.fromEntries(([["Bomb Bag", BAGS], ["Quiver", QUIVERS], ["Bullet Bag", BULLETS]] as const).flatMap(([what, names]) =>
    names.flatMap((own, size) => /_(Small|Medium|Large)$/.test(own) ? Object.keys(OTHER_GIVES).flatMap((other) => ["before", "after"]
      .filter((when) => !(when === "before" && other === "a chest") && !(when === "after" && own === names[0])).map((when) => [
      `Bug 1015 a found ${what} (${own}) the game counts ${when} ${other} of its family: the second step, not the third`, {
        fake: true, timeout: 9000, run: async (game, assert) => {
          const bag = await begin(game, own, own, names), step = (): number => level(familyOf(names[0]!), (n) => held(n) ?? 0);
          await game.frames(700);
          await FOUND["a Gold Skulltula"]!(game); await game.frames(2);
          if (when === "before") { game.setHeld(own, 1); await game.frames(25); }
          await OTHER_GIVES[other]!(game, names);
          if (when === "after") game.setHeld(own, 1);
          await game.frames(600);
          assert.equal(step(), 2, `${size}: ${bag.now()} ${words(game)}`);
          await bag.save(); await bag.load(0, 900);
          assert.equal(step(), 2, `loaded: ${bag.now()} ${words(game)}`);
          assert.deepEqual(game.faults, []);
        },
      } satisfies Tests[string]] as const)) : []))),
  // (what must stay as it was)
  ...Object.fromEntries(["a Gold Skulltula", "a pot"].flatMap((way) => ([
    ["alone: one step", async (game) => { await FOUND[way]!(game); }, [1, 0, 0]],
    ["the game counts itself, beside a person's gift: two steps, not three", async (game) => {
      await FOUND[way]!(game); await OTHER_GIVES["a person's gift"]!(game, BAGS); game.setHeld(BAGS[1]!, 1); }, [1, 1, 0]],
    ["ten seconds after a chest: two steps", async (game) => { await OTHER_GIVES["a chest"]!(game, BAGS); await game.frames(600); await FOUND[way]!(game); }, [1, 1, 0]],
    ["ten seconds before a chest: two steps", async (game) => { await FOUND[way]!(game); await game.frames(600); await OTHER_GIVES["a chest"]!(game, BAGS); }, [1, 1, 0]],
    ["and another pick-up's in the same moment: two steps", async (game) => { await FOUND[way]!(game); second(game); }, [1, 1, 0]],
    ["beside a person's gift of another family: one step", async (game) => { await FOUND[way]!(game); await OTHER_GIVES["a person's gift"]!(game, QUIVERS); }, [1, 0, 0]],
  ] as [string, (game: FakeGame) => Promise<void>, number[]][]).map(([what, play, want]) => [
    `Bug 1015 ${way}'s Bomb Bag ${what}`, {
      fake: true, timeout: 9000, run: async (game, assert) => {
        const bag = await begin(game, BAGS[1]!, BAGS[1], BAGS);
        await game.frames(700);
        await play(game);
        await game.frames(600);
        assert.deepEqual(bag.now(), want, words(game));
        await bag.save(); await bag.load(0, 900);
        assert.deepEqual(bag.now(), want, "loaded: " + words(game));
        assert.deepEqual(game.faults, []);
      },
    } satisfies Tests[string]] as const))),
  // ---- bug 1013: a gift of the family lands between a found bag's take and its payment ----
  // (the first gift, asked for before the save, waits for room; its load's asking again waits too, over the first ten
  //  seconds of the load. A scene's end lets it go, and Link takes the second in that moment)
  ...Object.fromEntries(([["Bomb Bag", BAGS], ["Quiver", QUIVERS], ["Bullet Bag", BULLETS]] as const).flatMap(([what, names]) =>
    (["", ", and the game counts the found one itself"] as const).map((own) => [
      `Bug 1013 a ${what}'s first gift lands between the second's take and its payment, long after a load${own}: two tiers, no third`, {
        fake: true, timeout: 8000, run: async (game, assert) => {
          const bag = await begin(game, names[1]!, names[1], names), first = `skull:${SEED}:${A}`;
          const landed = (): number => game.grants.filter((g) => g.key === first && g.state === "given").length;
          game.setNoRoom(names[0]!);
          WAYS["a Gold Skulltula"]!(game); await game.frames(200);
          await bag.save(); await bag.load(0, 900);
          assert.deepEqual([bag.now(), landed()], [[0, 0, 0], 0], "still on its way: " + words(game));
          game.setState({ mode: "movie" }).setNoRoom(names[0]!, false); await game.frames(400);
          assert.equal(landed(), 0, "none in a scene");
          game.setState({ mode: "play" }); second(game);
          await game.waitFor(() => landed() > 0, 10);
          assert.equal(bag.now()[1], 0, "the second is not paid yet");
          if (own) { await game.frames(2); game.setHeld(names[1]!, 1); }
          await game.frames(500);
          assert.deepEqual(bag.now().slice(1), [1, 0], words(game));
          assert.equal(game.grants.filter((g) => g.key === `skull:${SEED}:${B}`).length, own ? 0 : 1, words(game));
          await bag.save(); await bag.load(0, 900);
          assert.deepEqual(bag.now().slice(1), [1, 0], "loaded: " + words(game));
          assert.deepEqual(game.faults, []);
        },
      }] as const))),
  "Bug 1013 a found Bomb Bag the game counts itself, no gift beside it: not paid a second time": {
    fake: true, timeout: 8000, run: async (game, assert) => {
      const bag = await begin(game, BAGS[1]!, BAGS[1], BAGS);
      await game.frames(700);
      second(game); await game.frames(2); game.setHeld(BAGS[0]!, 1);
      await game.frames(500);
      assert.deepEqual(bag.now(), [1, 0, 0], words(game));
      assert.deepEqual(game.grants.filter((g) => g.key?.startsWith("skull:")), []);
      assert.deepEqual(game.faults, []);
    },
  },
  "bag count: two Bomb Bags waiting in one save: two tiers, however often it is loaded": {
    fake: true, timeout: 8000, run: async (game, assert) => {
      const bag = await begin(game, BAGS[0]!, BAGS[1], BAGS);
      WAYS["a Gold Skulltula"]!(game); second(game); await game.frames(3);
      await bag.save();
      await game.frames(500);
      assert.deepEqual(bag.now().slice(1), [1, 0], words(game));
      for (let i = 0; i < 3; i++) {
        await bag.load();
        assert.deepEqual(bag.now().slice(1), [1, 0], `load ${i + 1}: ` + words(game));
      }
    },
  },
  "bag count: the first Bomb Bag's grant known, the second waiting: the second is not held up": {
    fake: true, timeout: 8000, run: async (game, assert) => {
      const bag = await begin(game, BAGS[0]!, BAGS[1], BAGS);
      WAYS["a Gold Skulltula"]!(game); await game.frames(3);
      await bag.save();
      await game.frames(300);
      await bag.load(0, 3);
      second(game);
      await game.frames(600);
      assert.deepEqual(bag.now().slice(1), [1, 0], words(game));
    },
  },
  "bag count: a pot with a Bomb Bag waiting in the save, a second paid after it, then a death: both tiers are there": {
    fake: true, timeout: 8000, run: async (game, assert) => {
      const bag = await begin(game, BAGS[1]!, BAGS[1], BAGS);
      game.checkPlace(POT, { resets: true }); await game.frames(2);
      game.takeItem(potGameName(0), 1, "pickedUp"); await game.frames(3);
      await bag.save();
      await game.frames(300);
      second(game); await game.frames(300);
      assert.equal(bag.now()[1], 1, words(game));
      await bag.load();
      assert.deepEqual(bag.now().slice(1), [1, 0], words(game));
    },
  },
  "bag count: a plain dungeon item's copy, which the game itself adds under its own name: one in the bag, after a load too": {
    fake: true, timeout: 8000, run: async (game, assert) => {
      const key = "Item_Dungeon_SmallKey";   // (the copy's pouch adds this very item: drops.ts TOKEN_SCENE)
      const bag = await begin(game, key);
      game.checkPlace(A, { map: MAP }); game.takeItem(key, 1, "pickedUp");
      await game.frames(5);
      await bag.save();
      await bag.load();
      assert.deepEqual(bag.now(), [1], words(game));
      assert.equal(game.grants.length, 0, words(game));
    },
  },
} satisfies Tests;
