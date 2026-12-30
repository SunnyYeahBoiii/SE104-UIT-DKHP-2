import { describe, expect, it } from 'bun:test'

import { recalculationGroup, recalculationGroupOf, recalculationReason } from './recalculation'

const facts = {
  cohortId: 1,
  trainingSystemId: 1,
  cohortCode: 'K19',
  trainingSystemCode: 'CQUI',
  priorityGroupIds: [],
}

describe('HP-12: what counts as a recalculation', () => {
  it('names each changed profile field and stays quiet for a plain profile edit', () => {
    expect(recalculationReason(facts, { ...facts, trainingSystemCode: 'CLC' })).toBe(
      'đổi hệ CQUI → CLC',
    )
    expect(recalculationReason(facts, { ...facts, cohortCode: 'K18' })).toBe('đổi khoá K19 → K18')
    expect(recalculationReason(facts, { ...facts, priorityGroupIds: [3] })).toBe(
      'đổi đối tượng ưu tiên',
    )
    expect(recalculationReason(facts, { ...facts })).toBe('')
  })

  it('ignores priority group ordering', () => {
    expect(
      recalculationReason(
        { ...facts, priorityGroupIds: [1, 2] },
        { ...facts, priorityGroupIds: [2, 1] },
      ),
    ).toBe('')
  })

  it('gives every entry of one run the same heading', () => {
    const group = recalculationGroup('đổi hệ CQUI → CLC', new Date('2027-01-06T03:00:00Z'))
    expect(group).toContain('Tính lại học phí · đổi hệ CQUI → CLC')
    expect(recalculationGroupOf(`${group} — Đảo học phí cố định`)).toBe(group)
    expect(recalculationGroupOf('Học phí cố định HK2')).toBeNull()
  })
})
