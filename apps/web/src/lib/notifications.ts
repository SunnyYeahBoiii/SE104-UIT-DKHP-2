import { toast } from 'sonner'

import { ApiError } from './auth'

/**
 * One slot per kind of message: a new toast replaces the old one of its kind. A fresh Sonner id is
 * used each time because reusing the id of a toast that is still leaving would drop the new one too.
 */
type Slot = 'success' | 'retry' | 'server' | 'unexpected'
const shown = new Map<Slot, string | number>()

function dismiss(slot: Slot): void {
  const id = shown.get(slot)
  if (id !== undefined) toast.dismiss(id)
  shown.delete(slot)
}

function show(slot: Slot, open: () => string | number): void {
  dismiss(slot)
  shown.set(slot, open())
}

export function notifySuccess(message: string): void {
  // The work is done, so an older failure message is no longer true.
  dismiss('retry')
  dismiss('server')
  show('success', () => toast.success(message))
}

export type Problem = {
  title: string
  message: string
  /** Where the cause can be looked at or resolved. */
  link?: { label: string; href: string }
}

export function showProblem(problem: Problem): void {
  dismiss('success')
  window.dispatchEvent(new CustomEvent('dkhp:problem', { detail: problem }))
}

export function notifyTemporaryError(title: string, description: string, retry: () => void): void {
  const route = location.href
  // A lingering "Đã lưu …" next to a failure reads as if this action had worked.
  dismiss('success')
  show('retry', () =>
    toast.error(title, {
      description,
      duration: 10_000,
      action: {
        label: 'Thử lại',
        onClick: () => {
          if (location.href === route) retry()
        },
      },
    }),
  )
}

/** The form behind a retry changed, so "Thử lại" would send something the user no longer sees. */
export function dismissRetry(): void {
  dismiss('retry')
}

export function notifyUnexpectedError(): void {
  show('unexpected', () =>
    toast.error('Trang gặp lỗi ngoài dự kiến', {
      description: 'Nếu trang không phản hồi, hãy tải lại.',
      duration: 8_000,
      action: { label: 'Tải lại', onClick: () => window.location.reload() },
    }),
  )
}

/** Sending the same request again can work without the user changing anything. */
export function isTemporaryError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    ([0, 408, 502, 503, 504].includes(error.status) ||
      ['REQUEST_IN_PROGRESS', 'RATE_LIMITED'].includes(error.code))
  )
}

/** The user can fix it by changing what they typed, so it belongs on the form. */
export function isInputError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  return (
    error.status === 400 ||
    error.status === 422 ||
    Boolean(error.body.field ?? error.body.fieldErrors) ||
    /_EXISTS$|^INVALID_|^LOGIN_LOCKED$/.test(error.code)
  )
}

/**
 * Reloads the page data after a write that already succeeded. A failure here must not read as a
 * failed write, or the user would send it again; only the reload is offered for a retry.
 */
export async function refreshAfterWrite(reload: () => Promise<unknown>): Promise<void> {
  try {
    await reload()
  } catch (error) {
    notifyApiError(
      error,
      () => void refreshAfterWrite(reload),
      'Đã lưu nhưng chưa tải lại được dữ liệu mới',
    )
  }
}

/** `api()` already sends these to the login page or the role home. */
const REDIRECTED = ['SESSION_EXPIRED', 'FORBIDDEN', 'ROLE_SWITCH_REQUIRED']

const TERM_CODES = [
  'TERM_NOT_IMPORTABLE',
  'PHASE_LOCKED',
  'CREDITS_LOCKED',
  'COURSE_CATALOG_TERM_NOT_PREPARING',
  'PRIORITY_GROUPS_TERM_NOT_PREPARING',
]

export function problemLink(error: ApiError, pathname: string): Problem['link'] {
  if (TERM_CODES.includes(error.code) && !pathname.startsWith('/staff/terms'))
    return { label: 'Xem học kỳ', href: '/staff/terms' }
  if (pathname.startsWith('/student/registration') && /học phí|còn nợ/i.test(error.message))
    return { label: 'Xem học phí', href: '/student/tuition' }
  return undefined
}

/**
 * Reports a failed action exactly once (ADR-0032): retry toast for a temporary failure, short toast
 * for a 500, dialog for a business rule. With `inline`, an input error is not shown here but
 * returned, for the caller to place on its form; in every other case the result is ''.
 *
 * `title` says what did not happen, e.g. "Chưa lưu được hồ sơ"; the cause goes below it.
 */
export function notifyApiError(
  error: unknown,
  retry: () => void,
  title: string,
  inline = false,
): string {
  if (!(error instanceof ApiError)) {
    // Not an API failure but a bug in the page: keep it visible to developers.
    console.error(error)
    show('server', () => toast.error(title, { description: 'Vui lòng thử lại sau.' }))
    return ''
  }
  if (REDIRECTED.includes(error.code)) return ''
  if (isTemporaryError(error)) {
    notifyTemporaryError(title, error.message, retry)
  } else if (error.status >= 500) {
    dismiss('success')
    const requestId = typeof error.body.requestId === 'string' ? error.body.requestId : ''
    show('server', () =>
      toast.error(title, {
        description: `Hệ thống đang gặp sự cố. Vui lòng thử lại sau.${requestId ? ` Mã hỗ trợ: ${requestId.slice(0, 8)}` : ''}`,
        duration: 8_000,
      }),
    )
  } else if (inline && isInputError(error)) {
    return error.message
  } else {
    showProblem({
      title,
      message: error.message,
      link: problemLink(error, location.pathname),
    })
  }
  return ''
}
