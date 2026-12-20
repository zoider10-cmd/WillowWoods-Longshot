# Willow Woods player guide

This guide is for players who know Ocarina of Time but have never played a randomizer. It describes the mod as it
is in this repository today. Some parts are still changing, and the guide marks them.

## 1. What Willow Woods is

Willow Woods is a randomizer for the Ocarina of Time remake, running on the Longshot PC port. A randomizer shuffles
where items are found. The Hookshot might be in a Kokiri Forest chest, and the Kokiri Sword might sit on a shop shelf
in Goron City. You still play the whole game, but you can't rely on memory. You explore, find what the seed gave
you, and work out where you can go next.

Every shuffle is made from a **seed number** and your **settings**. The same number with the same settings gives
the same shuffle. The mod checks that each seed can be finished: you never need an item that is locked behind itself.
The only exception is the No Logic setting (see below).

The mod builds the seed inside the game, on your own PC, from your own copy of the game.

## 2. What you need

- **Longshot 4.2**, the PC port, with your own legally obtained copy of the game set up in it.
- **The Willow Woods mod.**

**The first playable release isn't out yet.** This repository holds the source code, and copying it into a mods
folder will not work, because the files the game needs are built from your own game on your PC.

Once a release is out, you will install it from Longshot's launcher, on its **Mods** page. Nothing from the game is
ever downloaded or shared: the mod builds what it needs from your copy. There is no release date.

Willow Woods claims the game's reward table, so it must be the only randomizer turned on in a profile. If another
mod also claims it, Longshot reports a conflict before the game starts.

## 3. Your first seed

The order matters. **Choose your settings first, change the seed number last.**

1. Open the Willow Woods settings on the **Mods** page.
2. Pick a **Preset** under "Next seed". If this is your first seed, choose Beginner. Choose Custom if you want to set
   each option yourself.
3. If you chose Custom, set the options you want.
4. Change **Logic · Seed** to any number you like. Two players who use the same number and settings get the same
   seed.
5. The mod makes the seed and pauses play. A notice tells you to **open the menu and choose Restart**. Restart once.
   (When a mod that changes maps was added or removed, it can take two restarts. The notice will say so.)
6. **Start a new game** for the new seed.

A seed keeps the settings it was made with. Changing settings later only affects the next seed you make.

**Updating the mod:** a new version of the mod can stop old seeds. If you see a message that a seed was made by
another version of the mod, choose a new seed number and start a new save.

**Leave alone** every setting whose name ends in "(tests)" and the "Seed part" boxes. They are for the developers
and for the mod's own storage, and changing them can break a seed.

## 4. The presets

Each preset fills in the whole list of options. Chest contents are shuffled in every preset.

- **Beginner.** A gentle start. The forest is open from the beginning. Ammo pickups fill your bag, and rupees fill
  your wallet. Songs, ocarinas, quest rewards, Heart Pieces and Gold Skulltula rewards are shuffled. The Door of Time
  opens with the Song of Time and an ocarina, without the Spiritual Stones. The Master Sword is in the shuffle.
  Scrubs keep their original sales. Comfort options are on.
- **Standard.** Like Beginner, but ammo pickups give at least five, rupees don't fill your wallet, and the Business
  Scrubs' sales are shuffled too.
- **Everything.** Standard, plus Gossip Stone hints, chest sizes that match their contents, key rings, mixed dungeon
  entrances and shuffled boss rooms.
- **Default.** Songs, ocarinas and quest rewards stay in their original places. Gold Skulltulas, Heart Pieces,
  shops, Scrubs, the Kokiri Sword and Deku Shield, and the Master Sword are not shuffled. The Door of Time and the
  forest are closed as in the original game, and the Comfort options that stay changeable are off. Chest contents and dungeon keys
  are still shuffled, Boss Keys can be anywhere, and maps and compasses are given at the start. Default uses the Closed Door of
  Time, which the menu marks as experimental.
- **Custom.** Your own choices, remembered from last time.

The "Logic · Restore defaults for next seed" switch sets the preset back to Default at the next start. It keeps
your Custom choices, your seed number and your display settings.

## 5. Every setting you can change

The menu marks almost every setting **experimental**: "Both values (experimental)" or "All choices (experimental)".
Only two are marked **tested**: **Logic · Seed** and **Dungeons · Shuffle bosses**. Read "experimental" as "built and
checked by the developers, but not yet played enough".

Settings marked "Choose this before changing the seed number" only count if you set them before you change the seed.

### Logic

- **Seed.** The seed number. Change it last. (Tested.)
- **No Logic.** On: items go anywhere, with no check that the seed can be finished. A seed can be unbeatable, and an
  item can be locked behind itself. Off: the normal checked shuffle.
- **Restore defaults for next seed.** Selects Default at the next start (see above).

### Next seed

- **Preset.** Custom, Beginner, Standard, Everything or Default (see above).

### World

- **Door of Time.** Closed: as in the original story. Open: the door starts open. Song of Time: the song and either
  ocarina open it, no Spiritual Stones needed. If songs are not shuffled, choose Closed or Open.
- **Open Forest.** On: you can leave the forest before clearing the Deku Tree. Off: clear the Deku Tree first.
- **Open Deku Tree.** On: Mido steps aside from the start. Off: show him the Kokiri Sword and Deku Shield.
- **Kakariko gate requires letter.** On: show Zelda's Letter to the gate guard. Off: the gate is open, and the letter
  stays with Zelda.
- **Castle guards let Link pass.** On: the castle guards let Link through. Off: the usual castle sneak.
- **Soil Skulltulas without bugs.** On: holding a bottle is enough to bring out the Gold Skulltulas in soft soil.
  Off: release bugs on the soil as usual.
- **Skulltulas in daytime.** On: night-only Gold Skulltulas also appear by day. Off: their usual hours.

### Dungeons

- **Dungeon keys.** Anywhere (single keys), Anywhere (key rings: one item holds all of a dungeon's small keys) or
  Original chests.
- **Boss Keys.** Original chest or Anywhere. Separate from the small keys.
- **Maps and compasses.** Original chests, Anywhere, or Given at start.
- **Dungeon entrances.** Original, Adult only, Child only, Both (separate) or Mixed. Swaps which dungeon each entrance
  leads to. Mixed lets Dodongo's Cavern swap with adult dungeons. An entrance may still lead to its own dungeon.
- **Shuffle bosses.** On: boss rooms are shuffled, separately from dungeon entrances. (Tested.)

### Items

- **Shuffle songs.** On: songs can be anywhere. Off: songs are taught where the original game teaches them.
- **Shuffle ocarinas.** On: both ocarinas are shuffled, separately from songs. Off: both stay where the original game
  gives them.
- **Quest Rewards.** On: rewards from people and mini-games are shuffled. Off: they give their original items,
  including the Light Arrows.
- **Shuffle Light Arrows.** Needs Quest Rewards on. On: the Light Arrows are shuffled. Off: Zelda gives them.
- **Shuffle Master Sword.** On: the sword is somewhere in the world, and the pedestal holds another item. Off: you get
  the sword at the first pull.
- **Shuffle sword and shield.** On: the Kokiri Sword and Deku Shield are shuffled. Off: the sword stays in its chest
  and the shield in its shop.
- **Either age's swords.** On: young and adult Link can use each other's swords. Off: each sword only for its own age.
  It moves no item.
- **Shuffle Gold Skulltulas.** Off, Dungeons only, Overworld only or All. The chosen Gold Skulltulas give shuffled
  items. The rest give tokens as usual, which still count for the Skulltula House rewards.
- **Shuffle Heart Pieces and boss containers.** On: loose Heart Pieces and boss Heart Containers are shuffled. Off:
  both stay in place.
- **Shop prices.** Low (favours cheap prices), Any (the full range), Affordable (10 rupees at most) or Off (every
  shelf keeps its original item).
- **Shuffle every shop shelf.** On: every shelf is shuffled. Off: four shelves per shop.
- **Scrubs.** Off (original sales), Normal (shuffled, normal prices) or Cheap (shuffled, 10 rupees each).

### Comfort

**In the first release** these options are always on, for every preset including Default, and leave the menu:
Skip the opening (and other cutscene skips), Faster block pushing, Faster Skull Kid game, Any fish wins, Archery
games won, Castle guards let Link pass, and Gerudo guards letting Link pass and Epona's Song. The escape from
Ganon's tower is always played. They are listed here because the current build still shows some of them.


- **Ammo pickups.** Normal, At least five, or Fill bag.
- **Rupees fill wallet.** On: collecting rupees fills your wallet.
- **Infinite ammo.** On: ammo never runs out.
- **Gossip Stone hints.** On: Gossip Stones give hints about this seed.
- **Chest sizes match rewards.** On: a chest's size hints at what it holds.
- **Skip the opening.** On: a new save skips the two opening scenes.
- **Faster block pushing.** On: pushable blocks move faster.
- **Faster crawling.** On: crawling through tunnels is faster.
- **Faster Skull Kid game.** On: the Skull Kid's music game is shorter.
- **Any fish wins.** On: any fish wins the fishing prize.
- **Archery games won.** On: the shooting gallery, horseback archery and Bombchu Bowling are easier.
- **Skulltula House hints.** On: the Skulltula House tells you its rewards.
- **Start with 200 rupees.** On: a new game starts with 200 rupees.
- **Free Scarecrow's Song.** On: Pierre comes without recording a song. Off: record it at Lake Hylia as a child and
  play it there as an adult.

### Display and controls (these don't change the seed)

- **Open the tracker.** The key that opens the tracker. F6 unless you change it on the Keybinds page. There is no
  controller shortcut by default, because L+R plays the ocarina.
- **Tracker: a pop-out box.** On: a button moves the tracker into its own window, which can go on a second monitor.
- **Health bars.** On: health bars for enemies you hit, and for bosses at the bottom of the screen.
- **Boss health.** A bar or hearts (one heart is four health points). Needs Health bars on.
- **Damage numbers.** On: damage shows above the enemies you hit. Four points make one heart, and a gold number marks
  the final hit.
- **Read the game's maps again.** Use it after adding or removing a mod that changes maps. It turns itself off.

### Not offered yet

The seed summary has a Magic line, but shuffling Magic is not offered in the menu yet. It always reads Off. Some
things are never shuffled in this version: dungeon rewards (the Spiritual Stones and Medallions), pots, the frogs'
prizes, and a few gifts that can't yet be shuffled safely, including the three Great Fairy spells.

## 6. The tracker

Open the tracker with its key (F6 by default) or from the pause menu's Tracker button. Close it with the same key,
Esc or B. It has five tabs:

- **Checks:** the areas on the left with how many checks are done or in logic, and the chosen area's checks on the
  right. "In logic" means you can get it with what you have now. If you can't yet, it says what is still needed.
- **Map:** the area's map, with a mark for each check.
- **Items:** the items, dimmed until you have them.
- **Hints:** this seed's hints.
- **Seed:** the seed's number, every setting it was made with, and its Seed ID.

A check's details can show what it holds, if you ask. The tracker asks you to confirm first, because that is a
spoiler. The Checks page on the Mods tab also has a Spoiler section.

**Warp here (cheat)** moves Link straight to the chosen check. It is a debug and cheat tool, not part of the logic.
It works on checks you can't reach yet, and then it says "(not in logic yet)". The seed never expects you to use it,
and hints never count on it. A warped run is not a fair run.

## 7. What's tested and what's experimental

"Seed checks" means seeds made and checked by the computer, without the game. "In the game" means it was run in
Longshot. A seed that the computer says can be finished has not necessarily been played to the end. We have no
record yet of a whole seed played start to finish on plain Longshot 4.2.

| Part | Seed checks | In the game |
|---|---|---|
| Making a seed, restarting, playing it on a new save | Yes | Yes, the seed applied after a restart |
| Tracker (Checks, Map, Warp) | Yes, agrees with the logic | Yes, used in play |
| Quest Rewards Off (the Default preset) | Yes, thousands of seeds | Most rewards given once in the game, also after a reload. A few are still to play |
| Songs and ocarinas, shuffled or not, in any mix | Yes | Not yet |
| Dungeon keys, Boss Keys, maps and compasses rows | Yes, every mix | Not yet |
| Either age's swords | Yes | Not yet |
| Door of Time: Closed | Yes | Parts only: day and night and the castle story were seen. The whole story from a new game is still to play |
| Shuffle bosses | Yes | Marked tested in the menu |
| Some Comfort and World options (opening skip, faster pushing, castle guards, mini-games) | Their game files match the original Willow Woods | The files load in the game. Not played through one by one |

## 8. Known issues

- **No playable release yet.** See section 2.
- **A new mod version can stop old seeds.** Start a new seed and a new save after an update.
- **Closed Door of Time** has not been played through its whole story on plain Longshot 4.2.
- **Not in the shuffle yet:** dungeon rewards, pots, the frogs' prizes, Magic, the three Great Fairy spells and some
  other gifts. They give their original items.
- **No Logic** can make a seed that can't be finished, and with Open Forest off it can leave you stuck in the forest.
- **Only one randomizer per profile.**

## 9. Reporting a bug

Tell us:

- the **Seed ID** (tracker, Seed tab) and the preset or settings;
- the Longshot version;
- where you were, young or adult, and what you did just before;
- what you expected and what happened.

**Send nothing from the game:** no game files, no saves, no files the mod built. A screenshot is fine. Crop it to
what shows the problem.

## 10. Credits

Willow Woods builds on the work of others. See [CREDITS.md](CREDITS.md). Willow Woods is an independent community
project, not affiliated with Nintendo or the Longshot team.
