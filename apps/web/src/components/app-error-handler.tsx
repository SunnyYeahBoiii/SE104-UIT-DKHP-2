'use client'

import { useEffect } from 'react'
import { toast } from 'sonner'

/** Converts unexpected browser errors into a visible temporary-error notification. */
export function AppErrorHandler() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      toast.error('Đã xảy ra lỗi tạm thời. Vui lòng thử lại.', {
        action: { label: 'Tải lại', onClick: () => window.location.reload() },
      })
      event.preventDefault()
    }
    const onRejection = (event: PromiseRejectionEvent) => {
      toast.error('Không thể hoàn tất thao tác. Vui lòng thử lại.', {
        action: { label: 'Tải lại', onClick: () => window.location.reload() },
      })
      event.preventDefault()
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
