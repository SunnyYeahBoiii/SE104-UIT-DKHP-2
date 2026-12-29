import { decodeCatalog, readDraftCatalog } from '../../src/academics/course-catalog'
import { Prisma, type PrismaClient } from '../../src/generated/prisma/client'

/** The existing registration suites add temporary offerings to the seeded open term. */
export async function addCoursesToFixtureSnapshot(db: PrismaClient, termId: number, ids: number[]) {
  const original = await db.termCourseCatalog.findUniqueOrThrow({ where: { termId } })
  const snapshot = decodeCatalog(original.snapshot)
  const draft = await readDraftCatalog(db)
  await db.termCourseCatalog.update({
    where: { termId },
    data: {
      snapshot: {
        ...snapshot,
        courses: [...snapshot.courses, ...draft.courses.filter((row) => ids.includes(row.id))],
      },
    },
  })
  return () =>
    db.termCourseCatalog.update({
      where: { termId },
      data: { snapshot: original.snapshot as Prisma.InputJsonValue },
    })
}
