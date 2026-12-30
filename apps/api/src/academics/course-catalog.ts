import type { Course, Prisma, PrerequisiteType } from '../generated/prisma/client'

type Db = Prisma.TransactionClient
export type CatalogCourse = Pick<
  Course,
  'id' | 'code' | 'name' | 'type' | 'totalPeriods' | 'credits' | 'companionTheoryCourseId'
> & {
  equivalentCourseIds: number[]
  prerequisites: { prerequisiteCourseId: number; type: PrerequisiteType }[]
}

export type CatalogData = {
  courses: CatalogCourse[]
}

export class CourseCatalog {
  private readonly byId: Map<number, CatalogCourse>
  private readonly incoming = new Map<number, number[]>()

  constructor(readonly data: CatalogData) {
    this.byId = new Map(data.courses.map((course) => [course.id, course]))
    for (const course of data.courses) {
      for (const target of course.equivalentCourseIds) {
        const sources = this.incoming.get(target) ?? []
        sources.push(course.id)
        this.incoming.set(target, sources)
      }
    }
  }

  course(id: number): CatalogCourse {
    const course = this.byId.get(id)
    if (!course) throw new Error(`Course ${id} is missing from the catalog`)
    return course
  }

  equivalentIds(id: number): number[] {
    return [id, ...this.course(id).equivalentCourseIds]
  }

  /** DK-04 must reject a conflicting pair regardless of selection order. */
  conflictingIds(id: number): number[] {
    return [...new Set([...this.equivalentIds(id), ...(this.incoming.get(id) ?? [])])]
  }

  /** ADR-0028: a theory course whose companion practice course exists in this catalog. */
  hasPracticeCourse(id: number): boolean {
    return this.data.courses.some((course) => course.companionTheoryCourseId === id)
  }
}

export async function readDraftCatalog(db: Db): Promise<CatalogData> {
  const courses = await db.course.findMany({
    select: {
      id: true,
      code: true,
      name: true,
      type: true,
      totalPeriods: true,
      credits: true,
      companionTheoryCourseId: true,
      equivalents: {
        select: { equivalentCourseId: true },
        orderBy: { equivalentCourseId: 'asc' },
      },
      prerequisites: {
        select: { prerequisiteCourseId: true, type: true },
        orderBy: { prerequisiteCourseId: 'asc' },
      },
    },
    orderBy: { code: 'asc' },
  })
  return {
    courses: courses.map(({ equivalents, ...course }) => ({
      ...course,
      equivalentCourseIds: equivalents.map((row) => row.equivalentCourseId),
    })),
  }
}

export function decodeCatalog(snapshot: Prisma.JsonValue): CatalogData {
  // Preserve locked terms without rewriting their original group-based JSON.
  const data = snapshot as CatalogData
  if (!('equivalences' in data)) return data
  type Legacy = Omit<CatalogCourse, 'equivalentCourseIds'> & { equivalenceId: number | null }
  const { courses } = snapshot as { courses: Legacy[] }
  return {
    courses: courses.map(({ equivalenceId, ...course }) => ({
      ...course,
      equivalentCourseIds:
        equivalenceId === null
          ? []
          : courses
              .filter((other) => other.id !== course.id && other.equivalenceId === equivalenceId)
              .map((other) => other.id),
    })),
  }
}

export async function readTermCatalog(db: Db, termId: number): Promise<CourseCatalog> {
  const locked = await db.termCourseCatalog.findUnique({ where: { termId } })
  return new CourseCatalog(locked ? decodeCatalog(locked.snapshot) : await readDraftCatalog(db))
}

/** Catalog writes and timetable mutations share this transaction lock before taking term row locks. */
export async function lockCourseCatalog(tx: Db): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(104, 61)`
}

export async function lockCatalogTerm(tx: Db, termId: number): Promise<void> {
  await tx.$queryRaw`SELECT id FROM term WHERE id = ${termId} FOR UPDATE`
}
