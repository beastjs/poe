import { expect, test } from 'bun:test'
import { ARROW_BACKUP_FORMAT, DEFAULT_ARROW_TUNING, parseArrowBackup } from '../src/arrow-tuning'

const backup = (tuning: Record<string, unknown>) => ({ format: ARROW_BACKUP_FORMAT, version: 1, tuning })

test('restores independent ranged impact particle settings', () => {
  const tuning = parseArrowBackup(backup({
    metalChips: false, blood: true, chipColor: '#FFAC60', bloodColor: '#CC1144',
    chipCount: 999, bloodCount: 6, splatDarkenTime: 2,
  }), DEFAULT_ARROW_TUNING)
  expect(tuning).toMatchObject({
    metalChips: false, blood: true, chipColor: '#ffac60', bloodColor: '#cc1144',
    chipCount: 32, bloodCount: 6, splatDarkenTime: 2,
  })
})

test('older arrow backups keep current particle settings and invalid values are rejected', () => {
  const current = { ...DEFAULT_ARROW_TUNING, blood: true, chipCount: 9 }
  expect(parseArrowBackup(backup({ flightTime: 1 }), current)).toMatchObject({ blood: true, chipCount: 9, flightTime: 1 })
  expect(() => parseArrowBackup(backup({ blood: 'true' }), current)).toThrow()
  expect(() => parseArrowBackup(backup({ chipColor: 'not a color' }), current)).toThrow()
})

test('supports trail lengths up to 400 percent without changing the default', () => {
  expect(parseArrowBackup(backup({ trailLength: 400 }), DEFAULT_ARROW_TUNING).trailLength).toBe(400)
  expect(parseArrowBackup(backup({ trailLength: 450 }), DEFAULT_ARROW_TUNING).trailLength).toBe(400)
  expect(parseArrowBackup(backup({ flightTime: 1 }), DEFAULT_ARROW_TUNING).trailLength).toBe(29)
})
