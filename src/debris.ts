import * as THREE from 'three'
import type { ExplosionTuning } from './explosion-tuning'

const CAPACITY = 256

export function createDebris() {
  const geometry = new THREE.DodecahedronGeometry(1)
  const material = new THREE.MeshNormalMaterial()
  // Keep the angular faces readable without lighting or an extra render pass.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'vec4( normalize( normal ) * 0.5 + 0.5, diffuseColor.a )',
      'vec4( mix(vec3(0.23, 0.16, 0.105), vec3(0.59, 0.46, 0.32), clamp(dot(normal, vec3(-0.38, 0.84, 0.37)), 0.0, 1.0)), diffuseColor.a )',
    )
  }
  const mesh = new THREE.InstancedMesh(geometry, material, CAPACITY)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  const pose = new THREE.Object3D()
  const pieces: Array<{
    start: number; angle: number; reach: number; slide: number;
    size: number; life: number; tilt: number
  }> = []

  function clear() {
    pieces.length = 0
    mesh.count = 0
    mesh.visible = false
  }

  clear()
  return {
    mesh,
    clear,
    spawn(now: number, tuning: ExplosionTuning) {
      const count = Math.min(tuning.explosionDirtCount, CAPACITY - pieces.length)
      const life = tuning.explosionDebrisLife
      const rotation = Math.random() * 2 * Math.PI
      for (let i = 0; i < count; i++) {
        const slide = Math.min(0.14 + Math.random() * 0.20, life * 0.6)
        pieces.push({
          start: now + Math.random() * 110,
          angle: rotation + (i + Math.random()) * 2 * Math.PI / count,
          reach: 0.38 + Math.random() * 0.82,
          slide,
          size: (0.022 + Math.random() * 0.065) * tuning.explosionDirtSize,
          life,
          tilt: Math.random() * 0.55,
        })
      }
    },
    update(now: number) {
      let live = 0
      let drawn = 0
      for (const piece of pieces) {
        const age = (now - piece.start) / 1000
        if (age >= piece.life) continue
        pieces[live++] = piece
        if (age < 0) continue
        const u = Math.min(1, age / piece.slide)
        const travel = 1 - (1 - u) ** 2
        const fade = 1 - THREE.MathUtils.smoothstep(age, piece.life - Math.min(0.32, piece.life * 0.30), piece.life)
        const size = piece.size * fade
        pose.position.set(
          Math.cos(piece.angle) * travel * piece.reach,
          size * 0.63,
          Math.sin(piece.angle) * travel * piece.reach,
        )
        pose.rotation.set(piece.tilt, piece.angle, piece.tilt * 0.4)
        pose.scale.set(size, size * 0.70, size * 0.86)
        pose.updateMatrix()
        mesh.setMatrixAt(drawn++, pose.matrix)
      }
      pieces.length = live
      mesh.count = drawn
      mesh.visible = drawn > 0
      mesh.instanceMatrix.needsUpdate = true
      return live > 0
    },
    dispose() {
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
