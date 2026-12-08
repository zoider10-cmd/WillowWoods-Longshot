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
    assert head == {"needs": [("rando_a", "1"), ("rando_b", "2")], "expect-log": ["pieces: \\S+ for X"], "within": 60.0}, head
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


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok - %s" % name)
