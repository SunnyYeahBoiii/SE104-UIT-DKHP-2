import { HttpException, Injectable } from '@nestjs/common'

import {
  environmentReceivingAccount,
  MOCK_RECEIVING_ACCOUNT,
  sepayProvider,
  type SepayReceivingAccount,
} from '../payments/sepay.config'

/**
 * ADR-0023: the account that receives tuition is deployment configuration (`SEPAY_BANK_*`), shared by
 * the QR code, the webhook check and reconciliation. Only the mock provider has a built-in account.
 */
@Injectable()
export class ReceivingAccountService {
  current(): SepayReceivingAccount {
    const account = environmentReceivingAccount()
    if (account) return account
    if (sepayProvider() === 'mock') return MOCK_RECEIVING_ACCOUNT
    throw new HttpException(
      {
        code: 'SEPAY_CONFIG_INVALID',
        message: 'Thiếu cấu hình tài khoản nhận SePay từ môi trường.',
      },
      500,
    )
  }

  accepts(accountNumber: string): boolean {
    return this.current().accountNumber === accountNumber
  }
}
