import * as THREE from 'three'
import nocturneUrl from './lib/textures/archer-gilded-nocturne.png?url'
import nocturneBowUrl from './lib/textures/archer-gilded-nocturne-bow.png?url'

import armorSurfaceUrl from './lib/textures/archer-gilded-nocturne-body-surface.png?url'
import bowSurfaceUrl from './lib/textures/archer-gilded-nocturne-bow-surface.png?url'

export type ArcherSkin = 'original' | 'gilded-nocturne'
const storageKey = 'pound-labs:archer-skin'
const textureUrls = new Map([
  ['miya_moonlight_archer_entrance_body', nocturneUrl],
  ['miya_moonlight_archer_entrance_hair', nocturneUrl],
  ['miya_moonlight_archer_entrance_bow', nocturneBowUrl],
])

const surfaceUrls = new Map([
  ['miya_moonlight_archer_entrance_body', armorSurfaceUrl],
  ['miya_moonlight_archer_entrance_bow', bowSurfaceUrl],
])

export function readArcherSkin(): ArcherSkin {
  return typeof localStorage !== 'undefined' && localStorage.getItem(storageKey) === 'gilded-nocturne'
    ? 'gilded-nocturne' : 'original'
}

export function saveArcherSkin(value: string): ArcherSkin {
  const skin = value === 'gilded-nocturne' ? value : 'original'
  if (typeof localStorage !== 'undefined') localStorage.setItem(storageKey, skin)
  return skin
}

export function createArcherSkin(onChange: () => void) {
  type OriginalMaterial = {
    map: THREE.Texture
    url: string
    surfaceUrl?: string
    metalness: number
    roughness: number
    metalnessMap: THREE.Texture | null
    roughnessMap: THREE.Texture | null
  }
  const originals = new Map<THREE.MeshStandardMaterial, OriginalMaterial>()
  const alternateMaps = new Map<THREE.Texture, THREE.Texture>()
  const surfaces = new Map<string, THREE.Texture>()
  const images = new Map<string, THREE.Texture>()
  let selected: ArcherSkin = 'original'
  let pending = false
  let disposed = false

  function restore(material: THREE.MeshStandardMaterial, original: OriginalMaterial) {
    material.map = original.map
    material.metalness = original.metalness
    material.roughness = original.roughness
    material.metalnessMap = original.metalnessMap
    material.roughnessMap = original.roughnessMap
    material.needsUpdate = true
  }

  function apply() {
    for (const [material, original] of originals) {
      const { map, url, surfaceUrl } = original
      const image = selected === 'gilded-nocturne' ? images.get(url) : undefined
      if (!image) {
        restore(material, original)
        continue
      }
      let alternate = alternateMaps.get(map)
      if (!alternate) {
        // Retain the original UV transform, color space, orientation and sampler.
        alternate = map.clone()
        alternate.source = image.source
        alternate.needsUpdate = true
        alternateMaps.set(map, alternate)
      }
      material.map = alternate
      const surface = surfaceUrl ? images.get(surfaceUrl) : undefined
      if (surface && surfaceUrl) {
        let packed = surfaces.get(surfaceUrl)
        if (!packed) {
          packed = map.clone()
          packed.source = surface.source
          packed.colorSpace = THREE.NoColorSpace
          packed.needsUpdate = true
          surfaces.set(surfaceUrl, packed)
        }
        // glTF-style packed texture: green is roughness, blue is metalness.
        material.metalnessMap = packed
        material.roughnessMap = packed
        material.metalness = 1
        material.roughness = 1
        material.needsUpdate = true
      }
    }
    onChange()
  }

  function load() {
    if (!originals.size || selected === 'original' || images.size || pending || disposed) return
    pending = true
    const loader = new THREE.TextureLoader()
    const urls = [...new Set([...textureUrls.values(), ...surfaceUrls.values()])]
    void Promise.allSettled(urls.map(url => loader.loadAsync(url))).then(results => {
      if (disposed || results.some(result => result.status === 'rejected')) {
        for (const result of results) if (result.status === 'fulfilled') result.value.dispose()
        if (!disposed) console.warn('Could not load the full Gilded Nocturne palette; keeping Original.')
        return
      }
      results.forEach((result, i) => {
        if (result.status === 'fulfilled') images.set(urls[i]!, result.value)
      })
      if (selected === 'gilded-nocturne') apply()
    }).finally(() => { pending = false })
  }

  return {
    addMaterial(material: THREE.MeshStandardMaterial) {
      const url = textureUrls.get(material.name)
      if (!url || !material.map || originals.has(material)) return
      originals.set(material, {
        map: material.map, url, surfaceUrl: surfaceUrls.get(material.name),
        metalness: material.metalness, roughness: material.roughness,
        metalnessMap: material.metalnessMap, roughnessMap: material.roughnessMap,
      })
      if (images.size && selected === 'gilded-nocturne') apply()
      else load()
    },
    select(skin: ArcherSkin) {
      selected = skin
      if (originals.size) apply()
      load()
    },
    dispose() {
      disposed = true
      for (const [material, original] of originals) restore(material, original)
      originals.clear()
      for (const texture of alternateMaps.values()) texture.dispose()
      for (const texture of surfaces.values()) texture.dispose()
      surfaces.clear()
      for (const texture of images.values()) texture.dispose()
      alternateMaps.clear()
      images.clear()
    },
  }
}
