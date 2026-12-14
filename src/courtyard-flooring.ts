import khufuColor from './lib/textures/khufu-color.webp?url'
import khufuNormal from './lib/textures/khufu-normal.webp?url'
import khufuSurface from './lib/textures/khufu-surface.webp?url'
import mudColor from './lib/textures/mud-color.webp?url'
import mudNormal from './lib/textures/mud-normal.webp?url'
import mudSurface from './lib/textures/mud-surface.webp?url'
import groundColor from './lib/textures/ground-color.webp?url'
import groundNormal from './lib/textures/ground-normal.webp?url'
import groundSurface from './lib/textures/ground-surface.webp?url'
import cobbleColor from './lib/textures/cobble-color.webp?url'
import cobbleNormal from './lib/textures/cobble-normal.webp?url'
import cobbleSurface from './lib/textures/cobble-surface.webp?url'

// Use the maps from the source GLBs without sending their preview meshes to the browser.
export const courtyardFlooring = {
  khufu: { maps: [khufuColor, khufuNormal, khufuSurface], span: 6 },
  mud: { maps: [mudColor, mudNormal, mudSurface], span: 8 },
  ground: { maps: [groundColor, groundNormal, groundSurface], span: 8 },
  cobblestone: { maps: [cobbleColor, cobbleNormal, cobbleSurface], span: 8 },
} as const
export type CourtyardFlooring = keyof typeof courtyardFlooring

const KEY = 'poe.character-movement.flooring.v1'

function normalize(value: string | null): CourtyardFlooring {
  if (value === 'mud' || value === 'ground' || value === 'cobblestone') return value
  return 'khufu'
}

export function readCourtyardFlooring(): CourtyardFlooring {
  try { return normalize(localStorage.getItem(KEY)) } catch { return 'khufu' }
}

export function saveCourtyardFlooring(value: string): CourtyardFlooring {
  const selected = normalize(value)
  try { localStorage.setItem(KEY, selected) } catch { /* Keep live selection available. */ }
  return selected
}
