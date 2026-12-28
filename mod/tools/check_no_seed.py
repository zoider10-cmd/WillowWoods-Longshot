# @way2-check suite=rules needs=scene seconds=5 why="with no seed in force Epona's Song plays as the game's own, and with one gives no Epona in Ingo's paid ride, on the real flow"
"""With no seed in play Epona's Song is the game's own, on the real files. Our song flow (an asset patch, served at every
start) gives an adult without a horse Epona and finishes her quest: a seed's setting, and never the ordinary game's.
src/fixcheck.ts EPONA_OWN leads past our steps when no seed is in force: those checks applied here as Longshot applies
them, the song must play as the game's from every entry point; without them, as tools/qol_fixes.py epona_song makes it.
With a seed it is the game's own too on Ingo's paid ride and in his race (bug 798: Epona given there ended her quest, and
the race then had no Ingo and no end); everywhere else it does what the seed maker's does.

    python -I -B mod/tools/check_no_seed.py RANDO ROMFS

Reads the game's files on this PC, writes nothing. Exit 1 if it fails."""
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(1, sys.argv[1])
import zstandard as zs
import lspatch
import make_fixes as maker
import rando_seed as R
import typed_flows as T

root, ev = Path(sys.argv[2]), R.evfl_module()
own = R.unpack((root / R.EPONA_SONG_FLOW).read_bytes(), zs, R.dictionaries(str(root), zs))
served = lspatch.apply(own, Path(maker.MOD, "romfs", R.EPONA_SONG_FLOW + ".lspatch").read_bytes())
game, ours, seed = (T.model(T.read(ev, x)) for x in (own, served, maker.qol().epona_song(R, own)[0]))
text = Path(maker.MOD, "src", "fixcheck.ts").read_text(encoding="utf-8")
named = re.search(r"EPONA_OWN\b[^=]*= \[(.*)\];", text)
ops = [{"op": "branch", "id": "OwnHorse%d" % i, "before": a, "then": b, "flag": ":" + T.ALWAYS}
       for i, (a, b) in enumerate(re.findall(r'\["(\w+)", "(\w+)"\]', named.group(1) if named else ""))]
word = maker.race_won_flag().split(".")[0]
made, left = T.apply_ops(ours, ops, "mod", word)
wrong = ["the served song with a seed is not the one tools/qol_fixes.py makes: " + T.equivalent(ours, seed)[1]] if not T.equivalent(ours, seed)[0] else []
wrong += ["an op does not apply: %s" % (x,) for x in left]
same, why = T.equivalent(made, game, {T.flag_name(word, ":" + T.ALWAYS)})
if not same:
    wrong.append("with no seed Epona's Song is not the game's own: " + why)


def played(raw, entry, **state):
    """The song's steps from an entry point, the questions left out, up to the first that does several things at once.
    `state`: child, owned (a horse), rides (riding is allowed here), paid (Ingo's paid ride), race (his race), fence (shut in by him), calls (Link is in the state the game calls her from)"""
    f = ev.EventFlow()
    f.read(raw)
    at, steps = {p.name: p.main_event.v for p in f.flowchart.entry_points}[entry], []
    while at is not None:
        if not isinstance(at.data, ev.SwitchEvent):
            steps.append(at.name)
            at = at.data.nxt.v if hasattr(at.data, "nxt") and not isinstance(at.data, ev.ForkEvent) else None
            continue
        asked, about = at.data.actor_query.v.v, at.data.params.data.get("GameDataName") if at.data.params else None
        yes = {("EventQueryIsGameDataBool", "Sequence_IsChildhood"): "child", ("EventQueryHasOwnedHorse", None): "owned",
               ("EventQueryIsCurrentSceneEnableRide", None): "rides", ("EventQueryIsGameDataBool", "LonLonRanch_GambleRace_IsInsideFence"): "fence",
               ("EventQueryIsGameDataBoolExp", "LonLonRanch_PlayingHorseRiding"): "paid",
               ("EventQueryIsGameDataBool", "LonLonRanch_PlayingGambleRace"): "race", ("EventQueryCheckPlayerState", None): "calls"}[asked, about]
        to = at.data.cases.get(0 if state[yes] else 1)
        at = to.v if to else None
    return steps


maker_song, asked, KEYS = R.epona_song_flows(own)[0], 0, ("child", "owned", "rides", "paid", "race", "fence", "calls")
for n in range(1 << len(KEYS)):
    state = {k: bool(n >> i & 1) for i, k in enumerate(KEYS)}
    ingo = (state["paid"] or state["race"]) and not state["owned"]   # (he offers them to nobody who has a horse)
    where = "his race" if state["race"] else "the paid ride"
    for entry in ("EponaSong", "EponaSong_CallHorseAround", "StartToPrepareCallOwnedHorse"):
        got, want = played(served, entry, **state), played(own if ingo else maker_song, entry, **state)
        asked += 1
        if got != want and not any(where in w for w in wrong):
            wrong.append("in %s with Ingo the song does %s, the game's own %s (bug 798)" % (where, got, want) if ingo else
                         "away from %s with Ingo the song does %s, the seed maker's %s: %s" % (where, got, want, state))
print("Epona's Song: %d ways to sing it played with a seed" % asked)
print("Epona's Song: %d checks lead past our steps with no seed" % len(ops))
print("FAIL: " + "; ".join(wrong) if wrong else "PASS")
sys.exit(bool(wrong))
