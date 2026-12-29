import { HttpException } from '@nestjs/common'

export type SepayProvider = 'mock' | 'sepay'

export type SepayReceivingAccount = {
  gateway: string
  accountNumber: string
  accountName: string
}

export type SepayRuntimeConfig = {
  provider: SepayProvider
  apiKey: string | null
  baseUrl: string
  receivingAccount: SepayReceivingAccount | null
}

export const DEFAULT_SEPAY_API_BASE_URL = 'https://api.sepay.vn'
/** Public fixture credential used only by the local mock provider and integration tests. */
export const MOCK_SEPAY_API_KEY = 'dkhp-sepay-dev-key'

/** Receiving account of the mock provider and the seed data; never used with the real SePay. */
export const MOCK_RECEIVING_ACCOUNT: SepayReceivingAccount = {
  gateway: 'MBBank',
  accountNumber: '0000000000',
  accountName: 'TRUONG DAI HOC CONG NGHE THONG TIN',
}

/** Credentials are read from the process environment only. */
export function sepayProvider(env: NodeJS.ProcessEnv = process.env): SepayProvider {
  if (env.NODE_ENV === 'production') return 'sepay'
  const value = env.SEPAY_PROVIDER?.trim().toLowerCase()
  if (value === 'mock' || value === 'sepay') return value
  return 'mock'
}

export function environmentReceivingAccount(
  env: NodeJS.ProcessEnv = process.env,
): SepayReceivingAccount | null {
  const gateway = env.SEPAY_BANK_GATEWAY?.trim()
  const accountNumber = env.SEPAY_BANK_ACCOUNT_NUMBER?.trim()
  const accountName = env.SEPAY_BANK_ACCOUNT_NAME?.trim()
  if (!gateway && !accountNumber && !accountName) return null
  if (!gateway || !accountNumber || !accountName)
    throw new HttpException(
      {
        code: 'SEPAY_CONFIG_INVALID',
        message: 'Thiếu cấu hình tài khoản nhận SePay từ môi trường.',
      },
      500,
    )
  return { gateway, accountNumber, accountName }
}

export function environmentApiKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env.SEPAY_API_KEY?.trim()
  if (sepayProvider(env) === 'sepay' && !key)
    throw new HttpException(
      { code: 'SEPAY_CONFIG_INVALID', message: 'Thiếu khoá API SePay trong environment secret.' },
      500,
    )
  return key || null
}

export function runtimeConfig(env: NodeJS.ProcessEnv = process.env): SepayRuntimeConfig {
  return {
    provider: sepayProvider(env),
    apiKey: environmentApiKey(env),
    baseUrl: (env.SEPAY_API_BASE_URL ?? DEFAULT_SEPAY_API_BASE_URL).replace(/\/$/, ''),
    receivingAccount: environmentReceivingAccount(env),
  }
}
