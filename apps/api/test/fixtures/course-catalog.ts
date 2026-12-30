import { type CatalogCourse, decodeCatalog } from '../../src/academics/course-catalog'
import type { Prisma, PrismaClient } from '../../src/generated/prisma/client'

type FixtureCourse = Pick<CatalogCourse, 'id' | 'code' | 'name'> & Partial<CatalogCourse>

/** The existing registration suites add temporary offerings to the seeded open term. */
export async function addCoursesToFixtureSnapshot(
  db: PrismaClient,
  termId: number,
  added: FixtureCourse[],
) {
  const original = await db.termCourseCatalog.findUniqueOrThrow({ where: { termId } })
  const courses = added.map(({ id, code, name, ...given }): CatalogCourse => {
    const { type = 'THEORY', credits = 3 } = given
    return {
      totalPeriods: credits * (type === 'THEORY' ? 15 : 30),
      companionTheoryCourseId: null,
      equivalentCourseIds: [],
      prerequisites: [],
      ...given,
      id,
      code,
      name,
      type,
      credits,
    }
  })
  await db.termCourseCatalog.update({
    where: { termId },
    data: { snapshot: { courses: [...decodeCatalog(original.snapshot).courses, ...courses] } },
  })
  return () =>
    db.termCourseCatalog.update({
      where: { termId },
      data: { snapshot: original.snapshot as Prisma.InputJsonValue },
    })
}
