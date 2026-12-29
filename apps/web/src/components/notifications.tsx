'use client'

import { CircleAlert, CircleCheck, X } from 'lucide-react'
import Link from 'next/link'
import { type CSSProperties, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Toaster } from 'sonner'

import { dismissRetry, type Problem } from '@/lib/notifications'
import { AlertDialog, Button, buttonClass } from './ui'

export function Notifications() {
  const [problem, setProblem] = useState<(Problem & { overForm: boolean }) | null>(null)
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
    const onProblem = (event: Event) => {
      const { detail } = event as CustomEvent<Problem>
      // Let React finish first: the page may be closing its own dialog in the same handler.
      window.setTimeout(
        () =>
          setProblem({
            ...detail,
            overForm: document.querySelector('dialog[open]:not([role="alertdialog"])') !== null,
          }),
        50,
      )
    }
    // A retry must not submit a stale form after an edit or a different action.
    const invalidate = (event: Event) => {
      if (event.target instanceof Element && !event.target.closest('[data-sonner-toaster]'))
        dismissRetry()
    }
    window.addEventListener('dkhp:problem', onProblem)
    window.addEventListener('dkhp:modal', position)
    window.addEventListener('input', invalidate, true)
    window.addEventListener('click', invalidate, true)
    return () => {
      window.removeEventListener('dkhp:problem', onProblem)
      window.removeEventListener('dkhp:modal', position)
      window.removeEventListener('input', invalidate, true)
      window.removeEventListener('click', invalidate, true)
      window.clearTimeout(hostTimer)
      root.remove()
    }
  }, [])

  const close = () => setProblem(null)
  // Leaving the page would throw away the open form, so the link is only offered without one.
  const link = problem?.overForm ? undefined : problem?.link
  return (
    <>
      {host &&
        createPortal(
          <Toaster
            className="app-toaster"
            position="top-center"
            closeButton
            containerAriaLabel="Thông báo"
            // Sonner sets --width inline, so a stylesheet cannot change it.
            style={{ '--width': '26rem' } as CSSProperties}
            offset={72}
            mobileOffset={{ top: 64, left: 12, right: 12 }}
            icons={{
              success: <CircleCheck size={20} aria-hidden="true" />,
              error: <CircleAlert size={20} aria-hidden="true" />,
              close: <X size={18} aria-hidden="true" />,
            }}
            toastOptions={{ closeButtonAriaLabel: 'Đóng thông báo' }}
          />,
          host,
        )}
      {problem && (
        <AlertDialog
          title={problem.title}
          onClose={close}
          footer={
            link ? (
              <>
                <Button variant="secondary" onClick={close}>
                  Đóng
                </Button>
                <Link href={link.href} onClick={close} className={buttonClass()}>
                  {link.label}
                </Link>
              </>
            ) : (
              <Button onClick={close}>{problem.overForm ? 'Quay lại biểu mẫu' : 'Đã hiểu'}</Button>
            )
          }
        >
          {problem.message}
        </AlertDialog>
      )}
    </>
  )
}
