import { HttpException, Injectable } from '@nestjs/common'

import { BankTransactionStatus, Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { termName } from '../tuition/tuition.service'

export type TransactionActor = { actorId: number; requestId?: string }

export type TransactionRow = {
  id: number
  sepayId: string
  gateway: string
  accountNumber: string
  transactionDate: string
  receivedAt: string
  source: 'WEBHOOK' | 'RECONCILIATION'
  code: string | null
  content: string
  referenceCode: string | null
  amount: number
  status: BankTransactionStatus
  ignoreReason: string | null
  studentCode: string | null
  studentName: string | null
  termCode: string | null
  termName: string | null
  receiptNumber: string | null
  assignedBy: string | null
  processedAt: string | null
}

export type TransactionDetail = TransactionRow & {
  rawPayload: unknown
  history: {
    action: string
    actorName: string | null
    createdAt: string
    payload: unknown
  }[]
}

export type TransactionList = { items: TransactionRow[]; unmatchedCount: number }

const include = {
  matchedStudent: true,
  matchedTerm: { include: { academicYear: true } },
  assignedBy: { select: { fullName: true } },
  receipt: true,
} as const

type FullRow = Prisma.BankTransactionGetPayload<{ include: typeof include }>

export function transactionRow(row: FullRow): TransactionRow {
  return {
    id: row.id,
    sepayId: row.sepayId.toString(),
    gateway: row.gateway,
    accountNumber: row.accountNumber,
    transactionDate: row.transactionDate.toISOString(),
    receivedAt: row.receivedAt.toISOString(),
    source: row.reconciliationRunId ? 'RECONCILIATION' : 'WEBHOOK',
    code: row.code,
    content: row.content,
    referenceCode: row.referenceCode,
    amount: Number(row.amount),
    status: row.status,
    ignoreReason: row.ignoreReason,
    studentCode: row.matchedStudent?.studentCode ?? null,
    studentName: row.matchedStudent?.fullName ?? null,
    termCode: row.matchedTerm?.termCode ?? null,
    termName: row.matchedTerm ? termName(row.matchedTerm) : null,
    receiptNumber: row.receipt?.receiptNumber ?? null,
    assignedBy: row.assignedBy?.fullName ?? null,
    processedAt: row.processedAt?.toISOString() ?? null,
  }
}

@Injectable()
export class BankTransactionService {
  constructor(private readonly prisma: PrismaService) {}

  async list(status: string): Promise<TransactionList> {
    const where =
      status === 'UNMATCHED' || status === 'IGNORED'
        ? { status: status as BankTransactionStatus }
        : {}
    const [rows, unmatchedCount] = await Promise.all([
      this.prisma.bankTransaction.findMany({
        where,
        include,
        orderBy: { transactionDate: 'desc' },
      }),
      this.prisma.bankTransaction.count({ where: { status: BankTransactionStatus.UNMATCHED } }),
    ])
    return { items: rows.map(transactionRow), unmatchedCount }
  }

  async count(): Promise<{ unmatchedCount: number }> {
    return {
      unmatchedCount: await this.prisma.bankTransaction.count({
        where: { status: BankTransactionStatus.UNMATCHED },
      }),
    }
  }

  async detail(id: number): Promise<TransactionDetail> {
    const row = await this.prisma.bankTransaction.findUnique({ where: { id }, include })
    if (!row) this.notFound()
    const logs = await this.prisma.auditLog.findMany({
      where: { entityType: 'BankTransaction', entityId: String(id) },
      include: { actor: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
    })
    return {
      ...transactionRow(row),
      rawPayload: row.rawPayload,
      history: logs.map((log) => ({
        action: log.action,
        actorName: log.actor?.fullName ?? null,
        createdAt: log.createdAt.toISOString(),
        payload: log.payload,
      })),
    }
  }

  /** TT-07: dismissing a non-tuition transfer requires a reason and an audit entry. */
  async ignore(id: number, reason: string, actor: TransactionActor): Promise<TransactionRow> {
    return this.prisma.$transaction(async (db) => {
      await this.lock(db, id)
      const row = await db.bankTransaction.findUniqueOrThrow({ where: { id }, include })
      this.assertUnmatched(row)
      await db.bankTransaction.update({
        where: { id },
        data: {
          status: BankTransactionStatus.IGNORED,
          ignoreReason: reason,
          assignedById: actor.actorId,
          processedAt: new Date(),
        },
      })
      await this.audit(db, actor, 'BANK_TRANSACTION_IGNORED', id, {
        before: { status: BankTransactionStatus.UNMATCHED },
        after: { status: BankTransactionStatus.IGNORED, reason },
      })
      return transactionRow(await db.bankTransaction.findUniqueOrThrow({ where: { id }, include }))
    })
  }

  private async lock(db: Prisma.TransactionClient, id: number): Promise<void> {
    await db.$queryRaw`SELECT id FROM bank_transaction WHERE id = ${id} FOR UPDATE`
  }

  private assertUnmatched(row: { status: BankTransactionStatus }): void {
    if (row.status !== BankTransactionStatus.UNMATCHED) this.alreadyProcessed()
  }

  private alreadyProcessed(): never {
    throw new HttpException(
      {
        code: 'TRANSACTION_ALREADY_PROCESSED',
        message: 'Giao dịch đã được xử lý, không thể bỏ qua.',
      },
      409,
    )
  }

  private async audit(
    db: Prisma.TransactionClient,
    actor: TransactionActor,
    action: string,
    id: number,
    payload: { before: unknown; after: unknown },
  ): Promise<void> {
    await db.auditLog.create({
      data: {
        actorId: actor.actorId,
        action,
        entityType: 'BankTransaction',
        entityId: String(id),
        payload: payload as Prisma.InputJsonValue,
        requestId: actor.requestId,
      },
    })
  }

  private notFound(): never {
    throw new HttpException(
      { code: 'TRANSACTION_NOT_FOUND', message: 'Không tìm thấy giao dịch.' },
      404,
    )
  }
}
