# @way2-check suite=rules needs=scene seconds=4 why="every item the world logic's conditions name is tried for the rules, or is on the list of what is held as given, with the reason that is safe"
"""The rules' tables come from the other randomizers' logic with every item HELD but the ones tried. What is held and not
tried never shows in a rule: so an adult's bean rides asked nothing (bug 713), red ice no Blue Fire (702) and the hot
rooms no tunic. This reads every condition of that world, with the helpers they call, and stops at an item that is
neither tried nor named here with why it may be left out.

    python -I -B mod/tools/check_always_held.py <tools/rando> <romfs, not read>
"""
import re
import sys

BEANS = "Magic Bean"
# What is held as given, and why no rule loses by it (or which rule of ours asks it instead).
HELD = {
    BEANS: "ours: BEAN_RIDES in logic/src/needs.ts asks a way to the bean seller (bug 713)",
    "Buy Blue Fire": "ours: red ice asks a bottle and a place to fill it (bug 702)",
    "Buy Bottle Bug": "ours: a Skulltula in bean soil asks a bottle (soil_need); bugs lie under rocks",
    "Buy Fish": "ours: Jabu-Jabu's door asks Ruto's Letter, which is a bottle once shown; the fish swim before it",
    "Buy Fairy's Spirit": "named only where one blow kills, which no setting of ours does",
    "Buy Goron Tunic": "ours: the Fire Temple and the castle's and Training Ground's hot rooms ask the tunic. OPEN: the crater's and Goron City's "
                       "own checks do not (heat takes health slowly; whether that is time enough nobody has tried)",
    "Buy Zora Tunic": "ours: the Water Temple asks the tunic. OPEN: the heart deep in Zora's Fountain (6f736fc80f7b0aca) and Gerudo Valley's "
                      "sunken chest (59b30a4094780bae, whose own rule names it) ask the Iron Boots alone",
    "Buy Deku Shield": "ours: Mido and the scrub brothers ask it by hand (bug 708); elsewhere one of many ways",
    "Buy Hylian Shield": "named only beside other ways to stop a scrub, and by jumps no setting of ours asks",
    "Buy Deku Nut (5)": "nuts are used up and drop from Deku Babas, grass and pots",
    "Buy Deku Nut (10)": "nuts are used up and drop from Deku Babas, grass and pots",
    "Bombs": "the condition means the helper of that name, which asks the Bomb Bag, and that is tried",
    "Bombchus (5)": "held only with the tried Bombchus (dungeon_logic.CHU_SOURCES)",
    "Bombchus (10)": "held only with the tried Bombchus (dungeon_logic.CHU_SOURCES)",
    "Bombchus (20)": "held only with the tried Bombchus (dungeon_logic.CHU_SOURCES)",
    "Buy Bombchu (5)": "held only with the tried Bombchus (dungeon_logic.CHU_SOURCES)",
    "Buy Bombchu (10)": "held only with the tried Bombchus (dungeon_logic.CHU_SOURCES)",
    "Buy Bombchu (20)": "held only with the tried Bombchus (dungeon_logic.CHU_SOURCES)",
    "Gold Skulltula Token": "ours: the House of Skulltula's gifts, the bridge and the Boss Key count tokens by hand",
    "Progressive Wallet": "ours: a price asks its wallet (WALLETS)",
    "Rutos Letter": "ours: the ways past King Zora ask the Letter (the tables' own letter marks)",
    "Bottle with Big Poe": "the Poe collector's ten Poes are no check of ours",
    "Skull Mask": "ours: the theatre's gifts ask the way to the mask shop, which lends the masks (mask_need)",
    "Mask of Truth": "ours: the theatre's gifts ask the way to the mask shop, which lends the masks (mask_need)",
    "Water Temple Clear": "ours: the Fire Arrows at the lake ask the Water Temple's boss by hand",
    "Weird Egg": "Malon's egg is in no shuffle here",
}
for step in ("Pocket Egg", "Pocket Cucco", "Cojiro", "Odd Mushroom", "Poachers Saw", "Broken Sword", "Prescription", "Eyeball Frog", "Eyedrops", "Claim Check"):
    HELD[step] = "the trade chain is in no shuffle here: whoever shuffles it writes its rules"


def named(rules, helpers, items):
    """The items a set of conditions names, through every helper they call: {item: where first}. rules: [(where, text)]."""
    word = lambda n: re.sub(r"\W", "", n.replace(" ", "_").replace("'", ""))
    by_word = {word(n): n for n in items}
    by_word["_oot_has_beans"] = BEANS   # (the engine's own word for beans)
    out, seen, todo = {}, set(), list(rules)
    while todo:
        where, text = todo.pop()
        if not isinstance(text, str):
            continue
        for w in set(re.findall(r"\w+", text)) | {word(q) for q in re.findall(r"'([^']*)'", text)}:
            if w in by_word:
                out.setdefault(by_word[w], where)
            if w in helpers and w not in seen:
                seen.add(w)
                todo.append(("helper " + w, helpers[w]))
    return out


def main(rando):
    sys.dont_write_bytecode = True
    sys.path.insert(0, rando)
    import dungeon_logic as D
    import overworld_logic as O
    # (the reading itself, on a made-up world: a helper's helper, a quoted name and the engine's word for beans)
    got = named([("a", "can_x and Bow"), ("b", "'Odd Thing'"), ("c", "_oot_has_beans")], {"can_x": "can_y", "can_y": "Hook"},
                ["Hook", "Bow", "Odd Thing", "Never Named", BEANS])
    assert got == {"Hook": "helper can_y", "Bow": "a", "Odd Thing": "b", BEANS: "c"}, got
    data, _settings, _pins = D.world()
    helpers = {k.split("(")[0]: v for k, v in data.helpers.items()}
    rules = [(r["region_name"] + " > " + k, v) for r in data.regions for part in ("locations", "exits", "events") for k, v in r.get(part, {}).items()]
    used = named(rules, helpers, data.item_table)
    held = {n for n in O.Over("open", "open", True, False).always if n in used}
    bad = ["%s (%s): held as given and nobody says why that is safe" % (n, used[n]) for n in sorted(held - set(HELD))]
    bad += ["%s: named as held, and no condition uses it held: take it off the list" % n for n in sorted(set(HELD) - held)]
    if len(rules) < 2000 or len(used) < 100:
        bad.append("only %d conditions and %d items read" % (len(rules), len(used)))
    if bad:
        raise SystemExit("check_always_held: FAIL\n  " + "\n  ".join(bad))
    print("check_always_held: ok, %d conditions name %d items; %d of them are held as given, each with its reason" % (len(rules), len(used), len(held)))


if __name__ == "__main__":
    main(sys.argv[1])
