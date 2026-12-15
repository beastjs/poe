export const DEFAULT_LIGHT_DIRECTION = 321.34
export const DEFAULT_LIGHT_HEIGHT = 47.55
export const DEFAULT_LIGHT_LEVEL = 100
export const MAX_LIGHT_LEVEL = 300
export const DEFAULT_LIGHT_SIZE = 25
export const MIN_LIGHT_SIZE = 0
export const MAX_LIGHT_SIZE = 150
export const DEFAULT_GLARE_SHARPNESS = 100
export const MIN_GLARE_SHARPNESS = 25
export const MAX_GLARE_SHARPNESS = 400

const KEY = 'poe.character-movement.light-angle.v1'
export type CourtyardLightAngles = { direction: number; height: number }

export function normalizeCourtyardLight(value: CourtyardLightAngles): CourtyardLightAngles {
  return {
    direction: Number.isFinite(value.direction) ? Math.max(0, Math.min(360, value.direction)) : DEFAULT_LIGHT_DIRECTION,
    height: Number.isFinite(value.height) ? Math.max(5, Math.min(85, value.height)) : DEFAULT_LIGHT_HEIGHT,
  }
}

export type CourtyardLight = CourtyardLightAngles & { intensity: number; brightness: number; size: number; glareSharpness: number }

function lightLevel(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(MAX_LIGHT_LEVEL, value)) : DEFAULT_LIGHT_LEVEL
}

export function normalizeCourtyardLightLevels(value: CourtyardLight): CourtyardLight {
  return {
    ...normalizeCourtyardLight(value),
    intensity: lightLevel(value.intensity),
    brightness: lightLevel(value.brightness),
    size: normalizeCourtyardLightSize(value.size),
    glareSharpness: normalizeGlareSharpness(value.glareSharpness),
  }
}

export function readCourtyardLight(): CourtyardLight {
  const defaults = { direction: DEFAULT_LIGHT_DIRECTION, height: DEFAULT_LIGHT_HEIGHT, intensity: DEFAULT_LIGHT_LEVEL, brightness: DEFAULT_LIGHT_LEVEL, size: DEFAULT_LIGHT_SIZE, glareSharpness: DEFAULT_GLARE_SHARPNESS }
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (value && typeof value === 'object') return normalizeCourtyardLightLevels({ ...defaults, ...value })
  } catch { /* Use the original light settings. */ }
  return defaults
}

export function saveCourtyardLight(value: CourtyardLight) {
  const light = normalizeCourtyardLightLevels(value)
  try { localStorage.setItem(KEY, JSON.stringify(light)) } catch { /* Still update the scene. */ }
  return light
}

function normalizeCourtyardLightSize(size: number) {
  return Number.isFinite(size) ? Math.max(MIN_LIGHT_SIZE, Math.min(MAX_LIGHT_SIZE, size)) : DEFAULT_LIGHT_SIZE
}

// Light Size controls the halo, not the bright face of the source.
export function courtyardMoonHalo(size: number) {
  return .15 * normalizeCourtyardLightSize(size) / 100
}

function normalizeGlareSharpness(value: number) {
  return Number.isFinite(value)
    ? Math.max(MIN_GLARE_SHARPNESS, Math.min(MAX_GLARE_SHARPNESS, value))
    : DEFAULT_GLARE_SHARPNESS
}

export function waterGlareSpreadScale(sharpness: number) {
  return (normalizeGlareSharpness(sharpness) / 100) ** 2
}

export function courtyardLightUnit(value: CourtyardLightAngles): [number, number, number] {
  const { direction, height } = normalizeCourtyardLight(value)
  const azimuth = direction * Math.PI / 180
  const elevation = height * Math.PI / 180
  return [Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)]
}
