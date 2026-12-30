import type { Prisma } from '../generated/prisma/client'

type Db = Prisma.TransactionClient
type Policy = { id: number; discountRate: number; name: string }
type PriorityTable = Map<number, Policy>

/**
 * HS-02/ADR-0037: the one group that applies is the one with the largest rate. Equal rates cost the
 * student the same, so the oldest group only settles which name every screen and receipt shows.
 */
export const appliedGroup = <T extends Pick<Policy, 'id' | 'discountRate'>>(groups: T[]) =>
  [...groups].sort((a, b) => b.discountRate - a.discountRate || a.id - b.id)[0]

export function bestPolicy(groups: Policy[]) {
  const best = appliedGroup(groups)
  return best && best.discountRate > 0 ? { rate: best.discountRate, name: best.name } : null
}

/** ADR-0038: each term has its own table, so a discount is always read from the term being priced. */
export async function readPriorityTable(db: Db, termId: number): Promise<PriorityTable> {
  const rows = await db.termPriorityGroup.findMany({ where: { termId } })
  return new Map(
    rows.map(({ priorityGroupId: id, name, discountRate }) => [id, { id, name, discountRate }]),
  )
}

/** HS-02: a group that is not in the table of the term gives no discount in that term. */
export const policyIn = (table: PriorityTable, groupIds: number[]) =>
  bestPolicy(groupIds.flatMap((id) => table.get(id) ?? []))

/** The term a change of a student's groups still affects: the open one, else the next, else the last. */
export async function profileTerm(db: Db): Promise<{ id: number; termCode: string } | null> {
  const select = { id: true, termCode: true }
  return (
    (await db.term.findFirst({
      where: { phase: { in: ['REGISTRATION', 'ADJUSTMENT'] } },
      select,
    })) ??
    (await db.term.findFirst({
      where: { phase: 'PREPARATION' },
      orderBy: { registrationStartAt: 'asc' },
      select,
    })) ??
    (await db.term.findFirst({ orderBy: { termCode: 'desc' }, select }))
  )
}

export type ProfileGroup = {
  id: number
  code: string
  name: string
  /** Null when `termCode` does not have this group yet: it can be assigned, but gives no discount. */
  discountRate: number | null
}

/** Every group a student can be put in, priced for `profileTerm`. The largest rate comes first. */
export async function readProfileGroups(
  db: Db,
): Promise<{ termCode: string | null; groups: ProfileGroup[] }> {
  const term = await profileTerm(db)
  const groups = await db.priorityGroup.findMany({
    include: { terms: { orderBy: { term: { termCode: 'desc' } } } },
    orderBy: { id: 'asc' },
  })
  return {
    termCode: term?.termCode ?? null,
    groups: groups
      .map(({ id, code, terms }) => {
        const own = terms.find((row) => row.termId === term?.id)
        return {
          id,
          code,
          name: (own ?? terms[0])?.name ?? code,
          discountRate: own?.discountRate ?? null,
        }
      })
      .sort((a, b) => (b.discountRate ?? -1) - (a.discountRate ?? -1)),
  }
}
