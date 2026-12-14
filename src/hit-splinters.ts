import * as THREE from 'three'
import { PARTICLE_FLOOR, type createBloodSplats } from './blood-splats'
import type { HitSplinterTuning } from './slash-tuning'

export type SlashContact = {
  point: THREE.Vector3
  normal: THREE.Vector3
}

const CAPACITY = 192
const randomBetween = (min: number, max: number) => min + Math.random() * (max - min)

export function createSplinterPool(mode: 'metal' | 'blade' | 'blood' = 'metal') {
  const magic = mode === 'blade'
  const blood = mode === 'blood'
  const geometry = new THREE.InstancedBufferGeometry()
  const quad = new THREE.PlaneGeometry(2, 2)
  geometry.setIndex(quad.index)
  geometry.setAttribute('position', quad.attributes.position)
  geometry.instanceCount = 0
  const makeAttribute = (name: string, size: number) => {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * size), size)
    attribute.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(name, attribute)
    return attribute
  }
  const origins = makeAttribute('chipOrigin', 3)
  const velocities = makeAttribute('chipVelocity', 3)
  const shape = makeAttribute('chipShape', 4)
  const starts = makeAttribute('chipStart', 1)
  const colors = makeAttribute('chipColor', 3)
  const arcs = makeAttribute('chipArc', 4)
  const ballistics = makeAttribute('chipBallistics', 4)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: blood ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      attribute vec3 chipOrigin;
      attribute vec3 chipVelocity;
      attribute vec4 chipShape;
      attribute float chipStart;
      attribute vec3 chipColor;
      attribute vec4 chipArc;
      attribute vec4 chipBallistics;
      uniform float time;
      varying vec2 chipUv;
      varying float light;
      varying vec3 tint;
      varying vec2 chipGlowMix;
      void main() {
        float seconds = time - chipStart;
        float age = seconds / max(chipShape.x, 0.001);
        chipUv = position.xy * ${mode === 'metal' ? 'vec2(1.14, 1.72)' : 'vec2(1.0)'};
        tint = chipColor;
        chipGlowMix = chipBallistics.zw;
        light = chipShape.w * pow(1.0 - clamp(age, 0.0, 1.0), 1.6);
        if (age < 0.0 || age >= 1.0 || chipShape.x <= 0.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec3 point;
        vec3 velocity;
        ${magic ? `
        if (chipArc.w > 0.0) {
          // Rotate around the curve center and shrink its radius, never grow it.
          vec3 inward = chipArc.xyz;
          float radius = chipArc.w;
          float radialSpeed = max(0.0, dot(chipVelocity, inward));
          vec3 forward = chipVelocity - inward * radialSpeed;
          float speed = length(forward);
          vec3 tangent = forward / max(speed, 0.00001);
          float bendLimit = 1.25;
          float bendEase = exp(-seconds * speed / (radius * bendLimit));
          float angle = bendLimit * (1.0 - bendEase);
          float distance = radius * exp(-seconds * radialSpeed / radius);
          vec3 radial = -inward * cos(angle) + tangent * sin(angle);
          vec3 travel = inward * sin(angle) + tangent * cos(angle);
          point = chipOrigin + (radius - distance * cos(angle)) * inward + distance * sin(angle) * tangent;
          velocity = (-radial * radialSpeed + travel * speed * bendEase) * (distance / radius);
        } else {
          point = chipOrigin + chipVelocity * seconds;
          velocity = chipVelocity;
        }
        ` : `
        float pull = chipBallistics.x;
        vec3 gravity = vec3(0.0, -pull, 0.0);
        point = chipOrigin + chipVelocity * seconds + 0.5 * gravity * seconds * seconds;
        velocity = chipVelocity + gravity * seconds;
        if (point.y <= ${PARTICLE_FLOOR}) {
          ${blood ? `
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
          ` : `
          point.y = ${PARTICLE_FLOOR};
          velocity.y = max(0.0, velocity.y);
          `}
        }
        // Use the peak vertical excursion so a faded chip cannot reappear on its way down.
        float apexTime = clamp(chipVelocity.y / max(0.0001, pull), 0.0, seconds);
        float peak = chipVelocity.y * apexTime - 0.5 * pull * apexTime * apexTime;
        float height = max(abs(point.y - chipOrigin.y), peak);
        float reach = length(vec2(length(chipVelocity.xz) * seconds, height));
        light *= 1.0 - smoothstep(0.72, 1.0, reach / chipBallistics.y);
        `}
        vec3 viewPoint = (modelViewMatrix * vec4(point, 1.0)).xyz;
        vec2 movement = (mat3(modelViewMatrix) * velocity).xy;
        vec2 axis = normalize(movement + vec2(0.00001, 0.0));
        vec2 across = vec2(-axis.y, axis.x);
        viewPoint.xy += axis * chipUv.x * chipShape.y * 0.5 * (1.0 - 0.35 * age)
          + across * chipUv.y * chipShape.z;
        gl_Position = projectionMatrix * vec4(viewPoint, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 chipUv;
      varying float light;
      varying vec3 tint;
      varying vec2 chipGlowMix;
      void main() {
        ${magic ? `
        float along = abs(chipUv.x);
        float width = abs(chipUv.y) / max(0.08, 1.0 - 0.85 * along);
        float halo = 1.0 - smoothstep(0.06, 1.0, width);
        float edge = 1.0 - smoothstep(0.24, 0.52, width);
        float tip = 1.0 - smoothstep(0.62, 1.0, along);
        vec3 color = mix(tint, mix(tint, vec3(1.0), 0.65), edge);
        gl_FragColor = vec4(color, min(1.0, (halo * 0.25 + edge * 0.75) * tip * light));
        ` : blood ? `
        vec2 p = chipUv;
        float softDrop = 1.0 - smoothstep(0.64, 0.98, length(p * vec2(1.0, 1.17)));
        float sheen = 1.0 - smoothstep(0.06, 0.63, length((p - vec2(0.18, 0.16)) * vec2(1.0, 2.6)));
        vec3 color = tint * (0.68 + sheen * 0.48);
        gl_FragColor = vec4(color, clamp(softDrop * light, 0.0, 1.0));
        ` : `
        vec2 p = abs(chipUv);
        // Independent side and end masks keep the silhouette rectangular.
        float body = (1.0 - smoothstep(0.89, 0.96, p.x)) * (1.0 - smoothstep(0.30, 0.46, p.y));
        float halo = (1.0 - smoothstep(0.88, 1.0, p.x)) * (1.0 - smoothstep(0.34, 1.0, p.y));
        float trailingEnd = smoothstep(0.26, 0.68, -chipUv.x);
        float ember = chipGlowMix.x * trailingEnd;
        // The red cap replaces the white core at that end instead of mixing into it.
        float whiteLight = body * 0.72 * (1.0 - ember);
        // Soft light around the centerline, independent of the hard rectangular body.
        float beyondEnd = max(0.0, p.x - 0.56) * 4.6;
        float orangeHalo = exp(-2.3 * p.y * p.y - beyondEnd * beyondEnd);
        float orangeOpacity = 0.5 * (1.0 - exp(-chipGlowMix.y));
        float orangeLight = orangeHalo * (1.0 - body) * orangeOpacity * (1.0 - ember);
        float redLight = ember * (body * 0.82 + halo * 0.29);
        float total = whiteLight + orangeLight + redLight;
        vec3 color = (tint * whiteLight + vec3(1.0, 0.36, 0.065) * orangeLight
          + vec3(1.0, 0.07, 0.02) * redLight) / max(0.0001, total);
        gl_FragColor = vec4(color, min(1.0, total * light));
        `}
      }
    `,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.renderOrder = 9
  let cursor = 0
  let until = -Infinity
  let epoch = 0
  return {
    mesh,
    begin(now: number) {
      if (now >= until) {
        cursor = 0
        geometry.instanceCount = 0
        epoch = now
      }
    },
    add(origin: THREE.Vector3, velocity: THREE.Vector3, now: number, life: number, length: number,
        width: number, glow: number, tint?: THREE.Color, inward?: THREE.Vector3, radius = 0, physics?: Pick<HitSplinterTuning, 'chipGravity' | 'chipMaxReach' | 'chipOrangeGlow'>, hasRedTip = 0) {
      const index = cursor
      cursor = (cursor + 1) % CAPACITY
      geometry.instanceCount = Math.max(geometry.instanceCount, index + 1)
      origins.setXYZ(index, origin.x, origin.y, origin.z)
      velocities.setXYZ(index, velocity.x, velocity.y, velocity.z)
      shape.setXYZW(index, life, length, width, glow)
      starts.setX(index, (now - epoch) / 1000)
      if (tint) colors.setXYZ(index, tint.r, tint.g, tint.b)
      if (magic) arcs.setXYZW(index, inward?.x ?? 0, inward?.y ?? 0, inward?.z ?? 0, radius)
      if (physics) ballistics.setXYZW(index, physics.chipGravity, physics.chipMaxReach, hasRedTip, physics.chipOrangeGlow)
      until = Math.max(until, now + life * 1000)
    },
    flush() {
      origins.needsUpdate = velocities.needsUpdate = shape.needsUpdate = starts.needsUpdate = colors.needsUpdate = arcs.needsUpdate = ballistics.needsUpdate = true
    },
    update(now: number) {
      material.uniforms.time.value = (now - epoch) / 1000
      mesh.visible = now < until
      return mesh.visible
    },
    clear() {
      until = -Infinity
      mesh.visible = false
    },
    dispose() {
      geometry.dispose()
      quad.dispose()
      material.dispose()
    },
  }
}


export function createHitSplinters(mode: 'metal' | 'blood' = 'metal', splats?: ReturnType<typeof createBloodSplats>) {
  const pool = createSplinterPool(mode)
  const color = new THREE.Color()
  const dropletColor = new THREE.Color()
  const direction = new THREE.Vector3()
  const origin = new THREE.Vector3()
  const sideways = new THREE.Vector3()
  return {
    ...pool,
    burst({ point, normal }: SlashContact, towardCamera: THREE.Vector3, now: number,
        effectDirection: THREE.Vector3, tuning: HitSplinterTuning) {
      const isBlood = mode === 'blood'
      const { chipCount, chipBias, chipSpread, chipLife, chipLength, chipWidth, chipSpeed, chipGlow, chipRedTipChance } = isBlood ? {
        chipCount: tuning.bloodCount, chipBias: tuning.bloodBias, chipSpread: tuning.bloodSpread,
        chipLife: tuning.bloodLife, chipLength: tuning.bloodLength, chipWidth: tuning.bloodWidth,
        chipSpeed: tuning.bloodSpeed, chipGlow: tuning.bloodOpacity, chipRedTipChance: 0,
      } : tuning
      const physics = isBlood ? { chipGravity: tuning.bloodGravity, chipMaxReach: tuning.bloodMaxReach, chipOrangeGlow: 0 } : tuning
      color.setStyle(isBlood ? tuning.bloodColor : tuning.chipColor, THREE.LinearSRGBColorSpace)
      if (chipCount <= 0 || chipGlow <= 0) return
      pool.begin(now)
      origin.copy(point).addScaledVector(normal, 0.025).addScaledVector(towardCamera, 0.025)
      const guided = Math.round(chipCount * chipBias / 100)
      const spread = THREE.MathUtils.degToRad(chipSpread)
      sideways.crossVectors(towardCamera, effectDirection).normalize()
      for (let i = 0; i < chipCount; i++) {
        if (i < guided) {
          const angle = randomBetween(-spread, spread)
          direction.copy(effectDirection).multiplyScalar(Math.cos(angle))
            .addScaledVector(sideways, Math.sin(angle)).addScaledVector(towardCamera, randomBetween(0.22, 0.5))
          const facing = normal.dot(towardCamera)
          const needed = 0.08 - direction.dot(normal)
          if (needed > 0) {
            // A depth adjustment keeps the forward fan readable on the screen.
            if (facing > 0.26) direction.addScaledVector(towardCamera, needed / facing)
            else direction.addScaledVector(normal, needed)
          }
          direction.normalize().multiplyScalar(chipSpeed * randomBetween(1.4, 4.8))
        } else {
          direction.set(randomBetween(-1, 1), randomBetween(-0.6, 1), randomBetween(-1, 1)).normalize()
          const inward = direction.dot(normal)
          if (inward < 0) direction.addScaledVector(normal, -2 * inward)
          direction.addScaledVector(towardCamera, 0.36).normalize().multiplyScalar(chipSpeed * randomBetween(1.4, 4.8))
        }
        const life = chipLife * randomBetween(0.607, 1.393)
        const lengthFraction = Math.random()
        const width = chipWidth * randomBetween(0.009, 0.024) * (isBlood ? 1.7 : 1)
        const glow = chipGlow * randomBetween(0.38, 1.7)
        const redTip = !isBlood && lengthFraction >= 0.8 && Math.random() * 100 < chipRedTipChance ? 1 : 0
        const tint = isBlood
          ? dropletColor.copy(color).multiplyScalar(Math.random() < 0.4 ? randomBetween(0.48, 0.76) : randomBetween(0.88, 1))
          : color
        if (isBlood) splats?.schedule(origin, direction, now, life, physics.chipGravity, physics.chipMaxReach, width, tint, tuning.splatDarkenTime)
        pool.add(origin, direction, now, life, chipLength * THREE.MathUtils.lerp(0.07, 0.29, lengthFraction),
          width, glow, tint, undefined, 0, physics, redTip)
      }
      pool.flush()
    },
  }
}
