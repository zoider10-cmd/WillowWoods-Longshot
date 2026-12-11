# Willow Woods: the seed mod's script

Each player's seed is a Longshot mod of its own, `willowwoods/seed` (the profile's `mods/willow-woods-seed`), which the
seed maker (`../tools/longshot_seed.py`) makes from their own game. Since 2026-12-10 it also gets the seed's data files
(`data/seed.json`, `data/checks-<n>.json`, `data/qol.json`) and this folder's `src/main.ts`: a small script that hands
those files over to the Willow Woods mod (`../willow-woods`), one file a call (`part(name)`), through Longshot's
`longshot/mods` (by the MagicBeanDev team and Longshot's contributors, GPL-3.0-or-later). A mod reads only its own
folder, so this is how the Willow Woods mod can read a seed it doesn't hold.

The Willow Woods mod asks the seed mod first (`../willow-woods/src/seedfiles.ts`), and reads its own `data/` when the seed
mod isn't there or has no script (every seed made before), so both ways work.

This folder is the script's source and its tests. Its `data/` is a made-up seed for the tests (`seed-mod-test`): a real
seed is made from the player's game and is never in this repository. The seed maker copies only `src/main.ts`, and writes
the seed mod's own `mod.toml` with the lines that run it (`../tools/seed_to_mod.py` `SEED_SCRIPT_LINES`, checked against
this folder's `mod.toml` by `../tools/test_seed_tools.py`).

`Longshot.exe mod check` and `Longshot.exe mod test` here check it; `part()` itself is tried from the Willow Woods mod's
tests, which run this mod beside it (a test's own module can't read the mod's files).
