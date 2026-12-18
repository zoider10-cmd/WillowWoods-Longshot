"""Stage C's check, the Python side: one seed's hint texts as the frozen seed maker writes them into the game's text
archives (tools/rando at Hookshot ef7532a2, PLACEMENT 64 in a private copy under %TEMP%, pipeline/tools/export_seed.py's
recording hooks).

    python -I mod/tools/export_texts.py --rando <frozen tools/rando> --romfs <romfs> --ini <options.ini> --seed N --out rec.json

main() runs on a private game folder until its spoiler (after the stones' and the Skulltula House's blocks, 15805-15876),
where it is stopped: nothing is written. Recorded: main's settings that make the texts (hints, house_hints, progressive),
its hints [(label, words)] and the house's rewards and pages, and for every Mals archive the game has, each Gossip Stone
label's and each house label's line before (the game's) and after (main's gift_files), as hex of the message file's
bytes. GAME-MADE (the game's own lines): keep it under %TEMP%, never commit it.
"""
import argparse
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "pipeline", "tools"))
import export_seed  # noqa: E402  (its private_copy: PLACEMENT 64 and the hooks, read only)


class Done(Exception):
    pass


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--ini", required=True)
    p.add_argument("--seed", type=int, required=True)
    p.add_argument("--out", required=True)
    a = p.parse_args()
    work, src, _ = export_seed.private_copy(os.path.abspath(a.rando))
    game = os.path.join(work, "game")
    os.makedirs(game)
    shutil.copy2(a.ini, os.path.join(game, "hookshot_options.ini"))
    romfs = os.path.abspath(a.romfs)
    try:
        sys.path.insert(0, src)
        import rando_seed as R  # noqa: E402
        import zstandard as zs
        rec = {"seed": a.seed}

        def hook(name, w):
            if name != "end":
                return
            s = w["a"]
            rec["settings"] = {"hints": bool(s.hints), "house_hints": bool(s.house_hints), "progressive": bool(s.progressive)}
            rec["hints"] = [[l, t] for l, t in w["hints"]]
            rec["house"] = sorted([n, i] for n, i in w["house"].items()) if s.house_hints else None
            rec["pages"] = list(w["pages"]) if s.house_hints else None
            rec["gives"] = [[export_seed.hx(h), x] for h, x in w["gives"].items()]
            dicts = R.dictionaries(romfs, zs)
            folder = os.path.join(romfs, "Mals")
            rec["mals"] = {}
            for n in sorted(n for n in os.listdir(folder) if n.endswith(".sarc.zs")):
                rel = "Mals/" + n
                was = R.sarc_read(R.unpack(open(os.path.join(folder, n), "rb").read(), zs, dicts))
                now = R.sarc_read(w["gift_files"][rel]) if rel in w["gift_files"] else was
                one = {}
                for file, labels in ((R.HINT_TEXT, None), (R.HOUSE_HINT_TEXT, R.HOUSE_HINT_LABELS)):
                    if file not in was:
                        continue
                    if labels is None:
                        labels = [l for l in R.msbt_labels(was[file]) if l.startswith(R.HINT_PREFIX) and not l.startswith(R.HINT_NOT)]
                    line = lambda d, l: (lambda se: bytes(d[se[0]:se[1]]).hex())(R.msbt_text(d, l))
                    one[file] = {l: [line(was[file], l), line(now[file], l)] for l in labels}
                rec["mals"][n.split(".")[0]] = one
            if R.HINT_FLOW in w["gift_files"]:
                # stone_talk_open as Python made it: Talk's first event, and where each of its cases goes now
                evfl = R.evfl_module()
                flow = evfl.EventFlow()
                flow.read(bytes(w["gift_files"][R.HINT_FLOW]))
                talk = [e for e in flow.flowchart.entry_points if e.name == R.HINT_TALK][0].main_event.v
                rec["flow"] = [talk.name, sorted({c.v.name for c in talk.data.cases.values()})]
            raise Done()

        R._HOOK = hook
        sys.argv = ["rando_seed.py", romfs, "--game", game, "--seed", str(a.seed)]
        try:
            R.main()
            rec["stop"] = "main() ended before its spoiler"
        except Done:
            pass
        except SystemExit as e:
            rec["stop"] = str(e.code)
        except R.SeedRetry as e:   # (none at 64 in the pipeline's 2,150 seeds: said, not followed)
            rec["stop"] = "SeedRetry %s" % e
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(rec, f, separators=(",", ":"))
        print("export_texts: seed %d: %s" % (a.seed, rec.get("stop") or "%d hints, house %s, %d archives" % (
            len(rec["hints"]), "on" if rec["house"] else "off", len(rec["mals"]))))
        return 1 if "stop" in rec else 0
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
