import 'dotenv/config'

import { PrismaPg } from '@prisma/adapter-pg'
import { describe, expect, it } from 'bun:test'

import { PasswordHasher } from '../auth/password.hasher'
import { SessionStore } from '../auth/session.store'
import { ReceivingAccountService } from '../finance/receiving-account.service'
import { PrismaClient, TermPhase, type Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { StudentsService, type StudentInput } from '../students/students.service'

import { TuitionService } from './tuition.service'

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
})
const prisma = db as unknown as PrismaService
const tuition = new TuitionService(prisma, new ReceivingAccountService(prisma))
const students = new StudentsService(
  prisma,
  {} as PasswordHasher,
  { deleteAll: () => Promise.resolve() } as unknown as SessionStore,
  tuition,
)

const ROLLBACK = 'isolated-test-rollback'
async function isolated(run: (tx: Prisma.TransactionClient) => Promise<void>) {
  try {
    await db.$transaction(async (tx) => {
      await run(tx)
      throw new Error(ROLLBACK)
    })
  } catch (error) {
    if (!(error instanceof Error) || error.message !== ROLLBACK) throw error
  }
}

async function profileOf(code: string): Promise<StudentInput> {
  const student = await db.student.findUniqueOrThrow({
    where: { studentCode: code },
    include: { cohort: true, trainingSystem: true, priorityGroups: true },
  })
  return {
    studentCode: student.studentCode,
    fullName: student.fullName,
    email: student.email ?? '',
    cohortId: student.cohortId,
    trainingSystemId: student.trainingSystemId,
    priorityGroupIds: student.priorityGroups.map((link) => link.priorityGroupId),
  }
}

const codeOf = async (cohort: string) =>
  (await db.cohort.findUniqueOrThrow({ where: { code: cohort } })).id
const systemId = async (code: string) =>
  (await db.trainingSystem.findUniqueOrThrow({ where: { code } })).id
const termOf = async (code: string) => db.term.findUniqueOrThrow({ where: { termCode: code } })

describe('HP-12/HS-14: recalculating tuition on a profile edit', () => {
  it('previews discounts without posting, and missing prices do not block edits', async () => {
    const profile = await profileOf('24520001')
    const li = await db.priorityGroup.findUniqueOrThrow({ where: { code: 'LIET_SI' } })
    const discount = await tuition.preview('24520001', { ...profile, priorityGroupIds: [li.id] })
    expect(discount.terms[0]?.before.netAmount).toBe(118000)
    expect(discount.terms[0]?.after.netAmount).toBe(23600)
    const proposed = {
      ...profile,
      cohortId: await codeOf('K20'),
      trainingSystemId: await systemId('CLC'),
    }
    expect((await tuition.preview('24520001', proposed)).terms[0]?.waitingAfter).toBe(true)
    const open = await termOf('20262')
    for (const phase of [TermPhase.REGISTRATION, TermPhase.IN_PROGRESS]) {
      await isolated(async (tx) => {
        await tx.term.update({ where: { id: open.id }, data: { phase } })
        const before = await tx.ledgerEntry.count()
        const result = await students.applyUpdate(tx, '24520001', proposed, {})
        expect(result.item.trainingSystem.code).toBe('CLC')
        expect(await tx.ledgerEntry.count()).toBe(before)
      })
    }
  })
})
