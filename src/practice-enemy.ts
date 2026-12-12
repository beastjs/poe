import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import modelUrl from './lib/models/ignaroth.glb?url'

export function fitPracticeEnemy(model: THREE.Object3D, height: number) {
  const frame = new THREE.Group()
  frame.add(model)
  const bounds = new THREE.Box3().setFromObject(model, true)
  const center = bounds.getCenter(new THREE.Vector3())
  model.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z))
  frame.scale.setScalar(height / bounds.getSize(new THREE.Vector3()).y)
  frame.updateMatrixWorld(true)
  return frame
}

export async function loadPracticeEnemy() {
  const loader = new GLTFLoader()
  loader.register(parser => {
    // Chrome can drop this model's embedded textures on the ImageBitmap decode path.
    parser.textureLoader = new THREE.TextureLoader(parser.options.manager)
    return { name: 'PracticeEnemyTextureDecode' }
  })
  const { scene } = await loader.loadAsync(modelUrl)
  return fitPracticeEnemy(scene, 1.7)
}

export function disposePracticeEnemy(model: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  const bitmaps = new Set<ImageBitmap>()
  model.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return
    geometries.add(child.geometry)
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      if (material instanceof THREE.Material) materials.add(material)
    }
    if (child instanceof THREE.SkinnedMesh) child.skeleton.dispose()
  })
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture) textures.add(value)
    }
    material.dispose()
  }
  for (const texture of textures) {
    if (typeof ImageBitmap !== 'undefined' && texture.source.data instanceof ImageBitmap) bitmaps.add(texture.source.data)
    texture.dispose()
  }
  for (const bitmap of bitmaps) bitmap.close()
  for (const geometry of geometries) geometry.dispose()
}
