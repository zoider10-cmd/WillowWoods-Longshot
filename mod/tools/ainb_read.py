"""A logic file of the game (AIB, version 0x408: Logic/<name>.logic.module.ainb), or one of its sequences
(Sequence/<name>.module.ainb), read as a graph, for the fixes that rewire one and for their checks. Reading only; nothing of the game's is stored here.

    graph(data) -> [node, ...]; a node: {"kind": its class, "in": {input's name: {"from": [(node, output's name), ...],
        "value": its fixed value}}, "out": {(type, number): name}, "links": [(node, input's name), ...],
        "first": [the nodes run before it, ...]}

What a node takes stands three times in the file: in its inputs (or, for a gate of many inputs, in the table of many
inputs), in its links and in the list of the nodes run before it. `wired(nodes)` says where the three disagree.
"""
import struct

KINDS = ("int", "bool", "float", "str", "vec3", "user")
IN_SIZE, OUT_SIZE = (16, 16, 16, 16, 24, 20), (4, 4, 4, 4, 4, 8)
NODES, NODE, COMMAND = 0x74, 0x3C, 0x18


class Places:
    """where the parts of the file are (offsets): the strings, the inputs' and outputs' parts, the table of many
    inputs and its end, the lists of the nodes run before each"""

    def __init__(self, data):
        self.data = data
        if data[:4] != b"AIB " or self.u32(4) != 0x408:
            raise ValueError("not an AI file of version 0x408")
        self.count, self.pool, self.many, self.first = self.u32(0x10), self.u32(0x24), self.u32(0x38), self.u32(0x50)
        self.many_end, self.first_end = self.u32(0x30), self.u32(0x5C)
        self.parts = [self.u32(self.u32(0x34) + 4 * k) for k in range(12)]

    def u32(self, at):
        return struct.unpack_from("<I", self.data, at)[0]

    def text(self, off):
        at = self.pool + off
        return self.data[at:self.data.index(b"\0", at)].decode()

    def node(self, i):
        return NODES + COMMAND * self.u32(0xC) + NODE * i   # (a logic file has no command, a sequence one)

    def body(self, i):
        return self.u32(self.node(i) + 0x14)

    def ran_first(self, i):
        """(the first of node i's places in the list of nodes run before, how many)"""
        return struct.unpack_from("<HH", self.data, self.node(i) + 0x24)

    def takes(self, i, name, src):
        """the place of the wire from node `src` to node i's true/false input `name` (its node and output, two numbers)"""
        first, count = struct.unpack_from("<2I", self.data, self.body(i) + 0x30 + 16 * KINDS.index("bool"))
        found = []
        for e in range(self.parts[2] + 16 * first, self.parts[2] + 16 * (first + count), 16):
            if self.text(self.u32(e)) == name:
                node, n = struct.unpack_from("<hh", self.data, e + 4)
                rows = range(self.many + 8 * (-100 - node), self.many + 8 * (-100 - node + n), 8) if node <= -100 else [e + 4]
                found += [at for at in rows if struct.unpack_from("<h", self.data, at)[0] == src]
        at, = found
        return at

    def links(self, i):
        """the places of node i's links (each: the node, its input's name)"""
        at = self.body(i) + 0x90
        n = sum(self.data[at + 2 * k] for k in range(10))
        return [self.u32(at + 20 + 4 * k) for k in range(n)]


def graph(data):
    p = Places(data)
    nodes = []
    for i in range(p.count):
        node = {"kind": p.text(p.u32(p.node(i) + 8)), "in": {}, "out": {}, "links": [], "first": []}
        at = p.body(i) + 0x30
        for t, kind in enumerate(KINDS):
            first, count, first_out, outs = struct.unpack_from("<4I", data, at)
            at += 16
            for k in range(first, first + count):
                e = p.parts[2 * t] + IN_SIZE[t] * k
                shift = 4 if t == 5 else 0
                src, out = struct.unpack_from("<hh", data, e + 4 + shift)
                if src <= -100:
                    row = p.many + 8 * (-100 - src)
                    come = [struct.unpack_from("<HH", data, row + 8 * m) for m in range(out)]
                else:
                    come = [(src, out)] if src >= 0 else []
                value = e + 12 + shift
                node["in"][p.text(p.u32(e))] = {"type": t, "from": come, "value": p.text(p.u32(value)) if kind == "str" else p.u32(value)}
            for k in range(outs):
                node["out"][(t, k)] = p.text(p.u32(p.parts[2 * t + 1] + OUT_SIZE[t] * (first_out + k)) & 0x7FFFFFFF)
        node["links"] = [(p.u32(at), p.text(p.u32(at + 4))) for at in p.links(i)]
        first, count = p.ran_first(i)
        node["first"] = [struct.unpack_from("<H", data, p.first + 4 * (first + k))[0] for k in range(count)]
        nodes.append(node)
    for node in nodes:
        for row in node["in"].values():
            row["from"] = [(src, nodes[src]["out"].get((row["type"], out), "#%d" % out)) for src, out in row["from"]]
    return nodes


def wired(nodes):
    """the nodes whose inputs, links and run-before list do not name the same nodes: [reason, ...], none when all do"""
    wrong = []
    for i, node in enumerate(nodes):
        takes = {name: [src for src, _ in row["from"]] for name, row in node["in"].items() if row["from"]}
        if sorted({s for ss in takes.values() for s in ss}) != sorted(set(node["first"])):
            wrong.append("node %d takes %s, and runs after %s" % (i, takes, node["first"]))
        for name, ss in takes.items():   # (a gate of many inputs has one link, to the one run first; a pointer's stands at its source)
            head = min(ss, key=lambda s: node["first"].index(s) if s in node["first"] else 1 << 16)
            if KINDS[node["in"][name]["type"]] != "user" and (head, name) not in node["links"]:
                wrong.append("node %d takes %s from %d, and links to %s" % (i, name, ss[0], node["links"]))
    return wrong
