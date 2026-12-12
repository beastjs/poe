import * as THREE from 'three'

const COUNT = 40
const ORIGIN_Y = 0.18
const GRAVITY = 13

export function createSparks() {
  const positions = new Float32Array(COUNT * 3)
  const velocities = new Float32Array(COUNT * 3)
  const lifetimes = new Float32Array(COUNT)
  const sizes = new Float32Array(COUNT)
  const heat = new Float32Array(COUNT)
  const positionAttribute = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)
  const sizeAttribute = new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage)
  const heatAttribute = new THREE.BufferAttribute(heat, 1).setUsage(THREE.DynamicDrawUsage)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', positionAttribute)
  geometry.setAttribute('sparkSize', sizeAttribute)
  geometry.setAttribute('sparkHeat', heatAttribute)

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { pixelRatio: { value: 1 } },
    vertexShader: `
      attribute float sparkSize;
      attribute float sparkHeat;
      uniform float pixelRatio;
      varying float vHeat;
      void main() {
        vHeat = sparkHeat;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = max(1.0, sparkSize * pixelRatio * 8.0 / -view.z);
      }
    `,
    fragmentShader: `
      varying float vHeat;
      void main() {
        float radius = length(gl_PointCoord * 2.0 - 1.0);
        float glow = 1.0 - smoothstep(0.0, 1.0, radius);
        float core = 1.0 - smoothstep(0.0, 0.42, radius);
        vec3 ember = mix(vec3(1.0, 0.19, 0.015), vec3(1.0, 0.72, 0.19), vHeat);
        vec3 color = mix(ember, vec3(1.0, 0.96, 0.76), core * vHeat);
        gl_FragColor = vec4(color, glow * vHeat);
      }
    `,
  })

  const points = new THREE.Points(geometry, material)
  // The shared geometry moves every frame, so its initial bounds are not useful.
  points.frustumCulled = false
  points.visible = false

  return {
    points,
    reset() {
      for (let i = 0; i < COUNT; i++) {
        const j = i * 3
        const angle = Math.random() * Math.PI * 2
        const speed = 1.3 + Math.random() * 4.1
        velocities[j] = Math.cos(angle) * speed
        velocities[j + 1] = 1.7 + Math.random() * 3.6
        velocities[j + 2] = Math.sin(angle) * speed
        lifetimes[i] = 0.32 + Math.random() * 0.36
        sizes[i] = 3 + Math.random() * 6
      }
      sizeAttribute.needsUpdate = true
    },
    update(seconds: number) {
      let alive = false
      for (let i = 0; i < COUNT; i++) {
        const j = i * 3
        // Closed-form motion: the same elapsed time gives the same position at any FPS.
        const y = ORIGIN_Y + velocities[j + 1] * seconds - 0.5 * GRAVITY * seconds ** 2
        const remaining = Math.max(0, 1 - seconds / lifetimes[i])
        if (y <= 0 || remaining === 0) {
          heat[i] = 0
          continue
        }
        positions[j] = velocities[j] * seconds
        positions[j + 1] = y
        positions[j + 2] = velocities[j + 2] * seconds
        heat[i] = remaining ** 1.4
        alive = true
      }
      positionAttribute.needsUpdate = true
      heatAttribute.needsUpdate = true
      points.visible = alive
      return alive
    },
    setPixelRatio(value: number) {
      material.uniforms.pixelRatio.value = value
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
