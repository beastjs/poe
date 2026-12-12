import * as THREE from 'three'
import { DEFAULT_EXPLOSION_TUNING, type ExplosionTuning } from './explosion-tuning'

export const MAX_SMOKE_PUFFS = 32
const KICK_DAMPING = 5
const ORIGIN_Y = 0.20
const GLARE_QUAD_SCALE = 4.2
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

export interface SmokeTuning {
  readonly smokeCount: number
  readonly smokeLifetime: number
  readonly smokeLifetimeJitter: number
  readonly smokeRise: number
  readonly smokeSpread: number
  readonly smokeSize: number
  readonly smokeOpacity: number
  readonly smokePush: number
  readonly smokePushLift: number
  readonly smokeAgeResponse: number
}

export const DEFAULT_SMOKE_TUNING: SmokeTuning = {
  smokeCount: 8,
  smokeLifetime: 0.94,
  smokeLifetimeJitter: 0.46,
  smokeRise: 1,
  smokeSpread: 1,
  smokeSize: 1,
  smokeOpacity: 0.56,
  smokePush: 6,
  smokePushLift: 0.15,
  smokeAgeResponse: 0.65,
}
const CAPACITY = 96
const RED_HEAT = 0.31

interface Puff {
  start: number
  duration: number
  x: number
  z: number
  height: number
  crownY: number
  size: number
  seed: number
  opacity: number
  bodyOpacity: number
  burstAt: number
  heatLife: number
  heatDelay: number
  warmFade: number
  heatLight: number
  heatReach: number
  redGlow: number
  redTint: number
  glareLife: number
  glarePower: number
  heavy: boolean
  ground: boolean
  debrisDust: boolean
  age: number
  depth: number
  kickAt: number
  position: THREE.Vector3
  offset: THREE.Vector3
  velocity: THREE.Vector3
}

function coolingHeat(now: number, puff: Puff): number {
  if (puff.heatLife <= 0) return 0
  // The white flash and thermal fade have separate clocks.
  const cooling = Math.max(0, now - puff.burstAt - puff.heatDelay)
  if (cooling <= puff.warmFade) {
    return THREE.MathUtils.lerp(1, RED_HEAT, THREE.MathUtils.smoothstep(cooling, 0, puff.warmFade))
  }
  return RED_HEAT * (1 - THREE.MathUtils.smoothstep(cooling, puff.warmFade, puff.heatLife))
}

export function createSmoke(camera: THREE.Camera) {
  const geometry = new THREE.PlaneGeometry(1, 1)
  const ages = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage)
  const seeds = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage)
  const opacities = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 2), 2).setUsage(THREE.DynamicDrawUsage)
  const heavies = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage)
  const crowns = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage)
  const glows = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const glares = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('puffAge', ages)
  geometry.setAttribute('puffSeed', seeds)
  geometry.setAttribute('puffOpacity', opacities)
  geometry.setAttribute('puffHeavy', heavies)
  geometry.setAttribute('puffCrown', crowns)
  geometry.setAttribute('puffGlow', glows)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float puffAge;
      attribute float puffSeed;
      attribute vec2 puffOpacity;
      attribute float puffHeavy;
      attribute float puffCrown;
      attribute vec4 puffGlow;
      varying vec2 vUv;
      varying float vAge;
      varying float vSeed;
      varying vec2 vOpacity;
      varying float vHeavy;
      varying float vCrown;
      varying vec4 vGlow;
      varying float vFloorHeight;
      void main() {
        vUv = uv;
        vAge = puffAge;
        vSeed = puffSeed;
        vOpacity = puffOpacity;
        vHeavy = puffHeavy;
        vCrown = puffCrown;
        vGlow = puffGlow;
        vFloorHeight = (modelMatrix * instanceMatrix * vec4(position, 1.0)).y;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vAge;
      varying float vSeed;
      varying vec2 vOpacity;
      varying float vHeavy;
      varying float vCrown;
      varying vec4 vGlow;
      varying float vFloorHeight;
      float hash(vec2 p) {
        vec3 h = fract(vec3(p.xyx) * 0.1031);
        h += dot(h, h.yzx + 33.33);
        return fract((h.x + h.y) * h.z);
      }
      float noise(vec2 p) {
        vec2 cell = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
          mix(hash(cell + vec2(0.0, 1.0)), hash(cell + 1.0), f.x), f.y
        );
      }
      float lobe(vec2 p, vec2 center, vec2 radius) {
        vec2 d = (p - center) / radius;
        return 1.0 - smoothstep(0.16, 1.0, dot(d, d));
      }
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        vec2 seed = vec2(vSeed * 0.71, vSeed * 1.17);
        float rollA = hash(seed + 2.0);
        float rollB = hash(seed + 7.0);
        float handedness = rollA < 0.5 ? -1.0 : 1.0;

        // Warp several off-center density lobes, not a radial shell.
        vec2 flow = vec2(0.23, -0.54) * vAge;
        vec2 domain = 2.6 * p + seed + flow;
        vec2 warp = vec2(noise(domain), noise(domain + vec2(5.2, -3.7))) - 0.5;
        vec2 warped = p + warp * (0.30 + 0.18 * vAge);
        vec2 bodyAt = vec2(0.15 * (rollA - 0.65), -0.12 + rollB * 0.14);
        float body = 0.90 * lobe(warped, bodyAt, vec2(0.53 + rollA * 0.17, 0.43 + rollB * 0.19));
        float shoulder = 0.87 * lobe(warped,
          vec2(handedness * (0.24 + 0.12 * rollB), 0.16 + rollA * 0.16),
          vec2(0.47, 0.46 - 0.09 * rollB));
        float tail = 0.67 * lobe(warped,
          vec2(-handedness * (0.27 + 0.12 * vAge), 0.08 + 0.27 * rollB),
          vec2(0.35, 0.32 + 0.11 * vAge));
        float wisp = 0.46 * lobe(warped,
          vec2(-handedness * 0.22, -0.32 + 0.22 * rollA),
          vec2(0.42, 0.23));
        float silhouette = 1.0 - (1.0 - body) * (1.0 - shoulder) * (1.0 - tail) * (1.0 - wisp);

        // Fine breakup lives inside the plume; it never hollows out the center.
        float folds = noise(warped * 5.4 + seed + flow);
        float grain = noise(warped * 12.0 + seed * 1.7 + flow * 1.4);
        float border = 1.0 - smoothstep(0.86, 1.0, max(abs(p.x), abs(p.y)));
        float density = silhouette * mix(0.57, 1.0, folds * 0.78 + grain * 0.22) * border;
        float airy = smoothstep(0.0, 0.15, vAge) * pow(1.0 - vAge, 1.45);
        float debrisDust = 1.0 - step(-0.5, vCrown);
        float rolling = smoothstep(0.0, mix(0.12, 0.036, max(0.0, vCrown)), mix(vAge, vGlow.x, debrisDust)) *
          (1.0 - smoothstep(0.47, 1.0, vAge));
        float envelope = mix(airy, rolling, vHeavy);
        vec3 soot = vec3(0.080, 0.082, 0.106);
        vec3 ash = vec3(0.43, 0.44, 0.48);
        float light = clamp(0.18 + 0.46 * folds + 0.24 * warped.y - 0.19 * body, 0.0, 1.0);
        vec3 tint = mix(soot, ash, light);
        tint += vec3(0.10, 0.037, 0.0) * (1.0 - smoothstep(0.03, 0.35, vAge));
        float rim = clamp(0.40 + 0.67 * warped.y - 0.39 * warped.x + 0.26 * folds - 0.28 * body, 0.0, 1.0);
        vec3 rollingTint = mix(vec3(0.105, 0.117, 0.15), vec3(0.61, 0.57, 0.51), rim);
        tint = mix(tint, rollingTint, vHeavy);
        float volume = mix(density, pow(density, 0.67), vHeavy);
        vec3 dirtTint = mix(vec3(0.28, 0.225, 0.17), vec3(0.70, 0.59, 0.45), rim);
        tint = mix(tint, dirtTint, debrisDust);
        if (debrisDust > 0.5) {
          // A filled, rounded billow; keep subtle irregular edges instead of wispy fingers.
          vec2 roundDust = p + warp * 0.14;
          float radius2 = dot(roundDust, roundDust);
          float roundedVolume = (1.0 - smoothstep(0.24, 0.82, radius2)) * mix(0.74, 1.0, folds) * border;
          volume = roundedVolume;
          float dome = sqrt(max(0.0, 1.0 - radius2));
          // Stable per-puff shade plus softer pockets within each billow.
          float darkPuff = smoothstep(0.38, 0.94, hash(vec2(vSeed * 0.37, 15.7)));
          float shadowPocket = (1.0 - folds) * 0.19;
          tint *= mix(0.86, 1.04, dome) * (1.0 - 0.43 * darkPuff - shadowPocket);
          tint = mix(tint, tint * vec3(0.94, 0.99, 1.10), darkPuff * 0.55);
        }
        if (vCrown > 0.5) {
          // A filled, softly lit volume with a slightly scalloped edge.
          vec2 roundP = p + warp * 0.18;
          float radius2 = dot(roundP, roundP);
          float roundDensity = (1.0 - smoothstep(0.27, 0.88, radius2)) * mix(0.68, 1.0, folds);
          float front = sqrt(max(0.0, 1.0 - radius2));
          vec3 normal = normalize(vec3(roundP, front) + vec3(0.0, 0.0, 0.001));
          float lightness = clamp(dot(normal, normalize(vec3(-0.47, 0.74, 0.48))), 0.0, 1.0);
          vec3 volumeTint = mix(vec3(0.10, 0.115, 0.15), vec3(0.62, 0.58, 0.52),
            clamp(0.08 + 0.69 * lightness + 0.15 * folds, 0.0, 1.0));
          tint = mix(tint, volumeTint, 0.79);
          volume = mix(volume, roundDensity, 0.83);
        }
        // The emissive head and the cooled ash share the same density and silhouette.
        float hot = vGlow.x * (1.0 - debrisDust) * mix(0.80, 1.0, smoothstep(-0.50, 0.35, warped.y));
        float cooledRed = 1.0 - smoothstep(0.19, 0.61, hot);
        // Cooling shifts the tint and cuts visible emission, without making the soot vanish.
        float emission = vGlow.y * smoothstep(0.0, 0.235, hot) * mix(1.0, vGlow.z, cooledRed);
        float glow = clamp(emission, 0.0, 1.0);
        float highlight = (1.0 - exp(-0.24 * max(0.0, emission - 1.0))) * smoothstep(0.37, 0.91, hot);
        vec3 ember = mix(vec3(0.57, 0.32, 0.16), vec3(0.88, 0.095, 0.022), vGlow.w);
        vec3 orange = vec3(1.0, 0.51, 0.12);
        vec3 gold = vec3(1.0, 0.97, 0.785);
        vec3 heatColor = mix(ember, orange, smoothstep(0.18, 0.65, hot));
        heatColor = mix(heatColor, gold, smoothstep(0.51, 0.91, hot));
        tint = mix(tint, heatColor, glow * (0.86 + 0.14 * folds));
        tint = mix(tint, vec3(1.0, 0.997, 0.98), highlight * volume);
        float glowCoverage = mix(0.85, 0.11, cooledRed) * glow + 0.18 * highlight;
        float coverage = clamp(volume * envelope * (1.0 + glowCoverage), 0.0, 1.0);
        // Preserve the existing blend up to 1× opacity, then accumulate optical density.
        float densityAlpha = vOpacity.x <= 1.0 ? coverage * vOpacity.x : 1.0 - pow(1.0 - coverage, vOpacity.x);
        float floorBlend = mix(1.0, smoothstep(0.0, 0.13, vFloorHeight), debrisDust);
        float alpha = densityAlpha * vOpacity.y * floorBlend;
        gl_FragColor = vec4(tint, alpha);
      }
    `,
  })

  const mesh = new THREE.InstancedMesh(geometry, material, CAPACITY)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.visible = false
  // Composite only the optical halo in front. The cloud stays in normal depth order.
  const glareGeometry = new THREE.PlaneGeometry(1, 1)
  glareGeometry.setAttribute('puffGlare', glares)
  const glareMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    vertexShader: `
      attribute float puffGlare;
      varying vec2 vUv;
      varying float vGlare;
      void main() {
        vUv = uv;
        vGlare = puffGlare;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vGlare;
      void main() {
        vec2 p = (vUv * 2.0 - 1.0) * ${GLARE_QUAD_SCALE};
        float r2 = dot(p, p);
        float edge = 1.0 - smoothstep(3.08, 4.1, max(abs(p.x), abs(p.y)));
        float halo = 0.27 * exp(-0.24 * r2) + 1.08 * exp(-1.60 * r2);
        vec3 white = mix(vec3(1.0, 0.87, 0.64), vec3(1.0, 1.0, 0.99), exp(-0.48 * r2));
        gl_FragColor = vec4(white, min(1.0, halo) * edge * vGlare);
      }
    `,
  })
  const glareMesh = new THREE.InstancedMesh(glareGeometry, glareMaterial, CAPACITY)
  glareMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  glareMesh.frustumCulled = false
  glareMesh.renderOrder = 4
  glareMesh.count = 0
  glareMesh.visible = false

  const transform = new THREE.Object3D()
  const cameraDirection = new THREE.Vector3()
  const puffs: Puff[] = []
  const visible: Puff[] = []
  const direction = new THREE.Vector3()

  const dustMotionAge = (puff: Puff, age: number) =>
    Math.min(1, age * puff.duration / (1000 * DEFAULT_EXPLOSION_TUNING.explosionDebrisDustLife))

  function sample(puff: Puff, now: number, age: number) {
    const drift = 1 - (1 - age) ** 2
    const sinceKick = Math.max(0, now - puff.kickAt) / 1000
    const dampedTravel = -Math.expm1(-KICK_DAMPING * sinceKick) / KICK_DAMPING
    const crown = puff.heavy && !puff.ground
    const rise = crown ? 1 - (1 - age) ** 1.5 : age
    const bloom = puff.debrisDust ? 1 - (1 - dustMotionAge(puff, age)) ** 3 : crown ? 1 - (1 - age) ** 3 : drift
    puff.position.set(puff.x * bloom, Math.max(ORIGIN_Y, ORIGIN_Y + puff.height * rise + puff.crownY * bloom), puff.z * bloom)
      .add(puff.offset).addScaledVector(puff.velocity, dampedTravel)
    if (puff.debrisDust) puff.position.y = puff.height
    return dampedTravel
  }

  function pushExisting(now: number, tuning: SmokeTuning) {
    if (tuning.smokePush === 0) return
    for (const puff of puffs) {
      const age = Math.max(0, (now - puff.start) / puff.duration)
      if (age >= 1) continue

      // Carry forward the position and momentum of earlier pushes without resetting age.
      const travelled = sample(puff, now, age)
      const elapsed = Math.max(0, now - puff.kickAt) / 1000
      puff.offset.addScaledVector(puff.velocity, travelled)
      puff.velocity.multiplyScalar(Math.exp(-KICK_DAMPING * elapsed))
      puff.kickAt = now

      const distance = Math.hypot(puff.position.x, puff.position.y - ORIGIN_Y, puff.position.z)
      direction.set(puff.position.x, 0, puff.position.z)
      if (direction.lengthSq() < 0.000001) direction.set(Math.cos(puff.seed), 0, Math.sin(puff.seed))
      direction.normalize()
      const ageResponse = 1 - tuning.smokeAgeResponse * (1 - age)
      const impulse = tuning.smokePush * ageResponse * (puff.heavy ? 0.48 : 1) / (1 + 1.5 * distance)
      puff.velocity.addScaledVector(direction, impulse)
      if (!puff.debrisDust) puff.velocity.y += impulse * tuning.smokePushLift
    }
  }

  return {
    mesh,
    glareMesh,
    burst(now: number, tuning = DEFAULT_SMOKE_TUNING, explosion?: ExplosionTuning, flashLight = 1) {
      const heavy = explosion !== undefined
      pushExisting(now, tuning)
      if (tuning.smokeOpacity === 0 || explosion?.explosionSmokeDensity === 0) return
      const count = THREE.MathUtils.clamp(Math.round(tuning.smokeCount * (explosion?.explosionSmokeCount ?? 1)), 0, MAX_SMOKE_PUFFS)
      const debrisDustOpacity = explosion ? (explosion.explosionDebrisDust ?? DEFAULT_EXPLOSION_TUNING.explosionDebrisDust) : 0
      const dustCount = debrisDustOpacity > 0 && count > 0
        ? (explosion?.explosionDebrisDustCount ?? DEFAULT_EXPLOSION_TUNING.explosionDebrisDustCount) : 0
      const outerDustCount = Math.ceil(dustCount * 0.625)
      const warmFade = (explosion?.explosionWarmFade ?? 0) * 1000
      const heatDelay = explosion && explosion.explosionGlareStrength > 0 && explosion.explosionCoreLight * flashLight > 0
        ? explosion.explosionGlareTime * 1000 : 0
      const orientation = heavy && count > 0 ? Math.random() * Math.PI * 2 : 0
      const crownCount = Math.max(1, count - 1 - Math.floor((count - 1) / 4))
      let crownIndex = 0
      for (let i = 0; i < count + dustCount && puffs.length < CAPACITY; i++) {
        const debrisDust = i >= count
        const ground = debrisDust || (heavy && i > 0 && i % 4 === 0)
        const center = heavy && i === 0
        const angle = Math.random() * Math.PI * 2
        const spread = (0.32 + Math.random() * 0.72) * tuning.smokeSpread
        const normalStart = 18 + i * 9 * Math.min(1, 8 / count)
        const heavyStart = debrisDust ? 105 + 225 * (i - count) / Math.max(1, dustCount - 1) : ground ? 126 + i * 14 : center ? 0 : 25 + i * 11
        let duration = (tuning.smokeLifetime + Math.random() * tuning.smokeLifetimeJitter) *
          (explosion ? explosion.explosionSmokeHang + (ground ? 0.15 : 0) : 1) + (explosion?.explosionAshTail ?? 0)
        const baseHeight = 0.6 + Math.random() * 0.7
        const baseSize = 0.76 + Math.random() * 0.64
        let x = Math.cos(angle) * spread
        let z = Math.sin(angle) * spread
        let crownY = 0
        let height = baseHeight * tuning.smokeRise
        let size = baseSize * tuning.smokeSize

        if (explosion) {
          if (debrisDust) {
            // Stagger broad dirt billows around the foot of the ash cloud.
            const index = i - count
            const outer = index < outerDustCount
            const ringIndex = outer ? index : index - outerDustCount
            const ringCount = outer ? outerDustCount : dustCount - outerDustCount
            const azimuth = orientation + (ringIndex + (outer ? 0 : 0.5) + 0.52 * Math.random()) / ringCount * Math.PI * 2
            const radius = ((outer ? 0.97 : 0.50) + 0.46 * Math.random()) * tuning.smokeSize * explosion.explosionSmokeScale *
              (explosion.explosionDebrisDustSpread ?? DEFAULT_EXPLOSION_TUNING.explosionDebrisDustSpread)
            x = Math.cos(azimuth) * radius
            z = Math.sin(azimuth) * radius
            height = explosion.explosionDebrisDustHeight ?? DEFAULT_EXPLOSION_TUNING.explosionDebrisDustHeight
            size = (0.98 + 0.53 * baseSize) * tuning.smokeSize * explosion.explosionSmokeScale
            duration = explosion.explosionDebrisDustLife ?? DEFAULT_EXPLOSION_TUNING.explosionDebrisDustLife
          } else if (ground) {
            x *= explosion.explosionSmokeSpread * 1.95
            z *= explosion.explosionSmokeSpread * 1.95
            height *= explosion.explosionSmokeRise * 0.36
            size *= explosion.explosionSmokeScale * 1.13
          } else {
            height = (0.81 + 0.16 * baseHeight) * tuning.smokeRise * explosion.explosionSmokeRise
            size = tuning.smokeSize * explosion.explosionSmokeScale * (center ? 1.75 : 0.61 + 0.36 * baseSize)
            if (center) {
              x = 0
              z = 0
            } else {
              // The crown expands around one center; the golden angle spaces billows over the sphere.
              const y = 1 - 2 * (crownIndex + 0.5) / crownCount
              const azimuth = orientation + GOLDEN_ANGLE * crownIndex++
              const radius = (0.45 + 0.16 * baseHeight) * tuning.smokeSize * explosion.explosionSmokeScale
              const horizontal = radius * Math.sqrt(Math.max(0, 1 - y * y)) * tuning.smokeSpread *
                explosion.explosionSmokeSpread / DEFAULT_EXPLOSION_TUNING.explosionSmokeSpread
              x = Math.cos(azimuth) * horizontal
              z = Math.sin(azimuth) * horizontal
              crownY = y * radius
            }
          }
        }

        puffs.push({
          start: now + (heavy ? heavyStart : normalStart),
          duration: 1000 * duration,
          x,
          z,
          height,
          crownY,
          size,
          opacity: debrisDust ? 2.3 * tuning.smokeOpacity : tuning.smokeOpacity * (explosion?.explosionSmokeDensity ?? 1),
          bodyOpacity: debrisDust ? debrisDustOpacity : explosion?.explosionSmokeOpacity ?? 1,
          burstAt: now,
          heatLife: explosion ? Math.max(explosion.explosionCoreLife * 1000, warmFade + 230) : 0,
          heatDelay,
          warmFade,
          heatLight: explosion ? flashLight * explosion.explosionCoreLight : 0,
          heatReach: debrisDust ? 0 : explosion ? Math.min(1, explosion.explosionCoreScale * (center ? 1.13 : ground ? 0.24 : 0.89)) : 0,
          redGlow: explosion?.explosionRedGlow ?? 0,
          redTint: explosion?.explosionRedTint ?? 0,
          glareLife: explosion && center ? explosion.explosionGlareTime * 1000 : 0,
          glarePower: explosion && center ? explosion.explosionGlareStrength * explosion.explosionCoreLight * flashLight : 0,
          heavy,
          ground,
          debrisDust,
          seed: Math.random() * 100,
          age: 0,
          depth: 0,
          kickAt: now,
          position: new THREE.Vector3(),
          offset: new THREE.Vector3(),
          velocity: new THREE.Vector3(),
        })
      }
    },
    update(now: number) {
      camera.getWorldDirection(cameraDirection)
      visible.length = 0
      const hasGlare = (puff: Puff) => puff.glarePower > 0 && now - puff.burstAt < puff.glareLife
      for (let i = puffs.length - 1; i >= 0; i--) {
        const puff = puffs[i]
        const age = (now - puff.start) / puff.duration
        if (age >= 1 && !hasGlare(puff)) {
          puffs.splice(i, 1)
        } else if (age >= 0) {
          // The timed halo can outlast a deliberately short smoke preset.
          puff.age = Math.min(1, age)
          sample(puff, now, puff.age)
          puff.depth = cameraDirection.dot(puff.position)
          visible.push(puff)
        }
      }

      // Alpha-blended smoke never jumps forward when its glare is on.
      visible.sort((a, b) => b.depth - a.depth)
      let glareCount = 0
      for (let i = 0; i < visible.length; i++) {
        const puff = visible[i]
        const motionAge = puff.debrisDust ? dustMotionAge(puff, puff.age) : puff.age
        const drift = 1 - (1 - motionAge) ** 2
        transform.position.copy(puff.position)
        transform.quaternion.copy(camera.quaternion)
        transform.rotateZ(puff.debrisDust ? Math.sin(puff.seed) * 0.10 : puff.heavy ? Math.sin(puff.seed) * 0.52 + puff.age * 0.19 : puff.seed + puff.age * 0.35)
        const scale = puff.size * (puff.debrisDust ? 0.69 + 0.34 * drift : 0.34 + 1.06 * drift)
        transform.scale.set(scale, puff.debrisDust ? puff.size * 0.63 : scale * (puff.ground ? 0.65 : puff.heavy ? 1 : 0.90), 1)
        transform.updateMatrix()
        mesh.setMatrixAt(i, transform.matrix)
        if (hasGlare(puff)) {
          const progress = (now - puff.burstAt) / puff.glareLife
          const peak = 1 - Math.exp(-2.45 * puff.glarePower)
          const fade = 1 - THREE.MathUtils.smoothstep(progress, 0.16, 1)
          glares.setX(glareCount, peak * fade)
          transform.quaternion.copy(camera.quaternion)
          transform.scale.setScalar(scale * GLARE_QUAD_SCALE)
          transform.updateMatrix()
          glareMesh.setMatrixAt(glareCount++, transform.matrix)
        }
        ages.setX(i, puff.age)
        seeds.setX(i, puff.seed)
        opacities.setXY(i, puff.opacity, puff.bodyOpacity)
        heavies.setX(i, puff.heavy ? 1 : 0)
        crowns.setX(i, puff.debrisDust ? -1 : puff.heavy && !puff.ground ? 1 : 0)
        const heat = coolingHeat(now, puff)
        glows.setXYZW(i, puff.debrisDust ? motionAge : heat * (0.85 + 0.15 * puff.heatReach), puff.heatLight * puff.heatReach, puff.redGlow, puff.redTint)
      }
      mesh.count = visible.length
      mesh.visible = visible.length > 0
      mesh.instanceMatrix.needsUpdate = true
      ages.needsUpdate = true
      seeds.needsUpdate = true
      opacities.needsUpdate = true
      heavies.needsUpdate = true
      crowns.needsUpdate = true
      glows.needsUpdate = true
      glareMesh.count = glareCount
      glareMesh.visible = glareCount > 0
      glareMesh.instanceMatrix.needsUpdate = true
      glares.needsUpdate = true
      return puffs.length > 0
    },
    clearHeavy() {
      for (let i = puffs.length - 1; i >= 0; i--) {
        if (puffs[i].heavy) puffs.splice(i, 1)
      }
    },
    clear() {
      puffs.length = 0
      mesh.count = 0
      mesh.visible = false
      glareMesh.count = 0
      glareMesh.visible = false
    },
    dispose() {
      glareMesh.dispose()
      glareGeometry.dispose()
      glareMaterial.dispose()
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
