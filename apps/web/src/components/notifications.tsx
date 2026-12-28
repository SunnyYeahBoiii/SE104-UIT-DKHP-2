'use client'

import { Toaster } from 'sonner'

/** One notification host for every route. Colors follow the application semantic palette. */
export function Notifications() {
  return (
    <Toaster
      position="top-right"
      closeButton
      richColors
      toastOptions={{
        classNames: {
          success: 'bg-success-50 text-success-900 border-success-600/30',
          error: 'bg-danger-50 text-danger-900 border-danger-600/30',
          warning: 'bg-warning-50 text-warning-900 border-warning-600/30',
        },
      }}
    />
  )
}
