import type { Tests } from "longshot/testing";
import { cutSettings } from "../src/fixed.ts";
import { LESSONS } from "../src/lessonEvents.ts";
import { giftHash, giftRules } from "../src/gifts.ts";
import { PlanBuilder, declarations, fromParts, toParts, partsOfText } from "../src/plan.ts";
import { songChecks, songPatches, songPlan } from "../src/songs.ts";

const fairy = "Item_Ocarina_Fairy";
const held = "Item_M6c0221f4_HeldOcarinaFairy";
const copy = { item: fairy, id: "HeldOcarinaFairy", from: "Item_Melody_SunSong" };

function acceptsActor(key: string, event: string, got: string) {
  const checks = songChecks({ [key]: fairy }, [copy]);
  const op = checks.patches.flatMap(p => "flow" in p ? p.flow : []).find(o => o.event === event);
  if (!op?.set.ActorName) throw new Error(`Missing actor for ${key} ${event}`);
  return checks.matches(op.set.ActorName, got);
}

export default {
  "Scrubs change seven sales for four checks and preserve normal prices": (_game, assert) => {
    const keys = ["scrub_heart_field", "scrub_heart_secret", "scrub_sticks", "scrub_nuts"];
    const items = ["Item_Boomerang", "Item_Bottle", "Item_StickBag_Large", "Obj_Heart_Piece"];
    const gives = new Map(keys.map((key, i) => [giftHash(key), items[i]] as const));
    for (const cheap of [false, true]) {
      const plan = songPlan(gives, null, false, cheap);
      const ops = songPatches(plan).flatMap(p => "flow" in p && p.target.includes("Scrub_Business") ? p.flow : []);
      assert.equal(ops.length, 7, "missing Scrub sale events");
      assert.equal(new Set(ops.map(o => o.event)).size, 7);
      for (let i = 0; i < keys.length; i++) {
        assert.equal(plan[keys[i]], items[i]);
        assert.equal(ops.filter(o => o.set.ActorName === items[i]).length, [1, 1, 3, 2][i]);
      }
      for (const op of ops) assert.equal(op.set.Price, cheap ? 10 : undefined);
      assert.deepEqual(giftRules("LostWood", new Map(keys.map((k,i) => [k,items[i]] as const)), plan).rules, []);
    }
  },
  "Bug 571: the adult fishing reward cannot intercept the lake scale": (_game, assert) => {
    const prize = "TBox_Rupee_Blue", key = "fishing_adult";
    const gifts = new Map([[key, prize]]);
    const plan = songPlan(new Map([[giftHash(key), prize]]), null);
    assert.deepEqual(giftRules("HyruleField", gifts, plan).rules, [], "the lake scale must pass through");
    const patch = songPatches(plan).find(p => p.target === "Event/EventFlow/MiniGame_Fishing.bfevfl.zs");
    const ops = patch && "flow" in patch ? patch.flow : [];
    assert.equal(ops.find(o => o.event === "Event579")?.set.ReveiveItem, prize);
    assert.equal(ops.find(o => o.event === "Event822")?.set.ActorName, prize);
    assert.equal(ops.length, 2, "keep child fishing unchanged");
  },
  "Bug 571: an older plan keeps the fishing reward on the adult map only": (_game, assert) => {
    const gifts = new Map([["fishing_adult", "TBox_Rupee_Blue"]]);
    assert.deepEqual(giftRules("HyruleField", gifts, undefined, "HyruleField_Child").rules, [], "child lake scale");
    assert.equal(giftRules("HyruleField", gifts, undefined, "HyruleField_Adult").rules.length, 1);
  },
  "Bug 320: a replacement for a heart prize reaches the scene before the count message": (_game, assert) => {
    const boots = "Item_HeavyBoot", heart = "Obj_Heart_Piece";
    for (const [key, area, flow, events] of [
      ["skulltula_house_50", "KakarikoVillage", "GatheringTokenGold", [["Event219", "TakenRewardActor"]]],
      ["fishing_child", "HyruleField", "MiniGame_Fishing", [["Event573", "ReveiveItem"], ["Event821", "ActorName"]]],
      ["skull_kid_song", "LostWood", "Npc_SkullKid_Child", [["Event71", "ActorName"]]],
      ["archery_heart", "GerudoFortress", "Minigame_HorsebackArchery", [["Event322", "ActorName"]]],
    ] as const) {
      const plan = songPlan(new Map([[giftHash(key), boots]]), null);
      const patch = songPatches(plan).find(p => p.target === `Event/EventFlow/${flow}.bfevfl.zs`);
      for (const [event, param] of events) {
        const value = patch && "flow" in patch && patch.flow.find(op => op.event === event)?.set[param];
        assert.equal(value, boots, `${key} ${event} still hands over the piece`);
      }
      assert.deepEqual(giftRules(area, new Map([[key, boots]]), plan).rules, [], key);
      assert.deepEqual(songPlan(new Map([[giftHash(key), heart]]), null), {}, "keep the real piece's count");
    }
  },
  "Bug 320: a piece replacing the archery quiver reaches both scenes even when the first prize is boots": (_game, assert) => {
    const heart = "Obj_Heart_Piece", boots = "Item_HeavyBoot";
    const items = new Map([["archery_heart", boots], ["archery_quiver", heart]]);
    const plan = songPlan(new Map([...items].map(([key, item]) => [giftHash(key), item])), null);
    const patch = songChecks(plan, []).patches.find(p => p.target.endsWith("/Minigame_HorsebackArchery.bfevfl.zs"));
    const ops = patch && "flow" in patch ? patch.flow : [];
    assert.equal(ops.find(o => o.event === "Event322")?.set.ActorName, boots);
    for (const event of ["Event319", "Event320"]) {
      assert.equal(ops.find(o => o.event === event)?.set.ActorName, heart, event);
    }
    assert.deepEqual(giftRules("GerudoFortress", items, plan).rules, []);
  },
  "Bug 320: horseback archery keeps both rewards when a quiver and a piece trade places": (_game, assert) => {
    const heart = "Obj_Heart_Piece";
    for (const quiver of ["Item_Quiver_Medium", "Item_Quiver_Large"]) {
      const items = new Map([["archery_heart", quiver], ["archery_quiver", heart]]);
      const plan = songPlan(new Map([...items].map(([key, item]) => [giftHash(key), item])), null);
      const patch = songChecks(plan, []).patches.find(p => p.target.endsWith("/Minigame_HorsebackArchery.bfevfl.zs"));
      const ops = patch && "flow" in patch ? patch.flow : [];
      assert.equal(ops.length, 3, "only the three handovers change, never the quiver check");
      for (const event of ["Event319", "Event320", "Event322"]) {
        assert.equal(ops.find(o => o.event === event)?.set.ActorName, event === "Event322" ? quiver : heart, event);
      }
      assert.deepEqual(giftRules("GerudoFortress", items, plan).rules, []);
    }
  },
  "Prize events with songs off: replace the prizes without installing lesson models": (_game, assert) => {
    const gifts = new Map([[giftHash("rolling_goron"), "Obj_Heart_Piece"], [giftHash("bowling_heart"), "TBox_Rupee_Purple"]]);
    const plan = songPlan(gifts, null);
    assert.deepEqual(Object.keys(plan).sort(), ["bowling_heart", "rolling_goron"]);
    const pb = new PlanBuilder(1, "", "makeSeed");
    const base = declarations(pb.build());
    const withGifts = new PlanBuilder(1, "", "makeSeed");
    withGifts.songs = plan;
    assert.equal(declarations(withGifts.build()), base + 2);
  },
  "Prize events 311 and 302: both Goron tiers and Bowling count the seed prize before CheckHeart": (_game, assert) => {
    const gives = new Map<string, string>(LESSONS.map(l => [giftHash(l.key), l.item]));
    const piece = "Obj_Heart_Piece", rupee = "TBox_Rupee_Purple";
    const gifts = new Map([["rolling_goron", piece], ["bowling_heart", rupee], ["bowling_bag", piece]]);
    for (const [key, item] of gifts) gives.set(giftHash(key), item);
    const plan = songPlan(gives);
    const ops = songChecks(plan, []).patches.flatMap(p => "flow" in p ? p.flow : []);
    const prize = (event: string) => ops.find(o => o.event === event)?.set.ReveiveItem;
    assert.deepEqual(["Event58", "Event92"].map(prize), [piece, piece], "both rolling Goron prizes");
    assert.equal(prize("Event143"), rupee, "Bowling's heart prize");
    assert.deepEqual(["Event304", "Event306"].map(prize), [piece, piece], "Bowling's separate bag prize");
    for (const area of ["Market", "GoronCity"]) assert.deepEqual(giftRules(area, gifts, plan).rules, []);
  },
  "Prize events 310: Forest Stage leaves both scrub upgrades alone, including chained rewards": (_game, assert) => {
    const gives = new Map<string, string>(LESSONS.map(l => [giftHash(l.key), l.item]));
    const gifts = new Map([["forest_stage_skull", "Item_Token_Gold"], ["forest_stage_truth", "Obj_Heart_Piece"],
      ["skull_kid_song", "Item_BulletBag_Large"], ["lostwood_target", "TBox_Rupee_Purple"]]);
    for (const [key, item] of gifts) gives.set(giftHash(key), item);
    const plan = songPlan(gives);
    assert.deepEqual(giftRules("LostWood", gifts, plan).rules, [], "no area-wide swap on a scrub's sale");
    const ops = songPatches(plan).flatMap(p => "flow" in p ? p.flow : []);
    for (const [key, item] of gifts) assert.equal(ops.filter(o => Object.values(o.set).includes(item)).length,
      key === "skull_kid_song" ? 1 : 2, key);
  },
  "Bug 330: restart fails when the saved held copy is missing": (_game, assert) => {
    assert.ok(songChecks({ song_zelda: fairy }, []).error);
    assert.equal(songChecks({ song_time: fairy }, []).error, "");
  },
  "Bug 330: restart requires the held ocarina at Zelda's lesson": (_game, assert) => {
    assert.ok(acceptsActor("song_zelda", "Event111", held));
    assert.ok(!acceptsActor("song_zelda", "Event111", fairy), "original actor accepted at a held lesson");
  },
  "Bug 330: restart rejects an unrelated actor with the same suffix": (_game, assert) => {
    assert.ok(!acceptsActor("song_zelda", "Event111", "Item_Other_HeldOcarinaFairy"), "foreign copy accepted");
  },
  "Bug 330: restart requires the original ocarina for both moat prizes": (_game, assert) => {
    for (const [key, event] of [["song_time", "Event4"], ["ocarina_time", "Event229"]]) {
      assert.ok(acceptsActor(key, event, fairy));
      assert.ok(!acceptsActor(key, event, held), "held copy accepted in the moat");
    }
  },
  "Bug 328: Kakariko's Stone of Agony lesson bypasses the house rule, including chained gifts": (_game, assert) => {
    const gives = new Map<string, string>(LESSONS.map(l => [giftHash(l.key), l.item]));
    gives.set(giftHash("song_nocturne"), "Item_AgonyStone");
    const gifts = new Map([["skulltula_house_20", "Item_Wallet_Large"], ["skulltula_house_30", "Item_Melody_ShadowNocturne"]]);
    for (const [key, item] of gifts) gives.set(giftHash(key), item);
    const plan = songPlan(gives, ["Item_AgonyStone"]);
    assert.equal(giftRules("KakarikoVillage", gifts).rules.length, 2, "old plans still use both rules");
    assert.equal(giftRules("KakarikoVillage", gifts, plan).rules.length, 0, "no second replacement");
    const house = songPatches(plan).find(p => p.target.endsWith("/GatheringTokenGold.bfevfl.zs"));
    const items = house && "flow" in house ? house.flow.map(o => o.set.TakenRewardActor).sort() : [];
    assert.deepEqual(items, ["Item_Melody_ShadowNocturne", "Item_Wallet_Large"]);
  },
  "Bug 326: a 66480 byte plan keeps seed 9's hints across restart": (_game, assert) => {
    const empty = JSON.stringify(new PlanBuilder(9, "s", "makeSeed").build());
    const plan = new PlanBuilder(9, "s".repeat(66481 - empty.length), "makeSeed").build();
    const text = JSON.stringify(plan);
    assert.equal(text.length, 66480);
    assert.equal(fromParts(partsOfText(text))?.st.length, plan.st.length);
  },
  "Song events: the moat scene uses the real ocarina even as a lesson reward": (_game, assert) => {
    const patches = songPatches({ song_time: "Item_Ocarina_Time" }, new Map([["Item_Ocarina_Time", "HeldTime"]]));
    const ops = patches.flatMap(p => "flow" in p ? p.flow : []);
    assert.equal(ops.find(o => o.event === "Event4")?.set.ActorName, "Item_Ocarina_Time", "the moat needs the real ocarina");
  },
  "Songs anywhere: placement 66 restores the owner's song shuffle": (_game, assert) => {
    assert.equal(cutSettings().rando_songs, 3, "Songs anywhere with the Fairy Ocarina");
    assert.equal(cutSettings(66).rando_ocarinas, 1);
    for (const p of [64, 65]) assert.equal(cutSettings(p).rando_songs, 0);
  },
  "Song events: Zelda's two prizes in the moat scene remain separate": (_game, assert) => {
    const patches = songPatches({ song_time: "Item_TestSongPrize", ocarina_time: "Item_TestMoatPrize" });
    const time = patches.filter(p => p.target.endsWith("/Dm_MelodyGet_Time.bfevfl.zs"));
    assert.equal(time.length, 1);
    const ops = "flow" in time[0] ? time[0].flow : [];
    assert.equal(ops.find(o => o.event === "Event4")?.set.ActorName, "Item_TestSongPrize");
    assert.equal(ops.find(o => o.event === "Event229")?.set.ActorName, "Item_TestMoatPrize");
    assert.equal(ops.find(o => o.event === "Event70")?.set.Actor, "Item_TestMoatPrize");
    assert.equal(ops.find(o => o.event === "Event280")?.set.TargetID, "Item_TestMoatPrize");
  },
  "Song events: all twelve scenes and learning actions change together, ordinary playback stays intact": (_game, assert) => {
    const songs = LESSONS.filter(l => l.key.startsWith("song_"));
    assert.equal(songs.length, 12);
    const prizes = Object.fromEntries(songs.map((l, i) => [l.key, songs[(i + 1) % songs.length].item]));
    const patches = songPatches(prizes);
    const play = patches.find(p => p.target.endsWith("/Dm_SY_Ocarina.bfevfl.zs"));
    const ops = play && "flow" in play ? play.flow : [];
    assert.equal(ops.length, 12);
    assert.deepEqual(ops.map(o => o.set.Actor).sort(), Object.values(prizes).sort());
    assert.ok(!ops.some(o => o.event === "Event205" || o.event === "Event84"));
    for (const l of songs) {
      const scene = l.targets.find(t => t[4] === "give")!;
      const p = patches.find(x => x.target.endsWith("/" + scene[0] + ".bfevfl.zs"));
      assert.ok(p && "flow" in p && p.flow.some(o => o.event === scene[1] && o.set.ActorName === prizes[l.key]), l.key);
    }
  },
  "Song events: an early song does not close its lesson, both stones and the windmill use the prize flag": (_game, assert) => {
    const patches = songPatches({ song_sun: "Item_HeavyBoot", song_storms: "Item_GlassTruth" });
    const stones = patches.flatMap(p => "ops" in p ? p.ops.map(o => o.value) : []);
    assert.deepEqual(stones, ["IsGet.Armor_Adult_HeavyBoot", "IsGet.Armor_Adult_HeavyBoot"]);
    const ops = patches.flatMap(p => "flow" in p ? p.flow : []);
    assert.ok(ops.some(o => o.set.GameDataName === "IsGet.Armor_GlassTruth"));
    assert.ok(ops.some(o => o.set.ActorName === "Item_GlassTruth"));
    assert.equal(ops.filter(o => o.set.Actor === "Obj_Rupee_Green").length, 2);
    assert.ok(!JSON.stringify(ops).includes("Item_Melody_StormSong"));
  },
  "Song events: restart keeps a single reward, a held ocarina and the original seed's settings": (_game, assert) => {
    const b = new PlanBuilder(31, "test", "makeSeed");
    const old = b.build();
    assert.deepEqual(songPatches(old.songs), []);
    const gives = new Map<string, string>(LESSONS.map(l => [giftHash(l.key), l.item]));
    assert.deepEqual(songPatches(songPlan(gives)), []);
    gives.set(giftHash("song_zelda"), "Item_Ocarina_Fairy");
    gives.set(giftHash("fairy_ocarina"), "Item_Melody_ZeldaLullaby");
    const builder = new PlanBuilder(32, "new", "makeSeed");
    builder.songs = songPlan(gives);
    const loaded = fromParts(toParts(builder.build()))!;
    const patches = songPatches(loaded.songs, new Map([["Item_Ocarina_Fairy", "HeldFairy"]]));
    assert.equal(declarations(loaded) - declarations(old), patches.length + 12, "each song uses the harp model");
    const ops = patches.flatMap(p => "flow" in p ? p.flow : []);
    assert.equal(ops.filter(o => o.set.ActorName === "HeldFairy").length, 1);
    assert.equal(ops.filter(o => Object.values(o.set).includes("Item_Melody_ZeldaLullaby")).length, 3);
    assert.equal(new Set(patches.map(p => p.target)).size, patches.length);
  },
} satisfies Tests;
