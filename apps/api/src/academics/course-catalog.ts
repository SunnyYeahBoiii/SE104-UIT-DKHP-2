import type { Course, Prisma, PrerequisiteType } from '../generated/prisma/client'

type Db = Prisma.TransactionClient
export type CatalogCourse = Pick<
  Course,
  | 'id'
  | 'code'
  | 'name'
  | 'type'
  | 'totalPeriods'
  | 'credits'
  | 'companionTheoryCourseId'
  | 'equivalenceId'
> & {
  prerequisites: { prerequisiteCourseId: number; type: PrerequisiteType }[]
}

export type CatalogData = {
  courses: CatalogCourse[]
  equivalences: { id: number; name: string }[]
}

export class CourseCatalog {
  private readonly byId: Map<number, CatalogCourse>
  private readonly groups = new Map<number, number[]>()

  constructor(readonly data: CatalogData) {
    this.byId = new Map(data.courses.map((course) => [course.id, course]))
    for (const course of data.courses) {
      if (course.equivalenceId === null) continue
      const ids = this.groups.get(course.equivalenceId) ?? []
      ids.push(course.id)
      this.groups.set(course.equivalenceId, ids)
    }
  }

  course(id: number): CatalogCourse {
    const course = this.byId.get(id)
    if (!course) throw new Error(`Course ${id} is missing from the catalog`)
    return course
  }

  equivalentIds(id: number): number[] {
    const groupId = this.course(id).equivalenceId
    return groupId === null ? [id] : this.groups.get(groupId)!
  }

  /** ADR-0028: a theory course whose companion practice course exists in this catalog. */
  hasPracticeCourse(id: number): boolean {
    return this.data.courses.some((course) => course.companionTheoryCourseId === id)
  }
}

export async function readDraftCatalog(db: Db): Promise<CatalogData> {
  const [courses, equivalences] = await Promise.all([
    db.course.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        totalPeriods: true,
        credits: true,
        companionTheoryCourseId: true,
        equivalenceId: true,
        prerequisites: {
          select: { prerequisiteCourseId: true, type: true },
          orderBy: { prerequisiteCourseId: 'asc' },
        },
      },
      orderBy: { code: 'asc' },
    }),
    db.courseEquivalence.findMany({ select: { id: true, name: true }, orderBy: { id: 'asc' } }),
  ])
  return { courses, equivalences }
}

export function decodeCatalog(snapshot: Prisma.JsonValue): CatalogData {
  // Only the BM2 migration, seed and lock operation write this internal payload.
  return snapshot as CatalogData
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
