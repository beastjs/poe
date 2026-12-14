import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { createRangedHitMarks } from '../src/ranged-hit-marks'

test('a hit mark follows a deformed target surface and fades independently', () => {
  const quad = new THREE.PlaneGeometry(2, 2)
  const target = new THREE.Mesh(quad)
  let deformation = 0
  const readVertex = target.getVertexPosition.bind(target)
  target.getVertexPosition = (index, out) => {
    readVertex(index, out)
    return out.setZ(deformation)
  }
  const marks = createRangedHitMarks()
  const transform = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const alpha = marks.mesh.geometry.getAttribute('markOpacity')
  marks.add({
    mesh: target,
    vertices: new THREE.Vector3(0, 2, 1),
    barycentric: new THREE.Vector3(0, 0.5, 0.5),
  }, new THREE.Vector3(0, 0, 1), 100, 0.2, 4)
  expect(marks.update(100)).toBe(true)
  expect(alpha.getX(0)).toBeCloseTo(0.96)
  deformation = 0.25
  target.position.set(3, 2, -4)
  target.updateMatrixWorld()
  expect(marks.update(2100)).toBe(true)
  marks.mesh.getMatrixAt(0, transform)
  position.setFromMatrixPosition(transform)
  expect(position.x).toBeCloseTo(3)
  expect(position.y).toBeCloseTo(2)
  expect(position.z).toBeCloseTo(-3.746)
  expect(alpha.getX(0)).toBeLessThan(0.96)
  expect(alpha.getX(0)).toBeGreaterThan(0)
  expect(marks.update(4100)).toBe(false)
  marks.dispose()
  quad.dispose()
})
