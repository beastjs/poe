import * as THREE from 'three'

export const PARTICLE_FLOOR = 0.021
const CAPACITY = 160
const DARK_HOLD = 0.4
const FADE_TIME = 3.3

// Matches the airborne shader's floor plane and peak-excursion reach check.
export function bloodLandingTime(point: THREE.Vector3, velocity: THREE.Vector3, life: number, gravity: number, reach: number) {
  const height = Math.max(0, point.y - PARTICLE_FLOOR)
  const seconds = gravity > 0
    ? (velocity.y + Math.sqrt(velocity.y ** 2 + 2 * gravity * height)) / gravity
    : velocity.y < 0 ? height / -velocity.y : Infinity
  if (!Number.isFinite(seconds) || seconds >= life) return undefined
  const apexTime = gravity > 0 ? Math.max(0, Math.min(seconds, velocity.y / gravity)) : 0
  const apex = velocity.y * apexTime - 0.5 * gravity * apexTime * apexTime
  const horizontal = Math.hypot(velocity.x, velocity.z) * seconds
  return Math.hypot(horizontal, Math.max(height, apex)) < reach ? seconds : undefined
}

export function createBloodSplats() {
  const plane = new THREE.PlaneGeometry(2, 2)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.setAttribute('position', plane.attributes.position)
  geometry.instanceCount = 0
  function field(name: string, size: number) {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * size), size)
    attribute.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(name, attribute)
    return attribute
  }
  const marks = field('mark', 4)
  const shapes = field('shape', 4)
  const colors = field('stain', 3)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      attribute vec4 mark;
      attribute vec4 shape;
      attribute vec3 stain;
      uniform float time;
      varying vec2 uvMark;
      varying vec3 color;
      varying vec3 phase;
      void main() {
        float age = time - mark.w;
        uvMark = position.xy;
        color = stain;
        phase = vec3(age, shape.z, shape.w);
        if (age < 0.0 || age >= shape.w + ${DARK_HOLD} + ${FADE_TIME}) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float settle = mix(0.72, 1.0, smoothstep(0.0, 0.16, age));
        vec2 local = position.xy * vec2(mark.z, mark.z * shape.y) * settle;
        float c = cos(shape.x), s = sin(shape.x);
        vec2 xz = mark.xy + mat2(c, s, -s, c) * local;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(xz.x, ${PARTICLE_FLOOR}, xz.y, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 uvMark;
      varying vec3 color;
      varying vec3 phase;
      void main() {
        vec2 p = uvMark;
        float angle = atan(p.y, p.x + 1e-6);
        float seed = phase.y;
        float spikes = pow(0.5 + 0.5 * sin(5.0 * angle + 6.0 * seed), 5.0);
        float edge = 0.54 + 0.09 * sin(3.0 * angle - 9.0 * seed)
          + 0.06 * sin(7.0 * angle + seed) + (0.06 + 0.16 * seed) * spikes;
        float mark = 1.0 - smoothstep(edge - 0.075, edge, length(p));
        vec2 offset = vec2(cos(seed * 26.1), sin(seed * 26.1)) * 0.78;
        float fleck = (1.0 - smoothstep(0.035, 0.10, length(p - offset))) * step(0.42, seed);
        float darken = phase.z > 0.0 ? smoothstep(0.0, phase.z, phase.x) : 1.0;
        // Keep coverage steady as the stain darkens; fade only after the red has settled.
        vec3 deepRed = vec3(0.078, 0.004, 0.010) + color * vec3(0.17, 0.03, 0.07);
        vec3 stainColor = mix(color, deepRed, darken);
        float fadeStart = phase.z + ${DARK_HOLD};
        float fade = 1.0 - smoothstep(fadeStart, fadeStart + ${FADE_TIME}, phase.x);
        gl_FragColor = vec4(stainColor * (0.86 + 0.14 * smoothstep(0.22, 0.85, length(p))),
          max(mark, fleck) * fade * 0.92);
      }
    `,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.renderOrder = 6
  let cursor = 0
  let epoch = 0
  let until = -Infinity

  return {
    mesh,
    schedule(point: THREE.Vector3, velocity: THREE.Vector3, now: number, life: number,
        gravity: number, reach: number, width: number, tint: THREE.Color, darkenTime: number) {
      const seconds = bloodLandingTime(point, velocity, life, gravity, reach)
      if (seconds === undefined) return
      if (now >= until) {
        cursor = 0
        geometry.instanceCount = 0
        epoch = now
      }
      const landed = now + seconds * 1000
      const i = cursor
      cursor = (cursor + 1) % CAPACITY
      geometry.instanceCount = Math.max(geometry.instanceCount, i + 1)
      const seed = Math.random()
      const radius = THREE.MathUtils.clamp(width * (2.5 + seed * 1.7), 0.035, 0.23)
      marks.setXYZW(i, point.x + velocity.x * seconds, point.z + velocity.z * seconds, radius, (landed - epoch) / 1000)
      shapes.setXYZW(i, Math.atan2(velocity.z, velocity.x) + (seed - 0.5) * 0.9, 0.44 + seed * 0.56, seed, darkenTime)
      colors.setXYZ(i, tint.r * 0.47, tint.g * 0.35, tint.b * 0.39)
      marks.needsUpdate = shapes.needsUpdate = colors.needsUpdate = true
      until = Math.max(until, landed + (darkenTime + DARK_HOLD + FADE_TIME) * 1000)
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
      plane.dispose()
      material.dispose()
    },
  }
}
