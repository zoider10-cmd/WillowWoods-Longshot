"""A key ring's icon (the owner, 2026-12-08: "a unique icon for the keyring", the drawn one): three keys on a ring, in the
ring's dungeon's colour, drawn here by code (Willow Woods's own art, nothing of the game's), for the pause menu's
UI/Tex/Icon/<item>.bntx and its shadow, UI/Tex/IconSh/<item>_Sh.bntx.

The game's icons are ASTC 4x4 (BNTX format 0x2d06, sRGB). Each 4x4 block of ours is one colour, an ASTC "void-extent"
block, so no encoder is needed: the icon is drawn at a block a pixel (86 x 86 for the 341-pixel icon), each pixel the
average of 4 x 4 samples, and written into a copy of the game's own small key icon file, block for block, in its
block-linear order (wheel_assets.gob_offset's). keyring_icon(), keyring_shadow(): the pictures; icon_file(): the file.

    python -I tools/rando/keyring_icon.py <out.png> [hue]     (a preview, no game file needed)
"""
import colorsys
import math
import struct
import zlib

# the drawing, in a square of side 1 (x right, y down)
RING = (0.50, 0.25, 0.165, 0.042)   # (centre x, y, radius, half thickness)
KEYS = (-30.0, 0.0, 30.0)   # (each key's way down from the ring's bottom, degrees from straight down, clockwise)
BOW_R, BOW_T = 0.065, 0.028   # (a key's bow: its loop's radius and half thickness)
SHAFT, SHAFT_W = 0.46, 0.030   # (its shaft's length from the bow's middle, half width)
TEETH = ((0.80, 0.095), (0.95, 0.095))   # (along the shaft (its length's part), out from it)
TOOTH_W = 0.032
OUTLINE = 0.016   # (the dark edge's width)
SAMPLES = 4


def _seg(px, py, ax, ay, bx, by):
    """the distance from a point to the segment a-b"""
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


def _parts():
    """the drawing's parts: [(kind, its numbers, depth)], the later over the earlier"""
    cx, cy, r, t = RING
    parts = []
    for k, deg in enumerate(KEYS):
        a = math.radians(deg)
        dx, dy = math.sin(-a), math.cos(a)   # (down, turned)
        on = (cx + r * math.sin(-a * 0.8), cy + r * math.cos(a * 0.8))   # (where its bow hangs on the ring)
        bx, by = on[0] + dx * (BOW_R - 0.01), on[1] + dy * (BOW_R - 0.01)
        ex, ey = bx + dx * SHAFT, by + dy * SHAFT
        parts.append(("loop", (bx, by, BOW_R, BOW_T), k))
        parts.append(("bar", (bx + dx * BOW_R, by + dy * BOW_R, ex, ey, SHAFT_W), k))
        side = (dy, -dx)   # (the teeth's side)
        for along, out in TEETH:
            mx, my = bx + dx * (SHAFT * along), by + dy * (SHAFT * along)
            parts.append(("bar", (mx, my, mx + side[0] * out, my + side[1] * out, TOOTH_W), k))
    parts.append(("loop", RING, 9))   # (the ring over the keys' bows)
    return parts


PARTS = _parts()


def _depth(x, y):
    """(how far inside the drawing the point is, by its part on top; None outside), the part's light along its length"""
    best = None
    for kind, n, _ in PARTS:
        if kind == "loop":
            d = n[3] - abs(math.hypot(x - n[0], y - n[1]) - n[2])
        else:
            d = n[4] - _seg(x, y, n[0], n[1], n[2], n[3])
        if d > 0:
            best = d   # (the later part over the earlier)
    return best


def _colour(x, y, hue, saturation, d):
    """the drawing's (r, g, b, a) at a point, 0..1 (d: its _depth)"""
    if d is None:
        return (0.0, 0.0, 0.0, 0.0)
    light = 0.55 + 0.45 * max(0.0, min(1.0, 1.15 - 0.9 * (x + y)))   # (lit from the top left)
    shine = max(0.0, 1.0 - abs(d - 0.022) / 0.012) * 0.35 if d > OUTLINE else 0.0   # (a bright line along each part)
    v = min(1.0, 0.82 * light + shine) if d > OUTLINE else 0.28 * light   # (a dark edge round it)
    s = saturation * (0.55 if d > OUTLINE and shine > 0.2 else 1.0)
    r, g, b = colorsys.hsv_to_rgb(hue / 360.0, s, v)
    return (r, g, b, 1.0)


_DEPTHS = {}


def _samples(side):
    """each pixel's samples, [(x, y, their _depth)] in rows, worked out once a size (the shape is every dungeon's)"""
    if side not in _DEPTHS:
        _DEPTHS[side] = [[(x, y, _depth(x, y)) for sy in range(SAMPLES) for sx in range(SAMPLES)
                          for x, y in [((px + (sx + 0.5) / SAMPLES) / side, (py + (sy + 0.5) / SAMPLES) / side)]]
                         for py in range(side) for px in range(side)]
    return _DEPTHS[side]


def picture(side, hue, saturation=0.7):
    """the icon at `side` x `side` pixels, each the mean of SAMPLES x SAMPLES samples: [(r, g, b, a) 0..1] in rows"""
    out = []
    for pixel in _samples(side):
        acc = [0.0, 0.0, 0.0, 0.0]
        for x, y, d in pixel:
            c = _colour(x, y, hue, saturation, d)
            acc[0] += c[0] * c[3]; acc[1] += c[1] * c[3]; acc[2] += c[2] * c[3]; acc[3] += c[3]
        a = acc[3] / (SAMPLES * SAMPLES)
        out.append((acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3], a) if acc[3] else (0.0, 0.0, 0.0, 0.0))
    return out


def shadow(side, blur=2):
    """the icon's shadow at `side` pixels: its shape in black, blurred `blur` pixels round"""
    shape = [p[3] for p in picture(side, 0.0, 0.0)]
    out = []
    for py in range(side):
        for px in range(side):
            acc = n = 0
            for qy in range(py - blur, py + blur + 1):
                for qx in range(px - blur, px + blur + 1):
                    if 0 <= qx < side and 0 <= qy < side:
                        acc += shape[qy * side + qx]
                    n += 1
            out.append((0.0, 0.0, 0.0, min(1.0, 1.3 * acc / n)))
    return out


def void_block(rgba):
    """an ASTC 4x4 block of one colour (LDR void-extent: its extent all ones, then R, G, B, A as 16 bits each)"""
    return bytes((0xFC, 0xFD, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF)) + struct.pack("<4H", *(int(round(max(0.0, min(1.0, c)) * 65535)) for c in rgba))


def first_texture(b):
    """(its format, width, height, GOBs a block, its data's offset) of a Switch 2 BNTX's first texture (nx2/wheel_assets.py
    bntx_textures, the same reading)"""
    if b[:4] != b"BNTX" or struct.unpack_from("<I", b, 0x24)[0] < 1:
        raise ValueError("not a BNTX with a texture")
    p, = struct.unpack_from("<Q", b, struct.unpack_from("<Q", b, 0x28)[0])
    fmt, = struct.unpack_from("<I", b, p + 0x1C)
    w, h = struct.unpack_from("<II", b, p + 0x24)
    gobs = 1 << struct.unpack_from("<I", b, p + 0x34)[0]
    data, = struct.unpack_from("<Q", b, struct.unpack_from("<Q", b, p + 0x70)[0])
    return fmt, w, h, gobs, data


def gob_offset(x, y, gobs, pitch):
    """a byte's place in a block-linear texture (nx2/wheel_assets.py gob_offset: the Switch 2's GOB)"""
    a = (y // (8 * gobs)) * 512 * gobs * pitch + (x // 64) * 512 * gobs + (y % (8 * gobs) // 8) * 512
    return a + (((x & 63) >> 5) << 8 | ((y & 7) >> 2) << 7 | ((x & 31) >> 4) << 6 | ((y >> 1) & 1) << 5 | (y & 1) << 4 | (x & 15))


ASTC_4X4_SRGB = 0x2D06


def icon_file(template, make):
    """a copy of the game's icon file `template` (a BNTX, ASTC 4x4) with its picture made by make(side in blocks): one
    void-extent block for each of its pixels. ValueError: the file is not as the game's icons are"""
    fmt, w, h, gobs, data = first_texture(template)
    if fmt != ASTC_4X4_SRGB or w != h:
        raise ValueError("the icon is not a square ASTC 4x4 picture (%#x, %d x %d)" % (fmt, w, h))
    bw = (w + 3) // 4
    pitch = (bw * 16 + 63) // 64
    out = bytearray(template)
    pixels = make(bw)
    for y in range(bw):
        for x in range(bw):
            o = data + gob_offset(x * 16, y, gobs, pitch)
            if o + 16 > len(out):
                raise ValueError("the icon's data is shorter than its size")
            out[o:o + 16] = void_block(pixels[y * bw + x])
    return bytes(out)


def png(side, pixels):
    """a PNG of the picture (a preview)"""
    raw = b"".join(b"\0" + bytes(int(round(max(0.0, min(1.0, c)) * 255)) for p in pixels[y * side:(y + 1) * side] for c in p) for y in range(side))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", side, side, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


if __name__ == "__main__":
    import sys
    hue = float(sys.argv[2]) if len(sys.argv) > 2 else 120.0
    with open(sys.argv[1], "wb") as f:
        f.write(png(86, picture(86, hue)))
