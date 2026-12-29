import { formatVnDateTime } from '../academics/term-policy'

export const RECALCULATION_PREFIX = 'Tính lại học phí'
export const RECALCULATION_SEPARATOR = ' — '

export type ProfileFacts = {
  cohortId: number
  trainingSystemId: number
  cohortCode: string
  trainingSystemCode: string
  priorityGroupIds: number[]
}

/** HP-12/HS-14: what changed, shown as the reason on the dialog and on the ledger group. */
export function recalculationReason(before: ProfileFacts, after: ProfileFacts): string {
  const parts: string[] = []
  if (before.cohortCode !== after.cohortCode)
    parts.push(`đổi khoá ${before.cohortCode} → ${after.cohortCode}`)
  if (before.trainingSystemCode !== after.trainingSystemCode)
    parts.push(`đổi hệ ${before.trainingSystemCode} → ${after.trainingSystemCode}`)
  const sameGroups =
    before.priorityGroupIds.length === after.priorityGroupIds.length &&
    before.priorityGroupIds.every((id) => after.priorityGroupIds.includes(id))
  if (!sameGroups) parts.push('đổi đối tượng ưu tiên')
  return parts.join(', ')
}

/** One heading per recalculation; every entry of that run carries the same prefix in its description. */
export function recalculationGroup(reason: string, at: Date): string {
  return `${RECALCULATION_PREFIX} · ${reason} · ${formatVnDateTime(at)}`
}

export function recalculationGroupOf(description: string | null): string | null {
  if (!description?.startsWith(RECALCULATION_PREFIX)) return null
  return description.split(RECALCULATION_SEPARATOR)[0]!
}
