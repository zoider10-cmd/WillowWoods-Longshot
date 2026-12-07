# Willow Woods: young Link's tunics (Longshot mod)

Young Link's Goron and Zora Tunics (Willow Woods's Either age's tunics) on Longshot 4.0, in his own clothes:

- `exefs/<main's build id>.ips`: the young Link's boots' code patch with the tunics let through too, and the Equipment
  page's Equip on a tunic not refused a child (`python -I ../tools/make_boots_patch.py exefs --tunics`). It takes the
  boots mod's place: two code patches at the same instructions cannot both be on.
- `sites.toml`: the place the game reads a name of the player's equipment table (Willow Woods hooked the same place).
- `src/`: at each read of the tunic worn, its name is made the actor of Link's age where its text is, as Willow Woods's
  own build did (host/hos_main.c hos_oot_equip_name): the seed makes young Link an actor of each tunic
  (Armor_Child_Goron, Armor_Child_Zora, Armor_Child_Normal: the tunic's effect, his clothes kept).

Not yet working: the look. Young Link still shows the adult's tunic (spikes over his head and body): the game makes
his model where a mod's script cannot change the name in time (it is read as a map loads), and Longshot's rules,
which could, cannot name a mod's own site yet. The tunic's effect is his. Tried in the test copy 2026-12-07.

Use it with a seed made with Either age's tunics; the seed tool turns it on for such a seed and the boots mod off.
Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors (GPL-3.0-or-later).
