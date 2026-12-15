import { PerspectiveCamera, Vector3 } from 'three'
import { expect, test } from 'bun:test'
import { ARCHER_LANDING_START, archerLandingDropDuration, archerLandingLift, archerLandingPose } from '../src/archer-landing'

test('Archer starts the preview at the last descent and blends into idle', () => {
  expect(archerLandingPose(0, 7.583)).toEqual({ time: ARCHER_LANDING_START, height: 0, weight: 1, finished: false })
  expect(archerLandingPose(7.583 - ARCHER_LANDING_START - 0.125, 7.583).weight).toBeGreaterThan(0)
  expect(archerLandingPose(7.583 - ARCHER_LANDING_START - 0.125, 7.583).weight).toBeLessThan(1)
  expect(archerLandingPose(2.4, 7.583)).toEqual({ time: 7.583, height: 0, weight: 0, finished: true })
})

test('a higher landing starts near the top of the camera and loses the extra lift before recovery', () => {
  const camera = new PerspectiveCamera(38, 1.3, 0.1, 60)
  camera.position.set(8.2, 15.7, 10.5)
  camera.lookAt(0, 0.45, 0)
  const top = new Vector3(0, 2, 0)
  const lift = archerLandingLift(top, camera)
  expect(lift).toBeGreaterThan(2)
  expect(top.clone().add(new Vector3(0, lift, 0)).project(camera).y).toBeGreaterThan(top.clone().project(camera).y)
  expect(archerLandingPose(0, 7.583, lift).height).toBe(lift)
  const falling = archerLandingPose(0.15, 7.583, lift)
  expect(falling.height).toBeGreaterThan(0)
  expect(falling.height).toBeLessThan(lift)
  expect(falling.time).toBe(ARCHER_LANDING_START)
  const handoff = archerLandingPose(0.4, 7.583, lift)
  expect(handoff.height).toBe(0)
  expect(handoff.time).toBeGreaterThan(ARCHER_LANDING_START)
  expect(archerLandingPose(0.6, 7.583, lift).time - handoff.time).toBeCloseTo(0.2)
  expect(archerLandingPose(1.3, 7.583, lift).height).toBe(0)
  expect(archerLandingPose(4, 7.583, lift).finished).toBe(true)
})

test('the extra drop hands off at matching, nonzero downward speed', () => {
  const lift = 5.08
  const authoredSpeed = 2.2
  const split = archerLandingDropDuration(lift)
  const sampleY = (time: number) => {
    const pose = archerLandingPose(time, 7.583, lift, authoredSpeed)
    return pose.height - authoredSpeed * (pose.time - ARCHER_LANDING_START)
  }
  const dt = 0.00001
  const before = (sampleY(split) - sampleY(split - dt)) / dt
  const after = (sampleY(split + dt) - sampleY(split)) / dt
  expect(before).toBeLessThan(-2)
  expect(after).toBeCloseTo(before, 2)
  expect(archerLandingPose(split - dt, 7.583, lift, authoredSpeed).time).toBe(ARCHER_LANDING_START)
})
