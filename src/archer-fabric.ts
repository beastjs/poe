import type { KeyframeTrack } from 'three'

const FABRIC_BONE = /^Bone[_ ](Cloth|Hair)[_ ]([A-Za-z]+)[_ ](\d+)_\d+_\d+$/

export function isArcherFabricTrack(track: KeyframeTrack) {
  return FABRIC_BONE.test(track.name.slice(0, track.name.lastIndexOf('.')))
}
