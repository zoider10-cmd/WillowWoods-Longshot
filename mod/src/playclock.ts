// Waits that protect something are meant as time, not as frames. `update` runs once a frame, and the player may set 30 to
// 240 frames a second or none at all: 45 frames are 0.75 s at 60 and 0.19 s at 240. So they are counted in sixtieths of a
// second, by the event's own seconds (`dt`), and a frame longer than a sixtieth counts as one: at 60 and below a wait is
// the frames it always was (what follows the pouch a frame late needs frames, not time), above 60 it is as long as at 60.
// What must stand still in a pause is counted by its caller in play alone; the player's clock would run on there.

/** The sixtieths of a second a frame of `dt` seconds counts for: one at most, and one when the seconds are not told. */
export function ticks(dt?: number): number {
  const t = (dt ?? 0) * 60;
  return t > 0 && t < 0.9 ? t : 1;   // (a 60 a second that is never quite even is 60)
}

/** Whether a round of `every` ticks ended between `was` and `now`. */
export const roundOver = (was: number, now: number, every: number): boolean => Math.floor(now / every) > Math.floor(was / every);
