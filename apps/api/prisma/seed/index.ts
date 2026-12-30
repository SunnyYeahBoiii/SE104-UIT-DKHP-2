/* eslint-disable no-console -- CLI script: stdout is its report */
/**
 * Development seed. Wipes every table and rebuilds the deterministic dataset of design prompt §A.7:
 * the open term is 20262 (28/12/2026 to 08/01/2027), "now" in the mockups is 06/01/2027, and every
 * scenario has fixed dates, none of them later than LAST_ACTIVITY. Run with
 * `bun run db:seed`; running it twice yields the same rows (TRUNCATE, not incremental inserts).
 */
import { readDraftCatalog } from '../../src/academics/course-catalog'
import { assertAcyclic } from '../../src/academics/course-catalog.service'
import { readCurricula } from '../../src/academics/curriculum.service'
import { seedAcademics } from './academics'
import { seedCatalog } from './catalog'
import { seedCurricula } from './curricula'
import { createClient, type Db } from './lib'
import { seedParameters } from './parameters'
import { seedPeople } from './people'
import { seedReconciliation } from './reconciliation'
import { DEMO, DEV_PASSWORD } from './scenarios'
import { seedTerms } from './terms'
import { seedTuition } from './tuition'

/**
 * TRUNCATE rather than deleteMany: the append-only triggers on the ledger and audit log reject row-level
 * DELETE, and RESTART IDENTITY keeps ids stable between runs.
 */
async function wipe(db: Db) {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
  if (tables.length === 0) return
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ')
  await db.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`)
}

async function main() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Refusing to run the dev seed with NODE_ENV=production')

  const client = createClient()
  const started = performance.now()
  try {
    await client.$transaction(
      async (db) => {
        await wipe(db)
        const catalog = await seedCatalog(db)
        const people = await seedPeople(db, catalog)
        const terms = await seedTerms(db, catalog)
        await seedCurricula(db, catalog)
        const snapshot = await readDraftCatalog(db)
        assertAcyclic(snapshot.courses, 'prerequisites')
        const curricula = await readCurricula(db)
        const startedTerms = await db.term.findMany({
          where: { phase: { not: 'PREPARATION' } },
          select: { id: true, termCode: true },
        })
        await db.termCourseCatalog.createMany({
          data: startedTerms.map(({ id, termCode }) => ({
            termId: id,
            snapshot,
            ...(termCode === '20262' && { curricula }),
          })),
        })
        await seedAcademics(db, catalog, people, terms)
        await seedTuition(db, catalog, people, terms)
        await seedParameters(db, people.finance)
        await seedReconciliation(db)
      },
      { timeout: 60000 },
    )
    const db = client
    const counts = {
      courses: await db.course.count(),
      curricula: await db.curriculum.count(),
      curriculumCourses: await db.curriculumCourse.count(),
      equivalents: await db.courseEquivalence.count(),
      prerequisites: await db.prerequisite.count(),
      users: await db.user.count(),
      students: await db.student.count(),
      lecturers: await db.lecturer.count(),
      rooms: await db.room.count(),
      trainingSystems: await db.trainingSystem.count(),
      terms: await db.term.count(),
      feeSchedules: await db.feeSchedule.count(),
      sections: await db.courseSection.count(),
      enrollments: await db.enrollment.count(),
      takenCourses: await db.takenCourse.count(),
      ledgerEntries: await db.ledgerEntry.count(),
      receipts: await db.receipt.count(),
      bankTransactions: await db.bankTransaction.count(),
      reconciliationRuns: await db.reconciliationRun.count(),
    }
    console.table(counts)
    console.log(
      `Seeded in ${Math.round(performance.now() - started)} ms. Password for every account: ${DEV_PASSWORD}`,
    )
    console.log(
      'Demo accounts:',
      Object.entries(DEMO)
        .map(([scenario, code]) => `${code} (${scenario})`)
        .join(', '),
    )
  } finally {
    await client.$disconnect()
  }
}

await main()
