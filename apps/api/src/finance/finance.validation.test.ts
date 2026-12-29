import { describe, expect, it } from 'bun:test'

import { creditRateInput, feeScheduleInput } from './finance.validation'

describe('finance input validation (HP-08)', () => {
  it('accepts whole VND amounts and rejects fractional or unsafe money', () => {
    const input = feeScheduleInput({
      cohortId: 1,
      trainingSystemId: 2,
      theoryCreditRate: 27_000,
      practiceCreditRate: 37_000,
    })
    expect(input.theoryCreditRate).toBe(27_000)
    expect(
      feeScheduleInput({ cohortId: 1, trainingSystemId: 2, theoryCreditRate: 27000 })
        .practiceCreditRate,
    ).toBeNull()

    for (const bad of [15_000_000.5, '15000000', Number.MAX_SAFE_INTEGER + 1]) {
      expect(() =>
        feeScheduleInput({
          cohortId: 1,
          trainingSystemId: 2,
          theoryCreditRate: bad,
          practiceCreditRate: 37_000,
        }),
      ).toThrow()
    }
    expect(() =>
      feeScheduleInput({
        cohortId: 1,
        trainingSystemId: 2,
        theoryCreditRate: -1,
        practiceCreditRate: 37_000,
      }),
    ).toThrow()
    expect(() =>
      feeScheduleInput({
        cohortId: 1,
        trainingSystemId: 2,
        theoryCreditRate: 0,
        practiceCreditRate: 37_000,
      }),
    ).toThrow()
  })

  it('keeps default credit rates positive integers', () => {
    expect(creditRateInput({ theoryCreditRate: 27_000, practiceCreditRate: 37_000 })).toEqual({
      theoryCreditRate: 27_000,
      practiceCreditRate: 37_000,
    })
    expect(() => creditRateInput({ theoryCreditRate: 0, practiceCreditRate: 37_000 })).toThrow()
    expect(() =>
      creditRateInput({ theoryCreditRate: 27_000.2, practiceCreditRate: 37_000 }),
    ).toThrow()
  })
})
