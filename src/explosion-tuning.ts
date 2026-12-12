export interface ExplosionTuning {
  readonly explosionCoreLife: number
  readonly explosionCoreLight: number
  readonly explosionGlareTime: number
  readonly explosionWarmFade: number
  readonly explosionGlareStrength: number
  readonly explosionCoreScale: number
  readonly explosionRedGlow: number
  readonly explosionRedTint: number
  readonly explosionWaveLife: number
  readonly explosionWaveReach: number
  readonly explosionWaveSpeed: number
  readonly explosionDustOpacity: number
  readonly explosionEdgeLife: number
  readonly explosionEdgeAcceleration: number
  readonly explosionEdgeEndThickness: number
  readonly explosionEdgeOpacity: number
  readonly explosionDebrisDust: number
  readonly explosionDebrisDustCount: number
  readonly explosionDebrisDustLife: number
  readonly explosionDebrisDustHeight: number
  readonly explosionDebrisDustSpread: number
  readonly explosionDirtCount: number
  readonly explosionDebrisLife: number
  readonly explosionDirtSize: number
  readonly explosionSmokeCount: number
  readonly explosionSmokeDensity: number
  readonly explosionSmokeOpacity: number
  readonly explosionSmokeScale: number
  readonly explosionSmokeHang: number
  readonly explosionSmokeRise: number
  readonly explosionSmokeSpread: number
  readonly explosionAshTail: number
}

export const DEFAULT_EXPLOSION_TUNING: ExplosionTuning = {
  explosionCoreLife: 1.49,
  explosionCoreLight: 1,
  explosionGlareTime: 0.15,
  explosionWarmFade: 1.05,
  explosionGlareStrength: 1.75,
  explosionCoreScale: 1,
  explosionRedGlow: 0.28,
  explosionRedTint: 0.40,
  explosionWaveLife: 2.85,
  explosionWaveReach: 6.02,
  explosionWaveSpeed: 1.7,
  explosionDustOpacity: 1,
  explosionEdgeLife: 2.85,
  explosionEdgeAcceleration: 0.8,
  explosionEdgeEndThickness: 0.25,
  explosionEdgeOpacity: 1,
  explosionDebrisDust: 0.85,
  explosionDebrisDustCount: 16,
  explosionDebrisDustLife: 3.5,
  explosionDebrisDustHeight: 0.125,
  explosionDebrisDustSpread: 1,
  explosionDirtCount: 26,
  explosionDebrisLife: 1.25,
  explosionDirtSize: 1,
  explosionSmokeCount: 2.25,
  explosionSmokeDensity: 1.65,
  explosionSmokeOpacity: 1,
  explosionSmokeScale: 1,
  explosionSmokeHang: 2.35,
  explosionSmokeRise: 1,
  explosionSmokeSpread: 0.45,
  explosionAshTail: 1.2,
}
