<h1 align="center">WILLOW WOODS FOR LONGSHOT</h1>

<p align="center">
  <b>The Willow Woods randomizer for the Ocarina of Time remake on PC, as mods for Longshot 4.0.</b><br>
  <a href="#install">Install</a> ·
  <a href="#updates">Updates</a> ·
  <a href="#whats-in-it">What's in it</a> ·
  <a href="#what-you-need">What you need</a> ·
  <a href="#reporting-a-problem">Reporting a problem</a> ·
  <a href="#credits">Credits</a>
</p>

Every new seed shuffles where the items are, with logic that keeps the game beatable. Willow Woods runs on the copy of
[Longshot](https://git.magicbean.dev/MagicBeanDev/Longshot) you already have: a seed builder outside the game makes the
seed from your own game files, and the Willow Woods mods play it in Longshot.

> [!IMPORTANT]
> **These are test versions (pre-releases):** expect rough edges, and play in a Longshot profile of its own.
>
> This repository and its downloads **do not contain the game, keys or any game files**. The seed is made on your PC
> from your own game, and everything made from it (the seed's files, saves) stays on your PC: never share those files.

## Install

1. Install [Longshot](https://git.magicbean.dev/MagicBeanDev/Longshot) and play its game once, so it is set up. In
   Longshot's launcher, make a **profile for Willow Woods** (a new one, or a copy of yours): a randomizer's saves don't
   fit your other saves. Close the game.
2. Download **`WillowWoodsForLongshot-<version>.zip`** from the
   [releases](https://github.com/zoider10-cmd/WillowWoods-Longshot/releases) and unpack the whole zip anywhere
   (right-click, **Extract All**; not inside Longshot's own folders). Nothing else needs installing: it has its own
   Python. If Windows says **"Windows protected your PC"**, press **More info**, then **Run anyway** (the files aren't
   signed).
3. Double-click **`Seed builder.bat`**. Pick your Willow Woods profile (a portable Longshot: press **Browse...** and
   pick its folder), the settings (Chests first: with Chests Off
   nothing is shuffled) and the starting items, then press **Play**. The first seed takes a few minutes: the game's
   files are made ready once (about 27 GB free needed, 14 GB stay, in Longshot's profile folder).
4. In the game, Longshot's Mods tab asks you to allow each Willow Woods mod, and warns about a few small code patches
   and mods that write the game's memory: accept them. Longshot may rebuild the game once. Then start a **new game**.

If the seed builder says an upscaler's licence was never accepted (NVIDIA DLSS, AMD FSR 4, Intel XeSS): open Longshot's
launcher, pick the profile and press Play there once to accept it, or pick another upscaler.

**Later:** change the settings in the seed builder with the game closed, then press Play. A new seed needs a new game.
`Play Willow Woods.bat` starts the game; `Make a new seed.bat` makes a new seed with the same settings. In the game,
the **Checks** page (Longshot's menu, Mods, Willow Woods) lists every check, what is in logic and what is done, on
the game's own map of each area (made from your game with the first seed), and can take Link to one.

## Updates

The seed builder looks for a newer version each time it opens. Its **Update** button (top right) downloads it into a
new folder beside the old one, keeps your settings, and opens it from there: use the new folder and delete the old one.
(Versions before pre5 have no button: download the new zip by hand.)

## What's in it

- **Shuffled:** chests, Gold Skulltulas, Pieces of Heart and Heart Containers, quest rewards, songs, shop shelves,
  Deku Scrubs, dungeon rewards, keys (anywhere, or as key rings), pots, Zelda's Letter and magic.
- **Goals and the world:** Triforce Hunt, Ganon's Castle bridge (open or by
  medallions), open Door of Time, Deku Tree and forest exit, Kakariko's gate open, and adult Link's way into the Deku
  Tree and the Bottom of the Well.
- **Items:** progressive items; starting items (any sword, shield, tunic, boots, item, upgrade, song, a bottle, the
  Stone of Agony); either age's swords, items and tunics; Gold Skulltula drops by tier.
- **Quality of life:** skip cutscenes, Gossip Stone hints, the fairies' gifts, ammo pick-ups, rupees that fill the
  wallet, infinite ammo, faster crawling, the free Scarecrow's Song, pots that come back, and fixes for the day's clock
  and the Hookshot's targets; a key, map or compass found away from its dungeon says whose it is.
- **Colours** (experimental: not yet tried in play): the three tunics, the hearts, the magic meter, Navi, the shields and the swords, picked in the seed
  builder's Colours section and made from your own game at the next Play (no new seed needed).

**Experimental** (in the seed builder's Experimental section, off unless you turn them on; a seed may break):
dungeon entrance shuffle and boss shuffle; and, until they are tried in play, the colours, the free Scarecrow's
Song, the Master Sword's shuffle and the soil Skulltulas without bugs. **Not yet:** Jabu-Jabu as an adult; the character models. Young Link's tunics work, but he shows the adult's tunic,
which does not fit him. Windows only for now.

## What you need

- Longshot 4.0 (installed or portable), set up with your own copy of the game, and its game started once.
- Windows 10 or 11 (64-bit).
- About 27 GB free on the drive of Longshot's profiles (usually C:) for the first seed.

## Reporting a problem

Join the **[Willow Woods Discord](https://discord.gg/NvrtcfgACm)**, or open an
[issue](https://github.com/zoider10-cmd/WillowWoods-Longshot/issues) with what happened, where, the version and your
settings. Please never post game files or keys.

## For developers

The mods are in [`longshot-mod/`](longshot-mod) (the main script mod is `longshot-mod/willow-woods`; its tests run with
Longshot's `mod test`). The seed builder and the packaging are in `longshot-mod/tools` (a package is made with
`make_package.py`), and the seed maker is `tools/rando/rando_seed.py`. The rest of this repository is the first Willow
Woods, a standalone build on Mako: its README is kept in
[docs/willow-woods-standalone-readme.md](docs/willow-woods-standalone-readme.md).

## Credits

Most of this was made by other people. **[CREDITS.md](CREDITS.md) names each of them and what they made.** In short:

- **[Longshot](https://git.magicbean.dev/MagicBeanDev/Longshot) and its mod API**, which these mods run on: the
  MagicBeanDev team and Longshot's contributors (HumanBean, snaildev99, llun, Veix, PirateKingIsh, dyst, juliotec and
  many more).
- **NotRexed**: Hookshot, the static recompilation of Ocarina of Time it all grew from. **sharkiix**: Mako, the engine
  the first Willow Woods was built on.
- **The randomizer's logic** from [OotrR](https://github.com/Mozencaz/OotrR) (Mozencaz) and the OoT Randomizer it
  builds on (Amazing Ampharos, espeon65536), and from [OOTRR](https://github.com/ootrando/ootrr) (REALAZK, Ontico,
  Oscar Ruiz, Dean Rather). The check list was matched with
  [Ocarina-Atlas](https://github.com/antonioalvromero/Ocarina-Atlas) (Antonio Alvarez Romero).

## License

GPL-3.0-or-later (see [LICENSE](LICENSE)); code from each project keeps its own license, named in CREDITS.md. Willow
Woods is an unofficial fan project, not affiliated with or endorsed by Nintendo. The Legend of Zelda and Ocarina of
Time are trademarks of Nintendo.
