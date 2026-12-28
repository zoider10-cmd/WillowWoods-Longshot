// Arrows without a Quiver and bombs without a Bomb Bag from a Gold Skulltula or a lying item: a blue rupee instead, as a
// chest gives (bugs 1065 and 1164; owner approved 2026-12-26). Before, "You got ..." was said and nothing came.
import type { FakeGame, Tests } from "longshot/testing";
import * as drops from "../src/drops.ts";
import { startBlueChests } from "../src/bluechests.ts";
import { lookGameName, pickupGameName } from "../src/drops.ts";
import { startPickSwaps } from "../src/pickswap.ts";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PlanBuilder, declarations, fromParts, toParts } from "../src/plan.ts";
import { countedAsDeclared } from "./served.ts";
import { MAP_B } from "./main.test.ts";
import { inPlay, takeSeen } from "./pickwindow.test.ts";

const BLUE = "TBox_Rupee_Blue", ARROWS = "TBox_ArrowBundle_Large", BOMBS = "Item_BombBundle_Small";
const SEEDS = "Item_DekuSeed";
const SIZES = ["Small", "Medium", "Large"];
/** No bag of any kind held. */
const noBags = (game: FakeGame): void => { for (const s of SIZES) for (const b of ["Item_BombBag_", "Item_Quiver_", "Item_BulletBag_", "Item_NutBag_", "Item_StickBag_"]) game.setHeld(b + s, 0); };
const given = (game: FakeGame): string[] => game.grants.map((g) => `${g.item} ${g.key} ${g.state}`);
const H = (n: number): string => n.toString(16).padStart(16, "0");
const plan = (b?: 1) => ({ F: ["a", "b"], I: [ARROWS, "Item_Hookshot", BOMBS], dp: { k: [[0, {}, []], [1, {}, []], [2, {}, []]], l: [], c: [], w: [],
  s: [[0, 1, 0, 0, H(1)], [0, 2, 1, 0, H(2)], [1, 3, 0, 0, H(3)], [1, 1, 2, 0, H(4)], [0, 9, 2, 0, H(4)]], ...(b ? { b } : {}) } }) as unknown as Parameters<typeof drops.dropsByName>[0] & { dp: drops.DropsPlan };

export default {
  "bug 1164: ammunition Link has no bag for is paid as a blue rupee by the same key, once, and said; nuts, sticks and Bombchus come as they are": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      noBags(game);
      await game.frames(20);
      const notices: string[] = [];
      startPickSwaps([ARROWS, BOMBS, "TBox_DekuNutBundle", "Item_BombchuBundle_Small"], [], [], "77", undefined, (i) => { notices.push(i); }, undefined, ["a", "b", "c", "d"]);
      for (let k = 0; k < 4; k++) await takeSeen(game, pickupGameName(k));
      // (the first nuts bring their bag, holders.ts, by a grant of its own)
      assert.deepEqual(given(game).filter((g) => !g.includes("holder:")), [`${BLUE} skull:77:a given`, `${BLUE} skull:77:b given`, "TBox_DekuNutBundle skull:77:c given", "Item_BombchuBundle_Small skull:77:d given"]);
      assert.deepEqual(notices, [BLUE, BLUE], "the window named the arrows, the bombs");
    },
  },
  "bug 1164: with a bag of any size the ammunition itself comes, and nothing more is said": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      noBags(game);
      game.setHeld("Item_Quiver_Medium", 1);
      await game.frames(20);
      const notices: string[] = [];
      startPickSwaps([ARROWS], [], [], "77", undefined, (i) => { notices.push(i); }, undefined, ["a"]);
      await takeSeen(game, pickupGameName(0));
      assert.deepEqual(given(game), [`${ARROWS} skull:77:a given`]);
      assert.deepEqual(notices, []);
    },
  },
  "bug 1164: a lying item's the same": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      noBags(game);
      await game.frames(20);
      const notices: string[] = [];
      startPickSwaps([], [BOMBS], [{ id: H(1), look: 0, at: [0, 0, 0], folder: MAP_B.split("_")[0] }], "77", undefined, (i) => { notices.push(i); });
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      await takeSeen(game, lookGameName(0));
      assert.deepEqual(given(game), [`${BLUE} 77/${H(1)} given`]);
      assert.deepEqual(notices, [BLUE]);
    },
  },
  "bug 1164: the blue rupee in the Skulltula's place: its own window, the arrows' key, and the same after a load; never both": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      noBags(game);
      await game.frames(20);
      const notices: string[] = [];
      startPickSwaps([ARROWS, BLUE], [], [], "77", undefined, (i) => { notices.push(i); }, undefined, [H(1), H(1)]);
      game.saveGame(0);
      game.setState({ mode: "movie" });
      await game.frames(2);
      game.takeItem(pickupGameName(1), 1, "pickedUp");
      await game.frames(3);
      game.saveGame(1);
      game.setHeld("Item_Quiver_Small", 1);   // (a quiver by the time it is paid: the rupee Link saw is the rupee he gets)
      game.loadSlot(1);
      game.setState({ mode: "play" });
      await game.frames(120);
      assert.deepEqual(given(game), [`${BLUE} skull:77:${H(1)} given`]);
      game.takeItem(pickupGameName(0), 1, "pickedUp");
      await game.frames(120);
      assert.equal(game.grants.filter((g) => g.state === "given").length, 1, "the same Skulltula's arrows after it: nothing more");
    },
  },
  "bug 1164: a Skulltula's drop is its blue rupee while Link has no bag, and its own with one": {
    fake: true, run: async (game, assert) => {
      // (the stand-in's seed with three Skulltulas added to its plan: the entry's own rules, from the mod's start)
      await inPlay(game);
      const parts0 = Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? "")), made = fromParts(parts0)!;
      const n = made.I.length, I = [...made.I, ARROWS, BOMBS, "Item_Hookshot"];
      const dp = drops.withBlueRupees({ k: [[n, {}, []], [n + 1, {}, []], [n + 2, {}, []]], s: [[0, 0, 0, 0, H(1)], [0, 1, 1, 0, H(2)], [0, 2, 2, 0, H(3)]], l: [], c: [], w: [] }, I);
      const parts = toParts({ ...made, I, dp });
      game.fresh();
      noBags(game);
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      const drop = (k: number): string => game.dropFor(H(k), "own"), ONE = pickupGameName(3), TWO = pickupGameName(4);
      assert.deepEqual([drop(1), drop(2), drop(3)], [ONE, TWO, "own"], "at once: before a map is loaded");
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      game.setHeld("Item_Quiver_Large", 1);
      await game.frames(30);
      assert.deepEqual([drop(1), drop(2)], ["own", TWO]);
      game.setHeld("Item_Quiver_Large", 0);
      await game.frames(30);
      assert.equal(drop(1), ONE, "another save, without one");
    },
  },
  "bug 1259: a chest's arrows, seeds or bombs are a blue rupee while Link has no bag for them, and the ammunition itself with one; every other chest as it is": {
    fake: true, run: async (game, assert) => {
      // (YD237, seen in the game: "You got five arrows!", and nothing came)
      await inPlay(game);
      const made = fromParts(Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? "")))!;
      const items = ["TBox_ArrowBundle_Medium", SEEDS, BOMBS, "Item_BombchuBundle_Small", "TBox_DekuNutBundle", "Item_DekuStickBundle_Small", "Item_Quiver_Small", "Item_ScrubBusinessSeed", "TBox_Rupee_Red"];
      const n = made.I.length, [file, , , own] = made.c[0];
      const parts = toParts({ ...made, I: [...made.I, ...items], c: [...made.c, ...items.map((_, i) => [file, H(0xa0 + i), n + i, own] as typeof made.c[number])] });
      game.fresh();
      noBags(game);
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      const holds = (): string[] => items.slice(0, 3).map((x, i) => game.dropFor(H(0xa0 + i), x));
      const rest = items.slice(3).map((_, i) => H(0xa3 + i)), others = (): (string | undefined)[] => rest.map((id) => game.rewards[id]);
      const left = others();
      assert.deepEqual(holds(), [BLUE, BLUE, BLUE], "at once: before a map is loaded");
      assert.deepEqual(left.filter((x) => x === BLUE), [], "no other chest is one");
      game.enterMap(MAP_B);
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      for (const [bag, want] of [["Item_Quiver_Large", [items[0], BLUE, BLUE]], ["Item_BulletBag_Small", [items[0], SEEDS, BLUE]], ["Item_BombBag_Medium", [items[0], SEEDS, BOMBS]]] as const) {
        game.setHeld(bag, 1);
        await game.frames(30);
        assert.deepEqual(holds(), want, bag);
      }
      noBags(game);
      game.loadSlot(0);
      await game.frames(30);
      assert.deepEqual(holds(), [BLUE, BLUE, BLUE], "an older save, without them");
    },
  },
  "bug 1259: the chest's give is ruled too, by the chest itself, so one made with its arrows says and gives the rupee; nothing changes in a scene; a rule refused stops none of the others": {
    fake: true, run: async (game, assert) => {
      noBags(game);
      await inPlay(game);
      const now = new Set<string>();
      const add = (spec: { where?: object; give?: { item?: string } }): { remove(): boolean } => {
        const s = JSON.stringify(spec);
        if (s.includes(H(3))) throw new Error("no room for another reward now");
        assert.ok(!now.has(s), `twice: ${s}`);
        now.add(s);
        return { remove: () => now.delete(s) };
      };
      const both = (n: number, item: string): string[] => [{ location: H(n) }, { gives: item, giver: H(n) }].map((where) => JSON.stringify({ where, give: { item: BLUE } }));
      startBlueChests([{ id: H(1), item: ARROWS }, { id: H(1), item: ARROWS }, { id: H(3), item: ARROWS }, { id: H(2), item: SEEDS }, { id: H(4), item: "Item_Hookshot" }], add as never);
      assert.deepEqual([...now], [...both(1, ARROWS), ...both(2, SEEDS)], "a chest in two map files once");
      game.setState({ mode: "movie" });
      game.setHeld("Item_Quiver_Small", 1);
      await game.frames(40);
      assert.equal(now.size, 4, "the quiver's own scene: what a chest says and what it gives stay one");
      game.setState({ mode: "play" });
      await game.frames(20);
      assert.deepEqual([...now], both(2, SEEDS));
      const said = game.logs.length;
      await game.frames(60);
      assert.deepEqual([[...now], game.logs.slice(said).filter((l) => l.text.startsWith("blue rupees:")).length], [both(2, SEEDS), 0], "and nothing more while the bags stay");
    },
  },
  "bug 1164: the seed's texts come first: blue rupees are added only where they fit beside them, else the plan is as it was": async (_game, assert) => {
    const p = plan(), most = (n: number) => (x: Parameters<typeof drops.dropsByName>[0]) => drops.dropDeclarations(x.dp, p.I) <= n;
    const n = drops.dropDeclarations(p.dp, p.I), stored: object[] = [];
    const pack = async (x: object) => { stored.push(x); return ["stored"]; };
    assert.deepEqual(await drops.blueRupeesIfRoom(p, most(n + 3), pack), { plan: plan(1), parts: ["stored"], asked: 3 });
    const no = await drops.blueRupeesIfRoom(p, most(n + 2), pack);
    assert.equal(no.plan, p, "one too many: the very same plan");
    assert.deepEqual([no.parts, no.asked, stored.length], [null, 3, 1]);
    const big = await drops.blueRupeesIfRoom(p, most(n + 3), async () => { throw new Error("too big to store"); });
    assert.equal(big.plan, p);
    assert.deepEqual([big.parts, big.asked], [null, 3]);
    const none: Parameters<typeof drops.dropsByName>[0] = { F: p.F, I: p.I };
    assert.deepEqual(await drops.blueRupeesIfRoom(none, most(9), pack), { plan: none, parts: null, asked: 0 });
  },
  "bug 1164: two Skulltulas taken at once, their rupees or their arrows: two rupees, each by its own key": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      noBags(game);
      await game.frames(20);
      const notices: string[] = [];
      startPickSwaps([ARROWS, ARROWS, BLUE, BLUE], [], [], "77", undefined, (i) => { notices.push(i); }, undefined, [H(1), H(2), H(1), H(2)]);
      game.setState({ mode: "movie" });
      await game.frames(2);
      game.takeItem(pickupGameName(2), 1, "pickedUp");
      game.takeItem(pickupGameName(1), 1, "pickedUp");
      await game.frames(3);
      game.setState({ mode: "play" });
      await game.frames(120);
      assert.deepEqual(given(game).sort(), [`${BLUE} skull:77:${H(1)} given`, `${BLUE} skull:77:${H(2)} given`]);
      assert.deepEqual(notices, [BLUE], "said for the one whose window named arrows");
    },
  },
  "bug 1164: slingshot seeds without a Bullet Bag the same, from a Skulltula and a lying item; with one the seeds; a Business Scrub Seed always itself": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      noBags(game);
      await game.frames(20);
      startPickSwaps([SEEDS, SEEDS, "Item_ScrubBusinessSeed"], [SEEDS], [{ id: H(9), look: 0, at: [0, 0, 0], folder: MAP_B.split("_")[0] }], "77", undefined, () => {}, undefined, [H(1), H(2), H(3)]);
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      await takeSeen(game, pickupGameName(0));
      await takeSeen(game, lookGameName(0));
      await takeSeen(game, pickupGameName(2));
      game.setHeld("Item_BulletBag_Small", 1);
      await game.frames(20);
      await takeSeen(game, pickupGameName(1));
      assert.deepEqual(given(game).filter((g) => /77/.test(g)), [`${BLUE} skull:77:${H(1)} given`, `${BLUE} 77/${H(9)} given`, `Item_ScrubBusinessSeed skull:77:${H(3)} given`, `${SEEDS} skull:77:${H(2)} given`]);
      const dp = { ...plan().dp, k: [[0, {}, []]], s: [[0, 1, 0, 0, H(1)]] } as unknown as drops.DropsPlan;
      assert.deepEqual(drops.blueRupees({ I: [SEEDS], dp: drops.withBlueRupees(dp, [SEEDS]) }), [[H(1), 1, SEEDS]], "its own blue rupee to see");
    },
  },
  "bug 1164: a seed's blue rupees stand after its pick-ups, one a Skulltula with arrows or bombs, and move none": (_game, assert) => {
    const without = drops.dropsByName(plan()), d = drops.dropsByName(plan(1));
    assert.deepEqual(d.pickups.slice(0, without.pickups.length), without.pickups);
    assert.deepEqual(d.skulls, without.skulls);
    assert.deepEqual(d.pickups.slice(without.pickups.length).map((p) => [p.id, p.source, p.item]),
      [["Pick4", H(1), BLUE], ["Pick5", H(4), BLUE], ["Pick6", H(3), BLUE]]);
    assert.equal(drops.dropDeclarations(plan(1).dp, plan(1).I) - drops.dropDeclarations(plan().dp, plan().I), 3);
    // (the plan asks for them only where one is needed)
    const none = { ...plan().dp, k: [[1, {}, []]], s: [[0, 1, 0, 0, H(1)]] } as unknown as drops.DropsPlan;
    assert.equal(drops.withBlueRupees(none, plan().I), none);
    assert.deepEqual(drops.withBlueRupees(plan().dp, plan().I), plan(1).dp);
    assert.deepEqual(drops.blueRupees(plan(1)), [[H(1), 4, "Item_Arrow_Normal"], [H(4), 5, "Item_Bomb"], [H(3), 6, "Item_Arrow_Normal"]]);
    assert.deepEqual(drops.blueRupees(plan()), []);
  },
  "bug 1164: the content module declares them as the plan counts them, each with the rupee's own words": {
    fake: true, run: async (game, assert) => {
      const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "blue rupees");
      pb.fp = FP;
      const [arrows, hook] = [pb.item(ARROWS), pb.item("Item_Hookshot")], file = pb.file("Banc/TestMapA/TestMapA_Child_Dynamic.bcett.byml.zs");
      pb.dp = { k: [[arrows, {}, []], [hook, {}, []]], s: [[file, 0, 0, 0, H(1)], [file, 1, 1, 0, H(2)], [file, 2, 0, 0, H(3)]], l: [], c: [], w: [] };
      const plain = pb.build(), blue = { ...plain, dp: drops.withBlueRupees(plain.dp!, plain.I) };
      assert.equal(declarations(blue), declarations(plain) + 2);
      const parts = toParts(blue);
      assert.deepEqual(fromParts(parts)!.dp, blue.dp, "kept in the settings");
      game.setSetting("seed", 5);
      await game.start();
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      assert.deepEqual((game.content?.results ?? []).filter((x) => /^Pick\d+$/.test(x.id)).map((x) => x.id), ["Pick0", "Pick1", "Pick2", "Pick3", "Pick4"]);
      assert.equal((JSON.stringify(game.content?.outputs).match(/You got a blue rupee!/g) ?? []).length >= 2, true, "their windows' words");
    },
  },
} satisfies Tests;
