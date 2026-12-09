"""Live play in the Longshot test copy: the owner drives, Claude watches and says what to do (the owner, 2026-12-07:
"Alot of tests would of been much quicker if I could drive and you could tell me what to do").

  python -I tools/live.py start            the test copy's game with this repository's mod code (as scenario_run.py
                                           makes it), or the one already running; the live lines turned on
  python -I tools/live.py where            where Link is, the map, his life (a LIVE line, printed)
  python -I tools/live.py give ITEM [N]    an item given (items.grant)
  python -I tools/live.py go CHECK         Link taken to a check of the seed by its name (the Checks page's Go there)
  python -I tools/live.py eval CODE        TypeScript run in the mod (its value printed); scenarios/scn_lib.ts's helpers
                                           and the mod's src/ can be imported
  python -I tools/live.py lines [N]        the last N LIVE lines (40)
  python -I tools/live.py stop             the game closed (and the driven run's build user folder set aside)

The live lines ("LIVE ..." in the log: scenarios/live.ts) are in <test copy>/scenario-runs/game.log while the game
runs: watch them with `tail -F ... | grep --line-buffered LIVE`. No hang check and no time limit: the owner plays.
As the runner does: `start` backs up Longshot's grant record (%APPDATA%/Longshot/longshot_mod_items.txt, every
profile's, bug 235) and hashes the owner's profiles; `stop` puts the record back, says the lines the play added (kept
in scenario-runs/longshot_mod_items.after-live-<time>.txt) and whether the owner's profiles changed."""
import argparse
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import scenario_run as sr  # noqa: E402

GO = 'import { startLive } from "./live.ts";\nstartLive();\n'
OWNER_HASHES = "owner-hashes.before-live.json"   # (in scenario-runs while the live game is open)


def runs_dir(a):
    return os.path.join(a.test_copy, "scenario-runs")


def guard_start(a):
    """before a live game starts: the grant record backed up, the owner's profiles hashed"""
    os.makedirs(runs_dir(a), exist_ok=True)
    sr.keep_grants(sr.GRANTS, os.path.join(runs_dir(a), sr.GRANTS_BACKUP))
    with open(os.path.join(runs_dir(a), OWNER_HASHES), "w", encoding="utf-8") as f:   # (a new game: hashed anew)
        json.dump(sr.profile_hashes(sr.owner_profiles()), f)


def guard_end(a):
    """after the live game closed: the grant record put back, and what changed said"""
    stamp = time.strftime("%Y%m%d-%H%M%S")
    added = sr.put_grants_back(sr.GRANTS, os.path.join(runs_dir(a), sr.GRANTS_BACKUP),
                               os.path.join(runs_dir(a), "longshot_mod_items.after-live-%s.txt" % stamp))
    print(sr.grant_words(added, True))
    path = os.path.join(runs_dir(a), OWNER_HASHES)
    if os.path.isfile(path):
        with open(path, encoding="utf-8") as f:
            before = json.load(f)
        print(sr.owner_words(before, sr.profile_hashes(sr.owner_profiles())))
        os.remove(path)


def game_for(a, start):
    probe = sr.Game(a.longshot, os.path.join(a.test_copy, "scenario-profile"), os.path.join(a.test_copy, "dev-scenario"),
                    os.path.join(a.test_copy, "scenario-runs", "game.log"))
    if probe.running():
        if not os.path.isfile(probe.log_path):
            raise SystemExit("a Longshot game is running that this script did not start: close it first")
        return probe, False
    if not start:
        raise SystemExit("no test game is running: live.py start")
    for m in sr.set_users_aside():
        print("moved a driven run's build user folder aside: %s" % m, flush=True)
    profile, dev = sr.prepare(a.test_copy, a.saves, False)
    return sr.Game(a.longshot, profile, dev, probe.log_path), True


def run_code(game, code):
    # (sent inline, not as a file in the mod's folder: a file written there reloads the mod, which dropped a Go there
    #  between its map change and putting Link, the owner 2026-12-07: "it ddint work")
    return game.bridge("eval", code, timeout=60)


def live_lines(game, n):
    return [ln.split("LIVE ", 1)[1] for ln in game.lines() if "mod runtime" in ln and " LIVE " in ln][-n:]


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("cmd", choices=["start", "where", "give", "go", "eval", "lines", "stop"])
    p.add_argument("args", nargs="*")
    p.add_argument("--test-copy", default=sr.TEST_COPY)
    p.add_argument("--longshot", default=sr.LONGSHOT)
    p.add_argument("--saves", help="the saves to start from (a profile's saves folder); the test profile's when none")
    a = p.parse_args()
    game, new = game_for(a, a.cmd == "start")
    if a.cmd == "start":
        if new:
            print(sr.allow_words(sr.asks_up_front(a.test_copy, False)), flush=True)
            guard_start(a)
            print("starting the game ...", flush=True)
            try:
                said = game.start()
            except BaseException:   # (a start that broke off: its game closed, the grant record put back)
                if game.running():
                    game.stop()
                guard_end(a)
                raise
            sr.mark_seed(a.test_copy, "test profile")
            print("  in play (%s)" % (said.splitlines()[-1] if said else "?"), flush=True)
        import filecmp
        import shutil
        src, dst = os.path.join(sr.SCENARIOS, "live.ts"), os.path.join(game.dev, "live.ts")
        if not (os.path.isfile(dst) and filecmp.cmp(src, dst, shallow=False)):   # (a changed file reloads the mod)
            shutil.copy2(src, dst)
            time.sleep(3)
        print(run_code(game, GO) or "live lines on")
        print("the live lines: %s (grep LIVE)" % game.log_path)
        return 0
    if a.cmd == "stop":
        try:
            game.stop()
            sr.mark_seed(a.test_copy, None)
            for m in sr.set_users_aside():
                print("moved this run's build user folder aside: %s" % m)
        finally:
            if not game.running():
                guard_end(a)
        return 0
    if a.cmd == "lines":
        print("\n".join(live_lines(game, int(a.args[0]) if a.args else 40)))
        return 0
    if a.cmd == "where":
        code = ('import player from "longshot/player";\nimport { state } from "longshot/game";\nimport log from "longshot/log";\n'
                'const p = player.state(); const s = state(); const q = p?.position;\n'
                'log.info(`LIVE where: ${s.mode} in ${s.map}, ${s.age}, Link at ${q ? [q.x, q.y, q.z].map((v) => v.toFixed(1)).join(" ") : "?"}, '
                'life ${p?.life ?? "?"} of ${p?.maxLife ?? "?"}`);\n')
    elif a.cmd == "give":
        if not a.args:
            raise SystemExit("give ITEM [N]")
        code = ('import { grant } from "longshot/items";\nimport log from "longshot/log";\n'
                'grant(%s, { count: %d }).then((r) => log.info(`LIVE gave %s: ${JSON.stringify(r)}`), (e) => log.info(`LIVE not given: ${e}`));\n'
                % (json.dumps(a.args[0]), int(a.args[1]) if len(a.args) > 1 else 1, a.args[0]))
    elif a.cmd == "go":
        if not a.args:
            raise SystemExit("go CHECK (its name as the Checks page shows it)")
        want = " ".join(a.args).lower()
        checks = sr.seed_data(game.dev).get("checks", [])
        hits = [c for c in checks if want in c["name"].lower() or want in ("%s %s" % (c.get("folder", ""), c["name"])).lower()]
        if len(hits) != 1:
            raise SystemExit("%d checks match %r%s" % (len(hits), want, ": " + "; ".join("%s (%s)" % (c["name"], c.get("folder")) for c in hits[:12]) if hits else ""))
        c = hits[0]
        place = {k: c[k] for k in ("name", "folder", "ages", "at") if k in c}
        if c.get("face"):
            place["face"] = c["face"]
        code = ('import { goThere } from "./src/goto.ts";\nimport log from "longshot/log";\ngoThere(%s);\nlog.info("LIVE going to %s");\n'
                % (json.dumps(place), c["name"].replace('"', "'")))
    else:
        code = " ".join(a.args) + "\n"
    said = run_code(game, code)
    time.sleep(1.5)
    print(said if "rror" in said or "threw" in said else "\n".join(live_lines(game, 1)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
