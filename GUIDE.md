# Willow Woods Randomizer: player guide

This guide is for players who know Ocarina of Time but have never played a randomizer.

**This is an early version.** Most of it is new and not fully tested. A Seed ID or a save made with it may not work in
a later version. Chapter 8 lists the problems we know of.

## 1. What Willow Woods is

Willow Woods is a randomizer for the Ocarina of Time remake, running on the Longshot PC port. A randomizer shuffles
where items are found. The Hookshot might be in a Kokiri Forest chest, and the Kokiri Sword might sit on a shop shelf
in Goron City. You still play the whole game, but you can't rely on memory. You explore, find what the seed gave
you, and work out where you can go next.

A few words you will meet:

- **Seed:** one shuffle of the game. It is made from a **seed number** and your **settings**. The same number with the
  same settings gives the same shuffle.
- **Seed ID:** a short text that holds both, the number and the settings. Give it to a friend to play the same seed.
- **Check:** a place that can hold an item, such as a chest, a shop shelf or a person's gift.
- **In logic:** you can get it with what you have now, as far as the mod knows.

The mod makes each seed so that it can be finished: you never need an item that is locked behind itself. The only
exception is the No Logic setting (chapter 5).

The mod builds the seed on your own PC, from your own copy of the game.

## 2. What you need

- **Your own legally obtained copy of the game**, set up in Longshot.
- **The Longshot launcher, 2.3.0 or newer.**
- **Longshot Nightly 1992.** In the launcher: **Versions → Add version → Earlier release**.
  We also tested Nightlies 2012 and 2047. Other newer nightlies are untested, and older ones won't work. The first normal release that will do is 4.4.0,
  which is not out yet.
- **The Willow Woods Randomizer mod.** Download `wollie.willow-woods_0.0.6.lsmod` from the [Releases page](../../releases),
  not the source code. This repository holds the mod's source, which can't be played as it is.

We have played on Windows only. Linux and Steam Deck are untried.

The mod holds no game files. It only holds changes, which Longshot applies to your own copy of the game.

**To install it:**

1. Make a **new launcher profile** for Willow Woods. Use no other randomizer in it: only one can be turned on at a time.
   Check that this profile uses Nightly 1992, 2012 or 2047.
2. Choose **Mods → Add mods → Add a file**, and pick the `.lsmod` file.
3. The launcher asks for permissions. The mod gives and takes items, changes the world, pauses play and reads the
   game's files. It doesn't use the network. It can't run without them, so accept them if you agree.
4. If the launcher says **Mods need your approval**, press **Review permissions** and accept **before you start the
   game**. Without that, Willow Woods isn't running: you play the ordinary game, on your own saves. If the game itself
   asks for the permissions, allow them and let it restart.

## 3. Your first seed

Choose everything in the launcher, with the game closed.

1. Open the Willow Woods Randomizer settings on the **Mods** page.
2. Pick a **Preset**. If this is your first seed, choose **Beginner**. The preset fills in the settings below it.
3. Change any setting you like, or none. The seed uses the settings as they are.
4. Leave the **Seed number** at 0, which means Random. To play a certain seed, type its number there, or paste a Seed ID
   into **Paste a Seed ID** below it.
5. Set Longshot's **Game language** to **English** (in the launcher, or in Longshot's own menu in the game). The mod's
   hints and messages are in English only.
6. Start the game and **wait on the title screen**. The mod makes the seed there, which can take a little while. Wait
   until it says: "A new seed is ready. Close the game and start it again to play it."
7. **Close the game and start it again.**
8. Choose **New Game**. Choose the normal quest. Master Quest is not supported.

If you choose New Game before the seed is ready, the mod holds play until it is made, and then asks for the restart.

**Saves.** Each seed has its own save folder. While the mod is on, your ordinary saves aren't listed. They are not
touched: turn the mod off to see them. A new seed starts with the game's own options (camera, controls, voices) at
their defaults.

**Another seed.** Note your Seed ID (on the tracker's Seed tab) if you may want to go back to this seed. Close the game,
press **Reset** at the Seed number and do steps 6 to 8 again. If the game says that its maps must be read first, close it
and start it once more: the seed is made at that start. To go back, paste the old Seed ID: its saves are still there.

**Playing a friend's seed.** You find a Seed ID on the tracker's Seed tab; it starts with WW. Your friend pastes it at
**Paste a Seed ID** in the launcher, presses Enter and checks that it was kept. At the next start the settings and the
seed number change to match it. The Seed tab also shows five **Check words** and a line called **Game data check**. If
both are the same for the two of you, you have the same seed.

**Changing a setting makes a new seed.** The next time the game starts, the seed you were playing is replaced. If the
number was Random, a new one is picked. If you typed the number, it stays, but the shuffle can be a different one. There
are three exceptions:

- **Some settings move no item.** If you change only these, the same version of the mod makes the same seed again with
  your change: the same number, the same items, the same saves. They are Castle guards let Link pass, Soil without
  bugs, Skulltulas in daytime, Start with 200 rupees, Gossip Stone hints, Chest sizes match rewards, Skulltula House
  hints, Skip the opening, Faster block pushing, Faster Skull Kid game, Any fish wins, and Easier mini-games. (With Starting age on Random, a change can also change Link's age. Then you get a new seed.)
- **Four settings can be changed during a game:** Ammo pickups, Rupees fill wallet, Infinite ammo and Faster crawling.
- **Pots come back at once**, and everything under Display and Controls, are not part of the seed. No preset changes
  them. For pots as in the original game, turn **Pots come back at once** off yourself.

**Updating the mod** can stop old seeds. If a message says that your seed was made by another version of the mod,
press Reset at the Seed number and make a new seed.

**While you play a seed, don't turn other mods on or off.** Its saves can vanish from the list until you undo it.

## 4. The presets

A preset is a starting point, not a rule. It fills in the settings below it, and you can change any of them afterwards.
The tracker's Seed tab then says, for example, "Standard (changed)".

- **Custom.** Brings back your own earlier settings. Until you change anything, they are the same as Default.
- **Beginner.** A gentle start, and the best choice for a first seed. You can leave the forest at once, and Mido steps
  aside. Songs, ocarinas, people's rewards, Pieces of Heart, Gold Skulltulas, shops and the swords are shuffled. Shops are
  mostly cheap. Every ammo pickup fills your bag, and collecting rupees fills your wallet.
- **Standard.** Like Beginner, but the Business Scrubs' sales are shuffled too, an ammo pickup gives at least five, and
  rupees don't fill your wallet.
- **Everything.** Like Standard, with mixed dungeon entrances, shuffled bosses and key rings. Gossip Stones give hints,
  and a chest's size hints at what it holds.
- **Default.** The closest to the original game. The forest and the Door of Time are closed as in the original story.
  Songs, ocarinas, people's rewards, Pieces of Heart, Gold Skulltulas, shops, Scrubs and the swords are not shuffled.
  Chests are, and small keys and Boss Keys can be anywhere. Default also turns No Logic off; the other presets leave
  that setting as it is.

What differs between them:

| Setting | Beginner | Standard | Everything | Default |
|---|---|---|---|---|
| Door of Time | Song of Time | Song of Time | Song of Time | Closed |
| Open Forest | On | On | On | Off |
| Open Deku Tree | On | On | On | Off |
| Soil without bugs | On | On | On | Off |
| Skulltulas in daytime | On | On | On | Off |
| Dungeon keys | Anywhere (single keys) | Anywhere (single keys) | Anywhere (key rings) | Anywhere (single keys) |
| Dungeon entrances | Original | Original | Mixed | Original |
| Shuffle bosses | Off | Off | On | Off |
| Shuffle songs | On | On | On | Off |
| Shuffle ocarinas | On | On | On | Off |
| Quest Rewards | On | On | On | Off |
| Shuffle Light Arrows | On | On | On | Off |
| Shuffle Master Sword | On | On | On | Off |
| Sword and shield | On | On | On | Off |
| Shuffle Gold Skulltulas | All | All | All | Off |
| Shuffle hearts | On | On | On | Off |
| Shop prices | Low | Low | Low | Off |
| Shuffle every shop shelf | On | On | On | Off |
| Scrubs | Off | Normal | Normal | Off |
| Ammo pickups | Fill bag | At least five | At least five | Normal |
| Rupees fill wallet | On | Off | Off | Off |
| Start with 200 rupees | On | On | On | Off |
| Gossip Stone hints | Off | Off | On | Off |
| Chest sizes match rewards | Off | Off | On | Off |
| Skulltula House hints | On | On | On | Off |
| Faster crawling | On | On | On | Off |
| Free Scarecrow's Song | On | On | On | Off |

Every other setting that a preset fills in is the same in all four, and is its default in chapter 5. So no preset turns
on Triforce Hunt, Pot shuffle, Dungeon rewards, Shuffle Magic or an adult start: choose those yourself.

## 5. Every setting you can change

The settings are listed in the menu's own groups. The default is in brackets at the end of each.

Settings marked **Experimental** here have that mark in the menu too. They are the riskiest ones: leave them alone for
your first seed.

### Seed

- **Seed number.** 0 is Random: a new number when your seed is made. To play a set seed, type its number. Reset goes back
  to Random. [0, Random]
- **Paste a Seed ID.** Paste a friend's Seed ID here, with the game closed. At the next start the settings and the seed
  number change to match it, and Preset becomes Custom. [Empty]
- **Previous Seed ID.** Filled in by the mod. To go back to what you had, copy it into Paste a Seed ID.
  [Empty]
- **Preset.** Custom, Beginner, Standard, Everything or Default (chapter 4). [Custom]
- **No Logic.** Experimental. On: items go anywhere, and nothing checks that the seed can be finished. An item can even
  be locked behind itself. Two chests you may not be able to reach hold only rupees or ammo, and so do excluded checks.
  [Off]
- **Restore defaults.** On: at the next start the Default preset's settings are filled in, and the seed
  number goes back to Random. [Off]

### World

- **Door of Time.** Closed: as in the original story. Open: the door starts open. Song of Time: the song and an ocarina
  open it, no stones needed. If songs are not shuffled, use Closed or Open. [Closed]
- **Castle bridge.** Experimental. When the bridge to Ganon's Castle appears. The game's own: after Zelda's
  Light Arrows. Open: from the start. 1 medallion, 2 medallions, 3 medallions, 4 medallions, 5 medallions or 6
  medallions: once Link holds that many, not before. [The game's own]
- **Open Forest.** On: you can leave the forest before clearing the Deku Tree. Off: clear it first. With No Logic, Off
  can leave you stuck in the forest. [Off]
- **Open Deku Tree.** On: Mido steps aside from the start. Off: show him the Kokiri Sword and Deku Shield. [Off]
- **Letter for Kakariko.** On: show Zelda's Letter to the gate guard. Off: the gate is open, and the letter
  stays with Zelda. [On]
- **Castle guards let Link pass.** On: the castle patrols ignore Link. Off: sneak past them as usual. [On]
- **Gerudo guards let Link pass.** On: the Fortress patrols ignore Link. Off: they catch him as usual. [Off]
- **Soil without bugs.** On: having a bottle is enough to bring out the Gold Skulltulas in soft soil. Off:
  release bugs on the soil. [Off]
- **Skulltulas in daytime.** On: Gold Skulltulas that only come out at night also appear by day. [Off]
- **Triforce Hunt.** Experimental. Off, 10 pieces, 20 pieces, 30 pieces, 40 pieces or 50 pieces. You win by finding
  Triforce Pieces, which can be anywhere. They take the place of rupees and ammo. Once you have enough, Link is taken to
  the ending. Beating Ganon still wins too. [Off]
- **Pieces required.** How many pieces you need to win, with Triforce Hunt on: All of them, 5, 10, 15, 20, 25,
  30, 35, 40 or 45. If you pick more than the seed has, you need all of them. [All of them]
- **Starting age.** Experimental. Child, Adult or Random (one of the two for each seed). An adult starts in the Temple
  of Time with the Master Sword, unless it is shuffled, and goes back to child at the pedestal. This needs Open Forest
  on, and the Door of Time on Open or Song of Time. With other settings Link starts as a child. [Child]

### Dungeons

- **Dungeon keys.** Where small keys are: Anywhere (single keys), Anywhere (key rings) or Original chests. A key ring
  holds all of one dungeon's small keys. [Anywhere (single keys)]
- **Boss Keys.** Original chest or Anywhere, separately from the small keys. [Anywhere]
- **Maps and compasses.** Original chests, Anywhere or Given at start. [Given at start]
- **Dungeon entrances.** Which dungeon entrances can swap: Original (none), Adult only, Child only, Both (separate) or
  Mixed. Mixed lets Dodongo's Cavern swap with adult dungeons. An entrance can still lead to its own dungeon.
  Child only has three doors, so in some seeds nothing moves. [Original]
- **Shuffle bosses.** On: boss rooms swap places between dungeons. This is separate from dungeon entrances. [Off]
- **Adult Deku and Well.** Experimental. On: adult Link may need to enter either dungeon. With shuffled
  dungeon entrances, their doors can also lead to Dodongo's Cavern or the Spirit Temple. Off: only child Link is
  expected to go in. [Off]

### Items

- **Shuffle songs.** On: songs can be anywhere. Off: they are taught in their usual places. [Off]
- **Shuffle ocarinas.** On: both ocarinas are shuffled, separately from songs. Off: they stay in their usual places.
  [Off]
- **Quest Rewards.** On: rewards from people and mini-games are shuffled. Off: they give their usual items, the Light
  Arrows included. Zelda's Letter follows the Letter for Kakariko setting. [Off]
- **Shuffle Light Arrows.** Needs Quest Rewards on. On: the Light Arrows are shuffled. Off: Zelda gives them. [Off]
- **Frogs' Pieces of Heart.** Needs Quest Rewards on. On: the two Pieces of Heart from the frogs in Zora's
  River are shuffled. One is for the Song of Storms, the other for their ocarina game. Their rupee prizes stay. [Off]
- **Dungeon rewards.** Experimental. On: the Spiritual Stones and medallions swap dungeons. The
  cutscene still shows the old one. The Light Medallion stays with Rauru. It doesn't work with No Logic. [Off]
- **Shuffle Magic.** Needs Quest Rewards on. On: Magic is shuffled as two upgrades. The first gives the magic meter, the
  second doubles it. The three Great Fairy spells are shuffled too. Spells, magic arrows and the Lens of Truth give no
  meter. [Off]
- **Shuffle Master Sword.** On: the sword is shuffled, and the pedestal holds another item. Off: you get the sword at
  the first pull. [Off]
- **Sword and shield.** On: the Kokiri Sword and Deku Shield are shuffled. Off: the sword is in its chest, the
  shield in its shop. [Off]
- **Either age's swords.** On: young and adult Link can use each other's swords. Off: each sword is for its own age. It
  moves no item, but changing it still makes a new seed. [On]
- **Shuffle Gold Skulltulas.** Which Gold Skulltulas give shuffled items: Off, Dungeons only, Overworld only or All. The
  rest give tokens as usual, which still count for the Skulltula House rewards. [Off]
- **Shuffle hearts.** On: loose Pieces of Heart and the bosses' Heart Containers are shuffled.
  [Off]
- **Pot shuffle.** Experimental. Off or All. Pots hold items, which fall out when they break. A few pots stay as they
  are: flying pots, the big Goron City pot, and some in dungeons and Ganon's Castle. A pot comes back when you
  leave the area (later, with **Pots come back at once** off): once its item is taken, it gives a green rupee, or a
  Deku Stick in the four pots that always held one. If you save while a pot's item is still on the ground and then load
  that save, the pot and its item will be missing at first. Leave the area and come back later, and the pot will be
  there again with its item. Rupees and supplies, like bombs, arrows and sticks, don't come back: they count as taken
  as soon as the pot breaks. [Off]
- **Shop prices.** Prices on shuffled shelves. Low: mostly cheap. Any: the full range. Affordable: 10 rupees at most.
  Off: every shelf keeps its original item. [Off]
- **Shuffle every shop shelf.** On: every shelf is shuffled. Off: four in each shop. The Deku Shield follows Sword
  and shield. [Off]
- **Great Fairy prices.** What each Great Fairy asks for her gift. The game's own: 25 to 500 rupees. Low: picked for each
  fountain, mostly low, up to 750, so you may need a bigger wallet. Affordable: 10 rupees each. Her words show the new
  price in English only. [The game's own]
- **Scrubs.** The Business Scrubs' sales. Off: the usual ones. Normal: shuffled, at normal prices. Cheap: shuffled, 10
  rupees each. [Off]

**Excluded checks.** Turn one of these on if you don't want to do that mini-game or errand. Its checks then hold only
rupees or ammo, never anything you need. They count only with Quest Rewards on. The one for the frogs also needs
Frogs' Pieces of Heart.

- **Exclude: 30-50 tokens.** The Skulltula House's rewards for 30, 40 and 50 tokens. [Off]
- **Exclude: Frogs.** [Off]
- **Exclude: Fishing.** [Off]
- **Exclude: Bowling.** Bombchu Bowling. [Off]
- **Exclude: Archery.** The prizes of horseback archery at Gerudo's Fortress. [Off]
- **Exclude: Galleries.** The shooting galleries. [Off]
- **Exclude: Skull Kid.** His memory game. [Off]
- **Exclude: Forest Stage.** Its masks. [Off]
- **Exclude: Diving game.** [Off]
- **Exclude: Cucco lady.** [Off]
- **Exclude: Dog lady.** [Off]

### Comfort

- **Ammo pickups.** How much ammo each pickup gives: Normal, At least five or Fill bag. You can change this during a
  game. [Normal]
- **Rupees fill wallet.** On: collecting rupees fills your wallet. You can change this during a game. [Off]
- **Infinite ammo.** On: ammo never runs out. You can change this during a game. [Off]
- **Start with 200 rupees.** On: a new game starts with 200 rupees. [Off]
- **Gossip Stone hints.** On: Gossip Stones give hints about this seed. [Off]
- **Chest sizes match rewards.** On: a chest's size hints at what it holds. [Off]
- **Skulltula House hints.** On: the Skulltula House tells you its rewards. [Off]
- **Skip the opening.** On: a new game skips the two opening scenes. Off: they play as in the original game. [On]
- **Faster block pushing.** On: blocks move faster when you push or pull them. Off: they move at the original speed.
  [On]
- **Faster crawling.** On: Link crawls through tunnels faster. You can change this during a game. [Off]
- **Faster Skull Kid game.** On: the Skull Kids' music game in the Lost Woods is shorter. Off: it is as long as the
  original. [On]
- **Any fish wins.** On: any fish wins the fishing prize. Off: the fish must be big enough, as in the original game.
  [On]
- **Easier mini-games.** On: the shooting galleries, archery and bowling are easier to win. Off: they are won
  as in the original game. [On]
- **Free Scarecrow's Song.** On: Pierre comes without recording a song. Off: record it at Lake Hylia as a child and
  play it there as an adult. Changing this makes a new seed. [Off]
- **Pots come back at once.** On: broken pots are whole again as soon as you leave the area. Off: they come back after
  about a day in the game. It moves no item and is not part of the seed. [On]

### Display

- **Tracker: a pop-out box.** On: a button moves the tracker to its own window, which can go on a second monitor. While
  this is on, opening the tracker does not pause the game. In its own window it needs the mouse, not a controller. [Off]
- **Health bars.** On: shows health bars for enemies you hit and for bosses. Boss health stays at the bottom of the
  screen. [Off]
- **Boss health.** Bar or Hearts (one heart is four points). Needs Health bars on. [Bar]
- **Damage numbers.** On: damage shows above the enemies you hit. Four points make one heart, and gold marks the final
  hit. [Off]
- **Reread game maps.** Use it after adding or removing a mod that changes maps. It turns itself off. [Off]

### Controls

- **Open the tracker.** The key that opens and closes the tracker. No controller button is set, because L+R plays the
  ocarina. You can set one in the launcher. [F6]

### The same for everyone

These have no setting:

- Chests are always shuffled.
- Many cutscenes after the opening are skipped. The escape from Ganon's tower is always played.
- Adult Link can call Epona with Epona's Song before he has won her, where riding is allowed.

### Not in this version

- You can't choose items to start with.
- The frogs' rupee prizes are not shuffled. The three Great Fairy spells stay in their fountains unless Shuffle Magic is
  on.

## 6. The tracker

The tracker shows what you have done and what you can reach now. Press **F6** to open it. On a controller, pause the game,
go to the **System** page and choose **Tracker**. Close it with F6, Esc or B. The game is paused while it is open; opened
during a conversation, a cutscene or a loading screen, it pauses the game only once that is over.

Longshot has a Progress window of its own (F2, or both sticks). It shows the original game's items and rules, not your
seed's. Use the Willow Woods tracker.

It has five tabs:

- **Checks:** the areas are on the left, each with its checks done, in logic and in all. The chosen area's checks are on
  the right. **Show** switches between In logic, Left (all you haven't done) and All. Choose a check to see more about
  it. If you can't get it yet, the tracker says what it still needs.
- **Map:** the same checks on a map of the area. In a dungeon you can choose a floor.
- **Items:** your items, songs and dungeon rewards, dimmed until you have them, and the keys you have found.
- **Hints:** what the Gossip Stones have told you so far in this seed.
- **Seed:** the seed number, the Check words, the Seed ID, the Game data check and the seed's settings.

**Return home** is a button on every tab. **Return home** takes Link back to the Kokiri Forest (child) or the Temple of
Time (adult) when he has no other way out. Inside a dungeon it takes him to that dungeon's entrance. It is not a cheat,
and the seed never expects it. It asks before it moves him, and Link keeps everything he has. In some places it won't
work, for example in a room that has shut or during a mini-game. Then it tells you why.

**Warp here (cheat)** moves Link straight to the chosen check. It also works for checks you can't reach yet, and then it
says "(not in logic yet)". When it can't move Link, it tells you why. The seed never expects you to use it.

**Reveal item (spoiler)** shows what the chosen check holds. It asks first, unless you have told it not to ask again.

**In its own window.** Turn on **Tracker: a pop-out box** in the settings. The tracker then gets a button that moves it to
its own window, and the game keeps running while it is open. Click the game to control Link again. Close the tracker with
F6, or with the Tracker button in the pause menu.

There is also a list of all checks in Longshot's own menu, on the **Mods** tab. It has a **Spoiler** section that can show
where every item of the seed is. It stays hidden until you ask for it.

## 7. What to expect from this version

Most settings are new and not fully tested. The computer has made and checked many seeds, but that is not the same as
people playing them to the end. If you think a seed can't be finished, tell us before you give up.

These seven are marked **Experimental** in the menu, because they are the riskiest:

- No Logic
- Castle bridge
- Triforce Hunt
- Starting age
- Adult Deku and Well
- Dungeon rewards
- Pot shuffle

## 8. Known problems

**Your saves**

- **Before the final fight, copy your saves.** In a Triforce Hunt, do it before your last piece. Close the game, press
  **Saves → Open save folder** in the launcher, go up two folders, and copy the whole `saves` folder. Once, after the
  ending, the finished game was written over a good save with an older one's content. We have reported it to Longshot,
  with a suggested fix.
- To put the copy back, close the game and replace the whole `saves` folder with it. Don't use the launcher's Import,
  Export or Duplicate for a seed: its Saves page shows only your ordinary saves.
- **Save by hand now and then with Save as New.** The game keeps only its last six autosaves. If you ever get stuck, a
  save of your own may be the only way back.
- If you ever turned on **Enable cheats** in this profile, set **Autosave** (Longshot's menu, **Debug** tab) back to On.
  Cheats turn it off.
- Don't load and save a randomizer save with the mod off. It may lose items.
- Seed IDs and saves from an earlier version may not work in this one, and this version's may not work in the next.

**While you play**

- As a child, after Zelda's scene go straight to Impa and learn her song. If you ask Zelda about the Spiritual Stones
  first, with the Goron stone already won, you can lose that check.
- The tracker is sometimes too careful: it can say "Still needs" for a check you can already do, mostly in Ganon's Castle.
  Now and then it shows one as open too early.
- A shop shelf that holds rupees can't be bought with a full wallet: spend some first. The keeper's warning that
  your bag is full is wrong there; choose to buy anyway.
- If a pot's item lands out of reach, leave the area and return: the pot is whole again, with its item. With
  **Pots come back at once** off, stay in other areas for about a day in the game, up to half an hour of play.
- If you beat an enemy, get an item and then walk into another area, that item may come a second time. It is a known
  problem, not something you did. Keep playing.
- A seed may expect you to beat the guards in Gerudo's Fortress with bombs only. It works (nine bombs each), but it is
  hard with three hearts. A guard you have beaten stays beaten once you save, so take them one at a time.
- Some words and pictures still show the original item. The item you get is right.

## 9. Reporting a problem

Tell us on this repository's Issues page:

- the **Seed ID** (tracker, Seed tab);
- the version of Willow Woods (it is in the tracker's title) and of Longshot;
- where you were, child or adult, and what you had just done;
- whether you used Warp here or the debug menu;
- what you expected and what happened. If an item is missing, say what you did just before.

Add the logs: in the launcher, **Settings → Troubleshooting → Open logs → Save all logs**, then send that zip. Save them
soon after it happened: close the game, save the logs, then play on. After two more starts, or a few hours, that part is
gone.

**Send no saves and no game files.** A screenshot is fine.

## 10. Credits

Willow Woods builds on the work of others. See [CREDITS.md](CREDITS.md). Willow Woods is an independent community
project, not affiliated with Nintendo or the Longshot team.
