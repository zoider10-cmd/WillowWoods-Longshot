# Willow Woods (Longshot mod)

The Willow Woods randomizer's game side as a Longshot 4.0 mod (stage 2 of `share/design-longshot-mod.md`). Longshot and
its mod API are by the MagicBeanDev team and Longshot's contributors (GPL-3.0-or-later).

Use it beside a seed's mod: the folder `tools/rando/rando_seed.py` writes (`mods/rando-seed`), added to the same Longshot
profile, with `../willow-woods-wheel` (the R item wheel's fix, bug 57: a code patch, kept apart so this
script can change without a new code warning to accept). This mod then gives:

- **the seed's starting items**, once to a save that lacks them;
- **the flags a setting keeps set** in a save made before it (Open Door of Time);
- **the cutscenes skipped**, by name (`src/skips.ts`): Longshot lets a mod skip 64 at once, so `data/seed.json` holds a
  list per map, written by `../tools/skip_table.py <the game's romfs> <this folder>`, and the list of the map Link is in
  is on. That file is then made from the game: it stays on the PC.

`data/seed.json` is what the script reads; `../tools/seed_to_mod.py <seed folder> <this folder> [--open-door]` writes it
from a seed. The one here is the tests' own.

Triforce Hunt's ending needs three patches (a flag, and the plain arrival allowed to go on to the seed's
`WillowTriforceWin`). They are kept in `triforce-patches/`, and `seed_to_mod.py` copies them into `patches/` for a
Triforce Hunt seed only, and takes them out for any other: with them and a seed without that event, every plain arrival
stayed black (Dodongo's Cavern, 2026-12-06).

`Longshot.exe mod check` and `Longshot.exe mod test` in this folder check it and run its tests over Longshot's fake game.
