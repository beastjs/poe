import * as THREE from 'three'

export type HitSurface = {
  mesh?: THREE.Mesh
  vertices: THREE.Vector3
  barycentric: THREE.Vector3
}

const MAX_MARKS = 24

export function createRangedHitMarks() {
  const quad = new THREE.PlaneGeometry(2, 2)
  const opacities = new THREE.InstancedBufferAttribute(new Float32Array(MAX_MARKS), 1).setUsage(THREE.DynamicDrawUsage)
  quad.setAttribute('markOpacity', opacities)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: `
      attribute float markOpacity;
      varying vec2 markUv;
      varying float markAlpha;
      void main() {
        markUv = position.xy;
        markAlpha = markOpacity;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec2 markUv;
      varying float markAlpha;
      void main() {
        float radius = length(markUv);
        float angle = atan(markUv.y, markUv.x + 1.e-6);
        float edge = .86 + .036 * sin(3. * angle + .9) + .028 * sin(7. * angle);
        float mask = 1. - smoothstep(edge - .23, edge, radius);
        gl_FragColor = vec4(mix(vec3(.038, .002, .006), vec3(.078, .006, .013),
          smoothstep(.21, .85, radius)), mask * markAlpha);
      }
    `,
  })
  const mesh = new THREE.InstancedMesh(quad, material, MAX_MARKS)
  mesh.count = 0
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)

  const marks = Array.from({ length: MAX_MARKS }, () => ({
    mesh: undefined as THREE.Mesh | undefined,
    vertices: new THREE.Vector3(),
    barycentric: new THREE.Vector3(),
    normalSign: 1,
    start: 0,
    life: 0,
    radius: 0,
  }))
  let cursor = 0
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const normal = new THREE.Vector3()
  const forward = new THREE.Vector3(0, 0, 1)
  const transform = new THREE.Object3D()

  function readTriangle(surface: HitSurface) {
    const { mesh: target, vertices } = surface
    if (!target) return false
    target.getVertexPosition(vertices.x, a).applyMatrix4(target.matrixWorld)
    target.getVertexPosition(vertices.y, b).applyMatrix4(target.matrixWorld)
    target.getVertexPosition(vertices.z, c).applyMatrix4(target.matrixWorld)
    THREE.Triangle.getNormal(a, b, c, normal)
    return normal.lengthSq() > 0
  }

  return {
    mesh,
    add(surface: HitSurface, outward: THREE.Vector3, now: number, diameter: number, seconds: number) {
      if (!surface.mesh || diameter <= 0 || seconds <= 0 || !readTriangle(surface)) return
      const mark = marks[cursor]
      cursor = (cursor + 1) % MAX_MARKS
      mark.mesh = surface.mesh
      mark.vertices.copy(surface.vertices)
      mark.barycentric.copy(surface.barycentric)
      mark.normalSign = normal.dot(outward) >= 0 ? 1 : -1
      mark.start = now
      mark.life = seconds * 1000
      mark.radius = diameter / 2
    },
    update(now: number) {
      let count = 0
      for (const mark of marks) {
        if (!mark.mesh) continue
        const age = (now - mark.start) / mark.life
        if (age >= 1) {
          mark.mesh = undefined
          continue
        }
        if (!readTriangle(mark)) continue
        normal.multiplyScalar(mark.normalSign)
        const { x, y, z } = mark.barycentric
        transform.position.copy(a).multiplyScalar(x).addScaledVector(b, y).addScaledVector(c, z)
          .addScaledVector(normal, 0.004)
        transform.quaternion.setFromUnitVectors(forward, normal)
        transform.scale.set(mark.radius, mark.radius, 1)
        transform.updateMatrix()
        mesh.setMatrixAt(count, transform.matrix)
        opacities.setX(count++, 0.96 * (1 - THREE.MathUtils.smoothstep(age, 0.13, 1)))
      }
      mesh.count = count
      mesh.visible = count > 0
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true
        opacities.needsUpdate = true
      }
      return mesh.visible
    },
    clear() {
      for (const mark of marks) mark.mesh = undefined
      cursor = 0
      mesh.count = 0
      mesh.visible = false
    },
    dispose() {
      mesh.dispose()
      quad.dispose()
      material.dispose()
    },
  }
}
