import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { createRangedTargetRaycast } from '../src/ranged-target-raycast'

function makeTarget() {
  // Two separated triangles, each influenced by both bones.
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -1, -1, 0, 1, -1, 0, 0, 1, 0,
    9, -1, 0, 11, -1, 0, 10, 1, 0
  ], 3))
  geometry.setIndex([0, 1, 2, 3, 4, 5])
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array(6).fill([0, 1, 0, 0]).flat(), 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array(6).fill([0.5, 0.5, 0, 0]).flat(), 4))
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial())
  const root = new THREE.Bone()
  const joint = new THREE.Bone()
  mesh.add(root)
  root.add(joint)
  mesh.bind(new THREE.Skeleton([root, joint]))
  mesh.updateMatrixWorld(true)
  mesh.computeBoundingSphere()
  return { mesh, joint }
}

const direction = new THREE.Vector3(0, 0, -1)

test('only skins candidate vertices and shares them across rays in one pose', () => {
  const { mesh } = makeTarget()
  const target = createRangedTargetRaycast(mesh)
  const cast = new THREE.Raycaster(new THREE.Vector3(0, 0, 2), direction, 0, 4)
  const end = new THREE.Vector3(0, 0, -2)
  const read = mesh.getVertexPosition.bind(mesh)
  const visited: number[] = []
  mesh.getVertexPosition = (i, out) => {
    visited.push(i)
    return read(i, out)
  }
  expect(target.intersect(cast, end)?.object).toBe(mesh)
  expect(target.intersect(cast, end)?.distance).toBe(2)
  expect(visited).toEqual([0, 1, 2])
  expect(mesh.geometry.drawRange.count).toBe(Infinity)
})

test('moving bones and the target updates contacts and trail anchors', () => {
  const { mesh, joint } = makeTarget()
  const target = createRangedTargetRaycast(mesh)
  const cast = new THREE.Raycaster(new THREE.Vector3(0, 0, 2), direction, 0, 4)
  const end = new THREE.Vector3(0, 0, -2)
  expect(target.intersect(cast, end)?.point.z).toBe(0)

  joint.position.set(4, 0, 1)
  mesh.position.x = 1
  mesh.updateMatrixWorld(true)
  target.invalidate()
  expect(target.intersect(cast, end)).toBeUndefined()
  cast.ray.origin.x = end.x = 3
  const expected = cast.intersectObject(mesh)[0]
  const hit = target.intersect(cast, end)
  expect(hit?.object).toBe(mesh)
  expect(hit?.point).toEqual(expected.point)
  expect(hit?.face).toEqual(expected.face)
  expect(hit?.barycoord).toEqual(expected.barycoord)
})

test('respects segment length and finds the nearest contact across meshes', () => {
  const { mesh } = makeTarget()
  const block = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())
  block.position.z = 1
  const model = new THREE.Group().add(mesh, block)
  model.updateMatrixWorld(true)
  const target = createRangedTargetRaycast(model)
  const cast = new THREE.Raycaster(new THREE.Vector3(0, 0, 2), direction, 0, 0.25)
  const end = new THREE.Vector3(0, 0, 1.75)
  expect(target.intersect(cast, end)).toBeUndefined()
  cast.far = 4
  end.z = -2
  expect(target.intersect(cast, end)?.object).toBe(block)
})
