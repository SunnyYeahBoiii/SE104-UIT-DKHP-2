import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { MOCK_RECEIVING_ACCOUNT } from '../payments/sepay.config'
import { ReceivingAccountService } from './receiving-account.service'

const KEYS = [
  'SEPAY_PROVIDER',
  'SEPAY_BANK_GATEWAY',
  'SEPAY_BANK_ACCOUNT_NUMBER',
  'SEPAY_BANK_ACCOUNT_NAME',
] as const

describe('receiving account (ADR-0023)', () => {
  const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]))
  const accounts = new ReceivingAccountService()

  beforeEach(() => KEYS.forEach((key) => delete process.env[key]))
  afterEach(() => {
    for (const key of KEYS) {
      if (original[key] === undefined) delete process.env[key]
      else process.env[key] = original[key]
    }
  })

  it('takes the account from the environment', () => {
    process.env.SEPAY_PROVIDER = 'sepay'
    process.env.SEPAY_BANK_GATEWAY = 'MBBank'
    process.env.SEPAY_BANK_ACCOUNT_NUMBER = '1234567890'
    process.env.SEPAY_BANK_ACCOUNT_NAME = 'UIT'
    expect(accounts.current().accountName).toBe('UIT')
    expect(accounts.accepts('1234567890')).toBe(true)
    expect(accounts.accepts(MOCK_RECEIVING_ACCOUNT.accountNumber)).toBe(false)
  })

  it('has a built-in account for the mock provider only', () => {
    expect(accounts.current()).toEqual(MOCK_RECEIVING_ACCOUNT)
    process.env.SEPAY_PROVIDER = 'sepay'
    expect(() => accounts.current()).toThrow('Thiếu cấu hình tài khoản nhận SePay')
  })
})
