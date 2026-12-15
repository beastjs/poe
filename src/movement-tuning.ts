export type MovementCharacter = 'ms' | 'archer'

const CHARACTER_STORAGE_KEY = 'poe.character-movement.character.v1'

export function normalizeMovementCharacter(value: string | null): MovementCharacter {
  return value === 'archer' ? 'archer' : 'ms'
}

export function readMovementCharacter(): MovementCharacter {
  try { return normalizeMovementCharacter(localStorage.getItem(CHARACTER_STORAGE_KEY)) }
  catch { return 'ms' }
}

export function saveMovementCharacter(value: string): MovementCharacter {
  const character = normalizeMovementCharacter(value)
  try { localStorage.setItem(CHARACTER_STORAGE_KEY, character) }
  catch { /* The selector still works without browser storage. */ }
  return character
}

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

export const MIN_BOW_RANGE = 1.25
export const DEFAULT_BOW_RANGE = 4
export const MAX_BOW_RANGE = 12

const BOW_RANGE_STORAGE_KEY = 'poe.character-movement.bow-range.v1'

export function normalizeBowRange(value: number) {
  return Number.isFinite(value)
    ? Math.max(MIN_BOW_RANGE, Math.min(MAX_BOW_RANGE, value))
    : DEFAULT_BOW_RANGE
}

export function readBowRange() {
  try {
    const value = localStorage.getItem(BOW_RANGE_STORAGE_KEY)
    return value === null ? DEFAULT_BOW_RANGE : normalizeBowRange(Number(value))
  } catch {
    return DEFAULT_BOW_RANGE
  }
}

export function saveBowRange(value: number) {
  const range = normalizeBowRange(value)
  try {
    localStorage.setItem(BOW_RANGE_STORAGE_KEY, String(range))
  } catch {
    // Live tuning stays available if browser storage is blocked.
  }
  return range
}

export const MIN_TILE_BRIGHTNESS = 10
export const DEFAULT_TILE_BRIGHTNESS = 100
export const MAX_TILE_BRIGHTNESS = 150

const TILE_BRIGHTNESS_STORAGE_KEY = 'poe.character-movement.tile-brightness.v1'

export function normalizeTileBrightness(value: number) {
  return Number.isFinite(value)
    ? Math.max(MIN_TILE_BRIGHTNESS, Math.min(MAX_TILE_BRIGHTNESS, value))
    : DEFAULT_TILE_BRIGHTNESS
}

export function readTileBrightness() {
  try {
    const value = localStorage.getItem(TILE_BRIGHTNESS_STORAGE_KEY)
    return value === null ? DEFAULT_TILE_BRIGHTNESS : normalizeTileBrightness(Number(value))
  } catch {
    return DEFAULT_TILE_BRIGHTNESS
  }
}

export function saveTileBrightness(value: number) {
  const brightness = normalizeTileBrightness(value)
  try {
    localStorage.setItem(TILE_BRIGHTNESS_STORAGE_KEY, String(brightness))
  } catch {
    // Live tuning stays available if browser storage is blocked.
  }
  return brightness
}

export const MIN_LANTERN_RADIUS = 0
export const DEFAULT_LANTERN_RADIUS = 3.2
export const MAX_LANTERN_RADIUS = 8

const LANTERN_RADIUS_STORAGE_KEY = 'poe.character-movement.lantern-radius.v1'

export function normalizeLanternRadius(value: number) {
  return Number.isFinite(value)
    ? Math.max(MIN_LANTERN_RADIUS, Math.min(MAX_LANTERN_RADIUS, value))
    : DEFAULT_LANTERN_RADIUS
}

export function readLanternRadius() {
  try {
    const value = localStorage.getItem(LANTERN_RADIUS_STORAGE_KEY)
    return value === null ? DEFAULT_LANTERN_RADIUS : normalizeLanternRadius(Number(value))
  } catch {
    return DEFAULT_LANTERN_RADIUS
  }
}

export function saveLanternRadius(value: number) {
  const radius = normalizeLanternRadius(value)
  try {
    localStorage.setItem(LANTERN_RADIUS_STORAGE_KEY, String(radius))
  } catch {
    // Live tuning stays available if browser storage is blocked.
  }
  return radius
}

export const MIN_LANTERN_BRIGHTNESS = 0
export const DEFAULT_LANTERN_BRIGHTNESS = 100
export const MAX_LANTERN_BRIGHTNESS = 200

const LANTERN_BRIGHTNESS_STORAGE_KEY = 'poe.character-movement.lantern-brightness.v1'

export function normalizeLanternBrightness(value: number) {
  return Number.isFinite(value)
    ? Math.max(MIN_LANTERN_BRIGHTNESS, Math.min(MAX_LANTERN_BRIGHTNESS, value))
    : DEFAULT_LANTERN_BRIGHTNESS
}

export function readLanternBrightness() {
  try {
    const value = localStorage.getItem(LANTERN_BRIGHTNESS_STORAGE_KEY)
    return value === null ? DEFAULT_LANTERN_BRIGHTNESS : normalizeLanternBrightness(Number(value))
  } catch {
    return DEFAULT_LANTERN_BRIGHTNESS
  }
}

export function saveLanternBrightness(value: number) {
  const brightness = normalizeLanternBrightness(value)
  try {
    localStorage.setItem(LANTERN_BRIGHTNESS_STORAGE_KEY, String(brightness))
  } catch {
    // Live tuning stays available if browser storage is blocked.
  }
  return brightness
}

export const DEFAULT_LANTERN_COLOR = '#ffd59d'
const LANTERN_COLOR_STORAGE_KEY = 'poe.character-movement.lantern-color.v1'

export function normalizeLanternColor(value: string | null) {
  return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : DEFAULT_LANTERN_COLOR
}

export function readLanternColor() {
  try { return normalizeLanternColor(localStorage.getItem(LANTERN_COLOR_STORAGE_KEY)) }
  catch { return DEFAULT_LANTERN_COLOR }
}

export function saveLanternColor(value: string) {
  const color = normalizeLanternColor(value)
  try { localStorage.setItem(LANTERN_COLOR_STORAGE_KEY, color) }
  catch { /* Keep live tuning available if browser storage is blocked. */ }
  return color
}

export const MIN_ARCHER_STEP_DISTANCE = 0.35
export const DEFAULT_ARCHER_STEP_DISTANCE = 0.71
export const MAX_ARCHER_STEP_DISTANCE = 1.5
const ARCHER_STEP_KEY = 'poe.character-movement.archer-step-distance.v1'

export function normalizeArcherStepDistance(value: number) {
  return Number.isFinite(value)
    ? Math.max(MIN_ARCHER_STEP_DISTANCE, Math.min(MAX_ARCHER_STEP_DISTANCE, value))
    : DEFAULT_ARCHER_STEP_DISTANCE
}

export function archerWalkRate(speed: number, stepDistance: number) {
  return normalizeWalkSpeed(speed) / DEFAULT_WALK_SPEED
    * DEFAULT_ARCHER_STEP_DISTANCE / normalizeArcherStepDistance(stepDistance)
}

export function readArcherStepDistance() {
  try {
    const stored = localStorage.getItem(ARCHER_STEP_KEY)
    return stored === null ? DEFAULT_ARCHER_STEP_DISTANCE : normalizeArcherStepDistance(Number(stored))
  } catch { return DEFAULT_ARCHER_STEP_DISTANCE }
}

export function saveArcherStepDistance(value: number) {
  const distance = normalizeArcherStepDistance(value)
  try { localStorage.setItem(ARCHER_STEP_KEY, String(distance)) } catch { /* Preview still updates. */ }
  return distance
}
