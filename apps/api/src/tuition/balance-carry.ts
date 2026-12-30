import type { AcademicYear, Prisma, Term } from '../generated/prisma/client'
import { ledgerTotals, termName } from './tuition.service'

type Db = Prisma.TransactionClient
type NamedTerm = Term & { academicYear?: AcademicYear }

/**
 * HP-11: a credit balance becomes a DEBIT in `previous` and a CREDIT in `term`. Returns whether money
 * moved. A finalized form still waiting for its price keeps the credit: that term will be charged
 * later, and `carryToOpenedTerms` moves whatever is left.
 */
export async function carryBalance(
  db: Db,
  term: NamedTerm,
  previous: NamedTerm,
  studentId: number,
): Promise<boolean> {
  if (previous.feeLockedAt) {
    const waiting = await db.registrationForm.count({
      where: { studentId, termId: previous.id, finalizedAt: { not: null }, billedAt: null },
    })
    if (waiting) return false
  }
  const totals = ledgerTotals(
    await db.ledgerEntry.findMany({
      where: { studentId, termId: previous.id },
      select: { type: true, direction: true, amount: true },
    }),
  )
  const balance = totals.credits - totals.debits
  if (balance <= 0n) return false
  const out = await db.ledgerEntry.create({
    data: {
      studentId,
      termId: previous.id,
      type: 'BALANCE_CARRY_OUT',
      direction: 'DEBIT',
      amount: balance,
      description: `Chuyển số dư có sang ${termName(term)}`,
    },
  })
  await db.ledgerEntry.create({
    data: {
      studentId,
      termId: term.id,
      type: 'BALANCE_CARRY_IN',
      direction: 'CREDIT',
      amount: balance,
      description: `Số dư có chuyển từ ${termName(previous)}`,
      relatedEntryId: out.id,
    },
  })
  return true
}

/**
 * HP-11 after the fact: `term` was billed or paid late, so its credit is moved through the terms that
 * have opened since.
 */
export async function carryToOpenedTerms(db: Db, term: Term, studentIds: number[]): Promise<void> {
  const [late, ...opened] = await db.term.findMany({
    where: {
      OR: [
        { id: term.id },
        {
          registrationStartAt: { gt: term.registrationStartAt },
          phase: { not: 'PREPARATION' },
        },
      ],
    },
    orderBy: { registrationStartAt: 'asc' },
    include: { academicYear: true },
  })
  if (!late) return
  for (const studentId of studentIds) {
    let previous = late
    for (const next of opened) {
      if (!(await carryBalance(db, next, previous, studentId))) break
      previous = next
    }
  }
}
