'use client'

import { CircleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Toaster, toast } from 'sonner'
import type { Problem } from '@/lib/notifications'
import { Button, Modal } from './ui'

export function Notifications() {
  const [problem, setProblem] = useState<Problem | null>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => {
    // Outside a native modal, even a fixed toast with a high z-index is inert.
    const root = document.createElement('div')
    const position = () => {
      const target = document.querySelectorAll('dialog[open]')
      ;(target.item(target.length - 1) ?? document.body).append(root)
    }
    position()
    const hostTimer = window.setTimeout(() => setHost(root), 0)
    const onProblem = (event: Event) => setProblem((event as CustomEvent<Problem>).detail)
    const onSuccess = (event: Event) => {
      const message =
        (event as CustomEvent<{ message?: string }>).detail?.message ?? 'Đã lưu thay đổi.'
      toast.success(message, { id: 'success' })
    }
    // A retry must not submit a stale form after an edit or a different action.
    const invalidate = (event: Event) => {
      if (event.target instanceof Element && !event.target.closest('[data-sonner-toaster]'))
        toast.dismiss('connection')
    }
    window.addEventListener('dkhp:problem', onProblem)
    window.addEventListener('dkhp:success', onSuccess)
    window.addEventListener('dkhp:modal', position)
    window.addEventListener('input', invalidate, true)
    window.addEventListener('click', invalidate, true)
    return () => {
      window.removeEventListener('dkhp:problem', onProblem)
      window.removeEventListener('dkhp:success', onSuccess)
      window.removeEventListener('dkhp:modal', position)
      window.removeEventListener('input', invalidate, true)
      window.removeEventListener('click', invalidate, true)
      window.clearTimeout(hostTimer)
      root.remove()
    }
  }, [])
  return (
    <>
      {host &&
        createPortal(
          <Toaster
            position="top-center"
            richColors
            closeButton
            offset={72}
            mobileOffset={{ top: 64, left: 12, right: 12 }}
            toastOptions={{ className: 'app-toast' }}
          />,
          host,
        )}
      {problem && (
        <Modal
          role="alertdialog"
          label={problem.title}
          title={problem.title}
          onClose={() => setProblem(null)}
          footer={
            <Button
              onClick={() => {
                setProblem(null)
                problem.onAction?.()
              }}
            >
              {problem.action ?? 'Đã hiểu'}
            </Button>
          }
        >
          <div className="flex items-start gap-3">
            <CircleAlert aria-hidden className="shrink-0 text-danger-700" />
            <p className="text-sm leading-relaxed wrap-anywhere whitespace-pre-line">
              {problem.message}
            </p>
          </div>
        </Modal>
      )}
    </>
  )
}
