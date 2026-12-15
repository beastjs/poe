import { Vector3, type PerspectiveCamera } from 'three'

export const ARCHER_LANDING_START = 5.55
const LANDING_RECOVERY_BLEND = 0.25
const TOP_OF_FRAME = 1.4

export function archerLandingLift(top: Vector3, camera: PerspectiveCamera) {
  camera.updateMatrixWorld()
  const inView = top.clone().applyMatrix4(camera.matrixWorldInverse)
  const upward = new Vector3(0, 1, 0).transformDirection(camera.matrixWorldInverse)
  const projectionY = camera.projectionMatrix.elements[5]!
  const denominator = projectionY * upward.y + TOP_OF_FRAME * upward.z
  if (denominator <= 0.0001) return 0
  // Solve the projection for the vertical lift that puts the model at 90%
  // of the way from frame centre to frame top, without moving the camera.
  const target = (-TOP_OF_FRAME * inView.z - projectionY * inView.y) / denominator
  const nearLimit = upward.z > 0 ? (-inView.z - camera.near * 2) / upward.z : Infinity
  return Math.max(0, Math.min(target, nearLimit, 20))
}

const HANDOFF_BLEND_SECONDS = 0.24

export function archerLandingDropDuration(lift: number) {
  return lift > 0 ? Math.min(0.36, 0.13 + Math.sqrt(lift) * 0.092) : 0
}

export function archerLandingPose(elapsed: number, clipDuration: number, lift = 0, clipDescentSpeed = 0) {
  const dropDuration = archerLandingDropDuration(lift)
  const u = dropDuration > 0 ? Math.max(0, Math.min(1, elapsed / dropDuration)) : 1
  const preferredRate = 1 + Math.min(1.8, lift * 0.35)
  const exitSpeed = dropDuration > 0 ? Math.min(clipDescentSpeed * preferredRate, (3 * lift) / dropDuration) : 0
  const entryRate = dropDuration > 0 && clipDescentSpeed > 0 ? exitSpeed / clipDescentSpeed : 1

  // Match the slope of the added drop to the first authored descent.
  const height = Math.max(0, lift * (1 - u * u * (3 - 2 * u)) + exitSpeed * dropDuration * u * u * (1 - u))
  const afterDrop = Math.max(0, elapsed - dropDuration)
  const v = Math.min(1, afterDrop / HANDOFF_BLEND_SECONDS)
  // Integral of the easing curve for playback speed: entryRate -> 1.
  const clipElapsed = afterDrop + (entryRate - 1) * HANDOFF_BLEND_SECONDS * (v - v * v + (v * v * v) / 3)
  const time = Math.min(clipDuration, ARCHER_LANDING_START + clipElapsed)
  const fade = Math.max(0, Math.min(1, (clipDuration - time) / LANDING_RECOVERY_BLEND))
  return { time, height, weight: fade * fade * (3 - 2 * fade), finished: time >= clipDuration }
}
