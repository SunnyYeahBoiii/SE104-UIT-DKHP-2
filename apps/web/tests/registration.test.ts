import { describe, expect, it } from 'bun:test'

import {
  DAY_LABELS,
  canSelectSection,
  formatCountdown,
  isPracticeGroup,
  isTheoryAlone,
  missingPractice,
  sectionDays,
  type FormRow,
  type Section,
} from '../src/lib/registration'

describe('registration view helpers', () => {
  it('renders a countdown with days only when needed', () => {
    expect(formatCountdown(-5)).toBe('00:00:00')
    expect(formatCountdown(65_000)).toBe('00:01:05')
    expect(formatCountdown(2 * 86400_000 + 4 * 3600_000 + 12 * 60_000 + 9000)).toBe(
      '2 ngày 04:12:09',
    )
  })

  it('labels meeting days and the no-schedule case', () => {
    expect(DAY_LABELS[2]).toBe('T2')
    expect(DAY_LABELS[8]).toBe('CN')
    const section = { days: [2, 6] } as unknown as Section
    expect(sectionDays(section)).toBe('T2 · T6')
    expect(sectionDays({ days: [] } as unknown as Section)).toBe('Không có lịch cố định')
  })

  const theory = (id: number, courseCode: string, overrides: Partial<Section> = {}): Section =>
    ({
      id,
      courseCode,
      courseType: 'THEORY',
      parentSectionId: null,
      requiresPractice: true,
      pairingIssue: null,
      ...overrides,
    }) as Section
  const group = (id: number, parentSectionId: number): Section =>
    theory(id, 'IT002TH', { courseType: 'PRACTICE', parentSectionId, requiresPractice: false })
  const p21 = theory(21, 'IT002')
  const p22 = theory(22, 'IT002')
  const p21Group1 = group(211, 21)
  const p21Group2 = group(212, 21)
  const p22Group1 = group(221, 22)

  it('DK-11: an LT waits for its group even when only one exists; an unrelated group does not count', () => {
    expect(isPracticeGroup(p21Group1)).toBe(true)
    expect(isPracticeGroup(p21)).toBe(false)
    expect(missingPractice([p21])).toEqual([p21])
    expect(missingPractice([p21, p22Group1])).toEqual([p21])
    expect(missingPractice([p21, p21Group1])).toEqual([])
    expect(missingPractice([theory(31, 'SE121', { requiresPractice: false })])).toEqual([])
  })

  it('DK-21: a group needs its own LT first, and one group closes the others', () => {
    expect(canSelectSection(p21Group1, [])).toBe(false)
    expect(canSelectSection(p21Group1, [p22])).toBe(false)
    expect(canSelectSection(p21Group1, [p21])).toBe(true)
    expect(canSelectSection(p21Group2, [p21, p21Group1])).toBe(false)
  })

  it('DK-21: a selected LT closes the other classes of the same course only', () => {
    expect(canSelectSection(p22, [p21])).toBe(false)
    expect(canSelectSection(theory(31, 'SE121'), [p21, p21Group1])).toBe(true)
  })

  it('DK-11/DK-12: a class the API says cannot be paired is never selectable', () => {
    expect(canSelectSection(theory(41, 'SE113', { pairingIssue: 'Chưa mở nhóm TH' }), [])).toBe(
      false,
    )
  })

  it('DK-11: a form row holding an LT without its group is flagged', () => {
    const row = (sectionId: number) => ({ sectionId }) as FormRow
    const sections = [p21, p21Group1, p22, p22Group1]
    expect(isTheoryAlone(row(21), [row(21)], sections)).toBe(true)
    expect(isTheoryAlone(row(21), [row(21), row(221)], sections)).toBe(true)
    expect(isTheoryAlone(row(21), [row(21), row(211)], sections)).toBe(false)
    expect(isTheoryAlone(row(211), [row(21), row(211)], sections)).toBe(false)
  })
})
