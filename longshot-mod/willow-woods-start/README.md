# Willow Woods: starting items (Longshot mod)

A tick box in Longshot's menu (Mods) for each item the Willow Woods launcher's Starting items window has: a new game
starts with the ones ticked, they leave the shuffle (a song stays in it), and the seed's logic counts them as held.
The mod has no script: it is its settings alone. `mod.toml` is written by
`python -I ../tools/make_start_mod.py <Willow Woods's launcher/Launcher.cs> .` from the launcher's list.

They take effect when a seed is made: `../tools/longshot_seed.py --menu-settings` reads them through
`Longshot.exe mod settings` and writes the options file's `rando_start_items` line. A mod of its own because the seed
settings' mod already has the 64 settings Longshot allows a mod.
Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors (GPL-3.0-or-later).
