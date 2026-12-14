import { BLOOD_CONTROLS, CHIP_CONTROLS, DEFAULT_HIT_SPLINTER_TUNING } from './slash-tuning'

export const PROJECTILE_SHAPES = [
  { value: 'arrow', label: 'Arrow' },
  { value: 'shaft', label: 'Rod' },
  { value: 'cross', label: 'Cross-tip Arrow' },
  { value: 'bullet', label: 'Bullet' },
  { value: 'dart', label: 'Sabot-style Dart' },
  { value: 'trail', label: 'Trail Only' },
] as const

export type ProjectileShape = typeof PROJECTILE_SHAPES[number]['value']

export function isProjectileShape(value: unknown): value is ProjectileShape {
  return PROJECTILE_SHAPES.some(shape => shape.value === value)
}

export const DEFAULT_ARROW_TUNING = {
  shape: 'arrow' as ProjectileShape,
  airShockwave: false,
  useArcher: true,
  projectileColor: '#60efc4',
  trailColor: '#38e6ad',
  trailGap: 0,
  trailNoise: 25,
  trailDispersion: 55,
  autoFireDelay: 0.3,
  delayVariation: 15,
  shotSpread: 0.14,
  launchStreakCount: 6,
  launchStreakLife: 0.19,
  launchStreakSpread: 30,
  launchX: -1.75,
  launchY: 0.78,
  launchZ: 0.52,
  targetX: 1.48,
  targetY: 0.94,
  targetZ: -0.47,
  targetRotation: 0,
  flightTime: 0.46,
  arcHeight: 0.32,
  trailLength: 29,
  trailWidth: 0.047,
  trailGlow: 0.65,
  trailFade: 0.42,
  hitLife: 0.24,
  hitSize: 0.48,
  hitGlow: 0.85,
  hitMarkSize: 0.21,
  hitMarkLife: 4.0,
  ...DEFAULT_HIT_SPLINTER_TUNING,
}

export type ArrowTuning = typeof DEFAULT_ARROW_TUNING

const MIN_SHOT_DELAY = 0.08

export function autoFireDelayMs(tuning: ArrowTuning, roll: number) {
  return 1_000 * Math.max(MIN_SHOT_DELAY, tuning.autoFireDelay * (1 + roll * tuning.delayVariation / 100))
}
type ArrowNumericKey = { [K in keyof ArrowTuning]: ArrowTuning[K] extends number ? K : never }[keyof ArrowTuning]
type ArrowField = {
  key: ArrowNumericKey
  label: string
  min: number
  max: number
  step: number
  unit: string
}

export const ARROW_CONTROL_GROUPS: readonly { label: string; fields: readonly ArrowField[] }[] = [
  { label: 'Auto Fire', fields: [
    { key: 'autoFireDelay', label: 'Shot delay', min: MIN_SHOT_DELAY, max: 3, step: 0.01, unit: 's' },
    { key: 'delayVariation', label: 'Delay variation', min: 0, max: 65, step: 1, unit: '%' },
  ] },
  { label: 'Launch Position', fields: [
    { key: 'launchX', label: 'Launch X', min: -3, max: 3, step: 0.01, unit: 'u' },
    { key: 'launchY', label: 'Launch Y', min: 0.08, max: 2.2, step: 0.01, unit: 'u' },
    { key: 'launchZ', label: 'Launch Z', min: -3, max: 3, step: 0.01, unit: 'u' },
  ] },
  { label: 'Target Position', fields: [
    { key: 'targetX', label: 'Target X', min: -3, max: 3, step: 0.01, unit: 'u' },
    { key: 'targetY', label: 'Target Y', min: 0.33, max: 2.2, step: 0.01, unit: 'u' },
    { key: 'targetZ', label: 'Target Z', min: -10, max: 3, step: 0.01, unit: 'u' },
    { key: 'targetRotation', label: 'Target rotation', min: -180, max: 180, step: 1, unit: '°' },
  ] },
  { label: 'Flight', fields: [
    { key: 'flightTime', label: 'Flight time', min: 0.08, max: 2, step: 0.01, unit: 's' },
    { key: 'arcHeight', label: 'Arc height', min: 0, max: 1.5, step: 0.01, unit: 'u' },
    { key: 'shotSpread', label: 'Shot spread', min: 0, max: 1, step: 0.01, unit: 'u' },
  ] },
  { label: 'Trail', fields: [
    { key: 'trailNoise', label: 'Trail noise', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'trailDispersion', label: 'Smoke dispersion', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'trailGap', label: 'Trail gap', min: 0, max: 1.5, step: 0.01, unit: 'u' },
    { key: 'trailLength', label: 'Trail length', min: 0, max: 200, step: 1, unit: '%' },
    { key: 'trailWidth', label: 'Trail width', min: 0, max: 0.2, step: 0.001, unit: 'u' },
    { key: 'trailGlow', label: 'Trail glow', min: 0, max: 1, step: 0.01, unit: '' },
    { key: 'trailFade', label: 'Trail fade', min: 0, max: 2, step: 0.005, unit: 's' },
  ] },
  { label: 'Launch Streaks', fields: [
    { key: 'launchStreakCount', label: 'Streak count', min: 0, max: 16, step: 1, unit: '' },
    { key: 'launchStreakLife', label: 'Streak life', min: 0.03, max: 0.65, step: 0.01, unit: 's' },
    { key: 'launchStreakSpread', label: 'Streak spread', min: 0, max: 65, step: 1, unit: '°' },
  ] },
  { label: 'Impact', fields: [
    { key: 'hitLife', label: 'Flash life', min: 0, max: 1.5, step: 0.01, unit: 's' },
    { key: 'hitSize', label: 'Flash size', min: 0, max: 1.2, step: 0.01, unit: 'u' },
    { key: 'hitMarkSize', label: 'Hit mark size', min: 0, max: 0.42, step: 0.01, unit: 'u' },
    { key: 'hitMarkLife', label: 'Hit mark life', min: 0, max: 12, step: 0.1, unit: 's' },
    { key: 'hitGlow', label: 'Flash glow', min: 0, max: 1, step: 0.01, unit: '' },
  ] },
  { label: 'Metal Chips', fields: CHIP_CONTROLS.map(field =>
    field.key === 'chipBias' ? { ...field, label: 'Impact direction bias' } : field) },
  { label: 'Blood', fields: BLOOD_CONTROLS.map(field =>
    field.key === 'bloodBias' ? { ...field, label: 'Blood direction bias' } : field) },
]

export const ARROW_BACKUP_FORMAT = 'poe-ranged-arrow'

const ARROW_STORAGE_KEY = 'poe.ranged-arrow.tuning.v1'
const TRAIL_FADE_REVISION = 2

function isHexColor(color: unknown): color is string {
  return typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color)
}

function normalizeArrowTuning(raw: unknown, base = DEFAULT_ARROW_TUNING): ArrowTuning {
  const tuning = { ...base }
  if (!raw || typeof raw !== 'object') return tuning
  const source = raw as Partial<Record<keyof ArrowTuning, unknown>>
  if (isProjectileShape(source.shape)) tuning.shape = source.shape
  for (const key of ['airShockwave', 'useArcher', 'metalChips', 'blood'] as const) {
    const value = source[key]
    if (typeof value === 'boolean') tuning[key] = value
  }
  for (const key of ['projectileColor', 'trailColor', 'chipColor', 'bloodColor'] as const) {
    const color = source[key]
    if (isHexColor(color)) tuning[key] = color.toLowerCase()
  }
  for (const { fields } of ARROW_CONTROL_GROUPS) {
    for (const { key, min, max } of fields) {
      const value = source[key]
      if (typeof value === 'number' && Number.isFinite(value)) tuning[key] = Math.min(max, Math.max(min, value))
    }
  }
  return tuning
}

export function parseArrowBackup(raw: unknown, current: ArrowTuning): ArrowTuning {
  if (!raw || typeof raw !== 'object') throw new Error('Choose a Ranged Arrow backup.')
  const backup = raw as { format?: unknown; version?: unknown; tuning?: unknown }
  if (backup.format !== ARROW_BACKUP_FORMAT || backup.version !== 1 ||
      !backup.tuning || typeof backup.tuning !== 'object' || Array.isArray(backup.tuning)) {
    throw new Error('Choose a supported Ranged Arrow backup.')
  }
  const data = backup.tuning as Partial<Record<keyof ArrowTuning, unknown>>
  const keys = (Object.keys(DEFAULT_ARROW_TUNING) as (keyof ArrowTuning)[]).filter(key => Object.hasOwn(data, key))
  if (!keys.length) throw new Error('This backup has no Ranged Arrow settings.')
  for (const key of keys) {
    const value = data[key]
    const valid = key === 'shape' ? isProjectileShape(value) :
      typeof DEFAULT_ARROW_TUNING[key] === 'boolean' ? typeof value === 'boolean' :
      typeof DEFAULT_ARROW_TUNING[key] === 'string' ? isHexColor(value) :
      typeof value === 'number' && Number.isFinite(value)
    if (!valid) throw new Error('This backup has an invalid Ranged Arrow setting.')
  }
  return normalizeArrowTuning(data, current)
}

export function readArrowTuning(): ArrowTuning {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(ARROW_STORAGE_KEY) ?? 'null')
    const tuning = normalizeArrowTuning(raw)
    // Update the old near-instant default, without overriding a custom fade.
    if (raw && typeof raw === 'object' && !('trailFadeRevision' in raw) && tuning.trailFade === 0.115) {
      tuning.trailFade = DEFAULT_ARROW_TUNING.trailFade
    }
    return tuning
  } catch {
    return { ...DEFAULT_ARROW_TUNING }
  }
}

export function persistArrowTuning(tuning: ArrowTuning) {
  const normalized = normalizeArrowTuning(tuning)
  try {
    localStorage.setItem(ARROW_STORAGE_KEY, JSON.stringify({ ...normalized, trailFadeRevision: TRAIL_FADE_REVISION }))
  } catch {
    // Live tuning still works when storage is unavailable.
  }
  return normalized
}
