import * as THREE from 'three'
import charcoalUrl from './lib/textures/ms-charcoal.svg?url'

// The local Blender draft is optional and stays out of the repository.
const drafts = import.meta.glob<string>('./lib/models/underwear*.png', { eager: true, query: '?url', import: 'default' })
const paintedUrl = drafts['./lib/models/underwear.png']
export const hasPaintedSkin = paintedUrl !== undefined

export type MovementSkin = 'nebula' | 'charcoal' | 'painted'

type AlternateSkin = Exclude<MovementSkin, 'nebula'>
const skinUrls: Record<AlternateSkin, string | undefined> = { charcoal: charcoalUrl, painted: paintedUrl }

export function createMovementSkin(onChange: () => void) {
  const originals = new Map<THREE.MeshStandardMaterial, {
    map: THREE.Texture | null
    metalness: number
    roughness: number
    envIntensity: number
  }>()
  let selected: MovementSkin = 'nebula'
  const textures = new Map<AlternateSkin, THREE.Texture>()
  const pending = new Set<AlternateSkin>()
  let disposed = false

  function apply() {
    const alternate = selected === 'nebula' ? undefined : textures.get(selected)
    const matte = selected === 'charcoal' && alternate !== undefined
    for (const [material, original] of originals) {
      material.map = alternate ?? original.map
      material.metalness = matte ? .13 : original.metalness
      material.roughness = matte ? .82 : original.roughness
      material.envMapIntensity = matte ? .84 : original.envIntensity
      material.needsUpdate = true
    }
    onChange()
  }

  function loadIfNeeded() {
    if (selected === 'nebula' || !originals.size || textures.has(selected) || pending.has(selected) || disposed) return
    const skin = selected
    const url = skinUrls[skin]
    if (!url) return
    pending.add(skin)
    void new THREE.TextureLoader().loadAsync(url).then(texture => {
      if (disposed) {
        texture.dispose()
        return
      }
      texture.colorSpace = THREE.SRGBColorSpace
      texture.flipY = false
      texture.anisotropy = 4
      textures.set(skin, texture)
      if (selected === skin) apply()
    }).catch(error => {
      console.warn('Could not load the selected texture; keeping Nebula.', error)
    }).finally(() => { pending.delete(skin) })
  }

  return {
    addMaterial(material: THREE.MeshStandardMaterial) {
      if (originals.has(material)) return
      originals.set(material, {
        map: material.map, metalness: material.metalness,
        roughness: material.roughness, envIntensity: material.envMapIntensity,
      })
      if (selected !== 'nebula' && textures.has(selected)) apply()
      else loadIfNeeded()
    },
    select(skin: MovementSkin) {
      selected = skin
      apply()
      loadIfNeeded()
    },
    dispose() {
      disposed = true
      // The character loader owns the original texture; this controller owns the alternate.
      for (const [material, original] of originals) material.map = original.map
      originals.clear()
      for (const texture of textures.values()) texture.dispose()
      textures.clear()
    },
  }
}
