import * as THREE from 'three'

const CAPACITY = 16
const DURATION_MS = 2850
const FRONT_UV_RADIUS = 0.72
const GROUND_OFFSET = 0.016

export function createShockwave() {
  const geometry = new THREE.PlaneGeometry(2, 2)
  geometry.rotateX(-Math.PI / 2)
  const ages = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1)
    .setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('waveAge', ages)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float waveAge;
      varying vec2 vUv;
      varying float vAge;
      void main() {
        vUv = uv;
        vAge = waveAge;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vAge;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float radial = length(p);
        float noise = sin(p.x * 23.0 + p.y * 15.0 + vAge * 5.0)
          * sin(p.y * 31.0 - p.x * 12.0);
        float front = radial - ${FRONT_UV_RADIUS} + noise * 0.012;
        float crest = 1.0 - smoothstep(0.0, 0.073, abs(front));
        float blanket = 1.0 - smoothstep(-0.15, 0.019, front);
        float wake = blanket * (0.62 + 0.28 * smoothstep(0.16, 0.73, radial) + 0.10 * noise);
        float launch = mix(0.18, 1.0, smoothstep(0.0, 0.035, vAge));
        float fade = launch * (1.0 - smoothstep(0.32, 1.0, vAge));
        vec3 dust = mix(vec3(0.40, 0.35, 0.28), vec3(0.80, 0.73, 0.61), crest);
        dust += vec3(0.19, 0.085, 0.0) * (1.0 - smoothstep(0.02, 0.19, vAge));
        gl_FragColor = vec4(dust, min(0.92, (0.50 * wake + 0.52 * crest) * fade));
      }
    `,
  })

  const mesh = new THREE.InstancedMesh(geometry, material, CAPACITY)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  const transform = new THREE.Object3D()
  transform.position.y = GROUND_OFFSET
  const starts: number[] = []

  function clear() {
    starts.length = 0
    mesh.count = 0
    mesh.visible = false
  }
  clear()

  return {
    mesh,
    spawn(now: number) {
      if (starts.length < CAPACITY) starts.push(now)
    },
    update(now: number) {
      let count = 0
      for (const start of starts) {
        const age = Math.max(0, (now - start) / DURATION_MS)
        if (age >= 1) continue
        const elapsed = DURATION_MS * age / 1_000
        const radius = 0.22 + 5.8 * (1 - Math.exp(-1.7 * elapsed))
        const scale = radius / FRONT_UV_RADIUS
        transform.scale.set(scale, 1, scale)
        transform.updateMatrix()
        mesh.setMatrixAt(count, transform.matrix)
        starts[count] = start
        ages.setX(count, age)
        count++
      }
      starts.length = count
      mesh.count = count
      mesh.visible = count > 0
      mesh.instanceMatrix.needsUpdate = true
      ages.needsUpdate = true
      return mesh.visible
    },
    clear,
    dispose() {
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
