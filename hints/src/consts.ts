// The module's constants by name, as logic/src/needs.ts takes them (Consts: decoded pyjson, exported from the frozen
// source at run time), with typed getters. A missing one throws: the source and the port are out of step.

import { FS, PyMap } from "../../logic/src/py.ts";

export class Consts {
  constructor(readonly raw: Record<string, unknown>) {}
  get<V>(name: string): V {
    if (!(name in this.raw)) throw new Error("a constant not exported: " + name);
    return this.raw[name] as V;
  }
  str(name: string): string { return this.get<string>(name); }
  num(name: string): number { return this.get<number>(name); }
  list<V>(name: string): V[] { return this.get<V[]>(name); }
  fs(name: string): FS {
    const v = this.get<unknown>(name);
    return v instanceof FS ? v : new FS(v as string[]);
  }
  map<V>(name: string): PyMap<V> { return this.get<PyMap<V>>(name); }
}
