import { expect, test } from 'bun:test'
import { courtyardLightUnit, courtyardMoonHalo, normalizeCourtyardLight, normalizeCourtyardLightLevels, waterGlareSpreadScale } from '../src/courtyard-light'

test('light direction orbits the courtyard and height tilts it without changing intensity', () => {
  const front = courtyardLightUnit({ direction: 0, height: 30 })
  const back = courtyardLightUnit({ direction: 180, height: 30 })
  expect(front[2]).toBeCloseTo(-back[2])
  expect(front[1]).toBeCloseTo(back[1])
  expect(Math.hypot(...front)).toBeCloseTo(1)
  expect(courtyardLightUnit({ direction: 0, height: 70 })[1]).toBeGreaterThan(front[1])
  expect(normalizeCourtyardLight({ direction: 500, height: 0 })).toEqual({ direction: 360, height: 5 })
})

test('the key and fill brightness can be dimmed independently', () => {
  const angle = { direction: 30, height: 50 }
  expect(normalizeCourtyardLightLevels({ ...angle, intensity: -50, brightness: 200, size: 25, glareSharpness: 100 }))
    .toEqual({ ...angle, intensity: 0, brightness: 200, size: 25, glareSharpness: 100 })
  expect(normalizeCourtyardLightLevels({ ...angle, intensity: NaN, brightness: 440, size: 1, glareSharpness: 100 }))
    .toEqual({ ...angle, intensity: 100, brightness: 300, size: 1, glareSharpness: 100 })
})

test('light size scales the halo and does not turn off the key light', () => {
  expect(courtyardMoonHalo(25)).toBeCloseTo(courtyardMoonHalo(100) / 4)
  const light = normalizeCourtyardLightLevels({
    direction: 30, height: 50, intensity: 125, brightness: 100, size: 0, glareSharpness: 100,
  })
  expect(light.size).toBe(0)
  expect(light.intensity).toBe(125)
  expect(courtyardMoonHalo(light.size)).toBe(0)
})
test('water glare can be tightened independently of light size', () => {
  expect(waterGlareSpreadScale(100)).toBe(1)
  expect(waterGlareSpreadScale(400)).toBe(16)
  expect(waterGlareSpreadScale(NaN)).toBe(1)
  const light = normalizeCourtyardLightLevels({
    direction: 218, height: 54, intensity: 100, brightness: 100, size: 0, glareSharpness: 350,
  })
  expect(light.size).toBe(0)
  expect(light.glareSharpness).toBe(350)
})
