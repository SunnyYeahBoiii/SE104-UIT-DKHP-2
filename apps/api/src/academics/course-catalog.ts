import type { Prisma } from '../generated/prisma/client'

type Db = Prisma.TransactionClient

export const CourseType = { THEORY: 'THEORY', PRACTICE: 'PRACTICE' } as const
export type CourseType = (typeof CourseType)[keyof typeof CourseType]

export const PrerequisiteType = {
  /** The prerequisite course must be passed. */
  REQUIRED_PASS: 'REQUIRED_PASS',
  /** The prerequisite course must have been taken and graded, pass or fail. */
  REQUIRED_ATTEMPT: 'REQUIRED_ATTEMPT',
} as const
export type PrerequisiteType = (typeof PrerequisiteType)[keyof typeof PrerequisiteType]

/**
 * DT-01/DT-02: one type per course; credits = totalPeriods / 15 (THEORY) or / 30 (PRACTICE). A course
 * with both parts is two courses (ADR-0002): the PRACTICE course points at its companion THEORY course,
 * and a THEORY course has at most one PRACTICE course. A standalone PRACTICE course (e.g. CE119) has no
 * companion.
 */
export type CatalogCourse = {
  id: number
  code: string
  name: string
  type: CourseType
  totalPeriods: number
  credits: number
  companionTheoryCourseId: number | null
  /** Direct, directed substitutions. Do not infer transitive equivalence. */
  equivalentCourseIds: number[]
  /** DT-05: the graph must be acyclic; `assertAcyclic` checks it on every write. */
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

/** Saved lists stay ordered by code, so every screen reads them in the same order. */
export const sortCourses = (courses: CatalogCourse[]): CatalogCourse[] =>
  [...courses].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))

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
  const { snapshot } = await db.termCourseCatalog.findUniqueOrThrow({ where: { termId } })
  return new CourseCatalog(decodeCatalog(snapshot))
}

/**
 * Catalog, priority-group and timetable writes share this transaction lock with the opening of a term,
 * and take it before any term row lock.
 */
export async function lockCourseCatalog(tx: Db): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(104, 61)`
}

export async function lockCatalogTerm(tx: Db, termId: number): Promise<void> {
  await tx.$queryRaw`SELECT id FROM term WHERE id = ${termId} FOR UPDATE`
}
