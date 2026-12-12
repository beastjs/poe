import * as THREE from 'three'
import { DEFAULT_EXPLOSION_TUNING, type ExplosionTuning } from './explosion-tuning'

const CAPACITY = 16
const FRONT_UV_RADIUS = 0.72
const GROUND_OFFSET = 0.016

export function createShockwave() {
  const geometry = new THREE.PlaneGeometry(2, 2)
  geometry.rotateX(-Math.PI / 2)
  const ages = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1)
    .setUsage(THREE.DynamicDrawUsage)
  const shapes = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4)
    .setUsage(THREE.DynamicDrawUsage)
  const details = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 2), 2)
    .setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('waveDetail', details)
  geometry.setAttribute('waveAge', ages)
  geometry.setAttribute('waveShape', shapes)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float waveAge;
      attribute vec2 waveDetail;
      attribute vec4 waveShape;
      varying vec2 vUv;
      varying float vAge;
      varying vec2 vDetail;
      varying vec4 vShape;
      void main() {
        vUv = uv;
        vAge = waveAge;
        vDetail = waveDetail;
        vShape = waveShape;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vAge;
      varying vec2 vDetail;
      varying vec4 vShape;
      float hash2(vec2 p) {
        vec3 h = fract(vec3(p.xyx) * 0.1031);
        h += dot(h, h.yzx + 33.33);
        return fract((h.x + h.y) * h.z);
      }
      float hazeNoise(vec2 p) {
        vec2 cell = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(cell), hash2(cell + vec2(1, 0)), f.x),
          mix(hash2(cell + vec2(0, 1)), hash2(cell + 1.0), f.x), f.y
        );
      }
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float radial = length(p);
        vec2 heading = p / max(radial, 0.01);
        // Minute, low-frequency variation; dust texture does not displace the wave front.
        float rimWobble = 0.0022 * (hazeNoise(heading * 1.8 + vec2(4.3, 8.9)) - 0.5);
        float front = radial - ${FRONT_UV_RADIUS} + rimWobble;
        float aa = fwidth(front);
        float taper = mix(1.0, vDetail.y, smoothstep(0.25, 1.0, vShape.z));
        float width = taper * clamp(0.032 * ${FRONT_UV_RADIUS} / vShape.y, 0.002, 0.021);
        float crest = 1.0 - smoothstep(width * 0.29, width + aa, abs(front));
        vec2 dustP = p * vDetail.x;
        float dustFront = length(dustP) - ${FRONT_UV_RADIUS} + rimWobble;
        float blanket = 1.0 - smoothstep(-0.078, -0.004 + fwidth(dustFront), dustFront);
        // Broad, nonperiodic variations in density only; no tiled ripple or checker.
        float grain = hazeNoise(dustP * 3.5 + vec2(0.74, vAge * 0.39)) * 0.70
                     + hazeNoise(dustP * 8.0 + vec2(8.62, -2.73)) * 0.30;
        float wake = blanket * (0.90 + 0.10 * grain);
        float launch = mix(0.18, 1.0, smoothstep(0.0, 0.035, vAge));
        float fade = launch * (1.0 - smoothstep(0.32, 1.0, vAge));
        vec3 earth = mix(vec3(0.42, 0.38, 0.32), vec3(0.51, 0.46, 0.39), grain);
        vec3 dust = earth + vec3(0.10, 0.050, 0.0) * (1.0 - smoothstep(0.02, 0.18, vAge));
        float edgeAge = vShape.z;
        float edgeFade = mix(0.18, 1.0, smoothstep(0.0, 0.035, edgeAge)) *
          (1.0 - smoothstep(0.32, 1.0, edgeAge));
        float dustAlpha = min(0.92, 0.59 * wake * fade * vShape.x);
        float edgeAlpha = 0.42 * crest * edgeFade * vShape.w;
        float alpha = dustAlpha * (1.0 - edgeAlpha) + edgeAlpha;
        vec3 edgeColor = vec3(0.74, 0.69, 0.60);
        vec3 combined = (dust * dustAlpha * (1.0 - edgeAlpha) + edgeColor * edgeAlpha) / max(alpha, 0.0001);
        gl_FragColor = vec4(combined, alpha);
      }
    `,
  })

  const mesh = new THREE.InstancedMesh(geometry, material, CAPACITY)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  const transform = new THREE.Object3D()
  transform.position.y = GROUND_OFFSET
  const waves: Array<{
    start: number; life: number; reach: number; speed: number; opacity: number;
    edgeLife: number; edgeOpacity: number; edgeAcceleration: number; edgeEndThickness: number;
  }> = []

  const gridWaves = Array.from({ length: CAPACITY }, () => new THREE.Vector2())
  const gridWaveCount = { value: 0 }

  function maskGrid(grid: THREE.GridHelper) {
    const lines = grid.material as THREE.LineBasicMaterial
    grid.renderOrder = -1
    lines.transparent = true
    lines.depthWrite = false
    lines.onBeforeCompile = (shader) => {
      shader.uniforms.groundDustWaves = { value: gridWaves }
      shader.uniforms.groundDustWaveCount = gridWaveCount
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 groundDustXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n groundDustXZ = (modelMatrix * vec4(transformed, 1.0)).xz;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `
          #include <common>
          varying vec2 groundDustXZ;
          uniform vec2 groundDustWaves[${CAPACITY}];
          uniform int groundDustWaveCount;
        `)
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          float visibleGrid = 1.0;
          for (int i = 0; i < ${CAPACITY}; ++i) {
            if (i >= groundDustWaveCount) break;
            vec2 dust = groundDustWaves[i];
            float underDust = 1.0 - smoothstep(dust.x * 0.91, dust.x * 0.993, length(groundDustXZ));
            visibleGrid *= 1.0 - underDust * dust.y;
          }
          diffuseColor.a *= visibleGrid;
        `)
    }
  }

  function clear() {
    waves.length = 0
    gridWaveCount.value = 0
    mesh.count = 0
    mesh.visible = false
  }
  clear()

  return {
    mesh,
    maskGrid,
    spawn(now: number, tuning: ExplosionTuning) {
      const dust = tuning.explosionDustOpacity > 0
      const edge = tuning.explosionEdgeOpacity > 0 && tuning.explosionEdgeLife > 0
      if (waves.length < CAPACITY && (dust || edge)) {
        waves.push({ start: now, life: dust ? tuning.explosionWaveLife : 0, reach: tuning.explosionWaveReach,
          speed: tuning.explosionWaveSpeed, opacity: tuning.explosionDustOpacity,
          edgeLife: edge ? tuning.explosionEdgeLife : 0, edgeOpacity: tuning.explosionEdgeOpacity,
          edgeEndThickness: tuning.explosionEdgeEndThickness ?? DEFAULT_EXPLOSION_TUNING.explosionEdgeEndThickness,
          edgeAcceleration: tuning.explosionEdgeAcceleration ?? DEFAULT_EXPLOSION_TUNING.explosionEdgeAcceleration })
      }
    },
    update(now: number) {
      let count = 0
      for (const wave of waves) {
        const elapsed = Math.max(0, (now - wave.start) / 1000)
        const age = wave.life > 0 ? Math.min(1, elapsed / wave.life) : 1
        const edgeAge = wave.edgeLife > 0 ? Math.min(1, elapsed / wave.edgeLife) : 1
        if (age >= 1 && edgeAge >= 1) continue
        const radius = 0.22 + (wave.reach - 0.22) * (1 - Math.exp(-wave.speed * elapsed))
        // Offset from the dust front starts at zero and grows quadratically.
        const edgeRadius = edgeAge < 1 ? radius + 0.5 * wave.edgeAcceleration * elapsed ** 2 : radius
        const scale = edgeRadius / FRONT_UV_RADIUS
        transform.scale.set(scale, 1, scale)
        transform.updateMatrix()
        mesh.setMatrixAt(count, transform.matrix)
        waves[count] = wave
        ages.setX(count, age)
        details.setXY(count, edgeRadius / radius, wave.edgeEndThickness)
        shapes.setXYZW(count, wave.opacity, edgeRadius, edgeAge, wave.edgeOpacity)
        const launch = THREE.MathUtils.lerp(0.18, 1, THREE.MathUtils.smoothstep(age, 0, 0.035))
        const fade = launch * (1 - THREE.MathUtils.smoothstep(age, 0.32, 1))
        gridWaves[count].set(radius, Math.min(1, wave.opacity * fade))
        count++
      }
      waves.length = count
      gridWaveCount.value = count
      mesh.count = count
      mesh.visible = count > 0
      mesh.instanceMatrix.needsUpdate = true
      ages.needsUpdate = true
      details.needsUpdate = true
      shapes.needsUpdate = true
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
