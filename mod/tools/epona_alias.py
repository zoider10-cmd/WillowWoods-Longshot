"""Build the Epona alias patch in memory. The export must omit the whole flow
and independently check stored bytes and patch provenance before distribution.
"""
import lspatch
from make_fixes import SIZE_CAP, TOTAL_CAP, fnv

# (the file src/content.ts aliases at TARGET, and its patch's base: Get_Epona's flow, the ranch escape's, holds every
#  text the own event names, so the event is written on it append-only, tools/flow_append.py build_whole)
SOURCE = "Event/EventFlow/Get_Epona.bfevfl.zs"
TARGET = "Event/EventFlow/WillowEponaOwn.bfevfl.zs"


def build_alias(plan, source, result, song_patch):
    """Use the unmodified, decompressed song as the base for both patches.

    Return a new fixes manifest and the bytes for TARGET + ".lspatch".
    Keep the original song patch. Its checked input digest binds the alias to
    the same game revision and rejects accidentally using the patched song.
    """
    if plan.get("eponaAlias") or plan["cut"].get("rando_epona_song") != 1:
        raise ValueError("Expected an enabled, unconverted Epona plan")
    if plan["assets"].get(TARGET) != [len(result), fnv(result)]:
        raise ValueError("Epona flow disagrees with the served-file manifest")
    lspatch.apply(source, song_patch)
    patch = lspatch.make(source, result)
    size = plan["bytes"] + len(patch)
    if size > TOTAL_CAP or len(patch) > SIZE_CAP:
        raise ValueError("Epona patch exceeds the preparation budget")
    if lspatch.apply(source, patch) != result:
        raise ValueError("Epona patch verification failed")
    return dict(plan, bytes=size, eponaAlias=True), patch
