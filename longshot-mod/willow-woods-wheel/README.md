# Willow Woods: R wheel fix (Longshot mod)

The R item wheel opening with one usable item (Willow Woods's bug 57) as a Longshot 4.0 code patch:
`exefs/<main's build id>.ips`, one instruction, made by `python -I ../tools/make_wheel_patch.py exefs`. Longshot builds
it into the game once the player accepts the mod's warning in the Mods tab.

It is a mod of its own so that the Willow Woods mod (`../willow-woods`, a script) can change without asking the player
to accept a code warning again: Longshot asks again whenever a mod with code patches changes. Longshot and its mod API
are by the MagicBeanDev team and Longshot's contributors (GPL-3.0-or-later).
