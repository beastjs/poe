import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { isArcherFabricTrack } from '../src/archer-fabric'

test('authored hair and cloth stay isolated from the locomotion tracks', () => {
  const rotation = (bone: string) => new THREE.QuaternionKeyframeTrack(bone + '.quaternion', [0], [0, 0, 0, 1])
  expect(isArcherFabricTrack(rotation('Bone_Hair_B_01_054_057'))).toBe(true)
  expect(isArcherFabricTrack(rotation('Bone_Cloth_RB_06_0115_0117'))).toBe(true)
  expect(isArcherFabricTrack(rotation('Bip001_Pelvis_01_04'))).toBe(false)
})
