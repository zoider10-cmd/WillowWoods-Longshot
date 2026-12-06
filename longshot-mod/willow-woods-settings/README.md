# Willow Woods: seed settings (Longshot mod)

The Willow Woods randomizer's settings as a page of Longshot's menu (Mods): the same settings, choices and help as the
Willow Woods launcher's Randomizer page, and the seed's number. The mod has no script: it is its settings alone.
`mod.toml` is written by `python -I ../tools/make_settings_mod.py <Willow Woods's gpu/vk/oot_rando.h> .`: change a
setting in that table, not here.

The settings take effect when a seed is made: `../tools/longshot_seed.py --menu-settings` reads them through
`Longshot.exe mod settings` and makes the seed with them. Changing one in the running game changes nothing until then.
Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors (GPL-3.0-or-later).
