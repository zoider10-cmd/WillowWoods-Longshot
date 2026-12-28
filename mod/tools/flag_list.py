"""One flag's row in the game's own list (GameData/GameDataList.Product.*.byml.zs, unpacked: a big-endian BYML), for the
checks on this PC. Reading only; nothing of the game's is stored here.

    row(data, kind, name) -> {field: number}, or None: the list has no flag of that kind and name

`resets(row, type)`: whether the game's reset of that type (SeqExecuteResetGameData's ResetType in its sequences) puts the
flag back: ResetTypeValue is read as a sum of 2 to the power of each type. The game's code that reads the number was not
read: that it is such a sum is told by the numbers alone (the shops' daily counts hold the part of the day's type, and so on).
"""
import struct


def murmur3(data):
    h = 0
    mask = 0xFFFFFFFF

    def mix(k):
        k = k * 0xCC9E2D51 & mask
        return (k << 15 | k >> 17) * 0x1B873593 & mask
    whole = len(data) & ~3
    for at in range(0, whole, 4):
        h ^= mix(struct.unpack_from("<I", data, at)[0])
        h = ((h << 13 | h >> 19) & mask) * 5 + 0xE6546B64 & mask
    if data[whole:]:
        h ^= mix(int.from_bytes(data[whole:], "little"))
    h ^= len(data)
    h = (h ^ h >> 16) * 0x85EBCA6B & mask
    h = (h ^ h >> 13) * 0xC2B2AE35 & mask
    return h ^ h >> 16


def row(data, kind, name):
    def u32(at):
        return struct.unpack_from(">I", data, at)[0]

    def size(at):
        return int.from_bytes(data[at + 1:at + 4], "big")
    if data[:2] != b"BY":
        raise ValueError("not a big-endian BYML")
    keys_at = u32(4)
    starts = [keys_at + u32(keys_at + 4 + 4 * k) for k in range(size(keys_at))]
    keys = [data[x:data.index(b"\0", x)].decode() for x in starts]

    def fields(at):
        return {keys[int.from_bytes(data[e:e + 3], "big")]: u32(e + 4) for e in range(at + 4, at + 4 + 8 * size(at), 8)}
    at, want = fields(fields(u32(12))["Data"])[kind], murmur3(name.encode())
    first = at + 4 + (size(at) + 3 & ~3)
    for k in range(size(at)):
        found = fields(u32(first + 4 * k))
        if found.get("Hash") == want:
            return found
    return None


def resets(found, type_):
    return bool(found["ResetTypeValue"] >> type_ & 1)
