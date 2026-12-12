import * as THREE from 'three'

export const MAX_PARTICLE_COUNT = 240
const CAPACITY = 1920
const FLOOR_Y = 0.025

export interface SparkTuning {
  readonly particleCount: number
  readonly bigEmberPercent: number
  readonly bigSizeCutoff: number
  readonly minSize: number
  readonly maxSize: number
  readonly originY: number
  readonly gravity: number
  readonly sizeGravityBias: number
  readonly horizontalSpeed: number
  readonly horizontalSpread: number
  readonly upwardSpeed: number
  readonly upwardSpread: number
  readonly baseLifetime: number
  readonly lifetimeJitter: number
  readonly sizeLifetimeBonus: number
  readonly fadePower: number
  readonly endSize: number
}

export const DEFAULT_SPARK_TUNING: SparkTuning = {
  particleCount: 30,
  bigEmberPercent: 30,
  bigSizeCutoff: 70,
  minSize: 4,
  maxSize: 10,
  originY: 0.12,
  gravity: 10,
  sizeGravityBias: 0.35,
  horizontalSpeed: 1.3,
  horizontalSpread: 4.1,
  upwardSpeed: 1.7,
  upwardSpread: 3.6,
  baseLifetime: 0.3,
  lifetimeJitter: 0.16,
  sizeLifetimeBonus: 0.55,
  fadePower: 1.4,
  endSize: 0.35,
}

export function createSparks() {
  const slots = new Uint32Array(MAX_PARTICLE_COUNT)
  const positions = new Float32Array(CAPACITY * 3)
  const velocities = new Float32Array(CAPACITY * 3)
  const bornAtMs = new Float64Array(CAPACITY)
  const lifetimes = new Float32Array(CAPACITY)
  const originsY = new Float32Array(CAPACITY)
  const fadePowers = new Float32Array(CAPACITY)
  const endSizes = new Float32Array(CAPACITY)
  const gravities = new Float32Array(CAPACITY)
  const landingTimes = new Float32Array(CAPACITY)
  const sizes = new Float32Array(CAPACITY)
  const heat = new Float32Array(CAPACITY)
  const positionAttribute = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)
  const sizeAttribute = new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage)
  const endSizeAttribute = new THREE.BufferAttribute(endSizes, 1).setUsage(THREE.DynamicDrawUsage)
  const heatAttribute = new THREE.BufferAttribute(heat, 1).setUsage(THREE.DynamicDrawUsage)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', positionAttribute)
  geometry.setAttribute('sparkSize', sizeAttribute)
  geometry.setAttribute('sparkHeat', heatAttribute)
  geometry.setAttribute('sparkEndSize', endSizeAttribute)
  geometry.setDrawRange(0, 0)
  let end = 0

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { pixelRatio: { value: 1 } },
    vertexShader: `
      attribute float sparkSize;
      attribute float sparkHeat;
      attribute float sparkEndSize;
      uniform float pixelRatio;
      varying float vHeat;
      void main() {
        vHeat = sparkHeat;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = max(1.0, sparkSize * mix(sparkEndSize, 1.0, sqrt(vHeat)) * pixelRatio * 8.0 / -view.z);
      }
    `,
    fragmentShader: `
      varying float vHeat;
      void main() {
        if (vHeat <= 0.0) discard;
        float radius = length(gl_PointCoord * 2.0 - 1.0);
        float glow = 1.0 - smoothstep(0.0, 1.0, radius);
        float core = 1.0 - smoothstep(0.0, 0.42, radius);
        vec3 ember = mix(vec3(1.0, 0.19, 0.015), vec3(1.0, 0.72, 0.19), vHeat);
        vec3 color = mix(ember, vec3(1.0, 0.96, 0.76), core * vHeat);
        gl_FragColor = vec4(color, glow * vHeat);
      }
    `
  })

  const points = new THREE.Points(geometry, material)
  // The shared geometry moves every frame, so its initial bounds are not useful.
  points.frustumCulled = false
  points.visible = false

  return {
    points,
    clear() {
      lifetimes.fill(0)
      heat.fill(0)
      end = 0
      points.visible = false
      geometry.setDrawRange(0, 0)
    },
    spawn(nowMs: number, tuning = DEFAULT_SPARK_TUNING) {
      // A saturated pool drops new sparks rather than replacing live ones.
      const requested = THREE.MathUtils.clamp(Math.round(tuning.particleCount), 0, MAX_PARTICLE_COUNT)
      const bigCutoff = THREE.MathUtils.clamp(tuning.bigSizeCutoff / 100, 0, 1)
      let count = 0
      for (let i = 0; i < CAPACITY && count < requested; i++) {
        if (lifetimes[i] === 0) slots[count++] = i
      }
      const percent = THREE.MathUtils.clamp(tuning.bigEmberPercent, 0, 100)
      const bigCount = Math.round(count * percent / 100)
      for (let n = 0; n < count; n++) {
        const i = slots[n]
        const j = i * 3
        bornAtMs[i] = nowMs
        end = Math.max(end, i + 1)
        const angle = Math.random() * Math.PI * 2
        const speed = tuning.horizontalSpeed + Math.random() * tuning.horizontalSpread
        velocities[j] = Math.cos(angle) * speed
        velocities[j + 1] = tuning.upwardSpeed + Math.random() * tuning.upwardSpread
        velocities[j + 2] = Math.sin(angle) * speed
        const jitter = Math.random() * tuning.lifetimeJitter
        const sizeRoll = Math.random()
        const sizeProgress = n < bigCount
          ? bigCutoff + sizeRoll * (1 - bigCutoff)
          : sizeRoll * bigCutoff
        sizes[i] = THREE.MathUtils.lerp(tuning.minSize, tuning.maxSize, sizeProgress)
        originsY[i] = tuning.originY
        fadePowers[i] = tuning.fadePower
        endSizes[i] = tuning.endSize
        lifetimes[i] = tuning.baseLifetime + sizeProgress * tuning.sizeLifetimeBonus + jitter
        const gravity = tuning.gravity * (1 + tuning.sizeGravityBias * (2 * sizeProgress - 1))
        gravities[i] = gravity
        const upward = velocities[j + 1]
        landingTimes[i] = (upward + Math.sqrt(upward ** 2 + 2 * gravity * (originsY[i] - FLOOR_Y))) / gravity
      }
      sizeAttribute.needsUpdate = true
      endSizeAttribute.needsUpdate = true
    },
    update(nowMs: number) {
      let lastAlive = -1
      for (let i = 0; i < end; i++) {
        if (lifetimes[i] === 0) continue
        const j = i * 3
        const seconds = Math.max(0, (nowMs - bornAtMs[i]) / 1_000)
        // Closed-form motion: the same elapsed time gives the same position at any FPS.
        // Flight ends at the floor, but the ember's cooling clock keeps running.
        const flightSeconds = Math.min(seconds, landingTimes[i])
        const y = originsY[i] + velocities[j + 1] * flightSeconds - 0.5 * gravities[i] * flightSeconds ** 2
        const remaining = Math.max(0, 1 - seconds / lifetimes[i])
        if (remaining === 0) {
          lifetimes[i] = 0
          heat[i] = 0
          continue
        }
        positions[j] = velocities[j] * flightSeconds
        positions[j + 1] = Math.max(FLOOR_Y, y)
        positions[j + 2] = velocities[j + 2] * flightSeconds
        heat[i] = remaining ** fadePowers[i]
        lastAlive = i
      }
      positionAttribute.needsUpdate = true
      heatAttribute.needsUpdate = true
      end = lastAlive + 1
      geometry.setDrawRange(0, end)
      points.visible = end > 0
      return points.visible
    },
    setPixelRatio(value: number) {
      material.uniforms.pixelRatio.value = value
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    }
  }
}
