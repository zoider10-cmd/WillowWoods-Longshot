# Willow Woods (Longshot mod)

The Willow Woods randomizer's game side as a Longshot 4.0 mod (stage 2 of `share/design-longshot-mod.md`). Longshot and
its mod API are by the MagicBeanDev team and Longshot's contributors (GPL-3.0-or-later).

Use it beside a seed's mod: the folder `tools/rando/rando_seed.py` writes (`mods/rando-seed`), added to the same Longshot
profile, with `../willow-woods-patches` (Willow Woods's code patches: the R item wheel's fix, the day's clock, young
Link's boots and tunics) and `../willow-woods-fixes` (the settings that write the game's memory: crawl, Scarecrow's
Song, pots, story steps, tunics), each kept apart so this script can change without a new code warning to accept.
This mod then gives:

- **the seed's starting items**, once to a save that lacks them;
- **the flags a setting keeps set** in a save made before it (Open Door of Time);
- **the cutscenes skipped**, by name (`src/skips.ts`): Longshot lets a mod skip 64 at once, so `data/seed.json` holds a
  list per map, written by `../tools/skip_table.py <the game's romfs> <this folder>`, and the list of the map Link is in
  is on. That file is then made from the game: it stays on the PC.

`data/seed.json` is what the script reads; `../tools/seed_to_mod.py <seed folder> <this folder> [--open-door]` writes it
from a seed. The one here is the tests' own.

Where the running script reads the seed (since 2026-12-10, `src/seedfiles.ts`): first from the player's seed mod
(`willowwoods/seed`), whose small script hands its copy of these files over (`../willow-woods-seed-script`); when that
mod isn't there or has no script (every seed made before), from this mod's own `data/` as before. The seed maker writes
both for now. Still read from this mod's own folder alone: the map pictures (`maps/`: a mod draws only its own PNGs) and
the shop shelves' seed id at the start (`src/content.ts`: the content module runs before any script, and reads only this
folder; without `data/seed.json` it changes no shelf).

Triforce Hunt's ending needs three patches (a flag, and the plain arrival allowed to go on to the seed's
`WillowTriforceWin`). They are kept in `triforce-patches/`, and `seed_to_mod.py` copies them into `patches/` for a
Triforce Hunt seed only, and takes them out for any other: with them and a seed without that event, every plain arrival
stayed black (Dodongo's Cavern, 2026-12-06).

`Longshot.exe mod check` and `Longshot.exe mod test` in this folder check it and run its tests over Longshot's fake game.
