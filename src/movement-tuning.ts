export const MIN_WALK_SPEED = 0.5
export const DEFAULT_WALK_SPEED = 2.45
export const MAX_WALK_SPEED = 5.5

const STORAGE_KEY = 'poe.character-movement.walk-speed.v1'

export function normalizeWalkSpeed(value: number) {
  return Number.isFinite(value)
    ? Math.max(MIN_WALK_SPEED, Math.min(MAX_WALK_SPEED, value))
    : DEFAULT_WALK_SPEED
}

export function readWalkSpeed() {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === null ? DEFAULT_WALK_SPEED : normalizeWalkSpeed(Number(value))
  } catch {
    return DEFAULT_WALK_SPEED
  }
}

export function saveWalkSpeed(value: number) {
  const speed = normalizeWalkSpeed(value)
  try {
    localStorage.setItem(STORAGE_KEY, String(speed))
  } catch {
    // Live tuning stays available if browser storage is blocked.
  }
  return speed
}
