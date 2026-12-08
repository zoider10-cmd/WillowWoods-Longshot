"""Writes the Willow Woods seed settings mod's mod.toml from Willow Woods's settings table (gpu/vk/oot_rando.h's
OOT_RANDO_SETTINGS: each X(NAME, label, ini key, help, choices...)), so the Longshot menu's page has the same settings,
the same choices and the same help as the Willow Woods launcher's Randomizer page.

  python -I tools/make_settings_mod.py <Willow Woods's gpu/vk/oot_rando.h> <the willow-woods-settings folder>

Each setting is a choice whose id is its line's key in hookshot_options.ini (rando_chests) and whose value is the line's
number: tools/longshot_seed.py reads them through `Longshot.exe mod settings` and writes the options file the seed maker
reads. A setting whose choices are Off and On is a toggle (off 0, on 1): a tick box takes a mouse click, where the list
a choice opens under the pointer took none in Longshot 4.0 (the owner, 2026-12-06: a click on an option only closed
it; the keys and the controller step a choice as before). One more, a text: the seed's number (empty: a new one each time). Longshot allows a mod 64 settings: the table's
63 and the seed. The mod has no script: it is its settings alone.
"""
import argparse
import os
import re

MOD_ID = "willowwoods/seed-settings"
SEED_ID = "rando_seed"
LIMIT = 64
TOGGLE = ["Off", "On"]   # (a setting of these two choices is a toggle)
# (Willow Woods's settings the Longshot port does not offer: {ini key: why})
LEFT_OUT = {
    # (the owner, 2026-12-07: "now that the switch works properly it can stay closed and use its normal logic". On
    # Longshot it did nothing anyway: the seed maker never reads it, and Willow Woods's game code that opened the gate
    # was not ported)
    "rando_water_gate": "the Water Temple's gate stays shut, opened by its switch as the game has it",
}
# (the colours, asked 2026-12-07: "tunic, sword, shield, heart, magic and navi colours", not the model swaps: Willow
# Woods's Cosmetics page's colour rows, made by its colour maker, tools/rando/rando_cosmetics.py (COSMETICS, COLOURS:
# a value is its colour's place there). Their lines go to hookshot_cosmetics.ini, never the seed's options: a colour
# changed needs no new seed (tools/longshot_seed.py make_colours). After the seed's rows: the page is the seed
# builder's alone, not a mod of a profile, so Longshot's 64 settings do not bind them)
COLOUR_NAMES = ["The game's", "Green", "Red", "Blue", "Purple", "Pink", "Orange", "Yellow", "Teal", "White", "Black"]
COLOUR_SAYS = " Changed at the next Play: no new seed, and a game being played keeps its save."
COLOUR_ROWS = (
    ("cosmetic_tunic_kokiri", "Kokiri Tunic", "The colour of the green tunic, young Link's and adult Link's. Young Link's tunic shares its cloth with a few Kokiri things (Mido's clothes, a bed, the Fairy Ocarina's strap), which change with it."),
    ("cosmetic_tunic_goron", "Goron Tunic", "The colour of the red tunic."),
    ("cosmetic_tunic_zora", "Zora Tunic", "The colour of the blue tunic."),
    ("cosmetic_hearts", "Hearts", "The colour of the hearts in the screen's corner (their gold frame stays)."),
    ("cosmetic_magic", "Magic meter", "The colour of the magic meter."),
    ("cosmetic_navi", "Navi", "Navi's colour: her rim, her halo and her trail (her middle and wings stay white; the colours she turns at a target stay)."),
    ("cosmetic_colour_shield_deku", "Deku Shield emblem", "The colour of the Deku Shield's red spiral (its wood stays)."),
    ("cosmetic_colour_shield_hylian", "Hylian Shield face", "The colour of the Hylian Shield's blue face (its red bird and its metal stay)."),
    ("cosmetic_colour_shield_mirror", "Mirror Shield rim", "The colour of the Mirror Shield's red rim."),
    ("cosmetic_colour_sword_kokiri", "Kokiri Sword hilt", "The colour of the Kokiri Sword's wooden hilt (its blade takes a faint tint)."),
    ("cosmetic_colour_sword_master", "Master Sword hilt", "The colour of the Master Sword's purple hilt, in Link's hand and in the pedestal."),
    ("cosmetic_colour_sword_biggoron", "Biggoron's Sword grip", "The colour of Biggoron's Sword's blue grip."),
)
# (a help the port says otherwise than Willow Woods: {ini key: the port's})
HELP = {
    # (Longshot, 2026-12-07: his tunic's look could not be changed in time, longshot-tunics)
    "rando_ageless_tunics": "Young Link can wear the Goron and Zora Tunics: equip them from the Equipment screen; the Goron Tunic keeps the heat off, the Zora Tunic lets him breathe underwater. For now he shows the adult's tunic, which does not fit him (spikes over his head and body): the look only. The logic does not count on it. Moves no item.",
}
# (settings the port marks experimental, the owner, 2026-12-07: their label says so, their help starts with it; and what
# replaces Willow Woods's "Not tried in play yet." at the help's end, when the port knows more)
EXPERIMENTAL = {
    "rando_entrances": "Little tried in play.",
    "rando_entrances_mix": None,
    "rando_boss_shuffle": "Known: you see the room's own boss for a moment before you are moved, and a room reached by "
                          "the Debug tab's Go there can send you out of the dungeon.",
}
# (changed since pre9 and not yet seen in play, the owner, 2026-12-07: experimental until they are)
UNTRIED = {"rando_free_scarecrow", "rando_master_sword", "rando_soil_bottle"}   # (the pedestal's item, a filled bottle: 25a7177d)
UNTRIED_SAYS = "Experimental: not yet tried in play. "
# (a sentence added at the end of a setting's help: a part of it that is experimental, the rest not)
NOTES = {
    "rando_open_door": "Experimental: the Song of Time choice is not yet tried in play.",
    "rando_shops": "Experimental: a shelf staying bought after a reload is not yet tried in play.",
}
EXPERIMENTAL_SAYS = "Experimental: not finished, a seed may break. "


def experimental(key, label, help_text):
    """a setting's label and help as the port shows them: EXPERIMENTAL's marked"""
    if key in NOTES:
        help_text = help_text + " " + NOTES[key]
    if key in UNTRIED:
        return label + " (experimental)", UNTRIED_SAYS + help_text.replace(" Not tried in play yet.", "")
    if key not in EXPERIMENTAL:
        return label, help_text
    tail = EXPERIMENTAL[key]
    if tail:
        help_text = help_text.replace("Not tried in play yet.", tail)
    return label + " (experimental)", EXPERIMENTAL_SAYS + help_text


STRING = re.compile(r'"((?:[^"\\]|\\.)*)"')

HEAD = '''#:schema https://longshot.magicbean.dev/schemas/mod.schema.json
# Written by tools/make_settings_mod.py from Willow Woods's settings table (gpu/vk/oot_rando.h): change it there.
id = "%s"
name = "Willow Woods: seed settings"
version = "0.1.0"
description = "The Willow Woods randomizer's settings, as in the Willow Woods launcher. They take effect when a new seed is made (Make a new seed), not in the game that is running."
license = "GPL-3.0-or-later"
api = "0.1"
multiplayer = "all"

[game]
builds = ["*"]

[[settings]]
id = "%s"
type = "text"
label = "Seed number"
help = "The seed's number, 0 to 2147483647. Empty: a new one each time a seed is made. The same number and settings make the same seed."
maxLength = 10
default = ""
'''


def unescape(text):
    """a C string's text"""
    return re.sub(r"\\(.)", lambda m: {"n": "\n", "t": "\t"}.get(m.group(1), m.group(1)), text)


def table(header):
    """the settings of OOT_RANDO_SETTINGS, in order: (ini key, label, help, [choices])"""
    start = header.index("#define OOT_RANDO_SETTINGS(X)")
    body = header[start:header.index("\n\n", start)].replace("\\\n", "\n")
    rows = []
    for part in body.split("X(")[1:]:
        strings = [unescape(s) for s in STRING.findall(part)]
        if len(strings) < 5:
            raise ValueError("a setting with fewer than two choices: %r" % part[:60])
        rows.append((strings[1], strings[0], strings[2], strings[3:]))
    return rows


def toml(text):
    """a TOML basic string: one line (the menu's help box wraps it), no control character"""
    text = " ".join(text.split())
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def cut(text, most):
    """text of at most `most` bytes, cut at a word"""
    if len(text.encode("utf-8")) <= most:
        return text
    while len(text.encode("utf-8")) > most - 3:
        text = text[:text.rindex(" ")]
    return text + "..."


def manifest(rows):
    offered = [r for r in rows if r[0] not in LEFT_OUT]   # (the ones left out take no place)
    if len(offered) + 1 > LIMIT:
        raise ValueError("%d settings and the seed: Longshot allows a mod %d" % (len(offered), LIMIT))
    out = [HEAD % (MOD_ID, SEED_ID)]
    for key, label, help_text, choices in rows:
        if key in LEFT_OUT:
            continue
        help_text = HELP.get(key, help_text)
        label, help_text = experimental(key, label, help_text)
        if not re.fullmatch(r"[a-z][a-z0-9_]{0,63}", key):
            raise ValueError("%s is not an id Longshot takes" % key)
        if len(set(choices)) != len(choices):
            raise ValueError("%s has a choice twice" % key)
        if choices == TOGGLE:
            out.append('\n[[settings]]\nid = "%s"\ntype = "toggle"\nlabel = %s\nhelp = %s\ndefault = false\n' % (
                key, toml(cut(label, 128)), toml(cut(help_text, 1024))))
            continue
        out.append('\n[[settings]]\nid = "%s"\ntype = "choice"\nlabel = %s\nhelp = %s\noptions = [%s]\ndefault = 0\n' % (
            key, toml(cut(label, 128)), toml(cut(help_text, 1024)), ", ".join(toml(cut(c, 128)) for c in choices)))
    for key, label, help_text in COLOUR_ROWS:
        out.append('\n[[settings]]\nid = "%s"\ntype = "choice"\nlabel = %s\nhelp = %s\noptions = [%s]\ndefault = 0\n' % (
            key, toml(label), toml(help_text + COLOUR_SAYS), ", ".join(toml(c) for c in COLOUR_NAMES)))
    return "".join(out)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("header")
    p.add_argument("out")
    a = p.parse_args()
    with open(a.header, encoding="utf-8") as f:
        rows = table(f.read())
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, "mod.toml")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(manifest(rows))
    print("wrote %s: %d settings and the seed's number" % (path, len(rows)))


if __name__ == "__main__":
    main()
