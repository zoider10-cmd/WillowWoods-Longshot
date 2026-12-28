"""Saria's gift on the bridge, told short (Skip cutscenes, src/forest.ts), shows Link (bug 1240). For make_fixes.py
(through qol_fixes.entries()).

The bridge's own flow gives the player's camera back, fades out, and sets Link before Saria, turned round to face her. The
gift's scene then cuts to Link (Event106, tied to him). The short way goes from the scene's start to the gift's words, so
the camera stayed where the player had it: behind Saria, or in Link's head. A typed flow op of Longshot takes no
positions, so the cut stands here: one step more in the flow, the game's own cut over again, not waited for (nothing new
may hold the gift back), leading to the words. Nothing in this file leads to it. A seed made with it in its flow has
"forestView" in its plan, and its fade-in leads here; any other seed, and Skip cutscenes off, never comes by.
"""
import io

FLOW, STEP, LIKE, WORDS = "Dm_Kokiri_0155", "WillowGiftCamera", "Event106", "Event77"


def entry(R):
    path = "%s/%s.bfevfl.zs" % (R.SCENE_FLOWS, FLOW)
    return ("bridge_view", [path], lambda fs: {path: with_view(R.evfl_module(), fs[path])})


def with_view(evfl, data):
    """the gift's flow with the step; ValueError: its cut to Link is not the one known"""
    flow = evfl.EventFlow()
    flow.read(data)
    events = {e.name: e for e in flow.flowchart.events}
    like, words = events[LIKE].data, events[WORDS].data
    if (STEP in events or not isinstance(like, evfl.ActionEvent) or like.actor.v.identifier.name != "EventCamera"
            or like.actor_action.v.v != "EventMoveToTargetPosCamera" or not isinstance(words, evfl.SubFlowEvent)
            or words.entry_point_name != "DisplayGetByActorName"
            or [like.params.data.get(k) for k in ("Actor1ActorName", "MoveTime", "IsWaitEnd")] != ["Player_Event", 0, True]):
        raise ValueError("the bridge's gift: its cut to Link, or its words, are not the ones known")
    step = evfl.Event()
    step.name, step.data = STEP, evfl.ActionEvent()
    step.data.actor.v, step.data.actor_action.v = like.actor.v, like.actor_action.v
    step.data.params = evfl.Container()
    step.data.params.data.update(like.params.data, IsWaitEnd=False)
    step.data.nxt.v = events[WORDS]
    flow.flowchart.events.append(step)
    out = io.BytesIO()
    flow.write(out)
    return out.getvalue()
