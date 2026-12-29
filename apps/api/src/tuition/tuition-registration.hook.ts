import { Injectable } from '@nestjs/common'
import type { Prisma, Term } from '../generated/prisma/client'
import type { TermRegistrationHook } from '../term-phases/term-phase.service'
import { carryBalance } from './balance-carry'
import { billFinalized } from './credit-pricing'

@Injectable()
export class TuitionRegistrationHook implements TermRegistrationHook {
  async onEnterRegistration(tx: Prisma.TransactionClient, term: Term): Promise<void> {
    const previous = await tx.term.findFirst({
      where: { registrationStartAt: { lt: term.registrationStartAt } },
      orderBy: { registrationStartAt: 'desc' },
      include: { academicYear: true },
    })
    if (!previous) return
    // Serialize with a late price supplement (`lockFees`), which takes the same row lock.
    await tx.$queryRaw`SELECT id FROM term WHERE id = ${previous.id} FOR UPDATE`
    const balances = await tx.ledgerEntry.findMany({
      where: { termId: previous.id },
      distinct: ['studentId'],
      select: { studentId: true },
    })
    for (const { studentId } of balances) await carryBalance(tx, term, previous, studentId)
  }

  async onFinalize(tx: Prisma.TransactionClient, term: Term, now: Date) {
    await billFinalized(tx, term.id, now)
  }
}
