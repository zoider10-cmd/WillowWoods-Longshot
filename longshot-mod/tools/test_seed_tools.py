"""Checks of the seed maker's own parts (tools/longshot_seed.py, tools/make_settings_mod.py), with no game and no
Longshot: python -I -B tools/test_seed_tools.py
"""
import json
import os
import sys
import tempfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import longshot_seed  # noqa: E402
import make_settings_mod  # noqa: E402
import make_start_mod  # noqa: E402

HEADER = '''
#define OOT_RANDO_SETTINGS(X) \\
    X(CHESTS, "Chests", "rando_chests", \\
      "Which chests. \\"All\\" is every chest.", \\
      "Off", "Overworld", "Dungeons", "All") \\
    X(QUESTS, "Quest rewards", "rando_quests", \\
      "What some characters give.", \\
      "Off", "On")

'''


def test_table():
    rows = make_settings_mod.table(HEADER)
    assert rows == [("rando_chests", "Chests", 'Which chests. "All" is every chest.', ["Off", "Overworld", "Dungeons", "All"]),
                    ("rando_quests", "Quest rewards", "What some characters give.", ["Off", "On"])], rows
    text = make_settings_mod.manifest(rows)
    assert text.count("[[settings]]") == 3 + len(make_settings_mod.COLOUR_ROWS), "the two settings, the seed's number and the colours"
    quests = text[text.index('id = "rando_quests"'):text.index('id = "cosmetic_')]
    assert 'id = "rando_chests"' in text and 'options = ["Off", "Overworld", "Dungeons", "All"]' in text
    assert 'help = "Which chests. \\"All\\" is every chest."' in text, text
    assert 'type = "toggle"' in quests and "default = false" in quests and "options" not in quests, "Off and On: a tick box"
    try:
        make_settings_mod.manifest(rows * 40)
    except ValueError:
        pass
    else:
        raise AssertionError("more settings than Longshot allows a mod were written")



def test_experimental_settings():
    # (the owner, 2026-12-07: Dungeon entrances and Boss shuffle are experimental, and say so wherever they are named)
    rows = [("rando_boss_shuffle", "Boss shuffle", "Bosses move. Not tried in play yet.", ["Off", "On"]),
            ("rando_entrances", "Dungeon entrances", "Doors move. Not tried in play yet.", ["Off", "Both"]),
            ("rando_quests", "Quest rewards", "What some characters give.", ["Off", "On"])]
    text = make_settings_mod.manifest(rows)
    for key in ("rando_boss_shuffle", "rando_entrances", "rando_entrances_mix"):
        assert key in make_settings_mod.EXPERIMENTAL
    assert "rando_soil_bottle" in make_settings_mod.UNTRIED
    assert not {"rando_free_scarecrow", "rando_master_sword"} & make_settings_mod.UNTRIED, "seen in the game (scenarios)"
    bottle = make_settings_mod.manifest([("rando_soil_bottle", "Soil Skulltulas without bugs", "A bottle is enough.", ["Off", "On"])])
    assert 'label = "Soil Skulltulas without bugs (experimental)"' in bottle and 'help = "Experimental: not yet tried in play. A' in bottle, bottle
    song = make_settings_mod.manifest([("rando_free_scarecrow", "Free Scarecrow's Song", "Known from the start.", ["Off", "On"])])
    assert "label = \"Free Scarecrow's Song\"" in song and "Experimental" not in song, song
    door = make_settings_mod.manifest([("rando_open_door", "Open Door of Time", "Open or by the song.", ["Off", "On", "With the Song of Time"])])
    assert 'label = "Open Door of Time"' in door and "the Song of Time choice is not yet tried in play." in door, door
    assert 'label = "Boss shuffle (experimental)"' in text and 'label = "Dungeon entrances (experimental)"' in text, text
    assert 'help = "Experimental: not finished, a seed may break. Bosses move. Known:' in text, text
    assert "Not tried in play yet" not in text, "the port's own words at the end"
    assert 'label = "Quest rewards"' in text and 'help = "What some characters give."' in text, "the others as they were"
    import seed_builder
    assert {"rando_entrances", "rando_entrances_mix", "rando_boss_shuffle"} <= set(dict((t, k) for t, _, k in seed_builder.SECTIONS)["Experimental"]),         "in the seed builder's Experimental section"



def test_profile_window_whole():
    # (the owner, 2026-12-07, pre10's package: the profile window showed the list alone, no Browse... and no buttons.
    #  Looks.title_bar sets the window's size to redraw a dark title bar; called before the rest was packed, the window
    #  kept the list's size. It must come after the last part of the window)
    import inspect
    import seed_builder
    src = inspect.getsource(seed_builder.ask_profile)
    assert "looks.title_bar(win)" in src and src.index("looks.title_bar(win)") > src.index('text="Browse..."'),         "the title bar redrawn after the buttons are in the window"
    grow = src[src.index("def browse"):]
    assert grow.index('win.geometry("")') > grow.index("box.configure(height="), "the window grows with the list Browse... fills"


def test_lines():
    lines = longshot_seed.lines_of([{"id": "rando_chests", "value": 3}, {"id": "rando_seed", "value": " 42 "},
                                    {"id": "rando_quests", "value": True}, {"id": "rando_magic", "value": False},
                                    {"id": "rando_x", "value": None}])
    assert lines == {"rando_chests": "3", "rando_seed": "42", "rando_quests": "1", "rando_magic": "0", "rando_x": ""}, lines


def test_merged():
    old = "rando_on=0\nrando_chests=1\nrando_start_items=KS,SL\nvsync=1\n"
    text = longshot_seed.merged(old, {"rando_chests": "3", "rando_quests": "1"})
    assert text == "rando_on=1\nrando_chests=3\nrando_start_items=KS,SL\nvsync=1\nrando_quests=1\n", text
    assert longshot_seed.merged("", {"rando_chests": "3"}) == "rando_chests=3\nrando_on=1\n"


def test_set_mods():
    profile = {"mods": [{"id": "local/willow-woods-seed-old", "path": "mods/x", "on": True},
                        {"id": "willowwoods/willow-woods", "path": "mods/willow-woods", "on": False, "granted": ["storage"]},
                        {"id": "other/mod", "path": "mods/other", "on": True}]}
    have = {"willow-woods", "willow-woods-wheel", "willow-woods-boots"}
    mods = longshot_seed.set_mods(profile, False, have)["mods"]
    by = {m["id"]: m for m in mods}
    assert mods[0] == {"id": "willowwoods/seed", "path": "mods/willow-woods-seed", "on": True}
    assert "local/willow-woods-seed-old" not in by, "a Willow Woods seed of before is taken out of the list"
    assert by["willowwoods/willow-woods"]["on"] is True and by["willowwoods/willow-woods"]["granted"] == ["storage"]
    assert by["other/mod"]["on"] is True, "another mod is left"
    assert by["willowwoods/wheel-fix"]["on"] is True
    clock = {m["id"]: m for m in longshot_seed.set_mods(profile, False, have | {"willow-woods-clock"})["mods"]}
    assert clock["willowwoods/day-clock"]["on"] is True, "the day's 15:00 fix: always on, as the wheel's"
    assert by["willowwoods/child-boots"]["on"] is False, "the boots' patch with Either age's items alone"
    assert "willowwoods/seed-settings" not in by, "a mod the profile has no folder of is not listed"
    assert {m["id"]: m for m in longshot_seed.set_mods(profile, True, have)["mods"]}["willowwoods/child-boots"]["on"] is True
    have_crawl = have | {"willow-woods-crawl"}
    crawl = lambda setting: {m["id"]: m for m in longshot_seed.set_mods(profile, None, have_crawl, setting)["mods"]}["willowwoods/fast-crawl"]["on"]
    assert crawl(True) is True and crawl(False) is False, "the crawl's mod on with Link crawls faster alone"
    assert crawl(None) is False, "no setting known: a mod not listed before starts off"
    song = lambda setting: {m["id"]: m for m in longshot_seed.set_mods(profile, None, have | {"willow-woods-scarecrow"}, None, setting)["mods"]}["willowwoods/free-scarecrow"]["on"]
    assert song(True) is True and song(False) is False and song(None) is False, "the song's mod on with Free Scarecrow's Song alone"
    have_tunics = have | {"willow-woods-tunics"}
    tun = lambda items, setting: {m["id"]: m["on"] for m in longshot_seed.set_mods(profile, items, have_tunics, tunics=setting)["mods"]}
    assert tun(True, True) == tun(False, True) and tun(True, True)["willowwoods/child-tunics"] is True
    assert tun(True, True)["willowwoods/child-boots"] is False, "the tunics' patch holds the boots': the boots' mod off beside it"
    assert tun(True, False)["willowwoods/child-boots"] is True and tun(True, False)["willowwoods/child-tunics"] is False
    assert "willow-woods-tunics" in longshot_seed.PATCH_MODS and "willow-woods-boots" in longshot_seed.PATCH_MODS
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        assert longshot_seed.scarecrow_free(d) is False
        open(os.path.join(d, "scarecrow_free.txt"), "w").close()
        assert longshot_seed.scarecrow_free(d) is True
    assert longshot_seed.scarecrow_free(os.path.join(d, "gone")) is None
    pots_on = lambda setting: {m["id"]: m for m in longshot_seed.set_mods(profile, None, have | {"willow-woods-pots"}, None, None, setting)["mods"]}["willowwoods/pots-return"]["on"]
    assert pots_on(True) is True and pots_on(False) is False, "the pots' mod on for a seed with pots"
    with tempfile.TemporaryDirectory() as d:
        seed, mod = os.path.join(d, "seed"), os.path.join(d, "willow-woods-pots")
        os.makedirs(seed)
        os.makedirs(mod)
        with open(os.path.join(seed, "checks.txt"), "w", encoding="utf-8") as f:
            f.write("# head\nKakariko Village|Pot #17|KakarikoVillage|A|1 2 3|-|c2924ed4052c6496|Item_Token_Gold\n"
                    "Market|Pot #29|Market|C|1 2 3|-|b8084eb27380ee0e|Item_Scale_Gold\nMarket|A chest|Market|C|1 2 3|-|00000000000000a1|X\n")
        with open(os.path.join(seed, "pot_looks.txt"), "w", encoding="utf-8") as f:
            f.write("# head\nObj_PotR403|c2924ed4052c6496|Obj_Pot_A_08|\nObj_PotR383|b8084eb27380ee0e|Obj_Pot_A_08|\n")
        assert longshot_seed.write_pots(mod, seed) is True
        import json
        with open(os.path.join(mod, "data", "pots.json"), encoding="utf-8") as f:
            assert json.load(f) == {"KakarikoVillage": ["c2924ed4052c6496"], "Market": ["b8084eb27380ee0e"]}
        assert longshot_seed.write_pots(os.path.join(d, "none"), seed) is None, "no such mod in the profile"


def test_start_items():
    launcher = """class Other { }
class StartItemsForm : Form {
    internal static readonly string[][] Items = {
        new[] { "KS", "Kokiri Sword" }, new[] { "SL", "Fairy Slingshot" },
        new[] { "ZL", "Zelda's Lullaby" } };
    new[] { "XX", "not an item" }
"""
    rows = make_start_mod.items(launcher)
    assert rows == [("KS", "Kokiri Sword"), ("SL", "Fairy Slingshot"), ("ZL", "Zelda's Lullaby")], rows
    text = make_start_mod.manifest(rows)
    assert text.count("[[settings]]") == 3 and 'id = "start_ks"' in text and "label = \"Zelda's Lullaby\"" in text, text
    picked = [{"id": "start_ks", "value": True}, {"id": "start_sl", "value": False}, {"id": "start_zl", "value": True},
              {"id": "other", "value": True}]
    assert longshot_seed.start_codes(picked) == "KS,ZL", "the ticked ones, in the page's order"
    assert longshot_seed.start_codes([]) == ""


def test_settings_changed():
    made = {"rando_on": "1", "rando_seed": "42", "rando_chests": "3", "rando_start_items": "KS,SL", "vsync": "1"}
    same = {"rando_chests": "3", "rando_quests": "0", "rando_start_items": "KS,SL"}
    assert not longshot_seed.settings_changed(made, same, ""), "a setting the file lacks is at 0; no seed typed: the seed kept"
    assert not longshot_seed.settings_changed(made, same, "42"), "the seed's own number typed"
    assert longshot_seed.settings_changed(made, same, "43"), "another seed number typed"
    assert longshot_seed.settings_changed(made, dict(same, rando_quests="1"), ""), "a setting changed"
    assert longshot_seed.settings_changed(made, dict(same, rando_start_items="KS,SL,DS"), ""), "a starting item ticked"
    assert not longshot_seed.settings_changed(made, dict(same, rando_start_items="SL,KS"), ""), "the same items in another order"
    assert longshot_seed.settings_changed({}, {"rando_start_items": "KS"}, "") and not longshot_seed.settings_changed({}, {"rando_start_items": ""}, "")


def test_seed_files():
    import json
    import seed_to_mod
    check = lambda n: {"area": "Kokiri Forest", "name": "A chest number %d" % n, "id": "%016x" % n, "folder": "KokiriForest",
                       "ages": "CA", "at": [1.5, 2.5, 3.5], "face": [1.5, 2.5, 3.5], "rule": "KS,SL/BB"}
    small = {"seed": "1", "startItems": [], "flags": {}, "checks": [check(n) for n in range(100)]}
    files = seed_to_mod.seed_files(small)
    assert list(files) == ["seed.json"] and json.loads(files["seed.json"]) == small, "a small seed is one file"
    assert "\n " not in files["seed.json"], "written without spaces: Longshot reads a file of 262144 bytes at most"
    big = dict(small, checks=[check(n) for n in range(1203)])
    files = seed_to_mod.seed_files(big)
    assert sorted(files) == ["checks-0.json", "checks-1.json", "checks-2.json", "seed.json"], sorted(files)
    head = json.loads(files["seed.json"])
    assert head["checkParts"] == 3 and head["checks"] == [] and head["seed"] == "1"
    joined = [c for n in range(3) for c in json.loads(files["checks-%d.json" % n])]
    assert joined == big["checks"], "the parts joined in their order are the checks"
    assert max(len(text.encode("utf-8")) for text in files.values()) < 262144, "each file is one Longshot reads"


def test_seed_past_longshots_limits_is_refused():
    """a seed whose data Longshot could not read is stopped as it is written, the earlier seed left as it was (the
    owner's seed of 864 checks, 2026-12-06: a file past 262144 bytes, and the mod had no seed at all)"""
    import seed_to_mod
    fine = {"seed": "1", "startItems": [], "flags": {}, "checks": [], "skips": {"KokiriForest": ["a"] * 64}}
    assert seed_to_mod.over_limits(fine) == []
    long_skips = dict(fine, skips={"Market": ["e%d" % n for n in range(65)]})
    assert seed_to_mod.over_limits(long_skips) == ["skips Market: 65 events, past the 64 a map's list holds"]
    huge = dict(fine, hints=["x" * 300000])
    over = seed_to_mod.over_limits(huge)
    assert len(over) == 1 and over[0].startswith("seed.json: ") and "past the 262144" in over[0], over
    with tempfile.TemporaryDirectory() as mod:
        seed_to_mod.write_seed(mod, fine)
        try:
            seed_to_mod.write_seed(mod, huge)
        except SystemExit as e:
            assert "past Longshot's limits" in str(e), e
        else:
            raise AssertionError("a seed past the limits is refused")
        assert seed_to_mod.read_mod_data(mod) == fine, "the earlier seed is left as it was"


def test_skip_parents():
    import skip_table
    names = {"Dm_Kokiri_0070", "Dm_Kokiri_0075", "Dm_Kokiri_0000", "Dm_SY_Treasurebox", "KokiriForest_Meet_DekuTree_MeetDekuTree_01"}
    parents = {"KokiriForest_Meet_DekuTree_MeetDekuTree_01": ["Dm_Kokiri_0070", "Dm_Kokiri_0075"],
               "Common_Dungeon_OpenDoor": ["Dm_Kokiri_0070"], "Dm_SY_BancChangeArrive_X": ["Dm_Kokiri_0075"],
               "Opening": ["Dm_Kokiri_0000"]}
    out, _unplaced, _cut = skip_table.table(names, parents)
    assert out["KokiriForest"] == ["Dm_Kokiri_0070"], "the meeting is played (PLAYED), the others are no parents to list: %r" % out["KokiriForest"]
    assert skip_table.table(names)[0]["KokiriForest"] == ["Dm_Kokiri_0070"], "without the parents: the cutscenes alone"
    names2 = {"Dm_Kokiri_0060", "Dm_Kokiri_0065", "KokiriForest_X"}
    assert skip_table.table(names2, {"KokiriForest_X": ["Dm_Kokiri_0060", "Dm_Kokiri_0065"]})[0]["KokiriForest"] ==         ["Dm_Kokiri_0060", "KokiriForest_X", "Dm_Kokiri_0065"], "a parent is listed right after its first skipped cutscene"


def test_skip_plays_deku_meeting():
    """the Deku Tree's meeting is played, its mouth's cutscene too: skipped, its quest steps and flag never came and the
    game asked for it again at each walk past, a fade out and in (the owner, 2026-12-08); its talk is left to the seed
    maker (SCENE_VOICED)"""
    import skip_table
    names = {"Dm_Kokiri_0070", "Dm_Kokiri_0075", "KokiriForest_Meet_DekuTree_MeetDekuTree_01"}
    parents = {"KokiriForest_Meet_DekuTree_MeetDekuTree_01": ["Dm_Kokiri_0070", "Dm_Kokiri_0075"]}
    out = skip_table.table(names, parents)[0]["KokiriForest"]
    assert "KokiriForest_Meet_DekuTree_MeetDekuTree_01" not in out and "Dm_Kokiri_0075" not in out, out


def test_skip_plays_cavern_rock():
    """Dodongo's Cavern's rock breaks only once its event has played (its logic waits for the event): the event and its
    scene are played, not skipped (bug 256: skipped, a bomb flower never broke it)"""
    import skip_table
    names = {"Dm_DeathMtTrail_0010", "Dm_DeathMtTrail_0020", "Get_StoneOfFire_DodongoCavernOpne"}
    parents = {"Get_StoneOfFire_DodongoCavernOpne": ["Dm_DeathMtTrail_0010"]}
    out = skip_table.table(names, parents)[0]["DeathMountainTrail"]
    assert "Dm_DeathMtTrail_0010" not in out and "Get_StoneOfFire_DodongoCavernOpne" not in out, out
    assert "Dm_DeathMtTrail_0020" in out, "the trail's other scenes are skipped as before: %r" % out


def test_skip_plays_goron_city_intro():
    """walking into Goron City from Death Mountain Trail the map waits for its first-arrival intro: the event and its
    scene are played, not skipped (bug 271: skipped, the game asked for it on every frame and hung)"""
    import skip_table
    names = {"Dm_Goron_0000", "Dm_Goron_0010", "GoronCity_InitDemo_Arrive"}
    parents = {"GoronCity_InitDemo_Arrive": ["Dm_Goron_0000"]}
    out = skip_table.table(names, parents)[0]["GoronCity"]
    assert "Dm_Goron_0000" not in out and "GoronCity_InitDemo_Arrive" not in out, out
    assert "Dm_Goron_0010" in out, "Goron City's other scenes are skipped as before: %r" % out


def test_skip_keeps_gifts():
    """a scene that hands over an item is never skipped, nor the event that plays it: Longshot's skip ends the event
    before its steps, so Saria's Fairy Ocarina was never given and her goodbye started again at each crossing of the
    bridge, sending Link back out to Hyrule Field (a player's report on pre9, 2026-12-07)"""
    import skip_table
    names = {"Dm_Kokiri_0155", "Dm_Kokiri_0070", "KokiriForest_ArriveLostWood", "KokiriForest_Meet_DekuTree_MeetDekuTree_01"}
    parents = {"KokiriForest_ArriveLostWood": ["Dm_Kokiri_0155"], "KokiriForest_Meet_DekuTree_MeetDekuTree_01": ["Dm_Kokiri_0070"]}
    out = skip_table.table(names, parents, gives={"Dm_Kokiri_0155"})[0]["KokiriForest"]
    assert "Dm_Kokiri_0155" not in out and "KokiriForest_ArriveLostWood" not in out, out
    assert out == ["Dm_Kokiri_0070"], "the others are skipped as before (the meeting is PLAYED): %r" % out
    # (what gives: a pouch add, or the game's two gift calls, reached from the event's entry, its sub-flows followed)
    assert skip_table.gives_in(["EventTriggerAddOrRemovePouchContent"]) and skip_table.gives_in(["SUB GetPouchContent"])
    assert skip_table.gives_in(["SUB Dm_SY_GetInEvent"]) and not skip_table.gives_in(["EventPlayAS", "SUB Common_Camera_Pln"])


def test_first_run_lists_no_seed():
    profile = {"mods": [{"id": "willowwoods/child-boots", "path": "mods/willow-woods-boots", "on": True},
                        {"id": "local/willow-woods-seed-old", "path": "mods/x", "on": True}]}
    have = {"willow-woods", "willow-woods-boots", "willow-woods-settings", "willow-woods-start"}
    by = {m["id"]: m for m in longshot_seed.set_mods(profile, None, have)["mods"]}
    assert "willowwoods/seed" not in by, "no seed is made yet: its mod is not listed"
    assert by["local/willow-woods-seed-old"]["on"] is True, "and another seed is left as it is"
    assert by["willowwoods/child-boots"]["on"] is True, "the boots' patch left as it was"
    assert "willowwoods/seed-settings" not in by and "willowwoods/start-items" not in by, "the pages are mods no more"


def test_settings_home():
    """the seed builder's values kept in the profile (picked.json); a profile from before: the pages' values taken over
    once (here none: no Longshot), their entries and folders taken out, the old seed renamed and its neighbours moved"""
    import json
    import tempfile
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # (longshot-mod: the pages' mod.toml files)
    with tempfile.TemporaryDirectory() as profile:
        mods = os.path.join(profile, "mods")
        for folder in ("willow-woods", "willow-woods-settings", "willow-woods-start", "willow-woods-seed",
                       "willow-woods-seed.previous", "willow-woods-seed-items", "my-own-mod"):
            os.makedirs(os.path.join(mods, folder))
        open(os.path.join(mods, "willow-woods-seed", "rando_stamp.txt"), "w").close()
        os.makedirs(os.path.join(profile, "willow-woods-seed-maker"))
        with open(os.path.join(profile, "willow-woods-seed-maker", "hookshot_options.ini"), "w") as f:
            f.write("rando_on=1\nrando_seed=123\n")
        os.makedirs(os.path.join(profile, "saves", "slot_00"))
        open(os.path.join(profile, "saves", "slot_00", "a.sav"), "w").close()
        listed = [{"id": "local/willow-woods-seed", "path": "mods/willow-woods-seed", "on": True},
                  {"id": "local/willow-woods-seed-items", "path": "mods/willow-woods-seed-items", "on": False},
                  {"id": "willowwoods/willow-woods", "path": "mods/willow-woods", "on": True, "granted": ["storage"]},
                  {"id": "willowwoods/seed-settings", "path": "mods/willow-woods-settings", "on": True},
                  {"id": "willowwoods/start-items", "path": "mods/willow-woods-start", "on": True},
                  {"id": "me/my-own-mod", "path": "mods/my-own-mod", "on": True}]
        with open(os.path.join(profile, "profile.json"), "w", encoding="utf-8") as f:
            json.dump({"v": 1, "name": "P", "mods": listed}, f)
        kept = longshot_seed.settings_home(profile, None, here)
        assert kept["settings"]["rando_chests"] == 0 and kept["start"]["start_ks"] is False, "the pages' defaults"
        with open(os.path.join(profile, "profile.json"), encoding="utf-8") as f:
            now = json.load(f)
        assert [m["id"] for m in now["mods"]] == ["willowwoods/seed", "willowwoods/willow-woods", "me/my-own-mod"], now["mods"]
        assert now["mods"][1]["granted"] == ["storage"] and now["name"] == "P"
        assert sorted(os.listdir(mods)) == ["my-own-mod", "willow-woods", "willow-woods-seed"], os.listdir(mods)
        with open(os.path.join(mods, "willow-woods-seed", "mod.toml"), encoding="utf-8") as f:
            text = f.read()
        assert 'id = "willowwoods/seed"' in text and 'name = "Willow Woods: seed 123"' in text, text
        assert os.path.isdir(os.path.join(profile, "willow-woods-seed-maker", "previous-seed")), "the seed before, out of the list"
        assert os.listdir(os.path.join(profile, "saves", "slot_00")) == ["a.sav"], "saves untouched"
        longshot_seed.save_picked(profile, {"settings": {"rando_chests": 3}, "start": {"start_ks": True}})
        assert longshot_seed.menu_settings(None, profile, here) == {"rando_chests": "3", "rando_start_items": "KS"}
        assert longshot_seed.retire_pages(profile) == [], "done once: nothing more to take out"


def test_play_with_nothing_picked():
    """Play on a profile with nothing picked yet (Chests Off) starts no game: it would be the game unshuffled, and
    Play's window closes with the words (2026-12-07, pre4's first-player test). The seed builder is opened instead"""
    import json
    import tempfile
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    started = []
    saved = longshot_seed.play, longshot_seed.open_builder, longshot_seed.game_running
    longshot_seed.play = lambda a: started.append("game")
    longshot_seed.open_builder = lambda: started.append("seed builder")
    longshot_seed.game_running = lambda: False
    try:
        with tempfile.TemporaryDirectory() as profile:
            with open(os.path.join(profile, "profile.json"), "w", encoding="utf-8") as f:
                json.dump({"v": 1, "name": "P", "mods": []}, f)
            longshot_seed.main(["--profile", profile, "--mods", here, "--longshot", "L.exe", "--menu-settings",
                                "--if-changed", "--play"])
    finally:
        longshot_seed.play, longshot_seed.open_builder, longshot_seed.game_running = saved
    assert started == ["seed builder"], "no game started, the seed builder opened: %s" % started


def test_licences_missing():
    """an upscaler whose licence the profile never accepted: Play says to accept it in Longshot's launcher, and starts no
    game (its build would stop: the second PC, 2026-12-07)"""
    import json
    import tempfile
    with tempfile.TemporaryDirectory() as profile:
        def write(d):
            with open(os.path.join(profile, "profile.json"), "w", encoding="utf-8") as f:
                json.dump(d, f)
        write({"upscalers": ["dlss"], "licenses": {"amd": "x"}})
        assert longshot_seed.licences_missing(profile) == ["NVIDIA"]
        write({"upscalers": ["fsr4"], "licenses": {"amd": "x"}})
        assert longshot_seed.licences_missing(profile) == []
        write({"name": "no upscalers named"})
        assert longshot_seed.licences_missing(profile) == []
        write({"upscalers": ["dlss", "xess"], "licenses": {"nvidia": "y"}})
        assert longshot_seed.licences_missing(profile) == ["Intel"]
        write({"upscalers": ["dlss"]})
        started = []
        saved = longshot_seed.subprocess.Popen
        longshot_seed.subprocess.Popen = lambda cmd, *a, **k: started.append(cmd)
        try:
            class A: play, longshot = True, "L.exe"
            A.profile = profile
            try:
                longshot_seed.play(A)
                raise AssertionError("no game started without the licence")
            except SystemExit as e:
                assert "NVIDIA" in str(e) and "launcher" in str(e), e
        finally:
            longshot_seed.subprocess.Popen = saved
        assert started == []


def test_seed_maker_here():
    assert os.path.isfile(os.path.join(longshot_seed.RANDO, "rando_seed.py")), "this repository's own seed maker: %s" % longshot_seed.RANDO
    import rando_seed_probe  # noqa: F401  (a module of the test: the seed maker's starting items as this port has them)


def test_update_check():
    """the seed builder's Update button: which release is offered (test releases only to a test release's package), the
    download checked against GitHub's sha256, the zip unpacked beside the package with the profile picked, nothing
    written outside its own folder"""
    import hashlib
    import tempfile
    import zipfile
    import update_check as u
    assert u.version_key("v0.1.0-pre4") < u.version_key("v0.1.0-pre10") < u.version_key("v0.1.0") < u.version_key("v0.2.0-pre1")
    assert u.version_key("nightly") is None
    zip_asset = lambda tag: {"name": "WillowWoodsForLongshot-%s.zip" % tag, "size": 1, "browser_download_url": "x"}
    rel = lambda tag, pre: {"tag_name": tag, "prerelease": pre, "draft": False, "assets": [zip_asset(tag)]}
    out = [rel("v0.1.0-pre3", True), rel("v0.1.0-pre5", True), rel("v0.1.0", False), rel("v0.2.0-pre1", True),
           dict(rel("v0.3.0", False), draft=True), dict(rel("v0.2.5", False), assets=[])]
    assert u.newest(out, "v0.1.0-pre4")["tag_name"] == "v0.2.0-pre1", "a test release's package: the newest of all"
    assert u.newest(out, "v0.1.0") is None, "a full release's package: only newer full releases (none here: v0.3.0 is a draft, v0.2.5 has no zip)"
    assert u.newest(out, "v0.2.0-pre1") is None and u.newest(out, None) is None
    with tempfile.TemporaryDirectory() as parent:
        root = os.path.join(parent, "WillowWoodsForLongshot")
        os.makedirs(root)
        with open(os.path.join(root, "VERSION.txt"), "w", encoding="utf-8") as f:
            f.write("Willow Woods for Longshot\nthe mods and tools: abc\nrelease: v0.1.0-pre5\n")
        assert u.current_release(root) == "v0.1.0-pre5"
        with open(os.path.join(root, "willow-woods.json"), "w", encoding="utf-8") as f:
            f.write('{"profile": "P"}')
        made = os.path.join(parent, "made.zip")
        with zipfile.ZipFile(made, "w") as z:
            z.writestr("WillowWoodsForLongshot/Seed builder.bat", "@echo off\n")
            z.writestr("WillowWoodsForLongshot/tools/x.py", "")
        new = u.unpack(made, parent, "v0.2.0-pre1", root)
        assert new == os.path.join(parent, "WillowWoodsForLongshot-v0.2.0-pre1")
        assert os.path.isfile(os.path.join(new, "tools", "x.py"))
        with open(os.path.join(new, "willow-woods.json"), encoding="utf-8") as f:
            assert f.read() == '{"profile": "P"}', "the profile picked goes with it"
        assert sorted(os.listdir(parent)) == ["WillowWoodsForLongshot", "WillowWoodsForLongshot-v0.2.0-pre1", "made.zip"],             "nothing left behind: %s" % os.listdir(parent)
        assert u.unpack(made, parent, "v0.2.0-pre1", root) == new, "unpacked already: used as it is"
        bad = os.path.join(parent, "bad.zip")
        with zipfile.ZipFile(bad, "w") as z:
            z.writestr("WillowWoodsForLongshot/../escape.txt", "")
        try:
            u.unpack(bad, parent, "v9.0.0", root)
            raise AssertionError("a zip with a path out of its folder is refused")
        except ValueError:
            pass
        assert not os.path.exists(os.path.join(parent, "escape.txt"))
        assert not os.path.exists(os.path.join(parent, "WillowWoodsForLongshot-v9.0.0"))
        # (the download: its sha256 compared with GitHub's; a file served by urlopen from a local file: URL)
        body = b"zip bytes"
        src = os.path.join(parent, "served.bin")
        with open(src, "wb") as f:
            f.write(body)
        import pathlib
        url = pathlib.Path(src).as_uri()
        good = {"browser_download_url": url, "size": len(body), "digest": "sha256:" + hashlib.sha256(body).hexdigest()}
        u.download(good, os.path.join(parent, "got.bin"))
        try:
            u.download(dict(good, digest="sha256:" + "0" * 64), os.path.join(parent, "got2.bin"))
            raise AssertionError("a download whose sha256 differs is refused")
        except ValueError:
            pass


def test_play():
    import longshot_play
    kept = {"longshot": "L.exe", "profile": "P"}
    play = longshot_play.seed_args(kept, False, "R")
    assert play[:2] == ["--profile", "P"] and "--menu-settings" in play and play[-2:] == ["--if-changed", "--play"], play
    new = longshot_play.seed_args(kept, True, "R")
    assert "--if-changed" not in new and "--play" not in new and "--menu-settings" in new, "a new seed whatever the settings"
    assert new[new.index("--rando") + 1] == os.path.join("R", "rando") and new[new.index("--mods") + 1] == os.path.join("R", "mods")
    found = [("Main", "A"), ("Willow Woods", "B")]
    answers = iter(["9", "x", "2"])
    said = []
    assert longshot_play.choose(found, ask=lambda _q: next(answers), say=said.append) == "B", "a wrong answer asks again"
    assert any("not one of the numbers" in line for line in said)
    assert longshot_play.choose(found, ask=lambda _q: "", say=said.append) is None, "an empty answer stops"
    import json
    import tempfile
    with tempfile.TemporaryDirectory() as data:
        profile = os.path.join(data, "profiles", "p")
        os.makedirs(profile)
        for version in ("old", "new"):
            os.makedirs(os.path.join(data, "versions", version))
            open(os.path.join(data, "versions", version, "Longshot.exe"), "wb").close()
        with open(os.path.join(profile, "profile.json"), "w", encoding="utf-8") as f:
            json.dump({"version": "new"}, f)
        assert longshot_play.profile_longshot(data, profile) == os.path.join(data, "versions", "new", "Longshot.exe"), \
            "the version the profile plays, not one an update left"
        with open(os.path.join(profile, "profile.json"), "w", encoding="utf-8") as f:
            json.dump({"version": "gone"}, f)
        assert longshot_play.profile_longshot(data, profile) is None and longshot_play.profile_longshot(None, profile) is None
        # (a profile with saves of its own, Willow Woods never added: asked about; yes uses it, else the list again)
        assert not longshot_play.saves_at_risk(profile), "no saves"
        os.makedirs(os.path.join(profile, "saves", "slot"))
        assert not longshot_play.saves_at_risk(profile), "an empty saves folder"
        open(os.path.join(profile, "saves", "slot", "progress.sav"), "wb").close()
        assert longshot_play.saves_at_risk(profile), "the player's saves"
        found = [("Mine", profile)]
        said = []
        answers = iter(["1", "no", "1", "yes"])
        assert longshot_play.choose(found, ask=lambda _q: next(answers), say=said.append) == profile
        assert sum("already has saves" in line for line in said) == 2, said
        os.makedirs(os.path.join(profile, "willow-woods-seed-maker"))
        assert not longshot_play.saves_at_risk(profile), "Willow Woods's own profile: its saves are the randomizer's"
    with tempfile.TemporaryDirectory() as folder:   # (profile.json: only "mods" changed, written whole)
        path = os.path.join(folder, "profile.json")
        mine = {"v": 1, "name": "Mine", "game": "g.nup", "licenses": {"amd": "x"}, "mods_recorded": 1,
                "mods": [{"id": "someone/other", "path": "mods/other", "on": True, "granted": ["state.read"]},
                         {"id": "willowwoods/willow-woods", "path": "mods/willow-woods", "on": True, "granted": ["storage"]}]}
        with open(path, "w", encoding="utf-8") as f:
            json.dump(mine, f)
        os.makedirs(os.path.join(folder, "mods", "willow-woods"))
        longshot_seed.list_mods(path, os.path.join(folder, "mods"), True)
        with open(path, encoding="utf-8") as f:
            now = json.load(f)
        assert {k: v for k, v in now.items() if k != "mods"} == {k: v for k, v in mine.items() if k != "mods"}, "Longshot's keys kept"
        assert mine["mods"][0] in now["mods"] and mine["mods"][1] in now["mods"], "another mod and the grants kept"
        assert sorted(os.listdir(folder)) == ["mods", "profile.json", "profile.json.before-seed"], "no half-written file left"


def test_open_flags():
    assert longshot_seed.open_flags({"rando_open_door": "1", "rando_open_deku": "0"}) == (True, False, False)
    assert longshot_seed.open_flags({"rando_open_door": "2", "rando_open_forest": "1"}) == (False, False, True), \
        "the Door of Time by the Song of Time is not open from the start"


def test_seed_flags_scarecrow():
    # (the owner, 2026-12-07: Free Scarecrow's Song on, and the song not in Link's songs: the song's mod writes the notes
    #  but sets its "got" flags only when its check of the game's Bools passes, and it never did in the test copy. The
    #  Willow Woods mod sets the seed's flags with the game's own setter: the two named ones go there)
    import seed_to_mod
    with tempfile.TemporaryDirectory() as d:
        assert longshot_seed.seed_flags({"rando_open_forest": "1"}, d) == {name: 0 for name in seed_to_mod.OPEN_FOREST}
        open(os.path.join(d, "scarecrow_free.txt"), "w").close()
        got = longshot_seed.seed_flags({}, d)
        assert got == {"IsGet.Item_Melody_ScarecrowSong": 1, "HavePlayedGetEvent.Item_Melody_ScarecrowSong": 1}, got
    with tempfile.TemporaryDirectory() as mod:   # (a kept seed, made before: its data given them once, at Play)
        assert seed_to_mod.add_flags(mod, got) == 0, "no data: nothing written"
        seed_to_mod.write_seed(mod, {"seed": 1, "flags": {"A": 1}, "checks": [{"id": i} for i in range(3000)]})
        assert seed_to_mod.add_flags(mod, got) == 2 and seed_to_mod.add_flags(mod, got) == 0
        back = seed_to_mod.read_mod_data(mod)
        assert back["flags"] == dict(got, A=1) and len(back["checks"]) == 3000, "the other flags and every check kept"


def test_ring_fix():
    import struct
    import ring_fix
    num = lambda x: (210, struct.pack("<f", x))
    vec = lambda x, y, z: ("dict", {"X": num(x), "Y": num(y), "Z": num(z)})
    cyl = lambda half, radius: ("dict", {"CenterA": vec(0, -half, 0), "CenterB": vec(0, half, 0), "Radius": num(radius)})
    read = lambda c, end: struct.unpack("<f", c[1][end][1]["Y"][1])[0]
    back, front = cyl(0.2516, 0.3808), cyl(0.2113, 0.5212)
    tree = ("dict", {"Cylinder": ("array", [back, front])})
    assert abs(ring_fix.deepen(tree) - 0.2113) < 1e-6, "the half length it had"
    assert abs(read(front, "CenterB") - 0.7) < 1e-6 and abs(read(front, "CenterA") + 0.7) < 1e-6, "the front cylinder, 1.4 m long"
    assert abs(read(back, "CenterB") - 0.2516) < 1e-6, "the back one (the body's own size) is left"
    assert struct.unpack("<f", front[1]["Radius"][1])[0] == struct.unpack("<f", num(0.5212)[1])[0], "as wide as before: the aim stays on the ring"
    for other in (("dict", {"Cylinder": ("array", [cyl(0.2, 0.5)])}), ("dict", {}), tree):
        try:
            ring_fix.deepen(other)
        except ValueError:
            pass
        else:
            raise AssertionError("a shape that is not the game's ring's (or one fixed already) was changed")


def test_vine_catch():
    import collections
    import copy
    import vine_catch as vc
    S = lambda s: ("string", s)
    D = lambda **k: ("dict", collections.OrderedDict(k))
    files = collections.OrderedDict((
        (vc.ACTOR % vc.WALL, D(Components=D(PhysicsRef=S("?" + vc.PHYSICS % vc.WALL)))),
        (vc.BODY % vc.WALL, D(EnableSubLayerHitMask=S("HitOnlyHookshot"), SubLayerEntity=S("AirWall"))),
        (vc.WALL_SHAPE, D(Box=("array", [D(MaterialPresets=("array", [S("Material_AirWall_All")]))]))),
        ("Actor/FldObj_AirWall_Base.engine__actor__ActorParam.bgyml", D()),
        (vc.PHYSICS % vc.WALL, D(ControllerSetPath=S(vc.work(vc.SET % vc.WALL)))),
        (vc.SET % vc.WALL, D(RigidBodyEntityNamePathAry=("array", [D(FilePath=S(vc.work(vc.BODY % vc.WALL)))]),
                             ShapeNamePathAry=("array", [D(FilePath=S(vc.work(vc.WALL_SHAPE)))])))))
    parse, build = (lambda data: (copy.deepcopy(data), 7)), (lambda tree, version: tree)
    out, own = vc.catch_files(files, parse, build)
    assert sorted(own) == sorted(n for n in out if vc.CATCH in n) and len(own) == 5, own
    assert vc.ACTOR % vc.WALL not in out and vc.WALL_SHAPE in out, "the plate's own actor is not in the catch's pack; the files others share stay"
    assert out[vc.ACTOR % vc.CATCH][1]["Components"][1]["PhysicsRef"] == S("?" + vc.PHYSICS % vc.CATCH)
    assert out[vc.PHYSICS % vc.CATCH][1]["ControllerSetPath"] == S(vc.work(vc.SET % vc.CATCH))
    cset = out[vc.SET % vc.CATCH][1]
    assert cset["RigidBodyEntityNamePathAry"][1][0][1]["FilePath"] == S(vc.work(vc.BODY % vc.CATCH))
    assert cset["ShapeNamePathAry"][1][0][1]["FilePath"] == S(vc.work(vc.SHAPE))
    assert "EnableSubLayerHitMask" not in out[vc.BODY % vc.CATCH][1], "solid for Link too: he holds on where he arrives"
    assert out[vc.SHAPE][1]["Box"][1][0][1]["MaterialPresets"] == ("array", [S("Material_Grass_Vine"), S("Wall_StickHookshot")])
    assert files[vc.WALL_SHAPE][1]["Box"][1][0][1]["MaterialPresets"] == ("array", [S("Material_AirWall_All")]), "the plate's own files are not touched"
    other = collections.OrderedDict(files)
    other[vc.BODY % vc.WALL] = D(EnableSubLayerHitMask=S("Default"))
    try:
        vc.catch_files(other, parse, build)
    except ValueError:
        pass
    else:
        raise AssertionError("a plate that is not the Hookshot's was made a catch")

    wall = lambda flag: D(Gyaml=S(vc.WALL), Hash=(211, b"1234"), Presence=D(FlagName=S(flag)), Translate=("array", []))
    game = D(Actors=("array", [D(Gyaml=S("Other")), wall(vc.WALL_FLAG), D(Gyaml=S(vc.WALL))]))
    seed = D(Actors=("array", [D(Gyaml=S("Other")), D(Gyaml=S(vc.WALL))]))
    vc.catch_placed(seed, game)
    added = seed[1]["Actors"][1][-1][1]
    assert len(seed[1]["Actors"][1]) == 3 and added["Gyaml"] == S(vc.CATCH) and "Presence" not in added and added["Hash"] == (211, b"1234"), added
    assert "Presence" in game[1]["Actors"][1][1][1], "the game's map is left as read"
    still = D(Actors=("array", [wall(vc.WALL_FLAG), wall("AnotherFlag")]))
    vc.catch_placed(still, game)
    assert [a[1]["Gyaml"][1] for a in still[1]["Actors"][1]] == [vc.WALL, vc.CATCH], "a map that still has the plate: the catch in its place, another plate left"
    for bad_seed, bad_game in ((seed, game), (D(Actors=("array", [])), D(Actors=("array", [])))):
        try:
            vc.catch_placed(bad_seed, bad_game)
        except ValueError:
            pass
        else:
            raise AssertionError("the catch was placed twice, or with no plate in the game's map")

    row = lambda name: D(__RowId=S(name), Class=S("x"))
    table = ("array", [row("A"), row(vc.WALL), row("Z")])
    rows = vc.catch_rows(table)
    assert [r[1]["__RowId"][1] for r in rows[1]] == ["A", vc.WALL, vc.CATCH, "Z"], rows
    assert rows[1][2][1]["Class"] == S("x") and len(table[1]) == 3
    assert vc.catch_rows(rows) is rows and vc.catch_rows(("array", [row("A")]))[1] == [row("A")], "a list with the catch, or without the plate, is left"


def test_qol():
    assert longshot_seed.qol_of({"rando_ammo_pickups": "2", "rando_rupee_fill": "1", "rando_infinite_ammo": "0"}) ==         {"ammoPickups": 2, "rupeeFill": True, "infiniteAmmo": False}
    assert longshot_seed.qol_of({}) == {"ammoPickups": 0, "rupeeFill": False, "infiniteAmmo": False}, "a setting the file lacks is off"
    assert longshot_seed.qol_of({"rando_ammo_pickups": "x"})["ammoPickups"] == 0


def test_steps():
    assert longshot_seed.steps_of({}) == {"bridge": 0, "medallions": 6, "gate": False}, "a setting the file lacks is off"
    assert longshot_seed.steps_of({"rando_ganon_bridge": "2", "rando_bridge_medallions": "2", "rando_letter": "2"}) ==         {"bridge": 2, "medallions": 4, "gate": True}
    assert longshot_seed.steps_of({"rando_ganon_bridge": "1", "rando_letter": "1"}) == {"bridge": 1, "medallions": 6, "gate": False},         "Letter shuffled is the seed maker's alone"
    assert longshot_seed.steps_of({"rando_ganon_bridge": "7"})["bridge"] == 0
    profile = {"mods": []}
    have = {"willow-woods", "willow-woods-quests"}
    on = lambda steps: {m["id"]: m for m in longshot_seed.set_mods(profile, None, have, None, None, None, steps)["mods"]}["willowwoods/story-steps"]["on"]
    assert on(True) is True and on(False) is False


def test_left_out():
    rows = make_settings_mod.table(HEADER)
    rows.append(("rando_water_gate", "Water Temple gate", "x", ["Shut", "Open"]))
    text = make_settings_mod.manifest(rows)
    assert "rando_water_gate" not in text, "a setting the port does not offer is not on the page"
    repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with open(os.path.join(repo, "willow-woods-settings", "mod.toml"), encoding="utf-8") as f:
        page = f.read()
    for key in make_settings_mod.LEFT_OUT:
        assert key not in page, "%s is on the page: write it again with make_settings_mod.py" % key


def test_seed_builder():
    import seed_builder
    repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    settings = seed_builder.declared(os.path.join(repo, "willow-woods-settings"))
    rows = [r for _t, _w, rs in seed_builder.placed(settings) for r in rs if not r.startswith("-")]
    ids = [s["id"] for s in settings if s["id"] != "rando_seed"]
    assert sorted(rows) == sorted(ids), "each setting in exactly one place: %s" % sorted(set(ids) ^ set(rows))
    assert len(rows) == len(set(rows))
    assert all(t != "More" for t, _w, _r in seed_builder.placed(settings)), "a setting no section names"
    assert seed_builder.NEEDS_CHESTS <= set(ids)
    starts = seed_builder.declared(os.path.join(repo, "willow-woods-start"))
    groups = seed_builder.start_groups(starts)
    assert [h for h, _ in groups][0] == "Swords" and len(groups) == len(seed_builder.START_GROUPS), groups
    assert sum(len(i) for _h, i in groups) == len(starts)
    have = seed_builder.current(settings[:3] + starts[:1], [{"id": "rando_chests", "value": 3.0}])
    assert have["rando_seed"] == "" and have["rando_chests"] == 3 and have[starts[0]["id"]] is False
    assert seed_builder.set_args({"a": True, "b": 1, "c": "5"}, {"a": False, "b": 1, "c": " 7 "}) == ["--set", "a=false", "--set", "c=7"]
    assert seed_builder.seed_number_ok("") and seed_builder.seed_number_ok("2147483647")
    assert not seed_builder.seed_number_ok("2147483648") and not seed_builder.seed_number_ok("-1") and not seed_builder.seed_number_ok("x")


def test_presets():
    """the seed builder's presets (the owner, 2026-12-08): each names only settings of its pages, with values in range;
    none turns on an experimental setting; the rows a preset leaves out go to their defaults"""
    import seed_builder
    repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    settings = seed_builder.declared(os.path.join(repo, "willow-woods-settings"))
    by_id = {s["id"]: s for s in settings}
    pages = {r for t, _w, rs in seed_builder.SECTIONS if t in seed_builder.PRESET_TABS for r in rs if not r.startswith("-")}
    assert [n for n, _w, _v in seed_builder.PRESETS] == ["Beginner", "Standard", "Everything"]
    for name, words, chosen in seed_builder.PRESETS:
        assert words and set(chosen) <= pages, (name, set(chosen) - pages)
        for key, v in chosen.items():
            s = by_id[key]
            if s["type"] == "toggle":
                assert v in (True, False), (name, key, v)
            else:
                assert isinstance(v, int) and 0 <= v < len(s["options"]), (name, key, v)
        got = seed_builder.preset_values(name, settings)
        assert set(got) == pages and got["rando_chests"] == 3, name
        assert not any(k in got for k in ("rando_entrances", "rando_boss_shuffle", "rando_no_logic", "cosmetic_hearts"))
    assert seed_builder.preset_values("Beginner", settings)["rando_pots"] is False, "left out: its default"
    assert seed_builder.preset_values("Everything", settings)["rando_pots"] is True


def test_seed_builder_looks():
    import seed_builder

    def contrast(a, b):   # (WCAG's contrast ratio of two "#rrggbb" colours)
        def lum(c):
            v = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
            v = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in v]
            return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
        hi, lo = sorted((lum(a), lum(b)), reverse=True)
        return (hi + 0.05) / (lo + 0.05)
    c = seed_builder.DARK
    for fg, bg in (("fg", "bg"), ("note", "bg"), ("fg", "field"), ("fg", "button"), ("fg", "hover"), ("fg", "help"),
                   ("fg", "log"), ("selfg", "select"), ("note", "field"), ("fg", "box")):
        assert contrast(c[fg], c[bg]) >= 4.5, "the dark look's %s on %s is hard to read" % (fg, bg)
    assert contrast(c["off"], c["bg"]) >= 3, "a greyed-out row is still readable"
    theme = seed_builder.dark_theme()
    for style in ("TLabel", "Note.TLabel", "Off.TLabel", "TButton", "TCheckbutton", "TEntry", "TCombobox", "TNotebook.Tab",
                  "TScrollbar", "TProgressbar"):
        assert style in theme, "the dark look leaves %s light" % style
    assert set(seed_builder.LIGHT_WORDS) == {"note", "off"}
    assert seed_builder.is_dark("dark", False) and seed_builder.is_dark("auto", True)
    assert not seed_builder.is_dark("light", True) and not seed_builder.is_dark("auto", False)
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "Willow Woods", "seed-builder.json")
        first = seed_builder.look_names()[0][0]
        assert seed_builder.read_look(path) == first == ("auto" if os.name == "nt" else "light"), "none kept: like Windows"
        seed_builder.save_look("dark", path)
        assert seed_builder.read_look(path) == "dark", "the look picked is kept"
        with open(path, "w", encoding="utf-8") as f:
            f.write('{"look": "purple", "other": 1}')
        assert seed_builder.read_look(path) == first, "an unknown look: the first"
        seed_builder.save_look("light", path)
        with open(path, encoding="utf-8") as f:
            assert json.load(f) == {"look": "light", "other": 1}, "the file's other entries kept"


def test_pots():
    import tempfile
    import seed_to_mod
    with tempfile.TemporaryDirectory() as d:
        def w(name, text):
            with open(os.path.join(d, name), "w", encoding="utf-8", newline="\n") as f:
                f.write(text)
        w("rando_stamp.txt", "placement 61 seed 7 pots 1\n")
        w("checks.txt", "# head\nKakariko Village|Pot #17|KakarikoVillage|A|1 2 3|-|c2924ed4052c6496|Item_Token_Gold\n"
                        "Kakariko Village|A chest|KakarikoVillage|CA|1 2 3|-|00000000000000a1|Item_Token_Gold\n")
        w("pot_looks.txt", "# head\nObj_PotR403|c2924ed4052c6496|Obj_Pot_A_08|\nObj_PotR404|ffffffffffffffff|Obj_Pot_A_08|\n")
        by = {c["id"]: c for c in seed_to_mod.read_seed(d)["checks"]}
    assert by["c2924ed4052c6496"]["pot"] == "Item_Token_Gold", "a pot's check says what the pot holds"
    assert by["c2924ed4052c6496"]["potLook"] == "Obj_Pot_A_08", "and the game's pot it was"
    assert by["c2924ed4052c6496"]["potActor"] == "Obj_PotR403", "and its own actor"
    assert "pot" not in by["00000000000000a1"], "a chest is no pot"
    with tempfile.TemporaryDirectory() as d:
        def w2(name, text):
            with open(os.path.join(d, name), "w", encoding="utf-8", newline="\n") as f:
                f.write(text)
        w2("rando_stamp.txt", "placement 61 seed 7 progressive 1\n")
        w2("skull_tiers.txt", "# head\nItem_BombBag_Small\nItem_Wallet_Large\n")
        assert seed_to_mod.read_seed(d)["pickupTiers"] == ["Item_BombBag_Small", "Item_Wallet_Large"], "the tiers made pick-ups"


def test_shelves():
    """the shop shelves are on the Checks page (the 64 Longshot's page left out, 2026-12-07: 864 checks, not 928), each
    by its "still for sale" flag, with its item and price for src/sales.ts"""
    import tempfile
    import seed_to_mod
    with tempfile.TemporaryDirectory() as d:
        def w(name, text):
            with open(os.path.join(d, name), "w", encoding="utf-8", newline="\n") as f:
                f.write(text)
        w("rando_stamp.txt", "placement 63 seed 7 progressive 1\n")
        w("checks.txt", "# head\nKokiri Forest|The Kokiri shop: shelf 1, 10 rupees|KokiriForest|C|-1.9 110.7 -22.6|-|-|TBox_Rupee_Red\n"
                        "Kokiri Forest|The Kokiri shop: shelf 2, 25 rupees|KokiriForest|C|-1.9 110.7 -22.6|-|-|Item_Wallet_Medium\n"
                        "Kokiri Forest|A shelf with no flag|KokiriForest|C|1 2 3|-|-|Item_Token_Gold\n"
                        "Kokiri Forest|A chest|KokiriForest|C|1 2 3|-|00000000000000a1|Item_Token_Gold\n")
        w("shelf_flags.txt", "The Kokiri shop: shelf 1, 10 rupees|826db2f9|HavePlayedGetEvent.Armor_Child_Mask_Amiibo0\n"
                             "The Kokiri shop: shelf 2, 25 rupees|62b873a9|HavePlayedGetEvent.Armor_Child_Mask_Amiibo1\n")
        checks = seed_to_mod.read_seed(d)["checks"]
    by = {c["id"]: c for c in checks}
    assert sorted(by) == ["00000000000000a1", "shelf-62b873a9", "shelf-826db2f9"], sorted(by)
    one = by["shelf-826db2f9"]
    assert one["shelf"] == {"flag": "HavePlayedGetEvent.Armor_Child_Mask_Amiibo0", "item": "TBox_Rupee_Red", "price": 10}, one
    assert one["at"] == [-1.9, 110.7, -22.6] and one["folder"] == "KokiriForest" and one["ages"] == "C"
    assert by["shelf-62b873a9"]["shelf"]["price"] == 25
    assert "upgrade" not in by["shelf-62b873a9"], "a shelf's tier is shelves.ts's, never a placement's reward"
    assert "shelf" not in by["00000000000000a1"]


def test_seed_code():
    """a seed shared as a code: the seed's number, the settings and the starting items ticked, back as they were"""
    import seed_builder
    code = seed_builder.make_code(654209111, {"rando_chests": 3, "rando_keys": 1, "rando_hint": "x"},
                                  {"rando_start_ks": True, "rando_start_ds": False}, "v0.1.0-pre12")
    assert code.startswith("WWL1-") and len(code) < 200 and all(c.isalnum() or c in "-_" for c in code), code
    got = seed_builder.read_code(" " + code[:40] + "\n" + code[40:] + " ")
    assert got == {"seed": 654209111, "settings": {"rando_chests": 3, "rando_keys": 1, "rando_hint": "x"},
                   "start": {"rando_start_ks": True}, "release": "v0.1.0-pre12"}, got
    short = seed_builder.make_code(7, {"rando_chests": 3, "rando_keys": 0, "rando_seed": "7"}, {}, None, {"rando_chests": 0, "rando_keys": 0})
    assert seed_builder.read_code(short)["settings"] == {"rando_chests": 3}, "a default and the seed's own row left out"
    for bad, words in (("hello", "does not start"), (code[:-6], "cut short"), ("WWL1-" + "A" * 20, "cut short")):
        try:
            seed_builder.read_code(bad)
        except ValueError as e:
            assert words in str(e), (bad, e)
        else:
            raise AssertionError(bad)
    with tempfile.TemporaryDirectory() as profile:
        assert seed_builder.seed_made(profile) is None and seed_builder.spoiler_path(profile) is None
        seed = os.path.join(profile, "mods", "willow-woods-seed")
        os.makedirs(seed)
        with open(os.path.join(seed, "rando_stamp.txt"), "w", encoding="utf-8") as f:
            f.write("randomizer on, seed 42, chests all\n")
        with open(os.path.join(seed, "spoiler.txt"), "w", encoding="utf-8") as f:
            f.write("x")
        assert seed_builder.seed_made(profile) == 42 and seed_builder.spoiler_path(profile).endswith("spoiler.txt")

def test_ways():
    """a check's way there (check_ways.txt, Willow Woods's Tracker words) is copied with it for the Checks page"""
    import tempfile
    import seed_to_mod
    with tempfile.TemporaryDirectory() as d:
        def w(name, text):
            with open(os.path.join(d, name), "w", encoding="utf-8", newline="\n") as f:
                f.write(text)
        w("rando_stamp.txt", "placement 63 seed 7\n")
        w("checks.txt", "Kokiri Forest|A chest|KokiriForest|C|1 2 3|-|00000000000000a1|Item_Token_Gold\n"
                        "Kokiri Forest|Another|KokiriForest|C|1 2 3|-|00000000000000a2|Item_Token_Gold\n")
        w("check_ways.txt", "00000000000000a1|Behind the shop. Climb the vines.\n00000000000000ff|A check not in the seed.\n")
        by = {c["id"]: c for c in seed_to_mod.read_seed(d)["checks"]}
    assert by["00000000000000a1"]["way"] == "Behind the shop. Climb the vines."
    assert "way" not in by["00000000000000a2"]



def test_swaps():
    """a lying piece, a boss's heart, the sun's arrows and Ruto's Letter that the seed made another item say which
    (willow-woods/src/pieces.ts); one that gives its own says nothing"""
    import tempfile
    import seed_to_mod
    with tempfile.TemporaryDirectory() as d:
        with open(os.path.join(d, "rando_stamp.txt"), "w", encoding="utf-8") as f:
            f.write("placement 63 seed 7\n")
        with open(os.path.join(d, "checks.txt"), "w", encoding="utf-8", newline="\n") as f:
            f.write("Hyrule Field|Piece of Heart, Lon Lon Ranch|HyruleField|C|1 2 3|-|88358af5b5300aa9|Item_DekuStickBundle_Small\n"
                    "Hyrule Field|Piece of Heart, Lake Hylia|HyruleField|A|1 2 3|-|baec91d6ed8dd96b|Obj_Heart_Piece\n"
                    "Fire Temple|Heart Container, Volvagia|FireTemple|CA|1 2 3|-|8389cafb1277d318|Item_Token_Gold\n"
                    "Hyrule Field|Fire Arrows, the sun's shot from the lake's island|HyruleField|A|1 2 3|-|3fd1b7093f47892e|Item_Arrow_Fire\n"
                    "Hyrule Field|Ruto's Letter, at the bottom of Lake Hylia|HyruleField|C|1 2 3|-|069478be843d2c62|TBox_Rupee_Red\n"
                    "Market|The Master Sword's pedestal: the first trip through time|Market|C|137.6 106.6 -34.0|-|3330422225a7368d|Item_ScrubBusinessSeed\n")
        by = {c["id"]: c for c in seed_to_mod.read_seed(d)["checks"]}
    assert by["3330422225a7368d"]["pedestal"] == "Item_ScrubBusinessSeed", "the pedestal's item (willow-woods/src/pedestal.ts)"
    assert "pedestal" not in by["88358af5b5300aa9"]
    assert by["88358af5b5300aa9"]["swap"] == {"own": "piece", "gives": "Item_DekuStickBundle_Small"}
    assert by["8389cafb1277d318"]["swap"] == {"own": "container", "gives": "Item_Token_Gold"}
    assert by["069478be843d2c62"]["swap"] == {"own": "letter", "gives": "TBox_Rupee_Red"}
    assert "swap" not in by["baec91d6ed8dd96b"] and "swap" not in by["3fd1b7093f47892e"], "their own item: nothing to put right"


def test_gifts():
    """a character's gift says what it gives (willow-woods/src/gifts.ts: no flag of the game's ticks it), and whether
    nothing else gives that; a chest, a pot, a piece, the swapped actors and a shelf are no gifts"""
    import tempfile
    import seed_to_mod
    with tempfile.TemporaryDirectory() as d:
        with open(os.path.join(d, "rando_stamp.txt"), "w", encoding="utf-8") as f:
            f.write("placement 63 seed 7\n")
        with open(os.path.join(d, "start_items.txt"), "w", encoding="utf-8") as f:
            f.write("Item_DinFire\n")
        with open(os.path.join(d, "checks.txt"), "w", encoding="utf-8", newline="\n") as f:
            f.write("Kakariko Village|The windmill man: the Song of Storms|KakarikoVillage|A|1.2 105.1 49.5|-|0e4a45a510ad614a|Item_FaroreWind\n"
                    "Kakariko Village|The man on the roof|KakarikoVillage|CA|1 2 3|-|1e4a45a510ad614a|TBox_Rupee_Red\n"
                    "Kakariko Village|Chest by the well|KakarikoVillage|CA|1 2 3|-|2e4a45a510ad614a|TBox_Rupee_Red\n"
                    "Death Mountain Trail|The Great Fairy of Death Mountain Trail|DeathMountainTrail|CA|1 2 3|-|3bf55116610cd9fa|Item_DinFire\n"
                    "Kakariko Village|Kakariko's shooting gallery|KakarikoVillage|A|1 2 3|-|4e4a45a510ad614a|Item_HeldOcarina_Time\n"
                    "Lost Woods|The Forest Stage: the Skull Mask|LostWood|C|1 2 3|-|5e4a45a510ad614a|Item_Bottle_Letter\n"
                    "Hyrule Field|Ruto's Letter, at the bottom of Lake Hylia|HyruleField|C|1 2 3|-|069478be843d2c62|TBox_Rupee_Red\n"
                    "Market|Pot #3|Market|C|1 2 3|-|6e4a45a510ad614a|Item_Hammer\n")
        by = {c["id"]: c for c in seed_to_mod.read_seed(d)["checks"]}
    assert by["0e4a45a510ad614a"]["gift"] == "Item_FaroreWind" and by["0e4a45a510ad614a"].get("giftOnce"), "the windmill (2026-12-08)"
    assert by["1e4a45a510ad614a"]["gift"] == "TBox_Rupee_Red" and not by["1e4a45a510ad614a"].get("giftOnce"), "a chest gives it too"
    assert not by["3bf55116610cd9fa"].get("giftOnce"), "a start item"
    assert by["4e4a45a510ad614a"]["gift"] == "Item_Ocarina_Time", "an ocarina's held item: the real one"
    assert not by["5e4a45a510ad614a"].get("giftOnce"), "the lake's letter is the game's own there: its IsGet says nothing"
    for h in ("2e4a45a510ad614a", "069478be843d2c62", "6e4a45a510ad614a"):
        assert "gift" not in by[h], by[h]["name"]


def test_jabu_adult():
    """bug 200 in the port: Jabu-Jabu as an adult's seed leaves jabu_adult.txt beside it (rando_seed.py JABU_ADULT_FLAG),
    and the mod's seed data says so for willow-woods/src/jabu.ts; a seed without it has no jabuAdult"""
    import tempfile
    import seed_to_mod
    with tempfile.TemporaryDirectory() as d:
        with open(os.path.join(d, "rando_stamp.txt"), "w", encoding="utf-8") as f:
            f.write("placement 63 seed 7\n")
        assert "jabuAdult" not in seed_to_mod.read_seed(d)
        with open(os.path.join(d, "jabu_adult.txt"), "w", encoding="utf-8") as f:
            f.write("1\n")
        assert seed_to_mod.read_seed(d)["jabuAdult"] is True


def test_held_items():
    """bug 162 and the found Master Sword in the port: an ocarina a check holds is given as its held item
    (rando_seed.py OCARINA_HELD), the sword from a pot or a Skulltula as its pick-up (MASTER_PICKUP), and Longshot has no
    room for either (the test copy, 2026-12-07: "items: no room for 1 Item_HeldOcarina_Fairy"). Willow Woods made the add
    the real item (host/hos_main.c oot_pot_as); here the check says it, for willow-woods/src/pieces.ts to give"""
    import tempfile
    import seed_to_mod
    with tempfile.TemporaryDirectory() as d:
        with open(os.path.join(d, "rando_stamp.txt"), "w", encoding="utf-8") as f:
            f.write("placement 63 seed 7\n")
        with open(os.path.join(d, "checks.txt"), "w", encoding="utf-8", newline="\n") as f:
            f.write("Kokiri Forest|Saria, the bridge: her gift|KokiriForest|C|1 2 3|-|1111111111111111|Item_Ocarina_Fairy\n"
                    "Hyrule Castle|Big chest (Fairy Ocarina), room 1|HyruleCastle|CA|1 2 3|-|2222222222222222|Item_Ocarina_Time\n"
                    "Market|Pot #3|Market|C|1 2 3|-|3333333333333333|Item_Sword_Master\n"
                    "Hyrule Field|Piece of Heart, Lon Lon Ranch|HyruleField|C|1 2 3|-|4444444444444444|Item_HeldOcarina_Fairy\n"
                    "Market|The Master Sword's pedestal: the first trip through time|Market|C|1 2 3|-|5555555555555555|Item_Sword_Master\n"
                    "Market|Chest (blue rupee), room 2|Market|C|1 2 3|-|6666666666666666|TBox_Rupee_Blue\n")
        by = {c["id"]: c for c in seed_to_mod.read_seed(d)["checks"]}
    assert by["1111111111111111"]["swap"] == {"own": "held", "gives": "Item_Ocarina_Fairy"}, by["1111111111111111"]
    assert by["2222222222222222"]["swap"] == {"own": "held", "gives": "Item_Ocarina_Time"}
    assert by["3333333333333333"]["swap"] == {"own": "held", "gives": "Weapon_Sword_Master"}
    assert by["4444444444444444"]["swap"] == {"own": "piece", "gives": "Item_Ocarina_Fairy"}, "a piece's swap gives the real item"
    assert by["5555555555555555"]["pedestal"] == "Weapon_Sword_Master" and "swap" not in by["5555555555555555"]
    assert "swap" not in by["6666666666666666"]


def test_add_pots():
    import json
    import tempfile
    import seed_to_mod
    with tempfile.TemporaryDirectory() as d:
        seed, mod = os.path.join(d, "seed"), os.path.join(d, "mod")
        os.makedirs(seed)
        def w(name, text):
            with open(os.path.join(seed, name), "w", encoding="utf-8", newline="\n") as f:
                f.write(text)
        w("rando_stamp.txt", "placement 61 seed 7\n")
        w("checks.txt", "A|Pot #1|KakarikoVillage|A|1 2 3|-|c2924ed4052c6496|Item_Token_Gold\nA|A chest|KakarikoVillage|CA|1 2 3|-|00000000000000a1|Item_Bottle\n")
        w("pot_looks.txt", "Obj_PotR403|c2924ed4052c6496|Obj_Pot_A_08|\n")
        w("check_ways.txt", "00000000000000a1|Up the ladder.\n")
        kept = {"seed": "7", "flags": {"X": 1}, "skips": {"M": ["E"]}, "checks": [{"id": "c2924ed4052c6496", "name": "Pot #1"}, {"id": "00000000000000a1", "name": "A chest"}]}
        seed_to_mod.write_seed(mod, kept)
        assert seed_to_mod.add_pots(mod, seed) == 2
        with open(os.path.join(mod, "data", "seed.json"), encoding="utf-8") as f:
            now = json.load(f)
        assert now["checks"][0]["pot"] == "Item_Token_Gold" and "pot" not in now["checks"][1]
        assert now["checks"][1]["way"] == "Up the ladder.", "a kept seed's check gets its way (the Checks page's)"
        assert now["checks"][0]["potLook"] == "Obj_Pot_A_08" and now["checks"][0]["potActor"] == "Obj_PotR403"
        assert now["flags"] == {"X": 1} and now["skips"] == {"M": ["E"]}, "what the kept data had beside is left"
        assert seed_to_mod.add_pots(mod, seed) == 0, "marked already: nothing written"



def test_romfs_keep():
    """every RomFS file the seed maker names in a folder the first run deletes is kept (the second PC's first seed with
    the low-health warning stopped at its beep, 2026-12-07), and the trim keeps them"""
    import re
    import tempfile
    folders = "|".join(longshot_seed.ROMFS_UNREAD)
    named = set()
    for name in os.listdir(longshot_seed.RANDO):
        if name.endswith(".py"):
            with open(os.path.join(longshot_seed.RANDO, name), encoding="utf-8") as f:
                named |= set(re.findall(r"[\"']((?:%s)/[^\"']+)[\"']" % folders, f.read()))
    assert named and named <= set(longshot_seed.ROMFS_KEEP), "named but deleted: %s" % sorted(named - set(longshot_seed.ROMFS_KEEP))
    with tempfile.TemporaryDirectory() as romfs:
        for rel in longshot_seed.ROMFS_KEEP + ("Sound/Resource/Other.bars.zs", "Effect/a.esetb", "Pack/Actor/b.pack.zs"):
            os.makedirs(os.path.join(romfs, *rel.split("/")[:-1]), exist_ok=True)
            open(os.path.join(romfs, *rel.split("/")), "wb").close()
        assert not longshot_seed.romfs_ready(romfs), "extracted, not trimmed or marked (stopped halfway): made again"
        longshot_seed.trim_romfs(romfs)
        assert not os.path.exists(os.path.join(romfs, "Sound", "Resource", "Other.bars.zs")) and not os.path.exists(os.path.join(romfs, "Effect"))
        assert os.path.isfile(os.path.join(romfs, "Pack", "Actor", "b.pack.zs")) and sorted(os.listdir(romfs)) == ["Pack", "Sound"]
        open(os.path.join(romfs, longshot_seed.ROMFS_READY), "w").close()
        assert longshot_seed.romfs_ready(romfs), "the kept files are back in their folders, and it is marked"
        os.remove(os.path.join(romfs, *longshot_seed.ROMFS_KEEP[0].split("/")))
        assert not longshot_seed.romfs_ready(romfs), "one trimmed before the keep: made again"
    with tempfile.TemporaryDirectory() as work:
        for game in ("", os.path.join(work, "moved.nup")):
            try:
                longshot_seed.make_romfs("Longshot.exe", game, work)
                raise AssertionError("no game file: stopped")
            except SystemExit as e:
                assert "game file" in str(e), e


def test_map_pictures():
    """the Checks page's map pictures: a PNG of the decoded pixels, halved when over Longshot's 4 MiB, and made once a
    profile (map_pictures.made: every picture of its index there, of this version)"""
    import map_pictures as MP
    import struct as st
    w, h = 6, 4
    rgba = bytes((x * 40, y * 60, 7, 255)[c] for y in range(h) for x in range(w) for c in range(4))
    data = MP.png(w, h, rgba)
    assert data[:8] == b"\x89PNG\r\n\x1a\n" and st.unpack(">II", data[16:24]) == (w, h)
    at = data.index(b"IDAT")
    size = st.unpack(">I", data[at - 4:at])[0]
    raw = zlib.decompress(data[at + 4:at + 4 + size])
    assert raw == b"".join(b"\0" + rgba[y * w * 4:(y + 1) * w * 4] for y in range(h)), "rows with filter 0, straight RGBA"
    assert MP.rgba_of(bytes((1, 2, 3, 4))) == bytes((3, 2, 1, 4)), "texture2ddecoder gives BGRA"
    hw, hh, half = MP.halved(w, h, rgba)
    four = [rgba[0:4], rgba[4:8], rgba[w * 4:w * 4 + 4], rgba[w * 4 + 4:w * 4 + 8]]
    assert (hw, hh) == (3, 2) and half[:4] == bytes(sum(p[c] for p in four) // 4 for c in range(4)), "each pixel the mean of its four"
    assert MP.mean(bytes((255, 1, 0)), bytes((255, 2, 255))) == bytes((255, 1, 127)), "no carry into the next byte"
    with tempfile.TemporaryDirectory() as tmp:
        out = os.path.join(tmp, "maps")
        os.makedirs(out)
        assert MP.made(out) == 0
        with open(os.path.join(out, "index.json"), "w") as f:
            json.dump([{"src": "maps/A.png"}], f)
        with open(os.path.join(out, MP.MADE), "w") as f:
            f.write("map pictures %d 1\n" % MP.VERSION)
        assert MP.made(out) == 0, "a picture of the index missing: made again"
        open(os.path.join(out, "A.png"), "wb").close()
        assert MP.made(out) == 1
        with open(os.path.join(out, MP.MADE), "w") as f:
            f.write("map pictures %d 1\n" % (MP.VERSION + 1))
        assert MP.made(out) == 0, "another version's: made again"
    import make_package
    assert "texture2ddecoder" in make_package.SITE and "map_pictures.py" in make_package.TOOLS
    assert all(os.path.isfile(os.path.join(HERE, "..", "..", "nx2", n)) for n in make_package.NX2)


def test_portable_longshot():
    """a portable Longshot (its data beside its launcher, not in %LOCALAPPDATA%): its profiles are found from its folder
    (Browse... in the seed builder, a typed folder in Play), and each profile plays with its own Longshot's program, not
    the installed one's (the owner, 2026-12-07)"""
    import longshot_play as LP

    def make(base, version, name):
        prof = os.path.join(base, "profiles", name.lower())
        os.makedirs(prof)
        with open(os.path.join(prof, "profile.json"), "w", encoding="utf-8") as f:
            json.dump({"name": name, "version": version}, f)
        exe = os.path.join(base, "versions", version, "Longshot.exe")
        os.makedirs(os.path.dirname(exe))
        open(exe, "wb").close()
        return prof, exe

    with tempfile.TemporaryDirectory() as tmp:
        installed = os.path.join(tmp, "AppData", "Longshot", "data")
        home_prof, home_exe = make(installed, "aaa", "Mine")
        portable = os.path.join(tmp, "USB", "Longshot")
        os.makedirs(portable)
        open(os.path.join(portable, "portable"), "w").close()   # (the launcher's mark: it runs portable)
        port_prof, port_exe = make(os.path.join(portable, "LongshotLauncher-data", "data"), "bbb", "Willow Woods")
        os.makedirs(os.path.join(portable, "LongshotLauncher-data", "data", "profiles", "willow woods", "mods", "x", "profiles", "nope"))
        assert LP.profiles_in(portable) == [("Willow Woods", port_prof)], LP.profiles_in(portable)
        assert LP.profiles_in(port_prof) == [("Willow Woods", port_prof)], "a profile's own folder"
        assert LP.profiles_in(os.path.join(tmp, "AppData")) == [("Mine", home_prof)]
        os.makedirs(os.path.join(tmp, "USB", "other"))
        assert LP.profiles_in(os.path.join(tmp, "USB", "other")) == [], "a folder with no profiles"
        assert LP.data_of(port_prof) == os.path.join(portable, "LongshotLauncher-data", "data")
        assert LP.data_of(tmp) is None
        assert LP.longshot_for(installed, port_prof) == port_exe, "the portable profile's own Longshot, not the installed one's"
        assert LP.longshot_for(installed, home_prof) == home_exe
        assert LP.longshot_for(None, port_prof) == port_exe, "no installed Longshot at all"
        said = []
        answers = iter([portable, "1"])
        assert LP.choose_one([], ask=lambda _q: next(answers), say=said.append) == port_prof, "Play: the folder typed, then its number"


def test_colours():
    """the seed builder's colours (2026-12-07): Willow Woods's colour rows, the same names in the same order as its colour
    maker's (a value is a place in rando_cosmetics.COLOURS); never the seed's options; their mod listed last, and out of
    the list once every colour is the game's"""
    rando = os.path.normpath(os.path.join(HERE, "..", "..", "tools", "rando"))
    sys.path.insert(0, rando)
    try:
        import rando_cosmetics as RC
    finally:
        sys.path.remove(rando)
    assert make_settings_mod.COLOUR_NAMES == [c[0] for c in RC.COLOURS], "the colours' names, in the colour maker's order"
    assert sorted(k for k, _l, _h in make_settings_mod.COLOUR_ROWS) == sorted(c[1] for c in RC.COSMETICS), "a row for each colour, none else"
    text = make_settings_mod.manifest(make_settings_mod.table(HEADER))
    assert all('id = "%s"' % k in text for k, _l, _h in make_settings_mod.COLOUR_ROWS)
    repo = os.path.dirname(HERE)
    with open(os.path.join(repo, "willow-woods-settings", "mod.toml"), encoding="utf-8") as f:
        page = f.read()
    assert all('id = "%s"' % k in page for k, _l, _h in make_settings_mod.COLOUR_ROWS), "write the page again with make_settings_mod.py"
    picked = {"rando_chests": "3", "cosmetic_hearts": "3", "cosmetic_navi": "0"}
    assert longshot_seed.colours_of(picked) == {"cosmetic_hearts": "3", "cosmetic_navi": "0"} and picked == {"rando_chests": "3"},         "the colours taken out of the seed's settings"
    assert not longshot_seed.settings_changed({"rando_chests": "3"}, picked, ""), "a colour changed makes no new seed"
    folder = longshot_seed.COLOURS_MOD[1].split("/")[-1]
    other = {"id": "someone/else", "path": "mods/else", "on": True}
    mods = longshot_seed.set_mods({"mods": [other]}, None, {"willow-woods", folder}, colours=True)["mods"]
    assert mods[-1] == {"id": longshot_seed.COLOURS_MOD[0], "path": longshot_seed.COLOURS_MOD[1], "on": True}, mods
    assert longshot_seed.set_mods({"mods": list(mods)}, None, {"willow-woods", folder}, colours=False)["mods"][-1]["id"] != longshot_seed.COLOURS_MOD[0]
    assert longshot_seed.set_mods({"mods": list(mods)}, None, {"willow-woods"})["mods"][-1]["id"] != longshot_seed.COLOURS_MOD[0], "its folder gone: out of the list"
    # (the owner, 2026-12-08: Longshot's own marks on its line kept, its "off" too, moved last; not written anew)
    marked = {"id": longshot_seed.COLOURS_MOD[0], "path": longshot_seed.COLOURS_MOD[1], "on": False, "copied": True}
    kept = longshot_seed.set_mods({"mods": [marked, {"id": "willowwoods/willow-woods", "path": "mods/willow-woods", "on": True}]},
                                  None, {"willow-woods", folder}, colours=True)["mods"]
    assert kept[-1] == {"id": longshot_seed.COLOURS_MOD[0], "path": longshot_seed.COLOURS_MOD[1], "on": True}, kept
    assert sum(m["id"] == longshot_seed.COLOURS_MOD[0] for m in kept) == 1
    off = {"id": longshot_seed.COLOURS_MOD[0], "path": longshot_seed.COLOURS_MOD[1], "on": False}   # (the player's off)
    assert longshot_seed.set_mods({"mods": [off]}, None, {"willow-woods", folder}, colours=True)["mods"][-1] == off
    with tempfile.TemporaryDirectory() as tmp:   # (list_mods sees the colours' folder: its line stays at each Play)
        os.makedirs(os.path.join(tmp, "mods", folder))
        os.makedirs(os.path.join(tmp, "mods", "willow-woods"))
        path = os.path.join(tmp, "profile.json")
        line = {"id": longshot_seed.COLOURS_MOD[0], "path": longshot_seed.COLOURS_MOD[1], "on": True}
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"mods": [{"id": "willowwoods/willow-woods", "path": "mods/willow-woods", "on": True}, line]}, f)
        for colours in (None, True):
            longshot_seed.list_mods(path, os.path.join(tmp, "mods"), None, colours=colours)
            with open(path, encoding="utf-8") as f:
                assert json.load(f)["mods"][-1] == line, "the colours' line taken out (colours %s)" % colours
    assert longshot_seed.set_mods({"mods": list(mods)}, None, {"willow-woods", folder})["mods"] == mods, "None: left as it is"
    with tempfile.TemporaryDirectory() as tmp:   # (every colour the game's: no mod, nothing run)
        mods_dir = os.path.join(tmp, "mods")
        os.makedirs(os.path.join(mods_dir, folder, "romfs"))
        assert longshot_seed.make_colours(None, tmp, mods_dir, None, {"cosmetic_hearts": "0"}) is False
        assert not os.path.exists(os.path.join(mods_dir, folder))
        with open(os.path.join(tmp, longshot_seed.COLOURS_INI), encoding="utf-8") as f:
            assert f.read() == "cosmetic_hearts=0\n"
    import seed_builder
    assert [t for t, _w, _r in seed_builder.SECTIONS].count("Colours") == 1


def test_exefs_patches():
    # (the IPS files make_wheel_patch.py, make_clock_patch.py and make_boots_patch.py [--tunics] wrote for build e0f3ccfa
    # before their words moved into one table, 2026-12-08: the table's maker must write the same bytes)
    import make_exefs_patches
    build = "E0F3CCFAF50065AE4EA01EB5AEB13B1A45DA3348"
    before = {
        "willow-woods-wheel": "4950533332032ff11800041f01007145454f46",
        "willow-woods-clock": "4950533332003ce734000425ffff1745454f46",
        "willow-woods-boots": "495053333202df6e8c00041f791e7202df6e900004c107005402e024a800049f26007102e024ac00044801805202"
                              "e024b000048802080a02e024b400040019487a02e024b80004c8029f1a0101411c00041f791e72010141200004a1"
                              "000054004b6fd800040700001445454f46",
        "willow-woods-tunics": "495053333202df6e900004c107005402e024b40004800a497a02e024b80004c8829f1a0101411c00041f09007101"
                               "0141200004a1000054004b6fd8000407000014033ba7a000043ffc3f7145454f46",
    }
    table = make_exefs_patches.load()
    assert make_exefs_patches.mods(table[2]) == list(before) + ["willow-woods-patches"], "every code patch mod has its rows"
    # (the joined mod's file: the wheel's word, then the clock's, in one IPS32 file)
    one = make_exefs_patches.ips_for("willow-woods-patches", build, table)
    assert one == b"IPS32" + bytes.fromhex(before["willow-woods-wheel"])[5:-4] + bytes.fromhex(before["willow-woods-clock"])[5:-4] + b"EEOF"
    before["willow-woods-patches"] = one.hex()
    assert set(longshot_seed.PATCH_MODS) == set(before), "the seed maker writes every mod's file"
    for mod, hexed in before.items():
        assert make_exefs_patches.ips_for(mod, build, table).hex() == hexed, mod
        assert make_exefs_patches.ips_for(mod, build.lower(), table).hex() == hexed, "a build id in either case"
    assert make_exefs_patches.ips_for("willow-woods-wheel", "0" * 40, table) is None, "another build: no file, no words"
    for row in table[2]:
        assert row["old"] != row["new"] and row["replaces"].startswith("patch_"), row
    # (the clock's word is a branch to where the game goes once Zelda's escape has played: b 0x803ee2c8)
    clock = make_exefs_patches.words(table[2], "willow-woods-clock", build)[0]
    assert clock["new"] == 0x14000000 | (((0x803EE2C8 - clock["at"]) >> 2) & 0x3FFFFFF)
    with tempfile.TemporaryDirectory() as d:
        # (the old commands still work, as wrappers: the tunics' README names make_boots_patch.py --tunics)
        import subprocess
        subprocess.run([sys.executable, "-I", os.path.join(HERE, "make_boots_patch.py"), d, "--tunics"], check=True, capture_output=True)
        with open(os.path.join(d, build + ".ips"), "rb") as f:
            assert f.read().hex() == before["willow-woods-tunics"]
        bad = os.path.join(d, "bad.toml")
        with open(bad, "w", encoding="utf-8") as f:
            f.write('main_base = 0x80020000\nnso_header = 0x100\n' + '[[word]]\nmod = "m"\nbuild = "B"\nat = 0x80020010\nold = 1\nnew = 2\n'
                    'replaces = "patch_x"\nbug = 0\nwhat = "x"\n' * 2)
        try:
            make_exefs_patches.load(bad)
        except ValueError:
            pass
        else:
            raise AssertionError("two words at one address of one file were let through")
    import make_package
    assert {"make_exefs_patches.py", "exefs_patches.toml"} <= set(make_package.TOOLS), "the package's seed maker writes the files"


def test_one_patch_mod():
    # (--one-patch-mod: the wheel's and the clock's patches as one mod, one acceptance; off by default, and then nothing
    # changes from the install of before: the joined mod is neither copied nor listed)
    repo = os.path.join(HERE, "..")
    profile = {"mods": []}
    with tempfile.TemporaryDirectory() as d:
        mods_dir = os.path.join(d, "mods")
        done = longshot_seed.copy_mods(repo, mods_dir)
        assert "willow-woods-patches" not in done and {"willow-woods-wheel", "willow-woods-clock"} <= set(done)
        have = set(os.listdir(mods_dir))
        on = {m["id"]: m["on"] for m in longshot_seed.set_mods(json.loads(json.dumps(profile)), False, have)["mods"]}
        assert on["willowwoods/wheel-fix"] is True and on["willowwoods/day-clock"] is True and "willowwoods/code-patches" not in on
        done = longshot_seed.copy_mods(repo, mods_dir, one_patch_mod=True)
        assert "willow-woods-patches" in done and "willow-woods-wheel" not in done and "willow-woods-clock" not in done
        assert os.listdir(os.path.join(mods_dir, "willow-woods-patches", "exefs")) == ["E0F3CCFAF50065AE4EA01EB5AEB13B1A45DA3348.ips"]
        have = set(os.listdir(mods_dir))
        on = {m["id"]: m["on"] for m in longshot_seed.set_mods(json.loads(json.dumps(profile)), False, have)["mods"]}
        assert on["willowwoods/code-patches"] is True, "the joined mod on"
        assert on["willowwoods/wheel-fix"] is False and on["willowwoods/day-clock"] is False, "never beside the two it holds"
        # (the option dropped: the joined mod taken out of the profile, the two on again)
        longshot_seed.copy_mods(repo, mods_dir)
        have = set(os.listdir(mods_dir))
        assert "willow-woods-patches" not in have
        on = {m["id"]: m["on"] for m in longshot_seed.set_mods(json.loads(json.dumps(profile)), False, have)["mods"]}
        assert on["willowwoods/wheel-fix"] is True and on["willowwoods/day-clock"] is True


def ts_const(source, name):
    """a constant of the script mod's TypeScript (willow-woods/src/<source>), read as Python: the literal between
    `name ... =` and its `;`, with comments and trailing commas taken out (arrays, numbers and strings alone)"""
    import re
    with open(os.path.join(HERE, "..", "willow-woods", "src", source), encoding="utf-8") as f:
        text = f.read()
    m = re.search(r"\bconst %s\b[^=]*=\s*" % re.escape(name), text)
    assert m, "%s has no const %s" % (source, name)
    body = text[m.end():text.index(";", m.end())]
    body = re.sub(r"//[^\n]*", "", body)
    body = re.sub(r",\s*([\]}])", r"\1", body)
    return json.loads(body)


def c_define(name):
    """a number #defined in Willow Woods's game code (host/hos_main.c of this repository)"""
    import re
    with open(os.path.join(HERE, "..", "..", "host", "hos_main.c"), encoding="utf-8", errors="replace") as f:
        m = re.search(r"^#define %s ([0-9.]+)f?\b" % re.escape(name), f.read(), re.M)
    assert m, "host/hos_main.c has no #define %s" % name
    return float(m.group(1))


def test_shared_tables():
    # (review 2026-12-08, 2b: the script mod's tables copied by hand from the seed maker and Willow Woods's game code went
    # out of step more than once. They stay TypeScript constants, read as the mod starts; this check fails when a copy
    # and its source disagree, naming both. data/tables.json was not used: copy_mods keeps a profile's data/ folder as
    # it is, so a changed table would not reach a player until the next seed)
    rando = os.path.join(HERE, "..", "..", "tools", "rando")
    sys.path.insert(0, rando)
    try:
        import rando_seed
    finally:
        sys.path.remove(rando)
    pairs = [
        ("jabu.ts JABU_DOOR", ts_const("jabu.ts", "JABU_DOOR"), "rando_seed.py JABU_ADULT_DOOR", list(rando_seed.JABU_ADULT_DOOR)),
        ("jabu.ts JABU_OUT", ts_const("jabu.ts", "JABU_OUT"), "rando_seed.py JABU_ADULT_OUT", list(rando_seed.JABU_ADULT_OUT)),
        ("logic.ts KEY_DUNGEONS", ts_const("logic.ts", "KEY_DUNGEONS"), "rando_seed.py DUNGEON_FOLDERS", list(rando_seed.DUNGEON_FOLDERS)),
        ("pots.ts SUPPLIES", ts_const("pots.ts", "SUPPLIES"), "rando_seed.py POT_WORLD", list(rando_seed.POT_WORLD)),
        ("holders.ts NUT_BAGS[0]", ts_const("holders.ts", "NUT_BAGS")[:1], "rando_seed.py FIRST_BAG_WORDS",
         [b for b in rando_seed.FIRST_BAG_WORDS if "Nut" in b]),
        ("holders.ts STICK_BAGS[0]", ts_const("holders.ts", "STICK_BAGS")[:1], "rando_seed.py FIRST_BAG_WORDS",
         [b for b in rando_seed.FIRST_BAG_WORDS if "Stick" in b]),
        # (the radii Willow Woods's game code used, OOT_*_NEAR, that the port copied)
        ("gifts.ts NEAR", ts_const("gifts.ts", "NEAR"), "hos_main.c OOT_CHECK_NEAR", c_define("OOT_CHECK_NEAR")),
        ("hints.ts NEAR", ts_const("hints.ts", "NEAR"), "hos_main.c OOT_STONE_NEAR", c_define("OOT_STONE_NEAR")),
        ("jabu.ts NEAR", ts_const("jabu.ts", "NEAR"), "hos_main.c OOT_JABU_NEAR", c_define("OOT_JABU_NEAR")),
        ("jabu.ts ARM", ts_const("jabu.ts", "ARM"), "hos_main.c OOT_JABU_ARM", c_define("OOT_JABU_ARM")),
        ("doors.ts BOSS_NEAR", ts_const("doors.ts", "BOSS_NEAR"), "hos_main.c OOT_BOSS_ROOM_NEAR", c_define("OOT_BOSS_ROOM_NEAR")),
    ]
    for ts_name, ts_value, py_name, py_value in pairs:
        assert ts_value == py_value, "%s is %r, %s %r: copy the source's value (or change both)" % (ts_name, ts_value, py_name, py_value)
    # (the families: each of the seed maker's progressive tiers is a whole family of progressive.ts, smallest first)
    families = [[tier[0] for tier in f] for f in ts_const("progressive.ts", "FAMILIES")]
    for tiers in rando_seed.PROGRESSIVE_TIERS:
        assert list(tiers) in families, "rando_seed.py PROGRESSIVE_TIERS %r is no family of progressive.ts FAMILIES" % (tiers,)
    # (every letter a seed's rule can hold, CHECK_CODES, is one the Checks page's logic knows: else it reads "?")
    import re
    with open(os.path.join(HERE, "..", "willow-woods", "src", "logic.ts"), encoding="utf-8") as f:
        logic = f.read()
    block = logic[logic.index("export const LOGIC"):]
    block = block[:block.index("\n};")]
    letters = set(re.findall(r"^\s*([A-Z][A-Z0-9]):\s*\{", block, re.M))
    missing = sorted(set(rando_seed.CHECK_CODES.values()) - letters)
    assert not missing, "rando_seed.py CHECK_CODES letters logic.ts LOGIC does not know: %s" % missing


def test_seed_mod_script():
    """The seed mod given the seed's data files and its script (2026-12-10: the Willow Woods mod reads the seed from it
    first, willow-woods/src/seedfiles.ts); the script mod keeps its own copy, and a seed mod made before has none."""
    import shutil
    import tomllib
    import seed_to_mod
    import make_package
    script = seed_to_mod.seed_script()
    repo_script = os.path.join(HERE, "..", seed_to_mod.SEED_SCRIPT)
    assert script and os.path.samefile(script, os.path.join(repo_script, "src", "main.ts")), script
    with open(os.path.join(repo_script, "mod.toml"), "rb") as f:
        own = tomllib.load(f)
    run = tomllib.loads("\n".join(seed_to_mod.SEED_SCRIPT_LINES))
    assert {k: own[k] for k in run} == run, "the lines written into a seed mod are the script's own manifest's"
    assert own["settings"] == tomllib.loads(seed_to_mod.SEED_SETTINGS)["settings"], "and its settings"
    import make_package
    assert make_package.SEED_NONE == seed_to_mod.NO_SEED
    assert own["id"] == longshot_seed.SEED_MOD[0]
    with open(os.path.join(repo_script, "data", "seed.json"), encoding="utf-8") as f:
        assert json.load(f)["seed"] == "seed-mod-test", "its data is the tests' made-up seed, never a real one"
    assert seed_to_mod.SEED_SCRIPT in make_package.MODS, "a package carries the script"
    assert seed_to_mod.SEED_SCRIPT not in [folder for _, folder in longshot_seed.MODS], "never a mod of the profile itself"
    with tempfile.TemporaryDirectory() as d:
        mod, seed = os.path.join(d, "willow-woods"), os.path.join(d, "willow-woods-seed")
        os.makedirs(os.path.join(mod, "data"))
        os.makedirs(os.path.join(seed, "data"))
        assert seed_to_mod.script_seed_mod(mod, seed, script) is None, "no seed mod manifest"
        longshot_seed.write_seed_manifest(seed, 42)
        with open(os.path.join(seed, "mod.toml"), encoding="utf-8") as f:
            made = f.read()
        assert seed_to_mod.script_seed_mod(mod, seed, script) is None, "no seed in the script mod"
        for name, value in (("seed.json", {"seed": "42", "checkParts": 1}), ("checks-0.json", [1]), ("qol.json", {}), ("other.json", {})):
            with open(os.path.join(mod, "data", name), "w", encoding="utf-8") as f:
                json.dump(value, f)
        with open(os.path.join(seed, "data", "checks-5.json"), "w") as f:
            f.write("[]")   # (an earlier seed's part)
        assert seed_to_mod.script_seed_mod(mod, seed, None) is None, "no script"
        assert seed_to_mod.script_seed_mod(mod, seed, script) == ["qol.json", "seed.json"], "one check: no parts"
        assert sorted(os.listdir(os.path.join(seed, "data"))) == ["qol.json", "seed.json"], "the earlier part gone"
        with open(os.path.join(seed, "data", "seed.json"), encoding="utf-8") as f:
            assert json.load(f) == {"seed": "42", "checks": [1]}
        many = [{"id": "c%d" % n} for n in range(seed_to_mod.SEED_MOD_PART + 1)]
        seed_to_mod.write_seed(mod, {"seed": "42", "checks": many})
        assert seed_to_mod.script_seed_mod(mod, seed, script) == ["checks-0.json", "checks-1.json", "qol.json", "seed.json"]
        assert seed_to_mod.read_mod_data(seed) == {"seed": "42", "checks": many}, "the same seed, in smaller parts"
        assert sorted(os.listdir(os.path.join(mod, "data"))) == ["other.json", "qol.json", "seed.json"], "the script mod's own as written"
        with open(os.path.join(seed, "src", "main.ts"), encoding="utf-8") as f, open(script, encoding="utf-8") as g:
            assert f.read() == g.read()
        assert sorted(os.listdir(os.path.join(seed, "src"))) == sorted(
            n for n in os.listdir(os.path.dirname(script)) if n.endswith((".ts", ".tsx"))), "the script's every module"
        assert "content.ts" in os.listdir(os.path.join(seed, "src")) and "picture.tsx" in os.listdir(os.path.join(seed, "src"))
        with open(os.path.join(seed, "mod.toml"), "rb") as f:
            m = tomllib.load(f)
        assert m["entry"] == "src/main.ts" and m["runtime"] == "js" and m["content"] == "src/content.ts"
        assert m["exports"] == ["part", "format", "plan", "setPlan", "pictures", "showPictures"]
        assert m["permissions"] == ["content.add", "ui.settings"]
        assert [x["id"] for x in m["settings"]] == ["shelf_plan"] and m["settings"][0]["restart"] is True
        assert m["name"] == "Willow Woods: seed 42" and m["game"] == {"builds": ["*"]}, "the rest kept"
        with open(os.path.join(seed, "mod.toml"), encoding="utf-8") as f:
            once = f.read()
        seed_to_mod.script_seed_mod(mod, seed, script)
        with open(os.path.join(seed, "mod.toml"), encoding="utf-8") as f:
            assert f.read() == once, "the lines once, given again"
        said = longshot_seed.give_seed_mod(mod, seed)
        assert "the seed mod: its script and 4 data files added" in said and "moved out of the Willow Woods mod: data" in said, said
        assert seed_to_mod.read_mod_data(mod) == seed_to_mod.NO_SEED and os.listdir(os.path.join(mod, "data")) == ["seed.json"], \
            "the script mod's seed moved out: a package's no-seed file in its place"
        assert seed_to_mod.read_mod_data(seed) == {"seed": "42", "checks": many}, "the seed mod's kept"
        said = longshot_seed.give_seed_mod(mod, seed)
        assert "4 data files" in said and "moved out" not in said, "given again: the seed mod's own, nothing to move"
        assert seed_to_mod.unscript_seed_mod(seed) is True
        with open(os.path.join(seed, "mod.toml"), encoding="utf-8") as f:
            assert f.read() == made, "as the seed maker wrote it before"
        assert not os.path.exists(os.path.join(seed, "src")) and not os.path.exists(os.path.join(seed, "data"))
        assert seed_to_mod.unscript_seed_mod(seed) is False
        assert "no script added" in longshot_seed.give_seed_mod(mod, os.path.join(d, "gone"))
        shutil.rmtree(seed)



def test_seed_mod_alone():
    """Since 2026-12-10 (step 2 of the mod index) a new seed is written into the seed mod alone: its data in the seed
    mod's smaller parts, its qol, the map pictures (made once a profile, copied in), Triforce Hunt's patches; the Willow
    Woods mod's folder is left as released, and a copy of the mods never brings this repository's tests' seed in."""
    import seed_to_mod
    with tempfile.TemporaryDirectory() as d:
        profile = os.path.join(d, "profile")
        mod, seed = os.path.join(profile, "mods", "willow-woods"), os.path.join(profile, "mods", "willow-woods-seed")
        os.makedirs(seed)
        longshot_seed.write_seed_manifest(seed, 7)
        assert seed_to_mod.is_seed_mod(seed) and not seed_to_mod.is_seed_mod(mod)
        many = [{"id": "c%d" % n} for n in range(seed_to_mod.SEED_MOD_PART + 1)]
        seed_to_mod.write_seed(seed, {"seed": "7", "checks": many, "triforce": 3})
        assert sorted(os.listdir(os.path.join(seed, "data"))) == ["checks-0.json", "checks-1.json", "seed.json"], "the seed mod's parts"
        longshot_seed.write_qol(seed, {})
        # (the copy of the mods: never the repository's data/ (the tests' seed) or maps/ in the profile)
        longshot_seed.copy_mods(os.path.join(HERE, ".."), os.path.join(profile, "mods"))
        assert not os.path.exists(os.path.join(mod, "data")) and not os.path.exists(os.path.join(mod, "maps"))
        assert os.path.isdir(os.path.join(mod, seed_to_mod.TRIFORCE_PATCHES)), "the patches' source ships with the mod"
        names = seed_to_mod.triforce_patches(mod, True, seed)
        assert names and all(os.path.isfile(os.path.join(seed, "patches", *n.split("/"))) for n in names)
        assert not os.path.exists(os.path.join(mod, "patches")), "into the seed mod, not the mod's own"
        assert seed_to_mod.triforce_patches(mod, False, seed) == [] and not any(
            os.path.isfile(os.path.join(seed, "patches", *n.split("/"))) for n in names)
        # (the map pictures: made once into the seed maker's folder, copied into each seed's mod)
        cache = longshot_seed.map_cache(seed)
        assert cache == os.path.join(profile, longshot_seed.WORK, "maps")
        fake_pictures(cache)
        import map_pictures
        assert map_pictures.made(cache) == 2
        assert longshot_seed.give_pictures(None, seed, None) is None, "made before: copied, nothing to say"
        assert sorted(os.listdir(os.path.join(seed, "maps"))) == sorted(os.listdir(cache))
        said = longshot_seed.give_seed_mod(mod, seed, take=False)
        assert "4 data files" in said and "moved out" not in said, said   # (two parts, seed, qol)
        assert seed_to_mod.read_mod_data(seed)["checks"] == many
        assert not os.path.exists(os.path.join(mod, "data")), "nothing written into the Willow Woods mod"
        # (a profile of before: the script mod held the seed and the pictures; they move out, the pictures kept once)
        shutil_rmtree(cache)
        fake_pictures(os.path.join(mod, "maps"))
        seed_to_mod.write_seed(mod, {"seed": "7", "checks": many})
        os.makedirs(os.path.join(mod, "patches"))
        assert longshot_seed.clear_script_mod(mod, seed) == ["data", "maps", "patches"]
        assert map_pictures.made(cache) == 2, "the pictures kept in the seed maker's folder"
        assert seed_to_mod.read_mod_data(mod) == seed_to_mod.NO_SEED
        assert longshot_seed.clear_script_mod(mod, seed) == [], "once"
        # (a kept seed's additions pass over the no-seed file: it stays as it is, never a seed of its own)
        assert seed_to_mod.add_pots(mod, seed) == 0 and seed_to_mod.add_flags(mod, {"f": 1}) == 0
        assert seed_to_mod.read_mod_data(mod) == seed_to_mod.NO_SEED


def fake_pictures(out):
    """two made-up map pictures in out, as map_pictures.make leaves them"""
    import map_pictures
    os.makedirs(out)
    for name in ("a.png", "b.png"):
        open(os.path.join(out, name), "wb").close()
    with open(os.path.join(out, "index.json"), "w") as f:
        json.dump([{"src": "maps/a.png"}, {"src": "maps/b.png"}], f)
    with open(os.path.join(out, map_pictures.MADE), "w") as f:
        f.write("map pictures %d 2\n" % map_pictures.VERSION)


def shutil_rmtree(path):
    import shutil
    shutil.rmtree(path)


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok - %s" % name)
