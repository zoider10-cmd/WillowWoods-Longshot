type Point = { x: number; y: number; z: number };
type Nearby = { file?: string | null; position?: Point | null; actor: { setPosition(p: Point): boolean } };

// The meeting overrides the map placement. Restore the position observed on
// reload only if the live actor is still on the pedestal after the scene.
export const MEETING_END = { x: 136.88, y: 106.12, z: -34 };
export function clearPedestal(st: { mode: string; loading: boolean; map: string | null; age?: string | null },
  step: () => string | null, nearby: () => readonly Nearby[]): boolean {
  if (st.mode !== "play" || st.loading || st.age !== "adult" || st.map !== "Market_Adult" || step() !== "Complete") return false;
  for (const a of nearby()) {
    const p = a.position;
    if (a.file === "Npc_Hylia_Sheik_Adult" && p &&
        Math.hypot(p.x - MEETING_END.x, p.y - MEETING_END.y, p.z - MEETING_END.z) <= 1)
      return a.actor.setPosition({ x: 136.87, y: 105.58, z: -29 });
  }
  return false;
}
