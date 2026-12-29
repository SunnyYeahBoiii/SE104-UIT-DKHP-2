import { toast } from 'sonner'

import { ApiError } from './auth'

export function notifySuccess(message: string): void {
  toast.success(message, { id: 'success' })
}

export type Problem = { title: string; message: string; action?: string; onAction?: () => void }

export function showProblem(problem: Problem) {
  window.dispatchEvent(new CustomEvent('dkhp:problem', { detail: problem }))
}

export function notifyTemporaryError(message: string, retry: () => void): void {
  const route = location.href
  toast.error(message, {
    id: 'connection',
    duration: 10_000,
    action: {
      label: 'Thử lại',
      onClick: () => {
        if (location.href === route) retry()
      },
    },
  })
}

export function isTemporaryError(error: unknown): boolean {
  if (error instanceof TypeError) return true
  return error instanceof ApiError && [408, 502, 503, 504].includes(error.status)
}

/** A field error belongs next to its input. All other failures have exactly one presenter. */
export function notifyApiError(
  error: unknown,
  retry: () => void,
  fallback: string,
  inline = false,
): string {
  if (isTemporaryError(error)) {
    notifyTemporaryError('Kết nối bị gián đoạn. Vui lòng thử lại.', retry)
  } else if (error instanceof ApiError && error.status >= 500) {
    toast.error('Hệ thống đang gặp sự cố. Vui lòng thử lại sau.', { id: 'server-error' })
  } else if (error instanceof ApiError) {
    if (inline) return error.message
    if (!['SESSION_EXPIRED', 'FORBIDDEN', 'ROLE_SWITCH_REQUIRED'].includes(error.code)) {
      showProblem({
        title: fallback,
        message: error.message,
        action: document.querySelector('dialog[open]') ? 'Quay lại biểu mẫu' : 'Đã hiểu',
      })
    }
  } else {
    toast.error(fallback)
  }
  return ''
}
