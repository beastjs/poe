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
  mistSize: 1,
  mistDecay: 0.85,
  bladeColor: "#ebfaff",
  haloColor: "#5e8cff",
}

export type SlashTuning = typeof DEFAULT_SLASH_TUNING
export type SlashNumericKey = Exclude<keyof SlashTuning, "bladeColor" | "haloColor" | "magicMist">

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

const STORAGE_KEY = 'poe.magic-slash.tuning.v1'

export function readSlashTuning(): SlashTuning {
  const defaults = { ...DEFAULT_SLASH_TUNING }
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults
    const saved = raw as Record<string, unknown>
    for (const { key, min, max } of [...SLASH_CONTROLS, ...MIST_CONTROLS]) {
      const value = saved[key]
      if (typeof value === 'number' && Number.isFinite(value)) defaults[key] = Math.max(min, Math.min(max, value))
    }
    for (const key of ['bladeColor', 'haloColor'] as const) {
      const value = saved[key]
      if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) defaults[key] = value.toLowerCase()
    }
    if (typeof saved.magicMist === "boolean") defaults.magicMist = saved.magicMist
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
  for (const { key, min, max, label, step } of [...SLASH_CONTROLS, ...MIST_CONTROLS]) {
    if (!Object.hasOwn(settings, key)) continue
    const value = settings[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(label + ' must be a number.')
    const bounded = Math.max(min, Math.min(max, value))
    next[key] = step === 1 ? Math.round(bounded) : bounded
    count++
  }
  for (const key of ['bladeColor', 'haloColor'] as const) {
    if (!Object.hasOwn(settings, key)) continue
    const value = settings[key]
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Blade and halo colors must use six-digit hex values.')
    next[key] = value.toLowerCase()
    count++
  }
  if (Object.hasOwn(settings, 'magicMist')) {
    if (typeof settings.magicMist !== 'boolean') throw new Error('Magic Mist must be on or off.')
    next.magicMist = settings.magicMist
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
