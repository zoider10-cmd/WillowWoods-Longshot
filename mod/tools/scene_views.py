"""What a scene's camera shows as its gift is told: for check_quiet.py. Reads the flow with the seed maker's evfl library
and the game's camera files (CameraAnimation/<flow>.camera.bfres.zs, a bfres of FSCN scenes holding one FCAM each), and
changes nothing. That a camera of RootType 1 is placed from where Link stands is read from its numbers (some metres, in
every scene seen here, where the maps' places are hundreds), not from the game's code."""
import math
import struct

MOVE, FILM = "EventMoveToTargetPosCamera", "EventMoveCameraAnimationInstructionsForFlowchart"
END = 0xFFFF


def events_of(R, data):
    """(the flow's steps in the file's order, {entry point's name: its first step}, {id of a step: its place}, {question:
    where its answers lead, or a fork: where it goes on}). A shortened scene has answers, and forks, that lead to its end,
    which evfl does not read: it is given the first step for them, and where they lead is told apart here"""
    answers, whole = {}, bytearray(data)
    for i, step in enumerate(R.scene_steps(data)[0]):
        if "join" in step:
            answers[i] = struct.unpack_from("<H", data, step["join"])[0]
            if answers[i] == END:
                struct.pack_into("<H", whole, step["join"], 0)
        if step.get("cases"):
            answers[i] = [struct.unpack_from("<H", data, p)[0] for p in step["cases"]]
            for p, to in zip(step["cases"], answers[i]):
                if to == END:
                    struct.pack_into("<H", whole, p, 0)
    flow = R.evfl_module().EventFlow()
    flow.read(bytes(whole))
    events = flow.flowchart.events
    place = {id(e): i for i, e in enumerate(events)}
    return events, {p.name: place[id(p.main_event.v)] for p in flow.flowchart.entry_points if p.main_event.v}, place, answers


def cameras_at_gift(R, data, entry, item):
    """The camera steps that can be the last one played when `item` is told, from the entry point `entry` in the order
    of play ({None}: the picture is still that of whatever came before the scene). Branches of a fork are taken in their
    order; every answer of a question is followed."""
    events, entries, place, answers = events_of(R, data)
    found, asked = set(), set()

    def on(index):
        return place[id(index.v)] if index.v is not None else END

    def walk(i, cams, depth):
        while i != END:
            if (depth, i, cams) in asked:
                return cams
            asked.add((depth, i, cams))
            d = events[i].data
            name = type(d).__name__
            if name == "ActionEvent":
                if d.actor_action.v.v in (MOVE, FILM):
                    cams = frozenset([i])
                i = on(d.nxt)
            elif name == "SubFlowEvent":
                if d.res_flowchart_name == "GetPouchContent" and d.params and item in d.params.data.values():
                    found.update(cams)
                elif not d.res_flowchart_name:
                    cams = walk(entries[d.entry_point_name], cams, depth + 1)
                i = on(d.nxt)
            elif name == "ForkEvent":
                for branch in d.forks:
                    cams = walk(on(branch), cams, depth + 1)
                i = answers.get(i, END)
            elif name == "JoinEvent":
                i = on(d.nxt)
            elif name == "SwitchEvent":
                return frozenset().union(*(walk(to, cams, depth) for to in answers.get(i, []))) or cams
            else:
                raise ValueError("a step of kind " + name)
        return cams

    walk(entries[entry], frozenset([None]), 0)
    return found, events


def films(data):
    """{scene: where its camera is (read when asked for: film() below)} of a camera file"""
    out, at = {}, 0
    while (at := data.find(b"FSCN", at)) >= 0:
        name, cam = struct.unpack_from("<Q", data, at + 8)[0], struct.unpack_from("<Q", data, at + 0x18)[0]
        size = struct.unpack_from("<H", data, name)[0]
        out[data[name + 2:name + 2 + size].decode().removesuffix(".camera")] = (data, cam)
        at += 4
    return out


def film(data, cam):
    """(a camera's frames, frame -> [near, far, aspect, fovy, x, y, z, at x, at y, at z, twist])"""
    def u(form, at):
        return struct.unpack_from("<" + form, data, at)[0]
    if data[cam:cam + 4] != b"FCAM":
        raise ValueError("a camera scene without its camera")
    lines, still = [], struct.unpack_from("<11f", data, u("Q", cam + 0x18))
    for c in range(u("H", cam + 0x3a)):
        o = u("Q", cam + 0x10) + 0x30 * c
        times, keys, kind, n = u("Q", o), u("Q", o + 8), u("H", o + 16), u("H", o + 18)
        if (kind >> 4) & 7 or (kind >> 2) & 3 > 1:   # (curves of values with slopes, as floats or 16 bits: the medallions' are)
            raise ValueError("a camera's curve of a kind not known")
        frames = [u("f", times + 4 * k) if kind & 3 == 0 else u("H", times + 2 * k) / 32 if kind & 3 == 1 else data[times + k] for k in range(n)]
        if (kind >> 2) & 3:   # (16 bits a value and its slope, the slopes' own scale before them)
            scale, base, (slope, level) = u("f", o + 36), u("f", o + 40), struct.unpack_from("<2f", data, keys)
            points = [(u("H", keys + 8 + 4 * k) * scale + base, u("H", keys + 10 + 4 * k) * slope + level) for k in range(n)]
        else:
            points = [struct.unpack_from("<2f", data, keys + 8 * k) for k in range(n)]
        lines.append((u("I", o + 20) // 4, frames, points))

    def look(frame):
        got = list(still)
        for field, frames, points in lines:
            k = max((k for k, f in enumerate(frames) if f <= frame), default=0)
            got[field] = points[k][0]
            if k + 1 < len(frames):
                w = frames[k + 1] - frames[k]
                t, (a, m), (b, n) = (frame - frames[k]) / w, points[k], points[k + 1]
                got[field] = (2*t**3 - 3*t*t + 1)*a + (t**3 - 2*t*t + t)*w*m + (3*t*t - 2*t**3)*b + (t**3 - t*t)*w*n
        return got
    return u("i", cam + 0x30), look


def on_screen(look, point):
    """where a point is in the picture, (across, up), each from -1 to 1 within it; None: behind the camera"""
    fovy, aspect, eye, at, twist = look[3], look[2], look[4:7], look[7:10], look[10]

    def unit(v):
        size = math.sqrt(sum(x * x for x in v))
        return [x / size for x in v]

    def cross(a, b):
        return [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]]
    ahead = unit([a - e for a, e in zip(at, eye)])
    right = unit(cross(ahead, [0, 1, 0]))
    up = cross(right, ahead)
    to = [p - e for p, e in zip(point, eye)]
    x, y, z = (sum(a * b for a, b in zip(to, way)) for way in (right, up, ahead))
    if z <= 1e-6:
        return None
    x, y = x * math.cos(twist) + y * math.sin(twist), y * math.cos(twist) - x * math.sin(twist)
    high = z * math.tan(fovy / 2)
    return x / high / aspect, y / high


def held_look(step, film_of, by):
    """(what the picture is while the step holds, None), or (None, why the step is no still picture there at once). `by`:
    the actor it must be placed and turned by ("Player_Event", or a scene's marker), so its numbers count from there"""
    p = step.data.params.data
    if step.data.actor_action.v.v == MOVE:
        if (p["PosVectorSetType"], p["AtVectorSetType"], p["Actor1ActorName"]) != (3, 3, by):
            return None, "it is not placed by %s" % by
        if p["MoveTime"] != 0 or p.get("MoveTimeLater") or p.get("DelayLater"):
            return None, "it moves for %d frames, and what follows waits" % p["MoveTime"]
        return [0.1, 250, 16 / 9, math.radians(p["TargetFovy"]), *p["PosVector"], *p["AtVector"], 0], None
    if p["RootType"] != 1 or by != "Player_Event":
        return None, "it is not placed by %s" % by
    frames, look = film(*film_of[p["SceneName"]])
    first, last = p["OverwriteStartFrame"], p["OverwriteEndFrame"]
    # (the game's own still picture beside a talk: one frame, looped, which nothing waits for. Its seven looped films of this
    #  kind all say IsWaitEnd False: one that loops and is waited for would never let the scene go on)
    if p["IsLoop"] and p["IsWaitEnd"]:
        return None, "it loops and is waited for: the scene would never go on"
    if not p["IsLoop"] or first < 0 or last != first + 1 or last > frames:
        return None, "it plays %d frames, and what follows waits" % frames
    return look(first), None
