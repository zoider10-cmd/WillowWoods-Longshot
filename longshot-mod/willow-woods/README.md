# Willow Woods (Longshot mod)

The Willow Woods randomizer's game side as a Longshot 4.0 mod (stage 2 of `share/design-longshot-mod.md`). Longshot and
its mod API are by the MagicBeanDev team and Longshot's contributors (GPL-3.0-or-later).

Use it beside a seed's mod: the folder `tools/rando/rando_seed.py` writes (`mods/rando-seed`), added to the same Longshot
profile. This mod then gives:

- **the R item wheel opening with one usable item** (bug 57): `exefs/<main's build id>.ips`, one instruction, made by
  `../tools/make_wheel_patch.py`. Longshot builds it into the game once the player accepts the mod in the Mods tab;
- **the seed's starting items**, once to a save that lacks them;
- **the flags a setting keeps set** in a save made before it (Open Door of Time);
- **the cutscenes skipped**, by name (`src/skips.ts`): Longshot lets a mod skip 64 at once, so `data/seed.json` holds a
  list per map, written by `../tools/skip_table.py <the game's romfs> <this folder>`, and the list of the map Link is in
  is on. That file is then made from the game: it stays on the PC.

`data/seed.json` is what the script reads; `../tools/seed_to_mod.py <seed folder> <this folder> [--open-door]` writes it
from a seed. The one here is the tests' own.

`Longshot.exe mod check` and `Longshot.exe mod test` in this folder check it and run its tests over Longshot's fake game.
