# Willow Woods: day and night (Longshot mod)

The day goes on past 15:00 before Zelda's escape (Willow Woods's bug 58) as a Longshot 4.0 code patch:
`exefs/<main's build id>.ips`, one instruction, made by `python -I ../tools/make_clock_patch.py exefs`. The game holds
the world's clock at 15:00 until the cutscene Dm_HrlField_0020 has played; the patch sends that check where the game
goes once it has. Longshot builds it into the game once the player accepts the mod's warning in the Mods tab.

A mod of its own, as the wheel's and the boots' are. Longshot and its mod API are by the MagicBeanDev team and
Longshot's contributors (GPL-3.0-or-later).
