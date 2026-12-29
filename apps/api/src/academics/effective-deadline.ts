import type { Prisma } from '../generated/prisma/client'

type Db = Prisma.TransactionClient

// Fetch memberships once per student (tuition, counter) or term (BM7).
export async function studentDeadlines(db: Db, studentId: number) {
  const rows = await db.tuitionExtensionMember.findMany({
    where: { studentId },
    select: { termId: true, round: { select: { deadline: true } } },
    orderBy: { roundNo: 'asc' },
  })
  return new Map(rows.map((row) => [row.termId, row.round.deadline]))
}
export async function termDeadlines(db: Db, termId: number) {
  const rows = await db.tuitionExtensionMember.findMany({
    where: { termId },
    select: { studentId: true, round: { select: { deadline: true } } },
    orderBy: { roundNo: 'asc' },
  })
  return new Map(rows.map((row) => [row.studentId, row.round.deadline]))
}
