import { DEFAULT_IMPACT_TUNING, type ImpactTuning } from './impact'
import { MAX_PARTICLE_COUNT } from './sparks'
import { MAX_SMOKE_PUFFS } from './smoke'

export type TuningTab = 'impact' | 'explosion'
type Control = { key: keyof ImpactTuning; label: string; min: number; max: number; step: number; unit?: string };
export const tuningGroups: Array<{ label: string; controls: Control[] }> = [
  { label: 'Spawn', controls: [
    { key: 'particleCount', label: 'Particles', min: 0, max: MAX_PARTICLE_COUNT, step: 1 },
    { key: 'bigEmberPercent', label: 'Big embers', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'bigSizeCutoff', label: 'Big cutoff', min: 5, max: 95, step: 1, unit: '%' },
    { key: 'minSize', label: 'Min size', min: 1, max: 24, step: 0.5 },
    { key: 'maxSize', label: 'Max size', min: 1, max: 48, step: 0.5 },
    { key: 'originY', label: 'Height', min: 0.03, max: 3, step: 0.01 },
  ] },
  { label: 'Motion', controls: [
    { key: 'gravity', label: 'Gravity', min: 2, max: 24, step: 0.5 },
    { key: 'sizeGravityBias', label: 'Size → fall', min: 0, max: 0.8, step: 0.05 },
    { key: 'horizontalSpeed', label: 'Outward', min: 0, max: 12, step: 0.1 },
    { key: 'horizontalSpread', label: 'Out spread', min: 0, max: 12, step: 0.1 },
    { key: 'upwardSpeed', label: 'Lift', min: 0, max: 12, step: 0.1 },
    { key: 'upwardSpread', label: 'Lift spread', min: 0, max: 12, step: 0.1 },
  ] },
  { label: 'Cooling', controls: [
    { key: 'baseLifetime', label: 'Base life', min: 0.05, max: 3, step: 0.05, unit: 's' },
    { key: 'lifetimeJitter', label: 'Life spread', min: 0, max: 2, step: 0.01, unit: 's' },
    { key: 'sizeLifetimeBonus', label: 'Size → glow', min: 0, max: 1.5, step: 0.05, unit: 's' },
    { key: 'fadePower', label: 'Fade curve', min: 0.1, max: 5, step: 0.1 },
    { key: 'endSize', label: 'End scale', min: 0, max: 1, step: 0.05, unit: '×' },
  ] },
  { label: 'Smoke', controls: [
    { key: 'smokeCount', label: 'Puffs', min: 0, max: MAX_SMOKE_PUFFS, step: 1 },
    { key: 'smokeLifetime', label: 'Lifetime', min: 0.05, max: 4, step: 0.01, unit: 's' },
    { key: 'smokeLifetimeJitter', label: 'Life spread', min: 0, max: 2, step: 0.01, unit: 's' },
    { key: 'smokeRise', label: 'Rise', min: 0, max: 3, step: 0.05, unit: '×' },
    { key: 'smokeSpread', label: 'Spread', min: 0, max: 3, step: 0.05, unit: '×' },
    { key: 'smokeSize', label: 'Size', min: 0.1, max: 4, step: 0.05, unit: '×' },
    { key: 'smokeOpacity', label: 'Opacity', min: 0, max: 1, step: 0.01 },
    { key: 'smokePush', label: 'Impact push', min: 0, max: 16, step: 0.25 },
    { key: 'smokePushLift', label: 'Push lift', min: 0, max: 1, step: 0.05, unit: '×' },
    { key: 'smokeAgeResponse', label: 'Age bias', min: 0, max: 1, step: 0.05 },
  ] },
  { label: 'Flash', controls: [
    { key: 'flashSeconds', label: 'Duration', min: 0.02, max: 2, step: 0.01, unit: 's' },
    { key: 'flashIntensity', label: 'Intensity', min: 0, max: 3, step: 0.05, unit: '×' },
    { key: 'flashStartSize', label: 'Start scale', min: 0, max: 3, step: 0.05, unit: '×' },
    { key: 'flashExpansion', label: 'Expansion', min: 0, max: 4, step: 0.05, unit: '×' },
    { key: 'flashFadePower', label: 'Falloff', min: 0.1, max: 6, step: 0.1 },
  ] },
];

export const explosionGroups: Array<{ label: string; controls: Control[] }> = [
  { label: 'Cloud heat', controls: [
    { key: 'explosionCoreLife', label: 'Core life', min: 0.05, max: 3, step: 0.01, unit: 's' },
    { key: 'explosionCoreLight', label: 'Core light', min: 0, max: 8, step: 0.05, unit: '×' },
    { key: 'explosionGlareTime', label: 'Glare time', min: 0, max: 3, step: 0.01, unit: 's' },
    { key: 'explosionGlareStrength', label: 'Glare strength', min: 0, max: 4, step: 0.05, unit: '×' },
    { key: 'explosionWarmFade', label: 'Warm fade', min: 0.1, max: 3, step: 0.05, unit: 's' },
    { key: 'explosionCoreScale', label: 'Heat reach', min: 0.1, max: 3, step: 0.05, unit: '×' },
    { key: 'explosionRedGlow', label: 'Red glow', min: 0, max: 1, step: 0.01, unit: '×' },
    { key: 'explosionRedTint', label: 'Red tint', min: 0, max: 1, step: 0.01 },
  ] },
  { label: 'Ground wave', controls: [
    { key: 'explosionWaveLife', label: 'Wave life', min: 0.1, max: 30, step: 0.05, unit: 's' },
    { key: 'explosionWaveReach', label: 'Reach', min: 0.5, max: 12, step: 0.01 },
    { key: 'explosionWaveSpeed', label: 'Speed', min: 0.1, max: 6, step: 0.05 },
    { key: 'explosionDustOpacity', label: 'Dust opacity', min: 0, max: 2, step: 0.05, unit: '×' },
    { key: 'explosionEdgeLife', label: 'Edge life', min: 0, max: 6, step: 0.05, unit: 's' },
    { key: 'explosionEdgeAcceleration', label: 'Edge acceleration', min: 0, max: 1, step: 0.05, unit: 'u/s²' },
    { key: 'explosionEdgeEndThickness', label: 'Edge end thickness', min: 0.1, max: 1, step: 0.05, unit: '×' },
    { key: 'explosionEdgeOpacity', label: 'Edge opacity', min: 0, max: 1, step: 0.01, unit: '×' },
  ] },
  { label: 'Heavy smoke', controls: [
    { key: 'explosionSmokeCount', label: 'Puff count', min: 0, max: 4, step: 0.05, unit: '×' },
    { key: 'explosionSmokeDensity', label: 'Density', min: 0, max: 6, step: 0.05, unit: '×' },
    { key: 'explosionSmokeOpacity', label: 'Opacity', min: 0, max: 1, step: 0.01, unit: '×' },
    { key: 'explosionSmokeScale', label: 'Puff size', min: 0.25, max: 3, step: 0.05, unit: '×' },
    { key: 'explosionSmokeHang', label: 'Hang time', min: 0.25, max: 4, step: 0.05, unit: '×' },
    { key: 'explosionSmokeSpread', label: 'Ash spread', min: 0, max: 2, step: 0.05, unit: '×' },
    { key: 'explosionAshTail', label: 'Ash tail', min: 0, max: 6, step: 0.05, unit: 's' },
    { key: 'explosionSmokeRise', label: 'Rise', min: 0, max: 3, step: 0.05, unit: '×' },
  ] },
  { label: 'Debris', controls: [
    { key: 'explosionDebrisDust', label: 'Dust opacity', min: 0, max: 1, step: 0.01, unit: '×' },
    { key: 'explosionDebrisDustCount', label: 'Dust count', min: 0, max: 32, step: 1 },
    { key: 'explosionDebrisDustLife', label: 'Dust life', min: 0.25, max: 30, step: 0.05, unit: 's' },
    { key: 'explosionDebrisDustHeight', label: 'Dust height', min: 0.025, max: 1.5, step: 0.025, unit: 'u' },
    { key: 'explosionDebrisDustSpread', label: 'Dust spread', min: 0.25, max: 2, step: 0.05, unit: '×' },
    { key: 'explosionDirtCount', label: 'Dirt count', min: 0, max: 96, step: 1 },
    { key: 'explosionDebrisLife', label: 'Debris life', min: 0.15, max: 4, step: 0.05, unit: 's' },
    { key: 'explosionDirtSize', label: 'Dirt size', min: 0.25, max: 3, step: 0.05, unit: '×' },
  ] },
];
const allControls = [...tuningGroups, ...explosionGroups];

const TUNING_STORAGE_KEY = 'poe.impact-lab.tuning.v1';
export const TUNING_BACKUP_FORMAT = 'poe-impact-lab';

export function parseBackup(parsed: unknown, current: ImpactTuning): ImpactTuning {
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  if (!isRecord(parsed)) throw new Error('This JSON does not contain Impact Lab settings.');
  let settings: unknown = parsed;
  if (Object.hasOwn(parsed, 'format')) {
    if (parsed.format !== TUNING_BACKUP_FORMAT || parsed.version !== 1) {
      throw new Error('This is not a supported Impact Lab backup.');
    }
    settings = parsed.tuning;
  }
  if (!isRecord(settings)) throw new Error('This JSON does not contain Impact Lab settings.');
  const patch: Partial<Record<keyof ImpactTuning, number>> = {};
  for (const { controls } of allControls) {
    for (const { key, label } of controls) {
      if (!Object.hasOwn(settings, key)) continue;
      const value = settings[key];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(label + ' must be a number. No settings were changed.');
      }
      patch[key] = value;
    }
  }
  if (typeof settings.sizeSpread === 'number' && Number.isFinite(settings.sizeSpread) && patch.maxSize === undefined) {
    patch.maxSize = (patch.minSize ?? current.minSize) + Math.min(24, Math.max(0, settings.sizeSpread));
  }
  if (Object.keys(patch).length === 0) throw new Error('No recognized tuning settings were found.');
  return normalizeTuning({ ...current, ...patch });
}

export function normalizeTuning(raw: unknown): ImpactTuning {
  const next = { ...DEFAULT_IMPACT_TUNING };
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return next;
  const values = raw as Record<string, unknown>;
  for (const group of allControls) {
    for (const { key, min, max, step } of group.controls) {
      const value = values[key];
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      const bounded = Math.min(max, Math.max(min, value));
      next[key] = step === 1 ? Math.round(bounded) : bounded;
    }
  }
  if ((typeof values.maxSize !== 'number' || !Number.isFinite(values.maxSize)) &&
      typeof values.sizeSpread === 'number' && Number.isFinite(values.sizeSpread)) {
    next.maxSize = next.minSize + Math.min(24, Math.max(0, values.sizeSpread));
  }
  next.maxSize = Math.max(next.minSize, next.maxSize);
  return next;
}

export function readTuning(): ImpactTuning {
  try {
    const raw = window.localStorage.getItem(TUNING_STORAGE_KEY);
    return raw === null ? DEFAULT_IMPACT_TUNING : normalizeTuning(JSON.parse(raw));
  } catch {
    return DEFAULT_IMPACT_TUNING;
  }
}

export function persistTuning(tuning: ImpactTuning): void {
  try {
    window.localStorage.setItem(TUNING_STORAGE_KEY, JSON.stringify(tuning));
  } catch {
    // Tuning still works in memory when browser storage is unavailable.
  }
}
