import {
  BankTransactionStatus,
  LedgerDirection,
  LedgerEntryType,
  PaymentChannel,
} from '../../src/generated/prisma/enums'

import type { Catalog } from './catalog'
import { addHours, type Db, must, percentOf } from './lib'
import { MOCK_RECEIVING_ACCOUNT as BANK_ACCOUNT } from '../../src/payments/sepay.config'
import type { People, StudentInfo } from './people'
import { DEMO, LAST_ACTIVITY, UNKNOWN_STUDENT_CODE } from './scenarios'
import { IN_PROGRESS_TERM, OPEN_TERM, type TermInfo } from './terms'

/** A.7 fee table. K20 · CLC is deliberately absent so the missing-schedule warning has a case. */
const FEES: [cohort: string, system: string, base: bigint, theory: bigint, practice: bigint][] = [
  ['K19', 'CQUI', 15_000_000n, 27_000n, 37_000n],
  ['K19', 'CLC', 20_000_000n, 27_000n, 37_000n],
  ['K18', 'CQUI', 14_500_000n, 27_000n, 37_000n],
  ['K20', 'CQUI', 15_500_000n, 27_000n, 37_000n],
]

const OVERPAYMENT = 500_000n

const feeKey = (cohort: string, system: string) => `${cohort}:${system}`
const sepayTime = (moment: Date) => addHours(moment, 7).toISOString().slice(0, 19).replace('T', ' ')

export async function seedTuition(
  db: Db,
  catalog: Catalog,
  people: People,
  terms: Map<string, TermInfo>,
) {
  const fees = new Map<string, { base: bigint; theory: bigint; practice: bigint }>()
  for (const [cohort, system, base, theory, practice] of FEES) {
    await db.feeSchedule.create({
      data: {
        cohortId: must(catalog.cohorts, cohort).id,
        trainingSystemId: must(catalog.systems, system),
        baseTuition: base,
        theoryCreditRate: theory,
        practiceCreditRate: practice,
      },
    })
    fees.set(feeKey(cohort, system), { base, theory, practice })
  }
  const feeFor = (student: StudentInfo) => fees.get(feeKey(student.cohort, student.system))

  type EntryOptions = {
    discountRate?: number
    description?: string
    enrollmentId?: number
    receiptId?: number
    relatedEntryId?: number
    createdAt?: Date
    createdById?: number
  }

  async function post(
    studentCode: string,
    termCode: string,
    type: LedgerEntryType,
    direction: LedgerDirection,
    amount: bigint,
    options: EntryOptions = {},
  ) {
    return db.ledgerEntry.create({
      data: {
        studentId: must(people.students, studentCode).id,
        termId: must(terms, termCode).id,
        type,
        direction,
        amount,
        discountRate: options.discountRate ?? null,
        description: options.description ?? null,
        enrollmentId: options.enrollmentId ?? null,
        receiptId: options.receiptId ?? null,
        relatedEntryId: options.relatedEntryId ?? null,
        createdById: options.createdById ?? null,
        createdAt: options.createdAt ?? new Date(),
      },
    })
  }

  /** A debit and, when applicable, its HP-06 discount; returns the net amount owed. */
  async function debit(
    student: StudentInfo,
    termCode: string,
    type: typeof LedgerEntryType.BASE_TUITION | typeof LedgerEntryType.SURCHARGE,
    amount: bigint,
    description: string,
    options: EntryOptions = {},
  ) {
    const entry = await post(student.code, termCode, type, LedgerDirection.DEBIT, amount, {
      ...options,
      description,
    })
    let net = amount
    if (student.discountRate > 0) {
      const discount = percentOf(amount, student.discountRate)
      if (discount > 0n) {
        const credit = await post(
          student.code,
          termCode,
          LedgerEntryType.DISCOUNT,
          LedgerDirection.CREDIT,
          discount,
          {
            ...options,
            discountRate: student.discountRate,
            relatedEntryId: entry.id,
            description: `Giảm ${student.discountRate}% — ${description}`,
          },
        )
        net -= credit.amount
      }
    }
    return { entry, net }
  }

  const receiptSequence = new Map<string, number>()
  async function pay(
    studentCode: string,
    termCode: string,
    amount: bigint,
    channel: PaymentChannel,
    paidAt: Date,
  ) {
    const term = must(terms, termCode)
    const student = must(people.students, studentCode)
    const sequence = (receiptSequence.get(termCode) ?? (termCode === OPEN_TERM ? 11 : 1)) + 1
    receiptSequence.set(termCode, sequence)
    const receiptNumber = `PT-${termCode}-${String(sequence).padStart(5, '0')}`

    let bankTransactionId: number | null = null
    if (channel === PaymentChannel.BANK_TRANSFER) {
      const code = `HP${studentCode}${termCode}` // TT-02
      const content = `${code} nop hoc phi`
      const transaction = await db.bankTransaction.create({
        data: {
          sepayId: BigInt(31_000_000 + sequence + Number(termCode)),
          gateway: BANK_ACCOUNT.gateway,
          accountNumber: BANK_ACCOUNT.accountNumber,
          transactionDate: paidAt,
          code,
          content,
          referenceCode: `FT${sequence}`,
          amount,
          status: BankTransactionStatus.MATCHED,
          matchedStudentId: student.id,
          matchedTermId: term.id,
          rawPayload: {
            gateway: BANK_ACCOUNT.gateway,
            transactionDate: sepayTime(paidAt),
            accountNumber: BANK_ACCOUNT.accountNumber,
            code,
            content,
            transferType: 'in',
            transferAmount: Number(amount),
            referenceCode: `FT${sequence}`,
          },
          receivedAt: addHours(paidAt, 0.01),
          processedAt: addHours(paidAt, 0.02),
        },
      })
      bankTransactionId = transaction.id
    }

    const receipt = await db.receipt.create({
      data: {
        receiptNumber,
        studentId: student.id,
        termId: term.id,
        channel,
        amount,
        paidAt,
        bankTransactionId,
        collectedById: channel === PaymentChannel.COUNTER ? people.cashier : null,
        createdAt: paidAt,
      },
    })
    await post(studentCode, termCode, LedgerEntryType.PAYMENT, LedgerDirection.CREDIT, amount, {
      receiptId: receipt.id,
      createdById: channel === PaymentChannel.COUNTER ? people.cashier : undefined,
      createdAt: paidAt,
      description: `Phiếu thu ${receiptNumber}`,
    })
    return receipt
  }

  // Historical charges and receipts remain available for BM7 and payment scenarios.
  const previous = must(terms, IN_PROGRESS_TERM)
  for (const student of people.students.values()) {
    const schedule = feeFor(student)
    if (!schedule) continue // K20 · CLC: no fee schedule on purpose.
    await debit(
      student,
      IN_PROGRESS_TERM,
      LedgerEntryType.BASE_TUITION,
      schedule.base,
      'Học phí cố định HK1 2026–2027',
      { createdAt: previous.registrationStartAt },
    )
  }

  const open = must(terms, OPEN_TERM)
  await db.term.update({
    where: { id: open.id },
    data: {
      feeLockedAt: open.registrationStartAt,
      priorityGroupsLockedAt: open.registrationStartAt,
    },
  })
  await db.termFee.createMany({
    data: FEES.map(([cohort, system, , theoryCreditRate, practiceCreditRate]) => ({
      termId: open.id,
      cohortId: must(catalog.cohorts, cohort).id,
      trainingSystemId: must(catalog.systems, system),
      theoryCreditRate,
      practiceCreditRate,
    })),
  })

  // HP-11: the 500.000đ overpayment in 20261 becomes a credit in the open term.

  const carryOut = await post(
    DEMO.overpaid,
    IN_PROGRESS_TERM,
    LedgerEntryType.BALANCE_CARRY_OUT,
    LedgerDirection.DEBIT,
    OVERPAYMENT,
    {
      createdAt: open.registrationStartAt,
      description: `Chuyển số dư có sang HK2 2026–2027`,
    },
  )
  await post(
    DEMO.overpaid,
    OPEN_TERM,
    LedgerEntryType.BALANCE_CARRY_IN,
    LedgerDirection.CREDIT,
    OVERPAYMENT,
    {
      relatedEntryId: carryOut.id,
      createdAt: open.registrationStartAt,
      description: 'Số dư có chuyển từ HK1 2026–2027',
    },
  )

  // 20261: everyone settles before the deadline except the 5M overdue and the 500k overpayment.
  for (const student of people.students.values()) {
    const schedule = feeFor(student)
    if (!schedule) continue
    const paidAt = addHours(previous.registrationStartAt, 24)
    if (student.code === DEMO.overdue) {
      await pay(student.code, IN_PROGRESS_TERM, 10_000_000n, PaymentChannel.COUNTER, paidAt)
    } else {
      const net = schedule.base - percentOf(schedule.base, student.discountRate)
      const amount = student.code === DEMO.overpaid ? schedule.base + OVERPAYMENT : net
      // Both receipts used by the reconciliation demo belong to the billed term.
      const channel =
        student.code === DEMO.overpaid || student.code === DEMO.discount80
          ? PaymentChannel.BANK_TRANSFER
          : PaymentChannel.COUNTER
      await pay(student.code, IN_PROGRESS_TERM, amount, channel, paidAt)
    }
  }

  // TT-07: transfers the worker could not match. One names a student that does not exist, the other has
  // no readable code.
  const unmatched: [code: string | null, content: string, amount: bigint][] = [
    [UNKNOWN_STUDENT_CODE, `${UNKNOWN_STUDENT_CODE} nop hoc phi`, 1_000_000n],
    [null, 'chuyen tien hoc phi cho em', 2_000_000n],
  ]
  for (const [index, [code, content, amount]] of unmatched.entries()) {
    // The day before LAST_ACTIVITY: the sample reconciliation run of that day lists one of them.
    const transactionDate = addHours(LAST_ACTIVITY, -(24 + index + 1))
    await db.bankTransaction.create({
      data: {
        sepayId: 31_990_000n + BigInt(index),
        gateway: BANK_ACCOUNT.gateway,
        accountNumber: BANK_ACCOUNT.accountNumber,
        transactionDate,
        code,
        content,
        referenceCode: `FT99${index}`,
        amount,
        status: BankTransactionStatus.UNMATCHED,
        rawPayload: {
          gateway: BANK_ACCOUNT.gateway,
          transactionDate: sepayTime(transactionDate),
          accountNumber: BANK_ACCOUNT.accountNumber,
          code,
          content,
          transferType: 'in',
          transferAmount: Number(amount),
          referenceCode: `FT99${index}`,
        },
        receivedAt: addHours(transactionDate, 0.01),
        processedAt: addHours(transactionDate, 0.02),
      },
    })
  }
}
