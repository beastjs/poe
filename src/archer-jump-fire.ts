export const ARCHER_JUMP_START = 2.62
// Bow limbs and the draw hand snap forward together at this point in the GLB.
export const ARCHER_JUMP_RELEASE = 3.87
export const ARCHER_JUMP_SHOTS = [ARCHER_JUMP_RELEASE, 4.15, 4.43] as const
const RECOVERY_BLEND = 0.25
const JUMP_FIRE_PLAYBACK_RATE = 1.5

export function archerJumpFirePose(elapsed: number, duration: number) {
  const time = Math.min(duration, ARCHER_JUMP_START + Math.max(0, elapsed) * JUMP_FIRE_PLAYBACK_RATE)
  const fade = Math.max(0, Math.min(1, (duration - time) / RECOVERY_BLEND))
  return { time, weight: fade * fade * (3 - 2 * fade), height: 0, finished: time >= duration }
}
