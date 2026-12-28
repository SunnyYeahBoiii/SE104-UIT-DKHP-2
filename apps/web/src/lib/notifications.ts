import { toast } from 'sonner'

import { ApiError } from './auth'

export function notifySuccess(message: string): void {
  toast.success(message)
}

export function notifyTemporaryError(message: string, retry: () => void): void {
  toast.error(message, {
    duration: 8_000,
    action: { label: 'Thử lại', onClick: retry },
  })
}

/** Returns true when a request can safely be retried by the user. */
export function isTemporaryError(error: unknown): boolean {
  if (error instanceof TypeError) return true
  return (
    error instanceof ApiError &&
    (error.status === 408 || error.status === 502 || error.status === 503 || error.status === 504)
  )
}

/** Shows transport failures with a user-triggered retry while keeping business errors inline. */
export function notifyApiError(error: unknown, retry: () => void, fallback: string): void {
  if (isTemporaryError(error)) {
    notifyTemporaryError('Kết nối tạm thời không ổn định. Vui lòng thử lại.', retry)
    return
  }
  if (error instanceof ApiError && error.status >= 500) {
    toast.error('Hệ thống đang gặp sự cố. Vui lòng thử lại sau.')
    return
  }
  if (!(error instanceof ApiError)) toast.error(fallback)
}
