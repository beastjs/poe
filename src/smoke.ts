import * as THREE from 'three'

export const MAX_SMOKE_PUFFS = 32
const KICK_DAMPING = 5
const ORIGIN_Y = 0.20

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

interface Puff {
  start: number
  duration: number
  x: number
  z: number
  height: number
  size: number
  seed: number
  opacity: number
  heavy: boolean
  ground: boolean
  age: number
  depth: number
  kickAt: number
  position: THREE.Vector3
  offset: THREE.Vector3
  velocity: THREE.Vector3
}

export function createSmoke(camera: THREE.Camera) {
  const geometry = new THREE.PlaneGeometry(1, 1)
  const ages = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage)
  const seeds = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage)
  const opacities = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage)
  const heavies = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('puffAge', ages)
  geometry.setAttribute('puffSeed', seeds)
  geometry.setAttribute('puffOpacity', opacities)
  geometry.setAttribute('puffHeavy', heavies)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float puffAge;
      attribute float puffSeed;
      attribute float puffOpacity;
      attribute float puffHeavy;
      varying vec2 vUv;
      varying float vAge;
      varying float vSeed;
      varying float vOpacity;
      varying float vHeavy;
      void main() {
        vUv = uv;
        vAge = puffAge;
        vSeed = puffSeed;
        vOpacity = puffOpacity;
        vHeavy = puffHeavy;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vAge;
      varying float vSeed;
      varying float vOpacity;
      varying float vHeavy;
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
        float rolling = smoothstep(0.0, 0.12, vAge) * (1.0 - smoothstep(0.47, 1.0, vAge));
        float envelope = mix(airy, rolling, vHeavy);
        vec3 soot = vec3(0.080, 0.082, 0.106);
        vec3 ash = vec3(0.43, 0.44, 0.48);
        float light = clamp(0.18 + 0.46 * folds + 0.24 * warped.y - 0.19 * body, 0.0, 1.0);
        vec3 tint = mix(soot, ash, light);
        tint += vec3(0.10, 0.037, 0.0) * (1.0 - smoothstep(0.03, 0.35, vAge));
        float rim = clamp(0.40 + 0.67 * warped.y - 0.39 * warped.x + 0.26 * folds - 0.28 * body, 0.0, 1.0);
        vec3 rollingTint = mix(vec3(0.105, 0.117, 0.15), vec3(0.61, 0.57, 0.51), rim);
        rollingTint += vec3(0.17, 0.060, 0.007) * (1.0 - smoothstep(0.02, 0.40, vAge)) * silhouette;
        tint = mix(tint, rollingTint, vHeavy);
        float volume = mix(density, pow(density, 0.67), vHeavy);
        gl_FragColor = vec4(tint, volume * envelope * vOpacity);
      }
    `,
  })

  const mesh = new THREE.InstancedMesh(geometry, material, CAPACITY)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.visible = false
  const transform = new THREE.Object3D()
  const cameraDirection = new THREE.Vector3()
  const puffs: Puff[] = []
  const visible: Puff[] = []
  const direction = new THREE.Vector3()

  function sample(puff: Puff, now: number, age: number) {
    const drift = 1 - (1 - age) ** 2
    const sinceKick = Math.max(0, now - puff.kickAt) / 1000
    const dampedTravel = -Math.expm1(-KICK_DAMPING * sinceKick) / KICK_DAMPING
    const rise = puff.heavy && !puff.ground ? 1 - (1 - age) ** 1.5 : age
    puff.position.set(puff.x * drift, ORIGIN_Y + puff.height * rise, puff.z * drift)
      .add(puff.offset).addScaledVector(puff.velocity, dampedTravel)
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
      const impulse = tuning.smokePush * ageResponse / (1 + 1.5 * distance)
      puff.velocity.addScaledVector(direction, impulse)
      puff.velocity.y += impulse * tuning.smokePushLift
    }
  }

  return {
    mesh,
    burst(now: number, tuning = DEFAULT_SMOKE_TUNING, heavy = false) {
      pushExisting(now, tuning)
      if (tuning.smokeOpacity === 0) return
      const count = THREE.MathUtils.clamp(Math.round(tuning.smokeCount * (heavy ? 2.25 : 1)), 0, MAX_SMOKE_PUFFS)
      for (let i = 0; i < count && puffs.length < CAPACITY; i++) {
        const angle = Math.random() * Math.PI * 2
        const ground = heavy && i % 3 === 0
        const spread = (0.32 + Math.random() * 0.72) * tuning.smokeSpread *
          (heavy ? (ground ? 1.95 : 0.82) : 1)
        const normalStart = 18 + i * 9 * Math.min(1, 8 / count)
        const heavyStart = ground ? 138 + i * 19 : 230 + i * 27
        const duration = (tuning.smokeLifetime + Math.random() * tuning.smokeLifetimeJitter) *
          (heavy ? (ground ? 2.50 : 2.35) : 1)
        puffs.push({
          start: now + (heavy ? heavyStart : normalStart),
          duration: 1000 * duration,
          x: Math.cos(angle) * spread,
          z: Math.sin(angle) * spread,
          height: (0.6 + Math.random() * 0.7) * tuning.smokeRise *
            (heavy ? (ground ? 0.38 : 1.15 + 0.47 * i / count) : 1),
          size: (0.76 + Math.random() * 0.64) * tuning.smokeSize * (heavy ? (ground ? 1.28 : 1.48) : 1),
          opacity: Math.min(1, tuning.smokeOpacity * (heavy ? 1.65 : 1)),
          heavy,
          ground,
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
      for (let i = puffs.length - 1; i >= 0; i--) {
        const puff = puffs[i]
        const age = (now - puff.start) / puff.duration
        if (age >= 1) {
          puffs.splice(i, 1)
        } else if (age >= 0) {
          puff.age = age
          sample(puff, now, age)
          puff.depth = cameraDirection.dot(puff.position)
          visible.push(puff)
        }
      }

      // Alpha-blended puffs draw back to front; sparks and flash are drawn afterward.
      visible.sort((a, b) => b.depth - a.depth)
      for (let i = 0; i < visible.length; i++) {
        const puff = visible[i]
        const drift = 1 - (1 - puff.age) ** 2
        transform.position.copy(puff.position)
        transform.quaternion.copy(camera.quaternion)
        transform.rotateZ(puff.heavy ? Math.sin(puff.seed) * 0.52 + puff.age * 0.19 : puff.seed + puff.age * 0.35)
        const scale = puff.size * (0.34 + 1.06 * drift)
        transform.scale.set(scale, scale * (puff.ground ? 0.65 : 0.90), 1)
        transform.updateMatrix()
        mesh.setMatrixAt(i, transform.matrix)
        ages.setX(i, puff.age)
        seeds.setX(i, puff.seed)
        opacities.setX(i, puff.opacity)
        heavies.setX(i, puff.heavy ? 1 : 0)
      }
      mesh.count = visible.length
      mesh.visible = visible.length > 0
      mesh.instanceMatrix.needsUpdate = true
      ages.needsUpdate = true
      seeds.needsUpdate = true
      opacities.needsUpdate = true
      heavies.needsUpdate = true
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
    },
    dispose() {
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
