import { Injectable } from '@nestjs/common'
import type { Prisma, Term } from '../generated/prisma/client'
import type { TermRegistrationHook } from '../term-phases/term-phase.service'
import { billFinalized } from './credit-pricing'
import { TuitionService } from './tuition.service'

@Injectable()
export class TuitionRegistrationHook implements TermRegistrationHook {
  constructor(private readonly tuition: TuitionService) {}

  async onEnterRegistration(tx: Prisma.TransactionClient, term: Term): Promise<void> {
    const previous = await tx.term.findFirst({
      where: { registrationStartAt: { lt: term.registrationStartAt } },
      orderBy: { registrationStartAt: 'desc' },
      include: { academicYear: true },
    })
    if (!previous) return
    const balances = await tx.ledgerEntry.findMany({
      where: { termId: previous.id },
      distinct: ['studentId'],
      select: { studentId: true },
    })
    for (const { studentId } of balances)
      await this.tuition.carryBalance(tx, term, previous, studentId)
  }

  async onFinalize(tx: Prisma.TransactionClient, term: Term, now: Date) {
    await billFinalized(tx, term.id, now)
  }
}
