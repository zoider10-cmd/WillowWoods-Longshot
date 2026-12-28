// @way2-check suite=rules needs=data seconds=2 why="the Door of Time and Master Sword settings: codes, routes, and the unrestricted draw unchanged"
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { beforeKeys, observe69 } from "./observe69.ts";
import { nextSeedDefaults, encodeOptions, savedSettings, settingsStamp } from "../../mod/src/fixed.ts";
import { giftHash } from "../../mod/src/gifts.ts";
import { collect } from "../src/sweep.ts";
import { waysOf } from "../src/py.ts";

const id = giftHash("master_sword"), master = "Weapon_Sword_Master";
const signatures = new Set<string>();
for (const free of [false,true]) for (const door of [0,1,2]) for (const sword of [1,0]) {
  const opts = {...nextSeedDefaults(free), rando_open_door: door, rando_master_sword: sword};
  const {made,out,sweep,w,placed,raw} = observe69(800516,opts);
  if (!free && door === 0 && sword) {
    // Later simplification drops this longer path in favour of the child
    // path. Check the adult alternative before that happens.
    const ways = waysOf(beforeKeys().get("5fc4b82a3d4ae3c4")!);
    const adult = ways.filter(w => w.has("@three-stones") && !w.has("Item_Range_Bow"));
    assert.ok(adult.length && adult.every(w => w.has("Item_Melody_TimeSong") && w.has("Item_Ocarina_Fairy")),
      "adult route without adult equipment needs song and ocarina");
    assert.ok(ways.some(w => !w.has("@three-stones") && !w.has("Item_Melody_TimeSong")));
  }
  assert.equal(made.place.masterShuffled, !!sword, "Master Sword override on Door " + door);
  assert.equal(out.decisions.gives.some(([h]) => h === id), !!sword);
  const all = [...out.decisions.gives, ...out.decisions.skullDrops, ...out.decisions.heartDrops];
  assert.equal(all.filter(([,i])=>i===master).length,sword);
  const code = encodeOptions(opts);
  assert.deepEqual(savedSettings(71,free,code),opts);
  signatures.add(settingsStamp(opts));
  if (free) assert.equal(sweep,null);
  else {
    assert.ok(sweep);
    assert.deepEqual(collect(sweep.world,sweep.list).spheres,placed.spheres);
    if (sword) for (const way of waysOf(made.needs.get(id)!)) {
      assert.ok(!way.has(master));
      if (door !== 1) assert.ok(way.has("Item_Melody_TimeSong") && way.has("Item_Ocarina_Fairy"));
      if (!door) for (const d of raw.STONE_DUNGEONS as string[]) {
        const boss = [...w.bosses].find(([,name])=>name===d)![0];
        assert.ok(waysOf(made.needs.get(boss)!).some(r=>way.sup(r)),d);
      }
    }
  }
  console.log(free,door,sword,code);
}
assert.equal(signatures.size,12);

// No Logic can be unbeatable. F6 should still describe the actual Door,
// and the unrestricted draw must stay byte-for-byte identical. (Placement 80's four more gifts moved it; with those four
// out of the shuffle the draw is still the older 5ebea14c...)
const freeClosed = observe69(4710000, savedSettings(71,true,"7000001010001"));
assert.equal(freeClosed.sweep, null);
// because: Kokiri Forest's chest that is scenery holds junk in No Logic too (bug 829, 2026-12-24): its large magic jar traded
// places with the red rupee of f1f70000b85ebf7b, and nothing else moved (before: 8ddea583461872f8...)
// because: Kakariko's windmill chest of the village's earlier map holds junk (2026-12-23, logic/src/twomaps.ts): its quiver
// traded places with a red rupee, and nothing else moved (before: 4117b3e378b81f1e...)
// because: the owner's two rules of 2026-12-23 for No Logic: the junk-only chests hold junk (here the valley chest's token and
// the red rupee of f1f7000005ac0d87 traded places) and no chest holds bombs (four are blue rupees); nothing else moved
// (before: 757b89564106c750...)
// because: e75d959 (2026-12-21): placement 80's four more gifts moved the draw (before: 5ebea14c827c1d31...)
assert.equal(createHash("sha256").update(JSON.stringify(freeClosed.out.decisions.gives)).digest("hex"),
  "55ea47cc5e7bc59d1c4b75979ca09971af863071610420c4512f8f835ef3a897");
for (const rules of [freeClosed.made.needs, freeClosed.tr.tneeds]) {
  for (const d of freeClosed.raw.STONE_DUNGEONS as string[]) {
    const boss = [...freeClosed.w.bosses].find(([,name]) => name === d)![0];
    for (const way of waysOf(rules.get(id)!))
      assert.ok(waysOf(rules.get(boss)!).some(r => way.sup(r)), "No Logic pedestal missing " + d);
  }
}
