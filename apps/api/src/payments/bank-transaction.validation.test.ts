import { describe, expect, it } from 'bun:test'

import { ignoreReasonInput } from './bank-transaction.validation'

describe('TT-07 command input', () => {
  it('requires a non-empty ignore reason', () => {
    expect(() => ignoreReasonInput({ reason: '   ' })).toThrow()
    expect(() => ignoreReasonInput({})).toThrow()
    expect(ignoreReasonInput({ reason: '  Khong phai hoc phi  ' })).toBe('Khong phai hoc phi')
  })
})
