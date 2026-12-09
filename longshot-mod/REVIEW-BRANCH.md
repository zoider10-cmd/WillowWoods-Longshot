# The port-review branch: what changed, and what the owner's test would show

From the port review of 2026-12-08 (`share/port-review-2026-12-08.md`, sections 2b-2d, top ten items 5-7). Nothing here
has been seen in the game. Each change that alters what happens in the game says how to see it.

## Changes

| Change | What would show it | Seen in the game |
|---|---|---|
| **One code-patch generator.** `tools/make_exefs_patches.py` writes the wheel's, clock's, boots' and tunics' IPS files from `tools/exefs_patches.toml` (one row a word: mod, build, address, old and new word, the Willow Woods patch, the bug). `make_wheel_patch.py`, `make_clock_patch.py` and `make_boots_patch.py [--tunics]` are now wrappers of it; `longshot_seed.py` calls it directly; the package ships it and the table in place of the three. The files are byte-identical to the old tools' for build e0f3ccfa (`test_seed_tools.py test_exefs_patches`), so nothing in the game should change. | Any game start after the seed tool copies the mods: the R wheel opens with one item, the day passes 15:00, young Link's boots (or tunics) as before. Longshot should not ask to accept the four code patch mods again (their exefs files are the same bytes). | not seen in the game |
| **Shared tables, checked.** The script mod's constants copied by hand (Jabu's door and way out, the dungeon order, the pots' supplies, the first bags, the families against `PROGRESSIVE_TIERS`, the Checks page's letters against `CHECK_CODES`, and the `OOT_*_NEAR` radii) stay TypeScript constants; `test_seed_tools.py test_shared_tables` fails, naming both sides, when a copy and its source disagree. No game change. | none needed | not applicable |
| **One stable code-patch mod (option, off by default).** `willow-woods-patches` holds the wheel's and the clock's words in one IPS file (the table's `[[joined]]` entry: the same rows, so they cannot differ). `longshot_seed.py --one-patch-mod` copies it in place of `willow-woods-wheel` and `willow-woods-clock`, which stay in the profile but are listed off; without the option it is not copied, and a copy of before is taken out, so the two are on as always. | In a test copy only: run the seed tool with `--mods ... --one-patch-mod`; the Mods tab should ask for one code acceptance ("Willow Woods: code patches") instead of two, and after it the R wheel opens with one usable item and the day passes 15:00 before Zelda's escape. Then run it without the option: the two old mods are back on and the joined one gone. | not seen in the game |
| **Scenario runner: a seed for each scenario.** `// pins:` heads, `--make-seed` (one seed per group of the same needs and pins, in `<test copy>/scenario-seeds/`, never the test or owner's profile), `--plan` dry run. | `scenario_run.py --plan` lists the groups; then a `--make-seed` run of one scenario, watched. | not seen in the game |
| **Runner safety.** The shared grant file (`%APPDATA%\Longshot\longshot_mod_items.txt`) is backed up and put back around every run and `live.py start`/`stop`; every Longshot profile's `profile.json`, `trust.json` and mod list are hashed before and after; one `ALLOW AT START:` line lists the grants a run will ask for. | The run's report: "owner's profile unchanged" and the grant file's added lines. | not seen in the game |
| **Slow-PC limit.** `scn_lib.ts watchSlowest()` (also in `live.ts`) logs `PERF slowest frame X ms` every 5 s from `stats.modTime()`; `log_scan.py --slow-ms 2.5` (default) counts any frame over it as SLOW. | A scenario run's report lists PERF lines; on this PC most frames should be under 2.5 ms. | not seen in the game (its TypeScript not type-checked: no checker covers scenarios) |
| **`expect-text:` and `// skip:` heads**; `scn_health-boss` skipped with its reason; the README's "What a script can't do yet". | `scenario_run.py --list`. | game-free |
| **Coverage table.** `ww_coverage.toml` (every Willow Woods function, patch, setting and bug: 359 items, 36 to do) and `tools/ww_coverage.py`. | `python -I tools/ww_coverage.py` prints the to-do list. | game-free |
| **Skip audit.** `tools/skip_audit.py`: every skipped or passed-over scene's flags, who reads them, and whether anything else sets them. First run: 60 flags a map waits on that nothing sets (`work/skip_audit.txt`, kept out of git: made from the game's files). | Each candidate needs a look in the game before a fix: see bugs.md's skip audit entry. | candidates, not bugs yet |

## Studied, not changed

### The item ring sites of Longshot 4.1 (bug 57, the R wheel)

Not usable for the wheel. `ring.button`, `ring.update`, `ring.command` and `ring.close` are the **action ring**: the
A-button prompt (`UIDoCommandScreen`, f_80a8bb30 / f_80a8b620 / f_80464a90), which Longshot's `showActionPrompt`
writes into (`game/crates/game-core/src/action_prompt.rs`: "A command shown on the action ring for a mod"). The R item
wheel is the quick-select `ShortCut` screen, opened only when `SeqQueryIsOpenableShortCut` (f_8331efa0) counts more
than one usable item; that is the word the wheel mod changes. No core site in 4.1's `sites.toml` is in f_8331efa0, and
the shortcut sites there (`items.shortcutConfirm`, `items.shortcutOrder` and the reopen ones) are about which tile is
picked, not whether the wheel opens. The other ways are no better:

- a data rule (`rules.toml`, as the crawl mod's) can only name a core site, not a mod's own (one of the reports still
  to send to Longshot's makers);
- a mod's own site (`sites.toml`, as the tunics mod's) needs `hooks.unsafe`, an Allow as the exefs patch does, and is
  tied to one build by its `builds.e0f3ccfa` entry just as the IPS is (only `mod sites port` helps move it).

So `willow-woods-wheel` stays an exefs patch. What would end it: a core site at the openable query's answer (a `data`
site after f_8331efa0's count, or a rule value for its threshold); worth asking Longshot's makers for with the other
reports.

### Longshot's data features in place of polling (review 2c, top ten item 7)

None was clearly the same as what the mod does now, so none was changed. Each `rules.*` below is marked **Preview**
in `types/longshot.d.ts` ("read from the game's code, not confirmed by a run yet"):

- `rules.bottles`: changes what an event pours into an *empty* bottle. Bug 187/261's fix (`holders.ts`) sets
  `IsGet.Item_Bottle` once a bottle is held; that is a flag, not a bottle's contents. Not the same thing.
- `rules.heals`: scales *every* pickup's heal. The lying piece's heal taken back (`pieces.ts`) is one item's; a scale
  of 0 would also stop recovery hearts and magic jars. Not equivalent.
- `rules.rupees`: scales rupee gains by why they came. Nothing in `holders.ts` or `pieces.ts` corrects rupees now; a
  candidate only if a wallet problem comes up (and its doc says it is not yet known whether the wallet's size holds).
- `game.flagChanged` (not Preview): the per-frame reads looked at (`hints.ts` HEARD_FLAG, `bosses.ts` the boss doors'
  flag, `played.ts`, `timedoor.ts`, `holders.ts`) each also depend on the map, loading or what Link holds, and two
  differ in ways that matter: the first read after `on()` tells nothing (a flag already set at the start is missed),
  and `hints.ts` retries a refused write each frame, which a change event would not repeat. Their reads are one flag
  each, every 1 to 60 frames, far from the 5 ms budget; the costly loops (pots, the Checks page) read actors, not
  flags. Worth doing when one of them is rewritten anyway, with a fake-game test of the start-of-game case.
- `content.text`: the mod shows no extra notice for words that never change per check: its banners (`pieces.ts`,
  `pedestal.ts`, `staleguard.ts`) are per check or per item. Shop captions, hint stones and dungeon key names are
  written by the seed maker into whole message archives (`gift_files["Mals/..."]` in `rando_seed.py`): moving those to
  `texts` patches is the typed-patches work below, not a script change.

### One stable code-patch mod (top ten item 6): the plan and its risks

What Longshot asks (its `trust.json`, `game/crates/code-mods`): a mod with unsafe permissions (`exefs`,
`hooks.unsafe`, `memory.read`, `memory.write`) is accepted once per copy; the acceptance keeps a hash of its
`mod.toml`, `sites.toml` and scripts ("from"), and of its code: `sites.toml` and the `.ips`/`.pchtxt` files of
`exefs/` ("accepted"). Changing any of those asks again; turning a mod on or off does not, though an exefs change on
or off means a game rebuild.

| Mod | Unsafe permissions | Joinable? |
|---|---|---|
| wheel, clock | exefs | **Yes**: always on together, rarely change. Done as the option above (2 Allows become 1). |
| boots, tunics | exefs (+ tunics: hooks.unsafe, memory) | No: the two write the same words differently and the seed picks one. One mod holding either would change its exefs bytes when Either age's tunics changes, so it would ask again at that seed; two mods each with fixed bytes ask once each. |
| pots, quests, scarecrow | memory.read, memory.write (JS) | Possible but not wanted now: each is on only with its setting (set_mods), so a joined mod would read the seed's settings itself, and any change to any of the three scripts would ask again for all of them. They change more often than the patches. |

Risks of the joined wheel+clock mod: a profile with both it and the two old mods on would write each word twice (set_mods
never lists them on together, and the test checks it); a player going back from the option keeps nothing stale (the
joined folder is taken out). Next step, once the owner has seen it once in a test copy: make it the default in
`longshot_play.py`'s arguments and the package's `MODS`.

### Typed patches in place of whole game files (review 2c's generator)

What the seed maker writes (`tools/rando/rando_seed.py`, the loop after `remove_old(mod)`), and what each could be:

| Dict | What it holds | As a typed patch |
|---|---|---|
| `flag_files` | the flag list `GameData/GameDataList.Product.*.byml.zs` (defaults changed: open ways, clock, HUD, rupees, shelves' flags, masks, new-game flag; Archipelago's new ints), plus a few event flows and AS graphs put there for their order | Only *new* flags fit a `flags` patch (it is add-only: `game/crates/content/src/patch/mod.rs`). Changing an existing flag's default would be an `ops` patch with an array index path (`Data/Bool/<n>/DefaultValue`), the index read from this build's file: as tied to the build as the whole file. Not simple, so no `--longshot-patches` yet. |
| `changed`, `shop_files` (maps) | map files `Banc/...bcett.byml.zs`: placements' actors and parameters | `placements` (`set` by hash): the best fit, and where most of the size is. Shops also change `RSDB/` tables: `rows`. |
| `gift_files` | event flows (`Event/EventFlow`), message archives (`Mals/`) | messages: `texts` (shop captions, hint stones, key names, get words). Flows: only new actions and branches fit `flow`; the seed maker also rewrites and removes steps, which `flow` cannot. |
| `pack_files` | actor packs (`Pack/Actor/*.pack.zs`) | stay whole files (packs hold many files; patches name a BYML inside, which covers some parameter changes only). |
| `new_tables` | the resource size table (`System/Resource/ResourceSizeTable...`), raised for every file the seed writes | none: a whole table. Whether it is still needed once files become patches (Longshot applies patches to the game's files) is to be checked in Longshot's sources first |
| `scene_files` | the skipped cutscenes' event flows (Skip cutscenes) | as `gift_files`' flows: steps rewritten and removed, so whole files |

Plan: a mode in the seed maker that, for each BYML file it writes, compares it with the game's own and writes the
difference as a patch when every difference is one a patch kind says (placements by hash, rows by key, texts by
label, new flags), else the whole file as now. Start with `texts` for `Mals/` (labels, no index paths), with a
game-free test that applies the patch to the game's file through the seed maker's own reader and compares with the
whole file it writes now. Each kind then needs one hand test in the test copy: a seed made both ways, every check of
one area the same.
