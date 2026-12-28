// The R item wheel with one usable item (bug 57): src/wheel.ts. Willow Woods lowered the game's count of two with a
// code patch (willow-woods-wheel); Way 2 assigns the one usable item with items.selectNativeItem when nothing is.
// Fake game: main.test.ts's made-up maps, the seed in force (trust), as ammo.test.ts. The fake game's Quick Select
// knows four items (Longshot's testing_game native_hud.rs): Weapon_Range_Bow and Item_Arrow_Fire (an adult's),
// Item_DinFire and Item_NayruLove (either age's).

import type { FakeGame, Tests } from "longshot/testing";
import { MAP_A, MAP_B, setUp } from "./main.test.ts";
import { LOOKS, LOOK_EVERY, WHEEL_ITEMS, WheelWatch, lookOnce, oneToAssign, type Answer, type WheelIo } from "../src/wheel.ts";
import * as wheel from "../src/wheel.ts";

async function inForce(game: FakeGame): Promise<void> {
  setUp(game, 5);
  await game.start();
  game.enterMap(MAP_A, { age: "child" });
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  game.fresh();
  await game.frames(1);
  game.enterMap(MAP_B, { age: "child" });
  await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
}

const said = (game: FakeGame, start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);

/** A made-up game: what Link holds that his age can use, and what is assigned. */
function madeIo(usable: string[], assigned: string | null, can = true, age: "child" | "adult" | null = "child"): WheelIo & { picks: string[]; now: () => string | null } {
  let on = assigned;
  const picks: string[] = [];
  return {
    picks, now: () => on,
    eligible: (n): Answer => (can ? usable.includes(n) : null),
    selected: (n): Answer => (can ? on === n : null),
    select: (n) => { picks.push(n); on = n; return true; },
    state: () => ({ mode: "play", age, loading: false }),
  };
}

/** A made-up game with a thing that cannot work yet (bombs and no Bomb Bag), watched as in play. */
function noBag(needy = "Item_Bomb") {
  const usable: string[] = [], io = madeIo(usable, null);
  let on: string | null = null;
  const picks = io.picks;
  const g = {
    usable, empty: true as boolean | undefined, step: "Ready", age: "child", mode: "play", unsure: null as "eligible" | "selected" | null, put: (n: string | null): void => { on = n; },
    io: { picks, now: () => on },
    watch: null as unknown as WheelWatch,
    play: (): void => { g.watch.want(); for (let f = 0; f < LOOK_EVERY * 5; f++) g.watch.frame(); },
  };
  g.watch = new WheelWatch({ ...io, eligible: (n) => (g.unsure === "eligible" && n === "Item_Hookshot" ? null : io.eligible(n)),
    selected: (n) => (g.unsure === "selected" && n === "Item_Hookshot" ? null : on === n), select: (n) => { picks.push(n); on = n; return true; },
    state: () => ({ mode: g.mode, age: g.age, loading: false }),
    gameStep: () => g.step, dud: (n: string) => n === needy && g.empty === true } as WheelIo);
  return g;
}

/** The wheel's items only one age can ever use: the game's own marks (UI/Pouch/PouchTable, IsUsableAdult and
 *  IsUsableChild), read 12-25. Every other name of WHEEL_ITEMS is marked for both, or is not in that table. */
const ADULTS = ["Weapon_Range_Bow", "Item_Arrow_Fire", "Item_Arrow_Ice", "Item_Arrow_Light", "Item_Hookshot", "Item_Longshot", "Item_Hammer",
  "Item_PocketEgg", "Item_PocketCucco", "Item_CojiroCucco", "Item_OddMushroom", "Item_OddPowder", "Item_PoacherSaw", "Item_BrokenSword",
  "Item_Prescription", "Item_EyeballFrog", "Item_EyeDrop", "Item_ClaimCheck"];
const CHILDS = ["Item_DekuStick", "Weapon_Range_SlingShot", "Item_Boomerang", "Item_MagicBean", "Item_Ocarina_Fairy", "Item_ZeldaLetter",
  "Item_WeirdEgg", "Item_AlarmCucco"];

const SEEDS = "Item_ScrubBusinessSeed";
/** A made-up game with a number of Business Scrub Seeds, watched as in play, their dud told by the real cannotWork.
 *  `atNone`: whether the game still calls them usable with none left (not known: a bomb it does, a stick it doesn't). */
function withSeeds(held: number | null, age: "child" | "adult", others: string[], on: string | null, atNone: boolean) {
  const g = { held, others, on, picks: [] as string[], play: (): void => { watch.want(); for (let f = 0; f < LOOK_EVERY * 5; f++) watch.frame(); } };
  const watch = new WheelWatch({
    eligible: (n) => (n === SEEDS ? g.held !== 0 || atNone : g.others.includes(n)), selected: (n) => g.on === n,
    select: (n) => { g.picks.push(n); g.on = n; return true; }, state: () => ({ mode: "play", age, loading: false }),
    dud: (n) => wheel.cannotWork(n, (x) => (x === SEEDS ? g.held : 1)),
  });
  return g;
}

export default {
  "wheel: Bug 1192: Business Scrub Seeds the player chose stay on the button beside exactly one other usable item": (_game, assert) => {
    const wrong: string[] = [];
    for (const [age, other] of [["child", "Weapon_Range_SlingShot"], ["child", "Item_DekuStick"], ["adult", "Item_Hookshot"], ["adult", "Item_DinFire"]] as const) {
      const g = withSeeds(3, age, [other], SEEDS, false);
      g.play();   // (the next item taken, a rupee too, or the next area)
      g.play();
      if (g.on !== SEEDS || g.picks.length) wrong.push(`${age}, ${other}: ${g.on}`);
    }
    assert.deepEqual(wrong, []);
  },
  "wheel: Bug 1192: the seeds as the first and only usable item go on an empty button, as any other does, and are kept beside the next": (_game, assert) => {
    for (const [age, next] of [["child", "Weapon_Range_SlingShot"], ["adult", "Item_Hookshot"]] as const) {
      const g = withSeeds(1, age, [], null, false);
      g.play();
      assert.deepEqual([g.picks, g.on], [[SEEDS], SEEDS], age);
      g.others.push(next);
      g.play();
      assert.deepEqual([g.picks.length, g.on], [1, SEEDS], `${age}: two usable, the game's own wheel opens`);
    }
  },
  // (JScr682-start2.out.txt, 12-25: a seed thrown is off the count at once (4024, 4025), while the merchant talks the game
  //  can't say what is usable (4085), and refused, the seed is given back (5684). Looks came just after the talk; whether
  //  the count was back by the first of them is not in the log)
  "wheel: Bug 1192: the last seed thrown and given back by a merchant refused: the seeds keep the button": (_game, assert) => {
    for (const late of [0, 1, 2]) {
      let held = 1, talk = false, mode = "play", on: string | null = SEEDS;
      const picks: string[] = [], other = "Weapon_Range_SlingShot";
      const watch = new WheelWatch({ eligible: (n) => (talk ? null : n === other || (n === SEEDS && held > 0)), selected: (n) => (talk ? null : on === n),
        select: (n) => { picks.push(n); on = n; return true; }, state: () => ({ mode, age: "child", loading: false }), dud: (n) => wheel.cannotWork(n, () => (n === SEEDS ? held : 1)) });
      const play = (looks: number): void => { for (let f = 0; f < LOOK_EVERY * looks; f++) watch.frame(); };
      play(5);
      held = 0; talk = true;
      watch.want();   // (an item given in the talk, should one be)
      play(10);
      mode = "event";
      play(10);
      mode = "play"; talk = false;
      play(late);
      held = 1;
      play(5);
      watch.want();
      play(5);
      assert.deepEqual([picks, on], [[], SEEDS], `given back ${late} looks after the talk`);
    }
  },
  // (as before the seeds were in the list: a used-up seed never kept the one item that works off the button)
  "wheel: Bug 1192: seeds all used up give way to the one item that works, and none goes on an empty button": (_game, assert) => {
    for (const atNone of [false, true]) for (const [age, real] of [["child", "Weapon_Range_SlingShot"], ["adult", "Item_Hookshot"]] as const) {
      const why = `${age}, none left called ${atNone ? "usable" : "not usable"}`;
      const g = withSeeds(1, age, [], null, atNone);
      g.play();
      g.held = 0;
      g.play();
      assert.deepEqual([g.picks.length, g.on], [1, SEEDS], `${why}: nothing that works: left as it is`);
      g.others.push(real);
      g.play();
      assert.deepEqual(g.on, real, why);
      const none = withSeeds(0, age, [], null, atNone);
      none.play();
      assert.deepEqual(none.picks, [], why);
    }
    assert.deepEqual([0, 1, 3, null].map((n) => wheel.cannotWork(SEEDS, () => n)), [true, false, false, false], "by their count; one not known is no");
    assert.equal(wheel.cannotWork(SEEDS, () => { throw new Error("no game"); }), false);
  },
  "wheel: Bug 303: never replace the invisible loan during Bowling or the shooting gallery": (_game, assert) => {
    for (const step of ["Playing", "Retry", "Finish", null]) {
      const io = madeIo(["Item_WeirdEgg"], null);
      const loan = { ...io, gameStep: () => step };
      assert.equal(lookOnce(loan), false, "wait until the loan ends");
      assert.deepEqual(io.picks, []);
      lookOnce({ ...io, gameStep: () => "Ready" });
      assert.deepEqual(io.picks, ["Item_WeirdEgg"]);
    }
  },
  // (each game that lends Link a thing, in the maps it is played in. A step left behind in another map holds nothing there)
  "wheel: Bug 856: nothing put over the loan of any of the four games that lend Link an item, and assigned when the round is over": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const GAMES: Record<string, string[]> = {
        Step_MiniGame_BombchuBowling: ["Ready", "Retry", "Playing", "Finish"], Step_MiniGame_HitTarget: ["Ready", "Retry", "Playing", "Finish"],
        Step_MiniGame_Fishing: ["Ready", "Step01"], Step_Minigame_HorsebackArchery: ["Ready", "Playing", "Finish"],
      };
      await inForce(game);
      game.setGameDataList({ enums: GAMES });   // (after the game is begun anew, which drops it)
      const step = (quest: string, to: string): void => { game.setFlag(quest, to as never, { kind: "enum" }); };
      for (const quest of Object.keys(GAMES)) step(quest, "Ready");
      // (whether the wheel is looked at: with one usable item a look is what puts it on the button)
      const looked = async (): Promise<boolean> => {
        const before = said(game, "wheel check:").length;
        await game.frames(LOOK_EVERY * 5);
        return said(game, "wheel check:").length > before;
      };
      const enter = async (map: string): Promise<void> => {
        game.setState({ mode: "loading" });
        await game.frames(2);
        game.enterMap(map, { age: map.includes("_Adult") ? "adult" : "child" });
      };
      const round = async (map: string, quest: string, to: string): Promise<[during: boolean, after: boolean]> => {
        await enter(MAP_B);
        await looked();
        step(quest, to);
        await enter(map);
        const during = await looked();
        step(quest, "Ready");
        return [during, await looked()];
      };
      await looked();
      step("Step_MiniGame_Fishing", "Step01");
      await enter("HyruleField_Child");
      game.setHeld("Item_DinFire", 1);
      await game.frames(LOOK_EVERY * 5);
      assert.deepEqual(said(game, "wheel: "), [], "the rod in his hands: the one usable item is not put over it");
      step("Step_MiniGame_Fishing", "Ready");
      await game.frames(LOOK_EVERY * 5);
      assert.deepEqual(said(game, "wheel: "), ["wheel: Item_DinFire the one usable item, nothing assigned: assigned"], "the round over: put on the button");
      const wrong: string[] = [];
      for (const [quest, steps, maps] of [
        ["Step_MiniGame_BombchuBowling", ["Playing", "Retry", "Finish"], ["Market_Child"]],
        ["Step_MiniGame_HitTarget", ["Playing", "Retry", "Finish"], ["Market_Child", "KakarikoVillage_Adult", "KakarikoVillage_Adult_Alternative"]],
        ["Step_MiniGame_Fishing", ["Step01"], ["HyruleField_Child", "HyruleField_Adult"]],
        ["Step_Minigame_HorsebackArchery", ["Playing", "Finish"], ["GerudoFortress_Adult"]],
      ] as const) {
        for (const map of maps) for (const to of steps) {
          const [during, after] = await round(map, quest, to);
          if (during || !after) wrong.push(`${quest} ${to} in ${map}: ${during ? "looked at during the loan" : "not looked at after the round"}`);
        }
        if (!(await round("KokiriForest_Child", quest, steps[0]))[0]) wrong.push(`${quest} left behind: the wheel held in KokiriForest_Child too`);
      }
      assert.deepEqual(wrong, []);
    },
  },
  // (a look was given up after some 20 s: a round of fishing lasts minutes)
  "wheel: Bug 856: after a round longer than the looks last, the one usable item comes onto the button by itself": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await inForce(game);
      game.setGameDataList({ enums: { Step_MiniGame_Fishing: ["Ready", "Step01"] } });
      game.setFlag("Step_MiniGame_Fishing", "Step01" as never, { kind: "enum" });
      game.setState({ mode: "loading" });
      await game.frames(2);
      game.enterMap("HyruleField_Child", { age: "child" });
      game.setHeld("Item_DinFire", 1);
      await game.frames(3 * LOOKS * LOOK_EVERY);
      assert.deepEqual(said(game, "wheel: "), [], "the round still on");
      game.setFlag("Step_MiniGame_Fishing", "Ready" as never, { kind: "enum" });
      await game.frames(LOOK_EVERY * 2);
      assert.deepEqual(said(game, "wheel: "), ["wheel: Item_DinFire the one usable item, nothing assigned: assigned"], "no scene, no pause, no new item since");
    },
  },
  "wheel: Bug 856: pure: five minutes of a round are read no more often than a look, and a wish with no round still ends": (_game, assert) => {
    const FIVE = 5 * 60 * 60, io = madeIo(["Item_WeirdEgg"], null);
    let step = "Step01", steps = 0, asked = 0;
    const watch = new WheelWatch({ ...io, eligible: (n) => { asked++; return io.eligible(n); }, gameStep: () => { steps++; return step; } });
    for (let f = 0; f < FIVE; f++) watch.frame();
    assert.deepEqual([steps, asked, io.picks], [FIVE / LOOK_EVERY, 0, []], "one step read every LOOK_EVERY frames, nothing else");
    step = "Ready";
    for (let f = 0; f < LOOK_EVERY; f++) watch.frame();
    assert.deepEqual(io.picks, ["Item_WeirdEgg"], "the round over");
    steps = 0;
    for (let f = 0; f < FIVE; f++) watch.frame();
    assert.equal(steps, 0, "put on the button: nothing read any more");
    // (the game never answers, no round: given up after LOOKS, as before)
    const mute = madeIo([], null, false);
    let looked = 0;
    const other = new WheelWatch({ ...mute, gameStep: () => { looked++; return "Ready"; } });
    for (let f = 0; f < FIVE; f++) other.frame();
    assert.equal(looked, LOOKS);
  },
  // (the pond's step counts in all of Hyrule Field: a step the game cannot say must not keep the button empty there)
  "wheel: Bug 856: a pond's or an archery's step the game cannot say holds nothing": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await inForce(game);
      for (const [map, quest] of [["HyruleField_Child", "Step_MiniGame_Fishing"], ["GerudoFortress_Adult", "Step_Minigame_HorsebackArchery"]] as const) {
        for (const known of [false, true]) {
          // (no such name in the game's list; a value that is none of the names)
          game.setGameDataList({ enums: known ? { [quest]: ["Ready"] } : { Step_Other: ["Ready"] } });
          if (known) game.setFlag(quest, 12345, { kind: "enum" });
          game.setState({ mode: "loading" });
          await game.frames(2);
          game.enterMap(map, { age: map.endsWith("Adult") ? "adult" : "child" });
          const before = said(game, "wheel check:").length;
          await game.frames(LOOK_EVERY * 5);
          assert.ok(said(game, "wheel check:").length > before, `${map}: ${known ? "a value with no name" : "no such step"}`);
        }
      }
    },
  },
  "wheel: Bug 303: empty after the round until an item arrives, and a player's empty-ammo choice stays": (_game, assert) => {
    const usable: string[] = [];
    const io = madeIo(usable, null);
    const after = { ...io, gameStep: () => "Ready" };
    assert.equal(lookOnce(after, true), false);
    assert.deepEqual(io.picks, []);
    usable.push("Item_WeirdEgg");
    assert.equal(lookOnce(after), true);
    assert.deepEqual(io.picks, ["Item_WeirdEgg"]);
    // (each at an age that can use it: a child's Bow is no choice of his, bug 1054)
    for (const [item, age] of [["Item_Bombchu", "child"], ["Weapon_Range_SlingShot", "child"], ["Weapon_Range_Bow", "adult"]] as const) {
      const choice = madeIo(usable, item, true, age);
      lookOnce({ ...choice, gameStep: () => "Ready" });
      assert.deepEqual(choice.picks, []);
    }
  },
  "wheel: Bug 301: a child can use the Weird Egg even when the slot points at an unusable Hammer": (_game, assert) => {
    const io = madeIo(["Item_WeirdEgg"], "Item_Hammer");
    assert.equal(lookOnce(io), true);
    assert.deepEqual(io.picks, ["Item_WeirdEgg"]);
    assert.equal(lookOnce(io), true);
    assert.equal(io.picks.length, 1);
    const two = madeIo(["Item_WeirdEgg", "Item_Boomerang"], "Item_Hammer");
    lookOnce(two);
    assert.deepEqual(two.picks, []);
  },
  // (the owner's log, 12-25: the Bow found first, put on the button by the game itself; then Deku Sticks, and no wheel)
  "wheel: Bug 1054: the Bow on a child's button is no choice of his: his one usable item, the Deku Sticks, goes on": (_game, assert) => {
    const usable: string[] = [];
    const io = madeIo(usable, "Weapon_Range_Bow");
    const watch = new WheelWatch(io);
    const play = (): void => { for (let f = 0; f < LOOK_EVERY * 5; f++) watch.frame(); };
    watch.want();
    play();
    assert.deepEqual([io.picks, io.now()], [[], "Weapon_Range_Bow"], "nothing he can use yet: left as it is");
    usable.push("Item_DekuStick");
    watch.want();
    play();
    assert.deepEqual([io.picks, io.now()], [["Item_DekuStick"], "Item_DekuStick"]);
    watch.want();
    play();
    assert.equal(io.picks.length, 1, "on the button: nothing more to do");
  },
  "wheel: Bug 1054: every item: one of the other age is replaced, one of his own age or of both stays his choice": (_game, assert) => {
    const wrong: string[] = [];
    for (const [age, others, usable] of [["child", ADULTS, "Item_DekuNut"], ["adult", CHILDS, "Item_DekuNut"]] as const) {
      for (const item of others) assert.ok(WHEEL_ITEMS.includes(item), item);
      for (const item of WHEEL_ITEMS) {
        if (item === usable) continue;
        const io = madeIo([usable], item, true, age);
        const done = lookOnce(io), replaced = io.picks.length === 1 && io.picks[0] === usable;
        if (!done || replaced !== others.includes(item)) wrong.push(`${age}, ${item}: ${replaced ? "replaced" : "kept"}`);
      }
    }
    assert.deepEqual(wrong, []);
  },
  "wheel: Bug 1054: a change of age: the Bow on a child's button, then the Slingshot on an adult's": (_game, assert) => {
    for (const [from, to, on, one] of [["adult", "child", "Weapon_Range_Bow", "Item_DekuStick"], ["child", "adult", "Weapon_Range_SlingShot", "Item_Hookshot"]] as const) {
      let age: "child" | "adult" = from;
      const io = madeIo([on], on);
      const usable = (): string => (age === from ? on : one);
      const watch = new WheelWatch({ ...io, eligible: (n) => n === usable(), state: () => ({ mode: "play", age, loading: false }) });
      for (let f = 0; f < LOOK_EVERY * 5; f++) watch.frame();
      assert.deepEqual(io.picks, [], `${from}: his own`);
      age = to;
      for (let f = 0; f < LOOK_EVERY * 5; f++) watch.frame();
      assert.deepEqual(io.picks, [one], `${to}: ${on} is not his`);
    }
  },
  "wheel: Bug 1054: kept as they were: a round's loan, an answer not known, two usable, an age not known, an item a setting lets him use": (_game, assert) => {
    const bow = (usable = ["Item_DekuStick"], age: "child" | "adult" | null = "child"): ReturnType<typeof madeIo> => madeIo(usable, "Weapon_Range_Bow", true, age);
    let io = bow();
    assert.equal(lookOnce({ ...io, gameStep: () => "Playing" }), false, "a round");
    assert.deepEqual(io.picks, []);
    io = bow();
    assert.equal(lookOnce({ ...io, eligible: (n) => (n === "Weapon_Range_Bow" ? null : io.eligible(n)) }), false, "whether he can use it not known");
    assert.deepEqual(io.picks, []);
    io = bow();
    assert.equal(lookOnce({ ...io, selected: (n) => (n === "Item_Bomb" ? null : io.selected(n)) }), false, "what is assigned not known");
    assert.deepEqual(io.picks, []);
    io = bow(["Item_DekuStick", "Item_DekuNut"]);
    assert.equal(lookOnce(io), true);
    assert.deepEqual(io.picks, [], "two usable: the game's own wheel opens");
    io = bow(["Item_DekuStick"], null);
    lookOnce(io);
    assert.deepEqual(io.picks, [], "no age told: nobody's other age");
    io = bow(["Weapon_Range_Bow"]);
    assert.equal(lookOnce(io), true);
    assert.deepEqual(io.picks, [], "the game lets this child use the Bow: it stays");
  },
  // (YD178, 12-25, seen: 'Bombs' taken with no Bomb Bag give none, the game puts them on the button all the same and calls
  //  them usable; the Slingshot that came next stayed off it)
  "wheel: Bug 1074: bombs with no bag, on the button by themselves, give way to the first item that works": (_game, assert) => {
    for (const real of ["Weapon_Range_SlingShot", "Item_DekuStick", "Item_DinFire"]) {
      const g = noBag();
      g.usable.push("Item_Bomb");
      g.put("Item_Bomb");
      g.play();
      assert.deepEqual([g.io.picks, g.io.now()], [[], "Item_Bomb"], "nothing that works yet: left as it is");
      g.usable.push(real);
      g.play();
      assert.deepEqual([g.io.picks, g.io.now()], [[real], real], real);
      g.play();
      assert.equal(g.io.picks.length, 1, "once");
    }
    // (never put there by us: the button stays empty, and the first that works goes on)
    const g = noBag();
    g.usable.push("Item_Bomb");
    g.play();
    assert.deepEqual(g.io.picks, [], "empty bombs are not put on the button");
    g.usable.push("Weapon_Range_SlingShot");
    g.play();
    assert.deepEqual(g.io.picks, ["Weapon_Range_SlingShot"]);
  },
  // (the price of the simple rule: a player who puts bombs that can't work back on sees them go again at the next look)
  "wheel: Bug 1074: whoever put them there: bombs with no bag give way at the next look while exactly one item works": (_game, assert) => {
    const g = noBag();
    g.usable.push("Item_Bomb", "Weapon_Range_SlingShot");
    g.put("Item_Bomb");   // (a save loaded with both held)
    g.play();
    assert.deepEqual([g.io.picks, g.io.now()], [["Weapon_Range_SlingShot"], "Weapon_Range_SlingShot"]);
    g.put("Item_Bomb");
    g.play();
    assert.deepEqual([g.io.picks.length, g.io.now()], [2, "Weapon_Range_SlingShot"], "put back on");
    // (two that work: the game's own wheel opens, and nothing is touched)
    g.usable.push("Item_DekuNut");
    g.put("Item_Bomb");
    g.play();
    assert.deepEqual([g.io.picks.length, g.io.now()], [2, "Item_Bomb"], "two that work");
  },
  // (PFirst682 4203 and 4224, PAdult682 5834 and 7690: the button was read empty before the useless item was on it)
  "wheel: Bugs 1074, 1076: a look that finds the button empty in between changes nothing": (_game, assert) => {
    for (const [dud, real, age] of [["Item_Bomb", "Weapon_Range_SlingShot", "child"], ["Item_Arrow_Fire", "Item_Hookshot", "adult"]]) {
      const g = noBag(dud);
      g.age = age;
      g.put(dud);
      g.play();
      g.put(null);
      g.play();
      g.put(dud);
      g.usable.push(real);
      g.play();
      assert.deepEqual([g.io.picks, g.io.now()], [[real], real], dud);
    }
  },
  "wheel: Bugs 1074, 1076: a useless item that lands after the last look gives way at the next map": (_game, assert) => {
    for (const [dud, real, age] of [["Item_Bomb", "Weapon_Range_SlingShot", "child"], ["Item_Arrow_Light", "Item_Hookshot", "adult"]]) {
      const g = noBag(dud);
      g.age = age;
      g.usable.push(real);
      g.put(real);
      g.play();
      g.put(dud);
      for (let f = 0; f < LOOK_EVERY * 5; f++) g.watch.frame();
      assert.deepEqual([g.io.picks, g.io.now()], [[], dud], "no look is wanted");
      g.mode = "loading";
      g.watch.frame();
      g.mode = "play";
      for (let f = 0; f < LOOK_EVERY * 5; f++) g.watch.frame();
      assert.deepEqual([g.io.picks, g.io.now()], [[real], real], dud);
    }
  },
  "wheel: Bugs 1074, 1076: an answer the game can't give changes nothing at that look": (_game, assert) => {
    for (const what of ["eligible", "selected", "count"] as const) {
      const g = noBag();
      g.put("Item_Bomb");
      g.usable.push("Item_Bomb", "Weapon_Range_SlingShot");
      if (what === "count") g.empty = undefined; else g.unsure = what;
      g.play();
      assert.deepEqual([g.io.picks, g.io.now()], [[], "Item_Bomb"], what);
      g.unsure = null;
      g.empty = true;
      g.play();
      assert.deepEqual(g.io.picks, ["Weapon_Range_SlingShot"], `${what}, told later`);
    }
  },
  "wheel: Bugs 1074, 1076: the first sticks and nuts as in 0.0.3: put on an empty button, and kept on it, used up too": (_game, assert) => {
    for (const n of ["Item_DekuStick", "Item_DekuNut"]) {
      assert.equal(wheel.cannotWork(n, () => 0), false);
      const g = noBag();
      g.usable.push(n);
      g.play();
      assert.deepEqual([g.io.picks, g.io.now()], [[n], n], "the first");
      g.usable.push("Weapon_Range_SlingShot");
      g.play();
      g.usable.shift();   // (used up: the game calls it not usable)
      g.play();
      assert.deepEqual([g.io.picks, g.io.now()], [[n], n], "used up");
    }
  },
  "wheel: Bug 1074: bombs used up with their bag there, some left, or a bag not known: as before; a round's loan too": (_game, assert) => {
    for (const empty of [false, undefined]) {
      const g = noBag();
      g.empty = empty;
      g.usable.push("Item_Bomb");
      g.put("Item_Bomb");
      g.play();
      g.usable.push("Weapon_Range_SlingShot");
      g.play();
      assert.deepEqual(g.io.picks, [], String(empty));
    }
    // (the bag came while they were on: they stay)
    const bag = noBag();
    bag.usable.push("Item_Bomb");
    bag.put("Item_Bomb");
    bag.play();
    bag.empty = false;
    bag.play();
    bag.usable.push("Weapon_Range_SlingShot");
    bag.play();
    assert.deepEqual(bag.io.picks, []);
    const round = noBag();
    round.usable.push("Item_Bomb");
    round.put("Item_Bomb");
    round.play();
    round.step = "Playing";
    round.usable.push("Weapon_Range_SlingShot");
    round.play();
    assert.deepEqual(round.io.picks, [], "a round");
    round.step = "Ready";
    round.play();
    assert.deepEqual(round.io.picks, ["Weapon_Range_SlingShot"], "after it");
  },
  "wheel: Bug 1074: bombs that cannot work, by the bag's own counts": (_game, assert) => {
    const dud = (over: Record<string, number | null>) => wheel.cannotWork("Item_Bomb", (n) => (n in over ? over[n] : 0));
    assert.equal(dud({}), true);
    assert.equal(dud({ Item_Bomb: 3 }), false, "some held");
    for (const bag of ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"]) {
      assert.equal(dud({ [bag]: 1 }), false, `used up, ${bag}`);
      assert.equal(dud({ [bag]: null }), false, `${bag} not known`);
    }
    assert.equal(dud({ Item_Bomb: null }), false, "not known");
    assert.equal(wheel.cannotWork("Item_Bomb", () => { throw new Error("no game"); }), false);
    for (const n of WHEEL_ITEMS) if (n !== "Item_Bomb" && n !== SEEDS && !n.startsWith("Item_Arrow_")) assert.equal(wheel.cannotWork(n, () => 0), false, n);
  },
  // (YD179, 12-25, seen: Fire Arrows found with no Bow sit on an adult's button; the Hookshot that came next stayed off it.
  //  The game calls an arrow on the button not usable, and lists it as soon as another item is on it)
  "wheel: Bug 1076: magic arrows with no Bow, on an adult's button by themselves, give way to the first item that works": (_game, assert) => {
    for (const arrow of ["Item_Arrow_Fire", "Item_Arrow_Ice", "Item_Arrow_Light"]) {
      const g = noBag(arrow);
      g.age = "adult";
      g.put(arrow);
      g.play();
      assert.deepEqual(g.io.picks, []);
      g.usable.push("Item_Hookshot");
      g.play();
      assert.deepEqual([g.io.picks, g.io.now()], [["Item_Hookshot"], "Item_Hookshot"], arrow);
      g.usable.push(arrow);   // (listed now: still nothing that works)
      g.play();
      assert.equal(g.io.picks.length, 1, "once");
      g.put(arrow);
      g.play();
      assert.deepEqual([g.io.picks.length, g.io.now()], [2, "Item_Hookshot"], `${arrow} put back on`);
    }
  },
  "wheel: Bug 1076: with the Bow held the magic arrows on the button are the player's choice and stay": (_game, assert) => {
    for (const usable of [["Weapon_Range_Bow"], ["Weapon_Range_Bow", "Item_Hookshot"]]) {
      const g = noBag("Item_Arrow_Fire");
      g.age = "adult";
      g.put("Item_Arrow_Fire");
      g.play();
      g.empty = false;   // (the Bow found)
      g.usable.push(...usable);
      g.play();
      g.play();
      assert.deepEqual([g.io.picks, g.io.now()], [[], "Item_Arrow_Fire"], usable.join(", "));
    }
    for (const arrow of ["Item_Arrow_Fire", "Item_Arrow_Ice", "Item_Arrow_Light"]) {
      assert.equal(wheel.cannotWork(arrow, () => 0), true, arrow);
      for (const bow of ["Item_Range_Bow", "Weapon_Range_Bow"]) for (const n of [1, null])
        assert.equal(wheel.cannotWork(arrow, (i) => (i === bow ? n : 0)), false, `${arrow}, ${bow} ${n}`);
    }
  },
  "wheel: Bug 301: a gift can settle after the first inventory check": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      await game.frames(LOOK_EVERY * 4);
      const gift = game.give("Item_Hammer", 1);
      await game.frames(LOOK_EVERY + 5);
      await gift;
      game.setHeld("Item_DinFire", 1);
      await game.frames(LOOK_EVERY * 5);
      assert.equal(said(game, "wheel: Item_DinFire").length, 1, "late usable item should be assigned once");
    },
  },
  "wheel: pure: the one usable item is assigned when nothing is; never over a choice; two or more left to the game's wheel": (_game, assert) => {
    const e = (xs: string[]): Record<string, Answer> => Object.fromEntries(WHEEL_ITEMS.map((n) => [n, xs.includes(n)]));
    assert.deepEqual(oneToAssign(e(["Item_Hookshot"]), e([])), { item: "Item_Hookshot", sure: true });
    assert.deepEqual(oneToAssign(e(["Item_Hookshot"]), e(["Item_Hookshot"])), { item: null, sure: true }, "already on");
    assert.deepEqual(oneToAssign(e(["Item_Hookshot"]), e(["Item_Bottle_Milk"])), { item: null, sure: true }, "a choice kept");
    assert.deepEqual(oneToAssign(e(["Item_Hookshot", "Item_Boomerang"]), e([])), { item: null, sure: true }, "two: the wheel opens");
    assert.deepEqual(oneToAssign(e([]), e([])), { item: null, sure: true });
    assert.deepEqual(oneToAssign({ ...e(["Item_Hookshot"]), Item_Bomb: null }, e([])), { item: null, sure: false }, "the game can't say: asked again");
    // (the names: the wheel's own spellings, each once; the bow and the slingshot as weapons)
    assert.equal(new Set(WHEEL_ITEMS).size, WHEEL_ITEMS.length);
    for (const n of ["Weapon_Range_Bow", "Weapon_Range_SlingShot", "Item_Hookshot", "Item_Boomerang", "Item_DinFire", "Item_Ocarina_Fairy", "Item_Bottle"])
      assert.ok(WHEEL_ITEMS.includes(n), n);

    let io = madeIo(["Item_Hookshot"], null);
    assert.equal(lookOnce(io), true);
    assert.deepEqual(io.picks, ["Item_Hookshot"]);
    io = madeIo(["Item_Hookshot"], "Item_Ocarina_Fairy");
    assert.equal(lookOnce(io), true);
    assert.deepEqual(io.picks, [], "never over a choice");
    io = madeIo(["Item_Hookshot"], null, false);
    assert.equal(lookOnce(io), false, "not known: looked at again");
    assert.deepEqual(io.picks, []);
  },

  "wheel: in the fake game: young Link's one usable item assigned without the pause menu; a second leaves the choice": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      game.setHeld("Weapon_Range_Bow", 1);   // (an adult's: not usable by a child, not counted)
      const din = game.give("Item_DinFire", 1);   // (an item reaching Link: looked at again)
      await game.frames(LOOK_EVERY * 3);
      await din;
      assert.deepEqual(said(game, "wheel:"), ["wheel: Item_DinFire the one usable item, nothing assigned: assigned"]);
      // (a second item: Din's Fire stays the choice, nothing more assigned)
      const nayru = game.give("Item_NayruLove", 1);
      await game.frames(LOOK_EVERY * 3);
      await nayru;
      assert.equal(said(game, "wheel:").length, 1, said(game, "wheel:").join(" | "));
    },
  },

  "wheel: in the fake game: two usable items and nothing assigned: left to the game's wheel": {
    fake: true, run: async (game, assert) => {
      await inForce(game);
      game.setHeld("Item_DinFire", 1);
      const nayru = game.give("Item_NayruLove", 1);
      await game.frames(LOOK_EVERY * 3);
      await nayru;
      assert.deepEqual(said(game, "wheel:"), []);
    },
  },
} satisfies Tests;
