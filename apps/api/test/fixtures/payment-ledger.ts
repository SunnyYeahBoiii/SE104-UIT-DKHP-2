import type { PrismaService } from '../../src/prisma/prisma.service'

export async function clearPaymentLedger(prisma: PrismaService, termId: number | undefined) {
  // Failed setup can leave the term unset. Prisma would omit the filter and delete every entry.
  if (termId === undefined) return

  // Keep the trigger change local to the cleanup transaction, including on rollback.
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`ALTER TABLE ledger_entry DISABLE TRIGGER ledger_entry_append_only`
    await tx.ledgerEntry.deleteMany({ where: { termId } })
    await tx.$executeRaw`ALTER TABLE ledger_entry ENABLE TRIGGER ledger_entry_append_only`
  })
}
