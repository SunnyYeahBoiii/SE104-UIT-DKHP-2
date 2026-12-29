import { InjectQueue } from '@nestjs/bullmq'
import { HttpException, Injectable } from '@nestjs/common'
import type { Queue } from 'bullmq'

import { studentDeadlines } from '../academics/effective-deadline'
import { ReceivingAccountService } from '../finance/receiving-account.service'
import { BankTransactionStatus, PaymentChannel, Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { paymentReady } from '../tuition/credit-pricing'
import { PaymentService } from './payment.service'
import { environmentApiKey, MOCK_SEPAY_API_KEY, sepayProvider } from './sepay.config'
import {
  parsePaymentCode,
  SEPAY_API_KEY_PARAMETER,
  isWithinTuitionWindow,
  sepayPayload,
  verifyApiKey,
  type SepayPayload,
} from './sepay.validation'

export const SEPAY_QUEUE = 'sepay'
export const PROCESS_TRANSACTION_JOB = 'process'

/** ADR-0010: money jobs live on the queue Redis (6380, noeviction), never on the evictable cache. */
export function sepayQueueConnection() {
  const url = new URL(process.env.QUEUE_REDIS_URL ?? 'redis://localhost:6380/11')
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    db: Number(url.pathname.slice(1) || 0),
    ...(url.password && { password: decodeURIComponent(url.password) }),
  }
}

export type SepayReceiveResult = {
  received: true
  transactionId: number
  duplicate: boolean
}

@Injectable()
export class SepayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentService,
    private readonly accounts: ReceivingAccountService,
    @InjectQueue(SEPAY_QUEUE) private readonly queue: Queue,
  ) {}

  async receive(header: string | undefined, body: unknown): Promise<SepayReceiveResult> {
    const expected = await this.apiKey()
    if (!verifyApiKey(header, expected))
      throw new HttpException(
        { code: 'INVALID_API_KEY', message: 'Khoá API SePay không hợp lệ.' },
        401,
      )

    const input = sepayPayload(body)
    if (input.transferType !== 'in')
      throw new HttpException(
        { code: 'INVALID_TRANSFER_TYPE', message: 'Giao dịch không phải tiền vào.' },
        400,
      )
    if (!(await this.accounts.accepts(input.accountNumber)))
      throw new HttpException(
        { code: 'INVALID_ACCOUNT', message: 'Giao dịch không đúng tài khoản nhận học phí.' },
        400,
      )

    const stored = await this.ingest(input)
    return { received: true, transactionId: stored.transactionId, duplicate: stored.duplicate }
  }

  /**
   * TT-05/TT-08: the one store-and-enqueue path shared by the webhook and daily reconciliation.
   * The unique sepay_id and the fixed job id mean a late webhook for a backfilled row is a no-op.
   */
  async ingest(
    input: SepayPayload,
  ): Promise<{ transactionId: number; duplicate: boolean; created: boolean }> {
    try {
      const transaction = await this.prisma.bankTransaction.create({
        data: {
          sepayId: input.sepayId,
          gateway: input.gateway,
          accountNumber: input.accountNumber,
          transactionDate: input.transactionDate,
          code: input.code,
          content: input.content,
          referenceCode: input.referenceCode,
          amount: input.amount,
          status: BankTransactionStatus.PENDING,
          rawPayload: input.raw as Prisma.InputJsonValue,
        },
      })
      await this.enqueue(input.sepayId, transaction.id)
      return { transactionId: transaction.id, duplicate: false, created: true }
    } catch (error) {
      if (!this.isDuplicate(error)) throw error
      const existing = await this.prisma.bankTransaction.findUniqueOrThrow({
        where: { sepayId: input.sepayId },
      })
      await this.enqueue(input.sepayId, existing.id)
      return { transactionId: existing.id, duplicate: true, created: false }
    }
  }

  async process(transactionId: number): Promise<'matched' | 'unmatched' | 'skipped'> {
    const transaction = await this.prisma.bankTransaction.findUnique({
      where: { id: transactionId },
    })
    if (!transaction || transaction.status !== BankTransactionStatus.PENDING) return 'skipped'

    const match = parsePaymentCode(transaction.code) ?? parsePaymentCode(transaction.content)
    const student = match
      ? await this.prisma.student.findUnique({ where: { studentCode: match.studentCode } })
      : null
    const term = match
      ? await this.prisma.term.findUnique({ where: { termCode: match.termCode } })
      : null

    if (
      !student ||
      !term ||
      !(await paymentReady(this.prisma, term, student.id)) ||
      !isWithinTuitionWindow(
        transaction.transactionDate,
        (await studentDeadlines(this.prisma, student.id)).get(term.id) ?? term.tuitionDeadline,
      )
    ) {
      await this.prisma.bankTransaction.update({
        where: { id: transaction.id },
        data: { status: BankTransactionStatus.UNMATCHED, processedAt: new Date() },
      })
      return 'unmatched'
    }

    try {
      await this.payments.pay({
        studentCode: student.studentCode,
        termCode: term.termCode,
        amount: transaction.amount,
        channel: PaymentChannel.BANK_TRANSFER,
        bankTransactionId: transaction.id,
        paidAt: transaction.transactionDate,
        note: transaction.content,
      })
    } catch (error) {
      const posted = await this.prisma.receipt.findUnique({
        where: { bankTransactionId: transaction.id },
      })
      if (!posted || !this.isDuplicate(error)) throw error
    }

    await this.prisma.bankTransaction.update({
      where: { id: transaction.id },
      data: {
        status: BankTransactionStatus.MATCHED,
        matchedStudentId: student.id,
        matchedTermId: term.id,
        processedAt: new Date(),
      },
    })
    return 'matched'
  }

  private async enqueue(sepayId: bigint, transactionId: number): Promise<void> {
    await this.queue.add(
      PROCESS_TRANSACTION_JOB,
      { transactionId },
      {
        jobId: `sepay-${sepayId}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 1_000 },
      },
    )
  }

  private isDuplicate(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
  }

  private async apiKey(): Promise<string> {
    const fromEnvironment = environmentApiKey()
    if (fromEnvironment) return fromEnvironment
    if (sepayProvider() === 'sepay' && process.env.NODE_ENV === 'production')
      throw new Error('SEPAY_API_KEY is required in production')
    const parameter = await this.prisma.systemParameter.findUnique({
      where: { key: SEPAY_API_KEY_PARAMETER },
    })
    return typeof parameter?.value === 'string' ? parameter.value : MOCK_SEPAY_API_KEY
  }
}
