"""Accepts changed models and images (models/, skins/): takes metadata out of the images (their pixels stay as they are)
and writes each file's SHA-256 to tools/models.json, the only ones the release check lets ship. Look at the art first.

  python mod/tools/accept_models.py && python mod/tools/test_models.py"""

import hashlib
import json
import struct
from pathlib import Path

MOD = Path(__file__).resolve().parents[1]
KEEP = {b"IHDR", b"PLTE", b"tRNS", b"IDAT", b"IEND", b"sRGB", b"gAMA", b"cHRM"}


def chunks(b):
    """[(kind, whole chunk)] of a PNG"""
    at, out = 8, []
    while at < len(b):
        n, kind = struct.unpack_from(">I4s", b, at)
        out.append((kind, b[at:at + n + 12]))
        at += n + 12
    return out


def main():
    listed = {}
    for p in sorted(MOD.glob("models/*")) + sorted(MOD.glob("skins/*")):
        b = p.read_bytes()
        if p.suffix == ".png":
            plain = b[:8] + b"".join(c for kind, c in chunks(b) if kind in KEEP)
            if plain != b:
                p.write_bytes(plain)
                b = plain
        listed[p.relative_to(MOD).as_posix()] = hashlib.sha256(b).hexdigest()
    path = MOD / "tools" / "models.json"
    old = json.loads(path.read_text("utf-8")) if path.exists() else {}
    path.write_text(json.dumps(listed, indent=1) + "\n", encoding="utf-8")
    for p in sorted(set(old) | set(listed)):
        if old.get(p) != listed.get(p):
            print("changed" if p in old and p in listed else "new" if p in listed else "gone", p)


if __name__ == "__main__":
    main()
