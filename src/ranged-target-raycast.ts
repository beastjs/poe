import * as THREE from 'three'

type CellBuilder = {
  indices: number[]
  boneBounds: Map<THREE.Bone, THREE.Box3>
}

// Group nearby triangles once in the bind pose. Each vertex is a weighted
// average of its bone transforms, so their combined bounds enclose the whole
// triangle even when an elbow bends or a hit twists the torso.
function buildCells(mesh: THREE.SkinnedMesh, index: THREE.BufferAttribute) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes
  const { bones, boneInverses } = mesh.skeleton
  const cells = new Map<number, CellBuilder>()
  const point = new THREE.Vector3()
  const local = new THREE.Vector3()
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
  const bounds = mesh.geometry.boundingBox!
  // Meshes are surfaces, so scale the grid with the square root of the
  // triangle count. Small accessories need far fewer cells than the body.
  const trianglesPerCell = 100
  const resolution = Math.max(2, Math.ceil(Math.sqrt(index.count / (3 * trianglesPerCell))))
  const scale = resolution / Math.max(1e-6, bounds.getSize(point).length())
  const stride = resolution + 1

  for (let i = 0; i < index.count; i += 3) {
    point.fromBufferAttribute(position, index.getX(i)).sub(bounds.min).multiplyScalar(scale).floor()
    const key = point.x + stride * (point.y + stride * point.z)
    let cell = cells.get(key)
    if (!cell) {
      cell = { indices: [], boneBounds: new Map() }
      cells.set(key, cell)
    }
    for (let j = i; j < i + 3; j++) {
      const vertex = index.getX(j)
      cell.indices.push(vertex)
      point.fromBufferAttribute(position, vertex).applyMatrix4(mesh.bindMatrix)
      for (let k = 0; k < 4; k++) {
        if (!skinWeight.getComponent(vertex, k)) continue
        const id = skinIndex.getComponent(vertex, k)
        const bone = bones[id]
        let box = cell.boneBounds.get(bone)
        if (!box) {
          box = new THREE.Box3()
          cell.boneBounds.set(bone, box)
        }
        box.expandByPoint(local.copy(point).applyMatrix4(boneInverses[id]))
      }
    }
  }
  return Array.from(cells.values(), cell => ({
    indices: new Uint32Array(cell.indices),
    boneBounds: Array.from(cell.boneBounds, ([bone, box]) => ({ bone, box })),
    bounds: new THREE.Box3()
  }))
}

function createMeshTest(mesh: THREE.SkinnedMesh, index: THREE.BufferAttribute) {
  const cells = buildCells(mesh, index)
  const transformed = new THREE.Box3()
  const position = mesh.geometry.attributes.position
  const candidates = new Uint32Array(index.count)
  // Only the CPU raycast sees this index. Keep the rendered geometry untouched
  // and let Three handle face orientation, normals and barycentric coordinates.
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setIndex(new THREE.BufferAttribute(candidates, 1))
  const proxy = new THREE.SkinnedMesh(geometry, mesh.material)
  proxy.boundingSphere = mesh.boundingSphere
  proxy.boundingBox = mesh.boundingBox
  proxy.matrixWorld = mesh.matrixWorld
  // Cache only vertices touched by a ray. A pose change invalidates them
  // all without clearing a buffer or skinning the rest of the model.
  const vertices = new Float64Array(position.count * 3)
  const versions = new Uint32Array(position.count)
  let version = 0
  proxy.getVertexPosition = (i, out) => {
    if (versions[i] === version) return out.fromArray(vertices, i * 3)
    mesh.getVertexPosition(i, out).toArray(vertices, i * 3)
    versions[i] = version
    return out
  }

  return (cast: THREE.Raycaster, segment: THREE.Box3, pose: number, hits: THREE.Intersection[]) => {
    let count = 0
    for (const cell of cells) {
      if (version !== pose) {
        cell.bounds.makeEmpty()
        for (const { bone, box } of cell.boneBounds) {
          cell.bounds.union(transformed.copy(box).applyMatrix4(bone.matrixWorld))
        }
      }
      if (!segment.intersectsBox(cell.bounds)) continue
      candidates.set(cell.indices, count)
      count += cell.indices.length
    }
    version = pose
    if (!count) return
    geometry.setDrawRange(0, count)
    const start = hits.length
    proxy.raycast(cast, hits)
    // Trailing smoke follows the live animated mesh after the impact.
    for (let i = start; i < hits.length; i++) hits[i].object = mesh
  }
}

export function createRangedTargetRaycast(model: THREE.Object3D) {
  const tests: ReturnType<typeof createMeshTest>[] = []
  const segment = new THREE.Box3()
  const hits: THREE.Intersection[] = []
  let pose = 1
  model.traverse(mesh => {
    if (!(mesh instanceof THREE.Mesh) || mesh.userData.ignoreProjectileContact) return
    const { index, morphAttributes, drawRange } = mesh.geometry
    if (
      mesh instanceof THREE.SkinnedMesh && index && !Array.isArray(mesh.material) &&
      mesh.bindMode === THREE.AttachedBindMode && !morphAttributes.position &&
      drawRange.start === 0 && drawRange.count >= index.count
    ) {
      tests.push(createMeshTest(mesh, index))
    } else {
      tests.push((cast, _segment, _pose, hits) => mesh.raycast(cast, hits))
    }
  })

  return {
    invalidate() {
      pose++
    },
    intersect(cast: THREE.Raycaster, end: THREE.Vector3): THREE.Intersection | undefined {
      segment.makeEmpty().expandByPoint(cast.ray.origin).expandByPoint(end).expandByScalar(1e-6)
      hits.length = 0
      for (const test of tests) test(cast, segment, pose, hits)
      let nearest = hits[0]
      for (let i = 1; i < hits.length; i++) {
        if (hits[i].distance < nearest.distance) nearest = hits[i]
      }
      return nearest
    }
  }
}
