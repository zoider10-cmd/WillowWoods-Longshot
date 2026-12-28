// Seed check words (src/seedwords.ts): the same seed and settings always give the same five words, another seed or any
// one setting changed gives others, they spread evenly, and v1's list and words are frozen.

import type { Tests } from "longshot/testing";
import { CHECK_WORDS_COUNT, CHECK_WORDS_LABEL, CHECK_WORDS_V1, seedWords, seedWordsLine } from "../src/seedwords.ts";
import { utf8Bytes } from "../src/checks.ts";
import { dataCheckLine } from "../src/fp.ts";
import { BUILD_VERSION, NEW_PLACEMENT, cutSettings, fnv1a, lineBatch, nextSeedDefaults, presetSettings, seedSummary, settingsStamp, summaryLog } from "../src/fixed.ts";

export default {
  "Check words: the same seed and settings give the same words": (_game, assert) => {
    const st = settingsStamp(cutSettings());
    for (const seed of [0, 1, 31, 81, 70467, 99999999]) {
      const w = seedWords(seed, st);
      assert.equal(w.length, CHECK_WORDS_COUNT);
      assert.deepEqual(seedWords(seed, st), w);
      assert.deepEqual(seedWords(seed, settingsStamp({ ...cutSettings() })), w, "a copy of the settings");
      for (const x of w) assert.ok(CHECK_WORDS_V1.includes(x), x);
    }
  },

  "Check words: v1's list and words are frozen": (_game, assert) => {
    assert.equal(CHECK_WORDS_V1.length, 64);
    assert.equal(new Set(CHECK_WORDS_V1).size, 64, "no name twice");
    assert.equal(fnv1a(CHECK_WORDS_V1.join("|")), "503ad38d", "v1's list is never edited: make a v2");
    assert.ok(Object.isFrozen(CHECK_WORDS_V1));
    // (stamps written out, not made by settingsStamp: these must hold whatever the settings become. The first two moved once,
    //  on 2026-12-25: the build version in a stamp is no part of the words any more, bug 1043; the hash and the list are the same)
    assert.deepEqual(seedWords(1, "0.1.0-p79-00000000"), ["Lens of Truth", "Slingshot", "Hover Boots", "Farore's Wind", "Deku Shield"]);
    assert.deepEqual(seedWords(31, "0.1.0-p79-deadbeef"), ["Zelda's Letter", "Boomerang", "Din's Fire", "Magic Bean", "Mirror Shield"]);
    assert.deepEqual(seedWords(4294967295, "x"), ["Bombchu", "Mirror Shield", "Forest Medallion", "Deku Nut", "Zora Tunic"]);
    assert.deepEqual(seedWords(0, ""), ["Iron Boots", "Mirror Shield", "Silver Gauntlets", "Biggoron Sword", "Zelda's Letter"]);
    assert.equal(seedWordsLine(31, "0.1.0-p79-deadbeef"),
      "Check words — Zelda's Letter · Boomerang · Din's Fire · Magic Bean · Mirror Shield");
  },

  "Check words: a seed made by an older build has the same words, another placement or other settings others (bug 1043)": (_game, assert) => {
    const v = cutSettings(), now = settingsStamp(v), rest = now.slice(now.indexOf("-") + 1), other = settingsStamp(cutSettings(undefined, true));
    assert.equal(now, `${BUILD_VERSION}-${rest}`);
    for (const seed of [1, 81, 610001]) {
      const w = seedWords(seed, now);
      for (const build of ["0.0.2", "0.0.3", "0.1.0", "0.2.0-beta-3", "12.0.1"]) {
        assert.deepEqual(seedWords(seed, `${build}-${rest}`), w, `${build} at seed ${seed}`);
        assert.equal(seedSummary(seed, `${build}-${rest}`, v)[1], seedWordsLine(seed, now), `${build}: the Seed tab's line`);
      }
      assert.notDeepEqual(seedWords(seed, "0.0.2-" + settingsStamp(v, NEW_PLACEMENT - 1).slice(BUILD_VERSION.length + 1)), w, "another placement");
      assert.notDeepEqual(seedWords(seed, "0.0.2-" + other.slice(BUILD_VERSION.length + 1)), w, "other settings");
    }
  },

  "Check words: another seed gives other words": (_game, assert) => {
    const st = settingsStamp(cutSettings());
    for (let seed = 0; seed < 2000; seed++)
      assert.notDeepEqual(seedWords(seed, st), seedWords(seed + 1, st), String(seed));
  },

  "Check words: any one setting changed gives other words, but the four that work during a game (the seed is the same)": (_game, assert) => {
    for (const base of [cutSettings(), nextSeedDefaults(), cutSettings(undefined, true)]) {
      const st = settingsStamp(base);
      for (const seed of [1, 70467]) {
        const w = seedWords(seed, st);
        for (const key of Object.keys(base)) {
          const v = base[key];
          const other = typeof v === "number" ? { ...base, [key]: v === 0 ? 1 : 0 } : { ...base, [key]: v + "x" };
          const st2 = settingsStamp(other);
          if (["rando_ammo_pickups", "rando_rupee_fill", "rando_infinite_ammo", "rando_fast_crawl"].includes(key)) {
            assert.deepEqual(seedWords(seed, st2), w, key);
            continue;
          }
          assert.notEqual(st2, st, key);
          assert.notDeepEqual(seedWords(seed, st2), w, key + " at seed " + seed);
        }
        assert.notDeepEqual(seedWords(seed, settingsStamp(base, 78)), w, "another placement");
      }
    }
  },

  "Check words: 100,000 seeds spread evenly and rarely share words": (_game, assert) => {
    const st = settingsStamp(cutSettings());
    const n = 100000, seen = new Map<string, number>(), counts = new Map<string, number>();
    let same = 0;
    for (let seed = 0; seed < n; seed++) {
      const w = seedWords(seed, st), key = w.join("|");
      same += seen.get(key) ?? 0;
      seen.set(key, (seen.get(key) ?? 0) + 1);
      for (const x of w) counts.set(x, (counts.get(x) ?? 0) + 1);
    }
    // 64^5 = 2^30 combinations: about n^2 / 2^31 = 4.7 pairs expected among 100,000 seeds
    assert.ok(same <= 20, "pairs of seeds with the same words: " + same);
    const mean = n * CHECK_WORDS_COUNT / CHECK_WORDS_V1.length;
    assert.equal(counts.size, CHECK_WORDS_V1.length, "every word used");
    for (const [x, c] of counts) assert.ok(Math.abs(c - mean) < mean * 0.1, `${x}: ${c} (mean ${mean})`);
  },

  "seed summary in the log: every line whole and once, the settings together in few lines no longer than Longshot's view keeps": (_game, assert) => {
    for (const v of [nextSeedDefaults(), presetSettings(3, false), { ...presetSettings(3, false), rando_exclude: 2047 }]) {
      const s = [...seedSummary(81, settingsStamp(v), v), dataCheckLine("0123abcd")];
      const told = summaryLog(s);
      assert.deepEqual(told.flatMap((l) => (l.startsWith("settings: ") ? l.slice("settings: ".length).split(" | ") : [l])), s, "the same lines in the same order");
      assert.ok(told.length <= 14, `${s.length} lines in ${told.length}`);
      assert.ok(told.every((l) => utf8Bytes(l) <= 239), "none that Longshot's view of a log cuts, one setting alone neither");
      assert.deepEqual(told.filter((l) => !l.startsWith("settings: ")).length, 4, "the seed, its Check words, its Seed ID and the data check: a line each");
    }
    assert.deepEqual(summaryLog([]), []);
    assert.deepEqual(summaryLog(["a", "bb", "c".repeat(20), "d"], 16), ["settings: a | bb", "settings: " + "c".repeat(20), "settings: d"], "a line longer than the limit stands alone, whole");
  },
  "seed summary in the log: a broken character is counted as another, it stops nothing": (_game, assert) => {
    for (const bad of ["Exclude — \ud800", "Exclude — \udc00x"]) assert.deepEqual(summaryLog(["a", bad, "b"]), [`settings: a | ${bad} | b`]);
  },
  "warnings in the log: lines of at most 2,000 bytes, in any alphabet, each detail whole": (_game, assert) => {
    for (const word of ["扉の鍵", "🗝🗝", "Tür", "door"]) {
      const told: string[] = [], details = Array.from({ length: 300 }, (_, i) => `${word.repeat(5)} ${i}`);
      const batch = lineBatch("check fixes: ", (l) => { told.push(l); });
      details.forEach(batch.add);
      batch.flush();
      batch.flush();
      assert.deepEqual(told.flatMap((l) => l.slice("check fixes: ".length).split(" | ")), details, "every detail once, in order");
      assert.ok(told.every((l) => l.startsWith("check fixes: ") && utf8Bytes(l) <= 2000), `${word}: ${Math.max(...told.map(utf8Bytes))} bytes in a line (the log file keeps 4,095)`);
      // (and none ends early: the next detail would have passed the limit, its bytes counted over the whole line)
      told.slice(1).forEach((l, i) => assert.ok(utf8Bytes(`${told[i]} | ${l.slice("check fixes: ".length).split(" | ")[0]}`) > 2000, `${word}: line ${i + 1} ends early`));
    }
  },
  "Check words: shown on the seed summary's second line": (_game, assert) => {
    const v = cutSettings(), st = settingsStamp(v);
    const s = seedSummary(81, st, v);
    assert.equal(s[1], seedWordsLine(81, st));
    assert.ok(s[1].startsWith(CHECK_WORDS_LABEL + " — "));
    assert.equal(s.filter((l) => l.startsWith(CHECK_WORDS_LABEL)).length, 1);
  },
} satisfies Tests;
