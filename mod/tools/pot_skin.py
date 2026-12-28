"""Writes look/pot_blue.png: OUR OWN drawing for a pot's colour picture, made here from nothing. No pixel, size or
pattern comes from the game. A blue glaze: soft clouds, fine grain and a few fine darker rings; it repeats at its edges.
    python -I mod/tools/pot_skin.py"""
import math
import os
import random
import struct
import zlib

N = 256
BASE = (38, 92, 196)


def noise(cells, seed):
    rnd = random.Random(seed)
    g = [[rnd.random() for _ in range(cells)] for _ in range(cells)]

    def at(x, y):
        fx, fy = x * cells / N, y * cells / N
        i, j = int(fx), int(fy)
        u, v = fx - i, fy - j
        u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        a, b = g[j % cells][i % cells], g[j % cells][(i + 1) % cells]
        c, d = g[(j + 1) % cells][i % cells], g[(j + 1) % cells][(i + 1) % cells]
        return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v
    return at


def png():
    big, mid, small = noise(4, 1), noise(16, 2), noise(128, 3)
    rows = []
    for y in range(N):
        row = bytearray([0])
        ring = 0.05 * max(0.0, math.cos(2 * math.pi * y * 8 / N)) ** 12
        for x in range(N):
            k = 0.84 + 0.18 * big(x, y) + 0.10 * mid(x, y) + 0.05 * small(x, y) - ring
            row += bytes(max(0, min(255, round(c * k))) for c in BASE)
        rows.append(bytes(row))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", N, N, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b""))


def main():
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "look", "pot_blue.png")
    with open(out, "wb") as f:
        f.write(png())
    print("written", os.path.normpath(out), os.path.getsize(out))


if __name__ == "__main__":
    main()
