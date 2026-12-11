"""Checks of the testing tools (tools/log_scan.py, tools/scenario_run.py), with no game: python -I tools/test_run_tools.py"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import log_scan  # noqa: E402

MT = "[hos sead::MainThread] "


def test_scan_finds_a_mods_own_bad_news():
    # (the owner, 2026-12-07: written as info, on every run, read by no one)
    lines = [MT + "mod runtime: willowwoods/free-scarecrow: free scarecrow: the Bools' layout NOT as expected: they are left as they are",
             MT + "mod runtime: willowwoods/willow-woods: pieces: TBox_DekuNutBundle for Piece of Heart, Lon Lon Ranch: true",
             MT + "mod runtime: willowwoods/willow-woods: pieces: Piece of Heart, Lon Lon Ranch taken: it gives X, not the game's own (piece)"]
    found = log_scan.scan(lines)
    assert [f[0] for f in found] == ["WARN"] and "NOT as expected" in found[0][1], found


def test_scan_kinds():
    lines = [
        MT + "[warn] mod runtime: willowwoods/willow-woods: flag X: not set: WriteRefusedError",
        MT + "[warn] script runtime: willowwoods/willow-woods: its script ran 12.5 ms of CPU in one frame (more than 4 ms is warned about, more than 50 ms is a fault): 12.5 ms",
        MT + "[warn] script runtime: willowwoods/willow-woods: its script ran 14.0 ms of CPU in one frame (more than 4 ms is warned about, more than 50 ms is a fault): 14.0 ms",
        MT + "script runtime: willowwoods/willow-woods: TypeError: cannot read x of undefined",
        MT + "[error] mods: something broke",
        MT + "mod runtime: willowwoods/willow-woods: starting item Item_Sword_Kokiri",
        MT + "[debug] mod runtime: willowwoods/willow-woods: write not now (not in play): game.flags.set PlayerStatus.Life 12",
        "[hos host] [warn] mods: willowwoods/willow-woods: its folder mods/willow-woods is not in the profile",
        "[hos host] vk: 1008 presents, 60.0 fps",
        MT + "mod runtime: willowwoods/willow-woods: SCN x-1 FAIL step 7 (y): not done in 20 s",
        MT + "[warn] script runtime: system/menu: its script ran 3.1 ms of CPU in one frame (more than 2 ms is warned about)",
    ]
    found = log_scan.scan(lines)
    kinds = [f[0] for f in found]
    assert kinds == ["FAULT", "FAULT", "WARN", "SLOW"], found
    slow = found[-1]
    assert slow[2] == 2 and slow[3] == 2 and "14.0 ms" in slow[1], "one entry a mod, its first line, its slowest words"
    assert log_scan.scan(lines, start=6) == [], "from a line on: the earlier lines are not read"
    assert "nothing found" in log_scan.report([]) and "2 FAULT" in log_scan.report(found)



def test_scenario_heads_and_fill():
    import scenario_run as sr
    head = sr.heads("// needs: rando_a=1 rando_b=2\n// expect-log: pieces: \\S+ for X\n// within: 60\ncode")
    assert head == {"needs": [("rando_a", "1"), ("rando_b", "2")], "pins": [], "expect-log": ["pieces: \\S+ for X"],
                    "expect-text": [], "refuse-log": [], "within": 60.0, "skip": None}, head
    assert sr.unmet(head["needs"], {"rando_a": "1", "rando_b": "2"}) == ""
    assert "rando_b=2 (the seed has 0)" in sr.unmet(head["needs"], {"rando_a": "1", "rando_b": "0"})
    checks = [{"name": "Piece of Heart, Lon Lon Ranch", "id": "88", "at": [1, 2, 3]}]
    assert sr.fill("const C = {{check:Piece of Heart, Lon Lon Ranch}};", checks) == 'const C = {"name": "Piece of Heart, Lon Lon Ranch", "id": "88", "at": [1, 2, 3]};'
    assert sr.fill("const A = {{checks}};", checks).startswith('const A = [{"name": "Piece of Heart')
    assert sr.fill("R = {{seed:keyrings}}; N = {{seed:none}};", checks, {"keyrings": {"FireTemple": 8}}) == 'R = {"FireTemple": 8}; N = null;'
    try:
        sr.fill("{{check:Nowhere}}", checks)
    except ValueError:
        pass
    else:
        raise AssertionError("a check the seed lacks is said")
    names = sorted(f for f in os.listdir(sr.SCENARIOS) if f.startswith("scn_") and f != sr.LIB)
    assert names, "the scenarios are there"
    for f in names:
        with open(os.path.join(sr.SCENARIOS, f), encoding="utf-8") as fh:
            text = fh.read()
        assert "export default" in text and './scn_lib.ts"' in text, f


def test_scenario_verdict():
    import scenario_run as sr
    v = sr.Verdict("r")
    assert v.line("STEP 1 wait 4 s", 0) is None and v.steps == ["1 wait 4 s"]
    assert v.line("PRESS A 6", 1) == ("A", 6)
    assert v.line("SEE movie - HyruleField child 1.0,2.0,3.0 12", 2) is None
    assert v.line("SEE movie - HyruleField child 1.0,2.0,3.0 12", 2 + sr.ANSWER_AFTER) == ("A", 6), "a talk waiting: A once"
    assert v.line("SEE movie - HyruleField child 1.0,2.0,3.0 12", 2 + sr.HUNG_AFTER - 1) is None and v.result is None
    v.line("SEE movie - HyruleField child 1.0,2.0,3.0 12", 2 + sr.HUNG_AFTER)
    assert v.result == "FAIL" and v.why.startswith("HUNG"), "still outside play for HUNG_AFTER seconds: a hang"
    w = sr.Verdict("r")
    w.line("SEE play - HyruleField child 1.0,2.0,3.0 12", 0)
    w.line("SEE play - HyruleField child 1.0,2.0,3.0 12", 100)
    assert w.result is None, "still in play is no hang (a step that waits)"
    assert w.line("SEE play - HyruleField child 1.0,2.0,3.0 0", 101) == ("A", 6), "a game over: Try Again"
    w.line("PASS", 102)
    w.line("FAIL step 2 (x): late", 103)
    assert (w.result, w.why) == ("PASS", ""), "the first verdict stands"
    s = sr.Verdict("r")
    s.line("SEE movie - KokiriForest child 1.0,2.0,3.0 12", 0)
    for t in range(4, 4 * 20, 4):   # (a shop's screens: still, while the scenario presses every few seconds)
        assert s.line("PRESS A 6", t) == ("A", 6)
        assert s.line("SEE movie - KokiriForest child 1.0,2.0,3.0 12", t + 1) is None
    assert s.result is None, "a scenario still pressing is no hang, and no A is pressed for it"
    from log_scan import kind_of
    assert kind_of("] mod runtime: willowwoods/willow-woods: sales: The Kokiri shop: shelf 2, 10 rupees bought "
                   "(its item came): no longer for sale") is None, "a shelf bought is no warning"


def test_grants_kept_and_turning_allowed():
    import json
    import tempfile
    import scenario_run
    with tempfile.TemporaryDirectory() as d:
        old, new, toml = (os.path.join(d, n) for n in ("old.json", "new.json", "mod.toml"))
        with open(old, "w", encoding="utf-8") as f:
            json.dump({"mods": [{"id": "willowwoods/willow-woods", "granted": ["actors.write", "state.read"]}]}, f)
        with open(new, "w", encoding="utf-8") as f:
            json.dump({"mods": [{"id": "willowwoods/willow-woods", "granted": ["state.read"]}, {"id": "other/mod"}]}, f)
        kept = scenario_run.granted(old)
        assert kept == ["actors.write", "state.read"], kept
        assert scenario_run.granted(os.path.join(d, "none.json")) is None, "no last profile: nothing kept"
        scenario_run.grant_again(new, kept)
        with open(new, encoding="utf-8") as f:
            mods = json.load(f)["mods"]
        assert mods[0]["granted"] == ["actors.write", "state.read"], mods
        assert "granted" not in mods[1], "another mod's entry left alone"
        with open(toml, "w", encoding="utf-8") as f:
            f.write('id = "x"\npermissions = ["state.read"]\noptionalPermissions = ["actors.pose"]\n')
        scenario_run.allow_turning(toml)
        scenario_run.allow_turning(toml)
        with open(toml, encoding="utf-8") as f:
            text = f.read()
        assert 'permissions = ["actors.pose", "camera.write", "actors.write", "state.read"]' in text, ("added once", text)
        assert "optionalPermissions" not in text, ("taken out of the optional list, the empty list gone", text)
        repo = os.path.join(d, "repo.toml")
        with open(repo, "w", encoding="utf-8") as f:
            f.write('id = "y"\npermissions = ["state.read", "input.read"]\n')
        scenario_run.use_permissions(toml, repo)
        with open(toml, encoding="utf-8") as f:
            text = f.read()
        assert text == 'id = "x"\npermissions = ["state.read", "input.read"]\n', text


def test_release_checks():
    """tools/release.py's checks find what slipped into releases before (no release line, a seed, a map picture, this
    PC's name), and pass a right package"""
    import json
    import tempfile
    import zipfile
    import release
    tag = "v0.1.0-pre99"
    with tempfile.TemporaryDirectory() as d:
        pkg = os.path.join(d, "pkg")
        site = os.path.join(pkg, "python", "Lib", "site-packages")
        data = os.path.join(pkg, "mods", "willow-woods", "data")
        for folder in (os.path.join(site, "zstandard"), os.path.join(site, "texture2ddecoder"), data, os.path.join(pkg, "tools")):
            os.makedirs(folder)
        files = {"VERSION.txt": "Willow Woods for Longshot\nrelease: %s\n" % tag, "Seed builder.bat": "x", "Play Willow Woods.bat": "x",
                 "README.txt": "x", "LICENSE": "x", os.path.join("tools", "seed_builder.py"): "x",
                 os.path.join("mods", "willow-woods", "data", "seed.json"): json.dumps({"seed": "none"})}
        for rel, text in files.items():
            with open(os.path.join(pkg, rel), "w", encoding="utf-8") as f:
                f.write(text)
        assert release.package_problems(pkg, tag) == [], release.package_problems(pkg, tag)
        assert any("release: v0.1.0-pre98" in b for b in release.package_problems(pkg, "v0.1.0-pre98")), "the wrong tag"
        with open(os.path.join(data, "seed.json"), "w", encoding="utf-8") as f:
            json.dump({"seed": "123"}, f)
        os.makedirs(os.path.join(pkg, "mods", "willow-woods", "maps"))
        bad = release.package_problems(pkg, tag)
        assert any("holds a seed" in b for b in bad) and any("maps" in b for b in bad), bad
        with open(os.path.join(pkg, "tools", "notes.txt"), "w", encoding="utf-8") as f:
            f.write("made in C:\\Users\\someone\\Hookshot")
        assert release.scan_private(pkg, ["C:\\Users\\someone", "nobody"]) == [(os.path.join("tools", "notes.txt"), "C:\\Users\\someone")]
        out = os.path.join(d, "WillowWoodsForLongshot-%s.zip" % tag)
        names = release.zip_package(pkg, out)
        assert all(n.startswith("WillowWoodsForLongshot/") for n in names) and release.zip_problems(out, tag) == []
        wrong = os.path.join(d, "Willow.zip")
        with zipfile.ZipFile(wrong, "w") as z:
            z.writestr("pkg/README.txt", "x")
        assert len(release.zip_problems(wrong, tag)) == 2, "a wrong name and a wrong top folder"
    words = release.private_words(["extra"])
    assert "extra" in words and os.path.expanduser("~") in words


def test_ls_read_points_the_readers_at_a_profile():
    import tempfile
    import time
    import types
    import ls_read
    with tempfile.TemporaryDirectory() as profile:
        game = os.path.join(profile, "willow-woods-seed-maker", "romfs", "Logic")
        seed = os.path.join(profile, "mods", "willow-woods-seed", "romfs", "Logic")
        os.makedirs(game)
        os.makedirs(seed)
        for folder in (game, seed):
            open(os.path.join(folder, "a.ainb"), "w").close()
        open(os.path.join(game, "b.ainb"), "w").close()
        fake = types.SimpleNamespace(path_of=lambda rel, modded=False: "the old one")
        ls_read.point(fake, profile)
        assert fake.ROMFS == os.path.join(profile, "willow-woods-seed-maker", "romfs")
        assert fake.path_of("Logic/a.ainb") == os.path.join(game, "a.ainb")
        assert fake.path_of("Logic/a.ainb", True) == os.path.join(seed, "a.ainb"), "modded: the seed's file first"
        assert fake.path_of("Logic/b.ainb", True) == os.path.join(game, "b.ainb"), "modded: the game's when the seed has none"
        saves = os.path.join(profile, "saves", "save", "acc")
        for n, slot in enumerate(("slot_00", "slot_03")):
            os.makedirs(os.path.join(saves, slot))
            path = os.path.join(saves, slot, "progress.sav")
            open(path, "w").close()
            os.utime(path, (time.time() + n, time.time() + n))
        assert ls_read.newest_save(saves).endswith(os.path.join("slot_03", "progress.sav"))
        assert ls_read.newest_save(saves, "slot_00").endswith(os.path.join("slot_00", "progress.sav"))
        assert ls_read.newest_save(os.path.join(profile, "none")) is None


def test_runner_asks_for_allow_and_sets_the_build_user_aside():
    """the runner says which permissions the game will ask for, sees the game waiting for them, and moves a driven
    run's build user folder aside (its longshot_mod_items.txt gave one run's items again in the next, 2026-12-07)"""
    import tempfile
    import scenario_run as sr
    line = ("[hos sead::MainThread] [warn] mods: willowwoods/willow-woods 0.1.0: not started: it waits for the player to "
            "grant: gfx.world, input.read. The game asks; they can be granted in profile.json too")
    assert sr.WAITS_GRANT.search(line).group(1) == "gfx.world, input.read"
    with tempfile.TemporaryDirectory() as d:
        toml = os.path.join(d, "mod.toml")
        with open(toml, "w", encoding="utf-8") as f:
            f.write('id = "x"\npermissions = ["state.read", "gfx.world", "actors.write"]\n')
        assert sr.to_allow(toml, ["state.read", "actors.write"]) == ["gfx.world"]
        assert sr.to_allow(toml, None) == ["state.read", "gfx.world", "actors.write"], "no last run: every one"
        user = os.path.join(d, "v1", "builds", "abc", "user")
        os.makedirs(user)
        os.makedirs(os.path.join(d, "v1", "builds", "def"))
        assert sr.builds_user(d) == [user]
        moved = sr.set_users_aside(d)
        assert len(moved) == 1 and ".from-driven-runs-" in moved[0] and os.path.isdir(moved[0]) and not os.path.exists(user)
        assert sr.set_users_aside(d) == [] and sr.builds_user(d) == []


def test_heads_pins_expect_text_and_skip():
    """the new heads: pins (a check's name with commas and spaces), expect-text (plain words: brackets as they are,
    f4d8c1ad) and skip; scn_health-boss is skipped by its head"""
    import scenario_run as sr
    head = sr.heads("// pins: Chest (Deku Seeds), Lon Lon Ranch = Item_Hookshot\n// pins: KokiriForest|(-54.2, 112.3 = Item_Bomb\n"
                    "// expect-text: holders: [bombs] given\n// skip: the boss door stops the trip\ncode")
    assert head["pins"] == [("Chest (Deku Seeds), Lon Lon Ranch", "Item_Hookshot"), ("KokiriForest|(-54.2, 112.3", "Item_Bomb")], head
    assert head["expect-text"] == ["holders: [bombs] given"] and head["skip"] == "the boss door stops the trip"
    lines = ["x mod runtime: willowwoods/willow-woods: holders: [bombs] given"]
    assert sr.missed(head, lines) == "", "plain words found, brackets and all"
    assert "never said" in sr.missed(head, ["holders: bombs given"])
    assert "never said /a\\[/" in sr.missed({"expect-log": ["a\\["], "expect-text": []}, ["a"]), "expect-log is still a regex"
    refuse = sr.heads("// refuse-log: put out .no such")
    assert refuse["refuse-log"] == ["put out .no such"], refuse
    assert sr.missed(refuse, ["arrows: x put out (no such arrow held)"]).startswith("the log said /put out .no such/ 1 times"), "a refused line fails"
    assert sr.missed(refuse, ["arrows: nothing"]) == "", "no refused line: passes"
    assert sr.scenario_head("health-boss")["skip"], "scn_health-boss has never passed: skipped by its head"


def _seed_folder(path, rows):
    """a seed mod's checks.txt: rows of (area, name, folder, "x y z", item)"""
    os.makedirs(path, exist_ok=True)
    with open(os.path.join(path, "checks.txt"), "w", encoding="utf-8") as f:
        f.write("# The checks of this seed\n")
        for area, name, folder, place, item in rows:
            f.write("%s|%s|%s|CA|%s|-|0123456789abcdef|%s\n" % (area, name, folder, place, item))
        open(os.path.join(path, "rando_stamp.txt"), "w").write("seed 1\n")


ROWS = [("Kokiri Forest", "Chest #1", "KokiriForest", "-54.2 112.3 -40.9", "Item_Hookshot"),
        ("Market", "Chest #1", "Market", "-0.0 97.2 -9.5", "TBox_Rupee_Red"),
        ("Hyrule Field", "Piece of Heart, Lon Lon Ranch", "HyruleField", "1.0 2.0 3.0", "Obj_Heart_Piece")]


def test_seed_plan_groups_and_pins():
    """--make-seed's plan: scenarios the test profile's seed meets run on it; the others are grouped by what they want,
    one seed a group; a pin is written as the seed maker's test_pins.txt reads it"""
    import tempfile
    import scenario_run as sr
    with tempfile.TemporaryDirectory() as d:
        _seed_folder(d, ROWS)
        checks = sr.seed_checks(d)
    assert "Chest #1" not in checks and checks["Market: Chest #1"]["folder"] == "Market", "a name two areas share needs its area"
    assert sr.pin_line("Kokiri Forest: Chest #1", "Item_Bomb", checks) == "KokiriForest|(-54.2, 112.3, -40.9)|Item_Bomb"
    assert sr.pin_line("Market: Chest #1", "X", checks) == "Market|(-0.0, 97.2, -9.5)|X"
    assert sr.pin_line("Market|(-0.0, 97", "X", checks) == "Market|(-0.0, 97|X", "a spot as the pin file writes it"
    try:
        sr.pin_line("Nowhere", "X", checks)
    except ValueError:
        pass
    else:
        raise AssertionError("a check the seed lacks is said")
    assert sr.pins_unmet([("Kokiri Forest: Chest #1", "Item_Hookshot")], checks) == ""
    assert "the seed has TBox_Rupee_Red" in sr.pins_unmet([("Market|(-0.0, 97.2", "Item_Bomb")], checks)
    ini = {"rando_on": "1", "rando_seed": "5", "rando_x": "0"}
    h = lambda needs=(), pins=(), skip=None: {"needs": list(needs), "pins": list(pins), "skip": skip}
    head_of = {"met": h([("rando_on", "1")], [("Kokiri Forest: Chest #1", "Item_Hookshot")]),
               "a": h([("rando_x", "1")]), "b": h([("rando_x", "1")]),
               "c": h([], [("Piece of Heart, Lon Lon Ranch", "Item_Bomb")]), "off": h(skip="never passed")}
    groups, skipped = sr.plan(head_of, ini, checks, True)
    assert skipped == ["off"]
    assert [g["names"] for g in groups] == [["met"], ["a", "b"], ["c"]], groups
    assert groups[0]["key"] is None and groups[1]["key"] != groups[2]["key"], "same wants, one seed; other wants, another"
    assert groups[1]["key"] == sr.seed_key(dict(ini, rando_seed="99"), [("rando_x", "1")], []), "the seed number is not a want"
    assert groups[1]["key"] != sr.seed_key(dict(ini, rando_y="1"), [("rando_x", "1")], []), "new settings, a new seed"
    assert 0 <= sr.seed_number(groups[1]["key"]) < 2 ** 31
    plain, _ = sr.plan(head_of, ini, checks, False)
    assert [g["names"] for g in plain] == [["met", "a", "b", "c"]], "no --make-seed: all on the test profile's seed"
    words = sr.plan_words(groups, skipped, ini, checks, "T:/copy")
    assert "pin: HyruleField|(1.0, 2.0, 3.0)|Item_Bomb" in words and "with rando_x=1" in words and "to be made" in words, words
    try:
        sr.plan({"x": h([], [("Nowhere", "Item_Bomb")])}, ini, checks, True)
    except ValueError:
        pass
    else:
        raise AssertionError("a pin naming no check stops the plan before any game")


def _tree(path):
    import hashlib
    out = {}
    for dp, _, files in os.walk(path):
        for fn in files:
            out[os.path.relpath(os.path.join(dp, fn), path)] = hashlib.sha256(open(os.path.join(dp, fn), "rb").read()).hexdigest()
    return out


def test_make_seed_in_the_runners_own_folder():
    """a made seed is made in <test copy>/scenario-seeds/<key> from the test profile's files, with its pins beside a copy
    of the seed maker, and made once; the test profile is not changed, and nothing outside scenario-seeds is written"""
    import json
    import tempfile
    import types
    import longshot_seed
    import scenario_run as sr
    with tempfile.TemporaryDirectory() as copy:
        src = os.path.join(copy, "profile")
        _seed_folder(os.path.join(src, "mods", "willow-woods-seed"), ROWS)
        os.makedirs(os.path.join(src, "mods", "willow-woods"))
        romfs = os.path.join(src, "willow-woods-seed-maker", "romfs")
        for rel in longshot_seed.ROMFS_KEEP + (longshot_seed.ROMFS_READY,):
            os.makedirs(os.path.dirname(os.path.join(romfs, rel)), exist_ok=True)
            open(os.path.join(romfs, rel), "w").close()
        with open(os.path.join(src, "willow-woods-seed-maker", "hookshot_options.ini"), "w") as f:
            f.write("rando_on=1\nrando_seed=5\nrando_x=0\n")
        with open(os.path.join(src, "profile.json"), "w") as f:
            json.dump({"mods": []}, f)
        rando = os.path.join(copy, "rando-src")
        os.makedirs(rando)
        open(os.path.join(rando, "rando_seed.py"), "w").close()
        open(os.path.join(rando, sr.PIN_FILE), "w").write("Old|pin|X\n")   # (a pin file of the source's: not copied)
        before = _tree(src)
        calls = []

        def run(cmd, **kw):
            calls.append(cmd)
            home = cmd[cmd.index("--profile") + 1]
            _seed_folder(os.path.join(home, "mods", "willow-woods-seed"), ROWS)
            return types.SimpleNamespace(returncode=0, stdout="seed made", stderr="")
        group = {"key": "abc123", "needs": [("rando_x", "1")], "pins": [("Kokiri Forest: Chest #1", "Item_Bomb")], "names": ["s"]}
        home = sr.make_seed(copy, group, run, rando)
        assert home == os.path.join(copy, sr.SEEDS, "abc123") and len(calls) == 1
        cmd = calls[0]
        assert cmd[cmd.index("--seed") + 1] == str(sr.seed_number("abc123")) and cmd[cmd.index("--romfs") + 1] == romfs
        pins_at = cmd[cmd.index("--rando") + 1]
        assert pins_at == os.path.join(copy, sr.SEEDS, "rando")
        with open(os.path.join(pins_at, sr.PIN_FILE), encoding="utf-8") as f:
            assert "KokiriForest|(-54.2, 112.3, -40.9)|Item_Bomb" in f.read().splitlines()
        assert open(os.path.join(rando, sr.PIN_FILE)).read() == "Old|pin|X\n", "the source seed maker's own copy untouched"
        opts = longshot_seed.options(cmd[cmd.index("--options") + 1])
        assert opts["rando_x"] == "1" and opts["rando_seed"] == str(sr.seed_number("abc123")) and opts["rando_on"] == "1"
        assert _tree(src) == before, "the test profile is not changed"
        assert sorted(os.listdir(copy)) == ["profile", "rando-src", sr.SEEDS]
        assert sr.make_seed(copy, group, run, rando) == home and len(calls) == 1, "made once, kept"
        for bad in (src, os.path.join(copy, sr.SEEDS), os.path.join(copy, sr.SEEDS + "-x", "k")):
            try:
                sr.runner_own(bad, copy)
            except SystemExit:
                pass
            else:
                raise AssertionError("%s is not the runner's own" % bad)

        def fails(cmd, **kw):
            return types.SimpleNamespace(returncode=1, stdout="", stderr="test pin: 0 spots match")
        try:
            sr.make_seed(copy, dict(group, key="def456"), fails, rando)
        except SystemExit as e:
            assert "0 spots match" in str(e)
        else:
            raise AssertionError("a seed not made stops the run, saying why")
        assert not os.path.isfile(os.path.join(copy, sr.SEEDS, "def456", sr.MADE)), "a failed seed is not kept as made"


def test_grant_record_backed_up_and_put_back():
    """Longshot's grant record (every profile's, bug 235): backed up before a run, put back after, the added lines said;
    a kept game's backup not overwritten; a record that was not there is taken away again"""
    import tempfile
    import scenario_run as sr
    with tempfile.TemporaryDirectory() as d:
        rec, backup, after = (os.path.join(d, n) for n in ("items.txt", "runs/backup.txt", "after.txt"))
        with open(rec, "w") as f:
            f.write("g 4 1 willowwoods/willow-woods Item_Bomb k1\n")
        assert sr.keep_grants(rec, backup)
        with open(rec, "a") as f:
            f.write("g 4 1 willowwoods/willow-woods Item_Bow k2\ng 4 1 willowwoods/willow-woods Item_Bomb k1\n")
        assert not sr.keep_grants(rec, backup), "a backup there already (a kept game's) is the one kept"
        assert sr.grants_added(rec, backup) == ["g 4 1 willowwoods/willow-woods Item_Bow k2", "g 4 1 willowwoods/willow-woods Item_Bomb k1"]
        added = sr.put_grants_back(rec, backup, after)
        assert len(added) == 2 and open(rec).read() == "g 4 1 willowwoods/willow-woods Item_Bomb k1\n"
        assert not os.path.exists(backup) and "Item_Bow" in open(after).read(), "put back; the run's record kept aside"
        assert sr.put_grants_back(rec, backup) == [], "no backup: nothing done"
        os.remove(rec)
        assert sr.keep_grants(rec, backup)
        with open(rec, "w") as f:
            f.write("s 1 1 m i k\n")
        assert sr.put_grants_back(rec, backup) == ["s 1 1 m i k"] and not os.path.exists(rec), "none before: none after"
        assert "added 1 line;" in sr.grant_words(["x"], True) and "NOT put back" in sr.grant_words([], False)


def test_owner_profiles_hashed():
    """the owner's profiles hashed before and after (profile.json, trust.json, the mod list): unchanged, or what changed"""
    import tempfile
    import scenario_run as sr
    with tempfile.TemporaryDirectory() as root:
        for name in ("default", "p-1"):
            os.makedirs(os.path.join(root, name, "mods", "a"))
            open(os.path.join(root, name, "profile.json"), "w").write("{}")
            open(os.path.join(root, name, "mods", "a", "mod.toml"), "w").write("x")
        os.makedirs(os.path.join(root, "not-a-profile"))
        profiles = sr.owner_profiles(root)
        assert [os.path.basename(p) for p in profiles] == ["default", "p-1"]
        before = sr.profile_hashes(profiles)
        assert sr.owner_words(before, sr.profile_hashes(profiles)).startswith("owner's profile unchanged")
        open(os.path.join(root, "p-1", "mods", "a", "mod.toml"), "w").write("changed")
        open(os.path.join(root, "default", "profile.json"), "w").write('{"mods": []}')
        words = sr.owner_words(before, sr.profile_hashes(profiles))
        assert "CHANGED" in words and "default/profile.json" in words and "p-1/mods" in words and "p-1/profile.json" not in words, words
        assert sr.owner_profiles(os.path.join(root, "none")) == []


def test_allow_list_up_front():
    """before the game starts: one line naming every permission the game will ask for (the dev copy's, as prepare
    makes it, less what the scenario profile and the test profile granted)"""
    import json
    import tempfile
    import scenario_run as sr
    with tempfile.TemporaryDirectory() as copy:
        mod = os.path.join(copy, "profile", "mods", "willow-woods")
        os.makedirs(mod)
        with open(os.path.join(mod, "mod.toml"), "w") as f:
            f.write('id = "x"\npermissions = ["state.read", "input.read"]\n')
        with open(os.path.join(copy, "profile", "profile.json"), "w") as f:
            json.dump({"mods": [{"id": sr.MOD_ID, "granted": ["state.read"]}]}, f)
        os.makedirs(os.path.join(copy, "scenario-profile"))
        with open(os.path.join(copy, "scenario-profile", "profile.json"), "w") as f:
            json.dump({"mods": [{"id": sr.MOD_ID, "granted": ["actors.write"]}]}, f)
        asks = sr.asks_up_front(copy, True)
        assert sorted(asks) == ["actors.pose", "camera.write", "input.read"], asks
        with open(os.path.join(mod, "mod.toml")) as f:
            assert "camera.write" not in f.read(), "the test profile's own mod.toml is not changed"
    line = sr.allow_words(["input.read", "camera.write"])
    assert line.startswith("ALLOW AT START: input.read, camera.write") and "\n" not in line
    assert "none" in sr.allow_words([])


def test_slow_pc_limit():
    """a frame of ours over --slow-ms (2.5 ms) is SLOW, from Longshot's own warning or the scenarios' PERF line (which
    Longshot does not warn of); under the limit, nothing"""
    warn = (MT + "[warn] script runtime: willowwoods/willow-woods: its script ran %s ms of CPU in one frame (more than 2 ms is "
            "warned about, more than 8 ms is a fault): %s ms of CPU")
    perf = MT + "mod runtime: willowwoods/willow-woods: PERF slowest frame %s ms in the last 5 s (willowwoods/willow-woods; average 0.40 ms)"
    assert log_scan.kind_of(warn % ("2.2", "2.2")) is None, "warned by Longshot, under our limit"
    assert log_scan.kind_of(warn % ("2.6", "2.6")) == "SLOW"
    assert log_scan.kind_of(perf % "1.10") is None and log_scan.kind_of(perf % "3.20") == "SLOW"
    assert log_scan.kind_of(perf % "3.20", slow_ms=4) is None, "--slow-ms moves the limit"
    found = log_scan.scan([perf % "3.20", warn % ("2.6", "2.6"), perf % "4.75", perf % "0.30"])
    assert len(found) == 1 and found[0][0] == "SLOW" and "4.75" in found[0][1] and found[0][2] == 3, ("one entry a mod, its slowest", found)


def test_runner_plan_dry_run():
    """--plan says the seeds and pins a run would use, from the test profile's files, and does nothing (no game, no file)"""
    import contextlib
    import io
    import tempfile
    import scenario_run as sr
    with tempfile.TemporaryDirectory() as copy:
        _seed_folder(os.path.join(copy, "profile", "mods", "willow-woods-seed"), ROWS)
        os.makedirs(os.path.join(copy, "profile", "willow-woods-seed-maker"))
        with open(os.path.join(copy, "profile", "willow-woods-seed-maker", "hookshot_options.ini"), "w") as f:
            f.write("rando_on=1\nrando_seed=5\nrando_soil_bottle=0\n")
        argv, out = sys.argv, io.StringIO()
        sys.argv = ["scenario_run.py", "holders-bottle", "health-boss", "--plan", "--test-copy", copy]
        try:
            with contextlib.redirect_stdout(out):
                assert sr.main() == 0
        finally:
            sys.argv = argv
        words = out.getvalue()
        assert "with rando_soil_bottle=1" in words and "holders-bottle" in words and "to be made" in words, words
        assert "skipped by their heads: health-boss" in words, words
        assert sorted(os.listdir(copy)) == ["profile"], "nothing written"


def test_a_runtime_runs_user_folders_are_set_aside_once():
    # (the review of 11537a57: the builder's folder came both as extra and from runtime_users, and the second rename of
    #  the moved folder failed)
    import tempfile
    import scenario_run as sr
    with tempfile.TemporaryDirectory() as d:
        rt = os.path.join(d, "build-windows", "rt-x")
        for f in (os.path.join(rt, "builds", "a", "user"), os.path.join(d, "build-windows", "builds", "b", "user"),
                  os.path.join(rt, "user")):
            os.makedirs(f)
        open(os.path.join(d, "build-windows", "longshot-builder.exe"), "w").close()
        was = sr.RUNTIME
        sr.RUNTIME = rt
        try:
            builder = sr.Game(None, None, None, None).longshot
            moved = sr.set_users_aside(versions=os.path.join(d, "none"), extra=[os.path.dirname(builder), rt])
        finally:
            sr.RUNTIME = was
        assert len(moved) == 3, moved
        assert not any(os.path.isdir(os.path.join(p, "user")) for p in (rt, os.path.join(rt, "builds", "a"),
                                                                       os.path.join(d, "build-windows", "builds", "b")))


def test_prepare_seed_from():
    """--seed-from: the scenario profile's seed mod given this repository's script and the dev mod's seed files (mod), or
    left with no script, as a seed mod made before 2026-12-10 (own); the test profile's own seed mod never changed"""
    import json
    import tempfile
    import scenario_run as sr
    import longshot_seed
    with tempfile.TemporaryDirectory() as d:
        src = os.path.join(d, "profile")
        os.makedirs(os.path.join(src, "saves"))
        with open(os.path.join(src, "profile.json"), "w") as f:
            json.dump({"mods": []}, f)
        main = os.path.join(src, "mods", "willow-woods")
        os.makedirs(os.path.join(main, "data"))
        os.makedirs(os.path.join(main, "src"))
        with open(os.path.join(main, "data", "seed.json"), "w") as f:
            json.dump({"seed": "1", "startItems": [], "flags": {}, "checks": []}, f)
        seed = os.path.join(src, "mods", "willow-woods-seed")
        _seed_folder(seed, ROWS)
        longshot_seed.write_seed_manifest(seed, 1)
        with open(os.path.join(seed, "mod.toml")) as f:
            made = f.read()
        profile, dev = sr.prepare(d, None, False, None, "mod")
        mine = os.path.join(profile, "mods", "willow-woods-seed")
        with open(os.path.join(mine, "mod.toml")) as f:
            assert 'entry = "src/main.ts"' in f.read()
        assert os.path.isfile(os.path.join(mine, "src", "main.ts"))
        with open(os.path.join(mine, "data", "seed.json")) as f, open(os.path.join(dev, "data", "seed.json")) as g:
            assert json.load(f) == json.load(g), "the dev mod's seed, as the mod runs it"
        profile, dev = sr.prepare(d, None, False, None, "own")
        with open(os.path.join(mine, "mod.toml")) as f:
            assert f.read() == made, "a seed mod of before: no script"
        assert not os.path.exists(os.path.join(mine, "src")) and not os.path.exists(os.path.join(mine, "data"))
        with open(os.path.join(seed, "mod.toml")) as f:
            assert f.read() == made and not os.path.exists(os.path.join(seed, "src")), "the test profile's own untouched"



def test_trust_kept():
    import json, tempfile
    import scenario_run
    with tempfile.TemporaryDirectory() as d:
        old, new = os.path.join(d, "old.json"), os.path.join(d, "new.json")
        with open(old, "w", encoding="utf-8") as f:
            json.dump({"mods": [{"id": "willowwoods/code-patches", "accepted": "sha256:a"}, {"id": "x", "accepted": "b"}]}, f)
        with open(new, "w", encoding="utf-8") as f:
            json.dump({"mods": [{"id": "willowwoods/willow-woods", "granted": ["exefs"]}, {"id": "willowwoods/code-patches"}]}, f)
        kept = scenario_run.trusted(old, ["willowwoods/code-patches", "willowwoods/game-fixes"])
        assert kept == [{"id": "willowwoods/code-patches", "accepted": "sha256:a"}]
        scenario_run.trust_again(new, kept)
        with open(new, encoding="utf-8") as f:
            assert json.load(f)["mods"] == [{"id": "willowwoods/willow-woods", "granted": ["exefs"]},
                                            {"id": "willowwoods/code-patches", "accepted": "sha256:a"}]
        assert scenario_run.trusted(os.path.join(d, "none.json"), ["x"]) == []
        scenario_run.trust_again(os.path.join(d, "none.json"), [])
        assert not os.path.exists(os.path.join(d, "none.json")), "nothing kept: nothing written"


def test_own_from_seed_mod():
    """--seed-from own on a seed written into the seed mod alone (2026-12-10): the dev mod gets the seed mod's seed and
    qol as its own data/, a dev mod with a seed of its own keeps it"""
    import tempfile
    import scenario_run as sr
    import seed_to_mod
    with tempfile.TemporaryDirectory() as d:
        dev, seed = os.path.join(d, "dev"), os.path.join(d, "seed")
        os.makedirs(dev)
        os.makedirs(os.path.join(seed, "data"))
        many = [{"id": "c%d" % n} for n in range(seed_to_mod.SEED_MOD_PART + 1)]
        seed_to_mod.write_seed(seed, {"seed": "9", "checks": many})
        with open(os.path.join(seed, "data", "qol.json"), "w") as f:
            f.write("{}")
        seed_to_mod.write_no_seed(dev)
        sr.own_from_seed_mod(dev, seed)
        assert seed_to_mod.read_mod_data(dev) == {"seed": "9", "checks": many}
        assert os.path.isfile(os.path.join(dev, "data", "qol.json"))
        seed_to_mod.write_seed(seed, {"seed": "10", "checks": []})
        sr.own_from_seed_mod(dev, seed)
        assert seed_to_mod.read_mod_data(dev)["seed"] == "9", "its own kept"

if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok - %s" % name)
