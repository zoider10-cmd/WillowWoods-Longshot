# Willow Woods: code patches (Longshot mod)

Willow Woods's changes to the game's own instructions, as one mod: `exefs/<main's build id>.ips`, made by
`python -I ../tools/make_exefs_patches.py willow-woods-patches exefs` from `../tools/exefs_patches.toml` (its
`[[joined]]` entry: the rows of the three patches it is made of, in their order, so they can never differ):

- the R item wheel opens when Link holds one usable item (bug 57; the table's `willow-woods-wheel` rows);
- the day goes on past 15:00 before Zelda's escape has played (bug 58; `willow-woods-clock`);
- young Link may wear the Iron and Hover Boots and the Goron and Zora Tunics, and the Equipment page lets him pick a
  tunic (`willow-woods-tunics`: the boots' patch with the tunics let through too). Whether he has them to wear is the
  seed's (Either age's items, Either age's tunics); his look in a tunic is the game fixes mod's (`../willow-woods-fixes`).

Longshot asks the player to accept a mod with code patches once, and again whenever its code changes. Until
2026-12-10 these were three mods (and the boots a fourth, its patch the tunics' without the tunics): one mod is one
Allow, and they rarely change.

Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors (GPL-3.0-or-later).
