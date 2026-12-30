import { PrerequisiteType } from '../academics/course-catalog'
import { AttemptType } from '../generated/prisma/enums'

/** DK-10: only the rules owned by our slices, in the order the full rule would check them. */
export const REGISTRATION_RULES = [
  'DK-02',
  'DK-03',
  'DK-19',
  'DK-04',
  'DK-11',
  'DK-05',
  'DK-07',
  'DK-08',
  'DK-09',
] as const
export type RegistrationRule = (typeof REGISTRATION_RULES)[number]

export function firstRule(rules: readonly RegistrationRule[]): RegistrationRule | null {
  return REGISTRATION_RULES.find((rule) => rules.includes(rule)) ?? null
}

export type RuleDetail = Record<string, string | number>

/** A.2 error copy: always one reason plus a way out, never a bare code. */
export function ruleMessage(rule: RegistrationRule, detail: RuleDetail = {}): string {
  switch (rule) {
    case 'DK-02':
      return 'Ngoài khung giờ đăng ký của khoá bạn, hoặc học kỳ không mở đăng ký. Xem thời điểm mở kế tiếp.'
    case 'DK-03':
      if (detail.closed)
        return `Lớp ${detail.code ?? ''} đã được Phòng Đào tạo đóng. Chọn lớp khác của môn này.`
      return `Môn của lớp ${detail.code ?? ''} không mở trong học kỳ này. Quay lại danh sách môn mở.`
    case 'DK-19':
      return `Lớp ${detail.code ?? ''} thuộc hệ ${detail.system ?? ''}, bạn thuộc hệ ${detail.studentSystem ?? ''}. Chọn lớp cùng hệ đào tạo của môn này.`
    case 'DK-04':
      return `Môn ${detail.courseCode ?? ''} hoặc môn tương đương đã có trong phiếu. Mở phiếu để huỷ dòng cũ rồi đăng ký lại.`
    case 'DK-11':
      if (detail.parentFailed)
        return `Lớp LT cha không đăng ký được (${detail.parentCode ?? ''}). Chọn lại lớp LT và một nhóm TH cùng lượt.`
      if (detail.practiceCode)
        return `Nhóm TH ${detail.practiceCode} không đăng ký được nên lớp LT ${detail.code ?? ''} chưa được đăng ký. Chọn lại lớp LT và một nhóm TH cùng lượt.`
      if (detail.selectionIssue === 'missingPractice')
        return `Lớp LT ${detail.code ?? ''} cần đúng một nhóm TH đi kèm. Chọn cả lớp LT và nhóm TH trong cùng lượt.`
      if (detail.selectionIssue === 'noPracticeOpened')
        return `Lớp LT ${detail.code ?? ''} chưa mở nhóm TH nên chưa đăng ký được. Chọn lớp LT khác của môn này hoặc liên hệ Phòng Đào tạo.`
      if (detail.selectionIssue === 'theoryAlone')
        return `Phiếu đang có lớp LT cha của nhóm TH ${detail.code ?? ''} nhưng thiếu nhóm TH. Huỷ lớp LT đó rồi đăng ký lại cả lớp LT và một nhóm TH cùng lượt.`
      if (detail.selectionIssue === 'multiplePractice')
        return `Lớp ${detail.code ?? ''} thuộc cụm đang chọn nhiều nhóm TH. Giữ đúng một nhóm TH đi kèm lớp LT.`
      if (detail.selectionIssue === 'mismatchedPractice')
        return `Lớp ${detail.code ?? ''} không thuộc một cặp LT–TH hợp lệ. Chọn lớp LT và một nhóm TH được liên kết với lớp đó.`
      return `Nhóm TH ${detail.code ?? ''} không có lớp LT cha tương ứng trong lượt này. Chọn đúng lớp LT và một nhóm TH của lớp đó cùng lượt.`
    case 'DK-05':
      return `${detail.reason ?? 'Chưa đủ điều kiện tiên quyết'}. Liên hệ Phòng Đào tạo nếu kết quả chưa đúng.`
    case 'DK-07': {
      const other = detail.clashWith ?? ''
      return `Lớp ${detail.code ?? ''} trùng lịch với lớp ${other} (Thứ ${detail.day ?? ''} tiết ${detail.slots ?? ''}). Huỷ lớp ${other} hoặc chọn lớp khác.`
    }
    case 'DK-08':
      return `Vượt tín chỉ tối đa của học kỳ. Bạn chỉ được đăng ký thêm ${detail.remaining ?? 0} tín chỉ. Mở phiếu để huỷ bớt.`
    case 'DK-09':
      return `Lớp ${detail.code ?? ''} vừa đầy. Chọn lớp khác của môn này còn chỗ.`
  }
}

export function ruleExit(rule: RegistrationRule, detail: RuleDetail = {}): string {
  switch (rule) {
    case 'DK-02':
      return detail.nextAt ? 'Xem thời điểm mở kế tiếp' : 'Chờ đợt đăng ký tiếp theo'
    case 'DK-03':
      return detail.closed ? 'Chọn lớp khác của môn này' : 'Quay lại danh sách môn mở'
    case 'DK-19':
      return 'Chọn lớp cùng hệ đào tạo'
    case 'DK-04':
      return 'Mở phiếu để huỷ dòng cũ'
    case 'DK-11':
      switch (detail.selectionIssue) {
        case 'multiplePractice':
          return 'Giữ đúng một nhóm TH đi kèm lớp LT'
        case 'noPracticeOpened':
          return 'Chọn lớp LT khác hoặc liên hệ Phòng Đào tạo'
        case 'theoryAlone':
          return 'Huỷ lớp LT trong phiếu rồi đăng ký lại cả cặp'
        default:
          return 'Chọn lớp LT và một nhóm TH cùng lượt'
      }
    case 'DK-05':
      return 'Liên hệ Phòng Đào tạo'
    case 'DK-07':
      return `Huỷ lớp ${detail.clashWith ?? 'trùng'}`
    case 'DK-08':
      return 'Mở phiếu để huỷ bớt'
    case 'DK-09':
      return 'Chọn lớp khác còn chỗ'
  }
}

/** DK-08: the cap comes from the term (12 in summer, 24 in a main term). */
export function remainingCredits(
  maxCredits: number,
  usedCredits: number,
  incoming: number,
): number {
  return maxCredits - usedCredits - incoming
}

export type AttemptLike = {
  courseId: number
  /** Group key compared with the course-id list passed to effectiveResult; the course id by default. */
  equivalenceId: number | null
  /** Score on the 10-point scale; null when the attempt has no result yet (KQ-03). */
  score: number | null
  /** Recency key, larger is later. */
  order: number
}

export type EffectiveResult = 'PASSED' | 'FAILED' | null

/** DK-05: a prerequisite of a course, widened to its whole equivalence group. */
export type PrerequisiteCondition = {
  code: string
  type: PrerequisiteType
  equivalenceIds: number[]
}

export type PrerequisiteCheck =
  | { state: 'OK' }
  | { state: 'CONDITIONAL'; message: string; condition: PrerequisiteCondition }
  | { state: 'MISSING'; message: string; condition: PrerequisiteCondition }

const inGroup = (attempt: AttemptLike, ids: readonly number[]) =>
  ids.includes(attempt.equivalenceId ?? attempt.courseId)

/**
 * DK-05/KQ-02…KQ-04: REQUIRED_PASS needs a passing effective result; REQUIRED_ATTEMPT needs any
 * graded attempt. An attempt of the prerequisite with no grade yet makes the line conditional
 * instead of rejected (a hard miss still wins when conditions are mixed).
 */
export function checkPrerequisites(
  conditions: readonly PrerequisiteCondition[],
  attempts: readonly AttemptLike[],
): PrerequisiteCheck {
  let conditional: PrerequisiteCondition | null = null
  for (const condition of conditions) {
    const relevant = attempts.filter((attempt) => inGroup(attempt, condition.equivalenceIds))
    const graded = relevant.some((attempt) => attempt.score !== null)
    const passed = effectiveResult(relevant, condition.equivalenceIds) === 'PASSED'
    if (condition.type === PrerequisiteType.REQUIRED_PASS ? passed : graded) continue
    const ungraded = relevant.some((attempt) => attempt.score === null)
    if (ungraded) {
      conditional ??= condition
      continue
    }
    const message =
      condition.type === PrerequisiteType.REQUIRED_PASS
        ? `Cần Đạt ${condition.code}`
        : `Cần học trước ${condition.code}`
    return { state: 'MISSING', message, condition }
  }
  if (conditional)
    return {
      state: 'CONDITIONAL',
      condition: conditional,
      message: `Đăng ký có điều kiện: ${conditional.code} đang học, chưa có điểm`,
    }
  return { state: 'OK' }
}

/** KQ-04/KQ-03: nearest passed attempt, else the nearest graded attempt; no grade means no result. */
export function effectiveResult(
  attempts: readonly AttemptLike[],
  equivalenceIds: readonly number[],
): EffectiveResult {
  const keys = new Set(equivalenceIds)
  const relevant = attempts
    .filter(
      (attempt) =>
        keys.has(attempt.courseId) ||
        (attempt.equivalenceId !== null && keys.has(attempt.equivalenceId)),
    )
    .sort((left, right) => right.order - left.order)
  const passed = relevant.find((attempt) => attempt.score !== null && attempt.score >= 5)
  if (passed) return 'PASSED'
  return relevant[0]?.score === null || relevant.length === 0 ? null : 'FAILED'
}

/** DK-16: the attempt type follows the effective result, never a separate user choice. */
export function attemptTypeOf(result: EffectiveResult): AttemptType {
  if (result === 'PASSED') return AttemptType.IMPROVEMENT
  if (result === 'FAILED') return AttemptType.RETAKE
  return AttemptType.FIRST
}
