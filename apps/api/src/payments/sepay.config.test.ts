import { describe, expect, it } from 'bun:test'

import {
  environmentApiKey,
  environmentReceivingAccount,
  runtimeConfig,
  sepayProvider,
} from './sepay.config'

describe('SePay runtime configuration', () => {
  it('uses the mock provider outside production without requiring secrets', () => {
    expect(sepayProvider({ NODE_ENV: 'test' })).toBe('mock')
    expect(runtimeConfig({ NODE_ENV: 'test' })).toMatchObject({ provider: 'mock', apiKey: null })
  })

  it('requires production credentials and keeps the values out of derived public settings', () => {
    const env = {
      NODE_ENV: 'production',
      SEPAY_API_KEY: 'production-secret',
      SEPAY_BANK_GATEWAY: 'MBBank',
      SEPAY_BANK_ACCOUNT_NUMBER: '1234567890',
      SEPAY_BANK_ACCOUNT_NAME: 'UIT',
    }
    expect(sepayProvider(env)).toBe('sepay')
    expect(environmentApiKey(env)).toBe('production-secret')
    expect(environmentReceivingAccount(env)).toEqual({
      gateway: 'MBBank',
      accountNumber: '1234567890',
      accountName: 'UIT',
    })
    expect(runtimeConfig(env)).not.toHaveProperty('secret')
  })

  it('rejects a partially configured production receiving account', () => {
    expect(() => environmentReceivingAccount({ SEPAY_BANK_ACCOUNT_NUMBER: '123' })).toThrow(
      'Thiếu cấu hình tài khoản nhận SePay',
    )
  })
})
