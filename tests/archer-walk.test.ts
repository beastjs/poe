import { archerWalkRate, normalizeArcherStepDistance } from '../src/movement-tuning'
import { expect, test } from 'bun:test'
import { Bone, Quaternion, Vector3 } from 'three'
import { ARCHER_STRIDE_DURATION, applyArcherShinTwist, archerFootStep, archerPairYaw, limitArcherBootFlex } from '../src/archer-walk'

test('Archer plants a foot through stance and lifts it on the return step', () => {
  expect(archerFootStep(0).lift).toBe(0)
  expect(archerFootStep(.25).lift).toBe(0)
  expect(archerFootStep(.25).z).toBeLessThan(archerFootStep(0).z)
  expect(archerFootStep(.8).lift).toBeGreaterThan(.1)
  expect(archerFootStep(.8).z).toBeGreaterThan(archerFootStep(.56).z)
  expect(archerFootStep(1)).toEqual(archerFootStep(0))
})

test('Archer rolls from heel strike through a flat foot to toe-off', () => {
  expect(archerFootStep(0).pitch).toBeLessThan(0)
  expect(archerFootStep(.28).pitch).toBe(0)
  expect(archerFootStep(.55).pitch).toBeGreaterThan(0)
  expect(archerFootStep(.56).pitch).toBeCloseTo(archerFootStep(.56 - 1e-6).pitch, 5)
})

test('the walk caps ankle deformation relative to the standing boot', () => {
  const rest = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), .2)
  const desired = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 1.4)
  const limited = limitArcherBootFlex(rest, desired)
  expect(rest.angleTo(limited)).toBeCloseTo(Math.PI / 15)
  expect(rest.angleTo(limitArcherBootFlex(rest, rest))).toBeCloseTo(0)
})

test('shin twist rotates the selected calf around the ankle target', () => {
  const knee = new Bone()
  const foot = new Bone()
  knee.add(foot)
  foot.position.set(.32, -.1, .04)
  const before = foot.getWorldPosition(new Vector3())
  applyArcherShinTwist(knee, foot, 5)
  expect(knee.quaternion.angleTo(new Quaternion())).toBeCloseTo(Math.PI / 36)
  expect(before.distanceTo(foot.getWorldPosition(new Vector3()))).toBeLessThan(1e-8)
})

test('step distance adjusts foot reach and cadence without changing ground speed', () => {
  expect(archerFootStep(0, 0.42).z).toBeLessThan(archerFootStep(0, 0.78).z)
  for (const distance of [0.42, 0.71, 0.78, 1.5]) {
    const speed = 2.8
    const secondsPerStep = ARCHER_STRIDE_DURATION / archerWalkRate(speed, distance) / 2
    expect(speed * secondsPerStep).toBeCloseTo(distance)
  }
})

test('Archer step distance accepts 1.5 units and caps larger settings', () => {
  expect(normalizeArcherStepDistance(1.5)).toBe(1.5)
  expect(normalizeArcherStepDistance(1.8)).toBe(1.5)
})


test('walk facing reads the shoulder or eye line without depending on bone order or bank', () => {
  const yaw = .42
  const across = new Vector3(Math.cos(yaw), .15, -Math.sin(yaw))
  expect(archerPairYaw(across)).toBeCloseTo(yaw)
  expect(archerPairYaw(across.clone().negate())).toBeCloseTo(yaw)
  across.applyAxisAngle(new Vector3(0, 1, 0), -archerPairYaw(across))
  expect(archerPairYaw(across)).toBeCloseTo(0)
  expect(across.y).toBeCloseTo(.15)
})
