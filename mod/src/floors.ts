import { read } from "longshot/content";
import log from "longshot/log";
import type { Check } from "./checks.ts";

interface Page {
  Floor?: { name?: string; TBox?: { InstanceID: string }[] }[];
  MinFloor?: number;
  Room?: { Floor?: number[] }[];
  BossRoomId?: number;
}
type Frame = NonNullable<Awaited<ReturnType<typeof read.mapFrame>>>;
export interface Level {
  name: string;
  checks: Check[];
  art?: { layers: string[]; x: number; z: number; width: number; height: number };
}

// Share a floor's projection across all layers and marks. If its image is
// missing, keep the checks and let the ordinary dot view fit them instead.
export function levels(checks: Check[], frame: Frame | null, page: Page | null, rooms: Map<string, Set<number>>): Level[] {
  const pages = page?.Floor ?? [];
  const floors = frame?.floors ?? [];
  const byName = new Map<string, Level>();
  for (const f of [...floors, ...pages]) {
    if (f?.name && !byName.has(f.name)) byName.set(f.name, { name: f.name, checks: [] });
  }
  for (const c of checks) {
    let names = floors.filter(f => f.places.includes(c.id)).map(f => f.name);
    if (!names.length) names = pages.filter(f => f?.TBox?.some(b => b?.InstanceID === c.id)).map(f => f.name!);
    if (!names.length) {
      const indices = [...(rooms.get(c.id) ?? [])];
      if (!indices.length && c.name.startsWith("Heart Container, ") && page?.BossRoomId != null)
        indices.push(page.BossRoomId);
      for (const room of indices) {
        for (const rank of page?.Room?.[room]?.Floor ?? []) {
          const name = pages[rank - (page?.MinFloor ?? 0)]?.name;
          if (name) names.push(name);
        }
      }
      if (!names.length && byName.size === 1) names = [...byName.keys()];
    }
    // Ambiguous checks stay in All floors. Never infer from height.
    if (new Set(names).size === 1) byName.get(names[0])?.checks.push(c);
  }
  if (frame) {
    const { left, right, top, bottom } = frame;
    const width = right - left, height = bottom - top;
    if (width > 0 && height > 0) for (const f of floors) {
      const level = byName.get(f.name);
      if (!level || !(f.back || f.main)) continue;
      const layers = [frame.picture, f.back, f.main].filter((p): p is string => !!p);
      level.art = { layers, x: (left + right) / 2, z: (top + bottom) / 2, width, height };
    }
  }
  return [...byName.values()].filter(l => l.checks.length);
}

export async function loadFloors(folder: string, checks: Check[], source = read): Promise<Level[]> {
  const frame = await source.mapFrame(folder);
  const page = await source.mapParam(folder) as Page | null;
  if (!frame?.floors.length && !page?.Floor?.length) return [];
  const rooms = new Map<string, Set<number>>();
  const wanted = new Set(checks.map(c => c.id));
  if (page?.Room) for (const suffix of ["", "_Child", "_Adult", "_01"]) {
    let layer;
    try {
      layer = await source.placements(folder + suffix, { param: "DefaultDungeonRoomIndex" });
    } catch (e) {
      log.warn("Dungeon rooms unavailable for " + folder + suffix + " " + String(e));
      continue;
    }
    for (const p of layer ?? []) {
      if (!wanted.has(p.id)) continue;
      const room = (p.params as { DefaultDungeonRoomIndex?: unknown } | null)?.DefaultDungeonRoomIndex;
      if (typeof room !== "number") continue;
      if (!rooms.has(p.id)) rooms.set(p.id, new Set());
      rooms.get(p.id)!.add(room);
    }
  }
  return levels(checks, frame, page, rooms);
}

const cache = new WeakMap<Check[], Level[]>();
const empty: Level[] = [];
export function dungeonLevels(folder: string, checks: Check[]): Level[] {
  const cached = cache.get(checks);
  if (cached) return cached;
  cache.set(checks, empty);
  void loadFloors(folder, checks).then(found => cache.set(checks, found)).catch(e => {
    log.warn("Dungeon map unavailable for " + folder + " " + String(e));
  });
  return empty;
}
