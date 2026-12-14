export const DEFAULT_HIT_SPLINTER_TUNING = {
  metalChips: true,
  chipColor: "#fffaed",
  blood: false,
  bloodColor: "#a5142b",
  bloodCount: 12,
  bloodBias: 65,
  bloodSpread: 25,
  bloodLife: 0.32,
  bloodLength: 0.7,
  bloodWidth: 1.2,
  bloodSpeed: 0.82,
  bloodGravity: 4,
  bloodMaxReach: 1.5,
  bloodOpacity: 0.9,
  splatDarkenTime: 1.1,
  chipCount: 14,
  chipBias: 70,
  chipSpread: 18,
  chipLife: 0.28,
  chipLength: 1,
  chipWidth: 1,
  chipSpeed: 1,
  chipGravity: 3,
  chipMaxReach: 1.6,
  chipGlow: 1,
  chipOrangeGlow: 1,
  chipRedTipChance: 35,
}

export const DEFAULT_SLASH_TUNING = {
  minLength: 0.62,
  maxLength: 1.14,
  minThickness: 0.55,
  maxThickness: 1,
  turnSpread: 55,
  curveRadius: 0,
  sweepTime: 0.09,
  trailLife: 0.30,
  glow: 1,
  magicMist: false,
  ...DEFAULT_HIT_SPLINTER_TUNING,
  streakCount: 6,
  streakLife: 0.19,
  streakLength: 1,
  streakWidth: 1,
  streakSpeed: 1,
  streakSpread: 16,
  streakGlow: 1,
  mistSize: 1,
  mistDecay: 0.85,
  bladeColor: "#ebfaff",
  haloColor: "#5e8cff",
}

export type HitSplinterTuning = typeof DEFAULT_HIT_SPLINTER_TUNING
export type SlashTuning = typeof DEFAULT_SLASH_TUNING
export type SlashNumericKey = Exclude<keyof SlashTuning, "bladeColor" | "haloColor" | "magicMist" | "metalChips" | "chipColor" | "bloodColor" | "blood">

export const SLASH_CONTROLS = [
  { key: 'minLength', label: 'Min length', min: 0.25, max: 2, step: 0.01, unit: 'u' },
  { key: 'maxLength', label: 'Max length', min: 0.25, max: 2, step: 0.01, unit: 'u' },
  { key: 'minThickness', label: 'Min thickness', min: 0.2, max: 2, step: 0.05, unit: '×' },
  { key: 'maxThickness', label: 'Max thickness', min: 0.2, max: 2, step: 0.05, unit: '×' },
  { key: 'curveRadius', label: 'Curve radius', min: 0, max: 8, step: 0.05, unit: 'u' },
  { key: 'turnSpread', label: 'Return spread', min: 0, max: 90, step: 1, unit: '°' },
  { key: 'sweepTime', label: 'Sweep time', min: 0.02, max: 0.5, step: 0.01, unit: 's' },
  { key: 'trailLife', label: 'Trail life', min: 0.05, max: 2, step: 0.01, unit: 's' },
  { key: 'glow', label: 'Glow', min: 0.1, max: 2.5, step: 0.05, unit: '×' },
] as const satisfies ReadonlyArray<{
  key: SlashNumericKey; label: string; min: number; max: number; step: number; unit: string
}>

export const MIST_CONTROLS = [
  { key: 'mistSize', label: 'Mist size', min: 0.25, max: 1, step: 0.05, unit: '×' },
  { key: 'mistDecay', label: 'Mist decay', min: 0.15, max: 2.5, step: 0.05, unit: 's' },
] as const

export const STREAK_CONTROLS = [
  { key: 'streakCount', label: 'Streak count', min: 0, max: 16, step: 1, unit: '' },
  { key: 'streakLife', label: 'Streak life', min: 0.04, max: 1, step: 0.01, unit: 's' },
  { key: 'streakLength', label: 'Streak length', min: 0.25, max: 2.5, step: 0.05, unit: '×' },
  { key: 'streakWidth', label: 'Streak width', min: 0.25, max: 2.5, step: 0.05, unit: '×' },
  { key: 'streakSpeed', label: 'Streak speed', min: 0.1, max: 3, step: 0.05, unit: '×' },
  { key: 'streakSpread', label: 'Streak spread', min: 0, max: 60, step: 1, unit: '°' },
  { key: 'streakGlow', label: 'Streak glow', min: 0, max: 3, step: 0.05, unit: '×' },
] as const satisfies ReadonlyArray<{
  key: SlashNumericKey; label: string; min: number; max: number; step: number; unit: string
}>

export const CHIP_CONTROLS = [
  { key: 'chipCount', label: 'Chip count', min: 0, max: 32, step: 1, unit: '' },
  { key: 'chipBias', label: 'Slash bias', min: 0, max: 100, step: 1, unit: '%' },
  { key: 'chipSpread', label: 'Chip spread', min: 0, max: 80, step: 1, unit: '°' },
  { key: 'chipLife', label: 'Chip life', min: 0.04, max: 1.2, step: 0.01, unit: 's' },
  { key: 'chipLength', label: 'Chip length', min: 0.25, max: 2.5, step: 0.05, unit: '×' },
  { key: 'chipWidth', label: 'Chip width', min: 0.25, max: 2.5, step: 0.05, unit: '×' },
  { key: 'chipSpeed', label: 'Chip speed', min: 0.1, max: 3, step: 0.05, unit: '×' },
  { key: 'chipGravity', label: 'Chip gravity', min: 0, max: 16, step: 0.25, unit: 'u/s²' },
  { key: 'chipMaxReach', label: 'Max reach', min: 0.1, max: 5, step: 0.05, unit: 'u' },
  { key: 'chipGlow', label: 'Chip glow', min: 0, max: 3, step: 0.05, unit: '×' },
  { key: 'chipOrangeGlow', label: 'Orange glow', min: 0, max: 2.5, step: 0.05, unit: '×' },
  { key: 'chipRedTipChance', label: 'Red tip chance', min: 0, max: 100, step: 1, unit: '%' },
] as const satisfies ReadonlyArray<{
  key: SlashNumericKey; label: string; min: number; max: number; step: number; unit: string
}>

export const BLOOD_CONTROLS = [
  { key: 'bloodCount', label: 'Blood count', min: 0, max: 32, step: 1, unit: '' },
  { key: 'bloodBias', label: 'Blood slash bias', min: 0, max: 100, step: 1, unit: '%' },
  { key: 'bloodSpread', label: 'Blood spread', min: 0, max: 80, step: 1, unit: '°' },
  { key: 'bloodLife', label: 'Blood life', min: 0.04, max: 1.2, step: 0.01, unit: 's' },
  { key: 'bloodLength', label: 'Blood length', min: 0.25, max: 2.5, step: 0.05, unit: '×' },
  { key: 'bloodWidth', label: 'Blood width', min: 0.25, max: 2.5, step: 0.05, unit: '×' },
  { key: 'bloodSpeed', label: 'Blood speed', min: 0.1, max: 3, step: 0.05, unit: '×' },
  { key: 'bloodGravity', label: 'Blood gravity', min: 0, max: 16, step: 0.25, unit: 'u/s²' },
  { key: 'bloodMaxReach', label: 'Blood max reach', min: 0.1, max: 5, step: 0.05, unit: 'u' },
  { key: 'bloodOpacity', label: 'Blood opacity', min: 0, max: 1, step: 0.05, unit: '×' },
  { key: 'splatDarkenTime', label: 'Splat darken time', min: 0, max: 4, step: 0.05, unit: 's' },
] as const satisfies ReadonlyArray<{
  key: SlashNumericKey; label: string; min: number; max: number; step: number; unit: string
}>

const COLOR_KEYS = ['bladeColor', 'haloColor', 'chipColor', 'bloodColor'] as const
const TOGGLE_KEYS = [['magicMist', 'Magic Mist'], ['metalChips', 'Metal Chips'], ['blood', 'Blood']] as const

const STORAGE_KEY = 'poe.magic-slash.tuning.v1'

export function readSlashTuning(): SlashTuning {
  const defaults = { ...DEFAULT_SLASH_TUNING }
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults
    const saved = raw as Record<string, unknown>
    for (const { key, min, max, step } of [...SLASH_CONTROLS, ...MIST_CONTROLS, ...STREAK_CONTROLS, ...CHIP_CONTROLS, ...BLOOD_CONTROLS]) {
      const value = saved[key]
      if (typeof value === 'number' && Number.isFinite(value)) {
        const bounded = Math.max(min, Math.min(max, value))
        defaults[key] = step === 1 ? Math.round(bounded) : bounded
      }
    }
    for (const key of COLOR_KEYS) {
      const value = saved[key]
      if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) defaults[key] = value.toLowerCase()
    }
    for (const [key] of TOGGLE_KEYS) {
      const value = saved[key]
      if (typeof value === 'boolean') defaults[key] = value
    }
    defaults.maxLength = Math.max(defaults.minLength, defaults.maxLength)
    defaults.maxThickness = Math.max(defaults.minThickness, defaults.maxThickness)
  } catch {
    // The effect still works if storage is unavailable.
  }
  return defaults
}

export const SLASH_BACKUP_FORMAT = 'poe-magic-slash'

export function parseSlashBackup(raw: unknown, current: SlashTuning): SlashTuning {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('Choose a Magic Slash backup.')
  const backup = raw as Record<string, unknown>
  if (backup.format !== SLASH_BACKUP_FORMAT || backup.version !== 1) throw new Error('Choose a supported Magic Slash backup.')
  if (typeof backup.tuning !== 'object' || backup.tuning === null || Array.isArray(backup.tuning)) {
    throw new Error('This backup does not contain Magic Slash settings.')
  }
  const settings = backup.tuning as Record<string, unknown>
  const next = { ...current }
  let count = 0
  for (const { key, min, max, label, step } of [...SLASH_CONTROLS, ...MIST_CONTROLS, ...STREAK_CONTROLS, ...CHIP_CONTROLS, ...BLOOD_CONTROLS]) {
    if (!Object.hasOwn(settings, key)) continue
    const value = settings[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(label + ' must be a number.')
    const bounded = Math.max(min, Math.min(max, value))
    next[key] = step === 1 ? Math.round(bounded) : bounded
    count++
  }
  for (const key of COLOR_KEYS) {
    if (!Object.hasOwn(settings, key)) continue
    const value = settings[key]
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Effect colors must use six-digit hex values.')
    next[key] = value.toLowerCase()
    count++
  }
  for (const [key, label] of TOGGLE_KEYS) {
    if (!Object.hasOwn(settings, key)) continue
    const value = settings[key]
    if (typeof value !== 'boolean') throw new Error(label + ' must be on or off.')
    next[key] = value
    count++
  }
  if (count === 0) throw new Error('No recognized Magic Slash settings were found.')
  next.maxLength = Math.max(next.minLength, next.maxLength)
  next.maxThickness = Math.max(next.minThickness, next.maxThickness)
  return next
}

export function persistSlashTuning(tuning: SlashTuning) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tuning)) } catch { /* memory only */ }
}
