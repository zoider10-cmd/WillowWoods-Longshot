# @way2-check suite=rules needs=scene seconds=6 why="the camera step added to Saria's gift, against the game's files"
"""The step that shows Link as Saria's shortened gift is told (bug 1240), in the file as the fixes make it and as the
prepared patch in mod/romfs gives it: one new event, the scene's own first camera cut not waited for, leading to the
gift's words, and no event, link or entry of the game's own touched. Nothing of the game leads to it: the way there is
the seed's own (src/forest.ts), so with Skip cutscenes off the scene plays as the game made it.

    python -I -B mod/tools/check_bridge_view.py RANDO ROMFS
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(1, sys.argv[1])
import lspatch
import make_fixes as maker
import rando_seed as R
import zstandard as zs

FLOW, STEP, LIKE, WORDS = R.SCENE_FLOWS + "/Dm_Kokiri_0155.bfevfl.zs", "WillowGiftCamera", "Event106", "Event77"
root = Path(sys.argv[2])
ev = R.evfl_module()
cut = maker.cut_settings()
jobs = [j for _, j in maker.qol().entries(R, cut) if FLOW in j[1]]
assert len(jobs) == 1, "no step shows Link as Saria's shortened gift is told (bug 1240)"
assert not any(FLOW in j[1] for _, j in maker.qol().entries(R, dict(cut, rando_skip_cutscenes=0))), "made without Skip cutscenes too"
game = R.unpack((root / FLOW).read_bytes(), zs, R.dictionaries(str(root), zs))


def said(e):
    """an event as its kind, who, what, params (each with its type) and every link, by name"""
    d, name = e.data, lambda link: getattr(getattr(link, "v", link), "name", None)
    params = getattr(d, "params", None)
    return (type(d).__name__, *(str(getattr(getattr(d, k, None), "v", None) and (getattr(d, k).v.identifier.name if k == "actor" else getattr(d, k).v.v))
                                for k in ("actor", "actor_action", "actor_query")),
            getattr(d, "res_flowchart_name", None), getattr(d, "entry_point_name", None),
            repr(sorted((k, type(v).__name__, repr(v)) for k, v in params.data.items())) if params else None,
            name(getattr(d, "nxt", None)), name(getattr(d, "join", None)),
            sorted((k, name(v)) for k, v in d.cases.items()) if hasattr(d, "cases") else None,
            [name(f) for f in d.forks] if hasattr(d, "forks") else None)


def read(data):
    f = ev.EventFlow()
    f.read(data)
    c = f.flowchart
    return c, {e.name: said(e) for e in c.events}, [(p.name, p.main_event.v.name) for p in c.entry_points]


def proved(data, where):
    chart, now, starts = read(data)
    assert len(chart.events) == len(now) and set(now) - set(was) == {STEP}, (where, "events added", sorted(set(now) - set(was)))
    assert starts == first and {k: v for k, v in now.items() if k != STEP} == was, (where, "the game's own steps changed")
    step, like = (next(e.data for e in chart.events if e.name == n) for n in (STEP, LIKE))
    assert type(step).__name__ == "ActionEvent" and step.actor.v is like.actor.v and step.actor_action.v is like.actor_action.v, where
    assert step.actor_action.v.v == "EventMoveToTargetPosCamera" and like.params.data["Actor1ActorName"] == "Player_Event", where
    a, b = step.params.data, like.params.data
    # (waited for, a camera that never arrived would keep the gift from the player)
    assert {k for k in b if repr(a.get(k)) != repr(b[k])} == {"IsWaitEnd"} and set(a) == set(b) and a["IsWaitEnd"] is False, (where, "the cut")
    assert a["MoveTime"] == 0 and step.nxt.v.name == WORDS, (where, "not a cut to Link, then the words")


_, was, first = read(game)
assert dict(first)["ready"] == "Event0" and STEP not in was
made = jobs[0][2]({FLOW: game})
assert set(made) == {FLOW}
proved(made[FLOW], "as made")
patch = maker.MOD + "/romfs/" + FLOW + ".lspatch"
proved(lspatch.apply(game, Path(patch).read_bytes()), "as prepared")
print("PASS Saria's gift: one step of ours, Link in the picture, the game's own scene untouched, as made and as prepared")
