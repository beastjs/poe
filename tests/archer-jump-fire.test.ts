import { expect, test } from 'bun:test'
import { ARCHER_JUMP_START, ARCHER_JUMP_RELEASE, ARCHER_JUMP_SHOTS, archerJumpFirePose } from '../src/archer-jump-fire'

test('Jump & Fire uses the authored jump, releases before landing, and returns to idle', () => {
  expect(archerJumpFirePose(0, 7.583).time).toBe(ARCHER_JUMP_START)
  const atRelease = archerJumpFirePose((ARCHER_JUMP_RELEASE - ARCHER_JUMP_START) / 1.5, 7.583)
  expect(atRelease.time).toBeCloseTo(ARCHER_JUMP_RELEASE)
  expect(atRelease.weight).toBe(1)
  expect(archerJumpFirePose(3.2, 7.583).finished).toBe(false)
  expect(archerJumpFirePose(3.32, 7.583).finished).toBe(true)
})

test('the burst contains exactly three distinct airborne shots', () => {
  expect(ARCHER_JUMP_SHOTS).toHaveLength(3)
  expect(ARCHER_JUMP_SHOTS[0]).toBe(ARCHER_JUMP_RELEASE)
  expect(ARCHER_JUMP_SHOTS[1]).toBeGreaterThan(ARCHER_JUMP_SHOTS[0])
  expect(ARCHER_JUMP_SHOTS[2]).toBeGreaterThan(ARCHER_JUMP_SHOTS[1])
  expect(ARCHER_JUMP_SHOTS[2]).toBeLessThan(5.35)
})
