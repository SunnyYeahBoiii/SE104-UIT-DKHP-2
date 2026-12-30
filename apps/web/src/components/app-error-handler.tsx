'use client'

import { useEffect } from 'react'

import { ApiError } from '@/lib/auth'
import { notifyUnexpectedError } from '@/lib/notifications'

/** Last resort for errors no page handled. The browser still logs them to the console. */
export function AppErrorHandler() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      // No error object: a ResizeObserver notice or a cross-origin script such as an extension.
      if (event.error) notifyUnexpectedError()
    }
    const onRejection = (event: PromiseRejectionEvent) => {
      const { reason } = event
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      // `api()` is already leaving the page for these two.
      if (reason instanceof ApiError && [401, 403].includes(reason.status)) return
      notifyUnexpectedError()
    }
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [])
  return null
}
